# Connecting Better Auth, Supabase and Vercel

The app runs without any of these (demo mode). Live mode switches on when `DATABASE_URL` and `BETTER_AUTH_SECRET` are both set. Nothing here needs a paid plan to start.

How it fits together: **Better Auth** handles sign-up, sign-in, sessions and password reset, storing its data in four tables (`user`, `session`, `account`, `verification`) in your Supabase **Postgres** database. The app connects to Postgres directly (no Supabase client library, no Supabase Auth). For every request it runs the queries as the Postgres role `authenticated` with the signed-in person's id set for that transaction, so the row level security in the migrations applies unchanged.

## 1. Supabase (database only)
1. Create a project (Kyle's is `djhigxmtzmjqdlwedecr`, eu-west-1).
2. Apply the schema: the SQL files in `supabase/migrations` in order (`supabase link --project-ref <ref>` then `supabase db push`, or the SQL editor). **Do not** run `supabase/seed.sql` in production; it is sample data.
3. Connection string for Vercel: Project Settings › Database › Connection string › **Transaction pooler** (port 6543, user `postgres.<ref>`). The "direct" `db.<ref>.supabase.co` address is IPv6-only and Vercel cannot reach it. Put it in `DATABASE_URL`.
4. Optional hardening: Settings › Data API › turn the Data API off. OCCUR does not use it, and the Better Auth tables have row level security on with no policies and no access for the API roles anyway.
5. Rotate the database password if it has ever been pasted into a chat, ticket or file.

## 2. Better Auth
1. Generate a secret: `openssl rand -base64 32`. Set `BETTER_AUTH_SECRET`.
2. Set `BETTER_AUTH_URL` to the public address of the app (for example `https://app.occur.co.uk`).
3. Email (invitations and password reset): create a free Resend account, verify your sending domain, set `RESEND_API_KEY` and `EMAIL_FROM` (for example `OCCUR <no-reply@occur.co.uk>`). Until then no email is sent: the Control Centre shows each invitation link so an admin can pass it on, and password reset links are not delivered.
4. Passwords need 15 characters or more. Sign-in is rate limited (8 attempts a minute per address).
5. Multi-factor authentication (Better Auth `twoFactor` plugin) and "email verified" checks are the next step once email is working.

## 3. Vercel
1. Import the GitHub repository. Root directory: `apps/web`. Framework: Next.js.
2. Add the environment variables from `apps/web/.env.example`. Set the function region to **London (lhr1)** or Dublin (`dub1`) to sit next to the database.
3. Deploy, then add your domain.

## 4. First company
Open `/sign-up`, create your account and company. You become the owner. Add sites, then invite your team from Control Centre › Users and roles.

## Notes
- `20261201000600_features.sql` schedules welfare escalation every minute where pg_cron is available (enable the extension in Supabase first), and stores attachments in the database (`attachments.content`) rather than a storage bucket.
- Optional `OCCUR_SCAN_URL` / `OCCUR_SCAN_TOKEN`: a malware scanning service. Without it only the built-in test-signature check runs.
- Try live mode locally with no accounts: `scripts/live-db.sh` starts a throwaway Postgres with every migration and prints the `DATABASE_URL`; then `pnpm build`, start the app with `DATABASE_URL`, `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` set, and run `node e2e/live.mjs`.
