'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck2,
  FileCheck2,
  FolderOpen,
  Headphones,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  PenLine,
  Settings,
  ShieldCheck,
} from 'lucide-react';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { signOutAction } from '@/features/auth/actions';
import { translate } from '@/lib/i18n';
import { cn } from '@/lib/utils/cn';

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
}

const LEARNING_NAV: NavItem[] = [
  { href: '/dashboard', label: translate('nav.dashboard'), icon: LayoutDashboard },
  { href: '/plan', label: translate('nav.plan'), icon: CalendarCheck2 },
  { href: '/reading', label: translate('nav.reading'), icon: BookOpen },
  { href: '/listening', label: translate('nav.listening'), icon: Headphones },
  { href: '/writing', label: translate('nav.writing'), icon: PenLine },
  { href: '/speaking', label: translate('nav.speaking'), icon: Mic },
  { href: '/vocabulary', label: translate('nav.vocabulary'), icon: Languages },
  { href: '/materials', label: translate('nav.materials'), icon: FolderOpen },
  { href: '/mock-exams', label: translate('nav.mockExams'), icon: FileCheck2 },
];

const PROGRESS_NAV: NavItem[] = [
  { href: '/results', label: translate('nav.results'), icon: FileCheck2 },
  { href: '/analytics', label: translate('nav.analytics'), icon: BarChart3 },
];

const ACCOUNT_NAV: NavItem[] = [
  { href: '/settings', label: translate('nav.settings'), icon: Settings },
];

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavGroup({
  title,
  items,
  pathname,
  onNavigate,
}: {
  title: string;
  items: NavItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <div>
      <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
        {title}
      </p>
      <ul className="space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors',
                  active
                    ? 'bg-academic/10 font-medium text-academic'
                    : 'text-navy/75 hover:bg-mist hover:text-navy',
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function AppShell({
  children,
  fullName,
  email,
  avatarUrl,
  isAdmin,
  unreadCount,
}: {
  children: React.ReactNode;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  isAdmin: boolean;
  unreadCount: number;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const initials = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const nav = (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-md bg-navy text-sm font-bold text-white">
            M
          </span>
          <span className="text-sm font-semibold uppercase tracking-[0.18em] text-navy">
            Multilevel
          </span>
        </Link>
      </div>

      <nav
        aria-label="Asosiy navigatsiya"
        className="flex-1 space-y-6 overflow-y-auto px-2 pb-4"
      >
        <NavGroup
          title={translate('nav.sectionLearning')}
          items={LEARNING_NAV}
          pathname={pathname}
          onNavigate={() => setMobileOpen(false)}
        />
        <NavGroup
          title={translate('nav.sectionProgress')}
          items={PROGRESS_NAV}
          pathname={pathname}
          onNavigate={() => setMobileOpen(false)}
        />
        <NavGroup
          title={translate('nav.sectionAccount')}
          items={ACCOUNT_NAV}
          pathname={pathname}
          onNavigate={() => setMobileOpen(false)}
        />
        {isAdmin ? (
          <NavGroup
            title={translate('nav.sectionAdmin')}
            items={[
              { href: '/admin', label: translate('nav.admin'), icon: ShieldCheck },
            ]}
            pathname={pathname}
            onNavigate={() => setMobileOpen(false)}
          />
        ) : null}
      </nav>

      <div className="border-t border-border px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Avatar>
            {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
            <AvatarFallback>{initials || 'M'}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-navy">{fullName}</p>
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          </div>
        </div>
        <form action={signOutAction} className="mt-3">
          <button
            type="submit"
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground hover:bg-mist hover:text-navy"
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            {translate('auth.logout')}
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-ivory">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-border bg-white lg:block">
        {nav}
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border/70 bg-ivory/90 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 lg:hidden">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger
                className="inline-flex size-9 items-center justify-center rounded-md border border-border bg-white text-navy"
                aria-label={translate('nav.menu')}
              >
                <Menu className="size-4" aria-hidden="true" />
              </SheetTrigger>
              <SheetContent side="left" className="w-72 p-0">
                <SheetTitle className="sr-only">{translate('nav.menu')}</SheetTitle>
                <SheetDescription className="sr-only">
                  Platforma bo‘limlari
                </SheetDescription>
                {nav}
              </SheetContent>
            </Sheet>
            <Link href="/dashboard" className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-md bg-navy text-xs font-bold text-white">
                M
              </span>
              <span className="text-xs font-semibold uppercase tracking-[0.16em] text-navy">
                Multilevel
              </span>
            </Link>
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <Link
              href="/notifications"
              className="relative inline-flex size-9 items-center justify-center rounded-md text-navy/70 hover:bg-mist hover:text-navy"
              aria-label={`${translate('nav.notifications')}${
                unreadCount > 0 ? ` (${unreadCount})` : ''
              }`}
            >
              <Bell className="size-4" aria-hidden="true" />
              {unreadCount > 0 ? (
                <span className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              ) : null}
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger
                className="inline-flex items-center gap-2 rounded-md p-1 hover:bg-mist"
                aria-label="Profil menyusi"
              >
                <Avatar className="size-8">
                  {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
                  <AvatarFallback>{initials || 'M'}</AvatarFallback>
                </Avatar>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <span className="block truncate text-sm font-medium text-navy">{fullName}</span>
                  <span className="block truncate text-xs font-normal normal-case tracking-normal text-muted-foreground">
                    {email}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/settings" className="flex items-center gap-2">
                    <Settings className="size-4" aria-hidden="true" />
                    {translate('nav.settings')}
                  </Link>
                </DropdownMenuItem>
                {isAdmin ? (
                  <DropdownMenuItem asChild>
                    <Link href="/admin" className="flex items-center gap-2">
                      <ShieldCheck className="size-4" aria-hidden="true" />
                      {translate('nav.admin')}
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={(event) => {
                    event.preventDefault();
                    void signOutAction();
                  }}
                  className="text-danger focus:text-danger"
                >
                  <LogOut className="size-4" aria-hidden="true" />
                  {translate('auth.logout')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
