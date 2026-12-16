import { z } from 'zod';

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Elektron pochtani kiriting')
  .email('To‘g‘ri elektron pochta kiriting')
  .max(254);

export const passwordSchema = z
  .string()
  .min(8, 'Parol kamida 8 belgidan iborat bo‘lishi kerak')
  .max(72, 'Parol 72 belgidan oshmasligi kerak')
  .regex(/[A-Za-z]/, 'Parolda kamida bitta harf bo‘lishi kerak')
  .regex(/[0-9]/, 'Parolda kamida bitta raqam bo‘lishi kerak');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Parolni kiriting').max(72),
});

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Ism kamida 2 belgidan iborat bo‘lishi kerak')
      .max(120, 'Ism juda uzun'),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Parolni tasdiqlang'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Parollar mos kelmadi',
  });

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Parolni tasdiqlang'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Parollar mos kelmadi',
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
