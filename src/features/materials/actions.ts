'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import * as mammoth from 'mammoth';
import { extractText } from 'unpdf';

import {
  DOCUMENT_MIME,
  MATERIALS_BUCKET,
  MAX_DOCUMENT_BYTES,
  MAX_PODCAST_BYTES,
  PODCAST_EXTENSION_MIMES,
  RECORDINGS_BUCKET,
  normalizeMaterialText,
  normalizeMime,
  truncateMaterialText,
  type DocumentKind,
} from '@/features/materials/shared';
import { requireStudent } from '@/lib/auth/session';
import { hasServiceRole } from '@/lib/config/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { countWords } from '@/lib/utils/text';
import type { CefrLevel } from '@/types/domain';

/**
 * Materials server actions: personal articles and podcasts.
 *
 * Uploaded files travel directly from the browser to the private storage
 * buckets under the caller's own folder. These actions verify ownership,
 * extract document text on the server (PDF via unpdf, DOCX via mammoth, TXT
 * decoded as UTF-8), validate sizes and persist rows. Student-owned tables
 * (`uploaded_materials`, `material_notes`, `material_highlights`,
 * `material_completions`) are still written through the service-role client
 * only after explicit ownership checks. No AI, transcription or automatic
 * summarisation is involved anywhere here.
 */

export type MaterialActionError =
  | 'invalid'
  | 'config'
  | 'not_found'
  | 'empty_text'
  | 'parse_failed'
  | 'too_large'
  | 'upload_failed'
  | 'limit'
  | 'failed';

export interface CreateMaterialInput {
  materialType: 'article' | 'podcast';
  inputKind: 'paste' | 'pdf' | 'docx' | 'txt' | 'audio';
  title: string;
  description?: string;
  category?: string;
  difficulty?: number;
  cefrLevel?: CefrLevel;
  sourceUrl?: string;
  /** Pasted article text (inputKind === 'paste'). */
  text?: string;
  /** Optional podcast transcript. */
  transcript?: string;
  /** Storage path of a file uploaded directly by the browser. */
  storagePath?: string;
  sizeBytes?: number;
  fileMime?: string;
  durationSeconds?: number;
}

export interface CreateMaterialResult {
  ok: boolean;
  error?: MaterialActionError;
  materialId?: string;
  wordCount?: number;
}

export interface MaterialMutationResult {
  ok: boolean;
  error?: MaterialActionError;
  noteId?: string;
  highlightId?: string;
}

type AdminClient = ReturnType<typeof createAdminClient>;

const MAX_HIGHLIGHTS_PER_MATERIAL = 300;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAIN_FILE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const createMaterialSchema = z.object({
  materialType: z.enum(['article', 'podcast']),
  inputKind: z.enum(['paste', 'pdf', 'docx', 'txt', 'audio']),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).optional(),
  category: z.string().trim().max(60).optional(),
  difficulty: z.number().int().min(1).max(5).optional(),
  cefrLevel: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']).optional(),
  sourceUrl: z.union([z.string().trim().max(500).url(), z.literal('')]).optional(),
  text: z.string().max(600_000).optional(),
  transcript: z.string().max(400_000).optional(),
  storagePath: z.string().trim().min(5).max(300).optional(),
  sizeBytes: z.number().int().positive().max(MAX_PODCAST_BYTES).optional(),
  fileMime: z.string().trim().max(80).optional(),
  durationSeconds: z.number().int().min(0).max(86_400).optional(),
});

const addNoteSchema = z.object({
  materialId: z.string().uuid(),
  content: z.string().max(10_000),
});

const addHighlightSchema = z.object({
  materialId: z.string().uuid(),
  selectedText: z.string().max(2000),
  note: z.string().max(1000).optional(),
  color: z.enum(['gold', 'blue', 'green']).optional(),
});

const completionSchema = z.object({
  materialId: z.string().uuid(),
  completed: z.boolean(),
  minutesSpent: z.number().int().min(0).max(1440).optional(),
});

const transcriptSchema = z.object({
  materialId: z.string().uuid(),
  transcript: z.string().max(400_000),
});

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function getAdmin(): { admin: AdminClient } | { error: MaterialActionError } {
  if (!hasServiceRole()) return { error: 'config' };
  try {
    return { admin: createAdminClient() };
  } catch {
    return { error: 'config' };
  }
}

function isPlainFileName(fileName: string): boolean {
  return PLAIN_FILE_NAME_PATTERN.test(fileName) && !fileName.includes('..');
}

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0 || dot === fileName.length - 1) return '';
  return fileName.slice(dot + 1).toLowerCase();
}

