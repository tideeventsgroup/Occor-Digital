import type { BrandConfig } from "@occur/branding";
import type { Actor, RecordData, RoleKey } from "@occur/permissions";

export interface Organisation {
  id: string;
  slug: string;
  name: string;
}

export interface Member {
  id: string;
  organisationId: string;
  userId: string;
  name: string;
  email?: string | null;
  roles: RoleKey[];
  status: "active" | "suspended" | "deactivated";
  /** Sites the person works at. For client users: their client's sites. */
  siteIds: string[];
  /** Client users belong to one client. */
  clientId?: string | null;
  /** Investigation cases assigned to the person. */
  caseIds: string[];
}

export interface Attachment {
  id: string;
  entity: string;
  recordId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  /** pending: not yet scanned (cannot be downloaded); blocked: malware found. */
  scanStatus: "pending" | "clean" | "blocked";
  scanner?: string | null;
  uploadedByName?: string | null;
  createdAt: string;
}

export interface NewAttachment {
  entity: string;
  recordId: string;
  fileName: string;
  contentType: string;
  bytes: Uint8Array;
  sha256: string;
  scan: { status: "pending" | "clean" | "blocked"; scanner: string };
}

export interface Invitation {
  id: string;
  email: string;
  roles: RoleKey[];
  siteIds: string[];
  clientId?: string | null;
  employeeId?: string | null;
  status: "pending" | "accepted" | "revoked";
  invitedByName?: string | null;
  createdAt: string;
  acceptedAt?: string | null;
  clerkInvitationId?: string | null;
  /** Demo mode only: the link the person opens to accept (Clerk emails it in live mode). */
  demoLink?: string | null;
}
export interface NewInvitation { email: string; roles: RoleKey[]; siteIds: string[]; clientId?: string | null; employeeId?: string | null; clerkInvitationId?: string | null }

/** What a client user sees: client summaries only, never officers' full reports. */
export interface PortalData {
  client: { id: string; name: string };
  sites: { id: string; name: string; address?: string | null }[];
  incidents: { id: string; reference: string | null; siteId: string; category: string; severity: string; occurredAt: string; status: string; summary: string | null }[];
  enquiries: { id: string; reference: string | null; subject: string; body: string; answer: string | null; status: string; createdAt: string }[];
  stats: { hours30d: number; patrols30d: number; incidents30d: number };
}

export interface Site {
  id: string;
  name: string;
  code?: string | null;
}

export interface Book {
  id: string;
  siteId: string;
  siteName: string;
  name: string;
  nextEntryNo: number;
}

export const CATEGORIES = {
  patrol: "Patrol activity",
  visitor: "Visitor",
  alarm: "Alarm",
  fire_safety: "Fire and safety",
  handover: "Handover",
  incident: "Incident",
  maintenance: "Maintenance",
  other: "Other",
} as const;
export type Category = keyof typeof CATEGORIES;

export interface Entry {
  id: string;
  bookId: string;
  siteId: string;
  entryNo: number;
  category: Category;
  body: string;
  occurredAt: string;
  recordedAt: string;
  authorUserId: string;
  authorName: string;
  contentHash: string;
  chainHash: string;
  amendments: number;
  reviewed: boolean;
}

export interface Amendment {
  id: string;
  reason: string;
  body: string;
  authorName: string;
  createdAt: string;
}

export interface Review {
  id: string;
  reviewerName: string;
  comment?: string | null;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  action: string;
  actor: string;
  recordType?: string | null;
  recordId?: string | null;
  createdAt: string;
  hash: string;
}

export interface BrandingAdmin {
  published: BrandConfig;
  draft: BrandConfig | null;
  version: number;
  publishedAt?: string | null;
  history: { version: number; publishedAt: string; publishedBy?: string | null }[];
}

/** A record in any module table (see ENTITIES in @occur/permissions). */
export interface RecordRow {
  id: string;
  entity: string;
  siteId?: string | null;
  reference?: string | null;
  status?: string | null;
  archived: boolean;
  createdBy: string;
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
  data: RecordData;
}

export interface ListOptions {
  siteId?: string;
  status?: string;
  q?: string;
  archived?: boolean;
  /** Only records whose ref field equals this id, e.g. { field: "client_id", id }. */
  where?: { field: string; id: string };
  limit?: number;
}

/** app_key -> role -> enabled. Missing = module default. */
export type AppAccess = Record<string, Partial<Record<RoleKey, boolean>>>;

