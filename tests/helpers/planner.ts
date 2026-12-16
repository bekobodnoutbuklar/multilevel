import type { CefrLevel, Skill } from '@/types/domain';
import type { PlannerInput, SkillInput } from '@/lib/planner/planner-types';

export function skillInput(
  skill: Skill,
  overrides: Partial<SkillInput> = {},
): SkillInput {
  return {
    skill,
    level: 'B2' as CefrLevel,
    percentage: 60,
    previousPercentage: 60,
    daysSinceLastPractice: 1,
    completedLast7Days: 3,
    pendingEvaluation: false,
    hasContent: true,
    ...overrides,
  };
}

export function plannerInput(overrides: Partial<PlannerInput> = {}): PlannerInput {
  return {
    date: '2026-03-15',
    timezone: 'Asia/Tashkent',
    availableMinutes: 180,
    isStudyDay: true,
    planStartTime: '18:00',
    targetLevel: 'C1',
    examDate: null,
    skills: [
      skillInput('reading', { percentage: 70 }),
      skillInput('listening', { percentage: 60 }),
      skillInput('writing', { percentage: null, level: null, pendingEvaluation: true }),
      skillInput('speaking', { percentage: null, level: null, pendingEvaluation: true }),
    ],
    vocabulary: { newRemaining: 10, dueReviews: 10 },
    overdueTasks: 0,
    previousCompletionRate: 0.8,
    ...overrides,
  };
}
