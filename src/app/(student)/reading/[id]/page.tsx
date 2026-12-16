import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  History,
  PlayCircle,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { startReadingAttemptAction } from '@/features/reading/actions';
import {
  getReadingPassage,
  getReadingPracticeState,
  getReadingQuestions,
} from '@/features/reading/data';
import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatUzDateTime } from '@/lib/utils/date';

export const metadata: Metadata = {
  title: 'O‘qish matni',
};

export default async function ReadingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await requireStudent();
  const { id } = await params;
  const { error } = await searchParams;
  const supabase = await createServerSupabaseClient();

  const passage = await getReadingPassage(supabase, id);
  if (!passage) notFound();

  const [questions, practice] = await Promise.all([
    getReadingQuestions(supabase, passage.id),
    getReadingPracticeState(supabase, session.userId, passage.id),
  ]);
  const timezone = session.profile.timezone;
  const totalPoints = questions.reduce((sum, question) => sum + question.points, 0);

  return (
    <div className="space-y-6">
      <Link
        href="/reading"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-navy"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        O‘qish ro‘yxatiga qaytish
      </Link>

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="blue">{passage.cefr_level}</Badge>
          <Badge variant="muted">{passage.topic}</Badge>
          {passage.is_diagnostic ? <Badge variant="gold">Diagnostik matn</Badge> : null}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-navy sm:text-[1.75rem]">
          {passage.title}
        </h1>
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <FileText className="size-3.5" aria-hidden="true" />
            {passage.word_count} so‘z
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden="true" />
            {passage.estimated_minutes} daqiqa
          </span>
          <span className="inline-flex items-center gap-1">
            <BookOpen className="size-3.5" aria-hidden="true" />
            {questions.length} savol · {totalPoints} ball
          </span>
        </div>
      </header>

      {error === 'start' ? (
        <p className="rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger">
          Mashqni boshlab bo‘lmadi. Qayta urinib ko‘ring.
        </p>
      ) : null}

      {questions.length === 0 ? (
        <p className="rounded-md border border-gold-200 bg-gold-50 px-3 py-2 text-sm text-gold-700">
          Bu matnga hali savollar qo‘shilmagan. Mashqni boshlashdan oldin administrator
          savollarni qo‘shishi kerak.
        </p>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {practice.activeAttempt ? (
            <Button asChild>
              <Link href={`/reading/${passage.id}/attempt`}>
                <PlayCircle className="size-4" aria-hidden="true" />
                Davom ettirish
              </Link>
            </Button>
          ) : (
            <form action={startReadingAttemptAction.bind(null, passage.id)}>
              <Button type="submit">
                <PlayCircle className="size-4" aria-hidden="true" />
                Mashqni boshlash
              </Button>
            </form>
          )}
          <p className="text-xs text-muted-foreground">
            Urinish faqat siz topshirganingizdan keyin baholanadi.
          </p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Card className="p-5 sm:p-6">
          <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Matn
          </h2>
          <div className="mt-4 whitespace-pre-line text-[15px] leading-7 text-navy/90">
            {passage.body}
          </div>
        </Card>

        <aside className="space-y-4">
          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-navy">
              <History className="size-4 text-academic" aria-hidden="true" />
              Oldingi urinishlar
            </h2>
            {practice.attempts.length === 0 ? (
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                Hali topshirilgan urinish yo‘q.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {practice.attempts.map((attempt) => (
                  <li key={attempt.id}>
                    <Link
                      href={`/reading/${passage.id}/result?attempt=${attempt.id}`}
                      className="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2 text-xs transition-colors hover:border-academic/40 hover:bg-mist/50"
                    >
                      <span>
                        <span className="block font-medium text-navy">
                          {attempt.percentage === null
                            ? 'Baholanmagan'
                            : `${Math.round(Number(attempt.percentage))}%`}
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          {formatUzDateTime(attempt.submitted_at ?? attempt.started_at, timezone)}
                        </span>
                      </span>
                      <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-4">
            <p className="text-sm font-semibold text-navy">Eslatma</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Savollar oldindan tayyorlangan. Javoblar serverda tekshiriladi va to‘g‘ri
              javoblar faqat topshirgandan keyin ko‘rsatiladi.
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
}
