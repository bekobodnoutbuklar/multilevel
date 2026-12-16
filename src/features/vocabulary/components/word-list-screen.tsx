import Link from 'next/link';
import { BookOpen, ChevronLeft, ChevronRight, Pause, Play, Search } from 'lucide-react';

import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { VocabularyNav } from '@/features/vocabulary/components/vocabulary-nav';
import { listVocabularyCards } from '@/features/vocabulary/data';
import { setVocabularySuspendedAction } from '@/features/vocabulary/actions';
import type { VocabularyListStatus } from '@/features/vocabulary/types';
import { requireStudent } from '@/lib/auth/session';
import { translate, type TranslationKey } from '@/lib/i18n';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatUzDateTime } from '@/lib/utils/date';
import { cn } from '@/lib/utils/cn';
import type { VocabState } from '@/types/domain';

const PAGE_SIZE = 12;

const ERROR_KEYS: Record<string, TranslationKey> = {
  config: 'vocabulary.errorConfig',
  invalid: 'vocabulary.errorInvalid',
  not_found: 'vocabulary.errorNotFound',
  save: 'vocabulary.errorSave',
};

const STATUS_OPTIONS: ReadonlyArray<{ value: VocabularyListStatus; key: string }> = [
  { value: 'all', key: 'common.all' },
  { value: 'learning', key: 'vocabulary.learning' },
  { value: 'review', key: 'vocabulary.reviewing' },
  { value: 'mastered', key: 'vocabulary.mastered' },
  { value: 'suspended', key: 'vocabulary.suspendedLabel' },
  { value: 'difficult', key: 'vocabulary.difficult' },
];

const FILTERABLE_STATUSES: VocabularyListStatus[] = [
  'all',
  'learning',
  'review',
  'mastered',
  'suspended',
  'difficult',
];

const STATUS_BADGE: Record<VocabState, { key: string; variant: BadgeProps['variant'] }> = {
  new: { key: 'vocabulary.newCount', variant: 'secondary' },
  learning: { key: 'vocabulary.learning', variant: 'blue' },
  review: { key: 'vocabulary.reviewing', variant: 'gold' },
  mastered: { key: 'vocabulary.mastered', variant: 'success' },
  suspended: { key: 'vocabulary.suspendedLabel', variant: 'muted' },
};

function withParams(base: string, params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const query = search.toString();
  return query ? `${base}?${query}` : base;
}

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export interface WordListScreenProps {
  title: string;
  eyebrow: string;
  description: string;
  /** Fixed status filter for dedicated pages (difficult, mastered). */
  baseStatus: VocabularyListStatus;
  activePath: '/vocabulary/words' | '/vocabulary/difficult' | '/vocabulary/mastered';
  /** When true, `/vocabulary/words` shows status filter pills and reads `status`. */
  filterable?: boolean;
  searchParams: Record<string, string | string[] | undefined>;
}

