import type { Metadata } from 'next';

import { RegisterForm } from '@/features/auth/components/register-form';

export const metadata: Metadata = {
  title: 'Ro‘yxatdan o‘tish',
  description: 'Bepul MULTILEVEL hisobini yarating va diagnostikadan boshlang.',
};

export default function RegisterPage() {
  return (
    <div>
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-navy">Hisob yaratish</h1>
        <p className="mt-2 text-sm text-muted-foreground">Bepul. Cheklovsiz. Doimiy.</p>
      </header>
      <RegisterForm />
    </div>
  );
}
