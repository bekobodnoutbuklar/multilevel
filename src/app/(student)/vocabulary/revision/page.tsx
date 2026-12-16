import type { Metadata } from 'next';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { VocabularyNav } from '@/features/vocabulary/components/vocabulary-nav';
import { VocabularyRunner } from '@/features/vocabulary/components/vocabulary-runner';
import { loadDueRevision, loadTodayBatch } from '@/features/vocabulary/data';
import { loadVocabularyTargets } from '@/features/vocabulary/settings';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { todayISO } from '@/lib/utils/date';

export const metadata: Metadata = {
  title: translate('vocabulary.revision'),
};

const REVISION_LIMIT = 100;

export default async function VocabularyRevisionPage() {
  const session = await requireStudent();
  const supabase = await createServerSupabaseClient();

  // Review cards that are already part of today's batch are studied inside the
  // daily runner. Excluding them here prevents rating the same card twice.
  const targets = await loadVocabularyTargets();
  const date = todayISO(session.profile.timezone);
  const batch = await loadTodayBatch(supabase, session.userId, date, targets);
  const batchReviewCardIds = (batch?.items ?? [])
    .filter((item) => item.kind === 'review' && item.cardId)
    .map((item) => item.cardId as string);

  const due = await loadDueRevision(
    supabase,
    session.userId,
    new Date().toISOString(),
    REVISION_LIMIT,
    batchReviewCardIds,
  );

  if (due.items.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow={translate('vocabulary.revisionEyebrow')}
          title={translate('vocabulary.revision')}
          description={translate('vocabulary.revisionNote')}
        />
        <VocabularyNav active="/vocabulary/revision" />
        <EmptyState
          icon={RotateCcw}
          title={translate('vocabulary.noDue')}
          description={translate('vocabulary.noDueBody')}
          action={
            <Button asChild>
              <Link href="/vocabulary">{translate('vocabulary.daily')}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={translate('vocabulary.revisionEyebrow')}
        title={translate('vocabulary.revision')}
        description={translate('vocabulary.revisionNote')}
      />
      <VocabularyRunner mode="revision" items={due.items} totalDue={due.totalDue} />
    </div>
  );
}
