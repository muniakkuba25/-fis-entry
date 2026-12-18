'use client';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, BedDouble, ChevronLeft, ChevronRight, HeartPulse, Info, Plus, Scale, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { usePrefs } from '@/lib/i18n';
import { db, save } from '@/lib/db';
import { useData } from '@/lib/stats';
import { MIN_N, wellnessVsRating } from '@/lib/analysis';
import type { Wellness } from '@/lib/types';
import { addDays, cn, fmtDate, fmtLongDate, today } from '@/lib/util';
import { Badge, Button, Card, CardTitle, Chips, Field, Input, NumInput, PageHeader, Rating10, Segmented, Spinner, Textarea, useConfirm } from './ui';
import { MultiLine, SERIES, TrendLine } from './charts';

const RECOVERY: { k: string; en: string; pl: string }[] = [
  { k: 'stretching', en: 'Stretching', pl: 'Rozciąganie' },
  { k: 'foam', en: 'Foam rolling', pl: 'Rolowanie' },
  { k: 'massage', en: 'Massage', pl: 'Masaż' },
  { k: 'physio', en: 'Physio', pl: 'Fizjoterapia' },
  { k: 'iceBath', en: 'Ice bath', pl: 'Kąpiel lodowa' },
  { k: 'sauna', en: 'Sauna', pl: 'Sauna' },
  { k: 'swim', en: 'Swimming', pl: 'Pływanie' },
  { k: 'bike', en: 'Easy cycling', pl: 'Lekki rower' },
  { k: 'yoga', en: 'Yoga', pl: 'Joga' },
  { k: 'nap', en: 'Nap', pl: 'Drzemka' },
  { k: 'compression', en: 'Compression', pl: 'Kompresja' },
  { k: 'rest', en: 'Full rest', pl: 'Pełny odpoczynek' },
];
export const recoveryName = (k: string, lang: 'en' | 'pl') => { const r = RECOVERY.find((x) => x.k === k); return r ? (lang === 'pl' ? r.pl : r.en) : k; };

type Num = 'sleepH' | 'sleepQ' | 'energy' | 'motivation' | 'mental' | 'stress' | 'legFatigue' | 'soreness' | 'fatigue' | 'rhr' | 'hrv' | 'weight' | 'rpe' | 'pain';
const SCALES: { k: Num; en: string; pl: string; low: [string, string]; high: [string, string] }[] = [
  { k: 'sleepQ', en: 'Sleep quality', pl: 'Jakość snu', low: ['Very poor', 'Bardzo słaba'], high: ['Excellent', 'Świetna'] },
  { k: 'energy', en: 'Energy level', pl: 'Poziom energii', low: ['Empty', 'Brak'], high: ['Full', 'Pełno'] },
  { k: 'motivation', en: 'Motivation', pl: 'Motywacja', low: ['Low', 'Niska'], high: ['High', 'Wysoka'] },
  { k: 'mental', en: 'Mental readiness', pl: 'Gotowość psychiczna', low: ['Not ready', 'Niegotowy'], high: ['Ready', 'Gotowy'] },
  { k: 'stress', en: 'Stress level', pl: 'Poziom stresu', low: ['Calm', 'Spokój'], high: ['Very stressed', 'Duży stres'] },
  { k: 'legFatigue', en: 'Leg fatigue', pl: 'Zmęczenie nóg', low: ['Fresh', 'Świeże'], high: ['Very tired', 'Bardzo zmęczone'] },
  { k: 'soreness', en: 'Muscle soreness', pl: 'Bolesność mięśni', low: ['None', 'Brak'], high: ['Very sore', 'Bardzo duża'] },
  { k: 'fatigue', en: 'Overall fatigue', pl: 'Ogólne zmęczenie', low: ['Fresh', 'Wypoczęty'], high: ['Exhausted', 'Wyczerpany'] },
  { k: 'rpe', en: 'Training intensity (RPE)', pl: 'Intensywność treningu (RPE)', low: ['Very easy', 'Bardzo lekko'], high: ['Maximal', 'Maksymalnie'] },
  { k: 'pain', en: 'Pain or discomfort', pl: 'Ból lub dyskomfort', low: ['Barely', 'Ledwo'], high: ['Severe', 'Silny'] },
];

