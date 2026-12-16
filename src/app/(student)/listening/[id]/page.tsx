import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Headphones,
  History,
  PlayCircle,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ListeningPlayer } from '@/features/listening/components/listening-player';
import { startListeningAttemptAction } from '@/features/listening/actions';
import {
  getListeningMaterial,
  getListeningPracticeState,
  getListeningQuestions,
} from '@/features/listening/data';
import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatDuration, formatUzDateTime } from '@/lib/utils/date';

export const metadata: Metadata = {
  title: 'Tinglash materiali',
};

export default async function ListeningDetailPage({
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

  const material = await getListeningMaterial(supabase, id);
  if (!material) notFound();

  const [questions, practice] = await Promise.all([
    getListeningQuestions(supabase, material.id),
    getListeningPracticeState(supabase, session.userId, material.id),
  ]);
  const timezone = session.profile.timezone;
  const totalPoints = questions.reduce((sum, question) => sum + question.points, 0);

  return (
    <div className="space-y-6">
      <Link
        href="/listening"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-navy"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Tinglash ro‘yxatiga qaytish
      </Link>

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="blue">{material.cefr_level}</Badge>
          <Badge variant="muted">{material.topic}</Badge>
          <Badge variant="outline">
            <Clock className="size-3" aria-hidden="true" />
            {formatDuration(material.duration_seconds)}
          </Badge>
          {material.is_diagnostic ? <Badge variant="gold">Diagnostik material</Badge> : null}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-navy sm:text-[1.75rem]">
          {material.title}
        </h1>
        {material.description ? (
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            {material.description}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Headphones className="size-3.5" aria-hidden="true" />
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
          Bu materialga hali savollar qo‘shilmagan. Mashqni boshlashdan oldin
          administrator savollarni qo‘shishi kerak.
        </p>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {practice.activeAttempt ? (
            <Button asChild>
              <Link href={`/listening/${material.id}/attempt`}>
                <PlayCircle className="size-4" aria-hidden="true" />
                Davom ettirish
              </Link>
            </Button>
          ) : (
            <form action={startListeningAttemptAction.bind(null, material.id)}>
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
        <ListeningPlayer
          audioUrl={material.audio_url}
          transcript={material.transcript}
          allowTranscript={material.allow_transcript}
          durationSeconds={material.duration_seconds}
        />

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
                      href={`/listening/${material.id}/result?attempt=${attempt.id}`}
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
              Savollar serverda tekshiriladi. To‘g‘ri javoblar faqat topshirgandan
              keyin ko‘rsatiladi.
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
}
