'use client';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { Clapperboard, Flag, Star, Trophy } from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { db } from '@/lib/db';
import { COLORS, COMP_CAT, DISC, SNOW, VISIBILITY, WEATHER, colorLabel, label, sessionTypeName, type ColorKey } from '@/lib/labels';
import { colorKeyOf, partOfDay, type KindFilter, useKindFilter } from '@/lib/stats';
import type { Run, Session, Video } from '@/lib/types';
import { cn, flag, fmtDate } from '@/lib/util';
import { shownValue } from '@/lib/weather';
import { Badge, Segmented } from './ui';
import { VideoThumb } from './fields';
import { WeatherIcon } from './weather-card';

export function sessionColor(s: Session, theme: 'dark' | 'light') { return COLORS[colorKeyOf(s)][theme]; }

export function sessionTitle(s: Session, lang: 'en' | 'pl') {
  if (s.kind === 'competition') return s.comp?.name || `${label(lang, COMP_CAT[s.comp?.category || 'OTHER'])} ${DISC[s.discipline].short}`;
  if (s.sessionType === 'physical' || s.sessionType === 'recovery') return sessionTypeName(lang, s.sessionType);
  return label(lang, DISC[s.discipline].name);
}
export function partLabel(start: string | undefined, t: (a: string, b: string) => string) {
  const p = partOfDay(start);
  return p === 'morning' ? t('Morning', 'Rano') : p === 'afternoon' ? t('Afternoon', 'Po południu') : p === 'evening' ? t('Evening', 'Wieczorem') : '';
}

/** Coloured chip with a text label: colour is never the only cue. */
export function ColorChip({ k, short, className }: { k: ColorKey; short?: boolean; className?: string }) {
  const { lang, theme } = usePrefs();
  const c = COLORS[k][theme];
  const text = short ? (k === 'RACE' ? (lang === 'pl' ? 'Start' : 'Race') : k === 'RECOVERY' ? (lang === 'pl' ? 'Reg.' : 'Rec.') : k === 'GYM' ? (lang === 'pl' ? 'Siłka' : 'Gym') : k === 'FREE' ? (lang === 'pl' ? 'Swob.' : 'Free') : k === 'DRILLS' ? (lang === 'pl' ? 'Ćwicz.' : 'Drills') : k) : colorLabel(lang, k);
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1 truncate rounded-md px-1.5 py-[1px] text-[11px] font-semibold leading-4', className)} style={{ background: c + '2e', color: 'var(--text)', boxShadow: `inset 2px 0 0 ${c}` }}>
      {text}
    </span>
  );
}
export function ColorLegend({ keys }: { keys?: ColorKey[] }) {
  const ks: ColorKey[] = keys || ['SL', 'GS', 'SG', 'DH', 'FREE', 'RACE', 'DRILLS', 'RECOVERY', 'GYM'];
  return <div className="flex flex-wrap gap-1.5">{ks.map((k) => <ColorChip key={k} k={k} />)}</div>;
}

export function KindFilterBar({ className }: { className?: string }) {
  const { t } = usePrefs();
  const [k, setK] = useKindFilter();
  return (
    <Segmented<KindFilter> className={className} size="sm" value={k} onChange={setK} options={[
      { value: 'all', label: t('All activities', 'Wszystko') },
      { value: 'training', label: <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-accent" />{t('Training', 'Treningi')}</span> },
      { value: 'competition', label: <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-gold" />{t('Competitions', 'Zawody')}</span> },
    ]} />
  );
}

export function KindBadge({ s, className }: { s: Session; className?: string }) {
  const { t } = usePrefs();
  return s.kind === 'competition'
    ? <Badge tone="gold" className={className}><Trophy className="h-3 w-3" />{t('Competition', 'Zawody')}</Badge>
    : <Badge tone="blue" className={className}><Flag className="h-3 w-3" />{t('Training', 'Trening')}</Badge>;
}

/** One-line conditions summary like "Hard packed · Sunny · Good visibility". */
export function conditionsLine(s: Session, lang: 'en' | 'pl') {
  const parts: string[] = [];
  const snow = [...new Set([...s.snow.start, ...s.snow.end])];
  if (snow.length) parts.push(snow.map((k) => label(lang, SNOW[k].name)).join(' → '));
  if (s.weatherKinds.length) parts.push(s.weatherKinds.map((k) => label(lang, WEATHER[k])).join(', '));
  if (s.visibility) parts.push(`${label(lang, VISIBILITY[s.visibility])}${lang === 'pl' ? '' : ' visibility'}`);
  return parts.join(' · ');
}

export function useSessionThumb(sessionId: string): Video | undefined {
  return useLiveQuery(async () => {
    const vs = await db.videos.where('sessionId').equals(sessionId).toArray();
    vs.sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || (a.recordedAt || 0) - (b.recordedAt || 0));
    return vs[0];
  }, [sessionId]);
}

/** A session in a list: thumbnail, title, place, runs, rating and weather. */
export function SessionRow({ s, runs, showDate = true, className }: { s: Session; runs?: Run[]; showDate?: boolean; className?: string }) {
  const { t, lang, locale, theme } = usePrefs();
  const thumb = useSessionThumb(s.id);
  const temp = shownValue(s.weather, 'temp').v;
  const c = sessionColor(s, theme);
  return (
    <Link href={`/day/?d=${s.date}#s-${s.id}`} className={cn('group flex items-center gap-3 rounded-2xl p-2 transition hover:bg-card-2', className)}>
      <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl bg-card-3">
        {thumb ? <VideoThumb v={thumb} className="h-full w-full" /> : <div className="flex h-full w-full items-center justify-center" style={{ background: c + '22' }}><Clapperboard className="h-5 w-5 text-text-3" /></div>}
        <span className="absolute inset-y-0 left-0 w-1" style={{ background: c }} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold">{sessionTitle(s, lang)}</span>
          {s.favorite ? <Star className="h-3.5 w-3.5 shrink-0 fill-gold text-gold" /> : null}
        </div>
        <div className="truncate text-[13px] text-text-2">{showDate ? fmtDate(s.date, locale, { weekday: 'short', day: 'numeric', month: 'short' }) : partLabel(s.start, t)}{s.place ? ` · ${flag(s.place.cc)} ${s.place.name}` : ''}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-text-3">
          <span className={cn('h-1.5 w-1.5 rounded-full', s.kind === 'competition' ? 'bg-gold' : 'bg-accent')} />
          {runs ? <span>{t(`${runs.length} runs`, `${runs.length} przej.`)}</span> : null}
          {s.rating != null ? <span>· {s.rating}/10</span> : null}
          {s.kind === 'competition' && s.comp?.finalPos ? <span>· {t('place', 'miejsce')} {s.comp.finalPos}</span> : null}
          {s.kind === 'competition' && s.comp?.fisPoints != null ? <span>· {s.comp.fisPoints.toFixed(2)} {t('pts', 'pkt')}</span> : null}
          {s.weather ? <span className="inline-flex items-center gap-0.5">· <WeatherIcon code={s.weather.code} className="h-3.5 w-3.5" />{temp != null ? `${Math.round(temp)}°` : ''}</span> : null}
        </div>
      </div>
    </Link>
  );
}
