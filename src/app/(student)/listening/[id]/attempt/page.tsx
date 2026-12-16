import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, Clock, Headphones } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { ListeningPlayer } from '@/features/listening/components/listening-player';
import {
  getListeningMaterial,
  getListeningPracticeState,
  getListeningQuestions,
} from '@/features/listening/data';
import { PracticeRunner } from '@/features/practice/components/practice-runner';
import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatDuration } from '@/lib/utils/date';

export const metadata: Metadata = {
  title: 'Tinglash mashqi',
};

export default async function ListeningAttemptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireStudent();
  const { id } = await params;
  const supabase = await createServerSupabaseClient();

  const material = await getListeningMaterial(supabase, id);
  if (!material) notFound();

  const [questions, practice] = await Promise.all([
    getListeningQuestions(supabase, material.id),
    getListeningPracticeState(supabase, session.userId, material.id),
  ]);

  if (!practice.activeAttempt) {
    redirect(`/listening/${material.id}`);
  }
  if (questions.length === 0) {
    redirect(`/listening/${material.id}`);
  }

  return (
    <div className="space-y-5">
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
          <Badge variant="muted">{material.topic}</Badge>
          <Badge variant="outline">
            <Clock className="size-3" aria-hidden="true" />
            {formatDuration(material.duration_seconds)}
          </Badge>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-navy">{material.title}</h1>
        <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Headphones className="size-3.5" aria-hidden="true" />
          Tinglang, keyin savollarga javob bering.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <div className="lg:sticky lg:top-20">
          <ListeningPlayer
            audioUrl={material.audio_url}
            transcript={material.transcript}
            allowTranscript={material.allow_transcript}
            durationSeconds={material.duration_seconds}
          />
        </div>

        <PracticeRunner
          attemptId={practice.activeAttempt.id}
          questions={questions}
          resultHref={`/listening/${material.id}/result`}
          skillLabel="Tinglash"
        />
      </div>
    </div>
  );
}
