import { createClient } from "@supabase/supabase-js";

import { SUPABASE_URL } from "./env";

/**
 * SERVER-ONLY Supabase client using the service-role key (bypasses RLS).
 * Only import this from route handlers / server actions — never a Client
 * Component. Returns null if the key isn't configured.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !key) return null;
  return createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
