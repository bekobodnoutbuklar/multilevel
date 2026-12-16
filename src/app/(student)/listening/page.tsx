import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  FileText,
  Headphones,
  PlayCircle,
  Sparkles,
  TrendingUp,
  Volume2,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { startListeningAttemptAction } from '@/features/listening/actions';
import { listListeningMaterials } from '@/features/listening/data';
import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatDuration } from '@/lib/utils/date';
import type { CefrLevel } from '@/types/domain';

export const metadata: Metadata = {
  title: 'Tinglash',
};

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

function isLevel(value: string | undefined): value is CefrLevel {
  return Boolean(value && LEVELS.includes(value as CefrLevel));
}

export default async function ListeningPage({
  searchParams,
}: {
  searchParams: Promise<{ level?: string; error?: string }>;
}) {
  const session = await requireStudent();
  const { level: levelParam, error } = await searchParams;
  const level = isLevel(levelParam) ? levelParam : null;
  const supabase = await createServerSupabaseClient();
  const cards = await listListeningMaterials(supabase, session.userId, level);

  const attempted = cards.filter((card) => card.attemptsCount > 0);
  const bestScores = cards
    .map((card) => card.bestPercentage)
    .filter((value): value is number => value !== null);
  const averageBest =
    bestScores.length === 0
      ? null
      : Math.round(bestScores.reduce((sum, value) => sum + value, 0) / bestScores.length);
  const withAudio = cards.filter((card) => Boolean(card.material.audio_url)).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Tinglash amaliyoti"
        title="Tinglash"
        description="Audio materiallar yoki transkript rejimidagi mashqlar. Savollar serverda baholanadi."
      />

      {error === 'not_found' ? (
        <p className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger">
          Material topilmadi yoki e’lon qilinmagan.
        </p>
      ) : null}
      {error === 'start' ? (
        <p className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger">
          Mashqni boshlab bo‘lmadi. Qayta urinib ko‘ring.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Mavjud materiallar"
          value={`${cards.length} ta`}
          icon={Headphones}
          tone="blue"
        />
        <StatCard
          label="Audio bilan"
          value={`${withAudio} ta`}
          hint={cards.length === withAudio ? 'Barchasida audio bor' : 'Qolganlari transkript rejimida'}
          icon={Volume2}
          tone="gold"
        />
        <StatCard
          label="Eng yaxshi o‘rtacha"
          value={averageBest === null ? '—' : `${averageBest}%`}
          hint={`${attempted.length} ta material topshirilgan`}
          icon={TrendingUp}
          tone="success"
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-medium text-muted-foreground">Daraja:</span>
        <Link
          href="/listening"
          className={
            level === null
              ? 'rounded-full bg-navy px-3 py-1 text-xs font-medium text-white'
              : 'rounded-full border border-border bg-white px-3 py-1 text-xs text-navy hover:bg-mist'
          }
        >
          Barchasi
        </Link>
        {LEVELS.map((item) => (
          <Link
            key={item}
            href={`/listening?level=${item}`}
            className={
              level === item
                ? 'rounded-full bg-navy px-3 py-1 text-xs font-medium text-white'
                : 'rounded-full border border-border bg-white px-3 py-1 text-xs text-navy hover:bg-mist'
            }
          >
            {item}
          </Link>
        ))}
      </div>

      {cards.length === 0 ? (
        <EmptyState
          icon={Headphones}
          title="Bu daraja uchun materiallar hali yo‘q"
          description="Administrator kontent qo‘shgach, bu yerda paydo bo‘ladi. Boshqa darajani tanlab ko‘ring."
          action={
            level ? (
              <Button asChild variant="outline">
                <Link href="/listening">Barcha materiallarni ko‘rish</Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {cards.map(({ material, attemptsCount, bestPercentage, activeAttemptId }) => (
            <Card key={material.id} className="flex h-full flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="blue">{material.cefr_level}</Badge>
                  <Badge variant="muted">{material.topic}</Badge>
                  {material.audio_url ? (
                    <Badge variant="outline">
                      <Volume2 className="size-3" aria-hidden="true" />
                      Audio
                    </Badge>
                  ) : (
                    <Badge variant="gold">Transkript</Badge>
                  )}
                </div>
                {bestPercentage !== null ? (
                  <Badge variant="success">Eng yaxshi: {Math.round(bestPercentage)}%</Badge>
                ) : attemptsCount > 0 ? (
                  <Badge variant="outline">{attemptsCount} urinish</Badge>
                ) : null}
              </div>

              <h2 className="mt-3 text-base font-semibold leading-6 text-navy">
                <Link href={`/listening/${material.id}`} className="hover:text-academic">
                  {material.title}
                </Link>
              </h2>
              {material.description ? (
                <p className="mt-1.5 line-clamp-3 text-sm leading-6 text-muted-foreground">
                  {material.description}
                </p>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3.5" aria-hidden="true" />
                  {formatDuration(material.duration_seconds)}
                </span>
                {material.transcript ? (
                  <span className="inline-flex items-center gap-1">
                    <FileText className="size-3.5" aria-hidden="true" />
                    Transkript {material.allow_transcript ? 'mavjud' : 'yopilgan'}
                  </span>
                ) : null}
              </div>

              <div className="mt-auto flex items-center gap-2 pt-4">
                <form action={startListeningAttemptAction.bind(null, material.id)} className="flex-1">
                  <Button type="submit" className="w-full">
                    <PlayCircle className="size-4" aria-hidden="true" />
                    {activeAttemptId ? 'Davom ettirish' : 'Mashqni boshlash'}
                  </Button>
                </form>
                <Button asChild variant="outline">
                  <Link href={`/listening/${material.id}`}>Batafsil</Link>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card className="flex items-start gap-3 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-gold-50 text-gold-700">
          <Sparkles className="size-4" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-semibold text-navy">Audio haqida</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Ba’zi materiallarda audio fayl hali yuklanmagan bo‘lishi mumkin. Bunday
            holatda mashq transkript rejimida ochiladi va bu holat sahifada aniq
            ko‘rsatiladi. Natijalar tinglash ko‘nikmasi sifatida saqlanadi.
          </p>
        </div>
      </Card>
    </div>
  );
}
