import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Clock, FileText, History, RotateCcw } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import {
  WritingFeedbackBlock,
  type RubricDisplayInfo,
} from '@/features/writing/components/writing-feedback-block';
import { WritingWorkspace } from '@/features/writing/components/writing-workspace';
import { getWritingWorkspaceData, loadWritingRubrics } from '@/features/writing/data';
import {
  FALLBACK_WRITING_CRITERIA,
  formatBand,
  isRevisionEligibleStatus,
  submissionStatusLabelKey,
  submissionStatusVariant,
  taskTypeLabelKey,
} from '@/features/writing/shared';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatUzDateTime } from '@/lib/utils/date';
import type { SubmissionStatus } from '@/types/domain';

export const metadata: Metadata = {
  title: translate('writing.task'),
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function WritingTaskPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ revise?: string; submitted?: string }>;
}) {
  const session = await requireStudent();
  const { id } = await params;
  const { revise, submitted } = await searchParams;
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await createServerSupabaseClient();
  const workspace = await getWritingWorkspaceData(supabase, session.userId, id);
  if (!workspace) notFound();

  const { task, submissions, activeDraft } = workspace;
  const timezone = session.profile.timezone;
  const submittedFlag = submitted === '1';

  const history = submissions.filter((view) => view.submission.id !== activeDraft?.id);

  // Revising starts a new submission pre-filled with the earlier attempt, and
  // is only possible for the student's own evaluated/returned work on this
  // task. When an editable draft exists, continuing it wins.
  const requestedRevision =
    !activeDraft && typeof revise === 'string'
      ? history.find(
          (view) =>
            view.submission.id === revise && isRevisionEligibleStatus(view.submission.status),
        )
      : undefined;
  const revisionBase = requestedRevision?.submission ?? null;

  const initialDraftId = activeDraft?.id ?? null;
  const initialContent = activeDraft
    ? activeDraft.content
    : revisionBase
      ? revisionBase.content
      : '';
  const initialTimeSpentSeconds = activeDraft?.time_spent_seconds ?? 0;
  const revisionOfId = activeDraft
    ? activeDraft.revision_of
    : revisionBase
      ? revisionBase.id
      : null;

  const rubricRows = await loadWritingRubrics(supabase);
  const rubricMap: Record<string, RubricDisplayInfo> = {};
  for (const [code, info] of Object.entries(FALLBACK_WRITING_CRITERIA)) {
    rubricMap[code] = info;
  }
  for (const row of rubricRows) {
    rubricMap[row.code] = {
      name_uz: row.name_uz,
      max_band: Number(row.max_band) || 9,
    };
  }

  return (
    <div className="space-y-6">
      <Link
        href="/writing"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-navy"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {translate('writing.backToList')}
      </Link>

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="blue">{task.cefr_level}</Badge>
          <Badge variant="muted">{translate(taskTypeLabelKey(task.task_type))}</Badge>
          {activeDraft ? (
            <Badge variant="gold">{translate('writing.draft')}</Badge>
          ) : null}
          {revisionBase ? <Badge variant="gold">{translate('writing.revision')}</Badge> : null}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-navy sm:text-[1.75rem]">
          {task.title}
        </h1>
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <FileText className="size-3.5" aria-hidden="true" />
            {translate('writing.wordRange', { min: task.min_words, max: task.max_words })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-3.5" aria-hidden="true" />
            {translate('writing.timeLimit')}: {task.time_limit_minutes} {translate('common.minutes')}
          </span>
        </div>
      </header>

      {submittedFlag ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-md border border-success/25 bg-success/5 px-4 py-3 text-sm text-success"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-medium">{translate('writing.submitted')}</p>
            <p className="text-xs leading-5 text-navy/70">{translate('writing.submittedNote')}</p>
          </div>
        </div>
      ) : null}

      <Card className="p-5 sm:p-6">
        <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {translate('writing.task')}
        </h2>
        <div className="mt-3 whitespace-pre-line text-[15px] leading-7 text-navy">
          {task.prompt}
        </div>
        {task.instructions ? (
          <div className="mt-4 rounded-md border border-border bg-mist/50 px-4 py-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              {translate('writing.instructionsLabel')}
            </h3>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-navy/85">
              {task.instructions}
            </p>
          </div>
        ) : null}
      </Card>

      <section aria-label={translate('writing.draft')} className="space-y-3">
        <h2 className="text-base font-semibold text-navy">
          {activeDraft
            ? translate('writing.continueDraft')
            : revisionBase
              ? translate('writing.revision')
              : translate('writing.startNewDraft')}
        </h2>
        <WritingWorkspace
          task={task}
          initialDraftId={initialDraftId}
          initialContent={initialContent}
          initialTimeSpentSeconds={initialTimeSpentSeconds}
          revisionOfId={revisionOfId}
        />
      </section>

      <section className="space-y-4" aria-label={translate('writing.submissionHistory')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 text-base font-semibold text-navy">
            <History className="size-4 text-academic" aria-hidden="true" />
            {translate('writing.submissionHistory')}
          </h2>
          {history.length > 0 ? (
            <span className="text-xs text-muted-foreground">
              {translate('writing.attemptsCount', { count: history.length })}
            </span>
          ) : null}
        </div>

        {history.length === 0 ? (
          <EmptyState icon={History} title={translate('writing.noSubmissions')} />
        ) : (
          <div className="space-y-4">
            {history.map(({ submission, feedback }) => {
              const effectiveStatus: SubmissionStatus = feedback
                ? feedback.decision === 'approved'
                  ? 'reviewed'
                  : 'returned'
                : submission.status;
              const canRevise =
                !activeDraft && isRevisionEligibleStatus(submission.status);

              return (
                <Card
                  key={submission.id}
                  id={`submission-${submission.id}`}
                  className="scroll-mt-24 p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={submissionStatusVariant(effectiveStatus)}>
                        {translate(submissionStatusLabelKey(effectiveStatus))}
                      </Badge>
                      {submission.revision_of ? (
                        <Badge variant="gold">{translate('writing.revision')}</Badge>
                      ) : null}
                      {feedback ? (
                        <Badge variant="gold">
                          {translate('writing.overallBand')}: {formatBand(feedback.overall_band)}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <p>{formatUzDateTime(submission.submitted_at ?? submission.created_at, timezone)}</p>
                      <p className="tabular-nums">
                        {submission.word_count} {translate('common.words')}
                      </p>
                    </div>
                  </div>

                  <details className="group mt-3 rounded-md border border-border bg-mist/30">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-academic hover:text-navy">
                      {translate('writing.viewText')}
                      <span
                        aria-hidden="true"
                        className="text-muted-foreground transition-transform group-open:rotate-180"
                      >
                        ▾
                      </span>
                    </summary>
                    <div className="whitespace-pre-line border-t border-border px-3 py-3 text-sm leading-7 text-navy/90">
                      {submission.content}
                    </div>
                  </details>

                  {feedback ? (
                    <WritingFeedbackBlock
                      feedback={feedback}
                      rubrics={rubricMap}
                      timezone={timezone}
                    />
                  ) : (
                    <p className="mt-3 text-xs leading-5 text-muted-foreground">
                      {translate('writing.criteriaPending')}
                    </p>
                  )}

                  {canRevise ? (
                    <div className="mt-4 flex justify-end">
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/writing/${task.id}?revise=${submission.id}`}>
                          <RotateCcw className="size-3.5" aria-hidden="true" />
                          {translate('writing.revise')}
                        </Link>
                      </Button>
                    </div>
                  ) : null}
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
