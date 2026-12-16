import type { Metadata } from 'next';

import { LoginForm } from '@/features/auth/components/login-form';

export const metadata: Metadata = {
  title: 'Kirish',
  description: 'MULTILEVEL hisobingizga kirib, kunlik reja va natijalarni davom ettiring.',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const { notice } = await searchParams;

  return (
    <div>
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-navy">Hisobingizga kiring</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Kunlik rejangiz va natijalaringiz sizni kutmoqda.
        </p>
      </header>
      <LoginForm notice={notice} />
    </div>
  );
}
