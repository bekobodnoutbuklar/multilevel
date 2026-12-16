import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Flame,
  Info,
  Sparkles,
  Target,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { generatePlanAction } from '@/features/planner/actions';
import { buildPlannerPreview } from '@/features/planner/data';
import {
  PlanTaskList,
  type PlanTaskView,
} from '@/features/planner/components/plan-task-list';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { summarisePlan } from '@/lib/planner/completion';
import { SKILL_LABELS } from '@/lib/planner/schedule-generator';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatMinutes, formatUzDate, todayISO } from '@/lib/utils/date';
import type { Skill } from '@/types/domain';

export const metadata: Metadata = {
  title: 'Kunlik reja',
};

interface PlanRow {
  id: string;
  plan_date: string;
  available_minutes: number;
  total_minutes: number;
  status: string;
  generated_at: string;
}

const NOTE_TEXT: Record<string, string> = {
  rest_day: 'Bugun dam olish kuni.',
  insufficient_time: 'Bugun uchun vaqt juda kam — faqat minimal mashqlar kiritildi.',
  revision_deferred: 'Vaqt yetmaganligi uchun umumiy takrorlash keyingi kunga qoldirildi.',
  vocabulary_deferred: 'Vaqt yetmaganligi uchun lug‘at keyingi kunga qoldirildi.',
  vocabulary_short_on_time: 'Vaqt yetarli bo‘lmagani uchun lug‘atga alohida blok ajratilmadi.',
  partial_plan: 'Vaqt cheklovi tufayli ba’zi ko‘nikmalar keyingi kunga qoldirildi.',
  deferred_skills: 'Vaqt yetmagan ko‘nikmalar keyingi kun rejasiga o‘tadi.',
  incomplete_skill_evidence:
    'Yozish yoki gapirish natijasi hali inson tomonidan tasdiqlanmagan — reja mavjud dalillarga tayangan.',
  clamped: 'Reja mavjud vaqtdan oshmasligi uchun yaxlitlandi.',
  no_content: 'Ba’zi ko‘nikmalar uchun e’lon qilingan kontent yo‘q.',
};

