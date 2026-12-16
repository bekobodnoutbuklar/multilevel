'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Mic,
  RotateCcw,
  Square,
  Upload,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { registerSpeakingRecordingAction } from '@/features/speaking/actions';
import {
  ALLOWED_RECORDING_MIME_TYPES,
  MAX_RECORDING_BYTES,
  formatFileSize,
  type AllowedRecordingMime,
} from '@/features/speaking/shared';
import { translate } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import { formatDuration } from '@/lib/utils/date';
import type { SpeakingPrompt } from '@/types/domain';

type Phase = 'idle' | 'preparing' | 'ready' | 'recording' | 'review' | 'uploading' | 'uploaded';

interface RecordedAudio {
  url: string;
  sizeBytes: number;
  mimeType: string;
  durationSeconds: number;
}

const RECORDINGS_BUCKET = 'recordings';
/** MIME types accepted by the private `recordings` bucket. */
const RECORDER_MIME_CANDIDATES = ['audio/webm', 'audio/mp4', 'audio/ogg'] as const;

function isAllowedMime(value: string): value is AllowedRecordingMime {
  return (ALLOWED_RECORDING_MIME_TYPES as readonly string[]).includes(value);
}

/** Strips codec parameters: "audio/webm;codecs=opus" -> "audio/webm". */
function normalizeMime(raw: string): string {
  return (raw.split(';')[0] ?? '').trim().toLowerCase();
}

function pickRecorderMime(): string {
  for (const candidate of RECORDER_MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) return candidate;
    } catch {
      // Try the next candidate.
    }
  }
  return '';
}

function extensionForMime(mime: string): string {
  switch (mime) {
    case 'audio/ogg':
      return 'ogg';
    case 'audio/mp4':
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

function uploadErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'upload_failed':
      return translate('speaking.uploadFailed');
    case 'not_found':
      return translate('errors.notFound');
    case 'invalid':
      return translate('errors.validationError');
    default:
      return translate('errors.generic');
  }
}

interface SpeakingRecorderProps {
  prompt: SpeakingPrompt;
  userId: string;
}

/**
 * Browser audio recorder for speaking practice.
 *
 * Flow: preparation countdown -> explicit start -> recording (auto-stops at the
 * prompt limit) -> local playback review -> upload to the private `recordings`
 * bucket under the student's own folder -> server action verifies the object
 * and registers the submission for human evaluation.
 *
 * Recording bytes never pass through the application server; the server only
 * trusts the object after checking ownership and storage metadata. Audio is
 * never transcribed or scored automatically.
 */