async function removeObjectQuietly(admin: AdminClient, bucket: string, path: string): Promise<void> {
  try {
    await admin.storage.from(bucket).remove([path]);
  } catch {
    // Best-effort cleanup only; never mask the original failure.
  }
}

function revalidateMaterialPaths(materialId?: string): void {
  const paths = ['/materials', '/materials/upload', '/vocabulary/sources', '/vocabulary'];
  if (materialId) paths.push(`/materials/${materialId}`);
  for (const path of paths) revalidatePath(path);
}

interface MaterialOwnerRow {
  id: string;
  user_id: string;
  material_type: string;
  status: string;
  transcript: string | null;
  file_path: string | null;
}

async function loadOwnedMaterial(
  admin: AdminClient,
  materialId: string,
  userId: string,
): Promise<{ row?: MaterialOwnerRow; error?: MaterialActionError }> {
  const { data, error } = await admin
    .from('uploaded_materials')
    .select('id, user_id, material_type, status, transcript, file_path')
    .eq('id', materialId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) return { error: 'failed' };
  if (!data) return { error: 'not_found' };
  const row = data as unknown as MaterialOwnerRow;
  if (row.status === 'removed') return { error: 'not_found' };
  return { row };
}

// ---------------------------------------------------------------------------
// Create material (article paste / article document / podcast audio)
// ---------------------------------------------------------------------------

