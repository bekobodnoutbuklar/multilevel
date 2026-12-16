'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { requireSession } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { translate } from '@/lib/i18n';
import { todayISO } from '@/lib/utils/date';
import { onboardingSchema } from '@/lib/validation/onboarding';

export interface OnboardingActionResult {
  error?: string;
  fieldErrors?: Record<string, string>;
}

/**
 * Persists the student's study target, weekly availability and preferences,
 * then asks the database to mark onboarding complete. The completion flag is
 * written by a SECURITY DEFINER function so a browser can never set it itself.
 */
export async function completeOnboardingAction(
  input: unknown,
): Promise<OnboardingActionResult> {
  const session = await requireSession();

  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'form';
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { fieldErrors };
  }

  const data = parsed.data;

  if (data.examDate && data.examDate < todayISO(session.profile.timezone)) {
    return { fieldErrors: { examDate: 'Imtihon sanasi bugundan keyin bo‘lishi kerak.' } };
  }

  const availableDays = data.availability.filter((day) => day.isAvailable);
  const capacity = availableDays.reduce((sum, day) => sum + day.minutes, 0);

  if (availableDays.length === 0) {
    return { fieldErrors: { availability: translate('onboarding.minOneDay') } };
  }

  if (data.weeklyGoalMinutes > capacity) {
    return {
      fieldErrors: {
        weeklyGoalMinutes: `Haftalik maqsad mavjud vaqtdan (${capacity} daqiqa) oshmasligi kerak.`,
      },
    };
  }

  const supabase = await createServerSupabaseClient();

  const { error: targetError } = await supabase.from('student_targets').upsert(
    {
      user_id: session.userId,
      current_level: session.target?.current_level ?? data.selfAssessedLevel,
      self_assessed_level: data.selfAssessedLevel,
      target_level: data.targetLevel,
      exam_date: data.examDate || null,
      weekly_goal_minutes: data.weeklyGoalMinutes,
    },
    { onConflict: 'user_id' },
  );

  if (targetError) {
    return { error: translate('errors.generic') };
  }

  const { error: availabilityError } = await supabase.from('student_availability').upsert(
    data.availability.map((day) => ({
      user_id: session.userId,
      day_of_week: day.dayOfWeek,
      is_available: day.isAvailable,
      minutes: day.minutes,
      start_time: day.startTime,
    })),
    { onConflict: 'user_id,day_of_week' },
  );

  if (availabilityError) {
    return { error: translate('errors.generic') };
  }

  const { error: preferencesError } = await supabase.from('user_preferences').upsert(
    {
      user_id: session.userId,
      personality_mode: data.personalityMode,
      daily_reminder_enabled: data.dailyReminderEnabled,
      reminder_time: data.reminderTime,
    },
    { onConflict: 'user_id' },
  );

  if (preferencesError) {
    return { error: translate('errors.generic') };
  }

  const { error: responsesError } = await supabase.from('onboarding_responses').upsert(
    {
      user_id: session.userId,
      answers: {
        selfAssessedLevel: data.selfAssessedLevel,
        targetLevel: data.targetLevel,
        examDate: data.examDate || null,
        weeklyGoalMinutes: data.weeklyGoalMinutes,
        personalityMode: data.personalityMode,
        dailyReminderEnabled: data.dailyReminderEnabled,
        reminderTime: data.reminderTime,
        availability: data.availability,
      },
      completed_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );

  if (responsesError) {
    return { error: translate('errors.generic') };
  }

  const { error: completionError } = await supabase.rpc('complete_onboarding', {});
  if (completionError) {
    return { error: completionError.message || translate('errors.generic') };
  }

  revalidatePath('/onboarding');
  revalidatePath('/diagnostic');
  redirect('/diagnostic');
}
