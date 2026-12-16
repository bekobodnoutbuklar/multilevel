import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarDays, Mail, Settings, Target } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { ProfileForm } from '@/features/profile/components/profile-form';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { formatUzDate } from '@/lib/utils/date';

export const metadata: Metadata = {
  title: translate('profile.title'),
};

function initialsOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export default async function ProfilePage() {
  const session = await requireStudent();
  const { profile, target, isAdmin } = session;
  const targetLevel = target?.target_level ?? 'B2';

  return (
    <div className="space-y-6">
      <PageHeader
        title={translate('profile.title')}
        description={translate('profile.subtitle')}
        action={
          <Button asChild variant="outline">
            <Link href="/settings">
              <Settings className="size-4" aria-hidden="true" />
              {translate('settings.title')}
            </Link>
          </Button>
        }
      />

      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span
              className="flex size-14 shrink-0 items-center justify-center rounded-full bg-navy text-lg font-semibold text-white"
              aria-hidden="true"
            >
              {initialsOf(profile.full_name) || 'M'}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold tracking-tight text-navy">
                {profile.full_name}
              </h2>
              <p className="mt-0.5 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{session.email ?? profile.email}</span>
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge variant="blue">
                  {translate('profile.targetLevel')}: {targetLevel}
                </Badge>
                {isAdmin ? <Badge variant="gold">{translate('admin.role')}: admin</Badge> : null}
              </div>
            </div>
          </div>
          <dl className="grid shrink-0 grid-cols-1 gap-2 text-xs text-muted-foreground sm:text-right">
            <div className="inline-flex items-center gap-1.5 sm:justify-end">
              <CalendarDays className="size-3.5" aria-hidden="true" />
              <dt>{translate('profile.joinedAt')}:</dt>
              <dd className="font-medium text-navy">{formatUzDate(profile.created_at)}</dd>
            </div>
            <div className="inline-flex items-center gap-1.5 sm:justify-end">
              <Target className="size-3.5" aria-hidden="true" />
              <dt>{translate('profile.level')}:</dt>
              <dd className="font-medium text-navy">{target?.current_level ?? '—'}</dd>
            </div>
          </dl>
        </div>
        <p className="mt-4 border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
          {translate('profile.currentLevelAuto')}
        </p>
      </Card>

      <ProfileForm
        initialFullName={profile.full_name}
        initialTargetLevel={targetLevel}
        initialExamDate={target?.exam_date ?? null}
        initialWeeklyGoalMinutes={target?.weekly_goal_minutes ?? 300}
      />
    </div>
  );
}
