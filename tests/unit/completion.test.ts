import { describe, expect, it } from 'vitest';

import {
  advanceStreak,
  consistencyPercentage,
  longestConsecutiveRun,
  planStatusFromSummary,
  summarisePlan,
} from '@/lib/planner/completion';
import { adjustPlan } from '@/lib/planner/schedule-adjustment';
import type { ExistingTask } from '@/lib/planner/schedule-adjustment';
import { calculateSkillPriorities } from '@/lib/planner/priorities';
import { plannerInput } from '../helpers/planner';

describe('summarisePlan', () => {
  const tasks = [
    { id: 'a', status: 'completed' as const, duration_minutes: 30, actual_minutes: 25 },
    { id: 'b', status: 'pending' as const, duration_minutes: 20 },
    { id: 'c', status: 'skipped' as const, duration_minutes: 10 },
  ];

  it('counts statuses and minutes', () => {
    const summary = summarisePlan(tasks);
    expect(summary.total).toBe(3);
    expect(summary.completed).toBe(1);
    expect(summary.pending).toBe(1);
    expect(summary.skipped).toBe(1);
    expect(summary.completedMinutes).toBe(25);
    expect(summary.remainingMinutes).toBe(20);
    expect(summary.percentage).toBe(33);
    expect(summary.nextTaskId).toBe('b');
  });

  it('detects completion including explicit skips', () => {
    const summary = summarisePlan([
      { id: 'a', status: 'completed', duration_minutes: 30 },
      { id: 'b', status: 'skipped', duration_minutes: 20 },
    ]);
    expect(summary.isComplete).toBe(true);
    expect(planStatusFromSummary(summary)).toBe('completed');
  });

  it('does not mark an empty plan as complete', () => {
    expect(summarisePlan([]).isComplete).toBe(false);
  });
});

describe('advanceStreak', () => {
  it('starts a streak on the first day', () => {
    const next = advanceStreak({ current: 0, longest: 0, lastStudyDate: null }, '2026-03-15');
    expect(next.current).toBe(1);
    expect(next.longest).toBe(1);
    expect(next.increased).toBe(true);
  });

  it('increments on consecutive days', () => {
    const next = advanceStreak(
      { current: 4, longest: 6, lastStudyDate: '2026-03-15' },
      '2026-03-16',
    );
    expect(next.current).toBe(5);
    expect(next.longest).toBe(6);
  });

  it('resets after a gap', () => {
    const next = advanceStreak(
      { current: 4, longest: 6, lastStudyDate: '2026-03-10' },
      '2026-03-16',
    );
    expect(next.current).toBe(1);
    expect(next.longest).toBe(6);
  });

  it('is idempotent within the same day', () => {
    const next = advanceStreak(
      { current: 4, longest: 6, lastStudyDate: '2026-03-16' },
      '2026-03-16',
    );
    expect(next.current).toBe(4);
    expect(next.increased).toBe(false);
  });
});

describe('consistency metrics', () => {
  const window = ['2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13', '2026-03-14'];

  it('computes the active share of a window', () => {
    expect(consistencyPercentage(['2026-03-10', '2026-03-12'], window)).toBe(40);
  });

  it('finds the longest consecutive run', () => {
    expect(
      longestConsecutiveRun(
        ['2026-03-10', '2026-03-11', '2026-03-12', '2026-03-14'],
        window,
      ),
    ).toBe(3);
  });

  it('returns zero for empty windows', () => {
    expect(consistencyPercentage([], [])).toBe(0);
  });
});

describe('adjustPlan', () => {
  const existing: ExistingTask[] = [
    { id: '1', activityType: 'reading', skill: 'reading', status: 'completed', durationMinutes: 40 },
    { id: '2', activityType: 'listening', skill: 'listening', status: 'pending', durationMinutes: 40 },
    { id: '3', activityType: 'writing', skill: 'writing', status: 'pending', durationMinutes: 40 },
    { id: '4', activityType: 'speaking', skill: 'speaking', status: 'pending', durationMinutes: 30 },
  ];

  it('preserves completed work and fits the remaining budget', () => {
    const input = plannerInput({ availableMinutes: 120 });
    const result = adjustPlan({
      existing,
      priorities: calculateSkillPriorities(input),
      input,
    });
    expect(result.preservedIds).toContain('1');
    expect(result.updates.map((item) => item.id)).not.toContain('1');
    expect(result.totalMinutesAfter).toBeLessThanOrEqual(120);
  });

  it('does not delete completed tasks even when time shrinks sharply', () => {
    const input = plannerInput({ availableMinutes: 45 });
    const result = adjustPlan({
      existing,
      priorities: calculateSkillPriorities(input),
      input,
    });
    expect(result.preservedIds).toEqual(['1']);
    expect(result.removedIds.length).toBeGreaterThan(0);
  });
});
