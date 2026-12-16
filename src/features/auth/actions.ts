'use server';

import { redirect } from 'next/navigation';
import { headers } from 'next/headers';

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { adminEmails, hasServiceRole, siteUrl } from '@/lib/config/env';
import { rateLimit } from '@/lib/security/rate-limit';
import { translate } from '@/lib/i18n';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from '@/lib/validation/auth';

export interface AuthActionResult {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string>;
}

async function requestKey(prefix: string, identifier: string): Promise<string> {
  const headerList = await headers();
  const ip =
    headerList.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    headerList.get('x-real-ip') ??
    'local';
  return `${prefix}:${ip}:${identifier.toLowerCase()}`;
}

/**
 * Public origin for email redirect links. Prefers the actual request host
 * (localhost in dev, *.vercel.app in production) so links keep working even
 * when NEXT_PUBLIC_SITE_URL was not (re)deployed; falls back to the env
 * value for any other host. This prevents Host-header poisoning while
 * fixing stale-env deployments.
 */
async function requestSiteUrl(): Promise<string> {
  const fallback = siteUrl();
  const headerList = await headers();
  const host =
    headerList.get('x-forwarded-host')?.split(',')[0]?.trim() ?? headerList.get('host') ?? null;
  if (!host) return fallback;

  let fallbackHost: string | null = null;
  try {
    fallbackHost = new URL(fallback).host;
  } catch {
    fallbackHost = null;
  }

  const isTrustedHost =
    (fallbackHost !== null && host === fallbackHost) ||
    host.endsWith('.vercel.app') ||
    host === 'localhost:3000' ||
    host.startsWith('localhost:');
  if (!isTrustedHost) return fallback;

  const proto = headerList.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const scheme =
    proto === 'http' || proto === 'https' ? proto : host.startsWith('localhost') ? 'http' : 'https';
  return `${scheme}://${host}`;
}

function firstIssue(error: { issues: Array<{ path: (string | number)[]; message: string }> }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}

/**
 * Promotes an allow-listed email to admin after a verified sign-in.
 * The check runs exclusively on the server with the service role key, so a
 * client can never grant itself a role.
 */
async function bootstrapAdmin(email: string | undefined) {
  if (!email || !hasServiceRole()) return;
  if (!adminEmails().includes(email.toLowerCase())) return;
  try {
    const admin = createAdminClient();
    await admin.rpc('grant_admin_by_email', { p_email: email });
  } catch {
    // Bootstrap is best-effort; authorisation is always re-checked from
    // user_roles, so a failure here never grants access.
  }
}

export async function signInAction(input: unknown): Promise<AuthActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return { fieldErrors: firstIssue(parsed.error) };
  }

  const limit = rateLimit({
    key: await requestKey('login', parsed.data.email),
    limit: 10,
    windowMs: 60_000,
  });
  if (!limit.allowed) {
    return { error: translate('errors.rateLimited') };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return { error: translate('auth.invalidCredentials') };
  }

  await bootstrapAdmin(data.user.email ?? undefined);

  const { data: profile } = await supabase
    .from('profiles')
    .select('onboarding_completed_at, diagnostic_completed_at')
    .eq('id', data.user.id)
    .maybeSingle();

  await supabase.from('profiles').update({ last_active_at: new Date().toISOString() }).eq('id', data.user.id);

  const flags = profile as { onboarding_completed_at: string | null; diagnostic_completed_at: string | null } | null;

  if (!flags?.onboarding_completed_at) redirect('/onboarding');
  if (!flags?.diagnostic_completed_at) redirect('/diagnostic');
  redirect('/dashboard');
}

export async function signUpAction(input: unknown): Promise<AuthActionResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    return { fieldErrors: firstIssue(parsed.error) };
  }

  const limit = rateLimit({
    key: await requestKey('register', parsed.data.email),
    limit: 5,
    windowMs: 60 * 60_000,
  });
  if (!limit.allowed) {
    return { error: translate('errors.rateLimited') };
  }

  // Production path: create the account with the service role as an
  // already-confirmed user, then sign in. The built-in Supabase email
  // sender allows only a couple of confirmation emails per hour on new
  // projects ("email rate limit exceeded"), which blocked registration
  // outright. No email is sent here; re-enable confirmation flow with a
  // custom SMTP provider later by falling back to auth.signUp below.
  if (hasServiceRole()) {
    const admin = createAdminClient();
    const { error: createError } = await admin.auth.admin.createUser({
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: { full_name: parsed.data.fullName },
    });
    if (createError) {
      console.error('signUp (admin createUser) failed:', createError.message);
      if (
        createError.message.toLowerCase().includes('already') ||
        createError.message.toLowerCase().includes('exists')
      ) {
        return { error: 'Bu elektron pochta allaqachon ro‘yxatdan o‘tgan.' };
      }
      return { error: `${translate('errors.generic')} (${createError.message})` };
    }

    const authClient = await createServerSupabaseClient();
    const { error: signInError } = await authClient.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });
    if (signInError) {
      console.error('signUp auto sign-in failed:', signInError.message);
      redirect('/login');
    }
    redirect('/onboarding');
  }

  const origin = await requestSiteUrl();
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${origin}/auth/confirm?next=/onboarding`,
    },
  });

  if (error) {
    console.error('signUp failed:', error.message);
    if (error.message.toLowerCase().includes('already registered')) {
      return { error: 'Bu elektron pochta allaqachon ro‘yxatdan o‘tgan.' };
    }
    // Temporary diagnostics: surface the provider message so misconfigured
    // production environments (redirect URLs, API keys, email limits) are
    // visible instead of a generic failure. Revert to a mapped message
    // once the production configuration is verified.
    return { error: `${translate('errors.generic')} (${error.message})` };
  }

  if (data.session) {
    redirect('/onboarding');
  }

  redirect(`/verify-email?email=${encodeURIComponent(parsed.data.email)}`);
}

export async function requestPasswordResetAction(input: unknown): Promise<AuthActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { fieldErrors: firstIssue(parsed.error) };
  }

  const limit = rateLimit({
    key: await requestKey('reset', parsed.data.email),
    limit: 5,
    windowMs: 30 * 60_000,
  });
  if (!limit.allowed) {
    return { error: translate('errors.rateLimited') };
  }

  const origin = await requestSiteUrl();
  const supabase = await createServerSupabaseClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/confirm?next=/reset-password`,
  });

  // Always return the same message so the endpoint cannot be used to probe
  // which email addresses exist.
  return { success: translate('auth.resetSent') };
}

export async function updatePasswordAction(input: unknown): Promise<AuthActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { fieldErrors: firstIssue(parsed.error) };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return { error: translate('errors.sessionExpired') };
  }

  redirect('/login?notice=password_updated');
}

export async function resendVerificationAction(email: string): Promise<AuthActionResult> {
  const origin = await requestSiteUrl();
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: `${origin}/auth/confirm?next=/onboarding` },
  });
  if (error) {
    console.error('resendVerification failed:', error.message);
    return { error: `${translate('errors.generic')} (${error.message})` };
  }
  return { success: translate('auth.verificationSent') };
}

export async function signOutAction(): Promise<void> {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  redirect('/');
}
