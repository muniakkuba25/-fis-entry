'use client';
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Circle, Lightbulb, Minus, Pencil, Plus, RotateCcw, Target, Trash2, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { usePrefs } from '@/lib/i18n';
import { db, now, save, uid } from '@/lib/db';
import { useData } from '@/lib/stats';
import { goalProgress, goalWindow } from '@/lib/goals';
import { discName, GOAL_METRIC, GOAL_PERIOD, label, TECH } from '@/lib/labels';
import { DISCIPLINES, GOAL_METRICS, GOAL_PERIODS, RACE_DISCIPLINES, TECH_KEYS, type Discipline, type Goal, type GoalMetric, type GoalPeriod, type TechKey } from '@/lib/types';
import { cn, daysBetween, fmtDate, today } from '@/lib/util';
import { CoachGoalSuggestions } from './coach-notes';
import { Badge, Button, Card, Empty, Field, Input, Menu, NumInput, PageHeader, Progress, Select, Sheet, Spinner, TabList, TabPanel, Tabs, useConfirm } from './ui';

interface Suggestion { en: string; pl: string; g: Partial<Goal> }
const SUGGESTIONS: Suggestion[] = [
  { en: 'Complete 100 days on snow', pl: '100 dni na śniegu', g: { period: 'season', metric: 'daysOnSnow', target: 100 } },
  { en: 'Complete 1,000 training runs', pl: '1000 przejazdów treningowych', g: { period: 'season', metric: 'runs', target: 1000 } },
  { en: 'Improve outside ski pressure', pl: 'Poprawić nacisk na zewnętrzną nartę', g: { period: 'technical', metric: 'tech', techKey: 'outsideSki', target: 8 } },
  { en: 'Improve my GS racing line', pl: 'Poprawić linię w GS', g: { period: 'technical', metric: 'tech', techKey: 'line', discipline: 'GS', target: 8 } },
  { en: 'Reduce my DNF percentage', pl: 'Zmniejszyć procent DNF', g: { period: 'season', metric: 'dnfPct', target: 10 } },
  { en: 'Reach a FIS points target', pl: 'Osiągnąć cel punktowy FIS', g: { period: 'fis', metric: 'fisPoints', discipline: 'GS' } },
  { en: '5 training sessions this week', pl: '5 treningów w tym tygodniu', g: { period: 'weekly', metric: 'sessions', target: 5 } },
  { en: '500 gates this month', pl: '500 bramek w tym miesiącu', g: { period: 'monthly', metric: 'gates', target: 500 } },
];

