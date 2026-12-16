import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileClock,
  Flame,
  GraduationCap,
  Headphones,
  Languages,
  Mic,
  PenLine,
  PlayCircle,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Progress } from '@/components/ui/progress';
import { StatCard } from '@/components/ui/stat-card';
import { getDashboardData } from '@/features/dashboard/data';
import { generatePlanAction } from '@/features/planner/actions';
import { buildPlannerPreview } from '@/features/planner/data';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { personalityMessage } from '@/lib/i18n/personality';
import { SKILL_LABELS } from '@/lib/planner/schedule-generator';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  diffInDays,
  formatMinutes,
  formatUzDate,
  formatUzDateTime,
  isoWeekday,
  todayISO,
  weekdayNameUz,
} from '@/lib/utils/date';
import type { Skill } from '@/types/domain';

export const metadata: Metadata = {
  title: 'Bosh sahifa',
};

const SKILLS: Skill[] = ['reading', 'listening', 'writing', 'speaking'];

const ACTIVITY_LABELS: Record<string, string> = {
  reading: 'O‘qish mashqi',
  listening: 'Tinglash mashqi',
  writing: 'Yozma ish',
  speaking: 'Gapirish mashqi',
  vocabulary_new: 'Yangi so‘zlar',
  vocabulary_review: 'Lug‘at takrori',
  revision: 'Umumiy takrorlash',
  mock_exam: 'Sinov imtihoni',
};

function skillIcon(skill: string | null) {
  switch (skill) {
    case 'reading':
      return BookOpen;
    case 'listening':
      return Headphones;
    case 'writing':
      return PenLine;
    case 'speaking':
      return Mic;
    default:
      return Languages;
  }
}

function taskHref(task: { content_type: string | null; content_id: string | null }): string {
  if (!task.content_id) {
    if (task.content_type === 'vocabulary') return '/vocabulary';
    if (task.content_type === 'mock_exam') return '/mock-exams';
    return '/plan';
  }
  switch (task.content_type) {
    case 'reading_passage':
      return `/reading/${task.content_id}`;
    case 'listening_material':
      return `/listening/${task.content_id}`;
    case 'writing_task':
      return `/writing/${task.content_id}`;
    case 'speaking_prompt':
      return `/speaking/${task.content_id}`;
    case 'mock_exam':
      return `/mock-exams/${task.content_id}`;
    case 'vocabulary':
      return '/vocabulary';
    default:
      return '/plan';
  }
}

function assessmentLabel(status: string, percentage: number | null): string {
  if (['awaiting_review', 'submitted'].includes(status)) return 'Inson tekshiruvida';
  if (['expired', 'draft', 'in_progress'].includes(status)) return 'Yakunlanmagan';
  return percentage === null ? 'Hali baholanmagan' : `${Math.round(percentage)}%`;
}

