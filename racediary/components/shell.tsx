'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { useEffect, useId, useState, type ReactNode } from 'react';
import {
  BookOpen, CalendarDays, ChartColumn, Clapperboard, Cloud, CloudOff, HardDrive, HeartPulse, House, IdCard, Map as MapIcon, Plus, Radar,
  RefreshCw, Settings, Sparkles, Star, Target, Trophy, User, Users, Warehouse, PanelLeftClose, PanelLeftOpen, Moon, Sun, Languages, type LucideIcon,
} from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { useBlobUrl, useProfile } from '@/lib/hooks';
import { useCloudStatus } from '@/lib/cloud/status';
import { cn } from '@/lib/util';
import { Sheet } from './ui';
import { Onboarding } from './onboarding';

export interface NavItem { href: string; icon: LucideIcon; en: string; pl: string }
export const NAV_MAIN: NavItem[] = [
  { href: '/', icon: House, en: 'Home', pl: 'Start' },
  { href: '/calendar/', icon: CalendarDays, en: 'Calendar', pl: 'Kalendarz' },
  { href: '/add/', icon: Plus, en: 'Add', pl: 'Dodaj' },
  { href: '/videos/', icon: Clapperboard, en: 'Videos', pl: 'Filmy' },
  { href: '/stats/', icon: ChartColumn, en: 'Statistics', pl: 'Statystyki' },
];
export const NAV_MORE: NavItem[] = [
  { href: '/profile/', icon: User, en: 'My profile', pl: 'Mój profil' },
  { href: '/diary/', icon: BookOpen, en: 'Training diary', pl: 'Dziennik treningów' },
  { href: '/competitions/', icon: Trophy, en: 'Competitions', pl: 'Zawody' },
  { href: '/technique/', icon: Radar, en: 'Technique', pl: 'Technika' },
  { href: '/equipment/', icon: Warehouse, en: 'Equipment', pl: 'Sprzęt' },
  { href: '/map/', icon: MapIcon, en: 'Ski map', pl: 'Mapa' },
  { href: '/passport/', icon: IdCard, en: 'Athlete passport', pl: 'Paszport' },
  { href: '/goals/', icon: Target, en: 'Goals', pl: 'Cele' },
  { href: '/wellness/', icon: HeartPulse, en: 'Wellness', pl: 'Samopoczucie' },
  { href: '/assistant/', icon: Sparkles, en: 'AI assistant', pl: 'Asystent AI' },
  { href: '/coaches/', icon: Users, en: 'Coaches', pl: 'Trenerzy' },
  { href: '/favorites/', icon: Star, en: 'Favorites', pl: 'Ulubione' },
  { href: '/cloud/', icon: Cloud, en: 'Cloud storage', pl: 'Chmura' },
  { href: '/settings/', icon: Settings, en: 'Settings', pl: 'Ustawienia' },
];

function usePath() {
  const p = usePathname() || '/';
  return p.replace(/\/+$/, '') || '/';
}
const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href.replace(/\/$/, '') || path.startsWith(href));

export function Logo({ size = 30 }: { size?: number }) {
  const gid = 'rdg' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#bfe6ff" /><stop offset="1" stopColor="#4fb8ff" /></linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${gid})`} />
      <path d="M7 24c5-1 6-5 9-8s6-3 9-8" fill="none" stroke="#03131f" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M11 10v7M11 10l3.5 1.6L11 13" fill="#e5484d" stroke="#e5484d" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M21 15v7M21 15l3.5 1.6L21 18" fill="#2f6fed" stroke="#2f6fed" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function Avatar({ size = 36, className }: { size?: number; className?: string }) {
  const profile = useProfile();
  const url = useBlobUrl(profile?.photoId);
  const initials = (profile?.name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('');
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" width={size} height={size} className={cn('shrink-0 rounded-full object-cover', className)} style={{ width: size, height: size }} />
  ) : (
    <span className={cn('flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-card-3 to-card-2 font-semibold text-text-2', className)} style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials || '?'}</span>
  );
}

export function SyncPill({ compact }: { compact?: boolean }) {
  const { t } = usePrefs();
  const s = useCloudStatus();
  let icon = <HardDrive className="h-3.5 w-3.5" aria-hidden />;
  let text = t('On this device', 'Na tym urządzeniu');
  let tone = 'text-text-3';
  if (s.configured && !s.signedIn) { icon = <CloudOff className="h-3.5 w-3.5" aria-hidden />; text = t('Not signed in', 'Niezalogowany'); }
  if (s.signedIn) {
    if (!s.online) { icon = <CloudOff className="h-3.5 w-3.5" aria-hidden />; text = t('Offline, saved on device', 'Offline, zapisane lokalnie'); tone = 'text-warn'; }
    else if (s.syncing) { icon = <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden />; text = t('Syncing…', 'Synchronizacja…'); tone = 'text-accent'; }
    else if (s.error) { icon = <CloudOff className="h-3.5 w-3.5" aria-hidden />; text = t('Sync problem', 'Problem z synchronizacją'); tone = 'text-bad'; }
    else if (s.pending > 0 || s.uploads > 0) { icon = <Cloud className="h-3.5 w-3.5" aria-hidden />; text = t(`${s.pending + s.uploads} waiting`, `${s.pending + s.uploads} w kolejce`); tone = 'text-warn'; }
    else { icon = <Cloud className="h-3.5 w-3.5" aria-hidden />; text = t('Synced', 'Zsynchronizowano'); tone = 'text-good'; }
  }
  return (
    <Link href="/cloud/" className={cn('inline-flex h-7 items-center gap-1.5 rounded-full bg-card-2 px-2.5 text-[12px] font-medium hover:bg-card-3', tone)} title={text}>
      {icon}{compact ? null : <span className="max-w-[150px] truncate">{text}</span>}
    </Link>
  );
}

