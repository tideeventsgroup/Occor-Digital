/** Roles and scopes, shared by the permission catalogue and the entity model. */
export const ROLES = [
  "owner",
  "company_admin",
  "operations_manager",
  "supervisor",
  "investigator",
  "officer",
  "client_admin",
  "client_user",
] as const;
export type RoleKey = (typeof ROLES)[number];

export const ROLE_LABELS: Record<RoleKey, string> = {
  owner: "Owner",
  company_admin: "Company admin",
  operations_manager: "Operations manager",
  supervisor: "Supervisor",
  investigator: "Investigator",
  officer: "Security officer",
  client_admin: "Client admin",
  client_user: "Client user",
};

/** Where a granted permission applies. */
export type Scope = "org" | "site" | "own" | "case" | "client";

export type Grant = Partial<Record<RoleKey, Scope>>;
