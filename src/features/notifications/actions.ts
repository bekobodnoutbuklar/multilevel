'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export interface NotificationActionResult {
  ok: boolean;
  error?: 'invalid' | 'failed';
}

const notificationIdSchema = z.string().uuid();

function revalidateNotificationPaths(): void {
  // The student layout renders the unread counter in the header, so the whole
  // dashboard segment is refreshed alongside the notifications page.
  revalidatePath('/notifications');
  revalidatePath('/dashboard');
}

/**
 * Marks one of the caller's own notifications as read. Notification rows stay
 * owner-scoped through RLS; re-reading a notification is a harmless no-op.
 */
export async function markNotificationReadAction(
  notificationId: string,
): Promise<NotificationActionResult> {
  const session = await requireStudent();
  if (!notificationIdSchema.safeParse(notificationId).success) {
    return { ok: false, error: 'invalid' };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .eq('user_id', session.userId)
    .is('read_at', null);

  if (error) return { ok: false, error: 'failed' };
  revalidateNotificationPaths();
  return { ok: true };
}

/** Marks every unread notification of the caller as read. */
export async function markAllNotificationsReadAction(): Promise<NotificationActionResult> {
  const session = await requireStudent();
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', session.userId)
    .is('read_at', null);

  if (error) return { ok: false, error: 'failed' };
  revalidateNotificationPaths();
  return { ok: true };
}
