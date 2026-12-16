'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  RotateCcw,
  Volume2,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { rateVocabularyAction } from '@/features/vocabulary/actions';
import type { RunnerItem } from '@/features/vocabulary/types';
import { translate } from '@/lib/i18n';
import { cn } from '@/lib/utils/cn';
import type { VocabRating } from '@/types/domain';

interface VocabularyRunnerProps {
  mode: 'batch' | 'revision';
  /** Pending items to study now, in the order they should be shown. */
  items: RunnerItem[];
  /** Cards already completed before these pending items (batch mode). */
  initialCompleted?: number;
  /** Total due cards known to the server (revision mode, for the "more" hint). */
  totalDue?: number;
}

const RATINGS: ReadonlyArray<{
  value: VocabRating;
  labelKey: string;
  className: string;
}> = [
  {
    value: 'again',
    labelKey: 'vocabulary.again',
    className: 'border-danger/30 bg-white text-danger hover:bg-danger/5',
  },
  {
    value: 'hard',
    labelKey: 'vocabulary.hard',
    className: 'border-gold-200 bg-white text-gold-700 hover:bg-gold-50',
  },
  {
    value: 'good',
    labelKey: 'vocabulary.good',
    className: 'border-transparent bg-navy text-white shadow-sm hover:bg-navy-800',
  },
  {
    value: 'easy',
    labelKey: 'vocabulary.easy',
    className: 'border-success/30 bg-white text-success hover:bg-success/5',
  },
];

function WordChips({ label, values }: { label: string; values: string[] }) {
  if (values.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="metric-label mr-1">{label}</span>
      {values.map((value) => (
        <span
          key={value}
          className="rounded-full border border-border bg-white px-2.5 py-0.5 text-xs text-navy"
        >
          {value}
        </span>
      ))}
    </div>
  );
}

interface WordCardProps {
  item: RunnerItem;
  position: number;
  total: number;
  pending: boolean;
  onRate: (rating: VocabRating) => void;
}

/**
 * One word at a time. The meaning and translation stay hidden until the
 * student asks for them; self-assessment buttons are enabled only afterwards,
 * so a rating always follows a conscious recall attempt.
 */
