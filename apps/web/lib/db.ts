import "server-only";
import { Pool, types, type PoolClient } from "pg";

/**
 * One connection pool for the app. Two kinds of work go through it:
 *  - withUser(): a transaction that runs as the Postgres role `authenticated` with the signed-in
 *    person's id in request.jwt.claims, so every row level security policy applies exactly as designed.
 *  - privileged(): the few server-only jobs a person must not do for themselves (accepting an invitation,
 *    founding a company, recording a malware scan result). Nothing else uses it.
 * Better Auth uses the same pool for its own tables, which no end-user role can reach.
 */
const parsers = {
  getTypeParser: (oid: number, format?: "text" | "binary") => {
    if (oid === 1184 || oid === 1114) return (v: string) => new Date(oid === 1114 ? `${v}Z` : v).toISOString(); // timestamptz -> ISO string
    if (oid === 1082) return (v: string) => v; // date stays YYYY-MM-DD
    if (oid === 1700 || oid === 20) return (v: string) => Number(v); // numeric and bigint -> number
    return types.getTypeParser(oid, format as "text");
  },
};

const g = globalThis as unknown as { __occurPool?: Pool };

export function pool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  g.__occurPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DATABASE_POOL_MAX ?? 8),
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    // Supabase requires TLS; the pooler's certificate chain is not in Node's store.
    ssl: /localhost|127\.0\.0\.1|\/\.s\.PGSQL|host=\//.test(process.env.DATABASE_URL) ? undefined : { rejectUnauthorized: false },
    types: parsers as never,
  });
  return g.__occurPool;
}

export type Q = <T = Record<string, any>>(sql: string, params?: unknown[]) => Promise<T[]>;

async function inTx<T>(setup: ((c: PoolClient) => Promise<void>) | null, fn: (q: Q) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query("begin");
    if (setup) await setup(c);
    const q: Q = async (sql, params) => (await c.query(sql, params as unknown[])).rows;
    const out = await fn(q);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

/** Runs as the signed-in person. Row level security decides what they can read and write. */
export function withUser<T>(userId: string, fn: (q: Q) => Promise<T>): Promise<T> {
  return inTx(async (c) => {
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
  }, fn);
}

/** Server-only jobs. Never used to read or write records on a person's behalf. */
export function privileged<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  return inTx(null, fn);
}
