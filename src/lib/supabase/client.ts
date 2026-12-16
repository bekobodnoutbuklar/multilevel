import { createBrowserClient } from '@supabase/ssr';

import type { Database } from '@/types/database';
import { getPublicEnv } from '@/lib/config/env';

/**
 * Browser Supabase client. Uses the anon key only — every query is subject to
 * Row Level Security. The service role key must never reach this module.
 */
export function createClient() {
  const env = getPublicEnv();
  return createBrowserClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}