function Sidebar({ collapsed, setCollapsed }: { collapsed: boolean; setCollapsed: (v: boolean) => void }) {
  const { t } = usePrefs();
  const path = usePath();
  const profile = useProfile();
  const item = (n: NavItem) => {
    const active = isActive(path, n.href);
    const Icon = n.icon;
    return (
      <Link key={n.href} href={n.href} title={collapsed ? t(n.en, n.pl) : undefined}
        className={cn('group flex h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-medium transition', active ? 'bg-accent-soft text-text' : 'text-text-2 hover:bg-card-2 hover:text-text', collapsed && 'justify-center px-0')}>
        <Icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-accent' : 'text-text-3 group-hover:text-text-2')} aria-hidden />
        {collapsed ? <span className="sr-only">{t(n.en, n.pl)}</span> : <span className="truncate">{t(n.en, n.pl)}</span>}
      </Link>
    );
  };
  return (
    <aside className={cn('fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line bg-bg-elev transition-[width] duration-200 md:flex', collapsed ? 'w-[76px]' : 'w-[250px]')} aria-label={t('Main navigation', 'Nawigacja')}>
      <div className={cn('flex h-16 items-center gap-2.5 px-4', collapsed && 'justify-center px-0')}>
        <Link href="/" className="flex items-center gap-2.5" aria-label="RaceDiary"><Logo />{collapsed ? null : <span className="text-[17px] font-bold tracking-tight">RaceDiary</span>}</Link>
        {collapsed ? null : (
          <button type="button" onClick={() => setCollapsed(true)} className="ml-auto rounded-lg p-1.5 text-text-3 hover:bg-card-2 hover:text-text" aria-label={t('Collapse sidebar', 'Zwiń panel')}><PanelLeftClose className="h-4 w-4" /></button>
        )}
      </div>
      {collapsed ? (
        <button type="button" onClick={() => setCollapsed(false)} className="mx-auto mb-2 rounded-lg p-1.5 text-text-3 hover:bg-card-2 hover:text-text" aria-label={t('Expand sidebar', 'Rozwiń panel')}><PanelLeftOpen className="h-4 w-4" /></button>
      ) : null}
      <div className={cn('px-3 pb-2', collapsed && 'px-2')}>
        <Link href="/add/" className={cn('flex h-11 items-center justify-center gap-2 rounded-xl bg-accent font-semibold text-accent-ink transition hover:brightness-110 active:scale-[.98]', collapsed ? 'w-full' : 'w-full')} title={t('New entry', 'Nowy wpis')}>
          <Plus className="h-5 w-5" aria-hidden />{collapsed ? null : t('New entry', 'Nowy wpis')}
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-3 no-scrollbar">
        <div className="space-y-0.5">{NAV_MAIN.filter((n) => n.href !== '/add/').map(item)}</div>
        <div className="my-3 h-px bg-line" />
        <div className="space-y-0.5">{NAV_MORE.map(item)}</div>
      </nav>
      <div className={cn('border-t border-line p-3', collapsed && 'flex flex-col items-center gap-2 p-2')}>
        <Link href="/profile/" className={cn('flex items-center gap-2.5 rounded-xl p-1.5 hover:bg-card-2', collapsed && 'justify-center')}>
          <Avatar size={34} />
          {collapsed ? null : <span className="min-w-0"><span className="block truncate text-sm font-semibold">{profile?.name || t('Your profile', 'Twój profil')}</span><span className="block truncate text-[12px] text-text-3">{profile?.season || ''}</span></span>}
        </Link>
        <div className={cn('mt-2', collapsed && 'mt-0')}><SyncPill compact={collapsed} /></div>
      </div>
    </aside>
  );
}

