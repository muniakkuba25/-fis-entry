'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Languages, Moon, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { usePrefs } from '@/lib/i18n';
import { db, now } from '@/lib/db';
import { countryOptions } from '@/lib/countries';
import { currentSeason, flag } from '@/lib/util';
import { RACE_DISCIPLINES, type Discipline, type Profile } from '@/lib/types';
import { discName } from '@/lib/labels';
import { useCloudStatus } from '@/lib/cloud/status';
import { Button, Chips, Field, Input, NumInput, Segmented, Select } from './ui';
import { Logo } from './shell';
import { loadDemo } from '@/lib/demo';

export function seasonOptions() {
  const cur = Number(currentSeason().slice(0, 4));
  return [cur - 2, cur - 1, cur, cur + 1].map((y) => `${y}/${y + 1}`);
}

export function Onboarding() {
  const { t, lang, setLang, theme, setTheme, locale } = usePrefs();
  const cloud = useCloudStatus();
  const countries = useMemo(() => countryOptions(locale), [locale]);
  const [name, setName] = useState('');
  const [cc, setCc] = useState('');
  const [birthYear, setBirthYear] = useState<number>();
  const [fisCode, setFisCode] = useState('');
  const [club, setClub] = useState('');
  const [role, setRole] = useState<'athlete' | 'coach'>('athlete');
  const [disciplines, setDisciplines] = useState<Discipline[]>(['SL', 'GS', 'SG', 'DH']);
  const [season, setSeason] = useState(currentSeason());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const region = (navigator.language || '').split('-')[1];
    if (region && /^[A-Z]{2}$/i.test(region)) setCc(region.toUpperCase());
    else if ((navigator.language || '').toLowerCase().startsWith('pl')) setCc('PL');
  }, []);

  const save = async (withDemo: boolean) => {
    if (!name.trim()) { toast.error(t('Please type your name.', 'Wpisz swoje imię i nazwisko.')); return; }
    setBusy(true);
    const c = countries.find((x) => x.cc === cc);
    const p: Profile = {
      id: 'me', name: name.trim(), cc: cc || undefined, nationality: c?.name, sport: t('Alpine ski racing', 'Narciarstwo alpejskie'),
      season, disciplines, birthYear, fisCode: fisCode.trim() || undefined, club: club.trim() || undefined, role, createdAt: now(), updatedAt: now(),
    };
    await db.profile.put(p);
    if (withDemo) {
      try { const n = await loadDemo(lang); toast.success(t(`Added ${n} demo entries. Remove them any time in Settings.`, `Dodano ${n} przykładowych wpisów. Usuniesz je w Ustawieniach.`)); }
      catch (e) { toast.error(String(e)); }
    }
    setBusy(false);
  };

  return (
    <div className="min-h-dvh bg-bg">
      <div className="safe-t mx-auto flex max-w-xl flex-col px-5 pb-16 pt-8">
        <div className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-2.5"><Logo size={36} /><span className="text-xl font-bold tracking-tight">RaceDiary</span></div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setLang(lang === 'en' ? 'pl' : 'en')}><Languages className="h-4 w-4" aria-hidden />{lang === 'en' ? 'PL' : 'EN'}</Button>
            <Button size="icon-sm" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t('Switch theme', 'Zmień motyw')}>{theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</Button>
          </div>
        </div>
        <h1 className="h-display text-[34px] leading-[1.1]">{t('Your ski racing diary', 'Twój dziennik narciarski')}</h1>
        <p className="mt-3 text-[16px] text-text-2">{t('Training days, races, videos, snow and equipment, all in one place. Start with a few details about you.', 'Treningi, zawody, filmy, śnieg i sprzęt w jednym miejscu. Zacznij od kilku informacji o sobie.')}</p>

        <div className="card mt-7 space-y-4 p-5">
          <Field label={t('Your name', 'Imię i nazwisko')} htmlFor="ob-name">
            <Input id="ob-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('e.g. Emma Miller', 'np. Anna Nowak')} autoComplete="name" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Nationality', 'Narodowość')} htmlFor="ob-cc">
              <Select id="ob-cc" value={cc} onChange={(e) => setCc(e.target.value)}>
                <option value="">{t('Choose…', 'Wybierz…')}</option>
                {countries.map((c) => <option key={c.cc} value={c.cc}>{flag(c.cc)} {c.name}</option>)}
              </Select>
            </Field>
            <Field label={t('Season', 'Sezon')} htmlFor="ob-season">
              <Select id="ob-season" value={season} onChange={(e) => setSeason(e.target.value)}>{seasonOptions().map((s) => <option key={s}>{s}</option>)}</Select>
            </Field>
          </div>
          <Field label={t('Disciplines', 'Konkurencje')}>
            <Chips options={RACE_DISCIPLINES.map((d) => ({ value: d, label: `${d} · ${discName(lang, d)}` }))} values={disciplines} onChangeMulti={setDisciplines} size="sm" />
          </Field>
          <Field label={t('I am', 'Jestem')}>
            <Segmented options={[{ value: 'athlete', label: t('Athlete', 'Zawodnikiem') }, { value: 'coach', label: t('Coach', 'Trenerem') }]} value={role} onChange={(v) => setRole(v as 'athlete' | 'coach')} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Year of birth', 'Rok urodzenia')} optional><NumInput value={birthYear} onChange={setBirthYear} placeholder="2009" /></Field>
            <Field label={t('FIS code', 'Kod FIS')} optional><Input value={fisCode} onChange={(e) => setFisCode(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="123456" /></Field>
          </div>
          <Field label={t('Club or team', 'Klub lub drużyna')} optional><Input value={club} onChange={(e) => setClub(e.target.value)} /></Field>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <Button variant="primary" size="lg" onClick={() => save(false)} loading={busy}>{t('Start my diary', 'Zacznij dziennik')}</Button>
          <Button size="lg" onClick={() => save(true)} disabled={busy}>{t('Start with demo data to look around', 'Zacznij z przykładowymi danymi')}</Button>
          <p className="mt-1 text-center text-[13px] text-text-3">{t('Demo entries are marked “Demo” and can be removed with one button in Settings.', 'Przykładowe wpisy mają znak „Demo” i usuniesz je jednym przyciskiem w Ustawieniach.')}</p>
        </div>
        <p className="mt-8 text-center text-[13px] text-text-3">
          {t('Your diary is saved on this device. ', 'Dziennik zapisuje się na tym urządzeniu. ')}
          {cloud.configured
            ? <Link href="/account/" className="text-accent underline-offset-2 hover:underline">{t('Already have an account? Sign in', 'Masz już konto? Zaloguj się')}</Link>
            : t('You can turn on cloud sync later in Settings to use it on all your devices.', 'Synchronizację w chmurze włączysz później w Ustawieniach.')}
        </p>
      </div>
    </div>
  );
}
