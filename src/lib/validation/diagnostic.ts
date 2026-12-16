import { z } from 'zod';

export const diagnosticAnswerSchema = z.object({
  attemptId: z.string().uuid(),
  questionId: z.string().uuid(),
  skill: z.enum(['reading', 'listening']),
  selectedOptionIds: z.array(z.string().max(80)).max(20).default([]),
  answerText: z.string().max(600).default(''),
});

export const diagnosticWritingSchema = z.object({
  attemptId: z.string().uuid(),
  content: z.string().max(40_000),
  timeSpentSeconds: z.number().int().min(0).max(14_400),
});

export const diagnosticSpeakingSchema = z.object({
  attemptId: z.string().uuid(),
  promptId: z.string().uuid(),
  storagePath: z.string().min(8).max(500),
  mimeType: z.string().min(3).max(120),
  sizeBytes: z.number().int().positive().max(26_214_400),
  durationSeconds: z.number().int().min(0).max(900),
});

export const diagnosticSubmitSchema = z.object({
  attemptId: z.string().uuid(),
  writingText: z.string().max(40_000).optional(),
  timeSpentSeconds: z.number().int().min(0).max(14_400).optional(),
});

export type DiagnosticAnswerInput = z.infer<typeof diagnosticAnswerSchema>;
export type DiagnosticWritingInput = z.infer<typeof diagnosticWritingSchema>;
export type DiagnosticSpeakingInput = z.infer<typeof diagnosticSpeakingSchema>;
