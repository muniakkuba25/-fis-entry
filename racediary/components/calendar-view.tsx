'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { COLORS } from '@/lib/labels';
import { byKind, colorKeyOf, monthGrid, monthsOfSeason, onSnow, seasonsIn, useData, useKindFilter, type Data } from '@/lib/stats';
import type { Session } from '@/lib/types';
import { addDays, cn, fmtDate, parseYmd, seasonOf, startOfWeek, today, flag } from '@/lib/util';
import { shownValue } from '@/lib/weather';
import { Button, Segmented, Select, Spinner } from './ui';
import { ColorChip, ColorLegend, KindFilterBar, partLabel, sessionColor, sessionTitle, useSessionThumb } from './session-bits';
import { VideoThumb } from './fields';
import { WeatherIcon } from './weather-card';

type View = 'day' | 'week' | 'month' | 'season' | 'year';

export function CalendarView() {
  const { t, locale } = usePrefs();
  const data = useData();
  const [kind] = useKindFilter();
  const [view, setView] = useState<View>('month');
  const [anchor, setAnchor] = useState(today());
  const [season, setSeason] = useState(seasonOf(today()));
  useEffect(() => { const v = localStorage.getItem('rd.calView') as View | null; if (v) setView(v); }, []);
  const changeView = (v: View) => { setView(v); localStorage.setItem('rd.calView', v); };

  const sessions = useMemo(() => (data ? data.sessions.filter(byKind(kind)) : []), [data, kind]);
  const byDate = useMemo(() => {
    const m = new Map<string, Session[]>();
    for (const s of sessions) { const l = m.get(s.date); if (l) l.push(s); else m.set(s.date, [s]); }
    for (const l of m.values()) l.sort((a, b) => (a.start || '99').localeCompare(b.start || '99'));
    return m;
  }, [sessions]);

  if (!data) return <div className="flex justify-center py-20"><Spinner /></div>;
  const seasons = seasonsIn(data);
  const step = (dir: -1 | 1) => {
    if (view === 'day') setAnchor(addDays(anchor, dir));
    else if (view === 'week') setAnchor(addDays(anchor, 7 * dir));
    else if (view === 'month') { const d = parseYmd(anchor); d.setDate(1); d.setMonth(d.getMonth() + dir); setAnchor(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`); }
    else if (view === 'season') { const a = Number(season.slice(0, 4)) + dir; setSeason(`${a}/${a + 1}`); }
    else { const y = Number(anchor.slice(0, 4)) + dir; setAnchor(`${y}-01-01`); }
  };
  const title = view === 'day' ? fmtDate(anchor, locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : view === 'week' ? `${fmtDate(startOfWeek(anchor), locale, { day: 'numeric', month: 'short' })} – ${fmtDate(addDays(startOfWeek(anchor), 6), locale, { day: 'numeric', month: 'short', year: 'numeric' })}`
      : view === 'month' ? parseYmd(anchor).toLocaleDateString(locale, { month: 'long', year: 'numeric' })
        : view === 'season' ? t(`Season ${season}`, `Sezon ${season}`) : anchor.slice(0, 4);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-display text-[30px] sm:text-[36px]">{t('Calendar', 'Kalendarz')}</h1>
          <p className="text-text-2">{t('Tap a day to open its diary.', 'Dotknij dnia, aby otworzyć dziennik.')}</p>
        </div>
        <KindFilterBar />
      </div>
      <div className="sticky top-[calc(env(safe-area-inset-top)+56px)] z-20 -mx-4 mb-4 border-b border-line bg-bg/85 px-4 py-2.5 backdrop-blur md:top-0 md:mx-0 md:rounded-2xl md:border md:px-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button size="icon-sm" variant="ghost" onClick={() => step(-1)} aria-label={t('Previous', 'Wstecz')}><ChevronLeft className="h-5 w-5" /></Button>
            <Button size="icon-sm" variant="ghost" onClick={() => step(1)} aria-label={t('Next', 'Dalej')}><ChevronRight className="h-5 w-5" /></Button>
            <span className="ml-1 text-[17px] font-semibold capitalize">{title}</span>
            <Button size="sm" variant="ghost" className="ml-1" onClick={() => { setAnchor(today()); setSeason(seasonOf(today())); }}>{t('Today', 'Dziś')}</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {view === 'season' ? <Select className="h-9 w-auto text-sm" value={season} onChange={(e) => setSeason(e.target.value)} aria-label={t('Season', 'Sezon')}>{seasons.map((s) => <option key={s} value={s}>{s}</option>)}</Select> : null}
            <Segmented<View> size="sm" value={view} onChange={changeView} options={[
              { value: 'day', label: t('Day', 'Dzień') }, { value: 'week', label: t('Week', 'Tydzień') }, { value: 'month', label: t('Month', 'Miesiąc') },
              { value: 'season', label: t('Season', 'Sezon') }, { value: 'year', label: t('Year', 'Rok') },
            ]} />
          </div>
        </div>
      </div>

      {view === 'month' ? <MonthGrid month={anchor.slice(0, 7)} byDate={byDate} data={data} />
        : view === 'week' ? <WeekView start={startOfWeek(anchor)} byDate={byDate} data={data} />
          : view === 'day' ? <DayList date={anchor} byDate={byDate} data={data} />
            : view === 'season' ? <MiniMonths months={monthsOfSeason(season)} byDate={byDate} onMonth={(m) => { setAnchor(m + '-01'); changeView('month'); }} />
              : <MiniMonths months={Array.from({ length: 12 }, (_, i) => `${anchor.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`)} byDate={byDate} onMonth={(m) => { setAnchor(m + '-01'); changeView('month'); }} />}

      <div className="mt-6"><ColorLegend /></div>
    </div>
  );
}

const WEEKDAYS = (locale: string) => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' }));

function MonthGrid({ month, byDate, data }: { month: string; byDate: Map<string, Session[]>; data: Data }) {
  const { t, locale, lang } = usePrefs();
  const router = useRouter();
  const days = monthGrid(month);
  const td = today();
  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-card">
      <div className="grid grid-cols-7 border-b border-line bg-card-2/60 text-center text-[12px] font-semibold uppercase tracking-wide text-text-3">
        {WEEKDAYS(locale).map((w) => <div key={w} className="py-2">{w}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d, i) => {
          const ss = byDate.get(d) || [];
          const inMonth = d.startsWith(month);
          const runs = ss.reduce((a, s) => a + (data.runsBySession.get(s.id)?.length || 0), 0);
          return (
            <button key={d} type="button" onClick={() => router.push(`/day/?d=${d}`)}
              className={cn('group relative flex min-h-[76px] flex-col gap-1 border-line p-1 text-left transition hover:bg-card-2 sm:min-h-[118px] sm:p-1.5', i % 7 !== 6 ? 'border-r' : '', i < days.length - 7 ? 'border-b' : '', !inMonth ? 'bg-bg/40 text-text-3' : '')}
              aria-label={`${fmtDate(d, locale)}${ss.length ? ` · ${ss.map((s) => sessionTitle(s, lang)).join(', ')}` : ''}`}>
              <span className={cn('num flex h-6 w-6 items-center justify-center rounded-full text-[12.5px] font-semibold', d === td ? 'bg-accent text-accent-ink' : '')}>{Number(d.slice(8))}</span>
              {ss.length ? (
                <>
                  <div className="hidden sm:block"><CellDetail s={ss[0]} runs={runs} /></div>
                  <div className="flex flex-col gap-0.5">{ss.slice(0, 3).map((s) => <ColorChip key={s.id} k={colorKeyOf(s)} short className="w-full" />)}</div>
                  {ss.length > 3 ? <span className="text-[10.5px] text-text-3">+{ss.length - 3}</span> : null}
                </>
              ) : inMonth ? <Plus className="absolute bottom-1.5 right-1.5 h-3.5 w-3.5 text-text-3 opacity-0 transition group-hover:opacity-100" aria-hidden /> : null}
              {ss.length ? <span className="sr-only">{t(`${runs} runs`, `${runs} przejazdów`)}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
function CellDetail({ s, runs }: { s: Session; runs: number }) {
  const { t } = usePrefs();
  const thumb = useSessionThumb(s.id);
  const temp = shownValue(s.weather, 'temp').v;
  return (
    <div className="space-y-0.5">
      {thumb ? <VideoThumb v={thumb} className="aspect-[16/8] w-full" /> : null}
      <div className="flex items-center justify-between gap-1 text-[10.5px] text-text-2">
        <span className="truncate">{s.place?.name || ''}</span>
        {s.weather ? <span className="flex shrink-0 items-center gap-0.5"><WeatherIcon code={s.weather.code} className="h-3 w-3" />{temp != null ? `${Math.round(temp)}°` : ''}</span> : null}
      </div>
      <div className="text-[10.5px] text-text-3">{runs ? t(`${runs} runs`, `${runs} przej.`) : ''}{s.rating != null ? ` · ${s.rating}/10` : ''}</div>
    </div>
  );
}

function WeekView({ start, byDate, data }: { start: string; byDate: Map<string, Session[]>; data: Data }) {
  const { t, locale } = usePrefs();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="grid gap-2 lg:grid-cols-7">
      {days.map((d) => {
        const ss = byDate.get(d) || [];
        return (
          <div key={d} className={cn('rounded-2xl border border-line bg-card p-2', d === today() ? 'ring-1 ring-accent' : '')}>
            <Link href={`/day/?d=${d}`} className="mb-1.5 flex items-baseline justify-between px-1">
              <span className="text-[13px] font-semibold capitalize">{fmtDate(d, locale, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              {!ss.length ? <span className="text-[11px] text-text-3">{t('Rest', 'Wolne')}</span> : null}
            </Link>
            <div className="space-y-2">{ss.map((s) => <WeekCard key={s.id} s={s} runs={data.runsBySession.get(s.id)?.length || 0} />)}</div>
          </div>
        );
      })}
    </div>
  );
}
function WeekCard({ s, runs }: { s: Session; runs: number }) {
  const { t, lang, theme } = usePrefs();
  const thumb = useSessionThumb(s.id);
  const temp = shownValue(s.weather, 'temp').v;
  const c = sessionColor(s, theme);
  return (
    <Link href={`/day/?d=${s.date}#s-${s.id}`} className="block overflow-hidden rounded-xl border border-line bg-card-2/60 transition hover:bg-card-2" style={{ boxShadow: `inset 3px 0 0 ${c}` }}>
      {thumb ? <VideoThumb v={thumb} className="aspect-video w-full rounded-none" /> : null}
      <div className="space-y-0.5 p-2 pl-3">
        <ColorChip k={colorKeyOf(s)} />
        <div className="truncate text-[13.5px] font-semibold">{sessionTitle(s, lang)}</div>
        <div className="truncate text-[12px] text-text-2">{partLabel(s.start, t)}{s.place ? ` · ${flag(s.place.cc)} ${s.place.name}` : ''}</div>
        <div className="flex items-center gap-1.5 text-[11.5px] text-text-3">
          <span>{t(`${runs} runs`, `${runs} przej.`)}</span>
          {s.rating != null ? <span>· {s.rating}/10</span> : null}
          {s.weather ? <span className="inline-flex items-center gap-0.5">· <WeatherIcon code={s.weather.code} className="h-3 w-3" />{temp != null ? `${Math.round(temp)}°` : ''}</span> : null}
        </div>
      </div>
    </Link>
  );
}

function DayList({ date, byDate, data }: { date: string; byDate: Map<string, Session[]>; data: Data }) {
  const { t } = usePrefs();
  const ss = byDate.get(date) || [];
  return (
    <div className="space-y-2">
      {ss.length ? ss.map((s) => <WeekCardWide key={s.id} s={s} runs={data.runsBySession.get(s.id)?.length || 0} />) : <p className="rounded-2xl bg-card p-6 text-center text-text-2">{t('Nothing recorded on this day.', 'Brak wpisów tego dnia.')}</p>}
      <Link href={`/day/?d=${date}`} className="block text-center text-sm font-semibold text-accent">{t('Open the full day diary', 'Otwórz pełny dziennik dnia')} →</Link>
    </div>
  );
}
function WeekCardWide({ s, runs }: { s: Session; runs: number }) {
  const { t, lang, theme } = usePrefs();
  const thumb = useSessionThumb(s.id);
  const temp = shownValue(s.weather, 'temp').v;
  return (
    <Link href={`/day/?d=${s.date}#s-${s.id}`} className="flex gap-3 rounded-2xl border border-line bg-card p-3" style={{ boxShadow: `inset 4px 0 0 ${sessionColor(s, theme)}` }}>
      <div className="h-20 w-32 shrink-0 overflow-hidden rounded-xl bg-card-3">{thumb ? <VideoThumb v={thumb} className="h-full w-full" /> : null}</div>
      <div className="min-w-0">
        <ColorChip k={colorKeyOf(s)} />
        <div className="mt-0.5 text-[16px] font-semibold">{sessionTitle(s, lang)}</div>
        <div className="text-[13px] text-text-2">{partLabel(s.start, t)}{s.start ? ` ${s.start}` : ''}{s.place ? ` · ${flag(s.place.cc)} ${s.place.name}` : ''}</div>
        <div className="text-[12.5px] text-text-3">{t(`${runs} runs`, `${runs} przejazdów`)}{s.rating != null ? ` · ${s.rating}/10` : ''}{temp != null ? ` · ${Math.round(temp)}°C` : ''}</div>
      </div>
    </Link>
  );
}

function MiniMonths({ months, byDate, onMonth }: { months: string[]; byDate: Map<string, Session[]>; onMonth: (m: string) => void }) {
  const { t, locale, lang, theme } = usePrefs();
  const router = useRouter();
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {months.map((m) => {
        const days = monthGrid(m);
        const ss = [...byDate.entries()].filter(([d]) => d.startsWith(m)).flatMap(([, l]) => l);
        const snowDays = new Set(ss.filter(onSnow).map((s) => s.date)).size;
        const races = ss.filter((s) => s.kind === 'competition').length;
        return (
          <div key={m} className="rounded-2xl border border-line bg-card p-3">
            <button type="button" onClick={() => onMonth(m)} className="mb-2 flex w-full items-baseline justify-between text-left">
              <span className="text-[14px] font-semibold capitalize">{parseYmd(m + '-01').toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</span>
              <span className="text-[11.5px] text-text-3">{snowDays ? t(`${snowDays} on snow`, `${snowDays} na śniegu`) : ''}{races ? ` · ${races} ${t('races', 'starty')}` : ''}</span>
            </button>
            <div className="grid grid-cols-7 gap-[3px]">
              {days.map((d) => {
                const l = byDate.get(d) || [];
                const inM = d.startsWith(m);
                const c = l.length ? COLORS[colorKeyOf(l[0])][theme] : undefined;
                return (
                  <button key={d} type="button" disabled={!inM} onClick={() => router.push(`/day/?d=${d}`)} title={l.length ? l.map((s) => sessionTitle(s, lang)).join(', ') : undefined}
                    className={cn('num flex aspect-square items-center justify-center rounded-[5px] text-[10px] font-semibold', !inM ? 'invisible' : l.length ? 'text-white' : 'bg-card-2 text-text-3', d === today() ? 'ring-1 ring-accent' : '')}
                    style={c ? { background: c, textShadow: '0 1px 1px rgba(0,0,0,.45)' } : undefined} aria-label={`${fmtDate(d, locale)}${l.length ? ': ' + l.map((s) => sessionTitle(s, lang)).join(', ') : ''}`}>
                    {Number(d.slice(8))}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
