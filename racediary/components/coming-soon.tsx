'use client';
import Link from 'next/link';
import { Hammer } from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { NAV_MAIN, NAV_MORE } from './shell';
import { PageHeader, btnClass } from './ui';

/** Shown for sections of the app that are not finished yet: says so plainly, nothing pretends to work. */
export function ComingSoon({ href }: { href: string }) {
  const { t } = usePrefs();
  const n = [...NAV_MAIN, ...NAV_MORE].find((x) => x.href === href);
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={n ? t(n.en, n.pl) : 'RaceDiary'} back="/" />
      <div className="rounded-2xl bg-card p-6 text-center">
        <Hammer className="mx-auto mb-3 h-8 w-8 text-accent" />
        <p className="text-[15px] font-semibold">{t('This section is still being built.', 'Ta część jest jeszcze w budowie.')}</p>
        <p className="mt-1 text-sm text-text-2">{t('Everything you enter elsewhere is saved and will show up here when it is ready.', 'Wszystko, co wpiszesz w innych miejscach, jest zapisane i pojawi się tutaj, gdy będzie gotowe.')}</p>
        <Link href="/" className={btnClass('primary', 'md', 'mt-4')}>{t('Back to home', 'Wróć na start')}</Link>
      </div>
    </div>
  );
}
