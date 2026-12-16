'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export interface ProfileActionResult {
  ok: boolean;
  error?: 'invalid' | 'failed';
}

const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  targetLevel: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  examDate: z
    .string()
    .trim()
    .refine((value) => value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value), 'Invalid date')
    .optional(),
  weeklyGoalMinutes: z.number().int().min(0).max(3000),
});

export interface ProfileUpdateInput {
  fullName: string;
  targetLevel: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  examDate?: string;
  weeklyGoalMinutes: number;
}

/**
 * Updates the caller's display name and study targets.
 *
 * Both writes go through the caller-scoped Supabase client so column-level
 * grants and the owner RLS policies apply: `profiles` only exposes display
 * columns for update, and `student_targets` is owner-only. The current CEFR
 * level is never editable here — it is derived from assessment evidence.
 */
export async function updateProfileAction(input: ProfileUpdateInput): Promise<ProfileActionResult> {
  const session = await requireStudent();
  const parsed = profileUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };

  const data = parsed.data;
  const examDate = data.examDate && data.examDate.length > 0 ? data.examDate : null;

  if (examDate) {
    const parsedDate = Date.parse(`${examDate}T00:00:00Z`);
    if (!Number.isFinite(parsedDate) || new Date(parsedDate).toISOString().slice(0, 10) !== examDate) {
      return { ok: false, error: 'invalid' };
    }
  }

  const supabase = await createServerSupabaseClient();

  const { error: profileError } = await supabase
    .from('profiles')
    .update({ full_name: data.fullName })
    .eq('id', session.userId);
  if (profileError) return { ok: false, error: 'failed' };

  const { error: targetError } = await supabase.from('student_targets').upsert(
    {
      user_id: session.userId,
      target_level: data.targetLevel,
      exam_date: examDate,
      weekly_goal_minutes: data.weeklyGoalMinutes,
    },
    { onConflict: 'user_id' },
  );
  if (targetError) return { ok: false, error: 'failed' };

  revalidatePath('/profile');
  revalidatePath('/settings');
  revalidatePath('/dashboard');
  revalidatePath('/plan');
  revalidatePath('/', 'layout');
  return { ok: true };
}