export function WellnessView() {
  const { t, lang, locale, theme } = usePrefs();
  const data = useData();
  const confirm = useConfirm();
  const [date, setDate] = useState(today());
  const stored = useLiveQuery(async () => (await db.wellness.get(date)) ?? null, [date]);
  const [w, setW] = useState<Wellness | null>(null);
  const [range, setRange] = useState<'30' | '90' | 'all'>('30');
  const [txt, setTxt] = useState('');
  useEffect(() => { if (stored !== undefined) setW(stored ? { ...stored, recovery: stored.recovery || [] } : ({ id: date, date, recovery: [] } as unknown as Wellness)); }, [stored, date]);

  const trends = useMemo(() => {
    if (!data) return null;
    const from = range === 'all' ? '0000' : addDays(today(), -Number(range) + 1);
    const ws = [...data.wellness].filter((x) => x.date >= from).sort((a, b) => a.date.localeCompare(b.date));
    const pts = (k: Num) => ws.filter((x) => x[k] != null).map((x) => ({ date: x.date, v: x[k] as number }));
    return { ws, pts, compare: wellnessVsRating(data.sessions, data.wellness) };
  }, [data, range]);

  if (!data || !w || !trends) return <div className="flex justify-center py-20"><Spinner /></div>;
  const set = async (p: Partial<Wellness>) => {
    const next = { ...w, ...p, id: date, date };
    setW(next);
    await save(db.wellness, next);
  };
  const exists = !!stored;
  const c = { tr: SERIES.training[theme], gold: SERIES.competition[theme] };
  const palette = theme === 'dark' ? ['#3fa0e8', '#d28e05', '#0aac23', '#e24d8b'] : ['#0a7fd4', '#b57c00', '#008a17', '#d6336c'];
  const history = [...data.wellness].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14);

  return (
    <div className="space-y-5">
      <PageHeader title={t('Wellness', 'Samopoczucie')} subtitle={t('A quick daily check-in: sleep, energy, fatigue and recovery.', 'Szybki dzienny wpis: sen, energia, zmęczenie i regeneracja.')} />
      <div className="flex items-start gap-2 rounded-2xl bg-card-2 p-3 text-[13px] text-text-2">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        <span>{t('This is your own record, not a medical assessment. RaceDiary does not diagnose anything. For pain or an injury, talk to a doctor or physiotherapist.', 'To Twój własny zapis, a nie ocena medyczna. RaceDiary niczego nie diagnozuje. Przy bólu lub urazie porozmawiaj z lekarzem albo fizjoterapeutą.')}</span>
      </div>

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button size="icon-sm" onClick={() => setDate(addDays(date, -1))} aria-label={t('Previous day', 'Poprzedni dzień')}><ChevronLeft className="h-4 w-4" /></Button>
            <Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value || today())} className="h-9 w-auto text-sm" aria-label={t('Date', 'Data')} />
            <Button size="icon-sm" disabled={date >= today()} onClick={() => setDate(addDays(date, 1))} aria-label={t('Next day', 'Następny dzień')}><ChevronRight className="h-4 w-4" /></Button>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[13px] text-text-2">{fmtLongDate(date, locale)}</span>
            {exists ? <Badge tone="green">{t('Saved', 'Zapisano')}</Badge> : <Badge>{t('Not filled in yet', 'Jeszcze bez wpisu')}</Badge>}
            {exists ? <Button size="icon-sm" variant="ghost" aria-label={t('Delete this day', 'Usuń ten dzień')} onClick={async () => { if (await confirm({ title: t('Delete this day’s check-in?', 'Usunąć wpis z tego dnia?'), danger: true, confirm: t('Delete', 'Usuń') })) { await db.wellness.delete(date); toast.success(t('Deleted.', 'Usunięto.')); } }}><Trash2 className="h-4 w-4" /></Button> : null}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={<span className="flex items-center gap-1.5"><BedDouble className="h-4 w-4" />{t('Sleep duration', 'Długość snu')}</span>}><NumInput value={w.sleepH} onChange={(v) => set({ sleepH: v })} unit="h" step={0.25} min={0} max={24} placeholder="8" /></Field>
          <Field label={<span className="flex items-center gap-1.5"><HeartPulse className="h-4 w-4" />{t('Resting heart rate', 'Tętno spoczynkowe')}</span>} optional><NumInput value={w.rhr} onChange={(v) => set({ rhr: v })} unit="bpm" min={20} max={220} /></Field>
          <Field label={<span className="flex items-center gap-1.5"><Activity className="h-4 w-4" />HRV</span>} optional><NumInput value={w.hrv} onChange={(v) => set({ hrv: v })} unit="ms" min={0} max={400} /></Field>
          <Field label={<span className="flex items-center gap-1.5"><Scale className="h-4 w-4" />{t('Body weight', 'Masa ciała')}</span>} optional><NumInput value={w.weight} onChange={(v) => set({ weight: v })} unit="kg" step={0.1} min={0} /></Field>
        </div>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {SCALES.map((s) => <Rating10 key={s.k} id={`w-${s.k}`} label={t(s.en, s.pl)} value={w[s.k] as number | undefined} onChange={(v) => set({ [s.k]: v } as Partial<Wellness>)} low={t(...s.low)} high={t(...s.high)} />)}
        </div>
        {(w.pain ?? 0) > 0 ? <Field label={t('Where and what kind of pain?', 'Gdzie i jaki ból?')} className="mt-3"><Textarea value={w.painNotes || ''} onChange={(e) => set({ painNotes: e.target.value })} rows={2} /></Field> : null}
        <Field label={t('Injury notes', 'Notatki o urazach')} optional className="mt-3"><Textarea value={w.injury || ''} onChange={(e) => set({ injury: e.target.value })} rows={2} /></Field>
        <Field label={t('Recovery activities', 'Regeneracja')} className="mt-3">
          <Chips size="sm" options={[...RECOVERY.map((r) => ({ value: r.k, label: t(r.en, r.pl) })), ...w.recovery.filter((k) => !RECOVERY.some((r) => r.k === k)).map((k) => ({ value: k, label: k }))]} values={w.recovery} onChangeMulti={(v) => set({ recovery: v })} />
          <div className="mt-2 flex gap-2">
            <Input value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && txt.trim()) { e.preventDefault(); set({ recovery: [...new Set([...w.recovery, txt.trim()])] }); setTxt(''); } }} placeholder={t('Something else', 'Coś innego')} className="h-9 text-sm" />
            <Button size="sm" disabled={!txt.trim()} onClick={() => { set({ recovery: [...new Set([...w.recovery, txt.trim()])] }); setTxt(''); }}><Plus className="h-3.5 w-3.5" />{t('Add', 'Dodaj')}</Button>
          </div>
        </Field>
        <p className="mt-3 text-[12px] text-text-3">{t('Every answer is saved as you tap.', 'Każda odpowiedź zapisuje się od razu.')}</p>
      </Card>

      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-bold">{t('Trends', 'Trendy')}</h2>
        <Segmented size="sm" value={range} onChange={setRange} options={[{ value: '30', label: t('30 days', '30 dni') }, { value: '90', label: t('90 days', '90 dni') }, { value: 'all', label: t('All', 'Wszystko') }]} />
      </div>
      {trends.ws.length < 2 ? <p className="text-sm text-text-2">{t('Fill in the check-in on a few days to see your trends.', 'Uzupełnij wpis przez kilka dni, aby zobaczyć trendy.')} (n = {trends.ws.length})</p> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardTitle title={t('How you feel (1–10)', 'Jak się czujesz (1–10)')} />
            <MultiLine series={[
              { key: 'sleepQ', name: t('Sleep quality', 'Jakość snu'), color: palette[0], points: trends.pts('sleepQ') },
              { key: 'energy', name: t('Energy', 'Energia'), color: palette[2], points: trends.pts('energy') },
              { key: 'fatigue', name: t('Fatigue', 'Zmęczenie'), color: palette[1], points: trends.pts('fatigue') },
              { key: 'stress', name: t('Stress', 'Stres'), color: palette[3], points: trends.pts('stress') },
            ].filter((s) => s.points.length)} />
          </Card>
          <Card>
            <CardTitle title={t('Sleep duration', 'Długość snu')} />
            {trends.pts('sleepH').length >= 2 ? <TrendLine data={trends.pts('sleepH')} name={t('Hours', 'Godziny')} color={c.tr} fmt={(v) => `${v} h`} /> : <p className="text-sm text-text-2">{t('Not enough entries.', 'Za mało wpisów.')}</p>}
          </Card>
          {trends.pts('rhr').length >= 2 ? <Card><CardTitle title={t('Resting heart rate', 'Tętno spoczynkowe')} /><TrendLine data={trends.pts('rhr')} name="bpm" color={c.gold} /></Card> : null}
          {trends.pts('hrv').length >= 2 ? <Card><CardTitle title="HRV" /><TrendLine data={trends.pts('hrv')} name="ms" color={c.tr} /></Card> : null}
          {trends.pts('weight').length >= 2 ? <Card><CardTitle title={t('Body weight', 'Masa ciała')} /><TrendLine data={trends.pts('weight')} name="kg" color={c.tr} fmt={(v) => v.toFixed(1)} /></Card> : null}
        </div>
      )}

      <Card>
        <CardTitle icon={<Activity />} title={t('Wellness and your training', 'Samopoczucie a trening')} sub={t('Average session rating on days with and without each condition. Only days with both a check-in and a rated session count.', 'Średnia ocena treningu w dni z danym stanem i bez niego. Liczą się tylko dni z wpisem i ocenionym treningiem.')} />
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {trends.compare.map((x) => {
            const enough = x.goodN >= MIN_N && x.poorN >= MIN_N;
            const diff = enough ? x.good! - x.poor! : undefined;
            return (
              <div key={x.key} className="rounded-2xl bg-card-2 p-3.5">
                <div className="text-[14px] font-semibold">{t(x.en, x.pl)}</div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-[13px]">
                  <div><div className="text-text-3">{t(...x.goodLabel)}</div><div className="num text-[19px] font-bold">{x.goodN >= MIN_N && x.good != null ? x.good.toFixed(1) : '–'}</div><div className="text-[11.5px] text-text-3">n = {x.goodN}</div></div>
                  <div><div className="text-text-3">{t(...x.poorLabel)}</div><div className="num text-[19px] font-bold">{x.poorN >= MIN_N && x.poor != null ? x.poor.toFixed(1) : '–'}</div><div className="text-[11.5px] text-text-3">n = {x.poorN}</div></div>
                </div>
                <div className={cn('mt-2 text-[12.5px]', enough ? 'text-text-2' : 'text-gold')}>
                  {enough ? (Math.abs(diff!) < 0.3 ? t('About the same so far.', 'Na razie podobnie.') : t(`Your sessions were rated ${Math.abs(diff!).toFixed(1)} ${diff! > 0 ? 'higher' : 'lower'} on “${x.goodLabel[0]}” days.`, `Treningi były oceniane o ${Math.abs(diff!).toFixed(1)} ${diff! > 0 ? 'wyżej' : 'niżej'} w dni „${x.goodLabel[1]}”.`)) : t(`Needs at least ${MIN_N} days in each group.`, `Potrzeba co najmniej ${MIN_N} dni w każdej grupie.`)}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[12px] text-text-3">{t('A pattern in your own entries is not proof of cause, and it is not medical advice.', 'Zależność we własnych wpisach nie dowodzi przyczyny i nie jest poradą medyczną.')}</p>
      </Card>

      {history.length ? (
        <Card>
          <CardTitle title={t('Recent check-ins', 'Ostatnie wpisy')} />
          <ul className="divide-y divide-line">
            {history.map((h) => (
              <li key={h.id}>
                <button type="button" onClick={() => { setDate(h.date); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-card-2">
                  <span className="w-28 shrink-0 text-[13px] font-medium">{fmtDate(h.date, locale, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                  <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 text-[12.5px] text-text-2">
                    {h.sleepH != null ? <span>{t('Sleep', 'Sen')} {h.sleepH} h</span> : null}
                    {h.energy != null ? <span>{t('Energy', 'Energia')} {h.energy}</span> : null}
                    {h.fatigue != null ? <span>{t('Fatigue', 'Zmęcz.')} {h.fatigue}</span> : null}
                    {h.rpe != null ? <span>RPE {h.rpe}</span> : null}
                    {h.pain ? <span className="text-gold">{t('Pain', 'Ból')} {h.pain}</span> : null}
                    {h.recovery?.length ? <span>{h.recovery.map((r) => recoveryName(r, lang)).join(', ')}</span> : null}
                  </span>
                  {h.demo ? <Badge tone="demo" className="ml-auto">Demo</Badge> : null}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