export async function createMaterialAction(input: CreateMaterialInput): Promise<CreateMaterialResult> {
  const session = await requireStudent();
  const parsed = createMaterialSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  const adminResult = getAdmin();
  if (!('admin' in adminResult)) return { ok: false, error: adminResult.error };
  const admin = adminResult.admin;

  const data = parsed.data;
  const description = data.description?.trim() ? data.description.trim() : null;
  const category = data.category?.trim() || 'general';
  const difficulty = data.difficulty ?? 3;
  const cefrLevel = data.cefrLevel ?? 'B2';
  const sourceUrl = data.sourceUrl?.trim() ? data.sourceUrl.trim() : null;
  const title = data.title.trim();

  // -------------------------------------------------------------- article
  if (data.materialType === 'article') {
    // Pasted text: no storage object involved.
    if (data.inputKind === 'paste') {
      const text = truncateMaterialText(normalizeMaterialText(data.text ?? ''));
      if (!text) return { ok: false, error: 'empty_text' };
      const wordCount = countWords(text);

      const { data: inserted, error: insertError } = await admin
        .from('uploaded_materials')
        .insert({
          user_id: session.userId,
          title,
          description,
          category,
          difficulty,
          cefr_level: cefrLevel,
          source_url: sourceUrl,
          material_type: 'article',
          input_kind: 'paste',
          extracted_text: text,
          word_count: wordCount,
        })
        .select('id')
        .maybeSingle();

      if (insertError || !inserted) return { ok: false, error: 'failed' };
      revalidateMaterialPaths();
      return {
        ok: true,
        materialId: (inserted as { id: string }).id,
        wordCount,
      };
    }

    if (data.inputKind === 'audio') return { ok: false, error: 'invalid' };
    const kind: DocumentKind = data.inputKind;
    const storagePath = data.storagePath ?? '';
    const prefix = `${session.userId}/documents/`;
    if (!storagePath.startsWith(prefix) || storagePath.includes('\\')) {
      return { ok: false, error: 'invalid' };
    }
    const fileName = storagePath.slice(prefix.length);
    if (!isPlainFileName(fileName)) return { ok: false, error: 'invalid' };
    if (extensionOf(fileName) !== kind) return { ok: false, error: 'invalid' };

    // The path is confirmed to sit in the caller's own folder, so any object
    // left behind by a failed registration can be removed safely.
    const cleanup = { bucket: MATERIALS_BUCKET, path: storagePath };
    const fail = async (error: MaterialActionError): Promise<CreateMaterialResult> => {
      await removeObjectQuietly(admin, cleanup.bucket, cleanup.path);
      return { ok: false, error };
    };

    let extracted = '';
    let byteLength = 0;
    try {
      const { data: blob, error: downloadError } = await admin.storage
        .from(MATERIALS_BUCKET)
        .download(storagePath);
      if (downloadError || !blob) return await fail('upload_failed');
      if (blob.size > MAX_DOCUMENT_BYTES) return await fail('too_large');

      const buffer = Buffer.from(await blob.arrayBuffer());
      byteLength = buffer.byteLength;
      if (byteLength <= 0) return await fail('parse_failed');

      if (kind === 'txt') {
        extracted = buffer.toString('utf8');
      } else if (kind === 'docx') {
        const result = await mammoth.extractRawText({ buffer });
        extracted = result.value ?? '';
      } else {
        const result = await extractText(new Uint8Array(buffer), { mergePages: true });
        extracted = result.text ?? '';
      }
    } catch {
      return await fail('parse_failed');
    }

    const text = truncateMaterialText(normalizeMaterialText(extracted));
    if (!text) return await fail('parse_failed');
    const wordCount = countWords(text);

    const { data: inserted, error: insertError } = await admin
      .from('uploaded_materials')
      .insert({
        user_id: session.userId,
        title,
        description,
        category,
        difficulty,
        cefr_level: cefrLevel,
        source_url: sourceUrl,
        material_type: 'article',
        input_kind: kind,
        file_path: storagePath,
        file_mime: DOCUMENT_MIME[kind],
        file_size: byteLength,
        extracted_text: text,
        word_count: wordCount,
      })
      .select('id')
      .maybeSingle();

    if (insertError || !inserted) return await fail('failed');
    revalidateMaterialPaths();
    return {
      ok: true,
      materialId: (inserted as { id: string }).id,
      wordCount,
    };
  }

  // -------------------------------------------------------------- podcast
  if (data.inputKind !== 'audio') return { ok: false, error: 'invalid' };
  const storagePath = data.storagePath ?? '';
  const prefix = `${session.userId}/materials/`;
  if (!storagePath.startsWith(prefix) || storagePath.includes('\\')) {
    return { ok: false, error: 'invalid' };
  }
  const fileName = storagePath.slice(prefix.length);
  if (!isPlainFileName(fileName)) return { ok: false, error: 'invalid' };
  const extension = extensionOf(fileName);
  const allowedMimes = PODCAST_EXTENSION_MIMES[extension];
  if (!allowedMimes || allowedMimes.length === 0) return { ok: false, error: 'invalid' };
  if (data.sizeBytes === undefined) return { ok: false, error: 'invalid' };

  const cleanup = { bucket: RECORDINGS_BUCKET, path: storagePath };
  const fail = async (error: MaterialActionError): Promise<CreateMaterialResult> => {
    await removeObjectQuietly(admin, cleanup.bucket, cleanup.path);
    return { ok: false, error };
  };

  const declaredMime = data.fileMime ? normalizeMime(data.fileMime) : '';
  const fileMime = allowedMimes.includes(declaredMime) ? declaredMime : allowedMimes[0]!;

  // Confirm the object exists in the caller's private recordings folder.
  const userClient = await createServerSupabaseClient();
  const { error: signError } = await userClient.storage
    .from(RECORDINGS_BUCKET)
    .createSignedUrl(storagePath, 60);
  if (signError) return await fail('upload_failed');

  // Prefer the real object size from storage metadata when available.
  let verifiedSize = data.sizeBytes;
  try {
    const { data: listed } = await admin.storage
      .from(RECORDINGS_BUCKET)
      .list(`${session.userId}/materials`, { limit: 50, search: fileName });
    const objects = (listed ?? []) as unknown as Array<{
      name?: string;
      metadata?: { size?: number } | null;
    }>;
    const match = objects.find((object) => object.name === fileName);
    const actualSize = Number(match?.metadata?.size);
    if (Number.isFinite(actualSize) && actualSize > 0) {
      if (actualSize > MAX_PODCAST_BYTES) return await fail('too_large');
      verifiedSize = Math.round(actualSize);
    }
  } catch {
    // Metadata lookup is best-effort; the signed URL check above already
    // proved the object exists under the caller's own folder.
  }

  const transcript = data.transcript?.trim()
    ? truncateMaterialText(normalizeMaterialText(data.transcript))
    : null;
  const transcriptText = transcript && transcript.length > 0 ? transcript : null;
  const wordCount = transcriptText ? countWords(transcriptText) : 0;

  const { data: inserted, error: insertError } = await admin
    .from('uploaded_materials')
    .insert({
      user_id: session.userId,
      title,
      description,
      category,
      difficulty,
      cefr_level: cefrLevel,
      source_url: sourceUrl,
      material_type: 'podcast',
      input_kind: 'audio',
      file_path: storagePath,
      file_mime: fileMime,
      file_size: verifiedSize,
      transcript: transcriptText,
      duration_seconds: data.durationSeconds ?? null,
      word_count: wordCount,
    })
    .select('id')
    .maybeSingle();

  if (insertError || !inserted) return await fail('failed');
  revalidateMaterialPaths();
  return {
    ok: true,
    materialId: (inserted as { id: string }).id,
    wordCount,
  };
}