export function SpeakingRecorder({ prompt, userId }: SpeakingRecorderProps) {
  const router = useRouter();
  const preparationSeconds = Math.max(0, Math.round(prompt.preparation_seconds));
  const speakingSeconds = Math.max(1, Math.round(prompt.speaking_seconds));

  const [phase, setPhase] = useState<Phase>('idle');
  const [requestingMic, setRequestingMic] = useState(false);
  const [prepRemaining, setPrepRemaining] = useState(preparationSeconds);
  const [recordElapsed, setRecordElapsed] = useState(0);
  const [recorded, setRecorded] = useState<RecordedAudio | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const runIdRef = useRef(0);
  const requestingMicRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const durationRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const prepTimerRef = useRef<number | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef(0);

  function clearPrepTimer() {
    if (prepTimerRef.current !== null) {
      window.clearInterval(prepTimerRef.current);
      prepTimerRef.current = null;
    }
  }

  function clearRecordTimer() {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  }

  function releaseStream() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function revokePreview() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runIdRef.current += 1;
      if (prepTimerRef.current !== null) window.clearInterval(prepTimerRef.current);
      if (recordTimerRef.current !== null) window.clearInterval(recordTimerRef.current);
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore stop errors during unmount.
        }
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  function stopRecording(runId: number) {
    clearRecordTimer();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        releaseStream();
        if (mountedRef.current && runIdRef.current === runId) {
          setError(translate('errors.generic'));
          setPhase('idle');
        }
      }
    } else {
      releaseStream();
    }
  }

  function startRecording(runId: number) {
    if (runIdRef.current !== runId || !mountedRef.current) return;
    const stream = streamRef.current;
    if (!stream) {
      setError(translate('speaking.micPermissionBody'));
      setPhase('idle');
      return;
    }

    let recorder: MediaRecorder;
    try {
      const preferred = pickRecorderMime();
      recorder = preferred
        ? new MediaRecorder(stream, { mimeType: preferred })
        : new MediaRecorder(stream);
    } catch {
      releaseStream();
      setError(translate('speaking.unsupportedBrowser'));
      setPhase('idle');
      return;
    }

    recorderRef.current = recorder;
    chunksRef.current = [];

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
    };

    recorder.onerror = () => {
      clearRecordTimer();
      releaseStream();
      if (mountedRef.current && runIdRef.current === runId) {
        setError(translate('errors.generic'));
        setPhase('idle');
      }
    };

    recorder.onstop = () => {
      if (runIdRef.current !== runId || !mountedRef.current) {
        releaseStream();
        return;
      }

      const elapsedMs = Date.now() - recordStartRef.current;
      const rawType = recorder.mimeType || pickRecorderMime() || 'audio/webm';
      const baseMime = normalizeMime(rawType);
      if (!isAllowedMime(baseMime)) {
        releaseStream();
        setError(translate('speaking.unsupportedBrowser'));
        setPhase('idle');
        return;
      }

      const blob = new Blob(chunksRef.current, { type: baseMime });
      chunksRef.current = [];

      if (elapsedMs < 800 || blob.size === 0) {
        releaseStream();
        setError(translate('speaking.tooShort'));
        setPhase('idle');
        return;
      }
      if (blob.size > MAX_RECORDING_BYTES) {
        releaseStream();
        setError(translate('speaking.maxSize'));
        setPhase('idle');
        return;
      }

      const durationSeconds = Math.max(
        1,
        Math.min(speakingSeconds, Math.round(elapsedMs / 1000)),
      );
      blobRef.current = blob;
      durationRef.current = durationSeconds;

      revokePreview();
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setRecorded({ url, sizeBytes: blob.size, mimeType: baseMime, durationSeconds });
      setRecordElapsed(durationSeconds);
      releaseStream();
      setPhase('review');
    };

    try {
      recorder.start();
    } catch {
      recorderRef.current = null;
      releaseStream();
      setError(translate('speaking.unsupportedBrowser'));
      setPhase('idle');
      return;
    }

    recordStartRef.current = Date.now();
    setRecordElapsed(0);
    setError(null);
    setPhase('recording');

    recordTimerRef.current = window.setInterval(() => {
      if (runIdRef.current !== runId) return;
      const elapsed = (Date.now() - recordStartRef.current) / 1000;
      setRecordElapsed(Math.min(speakingSeconds, Math.floor(elapsed)));
      if (elapsed >= speakingSeconds) stopRecording(runId);
    }, 250);
  }

  async function beginPreparation() {
    if (requestingMicRef.current) return;
    setError(null);

    if (
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError(translate('speaking.unsupportedBrowser'));
      return;
    }

    const runId = ++runIdRef.current;
    requestingMicRef.current = true;
    setRequestingMic(true);

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      requestingMicRef.current = false;
      if (mountedRef.current && runIdRef.current === runId) {
        setRequestingMic(false);
        setError(translate('speaking.micPermissionBody'));
      }
      return;
    }

    requestingMicRef.current = false;
    if (!mountedRef.current || runIdRef.current !== runId) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    setRequestingMic(false);
    streamRef.current = stream;

    if (preparationSeconds <= 0) {
      setPrepRemaining(0);
      setPhase('ready');
      return;
    }

    setPrepRemaining(preparationSeconds);
    setPhase('preparing');
    const deadline = Date.now() + preparationSeconds * 1000;
    clearPrepTimer();
    prepTimerRef.current = window.setInterval(() => {
      if (!mountedRef.current || runIdRef.current !== runId) return;
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setPrepRemaining(remaining);
      if (remaining <= 0) {
        clearPrepTimer();
        setPhase('ready');
      }
    }, 250);
  }

  function reset() {
    runIdRef.current += 1;
    requestingMicRef.current = false;
    clearPrepTimer();
    clearRecordTimer();
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Ignore stop errors while resetting.
      }
    }
    releaseStream();
    revokePreview();
    blobRef.current = null;
    durationRef.current = 0;
    setRequestingMic(false);
    setRecorded(null);
    setError(null);
    setPrepRemaining(preparationSeconds);
    setRecordElapsed(0);
    setPhase('idle');
  }

  async function uploadRecording() {
    const blob = blobRef.current;
    const durationSeconds = durationRef.current;
    if (!blob || durationSeconds <= 0) return;

    const mime = normalizeMime(blob.type);
    if (!isAllowedMime(mime)) {
      setError(translate('speaking.unsupportedBrowser'));
      return;
    }
    if (blob.size <= 0) {
      setError(translate('errors.fileRejected'));
      return;
    }
    if (blob.size > MAX_RECORDING_BYTES) {
      setError(translate('speaking.maxSize'));
      return;
    }

    const runId = runIdRef.current;
    setError(null);
    setPhase('uploading');

    const extension = extensionForMime(mime);
    const storagePath = `${userId}/speaking/${prompt.id}/${Date.now()}.${extension}`;

    try {
      const supabase = createClient();
      const { error: uploadError } = await supabase.storage
        .from(RECORDINGS_BUCKET)
        .upload(storagePath, blob, { contentType: mime, upsert: false });

      if (uploadError) {
        if (mountedRef.current && runIdRef.current === runId) {
          setError(translate('speaking.uploadFailed'));
          setPhase('review');
        }
        return;
      }

      const result = await registerSpeakingRecordingAction({
        promptId: prompt.id,
        storagePath,
        mimeType: mime,
        sizeBytes: blob.size,
        durationSeconds,
      });

      if (!mountedRef.current || runIdRef.current !== runId) return;
      if (!result.ok) {
        setError(uploadErrorMessage(result.error));
        setPhase('review');
        return;
      }

      revokePreview();
      blobRef.current = null;
      durationRef.current = 0;
      setRecorded(null);
      setRecordElapsed(0);
      setPhase('uploaded');
      router.refresh();
    } catch {
      if (mountedRef.current && runIdRef.current === runId) {
        setError(translate('speaking.uploadFailed'));
        setPhase('review');
      }
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="space-y-4 p-5 sm:p-6">
        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2.5 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="leading-6">{error}</span>
          </div>
        ) : null}

        {phase === 'idle' ? (
          <div className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-navy">
                {translate('speaking.startPreparation')}
              </h2>
              <p className="text-sm leading-6 text-muted-foreground">
                {translate('speaking.startHint')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 font-medium text-navy">
                <Clock className="size-3.5" aria-hidden="true" />
                {translate('speaking.preparation')}: {formatDuration(preparationSeconds)}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 font-medium text-navy">
                <Mic className="size-3.5" aria-hidden="true" />
                {translate('speaking.speakingTime')}: {formatDuration(speakingSeconds)}
              </span>
            </div>
            <div className="rounded-md border border-border bg-mist/40 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {translate('speaking.recordingTips')}
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-navy/80">
                <li>{translate('speaking.tipQuiet')}</li>
                <li>{translate('speaking.tipStructure')}</li>
                <li>{translate('speaking.tipTiming')}</li>
              </ul>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                loading={requestingMic}
                disabled={requestingMic}
                onClick={() => void beginPreparation()}
              >
                {!requestingMic ? <Mic className="size-4" aria-hidden="true" /> : null}
                {requestingMic
                  ? translate('speaking.requestingMic')
                  : translate('speaking.startPreparation')}
              </Button>
              <p className="text-xs text-muted-foreground">{translate('speaking.manualNote')}</p>
            </div>
          </div>
        ) : null}

        {phase === 'preparing' ? (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <span className="inline-flex size-12 items-center justify-center rounded-full bg-gold-50 text-gold-700">
              <Clock className="size-6" aria-hidden="true" />
            </span>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              {translate('speaking.preparation')}
            </p>
            <p className="text-4xl font-semibold tabular-nums tracking-tight text-navy">
              {formatDuration(prepRemaining)}
            </p>
            <p className="max-w-md text-xs leading-5 text-muted-foreground">
              {translate('speaking.tipStructure')}
            </p>
          </div>
        ) : null}

        {phase === 'ready' ? (
          <div className="flex flex-col items-start gap-4">
            <p className="text-sm font-medium text-navy">{translate('speaking.ready')}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" onClick={() => startRecording(runIdRef.current)}>
                <Mic className="size-4" aria-hidden="true" />
                {translate('speaking.startRecording')}
              </Button>
              <span className="text-xs text-muted-foreground">
                {translate('speaking.speakingTime')}: {formatDuration(speakingSeconds)}
              </span>
            </div>
          </div>
        ) : null}

        {phase === 'recording' ? (
          <div className="flex flex-col items-start gap-4">
            <div className="flex items-center gap-2.5 text-sm font-medium text-danger">
              <span className="size-2.5 animate-pulse rounded-full bg-danger" aria-hidden="true" />
              {translate('speaking.recording')}
              <span className="tabular-nums text-navy">
                {formatDuration(recordElapsed)}{' '}
                <span className="text-muted-foreground">/ {formatDuration(speakingSeconds)}</span>
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-mist">
              <div
                className="h-full rounded-full bg-danger transition-all"
                style={{
                  width: `${Math.min(100, Math.round((recordElapsed / speakingSeconds) * 100))}%`,
                }}
              />
            </div>
            <Button
              type="button"
              variant="destructive"
              onClick={() => stopRecording(runIdRef.current)}
            >
              <Square className="size-4" aria-hidden="true" />
              {translate('speaking.stopRecording')}
            </Button>
          </div>
        ) : null}

        {phase === 'review' && recorded ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-navy">
                {translate('speaking.recordingSaved')}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-2.5 py-1 font-medium text-navy tabular-nums">
                  <Clock className="size-3.5" aria-hidden="true" />
                  {formatDuration(recorded.durationSeconds)}
                </span>
                <span className="rounded-full bg-mist px-2.5 py-1 font-medium tabular-nums text-navy">
                  {formatFileSize(recorded.sizeBytes)}
                </span>
              </div>
            </div>
            <audio controls src={recorded.url} className="w-full" />
            <p className="text-xs leading-5 text-muted-foreground">
              {translate('speaking.reviewHint')}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={() => void uploadRecording()}>
                <Upload className="size-4" aria-hidden="true" />
                {translate('speaking.uploadRecording')}
              </Button>
              <Button type="button" variant="outline" onClick={reset}>
                <RotateCcw className="size-4" aria-hidden="true" />
                {translate('speaking.reRecord')}
              </Button>
            </div>
          </div>
        ) : null}

        {phase === 'uploading' ? (
          <div className="flex items-center gap-2.5 py-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            {translate('speaking.uploading')}
          </div>
        ) : null}

        {phase === 'uploaded' ? (
          <div
            role="status"
            className={cn(
              'flex flex-col gap-3 rounded-md border border-success/25 bg-success/5 p-4 text-sm text-success',
            )}
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="font-medium">{translate('speaking.submitted')}</p>
                <p className="text-xs leading-5 text-navy/70">{translate('speaking.manualNote')}</p>
              </div>
            </div>
            <div>
              <Button type="button" variant="outline" size="sm" onClick={reset}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                {translate('speaking.reRecord')}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
