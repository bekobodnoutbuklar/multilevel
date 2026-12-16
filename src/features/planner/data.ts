import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { SessionContext } from '@/lib/auth/session';
import {
  addDaysISO,
  isoDateInTimezone,
  isoWeekday,
  todayISO,
} from '@/lib/utils/date';
import type {
  CefrLevel,
  Skill,
} from '@/types/domain';
import {
  levelIndex,
  type ContentSelection,
  type GeneratedPlan,
  type PlannerInput,
  type PlannerLimits,
  type PlannerWeights,
  type SkillInput,
} from '@/lib/planner/planner-types';
import { generateDailyPlan } from '@/lib/planner/schedule-generator';
import { hashSeed } from '@/lib/vocabulary/daily';
import type { Database } from '@/types/database';

const SKILLS: Skill[] = ['reading', 'listening', 'writing', 'speaking'];

const CONTENT_TYPE: Record<Skill, ContentSelection['contentType']> = {
  reading: 'reading_passage',
  listening: 'listening_material',
  writing: 'writing_task',
  speaking: 'speaking_prompt',
};

interface AssessmentRow {
  skill: Skill;
  percentage: number | string | null;
  level: CefrLevel | null;
  status: string;
  assessed_at: string;
}

interface SessionRow {
  skill: Skill | null;
  activity_type: string;
  started_at: string;
}

interface PlanTaskRow {
  status: string;
}

interface ContentRow {
  id: string;
  title: string;
  cefr_level: CefrLevel;
}

export interface PlannerPreview {
  input: PlannerInput;
  plan: GeneratedPlan;
  contents: Partial<Record<Skill, ContentSelection>>;
  isStudyDay: boolean;
  hasStudyContent: boolean;
}

function readWeights(value: unknown): Partial<PlannerWeights> | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  const pick = (key: string) => {
    const number = Number(record[key]);
    return Number.isFinite(number) ? number : undefined;
  };
  const weights = {
    base: pick('base'),
    weakness: pick('weakness'),
    stagnation: pick('stagnation'),
    urgency: pick('urgency'),
    overdue: pick('overdue'),
  };
  return Object.values(weights).some((item) => item !== undefined) ? weights : undefined;
}

function readLimits(value: unknown): Partial<PlannerLimits> | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  const pick = (key: string) => {
    const number = Number(record[key]);
    return Number.isFinite(number) ? number : undefined;
  };
  const limits = {
    minTaskMinutes: pick('minTaskMinutes'),
    maxTaskMinutes: pick('maxTaskMinutes'),
    maxSkillTasks: pick('maxSkillTasks'),
    vocabularyNew: pick('vocabularyNew'),
    vocabularyReview: pick('vocabularyReview'),
    minVocabularyMinutes: pick('minVocabularyMinutes'),
    maxVocabularyMinutes: pick('maxVocabularyMinutes'),
  };
  return Object.values(limits).some((item) => item !== undefined) ? limits : undefined;
}

function pickClosest<T extends { cefr_level: CefrLevel; title: string }>(
  items: T[],
  target: CefrLevel,
  seed: string,
): T | null {
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => {
    const distance =
      Math.abs(levelIndex(a.cefr_level) - levelIndex(target)) -
      Math.abs(levelIndex(b.cefr_level) - levelIndex(target));
    if (distance !== 0) return distance;
    return a.title.localeCompare(b.title);
  });
  const shortlist = sorted.slice(0, 5);
  return shortlist[hashSeed(seed) % shortlist.length] ?? sorted[0] ?? null;
}

/**
 * Collects every fact the deterministic planner needs and runs it. No random
 * numbers and no external services: the same day and the same data always
 * produce the same plan.
 */
