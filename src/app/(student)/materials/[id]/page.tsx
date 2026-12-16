import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Calendar, CheckCircle2, Clock, FileText, Headphones } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { MaterialWorkspace } from '@/features/materials/components/material-workspace';
import { getMaterialWorkspaceData } from '@/features/materials/data';
import { materialTypeLabelKey } from '@/features/materials/shared';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatDuration, formatMinutes, formatUzDateTime } from '@/lib/utils/date';

export const metadata: Metadata = {
  title: translate('materials.uploadTitle'),
};

export default async function MaterialDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const session = await requireStudent();
  const { id } = await params;
  const { created } = await searchParams;

  const supabase = await createServerSupabaseClient();
  const workspace = await getMaterialWorkspaceData(supabase, session.userId, id);
  if (!workspace) notFound();

  const { material, completion } = workspace;
  const timezone = session.profile.timezone;
  const isPodcast = material.material_type === 'podcast';
  const TypeIcon = isPodcast ? Headphones : FileText;
  const readingMinutes = Math.max(1, Math.ceil(material.word_count / 200));
  const difficulty = Math.min(5, Math.max(1, Math.round(Number(material.difficulty) || 3)));
  const createdFlag = created === '1';

  return (
    <div className="space-y-6">
      <Link
        href="/materials"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-navy"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {translate('materials.backToList')}
      </Link>

      {createdFlag ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-md border border-success/25 bg-success/5 px-4 py-3 text-sm text-success"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="font-medium">{translate('materials.uploaded')}</span>
        </div>
      ) : null}

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isPodcast ? 'gold' : 'blue'}>
            <TypeIcon className="size-3.5" aria-hidden="true" />
            {translate(materialTypeLabelKey(material.material_type))}
          </Badge>
          <Badge variant="blue">{material.cefr_level}</Badge>
          {material.category ? <Badge variant="muted">{material.category}</Badge> : null}
          {completion ? (
            <Badge variant="success">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {translate('materials.completed')}
            </Badge>
          ) : null}
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-navy sm:text-[1.75rem]">
          {material.title}
        </h1>

        {material.description ? (
          <p className="max-w-3xl text-sm leading-6 text-muted-foreground">{material.description}</p>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="size-3.5" aria-hidden="true" />
            {formatUzDateTime(material.created_at, timezone)}
          </span>
          {material.word_count > 0 ? (
            <span className="inline-flex items-center gap-1.5">
              <FileText className="size-3.5" aria-hidden="true" />
              {material.word_count} {translate('common.words')}
            </span>
          ) : null}
          {isPodcast && material.duration_seconds && material.duration_seconds > 0 ? (
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Clock className="size-3.5" aria-hidden="true" />
              {formatDuration(material.duration_seconds)}
            </span>
          ) : null}
          {!isPodcast && material.word_count > 0 ? (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3.5" aria-hidden="true" />
              {translate('materials.readingTime')}: {formatMinutes(readingMinutes)}
            </span>
          ) : null}
          <span>
            {translate('materials.difficulty')}: {translate(`materials.difficulty${difficulty}`)}
          </span>
        </div>
      </header>

      <MaterialWorkspace workspace={workspace} timezone={timezone} />
    </div>
  );
}
