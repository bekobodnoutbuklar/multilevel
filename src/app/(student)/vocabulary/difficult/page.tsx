import type { Metadata } from 'next';

import { WordListScreen } from '@/features/vocabulary/components/word-list-screen';
import { translate } from '@/lib/i18n';

export const metadata: Metadata = {
  title: translate('vocabulary.difficult'),
};

export default async function VocabularyDifficultPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <WordListScreen
      title={translate('vocabulary.difficult')}
      eyebrow={translate('vocabulary.eyebrow')}
      description={translate('vocabulary.difficultSubtitle')}
      baseStatus="difficult"
      activePath="/vocabulary/difficult"
      searchParams={params}
    />
  );
}
