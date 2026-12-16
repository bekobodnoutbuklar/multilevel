import { z } from 'zod';

export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export const PERSONALITY_MODES = ['kind', 'serious', 'cheerful'] as const;

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const availabilityDaySchema = z.object({
  dayOfWeek: z.number().int().min(1).max(7),
  isAvailable: z.boolean(),
  minutes: z.number().int().min(15, 'Kamida 15 daqiqa').max(480, 'Kuniga 480 daqiqadan ko‘p emas'),
  startTime: z.string().regex(timeRegex, 'Vaqtni HH:MM ko‘rinishida kiriting'),
});

export const onboardingSchema = z.object({
  selfAssessedLevel: z.enum(CEFR_LEVELS),
  targetLevel: z.enum(CEFR_LEVELS),
  examDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$|^$/, 'Sanani tanlang'),
  weeklyGoalMinutes: z.number().int().min(60).max(3000),
  personalityMode: z.enum(PERSONALITY_MODES),
  dailyReminderEnabled: z.boolean(),
  reminderTime: z.string().regex(timeRegex, 'Vaqtni HH:MM ko‘rinishida kiriting'),
  availability: z.array(availabilityDaySchema).length(7, 'Barcha kunlar uchun vaqtni belgilang'),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type AvailabilityDayInput = z.infer<typeof availabilityDaySchema>;
