import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, Clock, RotateCcw } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { startListeningAttemptAction } from '@/features/listening/actions';
import {
  getListeningMaterial,
  getListeningPracticeState,
} from '@/features/listening/data';
import { PracticeReviewList } from '@/features/practice/components/practice-review-list';
import {
  listPracticeAttempts,
  loadPracticeAttempt,
  loadPracticeReview,
} from '@/features/practice/data';
import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatUzDateTime } from '@/lib/utils/date';

export const metadata: Metadata = {
  title: 'Tinglash natijasi',
};

export default async function ListeningResultPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ attempt?: string }>;
}) {
  const session = await requireStudent();
  const { id } = await params;
  const { attempt: attemptParam } = await searchParams;
  const supabase = await createServerSupabaseClient();

  const material = await getListeningMaterial(supabase, id);
  if (!material) notFound();

  let attemptId = attemptParam ?? null;
  if (!attemptId) {
    const attempts = await listPracticeAttempts(
      supabase,
      session.userId,
      'listening_material',
      material.id,
      1,
    );
    attemptId = attempts[0]?.id ?? null;
  }

  if (!attemptId) redirect(`/listening/${material.id}`);

  const attempt = await loadPracticeAttempt(supabase, attemptId);
  if (!attempt || attempt.content_id !== material.id) {
    redirect(`/listening/${material.id}`);
  }
  if (attempt.status !== 'submitted') {
    redirect(`/listening/${material.id}/attempt`);
  }

  const [review, practice] = await Promise.all([
    loadPracticeReview(supabase, attempt.id),
    getListeningPracticeState(supabase, session.userId, material.id),
  ]);

  const timezone = session.profile.timezone;
  const percentage =
    attempt.percentage === null ? null : Math.round(Number(attempt.percentage));
  const correctCount = review?.items.filter((item) => item.is_correct).length ?? 0;
  const totalCount = review?.items.length ?? 0;

  return (
    <div className="space-y-6">
      <Link
        href={`/listening/${material.id}`}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-navy"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Material sahifasiga qaytish
      </Link>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="blue">{material.cefr_level}</Badge>
          <Badge variant="success">Topshirilgan</Badge>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-navy">{material.title}</h1>
        <p className="text-sm text-muted-foreground">
          {attempt.submitted_at
            ? formatUzDateTime(attempt.submitted_at, timezone)
            : 'Yaqinda topshirilgan'}
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="metric-label">Natija</p>
          <p className="mt-2 text-3xl font-semibold text-navy">
            {percentage === null ? '—' : `${percentage}%`}
          </p>
          <Progress value={percentage ?? 0} className="mt-3" />
        </Card>
        <Card className="p-5">
          <p className="metric-label">Ball</p>
          <p className="mt-2 text-3xl font-semibold text-navy">
            {Number(attempt.score)} / {Number(attempt.max_score)}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">Serverda hisoblangan</p>
        </Card>
        <Card className="p-5">
          <p className="metric-label">To‘g‘ri javoblar</p>
          <p className="mt-2 text-3xl font-semibold text-navy">
            {correctCount} / {totalCount}
          </p>
          <p className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="size-3.5" aria-hidden="true" />
            {Math.max(1, Math.round((attempt.duration_seconds || 0) / 60))} daqiqa
          </p>
        </Card>
      </div>

      {!review ? (
        <p className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger">
          Natija tafsilotlarini yuklab bo‘lmadi. Sahifani yangilang.
        </p>
      ) : (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Savollar tahlili
          </h2>
          <PracticeReviewList items={review.items} />
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {practice.activeAttempt ? (
          <Button asChild>
            <Link href={`/listening/${material.id}/attempt`}>
              <RotateCcw className="size-4" aria-hidden="true" />
              Davom ettirish
            </Link>
          </Button>
        ) : (
          <form action={startListeningAttemptAction.bind(null, material.id)}>
            <Button type="submit" variant="outline">
              <RotateCcw className="size-4" aria-hidden="true" />
              Qayta urinish
            </Button>
          </form>
        )}
        <Button asChild variant="ghost">
          <Link href="/listening">Boshqa materiallar</Link>
        </Button>
      </div>
    </div>
  );
}
