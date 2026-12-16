'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { planStatusFromSummary, summarisePlan } from '@/lib/planner/completion';
import { buildPlannerPreview } from '@/features/planner/data';

export interface PlanActionResult {
  ok?: boolean;
  error?: string;
}

const completeSchema = z.object({
  taskId: z.string().uuid(),
  status: z.enum(['completed', 'skipped']),
  actualMinutes: z.number().int().min(0).max(600).optional(),
});

export async function generatePlanAction(): Promise<void> {
  const session = await requireStudent();
  const supabase = await createServerSupabaseClient();
  const preview = await buildPlannerPreview(supabase, session);

  if (!preview.isStudyDay) {
    revalidatePath('/plan');
    redirect('/plan');
  }

  const tasks = preview.plan.tasks.map((task) => ({
    activity_type: task.activityType,
    skill: task.skill ?? '',
    title: task.title,
    description: task.description,
    duration_minutes: task.durationMinutes,
    priority: task.priority,
    sort_order: task.sortOrder,
    content_type: task.contentType ?? '',
    content_id: task.contentId ?? '',
    start_time: task.startTime ?? '',
  }));

  const { error } = await supabase.rpc('create_daily_plan', {
    p_plan_date: preview.input.date,
    p_timezone: preview.input.timezone,
    p_available_minutes: preview.input.availableMinutes,
    p_total_minutes: preview.plan.totalMinutes,
    p_algorithm_version: 'v1',
    p_tasks: tasks,
  });

  if (error) {
    redirect('/plan?error=generate');
  }

  revalidatePath('/plan');
  revalidatePath('/dashboard');
  redirect('/plan?created=1');
}

export async function startPlanTaskAction(taskId: string): Promise<PlanActionResult> {
  const session = await requireStudent();
  if (!z.string().uuid().safeParse(taskId).success) {
    return { error: 'Vazifa topilmadi.' };
  }

  const supabase = await createServerSupabaseClient();
  const { data: taskData } = await supabase
    .from('daily_plan_tasks')
    .select('id, plan_id, status')
    .eq('id', taskId)
    .eq('user_id', session.userId)
    .maybeSingle();

  const task = taskData as unknown as { id: string; plan_id: string; status: string } | null;
  if (!task) return { error: 'Vazifa topilmadi.' };
  if (task.status !== 'pending') return { ok: true };

  const { error } = await supabase
    .from('daily_plan_tasks')
    .update({ status: 'in_progress' })
    .eq('id', taskId)
    .eq('user_id', session.userId);

  if (error) return { error: 'Vazifa holatini yangilab bo‘lmadi.' };

  await supabase
    .from('daily_plans')
    .update({ status: 'in_progress' })
    .eq('id', task.plan_id)
    .eq('user_id', session.userId)
    .eq('status', 'generated');

  revalidatePath('/plan');
  revalidatePath('/dashboard');
  return { ok: true };
}

export async function completePlanTaskAction(input: unknown): Promise<PlanActionResult> {
  const session = await requireStudent();
  const parsed = completeSchema.safeParse(input);
  if (!parsed.success) return { error: 'Ma’lumotlarni tekshiring.' };

  const { taskId, status } = parsed.data;
  const supabase = await createServerSupabaseClient();

  const { data: taskData } = await supabase
    .from('daily_plan_tasks')
    .select('id, plan_id, status, duration_minutes, skill, activity_type')
    .eq('id', taskId)
    .eq('user_id', session.userId)
    .maybeSingle();

  const task = taskData as unknown as
    | {
        id: string;
        plan_id: string;
        status: string;
        duration_minutes: number;
        skill: string | null;
        activity_type: string;
      }
    | null;

  if (!task) return { error: 'Vazifa topilmadi.' };
  if (task.status === 'completed') return { ok: true };

  const duration = Math.max(1, Number(task.duration_minutes) || 1);
  const actualMinutes = Math.min(
    duration * 2,
    Math.max(0, parsed.data.actualMinutes ?? duration),
  );

  const { error: updateError } = await supabase
    .from('daily_plan_tasks')
    .update({
      status,
      completed_at: status === 'completed' ? new Date().toISOString() : null,
      actual_minutes: status === 'completed' ? actualMinutes : null,
    })
    .eq('id', taskId)
    .eq('user_id', session.userId);

  if (updateError) return { error: 'Vazifani saqlab bo‘lmadi.' };

  if (status === 'completed') {
    const endedAt = new Date();
    const startedAt = new Date(endedAt.getTime() - actualMinutes * 60_000);

    await supabase.from('study_sessions').insert({
      user_id: session.userId,
      task_id: task.id,
      skill: task.skill,
      activity_type: task.activity_type,
      started_at: startedAt.toISOString(),
      ended_at: endedAt.toISOString(),
      duration_minutes: actualMinutes,
    });

    await supabase.rpc('record_my_study_day', {});
  }

  const { data: planTasks } = await supabase
    .from('daily_plan_tasks')
    .select('id, status, duration_minutes, actual_minutes, activity_type, skill, title')
    .eq('plan_id', task.plan_id)
    .eq('user_id', session.userId);

  if (planTasks) {
    const summary = summarisePlan(planTasks as never);
    await supabase
      .from('daily_plans')
      .update({ status: planStatusFromSummary(summary) })
      .eq('id', task.plan_id)
      .eq('user_id', session.userId);
  }

  revalidatePath('/plan');
  revalidatePath('/dashboard');
  revalidatePath('/analytics');
  return { ok: true };
}
