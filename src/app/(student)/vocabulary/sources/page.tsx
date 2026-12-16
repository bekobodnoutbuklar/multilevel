import type { Metadata } from 'next';
import Link from 'next/link';
import {
  BookMarked,
  ExternalLink,
  FileCheck2,
  FileText,
  FolderOpen,
  Headphones,
  PenLine,
  type LucideIcon,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { VocabularyNav } from '@/features/vocabulary/components/vocabulary-nav';
import { listSourceWordGroups } from '@/features/vocabulary/data';
import type { VocabSourceType } from '@/features/vocabulary/types';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatUzDate } from '@/lib/utils/date';

export const metadata: Metadata = {
  title: translate('vocabulary.sources'),
};

const SOURCE_ICONS: Record<VocabSourceType, LucideIcon> = {
  library: BookMarked,
  article: FileText,
  podcast: Headphones,
  mock_exam: FileCheck2,
  manual: PenLine,
};

const SOURCE_LABEL_KEYS: Record<VocabSourceType, string> = {
  library: 'vocabulary.sourceLibrary',
  article: 'vocabulary.sourceArticle',
  podcast: 'vocabulary.sourcePodcast',
  mock_exam: 'vocabulary.sourceMock',
  manual: 'vocabulary.sourceManual',
};

function isSafeHttpUrl(value: string | null): value is string {
  return Boolean(value && /^https?:\/\//i.test(value));
}

export default async function VocabularySourcesPage() {
  const session = await requireStudent();
  const supabase = await createServerSupabaseClient();
  const groups = await listSourceWordGroups(supabase, session.userId);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={translate('vocabulary.eyebrow')}
        title={translate('vocabulary.sources')}
        description={translate('vocabulary.sourcesSubtitle')}
      />
      <VocabularyNav active="/vocabulary/sources" />

      {groups.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title={translate('vocabulary.noSources')}
          description={translate('vocabulary.noSourcesBody')}
          action={
            <Button asChild>
              <Link href="/vocabulary">{translate('vocabulary.daily')}</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {groups.map((group) => {
            const Icon = SOURCE_ICONS[group.sourceType] ?? PenLine;
            const labelKey = SOURCE_LABEL_KEYS[group.sourceType] ?? 'vocabulary.sourceManual';
            return (
              <Card key={group.id} className="p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-mist text-navy">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="break-words text-base font-semibold text-navy">
                        {group.title}
                      </h2>
                      <Badge variant="muted">{translate(labelKey)}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatUzDate(group.createdAt)} ·{' '}
                      {translate('vocabulary.totalCount', { count: group.words.length })}
                    </p>
                  </div>
                </div>

                {group.words.length > 0 ? (
                  <ul className="mt-4 flex flex-wrap gap-1.5">
                    {group.words.map((word) => (
                      <li
                        key={word.id}
                        className="rounded-md border border-border bg-white px-2.5 py-1 text-xs text-navy"
                      >
                        <span className="font-medium">{word.word}</span>
                        <span className="text-muted-foreground"> — {word.translation_uz}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 text-xs text-muted-foreground">
                    {translate('vocabulary.sourceEmpty')}
                  </p>
                )}

                {isSafeHttpUrl(group.url) ? (
                  <a
                    href={group.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-academic hover:underline"
                  >
                    {translate('vocabulary.openSource')}
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