export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string; error?: string }>;
}) {
  const session = await requireStudent();
  const { created, error } = await searchParams;
  const supabase = await createServerSupabaseClient();
  const date = todayISO(session.profile.timezone);

  const preview = await buildPlannerPreview(supabase, session);

  const [{ data: planData }, { data: streakData }] = await Promise.all([
    supabase
      .from('daily_plans')
      .select('id, plan_date, available_minutes, total_minutes, status, generated_at')
      .eq('user_id', session.userId)
      .eq('plan_date', date)
      .maybeSingle(),
    supabase.from('study_streaks').select('current_streak').eq('user_id', session.userId).maybeSingle(),
  ]);

  const plan = planData as unknown as PlanRow | null;
  const streak = (streakData as unknown as { current_streak: number } | null)?.current_streak ?? 0;

  let tasks: PlanTaskView[] = [];
  if (plan) {
    const { data } = await supabase
      .from('daily_plan_tasks')
      .select(
        'id, activity_type, skill, title, description, duration_minutes, priority, sort_order, status, content_type, content_id, start_time, actual_minutes',
      )
      .eq('plan_id', plan.id)
      .eq('user_id', session.userId)
      .order('sort_order', { ascending: true });
    tasks = (data ?? []) as unknown as PlanTaskView[];
  }

  const summary = summarisePlan(tasks as never);
  const examDate = session.target?.exam_date ?? null;
  const daysToExam = examDate
    ? Math.max(0, Math.round((Date.parse(`${examDate}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000))
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={formatUzDate(date)}
        title={translate('plan.title')}
        description={translate('plan.subtitle')}
        action={
          plan ? (
            <Badge variant="success">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {translate('plan.generated')}
            </Badge>
          ) : null
        }
      />

      {created === '1' ? (
        <p className="rounded-md border border-success/20 bg-success/10 px-3 py-2 text-sm text-success">
          Reja muvaffaqiyatli tuzildi.
        </p>
      ) : null}

      {error === 'generate' ? (
        <p className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger">
          Rejani tuzishda xatolik yuz berdi. Qayta urinib ko‘ring.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={translate('plan.available')}
          value={formatMinutes(plan?.available_minutes ?? preview.input.availableMinutes)}
          icon={Clock}
          tone="blue"
        />
        <StatCard
          label={translate('plan.totalTime')}
          value={formatMinutes(plan?.total_minutes ?? preview.plan.totalMinutes)}
          icon={CalendarDays}
        />
        <StatCard
          label={translate('plan.completedCount')}
          value={`${summary.completed} / ${summary.total || tasks.length}`}
          hint={plan ? `${summary.percentage}%` : 'Reja hali tuzilmagan'}
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label={translate('dashboard.streak')}
          value={`${streak} kun`}
          icon={Flame}
          tone="gold"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-4">
          {!plan ? (
            preview.isStudyDay ? (
              <Card className="p-6">
                <h2 className="text-lg font-semibold text-navy">{translate('plan.noPlan')}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{translate('plan.noPlanBody')}</p>

                <div className="mt-5 rounded-lg border border-border bg-mist/50 p-4 text-sm">
                  <p className="font-medium text-navy">Reja tarkibi (taxminiy)</p>
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                    <li>Mavjud vaqt: {formatMinutes(preview.input.availableMinutes)}</li>
                    <li>Rejalashtirilgan vazifalar: {preview.plan.tasks.length} ta</li>
                    <li>Reja davomiyligi: {formatMinutes(preview.plan.totalMinutes)}</li>
                    <li>
                      Yangi so‘zlar: {Math.min(10, preview.input.vocabulary.newRemaining)} ta ·
                      Takrorlash: {Math.min(10, preview.input.vocabulary.dueReviews)} ta
                    </li>
                  </ul>
                  {preview.plan.tasks.length === 0 ? (
                    <p className="mt-3 text-xs text-danger">
                      Hozircha reja tuzish uchun yetarli vaqt yoki kontent yo‘q. Sozlamalarda
                      vaqtni oshiring.
                    </p>
                  ) : null}
                </div>

                <form action={generatePlanAction} className="mt-5">
                  <Button type="submit" disabled={preview.plan.tasks.length === 0}>
                    <Sparkles className="size-4" aria-hidden="true" />
                    {translate('plan.generatePlan')}
                  </Button>
                </form>
              </Card>
            ) : (
              <Card className="p-6">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 items-center justify-center rounded-md bg-gold-50 text-gold-700">
                    <CalendarDays className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-lg font-semibold text-navy">{translate('plan.restDay')}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {translate('plan.restDayBody')}
                    </p>
                    <Link
                      href="/settings"
                      className="mt-3 inline-block text-sm font-medium text-academic hover:underline"
                    >
                      Mashg‘ulot kunlarini o‘zgartirish
                    </Link>
                  </div>
                </div>
              </Card>
            )
          ) : tasks.length === 0 ? (
            <Card className="p-6">
              <p className="text-sm text-muted-foreground">
                Reja yaratilgan, ammo vazifalar topilmadi. Sahifani yangilang yoki qo‘llab-quvvatlash
                bilan bog‘laning.
              </p>
            </Card>
          ) : (
            <>
              <div className="rounded-lg border border-border bg-white p-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-navy">{translate('dashboard.progress')}</span>
                  <span className="text-muted-foreground">
                    {translate('dashboard.tasksCompleted', {
                      done: summary.completed,
                      total: summary.total,
                    })}
                  </span>
                </div>
                <Progress value={summary.percentage} className="mt-2" />
                {summary.isComplete ? (
                  <p className="mt-3 text-xs text-success">{translate('plan.allDoneBody')}</p>
                ) : null}
              </div>

              <PlanTaskList tasks={tasks} />
            </>
          )}
        </div>

        <aside className="space-y-4">
          <Card className="p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-navy">
              <Target className="size-4 text-gold" aria-hidden="true" />
              Maqsad
            </p>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Maqsad darajasi</dt>
                <dd className="font-medium text-navy">{session.target?.target_level ?? 'B2'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Imtihon</dt>
                <dd className="font-medium text-navy">
                  {daysToExam === null ? 'Belgilanmagan' : `${daysToExam} kun`}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Kunlik vaqt</dt>
                <dd className="font-medium text-navy">
                  {formatMinutes(preview.input.availableMinutes)}
                </dd>
              </div>
            </dl>
          </Card>

          <Card className="p-4">
            <p className="text-sm font-semibold text-navy">{translate('plan.whyThisPlan')}</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {translate('plan.whyThisPlanBody')}
            </p>
            <ul className="mt-3 space-y-2">
              {preview.plan.priorities
                .filter((item) => item.score > 0)
                .map((item) => (
                  <li key={item.skill}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-navy">{SKILL_LABELS[item.skill as Skill]}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {Math.round(item.score * 100)}%
                      </span>
                    </div>
                    <Progress value={item.score * 100} className="mt-1 h-1" />
                  </li>
                ))}
            </ul>
          </Card>

          <Card className="p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-navy">
              <Info className="size-4 text-academic" aria-hidden="true" />
              Izohlar
            </p>
            <ul className="mt-2 space-y-2 text-xs leading-5 text-muted-foreground">
              {preview.plan.notes.length === 0 ? (
                <li>Barcha ko‘nikmalar mavjud vaqt ichida taqsimlandi.</li>
              ) : (
                preview.plan.notes.map((note) => (
                  <li key={note}>{NOTE_TEXT[note] ?? note}</li>
                ))
              )}
              {preview.plan.deferred.length > 0 ? (
                <li>
                  {translate('plan.deferred', { count: preview.plan.deferred.length })}
                </li>
              ) : null}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
