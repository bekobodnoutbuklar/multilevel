import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  GraduationCap,
  Headphones,
  PenLine,
  Sparkles,
  Timer,
  Wallet,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { translate } from '@/lib/i18n';

const features = [
  {
    icon: CalendarClock,
    titleKey: 'landing.featurePlanTitle',
    bodyKey: 'landing.featurePlanBody',
  },
  {
    icon: BookOpen,
    titleKey: 'landing.featureVocabularyTitle',
    bodyKey: 'landing.featureVocabularyBody',
  },
  {
    icon: GraduationCap,
    titleKey: 'landing.featureSkillsTitle',
    bodyKey: 'landing.featureSkillsBody',
  },
  {
    icon: Timer,
    titleKey: 'landing.featureMockTitle',
    bodyKey: 'landing.featureMockBody',
  },
  {
    icon: BarChart3,
    titleKey: 'landing.featureAnalyticsTitle',
    bodyKey: 'landing.featureAnalyticsBody',
  },
  {
    icon: Wallet,
    titleKey: 'landing.featureFreeTitle',
    bodyKey: 'landing.featureFreeBody',
  },
] as const;

const skills = [
  { icon: BookOpen, label: 'O‘qish' },
  { icon: Headphones, label: 'Tinglash' },
  { icon: PenLine, label: 'Yozish' },
  { icon: Sparkles, label: 'Gapirish' },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-ivory/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="MULTILEVEL bosh sahifa">
            <span className="flex size-8 items-center justify-center rounded-md bg-navy text-sm font-bold text-white">
              M
            </span>
            <span className="text-sm font-semibold uppercase tracking-[0.18em] text-navy">
              Multilevel
            </span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-navy/80 sm:flex" aria-label="Asosiy navigatsiya">
            <a href="#features" className="transition-colors hover:text-navy">
              Imkoniyatlar
            </a>
            <a href="#how" className="transition-colors hover:text-navy">
              Qanday ishlaydi
            </a>
            <Link href="/about" className="transition-colors hover:text-navy">
              Platforma haqida
            </Link>
          </nav>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="/login">Kirish</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/register">Bepul boshlash</Link>
            </Button>
          </div>
        </div>
      </header>

      <main id="main-content">
        <section className="relative overflow-hidden border-b border-border/70 bg-ivory">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:py-24">
            <div className="animate-in-up">
              <Badge variant="gold" className="mb-5">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                {translate('landing.badge')}
              </Badge>
              <h1 className="max-w-xl text-balance text-4xl font-semibold leading-[1.1] tracking-tight text-navy sm:text-5xl">
                {translate('landing.heroTitle')}
              </h1>
              <p className="mt-5 max-w-xl text-base leading-7 text-navy/70">
                {translate('landing.heroSubtitle')}
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg">
                  <Link href="/register">
                    {translate('landing.ctaPrimary')}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href="/about">{translate('landing.ctaSecondary')}</Link>
                </Button>
              </div>
              <p className="mt-6 text-xs text-muted-foreground">{translate('landing.noAi')}</p>
            </div>

            <div className="relative">
              <Card className="animate-in-up p-6">
                <div className="flex items-center justify-between">
                  <p className="metric-label">Kunlik reja</p>
                  <Badge variant="secondary">180 daqiqa</Badge>
                </div>
                <div className="mt-5 space-y-3">
                  {[
                    { label: 'O‘qish', minutes: 45, width: '75%' },
                    { label: 'Tinglash', minutes: 40, width: '67%' },
                    { label: 'Yozish', minutes: 35, width: '58%' },
                    { label: 'Gapirish', minutes: 25, width: '42%' },
                    { label: 'Lug‘at', minutes: 25, width: '42%' },
                    { label: 'Takrorlash', minutes: 10, width: '17%' },
                  ].map((item) => (
                    <div key={item.label}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-navy">{item.label}</span>
                        <span className="text-muted-foreground">{item.minutes} daq.</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-mist">
                        <div
                          className="h-full rounded-full bg-academic/80"
                          style={{ width: item.width }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-6 rounded-md border border-gold-200 bg-gold-50 p-3">
                  <p className="text-xs leading-5 text-gold-700">
                    Reja vaqt va natijalar asosida avtomatik hisoblanadi. Zaif ko‘nikmaga ko‘proq
                    vaqt ajratiladi.
                  </p>
                </div>
              </Card>
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight text-navy sm:text-3xl">
              {translate('landing.featuresTitle')}
            </h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Har bir modul haqiqiy ma’lumotlar bilan ishlaydi. Namoyish uchun yaratilgan raqamlar
              yo‘q.
            </p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => (
              <Card key={feature.titleKey} className="p-5 transition-shadow hover:shadow-raised">
                <span className="flex size-9 items-center justify-center rounded-md bg-navy/5 text-navy">
                  <feature.icon className="size-4" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-sm font-semibold text-navy">{translate(feature.titleKey)}</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  {translate(feature.bodyKey)}
                </p>
              </Card>
            ))}
          </div>
        </section>

        <section className="border-y border-border/70 bg-mist/40">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-navy">
                To‘rtta ko‘nikma — bitta tizim
              </h2>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                O‘qish va tinglash avtomatik baholanadi. Yozish va gapirish inson tomonidan
                tekshiriladi — hech qanday avtomatik “AI baho” ishlatilmaydi.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {skills.map((skill) => (
                  <span
                    key={skill.label}
                    className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-navy"
                  >
                    <skill.icon className="size-3.5 text-gold-600" aria-hidden="true" />
                    {skill.label}
                  </span>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { label: 'Kuniga yangi so‘z', value: '10' },
                { label: 'Takrorlash mashqi', value: '10' },
                { label: 'Diagnostika bo‘limlari', value: '4' },
                { label: 'To‘lov', value: '0 so‘m' },
              ].map((stat) => (
                <div key={stat.label} className="rounded-lg border border-border bg-card p-4">
                  <p className="text-xl font-semibold text-navy">{stat.value}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{stat.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <h2 className="text-2xl font-semibold tracking-tight text-navy sm:text-3xl">
            {translate('landing.howTitle')}
          </h2>
          <ol className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              { titleKey: 'landing.step1Title', bodyKey: 'landing.step1Body' },
              { titleKey: 'landing.step2Title', bodyKey: 'landing.step2Body' },
              { titleKey: 'landing.step3Title', bodyKey: 'landing.step3Body' },
            ].map((step, index) => (
              <li key={step.titleKey} className="relative">
                <div className="flex items-center gap-3">
                  <span className="flex size-8 items-center justify-center rounded-full border border-gold-300 bg-gold-50 text-xs font-semibold text-gold-700">
                    {index + 1}
                  </span>
                  <h3 className="text-sm font-semibold text-navy">{translate(step.titleKey)}</h3>
                </div>
                <p className="mt-2 pl-11 text-sm leading-6 text-muted-foreground">
                  {translate(step.bodyKey)}
                </p>
              </li>
            ))}
          </ol>
          <div className="mt-12 flex flex-col items-start gap-4 rounded-lg border border-border bg-navy p-8 text-white sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-lg font-semibold">Bugun boshlang — bu butunlay bepul</p>
              <p className="mt-1 text-sm text-white/70">
                Obuna, to‘lov va yashirin cheklovlar yo‘q.
              </p>
            </div>
            <Button asChild variant="accent" size="lg">
              <Link href="/register">
                Hisob yaratish
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70 bg-ivory">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} MULTILEVEL. {translate('landing.footerNote')}</p>
          <nav className="flex gap-4" aria-label="Footer">
            <Link href="/about" className="hover:text-navy">
              Platforma haqida
            </Link>
            <Link href="/login" className="hover:text-navy">
              Kirish
            </Link>
            <Link href="/register" className="hover:text-navy">
              Ro‘yxatdan o‘tish
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
