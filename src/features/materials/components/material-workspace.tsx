'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Clock,
  ExternalLink,
  Headphones,
  Highlighter,
  Plus,
  RotateCcw,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { MaterialReader } from '@/features/materials/components/material-reader';
import {
  deleteMaterialAction,
  addMaterialHighlightAction,
  addMaterialNoteAction,
  deleteMaterialHighlightAction,
  deleteMaterialNoteAction,
  setMaterialCompletionAction,
  updateMaterialTranscriptAction,
} from '@/features/materials/actions';
import {
  MATERIAL_COLOR_CLASSES,
  MATERIAL_COLOR_SWATCHES,
  colorLabelKey,
  type MaterialColor,
  type MaterialWorkspaceData,
} from '@/features/materials/shared';
import {
  saveVocabularyWordAction,
  type VocabularyActionError,
} from '@/features/vocabulary/actions';
import { translate } from '@/lib/i18n';
import { cn } from '@/lib/utils/cn';
import { formatDuration, formatMinutes, formatUzDateTime } from '@/lib/utils/date';

function mutationErrorKey(code: string | undefined): string {
  switch (code) {
    case 'limit':
      return 'materials.limitReached';
    case 'not_found':
      return 'errors.notFound';
    case 'empty_text':
    case 'invalid':
      return 'errors.validationError';
    default:
      return 'errors.generic';
  }
}

function saveWordErrorKey(code: VocabularyActionError | undefined): string {
  switch (code) {
    case 'unavailable':
      return 'materials.wordUnavailable';
    case 'invalid':
      return 'errors.validationError';
    case 'not_found':
      return 'errors.notFound';
    default:
      return 'vocabulary.errorSave';
  }
}

const COLOR_OPTIONS: MaterialColor[] = ['gold', 'blue', 'green'];

interface MaterialWorkspaceProps {
  workspace: MaterialWorkspaceData;
  timezone: string;
}

/**
 * Interactive workspace for one personal material.
 *
 * Reading, in-text search, selection actions (save word to vocabulary /
 * highlight excerpt), notes, manual transcript, completion tracking and
 * deletion. Every mutation goes through a server action that re-checks
 * ownership; translations and definitions are typed by the student (no AI).
 */