export function GoalsView() {
  const { t, lang, locale } = usePrefs();
  const data = useData();
  const confirm = useConfirm();
  const [edit, setEdit] = useState<Partial<Goal> | null>(null);

  const rows = useMemo(() => (data ? data.goals.map((g) => ({ g, p: goalProgress(g, data) })) : []), [data]);
  if (!data) return <div className="flex justify-center py-20"><Spinner /></div>;
  const active = rows.filter((x) => !x.g.done).sort((a, b) => (a.g.deadline || '9999').localeCompare(b.g.deadline || '9999'));
  const done = rows.filter((x) => x.g.done).sort((a, b) => (b.g.doneAt || 0) - (a.g.doneAt || 0));
  const byPeriod = GOAL_PERIODS.map((p) => ({ p, items: active.filter((x) => x.g.period === p) })).filter((x) => x.items.length);

  const setDone = async (g: Goal, v: boolean) => {
    await save(db.goals, { ...g, done: v, doneAt: v ? now() : undefined });
    if (v) toast.success(t('Goal completed. Well done!', 'Cel osiągnięty. Brawo!'));
  };
  const card = ({ g, p }: (typeof rows)[number]) => {
    const reached = !g.done && p.pct != null && p.pct >= 100;
    const left = g.deadline ? daysBetween(today(), g.deadline) : undefined;
    const [from, to] = goalWindow(g);
    return (
      <Card key={g.id} className={cn('p-4', g.done && 'opacity-80')}>
        <div className="flex items-start gap-3">
          <button type="button" onClick={() => setDone(g, !g.done)} aria-label={g.done ? t('Mark as not done', 'Oznacz jako nieukończony') : t('Mark as done', 'Oznacz jako ukończony')} className="mt-0.5 shrink-0 text-text-3 hover:text-good">
            {g.done ? <CheckCircle2 className="h-6 w-6 text-good" /> : <Circle className="h-6 w-6" />}
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={cn('text-[15.5px] font-semibold', g.done && 'line-through decoration-text-3')}>{g.title}</span>
              <Badge tone={g.period === 'competition' || g.period === 'fis' ? 'gold' : 'blue'}>{label(lang, GOAL_PERIOD[g.period])}</Badge>
              {g.discipline ? <Badge>{g.discipline}</Badge> : null}
              {reached ? <Badge tone="green">{t('Target reached', 'Cel osiągnięty')}</Badge> : null}
              {g.assignedBy ? <Badge tone="outline">{t('from', 'od')} {g.assignedBy}</Badge> : null}
              {g.demo ? <Badge tone="demo">Demo</Badge> : null}
            </div>
            <div className="mt-0.5 text-[12.5px] text-text-3">
              {label(lang, GOAL_METRIC[g.metric])}{g.techKey ? ` · ${label(lang, TECH[g.techKey])}` : ''}
              {g.metric !== 'manual' ? ` · ${t('counted', 'liczone')} ${fmtDate(from, locale, { day: 'numeric', month: 'short' })} – ${fmtDate(to, locale, { day: 'numeric', month: 'short' })}` : ''}
            </div>
            {p.target != null || p.current != null ? (
              <div className="mt-2.5">
                <div className="mb-1 flex items-baseline justify-between text-[13px]">
                  <span className="num font-semibold">{p.current != null ? p.current.toLocaleString(locale) : '–'}{p.target != null ? <span className="font-normal text-text-3"> / {p.target.toLocaleString(locale)}{p.unit && p.unit !== 'pts' ? ` ${unitName(p.unit, t)}` : p.unit === 'pts' ? ` ${t('pts', 'pkt')}` : ''}</span> : null}</span>
                  <span className="text-text-3">{p.lowerIsBetter ? t('lower is better', 'mniej = lepiej') : p.pct != null ? `${Math.round(p.pct)}%` : ''}</span>
                </div>
                {p.pct != null ? <Progress value={p.pct / 100} tone={g.done || reached ? 'good' : g.period === 'fis' || g.period === 'competition' ? 'gold' : 'accent'} /> : null}
                {p.current == null && g.metric !== 'manual' ? <p className="mt-1 text-[12px] text-text-3">{noDataText(g.metric, t)}</p> : null}
              </div>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px] text-text-3">
              {g.deadline ? <span className={cn(left != null && left < 0 && !g.done && 'text-bad', left != null && left >= 0 && left <= 7 && !g.done && 'text-gold')}>{t('Deadline', 'Termin')}: {fmtDate(g.deadline, locale)}{left != null && !g.done ? ` · ${left < 0 ? t(`${-left} days late`, `${-left} dni po terminie`) : t(`${left} days left`, `zostało ${left} dni`)}` : ''}</span> : null}
              {g.done && g.doneAt ? <span>{t('Completed', 'Ukończono')} {new Date(g.doneAt).toLocaleDateString(locale)}</span> : null}
            </div>
            {g.metric === 'manual' && !g.done ? (
              <div className="mt-2 flex items-center gap-2">
                <Button size="sm" onClick={() => save(db.goals, { ...g, manual: Math.max(0, (g.manual || 0) - 1) })} aria-label={t('Minus one', 'Minus jeden')}><Minus className="h-3.5 w-3.5" /></Button>
                <span className="num w-10 text-center font-semibold">{g.manual || 0}</span>
                <Button size="sm" onClick={() => save(db.goals, { ...g, manual: (g.manual || 0) + 1 })} aria-label={t('Plus one', 'Plus jeden')}><Plus className="h-3.5 w-3.5" /></Button>
              </div>
            ) : null}
          </div>
          <Menu items={[
            { label: t('Edit', 'Edytuj'), icon: <Pencil />, onSelect: () => setEdit(g) },
            g.done ? { label: t('Reopen', 'Przywróć'), icon: <RotateCcw />, onSelect: () => setDone(g, false) } : { label: t('Mark as done', 'Oznacz jako ukończony'), icon: <CheckCircle2 />, onSelect: () => setDone(g, true) },
            { label: t('Delete', 'Usuń'), icon: <Trash2 />, danger: true, onSelect: async () => { if (await confirm({ title: t('Delete this goal?', 'Usunąć ten cel?'), danger: true, confirm: t('Delete', 'Usuń') })) await db.goals.delete(g.id); } },
          ]} />
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader title={t('Goals', 'Cele')} subtitle={t('Measurable goals update themselves from your diary.', 'Mierzalne cele aktualizują się same z dziennika.')}
        actions={<Button variant="primary" onClick={() => setEdit({ period: 'season', metric: 'daysOnSnow' })}><Plus className="h-4 w-4" />{t('New goal', 'Nowy cel')}</Button>} />
      <Tabs defaultValue="active">
        <TabList items={[{ value: 'active', label: `${t('Active', 'Aktywne')} (${active.length})` }, { value: 'done', label: `${t('Completed', 'Ukończone')} (${done.length})` }]} />
        <TabPanel value="active" className="space-y-5">
          <CoachGoalSuggestions />
          {!active.length ? <Empty icon={<Target />} title={t('No active goals', 'Brak aktywnych celów')} text={t('Pick one of the ideas below or create your own.', 'Wybierz jeden z pomysłów poniżej albo utwórz własny.')} /> : null}
          {byPeriod.map(({ p, items }) => (
            <section key={p}>
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-text-3">{label(lang, GOAL_PERIOD[p])}</h2>
              <div className="grid gap-3 lg:grid-cols-2">{items.map(card)}</div>
            </section>
          ))}
          <section>
            <h2 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold uppercase tracking-wide text-text-3"><Lightbulb className="h-4 w-4" />{t('Ideas', 'Pomysły')}</h2>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => <button key={s.en} type="button" onClick={() => setEdit({ ...s.g, title: t(s.en, s.pl) })} className="rounded-full border border-line px-3.5 py-2 text-[13.5px] hover:bg-card-2">+ {t(s.en, s.pl)}</button>)}
            </div>
          </section>
        </TabPanel>
        <TabPanel value="done">
          {done.length ? <div className="grid gap-3 lg:grid-cols-2">{done.map(card)}</div> : <Empty icon={<Trophy />} title={t('No completed goals yet', 'Brak ukończonych celów')} text={t('Completed goals and the date you reached them are kept here.', 'Tu zostają ukończone cele z datą ich osiągnięcia.')} />}
        </TabPanel>
      </Tabs>
      <GoalSheet value={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

function unitName(u: string, t: (a: string, b: string) => string) {
  return ({ days: t('days', 'dni'), sessions: t('sessions', 'treningów'), runs: t('runs', 'przejazdów'), gates: t('gates', 'bramek'), videos: t('videos', 'filmów'), races: t('races', 'startów'), '%': '%', '/10': '/10' } as Record<string, string>)[u] ?? u;
}
function noDataText(m: GoalMetric, t: (a: string, b: string) => string) {
  if (m === 'fisPoints') return t('Add your FIS list points in Competitions, or finish a race with FIS points.', 'Dodaj punkty z listy FIS w Zawodach albo ukończ start z punktami FIS.');
  if (m === 'tech') return t('Rate this technique category in your sessions.', 'Oceniaj tę kategorię techniki w treningach.');
  if (m === 'dnfPct') return t('Record run results (finished, DNF…) to measure this.', 'Zapisuj wyniki przejazdów (ukończony, DNF…), aby to mierzyć.');
  return t('Nothing recorded in this period yet.', 'Brak wpisów w tym okresie.');
}

function GoalSheet({ value, onClose }: { value: Partial<Goal> | null; onClose: () => void }) {
  const { t, lang } = usePrefs();
  const [g, setG] = useState<Partial<Goal>>({});
  useEffect(() => { if (value) setG(value); }, [value]);
  const metric = (g.metric || 'manual') as GoalMetric;
  const set = (p: Partial<Goal>) => setG((x) => ({ ...x, ...p }));
  const valid = !!g.title?.trim() && (metric !== 'tech' || !!g.techKey);
  const submit = async () => {
    const rec: Goal = {
      id: g.id || uid(), period: (g.period || 'season') as GoalPeriod, title: g.title!.trim(), metric, target: g.target, discipline: g.discipline, techKey: metric === 'tech' ? g.techKey : undefined,
      start: g.start || undefined, deadline: g.deadline || undefined, manual: g.manual, done: g.done, doneAt: g.doneAt, assignedBy: g.assignedBy, demo: g.demo, createdAt: g.createdAt ?? now(), updatedAt: now(),
    };
    await save(db.goals, rec);
    toast.success(g.id ? t('Goal saved.', 'Zapisano cel.') : t('Goal added.', 'Dodano cel.'));
    onClose();
  };
  return (
    <Sheet open={!!value} onOpenChange={(o) => { if (!o) onClose(); }} title={g.id ? t('Edit goal', 'Edytuj cel') : t('New goal', 'Nowy cel')}
      footer={<Button variant="primary" disabled={!valid} onClick={submit}>{t('Save', 'Zapisz')}</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Goal', 'Cel')} className="sm:col-span-2"><Input value={g.title || ''} onChange={(e) => set({ title: e.target.value })} placeholder={t('e.g. Complete 100 days on snow', 'np. 100 dni na śniegu')} autoFocus /></Field>
        <Field label={t('Type', 'Rodzaj')}><Select value={g.period || 'season'} onChange={(e) => set({ period: e.target.value as GoalPeriod })}>{GOAL_PERIODS.map((p) => <option key={p} value={p}>{label(lang, GOAL_PERIOD[p])}</option>)}</Select></Field>
        <Field label={t('How progress is measured', 'Jak mierzyć postęp')}><Select value={metric} onChange={(e) => set({ metric: e.target.value as GoalMetric })}>{GOAL_METRICS.map((m) => <option key={m} value={m}>{label(lang, GOAL_METRIC[m])}</option>)}</Select></Field>
        {metric === 'tech' ? (
          <Field label={t('Technique category', 'Kategoria techniki')} className="sm:col-span-2"><Select value={g.techKey || ''} onChange={(e) => set({ techKey: (e.target.value || undefined) as TechKey })}><option value="">{t('Choose…', 'Wybierz…')}</option>{TECH_KEYS.map((k) => <option key={k} value={k}>{label(lang, TECH[k])}</option>)}</Select></Field>
        ) : null}
        <Field label={metric === 'fisPoints' ? t('Target FIS points (at most)', 'Cel punktów FIS (maksymalnie)') : metric === 'dnfPct' ? t('Target DNF % (at most)', 'Cel DNF % (maksymalnie)') : metric === 'tech' ? t('Target rating (1–10)', 'Docelowa ocena (1–10)') : t('Target', 'Cel liczbowy')} optional={metric === 'manual'}>
          <NumInput value={g.target} onChange={(v) => set({ target: v })} min={0} step={metric === 'fisPoints' ? 0.01 : 1} />
        </Field>
        <Field label={t('Discipline', 'Konkurencja')} optional><Select value={g.discipline || ''} onChange={(e) => set({ discipline: (e.target.value || undefined) as Discipline })}><option value="">{t('All', 'Wszystkie')}</option>{(metric === 'fisPoints' ? RACE_DISCIPLINES.filter((d) => d !== 'PAR') : DISCIPLINES).map((d) => <option key={d} value={d}>{d} · {discName(lang, d)}</option>)}</Select></Field>
        <Field label={t('Count from', 'Licz od')} optional hint={t('Empty: from when the goal was created (season goals: the season start).', 'Puste: od utworzenia celu (cele sezonowe: od początku sezonu).')}><Input type="date" value={g.start || ''} onChange={(e) => set({ start: e.target.value || undefined })} /></Field>
        <Field label={t('Deadline', 'Termin')} optional><Input type="date" value={g.deadline || ''} onChange={(e) => set({ deadline: e.target.value || undefined })} /></Field>
        {metric === 'manual' ? <Field label={t('Progress so far', 'Dotychczasowy postęp')} optional><NumInput value={g.manual} onChange={(v) => set({ manual: v })} min={0} /></Field> : null}
        <Field label={t('Set by', 'Ustalił')} optional><Input value={g.assignedBy || ''} onChange={(e) => set({ assignedBy: e.target.value || undefined })} placeholder={t('e.g. your coach', 'np. trener')} /></Field>
      </div>
    </Sheet>
  );
}
