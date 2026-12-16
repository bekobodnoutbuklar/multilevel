'use client';

import { useState } from 'react';
import { ChevronDown, FileText, Headphones, Info } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils/cn';

interface ListeningPlayerProps {
  audioUrl: string | null;
  transcript: string | null;
  allowTranscript: boolean;
  durationSeconds: number;
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export function ListeningPlayer({
  audioUrl,
  transcript,
  allowTranscript,
  durationSeconds,
}: ListeningPlayerProps) {
  const [open, setOpen] = useState(!audioUrl);

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-navy">
          <Headphones className="size-4 text-academic" aria-hidden="true" />
          Audio
        </h2>
        <Badge variant="muted">{formatDuration(durationSeconds)}</Badge>
      </div>

      {audioUrl ? (
        <audio controls preload="metadata" src={audioUrl} className="mt-3 w-full">
          Brauzeringiz audio ijro etishni qo‘llab-quvvatlamaydi.
        </audio>
      ) : (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-gold-200 bg-gold-50 px-3 py-2 text-xs leading-5 text-gold-700">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Bu material uchun audio fayl hali yuklanmagan. Material transkript
            asosida taqdim etiladi — bu tinglash ko‘nikmasini to‘liq almashtirmaydi,
            lekin savollarni tushunishga yordam beradi.
          </p>
        </div>
      )}

      {transcript ? (
        allowTranscript ? (
          <div className="mt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-controls="listening-transcript"
            >
              <FileText className="size-4" aria-hidden="true" />
              {open ? 'Transkriptni yashirish' : 'Transkriptni ko‘rsatish'}
              <ChevronDown
                className={cn('size-4 transition-transform', open ? 'rotate-180' : '')}
                aria-hidden="true"
              />
            </Button>
            {open ? (
              <div
                id="listening-transcript"
                className="mt-3 max-h-72 overflow-y-auto whitespace-pre-line rounded-md border border-border bg-mist/30 p-3 text-sm leading-6 text-navy/90"
              >
                {transcript}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">
            Transkript bu mashqda yopilgan. Avval audioni tinglab, savollarga javob
            bering.
          </p>
        )
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">
          Transkript mavjud emas.
        </p>
      )}
    </Card>
  );
}
