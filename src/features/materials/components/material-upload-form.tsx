'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, FileText, Headphones, ShieldCheck, Upload } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { createMaterialAction, type MaterialActionError } from '@/features/materials/actions';
import {
  CEFR_LEVELS,
  DOCUMENT_EXTENSIONS,
  DOCUMENT_MIME,
  MATERIALS_BUCKET,
  MAX_DOCUMENT_BYTES,
  MAX_PODCAST_BYTES,
  RECORDINGS_BUCKET,
  detectDocumentKind,
  formatFileSize,
  podcastExtensionForMime,
  resolvePodcastMime,
  type DocumentKind,
} from '@/features/materials/shared';
import { translate } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/client';
import { countWords } from '@/lib/utils/text';
import type { CefrLevel } from '@/types/domain';

type Mode = 'article' | 'podcast';
type ArticleSource = 'paste' | 'file';

const SELECT_CLASS =
  'flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-navy shadow-sm transition-colors focus-visible:border-academic focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-60';

const PODCAST_FILE_EXTENSION_MIME: Readonly<Record<string, string>> = {
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  mp4: 'audio/mp4',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
};

function materialErrorKey(code: MaterialActionError | undefined): string {
  switch (code) {
    case 'empty_text':
      return 'materials.noText';
    case 'parse_failed':
      return 'materials.parseFailed';
    case 'too_large':
      return 'materials.fileTooLarge';
    case 'upload_failed':
      return 'materials.uploadFailed';
    case 'not_found':
      return 'errors.notFound';
    case 'invalid':
      return 'errors.validationError';
    case 'limit':
      return 'materials.limitReached';
    default:
      return 'errors.generic';
  }
}

/** Resolves a supported podcast MIME type from the File (type or extension). */
function resolvePodcastFileMime(file: File): string | null {
  const byType = resolvePodcastMime(file.type);
  if (byType) return byType;
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const byExtension = PODCAST_FILE_EXTENSION_MIME[extension];
  return byExtension ? resolvePodcastMime(byExtension) : null;
}

function makeToken(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Reads the audio duration locally (best-effort; returns 0 on failure). */
function readAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    let url: string | null = null;
    let timer: number | undefined;
    let settled = false;
    const finish = (value: number): void => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
      resolve(value);
    };
    try {
      url = URL.createObjectURL(file);
      const audio = new Audio();
      timer = window.setTimeout(() => finish(0), 4000);
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => {
        const duration = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
        finish(duration > 0 && duration <= 86_400 ? duration : 0);
      };
      audio.onerror = () => finish(0);
      audio.src = url;
    } catch {
      finish(0);
    }
  });
}

interface MaterialUploadFormProps {
  userId: string;
}

/**
 * Upload form for personal materials.
 *
 * - Articles can be pasted as text or uploaded as PDF/DOCX/TXT. Files go
 *   straight to the private `materials` bucket under the caller's folder; the
 *   server action then extracts the text and validates the object.
 * - Podcasts upload an audio file to the private `recordings` bucket and may
 *   include a manually typed/pasted transcript. No transcription or AI is used.
 */
