import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Centralized Supabase client (server-side only).
 *
 * Uses the service role key, which bypasses row level security, so this
 * module must only be imported from server code (API routes, auth callbacks,
 * server components). Never expose SUPABASE_SERVICE_ROLE_KEY to the browser.
 *
 * The client is created lazily so `next build` does not need env vars.
 */

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (client) return client;

  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in your environment variables.'
    );
  }

  client = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
