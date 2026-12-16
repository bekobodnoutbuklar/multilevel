import { NextResponse, type NextRequest } from 'next/server';

import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * Sign-out endpoint for progressive-enhancement forms. State-changing, so it
 * only accepts POST; a GET is treated as a plain redirect home.
 */
export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL('/', request.url), { status: 303 });
}

export async function GET(request: NextRequest) {
  return NextResponse.redirect(new URL('/', request.url));
}
