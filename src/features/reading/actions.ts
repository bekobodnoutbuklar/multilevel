'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function startReadingAttemptAction(passageId: string): Promise<void> {
  const session = await requireStudent();
  if (!z.string().uuid().safeParse(passageId).success) {
    redirect('/reading');
  }

  const supabase = await createServerSupabaseClient();
  const { data: passage } = await supabase
    .from('reading_passages')
    .select('id, status')
    .eq('id', passageId)
    .eq('status', 'published')
    .maybeSingle();

  if (!passage) {
    redirect('/reading?error=not_found');
  }

  const { data, error } = await supabase.rpc('start_practice_attempt', {
    p_skill: 'reading',
    p_content_type: 'reading_passage',
    p_content_id: passageId,
  });

  if (error || typeof data !== 'string') {
    redirect(`/reading/${passageId}?error=start`);
  }

  revalidatePath(`/reading/${passageId}`);
  revalidatePath('/reading');
  redirect(`/reading/${passageId}/attempt`);
}
