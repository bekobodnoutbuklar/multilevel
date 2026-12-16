'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  PenLine,
  Send,
} from 'lucide-react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import {
  saveWritingDraftAction,
  submitWritingAction,
  type WritingActionError,
} from '@/features/writing/actions';
import { translate } from '@/lib/i18n';
import { cn } from '@/lib/utils/cn';
import { formatDuration } from '@/lib/utils/date';
import { countWords } from '@/lib/utils/text';
import type { WritingTask } from '@/types/domain';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface WritingWorkspaceProps {
  task: WritingTask;
  /** Existing editable draft when continuing saved work. */
  initialDraftId: string | null;
  initialContent: string;
  initialTimeSpentSeconds: number;
  /** Evaluated/returned submission being revised as a new submission. */
  revisionOfId: string | null;
}

function submitErrorMessage(error: WritingActionError | undefined, task: WritingTask): string {
  switch (error) {
    case 'empty':
    case 'too_short':
      return translate('writing.minWordsWarning', { min: task.min_words });
    case 'too_long':
      return translate('writing.maxWordsWarning', { max: task.max_words });
    case 'invalid':
      return translate('errors.validationError');
    default:
      return translate('errors.generic');
  }
}

/**
 * Writing editor with server-side autosave, a study timer and a confirmed
 * submission step.
 *
 * Nothing important is trusted to the client: autosave and submission actions
 * recompute word counts, enforce the task limits, verify ownership and decide
 * whether a draft may still be edited on the server.
 */