// ---------------------------------------------------------------------------
// Delete material (row + private storage object)
// ---------------------------------------------------------------------------

export async function deleteMaterialAction(materialId: string): Promise<MaterialMutationResult> {
  const session = await requireStudent();
  if (!UUID_PATTERN.test(materialId)) return { ok: false, error: 'invalid' };
  const adminResult = getAdmin();
  if (!('admin' in adminResult)) return { ok: false, error: adminResult.error };
  const admin = adminResult.admin;

  const owned = await loadOwnedMaterial(admin, materialId, session.userId);
  if (!owned.row) return { ok: false, error: owned.error ?? 'not_found' };
  const row = owned.row;

  // Remove the private storage object first (best-effort) so deleted rows do
  // not keep orphaned files around. Notes/highlights/completions cascade.
  if (row.file_path) {
    const bucket = row.material_type === 'podcast' ? RECORDINGS_BUCKET : MATERIALS_BUCKET;
    await removeObjectQuietly(admin, bucket, row.file_path);
  }

  const { error: deleteError } = await admin
    .from('uploaded_materials')
    .delete()
    .eq('id', row.id)
    .eq('user_id', session.userId);
  if (deleteError) return { ok: false, error: 'failed' };

  revalidateMaterialPaths(row.id);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export async function addMaterialNoteAction(input: {
  materialId: string;
  content: string;
}): Promise<MaterialMutationResult> {
  const session = await requireStudent();
  const parsed = addNoteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  const content = parsed.data.content.trim();
  if (!content) return { ok: false, error: 'empty_text' };
  const adminResult = getAdmin();
  if (!('admin' in adminResult)) return { ok: false, error: adminResult.error };
  const admin = adminResult.admin;

  const owned = await loadOwnedMaterial(admin, parsed.data.materialId, session.userId);
  if (!owned.row) return { ok: false, error: owned.error ?? 'not_found' };

  const { data: inserted, error: insertError } = await admin
    .from('material_notes')
    .insert({
      material_id: owned.row.id,
      user_id: session.userId,
      content,
    })
    .select('id')
    .maybeSingle();
  if (insertError || !inserted) return { ok: false, error: 'failed' };

  revalidateMaterialPaths(owned.row.id);
  return { ok: true, noteId: (inserted as { id: string }).id };
}

export async function deleteMaterialNoteAction(noteId: string): Promise<MaterialMutationResult> {
  const session = await requireStudent();
  if (!UUID_PATTERN.test(noteId)) return { ok: false, error: 'invalid' };
  const adminResult = getAdmin();
  if (!('admin' in adminResult)) return { ok: false, error: adminResult.error };
  const admin = adminResult.admin;

  const { data: noteData, error: noteError } = await admin
    .from('material_notes')
    .select('id, material_id, user_id')
    .eq('id', noteId)
    .eq('user_id', session.userId)
    .maybeSingle();
  if (noteError) return { ok: false, error: 'failed' };
  if (!noteData) return { ok: false, error: 'not_found' };
  const note = noteData as unknown as { id: string; material_id: string };

  const { error: deleteError } = await admin
    .from('material_notes')
    .delete()
    .eq('id', note.id)
    .eq('user_id', session.userId);
  if (deleteError) return { ok: false, error: 'failed' };

  revalidateMaterialPaths(note.material_id);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Highlights (saved excerpts from the material)
// ---------------------------------------------------------------------------

export async function addMaterialHighlightAction(input: {
  materialId: string;
  selectedText: string;
  note?: string;
  color?: 'gold' | 'blue' | 'green';
}): Promise<MaterialMutationResult> {
  const session = await requireStudent();
  const parsed = addHighlightSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  const selectedText = parsed.data.selectedText.trim();
  if (!selectedText || selectedText.length > 500) return { ok: false, error: 'invalid' };
  const adminResult = getAdmin();
  if (!('admin' in adminResult)) return { ok: false, error: adminResult.error };
  const admin = adminResult.admin;

  const owned = await loadOwnedMaterial(admin, parsed.data.materialId, session.userId);
  if (!owned.row) return { ok: false, error: owned.error ?? 'not_found' };

  const { count, error: countError } = await admin
    .from('material_highlights')
    .select('id', { count: 'exact', head: true })
    .eq('material_id', owned.row.id)
    .eq('user_id', session.userId);
  if (countError) return { ok: false, error: 'failed' };
  if ((count ?? 0) >= MAX_HIGHLIGHTS_PER_MATERIAL) return { ok: false, error: 'limit' };

  const note = parsed.data.note?.trim() ? parsed.data.note.trim() : null;
  const { data: inserted, error: insertError } = await admin
    .from('material_highlights')
    .insert({
      material_id: owned.row.id,
      user_id: session.userId,
      selected_text: selectedText,
      note,
      color: parsed.data.color ?? 'gold',
      start_offset: 0,
      end_offset: 0,
    })
    .select('id')
    .maybeSingle();
  if (insertError || !inserted) return { ok: false, error: 'failed' };

  revalidateMaterialPaths(owned.row.id);
  return { ok: true, highlightId: (inserted as { id: string }).id };
}

export async function deleteMaterialHighlightAction(highlightId: string): Promise<MaterialMutationResult> {
  const session = await requireStudent();
  if (!UUID_PATTERN.test(highlightId)) return { ok: false, error: 'invalid' };
  const adminResult = getAdmin();
  if (!('admin' in adminResult)) return { ok: false, error: adminResult.error };
  const admin = adminResult.admin;

  const { data: highlightData, error: highlightError } = await admin
    .from('material_highlights')
    .select('id, material_id, user_id')
    .eq('id', highlightId)
    .eq('user_id', session.userId)
    .maybeSingle();
  if (highlightError) return { ok: false, error: 'failed' };
  if (!highlightData) return { ok: false, error: 'not_found' };
  const highlight = highlightData as unknown as { id: string; material_id: string };

  const { error: deleteError } = await admin
    .from('material_highlights')
    .delete()
    .eq('id', highlight.id)
    .eq('user_id', session.userId);
  if (deleteError) return { ok: false, error: 'failed' };

  revalidateMaterialPaths(highlight.material_id);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Completion tracking
// ---------------------------------------------------------------------------

export async function setMaterialCompletionAction(input: {
  materialId: string;
  completed: boolean;
  minutesSpent?: number;
}): Promise<MaterialMutationResult> {
  const session = await requireStudent();
  const parsed = completionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  const adminResult = getAdmin();
  if (!('admin' in adminResult)) return { ok: false, error: adminResult.error };
  const admin = adminResult.admin;

  const owned = await loadOwnedMaterial(admin, parsed.data.materialId, session.userId);
  if (!owned.row) return { ok: false, error: owned.error ?? 'not_found' };

  if (parsed.data.completed) {
    const { error: upsertError } = await admin.from('material_completions').upsert(
      {
        material_id: owned.row.id,
        user_id: session.userId,
        minutes_spent: parsed.data.minutesSpent ?? 0,
        completed_at: new Date().toISOString(),
      },
      { onConflict: 'material_id,user_id' },
    );
    if (upsertError) return { ok: false, error: 'failed' };
  } else {
    const { error: deleteError } = await admin
      .from('material_completions')
      .delete()
      .eq('material_id', owned.row.id)
      .eq('user_id', session.userId);
    if (deleteError) return { ok: false, error: 'failed' };
  }

  revalidateMaterialPaths(owned.row.id);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Podcast transcript (manual, typed/pasted by the student — never generated)
// ---------------------------------------------------------------------------

export async function updateMaterialTranscriptAction(input: {
  materialId: string;
  transcript: string;
}): Promise<MaterialMutationResult> {
  const session = await requireStudent();
  const parsed = transcriptSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  const adminResult = getAdmin();
  if (!('admin' in adminResult)) return { ok: false, error: adminResult.error };
  const admin = adminResult.admin;

  const owned = await loadOwnedMaterial(admin, parsed.data.materialId, session.userId);
  if (!owned.row) return { ok: false, error: owned.error ?? 'not_found' };
  if (owned.row.material_type !== 'podcast') return { ok: false, error: 'invalid' };

  const text = truncateMaterialText(normalizeMaterialText(parsed.data.transcript));
  if (!text) return { ok: false, error: 'empty_text' };

  const { error: updateError } = await admin
    .from('uploaded_materials')
    .update({ transcript: text, word_count: countWords(text) })
    .eq('id', owned.row.id)
    .eq('user_id', session.userId);
  if (updateError) return { ok: false, error: 'failed' };

  revalidateMaterialPaths(owned.row.id);
  return { ok: true };
}
