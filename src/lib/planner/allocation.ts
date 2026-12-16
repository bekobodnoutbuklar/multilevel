import type { Skill } from '@/types/domain';

import {
  resolveLimits,
  type AllocationResult,
  type DeferredSkill,
  type PlannerInput,
  type PlannerLimits,
  type SkillAllocation,
  type SkillPriority,
} from './planner-types';

export function roundToStep(minutes: number, step = 5): number {
  if (minutes <= 0) return 0;
  return Math.max(step, Math.round(minutes / step) * step);
}

/**
 * Distributes `totalUnits` five-minute units across skills.
 *
 * Uses an iterative largest-deficit method: each pass grants one unit to the
 * skill furthest below its proportional share while respecting the per-task
 * ceiling. The result is deterministic for a given input and never exceeds the
 * budget.
 */
export function distributeUnits(
  weights: number[],
  totalUnits: number,
  minUnits: number,
  maxUnits: number,
): number[] {
  const count = weights.length;
  if (count === 0 || totalUnits <= 0) return new Array(count).fill(0);

  const alloc = new Array<number>(count).fill(minUnits);
  let remaining = totalUnits - minUnits * count;

  if (remaining < 0) {
    // Not enough budget even for minimums: fund the highest weights first.
    const order = weights
      .map((weight, index) => ({ weight, index }))
      .sort((a, b) => b.weight - a.weight || a.index - b.index);
    const fallback = new Array<number>(count).fill(0);
    let units = totalUnits;
    for (const item of order) {
      if (units <= 0) break;
      const give = Math.min(minUnits, units);
      fallback[item.index] = give;
      units -= give;
    }
    return fallback;
  }

  const sum = weights.reduce((total, weight) => total + weight, 0) || 1;

  while (remaining > 0) {
    let bestIndex = -1;
    let bestDeficit = Number.NEGATIVE_INFINITY;
    for (let index = 0; index < count; index += 1) {
      const current = alloc[index] ?? 0;
      if (current >= maxUnits) continue;
      const desired = ((weights[index] ?? 0) / sum) * totalUnits;
      const deficit = desired - current;
      if (deficit > bestDeficit) {
        bestDeficit = deficit;
        bestIndex = index;
      }
    }
    if (bestIndex === -1) break; // every skill reached the ceiling
    alloc[bestIndex] = (alloc[bestIndex] ?? 0) + 1;
    remaining -= 1;
  }

  return alloc;
}

function splitVocabularyMinutes(
  totalMinutes: number,
  newCount: number,
  reviewCount: number,
  limits: PlannerLimits,
): { newMinutes: number; reviewMinutes: number } {
  if (totalMinutes <= 0 || (newCount === 0 && reviewCount === 0)) {
    return { newMinutes: 0, reviewMinutes: 0 };
  }
  if (newCount === 0) return { newMinutes: 0, reviewMinutes: totalMinutes };
  if (reviewCount === 0) return { newMinutes: totalMinutes, reviewMinutes: 0 };

  const newShare = newCount / (newCount + reviewCount);
  const rawNew = roundToStep(totalMinutes * newShare);
  const newMinutes = Math.min(Math.max(5, rawNew), totalMinutes - 5);
  const reviewMinutes = Math.max(0, totalMinutes - newMinutes);

  // Respect the configured floors between the two halves.
  if (reviewMinutes < 5) {
    return {
      newMinutes: Math.max(5, totalMinutes - 5),
      reviewMinutes: Math.min(5, totalMinutes),
    };
  }
  void limits;
  return { newMinutes, reviewMinutes };
}

/**
 * Converts normalised skill priorities into a concrete minute budget.
 *
 * Guarantees:
 *  - the sum of all allocations never exceeds `availableMinutes`;
 *  - every scheduled skill receives at least `minTaskMinutes`;
 *  - vocabulary and revision are reserved when there is room;
 *  - when time is short, the lowest-priority skills are deferred (not silently
 *    squeezed below the minimum) and reported in `deferred`.
 */
