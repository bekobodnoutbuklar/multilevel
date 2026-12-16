import Link from 'next/link';
import { BookOpen, CalendarClock, ShieldCheck } from 'lucide-react';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.05fr]">
      <aside className="relative hidden flex-col justify-between bg-navy px-10 py-12 text-white lg:flex">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-md bg-white/10 text-sm font-bold">
            M
          </span>
          <span className="text-sm font-semibold uppercase tracking-[0.18em]">Multilevel</span>
        </Link>

        <div className="max-w-sm">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">
            Har kuni nima o‘qishni tizim hal qiladi.
          </h2>
          <p className="mt-4 text-sm leading-6 text-white/70">
            Diagnostika, kunlik reja, C1 lug‘at va sinov imtihonlari — bitta tizimda, butunlay
            bepul.
          </p>
          <ul className="mt-8 space-y-4 text-sm text-white/80">
            <li className="flex items-start gap-3">
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden="true" />
              <span>Natijalaringizga moslab tuzilgan kunlik reja.</span>
            </li>
            <li className="flex items-start gap-3">
              <BookOpen className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden="true" />
              <span>Har kuni 10 yangi so‘z va 10 takrorlash.</span>
            </li>
            <li className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden="true" />
              <span>Yozish va gapirish inson tomonidan baholanadi.</span>
            </li>
          </ul>
        </div>

        <p className="text-xs text-white/50">
          Bepul ta’lim loyihasi · Generativ sun’iy intellekt ishlatilmaydi
        </p>
      </aside>

      <main id="main-content" className="flex items-center justify-center bg-ivory px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <Link
            href="/"
            className="mb-8 inline-flex items-center gap-2.5 text-navy lg:hidden"
            aria-label="Bosh sahifa"
          >
            <span className="flex size-8 items-center justify-center rounded-md bg-navy text-sm font-bold text-white">
              M
            </span>
            <span className="text-sm font-semibold uppercase tracking-[0.18em]">Multilevel</span>
          </Link>
          {children}
        </div>
      </main>
    </div>
  );
}
