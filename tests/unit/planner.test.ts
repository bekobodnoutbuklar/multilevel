import { describe, expect, it } from 'vitest';

import {
  allocateTime,
  distributeUnits,
  roundToStep,
} from '@/lib/planner/allocation';
import { calculateSkillPriorities, urgencyScore } from '@/lib/planner/priorities';
import { generateDailyPlan } from '@/lib/planner/schedule-generator';
import { plannerInput, skillInput } from '../helpers/planner';

describe('urgencyScore', () => {
  it('is highest when the examination is imminent', () => {
    expect(urgencyScore('2026-03-20', '2026-03-15')).toBe(1);
  });

  it('decreases as the examination moves further away', () => {
    const near = urgencyScore('2026-03-25', '2026-03-15');
    const far = urgencyScore('2026-09-15', '2026-03-15');
    expect(near).toBeGreaterThan(far);
  });

  it('returns a low but non-zero value without an examination date', () => {
    const value = urgencyScore(null, '2026-03-15');
    expect(value).toBeGreaterThan(0);
    expect(value).toBeLessThan(urgencyScore('2026-03-25', '2026-03-15'));
  });
});

describe('calculateSkillPriorities', () => {
  it('gives a weaker skill a higher priority than a stronger one', () => {
    const input = plannerInput({
      skills: [
        skillInput('reading', { percentage: 92 }),
        skillInput('listening', { percentage: 40 }),
        skillInput('writing', { percentage: 50 }),
        skillInput('speaking', { percentage: 55 }),
      ],
    });
    const priorities = calculateSkillPriorities(input);
    const reading = priorities.find((item) => item.skill === 'reading');
    const listening = priorities.find((item) => item.skill === 'listening');
    expect(reading && listening).toBeTruthy();
    expect(listening!.score).toBeGreaterThan(reading!.score);
  });

  it('never assigns zero priority to a strong skill with content', () => {
    const input = plannerInput({
      skills: [
        skillInput('reading', { percentage: 100, level: 'C2', daysSinceLastPractice: 0 }),
        skillInput('listening', { percentage: 20 }),
        skillInput('writing', { percentage: 20 }),
        skillInput('speaking', { percentage: 20 }),
      ],
    });
    const priorities = calculateSkillPriorities(input);
    const reading = priorities.find((item) => item.skill === 'reading');
    expect(reading!.score).toBeGreaterThan(0);
  });

  it('raises priority for a skill that has been neglected', () => {
    const fresh = calculateSkillPriorities(
      plannerInput({
        skills: [
          skillInput('reading', { daysSinceLastPractice: 0, completedLast7Days: 5 }),
          skillInput('listening', { daysSinceLastPractice: 0, completedLast7Days: 5 }),
          skillInput('writing', { daysSinceLastPractice: 0, completedLast7Days: 5 }),
          skillInput('speaking', { daysSinceLastPractice: 0, completedLast7Days: 5 }),
        ],
      }),
    ).find((item) => item.skill === 'reading')!;

    const stale = calculateSkillPriorities(
      plannerInput({
        skills: [
          skillInput('reading', { daysSinceLastPractice: 14, completedLast7Days: 0 }),
          skillInput('listening', { daysSinceLastPractice: 0, completedLast7Days: 5 }),
          skillInput('writing', { daysSinceLastPractice: 0, completedLast7Days: 5 }),
          skillInput('speaking', { daysSinceLastPractice: 0, completedLast7Days: 5 }),
        ],
      }),
    ).find((item) => item.skill === 'reading')!;

    expect(stale.score).toBeGreaterThan(fresh.score);
  });

  it('marks missing evidence as incomplete instead of inventing a score', () => {
    const input = plannerInput({
      skills: [
        skillInput('reading'),
        skillInput('listening'),
        skillInput('writing', { percentage: null, level: null, pendingEvaluation: true }),
        skillInput('speaking', { percentage: null, level: null, pendingEvaluation: true }),
      ],
    });
    const priorities = calculateSkillPriorities(input);
    expect(priorities.find((item) => item.skill === 'writing')!.incompleteEvidence).toBe(true);
    expect(priorities.find((item) => item.skill === 'reading')!.incompleteEvidence).toBe(false);
  });

  it('normalises scores to a total of 1', () => {
    const priorities = calculateSkillPriorities(plannerInput());
    const total = priorities.reduce((sum, item) => sum + item.score, 0);
    expect(total).toBeCloseTo(1, 2);
  });

  it('excludes skills without published content', () => {
    const priorities = calculateSkillPriorities(
      plannerInput({
        skills: [
          skillInput('reading'),
          skillInput('listening'),
          skillInput('writing'),
          skillInput('speaking', { hasContent: false }),
        ],
      }),
    );
    expect(priorities.find((item) => item.skill === 'speaking')!.score).toBe(0);
  });
});

