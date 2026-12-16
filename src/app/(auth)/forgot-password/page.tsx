import type { Metadata } from 'next';
import Link from 'next/link';

import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form';

export const metadata: Metadata = {
  title: 'Parolni tiklash',
};

export default function ForgotPasswordPage() {
  return (
    <div>
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-navy">Parolni tiklash</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Pochtangizga tiklash havolasini yuboramiz.
        </p>
      </header>
      <ForgotPasswordForm />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        <Link href="/login" className="font-medium text-academic hover:underline">
          Kirish sahifasiga qaytish
        </Link>
      </p>
    </div>
  );
}
