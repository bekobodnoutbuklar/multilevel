'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Clock,
  Headphones,
  Loader2,
  Mic,
  PenLine,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import {
  saveDiagnosticAnswerAction,
  saveDiagnosticWritingAction,
  submitDiagnosticAction,
} from '@/features/diagnostic/actions';
import { QuestionCard } from '@/features/diagnostic/components/question-card';
import { SpeakingPanel } from '@/features/diagnostic/components/speaking-panel';
import type {
  DiagnosticAnswerValue,
  DiagnosticQuestionView,
  ListeningSectionView,
  ReadingSectionView,
  SpeakingSectionView,
  WritingSectionView,
} from '@/features/diagnostic/types';
import { translate } from '@/lib/i18n';
import { cn } from '@/lib/utils/cn';
import { formatDuration } from '@/lib/utils/date';
import { countWords } from '@/lib/utils/text';

type SectionKey = 'reading' | 'listening' | 'writing' | 'speaking';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const SECTION_META: Array<{ key: SectionKey; label: string; icon: typeof BookOpen }> = [
  { key: 'reading', label: translate('nav.reading'), icon: BookOpen },
  { key: 'listening', label: translate('nav.listening'), icon: Headphones },
  { key: 'writing', label: translate('nav.writing'), icon: PenLine },
  { key: 'speaking', label: translate('nav.speaking'), icon: Mic },
];

export interface DiagnosticRunnerProps {
  attempt: { id: string; expiresAt: string };
  userId: string;
  reading: ReadingSectionView | null;
  listening: ListeningSectionView | null;
  writing: WritingSectionView | null;
  speaking: SpeakingSectionView | null;
  initialAnswers: Record<string, DiagnosticAnswerValue>;
  initialWriting: { content: string; wordCount: number } | null;
  initialRecordingPath: string | null;
}