describe('distributeUnits', () => {
  it('respects minimum and maximum units', () => {
    const units = distributeUnits([0.4, 0.3, 0.2, 0.1], 26, 2, 12);
    expect(units.every((value) => value >= 2)).toBe(true);
    expect(units.every((value) => value <= 12)).toBe(true);
  });

  it('never exceeds the budget', () => {
    const units = distributeUnits([0.5, 0.5], 10, 2, 12);
    expect(units.reduce((sum, value) => sum + value, 0)).toBeLessThanOrEqual(10);
  });

  it('gives more units to a higher weight', () => {
    const units = distributeUnits([0.7, 0.2, 0.1], 20, 2, 12);
    expect(units[0]!).toBeGreaterThan(units[1]!);
  });

  it('falls back to the highest weights when the budget is below the minimum', () => {
    const units = distributeUnits([0.2, 0.8], 3, 2, 12);
    expect(units.reduce((sum, value) => sum + value, 0)).toBe(3);
    expect(units[1]!).toBeGreaterThan(units[0]!);
  });
});

describe('roundToStep', () => {
  it('rounds to five-minute increments', () => {
    expect(roundToStep(13)).toBe(15);
    expect(roundToStep(12)).toBe(10);
    expect(roundToStep(0)).toBe(0);
  });
});

describe('allocateTime', () => {
  it('never allocates more than the available time', () => {
    for (let available = 10; available <= 240; available += 5) {
      const input = plannerInput({ availableMinutes: available });
      const priorities = calculateSkillPriorities(input);
      const allocation = allocateTime(input, priorities);
      expect(allocation.totalMinutes).toBeLessThanOrEqual(available);
      const skillTotal = Object.values(allocation.skills).reduce((sum, value) => sum + value, 0);
      expect(skillTotal + allocation.vocabularyNewMinutes + allocation.vocabularyReviewMinutes + allocation.revisionMinutes).toBeLessThanOrEqual(available);
    }
  });

  it('schedules all four skills when there is enough time', () => {
    const input = plannerInput({ availableMinutes: 180 });
    const allocation = allocateTime(input, calculateSkillPriorities(input));
    expect(allocation.skills.reading).toBeGreaterThan(0);
    expect(allocation.skills.listening).toBeGreaterThan(0);
    expect(allocation.skills.writing).toBeGreaterThan(0);
    expect(allocation.skills.speaking).toBeGreaterThan(0);
    expect(allocation.vocabularyNewMinutes).toBeGreaterThan(0);
    expect(allocation.vocabularyReviewMinutes).toBeGreaterThan(0);
    expect(allocation.revisionMinutes).toBeGreaterThan(0);
  });

  it('gives the weakest skill more time than the strongest', () => {
    const input = plannerInput({
      availableMinutes: 180,
      skills: [
        skillInput('reading', { percentage: 95, level: 'C2' }),
        skillInput('listening', { percentage: 30, level: 'A2' }),
        skillInput('writing', { percentage: 60 }),
        skillInput('speaking', { percentage: 60 }),
      ],
    });
    const allocation = allocateTime(input, calculateSkillPriorities(input));
    expect(allocation.skills.listening).toBeGreaterThan(allocation.skills.reading);
  });

  it('defers skills instead of creating an impossible schedule', () => {
    const input = plannerInput({ availableMinutes: 30 });
    const allocation = allocateTime(input, calculateSkillPriorities(input));
    expect(allocation.totalMinutes).toBeLessThanOrEqual(30);
    expect(allocation.deferred.length).toBeGreaterThan(0);
  });

  it('produces an empty plan on a rest day', () => {
    const input = plannerInput({ isStudyDay: false });
    const allocation = allocateTime(input, calculateSkillPriorities(input));
    expect(allocation.totalMinutes).toBe(0);
    expect(allocation.notes).toContain('rest_day');
  });

  it('produces no tasks when time is below the minimum task length', () => {
    const input = plannerInput({ availableMinutes: 5 });
    const allocation = allocateTime(input, calculateSkillPriorities(input));
    expect(allocation.totalMinutes).toBe(0);
    expect(allocation.notes).toContain('insufficient_time');
  });

  it('still schedules vocabulary when no new words remain but reviews are due', () => {
    const input = plannerInput({
      availableMinutes: 90,
      vocabulary: { newRemaining: 0, dueReviews: 8 },
    });
    const allocation = allocateTime(input, calculateSkillPriorities(input));
    expect(allocation.vocabularyReviewMinutes).toBeGreaterThan(0);
    expect(allocation.vocabularyNewMinutes).toBe(0);
  });
});

