'use client';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import {
  CalendarDays, ChartColumn, CloudSun, Flag, Flame, Gauge, Layers, ListFilter, MapPin, MessageSquareQuote, MountainSnow, Snowflake, Sparkles, Star, Timer, Trophy, Warehouse, X,
} from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import {
  byKind, disciplineShare, monthlyActivity, monthsOfSeason, seasonsIn, snowOf, techSeries, totals, useData, useKindFilter, completion,
} from '@/lib/stats';
import {
  applyFilter, coachNotes, countValues, courseBests, equipmentUse, filterOptions, longestStreak, MIN_N, monthlyRatings, placeDays, raceBests, recurringWords,
  runsOf, runsPerDiscipline, seasonTable, snowAnalysis, weekLabel, weeklySessions, type StatFilter,
} from '@/lib/analysis';
import { COMP_CAT, DISC, discName, EQUIP, label, mistakeName, SESSION_TYPE, SNOW, WEATHER } from '@/lib/labels';
import { DISCIPLINES, SESSION_TYPES, SNOW_KINDS, type Discipline, type SessionType, type SnowKind } from '@/lib/types';
import { cn, countryName, flag, fmt1, fmtDate, fmtHours, fmtTime, seasonOf, seasonRange, today } from '@/lib/util';
import { Badge, Button, Card, CardTitle, Empty, Field, Input, PageHeader, Select, Sheet, Spinner, Stat } from './ui';
import { KindFilterBar } from './session-bits';
import { BarList, DisciplineDonut, MonthlyBars, SimpleBars, TrendLine } from './charts';
import { discColor } from './fields';

/** "n = 4" or "not enough data" next to a number, so small samples are never presented as conclusions. */
export function NNote({ n, min = MIN_N }: { n: number; min?: number }) {
  const { t } = usePrefs();
  return <span className={cn('text-[11.5px]', n < min ? 'text-gold' : 'text-text-3')}>{n < min ? t(`not enough data (n = ${n})`, `za mało danych (n = ${n})`) : `n = ${n}`}</span>;
}

