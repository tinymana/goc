// Online services: the studio's tiny-mana-jams Supabase project (shared with the
// other Tiny Mana games; GOC data lives in its own `goc` schema behind the `goc`
// edge function). The publishable key is meant to ship in the app.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL = 'https://epvpekylasvxoipxyvku.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_TLoH_YF1GCoDR4ts-hPLnQ_N12xZ-YT';
export const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/goc`;

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  client ??= createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { params: { eventsPerSecond: 40 } },
  });
  return client;
}
