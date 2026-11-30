/**
 * Server-side validation for every record type, driven by the field definitions in entities.ts.
 * Mirrors the column checks the SQL generator writes, so a bad value is caught before the database.
 */
import type { EntityDef, FieldDef } from "./entities.ts";

export type RecordData = Record<string, string | number | boolean | null>;
export type ParseResult = { ok: true; data: RecordData } | { ok: false; error: string; field?: string };

const EMAIL = /^[^@\s]+@[^@\s]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Pairs that must run forwards in time when both are set. */
const ORDERED: [string, string, string][] = [
  ["start_date", "end_date", "The end date must be on or after the start date."],
  ["period_start", "period_end", "The period must end on or after it starts."],
  ["starts_at", "ends_at", "The shift must end after it starts."],
  ["clock_in", "clock_out", "Clock out must be after clock in."],
  ["started_at", "completed_at", "The finish time must be after the start."],
];

function one(fd: FieldDef, raw: unknown, toIso: (local: string) => string): { v: RecordData[string] } | { error: string } {
  if (fd.type === "boolean") return { v: raw === true || raw === "on" || raw === "true" || raw === "1" };
  const s = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw);
  if (!s) return fd.required ? { error: `${fd.label} is required.` } : { v: null };
  switch (fd.type) {
    case "text": case "phone": return s.length > 500 ? { error: `${fd.label} is too long.` } : { v: s };
    case "longtext": return s.length > 20000 ? { error: `${fd.label} is too long.` } : { v: s };
    case "email": return EMAIL.test(s) && s.length <= 320 ? { v: s.toLowerCase() } : { error: `Enter a valid email address for ${fd.label.toLowerCase()}.` };
    case "number": case "money": {
      const n = Number(s.replace(/[£,\s]/g, ""));
      if (!Number.isFinite(n) || n < 0 || n > 1e9) return { error: `${fd.label} must be a number of 0 or more.` };
      return { v: fd.type === "money" ? Math.round(n * 100) / 100 : n };
    }
    case "date": return DATE.test(s) && !Number.isNaN(Date.parse(s)) ? { v: s } : { error: `Enter a valid date for ${fd.label.toLowerCase()}.` };
    case "datetime": {
      if (!DATETIME.test(s)) return { error: `Enter a valid date and time for ${fd.label.toLowerCase()}.` };
      const iso = s.length <= 16 ? toIso(s) : s;
      return Number.isNaN(Date.parse(iso)) ? { error: `Enter a valid date and time for ${fd.label.toLowerCase()}.` } : { v: new Date(iso).toISOString() };
    }
    case "select": return fd.options!.includes(s) ? { v: s } : { error: `Choose a value for ${fd.label.toLowerCase()}.` };
    case "ref": return s.length <= 64 ? { v: s } : { error: `Choose ${fd.label.toLowerCase()}.` };
  }
}

/**
 * Validates raw form values for an entity. `partial` validates only the keys present (edits).
 * `toIso` turns a datetime-local value ("2026-11-30T09:15") into an ISO instant in the organisation's time zone.
 */
export function parseRecordInput(e: EntityDef, raw: Record<string, unknown>, opts: { partial?: boolean; toIso?: (local: string) => string } = {}): ParseResult {
  const toIso = opts.toIso ?? ((l: string) => new Date(l).toISOString());
  const data: RecordData = {};
  for (const fd of e.fields) {
    if (opts.partial && !(fd.key in raw) && fd.type !== "boolean") continue;
    if (opts.partial && fd.type === "boolean" && !(fd.key in raw) && !(`${fd.key}__present` in raw)) continue;
    const r = one(fd, raw[fd.key], toIso);
    if ("error" in r) return { ok: false, error: r.error, field: fd.key };
    data[fd.key] = r.v;
  }
  for (const [a, b, msg] of ORDERED) {
    const x = data[a], y = data[b];
    if (typeof x === "string" && typeof y === "string" && Date.parse(y) < Date.parse(x)) return { ok: false, error: msg, field: b };
  }
  return { ok: true, data };
}

/** Can a record move from one status to another? Same rule as the database trigger. */
export function canMove(e: EntityDef, from: string | null | undefined, to: string): boolean {
  if (!e.statuses) return false;
  if (from === to) return true;
  return !!e.statuses.find((s) => s.key === from)?.to?.includes(to);
}

export const statusOf = (e: EntityDef, key: string | null | undefined) => e.statuses?.find((s) => s.key === key);
