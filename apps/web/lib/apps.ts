import { MODULES, type OccurModule } from "@occur/modules";
import type { RoleKey } from "@occur/permissions";
import type { AppAccess } from "./data/types";

/** Is this role allowed to open the app? Organisation override first, then the module default. */
export function roleCanOpen(m: OccurModule, role: RoleKey, access: AppAccess): boolean {
  const o = access[m.key]?.[role];
  if (m.key === "control" && (role === "owner" || role === "company_admin")) return true; // never lock admins out
  return o ?? m.defaultRoles.includes(role);
}

export function appsFor(roles: readonly RoleKey[], access: AppAccess): OccurModule[] {
  return MODULES.filter((m) => roles.some((r) => roleCanOpen(m, r, access)));
}

export const appHref = (org: string, m: OccurModule) =>
  m.key === "occurrence" ? `/o/${org}/occurrence` : m.key === "control" ? `/o/${org}/control` : `/o/${org}/apps/${m.key}`;
