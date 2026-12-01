/**
 * Welfare escalation. A check not answered within GRACE minutes of being due is missed;
 * a missed check not answered within ESCALATE minutes more is escalated to the supervisor.
 * The same rule runs in SQL (app_private.run_welfare_escalation, every minute via pg_cron).
 */
export const WELFARE_GRACE_MINUTES = 5;
export const WELFARE_ESCALATE_MINUTES = 10;

export interface WelfareLite { id: string; status?: string | null; dueAt: string; answeredAt?: string | null }

export function welfareMoves(checks: readonly WelfareLite[], now = new Date()): { id: string; to: "missed" | "escalated" }[] {
  const t = now.getTime();
  const out: { id: string; to: "missed" | "escalated" }[] = [];
  for (const c of checks) {
    if (c.answeredAt) continue;
    const late = (t - new Date(c.dueAt).getTime()) / 60000;
    if (c.status === "due" && late >= WELFARE_GRACE_MINUTES + WELFARE_ESCALATE_MINUTES) out.push({ id: c.id, to: "missed" }, { id: c.id, to: "escalated" });
    else if (c.status === "due" && late >= WELFARE_GRACE_MINUTES) out.push({ id: c.id, to: "missed" });
    else if (c.status === "missed" && late >= WELFARE_GRACE_MINUTES + WELFARE_ESCALATE_MINUTES) out.push({ id: c.id, to: "escalated" });
  }
  return out;
}