/** Shared dictionary list: search, filters, pagination and suspend/restore. */
export async function WordListScreen({
  title,
  eyebrow,
  description,
  baseStatus,
  activePath,
  filterable = false,
  searchParams,
}: WordListScreenProps) {
  const session = await requireStudent();
  const supabase = await createServerSupabaseClient();

  const q = (firstValue(searchParams.q) ?? '').trim().slice(0, 60);
  const error = firstValue(searchParams.error);
  const rawStatus = firstValue(searchParams.status);
  const selectedStatus: VocabularyListStatus =
    filterable && rawStatus && FILTERABLE_STATUSES.includes(rawStatus as VocabularyListStatus)
      ? (rawStatus as VocabularyListStatus)
      : baseStatus;

  const rawPage = Number.parseInt(firstValue(searchParams.page) ?? '1', 10);
  const requestedPage = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  const data = await listVocabularyCards(supabase, session.userId, {
    status: selectedStatus,
    q,
    page: requestedPage,
    pageSize: PAGE_SIZE,
  });

  const statusQuery = filterable && selectedStatus !== 'all' ? selectedStatus : undefined;
  const currentParams = { q: q || undefined, status: statusQuery, page: data.page > 1 ? String(data.page) : undefined };
  const returnTo = withParams(activePath, currentParams);
  const errorKey = error ? ERROR_KEYS[error] : undefined;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={eyebrow} title={title} description={description} />
      <VocabularyNav active={activePath} />

      {errorKey ? (
        <p
          role="alert"
          className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger"
        >
          {translate(errorKey)}
        </p>
      ) : null}

      {filterable ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-muted-foreground">
            {translate('vocabulary.filterStatus')}:
          </span>
          {STATUS_OPTIONS.map((option) => {
            const active = selectedStatus === option.value;
            return (
              <Link
                key={option.value}
                href={withParams(
                  activePath,
                  { q: q || undefined, status: option.value === 'all' ? undefined : option.value },
                )}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  active
                    ? 'border-academic bg-academic text-white'
                    : 'border-border bg-white text-navy hover:bg-mist',
                )}
              >
                {translate(option.key)}
              </Link>
            );
          })}
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <form method="get" action={activePath} className="flex w-full gap-2 sm:max-w-md">
          {statusQuery ? <input type="hidden" name="status" value={statusQuery} /> : null}
          <label htmlFor="vocabulary-search" className="sr-only">
            {translate('vocabulary.searchWords')}
          </label>
          <Input
            id="vocabulary-search"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={60}
            placeholder={translate('vocabulary.searchWords')}
            className="bg-white"
          />
          <Button type="submit" variant="secondary">
            <Search className="size-4" aria-hidden="true" />
            {translate('common.search')}
          </Button>
        </form>

        <p className="text-xs text-muted-foreground">
          {translate('vocabulary.totalCount', { count: data.total })}
        </p>
      </div>

      {q ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            «{q}» — {translate('vocabulary.totalCount', { count: data.total })}
          </span>
          <Link
            href={withParams(activePath, { status: statusQuery })}
            className="font-medium text-academic hover:underline"
          >
            {translate('vocabulary.clearSearch')}
          </Link>
        </div>
      ) : null}

      {data.rows.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={q ? translate('vocabulary.noResults') : translate('vocabulary.emptyLibrary')}
          description={q ? translate('vocabulary.noResultsBody') : translate('vocabulary.wordsSubtitle')}
          action={
            q ? (
              <Button asChild variant="outline">
                <Link href={withParams(activePath, { status: statusQuery })}>
                  {translate('vocabulary.clearSearch')}
                </Link>
              </Button>
            ) : (
              <Button asChild>
                <Link href="/vocabulary">{translate('vocabulary.daily')}</Link>
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.rows.map(({ card, word }) => {
            const badge = STATUS_BADGE[card.status] ?? STATUS_BADGE.learning;
            const suspended = card.status === 'suspended';
            const ease = Number(card.ease_factor);
            const correct = Math.max(0, Number(card.correct_count) || 0);
            const incorrect = Math.max(0, Number(card.incorrect_count) || 0);
            return (
              <Card key={card.id} className="flex h-full flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <h2 className="text-lg font-semibold leading-6 text-navy">{word.word}</h2>
                      {word.phonetic ? (
                        <span className="font-mono text-xs text-muted-foreground">{word.phonetic}</span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-sm text-navy/80">{word.translation_uz}</p>
                  </div>
                  <Badge variant={badge.variant} className="shrink-0">
                    {translate(badge.key)}
                  </Badge>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline">{word.cefr_level}</Badge>
                  <Badge variant="muted">{word.part_of_speech}</Badge>
                  {word.topic ? <Badge variant="secondary">{word.topic}</Badge> : null}
                </div>

                <p className="mt-3 line-clamp-2 text-xs leading-5 text-muted-foreground">
                  {word.definition_en}
                </p>

                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-md bg-mist/60 px-3 py-2.5 text-xs">
                  <div>
                    <dt className="text-muted-foreground">{translate('vocabulary.nextReview')}</dt>
                    <dd className="mt-0.5 font-medium text-navy">
                      {suspended
                        ? '—'
                        : formatUzDateTime(card.next_review_at, session.profile.timezone)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{translate('vocabulary.interval')}</dt>
                    <dd className="mt-0.5 font-medium text-navy">
                      {translate('vocabulary.daysValue', { value: Math.max(0, Number(card.interval_days) || 0) })}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{translate('vocabulary.repetitions')}</dt>
                    <dd className="mt-0.5 font-medium text-navy">{Math.max(0, Number(card.repetitions) || 0)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{translate('vocabulary.ease')}</dt>
                    <dd className="mt-0.5 font-medium text-navy">
                      {Number.isFinite(ease) ? ease.toFixed(2) : '—'}
                    </dd>
                  </div>
                </dl>

                <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                  <span className="text-[11px] text-muted-foreground">
                    {translate('vocabulary.correctAnswers')}: {correct} · {translate('vocabulary.incorrectAnswers')}:{' '}
                    {incorrect}
                  </span>
                  <form action={setVocabularySuspendedAction}>
                    <input type="hidden" name="studentVocabularyId" value={card.id} />
                    <input type="hidden" name="suspend" value={suspended ? 'false' : 'true'} />
                    <input type="hidden" name="returnTo" value={returnTo} />
                    <Button type="submit" size="sm" variant="outline">
                      {suspended ? (
                        <Play className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Pause className="size-3.5" aria-hidden="true" />
                      )}
                      {suspended
                        ? translate('vocabulary.unsuspend')
                        : translate('vocabulary.suspend')}
                    </Button>
                  </form>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {data.totalPages > 1 ? (
        <nav
          aria-label={translate('vocabulary.pageOf', { page: data.page, total: data.totalPages })}
          className="flex items-center justify-between gap-3"
        >
          <p className="text-xs text-muted-foreground">
            {translate('vocabulary.pageOf', { page: data.page, total: data.totalPages })}
          </p>
          <div className="flex items-center gap-2">
            {data.page > 1 ? (
              <Button asChild variant="outline" size="sm">
                <Link
                  href={withParams(activePath, {
                    q: q || undefined,
                    status: statusQuery,
                    page: String(data.page - 1),
                  })}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  {translate('common.previous')}
                </Link>
              </Button>
            ) : (
              <Button type="button" variant="outline" size="sm" disabled>
                <ChevronLeft className="size-4" aria-hidden="true" />
                {translate('common.previous')}
              </Button>
            )}
            {data.page < data.totalPages ? (
              <Button asChild variant="outline" size="sm">
                <Link
                  href={withParams(activePath, {
                    q: q || undefined,
                    status: statusQuery,
                    page: String(data.page + 1),
                  })}
                >
                  {translate('common.next')}
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Button type="button" variant="outline" size="sm" disabled>
                {translate('common.next')}
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
