import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { VocabularyRunner } from '@/features/vocabulary/components/vocabulary-runner';
import { loadTodayBatch } from '@/features/vocabulary/data';
import { loadVocabularyTargets } from '@/features/vocabulary/settings';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { todayISO } from '@/lib/utils/date';

export const metadata: Metadata = {
  title: translate('vocabulary.daily'),
};

export default async function VocabularyLearnPage() {
  const session = await requireStudent();
  const targets = await loadVocabularyTargets();
  const date = todayISO(session.profile.timezone);
  const supabase = await createServerSupabaseClient();

  const batch = await loadTodayBatch(supabase, session.userId, date, targets);
  // No ledger yet for today: the student needs to prepare the batch first.
  if (!batch) redirect('/vocabulary');

  if (batch.items.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow={translate('vocabulary.learnEyebrow')}
          title={translate('vocabulary.daily')}
          description={translate('vocabulary.subtitle')}
        />
        <Card className="p-8 text-center sm:p-10">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-success/10 text-success">
            <CheckCircle2 className="size-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-xl font-semibold tracking-tight text-navy">
            {translate('vocabulary.batchComplete')}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            {translate('vocabulary.reviewCompleteBody')}
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <Button asChild variant="outline">
              <Link href="/vocabulary">{translate('vocabulary.backToVocabulary')}</Link>
            </Button>
            <Button asChild>
              <Link href="/dashboard">{translate('vocabulary.goToDashboard')}</Link>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={translate('vocabulary.learnEyebrow')}
        title={translate('vocabulary.daily')}
        description={translate('vocabulary.subtitle')}
      />
      <VocabularyRunner
        mode="batch"
        items={batch.items}
        initialCompleted={batch.completed}
      />
    </div>
  );
}
