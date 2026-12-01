import { describe, expect, it } from "vitest";
import { addDays, bankHolidays, builtInScan, calculatePay, checkUpload, cleanFileName, computeAlerts, conflictsFor, csvCell, findConflicts, invoiceFromHours, mondayOf, payCsv, ukParts, welfareMoves } from "./index.ts";

const iso = (s: string) => new Date(s).toISOString();

describe("time", () => {
  it("uses UK local time across daylight saving", () => {
    expect(ukParts("2026-07-01T23:30:00Z")).toMatchObject({ date: "2026-07-02", hour: 0 });
    expect(ukParts("2026-12-01T23:30:00Z")).toMatchObject({ date: "2026-12-01", hour: 23 });
  });
  it("finds the Monday of a week", () => {
    expect(mondayOf("2026-12-03")).toBe("2026-11-30");
    expect(mondayOf("2026-12-06")).toBe("2026-11-30");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("rota conflicts", () => {
  const s = (id: string, emp: string | null, a: string, b: string, licence = "None") => ({ id, employeeId: emp, siteId: "s1", post: `Post ${id}`, startsAt: iso(a), endsAt: iso(b), licence });
  it("blocks double booking", () => {
    const c = findConflicts([s("a", "e1", "2026-12-01T06:00Z", "2026-12-01T18:00Z"), s("b", "e1", "2026-12-01T17:00Z", "2026-12-01T23:00Z")]);
    expect(c.filter((x) => x.kind === "double_booked" && x.blocking)).toHaveLength(2);
  });
  it("ignores open and cancelled shifts", () => {
    expect(findConflicts([s("a", null, "2026-12-01T06:00Z", "2026-12-01T18:00Z"), s("b", null, "2026-12-01T06:00Z", "2026-12-01T18:00Z")])).toEqual([]);
  });
  it("warns about less than 11 hours rest", () => {
    const c = conflictsFor(s("b", "e1", "2026-12-02T02:00Z", "2026-12-02T10:00Z"), [s("a", "e1", "2026-12-01T06:00Z", "2026-12-01T18:00Z")]);
    expect(c.map((x) => x.kind)).toEqual(["short_rest"]);
  });
  it("checks the SIA licence the post needs", () => {
    const shift = s("a", "e1", "2026-12-10T06:00Z", "2026-12-10T18:00Z", "Security guarding");
    expect(findConflicts([shift]).map((x) => x.kind)).toEqual(["licence_missing"]);
    expect(findConflicts([shift], [{ employeeId: "e1", kind: "SIA Door Supervisor", expiresOn: "2027-01-01" }])).toEqual([]);
    expect(findConflicts([shift], [{ employeeId: "e1", kind: "SIA Security Guard", expiresOn: "2026-12-09" }]).map((x) => x.kind)).toEqual(["licence_expired"]);
  });
  it("warns over 48 hours in a week", () => {
    const week = [0, 1, 2, 3, 4].map((d) => s(`d${d}`, "e1", `${addDays("2026-11-30", d)}T06:00Z`, `${addDays("2026-11-30", d)}T18:00Z`));
    expect(findConflicts(week).some((x) => x.kind === "over_48")).toBe(true);
  });
});

describe("pay", () => {
  const rules = [{ appliesTo: "Base rate", rate: 12 }, { appliesTo: "Night", multiplier: 1.5 }, { appliesTo: "Bank holiday", multiplier: 2 }, { appliesTo: "Weekend", multiplier: 1.25 }];
  it("pays base hours at the base rate, less breaks", () => {
    const [l] = calculatePay([{ employeeId: "e1", clockIn: iso("2026-12-01T09:00Z"), clockOut: iso("2026-12-01T17:30Z"), breakMinutes: 30 }], rules);
    expect(l).toMatchObject({ hours: 8, baseHours: 8, gross: 96 });
  });
  it("pays nights at the night multiplier", () => {
    const [l] = calculatePay([{ employeeId: "e1", clockIn: iso("2026-12-01T20:00Z"), clockOut: iso("2026-12-02T00:00Z") }], rules);
    expect(l).toMatchObject({ hours: 4, baseHours: 2, nightHours: 2, gross: 2 * 12 + 2 * 18 });
  });
  it("uses the highest multiplier on bank holidays, not stacked", () => {
    const [l] = calculatePay([{ employeeId: "e1", clockIn: iso("2026-12-25T22:00Z"), clockOut: iso("2026-12-25T23:00Z") }], rules, { bankHolidays: bankHolidays("Scotland") });
    expect(l).toMatchObject({ bankHolidayHours: 1, gross: 24 });
  });
  it("knows St Andrew's Day is a Scottish holiday only", () => {
    expect(bankHolidays("Scotland").has("2026-11-30")).toBe(true);
    expect(bankHolidays("England and Wales").has("2026-11-30")).toBe(false);
  });
  it("adds overtime after the weekly threshold and per-employee rates", () => {
    const [l] = calculatePay([{ employeeId: "e1", clockIn: iso("2026-12-01T08:00Z"), clockOut: iso("2026-12-01T12:00Z") }], [...rules, { appliesTo: "Overtime", multiplier: 1.5 }], { overtimeAfterHours: 2, employeeRates: new Map([["e1", 10]]) });
    expect(l).toMatchObject({ hours: 4, overtimeHours: 2, rate: 10, gross: 20 + 30 });
  });
  it("adds site premiums only at that site", () => {
    const r = [...rules, { appliesTo: "Site premium", rate: 1, siteId: "s1" }];
    const [a] = calculatePay([{ employeeId: "e1", siteId: "s1", clockIn: iso("2026-12-01T09:00Z"), clockOut: iso("2026-12-01T10:00Z") }], r);
    const [b] = calculatePay([{ employeeId: "e1", siteId: "s2", clockIn: iso("2026-12-01T09:00Z"), clockOut: iso("2026-12-01T10:00Z") }], r);
    expect([a!.gross, b!.gross]).toEqual([13, 12]);
  });
  it("exports formula-safe CSV", () => {
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(payCsv([{ employeeId: "e1", hours: 1, baseHours: 1, nightHours: 0, weekendHours: 0, bankHolidayHours: 0, overtimeHours: 0, premium: 0, rate: 12, gross: 12 }], () => "Khan, Aisha")).toContain('"Khan, Aisha",1,1');
  });
  it("invoices delivered hours with VAT", () => {
    expect(invoiceFromHours([{ employeeId: "e1", clockIn: iso("2026-12-01T06:00Z"), clockOut: iso("2026-12-01T18:00Z") }], 21.5)).toEqual({ hours: 12, net: 258, vat: 51.6, total: 309.6, entries: 1 });
  });
});

describe("welfare escalation", () => {
  const now = new Date("2026-12-01T10:20:00Z");
  it("moves overdue checks to missed then escalated", () => {
    expect(welfareMoves([
      { id: "a", status: "due", dueAt: "2026-12-01T10:14:00Z" },
      { id: "b", status: "due", dueAt: "2026-12-01T10:00:00Z" },
      { id: "c", status: "missed", dueAt: "2026-12-01T10:05:00Z" },
      { id: "d", status: "due", dueAt: "2026-12-01T10:18:00Z" },
      { id: "e", status: "due", dueAt: "2026-12-01T10:00:00Z", answeredAt: "2026-12-01T10:01:00Z" },
    ], now)).toEqual([{ id: "a", to: "missed" }, { id: "b", to: "missed" }, { id: "b", to: "escalated" }, { id: "c", to: "escalated" }]);
  });
});

describe("alerts", () => {
  it("lists expired licences, escalations and approvals, most urgent first", () => {
    const a = computeAlerts({
      now: new Date("2026-12-01T12:00:00Z"), userId: "u",
      licences: [{ id: "l1", data: { employee_id: "e1", kind: "SIA Door Supervisor", expires_on: "2026-11-20", checked_on_register: true } }, { id: "l2", data: { employee_id: "e1", kind: "First aid at work", expires_on: "2026-12-20" } }],
      welfare: [{ id: "w1", status: "escalated", data: { officer_name: "Ross", due_at: "2026-12-01T10:00:00Z" } }],
      timeEntries: [{ id: "t1", status: "submitted", data: { employee_id: "e1", clock_in: "2026-11-30T06:00:00Z" } }],
      approves: { time: true }, names: new Map([["e1", "Aisha Khan"]]),
    });
    expect(a.map((x) => x.key)).toEqual(["licence:l1", "welfare:w1", "licence:l2", "time:t1"]);
    expect(a[0]!.title).toContain("Aisha Khan");
  });
  it("hides approvals from people who cannot approve", () => {
    expect(computeAlerts({ userId: "u", timeEntries: [{ id: "t1", status: "submitted", data: {} }] })).toEqual([]);
  });
});

describe("files", () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  it("takes the type from the contents, not the name", () => {
    expect(checkUpload("photo.jpg", 10, new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1]))).toMatchObject({ ok: true, type: "application/pdf" });
    expect(checkUpload("run.exe", 10, new Uint8Array([0x4d, 0x5a, 0, 0]))).toMatchObject({ ok: false });
    expect(checkUpload("notes.txt", 5, enc("hello"))).toMatchObject({ ok: true, type: "text/plain" });
  });
  it("rejects empty and oversized files", () => {
    expect(checkUpload("a.txt", 0, enc("")).ok).toBe(false);
    expect(checkUpload("a.txt", 5e6, enc("x")).ok).toBe(false);
  });
  it("cleans file names", () => {
    expect(cleanFileName("../../etc/pass wd<script>.pdf")).toBe("pass wd_script_.pdf");
    expect(cleanFileName("..hidden")).toBe("hidden");
  });
  it("blocks the EICAR test file", () => {
    expect(builtInScan(enc("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*")).status).toBe("blocked");
    expect(builtInScan(enc("hello")).status).toBe("clean");
  });
});
