'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { requireStudent } from '@/lib/auth/session';
import { hasServiceRole } from '@/lib/config/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { ALLOWED_RECORDING_MIME_TYPES, MAX_RECORDING_BYTES } from '@/features/speaking/shared';

/**
 * Speaking practice server actions.
 *
 * The browser records audio locally and uploads the bytes straight to the
 * private `recordings` bucket under `<uid>/speaking/<promptId>/...`. A row in
 * `speaking_recordings` is only created by this action after:
 *   1. the prompt is a published, non-diagnostic practice prompt;
 *   2. the storage path sits inside the caller's own folder for that prompt;
 *   3. the uploaded object is confirmed to exist via a signed URL;
 *   4. size and duration are within the prompt/bucket limits.
 *
 * `speaking_recordings` is read-only for students at the database level (0013),
 * so the verified insert uses the service-role client. Feedback is manual and
 * never generated here.
 */

export type SpeakingActionError =
  | 'invalid'
  | 'config'
  | 'not_found'
  | 'upload_failed'
  | 'failed';

export interface RegisterSpeakingRecordingInput {
  promptId: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number;
}

export interface RegisterSpeakingRecordingResult {
  ok: boolean;
  error?: SpeakingActionError;
  recordingId?: string;
}

interface PracticePromptRow {
  id: string;
  speaking_seconds: number;
  status: string;
  is_diagnostic: boolean;
}

const RECORDINGS_BUCKET = 'recordings';
const EXTRA_SECONDS_ALLOWED = 5;

const registerSchema = z.object({
  promptId: z.string().uuid(),
  storagePath: z.string().trim().min(10).max(300),
  mimeType: z.enum(ALLOWED_RECORDING_MIME_TYPES),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(MAX_RECORDING_BYTES),
  durationSeconds: z.number().int().min(1).max(1800),
});

function revalidateSpeakingPaths(promptId: string): void {
  const paths = ['/speaking', `/speaking/${promptId}`, '/dashboard', '/plan', '/results', '/analytics'];
  for (const path of paths) revalidatePath(path);
}

/**
 * Registers a practice speaking recording after its audio object has been
 * uploaded to the caller's private folder in the `recordings` bucket.
 */
export async function registerSpeakingRecordingAction(
  input: RegisterSpeakingRecordingInput,
): Promise<RegisterSpeakingRecordingResult> {
  const session = await requireStudent();
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  if (!hasServiceRole()) return { ok: false, error: 'config' };

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: 'config' };
  }

  const { promptId, storagePath, mimeType, sizeBytes, durationSeconds } = parsed.data;

  const { data: promptData, error: promptError } = await admin
    .from('speaking_prompts')
    .select('id, speaking_seconds, status, is_diagnostic')
    .eq('id', promptId)
    .eq('status', 'published')
    .eq('is_diagnostic', false)
    .maybeSingle();
  if (promptError) return { ok: false, error: 'failed' };
  if (!promptData) return { ok: false, error: 'not_found' };
  const prompt = promptData as unknown as PracticePromptRow;

  // Duration must fit the prompt's speaking window (with a small grace period
  // for the recorder stopping just after the timer reaches zero).
  const maxDuration = Math.max(1, Number(prompt.speaking_seconds) || 0) + EXTRA_SECONDS_ALLOWED;
  if (durationSeconds > maxDuration) return { ok: false, error: 'invalid' };

  // The object must live in the caller's own folder for this prompt and use a
  // plain file name (no traversal, no nested folders).
  const prefix = `${session.userId}/speaking/${promptId}/`;
  if (!storagePath.startsWith(prefix)) return { ok: false, error: 'invalid' };
  const fileName = storagePath.slice(prefix.length);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(fileName) || fileName.includes('..')) {
    return { ok: false, error: 'invalid' };
  }
  if (storagePath.includes('\\')) return { ok: false, error: 'invalid' };

  // Confirm the uploaded object actually exists and is readable by its owner
  // (storage RLS only allows reading objects under the caller's own uid).
  const userClient = await createServerSupabaseClient();
  const { error: storageError } = await userClient.storage
    .from(RECORDINGS_BUCKET)
    .createSignedUrl(storagePath, 60);
  if (storageError) return { ok: false, error: 'upload_failed' };

  // Prefer the object's real size from storage metadata when available rather
  // than trusting the client-reported number.
  let verifiedSizeBytes = sizeBytes;
  try {
    const { data: listed } = await admin.storage
      .from(RECORDINGS_BUCKET)
      .list(`${session.userId}/speaking/${promptId}`, { limit: 20, search: fileName });
    const objects = (listed ?? []) as unknown as Array<{
      name?: string;
      metadata?: { size?: number } | null;
    }>;
    const match = objects.find((object) => object.name === fileName);
    const actualSize = Number(match?.metadata?.size);
    if (Number.isFinite(actualSize) && actualSize > 0) {
      if (actualSize > MAX_RECORDING_BYTES) return { ok: false, error: 'invalid' };
      verifiedSizeBytes = Math.round(actualSize);
    }
  } catch {
    // Metadata lookup is best-effort; the signed URL check above already
    // proved the object exists under the caller's own folder.
  }

  const { data: inserted, error: insertError } = await admin
    .from('speaking_recordings')
    .insert({
      user_id: session.userId,
      prompt_id: promptId,
      diagnostic_attempt_id: null,
      storage_path: storagePath,
      mime_type: mimeType,
      size_bytes: verifiedSizeBytes,
      duration_seconds: durationSeconds,
      status: 'submitted',
      submitted_at: new Date().toISOString(),
    })
    .select('id')
    .maybeSingle();

  if (insertError || !inserted) {
    // Avoid leaving an orphaned audio object without a submission row.
    try {
      await admin.storage.from(RECORDINGS_BUCKET).remove([storagePath]);
    } catch {
      // Best-effort cleanup only.
    }
    return { ok: false, error: 'failed' };
  }

  revalidateSpeakingPaths(promptId);
  return { ok: true, recordingId: (inserted as { id: string }).id };
}
