import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';

import { Toaster } from '@/components/ui/toaster';
import { siteUrl } from '@/lib/config/env';

import './globals.css';

const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: 'MULTILEVEL — Multilevel imtihoniga tayyorgarlik',
    template: '%s · MULTILEVEL',
  },
  description:
    'O‘zbekiston Multilevel imtihoniga tayyorlanish uchun bepul platforma: o‘qish, tinglash, yozish, gapirish, C1 lug‘at va avtomatik kunlik reja.',
  applicationName: 'MULTILEVEL',
  authors: [{ name: 'MULTILEVEL' }],
  keywords: ['Multilevel', 'ingliz tili', 'CEFR', 'imtihon', 'O‘zbekiston', 'IELTS'],
  robots: { index: true, follow: true },
  openGraph: {
    title: 'MULTILEVEL — bepul Multilevel tayyorgarlik platformasi',
    description:
      'To‘rtta ko‘nikma, C1 lug‘at tizimi va aqlli kunlik reja. Butunlay bepul.',
    type: 'website',
    locale: 'uz_UZ',
    siteName: 'MULTILEVEL',
  },
};

export const viewport: Viewport = {
  themeColor: '#172B4D',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uz" className={inter.variable} suppressHydrationWarning>
      <body className="min-h-dvh bg-background font-sans">
        <a href="#main-content" className="skip-link">
          Asosiy mazmunga o‘tish
        </a>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
