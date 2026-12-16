'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Mic, Square, Upload } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { registerSpeakingRecordingAction } from '@/features/diagnostic/actions';
import type { SpeakingSectionView } from '@/features/diagnostic/types';
import { translate } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/client';
import { formatDuration } from '@/lib/utils/date';

type Phase = 'idle' | 'recording' | 'ready' | 'uploading' | 'uploaded' | 'error';

const MAX_BYTES = 26_214_400;

export function SpeakingPanel({
  prompt,
  attemptId,
  userId,
  initiallyUploaded,
  onUploaded,
}: {
  prompt: SpeakingSectionView;
  attemptId: string;
  userId: string;
  initiallyUploaded: boolean;
  onUploaded: (path: string) => void;
}) {
  const [phase, setPhase] = useState<Phase>(initiallyUploaded ? 'uploaded' : 'idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const tickRef = useRef<number | null>(null);
  const startedRef = useRef<number>(0);
  const previewRef = useRef<string | null>(null);

  function clearTick() {
    if (tickRef.current !== null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
  }

  function releaseStream() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  useEffect(() => {
    return () => {
      clearTick();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      releaseStream();
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  function stopRecording() {
    clearTick();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      releaseStream();
    }
  }

  async function startRecording() {
    setError(null);

    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError(translate('diagnostic.micUnsupported'));
      setPhase('error');
      return;
    }

    if (typeof MediaRecorder === 'undefined') {
      setError(translate('diagnostic.micUnsupported'));
      setPhase('error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        blobRef.current = blob;
        if (previewRef.current) URL.revokeObjectURL(previewRef.current);
        const url = URL.createObjectURL(blob);
        previewRef.current = url;
        setPreviewUrl(url);
        setPhase('ready');
        releaseStream();
      };

      recorder.start();
      startedRef.current = Date.now();
      setSeconds(0);
      setPhase('recording');

      tickRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedRef.current) / 1000);
        setSeconds(elapsed);
        if (elapsed >= prompt.speakingSeconds) stopRecording();
      }, 250);
    } catch {
      releaseStream();
      setError(translate('diagnostic.micDenied'));
      setPhase('error');
    }
  }

  async function upload(source: Blob, durationSeconds: number) {
    setError(null);
    setPhase('uploading');

    const type = source.type || 'audio/webm';
    const extension = type.includes('mp4')
      ? 'm4a'
      : type.includes('ogg')
        ? 'ogg'
        : type.includes('mpeg')
          ? 'mp3'
          : type.includes('wav')
            ? 'wav'
            : 'webm';

    const path = `${userId}/diagnostic/${attemptId}/${Date.now()}.${extension}`;

    try {
      const supabase = createClient();
      const { error: uploadError } = await supabase.storage
        .from('recordings')
        .upload(path, source, { contentType: type, upsert: false });

      if (uploadError) {
        setError(translate('diagnostic.uploadFailed'));
        setPhase('error');
        return;
      }

      const result = await registerSpeakingRecordingAction({
        attemptId,
        promptId: prompt.id,
        storagePath: path,
        mimeType: type,
        sizeBytes: source.size,
        durationSeconds,
      });

      if (result.error) {
        setError(result.error);
        setPhase('error');
        return;
      }

      onUploaded(path);
      setPhase('uploaded');
    } catch {
      setError(translate('diagnostic.uploadFailed'));
      setPhase('error');
    }
  }

  function reset() {
    setPhase('idle');
    setSeconds(0);
    setError(null);
    setPreviewUrl(null);
    blobRef.current = null;
  }

  async function onFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError(translate('errors.fileRejected'));
      setPhase('error');
      return;
    }
    if (!file.type.startsWith('audio/')) {
      setError(translate('errors.fileRejected'));
      setPhase('error');
      return;
    }
    await upload(file, 0);
  }

  return (
    <div className="rounded-lg border border-border bg-white p-4">
      {phase === 'uploaded' ? (
        <div className="flex items-start gap-3 rounded-md bg-success/5 p-3 text-sm text-success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-medium">Yozuv yuklandi</p>
            <p className="mt-0.5 text-xs text-success/90">
              Yozuv administrator tekshiruviga yuboriladi. Qayta yozish uchun quyidagi tugmani
              bosing.
            </p>
            <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={reset}>
              Qayta yozish
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mb-3 flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {phase === 'recording' ? (
        <div className="flex flex-col items-start gap-3">
          <div className="flex items-center gap-2 text-sm font-medium text-danger">
            <span className="size-2.5 animate-pulse rounded-full bg-danger" aria-hidden="true" />
            Yozilmoqda · {formatDuration(seconds)} / {formatDuration(prompt.speakingSeconds)}
          </div>
          <Button type="button" variant="destructive" onClick={stopRecording}>
            <Square className="size-4" aria-hidden="true" />
            To‘xtatish
          </Button>
        </div>
      ) : null}

      {phase === 'ready' ? (
        <div className="space-y-3">
          {previewUrl ? <audio controls src={previewUrl} className="w-full" /> : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={() => {
                if (blobRef.current) void upload(blobRef.current, seconds);
              }}
            >
              <Upload className="size-4" aria-hidden="true" />
              Yuklash
            </Button>
            <Button type="button" variant="outline" onClick={reset}>
              Qayta yozish
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Davomiylik: {formatDuration(seconds)}. Yuklashdan oldin tinglab ko‘ring.
          </p>
        </div>
      ) : null}

      {phase === 'uploading' ? (
        <p className="text-sm text-muted-foreground">Yuklanmoqda…</p>
      ) : null}

      {phase === 'idle' || phase === 'error' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={startRecording}>
              <Mic className="size-4" aria-hidden="true" />
              Yozishni boshlash
            </Button>
          </div>
          <div>
            <label htmlFor={`speaking-file-${prompt.id}`} className="text-xs font-medium text-navy">
              Yoki tayyor audio fayl yuklang
            </label>
            <Input
              id={`speaking-file-${prompt.id}`}
              type="file"
              accept="audio/*"
              className="mt-1.5 max-w-sm text-xs file:mr-2 file:rounded file:border-0 file:bg-mist file:px-2 file:py-1 file:text-xs"
              onChange={onFileChange}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Maksimal hajm 25 MB. Maksimal davomiylik {formatDuration(prompt.speakingSeconds)}.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
