import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, Clock, FileText } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { PracticeRunner } from '@/features/practice/components/practice-runner';
import {
  getReadingPassage,
  getReadingPracticeState,
  getReadingQuestions,
} from '@/features/reading/data';
import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'O‘qish mashqi',
};

export default async function ReadingAttemptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireStudent();
  const { id } = await params;
  const supabase = await createServerSupabaseClient();

  const passage = await getReadingPassage(supabase, id);
  if (!passage) notFound();

  const [questions, practice] = await Promise.all([
    getReadingQuestions(supabase, passage.id),
    getReadingPracticeState(supabase, session.userId, passage.id),
  ]);

  if (!practice.activeAttempt) {
    redirect(`/reading/${passage.id}`);
  }
  if (questions.length === 0) {
    redirect(`/reading/${passage.id}`);
  }

  return (
    <div className="space-y-5">
      <Link
        href={`/reading/${passage.id}`}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-navy"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Matn sahifasiga qaytish
      </Link>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="blue">{passage.cefr_level}</Badge>
          <Badge variant="muted">{passage.topic}</Badge>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-navy">{passage.title}</h1>
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <FileText className="size-3.5" aria-hidden="true" />
            {passage.word_count} so‘z
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden="true" />
            {passage.estimated_minutes} daqiqa
          </span>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <Card className="p-5 sm:p-6 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
          <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Matn
          </h2>
          <div className="mt-3 whitespace-pre-line text-[15px] leading-7 text-navy/90">
            {passage.body}
          </div>
        </Card>

        <PracticeRunner
          attemptId={practice.activeAttempt.id}
          questions={questions}
          resultHref={`/reading/${passage.id}/result`}
          skillLabel="O‘qish"
        />
      </div>
    </div>
  );
}
