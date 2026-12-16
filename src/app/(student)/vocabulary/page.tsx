import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Languages,
  PlayCircle,
  RotateCcw,
  Target,
  Trophy,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Progress } from '@/components/ui/progress';
import { StatCard } from '@/components/ui/stat-card';
import { prepareDailyBatchAction } from '@/features/vocabulary/actions';
import { VocabularyNav } from '@/features/vocabulary/components/vocabulary-nav';
import { loadDueRevision, loadTodayBatch, loadVocabularyStats } from '@/features/vocabulary/data';
import { loadVocabularyTargets } from '@/features/vocabulary/settings';
import { requireStudent } from '@/lib/auth/session';
import { translate, type TranslationKey } from '@/lib/i18n';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { todayISO } from '@/lib/utils/date';

export const metadata: Metadata = {
  title: translate('vocabulary.title'),
};

const ERROR_KEYS: Record<string, TranslationKey> = {
  config: 'vocabulary.errorConfig',
  batch: 'vocabulary.errorBatch',
  empty: 'vocabulary.errorEmpty',
};

export default async function VocabularyPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await requireStudent();
  const { error } = await searchParams;

  const targets = await loadVocabularyTargets();
  const date = todayISO(session.profile.timezone);
  const nowIso = new Date().toISOString();
  const supabase = await createServerSupabaseClient();

  const batch = await loadTodayBatch(supabase, session.userId, date, targets);
  const batchReviewCardIds = (batch?.items ?? [])
    .filter((item) => item.kind === 'review' && item.cardId)
    .map((item) => item.cardId as string);

  const [stats, due] = await Promise.all([
    loadVocabularyStats(supabase, session.userId),
    loadDueRevision(supabase, session.userId, nowIso, 1, batchReviewCardIds),
  ]);

  const errorKey = error ? ERROR_KEYS[error] : undefined;

  const batchDone = batch?.completed ?? 0;
  const batchTotal = batch?.total ?? 0;
  const batchPercent = batchTotal > 0 ? Math.round((batchDone / batchTotal) * 100) : 0;
  const hasPending = Boolean(batch && batch.items.length > 0);
  const batchFinished = Boolean(batch && batch.items.length === 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={translate('vocabulary.eyebrow')}
        title={translate('vocabulary.title')}
        description={translate('vocabulary.subtitle')}
      />
      <VocabularyNav active="/vocabulary" />

      {errorKey ? (
        <p
          role="alert"
          className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger"
        >
          {translate(errorKey)}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={translate('vocabulary.totalWords')}
          value={String(stats.totalCards)}
          hint={`${translate('vocabulary.librarySize')}: ${stats.libraryTotal}`}
          icon={Languages}
          tone="blue"
        />
        <StatCard
          label={translate('vocabulary.dueCount')}
          value={String(stats.dueNow)}
          hint={translate('vocabulary.nextReview')}
          icon={RotateCcw}
          tone="gold"
        />
        <StatCard
          label={translate('vocabulary.masteredCount')}
          value={String(stats.mastered)}
          icon={Trophy}
          tone="success"
        />
        <StatCard
          label={translate('vocabulary.retention')}
          value={`${stats.retention}%`}
          hint={`${translate('vocabulary.correctAnswers')}: ${stats.correct} · ${translate('vocabulary.incorrectAnswers')}: ${stats.incorrect}`}
          icon={Target}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 sm:p-6 lg:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="metric-label">{translate('vocabulary.daily')}</p>
              <h2 className="mt-1 text-lg font-semibold text-navy">
                {batch ? translate('vocabulary.batchReady') : translate('vocabulary.prepareBatch')}
              </h2>
            </div>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-academic/10 text-academic">
              <Languages className="size-5" aria-hidden="true" />
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-md border border-border bg-mist/50 px-3 py-2.5">
              <p className="metric-label">{translate('vocabulary.newWords')}</p>
              <p className="mt-1 text-xl font-semibold text-navy">
                {batch ? batch.newTotal : 0}
                <span className="text-sm font-normal text-muted-foreground">
                  {' '}
                  / {batch ? batch.newTarget : targets.newTarget}
                </span>
              </p>
            </div>
            <div className="rounded-md border border-border bg-mist/50 px-3 py-2.5">
              <p className="metric-label">{translate('vocabulary.revision')}</p>
              <p className="mt-1 text-xl font-semibold text-navy">
                {batch ? batch.reviewTotal : 0}
                <span className="text-sm font-normal text-muted-foreground">
                  {' '}
                  / {batch ? batch.reviewTarget : targets.reviewTarget}
                </span>
              </p>
            </div>
          </div>

          {batch ? (
            <>
              <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {translate('vocabulary.completedToday', { done: batchDone, total: batchTotal })}
                </span>
                <span>{batchPercent}%</span>
              </div>
              <Progress
                value={batchPercent}
                className="mt-2"
                aria-label={translate('vocabulary.progressToday')}
              />
            </>
          ) : (
            <p className="mt-4 text-sm leading-6 text-muted-foreground">
              {translate('vocabulary.prepareBody')}
            </p>
          )}

          {batch && batch.hasShortage ? (
            <div className="mt-4 rounded-md border border-gold-200 bg-gold-50 px-3.5 py-3 text-gold-700">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div className="space-y-1">
                  {batch.newShortage > 0 ? (
                    <>
                      <p className="text-sm font-semibold">{translate('vocabulary.shortage')}</p>
                      <p className="text-xs leading-5">{translate('vocabulary.shortageBody')}</p>
                    </>
                  ) : null}
                  {batch.reviewShortage > 0 ? (
                    <p className="text-xs leading-5">
                      {translate('vocabulary.shortageReviewBody')}
                    </p>
                  ) : null}
                  <p className="text-[11px] font-medium">
                    {batch.newShortage > 0
                      ? translate('vocabulary.newShortageLabel', { count: batch.newShortage })
                      : ''}
                    {batch.newShortage > 0 && batch.reviewShortage > 0 ? ' · ' : ''}
                    {batch.reviewShortage > 0
                      ? translate('vocabulary.reviewShortageLabel', { count: batch.reviewShortage })
                      : ''}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {batch ? (
            hasPending ? (
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button asChild>
                  <Link href="/vocabulary/learn">
                    <PlayCircle className="size-4" aria-hidden="true" />
                    {batchDone > 0
                      ? translate('vocabulary.continueToday')
                      : translate('vocabulary.startToday')}
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/vocabulary/revision">{translate('vocabulary.revision')}</Link>
                </Button>
              </div>
            ) : batchFinished ? (
              <div className="mt-5 flex items-start gap-2 rounded-md border border-success/20 bg-success/5 px-3 py-2.5 text-sm text-success">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{translate('vocabulary.batchComplete')}</span>
              </div>
            ) : null
          ) : (
            <form action={prepareDailyBatchAction} className="mt-5">
              <Button type="submit" className="w-full sm:w-auto">
                <PlayCircle className="size-4" aria-hidden="true" />
                {translate('vocabulary.prepareBatch')}
              </Button>
            </form>
          )}
        </Card>

        <Card className="flex h-full flex-col p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="metric-label">{translate('vocabulary.revision')}</p>
              <h2 className="mt-1 text-lg font-semibold text-navy">
                {translate('vocabulary.dueCount')}
              </h2>
            </div>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-gold-50 text-gold-700">
              <RotateCcw className="size-5" aria-hidden="true" />
            </span>
          </div>

          <p className="mt-4 text-3xl font-semibold tracking-tight text-navy">{due.totalDue}</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {due.totalDue > 0
              ? translate('vocabulary.revisionNote')
              : translate('vocabulary.noDueBody')}
          </p>

          <div className="mt-auto pt-5">
            {due.totalDue > 0 ? (
              <Button asChild variant="secondary" className="w-full">
                <Link href="/vocabulary/revision">
                  <PlayCircle className="size-4" aria-hidden="true" />
                  {translate('vocabulary.startReview')}
                </Link>
              </Button>
            ) : (
              <p className="rounded-md bg-mist px-3 py-2 text-center text-xs text-muted-foreground">
                {translate('vocabulary.noDue')}
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