export function MaterialUploadForm({ userId }: MaterialUploadFormProps) {
  const router = useRouter();

  const [mode, setMode] = useState<Mode>('article');
  const [source, setSource] = useState<ArticleSource>('paste');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [difficulty, setDifficulty] = useState(3);
  const [cefrLevel, setCefrLevel] = useState<CefrLevel>('B2');
  const [sourceUrl, setSourceUrl] = useState('');

  const [text, setText] = useState('');
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [transcript, setTranscript] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchMode = (next: Mode): void => {
    if (submitting || next === mode) return;
    setMode(next);
    setError(null);
  };

  const switchSource = (next: ArticleSource): void => {
    if (submitting || next === source) return;
    setSource(next);
    setError(null);
    setDocumentFile(null);
  };

  const validate = (): string | null => {
    if (!title.trim()) return translate('materials.titleRequired');
    if (mode === 'article') {
      if (source === 'paste') {
        if (!text.trim()) return translate('materials.textRequired');
        return null;
      }
      if (!documentFile) return translate('materials.textRequired');
      if (!detectDocumentKind(documentFile.name, documentFile.type)) {
        return translate('materials.invalidFileType');
      }
      if (documentFile.size <= 0) return translate('materials.parseFailed');
      if (documentFile.size > MAX_DOCUMENT_BYTES) return translate('materials.fileTooLarge');
      return null;
    }
    if (!audioFile) return translate('materials.audioRequired');
    if (!resolvePodcastFileMime(audioFile)) return translate('materials.invalidFileType');
    if (audioFile.size <= 0) return translate('materials.uploadFailed');
    if (audioFile.size > MAX_PODCAST_BYTES) return translate('materials.fileTooLarge');
    return null;
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (submitting) return;
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    setError(null);
    const common = {
      title: title.trim(),
      description: description.trim() || undefined,
      category: category.trim() || undefined,
      difficulty,
      cefrLevel,
      sourceUrl: sourceUrl.trim() || undefined,
    };

    try {
      const supabase = createClient();

      if (mode === 'article') {
        if (source === 'paste') {
          const result = await createMaterialAction({
            ...common,
            materialType: 'article',
            inputKind: 'paste',
            text,
          });
          if (!result.ok || !result.materialId) {
            setError(translate(materialErrorKey(result.error)));
            return;
          }
          router.push(`/materials/${result.materialId}?created=1`);
          router.refresh();
          return;
        }

        if (!documentFile) return;
        const kind = detectDocumentKind(documentFile.name, documentFile.type) as DocumentKind | null;
        if (!kind) {
          setError(translate('materials.invalidFileType'));
          return;
        }
        const storagePath = `${userId}/documents/${makeToken()}.${DOCUMENT_EXTENSIONS[kind]}`;
        const { error: uploadError } = await supabase.storage
          .from(MATERIALS_BUCKET)
          .upload(storagePath, documentFile, {
            contentType: DOCUMENT_MIME[kind],
            upsert: false,
          });
        if (uploadError) {
          setError(translate('materials.uploadFailed'));
          return;
        }

        const result = await createMaterialAction({
          ...common,
          materialType: 'article',
          inputKind: kind,
          storagePath,
          sizeBytes: documentFile.size,
          fileMime: DOCUMENT_MIME[kind],
        });
        if (!result.ok || !result.materialId) {
          setError(translate(materialErrorKey(result.error)));
          return;
        }
        router.push(`/materials/${result.materialId}?created=1`);
        router.refresh();
        return;
      }

      // Podcast: audio + optional manual transcript.
      if (!audioFile) return;
      const mime = resolvePodcastFileMime(audioFile);
      if (!mime) {
        setError(translate('materials.invalidFileType'));
        return;
      }
      const durationSeconds = await readAudioDuration(audioFile);
      const storagePath = `${userId}/materials/${makeToken()}.${podcastExtensionForMime(mime)}`;
      const { error: uploadError } = await supabase.storage
        .from(RECORDINGS_BUCKET)
        .upload(storagePath, audioFile, { contentType: mime, upsert: false });
      if (uploadError) {
        setError(translate('materials.uploadFailed'));
        return;
      }

      const result = await createMaterialAction({
        ...common,
        materialType: 'podcast',
        inputKind: 'audio',
        storagePath,
        sizeBytes: audioFile.size,
        fileMime: mime,
        transcript: transcript.trim() || undefined,
        durationSeconds,
      });
      if (!result.ok || !result.materialId) {
        setError(translate(materialErrorKey(result.error)));
        return;
      }
      router.push(`/materials/${result.materialId}?created=1`);
      router.refresh();
    } catch {
      setError(translate('errors.generic'));
    } finally {
      setSubmitting(false);
    }
  };

  const pastedWords = countWords(text);
  const transcriptWords = countWords(transcript);

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2.5 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="leading-6">{error}</span>
        </div>
      ) : null}

      <Card className="p-5 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            aria-pressed={mode === 'article'}
            disabled={submitting}
            onClick={() => switchMode('article')}
            className={
              mode === 'article'
                ? 'flex items-start gap-3 rounded-lg border-2 border-academic bg-academic/5 p-4 text-left transition-colors'
                : 'flex items-start gap-3 rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-academic/40'
            }
          >
            <span
              className={
                mode === 'article'
                  ? 'inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-academic text-white'
                  : 'inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-mist text-navy'
              }
            >
              <FileText className="size-4" aria-hidden="true" />
            </span>
            <span className="space-y-1">
              <span className="block text-sm font-semibold text-navy">
                {translate('materials.uploadArticle')}
              </span>
              <span className="block text-xs leading-5 text-muted-foreground">
                {translate('materials.articleModeHelp')}
              </span>
            </span>
          </button>

          <button
            type="button"
            aria-pressed={mode === 'podcast'}
            disabled={submitting}
            onClick={() => switchMode('podcast')}
            className={
              mode === 'podcast'
                ? 'flex items-start gap-3 rounded-lg border-2 border-academic bg-academic/5 p-4 text-left transition-colors'
                : 'flex items-start gap-3 rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-academic/40'
            }
          >
            <span
              className={
                mode === 'podcast'
                  ? 'inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-academic text-white'
                  : 'inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-mist text-navy'
              }
            >
              <Headphones className="size-4" aria-hidden="true" />
            </span>
            <span className="space-y-1">
              <span className="block text-sm font-semibold text-navy">
                {translate('materials.uploadPodcast')}
              </span>
              <span className="block text-xs leading-5 text-muted-foreground">
                {translate('materials.podcastModeHelp')}
              </span>
            </span>
          </button>
        </div>

        {mode === 'article' ? (
          <div className="mt-5 space-y-3">
            <div className="inline-flex rounded-md border border-border bg-mist/60 p-1" role="group">
              <button
                type="button"
                aria-pressed={source === 'paste'}
                disabled={submitting}
                onClick={() => switchSource('paste')}
                className={
                  source === 'paste'
                    ? 'rounded-sm bg-card px-3 py-1.5 text-xs font-semibold text-navy shadow-sm'
                    : 'rounded-sm px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-navy'
                }
              >
                {translate('materials.pasteText')}
              </button>
              <button
                type="button"
                aria-pressed={source === 'file'}
                disabled={submitting}
                onClick={() => switchSource('file')}
                className={
                  source === 'file'
                    ? 'rounded-sm bg-card px-3 py-1.5 text-xs font-semibold text-navy shadow-sm'
                    : 'rounded-sm px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-navy'
                }
              >
                {translate('materials.uploadFile')}
              </button>
            </div>

            {source === 'paste' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="material-text">{translate('materials.textContent')}</Label>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {pastedWords} {translate('common.words')}
                  </span>
                </div>
                <Textarea
                  id="material-text"
                  value={text}
                  onChange={(event) => {
                    setText(event.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={translate('materials.pasteOrUpload')}
                  disabled={submitting}
                  className="min-h-[280px] resize-y text-[15px] leading-7"
                />
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="material-document">{translate('materials.uploadFile')}</Label>
                <Input
                  id="material-document"
                  type="file"
                  accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                  disabled={submitting}
                  onChange={(event) => {
                    setDocumentFile(event.target.files?.[0] ?? null);
                    if (error) setError(null);
                  }}
                  className="h-auto cursor-pointer py-2 file:mr-3 file:cursor-pointer file:rounded-md file:bg-mist file:px-3 file:py-1.5 file:text-navy"
                />
                <p className="text-xs leading-5 text-muted-foreground">{translate('materials.fileHelp')}</p>
                {documentFile ? (
                  <p className="text-xs font-medium text-navy">
                    {documentFile.name} · {formatFileSize(documentFile.size)}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">{translate('materials.noFileChosen')}</p>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="material-audio">{translate('materials.audioFile')}</Label>
              <Input
                id="material-audio"
                type="file"
                accept="audio/*,.mp3,.m4a,.mp4,.wav,.ogg,.webm"
                disabled={submitting}
                onChange={(event) => {
                  setAudioFile(event.target.files?.[0] ?? null);
                  if (error) setError(null);
                }}
                className="h-auto cursor-pointer py-2 file:mr-3 file:cursor-pointer file:rounded-md file:bg-mist file:px-3 file:py-1.5 file:text-navy"
              />
              <p className="text-xs leading-5 text-muted-foreground">{translate('materials.audioHelp')}</p>
              {audioFile ? (
                <p className="text-xs font-medium text-navy">
                  {audioFile.name} · {formatFileSize(audioFile.size)}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">{translate('materials.noFileChosen')}</p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="material-transcript">{translate('materials.transcriptOptional')}</Label>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {transcriptWords} {translate('common.words')}
                </span>
              </div>
              <Textarea
                id="material-transcript"
                value={transcript}
                onChange={(event) => setTranscript(event.target.value)}
                placeholder={translate('materials.transcriptPlaceholder')}
                disabled={submitting}
                className="min-h-[180px] resize-y text-sm leading-7"
              />
              <p className="text-xs leading-5 text-muted-foreground">{translate('materials.transcriptHelp')}</p>
            </div>
          </div>
        )}
      </Card>

      <Card className="space-y-4 p-5 sm:p-6">
        <h2 className="text-base font-semibold text-navy">{translate('materials.titleLabel')}</h2>

        <div className="space-y-2">
          <Label htmlFor="material-title">
            {translate('materials.titleLabel')} <span className="text-danger">*</span>
          </Label>
          <Input
            id="material-title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (error) setError(null);
            }}
            maxLength={200}
            disabled={submitting}
            placeholder="Masalan: The future of urban transport"
            autoComplete="off"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="material-description">{translate('materials.descriptionLabel')}</Label>
          <Textarea
            id="material-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={2000}
            disabled={submitting}
            className="min-h-20 resize-y"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="material-category">{translate('materials.category')}</Label>
            <Input
              id="material-category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              maxLength={60}
              disabled={submitting}
              placeholder="general"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="material-difficulty">{translate('materials.difficulty')}</Label>
            <select
              id="material-difficulty"
              value={difficulty}
              disabled={submitting}
              onChange={(event) => setDifficulty(Number(event.target.value))}
              className={SELECT_CLASS}
            >
              {[1, 2, 3, 4, 5].map((value) => (
                <option key={value} value={value}>
                  {value} — {translate(`materials.difficulty${value}`)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="material-cefr">{translate('materials.cefrLevel')}</Label>
            <select
              id="material-cefr"
              value={cefrLevel}
              disabled={submitting}
              onChange={(event) => setCefrLevel(event.target.value as CefrLevel)}
              className={SELECT_CLASS}
            >
              {CEFR_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="material-source">{translate('materials.sourceUrl')}</Label>
            <Input
              id="material-source"
              type="url"
              inputMode="url"
              value={sourceUrl}
              onChange={(event) => setSourceUrl(event.target.value)}
              maxLength={500}
              disabled={submitting}
              placeholder="https://…"
            />
          </div>
        </div>
      </Card>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="inline-flex items-start gap-2 text-xs leading-5 text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
          {translate('materials.privateNote')}
        </p>
        <Button type="submit" loading={submitting} disabled={submitting} className="sm:min-w-44">
          {!submitting ? <Upload className="size-4" aria-hidden="true" /> : null}
          {submitting ? translate('materials.uploading') : translate('materials.save')}
        </Button>
      </div>
    </form>
  );
}
