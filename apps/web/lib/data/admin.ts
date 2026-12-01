import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client, for the two jobs a signed-in user must not be able to do for themselves:
 * recording a file's malware scan result and accepting invitations from the Clerk webhook.
 * Never used to read or write records on a user's behalf.
 */
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}
