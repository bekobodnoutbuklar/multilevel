import type { Metadata } from 'next';
import Link from 'next/link';
import { FolderOpen, Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { MaterialsList } from '@/features/materials/components/materials-list';
import { listMaterials } from '@/features/materials/data';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: translate('materials.title'),
};

export default async function MaterialsPage() {
  const session = await requireStudent();
  const supabase = await createServerSupabaseClient();
  const materials = await listMaterials(supabase, session.userId);

  return (
    <div className="space-y-6">
      <PageHeader
        title={translate('materials.title')}
        description={translate('materials.subtitle')}
        action={
          <Button asChild>
            <Link href="/materials/upload">
              <Plus className="size-4" aria-hidden="true" />
              {translate('materials.upload')}
            </Link>
          </Button>
        }
      />

      {materials.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title={translate('materials.noMaterials')}
          description={translate('materials.privateNote')}
          action={
            <Button asChild>
              <Link href="/materials/upload">
                <Plus className="size-4" aria-hidden="true" />
                {translate('materials.upload')}
              </Link>
            </Button>
          }
        />
      ) : (
        <MaterialsList materials={materials} timezone={session.profile.timezone} />
      )}
    </div>
  );
}
