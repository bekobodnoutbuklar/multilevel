import Link from 'next/link';

import { signOutAction } from '@/features/auth/actions';
import { requireSession } from '@/lib/auth/session';

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();

  return (
    <div className="min-h-dvh bg-ivory">
      <header className="border-b border-border/70 bg-ivory/85">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-md bg-navy text-sm font-bold text-white">
              M
            </span>
            <span className="text-sm font-semibold uppercase tracking-[0.18em] text-navy">
              Multilevel
            </span>
          </Link>

          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-muted-foreground sm:inline">
              {session.profile.full_name}
            </span>
            <form action={signOutAction}>
              <button
                type="submit"
                className="text-xs font-medium text-academic hover:underline"
              >
                Chiqish
              </button>
            </form>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        {children}
      </main>
    </div>
  );
}
