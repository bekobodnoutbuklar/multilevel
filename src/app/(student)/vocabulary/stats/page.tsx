import type { Metadata } from 'next';
import {
  BookMarked,
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderOpen,
  Gauge,
  Languages,
  Pause,
  Repeat,
  RotateCcw,
  Target,
  TrendingDown,
  Trophy,
  XCircle,
} from 'lucide-react';

import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { VocabularyNav } from '@/features/vocabulary/components/vocabulary-nav';
import { loadVocabularyStats } from '@/features/vocabulary/data';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: translate('vocabulary.stats'),
};

export default async function VocabularyStatsPage() {
  const session = await requireStudent();
  const supabase = await createServerSupabaseClient();
  const stats = await loadVocabularyStats(supabase, session.userId);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={translate('vocabulary.eyebrow')}
        title={translate('vocabulary.stats')}
        description={translate('vocabulary.statsSubtitle')}
      />
      <VocabularyNav active="/vocabulary/stats" />

      <section className="space-y-3" aria-labelledby="vocab-stats-volume">
        <h2
          id="vocab-stats-volume"
          className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
        >
          {translate('vocabulary.statsVolume')}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label={translate('vocabulary.totalWords')}
            value={String(stats.totalCards)}
            hint={translate('vocabulary.wordsSubtitle')}
            icon={Languages}
            tone="blue"
          />
          <StatCard
            label={translate('vocabulary.learning')}
            value={String(stats.learning)}
            icon={RotateCcw}
            tone="blue"
          />
          <StatCard
            label={translate('vocabulary.reviewing')}
            value={String(stats.review)}
            icon={Repeat}
            tone="gold"
          />
          <StatCard
            label={translate('vocabulary.masteredCount')}
            value={String(stats.mastered)}
            icon={Trophy}
            tone="success"
          />
          <StatCard
            label={translate('vocabulary.suspendedLabel')}
            value={String(stats.suspended)}
            icon={Pause}
          />
          <StatCard
            label={translate('vocabulary.dueCount')}
            value={String(stats.dueNow)}
            icon={Clock}
            tone="gold"
          />
          <StatCard
            label={translate('vocabulary.avgEase')}
            value={stats.averageEase.toFixed(2)}
            icon={Gauge}
          />
          <StatCard
            label={translate('vocabulary.avgInterval')}
            value={translate('vocabulary.daysValue', { value: stats.averageInterval })}
            icon={CalendarClock}
          />
        </div>
      </section>

      <section className="space-y-3" aria-labelledby="vocab-stats-quality">
        <h2
          id="vocab-stats-quality"
          className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
        >
          {translate('vocabulary.statsQuality')}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label={translate('vocabulary.retention')}
            value={`${stats.retention}%`}
            hint={translate('vocabulary.statsSubtitle')}
            icon={Target}
            tone="success"
          />
          <StatCard
            label={translate('vocabulary.totalReviews')}
            value={String(stats.totalReviews)}
            icon={Repeat}
            tone="blue"
          />
          <StatCard
            label={translate('vocabulary.correctAnswers')}
            value={String(stats.correct)}
            icon={CheckCircle2}
            tone="success"
          />
          <StatCard
            label={translate('vocabulary.incorrectAnswers')}
            value={String(stats.incorrect)}
            icon={XCircle}
          />
          <StatCard
            label={translate('vocabulary.lapsesLabel')}
            value={String(stats.lapses)}
            icon={TrendingDown}
            tone="gold"
          />
        </div>
      </section>

      <section className="space-y-3" aria-labelledby="vocab-stats-library">
        <h2
          id="vocab-stats-library"
          className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
        >
          {translate('vocabulary.sourceLibrary')}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label={translate('vocabulary.librarySize')}
            value={String(stats.libraryTotal)}
            icon={BookMarked}
            tone="blue"
          />
          <StatCard
            label={translate('vocabulary.mySources')}
            value={String(stats.sourcesCount)}
            icon={FolderOpen}
            tone="gold"
          />
        </div>
      </section>
    </div>
  );
}
