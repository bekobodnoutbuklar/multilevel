import type { Metadata } from 'next';
import Link from 'next/link';

import { ResetPasswordForm } from '@/features/auth/components/reset-password-form';

export const metadata: Metadata = {
  title: 'Yangi parol o‘rnatish',
};

export default function ResetPasswordPage() {
  return (
    <div>
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-navy">Yangi parol o‘rnatish</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Kamida 8 belgi, kamida bitta harf va bitta raqam.
        </p>
      </header>
      <ResetPasswordForm />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        <Link href="/login" className="font-medium text-academic hover:underline">
          Kirish sahifasiga qaytish
        </Link>
      </p>
    </div>
  );
}