function WordCard({ item, position, total, pending, onRate }: WordCardProps) {
  const [showMeaning, setShowMeaning] = useState(false);
  const [showTranslation, setShowTranslation] = useState(false);
  const revealed = showMeaning || showTranslation;
  const { word } = item;
  const synonyms = word.synonyms ?? [];
  const antonyms = word.antonyms ?? [];
  const collocations = word.collocations ?? [];

  return (
    <Card className="p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={item.kind === 'new' ? 'gold' : 'blue'}>
            {item.kind === 'new' ? translate('vocabulary.newBadge') : translate('vocabulary.reviewBadge')}
          </Badge>
          <Badge variant="outline">{word.cefr_level}</Badge>
          <Badge variant="muted">{word.part_of_speech}</Badge>
          {word.topic ? <Badge variant="secondary">{word.topic}</Badge> : null}
        </div>
        <span className="text-xs font-medium text-muted-foreground">
          {translate('vocabulary.wordOf', { current: position, total })}
        </span>
      </div>

      <div className="mt-6 text-center">
        <h2 className="break-words text-3xl font-semibold tracking-tight text-navy sm:text-4xl">
          {word.word}
        </h2>
        {word.phonetic ? (
          <p className="mt-2 font-mono text-sm text-muted-foreground">{word.phonetic}</p>
        ) : null}
        <div className="mt-4 flex justify-center">
          {word.audio_url ? (
            // eslint-disable-next-line jsx-a11y/media-has-caption
            <audio
              controls
              preload="none"
              src={word.audio_url}
              className="h-9 w-full max-w-xs"
              aria-label={translate('vocabulary.listen')}
            />
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Volume2 className="size-3.5" aria-hidden="true" />
              {translate('vocabulary.noAudio')}
            </span>
          )}
        </div>
        <p className="mx-auto mt-4 max-w-md text-xs leading-5 text-muted-foreground">
          {translate('vocabulary.selfCheckHint')}
        </p>
      </div>

      <div className="mt-6 grid gap-2 sm:grid-cols-2">
        <Button
          type="button"
          variant={showMeaning ? 'subtle' : 'outline'}
          onClick={() => setShowMeaning((value) => !value)}
          aria-expanded={showMeaning}
        >
          {showMeaning ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
          {translate('vocabulary.revealMeaning')}
        </Button>
        <Button
          type="button"
          variant={showTranslation ? 'subtle' : 'outline'}
          onClick={() => setShowTranslation((value) => !value)}
          aria-expanded={showTranslation}
        >
          {showTranslation ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
          {translate('vocabulary.revealTranslation')}
        </Button>
      </div>

      {revealed ? (
        <div className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {showMeaning ? (
              <div className="rounded-md border border-border bg-mist/60 p-4">
                <p className="metric-label">{translate('vocabulary.meaning')}</p>
                <p className="mt-1.5 text-sm leading-6 text-navy">{word.definition_en}</p>
              </div>
            ) : null}
            {showTranslation ? (
              <div className="rounded-md border border-gold-200 bg-gold-50/60 p-4">
                <p className="metric-label text-gold-700">{translate('vocabulary.translation')}</p>
                <p className="mt-1.5 text-sm leading-6 text-navy">{word.translation_uz}</p>
              </div>
            ) : null}
          </div>

          <div className="space-y-3 rounded-md border border-border p-4">
            <div>
              <p className="metric-label">{translate('vocabulary.example')}</p>
              <p className="mt-1.5 text-sm italic leading-6 text-navy">{word.example_sentence}</p>
            </div>
            <WordChips label={translate('vocabulary.synonyms')} values={synonyms} />
            <WordChips label={translate('vocabulary.antonyms')} values={antonyms} />
            <WordChips label={translate('vocabulary.collocations')} values={collocations} />
            {word.topic ? (
              <p className="text-xs text-muted-foreground">
                <span className="metric-label mr-1.5">{translate('vocabulary.topic')}</span>
                {word.topic}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="mt-6 border-t border-border pt-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-navy">
            {revealed ? translate('vocabulary.rateHint') : translate('vocabulary.revealHint')}
          </p>
          {pending ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-academic">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              {translate('common.saving')}
            </span>
          ) : null}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={translate('vocabulary.daily')}>
          {RATINGS.map((rating) => (
            <button
              key={rating.value}
              type="button"
              disabled={!revealed || pending}
              onClick={() => onRate(rating.value)}
              className={cn(
                'inline-flex h-11 items-center justify-center rounded-md border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45',
                rating.className,
              )}
            >
              {translate(rating.labelKey)}
            </button>
          ))}
        </div>
      </div>
    </Card>
  );
}

export function VocabularyRunner({
  mode,
  items,
  initialCompleted = 0,
  totalDue,
}: VocabularyRunnerProps) {
  const router = useRouter();
  const [queue, setQueue] = useState<RunnerItem[]>(() => items);
  const [initialPending] = useState(() => items.length);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const refreshedRef = useRef(false);

  const safeInitialCompleted = Math.max(0, initialCompleted);
  const total = safeInitialCompleted + initialPending;
  const done = safeInitialCompleted + (initialPending - queue.length);
  const current = queue[0];
  const progress = total > 0 ? Math.round((done / total) * 100) : 0;

  // When the queue empties, refresh the server data once so the hub, dashboard
  // and due counts behind the completion panel are up to date.
  useEffect(() => {
    if (queue.length > 0) {
      refreshedRef.current = false;
      return;
    }
    if (refreshedRef.current) return;
    refreshedRef.current = true;
    router.refresh();
  }, [queue.length, router]);

  function handleRate(rating: VocabRating) {
    if (!current || pending) return;
    setError(null);
    const target = current;
    startTransition(async () => {
      const result =
        mode === 'batch'
          ? await rateVocabularyAction({ assignmentId: target.id, rating })
          : await rateVocabularyAction({ studentVocabularyId: target.id, rating });

      if (!result.ok) {
        setError(result.error ?? translate('vocabulary.errorGeneric'));
        return;
      }
      setQueue((existing) => existing.filter((item) => item.id !== target.id));
    });
  }

  if (!current) {
    const hasMoreDue = mode === 'revision' && typeof totalDue === 'number' && totalDue > initialPending;
    return (
      <Card className="p-8 text-center sm:p-10">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-success/10 text-success">
          <CheckCircle2 className="size-6" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-xl font-semibold tracking-tight text-navy">
          {mode === 'batch' ? translate('vocabulary.batchComplete') : translate('vocabulary.reviewComplete')}
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
          {translate('vocabulary.reviewCompleteBody')}
        </p>

        {hasMoreDue ? (
          <div className="mx-auto mt-5 max-w-md rounded-md border border-gold-200 bg-gold-50 px-4 py-3 text-sm text-gold-700">
            <p>{translate('vocabulary.moreDue', { count: (totalDue ?? 0) - initialPending })}</p>
            <a
              href="/vocabulary/revision"
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'mt-3 bg-white')}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              {translate('vocabulary.loadMore')}
            </a>
          </div>
        ) : null}

        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Link href="/vocabulary" className={cn(buttonVariants({ variant: 'outline' }))}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            {translate('vocabulary.backToVocabulary')}
          </Link>
          <Link href="/dashboard" className={cn(buttonVariants({ variant: 'default' }))}>
            {translate('vocabulary.goToDashboard')}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-navy">
              {mode === 'batch' ? translate('vocabulary.progressToday') : translate('vocabulary.revision')}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {translate('vocabulary.completedToday', { done, total })}
            </p>
          </div>
          <Link
            href="/vocabulary"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-academic hover:underline"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            {translate('vocabulary.backToVocabulary')}
          </Link>
        </div>
        <Progress value={progress} className="mt-3" aria-label={translate('vocabulary.progressToday')} />
      </Card>

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}

      <WordCard
        key={current.id}
        item={current}
        position={done + 1}
        total={total}
        pending={pending}
        onRate={handleRate}
      />
    </div>
  );
}
