import { NextResponse, type NextRequest } from 'next/server';

/**
 * Minimal in-memory sliding-window rate limiter.
 *
 * Suitable for a single server instance and for defending individual routes
 * against accidental or malicious bursts. For horizontally scaled deployments
 * swap the store for Upstash Redis or a Postgres table — the interface stays
 * the same.
 */

type Bucket = { count: number; resetAt: number };

const store = new Map<string, Bucket>();
const MAX_KEYS = 10_000;

export interface RateLimitOptions {
  key: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

export function rateLimit({ key, limit, windowMs }: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    if (store.size >= MAX_KEYS) {
      // Evict expired buckets before refusing new keys.
      for (const [storedKey, bucket] of store) {
        if (bucket.resetAt <= now) store.delete(storedKey);
      }
      if (store.size >= MAX_KEYS) store.clear();
    }
    const bucket: Bucket = { count: 1, resetAt: now + windowMs };
    store.set(key, bucket);
    return {
      allowed: true,
      remaining: limit - 1,
      resetAt: bucket.resetAt,
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  existing.count += 1;
  const allowed = existing.count <= limit;
  return {
    allowed,
    remaining: Math.max(0, limit - existing.count),
    resetAt: existing.resetAt,
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function clientIp(request: NextRequest | Request): string {
  const headers = request.headers;
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() ?? 'unknown';
  return headers.get('x-real-ip') ?? 'unknown';
}

export function rateLimitResponse(result: RateLimitResult): NextResponse {
  return NextResponse.json(
    { error: 'rate_limited', message: 'Juda ko‘p so‘rov yuborildi. Keyinroq urinib ko‘ring.' },
    {
      status: 429,
      headers: {
        'Retry-After': String(result.retryAfterSeconds),
        'X-RateLimit-Remaining': String(result.remaining),
      },
    },
  );
}

/** Test helper — never used in production paths. */
export function resetRateLimits(): void {
  store.clear();
}
