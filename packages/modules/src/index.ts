/**
 * The OCCUR module registry: 20 modules plus the Control Centre.
 * Mirrors APPS in design/occur-shell.js (v3.0 module map). Do not merge modules.
 * `defaultRoles` is the starting app-access matrix; organisations change it in
 * Control Centre > App access (table `app_access`).
 */
import type { RoleKey } from "@occur/permissions";

export type ModuleCategory = "workforce" | "ops" | "comms" | "mgmt" | "admin";
export type ModuleStatus = "available" | "coming_soon";

export interface OccurModule {
  key: string;
  name: string;
  icon: string;
  category: ModuleCategory;
  /** Short line under the tile name on the Launchpad. */
  line: string;
  description: string;
  /** Tile colour (white-label can replace it with the brand colour). */
  colour: string;
  defaultRoles: RoleKey[];
  features: string[];
  status: ModuleStatus;
}

export const CATEGORIES: Record<ModuleCategory, string> = {
  "workforce": "Workforce",
  "ops": "Operations",
  "comms": "Communications",
  "mgmt": "Management",
  "admin": "Administration"
};

// Every module now has screens (v0.2). Keep the status field so a future module can ship as coming_soon.

const RAW: Omit<OccurModule, "status">[] = [
  {
    "key": "workforce",
    "name": "Workforce",
    "icon": "m-workforce",
    "category": "workforce",
    "line": "Manage your team",
    "description": "Employee records, performance, leave and absence.",
    "colour": "#7026C9",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor"
    ],
    "features": [
      "Employee profiles, employment details and history",
      "Performance notes and reviews",
      "Leave and absence requests and approvals"
    ]
  },
  {
    "key": "scheduling",
    "name": "Scheduling",
    "icon": "m-scheduling",
    "category": "workforce",
    "line": "Plan and roster",
    "description": "Site rotas, open shifts, swaps and staff matching.",
    "colour": "#2563EB",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor",
      "officer"
    ],
    "features": [
      "Site-by-site rotas, recurring and rotating patterns",
      "Open shifts, swaps and cover requests",
      "Suggests suitable officers and explains why others are unsuitable"
    ]
  },
  {
    "key": "attendance",
    "name": "Attendance",
    "icon": "m-attendance",
    "category": "workforce",
    "line": "Track attendance",
    "description": "Clock-ins, site checks, exceptions and timesheets.",
    "colour": "#0D9488",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor",
      "officer"
    ],
    "features": [
      "Phone and browser clock-in and clock-out",
      "Configurable location, site Wi-Fi and device checks",
      "Late, missed and unscheduled attendance alerts",
      "Timesheets (planned)"
    ]
  },
  {
    "key": "payroll",
    "name": "Payroll",
    "icon": "m-payroll",
    "category": "workforce",
    "line": "Calculate pay",
    "description": "Pay rules, pay periods, gross pay and exports.",
    "colour": "#15803D",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager"
    ],
    "features": [
      "Site, role, night, weekend and bank holiday rates",
      "Overtime, premiums and break deductions",
      "Approved hours exported to your payroll provider"
    ]
  },
  {
    "key": "recruitment",
    "name": "Recruitment",
    "icon": "m-recruitment",
    "category": "workforce",
    "line": "Hire and onboard",
    "description": "Hiring, BS 7858 vetting and onboarding.",
    "colour": "#DB2777",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager"
    ],
    "features": [
      "Vacancies and applicants",
      "Screening and vetting checklist",
      "Onboarding into Workforce"
    ]
  },
  {
    "key": "operations",
    "name": "Operations",
    "icon": "m-operations",
    "category": "ops",
    "line": "Control room",
    "description": "Control room overview, live board and handovers.",
    "colour": "#1E3A8A",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor"
    ],
    "features": [
      "Who is on duty, late or missing, across every site",
      "Digital handovers with acknowledgement",
      "Service delivery checks against the contract (planned)"
    ]
  },
  {
    "key": "incidents",
    "name": "Incidents",
    "icon": "m-incidents",
    "category": "ops",
    "line": "Report and manage",
    "description": "Report, review and share incidents.",
    "colour": "#E4572E",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor",
      "officer",
      "investigator"
    ],
    "features": [
      "Structured incident reports with timelines",
      "Escalate from an occurrence entry",
      "Approved client summaries"
    ]
  },
  {
    "key": "occurrence",
    "name": "Occurrence",
    "icon": "m-occurrence",
    "category": "ops",
    "line": "Digital logbook",
    "description": "The digital occurrence book for every site.",
    "colour": "#3730A3",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor",
      "officer"
    ],
    "features": [
      "Numbered, time-stamped, locked entries",
      "Amendments shown beside the original",
      "Supervisor review queue"
    ]
  },
  {
    "key": "investigations",
    "name": "Investigations",
    "icon": "m-investigations",
    "category": "ops",
    "line": "Manage cases",
    "description": "Cases, evidence and chain of custody.",
    "colour": "#7E22CE",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor",
      "investigator"
    ],
    "features": [
      "Link incidents to a case",
      "Private evidence with access logs",
      "Findings and closure"
    ]
  },
  {
    "key": "patrols",
    "name": "Patrols",
    "icon": "m-patrols",
    "category": "ops",
    "line": "Plan and monitor",
    "description": "Patrol routes, checkpoints and tours.",
    "colour": "#15803D",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor"
    ],
    "features": [
      "Routes and checkpoints",
      "Tour completion and missed checkpoints"
    ]
  },
  {
    "key": "welfare",
    "name": "Welfare",
    "icon": "m-welfare",
    "category": "ops",
    "line": "Officer safety",
    "description": "Lone worker checks and SOS.",
    "colour": "#0F9F9A",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor"
    ],
    "features": [
      "Scheduled welfare checks",
      "Escalation when a check is missed"
    ]
  },
  {
    "key": "sites",
    "name": "Sites",
    "icon": "m-sites",
    "category": "ops",
    "line": "Manage sites",
    "description": "Sites, posts, instructions and coverage.",
    "colour": "#4338CA",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor",
      "officer"
    ],
    "features": [
      "Site details, contacts and access",
      "Versioned site instructions that officers acknowledge",
      "Posts and required cover"
    ]
  },
  {
    "key": "assets",
    "name": "Assets",
    "icon": "m-assets",
    "category": "ops",
    "line": "Manage equipment",
    "description": "Radios, keys, body-worn cameras and vehicles.",
    "colour": "#EA580C",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor"
    ],
    "features": [
      "Asset register",
      "Issue and return at handover"
    ]
  },
  {
    "key": "connect",
    "name": "Connect",
    "icon": "m-connect",
    "category": "comms",
    "line": "Communicate",
    "description": "Chat, teams, channels, meetings and calls.",
    "colour": "#7C3AED",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor",
      "officer",
      "investigator",
      "client_admin",
      "client_user"
    ],
    "features": [
      "Direct and group chat",
      "Teams and channels for departments and sites",
      "Meetings, with voice and video later"
    ]
  },
  {
    "key": "documents",
    "name": "Documents",
    "icon": "m-documents",
    "category": "comms",
    "line": "Share and store",
    "description": "Policies, site instructions, announcements and company files.",
    "colour": "#1D4ED8",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor"
    ],
    "features": [
      "Company announcements with read receipts",
      "Company policies and documents (planned)",
      "Permission-controlled file library (planned)"
    ]
  },
  {
    "key": "contracts",
    "name": "Contracts",
    "icon": "m-contracts",
    "category": "mgmt",
    "line": "Manage contracts",
    "description": "Contracts, service levels and charge rates.",
    "colour": "#D97706",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager"
    ],
    "features": [
      "Contracted hours and posts per site",
      "Service levels and charge rates"
    ]
  },
  {
    "key": "finance",
    "name": "Finance",
    "icon": "m-finance",
    "category": "mgmt",
    "line": "Billing and reporting",
    "description": "Labour budget, billing and margin.",
    "colour": "#166534",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager"
    ],
    "features": [
      "Labour budget against the rota",
      "Billing from delivered hours (planned)",
      "Site and contract margin (planned)"
    ]
  },
  {
    "key": "clients",
    "name": "Clients",
    "icon": "m-clients",
    "category": "mgmt",
    "line": "Client management",
    "description": "Clients, contacts and what you share with them.",
    "colour": "#2563EB",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager"
    ],
    "features": [
      "Client records and contacts",
      "Controls for the client portal"
    ]
  },
  {
    "key": "compliance",
    "name": "Compliance",
    "icon": "m-compliance",
    "category": "mgmt",
    "line": "Stay compliant",
    "description": "Licences, audit, retention, inspections and risk.",
    "colour": "#16A34A",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor"
    ],
    "features": [
      "SIA licence, training and right-to-work records with expiry reminders",
      "Audit history, retention and risk register",
      "Site inspections and quality checks (planned)"
    ]
  },
  {
    "key": "analytics",
    "name": "Analytics",
    "icon": "m-analytics",
    "category": "mgmt",
    "line": "View insights",
    "description": "Operational and workforce reports.",
    "colour": "#6D28D9",
    "defaultRoles": [
      "owner",
      "company_admin",
      "operations_manager",
      "supervisor",
      "investigator"
    ],
    "features": [
      "Incident, site and officer activity reports",
      "Workforce reports: hours, cover and compliance",
      "PDF, CSV and Excel exports"
    ]
  },
  {
    "key": "control",
    "name": "Control Centre",
    "icon": "m-control",
    "category": "admin",
    "line": "Users, roles and access",
    "description": "Users, roles, application access, security and branding.",
    "colour": "#32105C",
    "defaultRoles": [
      "owner",
      "company_admin"
    ],
    "features": [
      "Who can open each application, by role, team or person",
      "Users, roles and multi-factor sign-in",
      "Company branding, settings and integrations"
    ]
  }
];

export const MODULES: OccurModule[] = RAW.map((m) => ({
  ...m,
  status: "available",
}));

export const moduleByKey = (key: string) => MODULES.find((m) => m.key === key);

/** Modules a set of roles can open by default, before organisation overrides. */
export function defaultModulesFor(roles: readonly RoleKey[]): OccurModule[] {
  return MODULES.filter((m) => m.defaultRoles.some((r) => roles.includes(r)));
}
