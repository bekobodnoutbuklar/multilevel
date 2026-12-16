import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Clock, History, Mic, Timer } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import {
  SpeakingFeedbackBlock,
  type SpeakingRubricDisplayInfo,
} from '@/features/speaking/components/speaking-feedback-block';
import { SpeakingRecorder } from '@/features/speaking/components/speaking-recorder';
import { getSpeakingWorkspaceData, loadSpeakingRubrics } from '@/features/speaking/data';
import {
  FALLBACK_SPEAKING_CRITERIA,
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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function SpeakingPromptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireStudent();
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await createServerSupabaseClient();
  const workspace = await getSpeakingWorkspaceData(supabase, session.userId, id);
  if (!workspace) notFound();

  const { prompt, recordings } = workspace;
  const timezone = session.profile.timezone;

  const rubricRows = await loadSpeakingRubrics(supabase);
  const rubricMap: Record<string, SpeakingRubricDisplayInfo> = {};
  for (const [code, info] of Object.entries(FALLBACK_SPEAKING_CRITERIA)) {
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
        href="/speaking"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-navy"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {translate('speaking.backToList')}
      </Link>

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="blue">{prompt.cefr_level}</Badge>
          <Badge variant="muted">
            {translate('speaking.part')} {prompt.part}
          </Badge>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-navy sm:text-[1.75rem]">
          {prompt.title}
        </h1>
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Timer className="size-3.5" aria-hidden="true" />
            {translate('speaking.preparation')}: {formatDuration(prompt.preparation_seconds)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-3.5" aria-hidden="true" />
            {translate('speaking.speakingTime')}: {formatDuration(prompt.speaking_seconds)}
          </span>
        </div>
      </header>

      <Card className="p-5 sm:p-6">
        <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {translate('speaking.promptLabel')}
        </h2>
        <div className="mt-3 whitespace-pre-line text-[15px] leading-7 text-navy">
          {prompt.prompt}
        </div>
        {prompt.instructions ? (
          <div className="mt-4 rounded-md border border-border bg-mist/50 px-4 py-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              {translate('speaking.instructionsLabel')}
            </h3>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-navy/85">
              {prompt.instructions}
            </p>
          </div>
        ) : null}
      </Card>

      <section aria-label={translate('speaking.newAttempt')} className="space-y-3">
        <h2 className="text-base font-semibold text-navy">{translate('speaking.newAttempt')}</h2>
        <SpeakingRecorder prompt={prompt} userId={session.userId} />
      </section>

      <section className="space-y-4" aria-label={translate('speaking.history')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 text-base font-semibold text-navy">
            <History className="size-4 text-academic" aria-hidden="true" />
            {translate('speaking.history')}
          </h2>
          {recordings.length > 0 ? (
            <span className="text-xs text-muted-foreground">
              {translate('speaking.recordingsCount', { count: recordings.length })}
            </span>
          ) : null}
        </div>

        {recordings.length === 0 ? (
          <EmptyState icon={Mic} title={translate('speaking.noSubmissions')} />
        ) : (
          <div className="space-y-4">
            {recordings.map(({ recording, feedback, playbackUrl }) => {
              const effectiveStatus: SubmissionStatus = feedback
                ? feedback.decision === 'approved'
                  ? 'reviewed'
                  : 'returned'
                : recording.status;

              return (
                <Card key={recording.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={recordingStatusVariant(effectiveStatus)}>
                        {translate(recordingStatusLabelKey(effectiveStatus))}
                      </Badge>
                      <Badge variant="secondary">
                        <Clock className="size-3.5" aria-hidden="true" />
                        {formatDuration(recording.duration_seconds)}
                      </Badge>
                    </div>
                    <p className="text-right text-xs text-muted-foreground">
                      {formatUzDateTime(recording.submitted_at ?? recording.created_at, timezone)}
                    </p>
                  </div>

                  {playbackUrl ? (
                    <audio controls preload="none" src={playbackUrl} className="mt-3 w-full" />
                  ) : (
                    <p className="mt-3 text-xs text-muted-foreground">
                      {translate('speaking.playbackUnavailable')}
                    </p>
                  )}

                  {feedback ? (
                    <SpeakingFeedbackBlock
                      feedback={feedback}
                      rubrics={rubricMap}
                      timezone={timezone}
                    />
                  ) : (
                    <p className="mt-3 text-xs leading-5 text-muted-foreground">
                      {translate('speaking.criteriaPending')}
                    </p>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
