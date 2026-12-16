import type { ActivityType, Skill } from '@/types/domain';

import { allocateTime } from './allocation';
import { calculateSkillPriorities } from './priorities';
import {
  resolveLimits,
  type AllocationResult,
  type ContentSelection,
  type GeneratedPlan,
  type GeneratedTask,
  type PlannerInput,
  type SkillPriority,
} from './planner-types';

export const SKILL_LABELS: Record<Skill, string> = {
  reading: 'O‘qish',
  listening: 'Tinglash',
  writing: 'Yozish',
  speaking: 'Gapirish',
};

const CONTENT_TYPE_BY_SKILL: Record<Skill, ContentSelection['contentType']> = {
  reading: 'reading_passage',
  listening: 'listening_material',
  writing: 'writing_task',
  speaking: 'speaking_prompt',
};

function addMinutesToClock(start: string | null, minutes: number): string | null {
  if (!start) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(start);
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(mins)) return null;
  const total = hours * 60 + mins + minutes;
  const dayMinutes = ((total % 1440) + 1440) % 1440;
  const hh = String(Math.floor(dayMinutes / 60)).padStart(2, '0');
  const mm = String(dayMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export interface GeneratePlanOptions {
  contents?: Partial<Record<Skill, ContentSelection>>;
  vocabularyCounts?: { newCount: number; reviewCount: number };
}

/**
 * Builds the complete deterministic daily plan.
 *
 * This is the single entry point used by the application: it computes skill
 * priorities, allocates minutes and materialises ordered tasks with start
 * times. It has no database or framework dependency and is fully unit-tested.
 */
export function generateDailyPlan(
  input: PlannerInput,
  options: GeneratePlanOptions = {},
): GeneratedPlan {
  const limits = resolveLimits(input.limits);
  const priorities = calculateSkillPriorities(input, input.weights, limits);
  const allocation = allocateTime(input, priorities, input.limits);

  return buildTasks(input, priorities, allocation, limits, options);
}

export function buildTasks(
  input: PlannerInput,
  priorities: SkillPriority[],
  allocation: AllocationResult,
  limitsInput: ReturnType<typeof resolveLimits>,
  options: GeneratePlanOptions,
): GeneratedPlan {
  const limits = limitsInput;
  const tasks: GeneratedTask[] = [];
  const averagePriority =
    priorities.length > 0
      ? priorities.reduce((sum, item) => sum + item.score, 0) / priorities.length
      : 0;

  let clock = input.planStartTime;
  let order = 0;

  const pushTask = (task: Omit<GeneratedTask, 'sortOrder' | 'startTime'>) => {
    if (task.durationMinutes <= 0) return;
    tasks.push({
      ...task,
      sortOrder: order,
      startTime: clock,
    });
    clock = addMinutesToClock(clock, task.durationMinutes);
    order += 1;
  };

  // Skills, highest priority first so the hardest work happens while fresh.
  for (const priority of priorities) {
    const minutes = allocation.skills[priority.skill] ?? 0;
    if (minutes <= 0) continue;

    const content = options.contents?.[priority.skill];
    const isPrioritySkill = priority.score >= averagePriority;
    const title = content?.title?.trim() || `${SKILL_LABELS[priority.skill]} mashqi`;

    pushTask({
      activityType: priority.skill,
      skill: priority.skill,
      title,
      description: isPrioritySkill
        ? 'Ustuvor ko‘nikma: bugun ko‘proq vaqt ajratildi.'
        : 'Doimiy mashq: ko‘nikmani saqlab turish uchun.',
      durationMinutes: minutes,
      priority: priority.score,
      contentType: content?.contentType ?? CONTENT_TYPE_BY_SKILL[priority.skill],
      contentId: content?.contentId ?? null,
    });
  }

  // Vocabulary — new words then due reviews.
  const newCount = Math.min(
    limits.vocabularyNew,
    Math.max(0, options.vocabularyCounts?.newCount ?? input.vocabulary.newRemaining),
  );
  if (allocation.vocabularyNewMinutes > 0 && newCount > 0) {
    pushTask({
      activityType: 'vocabulary_new',
      skill: null,
      title: `Yangi so‘zlar (${newCount} ta)`,
      description: 'C1 lug‘at: yangi so‘zlar bilan tanishish va mustahkamlash.',
      durationMinutes: allocation.vocabularyNewMinutes,
      priority: 0.5,
      contentType: 'vocabulary',
      contentId: null,
    });
  }

  const reviewCount = Math.min(
    limits.vocabularyReview,
    Math.max(0, options.vocabularyCounts?.reviewCount ?? input.vocabulary.dueReviews),
  );
  if (allocation.vocabularyReviewMinutes > 0 && reviewCount > 0) {
    pushTask({
      activityType: 'vocabulary_review',
      skill: null,
      title: `Takrorlash (${reviewCount} ta)`,
      description: 'Intervalli takrorlash: muddati kelgan so‘zlar.',
      durationMinutes: allocation.vocabularyReviewMinutes,
      priority: 0.5,
      contentType: 'vocabulary',
      contentId: null,
    });
  }

  if (allocation.revisionMinutes > 0) {
    pushTask({
      activityType: 'revision',
      skill: null,
      title: 'Umumiy takrorlash',
      description: 'Oldingi mavzular va xatolar ustida ishlash.',
      durationMinutes: allocation.revisionMinutes,
      priority: 0.3,
      contentType: null,
      contentId: null,
    });
  }

  // Deduplicate defensively: one task per (activity, skill).
  const seen = new Set<string>();
  const unique = tasks.filter((task) => {
    const key = `${task.activityType}:${task.skill ?? 'none'}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const totalMinutes = unique.reduce((sum, task) => sum + task.durationMinutes, 0);

  const notes = [...allocation.notes];
  if (allocation.deferred.some((item) => item.reason === 'insufficient_time')) {
    notes.push('deferred_skills');
  }
  if (priorities.some((item) => item.incompleteEvidence)) {
    notes.push('incomplete_skill_evidence');
  }

  return {
    date: input.date,
    availableMinutes: input.availableMinutes,
    totalMinutes: Math.min(totalMinutes, input.availableMinutes),
    tasks: unique,
    priorities,
    deferred: allocation.deferred,
    notes,
  };
}

/** Activity types that count towards the study streak. */
export const STREAK_ACTIVITY_TYPES: readonly ActivityType[] = [
  'reading',
  'listening',
  'writing',
  'speaking',
  'vocabulary_new',
  'vocabulary_review',
  'revision',
  'mock_exam',
];
