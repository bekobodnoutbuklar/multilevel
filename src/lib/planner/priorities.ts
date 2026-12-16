import type { CefrLevel } from '@/types/domain';

import {
  levelValue,
  resolveWeights,
  type PlannerInput,
  type PlannerLimits,
  type PlannerWeights,
  type SkillInput,
  type SkillPriority,
} from './planner-types';

interface PriorityDraft extends SkillPriority {
  rawScore: number;
}

/** Percentage assumed for a skill that has never been assessed. */
export const UNASSESSED_PERCENTAGE = 50;

const URGENCY_TIERS: ReadonlyArray<{ maxDays: number; value: number }> = [
  { maxDays: 7, value: 1 },
  { maxDays: 14, value: 0.85 },
  { maxDays: 30, value: 0.65 },
  { maxDays: 60, value: 0.45 },
  { maxDays: 90, value: 0.3 },
  { maxDays: 180, value: 0.2 },
];

export function daysBetweenISO(fromISO: string, toISO: string): number {
  const from = Date.parse(`${fromISO}T00:00:00Z`);
  const to = Date.parse(`${toISO}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) return 0;
  return Math.round((to - from) / 86_400_000);
}

/**
 * Examination urgency in [0, 1]. Grows as the exam approaches; a distant or
 * unknown date yields a low but non-zero value so pacing still matters.
 */
export function urgencyScore(examDate: string | null, today: string): number {
  if (!examDate) return 0.15;
  const days = daysBetweenISO(today, examDate);
  if (days <= 0) return 1;
  for (const tier of URGENCY_TIERS) {
    if (days <= tier.maxDays) return tier.value;
  }
  return 0.1;
}

/**
 * Weakness in [0, 1]: 1 means no mastery, 0 means fully secure at target.
 * Combines the raw score with the distance between the assessed level and the
 * target level, so a B2 student targeting C1 still trains writing even after a
 * high B2 score.
 */
export function weaknessScore(input: SkillInput, targetLevel: CefrLevel): number {
  const percentage = input.percentage ?? UNASSESSED_PERCENTAGE;
  const scoreGap = 1 - Math.min(100, Math.max(0, percentage)) / 100;
  const levelGap = Math.max(0, levelValue(targetLevel) - levelValue(input.level));
  const combined = scoreGap * 0.7 + levelGap * 0.3;
  return Math.min(1, Math.max(0, combined));
}

/**
 * Stagnation in [0, 1]. Rewards skills that have been neglected recently and
 * penalises skills whose score is not improving.
 */
export function stagnationScore(input: SkillInput): number {
  const days = input.daysSinceLastPractice;
  const recency = days === null ? 1 : Math.min(1, Math.max(0, days / 7));

  // A skill practised a lot but not improving is also stagnating.
  const improvement =
    input.percentage !== null && input.previousPercentage !== null
      ? input.percentage - input.previousPercentage
      : 0;
  const noProgress = input.percentage !== null && improvement <= 0 ? 0.6 : 0;

  // Low weekly volume is a stagnation signal on its own.
  const lowVolume = input.completedLast7Days <= 1 ? 0.5 : 0;

  return Math.min(1, Math.max(0, recency * 0.5 + noProgress * 0.3 + lowVolume * 0.2));
}

export function overdueScore(overdueTasks: number): number {
  return Math.min(1, Math.max(0, overdueTasks / 3));
}

/**
 * Deterministic priority calculation.
 *
 * priority = base·baseWeight + weakness·weaknessWeight + stagnation·stagnationWeight
 *          + urgency·urgencyWeight + overdue·overdueWeight
 *
 * `base` is 1 for every skill that has published content, which guarantees that
 * strong skills are never ignored entirely.
 */
export function calculateSkillPriorities(
  input: PlannerInput,
  weightsInput?: Partial<PlannerWeights>,
  limits?: PlannerLimits,
): SkillPriority[] {
  const weights = resolveWeights(weightsInput);
  const urgency = urgencyScore(input.examDate, input.date);
  const overdue = overdueScore(input.overdueTasks);
  const completionPenalty = Math.min(0.2, Math.max(0, 1 - input.previousCompletionRate) * 0.2);

  const drafts: PriorityDraft[] = input.skills.map((skillInput) => {
    const base = skillInput.hasContent ? 1 : 0;
    const weakness = weaknessScore(skillInput, input.targetLevel);
    const stagnation = stagnationScore(skillInput);

    const raw =
      base * weights.base +
      weakness * weights.weakness +
      stagnation * weights.stagnation +
      urgency * weights.urgency +
      overdue * weights.overdue;

    // If yesterday went badly, slightly bias everything up; the normalisation
    // below keeps the numbers comparable.
    const adjusted = Math.min(1, raw + completionPenalty * 0.1);

    return {
      skill: skillInput.skill,
      score: 0,
      rawScore: adjusted,
      components: { base, weakness, stagnation, urgency, overdue },
      incompleteEvidence: skillInput.percentage === null || skillInput.level === null,
    };
  });

  const totalRaw = drafts.reduce((sum, item) => sum + item.rawScore, 0) || 1;
  const count = drafts.length || 1;

  const normalised = drafts.map((item) => {
    // Blend raw share with an equal split so no skill collapses to zero, then
    // re-normalise. This is what keeps strong skills on the schedule.
    const share = item.rawScore / totalRaw;
    const blended = share * 0.7 + (1 / count) * 0.3;
    return { ...item, score: Math.round(blended * 1000) / 1000 };
  });

  const scoreSum = normalised.reduce((sum, item) => sum + item.score, 0) || 1;
  const result = normalised
    .map((item) => ({ ...item, score: Math.round((item.score / scoreSum) * 1000) / 1000 }))
    .sort((a, b) => b.score - a.score || a.skill.localeCompare(b.skill));

  // Guarantee content availability is respected regardless of weights.
  return result.map((item) => {
    const source = input.skills.find((s) => s.skill === item.skill);
    if (source && !source.hasContent) {
      return { ...item, score: 0 };
    }
    return item;
  });
}

/**
 * Ensures a skill whose evidence is incomplete (writing/speaking awaiting a
 * human evaluator) is still scheduled, while clearly flagged as uncertain.
 */
export function pendingEvaluationSkills(priorities: SkillPriority[]): SkillPriority[] {
  return priorities.filter((item) => item.incompleteEvidence);
}
