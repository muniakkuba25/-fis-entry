'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Award, CalendarDays, Clapperboard, Flag, Globe, Heart, Layers, MapPin, Mountain, MountainSnow, Timer } from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { useProfile } from '@/lib/hooks';
import { seasonsIn, totals, useData } from '@/lib/stats';
import { achievements, countryDays, highestElevation, MIN_N, placeStats } from '@/lib/analysis';
import { cn, countryName, flag, fmtDate, fmtHours, seasonOf, today } from '@/lib/util';
import { Card, CardTitle, Empty, PageHeader, Progress, Segmented, Select, Spinner, Stat } from './ui';
import { Avatar } from './shell';

export function PassportView() {
  const { t, lang, locale } = usePrefs();
  const data = useData();
  const profile = useProfile();
  const [scope, setScope] = useState<'all' | 'season'>('all');
  const [season, setSeason] = useState(seasonOf(today()));

  const view = useMemo(() => {
    if (!data) return null;
    const ss = scope === 'all' ? data.sessions : data.sessions.filter((s) => seasonOf(s.date) === season);
    const places = placeStats(data, ss);
    const fav = places.find((p) => p.place.favorite) || places.filter((p) => p.ratedN >= MIN_N && p.avgRating != null).sort((a, b) => b.avgRating! - a.avgRating!)[0];
    return { ss, tot: totals(data, ss), places, countries: countryDays(data, ss), elev: highestElevation(data, ss), fav, ach: achievements(data, ss), first: ss.find((s) => s.kind === 'training')?.date || ss[0]?.date };
  }, [data, scope, season]);
  if (!data || !view || profile === undefined) return <div className="flex justify-center py-20"><Spinner /></div>;
  const { tot } = view;
  const got = view.ach.filter((a) => a.date);
  const next = view.ach.filter((a) => !a.date).sort((a, b) => b.current / b.target - a.current / a.target).slice(0, 6);

  return (
    <div className="space-y-5">
      <PageHeader title={t('Athlete passport', 'Paszport zawodnika')} />
      <Card className="relative overflow-hidden border-accent/25 bg-gradient-to-br from-[#0d2436] via-card to-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar size={72} className="ring-2 ring-accent/40" />
          <div className="min-w-[11rem] flex-1">
            <div className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent">{t('Athlete passport', 'Paszport zawodnika')}</div>
            <h1 className="h-display break-words text-[28px] leading-tight">{profile?.name || t('Athlete', 'Zawodnik')}</h1>
            <div className="text-[13.5px] text-text-2">{profile?.cc ? `${flag(profile.cc)} ${countryName(profile.cc, locale)}` : ''}{profile?.club ? ` · ${profile.club}` : ''}{profile?.fisCode ? ` · FIS ${profile.fisCode}` : ''}</div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-col sm:items-end">
            <Segmented size="sm" value={scope} onChange={setScope} options={[{ value: 'all', label: t('Career', 'Kariera') }, { value: 'season', label: t('Season', 'Sezon') }]} />
            {scope === 'season' ? <Select className="h-9 w-auto text-sm" value={season} onChange={(e) => setSeason(e.target.value)}>{seasonsIn(data).map((s) => <option key={s} value={s}>{s}</option>)}</Select> : null}
          </div>
        </div>
        {view.countries.length ? <div className="mt-4 flex flex-wrap gap-1.5">{view.countries.map((c) => <span key={c.cc} title={`${countryName(c.cc, locale)} · ${c.n}`} className="inline-flex items-center gap-1 rounded-full bg-black/20 px-2.5 py-1 text-[13px]"><span className="text-[17px]">{flag(c.cc)}</span><span className="num text-text-2">{c.n}</span></span>)}</div> : null}
      </Card>

      {!view.ss.length ? <Empty icon={<Globe />} title={t('Your passport is still empty', 'Paszport jest jeszcze pusty')} text={t('Each training day and race adds countries, resorts and milestones here.', 'Każdy dzień treningu i start dodaje tu kraje, ośrodki i osiągnięcia.')} action={<Link href="/add/" className="inline-flex h-10 items-center rounded-full bg-accent px-4 font-semibold text-accent-ink">{t('Add a session', 'Dodaj wpis')}</Link>} /> : <>
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          <Stat label={t('Countries visited', 'Odwiedzone kraje')} value={view.countries.length} icon={<Globe />} />
          <Stat label={t('Ski resorts', 'Ośrodki')} value={view.places.length} icon={<MapPin />} />
          <Stat label={t('Days on snow', 'Dni na śniegu')} value={tot.daysOnSnow} icon={<MountainSnow />} />
          <Stat label={t('Total runs', 'Przejazdy')} value={tot.runs.toLocaleString(locale)} icon={<Layers />} />
          <Stat label={t('Total gates', 'Bramki')} value={tot.gates.toLocaleString(locale)} icon={<Flag />} />
          <Stat label={t('Videos', 'Filmy')} value={tot.videos} icon={<Clapperboard />} />
          <Stat label={t('Training hours', 'Godziny treningu')} value={tot.minutes ? fmtHours(tot.minutes) : '0'} icon={<Timer />} />
          <Stat label={t('Races', 'Starty')} value={tot.races} icon={<Award />} tone="gold" />
          <Stat label={t('Highest training elevation', 'Najwyżej położony trening')} value={view.elev ? `${view.elev.m.toLocaleString(locale)} m` : '–'} sub={view.elev ? `${view.elev.where} · ${fmtDate(view.elev.date, locale)}` : t('add course or resort elevations', 'dodaj wysokości tras lub ośrodków')} icon={<Mountain />} />
          <Stat label={t('Most visited resort', 'Najczęściej odwiedzany')} value={view.places[0]?.place.name || '–'} sub={view.places[0] ? t(`${view.places[0].days} days`, `${view.places[0].days} dni`) : undefined} icon={<MapPin />} />
          <Stat label={t('Favourite resort', 'Ulubiony ośrodek')} value={view.fav?.place.name || '–'} sub={view.fav ? (view.fav.place.favorite ? t('marked as favourite', 'oznaczony jako ulubiony') : `★ ${view.fav.avgRating!.toFixed(1)} · n = ${view.fav.ratedN}`) : t('star a place or rate sessions', 'oznacz miejsce lub oceniaj treningi')} icon={<Heart />} />
          <Stat label={t('First training day', 'Pierwszy trening')} value={view.first ? fmtDate(view.first, locale) : '–'} icon={<CalendarDays />} />
        </section>

        <Card>
          <CardTitle icon={<Award />} title={t('Achievements', 'Osiągnięcia')} sub={t(`${got.length} of ${view.ach.length} reached`, `${got.length} z ${view.ach.length} zdobytych`)} />
          {got.length ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              {got.map((a) => (
                <div key={a.id} className={cn('rounded-2xl border p-3 text-center', a.tone === 'gold' ? 'border-gold/40 bg-gold-soft' : 'border-accent/30 bg-accent-soft')}>
                  <div className="text-[28px] leading-none">{a.icon}</div>
                  <div className="mt-1.5 text-[13.5px] font-semibold leading-tight">{lang === 'pl' ? a.pl : a.en}</div>
                  <div className="mt-0.5 text-[11.5px] text-text-3">{fmtDate(a.date, locale)}</div>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-text-2">{t('Your first milestone is one training day away.', 'Pierwsze osiągnięcie jest o jeden dzień treningu stąd.')}</p>}
          {next.length ? <>
            <div className="mb-2 mt-5 text-[12.5px] font-semibold uppercase tracking-wide text-text-3">{t('Next up', 'Następne')}</div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {next.map((a) => (
                <div key={a.id} className="flex items-center gap-3 rounded-2xl bg-card-2 p-3">
                  <span className="text-[24px] opacity-50 grayscale">{a.icon}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-medium">{lang === 'pl' ? a.pl : a.en}</div>
                    <Progress value={Math.min(1, a.current / a.target)} className="mt-1.5" />
                    <div className="num mt-0.5 text-[11.5px] text-text-3">{a.current.toLocaleString(locale)} / {a.target.toLocaleString(locale)}</div>
                  </div>
                </div>
              ))}
            </div>
          </> : null}
        </Card>

        {view.places.length ? (
          <Card>
            <CardTitle icon={<MapPin />} title={t('Resorts', 'Ośrodki')} action={<Link href="/map/" className="text-sm font-semibold text-accent">{t('Map', 'Mapa')}</Link>} />
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {view.places.map((p) => (
                <div key={p.place.id} className="flex items-center gap-3 rounded-xl border border-line p-2.5">
                  <span className="text-[22px]">{flag(p.place.cc) || '📍'}</span>
                  <div className="min-w-0 flex-1"><div className="truncate text-[14px] font-semibold">{p.place.name}</div><div className="text-[12px] text-text-3">{p.days} {t('days', 'dni')} · {p.runs} {t('runs', 'przejazdów')}{p.races ? ` · ${p.races} ${t('races', 'startów')}` : ''}</div></div>
                </div>
              ))}
            </div>
          </Card>
        ) : null}
      </>}
    </div>
  );
}
