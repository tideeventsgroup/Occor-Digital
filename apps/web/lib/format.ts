const tz = "Europe/London";
export const time = (iso: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
export const dateTime = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
export const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: tz }).format(new Date(iso));
/** Value for <input type="datetime-local"> in UK time. */
export const localInput = (d = new Date()) => {
  const p = new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
};
/** Minutes UK time is ahead of UTC at a moment (0 in winter, 60 in summer). */
const ukOffset = (d: Date) => {
  const n = new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = n.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
};
/** Parse a datetime-local value entered in UK time into an ISO string. */
export function fromLocalInput(v: string): string {
  const [d, t] = v.split("T");
  const [y, mo, da] = (d ?? "").split("-").map(Number);
  const [h, mi] = (t ?? "").split(":").map(Number);
  const guess = Date.UTC(y!, mo! - 1, da!, h!, mi!);
  return new Date(guess - ukOffset(new Date(guess)) * 60_000).toISOString();
}