export function DiagnosticRunner({
  attempt,
  userId,
  reading,
  listening,
  writing,
  speaking,
  initialAnswers,
  initialWriting,
  initialRecordingPath,
}: DiagnosticRunnerProps) {
  const [active, setActive] = useState<SectionKey>(
    reading ? 'reading' : listening ? 'listening' : writing ? 'writing' : 'speaking',
  );
  const [answers, setAnswers] = useState<Record<string, DiagnosticAnswerValue>>(initialAnswers);
  const [writingText, setWritingText] = useState(initialWriting?.content ?? '');
  const [writingWords, setWritingWords] = useState(initialWriting?.wordCount ?? 0);
  const [recordingPath, setRecordingPath] = useState<string | null>(initialRecordingPath);
  const [now, setNow] = useState<number | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const timers = useRef<Record<string, number>>({});
  const writingTimer = useRef<number | null>(null);
  const startedAt = useRef(Date.now());
  const autoSubmitted = useRef(false);

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      Object.values(timers.current).forEach((id) => window.clearTimeout(id));
      if (writingTimer.current) window.clearTimeout(writingTimer.current);
    };
  }, []);

  const remaining = now === null ? null : Math.max(0, Date.parse(attempt.expiresAt) - now);

  function isAnswered(question: DiagnosticQuestionView): boolean {
    const value = answers[question.id];
    if (!value) return false;
    return value.selectedOptionIds.length > 0 || value.answerText.trim().length > 0;
  }

  const readingAnswered = reading ? reading.questions.filter(isAnswered).length : 0;
  const listeningAnswered = listening ? listening.questions.filter(isAnswered).length : 0;

  async function persistAnswer(
    questionId: string,
    skill: 'reading' | 'listening',
    value: DiagnosticAnswerValue,
  ) {
    setSaveState('saving');
    setSaveError(null);
    const result = await saveDiagnosticAnswerAction({
      attemptId: attempt.id,
      questionId,
      skill,
      selectedOptionIds: value.selectedOptionIds,
      answerText: value.answerText,
    });
    if (result.error) {
      setSaveState('error');
      setSaveError(result.error);
      return;
    }
    setSaveState('saved');
  }

  function updateAnswer(
    questionId: string,
    skill: 'reading' | 'listening',
    value: DiagnosticAnswerValue,
  ) {
    setAnswers((previous) => ({ ...previous, [questionId]: value }));
    if (timers.current[questionId]) window.clearTimeout(timers.current[questionId]);
    timers.current[questionId] = window.setTimeout(() => {
      void persistAnswer(questionId, skill, value);
    }, 600);
  }

  async function saveWriting() {
    setSaveState('saving');
    setSaveError(null);
    const elapsed = Math.floor((Date.now() - startedAt.current) / 1000);
    const result = await saveDiagnosticWritingAction({
      attemptId: attempt.id,
      content: writingText,
      timeSpentSeconds: elapsed,
    });
    if (result.error) {
      setSaveState('error');
      setSaveError(result.error);
      return;
    }
    setSaveState('saved');
    if (typeof result.wordCount === 'number') setWritingWords(result.wordCount);
  }

  useEffect(() => {
    if (initialWriting === null && writingText === '') return;
    setWritingWords(countWords(writingText));
    if (writingTimer.current) window.clearTimeout(writingTimer.current);
    writingTimer.current = window.setTimeout(() => {
      void saveWriting();
    }, 1000);
    return () => {
      if (writingTimer.current) window.clearTimeout(writingTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writingText]);

  async function submit() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const elapsed = Math.floor((Date.now() - startedAt.current) / 1000);
    const result = await submitDiagnosticAction({
      attemptId: attempt.id,
      writingText,
      timeSpentSeconds: elapsed,
    });
    if (result?.error) {
      setError(result.error);
      setSubmitting(false);
      setConfirming(false);
    }
  }

  useEffect(() => {
    if (remaining === 0 && !autoSubmitted.current) {
      autoSubmitted.current = true;
      void submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  const sections = SECTION_META.filter((section) => {
    if (section.key === 'reading') return Boolean(reading);
    if (section.key === 'listening') return Boolean(listening);
    if (section.key === 'writing') return Boolean(writing);
    return Boolean(speaking);
  });

  const writingBelowMinimum = Boolean(writing && writingWords < writing.minWords);
  const minutesLeft = remaining === null ? null : Math.ceil(remaining / 60_000);

  return (
    <div className="space-y-5">
      <div className="sticky top-0 z-20 -mx-4 border-b border-border bg-ivory/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className={cn(
                'flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-semibold tabular-nums',
                remaining !== null && remaining < 5 * 60_000
                  ? 'border-danger/30 bg-danger/10 text-danger'
                  : 'border-border bg-white text-navy',
              )}
              aria-live="polite"
            >
              <Clock className="size-4" aria-hidden="true" />
              {remaining === null ? '--:--' : formatDuration(Math.floor(remaining / 1000))}
            </span>
            {minutesLeft !== null && minutesLeft <= 5 ? (
              <span className="hidden text-xs text-danger sm:inline">
                {translate('diagnostic.timeLeft')} {minutesLeft} daqiqa
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-3 text-xs">
            {saveState === 'saving' ? (
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Saqlanmoqda…
              </span>
            ) : null}
            {saveState === 'saved' ? (
              <span className="flex items-center gap-1.5 text-success">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                {translate('diagnostic.saved')}
              </span>
            ) : null}
            {saveState === 'error' ? (
              <span className="flex items-center gap-1.5 text-danger" title={saveError ?? undefined}>
                <AlertCircle className="size-3.5" aria-hidden="true" />
                Saqlashda xatolik
              </span>
            ) : null}
            <Button size="sm" onClick={() => setConfirming(true)} disabled={submitting}>
              {translate('diagnostic.submit')}
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-5xl space-y-5">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {sections.map((section) => {
            const Icon = section.icon;
            const answered =
              section.key === 'reading'
                ? readingAnswered
                : section.key === 'listening'
                  ? listeningAnswered
                  : null;
            const total =
              section.key === 'reading'
                ? reading?.questions.length
                : section.key === 'listening'
                  ? listening?.questions.length
                  : null;

            return (
              <button
                key={section.key}
                type="button"
                onClick={() => setActive(section.key)}
                className={cn(
                  'flex items-center gap-2 rounded-md border px-3 py-2.5 text-left text-sm transition-colors',
                  active === section.key
                    ? 'border-academic bg-academic/5 text-academic'
                    : 'border-border bg-white text-navy hover:border-academic/40',
                )}
                aria-current={active === section.key ? 'true' : undefined}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate font-medium">{section.label}</span>
                {answered !== null && total !== null ? (
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {answered}/{total}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {active === 'reading' && reading ? (
          <section aria-labelledby="reading-heading" className="grid gap-5 lg:grid-cols-[1.05fr_1fr]">
            <Card className="p-5 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-8rem)] lg:overflow-auto">
              <div className="flex items-center justify-between gap-3">
                <Badge variant="gold">{reading.level}</Badge>
                <span className="text-xs text-muted-foreground">
                  {reading.estimatedMinutes} daqiqa o‘qish
                </span>
              </div>
              <h2 id="reading-heading" className="mt-3 text-lg font-semibold text-navy">
                {reading.title}
              </h2>
              <article className="article-body mt-3 whitespace-pre-line text-sm leading-7 text-navy/85">
                {reading.body}
              </article>
            </Card>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-navy">
                  Savollar ({readingAnswered}/{reading.questions.length})
                </h2>
                <span className="text-xs text-muted-foreground">{translate('diagnostic.autoSaved')}</span>
              </div>
              {reading.questions.map((question, index) => (
                <QuestionCard
                  key={question.id}
                  question={question}
                  index={index}
                  value={answers[question.id] ?? { selectedOptionIds: [], answerText: '' }}
                  onChange={(value) => updateAnswer(question.id, 'reading', value)}
                />
              ))}
            </div>
          </section>
        ) : null}

        {active === 'listening' && listening ? (
          <section aria-labelledby="listening-heading" className="space-y-5">
            <Card className="p-5">
              <h2 id="listening-heading" className="text-lg font-semibold text-navy">
                {listening.title}
              </h2>
              {listening.description ? (
                <p className="mt-1 text-sm text-muted-foreground">{listening.description}</p>
              ) : null}

              {listening.audioUrl ? (
                <audio controls src={listening.audioUrl} className="mt-4 w-full" />
              ) : (
                <div className="mt-4 rounded-md border border-gold/30 bg-gold/10 px-3 py-2 text-xs text-navy">
                  {translate('diagnostic.listeningNoAudio')}
                </div>
              )}

              {listening.transcript && listening.allowTranscript ? (
                <details className="mt-4 rounded-md border border-border" open={!listening.audioUrl}>
                  <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-navy">
                    Matn (transkript)
                  </summary>
                  <div className="whitespace-pre-line border-t border-border px-3 py-3 text-sm leading-7 text-navy/85">
                    {listening.transcript}
                  </div>
                </details>
              ) : null}
            </Card>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-navy">
                  Savollar ({listeningAnswered}/{listening.questions.length})
                </h2>
                <span className="text-xs text-muted-foreground">{translate('diagnostic.autoSaved')}</span>
              </div>
              {listening.questions.map((question, index) => (
                <QuestionCard
                  key={question.id}
                  question={question}
                  index={index}
                  value={answers[question.id] ?? { selectedOptionIds: [], answerText: '' }}
                  onChange={(value) => updateAnswer(question.id, 'listening', value)}
                />
              ))}
            </div>
          </section>
        ) : null}

        {active === 'writing' && writing ? (
          <section aria-labelledby="writing-heading" className="space-y-5">
            <Card className="p-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">Inson baholaydi</Badge>
                <Badge variant="outline">{writing.timeLimitMinutes} daqiqa</Badge>
                <Badge variant="outline">
                  {writing.minWords}–{writing.maxWords} so‘z
                </Badge>
              </div>
              <h2 id="writing-heading" className="mt-3 text-lg font-semibold text-navy">
                {writing.title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-navy">{writing.prompt}</p>
              {writing.instructions ? (
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {writing.instructions}
                </p>
              ) : null}
            </Card>

            <div>
              <Textarea
                value={writingText}
                onChange={(event) => setWritingText(event.target.value)}
                onBlur={() => void saveWriting()}
                rows={16}
                maxLength={40_000}
                placeholder="Javobingizni shu yerga yozing…"
                aria-label="Yozma javob"
                className="min-h-80 bg-white leading-7"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span
                  className={cn(
                    'font-medium',
                    writingBelowMinimum ? 'text-gold' : 'text-success',
                  )}
                >
                  {writingWords} so‘z
                  {writingBelowMinimum ? ` · kamida ${writing.minWords} so‘z kerak` : ''}
                </span>
                <span className="text-muted-foreground">
                  {translate('diagnostic.autoSaved')} · Inson tekshiruvi 2–3 ish kuni
                </span>
              </div>
            </div>
          </section>
        ) : null}

        {active === 'speaking' && speaking ? (
          <section aria-labelledby="speaking-heading" className="space-y-5">
            <Card className="p-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">Inson baholaydi</Badge>
                <Badge variant="outline">
                  {translate('diagnostic.prepTime')}: {formatDuration(speaking.preparationSeconds)}
                </Badge>
                <Badge variant="outline">
                  {translate('diagnostic.maxDuration')}: {formatDuration(speaking.speakingSeconds)}
                </Badge>
              </div>
              <h2 id="speaking-heading" className="mt-3 text-lg font-semibold text-navy">
                {speaking.title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-navy">{speaking.prompt}</p>
              {speaking.instructions ? (
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {speaking.instructions}
                </p>
              ) : null}
            </Card>

            <SpeakingPanel
              prompt={speaking}
              attemptId={attempt.id}
              userId={userId}
              initiallyUploaded={Boolean(initialRecordingPath)}
              onUploaded={(path) => setRecordingPath(path)}
            />

            {recordingPath ? null : (
              <p className="text-xs text-muted-foreground">
                Yozuv bo‘lmasa testni yakunlab bo‘lmaydi. Mikrofon ishlamasa, audio faylni
                yuklang.
              </p>
            )}
          </section>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-navy">Yakunlashdan oldin</h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">O‘qish javoblari</span>
              <span className={readingAnswered === (reading?.questions.length ?? 0) ? 'text-success' : 'text-navy'}>
                {readingAnswered}/{reading?.questions.length ?? 0}
                {reading && readingAnswered < reading.questions.length ? ' · javobsizlar bor' : ''}
              </span>
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Tinglash javoblari</span>
              <span className={listeningAnswered === (listening?.questions.length ?? 0) ? 'text-success' : 'text-navy'}>
                {listeningAnswered}/{listening?.questions.length ?? 0}
                {listening && listeningAnswered < listening.questions.length ? ' · javobsizlar bor' : ''}
              </span>
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Yozma javob</span>
              <span className={writingBelowMinimum ? 'text-gold' : 'text-success'}>
                {writingWords} so‘z
              </span>
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Gapirish yozuvi</span>
              <span className={recordingPath ? 'text-success' : 'text-danger'}>
                {recordingPath ? 'Yuklandi' : 'Yuklanmagan'}
              </span>
            </li>
          </ul>

          <div className="mt-4">
            {confirming ? (
              <div className="rounded-md border border-gold/30 bg-gold/10 p-3">
                <p className="text-sm font-medium text-navy">{translate('diagnostic.submitConfirm')}</p>
                <p className="mt-1 text-xs text-navy/70">{translate('diagnostic.submitConfirmBody')}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" onClick={() => void submit()} loading={submitting}>
                    Ha, yakunlash
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConfirming(false)}
                    disabled={submitting}
                  >
                    Bekor qilish
                  </Button>
                </div>
              </div>
            ) : (
              <Button type="button" onClick={() => setConfirming(true)} disabled={submitting}>
                {submitting ? translate('diagnostic.submitting') : translate('diagnostic.submit')}
              </Button>
            )}
          </div>
        </Card>

        <div>
          <Progress
            value={
              reading || listening
                ? Math.round(
                    ((readingAnswered + listeningAnswered) /
                      Math.max(
                        1,
                        (reading?.questions.length ?? 0) + (listening?.questions.length ?? 0),
                      )) *
                      100,
                  )
                : 0
            }
          />
        </div>
      </div>
    </div>
  );
}
