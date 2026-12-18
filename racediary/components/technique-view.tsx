'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Crosshair, MessageSquareQuote, Radar as RadarIcon, Snowflake, Tags, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { db } from '@/lib/db';
import { useData } from '@/lib/stats';
import { allMistakes, coachNotes, countValues, MIN_N, mistakeTrend, priorities, ratedTechKeys, recurringWords, techAverages, techCategorySeries } from '@/lib/analysis';
import { discName, label, mistakeName, SNOW, TECH } from '@/lib/labels';
import { SNOW_KINDS, TECH_BY_DISC, TECH_KEYS, type Discipline, type TechKey } from '@/lib/types';
import { addDays, fmtDate, monthKey, today } from '@/lib/util';
import { Badge, Button, Card, CardTitle, Chips, Empty, Field, PageHeader, Select, Spinner, useConfirm } from './ui';
import { BarList, TechRadar, TrendLine } from './charts';
import { NNote } from './stats-view';

type Preset = 'months' | '30' | 'season';

export function TechniqueView() {
  const { t, lang, locale } = usePrefs();
  const data = useData();
  const confirm = useConfirm();
  const [disc, setDisc] = useState<Discipline | undefined>();
  const [preset, setPreset] = useState<Preset>('months');
  const [mA, setMA] = useState(monthKey(today()));
  const [mB, setMB] = useState(monthKey(addDays(today().slice(0, 8) + '01', -1)));
  const [cat, setCat] = useState<TechKey | ''>('');
  const custom = useLiveQuery(() => db.tags.toArray(), [], []);

  const view = useMemo(() => {
    if (!data) return null;
    const ss = data.sessions.filter((s) => !disc || s.discipline === disc);
    const months = [...new Set(data.sessions.map((s) => monthKey(s.date)))].sort().reverse();
    let a = ss, b = ss, aName = '', bName = '';
    if (preset === 'months') { a = ss.filter((s) => s.date.startsWith(mA)); b = ss.filter((s) => s.date.startsWith(mB)); aName = fmtDate(mA + '-01', locale, { month: 'long', year: 'numeric' }); bName = fmtDate(mB + '-01', locale, { month: 'long', year: 'numeric' }); }
    if (preset === '30') { const f = addDays(today(), -29), pf = addDays(today(), -59); a = ss.filter((s) => s.date >= f); b = ss.filter((s) => s.date >= pf && s.date < f); aName = t('Last 30 days', 'Ostatnie 30 dni'); bName = t('30 days before', 'Poprzednie 30 dni'); }
    if (preset === 'season') { aName = t('All entries', 'Wszystkie wpisy'); bName = ''; b = []; }
    const focus = disc && TECH_BY_DISC[disc] ? TECH_BY_DISC[disc]! : ratedTechKeys(ss).length >= 3 ? ratedTechKeys(ss) : TECH_KEYS.slice(0, 12);
    const keys = [...new Set([...focus, ...ratedTechKeys(a).filter((k) => !disc || focus.includes(k))])];
    const avA = techAverages(a, keys), avB = techAverages(b, keys);
    const radar = keys.map((k, i) => ({ key: k, label: label(lang, TECH[k]), a: avA[i].v != null ? Math.round(avA[i].v! * 10) / 10 : undefined, b: avB[i].v != null ? Math.round(avB[i].v! * 10) / 10 : undefined }));
    const nA = a.filter((s) => Object.keys(s.tech).length).length, nB = b.filter((s) => Object.keys(s.tech).length).length;
    const mistakes = countValues(ss.map((s) => allMistakes(data, s)));
    const byDisc = [...new Set(data.sessions.map((s) => s.discipline))].map((d) => ({ d, top: countValues(data.sessions.filter((s) => s.discipline === d).map((s) => allMistakes(data, s))).slice(0, 3) })).filter((x) => x.top.length);
    const bySnow = SNOW_KINDS.map((k) => ({ k, top: countValues(ss.filter((s) => s.snow.start.includes(k) || s.snow.end.includes(k)).map((s) => allMistakes(data, s))).slice(0, 3) })).filter((x) => x.top.length);
    const notes = coachNotes(data, ss);
    return { ss, months, radar, aName, bName, nA, nB, mistakes, byDisc, bySnow, trend: mistakeTrend(data, ss), prio: priorities(data, ss), notes, words: recurringWords(notes, 8), withMistakes: ss.filter((s) => allMistakes(data, s).length).length };
  }, [data, disc, preset, mA, mB, lang, locale, t]);

  if (!data || !view) return <div className="flex justify-center py-20"><Spinner /></div>;
  const catKey = (cat || view.radar.find((r) => r.a != null)?.key || 'balance') as TechKey;
  const catSeries = techCategorySeries(view.ss, catKey);
  const empty = !view.ss.some((s) => Object.keys(s.tech).length) && !view.mistakes.length;

  return (
    <div className="space-y-5">
      <PageHeader title={t('Technique', 'Technika')} subtitle={t('Your technique ratings, recurring mistakes and what to work on next.', 'Twoje oceny techniki, powtarzające się błędy i to, nad czym pracować.')} />
      <Chips size="sm" options={(['SL', 'GS', 'SG', 'DH'] as Discipline[]).map((d) => ({ value: d, label: `${d} · ${discName(lang, d)}` }))} value={disc} onChange={setDisc} />
      {empty ? <Empty icon={<RadarIcon />} title={t('No technique data yet', 'Brak danych o technice')} text={t('In the notes step of a session, rate your technique (1–10) and tag mistakes. This page then shows your strengths, weaknesses and progress.', 'W kroku notatek treningu oceń technikę (1–10) i oznacz błędy. Ta strona pokaże wtedy mocne i słabe strony oraz postęp.')} action={<Link href="/add/?kind=training" className="inline-flex h-10 items-center rounded-full bg-accent px-4 font-semibold text-accent-ink">{t('Add training', 'Dodaj trening')}</Link>} /> : null}

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardTitle icon={<RadarIcon />} title={t('Strengths and weaknesses', 'Mocne i słabe strony')} sub={disc ? t(`Categories that matter most in ${disc}`, `Kategorie najważniejsze w ${disc}`) : t('Average rating per category (1–10)', 'Średnia ocena w kategorii (1–10)')} />
          <div className="mb-3 flex flex-wrap items-end gap-2">
            <Field label={t('Compare', 'Porównaj')}>
              <Select className="h-9 w-auto text-sm" value={preset} onChange={(e) => setPreset(e.target.value as Preset)}>
                <option value="months">{t('Two months', 'Dwa miesiące')}</option>
                <option value="30">{t('Last 30 days vs before', 'Ostatnie 30 dni i wcześniej')}</option>
                <option value="season">{t('Everything together', 'Wszystko razem')}</option>
              </Select>
            </Field>
            {preset === 'months' ? <>
              <Field label="A"><Select className="h-9 w-auto text-sm" value={mA} onChange={(e) => setMA(e.target.value)}>{[...new Set([monthKey(today()), ...view.months])].map((m) => <option key={m} value={m}>{fmtDate(m + '-01', locale, { month: 'long', year: 'numeric' })}</option>)}</Select></Field>
              <Field label="B"><Select className="h-9 w-auto text-sm" value={mB} onChange={(e) => setMB(e.target.value)}>{[...new Set([mB, ...view.months])].sort().reverse().map((m) => <option key={m} value={m}>{fmtDate(m + '-01', locale, { month: 'long', year: 'numeric' })}</option>)}</Select></Field>
            </> : null}
          </div>
          {view.radar.some((r) => r.a != null || r.b != null) ? (
            <>
              <TechRadar data={view.radar} aName={view.aName} bName={preset === 'season' ? undefined : view.bName} height={320} />
              <div className="mt-1 flex flex-wrap gap-3 text-[12px] text-text-3"><span>{view.aName}: <NNote n={view.nA} min={1} /></span>{preset !== 'season' ? <span>{view.bName}: <NNote n={view.nB} min={1} /></span> : null}</div>
            </>
          ) : <p className="text-sm text-text-2">{t('No technique ratings in this period.', 'Brak ocen techniki w tym okresie.')}</p>}
        </Card>
        <Card className="lg:col-span-2">
          <CardTitle icon={<Crosshair />} title={t('Priorities for the next session', 'Priorytety na następny trening')} sub={t(`From your last ${view.prio.sessions} training sessions`, `Z ostatnich ${view.prio.sessions} treningów`)} />
          {view.prio.mistakes.length || view.prio.low.length ? (
            <ol className="space-y-2">
              {view.prio.mistakes.map((m, i) => <li key={'m' + m.k} className="flex gap-2.5 rounded-xl bg-card-2 p-3 text-[14px]"><span className="num font-bold text-accent">{i + 1}</span><span>{t('Work on', 'Popraw')}: <b>{mistakeName(lang, m.k)}</b><span className="block text-[12px] text-text-3">{t(`tagged in ${m.n} of the last ${view.prio.sessions} sessions`, `oznaczony w ${m.n} z ${view.prio.sessions} ostatnich treningów`)}</span></span></li>)}
              {view.prio.low.map((x, i) => <li key={'t' + x.key} className="flex gap-2.5 rounded-xl bg-card-2 p-3 text-[14px]"><span className="num font-bold text-accent">{view.prio.mistakes.length + i + 1}</span><span>{t('Lowest rated', 'Najniżej oceniane')}: <b>{label(lang, TECH[x.key])}</b><span className="block text-[12px] text-text-3">{t('average', 'średnio')} {x.v!.toFixed(1)}/10 · n = {x.n}</span></span></li>)}
            </ol>
          ) : <p className="text-sm text-text-2">{t('Tag mistakes and rate your technique in a few sessions to get priorities.', 'Oznaczaj błędy i oceniaj technikę w kilku treningach, aby dostać priorytety.')}</p>}
        </Card>
      </div>

      <Card>
        <CardTitle icon={<TrendingUp />} title={t('One category over time', 'Jedna kategoria w czasie')} action={<Select className="h-9 w-auto max-w-[220px] text-sm" value={catKey} onChange={(e) => setCat(e.target.value as TechKey)}>{TECH_KEYS.map((k) => <option key={k} value={k}>{label(lang, TECH[k])}</option>)}</Select>} />
        {catSeries.length >= 2 ? <TrendLine data={catSeries} name={label(lang, TECH[catKey])} domain={[0, 10]} /> : <p className="text-sm text-text-2">{t('Rate this category in at least two sessions to see the trend.', 'Oceń tę kategorię w co najmniej dwóch treningach, aby zobaczyć trend.')} <NNote n={catSeries.length} min={2} /></p>}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle icon={<Tags />} title={t('Most common mistakes', 'Najczęstsze błędy')} sub={t(`Number of sessions with each mistake · ${view.withMistakes} sessions with tags`, `Liczba treningów z danym błędem · ${view.withMistakes} treningów z tagami`)} />
          <BarList rows={view.mistakes.slice(0, 10).map((m) => ({ label: mistakeName(lang, m.k), v: m.n }))} empty={t('No mistakes tagged yet.', 'Brak oznaczonych błędów.')} />
        </Card>
        <Card>
          <CardTitle icon={<TrendingDown />} title={t('Improving and getting worse', 'Poprawa i pogorszenie')} sub={t('How often a mistake is tagged per session: last 30 days vs the 30 days before', 'Jak często błąd pojawia się na trening: ostatnie 30 dni i 30 dni wcześniej')} />
          {view.trend.enough ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-[12.5px] font-semibold text-good">{t('Improving', 'Poprawa')}</div>
                {view.trend.improving.length ? <ul className="space-y-1.5">{view.trend.improving.slice(0, 5).map((r) => <li key={r.k} className="text-[13.5px]">{mistakeName(lang, r.k)} <span className="num text-text-3">{Math.round(r.before * 100)}% → {Math.round(r.recent * 100)}%</span></li>)}</ul> : <p className="text-[13px] text-text-3">{t('None yet.', 'Na razie brak.')}</p>}
              </div>
              <div>
                <div className="mb-1.5 text-[12.5px] font-semibold text-bad">{t('More often', 'Częściej')}</div>
                {view.trend.worse.length ? <ul className="space-y-1.5">{view.trend.worse.slice(0, 5).map((r) => <li key={r.k} className="text-[13.5px]">{mistakeName(lang, r.k)} <span className="num text-text-3">{Math.round(r.before * 100)}% → {Math.round(r.recent * 100)}%</span></li>)}</ul> : <p className="text-[13px] text-text-3">{t('None.', 'Brak.')}</p>}
              </div>
              <p className="text-[11.5px] text-text-3 sm:col-span-2">n = {view.trend.recentN} {t('recent', 'ostatnich')} · {view.trend.beforeN} {t('earlier sessions', 'wcześniejszych treningów')}</p>
            </div>
          ) : <p className="text-sm text-text-2">{t(`Needs at least ${MIN_N} sessions in each 30-day window (now ${view.trend.recentN} and ${view.trend.beforeN}).`, `Potrzeba co najmniej ${MIN_N} treningów w każdym okresie 30 dni (teraz ${view.trend.recentN} i ${view.trend.beforeN}).`)}</p>}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle title={t('Mistakes by discipline', 'Błędy według konkurencji')} />
          {view.byDisc.length ? <ul className="space-y-2.5">{view.byDisc.map((x) => <li key={x.d} className="text-[13.5px]"><b>{x.d}</b> <span className="text-text-2">{x.top.map((m) => `${mistakeName(lang, m.k)} (${m.n})`).join(' · ')}</span></li>)}</ul> : <p className="text-sm text-text-2">{t('No mistakes tagged yet.', 'Brak oznaczonych błędów.')}</p>}
        </Card>
        <Card>
          <CardTitle icon={<Snowflake />} title={t('Mistakes by snow condition', 'Błędy według śniegu')} />
          {view.bySnow.length ? <ul className="space-y-2.5">{view.bySnow.map((x) => <li key={x.k} className="text-[13.5px]"><b>{label(lang, SNOW[x.k].name)}</b> <span className="text-text-2">{x.top.map((m) => `${mistakeName(lang, m.k)} (${m.n})`).join(' · ')}</span></li>)}</ul> : <p className="text-sm text-text-2">{t('Tag mistakes and answer the snow question to see this.', 'Oznaczaj błędy i odpowiadaj o śniegu, aby to zobaczyć.')}</p>}
        </Card>
      </div>

      <Card>
        <CardTitle icon={<MessageSquareQuote />} title={t('Recurring coach feedback', 'Powtarzające się uwagi trenera')} sub={t(`${view.notes.length} notes`, `${view.notes.length} uwag`)} />
        {view.words.length ? <div className="mb-3 flex flex-wrap gap-1.5">{view.words.map((w) => <Badge key={w.w} tone="blue">{w.w} ×{w.n}</Badge>)}</div> : null}
        {view.notes.length ? (
          <ul className="space-y-2">{view.notes.slice(0, 6).map((n, i) => <li key={i}><Link href={`/day/?d=${n.date}#s-${n.sessionId}`} className="block rounded-xl bg-card-2 p-3 hover:bg-card-3"><div className="line-clamp-2 text-[14px]">“{n.text}”</div><div className="mt-0.5 text-[12px] text-text-3">{fmtDate(n.date, locale)}{n.place ? ` · ${n.place}` : ''}{n.runN ? ` · ${t('run', 'przejazd')} ${n.runN}` : ''}</div></Link></li>)}</ul>
        ) : <p className="text-sm text-text-2">{t('Write your coach’s feedback in sessions or runs to see what comes back most often.', 'Zapisuj uwagi trenera w treningach lub przejazdach, aby zobaczyć, co wraca najczęściej.')}</p>}
      </Card>

      <Card>
        <CardTitle icon={<Tags />} title={t('Your own tags', 'Twoje własne tagi')} sub={t('Custom mistakes and strengths you added. Add new ones in a session’s notes step.', 'Własne błędy i mocne strony. Nowe dodasz w kroku notatek treningu.')} />
        {custom.length ? (
          <div className="flex flex-wrap gap-2">
            {custom.map((c) => (
              <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-card-2 py-1 pl-3 pr-1 text-[13px]">
                {c.name} <span className="text-[11px] text-text-3">{c.kind === 'mistake' ? t('mistake', 'błąd') : c.kind === 'strength' ? t('strength', 'mocna strona') : t('video', 'film')}</span>
                <Button size="icon-sm" variant="ghost" className="h-6 w-6" aria-label={t('Delete tag', 'Usuń tag')} onClick={async () => { if (await confirm({ title: t(`Delete the tag “${c.name}”?`, `Usunąć tag „${c.name}”?`), body: t('Sessions that already use it keep the text.', 'Treningi, które go mają, zachowają tekst.'), danger: true, confirm: t('Delete', 'Usuń') })) await db.tags.delete(c.id); }}><Trash2 className="h-3.5 w-3.5" /></Button>
              </span>
            ))}
          </div>
        ) : <p className="text-sm text-text-2">{t('No custom tags yet.', 'Brak własnych tagów.')}</p>}
      </Card>
    </div>
  );
}
