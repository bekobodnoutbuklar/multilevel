import 'server-only';

import { cache } from 'react';
import { redirect } from 'next/navigation';

import { createServerSupabaseClient } from '@/lib/supabase/server';
import type {
  Profile,
  StudentAvailability,
  StudentTarget,
  UserPreference,
  UserRole,
} from '@/types/domain';

export interface SessionContext {
  userId: string;
  email: string | null;
  profile: Profile;
  preferences: UserPreference;
  roles: UserRole[];
  isAdmin: boolean;
  target: StudentTarget | null;
  availability: StudentAvailability[];
}

export const getAuthUser = cache(async () => {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error) return null;
  return user;
});

/**
 * Loads the signed-in student's context. Always re-verifies the session
 * server-side and never trusts a client-provided role.
 */
export const getSessionContext = cache(async (): Promise<SessionContext | null> => {
  const user = await getAuthUser();
  if (!user) return null;

  const supabase = await createServerSupabaseClient();

  const [profileResult, preferencesResult, rolesResult, targetResult, availabilityResult] =
    await Promise.all([
      supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      supabase.from('user_preferences').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', user.id),
      supabase.from('student_targets').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('student_availability').select('*').eq('user_id', user.id).order('day_of_week'),
    ]);

  if (!profileResult.data) return null;

  const profile = profileResult.data as unknown as Profile;
  const roles = ((rolesResult.data ?? []) as Array<{ role: UserRole }>).map((row) => row.role);

  const preferences: UserPreference = preferencesResult.data
    ? (preferencesResult.data as unknown as UserPreference)
    : {
        user_id: user.id,
        personality_mode: 'kind',
        daily_reminder_enabled: true,
        reminder_time: '19:00',
        reduced_motion: false,
        updated_at: new Date().toISOString(),
      };

  return {
    userId: user.id,
    email: user.email ?? profile.email,
    profile,
    preferences,
    roles,
    isAdmin: roles.includes('admin'),
    target: (targetResult.data as unknown as StudentTarget | null) ?? null,
    availability: (availabilityResult.data ?? []) as unknown as StudentAvailability[],
  };
});

export async function requireSession(): Promise<SessionContext> {
  const context = await getSessionContext();
  if (!context) redirect('/login');
  return context;
}

/** Student area: requires completed onboarding and a submitted diagnostic. */
export async function requireStudent(): Promise<SessionContext> {
  const context = await requireSession();
  if (!context.profile.onboarding_completed_at) redirect('/onboarding');
  if (!context.profile.diagnostic_completed_at) redirect('/diagnostic');
  return context;
}

/** Onboarding + diagnostic area: requires onboarding only for the diagnostic. */
export async function requireOnboarded(): Promise<SessionContext> {
  const context = await requireSession();
  if (!context.profile.onboarding_completed_at) redirect('/onboarding');
  return context;
}

export async function requireAdmin(): Promise<SessionContext> {
  const context = await requireSession();
  if (!context.isAdmin) redirect('/dashboard');
  return context;
}

/** For API routes: returns null instead of redirecting. */
export async function getApiUser() {
  const user = await getAuthUser();
  return user;
}
