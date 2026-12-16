import type { Metadata } from 'next';
import Link from 'next/link';
import { Clock, History, Mic, Timer } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { listSpeakingPromptsWithProgress, type SpeakingPromptSummary } from '@/features/speaking/data';
import {
  formatBand,
  recordingStatusLabelKey,
  recordingStatusVariant,
} from '@/features/speaking/shared';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatDuration, formatUzDateTime } from '@/lib/utils/date';
import type { SubmissionStatus } from '@/types/domain';

export const metadata: Metadata = {
  title: translate('speaking.title'),
};

function cardStatus(summary: SpeakingPromptSummary): SubmissionStatus | null {
  if (!summary.latestRecording) return null;
  const feedback = summary.latestFeedback;
  if (feedback?.decision === 'returned') return 'returned';
  if (feedback?.decision === 'approved') return 'reviewed';
  return summary.latestRecording.status;
}

export default async function SpeakingPage() {
  const session = await requireStudent();
  const supabase = await createServerSupabaseClient();
  const summaries = await listSpeakingPromptsWithProgress(supabase, session.userId);
  const timezone = session.profile.timezone;

  return (
    <div className="space-y-6">
      <PageHeader
        title={translate('speaking.title')}
        description={translate('speaking.subtitle')}
      />

      {summaries.length === 0 ? (
        <EmptyState icon={Mic} title={translate('speaking.noPrompts')} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {summaries.map((summary) => {
            const { prompt, latestRecording, latestFeedback, recordingsCount } = summary;
            const status = cardStatus(summary);
            const href = `/speaking/${prompt.id}`;

            return (
              <Card key={prompt.id} className="flex flex-col p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="blue">{prompt.cefr_level}</Badge>
                  <Badge variant="muted">
                    {translate('speaking.part')} {prompt.part}
                  </Badge>
                  {status ? (
                    <Badge variant={recordingStatusVariant(status)}>
                      {translate(recordingStatusLabelKey(status))}
                    </Badge>
                  ) : null}
                  {latestFeedback ? (
                    <Badge variant="gold">
                      {translate('speaking.overallBand')}: {formatBand(latestFeedback.overall_band)}
                    </Badge>
                  ) : null}
                </div>

                <h2 className="mt-3 text-lg font-semibold tracking-tight text-navy">
                  <Link href={href} className="hover:text-academic">
                    {prompt.title}
                  </Link>
                </h2>
                <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">
                  {prompt.prompt}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Timer className="size-3.5" aria-hidden="true" />
                    {translate('speaking.preparation')}: {formatDuration(prompt.preparation_seconds)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="size-3.5" aria-hidden="true" />
                    {translate('speaking.speakingTime')}: {formatDuration(prompt.speaking_seconds)}
                  </span>
                  {recordingsCount > 0 ? (
                    <span className="inline-flex items-center gap-1.5">
                      <History className="size-3.5" aria-hidden="true" />
                      {translate('speaking.recordingsCount', { count: recordingsCount })}
                    </span>
                  ) : null}
                </div>

                <div className="mt-5 flex flex-auto flex-wrap items-end justify-between gap-3 border-t border-border pt-4">
                  <div className="min-w-0 text-xs text-muted-foreground">
                    {latestRecording ? (
                      <p>
                        {translate('speaking.submitted')} ·{' '}
                        {formatUzDateTime(
                          latestRecording.submitted_at ?? latestRecording.created_at,
                          timezone,
                        )}
                      </p>
                    ) : (
                      <p>{translate('speaking.noSubmissions')}</p>
                    )}
                  </div>
                  <Button variant={status === 'returned' ? 'default' : latestRecording ? 'outline' : 'default'} asChild>
                    <Link href={href}>
                      <Mic className="size-4" aria-hidden="true" />
                      {latestRecording ? translate('common.open') : translate('common.start')}
                    </Link>
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
