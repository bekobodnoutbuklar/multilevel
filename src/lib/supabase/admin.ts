import 'server-only';

import { createClient } from '@supabase/supabase-js';

import type { Database } from '@/types/database';
import { getServerEnv, hasServiceRole } from '@/lib/config/env';

/**
 * Service-role client. BYPASSES Row Level Security.
 *
 * Only import this from server-only modules that perform their own explicit
 * ownership/authorisation checks (scoring, storage signing, admin operations,
 * background maintenance). Never import it into a Client Component, and never
 * return its results unfiltered to a user.
 */
export function createAdminClient() {
  if (!hasServiceRole()) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY is not configured. This operation requires server-side privileges.',
    );
  }
  const env = getServerEnv();
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
