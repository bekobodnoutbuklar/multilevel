'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function startListeningAttemptAction(materialId: string): Promise<void> {
  await requireStudent();
  if (!z.string().uuid().safeParse(materialId).success) {
    redirect('/listening');
  }

  const supabase = await createServerSupabaseClient();
  const { data: material } = await supabase
    .from('listening_materials')
    .select('id, status')
    .eq('id', materialId)
    .eq('status', 'published')
    .maybeSingle();

  if (!material) {
    redirect('/listening?error=not_found');
  }

  const { data, error } = await supabase.rpc('start_practice_attempt', {
    p_skill: 'listening',
    p_content_type: 'listening_material',
    p_content_id: materialId,
  });

  if (error || typeof data !== 'string') {
    redirect(`/listening/${materialId}?error=start`);
  }

  revalidatePath(`/listening/${materialId}`);
  revalidatePath('/listening');
  redirect(`/listening/${materialId}/attempt`);
}
