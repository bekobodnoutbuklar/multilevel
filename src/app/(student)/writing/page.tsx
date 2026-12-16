import type { Metadata } from 'next';
import Link from 'next/link';
import { Clock, FileText, History, PenLine, RotateCcw, Send } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { listWritingTasksWithProgress, type WritingTaskSummary } from '@/features/writing/data';
import {
  formatBand,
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
  title: translate('writing.title'),
};

/** Status shown on a task card, taking the evaluator's decision into account. */
function cardStatus(summary: WritingTaskSummary): SubmissionStatus | null {
  if (summary.latestSubmission) {
    const feedback = summary.latestFeedback;
    const latestStatus = summary.latestSubmission.status;
    if (feedback?.decision === 'returned') return 'returned';
    if (feedback?.decision === 'approved') return 'reviewed';
    return latestStatus;
  }
  if (summary.activeDraft) return 'draft';
  return null;
}

export default async function WritingPage() {
  const session = await requireStudent();
  const supabase = await createServerSupabaseClient();
  const summaries = await listWritingTasksWithProgress(supabase, session.userId);
  const timezone = session.profile.timezone;

  return (
    <div className="space-y-6">
      <PageHeader
        title={translate('writing.title')}
        description={translate('writing.subtitle')}
      />

      {summaries.length === 0 ? (
        <EmptyState icon={PenLine} title={translate('writing.noTasks')} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {summaries.map((summary) => {
            const { task, activeDraft, latestSubmission, latestFeedback } = summary;
            const status = cardStatus(summary);
            const returned =
              status === 'returned' && latestSubmission && !activeDraft
                ? latestSubmission
                : null;
            const primaryHref = returned
              ? `/writing/${task.id}?revise=${returned.id}`
              : `/writing/${task.id}`;

            return (
              <Card key={task.id} className="flex flex-col p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="blue">{task.cefr_level}</Badge>
                  <Badge variant="muted">{translate(taskTypeLabelKey(task.task_type))}</Badge>
                  {status ? (
                    <Badge variant={submissionStatusVariant(status)}>
                      {translate(submissionStatusLabelKey(status))}
                    </Badge>
                  ) : null}
                  {latestFeedback ? (
                    <Badge variant="gold">
                      {translate('writing.overallBand')}: {formatBand(latestFeedback.overall_band)}
                    </Badge>
                  ) : null}
                </div>

                <h2 className="mt-3 text-lg font-semibold tracking-tight text-navy">
                  <Link href={`/writing/${task.id}`} className="hover:text-academic">
                    {task.title}
                  </Link>
                </h2>
                <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">
                  {task.prompt}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="size-3.5" aria-hidden="true" />
                    {translate('writing.wordRange', {
                      min: task.min_words,
                      max: task.max_words,
                    })}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="size-3.5" aria-hidden="true" />
                    {task.time_limit_minutes} {translate('common.minutes')}
                  </span>
                  {summary.submissionCount > 0 ? (
                    <span className="inline-flex items-center gap-1.5">
                      <History className="size-3.5" aria-hidden="true" />
                      {translate('writing.attemptsCount', { count: summary.submissionCount })}
                    </span>
                  ) : null}
                </div>

                <div className="mt-5 flex flex-auto flex-wrap items-end justify-between gap-3 border-t border-border pt-4">
                  <div className="min-w-0 text-xs text-muted-foreground">
                    {activeDraft ? (
                      <p className="inline-flex items-center gap-1.5 text-gold-700">
                        <PenLine className="size-3.5" aria-hidden="true" />
                        {translate('writing.draft')} · {formatUzDateTime(activeDraft.updated_at, timezone)}
                      </p>
                    ) : latestSubmission ? (
                      <p>
                        {translate('writing.submitted')} ·{' '}
                        {formatUzDateTime(
                          latestSubmission.submitted_at ?? latestSubmission.created_at,
                          timezone,
                        )}
                      </p>
                    ) : (
                      <p>{translate('writing.noSubmissions')}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeDraft ? (
                      <Button asChild>
                        <Link href={`/writing/${task.id}`}>
                          <PenLine className="size-4" aria-hidden="true" />
                          {translate('writing.continueDraft')}
                        </Link>
                      </Button>
                    ) : returned ? (
                      <>
                        <Button variant="outline" asChild>
                          <Link href={`/writing/${task.id}`}>
                            {translate('writing.viewFeedback')}
                          </Link>
                        </Button>
                        <Button asChild>
                          <Link href={primaryHref}>
                            <RotateCcw className="size-4" aria-hidden="true" />
                            {translate('writing.revise')}
                          </Link>
                        </Button>
                      </>
                    ) : latestSubmission ? (
                      <Button variant={latestFeedback ? 'default' : 'outline'} asChild>
                        <Link href={primaryHref}>
                          {latestFeedback ? (
                            translate('writing.viewFeedback')
                          ) : (
                            <>
                              <Send className="size-4" aria-hidden="true" />
                              {translate('common.open')}
                            </>
                          )}
                        </Link>
                      </Button>
                    ) : (
                      <Button asChild>
                        <Link href={primaryHref}>
                          <PenLine className="size-4" aria-hidden="true" />
                          {translate('writing.startNewDraft')}
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
