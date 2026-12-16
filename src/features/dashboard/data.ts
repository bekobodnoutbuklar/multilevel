import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { formatInTimeZone } from 'date-fns-tz';

import type { SessionContext } from '@/lib/auth/session';
import type { CompletionSummary } from '@/lib/planner/completion';
import { summarisePlan } from '@/lib/planner/completion';
import {
  addDaysISO,
  isoDateInTimezone,
  lastNDates,
  todayISO,
} from '@/lib/utils/date';
import type { CefrLevel, Skill } from '@/types/domain';
import type { Database } from '@/types/database';

export interface DashboardAssessment {
  skill: Skill;
  percentage: number | null;
  level: CefrLevel | null;
  status: string;
  assessedAt: string;
}

export interface DashboardPlanTask {
  id: string;
  activity_type: string;
  skill: string | null;
  title: string;
  description: string | null;
  duration_minutes: number;
  status: string;
  content_type: string | null;
  content_id: string | null;
  start_time: string | null;
  actual_minutes: number | null;
}

export interface DashboardSession {
  id: string;
  skill: Skill | null;
  activityType: string;
  durationMinutes: number;
  startedAt: string;
}

export interface DashboardWeekDay {
  date: string;
  minutes: number;
  active: boolean;
}

export interface DashboardData {
  date: string;
  greetingKey: 'dashboard.greetingMorning' | 'dashboard.greetingAfternoon' | 'dashboard.greetingEvening';
  plan: {
    id: string;
    plan_date: string;
    available_minutes: number;
    total_minutes: number;
    status: string;
  } | null;
  tasks: DashboardPlanTask[];
  summary: CompletionSummary;
  streak: { current: number; longest: number; lastStudyDate: string | null };
  studyMinutesToday: number;
  studyMinutesWeek: number;
  week: DashboardWeekDay[];
  consistency: number;
  assessments: DashboardAssessment[];
  latestPercentage: number | null;
  pendingEvaluations: { total: number; writing: number; speaking: number };
  vocabulary: {
    totalWords: number;
    learnedWords: number;
    newRemaining: number;
    dueReviews: number;
    plannedNew: number;
    plannedReview: number;
  };
  recentSessions: DashboardSession[];
  nowIso: string;
  previewAvailable: boolean;
}

interface AssessmentRow {
  skill: Skill;
  percentage: number | string | null;
  level: CefrLevel | null;
  status: string;
  assessed_at: string;
}

interface SessionRow {
  id: string;
  skill: Skill | null;
  activity_type: string;
  duration_minutes: number;
  started_at: string;
}

interface VocabularyRow {
  word_id: string;
  status: string;
  next_review_at: string | null;
}

function greetingKeyForHour(hour: number): DashboardData['greetingKey'] {
  if (hour < 12) return 'dashboard.greetingMorning';
  if (hour < 18) return 'dashboard.greetingAfternoon';
  return 'dashboard.greetingEvening';
}

/**
 * Reads every fact that the dashboard renders. All freshness comes from the
 * database — there are no placeholder or fabricated metrics. If a query fails
 * the page still renders with honest empty values.
 */