export async function buildPlannerPreview(
  supabase: SupabaseClient<Database>,
  session: SessionContext,
): Promise<PlannerPreview> {
  const timezone = session.profile.timezone || 'Asia/Tashkent';
  const date = todayISO(timezone);
  const weekday = isoWeekday(timezone);
  const weekAgo = addDaysISO(date, -6);

  const availability = session.availability.find((row) => row.day_of_week === weekday);
  const isStudyDay = availability ? availability.is_available : weekday <= 5;
  const availableMinutes = isStudyDay
    ? Math.min(480, Math.max(0, availability?.minutes ?? 60))
    : 0;
  const planStartTime = (availability?.start_time ?? '18:00').slice(0, 5);

  const targetLevel: CefrLevel = session.target?.target_level ?? 'B2';
  const examDate = session.target?.exam_date ?? null;

  const [
    settingsResult,
    assessmentsResult,
    sessionsResult,
    pastPlansResult,
    vocabularyTotalResult,
    studentVocabularyResult,
    readingResult,
    listeningResult,
    writingResult,
    speakingResult,
  ] = await Promise.all([
    supabase
      .from('system_settings')
      .select('key, value')
      .in('key', ['planner_weights', 'planner_limits']),
    supabase
      .from('skill_assessments')
      .select('skill, percentage, level, status, assessed_at')
      .eq('user_id', session.userId)
      .order('assessed_at', { ascending: false })
      .limit(60),
    supabase
      .from('study_sessions')
      .select('skill, activity_type, started_at')
      .eq('user_id', session.userId)
      .gte('started_at', `${addDaysISO(date, -30)}T00:00:00Z`)
      .order('started_at', { ascending: false }),
    supabase
      .from('daily_plans')
      .select('id')
      .eq('user_id', session.userId)
      .lt('plan_date', date)
      .order('plan_date', { ascending: false })
      .limit(20),
    supabase
      .from('vocabulary_words')
      .select('id', { count: 'exact', head: true })
      .eq('cefr_level', 'C1'),
    supabase
      .from('student_vocabulary')
      .select('word_id, next_review_at, status')
      .eq('user_id', session.userId),
    supabase
      .from('reading_passages')
      .select('id, title, cefr_level')
      .eq('status', 'published')
      .limit(100),
    supabase
      .from('listening_materials')
      .select('id, title, cefr_level')
      .eq('status', 'published')
      .limit(100),
    supabase
      .from('writing_tasks')
      .select('id, title, cefr_level')
      .eq('status', 'published')
      .limit(100),
    supabase
      .from('speaking_prompts')
      .select('id, title, cefr_level')
      .eq('status', 'published')
      .limit(100),
  ]);

  const settings = new Map<string, unknown>();
  for (const row of (settingsResult.data ?? []) as Array<{ key: string; value: unknown }>) {
    settings.set(row.key, row.value);
  }

  const assessments = (assessmentsResult.data ?? []) as unknown as AssessmentRow[];
  const latestBySkill = new Map<Skill, AssessmentRow>();
  const previousBySkill = new Map<Skill, AssessmentRow>();
  for (const row of assessments) {
    if (!latestBySkill.has(row.skill)) latestBySkill.set(row.skill, row);
    else if (!previousBySkill.has(row.skill)) previousBySkill.set(row.skill, row);
  }

  const sessions = (sessionsResult.data ?? []) as unknown as SessionRow[];

  const counts = new Map<Skill, number>();
  const lastPractice = new Map<Skill, string>();
  for (const row of sessions) {
    if (!row.skill) continue;
    const sessionDate = isoDateInTimezone(new Date(row.started_at), timezone);
    if (sessionDate >= weekAgo) counts.set(row.skill, (counts.get(row.skill) ?? 0) + 1);
    if (!lastPractice.has(row.skill)) lastPractice.set(row.skill, sessionDate);
  }

  const pastPlanIds = ((pastPlansResult.data ?? []) as Array<{ id: string }>).map((row) => row.id);
  let previousCompletionRate = 0;
  let overdueTasks = 0;

  const lastPlanId = pastPlanIds[0];
  if (lastPlanId) {
    const [{ data: lastTasks }, { count: overdueCount }] = await Promise.all([
      supabase
        .from('daily_plan_tasks')
        .select('status')
        .eq('plan_id', lastPlanId),
      supabase
        .from('daily_plan_tasks')
        .select('id', { count: 'exact', head: true })
        .in('plan_id', pastPlanIds)
        .eq('status', 'pending'),
    ]);

    const tasks = (lastTasks ?? []) as unknown as PlanTaskRow[];
    if (tasks.length > 0) {
      previousCompletionRate =
        tasks.filter((task) => task.status === 'completed').length / tasks.length;
    }
    overdueTasks = overdueCount ?? 0;
  }

  const contentRows: Record<Skill, ContentRow[]> = {
    reading: (readingResult.data ?? []) as unknown as ContentRow[],
    listening: (listeningResult.data ?? []) as unknown as ContentRow[],
    writing: (writingResult.data ?? []) as unknown as ContentRow[],
    speaking: (speakingResult.data ?? []) as unknown as ContentRow[],
  };

  const contents: Partial<Record<Skill, ContentSelection>> = {};
  for (const skill of SKILLS) {
    const selected = pickClosest(contentRows[skill], targetLevel, `${session.userId}:${date}:${skill}`);
    if (selected) {
      contents[skill] = {
        contentType: CONTENT_TYPE[skill],
        contentId: selected.id,
        title: selected.title,
      };
    }
  }

  const skills: SkillInput[] = SKILLS.map((skill) => {
    const latest = latestBySkill.get(skill);
    const previous = previousBySkill.get(skill);
    const last = lastPractice.get(skill);
    const daysSinceLastPractice = last
      ? Math.max(0, Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / 86_400_000))
      : null;

    return {
      skill,
      level: latest?.level ?? null,
      percentage: latest?.percentage === null || latest?.percentage === undefined
        ? null
        : Number(latest.percentage),
      previousPercentage:
        previous?.percentage === null || previous?.percentage === undefined
          ? null
          : Number(previous.percentage),
      daysSinceLastPractice,
      completedLast7Days: counts.get(skill) ?? 0,
      pendingEvaluation: latest ? ['awaiting_review', 'submitted'].includes(latest.status) : false,
      hasContent: contentRows[skill].length > 0,
    };
  });

  const studentWords = (studentVocabularyResult.data ?? []) as Array<{
    word_id: string;
    next_review_at: string | null;
    status: string;
  }>;
  const nowISO = new Date().toISOString();
  const dueReviews = studentWords.filter(
    (row) =>
      ['learning', 'review'].includes(row.status) &&
      (!row.next_review_at || row.next_review_at <= nowISO),
  ).length;

  const totalWords = vocabularyTotalResult.count ?? 0;
  const newRemaining = Math.max(0, totalWords - studentWords.length);

  const input: PlannerInput = {
    date,
    timezone,
    availableMinutes,
    isStudyDay,
    planStartTime,
    targetLevel,
    examDate,
    skills,
    vocabulary: { newRemaining, dueReviews },
    overdueTasks,
    previousCompletionRate,
    weights: readWeights(settings.get('planner_weights')),
    limits: readLimits(settings.get('planner_limits')),
  };

  const plan = generateDailyPlan(input, {
    contents,
    vocabularyCounts: { newCount: newRemaining, reviewCount: dueReviews },
  });

  return {
    input,
    plan,
    contents,
    isStudyDay,
    hasStudyContent: SKILLS.some((skill) => contentRows[skill].length > 0),
  };
}