describe('generateDailyPlan', () => {
  it('creates ordered, unique tasks within the budget', () => {
    const plan = generateDailyPlan(plannerInput());
    expect(plan.tasks.length).toBeGreaterThanOrEqual(6);
    const keys = plan.tasks.map((task) => `${task.activityType}:${task.skill ?? 'none'}`);
    expect(new Set(keys).size).toBe(keys.length);
    const total = plan.tasks.reduce((sum, task) => sum + task.durationMinutes, 0);
    expect(total).toBeLessThanOrEqual(plan.availableMinutes);
    expect(plan.totalMinutes).toBeLessThanOrEqual(plan.availableMinutes);
  });

  it('starts tasks at the configured time and chains durations', () => {
    const plan = generateDailyPlan(plannerInput({ planStartTime: '18:00' }));
    expect(plan.tasks[0]!.startTime).toBe('18:00');
    const first = plan.tasks[0]!;
    const second = plan.tasks[1]!;
    const [hh = 0, mm = 0] = first.startTime!.split(':').map(Number);
    const expected = `${String(Math.floor((hh * 60 + mm + first.durationMinutes) / 60)).padStart(2, '0')}:${String(
      (hh * 60 + mm + first.durationMinutes) % 60,
    ).padStart(2, '0')}`;
    expect(second.startTime).toBe(expected);
  });

  it('inserts vocabulary and revision tasks', () => {
    const plan = generateDailyPlan(plannerInput());
    expect(plan.tasks.some((task) => task.activityType === 'vocabulary_new')).toBe(true);
    expect(plan.tasks.some((task) => task.activityType === 'vocabulary_review')).toBe(true);
    expect(plan.tasks.some((task) => task.activityType === 'revision')).toBe(true);
  });

  it('respects an attached content selection', () => {
    const plan = generateDailyPlan(plannerInput(), {
      contents: {
        reading: {
          contentType: 'reading_passage',
          contentId: 'passage-1',
          title: 'The Silk Road Reconsidered',
        },
      },
    });
    const reading = plan.tasks.find((task) => task.skill === 'reading')!;
    expect(reading.title).toBe('The Silk Road Reconsidered');
    expect(reading.contentId).toBe('passage-1');
  });

  it('flags incomplete evidence for manual-only skills', () => {
    const plan = generateDailyPlan(plannerInput());
    expect(plan.notes).toContain('incomplete_skill_evidence');
  });

  it('produces an empty plan on a rest day', () => {
    const plan = generateDailyPlan(plannerInput({ isStudyDay: false }));
    expect(plan.tasks).toHaveLength(0);
  });
});
