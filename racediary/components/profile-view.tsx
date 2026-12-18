'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Camera, IdCard, Trophy, UserCircle } from 'lucide-react';
import { toast } from 'sonner';
import { usePrefs } from '@/lib/i18n';
import { db, save } from '@/lib/db';
import { useBlobUrl, useProfile } from '@/lib/hooks';
import { storePhoto } from '@/lib/media';
import { countryOptions } from '@/lib/countries';
import { discName } from '@/lib/labels';
import { RACE_DISCIPLINES, type Discipline, type Profile } from '@/lib/types';
import { flag } from '@/lib/util';
import { Button, Card, CardTitle, Chips, Field, Input, NumInput, PageHeader, Segmented, Select, Spinner } from './ui';
import { seasonOptions } from './onboarding';

export function ProfileView() {
  const { t, lang, locale } = usePrefs();
  const profile = useProfile();
  const countries = useMemo(() => countryOptions(locale), [locale]);
  const [p, setP] = useState<Profile | null>(null);
  const [dirty, setDirty] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (profile && !dirty) setP(profile); }, [profile, dirty]);
  const photo = useBlobUrl(p?.photoId);
  if (profile === undefined || !p) return <div className="flex justify-center py-20"><Spinner /></div>;
  const set = (x: Partial<Profile>) => { setP({ ...p, ...x }); setDirty(true); };
  const submit = async () => {
    if (!p.name.trim()) { toast.error(t('Please type your name.', 'Wpisz imię i nazwisko.')); return; }
    const c = countries.find((x) => x.cc === p.cc);
    await save(db.profile, { ...p, name: p.name.trim(), nationality: c?.name || p.nationality, fisCode: p.fisCode?.trim() || undefined, club: p.club?.trim() || undefined });
    setDirty(false);
    toast.success(t('Profile saved.', 'Zapisano profil.'));
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={t('My profile', 'Mój profil')} />
      <Card>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={() => file.current?.click()} className="group relative h-24 w-24 shrink-0 overflow-hidden rounded-full bg-card-2" aria-label={t('Change photo', 'Zmień zdjęcie')}>
            {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : <UserCircle className="m-auto h-full w-full p-4 text-text-3" />}
            <span className="absolute inset-x-0 bottom-0 flex justify-center bg-black/45 py-1 text-white opacity-90"><Camera className="h-4 w-4" /></span>
          </button>
          <input ref={file} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const id = await storePhoto(f, 600); await save(db.profile, { ...p, photoId: id }); setP({ ...p, photoId: id }); toast.success(t('Photo updated.', 'Zaktualizowano zdjęcie.')); }} />
          <div className="min-w-0">
            <div className="text-[22px] font-bold">{p.name}</div>
            <div className="text-[14px] text-text-2">{p.cc ? `${flag(p.cc)} ${countries.find((c) => c.cc === p.cc)?.name || p.cc}` : ''}{p.club ? ` · ${p.club}` : ''}</div>
            {p.photoId ? <button type="button" className="mt-1 text-[13px] text-text-3 hover:text-bad" onClick={async () => { await save(db.profile, { ...p, photoId: undefined }); setP({ ...p, photoId: undefined }); }}>{t('Remove photo', 'Usuń zdjęcie')}</button> : null}
          </div>
        </div>
      </Card>
      <Card>
        <CardTitle icon={<IdCard />} title={t('About you', 'O Tobie')} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Name', 'Imię i nazwisko')} className="sm:col-span-2"><Input value={p.name} onChange={(e) => set({ name: e.target.value })} autoComplete="name" /></Field>
          <Field label={t('Nationality', 'Narodowość')}><Select value={p.cc || ''} onChange={(e) => set({ cc: e.target.value || undefined })}><option value="">{t('Choose…', 'Wybierz…')}</option>{countries.map((c) => <option key={c.cc} value={c.cc}>{flag(c.cc)} {c.name}</option>)}</Select></Field>
          <Field label={t('Season', 'Sezon')}><Select value={p.season} onChange={(e) => set({ season: e.target.value })}>{[...new Set([p.season, ...seasonOptions()])].map((s) => <option key={s}>{s}</option>)}</Select></Field>
          <Field label={t('Sport', 'Sport')}><Input value={p.sport} onChange={(e) => set({ sport: e.target.value })} /></Field>
          <Field label={t('Club or team', 'Klub lub drużyna')} optional><Input value={p.club || ''} onChange={(e) => set({ club: e.target.value })} /></Field>
          <Field label={t('Year of birth', 'Rok urodzenia')} optional><NumInput value={p.birthYear} onChange={(v) => set({ birthYear: v })} /></Field>
          <Field label={t('FIS code', 'Kod FIS')} optional><Input value={p.fisCode || ''} onChange={(e) => set({ fisCode: e.target.value.replace(/\D/g, '') })} inputMode="numeric" /></Field>
          <Field label={t('Disciplines', 'Konkurencje')} className="sm:col-span-2"><Chips size="sm" options={RACE_DISCIPLINES.map((d) => ({ value: d, label: `${d} · ${discName(lang, d)}` }))} values={p.disciplines} onChangeMulti={(v) => set({ disciplines: v as Discipline[] })} /></Field>
          <Field label={t('I am', 'Jestem')} className="sm:col-span-2"><Segmented value={p.role} onChange={(v) => set({ role: v })} options={[{ value: 'athlete', label: t('Athlete', 'Zawodnikiem') }, { value: 'coach', label: t('Coach', 'Trenerem') }]} /></Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          {dirty ? <Button onClick={() => { setDirty(false); setP(profile); }}>{t('Cancel', 'Anuluj')}</Button> : null}
          <Button variant="primary" disabled={!dirty} onClick={submit}>{t('Save', 'Zapisz')}</Button>
        </div>
      </Card>
      <div className="grid gap-2 sm:grid-cols-3">
        <Link href="/passport/" className="card flex items-center gap-2 p-3.5 text-[14px] font-semibold hover:bg-card-2"><IdCard className="h-4 w-4 text-accent" />{t('Athlete passport', 'Paszport zawodnika')}</Link>
        <Link href="/stats/" className="card flex items-center gap-2 p-3.5 text-[14px] font-semibold hover:bg-card-2"><BarChart3 className="h-4 w-4 text-accent" />{t('Statistics', 'Statystyki')}</Link>
        <Link href="/competitions/" className="card flex items-center gap-2 p-3.5 text-[14px] font-semibold hover:bg-card-2"><Trophy className="h-4 w-4 text-gold" />{t('Competitions', 'Zawody')}</Link>
      </div>
    </div>
  );
}
