import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { OnboardingWizard } from '@/features/onboarding/components/onboarding-wizard';
import { requireSession } from '@/lib/auth/session';
import { WEEKDAYS } from '@/lib/utils/date';
import type { AvailabilityDayInput, OnboardingInput } from '@/lib/validation/onboarding';

export const metadata: Metadata = {
  title: 'Tayyorgarlikni sozlash',
};

export default async function OnboardingPage() {
  const session = await requireSession();

  if (session.profile.diagnostic_completed_at) redirect('/dashboard');
  if (session.profile.onboarding_completed_at) redirect('/diagnostic');

  const target = session.target;
  const rowByDay = new Map(session.availability.map((row) => [row.day_of_week, row]));

  const availability: AvailabilityDayInput[] = WEEKDAYS.map(({ value }) => {
    const row = rowByDay.get(value);
    return {
      dayOfWeek: value,
      isAvailable: row?.is_available ?? value <= 5,
      minutes: row?.minutes ?? 60,
      startTime: row?.start_time ? row.start_time.slice(0, 5) : '18:00',
    };
  });

  const capacity = availability
    .filter((day) => day.isAvailable)
    .reduce((sum, day) => sum + day.minutes, 0);

  const defaultValues: OnboardingInput = {
    selfAssessedLevel: target?.self_assessed_level ?? 'B1',
    targetLevel: target?.target_level ?? 'B2',
    examDate: target?.exam_date ?? '',
    weeklyGoalMinutes: Math.min(target?.weekly_goal_minutes ?? 300, Math.max(capacity, 60)),
    personalityMode: session.preferences.personality_mode,
    dailyReminderEnabled: session.preferences.daily_reminder_enabled,
    reminderTime: session.preferences.reminder_time
      ? session.preferences.reminder_time.slice(0, 5)
      : '19:00',
    availability,
  };

  return (
    <OnboardingWizard defaultValues={defaultValues} fullName={session.profile.full_name} />
  );
}
