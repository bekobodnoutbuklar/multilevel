import type { ActivityType, CefrLevel, Skill } from '@/types/domain';

export interface PlannerWeights {
  base: number;
  weakness: number;
  stagnation: number;
  urgency: number;
  overdue: number;
}

export interface PlannerLimits {
  minTaskMinutes: number;
  maxTaskMinutes: number;
  maxSkillTasks: number;
  vocabularyNew: number;
  vocabularyReview: number;
  minVocabularyMinutes: number;
  maxVocabularyMinutes: number;
}

export interface SkillInput {
  skill: Skill;
  /** Latest assessed CEFR level for this skill, if any evidence exists. */
  level: CefrLevel | null;
  /** Latest assessed percentage (0-100). Null when never assessed. */
  percentage: number | null;
  /** Previous assessed percentage, used to detect stagnation. */
  previousPercentage: number | null;
  /** Days since the last completed activity in this skill. */
  daysSinceLastPractice: number | null;
  /** Tasks completed in this skill over the last 7 days. */
  completedLast7Days: number;
  /** True when a submission is waiting for a human evaluator. */
  pendingEvaluation: boolean;
  /** False when no published content exists for the skill. */
  hasContent: boolean;
}

export interface VocabularyInput {
  newRemaining: number;
  dueReviews: number;
}

export interface PlannerInput {
  date: string;
  timezone: string;
  availableMinutes: number;
  isStudyDay: boolean;
  planStartTime: string | null;
  targetLevel: CefrLevel;
  examDate: string | null;
  skills: SkillInput[];
  vocabulary: VocabularyInput;
  overdueTasks: number;
  /** Share of yesterday's (or last week's) tasks that were completed, 0-1. */
  previousCompletionRate: number;
  weights?: Partial<PlannerWeights>;
  limits?: Partial<PlannerLimits>;
}

export interface SkillPriority {
  skill: Skill;
  /** Normalised 0-1 priority score. */
  score: number;
  /** Raw weighted components, useful for explaining the plan. */
  components: {
    base: number;
    weakness: number;
    stagnation: number;
    urgency: number;
    overdue: number;
  };
  /** True when the skill has never been assessed (writing/speaking often are). */
  incompleteEvidence: boolean;
}

export interface ContentSelection {
  contentType:
    | 'reading_passage'
    | 'listening_material'
    | 'writing_task'
    | 'speaking_prompt'
    | 'mock_exam'
    | null;
  contentId: string | null;
  title: string;
}

export interface GeneratedTask {
  activityType: ActivityType;
  skill: Skill | null;
  title: string;
  description: string;
  durationMinutes: number;
  priority: number;
  sortOrder: number;
  startTime: string | null;
  contentType: string | null;
  contentId: string | null;
}

export interface DeferredSkill {
  skill: Skill;
  minutes: number;
  reason: 'insufficient_time' | 'no_content';
}

export interface GeneratedPlan {
  date: string;
  availableMinutes: number;
  totalMinutes: number;
  tasks: GeneratedTask[];
  priorities: SkillPriority[];
  deferred: DeferredSkill[];
  notes: string[];
}

export type SkillAllocation = Record<Skill, number>;

export interface AllocationResult {
  skills: SkillAllocation;
  vocabularyNewMinutes: number;
  vocabularyReviewMinutes: number;
  revisionMinutes: number;
  deferred: DeferredSkill[];
  totalMinutes: number;
  notes: string[];
}

export const DEFAULT_WEIGHTS: PlannerWeights = {
  base: 0.35,
  weakness: 0.3,
  stagnation: 0.15,
  urgency: 0.15,
  overdue: 0.05,
};

export const DEFAULT_LIMITS: PlannerLimits = {
  minTaskMinutes: 10,
  maxTaskMinutes: 60,
  maxSkillTasks: 2,
  vocabularyNew: 10,
  vocabularyReview: 10,
  minVocabularyMinutes: 15,
  maxVocabularyMinutes: 30,
};

export const CEFR_ORDER: readonly CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export function levelIndex(level: CefrLevel | null): number {
  if (!level) return 0;
  const index = CEFR_ORDER.indexOf(level);
  return index < 0 ? 0 : index;
}

export function levelValue(level: CefrLevel | null): number {
  return levelIndex(level) / (CEFR_ORDER.length - 1);
}

export function resolveWeights(weights?: Partial<PlannerWeights>): PlannerWeights {
  const merged: PlannerWeights = { ...DEFAULT_WEIGHTS, ...weights };
  const total =
    merged.base + merged.weakness + merged.stagnation + merged.urgency + merged.overdue;
  if (total <= 0) return { ...DEFAULT_WEIGHTS };
  // Normalise so the weights always sum to 1 regardless of administrator input.
  return {
    base: merged.base / total,
    weakness: merged.weakness / total,
    stagnation: merged.stagnation / total,
    urgency: merged.urgency / total,
    overdue: merged.overdue / total,
  };
}

export function resolveLimits(limits?: Partial<PlannerLimits>): PlannerLimits {
  const merged: PlannerLimits = { ...DEFAULT_LIMITS, ...limits };
  const min = Math.max(5, Math.round(merged.minTaskMinutes));
  const max = Math.max(min, Math.round(merged.maxTaskMinutes));
  return {
    ...merged,
    minTaskMinutes: min,
    maxTaskMinutes: max,
    maxSkillTasks: Math.max(1, Math.round(merged.maxSkillTasks)),
    vocabularyNew: Math.max(0, Math.round(merged.vocabularyNew)),
    vocabularyReview: Math.max(0, Math.round(merged.vocabularyReview)),
    minVocabularyMinutes: Math.max(5, Math.round(merged.minVocabularyMinutes)),
    maxVocabularyMinutes: Math.max(
      Math.max(5, Math.round(merged.minVocabularyMinutes)),
      Math.round(merged.maxVocabularyMinutes),
    ),
  };
}
