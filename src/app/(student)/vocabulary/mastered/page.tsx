import type { Metadata } from 'next';

import { WordListScreen } from '@/features/vocabulary/components/word-list-screen';
import { translate } from '@/lib/i18n';

export const metadata: Metadata = {
  title: translate('vocabulary.mastered'),
};

export default async function VocabularyMasteredPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <WordListScreen
      title={translate('vocabulary.mastered')}
      eyebrow={translate('vocabulary.eyebrow')}
      description={translate('vocabulary.masteredSubtitle')}
      baseStatus="mastered"
      activePath="/vocabulary/mastered"
      searchParams={params}
    />
  );
}
