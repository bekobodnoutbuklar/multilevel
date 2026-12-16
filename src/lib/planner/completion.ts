import type { DailyPlanTask, PlanTaskStatus } from '@/types/domain';

export interface CompletionSummary {
  total: number;
  completed: number;
  inProgress: number;
  skipped: number;
  pending: number;
  percentage: number;
  completedMinutes: number;
  remainingMinutes: number;
  isComplete: boolean;
  nextTaskId: string | null;
  started: boolean;
}

type TaskLike = Pick<DailyPlanTask, 'id' | 'status' | 'duration_minutes'> &
  Partial<Pick<DailyPlanTask, 'actual_minutes' | 'activity_type' | 'skill' | 'title'>>;

export function summarisePlan(tasks: TaskLike[]): CompletionSummary {
  let completed = 0;
  let inProgress = 0;
  let skipped = 0;
  let pending = 0;
  let completedMinutes = 0;
  let remainingMinutes = 0;
  let nextTaskId: string | null = null;

  for (const task of tasks) {
    const status: PlanTaskStatus = task.status;
    if (status === 'completed') {
      completed += 1;
      completedMinutes += task.actual_minutes ?? task.duration_minutes;
    } else if (status === 'in_progress') {
      inProgress += 1;
      remainingMinutes += task.duration_minutes;
      if (!nextTaskId) nextTaskId = task.id;
    } else if (status === 'skipped') {
      skipped += 1;
    } else {
      pending += 1;
      remainingMinutes += task.duration_minutes;
      if (!nextTaskId) nextTaskId = task.id;
    }
  }

  const total = tasks.length;
  const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);

  return {
    total,
    completed,
    inProgress,
    skipped,
    pending,
    percentage,
    completedMinutes,
    remainingMinutes,
    isComplete: total > 0 && completed + skipped === total,
    nextTaskId,
    started: completed > 0 || inProgress > 0,
  };
}

export function planStatusFromSummary(summary: CompletionSummary): 'generated' | 'in_progress' | 'completed' | 'partial' {
  if (summary.total === 0) return 'generated';
  if (summary.isComplete) return summary.completed === 0 ? 'partial' : 'completed';
  if (summary.started) return 'in_progress';
  return 'generated';
}

export interface StreakState {
  current: number;
  longest: number;
  lastStudyDate: string | null;
}

/**
 * Pure streak transition. Dates are ISO calendar dates in the student's
 * timezone; comparing strings avoids every daylight-saving edge case.
 */
export function advanceStreak(state: StreakState, studyDate: string): StreakState & { increased: boolean } {
  if (state.lastStudyDate === studyDate) {
    return { ...state, increased: false };
  }

  const previous = state.lastStudyDate ? Date.parse(`${state.lastStudyDate}T00:00:00Z`) : null;
  const current = Date.parse(`${studyDate}T00:00:00Z`);
  const isConsecutive =
    previous !== null && !Number.isNaN(previous) && current - previous === 86_400_000;

  const nextCurrent = isConsecutive ? state.current + 1 : 1;
  return {
    current: nextCurrent,
    longest: Math.max(state.longest, nextCurrent),
    lastStudyDate: studyDate,
    increased: true,
  };
}

/** Percentage of days in the window that had at least one study session. */
export function consistencyPercentage(activeDates: string[], windowDates: string[]): number {
  if (windowDates.length === 0) return 0;
  const active = new Set(activeDates);
  const hit = windowDates.filter((date) => active.has(date)).length;
  return Math.round((hit / windowDates.length) * 100);
}

/** Longest run of consecutive active dates within the given window. */
export function longestConsecutiveRun(activeDates: string[], windowDates: string[]): number {
  const active = new Set(activeDates);
  let best = 0;
  let run = 0;
  for (const date of windowDates) {
    if (active.has(date)) {
      run += 1;
      best = Math.max(best, run);
    } else {
      run = 0;
    }
  }
  return best;
}