export function WritingWorkspace({
  task,
  initialDraftId,
  initialContent,
  initialTimeSpentSeconds,
  revisionOfId,
}: WritingWorkspaceProps) {
  const router = useRouter();

  const limitSeconds = Math.max(0, Math.round(task.time_limit_minutes * 60));
  const initialElapsed = Math.min(
    Math.max(0, Math.round(initialTimeSpentSeconds)),
    limitSeconds > 0 ? limitSeconds : 86_400,
  );

  const [started, setStarted] = useState(
    Boolean(initialDraftId) || initialContent.trim().length > 0,
  );
  const [content, setContent] = useState(initialContent);
  const [lastSaved, setLastSaved] = useState(initialContent);
  const [draftId, setDraftId] = useState<string | null>(initialDraftId);
  const [revisionOf, setRevisionOf] = useState<string | null>(
    initialDraftId ? null : revisionOfId,
  );
  // `revisionOfId` is also supplied when continuing a draft that already
  // references an earlier attempt, so the revision note stays visible.
  const [isRevisionAttempt, setIsRevisionAttempt] = useState(Boolean(revisionOfId));
  const [restoredNotice, setRestoredNotice] = useState(
    Boolean(initialDraftId && initialContent.trim().length > 0),
  );
  const [saveState, setSaveState] = useState<SaveState>(
    initialDraftId && initialContent ? 'saved' : 'idle',
  );
  const [elapsed, setElapsed] = useState(initialElapsed);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const draftIdRef = useRef<string | null>(initialDraftId);
  const elapsedRef = useRef(initialElapsed);
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const hasContent = content.trim().length > 0;
  const timeUp = limitSeconds > 0 && elapsed >= limitSeconds;

  // The timer starts once there is text in the editor and stops at the task
  // limit. Elapsed seconds are persisted with the draft by the server action.
  useEffect(() => {
    if (!started || !hasContent || timeUp || limitSeconds <= 0) return;
    const interval = window.setInterval(() => {
      setElapsed((previous) => {
        const next = Math.min(limitSeconds, previous + 1);
        elapsedRef.current = next;
        return next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [started, hasContent, timeUp, limitSeconds]);

  const persistDraft = useCallback(
    (textToSave: string): Promise<boolean> => {
      // Saves are serialized so creating the draft and further updates can
      // never race each other (which could otherwise leave an orphan draft).
      const run = saveChainRef.current.then(async () => {
        if (!mountedRef.current) return false;
        setSaveState('saving');
        try {
          const result = await saveWritingDraftAction({
            taskId: task.id,
            submissionId: draftIdRef.current ?? undefined,
            revisionOf: draftIdRef.current ? undefined : revisionOf ?? undefined,
            content: textToSave,
            timeSpentSeconds: elapsedRef.current,
          });
          if (!result.ok) {
            if (mountedRef.current) setSaveState('error');
            return false;
          }
          if (result.submissionId) draftIdRef.current = result.submissionId;
          if (mountedRef.current) {
            if (result.submissionId) setDraftId(result.submissionId);
            setLastSaved(textToSave);
            setSaveState('saved');
          }
          return true;
        } catch {
          if (mountedRef.current) setSaveState('error');
          return false;
        }
      });
      saveChainRef.current = run;
      return run;
    },
    [task.id, revisionOf],
  );

  // Debounced autosave after the student pauses typing.
  useEffect(() => {
    if (!started) return;
    if (content === lastSaved) return;
    const timer = window.setTimeout(() => {
      void persistDraft(content);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [content, lastSaved, started, persistDraft]);

  // Warn before leaving with unsaved local changes or while a submit is in
  // flight. (Client-side only; server-side validation is independent.)
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (content !== lastSaved || submitting) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [content, lastSaved, submitting]);

  const wordCount = countWords(content);
  const underMin = wordCount < task.min_words;
  const overMax = wordCount > task.max_words;
  const wordCountOk = !underMin && !overMax;
  const canSubmit = started && !submitting && wordCount > 0 && wordCountOk;
  const remainingSeconds = Math.max(0, limitSeconds - elapsed);
  const progressValue = Math.min(
    100,
    Math.max(0, Math.round((wordCount / Math.max(1, task.max_words)) * 100)),
  );

  const wordCountHint = underMin
    ? `${translate('writing.minWordsWarning', { min: task.min_words })} (${wordCount})`
    : overMax
      ? `${translate('writing.maxWordsWarning', { max: task.max_words })} (${wordCount})`
      : translate('writing.wordCountOk');

  const handleSubmit = async (): Promise<void> => {
    if (submitting) return;
    setSubmitting(true);
    setActionError(null);
    try {
      // Let any in-flight autosave finish first: it cannot create a second
      // draft after submission, and its draft id is reused below.
      await saveChainRef.current.catch(() => undefined);
      const result = await submitWritingAction({
        taskId: task.id,
        submissionId: draftIdRef.current ?? undefined,
        revisionOf: draftIdRef.current ? undefined : revisionOf ?? undefined,
        content,
        timeSpentSeconds: elapsedRef.current,
      });

      if (result.ok) {
        draftIdRef.current = null;
        elapsedRef.current = 0;
        setDraftId(null);
        setRevisionOf(null);
        setIsRevisionAttempt(false);
        setRestoredNotice(false);
        setContent('');
        setLastSaved('');
        setStarted(false);
        setElapsed(0);
        setSaveState('idle');
        setConfirmOpen(false);
        router.push(`/writing/${task.id}?submitted=1`);
        router.refresh();
        return;
      }

      setConfirmOpen(false);
      setActionError(submitErrorMessage(result.error, task));
    } catch {
      setConfirmOpen(false);
      setActionError(translate('errors.generic'));
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  if (!started) {
    return (
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-xl space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">
                <FileText className="size-3.5" aria-hidden="true" />
                {translate('writing.wordRange', { min: task.min_words, max: task.max_words })}
              </Badge>
              <Badge variant="secondary">
                <Clock className="size-3.5" aria-hidden="true" />
                {task.time_limit_minutes} {translate('common.minutes')}
              </Badge>
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-navy">
                {translate('writing.startNewDraft')}
              </h2>
              <p className="text-sm leading-6 text-muted-foreground">
                {translate('writing.startHint')}
              </p>
            </div>
          </div>
          <Button
            type="button"
            onClick={() => {
              setStarted(true);
              setActionError(null);
            }}
          >
            <PenLine className="size-4" aria-hidden="true" />
            {translate('writing.startWriting')}
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-mist/60 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums',
              timeUp
                ? 'border-transparent bg-danger/10 text-danger'
                : remainingSeconds <= 60
                  ? 'border-gold-200 bg-gold-50 text-gold-700'
                  : 'border-border bg-card text-navy',
            )}
            title={translate('writing.timeLimit')}
          >
            <Clock className="size-3.5" aria-hidden="true" />
            {formatDuration(remainingSeconds)}
          </span>
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium tabular-nums',
              wordCountOk ? 'bg-success/10 text-success' : 'bg-gold-50 text-gold-700',
            )}
            title={translate('writing.wordCount')}
          >
            <FileText className="size-3.5" aria-hidden="true" />
            {wordCount} {translate('common.words')}
          </span>
        </div>

        <div className="flex min-h-6 items-center text-xs" aria-live="polite">
          {saveState === 'saving' ? (
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              {translate('common.saving')}
            </span>
          ) : null}
          {saveState === 'saved' ? (
            <span className="inline-flex items-center gap-1.5 text-success">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {translate('writing.draftSaved')}
            </span>
          ) : null}
          {saveState === 'error' ? (
            <span className="inline-flex flex-wrap items-center gap-1.5 text-danger">
              <AlertTriangle className="size-3.5" aria-hidden="true" />
              {translate('writing.saveError')}
              <button
                type="button"
                className="font-medium text-academic underline underline-offset-2 hover:text-navy"
                onClick={() => void persistDraft(content)}
              >
                {translate('errors.tryAgain')}
              </button>
            </span>
          ) : null}
        </div>
      </div>

      <div className="space-y-3 p-4 sm:p-5">
        {restoredNotice ? (
          <p className="rounded-md border border-academic/20 bg-academic/5 px-3 py-2 text-xs text-academic">
            {translate('writing.draftRestored')}
          </p>
        ) : null}
        {isRevisionAttempt ? (
          <p className="rounded-md border border-gold-200 bg-gold-50 px-3 py-2 text-xs text-gold-700">
            {translate('writing.revisionNote')}
          </p>
        ) : null}
        {timeUp ? (
          <p className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-xs text-danger">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {translate('writing.timeUp')}
          </p>
        ) : null}
        {actionError ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-xs text-danger"
          >
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {actionError}
          </p>
        ) : null}

        <label className="sr-only" htmlFor={`writing-content-${task.id}`}>
          {translate('writing.task')}
        </label>
        <Textarea
          id={`writing-content-${task.id}`}
          value={content}
          onChange={(event) => {
            setContent(event.target.value);
            if (saveState === 'error') setSaveState('idle');
            if (actionError) setActionError(null);
          }}
          placeholder={translate('writing.emptyEditor')}
          spellCheck
          disabled={submitting}
          className="min-h-[420px] resize-y text-[15px] leading-7"
        />
        <Progress
          value={progressValue}
          aria-label={translate('writing.wordCount')}
          indicatorClassName={
            wordCountOk ? 'bg-success' : overMax ? 'bg-danger' : 'bg-gold'
          }
        />
      </div>

      <div className="flex flex-col gap-3 border-t border-border bg-mist/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="space-y-0.5">
          <p
            className={cn(
              'text-xs font-medium',
              wordCountOk ? 'text-success' : overMax ? 'text-danger' : 'text-gold-700',
            )}
          >
            {wordCountHint}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {translate('writing.editorHint')}
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          disabled={!canSubmit}
          loading={submitting}
          onClick={() => setConfirmOpen(true)}
        >
          {!submitting ? <Send className="size-4" aria-hidden="true" /> : null}
          {submitting ? translate('common.submitting') : translate('writing.submit')}
        </Button>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate('writing.submitConfirm')}</AlertDialogTitle>
            <AlertDialogDescription>{translate('writing.submitConfirmBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={submitting}>{translate('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-navy text-white hover:bg-navy-800"
              disabled={submitting}
              onClick={(event) => {
                event.preventDefault();
                void handleSubmit();
              }}
            >
              {submitting ? translate('common.submitting') : translate('writing.submit')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
