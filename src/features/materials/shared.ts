import type { CefrLevel, UploadedMaterial } from '@/types/domain';

/**
 * Client-safe constants, view types and pure helpers shared by the materials
 * list, upload form, workspace and server actions.
 */

export const MATERIALS_BUCKET = 'materials';
export const RECORDINGS_BUCKET = 'recordings';

/** Maximum size of an uploaded document object (15 MB, mirrors the bucket). */
export const MAX_DOCUMENT_BYTES = 15_728_640;
/** Maximum size of a podcast audio object (25 MB, mirrors the bucket). */
export const MAX_PODCAST_BYTES = 26_214_400;
/** Upper bound for stored article/transcript text (characters). */
export const MAX_MATERIAL_TEXT_CHARS = 300_000;

/** MIME types allowed in the private `materials` bucket, per input kind. */
export const DOCUMENT_MIME: Readonly<Record<'pdf' | 'docx' | 'txt', string>> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
};

export const DOCUMENT_EXTENSIONS: Readonly<Record<'pdf' | 'docx' | 'txt', string>> = {
  pdf: 'pdf',
  docx: 'docx',
  txt: 'txt',
};

/** Podcast audio extensions mapped to the MIME types accepted by `recordings`. */
export const PODCAST_EXTENSION_MIMES: Readonly<Record<string, readonly string[]>> = {
  webm: ['audio/webm'],
  ogg: ['audio/ogg'],
  mp4: ['audio/mp4'],
  m4a: ['audio/mp4', 'audio/x-m4a'],
  mp3: ['audio/mpeg'],
  wav: ['audio/wav'],
};

export const ALLOWED_PODCAST_MIME_TYPES = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/x-m4a',
] as const;

export type DocumentKind = 'pdf' | 'docx' | 'txt';
export type MaterialColor = 'gold' | 'blue' | 'green';

export interface MaterialNoteView {
  id: string;
  material_id: string;
  content: string;
  created_at: string;
}

export interface MaterialHighlightView {
  id: string;
  material_id: string;
  selected_text: string;
  note: string | null;
  color: MaterialColor;
  created_at: string;
}

export interface MaterialCompletionView {
  material_id: string;
  minutes_spent: number;
  completed_at: string;
}

export interface MaterialSummary {
  material: UploadedMaterial;
  completion: MaterialCompletionView | null;
}

export interface MaterialWorkspaceData {
  material: UploadedMaterial;
  notes: MaterialNoteView[];
  highlights: MaterialHighlightView[];
  completion: MaterialCompletionView | null;
  /** Short-lived signed URL of the private podcast audio, when present. */
  audioUrl: string | null;
  /** Short-lived signed URL of the original private document, when present. */
  fileUrl: string | null;
}

/** "1.2 MB" style size label for uploaded files. */
export function formatFileSize(bytes: number | null | undefined): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(0)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
}

/** Strips MIME parameters: "text/plain; charset=utf-8" -> "text/plain". */
export function normalizeMime(raw: string): string {
  return (raw.split(';')[0] ?? '').trim().toLowerCase();
}

/** Detects a supported document kind from file name / MIME; null if unknown. */
export function detectDocumentKind(fileName: string, mime: string): DocumentKind | null {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.txt')) return 'txt';
  const normalized = normalizeMime(mime);
  if (normalized === DOCUMENT_MIME.pdf) return 'pdf';
  if (normalized === DOCUMENT_MIME.docx) return 'docx';
  if (normalized === DOCUMENT_MIME.txt) return 'txt';
  return null;
}

/** Picks a supported recording MIME type for upload, or null when unsupported. */
export function resolvePodcastMime(raw: string): string | null {
  const normalized = normalizeMime(raw);
  if ((ALLOWED_PODCAST_MIME_TYPES as readonly string[]).includes(normalized)) return normalized;
  // Some browsers report M4A files as audio/m4a or video/mp4 containers.
  if (normalized === 'audio/m4a' || normalized === 'audio/aac') return 'audio/mp4';
  if (normalized === 'audio/mp3') return 'audio/mpeg';
  return null;
}

/** File extension (without dot) for a supported podcast MIME type. */
export function podcastExtensionForMime(mime: string): string {
  switch (mime) {
    case 'audio/ogg':
      return 'ogg';
    case 'audio/mp4':
      return 'mp4';
    case 'audio/x-m4a':
      return 'm4a';
    case 'audio/mpeg':
      return 'mp3';
    case 'audio/wav':
      return 'wav';
    default:
      return 'webm';
  }
}

/** Normalizes extracted/pasted text: line endings, spacing, control chars. */
export function normalizeMaterialText(raw: string): string {
  return raw
    .replace(/\uFEFF/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Caps text at `MAX_MATERIAL_TEXT_CHARS`, cutting on a whitespace boundary. */
export function truncateMaterialText(text: string): string {
  if (text.length <= MAX_MATERIAL_TEXT_CHARS) return text;
  const slice = text.slice(0, MAX_MATERIAL_TEXT_CHARS);
  const lastWhitespace = slice.lastIndexOf(' ');
  return (lastWhitespace > MAX_MATERIAL_TEXT_CHARS * 0.8 ? slice.slice(0, lastWhitespace) : slice).trimEnd();
}

/** Uzbek label key for the material type badge ("Maqola" / "Podkast"). */
export function materialTypeLabelKey(type: 'article' | 'podcast'): string {
  return type === 'podcast' ? 'materials.uploadPodcast' : 'materials.uploadArticle';
}

export function colorLabelKey(color: MaterialColor): string {
  switch (color) {
    case 'blue':
      return 'materials.colorBlue';
    case 'green':
      return 'materials.colorGreen';
    default:
      return 'materials.colorGold';
  }
}

export const MATERIAL_COLOR_CLASSES: Readonly<Record<MaterialColor, string>> = {
  gold: 'bg-gold-100 text-gold-800',
  blue: 'bg-academic/10 text-academic',
  green: 'bg-success/10 text-success',
};

export const MATERIAL_COLOR_SWATCHES: Readonly<Record<MaterialColor, string>> = {
  gold: 'bg-gold',
  blue: 'bg-academic',
  green: 'bg-success',
};

export const CEFR_LEVELS: readonly CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