export function MaterialWorkspace({ workspace, timezone }: MaterialWorkspaceProps) {
  const router = useRouter();
  const { material, notes, highlights, completion, audioUrl, fileUrl } = workspace;
  const isPodcast = material.material_type === 'podcast';

  const defaultMinutes = isPodcast
    ? material.duration_seconds && material.duration_seconds > 0
      ? Math.max(1, Math.round(material.duration_seconds / 60))
      : Math.max(1, Math.ceil(material.word_count / 150))
    : Math.max(1, Math.ceil(material.word_count / 200));

  const [selectedText, setSelectedText] = useState<string | null>(null);

  // Save word dialog.
  const [saveOpen, setSaveOpen] = useState(false);
  const [word, setWord] = useState('');
  const [translationUz, setTranslationUz] = useState('');
  const [definitionEn, setDefinitionEn] = useState('');
  const [exampleSentence, setExampleSentence] = useState('');
  const [partOfSpeech, setPartOfSpeech] = useState('');
  const [savingWord, setSavingWord] = useState(false);
  const [wordError, setWordError] = useState<string | null>(null);
  const [wordResult, setWordResult] = useState<'saved' | 'already' | null>(null);

  // Highlight dialog.
  const [highlightOpen, setHighlightOpen] = useState(false);
  const [highlightText, setHighlightText] = useState('');
  const [highlightNote, setHighlightNote] = useState('');
  const [highlightColor, setHighlightColor] = useState<MaterialColor>('gold');
  const [savingHighlight, setSavingHighlight] = useState(false);
  const [highlightError, setHighlightError] = useState<string | null>(null);
  const [highlightListError, setHighlightListError] = useState<string | null>(null);
  const [deletingHighlightId, setDeletingHighlightId] = useState<string | null>(null);

  // Notes.
  const [noteDraft, setNoteDraft] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);

  // Completion.
  const [minutesSpent, setMinutesSpent] = useState<number>(completion?.minutes_spent || defaultMinutes);
  const [completionBusy, setCompletionBusy] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);

  // Manual transcript for podcasts.
  const [transcriptDraft, setTranscriptDraft] = useState('');
  const [addingTranscript, setAddingTranscript] = useState(false);
  const [transcriptError, setTranscriptError] = useState<string | null>(null);

  // Delete material.
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const openSaveWord = (prefill: string): void => {
    setWord(prefill.replace(/\s+/g, ' ').trim().slice(0, 80));
    setTranslationUz('');
    setDefinitionEn('');
    setExampleSentence('');
    setPartOfSpeech('');
    setWordError(null);
    setWordResult(null);
    setSaveOpen(true);
  };

  const closeSaveWord = (): void => {
    if (savingWord) return;
    setSaveOpen(false);
    setSelectedText(null);
  };

  const handleSaveWord = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (savingWord || wordResult) return;
    if (!word.trim() || !translationUz.trim() || !definitionEn.trim()) {
      setWordError(translate('errors.validationError'));
      return;
    }
    setSavingWord(true);
    setWordError(null);
    try {
      const result = await saveVocabularyWordAction({
        word: word.trim(),
        translationUz: translationUz.trim(),
        definitionEn: definitionEn.trim(),
        exampleSentence: exampleSentence.trim() || undefined,
        partOfSpeech: partOfSpeech.trim() || undefined,
        cefrLevel: material.cefr_level,
        materialId: material.id,
      });
      if (!result.ok) {
        setWordError(translate(saveWordErrorKey(result.error)));
        return;
      }
      setWordResult(result.alreadySaved ? 'already' : 'saved');
      router.refresh();
    } catch {
      setWordError(translate('errors.generic'));
    } finally {
      setSavingWord(false);
    }
  };

  const openHighlightDialog = (selected: string): void => {
    setHighlightText(selected.replace(/\s+/g, ' ').trim().slice(0, 500));
    setHighlightNote('');
    setHighlightColor('gold');
    setHighlightError(null);
    setHighlightOpen(true);
  };

  const handleAddHighlight = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (savingHighlight) return;
    if (!highlightText.trim()) {
      setHighlightError(translate('errors.validationError'));
      return;
    }
    setSavingHighlight(true);
    setHighlightError(null);
    try {
      const result = await addMaterialHighlightAction({
        materialId: material.id,
        selectedText: highlightText.trim(),
        note: highlightNote.trim() || undefined,
        color: highlightColor,
      });
      if (!result.ok) {
        setHighlightError(translate(mutationErrorKey(result.error)));
        return;
      }
      setHighlightOpen(false);
      setSelectedText(null);
      router.refresh();
    } catch {
      setHighlightError(translate('errors.generic'));
    } finally {
      setSavingHighlight(false);
    }
  };

  const handleDeleteHighlight = async (highlightId: string): Promise<void> => {
    if (deletingHighlightId) return;
    setDeletingHighlightId(highlightId);
    setHighlightListError(null);
    try {
      const result = await deleteMaterialHighlightAction(highlightId);
      if (!result.ok) {
        setHighlightListError(translate(mutationErrorKey(result.error)));
        return;
      }
      router.refresh();
    } catch {
      setHighlightListError(translate('errors.generic'));
    } finally {
      setDeletingHighlightId(null);
    }
  };

  const handleAddNote = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (addingNote) return;
    if (!noteDraft.trim()) {
      setNoteError(translate('materials.noteRequired'));
      return;
    }
    setAddingNote(true);
    setNoteError(null);
    try {
      const result = await addMaterialNoteAction({ materialId: material.id, content: noteDraft });
      if (!result.ok) {
        setNoteError(
          result.error === 'empty_text'
            ? translate('materials.noteRequired')
            : translate(mutationErrorKey(result.error)),
        );
        return;
      }
      setNoteDraft('');
      router.refresh();
    } catch {
      setNoteError(translate('errors.generic'));
    } finally {
      setAddingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string): Promise<void> => {
    if (deletingNoteId) return;
    setDeletingNoteId(noteId);
    setNoteError(null);
    try {
      const result = await deleteMaterialNoteAction(noteId);
      if (!result.ok) {
        setNoteError(translate(mutationErrorKey(result.error)));
        return;
      }
      router.refresh();
    } catch {
      setNoteError(translate('errors.generic'));
    } finally {
      setDeletingNoteId(null);
    }
  };

  const handleCompletion = async (completed: boolean): Promise<void> => {
    if (completionBusy) return;
    setCompletionBusy(true);
    setCompletionError(null);
    try {
      const minutes = Math.min(1440, Math.max(0, Math.round(Number(minutesSpent) || 0)));
      const result = await setMaterialCompletionAction({
        materialId: material.id,
        completed,
        minutesSpent: minutes,
      });
      if (!result.ok) {
        setCompletionError(translate(mutationErrorKey(result.error)));
        return;
      }
      router.refresh();
    } catch {
      setCompletionError(translate('errors.generic'));
    } finally {
      setCompletionBusy(false);
    }
  };

  const handleAddTranscript = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (addingTranscript) return;
    if (!transcriptDraft.trim()) {
      setTranscriptError(translate('materials.transcriptRequired'));
      return;
    }
    setAddingTranscript(true);
    setTranscriptError(null);
    try {
      const result = await updateMaterialTranscriptAction({
        materialId: material.id,
        transcript: transcriptDraft,
      });
      if (!result.ok) {
        setTranscriptError(translate(mutationErrorKey(result.error)));
        return;
      }
      setTranscriptDraft('');
      router.refresh();
    } catch {
      setTranscriptError(translate('errors.generic'));
    } finally {
      setAddingTranscript(false);
    }
  };

  const handleDeleteMaterial = async (): Promise<void> => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await deleteMaterialAction(material.id);
      if (!result.ok) {
        setDeleteError(translate(mutationErrorKey(result.error)));
        setDeleteOpen(false);
        return;
      }
      setDeleteOpen(false);
      router.push('/materials');
      router.refresh();
    } catch {
      setDeleteError(translate('errors.generic'));
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const transcript = material.transcript ?? '';

  return (
    <div className="space-y-5">
      {isPodcast ? (
        <Card className="p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-gold-50 text-gold-700">
              <Headphones className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-navy">{translate('materials.uploadPodcast')}</h2>
              {material.duration_seconds && material.duration_seconds > 0 ? (
                <p className="text-xs tabular-nums text-muted-foreground">
                  {formatDuration(material.duration_seconds)}
                </p>
              ) : null}
            </div>
          </div>
          {audioUrl ? (
            <audio controls preload="metadata" src={audioUrl} className="mt-4 w-full" />
          ) : (
            <p className="mt-4 text-xs leading-5 text-muted-foreground">
              {translate('materials.audioUnavailable')}
            </p>
          )}
        </Card>
      ) : null}

      {!isPodcast ? (
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-navy">{translate('materials.articleText')}</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {translate('materials.selectHint')}
              </p>
            </div>
            {fileUrl ? (
              <a
                href={fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-academic transition-colors hover:border-academic/40 hover:text-navy"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                {translate('materials.openOriginal')}
              </a>
            ) : null}
          </div>
          <div className="mt-4">
            <MaterialReader
              text={material.extracted_text ?? ''}
              onSelectText={(value) => setSelectedText(value)}
            />
          </div>
        </Card>
      ) : null}

      {selectedText ? (
        <Card className="border-academic/30 bg-academic/5 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-academic">
                {translate('materials.selectionActions')}
              </p>
              <p className="line-clamp-3 break-words text-sm font-medium leading-6 text-navy">
                “{selectedText}”
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button type="button" size="sm" onClick={() => openSaveWord(selectedText)}>
                <Bookmark className="size-4" aria-hidden="true" />
                {translate('materials.saveWord')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => openHighlightDialog(selectedText)}
              >
                <Highlighter className="size-4" aria-hidden="true" />
                {translate('materials.highlightSelected')}
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={translate('common.close')}
                onClick={() => setSelectedText(null)}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {isPodcast ? (
        <Card className="p-5 sm:p-6">
          <h2 className="text-base font-semibold text-navy">{translate('materials.transcript')}</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {translate('materials.transcriptHelp')}
          </p>

          {transcript.trim().length > 0 ? (
            <div className="mt-4">
              <p className="mb-3 text-xs leading-5 text-muted-foreground">
                {translate('materials.selectHint')}
              </p>
              <MaterialReader
                text={transcript}
                onSelectText={(value) => setSelectedText(value)}
              />
            </div>
          ) : (
            <form onSubmit={handleAddTranscript} noValidate className="mt-4 space-y-3">
              <p className="text-sm text-muted-foreground">{translate('materials.noTranscript')}</p>
              <Label htmlFor={`transcript-${material.id}`} className="sr-only">
                {translate('materials.transcript')}
              </Label>
              <Textarea
                id={`transcript-${material.id}`}
                value={transcriptDraft}
                onChange={(event) => {
                  setTranscriptDraft(event.target.value);
                  if (transcriptError) setTranscriptError(null);
                }}
                placeholder={translate('materials.transcriptPlaceholder')}
                disabled={addingTranscript}
                className="min-h-[200px] resize-y text-sm leading-7"
              />
              {transcriptError ? (
                <p role="alert" className="flex items-start gap-2 text-xs text-danger">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  {transcriptError}
                </p>
              ) : null}
              <div className="flex justify-end">
                <Button type="submit" variant="secondary" loading={addingTranscript} disabled={addingTranscript}>
                  {!addingTranscript ? <Plus className="size-4" aria-hidden="true" /> : null}
                  {translate('materials.addTranscript')}
                </Button>
              </div>
            </form>
          )}
        </Card>
      ) : null}

      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span
              className={cn(
                'inline-flex size-10 shrink-0 items-center justify-center rounded-md',
                completion ? 'bg-success/10 text-success' : 'bg-mist text-navy',
              )}
            >
              {completion ? (
                <CheckCircle2 className="size-5" aria-hidden="true" />
              ) : (
                <Clock className="size-5" aria-hidden="true" />
              )}
            </span>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-navy">
                  {translate('materials.markComplete')}
                </h2>
                {completion ? (
                  <Badge variant="success">{translate('materials.completed')}</Badge>
                ) : null}
              </div>
              {completion ? (
                <p className="text-xs text-muted-foreground">
                  {translate('materials.completedOn')}:{' '}
                  {formatUzDateTime(completion.completed_at, timezone)}
                  {completion.minutes_spent > 0 ? ` · ${formatMinutes(completion.minutes_spent)}` : ''}
                </p>
              ) : (
                <p className="text-xs leading-5 text-muted-foreground">
                  {translate('materials.completeHint')}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            {!completion ? (
              <>
                <div className="space-y-1">
                  <Label
                    htmlFor={`completion-minutes-${material.id}`}
                    className="text-xs text-muted-foreground"
                  >
                    {translate('materials.minutesSpent')}
                  </Label>
                  <Input
                    id={`completion-minutes-${material.id}`}
                    type="number"
                    min={1}
                    max={1440}
                    value={minutesSpent}
                    onChange={(event) => setMinutesSpent(Number(event.target.value))}
                    disabled={completionBusy}
                    className="h-9 w-24 tabular-nums"
                  />
                </div>
                <Button
                  type="button"
                  loading={completionBusy}
                  disabled={completionBusy}
                  onClick={() => void handleCompletion(true)}
                >
                  {!completionBusy ? <CheckCircle2 className="size-4" aria-hidden="true" /> : null}
                  {translate('materials.markComplete')}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                loading={completionBusy}
                disabled={completionBusy}
                onClick={() => void handleCompletion(false)}
              >
                {!completionBusy ? <RotateCcw className="size-4" aria-hidden="true" /> : null}
                {translate('materials.markIncomplete')}
              </Button>
            )}
          </div>
        </div>

        {completionError ? (
          <p role="alert" className="mt-3 flex items-start gap-2 text-xs text-danger">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {completionError}
          </p>
        ) : null}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="flex flex-col p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <StickyNote className="size-4 text-academic" aria-hidden="true" />
            <h2 className="text-base font-semibold text-navy">{translate('materials.notes')}</h2>
            {notes.length > 0 ? <Badge variant="muted">{notes.length}</Badge> : null}
          </div>

          <form onSubmit={handleAddNote} noValidate className="mt-4 space-y-2">
            <Label htmlFor={`note-input-${material.id}`} className="sr-only">
              {translate('materials.addNote')}
            </Label>
            <Textarea
              id={`note-input-${material.id}`}
              value={noteDraft}
              onChange={(event) => {
                setNoteDraft(event.target.value);
                if (noteError) setNoteError(null);
              }}
              placeholder={translate('materials.notePlaceholder')}
              maxLength={10000}
              disabled={addingNote}
              className="min-h-24 resize-y text-sm leading-6"
            />
            {noteError ? (
              <p role="alert" className="flex items-start gap-2 text-xs text-danger">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {noteError}
              </p>
            ) : null}
            <div className="flex justify-end">
              <Button type="submit" size="sm" loading={addingNote} disabled={addingNote}>
                {!addingNote ? <Plus className="size-4" aria-hidden="true" /> : null}
                {translate('materials.addNote')}
              </Button>
            </div>
          </form>

          <div className="mt-4 space-y-2.5">
            {notes.length === 0 ? (
              <p className="rounded-md border border-dashed border-border bg-mist/30 px-3 py-6 text-center text-xs text-muted-foreground">
                {translate('materials.noNotes')}
              </p>
            ) : (
              notes.map((note) => (
                <div key={note.id} className="rounded-md border border-border bg-mist/30 px-3 py-2.5">
                  <p className="whitespace-pre-line break-words text-sm leading-6 text-navy/90">
                    {note.content}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground">
                      {formatUzDateTime(note.created_at, timezone)}
                    </span>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      className="text-danger hover:bg-danger/10 hover:text-danger"
                      aria-label={translate('common.delete')}
                      loading={deletingNoteId === note.id}
                      disabled={deletingNoteId === note.id}
                      onClick={() => void handleDeleteNote(note.id)}
                    >
                      {deletingNoteId === note.id ? null : (
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="flex flex-col p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Highlighter className="size-4 text-academic" aria-hidden="true" />
              <h2 className="text-base font-semibold text-navy">{translate('materials.highlights')}</h2>
              {highlights.length > 0 ? <Badge variant="muted">{highlights.length}</Badge> : null}
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => openSaveWord('')}>
              <Bookmark className="size-4" aria-hidden="true" />
              {translate('materials.saveWord')}
            </Button>
          </div>

          {highlightListError ? (
            <p role="alert" className="mt-3 flex items-start gap-2 text-xs text-danger">
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              {highlightListError}
            </p>
          ) : null}

          <div className="mt-4 space-y-2.5">
            {highlights.length === 0 ? (
              <p className="rounded-md border border-dashed border-border bg-mist/30 px-3 py-6 text-center text-xs text-muted-foreground">
                {translate('materials.noHighlights')}
              </p>
            ) : (
              highlights.map((highlight) => (
                <div
                  key={highlight.id}
                  className="rounded-md border border-border bg-mist/30 px-3 py-2.5"
                >
                  <div className="flex items-start gap-2">
                    <span
                      role="img"
                      aria-label={translate(colorLabelKey(highlight.color))}
                      title={translate(colorLabelKey(highlight.color))}
                      className={cn(
                        'mt-2 inline-block size-2.5 shrink-0 rounded-full',
                        MATERIAL_COLOR_SWATCHES[highlight.color] ?? MATERIAL_COLOR_SWATCHES.gold,
                      )}
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="whitespace-pre-line break-words text-sm font-medium leading-6 text-navy">
                        {highlight.selected_text}
                      </p>
                      {highlight.note ? (
                        <p className="whitespace-pre-line break-words text-xs leading-5 text-muted-foreground">
                          {highlight.note}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground">
                      {formatUzDateTime(highlight.created_at, timezone)}
                    </span>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      className="text-danger hover:bg-danger/10 hover:text-danger"
                      aria-label={translate('common.delete')}
                      loading={deletingHighlightId === highlight.id}
                      disabled={deletingHighlightId === highlight.id}
                      onClick={() => void handleDeleteHighlight(highlight.id)}
                    >
                      {deletingHighlightId === highlight.id ? null : (
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-navy">{translate('materials.deleteMaterial')}</p>
          <p className="text-xs leading-5 text-muted-foreground">
            {translate('materials.deleteConfirm')}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="shrink-0 border-danger/30 text-danger hover:bg-danger/10 hover:text-danger"
          onClick={() => {
            setDeleteError(null);
            setDeleteOpen(true);
          }}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          {translate('materials.deleteMaterial')}
        </Button>
      </div>
      {deleteError ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-xs text-danger"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {deleteError}
        </p>
      ) : null}

      {/* Save word dialog */}
      <Dialog
        open={saveOpen}
        onOpenChange={(open) => {
          if (!open) closeSaveWord();
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{translate('materials.saveWordTitle')}</DialogTitle>
            <DialogDescription>{translate('materials.saveWordHelp')}</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveWord} noValidate className="space-y-4">
            {wordResult ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-md border border-success/25 bg-success/5 px-3 py-2.5 text-sm text-success"
              >
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  {wordResult === 'already'
                    ? translate('materials.wordAlreadySaved')
                    : translate('materials.wordSaved')}
                </span>
              </div>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="material-word">
                {translate('materials.word')} <span className="text-danger">*</span>
              </Label>
              <Input
                id="material-word"
                value={word}
                onChange={(event) => setWord(event.target.value)}
                maxLength={80}
                autoComplete="off"
                disabled={savingWord || wordResult !== null}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="material-word-translation">
                {translate('materials.translationUz')} <span className="text-danger">*</span>
              </Label>
              <Input
                id="material-word-translation"
                value={translationUz}
                onChange={(event) => setTranslationUz(event.target.value)}
                maxLength={300}
                autoComplete="off"
                disabled={savingWord || wordResult !== null}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="material-word-definition">
                {translate('materials.definitionEn')} <span className="text-danger">*</span>
              </Label>
              <Textarea
                id="material-word-definition"
                value={definitionEn}
                onChange={(event) => setDefinitionEn(event.target.value)}
                maxLength={1000}
                disabled={savingWord || wordResult !== null}
                className="min-h-20 resize-y text-sm leading-6"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="material-word-example">{translate('materials.exampleSentence')}</Label>
              <Input
                id="material-word-example"
                value={exampleSentence}
                onChange={(event) => setExampleSentence(event.target.value)}
                maxLength={1000}
                autoComplete="off"
                disabled={savingWord || wordResult !== null}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="material-word-pos">{translate('materials.partOfSpeech')}</Label>
              <Input
                id="material-word-pos"
                value={partOfSpeech}
                onChange={(event) => setPartOfSpeech(event.target.value)}
                maxLength={40}
                placeholder={translate('materials.partOfSpeechPlaceholder')}
                autoComplete="off"
                disabled={savingWord || wordResult !== null}
              />
            </div>

            {wordError ? (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-xs text-danger"
              >
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {wordError}
              </p>
            ) : null}

            <DialogFooter>
              {wordResult ? (
                <Button type="button" onClick={closeSaveWord}>
                  {translate('common.close')}
                </Button>
              ) : (
                <>
                  <Button type="button" variant="outline" disabled={savingWord} onClick={closeSaveWord}>
                    {translate('common.cancel')}
                  </Button>
                  <Button type="submit" loading={savingWord} disabled={savingWord}>
                    {!savingWord ? <Bookmark className="size-4" aria-hidden="true" /> : null}
                    {savingWord ? translate('common.saving') : translate('materials.saveWord')}
                  </Button>
                </>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Highlight dialog */}
      <Dialog
        open={highlightOpen}
        onOpenChange={(open) => {
          if (!open && !savingHighlight) setHighlightOpen(false);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{translate('materials.addHighlightTitle')}</DialogTitle>
            <DialogDescription>{translate('materials.selectHint')}</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddHighlight} noValidate className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="material-highlight-text">{translate('materials.selectionActions')}</Label>
              <Textarea
                id="material-highlight-text"
                value={highlightText}
                onChange={(event) => setHighlightText(event.target.value)}
                maxLength={500}
                disabled={savingHighlight}
                className="min-h-20 resize-y text-sm leading-6"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="material-highlight-note">{translate('materials.highlightNote')}</Label>
              <Textarea
                id="material-highlight-note"
                value={highlightNote}
                onChange={(event) => setHighlightNote(event.target.value)}
                maxLength={1000}
                disabled={savingHighlight}
                className="min-h-16 resize-y text-sm leading-6"
              />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium leading-none text-navy">{translate('materials.color')}</p>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label={translate('materials.color')}>
                {COLOR_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={highlightColor === option}
                    disabled={savingHighlight}
                    onClick={() => setHighlightColor(option)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                      highlightColor === option
                        ? 'border-navy bg-card text-navy shadow-sm'
                        : 'border-border bg-card text-muted-foreground hover:text-navy',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn('inline-block size-3 rounded-full', MATERIAL_COLOR_SWATCHES[option])}
                    />
                    <span className={cn('rounded-sm px-1', highlightColor === option ? MATERIAL_COLOR_CLASSES[option] : '')}>
                      {translate(colorLabelKey(option))}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {highlightError ? (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-xs text-danger"
              >
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {highlightError}
              </p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={savingHighlight}
                onClick={() => setHighlightOpen(false)}
              >
                {translate('common.cancel')}
              </Button>
              <Button type="submit" loading={savingHighlight} disabled={savingHighlight}>
                {!savingHighlight ? <Highlighter className="size-4" aria-hidden="true" /> : null}
                {savingHighlight ? translate('common.saving') : translate('materials.highlightSelected')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete material confirmation */}
      <AlertDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteOpen(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate('materials.deleteMaterial')}</AlertDialogTitle>
            <AlertDialogDescription>
              {material.title}. {translate('materials.deleteConfirm')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{translate('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void handleDeleteMaterial();
              }}
            >
              {deleting ? translate('common.deleting') : translate('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
