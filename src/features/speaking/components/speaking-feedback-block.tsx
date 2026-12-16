import { MessageSquareText } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { formatBand } from '@/features/speaking/shared';
import { translate } from '@/lib/i18n';
import { formatUzDateTime } from '@/lib/utils/date';
import type { CriterionScore, SpeakingFeedback } from '@/types/domain';

export interface SpeakingRubricDisplayInfo {
  name_uz: string;
  max_band: number;
}

interface SpeakingFeedbackBlockProps {
  feedback: SpeakingFeedback;
  rubrics: Record<string, SpeakingRubricDisplayInfo>;
  timezone: string;
}

function readCriteria(value: unknown): CriterionScore[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      code: String(item.code ?? ''),
      band: Number(item.band ?? 0),
      comment: typeof item.comment === 'string' ? item.comment : '',
    }))
    .filter((criterion) => criterion.code.length > 0);
}

/**
 * Displays a human evaluator's feedback for a speaking recording: per-criterion
 * bands and comments, overall band, decision and general comments. These values
 * are entered manually by an administrator; nothing is auto-generated.
 */
export function SpeakingFeedbackBlock({
  feedback,
  rubrics,
  timezone,
}: SpeakingFeedbackBlockProps) {
  const criteria = readCriteria(feedback.criteria);
  const approved = feedback.decision === 'approved';

  return (
    <div className="mt-3 rounded-md border border-border bg-mist/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy">
            <MessageSquareText className="size-4 text-academic" aria-hidden="true" />
            {translate('speaking.feedback')}
          </h3>
          <Badge variant={approved ? 'success' : 'danger'}>
            {approved ? translate('speaking.decisionApproved') : translate('speaking.returned')}
          </Badge>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-xs text-muted-foreground">
            {translate('speaking.overallBand')}
          </span>
          <span className="text-lg font-semibold tabular-nums text-navy">
            {formatBand(feedback.overall_band)}
          </span>
        </div>
      </div>

      {criteria.length > 0 ? (
        <div className="mt-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            {translate('speaking.criteria')}
          </p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {criteria.map((criterion) => {
              const info = rubrics[criterion.code];
              const maxBand = info?.max_band ?? 9;
              const band = Number.isFinite(Number(criterion.band)) ? Number(criterion.band) : 0;
              return (
                <li
                  key={criterion.code}
                  className="rounded-md border border-border bg-card px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-navy">
                      {info?.name_uz ?? criterion.code}
                    </span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-academic">
                      {formatBand(band)} / {maxBand}
                    </span>
                  </div>
                  {criterion.comment ? (
                    <p className="mt-1 whitespace-pre-line text-xs leading-5 text-muted-foreground">
                      {criterion.comment}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {feedback.comments ? (
        <div className="mt-3 rounded-md bg-card px-3 py-2.5">
          <p className="whitespace-pre-line text-sm leading-6 text-navy/90">{feedback.comments}</p>
        </div>
      ) : null}

      <p className="mt-2 text-[11px] text-muted-foreground">
        {formatUzDateTime(feedback.created_at, timezone)}
      </p>
    </div>
  );
}
