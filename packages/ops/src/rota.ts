/**
 * Rota conflict checks. Run when a shift is saved and when the week grid is drawn.
 * Double booking blocks a save; the rest are warnings a supervisor can accept.
 */
import { hoursBetween, mondayOf, ukParts } from "./time.ts";

export interface RotaShift {
  id: string;
  employeeId: string | null;
  siteId: string;
  post: string;
  startsAt: string;
  endsAt: string;
  status?: string | null;
  /** Licence the post needs, e.g. "Door supervision" (from Sites › Posts). */
  licence?: string | null;
}
export interface HeldLicence { employeeId: string; kind: string; expiresOn: string }

export type ConflictKind = "double_booked" | "short_rest" | "licence_missing" | "licence_expired" | "over_48";
export interface Conflict { shiftId: string; kind: ConflictKind; blocking: boolean; message: string }

/** Minimum daily rest between shifts (Working Time Regulations 1998, reg. 10). */
export const MIN_REST_HOURS = 11;
/** Average weekly limit unless the officer has opted out (reg. 4). Shown as a warning. */
export const WEEKLY_LIMIT_HOURS = 48;

/** SIA licence types that allow each post. A door supervisor licence also covers security guarding. */
export const LICENCE_COVERS: Record<string, readonly string[]> = {
  "Door supervision": ["SIA Door Supervisor"],
  "Security guarding": ["SIA Security Guard", "SIA Door Supervisor"],
  CCTV: ["SIA CCTV"],
  "Close protection": ["SIA Close Protection"],
  None: [],
};

const overlaps = (a: RotaShift, b: RotaShift) => a.startsAt < b.endsAt && b.startsAt < a.endsAt;

export function findConflicts(shifts: readonly RotaShift[], licences: readonly HeldLicence[] = []): Conflict[] {
  const out: Conflict[] = [];
  const live = shifts.filter((s) => s.status !== "cancelled" && s.employeeId);
  const byEmp = new Map<string, RotaShift[]>();
  for (const s of live) (byEmp.get(s.employeeId!) ?? byEmp.set(s.employeeId!, []).get(s.employeeId!)!).push(s);

  for (const list of byEmp.values()) {
    list.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    for (let i = 0; i < list.length; i++) {
      const s = list[i]!;
      for (let j = i + 1; j < list.length && list[j]!.startsAt < s.endsAt; j++) {
        if (overlaps(s, list[j]!)) {
          out.push({ shiftId: s.id, kind: "double_booked", blocking: true, message: `Double booked with ${list[j]!.post} at the same time.` });
          out.push({ shiftId: list[j]!.id, kind: "double_booked", blocking: true, message: `Double booked with ${s.post} at the same time.` });
        }
      }
      const next = list[i + 1];
      if (next && next.startsAt >= s.endsAt) {
        const rest = hoursBetween(s.endsAt, next.startsAt);
        if (rest < MIN_REST_HOURS) out.push({ shiftId: next.id, kind: "short_rest", blocking: false, message: `Only ${Math.round(rest * 10) / 10} hours rest since the previous shift (minimum ${MIN_REST_HOURS}).` });
      }
    }
    const weeks = new Map<string, { hours: number; last: RotaShift }>();
    for (const s of list) {
      const w = mondayOf(s.startsAt);
      const cur = weeks.get(w) ?? { hours: 0, last: s };
      cur.hours += hoursBetween(s.startsAt, s.endsAt); cur.last = s;
      weeks.set(w, cur);
    }
    for (const { hours, last } of weeks.values()) {
      if (hours > WEEKLY_LIMIT_HOURS) out.push({ shiftId: last.id, kind: "over_48", blocking: false, message: `${Math.round(hours)} hours this week, over the ${WEEKLY_LIMIT_HOURS}-hour limit unless they have opted out.` });
    }
  }

  for (const s of live) {
    const need = LICENCE_COVERS[s.licence ?? "None"] ?? [];
    if (!need.length) continue;
    const day = ukParts(s.startsAt).date;
    const held = licences.filter((l) => l.employeeId === s.employeeId && need.includes(l.kind));
    if (!held.length) out.push({ shiftId: s.id, kind: "licence_missing", blocking: false, message: `Needs ${need.join(" or ")}; none on record.` });
    else if (!held.some((l) => l.expiresOn >= day)) out.push({ shiftId: s.id, kind: "licence_expired", blocking: false, message: `${held[0]!.kind} licence expired before this shift.` });
  }
  return out;
}

/** Conflicts a new or edited shift would cause, against the rest of the rota. */
export function conflictsFor(shift: RotaShift, others: readonly RotaShift[], licences: readonly HeldLicence[] = []): Conflict[] {
  return findConflicts([...others.filter((o) => o.id !== shift.id), shift], licences).filter((c) => c.shiftId === shift.id);
}