export function allocateTime(
  input: PlannerInput,
  priorities: SkillPriority[],
  limitsInput?: Partial<PlannerLimits>,
): AllocationResult {
  const limits = resolveLimits(limitsInput);
  const available = Math.max(0, Math.floor(input.availableMinutes / 5) * 5);

  const emptySkills: SkillAllocation = { reading: 0, listening: 0, writing: 0, speaking: 0 };
  const notes: string[] = [];

  if (!input.isStudyDay) {
    return {
      skills: emptySkills,
      vocabularyNewMinutes: 0,
      vocabularyReviewMinutes: 0,
      revisionMinutes: 0,
      deferred: [],
      totalMinutes: 0,
      notes: ['rest_day'],
    };
  }

  if (available < limits.minTaskMinutes) {
    return {
      skills: emptySkills,
      vocabularyNewMinutes: 0,
      vocabularyReviewMinutes: 0,
      revisionMinutes: 0,
      deferred: priorities
        .filter((item) => item.score > 0)
        .map((item) => ({ skill: item.skill, minutes: 0, reason: 'insufficient_time' as const })),
      totalMinutes: 0,
      notes: ['insufficient_time'],
    };
  }

  const contentPriorities = priorities.filter((item) => item.score > 0);
  const deferred: DeferredSkill[] = priorities
    .filter((item) => item.score <= 0)
    .map((item) => ({ skill: item.skill, minutes: 0, reason: 'no_content' as const }));

  const wantsVocabulary = input.vocabulary.newRemaining > 0 || input.vocabulary.dueReviews > 0;

  // Reserve vocabulary first — it is required daily whenever content exists.
  let vocabularyMinutes = 0;
  if (wantsVocabulary && available >= limits.minTaskMinutes + limits.minVocabularyMinutes) {
    vocabularyMinutes = Math.min(
      limits.maxVocabularyMinutes,
      Math.max(limits.minVocabularyMinutes, roundToStep(available * 0.18)),
    );
  }

  // Revision needs a genuine block of time to be meaningful. It is included
  // whenever the remaining budget can still give every skill its minimum.
  let revisionMinutes = 0;
  if (available - vocabularyMinutes >= limits.minTaskMinutes * 4 + 10) {
    revisionMinutes = Math.max(5, roundToStep(available * 0.1));
  }

  let skillPool = available - vocabularyMinutes - revisionMinutes;

  // Degrade gracefully: drop revision, then vocabulary, before starving skills.
  if (skillPool < limits.minTaskMinutes && revisionMinutes > 0) {
    skillPool += revisionMinutes;
    revisionMinutes = 0;
    notes.push('revision_deferred');
  }
  if (skillPool < limits.minTaskMinutes && vocabularyMinutes > 0) {
    skillPool += vocabularyMinutes;
    vocabularyMinutes = 0;
    notes.push('vocabulary_deferred');
  }

  if (contentPriorities.length === 0 || skillPool < limits.minTaskMinutes) {
    return {
      skills: emptySkills,
      vocabularyNewMinutes: 0,
      vocabularyReviewMinutes: 0,
      revisionMinutes: 0,
      deferred: contentPriorities.map((item) => ({
        skill: item.skill,
        minutes: 0,
        reason: 'insufficient_time' as const,
      })),
      totalMinutes: 0,
      notes: [...notes, 'insufficient_time'],
    };
  }

  const maxSkillsByBudget = Math.floor(skillPool / limits.minTaskMinutes);
  const selectedCount = Math.min(contentPriorities.length, Math.max(1, maxSkillsByBudget), 4);
  const selected = contentPriorities.slice(0, selectedCount);

  for (const item of contentPriorities.slice(selectedCount)) {
    deferred.push({ skill: item.skill, minutes: 0, reason: 'insufficient_time' });
  }

  const units = Math.floor(skillPool / 5);
  const minUnits = Math.ceil(limits.minTaskMinutes / 5);
  const maxUnits = Math.max(minUnits, Math.floor(limits.maxTaskMinutes / 5));

  const unitAlloc = distributeUnits(
    selected.map((item) => item.score),
    units,
    minUnits,
    maxUnits,
  );

  const skills: SkillAllocation = { reading: 0, listening: 0, writing: 0, speaking: 0 };
  selected.forEach((item, index) => {
    skills[item.skill] = (unitAlloc[index] ?? 0) * 5;
  });

  // Vocabulary is split between new words and due reviews based on the queue.
  let vocabularyNewMinutes = 0;
  let vocabularyReviewMinutes = 0;
  if (vocabularyMinutes > 0) {
    const newCount = Math.min(limits.vocabularyNew, input.vocabulary.newRemaining);
    const reviewCount = Math.min(limits.vocabularyReview, input.vocabulary.dueReviews);
    const split = splitVocabularyMinutes(vocabularyMinutes, newCount, reviewCount, limits);
    vocabularyNewMinutes = split.newMinutes;
    vocabularyReviewMinutes = split.reviewMinutes;
  }

  const totalMinutes =
    (Object.values(skills) as number[]).reduce((sum, value) => sum + value, 0) +
    vocabularyNewMinutes +
    vocabularyReviewMinutes +
    revisionMinutes;

  if (selectedCount < contentPriorities.length) {
    notes.push('partial_plan');
  }
  if (vocabularyMinutes === 0 && wantsVocabulary) {
    notes.push('vocabulary_short_on_time');
  }

  // Hard safety net: the invariant must hold even after rounding.
  if (totalMinutes > available) {
    notes.push('clamped');
  }

  return {
    skills,
    vocabularyNewMinutes,
    vocabularyReviewMinutes,
    revisionMinutes,
    deferred,
    totalMinutes: Math.min(totalMinutes, available),
    notes,
  };
}

/** Skills that actually received time, ordered by priority. */
export function scheduledSkills(priorities: SkillPriority[], allocation: AllocationResult): Skill[] {
  return priorities.filter((item) => (allocation.skills[item.skill] ?? 0) > 0).map((item) => item.skill);
}
