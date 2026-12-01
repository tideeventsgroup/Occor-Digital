/**
 * Pay calculation from approved time records and pay rules.
 * Each minute worked is paid at the base rate times the highest multiplier that applies
 * (bank holiday, weekend, night 22:00–06:00, overtime over the weekly threshold). Multipliers do not stack.
 * Site premiums add a fixed amount per hour at that site. Breaks are unpaid.
 */
import { round2, ukParts, mondayOf } from "./time.ts";

export interface PayEntry { employeeId: string; siteId?: string | null; clockIn: string; clockOut: string; breakMinutes?: number | null }
export interface PayRule { appliesTo: string; rate?: number | null; multiplier?: number | null; siteId?: string | null }
export interface PayOptions {
  bankHolidays?: ReadonlySet<string>;
  /** Per-employee hourly rate; falls back to the "Base rate" rule. */
  employeeRates?: ReadonlyMap<string, number>;
  overtimeAfterHours?: number;
  nightStart?: number;
  nightEnd?: number;
}
export interface PayLine {
  employeeId: string;
  hours: number;
  baseHours: number;
  nightHours: number;
  weekendHours: number;
  bankHolidayHours: number;
  overtimeHours: number;
  premium: number;
  rate: number;
  gross: number;
}

export function calculatePay(entries: readonly PayEntry[], rules: readonly PayRule[], o: PayOptions = {}): PayLine[] {
  const baseRule = rules.find((r) => r.appliesTo === "Base rate" && r.rate);
  const mult = (k: string) => Math.max(1, ...rules.filter((r) => r.appliesTo === k && r.multiplier).map((r) => Number(r.multiplier)));
  const M = { night: mult("Night"), weekend: mult("Weekend"), bank: mult("Bank holiday"), overtime: mult("Overtime") };
  const nightStart = o.nightStart ?? 22, nightEnd = o.nightEnd ?? 6, otAfter = (o.overtimeAfterHours ?? 48) * 60;
  const lines = new Map<string, PayLine & { pay: number; weekMinutes: Map<string, number> }>();

  const sorted = [...entries].filter((e) => e.clockOut > e.clockIn).sort((a, b) => a.clockIn.localeCompare(b.clockIn));
  for (const e of sorted) {
    const rate = o.employeeRates?.get(e.employeeId) ?? Number(baseRule?.rate ?? 0);
    const L = lines.get(e.employeeId) ?? lines.set(e.employeeId, {
      employeeId: e.employeeId, hours: 0, baseHours: 0, nightHours: 0, weekendHours: 0, bankHolidayHours: 0, overtimeHours: 0,
      premium: 0, rate, gross: 0, pay: 0, weekMinutes: new Map(),
    }).get(e.employeeId)!;
    const start = new Date(e.clockIn).getTime(), end = new Date(e.clockOut).getTime();
    const worked = Math.round((end - start) / 60000);
    const paidShare = worked > 0 ? Math.max(0, worked - (e.breakMinutes ?? 0)) / worked : 0;
    const premium = rules.filter((r) => r.appliesTo === "Site premium" && r.rate && (!r.siteId || r.siteId === e.siteId)).reduce((s, r) => s + Number(r.rate), 0);
    let cache = { hourKey: -1, p: ukParts(start) };
    for (let t = start; t < end; t += 60000) {
      const hk = Math.floor(t / 36e5);
      if (hk !== cache.hourKey) cache = { hourKey: hk, p: ukParts(t) };
      const p = cache.p;
      const wk = mondayOf(p.date);
      const wm = (L.weekMinutes.get(wk) ?? 0) + 1;
      L.weekMinutes.set(wk, wm);
      const bank = !!o.bankHolidays?.has(p.date), weekend = p.isoDay >= 6, night = p.hour >= nightStart || p.hour < nightEnd, ot = wm > otAfter;
      const m = Math.max(1, bank ? M.bank : 1, weekend ? M.weekend : 1, night ? M.night : 1, ot ? M.overtime : 1);
      const share = paidShare / 60;
      if (bank) L.bankHolidayHours += share; else if (weekend) L.weekendHours += share; else if (night) L.nightHours += share; else L.baseHours += share;
      if (ot) L.overtimeHours += share;
      L.hours += share;
      L.pay += share * (rate * m + premium);
      L.premium += share * premium;
    }
  }
  return [...lines.values()].map(({ pay, weekMinutes: _w, ...l }) => ({
    ...l, hours: round2(l.hours), baseHours: round2(l.baseHours), nightHours: round2(l.nightHours), weekendHours: round2(l.weekendHours),
    bankHolidayHours: round2(l.bankHolidayHours), overtimeHours: round2(l.overtimeHours), premium: round2(l.premium), gross: round2(pay),
  }));
}

export const payTotals = (lines: readonly PayLine[]) => ({ hours: round2(lines.reduce((s, l) => s + l.hours, 0)), gross: round2(lines.reduce((s, l) => s + l.gross, 0)) });

/** Payroll export as CSV. Cells that start with = + - @ are prefixed so spreadsheets do not run them. */
export function payCsv(lines: readonly PayLine[], name: (employeeId: string) => string): string {
  const head = ["Employee", "Hours", "Base hours", "Night hours", "Weekend hours", "Bank holiday hours", "Overtime hours", "Hourly rate", "Site premium", "Gross pay"];
  const rows = lines.map((l) => [name(l.employeeId), l.hours, l.baseHours, l.nightHours, l.weekendHours, l.bankHolidayHours, l.overtimeHours, l.rate.toFixed(2), l.premium.toFixed(2), l.gross.toFixed(2)]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/* ---------------- invoices ---------------- */
export interface InvoiceCalc { hours: number; net: number; vat: number; total: number; entries: number }
export const VAT_RATE = 0.2;

/** Hours delivered at a site in a period (approved time records only), charged at the contract rate. */
export function invoiceFromHours(entries: readonly PayEntry[], chargeRate: number, vatRate = VAT_RATE): InvoiceCalc {
  const done = entries.filter((e) => e.clockOut > e.clockIn);
  const minutes = done.reduce((s, e) => s + Math.max(0, (new Date(e.clockOut).getTime() - new Date(e.clockIn).getTime()) / 60000 - (e.breakMinutes ?? 0)), 0);
  const hours = round2(minutes / 60);
  const net = round2(hours * chargeRate);
  const vat = round2(net * vatRate);
  return { hours, net, vat, total: round2(net + vat), entries: done.length };
}

/** True when a time record falls inside a period (by UK clock-in date, inclusive). */
export const inPeriod = (clockIn: string, from: string, to: string) => { const d = ukParts(clockIn).date; return d >= from && d <= to; };
