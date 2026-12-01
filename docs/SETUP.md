# Connecting Clerk, Supabase and Vercel

The app runs without any of these (demo mode). Do these steps when you are ready to go live. Nothing here needs a paid plan to start.

## 1. Clerk
1. Create an application at dashboard.clerk.com. Turn on **Organizations**.
2. Under Organizations › Roles, add these custom roles (keys must match): `org:company_admin`, `org:operations_manager`, `org:supervisor`, `org:investigator`, `org:officer`. Set the default role for new members to `org:officer`. Clerk's built-in `org:admin` maps to Company admin.
3. Turn on multi-factor authentication and require it for admins.
4. Copy the publishable key and secret key into `apps/web/.env.local`.
5. Webhooks: add an endpoint `https://<your-domain>/api/webhooks/clerk` for `organization.*` and `organizationMembership.*` events. Copy the signing secret to `CLERK_WEBHOOK_SIGNING_SECRET`.

## 2. Supabase
1. Create a project in **London (eu-west-2)**.
2. Authentication › Sign In / Providers › Third-party auth: add **Clerk** and paste your Clerk domain. In Clerk, use "Connect with Supabase" so session tokens carry `role: authenticated`.
3. Apply the schema: `supabase link --project-ref <ref>` then `supabase db push` (runs everything in `supabase/migrations`). Do **not** run `supabase/seed.sql` in production; it is sample data.
4. Copy the project URL and anon key into `.env.local`. Copy the service-role key to `SUPABASE_SERVICE_ROLE_KEY` (server only, used by the webhook).

## 3. Vercel
1. Import the GitHub repository. Root directory: `apps/web`. Framework: Next.js.
2. Add the same environment variables. Set the function region to **London (lhr1)**.
3. Deploy. Add your domain (for example `app.occur.co.uk`) and point the Clerk webhook at it.

## 4. First organisation
Create an organisation in Clerk and invite yourself. The webhook creates the matching `organisations` and `memberships` rows. Add sites and occurrence books (stage 2 adds screens for this; until then insert them in the Supabase SQL editor).

## Added 1 Dec 2026 (v0.3)

- Apply `supabase/migrations/20261201000600_features.sql` after the others. It creates the private `attachments` storage bucket and, where pg_cron is available, schedules welfare escalation every minute.
- Vercel env: `SUPABASE_SERVICE_ROLE_KEY` (server only; Clerk webhook and marking scanned files clean), `NEXT_PUBLIC_APP_URL` (invitation links), optional `OCCUR_SCAN_URL` / `OCCUR_SCAN_TOKEN` (malware scanner).
- Clerk webhook must include `organizationMembership.created` so invitations are applied.
