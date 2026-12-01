import "server-only";
import { bankHolidays, calculatePay, inPeriod } from "@occur/ops";
import { repo } from "./session";

/** Approved time records in the pay run's period, priced with the pay rules. Shared by the page, the action and the CSV. */
export async function payLines(orgId: string, run: { data: Record<string, unknown> }) {
  const r = await repo();
  const from = String(run.data.period_start), to = String(run.data.period_end);
  const [times, rules, employees] = await Promise.all([
    r.listRecords(orgId, "time_entries", { status: "approved", limit: 10000 }),
    r.listRecords(orgId, "pay_rates", { limit: 500 }),
    r.listRecords(orgId, "employees", { limit: 5000 }),
  ]);
  const entries = times.filter((t) => t.data.employee_id && t.data.clock_out && inPeriod(String(t.data.clock_in), from, to)).map((t) => ({
    employeeId: String(t.data.employee_id), siteId: t.siteId, clockIn: String(t.data.clock_in), clockOut: String(t.data.clock_out), breakMinutes: Number(t.data.break_minutes ?? 0),
  }));
  const lines = calculatePay(entries, rules.map((x) => ({ appliesTo: String(x.data.applies_to ?? ""), rate: x.data.rate as number | null, multiplier: x.data.multiplier as number | null, siteId: (x.data.site_id_ref as string) ?? null })), {
    bankHolidays: bankHolidays(run.data.bank_holidays as string),
    overtimeAfterHours: run.data.overtime_after ? Number(run.data.overtime_after) : 48,
    employeeRates: new Map(employees.filter((x) => x.data.hourly_rate).map((x) => [x.id, Number(x.data.hourly_rate)])),
  });
  const names = new Map(employees.map((x) => [x.id, String(x.data.full_name)]));
  return { lines: lines.sort((a, b) => (names.get(a.employeeId) ?? "").localeCompare(names.get(b.employeeId) ?? "")), names, hasBaseRate: rules.some((x) => x.data.applies_to === "Base rate" && x.data.rate) };
}

