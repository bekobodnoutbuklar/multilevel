'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { signInAction } from '@/features/auth/actions';
import { loginSchema, type LoginInput } from '@/lib/validation/auth';

export function LoginForm({ notice }: { notice?: string }) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    const result = await signInAction(values);
    if (result?.error) setServerError(result.error);
  });

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {notice === 'password_updated' ? (
        <p className="rounded-md border border-success/20 bg-success/10 px-3 py-2 text-sm text-success">
          Parol yangilandi. Endi yangi parol bilan kiring.
        </p>
      ) : null}

      {serverError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="email">Elektron pochta</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="ism@example.com"
          aria-invalid={Boolean(errors.email)}
          {...register('email')}
        />
        {errors.email ? <p className="text-xs text-danger">{errors.email.message}</p> : null}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Parol</Label>
          <Link href="/forgot-password" className="text-xs font-medium text-academic hover:underline">
            Parolni unutdingizmi?
          </Link>
        </div>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          aria-invalid={Boolean(errors.password)}
          {...register('password')}
        />
        {errors.password ? <p className="text-xs text-danger">{errors.password.message}</p> : null}
      </div>

      <Button type="submit" className="w-full" loading={isSubmitting}>
        Kirish
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Hisobingiz yo‘qmi?{' '}
        <Link href="/register" className="font-medium text-academic hover:underline">
          Ro‘yxatdan o‘tish
        </Link>
      </p>
    </form>
  );
}
