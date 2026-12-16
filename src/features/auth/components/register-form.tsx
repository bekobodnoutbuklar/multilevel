'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { signUpAction } from '@/features/auth/actions';
import { registerSchema, type RegisterInput } from '@/lib/validation/auth';

export function RegisterForm() {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    const result = await signUpAction(values);
    if (result?.error) setServerError(result.error);
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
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
        <Label htmlFor="fullName">To‘liq ism</Label>
        <Input
          id="fullName"
          autoComplete="name"
          placeholder="Ism va familiya"
          aria-invalid={Boolean(errors.fullName)}
          {...register('fullName')}
        />
        {errors.fullName ? <p className="text-xs text-danger">{errors.fullName.message}</p> : null}
      </div>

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
        <Label htmlFor="password">Parol</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.password)}
          {...register('password')}
        />
        {errors.password ? (
          <p className="text-xs text-danger">{errors.password.message}</p>
        ) : (
          <p className="text-xs text-muted-foreground">Kamida 8 belgi, harf va raqam.</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Parolni tasdiqlang</Label>
        <Input
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.confirmPassword)}
          {...register('confirmPassword')}
        />
        {errors.confirmPassword ? (
          <p className="text-xs text-danger">{errors.confirmPassword.message}</p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" loading={isSubmitting}>
        Hisob yaratish
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Hisobingiz bormi?{' '}
        <Link href="/login" className="font-medium text-academic hover:underline">
          Kirish
        </Link>
      </p>

      <p className="pt-1 text-center text-[11px] leading-5 text-muted-foreground">
        Ro‘yxatdan o‘tish bilan siz platformaning ta’lim maqsadlariga rozilik bildirasiz. Administrator
        hisoblari faqat server tomonida tayinlanadi.
      </p>
    </form>
  );
}
