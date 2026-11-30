import { describe, expect, it } from "vitest";
import { CATALOGUE, ENTITIES, can, canMove, entityByKey, parseRecordInput, permKey } from "./index.ts";

const officer = { userId: "u_off", roles: ["officer"] as const, siteIds: ["s1"] };
const admin = { userId: "u_adm", roles: ["company_admin"] as const, siteIds: [] };

describe("entity model", () => {
  it("every entity has read, create and manage permissions in the catalogue", () => {
    for (const e of ENTITIES) for (const a of ["read", "create", "manage"] as const) expect(CATALOGUE[permKey(e, a)], `${e.key}.${a}`).toBeDefined();
  });
  it("every reference points at a real entity and every status move at a real status", () => {
    for (const e of ENTITIES) {
      for (const f of e.fields) if (f.type === "ref") expect(entityByKey(f.ref!), `${e.key}.${f.key}`).toBeDefined();
      const keys = new Set((e.statuses ?? []).map((s) => s.key));
      for (const s of e.statuses ?? []) for (const t of s.to ?? []) expect(keys.has(t), `${e.key}: ${s.key}→${t}`).toBe(true);
    }
  });
  it("company admin can do everything; officers are scoped", () => {
    for (const e of ENTITIES) expect(can(admin, permKey(e, "manage"))).toBe(true);
    expect(can(officer, "incidents.create", { siteId: "s1" })).toBe(true);
    expect(can(officer, "incidents.create", { siteId: "s2" })).toBe(false);
    expect(can(officer, "incidents.read", { authorId: "someone_else" })).toBe(false);
    expect(can(officer, "invoices.read")).toBe(false);
    expect(can(officer, "not.a.permission")).toBe(false);
  });
});

describe("validation", () => {
  const inc = entityByKey("incidents")!;
  it("requires required fields and checks options", () => {
    expect(parseRecordInput(inc, { title: "x" })).toMatchObject({ ok: false, field: "category" });
    expect(parseRecordInput(inc, { title: "Shoplifter", category: "Nope", severity: "Low", occurred_at: "2026-11-30T09:00", description: "d" })).toMatchObject({ ok: false, field: "category" });
    const good = parseRecordInput(inc, { title: "Shoplifter", category: "Theft", severity: "Low", occurred_at: "2026-11-30T09:00", description: "d" });
    expect(good.ok).toBe(true);
  });
  it("checks dates run forwards, emails and money", () => {
    const c = entityByKey("contracts")!;
    expect(parseRecordInput(c, { title: "T", client_id: "c1", start_date: "2026-12-01", end_date: "2026-11-01" })).toMatchObject({ ok: false, field: "end_date" });
    const cl = entityByKey("clients")!;
    expect(parseRecordInput(cl, { name: "A", email: "not-an-email" })).toMatchObject({ ok: false, field: "email" });
    const inv = entityByKey("invoices")!;
    const r = parseRecordInput(inv, { client_id: "c", period_start: "2026-11-01", period_end: "2026-11-30", amount: "£1,234.567" });
    expect(r.ok && r.data.amount).toBe(1234.57);
  });
  it("status moves follow the flow", () => {
    expect(canMove(inc, "open", "under_review")).toBe(true);
    expect(canMove(inc, "open", "closed")).toBe(false);
  });
});
