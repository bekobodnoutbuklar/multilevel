import type { Metadata } from 'next';
import Link from 'next/link';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  PlayCircle,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { startReadingAttemptAction } from '@/features/reading/actions';
import { listReadingPassages } from '@/features/reading/data';
import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { CefrLevel } from '@/types/domain';

export const metadata: Metadata = {
  title: 'O‘qish',
};

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

function isLevel(value: string | undefined): value is CefrLevel {
  return Boolean(value && LEVELS.includes(value as CefrLevel));
}

export default async function ReadingPage({
  searchParams,
}: {
  searchParams: Promise<{ level?: string; error?: string }>;
}) {
  const session = await requireStudent();
  const { level: levelParam, error } = await searchParams;
  const level = isLevel(levelParam) ? levelParam : null;
  const supabase = await createServerSupabaseClient();
  const cards = await listReadingPassages(supabase, session.userId, level);

  const attempted = cards.filter((card) => card.attemptsCount > 0);
  const bestScores = cards
    .map((card) => card.bestPercentage)
    .filter((value): value is number => value !== null);
  const averageBest =
    bestScores.length === 0
      ? null
      : Math.round(bestScores.reduce((sum, value) => sum + value, 0) / bestScores.length);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="O‘qish amaliyoti"
        title="O‘qish"
        description="Tanlangan matnlar va savollar. Har bir mashq serverda baholanadi, javob kalitlari topshirishdan oldin yuborilmaydi."
      />

      {error === 'not_found' ? (
        <p className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger">
          Matn topilmadi yoki e’lon qilinmagan.
        </p>
      ) : null}
      {error === 'start' ? (
        <p className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger">
          Mashqni boshlab bo‘lmadi. Qayta urinib ko‘ring.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Mavjud matnlar"
          value={`${cards.length} ta`}
          icon={BookOpen}
          tone="blue"
        />
        <StatCard
          label="Boshlangan matnlar"
          value={`${attempted.length} ta`}
          hint="Kamida bir marta topshirilgan"
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label="Eng yaxshi o‘rtacha"
          value={averageBest === null ? '—' : `${averageBest}%`}
          hint="Har bir matn bo‘yicha eng yaxshi natija"
          icon={TrendingUp}
          tone="gold"
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-medium text-muted-foreground">Daraja:</span>
        <Link
          href="/reading"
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
            href={`/reading?level=${item}`}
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
          icon={BookOpen}
          title="Bu daraja uchun matnlar hali yo‘q"
          description="Administrator kontent qo‘shgach, bu yerda paydo bo‘ladi. Boshqa darajani tanlab ko‘ring."
          action={
            level ? (
              <Button asChild variant="outline">
                <Link href="/reading">Barcha matnlarni ko‘rish</Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {cards.map(({ passage, attemptsCount, bestPercentage, activeAttemptId }) => (
            <Card key={passage.id} className="flex h-full flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="blue">{passage.cefr_level}</Badge>
                  <Badge variant="muted">{passage.topic}</Badge>
                </div>
                {bestPercentage !== null ? (
                  <Badge variant="success">Eng yaxshi: {Math.round(bestPercentage)}%</Badge>
                ) : attemptsCount > 0 ? (
                  <Badge variant="outline">{attemptsCount} urinish</Badge>
                ) : null}
              </div>

              <h2 className="mt-3 text-base font-semibold leading-6 text-navy">
                <Link href={`/reading/${passage.id}`} className="hover:text-academic">
                  {passage.title}
                </Link>
              </h2>
              {passage.excerpt ? (
                <p className="mt-1.5 line-clamp-3 text-sm leading-6 text-muted-foreground">
                  {passage.excerpt}
                </p>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <FileText className="size-3.5" aria-hidden="true" />
                  {passage.word_count} so‘z
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3.5" aria-hidden="true" />
                  {passage.estimated_minutes} daqiqa
                </span>
              </div>

              <div className="mt-auto flex items-center gap-2 pt-4">
                <form action={startReadingAttemptAction.bind(null, passage.id)} className="flex-1">
                  <Button type="submit" className="w-full">
                    <PlayCircle className="size-4" aria-hidden="true" />
                    {activeAttemptId ? 'Davom ettirish' : 'Mashqni boshlash'}
                  </Button>
                </form>
                <Button asChild variant="outline">
                  <Link href={`/reading/${passage.id}`}>Batafsil</Link>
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
          <p className="text-sm font-semibold text-navy">Qanday ishlaydi?</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            O‘qish mashqlari oldindan tayyorlangan matn va savollardan iborat. Har bir
            topshirilgan urinish o‘qish ko‘nikmasi natijasiga qo‘shiladi va reja keyingi
            kuni shu natijaga moslashadi.
          </p>
        </div>
      </Card>
    </div>
  );
}
