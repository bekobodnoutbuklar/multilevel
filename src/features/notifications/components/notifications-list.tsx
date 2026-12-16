'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Award,
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Flame,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from '@/features/notifications/actions';
import { translate } from '@/lib/i18n';
import { cn } from '@/lib/utils/cn';
import { formatUzDateTime } from '@/lib/utils/date';
import type { NotificationRow } from '@/types/domain';

type FilterValue = 'all' | 'unread';

const TYPE_META: Record<NotificationRow['type'], { icon: LucideIcon; labelKey: string; tone: string }> = {
  system: { icon: Bell, labelKey: 'notifications.typeSystem', tone: 'bg-mist text-navy' },
  evaluation: {
    icon: ClipboardCheck,
    labelKey: 'notifications.typeEvaluation',
    tone: 'bg-academic/10 text-academic',
  },
  schedule: {
    icon: CalendarClock,
    labelKey: 'notifications.typeSchedule',
    tone: 'bg-gold-50 text-gold-700',
  },
  streak: { icon: Flame, labelKey: 'notifications.typeStreak', tone: 'bg-success/10 text-success' },
  achievement: {
    icon: Award,
    labelKey: 'notifications.typeAchievement',
    tone: 'bg-gold-50 text-gold-700',
  },
};

/** Only internal application links may be followed from notification rows. */
function safeInternalLink(link: string | null): string | null {
  if (!link) return null;
  const trimmed = link.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  return trimmed;
}

interface NotificationsListProps {
  notifications: NotificationRow[];
  timezone: string;
}

/**
 * Student notification inbox: filter unread, mark one or all as read and open
 * the linked page. Marking read happens through server actions with ownership
 * checks; nothing here writes directly to the database.
 */
export function NotificationsList({ notifications, timezone }: NotificationsListProps) {
  const router = useRouter();
  const [filter, setFilter] = useState<FilterValue>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.read_at).length,
    [notifications],
  );

  const visible = useMemo(
    () => (filter === 'unread' ? notifications.filter((item) => !item.read_at) : notifications),
    [filter, notifications],
  );

  const runMarkRead = async (id: string): Promise<boolean> => {
    setError(null);
    const result = await markNotificationReadAction(id);
    if (!result.ok) {
      setError(translate('errors.generic'));
      return false;
    }
    return true;
  };

  const handleMarkRead = async (id: string): Promise<void> => {
    if (busyId) return;
    setBusyId(id);
    try {
      await runMarkRead(id);
      router.refresh();
    } catch {
      setError(translate('errors.generic'));
    } finally {
      setBusyId(null);
    }
  };

  const handleOpen = async (item: NotificationRow): Promise<void> => {
    const link = safeInternalLink(item.link);
    if (!link) return;
    if (busyId) return;
    if (!item.read_at) {
      setBusyId(item.id);
      try {
        await runMarkRead(item.id);
      } catch {
        // Navigating is still useful even if marking read failed.
      } finally {
        setBusyId(null);
      }
    }
    router.push(link);
    router.refresh();
  };

  const handleMarkAll = async (): Promise<void> => {
    if (markingAll) return;
    setMarkingAll(true);
    setError(null);
    try {
      const result = await markAllNotificationsReadAction();
      if (!result.ok) {
        setError(translate('errors.generic'));
        return;
      }
      router.refresh();
    } catch {
      setError(translate('errors.generic'));
    } finally {
      setMarkingAll(false);
    }
  };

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
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={translate('common.filter')}>
          <button
            type="button"
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              filter === 'all'
                ? 'border-navy bg-navy text-white'
                : 'border-border bg-card text-navy hover:border-academic/40 hover:text-academic',
            )}
          >
            {translate('notifications.filterAll')}
            <span className="tabular-nums opacity-70">{notifications.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            aria-pressed={filter === 'unread'}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              filter === 'unread'
                ? 'border-navy bg-navy text-white'
                : 'border-border bg-card text-navy hover:border-academic/40 hover:text-academic',
            )}
          >
            {translate('notifications.filterUnread')}
            <span className="tabular-nums opacity-70">{unreadCount}</span>
          </button>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={markingAll}
          disabled={markingAll || unreadCount === 0}
          onClick={() => void handleMarkAll()}
        >
          {!markingAll ? <CheckCheck className="size-4" aria-hidden="true" /> : null}
          {translate('notifications.markAllRead')}
        </Button>
      </div>

      {visible.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm font-medium text-navy">
            {filter === 'unread' && notifications.length > 0
              ? translate('notifications.allRead')
              : translate('notifications.empty')}
          </p>
          {filter === 'unread' && notifications.length > 0 ? null : (
            <p className="mt-1 text-sm text-muted-foreground">{translate('notifications.emptyBody')}</p>
          )}
        </Card>
      ) : (
        <ul className="space-y-3">
          {visible.map((item) => {
            const meta = TYPE_META[item.type] ?? TYPE_META.system;
            const Icon = meta.icon;
            const link = safeInternalLink(item.link);
            const unread = !item.read_at;
            const busy = busyId === item.id;

            return (
              <li key={item.id}>
                <Card
                  className={cn(
                    'p-4 sm:p-5',
                    unread ? 'border-academic/30 bg-card' : 'bg-card/70',
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        'inline-flex size-9 shrink-0 items-center justify-center rounded-md',
                        meta.tone,
                      )}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {unread ? (
                          <span
                            className="inline-block size-2 rounded-full bg-academic"
                            aria-label={translate('notifications.unread')}
                          />
                        ) : null}
                        <Badge variant="muted">{translate(meta.labelKey)}</Badge>
                        <span className="text-xs text-muted-foreground">
                          {formatUzDateTime(item.created_at, timezone)}
                        </span>
                      </div>

                      <h2
                        className={cn(
                          'mt-1.5 text-sm leading-6',
                          unread ? 'font-semibold text-navy' : 'font-medium text-navy/80',
                        )}
                      >
                        {item.title}
                      </h2>
                      {item.body ? (
                        <p className="mt-1 whitespace-pre-line text-sm leading-6 text-muted-foreground">
                          {item.body}
                        </p>
                      ) : null}

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {link ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => void handleOpen(item)}
                          >
                            <ExternalLink className="size-3.5" aria-hidden="true" />
                            {translate('notifications.open')}
                          </Button>
                        ) : null}
                        {unread ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            loading={busy}
                            disabled={busy}
                            onClick={() => void handleMarkRead(item.id)}
                          >
                            {!busy ? <CheckCircle2 className="size-3.5" aria-hidden="true" /> : null}
                            {translate('notifications.markRead')}
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {translate('notifications.read')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
