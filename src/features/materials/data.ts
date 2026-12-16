import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import {
  MATERIALS_BUCKET,
  RECORDINGS_BUCKET,
  type MaterialCompletionView,
  type MaterialHighlightView,
  type MaterialNoteView,
  type MaterialSummary,
  type MaterialWorkspaceData,
} from '@/features/materials/shared';
import type { Database } from '@/types/database';
import type { UploadedMaterial } from '@/types/domain';

/**
 * Student material loaders. All queries run through the caller-scoped Supabase
 * client, so owner-only RLS on `uploaded_materials`, `material_notes`,
 * `material_highlights`, `material_completions` and the private storage
 * buckets applies. Short-lived signed URLs are minted only for objects that
 * belong to the student (verified by storage RLS and by the row's `user_id`).
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNED_URL_TTL_SECONDS = 60 * 60;

/** Published view of the student's own materials, newest first. */
export async function listMaterials(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<MaterialSummary[]> {
  const { data, error } = await supabase
    .from('uploaded_materials')
    .select('*')
    .eq('user_id', userId)
    .neq('status', 'removed')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) return [];

  const materials = (data ?? []) as unknown as UploadedMaterial[];
  if (materials.length === 0) return [];

  const materialIds = materials.map((material) => material.id);
  const { data: completionData, error: completionError } = await supabase
    .from('material_completions')
    .select('material_id, minutes_spent, completed_at')
    .eq('user_id', userId)
    .in('material_id', materialIds);
  if (completionError) {
    return materials.map((material) => ({ material, completion: null }));
  }

  const completionByMaterial = new Map<string, MaterialCompletionView>();
  for (const row of (completionData ?? []) as unknown as MaterialCompletionView[]) {
    completionByMaterial.set(row.material_id, row);
  }

  return materials.map((material) => ({
    material,
    completion: completionByMaterial.get(material.id) ?? null,
  }));
}

/** One owned material with notes, highlights, completion and signed URLs. */
export async function getMaterialWorkspaceData(
  supabase: SupabaseClient<Database>,
  userId: string,
  materialId: string,
): Promise<MaterialWorkspaceData | null> {
  if (!UUID_PATTERN.test(materialId)) return null;

  const { data: materialData, error: materialError } = await supabase
    .from('uploaded_materials')
    .select('*')
    .eq('id', materialId)
    .eq('user_id', userId)
    .neq('status', 'removed')
    .maybeSingle();
  if (materialError || !materialData) return null;
  const material = materialData as unknown as UploadedMaterial;

  const [notesResult, highlightsResult, completionResult] = await Promise.all([
    supabase
      .from('material_notes')
      .select('id, material_id, content, created_at')
      .eq('material_id', material.id)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('material_highlights')
      .select('id, material_id, selected_text, note, color, created_at')
      .eq('material_id', material.id)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('material_completions')
      .select('material_id, minutes_spent, completed_at')
      .eq('material_id', material.id)
      .eq('user_id', userId)
      .maybeSingle(),
  ]);

  const notes = ((notesResult.data ?? []) as unknown as MaterialNoteView[]).filter(Boolean);
  const highlights = ((highlightsResult.data ?? []) as unknown as MaterialHighlightView[]).filter(
    Boolean,
  );
  const completion = (completionResult.data as unknown as MaterialCompletionView | null) ?? null;

  const [audioUrl, fileUrl] = await Promise.all([
    material.material_type === 'podcast' && material.file_path
      ? signStoragePath(supabase, RECORDINGS_BUCKET, material.file_path)
      : Promise.resolve(null),
    material.material_type === 'article' && material.file_path
      ? signStoragePath(supabase, MATERIALS_BUCKET, material.file_path)
      : Promise.resolve(null),
  ]);

  return { material, notes, highlights, completion, audioUrl, fileUrl };
}

async function signStoragePath(
  supabase: SupabaseClient<Database>,
  bucket: string,
  path: string,
): Promise<string | null> {
  try {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
    if (error) return null;
    return data?.signedUrl ?? null;
  } catch {
    return null;
  }
}
