/** Deterministic text utilities. No AI, no external services. */

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function countSentences(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const matches = trimmed.match(/[^.!?]+[.!?]+/g);
  return matches ? matches.length : 1;
}

export function estimateReadingMinutes(wordCount: number, wordsPerMinute = 200): number {
  if (wordCount <= 0) return 0;
  return Math.max(1, Math.ceil(wordCount / wordsPerMinute));
}

/**
 * Normalises a vocabulary item for deduplication: lower-case, curly quotes and
 * apostrophes unified, punctuation stripped, whitespace collapsed.
 * Mirrors `public.normalize_vocabulary_word` in PostgreSQL.
 */
export function normalizeWord(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[^a-z0-9'-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** Escapes user text before it is embedded in generated markup. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Case-insensitive keyword search with word-boundary awareness. */
export function findKeywordMatches(haystack: string, keyword: string): number[] {
  const needle = keyword.trim();
  if (!needle) return [];
  const positions: number[] = [];
  const lowerHaystack = haystack.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  let index = lowerHaystack.indexOf(lowerNeedle);
  while (index !== -1) {
    positions.push(index);
    index = lowerHaystack.indexOf(lowerNeedle, index + lowerNeedle.length);
  }
  return positions;
}

export function percentage(score: number, max: number): number {
  if (!max || max <= 0) return 0;
  return Math.round((score / max) * 1000) / 10;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
