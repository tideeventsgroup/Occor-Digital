# OCCUR build plan (v0.2, 30 Nov 2026)

Stack confirmed by Kyle on 29 Nov 2026 and changed on 1 Dec 2026 (Clerk replaced by **Better Auth**): **Better Auth** (sign-in and sessions), **Supabase** (Postgres), **Vercel** (hosting), Next.js + TypeScript. This plan reconciles `ARCHITECTURE.md`, `DATABASE_SCHEMA.md` and `PERMISSIONS.md` with that stack.

## 1. What changed from the architecture draft

| Area | Draft (26 Nov) | Now | Why |
|---|---|---|---|
| Sign-in | Supabase Auth | **Better Auth** (email or username and password) storing its data in the same Postgres | Kyle's choice (1 Dec). No separate vendor; sessions and accounts live beside the data |
| Tenant | `organisations` row | `organisations` row, created by `create_organisation()` when a company signs up | RLS needs the membership in Postgres; nothing to mirror |
| User id | `auth.users.id` (uuid) | Better Auth user id (`text`), set as `request.jwt.claims.sub` for each transaction | RLS reads `auth.jwt()->>'sub'` unchanged |
| Roles | `membership_roles` table | `memberships.roles text[]`, set by the company founder or from an invitation | Several roles per person still possible |
| MFA | Supabase TOTP | Better Auth `twoFactor` plugin (next step, needs email first) | Same requirement, different provider |
| Active organisation | URL slug | Unchanged: `/o/[orgSlug]`, membership re-checked on every request | Two companies in two tabs stay safe |

Everything else stands: shared schema with `organisation_id` on every row, RLS enabled and forced on every table, composite foreign keys, security-definer helpers in `app_private`, critical writes through RPCs, insert-only hash-chained audit, immutable occurrence entries with amendments.

## 2. Built in this first pass

- **Monorepo** (pnpm + Turborepo): `apps/web`, `packages/permissions`, `packages/modules`, `packages/branding`, `supabase/`.
- **Permissions**: one TypeScript catalogue (22 permissions, 8 roles, scopes org/site/own/case/client). `pnpm gen:sql` generates the SQL seed from it, so code and database cannot drift.
- **Modules**: the 20 modules plus the Control Centre, same names, lines, colours and categories as the prototype. Organisations override who opens what (`app_access`).
- **Database** (4 migrations): tenancy, memberships, sites, site assignments, permissions, app access, audit; white-label branding with draft, publish and history; occurrence books, entries, amendments, reviews with gapless numbering and a SHA-256 hash chain.
- **White-label engine**: validates stored branding, and computes light and dark tokens that keep text at WCAG AA for any brand colours (tested with the four prototype organisations and a deliberately pale one).
- **App** (Next.js 15): sign-in (Clerk, or demo personas), Launchpad with role-filtered tiles, Occurrence book (write, amend, review, verify chain), Control Centre (users and roles, app access matrix, branding editor with live preview, audit log), invitations by link.
- **Tests**: 12 unit tests, 22 database tests (cross-organisation isolation, site scope, immutability even for the database owner, branding privacy, audit), 21 browser checks.

## 2b. Built in the second pass (all modules, 30 Nov 2026)

Kyle asked for all the code first, before accounts exist. Every module now has a working first version in demo mode:

- **Record model** (`packages/permissions/src/entities.ts`): 31 record types across the 18 data modules: sites, posts, site instructions, clients, enquiries, contracts, invoices, labour budgets, employees, leave, performance notes, shifts, swaps and cover, time records, pay rules, pay runs, vacancies, applicants (BS 7858 checklist), handovers, incidents, cases, evidence, patrol routes, patrols, welfare checks, assets, channels, messages, documents, licences and training, inspections, risk register.
- **Database** (`20261130000500_modules.sql`, generated): one table each, `organisation_id` and composite foreign keys, RLS enabled and forced, select/insert/update policies from the permission catalogue (no delete; records are archived), audit on every change, status changes limited to allowed moves by a trigger, gapless references per organisation and year (INC, CON, INV, PAY, ENQ, CASE). Clock in and out run through `clock_in` / `clock_out` so officers cannot edit or approve their own time.
- **Permissions**: 110 permissions, 414 role grants, all generated.
- **App**: list with search, status and site filters and CSV export (formula-safe), new, detail with edit, status buttons, archive, related records and history, for every record type. Attendance clock in and out, Operations live board, Connect chat, Analytics. Demo data for both sample companies.
- **Tests**: 18 unit, 126 database (22 core plus 104 generated: every table isolated from the other company, unwritable from it, and visible to an officer only within their scope), 41 browser checks.

## 2c. Built in the third pass (1 Dec 2026)

- **Shared rules** (`packages/ops`, 22 tests): rota checks (double booking blocks; under 11 hours rest, over 48 hours a week and missing or expired SIA licence warn), pay calculation (base or per-employee rate, nights 22:00–06:00, weekends, Scottish or England and Wales bank holidays, overtime after a weekly threshold, site premiums, unpaid breaks; highest multiplier wins, no stacking), invoices from delivered hours with VAT, welfare escalation, alerts, upload checks (type taken from file contents, 4 MB, malware check).
- **Database** (`20261201000600_features.sql`, 31 new checks in `supabase/tests/features_test.sql`): client users tied to one client and only that client's sites; investigators see only assigned cases, their evidence and linked incidents (`case_assignments`, generated policies); attachments that follow the record's own access, always "pending" until the server marks them clean, stored in Postgres, every download in the audit log; invitations (admin only, owner-only for owners) accepted through `accept_invitation()` (server only), which applies roles, sites, client and links the employee record; `change_cursor` for live screens; welfare escalation every minute with pg_cron; `client_portal` and `client_raise_enquiry` that never return the officer's full report.
- **App**: Files card on incidents, cases, evidence, documents, site instructions, handovers, contracts, licences and inspections. Week rota grid in Scheduling with publish-week. Pay calculation and payroll CSV on pay runs. "Invoice delivered hours" on contracts. Investigators card on cases. Invitations in Control Centre and on employee records. Live updates (server-sent events) in Operations, Connect, Welfare, Incidents, Attendance, Scheduling, Patrols, Occurrence, Alerts and the portal. Alerts inbox and "Needs your attention" on the Launchpad. Client portal at `/o/<org>/portal`.
- **Tests**: 43 unit, 157 database, 41 + 36 browser checks (`e2e/smoke.mjs`, `e2e/features.mjs`, each against a freshly started server).

## 3. What is left

| Area | Still to do |
|---|---|
| Accounts | Supabase pooler connection string, Vercel env vars, an email provider (see SETUP.md). Nothing runs live until these exist |
| Files | Real malware scanner (`OCCUR_SCAN_URL`, e.g. ClamAV service); direct-to-storage upload for videos over 4 MB |
| Notifications | Email and push (needs a provider such as Resend); alerts are in-app today |
| Attendance | Location check at clock-in (per site setting) |
| Compliance | SIA register lookup is still a manual tick |
| Connect | Direct messages and channel membership |
| Everything | Pagination for large lists; Supabase types generated from the live schema |

## 4. Decisions needed from Kyle

1. **Create the accounts** (free tiers are enough to start): Supabase project, Vercel project, Resend account. Steps in `SETUP.md`. I will not create or pay for anything without your go-ahead.
2. **GitHub repository**: create a private repo (suggested `occur`) and connect it, so the code lives in version control and Vercel can deploy from it.
3. **Email**: a Resend account and verified sending domain, so invitations and password resets are emailed.
4. **Malware scanning** for uploads (needed at stage 5): hosted API or a small ClamAV service.
