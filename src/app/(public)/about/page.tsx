import type { Metadata } from 'next';
import Link from 'next/link';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = {
  title: 'Platforma haqida',
  description:
    'MULTILEVEL — O‘zbekiston Multilevel imtihoniga tayyorlanuvchilar uchun bepul, ochiq qoidalarga asoslangan ta’lim platformasi.',
};

export default function AboutPage() {
  return (
    <div className="min-h-dvh bg-ivory">
      <header className="border-b border-border/70 bg-ivory/85">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-md bg-navy text-sm font-bold text-white">
              M
            </span>
            <span className="text-sm font-semibold uppercase tracking-[0.18em] text-navy">
              Multilevel
            </span>
          </Link>
          <Button asChild variant="outline" size="sm">
            <Link href="/register">Bepul boshlash</Link>
          </Button>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <Badge variant="gold">Ochiq va bepul</Badge>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-navy sm:text-4xl">
          Platforma haqida
        </h1>
        <p className="mt-5 text-base leading-7 text-navy/70">
          MULTILEVEL — O‘zbekiston Multilevel imtihoniga tayyorlanuvchi o‘quvchilar uchun
          yaratilgan bepul ta’lim platformasi. Maqsad oddiy: har kuni nima o‘qish kerakligini
          tizim hal qilsin, o‘quvchi esa faqat mashq qilsin.
        </p>

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          <Card className="p-6">
            <h2 className="text-base font-semibold text-navy">Nima uchun bepul</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Platformada obuna, to‘lov tizimi yoki yashirin cheklov yo‘q. Barcha ro‘yxatdan
              o‘tgan o‘quvchilar bir xil imkoniyatlarga ega.
            </p>
          </Card>
          <Card className="p-6">
            <h2 className="text-base font-semibold text-navy">Baholash qanday ishlaydi</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              O‘qish va tinglash oldindan belgilangan javob kalitlari bilan avtomatik baholanadi.
              Yozish va gapirish faqat inson — administrator — tomonidan baholanadi.
            </p>
          </Card>
          <Card className="p-6">
            <h2 className="text-base font-semibold text-navy">Sun’iy intellekt ishlatilmaydi</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Barcha qarorlar deterministik algoritmlar, statistik tahlil va sozlanadigan
              qoidalarga asoslanadi. Matn yoki audio avtomatik “AI” baholanmaydi.
            </p>
          </Card>
          <Card className="p-6">
            <h2 className="text-base font-semibold text-navy">Rasmiy ball konversiyasi emas</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Foizdan darajaga o‘tkazish jadvali — platformaning ichki, administrator sozlashi
              mumkin bo‘lgan ko‘rsatkichi. U rasmiy Multilevel konversiya qoidasi emas.
            </p>
          </Card>
          <Card className="p-6 sm:col-span-2">
            <h2 className="text-base font-semibold text-navy">Maxfiylik</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Har bir o‘quvchining natijalari, yozuvlari va yuklagan materiallari faqat unga
              ko‘rinadi. Yuklangan fayllar maxfiy saqlanadi va hech qachon ommaviy havola bilan
              tarqatilmaydi. Administratorlar faqat baholash va moderatsiya uchun ruxsat oladi.
            </p>
          </Card>
        </div>

        <div className="mt-10 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/register">Hisob yaratish</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/login">Kirish</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
