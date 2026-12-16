import type { ActivityType, Skill } from '@/types/domain';

import { allocateTime } from './allocation';
import { buildTasks } from './schedule-generator';
import {
  resolveLimits,
  type GeneratedTask,
  type PlannerInput,
  type SkillPriority,
} from './planner-types';

export interface ExistingTask {
  id: string;
  activityType: ActivityType;
  skill: Skill | null;
  status: 'pending' | 'in_progress' | 'completed' | 'skipped';
  durationMinutes: number;
}

export interface PlanAdjustment {
  /** Pending tasks whose duration/order should change. */
  updates: Array<{ id: string; durationMinutes: number; sortOrder: number; startTime: string | null }>;
  /** Pending tasks that no longer fit and must be removed. */
  removedIds: string[];
  /** Brand new tasks to insert. */
  additions: GeneratedTask[];
  /** Completed/skipped task ids, always preserved untouched. */
  preservedIds: string[];
  totalMinutesAfter: number;
  notes: string[];
}

function taskKey(activityType: ActivityType, skill: Skill | null): string {
  return `${activityType}:${skill ?? 'none'}`;
}

/**
 * Reconciles an existing day plan with a freshly generated one.
 *
 * Historical and completed work is never deleted: tasks with status
 * `completed` (or `skipped`, which is an explicit student decision) are
 * preserved verbatim. Only pending / in-progress tasks are updated, added or
 * removed so the remaining plan always fits the remaining time budget.
 */
export function adjustPlan(params: {
  existing: ExistingTask[];
  priorities: SkillPriority[];
  input: PlannerInput;
}): PlanAdjustment {
  const { existing, priorities, input } = params;
  const limits = resolveLimits(input.limits);

  const preserved = existing.filter(
    (task) => task.status === 'completed' || task.status === 'skipped',
  );
  const pending = existing.filter(
    (task) => task.status === 'pending' || task.status === 'in_progress',
  );

  const preservedMinutes = preserved.reduce((sum, task) => sum + task.durationMinutes, 0);
  const budget = Math.max(0, input.availableMinutes - preservedMinutes);

  const adjustedInput: PlannerInput = { ...input, availableMinutes: budget };
  const allocation = allocateTime(adjustedInput, priorities, input.limits);
  const regenerated = buildTasks(adjustedInput, priorities, allocation, limits, {});

  const pendingByKey = new Map(
    pending.map((task) => [taskKey(task.activityType, task.skill), task]),
  );
  const targetKeys = new Set(regenerated.tasks.map((task) => taskKey(task.activityType, task.skill)));

  const updates: PlanAdjustment['updates'] = [];
  const additions: GeneratedTask[] = [];
  const removedIds: string[] = [];
  const notes: string[] = [];

  for (const task of regenerated.tasks) {
    const key = taskKey(task.activityType, task.skill);
    const match = pendingByKey.get(key);
    if (match) {
      updates.push({
        id: match.id,
        durationMinutes: task.durationMinutes,
        sortOrder: task.sortOrder,
        startTime: task.startTime,
      });
      pendingByKey.delete(key);
    } else {
      additions.push(task);
    }
  }

  // Anything left unmatched no longer fits the budget.
  for (const [key, task] of pendingByKey) {
    if (!targetKeys.has(key)) removedIds.push(task.id);
  }

  const totalMinutesAfter =
    preservedMinutes + regenerated.tasks.reduce((sum, task) => sum + task.durationMinutes, 0);

  if (removedIds.length > 0) notes.push('tasks_deferred');
  if (additions.length > 0) notes.push('tasks_added');
  if (preservedMinutes > 0) notes.push('progress_preserved');

  return {
    updates,
    removedIds,
    additions,
    preservedIds: preserved.map((task) => task.id),
    totalMinutesAfter,
    notes,
  };
}

/**
 * Future plans are recalculated after a meaningful assessment change, but not
 * on every page view. Today's plan is never regenerated destructively.
 */
export function shouldRecalculateFuture(
  assessmentPercentChange: number,
  daysSinceLastRecalculation: number,
): boolean {
  return Math.abs(assessmentPercentChange) >= 5 || daysSinceLastRecalculation >= 7;
}
