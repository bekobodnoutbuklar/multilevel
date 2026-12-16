import 'server-only';

import { hasServiceRole } from '@/lib/config/env';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Sm2Config } from '@/lib/vocabulary/sm2';

export interface VocabularyTargets {
  newTarget: number;
  reviewTarget: number;
}

export const DEFAULT_VOCABULARY_TARGETS: VocabularyTargets = {
  newTarget: 10,
  reviewTarget: 10,
};

function readNumber(value: unknown, min: number, max: number): number | undefined {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) return undefined;
  return number;
}

/** Parses the `sm2_settings` JSON blob, ignoring invalid or out-of-range fields. */
export function parseSm2Config(value: unknown): Partial<Sm2Config> {
  if (!value || typeof value !== 'object') return {};
  const record = value as Record<string, unknown>;
  const result: Partial<Sm2Config> = {};

  const initialEase = readNumber(record.initialEase, 1.3, 5);
  if (initialEase !== undefined) result.initialEase = initialEase;
  const minEase = readNumber(record.minEase, 1.3, 5);
  if (minEase !== undefined) result.minEase = minEase;
  const maxEase = readNumber(record.maxEase, 1.3, 5);
  if (maxEase !== undefined) result.maxEase = maxEase;
  const easyBonus = readNumber(record.easyBonus, 1, 3);
  if (easyBonus !== undefined) result.easyBonus = easyBonus;
  const hardPenalty = readNumber(record.hardPenalty, 0, 1);
  if (hardPenalty !== undefined) result.hardPenalty = hardPenalty;
  const lapsePenalty = readNumber(record.lapsePenalty, 0, 1);
  if (lapsePenalty !== undefined) result.lapsePenalty = lapsePenalty;
  const graduatingInterval = readNumber(record.graduatingInterval, 1, 60);
  if (graduatingInterval !== undefined) result.graduatingInterval = Math.round(graduatingInterval);
  const masteredIntervalDays = readNumber(record.masteredIntervalDays, 1, 365);
  if (masteredIntervalDays !== undefined) {
    result.masteredIntervalDays = Math.round(masteredIntervalDays);
  }
  const maxIntervalDays = readNumber(record.maxIntervalDays, 1, 3650);
  if (maxIntervalDays !== undefined) result.maxIntervalDays = Math.round(maxIntervalDays);

  if (result.minEase !== undefined && result.maxEase !== undefined && result.minEase > result.maxEase) {
    delete result.minEase;
    delete result.maxEase;
  }
  if (result.initialEase !== undefined) {
    const minEase = result.minEase ?? 1.3;
    const maxEase = result.maxEase ?? 5;
    if (result.initialEase < minEase || result.initialEase > maxEase) delete result.initialEase;
  }
  return result;
}

/** Parses the `planner_limits` JSON blob for vocabulary daily targets. */
export function parseVocabularyTargets(value: unknown): VocabularyTargets {
  if (!value || typeof value !== 'object') return { ...DEFAULT_VOCABULARY_TARGETS };
  const record = value as Record<string, unknown>;
  const newTarget = readNumber(record.vocabularyNew, 1, 50);
  const reviewTarget = readNumber(record.vocabularyReview, 1, 100);
  return {
    newTarget: newTarget === undefined ? DEFAULT_VOCABULARY_TARGETS.newTarget : Math.round(newTarget),
    reviewTarget:
      reviewTarget === undefined ? DEFAULT_VOCABULARY_TARGETS.reviewTarget : Math.round(reviewTarget),
  };
}

/**
 * Reads vocabulary configuration from `system_settings` using the service role.
 * Falls back to defaults when the service role is not configured, so read-only
 * pages keep working during local development without secrets.
 */
export async function loadVocabularyConfig(): Promise<{
  targets: VocabularyTargets;
  sm2: Partial<Sm2Config>;
}> {
  const fallback = {
    targets: { ...DEFAULT_VOCABULARY_TARGETS },
    sm2: {} as Partial<Sm2Config>,
  };
  if (!hasServiceRole()) return fallback;

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('system_settings')
      .select('key, value')
      .in('key', ['planner_limits', 'sm2_settings']);
    if (error) return fallback;

    const rows = (data ?? []) as unknown as Array<{ key: string; value: unknown }>;
    const byKey = new Map(rows.map((row) => [row.key, row.value]));
    return {
      targets: parseVocabularyTargets(byKey.get('planner_limits')),
      sm2: parseSm2Config(byKey.get('sm2_settings')),
    };
  } catch {
    return fallback;
  }
}

/** Read-only helper usable by Server Components without the service role. */
export async function loadVocabularyTargets(): Promise<VocabularyTargets> {
  const config = await loadVocabularyConfig();
  return config.targets;
}
