import { AppShell } from '@/components/layout/app-shell';
import { requireStudent } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const session = await requireStudent();
  const supabase = await createServerSupabaseClient();

  const { count } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', session.userId)
    .is('read_at', null);

  return (
    <AppShell
      fullName={session.profile.full_name}
      email={session.email ?? session.profile.email}
      avatarUrl={session.profile.avatar_url}
      isAdmin={session.isAdmin}
      unreadCount={count ?? 0}
    >
      {children}
    </AppShell>
  );
}
