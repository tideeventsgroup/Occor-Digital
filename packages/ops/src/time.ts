/** UK (Europe/London) calendar helpers. Shift, pay and alert rules all work in UK local time. */
const TZ = "Europe/London";
const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false,
});
const DOW: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export interface UkParts { date: string; hour: number; minute: number; isoDay: number }

/** Local date (YYYY-MM-DD), hour, minute and ISO weekday (1 = Monday) in the UK. */
export function ukParts(d: Date | string | number): UkParts {
  const p = fmt.formatToParts(new Date(d));
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const hour = Number(g("hour")) % 24;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, hour, minute: Number(g("minute")), isoDay: DOW[g("weekday")] ?? 1 };
}

/** Add whole days to a YYYY-MM-DD date. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday of the UK week containing the moment or date. */
export function mondayOf(d: Date | string): string {
  const p = typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? { date: d, isoDay: ((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7) + 1 } : ukParts(d);
  return addDays(p.date, 1 - p.isoDay);
}

export const weekDates = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

export const hoursBetween = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 36e5;
export const round2 = (n: number) => Math.round(n * 100) / 100;
