# OCCUR Security Operations System

Monorepo for the OCCUR product. Next.js on Vercel, Clerk for sign-in and organisations, Supabase (London) for the database.

```
apps/web               Next.js app (App Router). Launchpad, all 20 modules, Control Centre
packages/permissions   Roles, permissions, can(), the record model for every module (entities.ts) and validation.
                       Source of truth for the generated SQL
packages/modules       The 20 modules plus the Control Centre (mirrors the prototype)
packages/branding      White-label engine: validation, contrast-safe colour tokens, CSS
supabase/migrations    Schema, RLS, RPCs. The only way the database changes
supabase/tests         RLS isolation and immutability tests, plus a generated test for every module table
e2e/                   Browser smoke test (demo mode)
docs/                  Build plan and setup guide
```

## Run it locally (no accounts needed)

```bash
pnpm install
pnpm --filter @occur/web dev        # http://localhost:3000, demo mode
```

Demo mode signs you in as one of four sample people (admin, supervisor, officer, and an admin at a second company) and keeps data in memory. It applies the same permission rules as the database.

## Tests

```bash
pnpm test                            # 18 unit tests (permissions, record model, validation, branding contrast)
pnpm db:test                         # migrations + 22 core and 104 module RLS checks on local Postgres 16
BASE=http://localhost:3000 node e2e/smoke.mjs   # 41 browser checks against a running app
pnpm gen:sql                         # regenerate the permission seed, module tables and module test after editing entities.ts
```

## Connect real services

See `docs/SETUP.md`. Copy `apps/web/.env.example` to `apps/web/.env.local` and fill in Clerk and Supabase keys. Each half switches on when its keys are present.

## How a module is built

Each record type is described once in `packages/permissions/src/entities.ts`: fields, statuses and the moves allowed between them, reference prefix (INC-2026-0001), whether it belongs to a site, and which roles can read, add and manage it. From that one definition:

- `pnpm gen:sql` writes the table, foreign keys, row-level security policies, audit trigger, status rule and reference numbering (`supabase/migrations/20261130000500_modules.sql`) and a database test that proves isolation and scope for every table.
- The permission catalogue gains `<record>.read`, `.create` and `.manage`.
- The app gets list (search, filters, CSV export), new, detail (edit, status changes, archive, related records, history) screens at `/o/<org>/apps/<module>/<record>`.

Records are never deleted, only archived. Special screens sit on top where a module needs them: clock in and out (Attendance), the live board (Operations), chat (Connect) and Analytics.
