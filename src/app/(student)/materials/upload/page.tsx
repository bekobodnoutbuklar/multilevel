import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { PageHeader } from '@/components/ui/page-header';
import { MaterialUploadForm } from '@/features/materials/components/material-upload-form';
import { requireStudent } from '@/lib/auth/session';
import { translate } from '@/lib/i18n';

export const metadata: Metadata = {
  title: translate('materials.uploadTitle'),
};

export default async function MaterialUploadPage() {
  const session = await requireStudent();

  return (
    <div className="space-y-6">
      <Link
        href="/materials"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-navy"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {translate('materials.backToList')}
      </Link>

      <PageHeader
        title={translate('materials.uploadTitle')}
        description={translate('materials.uploadSubtitle')}
      />

      <MaterialUploadForm userId={session.userId} />
    </div>
  );
}