export default async function DashboardPage() {
  const session = await requireStudent();
  const supabase = await createServerSupabaseClient();
  const data = await getDashboardData(supabase, session);
  const preview = data.previewAvailable ? await buildPlannerPreview(supabase, session) : null;

  const timezone = session.profile.timezone;
  const date = todayISO(timezone);
  const firstName = session.profile.full_name.trim().split(/\s+/)[0] || 'o‘quvchi';
  const mode = session.preferences.personality_mode;
  const focusSkill = data.assessments[0]?.skill ?? null;
  const motivation = personalityMessage(mode, 'daily_motivation', {
    skill: focusSkill ? SKILL_LABELS[focusSkill] : 'umumiy tayyorgarlik',
  });

  const examDate = session.target?.exam_date ?? null;
  const daysToExam = examDate ? Math.max(0, diffInDays(date, examDate)) : null;
  const currentLevel = session.target?.current_level ?? null;
  const targetLevel = session.target?.target_level ?? 'B2';

  const nextTask =
    data.tasks.find((task) => task.status === 'in_progress') ??
    data.tasks.find((task) => task.status === 'pending') ??
    null;

  const pendingTasks = data.summary.pending + data.summary.inProgress;
  const reminderMessage =
    data.streak.current >= 3
      ? personalityMessage(mode, 'streak', { days: data.streak.current })
      : personalityMessage(mode, 'reminder', { count: pendingTasks });

  const weekMax = Math.max(1, ...data.week.map((day) => day.minutes));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={formatUzDate(date)}
        title={translate(data.greetingKey, { name: firstName })}
        description={motivation}
        action={
          <Button asChild variant="outline">
            <Link href="/plan">
              <CalendarDays className="size-4" aria-hidden="true" />
              {translate('dashboard.viewPlan')}
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={translate('dashboard.currentLevel')}
          value={currentLevel ?? '—'}
          hint={`${translate('dashboard.targetLevel')}: ${targetLevel}`}
          icon={GraduationCap}
          tone="blue"
        />
        <StatCard
          label={translate('dashboard.dailyCompletion')}
          value={`${data.summary.percentage}%`}
          hint={translate('dashboard.tasksCompleted', {
            done: data.summary.completed,
            total: data.summary.total,
          })}
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label={translate('dashboard.streak')}
          value={`${data.streak.current} kun`}
          hint={translate('dashboard.streakHint', { days: data.streak.longest })}
          icon={Flame}
          tone="gold"
        />
        <StatCard
          label={translate('dashboard.examCountdown')}
          value={
            daysToExam === null
              ? translate('dashboard.noExamDate')
              : translate('dashboard.daysLeft', { days: daysToExam })
          }
          hint={examDate ? formatUzDate(examDate) : translate('dashboard.targetLevel')}
          icon={Target}
        />
      </div>

      {data.pendingEvaluations.total > 0 ? (
        <div className="flex flex-col gap-3 rounded-lg border border-gold-200 bg-gold-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-white text-gold-700">
              <FileClock className="size-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-navy">
                {translate('dashboard.pendingFeedback')}: {data.pendingEvaluations.total}
              </p>
              <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                {translate('dashboard.pendingBody')}
              </p>
            </div>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href="/results">{translate('dashboard.viewAnalytics')}</Link>
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="space-y-6">
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-semibold text-navy">
                  <CalendarDays className="size-4 text-academic" aria-hidden="true" />
                  {translate('dashboard.dailyPlan')}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {data.plan
                    ? `${formatMinutes(data.plan.total_minutes)} / ${formatMinutes(
                        data.plan.available_minutes,
                      )}`
                    : translate('dashboard.noPlanHint')}
                </p>
              </div>
              <Button asChild size="sm" variant="ghost">
                <Link href="/plan">
                  {translate('dashboard.openPlan')}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>

            {data.plan ? (
              <>
                <div className="mt-4 rounded-md border border-border bg-mist/40 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-navy">{translate('dashboard.planProgress')}</span>
                    <span className="text-muted-foreground">
                      {translate('dashboard.tasksCompleted', {
                        done: data.summary.completed,
                        total: data.summary.total,
                      })}
                    </span>
                  </div>
                  <Progress value={data.summary.percentage} className="mt-2" />
                </div>

                {data.tasks.length === 0 ? (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Reja yaratilgan, ammo vazifalar topilmadi.
                  </p>
                ) : data.summary.isComplete ? (
                  <div className="mt-4 flex items-center gap-2 rounded-md bg-success/10 px-3 py-2 text-sm text-success">
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    {translate('dashboard.allPlanDone')}
                  </div>
                ) : (
                  <ul className="mt-2 divide-y divide-border/70">
                    {data.tasks.slice(0, 4).map((task) => {
                      const Icon = skillIcon(task.skill);
                      const done = task.status === 'completed';
                      const skipped = task.status === 'skipped';
                      return (
                        <li key={task.id}>
                          <Link
                            href={taskHref(task)}
                            className="flex items-center gap-3 py-3 transition-colors hover:text-academic"
                          >
                            <span
                              className={
                                done
                                  ? 'flex size-8 shrink-0 items-center justify-center rounded-md bg-success/10 text-success'
                                  : 'flex size-8 shrink-0 items-center justify-center rounded-md bg-mist text-navy'
                              }
                            >
                              {done ? (
                                <CheckCircle2 className="size-4" aria-hidden="true" />
                              ) : (
                                <Icon className="size-4" aria-hidden="true" />
                              )}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span
                                className={
                                  done || skipped
                                    ? 'block truncate text-sm text-muted-foreground line-through'
                                    : 'block truncate text-sm font-medium text-navy'
                                }
                              >
                                {task.title}
                              </span>
                              <span className="mt-0.5 block text-xs text-muted-foreground">
                                {formatMinutes(task.duration_minutes)}
                                {task.start_time ? ` · ${task.start_time.slice(0, 5)}` : ''}
                              </span>
                            </span>
                            <Badge
                              variant={done ? 'success' : skipped ? 'muted' : 'outline'}
                              className="shrink-0"
                            >
                              {done ? 'Bajarildi' : skipped ? 'O‘tkazildi' : 'Kutilmoqda'}
                            </Badge>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {nextTask && !data.summary.isComplete ? (
                  <div className="mt-3 flex flex-col gap-2 rounded-md border border-academic/15 bg-academic/5 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-academic">
                        {translate('dashboard.nextTask')}
                      </p>
                      <p className="truncate text-sm font-medium text-navy">{nextTask.title}</p>
                    </div>
                    <Button asChild size="sm">
                      <Link href={taskHref(nextTask)}>
                        <PlayCircle className="size-4" aria-hidden="true" />
                        {translate('dashboard.startStudying')}
                      </Link>
                    </Button>
                  </div>
                ) : null}
              </>
            ) : preview ? (
              <div className="mt-4">
                {preview.isStudyDay ? (
                  <>
                    <p className="text-sm text-muted-foreground">
                      {translate('dashboard.planEmpty')} {translate('dashboard.noPlanHint')}
                    </p>
                    <ul className="mt-3 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                      <li>Mavjud vaqt: {formatMinutes(preview.input.availableMinutes)}</li>
                      <li>Rejalashtirilgan vazifalar: {preview.plan.tasks.length} ta</li>
                      <li>Reja davomiyligi: {formatMinutes(preview.plan.totalMinutes)}</li>
                      <li>
                        Lug‘at: {Math.min(10, preview.input.vocabulary.newRemaining)} yangi ·{' '}
                        {Math.min(10, preview.input.vocabulary.dueReviews)} takrorlash
                      </li>
                    </ul>
                    <form action={generatePlanAction} className="mt-4">
                      <Button type="submit" disabled={preview.plan.tasks.length === 0}>
                        <Sparkles className="size-4" aria-hidden="true" />
                        {translate('dashboard.generatePlan')}
                      </Button>
                    </form>
                  </>
                ) : (
                  <div className="mt-4 flex items-start gap-3 rounded-md bg-gold-50 p-3">
                    <CalendarDays className="mt-0.5 size-4 text-gold-700" aria-hidden="true" />
                    <p className="text-sm text-muted-foreground">{translate('plan.restDayBody')}</p>
                  </div>
                )}
              </div>
            ) : null}
          </Card>

          <div className="grid gap-6 sm:grid-cols-2">
            <Card className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-navy">
                    <Languages className="size-4 text-gold" aria-hidden="true" />
                    {translate('dashboard.vocabularyToday')}
                  </h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {translate('dashboard.newWords')}: {data.vocabulary.plannedNew} / 10 ·{' '}
                    {translate('dashboard.revisionActivities')}: {data.vocabulary.plannedReview} / 10
                  </p>
                </div>
                <Badge variant="gold">C1</Badge>
              </div>

              <div className="mt-4 space-y-3">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">{translate('dashboard.newWords')}</span>
                    <span className="tabular-nums text-navy">{data.vocabulary.plannedNew} / 10</span>
                  </div>
                  <Progress
                    value={data.vocabulary.plannedNew * 10}
                    className="mt-1.5"
                    indicatorClassName="bg-gold"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">
                      {translate('dashboard.revisionActivities')}
                    </span>
                    <span className="tabular-nums text-navy">
                      {data.vocabulary.plannedReview} / 10
                    </span>
                  </div>
                  <Progress value={data.vocabulary.plannedReview * 10} className="mt-1.5" />
                </div>
              </div>

              {data.vocabulary.newRemaining === 0 && data.vocabulary.totalWords > 0 ? (
                <p className="mt-3 rounded-md bg-gold-50 px-2.5 py-2 text-[11px] leading-4 text-gold-700">
                  {translate('dashboard.vocabularyShortage')}
                </p>
              ) : null}
              {data.vocabulary.dueReviews === 0 && data.vocabulary.learnedWords > 0 ? (
                <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
                  {translate('dashboard.vocabularyReviewShortage')}
                </p>
              ) : null}

              <Button asChild size="sm" variant="outline" className="mt-4 w-full">
                <Link href="/vocabulary">
                  {translate('dashboard.startStudying')}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </Card>

            <Card className="p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-navy">
                <TrendingUp className="size-4 text-success" aria-hidden="true" />
                {translate('dashboard.weeklyConsistency')}
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {translate('dashboard.consistencyHint', {
                  days: data.week.filter((day) => day.active).length,
                })}
              </p>

              <div className="mt-4 flex h-24 items-end gap-1.5">
                {data.week.map((day) => {
                  const weekday = isoWeekday(timezone, new Date(`${day.date}T12:00:00Z`));
                  return (
                    <div key={day.date} className="flex flex-1 flex-col items-center gap-1">
                      <div className="flex h-16 w-full items-end rounded-sm bg-mist/70">
                        <div
                          className={day.active ? 'w-full rounded-sm bg-academic' : 'w-full rounded-sm bg-mist'}
                          style={{
                            height: `${Math.max(day.active ? 12 : 4, (day.minutes / weekMax) * 100)}%`,
                          }}
                          title={`${day.date}: ${formatMinutes(day.minutes)}`}
                        />
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        {weekdayNameUz(weekday).slice(0, 3)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  {translate('dashboard.weeklyMinutes', {
                    minutes: formatMinutes(data.studyMinutesWeek),
                  })}
                </span>
                <Link href="/analytics" className="font-medium text-academic hover:underline">
                  {translate('dashboard.viewAnalytics')}
                </Link>
              </div>
            </Card>
          </div>

          <Card className="p-5">
            <div className="flex items-start justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-navy">
                <Clock className="size-4 text-academic" aria-hidden="true" />
                {translate('dashboard.recentActivity')}
              </h2>
              <Link href="/analytics" className="text-xs font-medium text-academic hover:underline">
                {translate('dashboard.seeAll')}
              </Link>
            </div>

            {data.recentSessions.length === 0 ? (
              <div className="mt-3 rounded-md border border-dashed border-border bg-mist/30 px-4 py-6 text-center">
                <p className="text-sm text-muted-foreground">{translate('dashboard.noActivity')}</p>
                <Button asChild size="sm" className="mt-3">
                  <Link href="/plan">{translate('dashboard.startStudying')}</Link>
                </Button>
              </div>
            ) : (
              <ul className="mt-2 divide-y divide-border/70">
                {data.recentSessions.map((item) => {
                  const Icon = skillIcon(item.skill);
                  return (
                    <li key={item.id} className="flex items-center gap-3 py-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-mist text-navy">
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-navy">
                          {ACTIVITY_LABELS[item.activityType] ?? item.activityType}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatUzDateTime(item.startedAt, timezone)}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {formatMinutes(item.durationMinutes)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <aside className="space-y-6">
          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-navy">
              <Target className="size-4 text-gold" aria-hidden="true" />
              {translate('dashboard.skillBreakdown')}
            </h2>
            <ul className="mt-3 space-y-3">
              {SKILLS.map((skill) => {
                const assessment = data.assessments.find((row) => row.skill === skill);
                const Icon = skillIcon(skill);
                const pending =
                  assessment && ['awaiting_review', 'submitted'].includes(assessment.status);
                return (
                  <li key={skill}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-1.5 text-navy">
                        <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                        {SKILL_LABELS[skill]}
                      </span>
                      <span className="tabular-nums text-muted-foreground">
                        {assessment
                          ? assessmentLabel(assessment.status, assessment.percentage)
                          : translate('dashboard.noAssessment')}
                      </span>
                    </div>
                    <Progress
                      value={assessment?.percentage ?? 0}
                      className="mt-1.5 h-1"
                      indicatorClassName={pending ? 'bg-gold' : undefined}
                    />
                    {pending ? (
                      <p className="mt-1 text-[10px] text-gold-700">
                        {translate('dashboard.humanReviewNote')}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-navy">{translate('dashboard.motivation')}</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{reminderMessage}</p>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              {translate('dashboard.welcomeBody')}
            </p>
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-navy">Maqsad</h2>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Joriy daraja</dt>
                <dd className="font-medium text-navy">{currentLevel ?? 'Belgilanmagan'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Maqsad</dt>
                <dd className="font-medium text-navy">{targetLevel}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Imtihon</dt>
                <dd className="font-medium text-navy">
                  {examDate ? formatUzDate(examDate) : 'Belgilanmagan'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Haftalik maqsad</dt>
                <dd className="font-medium text-navy">
                  {formatMinutes(session.target?.weekly_goal_minutes ?? 0)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Bu hafta</dt>
                <dd className="font-medium text-navy">{formatMinutes(data.studyMinutesWeek)}</dd>
              </div>
            </dl>
            <Button asChild size="sm" variant="outline" className="mt-4 w-full">
              <Link href="/settings">Sozlamalarni o‘zgartirish</Link>
            </Button>
          </Card>
        </aside>
      </div>
    </div>
  );
}
