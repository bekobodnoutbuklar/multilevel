'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { translate } from '@/lib/i18n';
import { findKeywordMatches } from '@/lib/utils/text';

const MAX_MARKS = 500;

function buildHighlighted(text: string, query: string): ReactNode {
  const needle = query.trim();
  if (!needle) return text;
  const lowerText = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  if (lowerNeedle.length === 0) return text;

  const parts: ReactNode[] = [];
  let cursor = 0;
  let marks = 0;
  let key = 0;
  while (marks < MAX_MARKS) {
    const index = lowerText.indexOf(lowerNeedle, cursor);
    if (index === -1) break;
    if (index > cursor) parts.push(text.slice(cursor, index));
    parts.push(
      <mark key={`mark-${key}`} className="rounded-sm bg-gold-200/80 px-0.5 text-navy">
        {text.slice(index, index + needle.length)}
      </mark>,
    );
    key += 1;
    cursor = index + needle.length;
    marks += 1;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts.length > 0 ? parts : text;
}

interface MaterialReaderProps {
  text: string;
  /** Called with text selected inside the reader (trimmed, max 500 chars). */
  onSelectText?: (text: string) => void;
}

/**
 * Text reader with in-material search highlighting and text selection.
 *
 * Matches are highlighted as plain `<mark>` nodes; nothing is converted to
 * HTML, so user-provided text is always rendered as React text nodes. When the
 * student selects a word or phrase, `onSelectText` receives the selection so
 * the workspace can offer "save to vocabulary" / "highlight" actions.
 */
export function MaterialReader({ text, onSelectText }: MaterialReaderProps) {
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  const trimmedQuery = query.trim();
  const matchCount = useMemo(
    () => (trimmedQuery ? findKeywordMatches(text, trimmedQuery).length : 0),
    [text, trimmedQuery],
  );
  const content = useMemo(() => buildHighlighted(text, query), [text, query]);

  const handleMouseUp = (): void => {
    if (!onSelectText) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;
    const container = containerRef.current;
    const anchorNode = selection.anchorNode;
    const focusNode = selection.focusNode;
    if (!container || !anchorNode || !focusNode) return;
    if (!container.contains(anchorNode) || !container.contains(focusNode)) return;
    const selected = selection.toString().replace(/\s+/g, ' ').trim();
    if (!selected) return;
    onSelectText(selected.slice(0, 500));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={translate('materials.searchInMaterial')}
            aria-label={translate('materials.searchInMaterial')}
            className="pl-9"
          />
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {trimmedQuery
            ? matchCount > 0
              ? translate('materials.matchesCount', { count: matchCount })
              : translate('materials.searchNoMatches')
            : null}
        </p>
      </div>

      {text.trim().length === 0 ? (
        <p className="rounded-md border border-dashed border-border bg-mist/40 px-4 py-8 text-center text-sm text-muted-foreground">
          {translate('materials.noText')}
        </p>
      ) : (
        <div
          ref={containerRef}
          onMouseUp={handleMouseUp}
          className="max-h-[70vh] overflow-y-auto rounded-md border border-border bg-mist/30 px-4 py-4 text-[15px] leading-8 text-navy/90 selection:bg-academic/20 sm:px-6 sm:py-5"
        >
          <div className="whitespace-pre-line break-words">{content}</div>
        </div>
      )}
    </div>
  );
}
