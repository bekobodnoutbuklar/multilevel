import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { safeNextPath } from '@/lib/utils/safe-redirect';

const ALLOWED_OTP_TYPES: ReadonlySet<EmailOtpType> = new Set<EmailOtpType>([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

/**
 * Handles the links Supabase emails for sign-up confirmation and password
 * recovery (token_hash flow). The session cookie is written by the Supabase
 * server client, so the following redirect lands on an authenticated page.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get('token_hash');
  const rawType = searchParams.get('type') ?? 'email';
  const next = safeNextPath(searchParams.get('next'), '/dashboard');

  if (!tokenHash || !ALLOWED_OTP_TYPES.has(rawType as EmailOtpType)) {
    return NextResponse.redirect(`${origin}/login?error=verification_failed`);
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.verifyOtp({
    type: rawType as EmailOtpType,
    token_hash: tokenHash,
  });

  if (error) {
    return NextResponse.redirect(`${origin}/login?error=verification_failed`);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
