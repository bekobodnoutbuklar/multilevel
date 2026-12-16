import type { Metadata } from 'next';
import Link from 'next/link';
import { MailCheck } from 'lucide-react';

import { VerifyEmailPanel } from '@/features/auth/components/verify-email-panel';

export const metadata: Metadata = {
  title: 'Pochtangizni tasdiqlang',
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const { email } = await searchParams;

  return (
    <div>
      <header className="mb-8">
        <span className="mb-4 flex size-11 items-center justify-center rounded-full bg-success/10 text-success">
          <MailCheck className="size-5" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight text-navy">Pochtangizni tasdiqlang</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {email ? (
            <>
              <span className="font-medium text-navy">{email}</span> manziliga tasdiqlash havolasi
              yuborildi. Havolani bosib, hisobingizni faollashtiring.
            </>
          ) : (
            'Ro‘yxatdan o‘tishda ko‘rsatgan pochtangizga tasdiqlash havolasi yuborildi.'
          )}
        </p>
      </header>

      <VerifyEmailPanel email={email ?? ''} />

      <p className="mt-6 text-center text-sm text-muted-foreground">
        <Link href="/login" className="font-medium text-academic hover:underline">
          Kirish sahifasiga qaytish
        </Link>
      </p>
    </div>
  );
}
