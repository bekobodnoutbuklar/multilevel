import type { Metadata } from 'next';
import Link from 'next/link';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Headphones,
  Info,
  Mic,
  PenLine,
  PlayCircle,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { startDiagnosticAction } from '@/features/diagnostic/actions';
import { requireOnboarded } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Diagnostika testi',
};

const SKILLS = [
  { key: 'reading', label: 'O‘qish', icon: BookOpen, human: false },
  { key: 'listening', label: 'Tinglash', icon: Headphones, human: false },
  { key: 'writing', label: 'Yozish', icon: PenLine, human: true },
  { key: 'speaking', label: 'Gapirish', icon: Mic, human: true },
] as const;

interface AssessmentView {
  skill: string;
  raw_score: number;
  max_score: number;
  percentage: number | string | null;
  level: string | null;
  status: string;
  notes: string | null;
}

export default async function DiagnosticPage({
  searchParams,
}: {
  searchParams: Promise<{ submitted?: string; error?: string }>;
}) {
  const session = await requireOnboarded();
  const { submitted, error } = await searchParams;
  const supabase = await createServerSupabaseClient();

  if (session.profile.diagnostic_completed_at) {
    const { data } = await supabase
      .from('skill_assessments')
      .select('skill, raw_score, max_score, percentage, level, status, notes, assessed_at')
      .eq('user_id', session.userId)
      .eq('source', 'diagnostic')
      .order('assessed_at', { ascending: false });

    const latest = new Map<string, AssessmentView>();
    for (const row of (data ?? []) as unknown as AssessmentView[]) {
      if (!latest.has(row.skill)) latest.set(row.skill, row);
    }

    return (
      <div className="space-y-6">
        <Card className="p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {translate('diagnostic.completedTitle')}
            </Badge>
            {submitted === '1' ? <Badge variant="blue">Javoblar yuborildi</Badge> : null}
          </div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-navy">
            {translate('diagnostic.completedTitle')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            {translate('diagnostic.completedBody')}
          </p>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2">
          {SKILLS.map((skill) => {
            const Icon = skill.icon;
            const assessment = latest.get(skill.key);
            const isPending =
              !assessment ||
              assessment.status === 'awaiting_review' ||
              assessment.status === 'submitted';

            return (
              <Card key={skill.key} className="p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-navy">
                    <span className="flex size-8 items-center justify-center rounded-md bg-mist">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    {skill.label}
                  </div>
                  {isPending ? (
                    <Badge variant="gold">{translate('diagnostic.pendingReview')}</Badge>
                  ) : (
                    <Badge variant="success">{assessment.level ?? '—'}</Badge>
                  )}
                </div>

                {isPending ? (
                  <p className="mt-3 text-xs leading-5 text-muted-foreground">
                    {translate('diagnostic.pendingReviewBody')}
                  </p>
                ) : (
                  <div className="mt-3">
                    <p className="text-2xl font-semibold text-navy">
                      {Number(assessment.percentage ?? 0).toFixed(1)}%
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {Number(assessment.raw_score)} / {Number(assessment.max_score)} ball ·{' '}
                      {translate('diagnostic.yourLevel')}: {assessment.level ?? '—'}
                    </p>
                    <p className="mt-2 text-[11px] text-muted-foreground">
                      Daraja umumiy platforma shkalasi bo‘yicha hisoblanadi, rasmiy Multilevel
                      konversiyasi emas.
                    </p>
                  </div>
                )}
              </Card>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/dashboard">{translate('diagnostic.goToDashboard')}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/plan">Kunlik rejani ko‘rish</Link>
          </Button>
        </div>
      </div>
    );
  }

  const [passage, material, task, prompt, settings, activeAttempt] = await Promise.all([
    supabase
      .from('reading_passages')
      .select('id')
      .eq('is_diagnostic', true)
      .eq('status', 'published')
      .limit(1)
      .maybeSingle(),
    supabase
      .from('listening_materials')
      .select('id')
      .eq('is_diagnostic', true)
      .eq('status', 'published')
      .limit(1)
      .maybeSingle(),
    supabase
      .from('writing_tasks')
      .select('id')
      .eq('is_diagnostic', true)
      .eq('status', 'published')
      .limit(1)
      .maybeSingle(),
    supabase
      .from('speaking_prompts')
      .select('id')
      .eq('is_diagnostic', true)
      .eq('status', 'published')
      .limit(1)
      .maybeSingle(),
    supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'diagnostic_limits')
      .maybeSingle(),
    supabase
      .from('diagnostic_attempts')
      .select('id, expires_at')
      .eq('user_id', session.userId)
      .eq('status', 'in_progress')
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const missing: string[] = [];
  if (!passage.data) missing.push('O‘qish matni');
  if (!material.data) missing.push('Tinglash materiali');
  if (!task.data) missing.push('Yozish topshirig‘i');
  if (!prompt.data) missing.push('Gapirish topshirig‘i');

  const limits = (settings.data as unknown as { value?: { totalMinutes?: number } } | null)?.value;
  const totalMinutes = Number(limits?.totalMinutes ?? 70);

  const attempt = activeAttempt.data as unknown as { id: string; expires_at: string | null } | null;
  const canResume =
    Boolean(attempt?.expires_at) &&
    Date.parse(attempt?.expires_at ?? '') + 45_000 > Date.now();

  return (
    <div className="space-y-6">
      {submitted === '1' ? (
        <p className="rounded-md border border-success/20 bg-success/10 px-3 py-2 text-sm text-success">
          Javoblar yuborildi. Natijalar yuklanmoqda…
        </p>
      ) : null}

      {error === 'start' ? (
        <p className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger">
          Testni boshlashda xatolik yuz berdi. Sahifani yangilab, qayta urinib ko‘ring.
        </p>
      ) : null}

      <Card className="p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="gold">{translate('onboarding.diagnosticIntro')}</Badge>
          <Badge variant="outline">
            <Clock className="size-3.5" aria-hidden="true" />
            {totalMinutes} daqiqa
          </Badge>
        </div>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-navy sm:text-3xl">
          {translate('diagnostic.title')}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          {translate('onboarding.diagnosticIntroBody')}
        </p>

        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {SKILLS.map((skill) => {
            const Icon = skill.icon;
            return (
              <li
                key={skill.key}
                className="flex items-start gap-3 rounded-lg border border-border bg-white p-3"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-mist text-navy">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-medium text-navy">{skill.label}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {skill.human
                      ? 'Inson (administrator) tomonidan baholanadi'
                      : 'Javob kaliti bilan avtomatik baholanadi'}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>

        {missing.length > 0 ? (
          <div className="mt-6">
            <EmptyState
              icon={Info}
              title={translate('errors.setupRequired')}
              description={`Diagnostika uchun quyidagi kontent yetishmayapti: ${missing.join(', ')}. Administrator kontentni to‘ldirgach qayta urinib ko‘ring.`}
            />
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            <form action={startDiagnosticAction}>
              <Button type="submit" size="lg">
                <PlayCircle className="size-4" aria-hidden="true" />
                {canResume ? translate('diagnostic.resume') : translate('onboarding.goToDiagnostic')}
              </Button>
            </form>
            <p className="text-xs leading-5 text-muted-foreground">
              Test davomida javoblar avtomatik saqlanadi. Vaqt server tomonida hisoblanadi va
              sahifani yangilash vaqtni to‘xtatmaydi.
            </p>
            <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              Tinglash bo‘limida audio fayl hali yuklanmagan bo‘lsa, transkript bilan ishlash
              rejimi yoqiladi. Bu to‘liq audio tajribasini almashtirmaydi.
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