function BottomNav({ onMore }: { onMore: () => void }) {
  const { t } = usePrefs();
  const path = usePath();
  return (
    <nav className="glass fixed inset-x-0 bottom-0 z-40 border-t border-line md:hidden" aria-label={t('Main navigation', 'Nawigacja')}>
      <div className="safe-b mx-auto grid h-auto max-w-lg grid-cols-5 items-end px-2 pt-1.5">
        {NAV_MAIN.map((n) => {
          const Icon = n.icon;
          const active = isActive(path, n.href);
          if (n.href === '/add/') {
            return (
              <div key={n.href} className="flex justify-center">
                <Link href="/add/" aria-label={t('New entry', 'Nowy wpis')} className="-mt-6 mb-1 flex h-[58px] w-[58px] items-center justify-center rounded-full bg-accent text-accent-ink shadow-[0_8px_24px_rgba(79,184,255,.35)] ring-4 ring-bg transition active:scale-95">
                  <Plus className="h-7 w-7" strokeWidth={2.4} aria-hidden />
                </Link>
              </div>
            );
          }
          return (
            <Link key={n.href} href={n.href} className={cn('flex flex-col items-center gap-0.5 pb-1.5 pt-1 text-[10.5px] font-medium', active ? 'text-accent' : 'text-text-3')} aria-current={active ? 'page' : undefined}>
              <Icon className="h-[23px] w-[23px]" strokeWidth={active ? 2.3 : 1.9} aria-hidden />{t(n.en, n.pl)}
            </Link>
          );
        })}
      </div>
      <button type="button" className="sr-only" onClick={onMore}>{t('More', 'Więcej')}</button>
    </nav>
  );
}

function TopBar({ onMore }: { onMore: () => void }) {
  return (
    <header className="glass safe-t sticky top-0 z-30 border-b border-line md:hidden">
      <div className="flex h-14 items-center gap-2.5 px-4">
        <Link href="/" className="flex items-center gap-2" aria-label="RaceDiary"><Logo size={28} /><span className="text-[17px] font-bold tracking-tight">RaceDiary</span></Link>
        <div className="ml-auto flex items-center gap-2">
          <SyncPill compact />
          <button type="button" onClick={onMore} className="rounded-full ring-1 ring-line transition active:scale-95" aria-label="Menu"><Avatar size={34} /></button>
        </div>
      </div>
    </header>
  );
}

function MoreSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t, lang, setLang, theme, setTheme } = usePrefs();
  const profile = useProfile();
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={profile?.name || 'RaceDiary'} description={profile ? `${profile.sport} · ${profile.season}` : undefined}>
      <div className="mb-4 flex gap-2">
        <button type="button" onClick={() => setLang(lang === 'en' ? 'pl' : 'en')} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-card-2 text-sm font-medium"><Languages className="h-4 w-4" aria-hidden />{lang === 'en' ? 'Polski' : 'English'}</button>
        <button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-card-2 text-sm font-medium">{theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}{theme === 'dark' ? t('Light mode', 'Tryb jasny') : t('Dark mode', 'Tryb ciemny')}</button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {NAV_MORE.map((n) => {
          const Icon = n.icon;
          return (
            <Link key={n.href} href={n.href} onClick={() => onOpenChange(false)} className="flex flex-col items-center gap-2 rounded-2xl bg-card-2 px-2 py-3.5 text-center text-[12.5px] font-medium transition active:scale-[.97]">
              <Icon className="h-[22px] w-[22px] text-accent" aria-hidden />{t(n.en, n.pl)}
            </Link>
          );
        })}
      </div>
    </Sheet>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePath();
  const profile = useProfile();
  const { t } = usePrefs();
  const [collapsed, setCollapsedState] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => { setCollapsedState(localStorage.getItem('rd.sidebar') === '1'); }, []);
  const setCollapsed = (v: boolean) => { localStorage.setItem('rd.sidebar', v ? '1' : '0'); setCollapsedState(v); };
  useEffect(() => { setMore(false); }, [path]);

  const bare = path.startsWith('/account');
  if (profile === undefined) {
    return <div className="flex min-h-dvh items-center justify-center"><Logo size={44} /></div>;
  }
  if (profile === null && !bare) return <Onboarding />;
  if (path.startsWith('/report')) return <main id="main">{children}</main>;

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:rounded-lg focus:bg-card focus:px-3 focus:py-2">{t('Skip to content', 'Przejdź do treści')}</a>
      <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} />
      <TopBar onMore={() => setMore(true)} />
      <div className={cn('transition-[padding] duration-200', collapsed ? 'md:pl-[76px]' : 'md:pl-[250px]')}>
        <motion.main id="main" key={path} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
          className="mx-auto w-full max-w-[1240px] px-4 pb-32 pt-5 sm:px-6 md:pb-16 md:pt-8 lg:px-10">
          {children}
        </motion.main>
      </div>
      {path !== '/add' ? (
        <Link href="/add/" aria-label={t('New entry', 'Nowy wpis')} className="fixed bottom-8 right-8 z-30 hidden h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-ink shadow-[0_10px_30px_rgba(79,184,255,.35)] transition hover:brightness-110 active:scale-95 md:flex">
          <Plus className="h-7 w-7" strokeWidth={2.4} aria-hidden />
        </Link>
      ) : null}
      <BottomNav onMore={() => setMore(true)} />
      <MoreSheet open={more} onOpenChange={setMore} />
    </div>
  );
}
