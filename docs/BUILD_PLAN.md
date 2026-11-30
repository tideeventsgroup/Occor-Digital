# OCCUR build plan (v0.2, 30 Nov 2026)

Stack confirmed by Kyle on 29 Nov 2026: **Clerk** (sign-in and organisations), **Supabase** (Postgres, London), **Vercel** (hosting), Next.js + TypeScript. This plan reconciles `ARCHITECTURE.md`, `DATABASE_SCHEMA.md` and `PERMISSIONS.md` with that stack.

## 1. What changed from the architecture draft

| Area | Draft (26 Nov) | Now | Why |
|---|---|---|---|
| Sign-in | Supabase Auth | **Clerk**, connected to Supabase as a third-party auth provider | Kyle's choice. Clerk gives organisations, invitations, MFA and SSO out of the box |
| Tenant | `organisations` row | Clerk **Organization** mirrored into `organisations` (`clerk_org_id`) by a signed webhook | RLS needs the membership in Postgres |
| User id | `auth.users.id` (uuid) | Clerk user id (`text`, `auth.jwt()->>'sub'`) | Clerk issues the token |
| Roles | `membership_roles` table | `memberships.roles text[]`, set from the Clerk org role (`org:supervisor` etc.) plus optional `public_metadata.occurRoles` | One place to change roles (Clerk), several roles per person still possible |
| MFA | Supabase TOTP | Clerk MFA, enforced for admins in the Clerk dashboard | Same requirement, different provider |
| Active organisation | URL slug | Unchanged: `/o/[orgSlug]`, membership re-checked on every request | Two companies in two tabs stay safe |

Everything else stands: shared schema with `organisation_id` on every row, RLS enabled and forced on every table, composite foreign keys, security-definer helpers in `app_private`, critical writes through RPCs, insert-only hash-chained audit, immutable occurrence entries with amendments.

## 2. Built in this first pass

- **Monorepo** (pnpm + Turborepo): `apps/web`, `packages/permissions`, `packages/modules`, `packages/branding`, `supabase/`.
- **Permissions**: one TypeScript catalogue (22 permissions, 8 roles, scopes org/site/own/case/client). `pnpm gen:sql` generates the SQL seed from it, so code and database cannot drift.
- **Modules**: the 20 modules plus the Control Centre, same names, lines, colours and categories as the prototype. Organisations override who opens what (`app_access`).
- **Database** (4 migrations): tenancy, memberships, sites, site assignments, permissions, app access, audit; white-label branding with draft, publish and history; occurrence books, entries, amendments, reviews with gapless numbering and a SHA-256 hash chain.
- **White-label engine**: validates stored branding, and computes light and dark tokens that keep text at WCAG AA for any brand colours (tested with the four prototype organisations and a deliberately pale one).
- **App** (Next.js 15): sign-in (Clerk, or demo personas), Launchpad with role-filtered tiles, Occurrence book (write, amend, review, verify chain), Control Centre (users and roles, app access matrix, branding editor with live preview, audit log), Clerk webhook for membership sync.
- **Tests**: 12 unit tests, 22 database tests (cross-organisation isolation, site scope, immutability even for the database owner, branding privacy, audit), 21 browser checks.

## 2b. Built in the second pass (all modules, 30 Nov 2026)

Kyle asked for all the code first, before accounts exist. Every module now has a working first version in demo mode:

- **Record model** (`packages/permissions/src/entities.ts`): 31 record types across the 18 data modules: sites, posts, site instructions, clients, enquiries, contracts, invoices, labour budgets, employees, leave, performance notes, shifts, swaps and cover, time records, pay rules, pay runs, vacancies, applicants (BS 7858 checklist), handovers, incidents, cases, evidence, patrol routes, patrols, welfare checks, assets, channels, messages, documents, licences and training, inspections, risk register.
- **Database** (`20261130000500_modules.sql`, generated): one table each, `organisation_id` and composite foreign keys, RLS enabled and forced, select/insert/update policies from the permission catalogue (no delete; records are archived), audit on every change, status changes limited to allowed moves by a trigger, gapless references per organisation and year (INC, CON, INV, PAY, ENQ, CASE). Clock in and out run through `clock_in` / `clock_out` so officers cannot edit or approve their own time.
- **Permissions**: 110 permissions, 414 role grants, all generated.
- **App**: list with search, status and site filters and CSV export (formula-safe), new, detail with edit, status buttons, archive, related records and history, for every record type. Attendance clock in and out, Operations live board, Connect chat, Analytics. Demo data for both sample companies.
- **Tests**: 18 unit, 126 database (22 core plus 104 generated: every table isolated from the other company, unwritable from it, and visible to an officer only within their scope), 41 browser checks.

## 3. What is left, module by module

The first versions are deliberately plain. These are the parts that still need building:

| Area | Still to build |
|---|---|
| Files | Uploads for evidence, documents and incident photos: private storage, malware scanning, evidence access log |
| Sites | Site assignments screen (today: SQL), acknowledgement of site instructions and documents |
| Scheduling | Week grid rota view, conflict checks (double booking, rest periods, licence type) |
| Attendance | Location check at clock-in and clock-out (configurable per site), break handling |
| Payroll and Finance | Pay calculation from approved hours and pay rules, export files, invoices from delivered hours |
| Workforce | Invite an employee to sign in (Clerk invitation) and link the account automatically |
| Compliance | SIA licence register check (manual today), expiry reminders |
| Operations, Welfare | Realtime updates on the live board, scheduled welfare prompts and escalation |
| Connect | Realtime messages, direct messages, channel membership |
| Client portal | Client users see their sites, incidents (client summary only) and reports |
| Investigations | Case-scoped access (the `case` scope is in the model but not yet enforced) |
| Notifications | Email and push for approvals, expiries, missed checks |
| Everything | Pagination for large lists, Supabase types generated from the live schema |

## 4. Decisions needed from Kyle

1. **Create the accounts** (free tiers are enough to start): Clerk application, Supabase project in London, Vercel project. Steps in `SETUP.md`. I will not create or pay for anything without your go-ahead.
2. **GitHub repository**: create a private repo (suggested `occur`) and connect it, so the code lives in version control and Vercel can deploy from it.
3. **Clerk roles**: confirm the custom organisation roles in `SETUP.md` §1 match how you want to name roles.
4. **Malware scanning** for uploads (needed at stage 5): hosted API or a small ClamAV service.
