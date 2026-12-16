import type { Metadata } from 'next';

import { PageHeader } from '@/components/ui/page-header';
import { NotificationsList } from '@/features/notifications/components/notifications-list';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { NotificationRow } from '@/types/domain';

export const metadata: Metadata = {
  title: translate('notifications.title'),
};

export default async function NotificationsPage() {
  const session = await requireStudent();
  const supabase = await createServerSupabaseClient();

  const { data } = await supabase
    .from('notifications')
    .select('id, user_id, type, title, body, link, read_at, created_at')
    .eq('user_id', session.userId)
    .order('created_at', { ascending: false })
    .limit(100);

  const notifications = (data ?? []) as unknown as NotificationRow[];

  return (
    <div className="space-y-6">
      <PageHeader
        title={translate('notifications.title')}
        description={translate('notifications.subtitle')}
      />
      <NotificationsList notifications={notifications} timezone={session.profile.timezone} />
    </div>
  );
}