export interface Viewer {
  userId: string;
  name: string;
  email?: string | null;
  org: Organisation;
  member: Member;
  actor: Actor;
}

/**
 * Every read and write goes through this interface. The Supabase implementation
 * relies on RLS and RPCs; the demo implementation applies the same rules in memory.
 * Callers must still check permissions first (server actions do), so the UI never
 * offers an action the database would refuse.
 */
export interface Repository {
  orgsForUser(userId: string): Promise<Organisation[]>;
  orgBySlug(slug: string): Promise<Organisation | null>;
  membership(orgId: string, userId: string): Promise<Member | null>;
  members(orgId: string): Promise<Member[]>;
  sites(orgId: string): Promise<Site[]>;

  books(orgId: string): Promise<Book[]>;
  entries(orgId: string, bookId: string): Promise<Entry[]>;
  entry(orgId: string, entryId: string): Promise<{ entry: Entry; amendments: Amendment[]; reviews: Review[] } | null>;
  submitEntry(orgId: string, input: { bookId: string; category: Category; body: string; occurredAt: string }): Promise<Entry>;
  amendEntry(orgId: string, entryId: string, input: { reason: string; body: string }): Promise<void>;
  reviewEntry(orgId: string, entryId: string, comment?: string): Promise<void>;
  verifyChain(orgId: string, bookId: string): Promise<boolean>;

  branding(orgId: string): Promise<BrandConfig>;
  brandingAdmin(orgId: string): Promise<BrandingAdmin>;
  saveBrandingDraft(orgId: string, cfg: BrandConfig): Promise<void>;
  discardBrandingDraft(orgId: string): Promise<void>;
  publishBranding(orgId: string): Promise<number>;
  restoreBranding(orgId: string, version: number): Promise<void>;

  appAccess(orgId: string): Promise<AppAccess>;
  setAppAccess(orgId: string, appKey: string, role: RoleKey, enabled: boolean): Promise<void>;

  audit(orgId: string, limit?: number, record?: { type: string; id: string }): Promise<AuditEvent[]>;

  /* Every module record type. Reads are filtered to what the viewer may see; writes fail closed. */
  listRecords(orgId: string, entity: string, opts?: ListOptions): Promise<RecordRow[]>;
  getRecord(orgId: string, entity: string, id: string): Promise<RecordRow | null>;
  createRecord(orgId: string, entity: string, input: { siteId?: string | null; data: RecordData; status?: string }): Promise<RecordRow>;
  updateRecord(orgId: string, entity: string, id: string, data: RecordData): Promise<void>;
  setRecordStatus(orgId: string, entity: string, id: string, status: string): Promise<void>;
  setArchived(orgId: string, entity: string, id: string, archived: boolean): Promise<void>;

  /** Attendance: the signed-in person's open time record, clock in and clock out. */
  openTimeEntry(orgId: string): Promise<RecordRow | null>;
  clockIn(orgId: string, siteId: string, shiftId?: string | null): Promise<string>;
  clockOut(orgId: string, entryId: string): Promise<void>;

  /** Investigations: who is assigned to a case (case scope). */
  caseTeam(orgId: string, caseId: string): Promise<Member[]>;
  investigators(orgId: string): Promise<Member[]>;
  setCaseAssignment(orgId: string, caseId: string, membershipId: string, assigned: boolean): Promise<void>;

  /** Files attached to a record. Visibility follows the record. */
  attachments(orgId: string, entity: string, recordId: string): Promise<Attachment[]>;
  addAttachment(orgId: string, input: NewAttachment): Promise<Attachment>;
  /** Opens a clean file and writes the download to the evidence access log. */
  openAttachment(orgId: string, id: string): Promise<{ attachment: Attachment; bytes?: Uint8Array; url?: string } | null>;

  /** Staff and client invitations. */
  invitations(orgId: string): Promise<Invitation[]>;
  createInvitation(orgId: string, input: NewInvitation): Promise<Invitation>;
  revokeInvitation(orgId: string, id: string): Promise<void>;

  /** Client portal (client users only). */
  portal(orgId: string): Promise<PortalData>;
  raiseEnquiry(orgId: string, subject: string, body: string): Promise<string>;

  /** Changes whenever anything in the organisation changes; open screens refresh when it moves. */
  changeCursor(orgId: string): Promise<string>;
  /** Moves overdue welfare checks to missed and escalated. Supabase runs this every minute with pg_cron. */
  runWelfareEscalation(orgId: string): Promise<number>;
}
