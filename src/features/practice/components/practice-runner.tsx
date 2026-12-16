'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Loader2,
  Send,
  X,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { submitPracticeAttemptAction } from '@/features/practice/actions';
import type { PracticeQuestionView } from '@/features/practice/types';
import { cn } from '@/lib/utils/cn';

interface PracticeRunnerProps {
  attemptId: string;
  questions: PracticeQuestionView[];
  resultHref: string;
  skillLabel: string;
}

interface SavedDraft {
  selected: Record<string, string[]>;
  texts: Record<string, string>;
}

function isTextQuestion(type: string): boolean {
  return type === 'gap_fill' || type === 'short_answer';
}

function isMultiSelect(type: string): boolean {
  return type === 'matching';
}

function typeLabel(type: string): string {
  switch (type) {
    case 'true_false_not_given':
      return 'To‘g‘ri / noto‘g‘ri / berilmagan';
    case 'matching':
      return 'Moslashtirish (bir nechta javob)';
    case 'gap_fill':
      return 'Bo‘sh joyni to‘ldirish';
    case 'short_answer':
      return 'Qisqa javob';
    default:
      return 'Bitta javob';
  }
}

export function PracticeRunner({
  attemptId,
  questions,
  resultHref,
  skillLabel,
}: PracticeRunnerProps) {
  const router = useRouter();
  const storageKey = `multilevel:practice:${attemptId}`;
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SavedDraft>;
      if (parsed.selected && typeof parsed.selected === 'object') setSelected(parsed.selected);
      if (parsed.texts && typeof parsed.texts === 'object') setTexts(parsed.texts);
    } catch {
      // A corrupted draft is ignored; the student simply starts clean.
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ selected, texts } satisfies SavedDraft));
    } catch {
      // Storage can be unavailable in private mode; answering still works.
    }
  }, [selected, texts, storageKey]);

  useEffect(() => {
    if (!confirming) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setConfirming(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirming]);

  const answeredCount = useMemo(
    () =>
      questions.filter((question) =>
        isTextQuestion(question.question_type)
          ? Boolean(texts[question.id]?.trim())
          : (selected[question.id]?.length ?? 0) > 0,
      ).length,
    [questions, selected, texts],
  );

  const unansweredCount = questions.length - answeredCount;
  const progress = questions.length === 0 ? 0 : Math.round((answeredCount / questions.length) * 100);

  function toggleOption(question: PracticeQuestionView, optionId: string) {
    setSelected((current) => {
      const existing = current[question.id] ?? [];
      if (isMultiSelect(question.question_type)) {
        const next = existing.includes(optionId)
          ? existing.filter((id) => id !== optionId)
          : [...existing, optionId];
        return { ...current, [question.id]: next };
      }
      return { ...current, [question.id]: [optionId] };
    });
  }

  function submit() {
    setError(null);
    const answers = questions.map((question) => ({
      questionId: question.id,
      selectedOptionIds: isTextQuestion(question.question_type)
        ? []
        : selected[question.id] ?? [],
      answerText: isTextQuestion(question.question_type)
        ? texts[question.id]?.trim() || undefined
        : undefined,
    }));

    startTransition(async () => {
      const result = await submitPracticeAttemptAction({ attemptId, answers });
      if (result.error) {
        setError(result.error);
        setConfirming(false);
        return;
      }
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
      router.push(`${resultHref}?attempt=${attemptId}`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-navy">{skillLabel} mashqi</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {answeredCount} / {questions.length} savolga javob berildi
            </p>
          </div>
          <Button
            type="button"
            onClick={() => {
              if (unansweredCount > 0) setConfirming(true);
              else submit();
            }}
            disabled={pending || questions.length === 0}
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="size-4" aria-hidden="true" />
            )}
            Tekshirishga topshirish
          </Button>
        </div>
        <Progress value={progress} className="mt-3" />
        <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
          Javoblar brauzerda vaqtincha saqlanadi. Natija serverda, javob kalitlari
          yuborilmasdan hisoblanadi.
        </p>
      </Card>

      {error ? (
        <p className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <ol className="space-y-4">
        {questions.map((question, index) => {
          const textMode = isTextQuestion(question.question_type);
          const multi = isMultiSelect(question.question_type);
          return (
            <li key={question.id}>
              <Card className="p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-semibold text-white">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-6 text-navy">{question.prompt}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <Badge variant="muted">{typeLabel(question.question_type)}</Badge>
                      <span className="text-[11px] text-muted-foreground">
                        {question.points} ball
                      </span>
                    </div>

                    {textMode ? (
                      <Input
                        className="mt-4"
                        value={texts[question.id] ?? ''}
                        onChange={(event) =>
                          setTexts((current) => ({ ...current, [question.id]: event.target.value }))
                        }
                        placeholder="Javobingizni yozing"
                        maxLength={5000}
                        aria-label={`${index + 1}-savol javobi`}
                      />
                    ) : question.options.length === 0 ? (
                      <p className="mt-4 rounded-md bg-mist px-3 py-2 text-xs text-muted-foreground">
                        Bu savol uchun variantlar topilmadi. Administratorga xabar bering.
                      </p>
                    ) : (
                      <div
                        className={cn('mt-4 grid gap-2', multi ? 'sm:grid-cols-2' : '')}
                        role={multi ? 'group' : 'radiogroup'}
                        aria-label={`${index + 1}-savol variantlari`}
                      >
                        {question.options.map((option) => {
                          const checked = (selected[question.id] ?? []).includes(option.id);
                          return (
                            <label
                              key={option.id}
                              className="relative block cursor-pointer"
                            >
                              <input
                                type={multi ? 'checkbox' : 'radio'}
                                name={question.id}
                                value={option.id}
                                checked={checked}
                                onChange={() => toggleOption(question, option.id)}
                                className="peer sr-only"
                              />
                              <span
                                className={cn(
                                  'flex items-start gap-2.5 rounded-md border border-border bg-white px-3 py-2.5 text-sm text-navy transition-colors',
                                  'peer-checked:border-academic peer-checked:bg-academic/5 peer-checked:text-academic',
                                  'peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-academic/40',
                                  'hover:border-academic/40',
                                )}
                              >
                                <span
                                  className={cn(
                                    'mt-0.5 flex size-4 shrink-0 items-center justify-center border border-border text-[10px]',
                                    multi ? 'rounded-sm' : 'rounded-full',
                                    checked ? 'border-academic bg-academic text-white' : 'bg-white',
                                  )}
                                  aria-hidden="true"
                                >
                                  {checked ? '✓' : ''}
                                </span>
                                <span className="min-w-0">
                                  <span className="mr-1.5 font-semibold uppercase text-muted-foreground">
                                    {option.id}
                                  </span>
                                  {option.text}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          {unansweredCount > 0
            ? `${unansweredCount} ta savol javobsiz qolgan.`
            : 'Barcha savollarga javob berildi.'}
        </p>
        <Button
          type="button"
          onClick={() => {
            if (unansweredCount > 0) setConfirming(true);
            else submit();
          }}
          disabled={pending || questions.length === 0}
        >
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="size-4" aria-hidden="true" />
          )}
          Yakunlash
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>

      {confirming ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy/40 p-4"
          role="presentation"
          onClick={() => setConfirming(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="practice-confirm-title"
            className="w-full max-w-md rounded-lg border border-border bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-gold-50 text-gold-700">
                <AlertTriangle className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 id="practice-confirm-title" className="text-base font-semibold text-navy">
                  Javobsiz savollar bor
                </h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  {unansweredCount} ta savol javobsiz. Ularga 0 ball beriladi va natija
                  qaytarib bo‘lmaydi. Baribir topshirasizmi?
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setConfirming(false)}>
                <X className="size-4" aria-hidden="true" />
                Qaytish
              </Button>
              <Button type="button" onClick={submit} disabled={pending}>
                {pending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="size-4" aria-hidden="true" />
                )}
                Baribir topshirish
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
