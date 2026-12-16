/**
 * Restricts post-auth redirects to same-origin relative paths.
 *
 * Accepting an arbitrary `next` query value would let an attacker build a
 * link that lands the user on an external site right after signing in
 * (an open redirect). Only paths starting with a single `/` are allowed.
 */
export function safeNextPath(
  value: string | null | undefined,
  fallback = '/dashboard',
): string {
  if (!value) return fallback;
  if (!value.startsWith('/')) return fallback;
  if (value.startsWith('//')) return fallback;
  if (value.startsWith('/\\')) return fallback;
  return value;
}