export function StatsView() {
  const { t, lang, locale, theme } = usePrefs();
  const data = useData();
  const [kind] = useKindFilter();
  const [f, setF] = useState<StatFilter>({ season: seasonOf(today()) });
  const [open, setOpen] = useState(false);

  const view = useMemo(() => {
    if (!data) return null;
    const ss = applyFilter(data, data.sessions.filter(byKind(kind)), f);
    const months = f.season === 'all'
      ? [...new Set(ss.map((s) => s.date.slice(0, 7)))].sort()
      : monthsOfSeason(f.season);
    const [sFrom, sTo] = f.season === 'all' ? [ss[0]?.date || today(), ss[ss.length - 1]?.date || today()] : seasonRange(f.season);
    const weekFrom = f.from || sFrom, weekTo = f.to || (sTo > today() ? today() : sTo);
    const runs = runsOf(data, ss);
    return {
      ss, months, runs, tot: totals(data, ss), share: disciplineShare(ss), perDisc: runsPerDiscipline(data, ss),
      monthly: f.season === 'all' ? months.map((m) => { const x = ss.filter((s) => s.date.startsWith(m)); return { month: m, training: new Set(x.filter((s) => s.kind === 'training').map((s) => s.date)).size, races: new Set(x.filter((s) => s.kind === 'competition').map((s) => s.date)).size }; }) : monthlyActivity(ss, f.season),
      tech: techSeries(ss), ratings: monthlyRatings(ss, months), weeks: weeklySessions(ss, weekFrom, weekTo), longest: longestStreak(ss),
      seasons: seasonTable(data, applyFilter(data, data.sessions.filter(byKind(kind)), { ...f, season: 'all', from: undefined, to: undefined })),
      places: placeDays(data, ss), equipment: equipmentUse(data, ss), snow: countValues(ss.map(snowOf)), weather: countValues(ss.map((s) => s.weatherKinds)),
      snowRows: snowAnalysis(data, ss), courses: courseBests(data, ss), races: raceBests(ss), notes: coachNotes(data, ss), dnf: completion(runs.map((x) => x.r)),
    };
  }, [data, kind, f]);

  if (!data || !view) return <div className="flex justify-center py-20"><Spinner /></div>;
  const { tot } = view;
  const opts = filterOptions(data);
  const activeChips: { k: keyof StatFilter; label: string }[] = [];
  if (f.from || f.to) activeChips.push({ k: 'from', label: `${f.from ? fmtDate(f.from, locale) : '…'} – ${f.to ? fmtDate(f.to, locale) : '…'}` });
  if (f.discipline) activeChips.push({ k: 'discipline', label: discName(lang, f.discipline) });
  if (f.cc) activeChips.push({ k: 'cc', label: `${flag(f.cc)} ${countryName(f.cc, locale)}` });
  if (f.placeId) activeChips.push({ k: 'placeId', label: data.placeById.get(f.placeId)?.name || '?' });
  if (f.coach) activeChips.push({ k: 'coach', label: f.coach });
  if (f.equipmentId) { const e = data.equipment.find((x) => x.id === f.equipmentId); activeChips.push({ k: 'equipmentId', label: e ? `${e.brand} ${e.model}`.trim() : '?' }); }
  if (f.snow) activeChips.push({ k: 'snow', label: label(lang, SNOW[f.snow].name) });
  if (f.sessionType) activeChips.push({ k: 'sessionType', label: label(lang, SESSION_TYPE[f.sessionType]) });
  const clear = (k: keyof StatFilter) => setF((p) => ({ ...p, [k]: undefined, ...(k === 'from' ? { to: undefined } : {}) }));
  const avgGates = tot.sessions ? tot.gates / Math.max(1, view.ss.filter((s) => (data.runsBySession.get(s.id) || []).length).length) : 0;
  const weeksActive = view.weeks.filter((w) => w.n > 0).length;
  const notEnough = view.ss.length === 0;

  return (
    <div className="space-y-5">
      <PageHeader title={t('Statistics', 'Statystyki')} subtitle={t('Everything here is calculated from your diary.', 'Wszystko tutaj liczy się z Twojego dziennika.')} />
      <div className="flex flex-wrap items-center gap-2">
        <Select className="h-9 w-auto text-sm" value={f.season} onChange={(e) => setF({ ...f, season: e.target.value })} aria-label={t('Season', 'Sezon')}>
          <option value="all">{t('All seasons', 'Wszystkie sezony')}</option>
          {seasonsIn(data).map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <KindFilterBar />
        <Button size="sm" onClick={() => setOpen(true)}><ListFilter className="h-4 w-4" />{t('Filters', 'Filtry')}{activeChips.length ? <Badge tone="blue" className="ml-1">{activeChips.length}</Badge> : null}</Button>
        {activeChips.map((c) => (
          <button key={c.k} type="button" onClick={() => clear(c.k)} className="inline-flex h-8 items-center gap-1 rounded-full bg-accent-soft px-3 text-[13px] font-medium text-accent">
            {c.label}<X className="h-3.5 w-3.5" aria-label={t('Remove filter', 'Usuń filtr')} />
          </button>
        ))}
      </div>

      {notEnough ? (
        <Empty icon={<ChartColumn />} title={t('Nothing matches these filters', 'Nic nie pasuje do filtrów')} text={data.sessions.length ? t('Change the season or remove a filter.', 'Zmień sezon lub usuń filtr.') : t('Statistics appear after you save your first training or race.', 'Statystyki pojawią się po zapisaniu pierwszego treningu lub startu.')}
          action={!data.sessions.length ? <Link href="/add/" className="inline-flex h-10 items-center rounded-full bg-accent px-4 font-semibold text-accent-ink">{t('Add a session', 'Dodaj wpis')}</Link> : <Button onClick={() => setF({ season: 'all' })}>{t('Show everything', 'Pokaż wszystko')}</Button>} />
      ) : null}

      {!notEnough ? <>
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          <Stat label={t('Days on snow', 'Dni na śniegu')} value={tot.daysOnSnow} icon={<MountainSnow />} />
          <Stat label={t('Training sessions', 'Treningi')} value={tot.trainingSessions} icon={<Flag />} />
          <Stat label={t('Races', 'Starty')} value={tot.races} sub={`${tot.raceDays} ${t('race days', 'dni startowych')}`} icon={<Trophy />} tone="gold" />
          <Stat label={t('Training hours', 'Godziny treningu')} value={tot.minutes ? fmtHours(tot.minutes) : '0'} icon={<Timer />} />
          <Stat label={t('Total runs', 'Przejazdy')} value={tot.runs.toLocaleString(locale)} icon={<Layers />} />
          <Stat label={t('Gates completed', 'Ukończone bramki')} value={tot.gates.toLocaleString(locale)} sub={t(`≈ ${Math.round(avgGates)} per session with runs`, `≈ ${Math.round(avgGates)} na trening z przejazdami`)} icon={<Flag />} />
          <Stat label={t('Completion', 'Ukończone przejazdy')} value={view.dnf != null ? `${Math.round(view.dnf)}%` : '–'} sub={view.dnf != null ? `${t('DNF/DSQ', 'DNF/DSQ')} ${Math.round(100 - view.dnf)}% · n = ${tot.finishedRuns + tot.dnfRuns}` : t('no run results yet', 'brak wyników przejazdów')} icon={<Gauge />} />
          <Stat label={t('Average rating', 'Średnia ocena')} value={tot.avgRating != null ? tot.avgRating.toFixed(1) : '–'} sub={<NNote n={tot.ratedSessions} min={1} />} icon={<Star />} />
          <Stat label={t('Videos', 'Filmy')} value={tot.videos} icon={<Sparkles />} />
          <Stat label={t('Ski resorts', 'Ośrodki')} value={tot.resorts} icon={<MapPin />} />
          <Stat label={t('Countries', 'Kraje')} value={tot.countries} icon={<MapPin />} />
          <Stat label={t('Longest streak', 'Najdłuższa seria')} value={view.longest.n} sub={view.longest.from ? `${fmtDate(view.longest.from, locale, { day: 'numeric', month: 'short' })} – ${fmtDate(view.longest.to, locale, { day: 'numeric', month: 'short' })}` : t('days in a row', 'dni z rzędu')} icon={<Flame />} tone="gold" />
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardTitle icon={<CalendarDays />} title={t('Training days per month', 'Dni treningowe w miesiącu')} sub={t('Blue: training days · gold: race days', 'Niebieskie: dni treningowe · złote: dni startowe')} />
            <MonthlyBars data={view.monthly} />
          </Card>
          <Card>
            <CardTitle icon={<MountainSnow />} title={t('Training distribution', 'Podział treningów')} sub={t('Sessions on snow per discipline', 'Treningi na śniegu według konkurencji')} />
            {view.share.length ? <DisciplineDonut data={view.share} unit={t('sessions', 'treningi')} /> : <p className="text-sm text-text-2">{t('No sessions on snow in this selection.', 'Brak treningów na śniegu w tym wyborze.')}</p>}
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardTitle icon={<Layers />} title={t('Runs per discipline', 'Przejazdy według konkurencji')} />
            <BarList rows={view.perDisc.map((x) => ({ label: `${x.k} · ${discName(lang, x.k)}`, v: x.n, color: discColor(x.k, theme) }))} empty={t('No runs recorded yet.', 'Brak zapisanych przejazdów.')} />
          </Card>
          <Card className="lg:col-span-2">
            <CardTitle icon={<Flame />} title={t('Training consistency', 'Regularność treningów')} sub={t(`Sessions per week · ${weeksActive} of ${view.weeks.length} weeks with training`, `Treningi w tygodniu · ${weeksActive} z ${view.weeks.length} tygodni z treningiem`)} />
            {view.weeks.length ? <SimpleBars data={view.weeks.slice(-26).map((w) => ({ label: weekLabel(w.week, locale), v: w.n, title: `${t('Week of', 'Tydzień od')} ${fmtDate(w.week, locale)} · ${w.days} ${t('days', 'dni')}` }))} name={t('Sessions', 'Treningi')} height={180} /> : null}
            <p className="mt-2 text-[12.5px] text-text-3">{t(`Average ${(view.ss.length / Math.max(1, view.weeks.length)).toFixed(1)} sessions per week. Recovery days are not counted.`, `Średnio ${(view.ss.length / Math.max(1, view.weeks.length)).toFixed(1)} treningu w tygodniu. Regeneracja się nie liczy.`)}</p>
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardTitle icon={<Sparkles />} title={t('Technical progression', 'Postęp techniczny')} sub={t('Average technique rating per session (1–10)', 'Średnia ocena techniki na trening (1–10)')} action={<Link href="/technique/" className="text-sm font-semibold text-accent">{t('Details', 'Szczegóły')}</Link>} />
            {view.tech.length >= 2 ? <TrendLine data={view.tech} name={t('Technique', 'Technika')} domain={[0, 10]} /> : <p className="text-sm text-text-2">{t('Rate your technique in at least two sessions to see a trend.', 'Oceń technikę w co najmniej dwóch treningach, aby zobaczyć trend.')} <NNote n={view.tech.length} min={2} /></p>}
          </Card>
          <Card>
            <CardTitle icon={<Star />} title={t('Monthly performance', 'Forma w miesiącach')} sub={t('Average session rating per month', 'Średnia ocena treningu w miesiącu')} />
            {view.ratings.some((r) => r.v != null) ? (
              <SimpleBars data={view.ratings.filter((r) => r.n > 0).map((r) => ({ label: fmtDate(r.month + '-01', locale, { month: 'short' }), v: Math.round(r.v! * 10) / 10, title: `${fmtDate(r.month + '-01', locale, { month: 'long', year: 'numeric' })} · n = ${r.n}` }))} name={t('Average rating', 'Średnia ocena')} height={200} />
            ) : <p className="text-sm text-text-2">{t('Give sessions an overall rating to see this.', 'Oceniaj treningi, aby to zobaczyć.')}</p>}
          </Card>
        </div>

        <Card>
          <CardTitle icon={<Snowflake />} title={t('Snow condition analysis', 'Analiza warunków śniegowych')} sub={t(`Results need at least ${MIN_N} entries before they are shown as a finding.`, `Wynik pokazujemy jako wniosek od ${MIN_N} wpisów.`)} />
          {view.snowRows.length ? (
            <div className="-mx-1 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[13.5px]">
                <thead className="text-[12px] text-text-3"><tr>
                  <th className="px-1 py-2 font-medium">{t('Snow', 'Śnieg')}</th>
                  <th className="px-1 py-2 font-medium">{t('Sessions', 'Treningi')}</th>
                  <th className="px-1 py-2 font-medium">{t('Average rating', 'Średnia ocena')}</th>
                  <th className="px-1 py-2 font-medium">DNF/DSQ</th>
                  <th className="px-1 py-2 font-medium">{t('Best-rated skis', 'Najlepiej oceniane narty')}</th>
                  <th className="px-1 py-2 font-medium">{t('Most common mistake', 'Najczęstszy błąd')}</th>
                </tr></thead>
                <tbody>
                  {view.snowRows.map((r) => {
                    const bestR = view.snowRows.filter((x) => x.ratedN >= MIN_N && x.avgRating != null).sort((a, b) => b.avgRating! - a.avgRating!)[0];
                    const worstD = view.snowRows.filter((x) => x.countedRuns >= MIN_N && x.dnfPct != null).sort((a, b) => b.dnfPct! - a.dnfPct!)[0];
                    return (
                      <tr key={r.snow} className="border-t border-line align-top">
                        <td className="px-1 py-2 font-semibold">{label(lang, SNOW[r.snow].name)}</td>
                        <td className="num px-1 py-2">{r.sessions}</td>
                        <td className="px-1 py-2"><span className="num font-semibold">{r.ratedN >= MIN_N && r.avgRating != null ? r.avgRating.toFixed(1) : '–'}</span>{bestR?.snow === r.snow ? <Badge tone="green" className="ml-1">{t('highest', 'najwyższa')}</Badge> : null}<div><NNote n={r.ratedN} /></div></td>
                        <td className="px-1 py-2"><span className="num font-semibold">{r.countedRuns >= MIN_N && r.dnfPct != null ? `${Math.round(r.dnfPct)}%` : '–'}</span>{worstD?.snow === r.snow && worstD.dnfPct! > 0 ? <Badge tone="red" className="ml-1">{t('most', 'najwięcej')}</Badge> : null}<div><NNote n={r.countedRuns} /></div></td>
                        <td className="px-1 py-2">{r.bestSki ? <>{`${r.bestSki.e.brand} ${r.bestSki.e.model}`.trim()} <span className="num text-text-2">{r.bestSki.avg.toFixed(1)}</span> <span className="text-[11.5px] text-text-3">n = {r.bestSki.n}</span></> : <span className="text-text-3">–</span>}</td>
                        <td className="px-1 py-2">{r.topMistake ? <>{mistakeName(lang, r.topMistake.k)} <span className="text-[11.5px] text-text-3">×{r.topMistake.n}</span></> : <span className="text-text-3">–</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-text-2">{t('Answer “What was the snow like today?” in your sessions to see which conditions suit you best.', 'Odpowiadaj na pytanie „Jaki był śnieg?”, aby zobaczyć, które warunki Ci służą.')}</p>}
        </Card>

        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardTitle icon={<MapPin />} title={t('Most visited resorts', 'Najczęściej odwiedzane ośrodki')} />
            <BarList rows={view.places.slice(0, 8).map((p) => ({ label: `${flag(p.cc || p.place?.cc)} ${p.name}`, v: p.n, sub: t(p.n === 1 ? 'day' : 'days', 'dni') }))} empty={t('No places yet.', 'Brak miejsc.')} />
          </Card>
          <Card>
            <CardTitle icon={<Warehouse />} title={t('Most used equipment', 'Najczęściej używany sprzęt')} />
            <BarList rows={view.equipment.slice(0, 8).map((x) => ({ label: `${`${x.e.brand} ${x.e.model}`.trim() || label(lang, EQUIP[x.e.kind])}${x.e.discipline ? ` · ${x.e.discipline}` : ''}`, v: x.n, sub: t('sessions', 'treningi') }))} empty={t('Pick equipment in your sessions to see this.', 'Wybieraj sprzęt w treningach, aby to zobaczyć.')} />
          </Card>
          <Card>
            <CardTitle icon={<Snowflake />} title={t('Snow conditions', 'Warunki śniegowe')} />
            <BarList rows={view.snow.map((x) => ({ label: label(lang, SNOW[x.k].name), v: x.n, sub: t('sessions', 'treningi') }))} empty={t('No snow answers yet.', 'Brak odpowiedzi o śniegu.')} />
            <div className="mt-5"><CardTitle icon={<CloudSun />} title={t('Weather', 'Pogoda')} /></div>
            <BarList rows={view.weather.map((x) => ({ label: label(lang, WEATHER[x.k]), v: x.n, sub: t('sessions', 'treningi') }))} empty={t('No weather answers yet.', 'Brak odpowiedzi o pogodzie.')} />
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardTitle icon={<Trophy />} title={t('Personal bests', 'Rekordy')} sub={t('Race results, and training times on the same course only', 'Wyniki zawodów i czasy treningowe tylko na tej samej trasie')} />
            {view.races.length ? (
              <ul className="mb-4 space-y-2">
                {view.races.map((r) => (
                  <li key={r.discipline} className="flex items-center gap-3 rounded-xl bg-card-2 p-3">
                    <span className="w-9 text-center text-[13px] font-bold" style={{ color: discColor(r.discipline, theme) }}>{r.discipline}</span>
                    <div className="min-w-0 flex-1 text-[13.5px]">
                      <div>{t('Best FIS points', 'Najlepsze punkty FIS')}: <b className="num">{r.bestFis ? r.bestFis.v.toFixed(2) : '–'}</b>{r.bestFis ? <span className="text-text-3"> · {r.bestFis.s.place?.name} {fmtDate(r.bestFis.s.date, locale)}</span> : null}</div>
                      <div>{t('Best place', 'Najlepsze miejsce')}: <b className="num">{r.bestPos ? r.bestPos.v : '–'}</b>{r.bestPos ? <span className="text-text-3"> · {r.bestPos.s.comp ? label(lang, COMP_CAT[r.bestPos.s.comp.category]) : ''}</span> : null}</div>
                    </div>
                    <span className="text-[12px] text-text-3">{r.races} {t('races', 'startów')}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {view.courses.length ? (
              <ul className="space-y-2">
                {view.courses.slice(0, 6).map((c) => (
                  <li key={c.key}>
                    <Link href={`/day/?d=${c.date}#s-${c.sessionId}`} className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 hover:bg-card-2">
                      <div className="min-w-0 text-[13.5px]"><div className="font-semibold">{c.courseId} · {c.discipline}</div><div className="text-[12px] text-text-3">{c.timing ? `${c.timing} · ` : ''}{fmtDate(c.date, locale)} · {c.runs} {t('timed runs', 'mierzonych przejazdów')}</div></div>
                      <span className="num text-[17px] font-bold">{fmtTime(c.best)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-text-2">{t('Give a course an ID in “Course information” and enter run times to compare training times fairly.', 'Nadaj trasie identyfikator w „Informacjach o trasie” i wpisuj czasy, aby uczciwie porównywać treningi.')}</p>}
          </Card>
          <Card>
            <CardTitle icon={<MessageSquareQuote />} title={t('Coach feedback trends', 'Uwagi trenera')} sub={t(`${view.notes.length} notes in this selection`, `${view.notes.length} uwag w tym wyborze`)} />
            <CoachTrend notes={view.notes} months={view.months} />
          </Card>
        </div>

        <Card>
          <CardTitle icon={<ChartColumn />} title={t('Season comparison', 'Porównanie sezonów')} />
          {view.seasons.length > 1 ? (
            <div className="-mx-1 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[13.5px]">
                <thead className="text-[12px] text-text-3"><tr>
                  {[t('Season', 'Sezon'), t('Days on snow', 'Dni na śniegu'), t('Training', 'Treningi'), t('Races', 'Starty'), t('Runs', 'Przejazdy'), t('Gates', 'Bramki'), t('Hours', 'Godziny'), t('Average rating', 'Średnia ocena'), 'DNF']
                    .map((h) => <th key={h} className="px-1 py-2 font-medium">{h}</th>)}
                </tr></thead>
                <tbody>
                  {view.seasons.map((r) => (
                    <tr key={r.season} className="num border-t border-line">
                      <td className="px-1 py-2 font-semibold">{r.season}</td><td className="px-1 py-2">{r.days}</td><td className="px-1 py-2">{r.sessions}</td><td className="px-1 py-2">{r.races}</td>
                      <td className="px-1 py-2">{r.runs}</td><td className="px-1 py-2">{r.gates.toLocaleString(locale)}</td><td className="px-1 py-2">{fmt1(r.minutes / 60, locale)}</td>
                      <td className="px-1 py-2">{r.avgRating != null ? r.avgRating.toFixed(1) : '–'} <span className="text-[11px] text-text-3">n = {r.ratedN}</span></td>
                      <td className="px-1 py-2">{r.dnfPct != null ? `${Math.round(r.dnfPct)}%` : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-text-2">{t('Shows up when your diary has more than one season.', 'Pojawi się, gdy dziennik obejmie więcej niż jeden sezon.')}</p>}
        </Card>
      </> : null}

      <Sheet open={open} onOpenChange={setOpen} title={t('Filters', 'Filtry')} footer={<><Button onClick={() => setF({ season: f.season })}>{t('Clear filters', 'Wyczyść filtry')}</Button><Button variant="primary" onClick={() => setOpen(false)}>{t('Show results', 'Pokaż wyniki')}</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('From', 'Od')}><Input type="date" value={f.from || ''} onChange={(e) => setF({ ...f, from: e.target.value || undefined })} /></Field>
          <Field label={t('To', 'Do')}><Input type="date" value={f.to || ''} onChange={(e) => setF({ ...f, to: e.target.value || undefined })} /></Field>
          <Pick label={t('Discipline', 'Konkurencja')} value={f.discipline} onChange={(v) => setF({ ...f, discipline: v as Discipline | undefined })} options={DISCIPLINES.map((d) => ({ v: d, l: `${DISC[d].short} · ${discName(lang, d)}` }))} />
          <Pick label={t('Training type', 'Rodzaj treningu')} value={f.sessionType} onChange={(v) => setF({ ...f, sessionType: v as SessionType | undefined })} options={SESSION_TYPES.map((x) => ({ v: x, l: label(lang, SESSION_TYPE[x]) }))} />
          <Pick label={t('Country', 'Kraj')} value={f.cc} onChange={(v) => setF({ ...f, cc: v })} options={opts.countries.map((c) => ({ v: c, l: `${flag(c)} ${countryName(c, locale)}` }))} />
          <Pick label={t('Ski resort', 'Ośrodek')} value={f.placeId} onChange={(v) => setF({ ...f, placeId: v })} options={opts.places.map((p) => ({ v: p.id, l: `${flag(p.cc)} ${p.name}` }))} />
          <Pick label={t('Coach', 'Trener')} value={f.coach} onChange={(v) => setF({ ...f, coach: v })} options={opts.coaches.map((c) => ({ v: c, l: c }))} />
          <Pick label={t('Equipment', 'Sprzęt')} value={f.equipmentId} onChange={(v) => setF({ ...f, equipmentId: v })} options={opts.equipment.map((e) => ({ v: e.id, l: `${`${e.brand} ${e.model}`.trim() || label(lang, EQUIP[e.kind])}${e.discipline ? ` · ${e.discipline}` : ''}` }))} />
          <Pick label={t('Snow conditions', 'Warunki śniegowe')} value={f.snow} onChange={(v) => setF({ ...f, snow: v as SnowKind | undefined })} options={SNOW_KINDS.map((s) => ({ v: s, l: label(lang, SNOW[s].name) }))} />
        </div>
      </Sheet>
    </div>
  );
}

function Pick({ label: l, value, onChange, options }: { label: ReactNode; value?: string; onChange: (v: string | undefined) => void; options: { v: string; l: string }[] }) {
  const { t } = usePrefs();
  return (
    <Field label={l}>
      <Select value={value || ''} onChange={(e) => onChange(e.target.value || undefined)} disabled={!options.length}>
        <option value="">{options.length ? t('Any', 'Dowolne') : t('Nothing recorded yet', 'Brak wpisów')}</option>
        {options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
      </Select>
    </Field>
  );
}

function CoachTrend({ notes, months }: { notes: ReturnType<typeof coachNotes>; months: string[] }) {
  const { t, locale } = usePrefs();
  const words = recurringWords(notes);
  const perMonth = months.map((m) => ({ label: fmtDate(m + '-01', locale, { month: 'short' }), v: notes.filter((n) => n.date.startsWith(m)).length, title: fmtDate(m + '-01', locale, { month: 'long', year: 'numeric' }) })).filter((x, i, a) => x.v > 0 || a.some((y) => y.v > 0));
  if (!notes.length) return <p className="text-sm text-text-2">{t('Coach feedback you write in sessions and runs shows up here.', 'Tu pojawią się uwagi trenera z treningów i przejazdów.')}</p>;
  return (
    <div>
      <SimpleBars data={perMonth} name={t('Coach notes', 'Uwagi trenera')} height={150} />
      {words.length ? (
        <div className="mt-3">
          <div className="mb-1.5 text-[12.5px] font-medium text-text-2">{t('Words that keep coming back', 'Słowa, które się powtarzają')}</div>
          <div className="flex flex-wrap gap-1.5">{words.map((w) => <span key={w.w} title={`“${w.example.text}”`} className="rounded-full bg-card-2 px-2.5 py-1 text-[12.5px]">{w.w} <span className="num text-text-3">×{w.n}</span></span>)}</div>
        </div>
      ) : <p className="mt-2 text-[12.5px] text-text-3">{t('No word repeats in two or more notes yet.', 'Żadne słowo nie powtarza się jeszcze w dwóch notatkach.')}</p>}
      <Link href="/technique/" className="mt-3 inline-block text-sm font-semibold text-accent">{t('Mistakes and priorities', 'Błędy i priorytety')} →</Link>
    </div>
  );
}
