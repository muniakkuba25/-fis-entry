'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Award, LineChart, ListOrdered, Medal, Plus, Trash2, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { usePrefs } from '@/lib/i18n';
import { db, now, uid } from '@/lib/db';
import { seasonsIn, useData } from '@/lib/stats';
import { isPersonalBest, MIN_N, raceBests } from '@/lib/analysis';
import { COMP_CAT, discName, label, RUN_STATUS } from '@/lib/labels';
import { RACE_DISCIPLINES, type Discipline, type FisListPoint, type Session } from '@/lib/types';
import { avg, flag, fmtDate, fmtGap, fmtTime, seasonOf, today } from '@/lib/util';
import { Badge, Button, Card, CardTitle, Chips, Empty, Field, Input, NumInput, PageHeader, Segmented, Select, Sheet, Spinner, Stat, useConfirm } from './ui';
import { MultiLine } from './charts';
import { discColor } from './fields';
import { sessionTitle } from './session-bits';

export function CompetitionsView() {
  const { t, locale, theme } = usePrefs();
  const data = useData();
  const confirm = useConfirm();
  const [season, setSeason] = useState<string>('all');
  const [disc, setDisc] = useState<Discipline | undefined>();
  const [chart, setChart] = useState<'list' | 'races'>('list');
  const [addOpen, setAddOpen] = useState(false);

  const view = useMemo(() => {
    if (!data) return null;
    const allRaces = data.sessions.filter((s) => s.kind === 'competition');
    const races = allRaces.filter((s) => (season === 'all' || seasonOf(s.date) === season) && (!disc || s.discipline === disc));
    const past = races.filter((s) => s.date <= today());
    const finished = past.filter((s) => s.comp?.status === 'finished' || (s.comp?.status == null && s.comp?.finalPos != null));
    const fis = finished.filter((s) => s.comp?.fisPoints != null);
    const discs = [...new Set(allRaces.map((s) => s.discipline).concat(data.fisList.map((p) => p.discipline)))].filter((d) => RACE_DISCIPLINES.includes(d));
    return {
      allRaces, races, past, upcoming: races.filter((s) => s.date > today()).sort((a, b) => a.date.localeCompare(b.date)), finished, discs,
      dnf: past.filter((s) => s.comp?.status && s.comp.status !== 'finished'),
      podiums: finished.filter((s) => (s.comp?.finalPos ?? 99) <= 3).length, top10: finished.filter((s) => (s.comp?.finalPos ?? 99) <= 10).length,
      avgFis: avg(fis.map((s) => s.comp!.fisPoints!)), fisN: fis.length, bests: raceBests(past),
    };
  }, [data, season, disc]);

  if (!data || !view) return <div className="flex justify-center py-20"><Spinner /></div>;
  const listSeries = view.discs.filter((d) => !disc || d === disc).map((d) => ({
    key: d, name: d, color: discColor(d, theme),
    points: data.fisList.filter((p) => p.discipline === d).sort((a, b) => a.date.localeCompare(b.date)).map((p) => ({ date: p.date, v: p.points })),
  })).filter((s) => s.points.length);
  const raceSeries = view.discs.filter((d) => !disc || d === disc).map((d) => ({
    key: d, name: d, color: discColor(d, theme),
    points: view.allRaces.filter((s) => s.discipline === d && s.comp?.fisPoints != null && (!s.comp.status || s.comp.status === 'finished')).map((s) => ({ date: s.date, v: s.comp!.fisPoints! })),
  })).filter((s) => s.points.length);
  const series = chart === 'list' ? listSeries : raceSeries;
  const list = [...data.fisList].filter((p) => !disc || p.discipline === disc).sort((a, b) => b.date.localeCompare(a.date) || a.discipline.localeCompare(b.discipline));

  return (
    <div className="space-y-5">
      <PageHeader title={t('Competitions', 'Zawody')} subtitle={t('Your races, results and FIS points.', 'Twoje starty, wyniki i punkty FIS.')}
        actions={<Link href="/add/?kind=competition" className="inline-flex h-10 items-center gap-2 rounded-full bg-gold px-4 text-[14px] font-semibold text-black"><Plus className="h-4 w-4" />{t('Add a race', 'Dodaj zawody')}</Link>} />
      <div className="flex flex-wrap items-center gap-2">
        <Select className="h-9 w-auto text-sm" value={season} onChange={(e) => setSeason(e.target.value)} aria-label={t('Season', 'Sezon')}>
          <option value="all">{t('All seasons', 'Wszystkie sezony')}</option>
          {seasonsIn(data).map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Chips size="sm" options={RACE_DISCIPLINES.map((d) => ({ value: d, label: d }))} value={disc} onChange={setDisc} />
      </div>

      {!view.allRaces.length ? (
        <Empty icon={<Trophy />} title={t('No races yet', 'Brak startów')} text={t('Add a race from the FIS calendar or type it in. Results, race points and FIS points are worked out for you.', 'Dodaj start z kalendarza FIS lub wpisz go ręcznie. Punkty wyścigu i FIS policzymy za Ciebie.')}
          action={<Link href="/add/?kind=competition" className="inline-flex h-10 items-center gap-2 rounded-full bg-gold px-4 font-semibold text-black"><Plus className="h-4 w-4" />{t('Add a race', 'Dodaj zawody')}</Link>} />
      ) : (
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label={t('Races', 'Starty')} value={view.past.length} sub={view.upcoming.length ? t(`${view.upcoming.length} upcoming`, `${view.upcoming.length} zaplanowane`) : undefined} icon={<Trophy />} tone="gold" />
          <Stat label={t('Finished', 'Ukończone')} value={view.finished.length} sub={view.past.length ? `${Math.round((view.finished.length / view.past.length) * 100)}%` : undefined} icon={<ListOrdered />} tone="gold" />
          <Stat label="DNF · DNS · DSQ" value={view.dnf.length} icon={<ListOrdered />} tone="gold" />
          <Stat label={t('Podiums', 'Podia')} value={view.podiums} sub={t(`${view.top10} in the top 10`, `${view.top10} w top 10`)} icon={<Medal />} tone="gold" />
          <Stat label={t('Average FIS points', 'Średnie punkty FIS')} value={view.avgFis != null ? view.avgFis.toFixed(2) : '–'} sub={`n = ${view.fisN}`} icon={<Award />} tone="gold" />
          <Stat label={t('Best FIS points', 'Najlepsze punkty FIS')} value={(() => { const b = view.bests.filter((x) => x.bestFis).sort((a, c) => a.bestFis!.v - c.bestFis!.v)[0]; return b ? `${b.bestFis!.v.toFixed(2)} ${b.discipline}` : '–'; })()} icon={<Award />} tone="gold" />
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardTitle icon={<LineChart />} title={t('FIS points progression', 'Punkty FIS w czasie')} sub={t('Lower is better: the axis is turned upside down.', 'Mniej znaczy lepiej: oś jest odwrócona.')}
            action={<Segmented size="sm" value={chart} onChange={setChart} options={[{ value: 'list', label: t('FIS list', 'Lista FIS') }, { value: 'races', label: t('Race results', 'Wyniki') }]} />} />
          {series.some((s) => s.points.length >= 1) ? <MultiLine series={series} reversed fmt={(v) => v.toFixed(2)} height={260} /> : (
            <p className="text-sm text-text-2">{chart === 'list' ? t('Add your FIS list points (on the right) each time a new FIS list comes out to see your progression per discipline.', 'Dodawaj swoje punkty z listy FIS (po prawej) przy każdej nowej liście, aby zobaczyć postęp w każdej konkurencji.') : t('Finished races with FIS points appear here.', 'Tu pojawią się ukończone starty z punktami FIS.')}</p>
          )}
        </Card>
        <Card>
          <CardTitle icon={<Award />} title={t('My FIS points list', 'Moje punkty z listy FIS')} action={<Button size="sm" onClick={() => setAddOpen(true)}><Plus className="h-4 w-4" />{t('Add', 'Dodaj')}</Button>} />
          {list.length ? (
            <ul className="max-h-[300px] space-y-1 overflow-y-auto">
              {list.map((p) => (
                <li key={p.id} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-card-2">
                  <span className="w-8 text-[12.5px] font-bold" style={{ color: discColor(p.discipline, theme) }}>{p.discipline}</span>
                  <span className="num flex-1 font-semibold">{p.points.toFixed(2)}</span>
                  <span className="text-[12px] text-text-3">{fmtDate(p.date, locale)}{p.demo ? ' · Demo' : ''}</span>
                  <button type="button" className="rounded-full p-1.5 text-text-3 hover:bg-card-3 hover:text-bad" aria-label={t('Delete', 'Usuń')} onClick={async () => { if (await confirm({ title: t('Delete this entry?', 'Usunąć ten wpis?'), danger: true, confirm: t('Delete', 'Usuń') })) await db.fisList.delete(p.id); }}><Trash2 className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-text-2">{t('Type in your points from each official FIS list. They are used for your goals and the progression chart.', 'Wpisuj punkty z każdej oficjalnej listy FIS. Służą do celów i wykresu postępu.')}</p>}
        </Card>
      </div>

      {view.upcoming.length ? (
        <Card>
          <CardTitle icon={<Trophy />} title={t('Upcoming', 'Najbliższe')} />
          <div className="-mx-2">{view.upcoming.map((s) => <RaceRow key={s.id} s={s} all={view.allRaces} />)}</div>
        </Card>
      ) : null}
      {view.past.length ? (
        <Card>
          <CardTitle icon={<ListOrdered />} title={t('Results', 'Wyniki')} sub={t(`${view.past.length} races`, `${view.past.length} startów`)} />
          <div className="-mx-2">{[...view.past].reverse().map((s) => <RaceRow key={s.id} s={s} all={view.allRaces} />)}</div>
        </Card>
      ) : view.allRaces.length ? <p className="text-sm text-text-2">{t('No races match this season and discipline.', 'Brak startów dla tego sezonu i konkurencji.')}</p> : null}
      <p className="text-[12px] text-text-3">{t(`Comparisons such as average FIS points use finished races only; with fewer than ${MIN_N} races treat them as a first impression.`, `Porównania, np. średnie punkty FIS, liczą tylko ukończone starty; poniżej ${MIN_N} startów traktuj je orientacyjnie.`)}</p>
      <FisPointSheet open={addOpen} onOpenChange={setAddOpen} discipline={disc} />
    </div>
  );
}

function RaceRow({ s, all }: { s: Session; all: Session[] }) {
  const { t, lang, locale, theme } = usePrefs();
  const c = s.comp;
  const pb = isPersonalBest(all, s);
  const status = c?.status && c.status !== 'finished' ? c.status : undefined;
  return (
    <Link href={`/day/?d=${s.date}#s-${s.id}`} className="flex items-center gap-3 rounded-2xl p-2.5 hover:bg-card-2">
      <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-gold-soft text-gold">
        <span className="num text-[16px] font-bold leading-none">{Number(s.date.slice(8))}</span>
        <span className="text-[10px] uppercase">{fmtDate(s.date, locale, { month: 'short' })}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12.5px] font-bold" style={{ color: discColor(s.discipline, theme) }}>{s.discipline}</span>
          <span className="truncate text-[14.5px] font-semibold">{c?.name || sessionTitle(s, lang)}</span>
          {c ? <Badge tone="gold">{c.fisCat || c.category}</Badge> : null}
          {pb ? <Badge tone="green">{t('Personal best', 'Rekord życiowy')}</Badge> : null}
          {s.demo ? <Badge tone="demo">Demo</Badge> : null}
        </div>
        <div className="truncate text-[12.5px] text-text-2">
          {s.place ? `${flag(s.place.cc)} ${s.place.name}` : ''}{c?.bib != null ? ` · ${t('bib', 'nr')} ${c.bib}` : ''}{c?.total != null ? ` · ${fmtTime(c.total)}` : ''}{c?.behindWinner != null ? ` (${fmtGap(c.behindWinner)})` : ''}
          {c?.category ? <span className="hidden sm:inline"> · {label(lang, COMP_CAT[c.category])}</span> : null}
        </div>
      </div>
      <div className="shrink-0 text-right">
        {status ? <Badge tone="red">{label(lang, RUN_STATUS[status])}</Badge> : c?.finalPos != null ? (
          <div className="num text-[17px] font-bold leading-tight">{c.finalPos}.{c.competitors ? <span className="text-[12px] font-normal text-text-3"> / {c.competitors}</span> : null}</div>
        ) : s.date > today() ? <span className="text-[12px] text-text-3">{t('upcoming', 'zaplanowany')}</span> : <span className="text-[12px] text-text-3">{t('no result', 'brak wyniku')}</span>}
        {c?.fisPoints != null && !status ? <div className="num text-[12.5px] font-semibold text-gold">{c.fisPoints.toFixed(2)} {t('pts', 'pkt')}</div> : null}
        {c?.posChange ? <div className={c.posChange > 0 ? 'text-[11.5px] text-good' : 'text-[11.5px] text-bad'}>{c.posChange > 0 ? <ArrowUp className="inline h-3 w-3" /> : <ArrowDown className="inline h-3 w-3" />}{Math.abs(c.posChange)}</div> : null}
      </div>
    </Link>
  );
}

export function FisPointSheet({ open, onOpenChange, discipline }: { open: boolean; onOpenChange: (v: boolean) => void; discipline?: Discipline }) {
  const { t, lang } = usePrefs();
  const [d, setD] = useState<{ date: string; discipline: Discipline; points?: number; note?: string }>({ date: today(), discipline: discipline || 'GS' });
  return (
    <Sheet open={open} onOpenChange={(o) => { onOpenChange(o); if (o) setD({ date: today(), discipline: discipline || 'GS' }); }} title={t('Add FIS list points', 'Dodaj punkty z listy FIS')} description={t('Your points in one discipline on an official FIS points list.', 'Twoje punkty w jednej konkurencji z oficjalnej listy FIS.')}
      footer={<Button variant="primary" disabled={d.points == null || d.points < 0} onClick={async () => {
        const rec: FisListPoint = { id: uid(), date: d.date, discipline: d.discipline, points: Math.round(d.points! * 100) / 100, note: d.note?.trim() || undefined, createdAt: now(), updatedAt: now() };
        await db.fisList.put(rec);
        toast.success(t('Saved.', 'Zapisano.'));
        onOpenChange(false);
      }}>{t('Save', 'Zapisz')}</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Date of the list', 'Data listy')}><Input type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value || today() })} /></Field>
        <Field label={t('Discipline', 'Konkurencja')}><Select value={d.discipline} onChange={(e) => setD({ ...d, discipline: e.target.value as Discipline })}>{RACE_DISCIPLINES.filter((x) => x !== 'PAR').map((x) => <option key={x} value={x}>{x} · {discName(lang, x)}</option>)}</Select></Field>
        <Field label={t('FIS points', 'Punkty FIS')}><NumInput value={d.points} onChange={(v) => setD({ ...d, points: v })} step={0.01} min={0} placeholder="48.20" /></Field>
        <Field label={t('Note', 'Notatka')} optional><Input value={d.note || ''} onChange={(e) => setD({ ...d, note: e.target.value })} placeholder={t('e.g. 6th FIS list', 'np. 6. lista FIS')} /></Field>
      </div>
    </Sheet>
  );
}
