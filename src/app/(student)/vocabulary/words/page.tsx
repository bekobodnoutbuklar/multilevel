import type { Metadata } from 'next';

import { WordListScreen } from '@/features/vocabulary/components/word-list-screen';
import { translate } from '@/lib/i18n';

export const metadata: Metadata = {
  title: translate('vocabulary.allWords'),
};

export default async function VocabularyWordsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <WordListScreen
      title={translate('vocabulary.allWords')}
      eyebrow={translate('vocabulary.eyebrow')}
      description={translate('vocabulary.wordsSubtitle')}
      baseStatus="all"
      activePath="/vocabulary/words"
      filterable
      searchParams={params}
    />
  );
}
