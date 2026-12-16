'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  FolderOpen,
  Headphones,
  Search,
  Trash2,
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
import { Input } from '@/components/ui/input';
import { deleteMaterialAction } from '@/features/materials/actions';
import { materialTypeLabelKey, type MaterialSummary } from '@/features/materials/shared';
import { translate } from '@/lib/i18n';
import { formatMinutes, formatUzDateTime } from '@/lib/utils/date';

type TypeFilter = 'all' | 'article' | 'podcast';

interface MaterialsListProps {
  materials: MaterialSummary[];
  timezone: string;
}

function deleteErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'not_found':
      return translate('errors.notFound');
    case 'invalid':
      return translate('errors.validationError');
    default:
      return translate('errors.generic');
  }
}

/**
 * Client list for the student's own materials: search + type filter, cards
 * with completion state, and confirmed deletion.
 */
export function MaterialsList({ materials, timezone }: MaterialsListProps) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [deleteTarget, setDeleteTarget] = useState<MaterialSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const counts = useMemo(
    () => ({
      all: materials.length,
      article: materials.filter((item) => item.material.material_type === 'article').length,
      podcast: materials.filter((item) => item.material.material_type === 'podcast').length,
    }),
    [materials],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return materials.filter((item) => {
      const { material } = item;
      if (typeFilter !== 'all' && material.material_type !== typeFilter) return false;
      if (!needle) return true;
      return (
        material.title.toLowerCase().includes(needle) ||
        (material.description ?? '').toLowerCase().includes(needle) ||
        material.category.toLowerCase().includes(needle)
      );
    });
  }, [materials, query, typeFilter]);

  const handleDelete = async (): Promise<void> => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const result = await deleteMaterialAction(deleteTarget.material.id);
      if (!result.ok) {
        setError(deleteErrorMessage(result.error));
        setDeleteTarget(null);
        return;
      }
      setDeleteTarget(null);
      router.refresh();
    } catch {
      setError(translate('errors.generic'));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const filterButtons: Array<{ value: TypeFilter; label: string; count: number }> = [
    { value: 'all', label: translate('common.all'), count: counts.all },
    { value: 'article', label: translate('materials.uploadArticle'), count: counts.article },
    { value: 'podcast', label: translate('materials.uploadPodcast'), count: counts.podcast },
  ];

  return (
    <div className="space-y-5">
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2.5 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={translate('materials.searchList')}
            aria-label={translate('materials.searchList')}
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={translate('materials.typeFilter')}>
          {filterButtons.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setTypeFilter(item.value)}
              aria-pressed={typeFilter === item.value}
              className={
                typeFilter === item.value
                  ? 'inline-flex items-center gap-1.5 rounded-full border border-navy bg-navy px-3 py-1.5 text-xs font-medium text-white'
                  : 'inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-navy hover:border-academic/40 hover:text-academic'
              }
            >
              {item.label}
              <span className="tabular-nums opacity-70">{item.count}</span>
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-muted-foreground">{translate('materials.searchNoMatches')}</p>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map(({ material, completion }) => {
            const isPodcast = material.material_type === 'podcast';
            const TypeIcon = isPodcast ? Headphones : FileText;
            const estimatedMinutes = Math.max(1, Math.ceil(material.word_count / 200));

            return (
              <Card key={material.id} className="flex flex-col p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={isPodcast ? 'gold' : 'blue'}>
                    <TypeIcon className="size-3.5" aria-hidden="true" />
                    {translate(materialTypeLabelKey(material.material_type))}
                  </Badge>
                  <Badge variant="muted">{material.cefr_level}</Badge>
                  {completion ? (
                    <Badge variant="success">
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      {translate('materials.completed')}
                    </Badge>
                  ) : null}
                </div>

                <h2 className="mt-3 text-lg font-semibold tracking-tight text-navy">
                  <Link href={`/materials/${material.id}`} className="hover:text-academic">
                    {material.title}
                  </Link>
                </h2>
                {material.description ? (
                  <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">
                    {material.description}
                  </p>
                ) : null}

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="size-3.5" aria-hidden="true" />
                    {formatUzDateTime(material.created_at, timezone)}
                  </span>
                  {material.word_count > 0 ? (
                    <>
                      <span className="inline-flex items-center gap-1.5">
                        <FileText className="size-3.5" aria-hidden="true" />
                        {material.word_count} {translate('common.words')}
                      </span>
                      {!isPodcast ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="size-3.5" aria-hidden="true" />
                          {translate('materials.readingTime')}: {formatMinutes(estimatedMinutes)}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span className="text-gold-700">{translate('materials.noTranscript')}</span>
                  )}
                  {completion && completion.minutes_spent > 0 ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="size-3.5" aria-hidden="true" />
                      {formatMinutes(completion.minutes_spent)}
                    </span>
                  ) : null}
                </div>

                <div className="mt-5 flex flex-auto items-end justify-between gap-3 border-t border-border pt-4">
                  <span className="text-xs text-muted-foreground">{material.category}</span>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/materials/${material.id}`}>
                        <FolderOpen className="size-4" aria-hidden="true" />
                        {translate('materials.openMaterial')}
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-danger hover:bg-danger/10 hover:text-danger"
                      aria-label={`${translate('materials.deleteMaterial')}: ${material.title}`}
                      onClick={() => setDeleteTarget({ material, completion })}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate('materials.deleteMaterial')}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget ? `${deleteTarget.material.title}. ` : ''}
              {translate('materials.deleteConfirm')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{translate('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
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