export async function getDashboardData(
  supabase: SupabaseClient<Database>,
  session: SessionContext,
): Promise<DashboardData> {
  const timezone = session.profile.timezone || 'Asia/Tashkent';
  const date = todayISO(timezone);
  const weekStart = addDaysISO(date, -6);
  const hour = Number(formatInTimeZone(new Date(), timezone, 'H'));

  const [
    planResult,
    streakResult,
    assessmentsResult,
    vocabularyTotalResult,
    studentVocabularyResult,
    writingPendingResult,
    speakingPendingResult,
    sessionsResult,
  ] = await Promise.all([
    supabase
      .from('daily_plans')
      .select('id, plan_date, available_minutes, total_minutes, status')
      .eq('user_id', session.userId)
      .eq('plan_date', date)
      .maybeSingle(),
    supabase
      .from('study_streaks')
      .select('current_streak, longest_streak, last_study_date')
      .eq('user_id', session.userId)
      .maybeSingle(),
    supabase
      .from('skill_assessments')
      .select('skill, percentage, level, status, assessed_at')
      .eq('user_id', session.userId)
      .order('assessed_at', { ascending: false })
      .limit(40),
    supabase
      .from('vocabulary_words')
      .select('id', { count: 'exact', head: true })
      .eq('cefr_level', 'C1'),
    supabase
      .from('student_vocabulary')
      .select('word_id, status, next_review_at')
      .eq('user_id', session.userId),
    supabase
      .from('writing_submissions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', session.userId)
      .in('status', ['submitted', 'under_review']),
    supabase
      .from('speaking_recordings')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', session.userId)
      .in('status', ['submitted', 'under_review']),
    supabase
      .from('study_sessions')
      .select('id, skill, activity_type, duration_minutes, started_at')
      .eq('user_id', session.userId)
      .gte('started_at', `${weekStart}T00:00:00Z`)
      .order('started_at', { ascending: false })
      .limit(200),
  ]);

  const planRow = planResult.data as unknown as DashboardData['plan'];

  let tasks: DashboardPlanTask[] = [];
  if (planRow) {
    const { data } = await supabase
      .from('daily_plan_tasks')
      .select(
        'id, activity_type, skill, title, description, duration_minutes, status, content_type, content_id, start_time, actual_minutes',
      )
      .eq('plan_id', planRow.id)
      .eq('user_id', session.userId)
      .order('sort_order', { ascending: true });
    tasks = (data ?? []) as unknown as DashboardPlanTask[];
  }

  const summary = summarisePlan(tasks as never);

  const streakRow = streakResult.data as unknown as
    | { current_streak: number; longest_streak: number; last_study_date: string | null }
    | null;

  const assessments: DashboardAssessment[] = [];
  const seenSkills = new Set<Skill>();
  for (const row of (assessmentsResult.data ?? []) as unknown as AssessmentRow[]) {
    if (seenSkills.has(row.skill)) continue;
    seenSkills.add(row.skill);
    assessments.push({
      skill: row.skill,
      percentage:
        row.percentage === null || row.percentage === undefined ? null : Number(row.percentage),
      level: row.level,
      status: row.status,
      assessedAt: row.assessed_at,
    });
  }

  const totalWords = vocabularyTotalResult.count ?? 0;
  const words = (studentVocabularyResult.data ?? []) as unknown as VocabularyRow[];
  const nowIso = new Date().toISOString();
  const learnedWords = new Set(words.map((row) => row.word_id)).size;
  const dueReviews = words.filter(
    (row) =>
      ['learning', 'review'].includes(row.status) &&
      (!row.next_review_at || row.next_review_at <= nowIso),
  ).length;
  const newRemaining = Math.max(0, totalWords - learnedWords);

  const sessions = (sessionsResult.data ?? []) as unknown as SessionRow[];
  const weekDates = lastNDates(7, timezone);
  const minutesByDate = new Map<string, number>();
  for (const row of sessions) {
    const sessionDate = isoDateInTimezone(new Date(row.started_at), timezone);
    minutesByDate.set(
      sessionDate,
      (minutesByDate.get(sessionDate) ?? 0) + Math.max(0, Number(row.duration_minutes) || 0),
    );
  }

  const week = weekDates.map((day) => ({
    date: day,
    minutes: minutesByDate.get(day) ?? 0,
    active: (minutesByDate.get(day) ?? 0) > 0,
  }));
  const consistency = Math.round((week.filter((day) => day.active).length / week.length) * 100);

  const scored = assessments
    .filter(
      (row) =>
        row.percentage !== null &&
        ['auto_scored', 'reviewed', 'submitted'].includes(row.status),
    )
    .map((row) => row.percentage as number);
  const latestPercentage =
    scored.length === 0
      ? null
      : Math.round(scored.reduce((sum, value) => sum + value, 0) / scored.length);

  const writingPending = writingPendingResult.count ?? 0;
  const speakingPending = speakingPendingResult.count ?? 0;

  const recentSessions: DashboardSession[] = sessions.slice(0, 5).map((row) => ({
    id: row.id,
    skill: row.skill,
    activityType: row.activity_type,
    durationMinutes: Math.max(0, Number(row.duration_minutes) || 0),
    startedAt: row.started_at,
  }));

  return {
    date,
    greetingKey: greetingKeyForHour(Number.isFinite(hour) ? hour : 9),
    plan: planRow,
    tasks,
    summary,
    streak: {
      current: streakRow?.current_streak ?? 0,
      longest: streakRow?.longest_streak ?? 0,
      lastStudyDate: streakRow?.last_study_date ?? null,
    },
    studyMinutesToday: minutesByDate.get(date) ?? 0,
    studyMinutesWeek: week.reduce((sum, day) => sum + day.minutes, 0),
    week,
    consistency,
    assessments,
    latestPercentage,
    pendingEvaluations: {
      total: writingPending + speakingPending,
      writing: writingPending,
      speaking: speakingPending,
    },
    vocabulary: {
      totalWords,
      learnedWords,
      newRemaining,
      dueReviews,
      plannedNew: Math.min(10, newRemaining),
      plannedReview: Math.min(10, dueReviews),
    },
    recentSessions,
    nowIso,
    previewAvailable: !planRow,
  };
}
