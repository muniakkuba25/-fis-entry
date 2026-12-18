'use client';
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { toast } from 'sonner';
import {
  ArrowDown, ArrowUp, Check, Cloud, CloudFog, CloudRain, CloudSnow, CloudSun, Droplets, Gem, Layers, Mic, Plus, Shield, Square, Star, Sun, Trash, Upload, Wind, X, Video as VideoIcon, Images,
} from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { db, now, save, uid } from '@/lib/db';
import {
  COLORS, COURSE_COND, DISC, EQUIP, MISTAKE, RUN_STATUS, SNOW, STEEP, STRENGTH, TECH, VISIBILITY, WATER, WEATHER, label, mistakeName, strengthName,
} from '@/lib/labels';
import {
  COURSE_CONDS, EQUIP_KINDS, MISTAKE_TAGS, RACE_STATUSES, RUN_STATUSES, SNOW_KINDS, STEEPNESS, STRENGTH_TAGS, TECH_BY_DISC, TECH_KEYS, VISIBILITIES, WATERS, WEATHER_KINDS,
  type CourseInfo, type Discipline, type EquipKind, type Equipment, type Journal, type Run, type RunStatus, type Session, type TechKey, type Video,
} from '@/lib/types';
import { cn, fmtDuration, fmtTime, fmtTimeOfDay, parseTime } from '@/lib/util';
import { analyzeFiles, storeVideo, type ImportItem } from '@/lib/video';
import { useBlobUrl } from '@/lib/hooks';
import { Badge, Button, ChoiceCards, Chips, Field, Input, NumInput, Rating10, Select, Sheet, Spinner, Textarea } from './ui';

/* ---------------- times ---------------- */
export function TimeInput({ value, onChange, placeholder = '1:07.42', className, id, ...rest }: { value?: number; onChange: (v?: number) => void; placeholder?: string; className?: string; id?: string; 'aria-label'?: string }) {
  const [txt, setTxt] = useState(value != null ? fmtTime(value) : '');
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setTxt(value != null ? fmtTime(value) : ''); } }, [value]);
  return (
    <input id={id} inputMode="decimal" value={txt} placeholder={placeholder} {...rest}
      onChange={(e) => { setTxt(e.target.value); const v = parseTime(e.target.value); last.current = v; onChange(v); }}
      onBlur={() => { if (value != null) setTxt(fmtTime(value)); }}
      className={cn('num h-11 w-full rounded-xl border border-transparent bg-card-2 px-3.5 text-[15px] outline-none placeholder:text-text-3 focus:border-accent focus:bg-card', className)} />
  );
}
export function SplitsInput({ values, onChange }: { values: number[]; onChange: (v: number[]) => void }) {
  const { t } = usePrefs();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {values.map((v, i) => (
        <div key={i} className="flex items-center gap-1">
          <span className="text-[12px] text-text-3">{i + 1}.</span>
          <TimeInput value={v} onChange={(x) => onChange(values.map((y, j) => (j === i ? x ?? 0 : y)))} className="w-[92px]" placeholder="23.41" aria-label={`${t('Split', 'Międzyczas')} ${i + 1}`} />
          <button type="button" className="text-text-3 hover:text-bad" onClick={() => onChange(values.filter((_, j) => j !== i))} aria-label={t('Remove split', 'Usuń międzyczas')}><X className="h-4 w-4" /></button>
        </div>
      ))}
      <Button size="sm" onClick={() => onChange([...values, 0])}><Plus className="h-3.5 w-3.5" />{t('Split time', 'Międzyczas')}</Button>
    </div>
  );
}

/* ---------------- discipline visuals ---------------- */
export const discColor = (d: Discipline, theme: 'dark' | 'light') => {
  const k = d === 'FREE' ? 'FREE' : d === 'DRILLS' ? 'DRILLS' : d;
  return (COLORS as Record<string, { dark: string; light: string }>)[k]?.[theme] || '#8e8e93';
};
export function DiscBadge({ d, className }: { d: Discipline; className?: string }) {
  const { theme, lang } = usePrefs();
  return <span className={cn('inline-flex h-[22px] items-center rounded-md px-1.5 text-[11.5px] font-bold text-white', className)} style={{ background: discColor(d, theme) }} title={label(lang, DISC[d].name)}>{d === 'FREE' ? (lang === 'pl' ? 'Swob.' : 'Free') : d === 'DRILLS' ? (lang === 'pl' ? 'Ćwicz.' : 'Drills') : d}</span>;
}
export function DiscTile({ d }: { d: Discipline }) {
  const { theme } = usePrefs();
  return <span className="flex h-9 min-w-9 items-center justify-center rounded-xl px-1.5 text-[13px] font-extrabold text-white" style={{ background: discColor(d, theme) }}>{d === 'FREE' ? 'FR' : d === 'DRILLS' ? 'DR' : d}</span>;
}

/* ---------------- snow & conditions questionnaire ---------------- */
const SNOW_ICON = { ice: <Gem />, hard: <Shield />, compact: <Layers />, soft: <Cloud />, wet: <Droplets /> };
const WEATHER_ICON = { sunny: <Sun />, partly: <CloudSun />, cloudy: <Cloud />, snow: <CloudSnow />, rain: <CloudRain />, fog: <CloudFog />, wind: <Wind /> };

export function SnowQuestions({ s, set }: { s: Session; set: (p: Partial<Session>) => void }) {
  const { t, lang } = usePrefs();
  const [changed, setChanged] = useState(s.snow.end.length > 0);
  const snowOpts = SNOW_KINDS.map((k) => ({ value: k, label: label(lang, SNOW[k].name), desc: label(lang, SNOW[k].desc), icon: SNOW_ICON[k] }));
  return (
    <div className="space-y-6">
      <Q n={1} title={t('What was the snow like today?', 'Jaki był dziś śnieg?')} hint={t('Choose all that apply.', 'Wybierz wszystkie pasujące.')}>
        {changed ? <div className="mb-2 text-[13px] font-semibold text-text-2">{t('At the beginning', 'Na początku')}</div> : null}
        <ChoiceCards cols={5} options={snowOpts} values={s.snow.start} onChangeMulti={(v) => set({ snow: { ...s.snow, start: v } })} />
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-text-2">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={changed} onChange={(e) => { setChanged(e.target.checked); if (!e.target.checked) set({ snow: { ...s.snow, end: [] } }); }} />
          {t('Conditions changed during the session', 'Warunki zmieniły się w trakcie')}
        </label>
        {changed ? (
          <div className="mt-3">
            <div className="mb-2 text-[13px] font-semibold text-text-2">{t('At the end', 'Na końcu')}</div>
            <ChoiceCards cols={5} options={snowOpts} values={s.snow.end} onChangeMulti={(v) => set({ snow: { ...s.snow, end: v } })} />
          </div>
        ) : null}
      </Q>
      <Q n={2} title={t('What was the course condition?', 'Jaki był stan trasy?')}>
        <Chips options={COURSE_CONDS.map((k) => ({ value: k, label: label(lang, COURSE_COND[k]) }))} value={s.courseCond} onChange={(v) => set({ courseCond: v })} />
      </Q>
      <Q n={3} title={t('How was the visibility?', 'Jaka była widoczność?')}>
        <Chips options={VISIBILITIES.map((k) => ({ value: k, label: label(lang, VISIBILITY[k]) }))} value={s.visibility} onChange={(v) => set({ visibility: v })} />
      </Q>
      <Q n={4} title={t('Was the slope prepared with water?', 'Czy stok był przygotowany wodą?')}>
        <Chips options={WATERS.map((k) => ({ value: k, label: label(lang, WATER[k]) }))} value={s.water} onChange={(v) => set({ water: v })} />
      </Q>
      <Q n={5} title={t('What was the weather like?', 'Jaka była pogoda?')} hint={t('Choose all that apply.', 'Wybierz wszystkie pasujące.')}>
        <Chips options={WEATHER_KINDS.map((k) => ({ value: k, label: label(lang, WEATHER[k]), icon: <span className="[&>svg]:h-4 [&>svg]:w-4">{WEATHER_ICON[k]}</span> }))} values={s.weatherKinds} onChangeMulti={(v) => set({ weatherKinds: v })} />
      </Q>
      <div className="grid gap-3 sm:grid-cols-2">
        <Q n={6} title={t('How difficult was the course?', 'Jak trudna była trasa?')}>
          <Rating10 value={s.difficulty} onChange={(v) => set({ difficulty: v })} label={t('Difficulty', 'Trudność')} low={t('Easy', 'Łatwa')} high={t('Very hard', 'Bardzo trudna')} id="q-diff" />
        </Q>
        <Q n={7} title={t('How much grip did you have?', 'Jaka była przyczepność?')}>
          <Rating10 value={s.grip} onChange={(v) => set({ grip: v })} label={t('Grip', 'Przyczepność')} low={t('None', 'Brak')} high={t('Perfect', 'Idealna')} id="q-grip" />
        </Q>
      </div>
    </div>
  );
}
function Q({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-2.5 flex items-baseline gap-2">
        <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[12px] font-bold text-accent">{n}</span>
        <h3 className="text-[16px] font-semibold tracking-tight">{title}</h3>
        {hint ? <span className="text-[12.5px] text-text-3">{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

/* ---------------- course ---------------- */
export function CourseFields({ s, set }: { s: Session; set: (p: Partial<Session>) => void }) {
  const { t, lang } = usePrefs();
  const c = s.course;
  const upd = (p: Partial<CourseInfo>) => {
    const next = { ...c, ...p };
    if (('startElev' in p || 'finishElev' in p) && next.startElev != null && next.finishElev != null) next.verticalDrop = Math.max(0, next.startElev - next.finishElev);
    set({ course: next });
  };
  const known = useLiveQuery(async () => {
    const all = await db.sessions.toArray();
    return { setters: [...new Set(all.map((x) => x.course?.setter).filter(Boolean))] as string[], timing: [...new Set(all.map((x) => x.course?.timing).filter(Boolean))] as string[] };
  }, [], { setters: [], timing: [] });
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label={t('Gates', 'Bramki')}><NumInput value={c.gates} onChange={(v) => upd({ gates: v })} min={0} /></Field>
        <Field label={t('Turning gates', 'Bramki skrętne')}><NumInput value={c.turningGates} onChange={(v) => upd({ turningGates: v })} min={0} /></Field>
        <Field label={t('Distance between gates', 'Odległość między bramkami')}><NumInput value={c.gateDistance} onChange={(v) => upd({ gateDistance: v })} unit="m" /></Field>
        <Field label={t('Horizontal offset', 'Przesunięcie (offset)')}><NumInput value={c.offset} onChange={(v) => upd({ offset: v })} unit="m" /></Field>
        <Field label={t('Start elevation', 'Wysokość startu')}><NumInput value={c.startElev} onChange={(v) => upd({ startElev: v })} unit="m" /></Field>
        <Field label={t('Finish elevation', 'Wysokość mety')}><NumInput value={c.finishElev} onChange={(v) => upd({ finishElev: v })} unit="m" /></Field>
        <Field label={t('Vertical drop', 'Różnica wysokości')}><NumInput value={c.verticalDrop} onChange={(v) => upd({ verticalDrop: v })} unit="m" /></Field>
        <Field label={t('Course length', 'Długość trasy')}><NumInput value={c.length} onChange={(v) => upd({ length: v })} unit="m" /></Field>
        <Field label={t('Number of runs', 'Liczba przejazdów')}><NumInput value={c.runsPlanned} onChange={(v) => upd({ runsPlanned: v })} min={0} /></Field>
        <Field label={t('Training duration', 'Czas treningu')}><NumInput value={c.durationMin} onChange={(v) => upd({ durationMin: v })} unit="min" /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Course setter', 'Ustawiający trasę')}><Input list="dl-setters" value={c.setter || ''} onChange={(e) => upd({ setter: e.target.value })} /></Field>
        <Field label={t('Timing system', 'Pomiar czasu')}><Input list="dl-timing" value={c.timing || ''} onChange={(e) => upd({ timing: e.target.value })} placeholder={t('e.g. Brower, photocells', 'np. fotokomórki')} /></Field>
        <Field label={t('Course ID', 'Oznaczenie trasy')}><Input value={c.courseId || ''} onChange={(e) => upd({ courseId: e.target.value })} placeholder={t('e.g. GS-A', 'np. GS-A')} /></Field>
      </div>
      <datalist id="dl-setters">{known.setters.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="dl-timing">{known.timing.map((x) => <option key={x} value={x} />)}</datalist>
      <Field label={t('Slope steepness', 'Nachylenie stoku')}>
        <ChoiceCards cols={3} options={STEEPNESS.map((k) => ({ value: k, label: label(lang, STEEP[k]), icon: <SteepIcon k={k} /> }))} value={s.steepness} onChange={(v) => set({ steepness: v })} />
      </Field>
    </div>
  );
}
function SteepIcon({ k }: { k: string }) {
  const a = { veryFlat: 8, flat: 16, moderate: 26, steep: 36, verySteep: 46, variable: 0 }[k] ?? 20;
  if (k === 'variable') return <svg width="34" height="20" viewBox="0 0 34 20" aria-hidden><path d="M2 4 L12 10 L18 8 L32 18" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" /></svg>;
  const y = Math.min(18, 2 + Math.tan((a * Math.PI) / 180) * 30);
  return <svg width="34" height="20" viewBox="0 0 34 20" aria-hidden><path d={`M2 2 L32 ${y}`} stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>;
}

/* ---------------- equipment ---------------- */
export function EquipmentPicker({ ids, onChange, discipline }: { ids: string[]; onChange: (ids: string[]) => void; discipline?: Discipline }) {
  const { t, lang } = usePrefs();
  const all = useLiveQuery(() => db.equipment.toArray(), [], []);
  const [add, setAdd] = useState(false);
  const items = all.filter((e) => !e.retired).sort((a, b) => (a.kind === 'skis' ? 0 : 1) - (b.kind === 'skis' ? 0 : 1) || (b.discipline === discipline ? 1 : 0) - (a.discipline === discipline ? 1 : 0));
  return (
    <div>
      {items.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {items.map((e) => {
            const on = ids.includes(e.id);
            return (
              <button key={e.id} type="button" role="checkbox" aria-checked={on} onClick={() => onChange(on ? ids.filter((x) => x !== e.id) : [...ids, e.id])}
                className={cn('flex items-center gap-3 rounded-2xl border p-2.5 text-left transition', on ? 'border-accent bg-accent-soft' : 'border-line bg-card-2 hover:border-line-strong')}>
                <EquipThumb e={e} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{e.brand} {e.model}</span>
                  <span className="block truncate text-[12.5px] text-text-3">{label(lang, EQUIP[e.kind])}{e.discipline ? ` · ${e.discipline}` : ''}{e.length ? ` · ${e.length} cm` : ''}{e.radius ? ` · R${e.radius}` : ''}{e.skiNo ? ` · #${e.skiNo}` : ''}</span>
                </span>
                <span className={cn('flex h-6 w-6 items-center justify-center rounded-full border', on ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong')}>{on ? <Check className="h-3.5 w-3.5" /> : null}</span>
              </button>
            );
          })}
        </div>
      ) : <p className="rounded-2xl bg-card-2 p-4 text-sm text-text-2">{t('Your equipment garage is empty. Add your skis to track how they perform.', 'Twój garaż jest pusty. Dodaj narty, aby śledzić, jak się sprawują.')}</p>}
      <Button className="mt-3" onClick={() => setAdd(true)}><Plus className="h-4 w-4" />{t('Add equipment', 'Dodaj sprzęt')}</Button>
      <QuickEquipment open={add} onOpenChange={setAdd} discipline={discipline} onSaved={(e) => onChange([...ids, e.id])} />
    </div>
  );
}
export function EquipThumb({ e, size = 44 }: { e: Equipment; size?: number }) {
  const url = useBlobUrl(e.photoId);
  return (
    <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-card-3 text-[11px] font-bold text-text-2" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : (e.discipline || e.kind.slice(0, 3).toUpperCase())}
    </span>
  );
}
export function QuickEquipment({ open, onOpenChange, discipline, onSaved }: { open: boolean; onOpenChange: (v: boolean) => void; discipline?: Discipline; onSaved?: (e: Equipment) => void }) {
  const { t, lang } = usePrefs();
  const [d, setD] = useState<Partial<Equipment>>({ kind: 'skis' });
  useEffect(() => { if (open) setD({ kind: 'skis', discipline: discipline && ['SL', 'GS', 'SG', 'DH'].includes(discipline) ? discipline : undefined }); }, [open, discipline]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('Add equipment', 'Dodaj sprzęt')}
      footer={<Button variant="primary" disabled={!d.brand?.trim() && !d.model?.trim()} onClick={async () => {
        const e: Equipment = { id: uid(), kind: (d.kind || 'skis') as EquipKind, brand: d.brand?.trim() || '', model: d.model?.trim() || '', discipline: d.discipline, length: d.length, radius: d.radius, skiNo: d.skiNo, createdAt: now(), updatedAt: now() };
        await db.equipment.put(e);
        onSaved?.(e);
        onOpenChange(false);
        toast.success(t('Added to your garage.', 'Dodano do garażu.'));
      }}>{t('Save', 'Zapisz')}</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Type', 'Rodzaj')}><Select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as EquipKind })}>{EQUIP_KINDS.map((k) => <option key={k} value={k}>{label(lang, EQUIP[k])}</option>)}</Select></Field>
        <Field label={t('Discipline', 'Konkurencja')}><Select value={d.discipline || ''} onChange={(e) => setD({ ...d, discipline: (e.target.value || undefined) as Discipline })}><option value="">—</option>{(['SL', 'GS', 'SG', 'DH'] as Discipline[]).map((x) => <option key={x} value={x}>{x} · {label(lang, DISC[x].name)}</option>)}</Select></Field>
        <Field label={t('Brand', 'Marka')}><Input value={d.brand || ''} onChange={(e) => setD({ ...d, brand: e.target.value })} /></Field>
        <Field label={t('Model', 'Model')}><Input value={d.model || ''} onChange={(e) => setD({ ...d, model: e.target.value })} /></Field>
        {d.kind === 'skis' ? <>
          <Field label={t('Length', 'Długość')}><NumInput value={d.length} onChange={(v) => setD({ ...d, length: v })} unit="cm" /></Field>
          <Field label={t('Radius', 'Promień')}><NumInput value={d.radius} onChange={(v) => setD({ ...d, radius: v })} unit="m" /></Field>
          <Field label={t('Ski number', 'Numer nart')} optional><Input value={d.skiNo || ''} onChange={(e) => setD({ ...d, skiNo: e.target.value })} /></Field>
        </> : null}
      </div>
    </Sheet>
  );
}

/* ---------------- tags (mistakes / strengths) ---------------- */
export function TagPicker({ kind, values, onChange }: { kind: 'mistake' | 'strength'; values: string[]; onChange: (v: string[]) => void }) {
  const { t, lang } = usePrefs();
  const custom = useLiveQuery(() => db.tags.where('kind').equals(kind).toArray(), [kind], []);
  const [txt, setTxt] = useState('');
  const builtIn = (kind === 'mistake' ? MISTAKE_TAGS : STRENGTH_TAGS) as readonly string[];
  const opts = [...builtIn.map((k) => ({ value: k, label: kind === 'mistake' ? mistakeName(lang, k) : strengthName(lang, k) })), ...custom.map((c) => ({ value: c.name, label: c.name }))];
  for (const v of values) if (!opts.some((o) => o.value === v)) opts.push({ value: v, label: v });
  const addCustom = async () => {
    const n = txt.trim();
    if (!n) return;
    if (!custom.some((c) => c.name.toLowerCase() === n.toLowerCase())) await db.tags.put({ id: uid(), name: n, kind, createdAt: now(), updatedAt: now() });
    if (!values.includes(n)) onChange([...values, n]);
    setTxt('');
  };
  return (
    <div>
      <Chips size="sm" options={opts} values={values} onChangeMulti={onChange} />
      <div className="mt-2 flex gap-2">
        <Input value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} placeholder={kind === 'mistake' ? t('Add your own mistake tag', 'Dodaj własny błąd') : t('Add your own strength', 'Dodaj własną mocną stronę')} className="h-9 text-sm" />
        <Button size="sm" onClick={addCustom} disabled={!txt.trim()}><Plus className="h-3.5 w-3.5" />{t('Add', 'Dodaj')}</Button>
      </div>
    </div>
  );
}

/* ---------------- technique ratings ---------------- */
export function TechRatings({ tech, onChange, discipline }: { tech: Partial<Record<TechKey, number>>; onChange: (v: Partial<Record<TechKey, number>>) => void; discipline?: Discipline }) {
  const { t, lang } = usePrefs();
  const focus = (discipline && TECH_BY_DISC[discipline]) || TECH_KEYS.slice(0, 12);
  const [all, setAll] = useState(false);
  const keys = all ? [...TECH_KEYS] : (focus as TechKey[]);
  return (
    <div>
      <div className="grid gap-2 sm:grid-cols-2">
        {keys.map((k) => <Rating10 key={k} id={`tech-${k}`} label={label(lang, TECH[k])} value={tech[k]} onChange={(v) => { const n = { ...tech }; if (v == null) delete n[k]; else n[k] = v; onChange(n); }} />)}
      </div>
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => setAll(!all)}>{all ? t(`Show ${discipline || ''} focus only`, `Tylko najważniejsze dla ${discipline || ''}`) : t('Show all 22 categories', 'Pokaż wszystkie 22 kategorie')}</Button>
    </div>
  );
}

/* ---------------- reflection ---------------- */
export const REFLECTION: { k: keyof Journal; en: string; pl: string }[] = [
  { k: 'wentWell', en: 'What went well today?', pl: 'Co dziś poszło dobrze?' },
  { k: 'notWell', en: 'What did not go well?', pl: 'Co nie poszło dobrze?' },
  { k: 'coachSaid', en: 'What did my coach tell me?', pl: 'Co powiedział mi trener?' },
  { k: 'biggestMistake', en: 'What was my biggest technical mistake?', pl: 'Jaki był mój największy błąd techniczny?' },
  { k: 'improve', en: 'What should I improve?', pl: 'Co powinienem poprawić?' },
  { k: 'focusTomorrow', en: 'What should I focus on tomorrow?', pl: 'Na czym skupić się jutro?' },
  { k: 'bestRun', en: 'Which run was my best and why?', pl: 'Który przejazd był najlepszy i dlaczego?' },
  { k: 'learned', en: 'What did I learn today?', pl: 'Czego się dziś nauczyłem?' },
];
export function Reflection({ journal, onChange }: { journal: Journal; onChange: (j: Journal) => void }) {
  const { lang } = usePrefs();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {REFLECTION.map((q) => (
        <Field key={q.k} label={lang === 'pl' ? q.pl : q.en}>
          <Textarea rows={2} className="min-h-[64px]" value={journal[q.k] || ''} onChange={(e) => onChange({ ...journal, [q.k]: e.target.value })} />
        </Field>
      ))}
    </div>
  );
}

/* ---------------- voice notes ---------------- */
export function VoiceNotes({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const { t } = usePrefs();
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const chunks = useRef<Blob[]>([]);
  useEffect(() => { if (!rec) return; const i = setInterval(() => setSecs((s) => s + 1), 1000); return () => clearInterval(i); }, [rec]);
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported?.(m));
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunks.current, { type: r.mimeType || 'audio/webm' });
        const id = 'voice:' + uid();
        await db.blobs.put({ id, blob, kind: 'voice', createdAt: now() });
        onChange([...ids, id]);
        setRec(null);
      };
      r.start();
      setSecs(0);
      setRec(r);
    } catch { toast.error(t('The microphone is blocked or not available.', 'Mikrofon jest zablokowany lub niedostępny.')); }
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {rec ? <Button variant="danger" onClick={() => rec.stop()}><Square className="h-4 w-4" />{t('Stop', 'Stop')} <span className="num">{fmtDuration(secs)}</span><span className="rd-pulse h-2 w-2 rounded-full bg-bad" /></Button>
          : <Button onClick={start}><Mic className="h-4 w-4" />{t('Record a voice note', 'Nagraj notatkę głosową')}</Button>}
      </div>
      {ids.length ? <div className="mt-3 space-y-2">{ids.map((id) => <VoiceRow key={id} id={id} onDelete={() => onChange(ids.filter((x) => x !== id))} />)}</div> : null}
    </div>
  );
}
function VoiceRow({ id, onDelete }: { id: string; onDelete: () => void }) {
  const url = useBlobUrl(id);
  const { t } = usePrefs();
  return (
    <div className="flex items-center gap-2 rounded-xl bg-card-2 p-2">
      {url ? <audio controls src={url} className="h-9 flex-1" /> : <Spinner />}
      <Button size="icon-sm" variant="ghost" onClick={async () => { await db.blobs.delete(id); onDelete(); }} aria-label={t('Delete voice note', 'Usuń notatkę')}><Trash className="h-4 w-4" /></Button>
    </div>
  );
}

/* ---------------- video thumbnails ---------------- */
export function VideoThumb({ v, className, onClick, badge }: { v: Video; className?: string; onClick?: () => void; badge?: React.ReactNode }) {
  const url = useBlobUrl('thumb:' + v.id);
  const portrait = (v.height || 0) > (v.width || 1);
  return (
    <button type="button" onClick={onClick} className={cn('group relative block overflow-hidden rounded-xl bg-card-3 text-left', className)} aria-label={v.name}>
      {url ? <img src={url} alt="" className={cn('h-full w-full transition duration-300 group-hover:scale-[1.03]', portrait ? 'object-contain' : 'object-cover')} /> : <div className="flex h-full w-full items-center justify-center text-text-3"><VideoIcon className="h-6 w-6" /></div>}
      {v.duration ? <span className="num absolute bottom-1.5 right-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-white">{fmtDuration(v.duration)}</span> : null}
      {v.favorite ? <Star className="absolute left-1.5 top-1.5 h-4 w-4 fill-gold text-gold drop-shadow" /> : null}
      {badge ? <span className="absolute right-1.5 top-1.5">{badge}</span> : null}
    </button>
  );
}

/* ---------------- adding videos inside a form ---------------- */
/** Pick videos from the phone or computer (or from the library), check them and store them on this device. Calls onAdded with the new video ids in recording order. */
export function VideoAdder({ date, onAdded, existingIds = [], compact }: { date: string; onAdded: (ids: string[], items?: ImportItem[]) => void; existingIds?: string[]; compact?: boolean }) {
  const { t, locale } = usePrefs();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [items, setItems] = useState<ImportItem[] | null>(null);
  const [lib, setLib] = useState(false);
  const [drag, setDrag] = useState(false);
  const analyze = async (files: File[]) => {
    const vids = files.filter((f) => f.type.startsWith('video/') || /\.(mov|mp4|m4v|hevc|3gp)$/i.test(f.name));
    if (!vids.length) { toast.error(t('Those are not video files.', 'To nie są pliki wideo.')); return; }
    setBusy({ done: 0, total: vids.length });
    const res = await analyzeFiles(vids, (d, n) => setBusy({ done: d, total: n }));
    setBusy(null);
    setItems(res);
  };
  const confirm = async (keep: ImportItem[]) => {
    setBusy({ done: 0, total: keep.length });
    const ids: string[] = [];
    try {
      for (const [i, it] of keep.entries()) { const v = await storeVideo(it, {}); ids.push(v.id); setBusy({ done: i + 1, total: keep.length }); }
    } catch (e) {
      toast.error(t('Could not save the video on this device (storage full?): ', 'Nie udało się zapisać filmu (brak miejsca?): ') + String((e as Error).message || e));
    }
    setBusy(null);
    setItems(null);
    if (ids.length) onAdded(ids, keep);
  };
  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); analyze([...e.dataTransfer.files]); }}
        className={cn('flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 text-center transition', compact ? 'py-4' : 'py-8', drag ? 'border-accent bg-accent-soft' : 'border-line-strong')}
      >
        {busy ? (
          <div className="flex items-center gap-3 text-sm text-text-2"><Spinner />{t(`Reading videos… ${busy.done}/${busy.total}`, `Wczytuję filmy… ${busy.done}/${busy.total}`)}</div>
        ) : (
          <>
            {!compact ? <Upload className="h-7 w-7 text-accent" aria-hidden /> : null}
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => input.current?.click()}><VideoIcon className="h-4 w-4" />{t('Choose videos', 'Wybierz filmy')}</Button>
              <Button onClick={() => setLib(true)}><Images className="h-4 w-4" />{t('From my library', 'Z biblioteki')}</Button>
            </div>
            {!compact ? <p className="max-w-md text-[12.5px] text-text-3">{t('Select several at once from your photo library or computer, or drop them here. Nothing is uploaded to the internet: videos stay on this device unless you turn on cloud backup.', 'Zaznacz kilka naraz z galerii lub komputera albo upuść je tutaj. Nic nie jest wysyłane do internetu: filmy zostają na urządzeniu, chyba że włączysz kopię w chmurze.')}</p> : null}
          </>
        )}
        <input ref={input} type="file" accept="video/*,.mov,.mp4,.m4v" multiple hidden onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) analyze(f); }} />
      </div>
      <Sheet open={!!items} onOpenChange={(o) => { if (!o) setItems(null); }} size="lg" title={t(`${items?.length || 0} videos`, `Filmy: ${items?.length || 0}`)} description={t('Sorted by recording time. Each video becomes one run.', 'Posortowane wg czasu nagrania. Każdy film to jeden przejazd.')}
        footer={<>
          <Button onClick={() => setItems(null)}>{t('Cancel', 'Anuluj')}</Button>
          <Button variant="primary" onClick={() => items && confirm(items.filter((i) => !i.duplicateOf))} disabled={!items?.some((i) => !i.duplicateOf)}>{t('Add videos', 'Dodaj filmy')}</Button>
        </>}>
        <div className="space-y-2">
          {items?.map((it, i) => (
            <div key={it.key} className={cn('flex items-center gap-3 rounded-xl border p-2', it.duplicateOf ? 'border-gold/40 bg-gold-soft' : 'border-line bg-card-2')}>
              <span className="num w-6 text-center text-sm font-bold text-text-3">{i + 1}</span>
              <ThumbFromBlob blob={it.probe.thumb} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{it.file.name}</div>
                <div className="text-[12px] text-text-3">
                  {new Date(it.recordedAt).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  {it.probe.duration || it.meta.duration ? ` · ${fmtDuration(it.meta.duration ?? it.probe.duration)}` : ''}
                  {it.meta.gps ? ' · GPS' : ''}
                  {it.dateSource === 'file' ? ` · ${t('date from file (may be wrong)', 'data z pliku (może być błędna)')}` : ''}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {it.duplicateOf ? <Badge tone="gold">{t('Already in your library: skipped', 'Już w bibliotece: pominięty')}</Badge> : null}
                  {it.date !== date ? <Badge tone="gray">{t(`Recorded ${it.date}`, `Nagrany ${it.date}`)}</Badge> : null}
                  {!it.probe.playable ? <Badge tone="red">{t('This browser cannot play this format', 'Ta przeglądarka nie odtworzy tego formatu')}</Badge> : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Sheet>
      <LibraryPicker open={lib} onOpenChange={setLib} date={date} exclude={existingIds} onPick={(ids) => { setLib(false); onAdded(ids); }} />
    </div>
  );
}
export function ThumbFromBlob({ blob }: { blob?: Blob }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => { if (!blob) return; const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [blob]);
  return <span className="h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-card-3">{url ? <img src={url} alt="" className="h-full w-full object-cover" /> : null}</span>;
}
function LibraryPicker({ open, onOpenChange, date, exclude, onPick }: { open: boolean; onOpenChange: (v: boolean) => void; date: string; exclude: string[]; onPick: (ids: string[]) => void }) {
  const { t, locale } = usePrefs();
  const [sel, setSel] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const vids = useLiveQuery(() => db.videos.orderBy('recordedAt').reverse().toArray(), [], []);
  const list = vids.filter((v) => !exclude.includes(v.id) && (all || !v.sessionId || v.recordedLocal?.slice(0, 10) === date));
  useEffect(() => { if (open) setSel([]); }, [open]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} size="lg" title={t('Choose from your library', 'Wybierz z biblioteki')}
      footer={<Button variant="primary" disabled={!sel.length} onClick={() => onPick(sel)}>{t(`Add ${sel.length}`, `Dodaj ${sel.length}`)}</Button>}>
      <label className="mb-3 flex items-center gap-2 text-sm text-text-2"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="h-4 w-4" />{t('Show all videos (not only unassigned or from this day)', 'Pokaż wszystkie filmy')}</label>
      {list.length ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {list.map((v) => {
            const on = sel.includes(v.id);
            return (
              <div key={v.id} className={cn('rounded-xl border p-1.5', on ? 'border-accent bg-accent-soft' : 'border-line')}>
                <VideoThumb v={v} className="aspect-video w-full" onClick={() => setSel(on ? sel.filter((x) => x !== v.id) : [...sel, v.id])} badge={on ? <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-accent-ink"><Check className="h-4 w-4" /></span> : null} />
                <div className="mt-1 truncate px-1 text-[12px] text-text-2">{v.recordedAt ? new Date(v.recordedAt).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : v.name}</div>
              </div>
            );
          })}
        </div>
      ) : <p className="text-sm text-text-2">{t('No matching videos in your library.', 'Brak pasujących filmów w bibliotece.')}</p>}
    </Sheet>
  );
}

/* ---------------- runs ---------------- */
export function statusTone(s: RunStatus): 'green' | 'red' | 'gray' | 'gold' {
  return s === 'finished' ? 'green' : s === 'dnf' || s === 'dsq' ? 'red' : s === 'dns' ? 'gray' : 'gold';
}
export function RunEditor({ run, onChange, onDelete, onMove, equipment, competition, index, total, fastest }: {
  run: Run; onChange: (r: Run) => void; onDelete: () => void; onMove: (dir: -1 | 1) => void; equipment: Equipment[]; competition?: boolean; index: number; total: number; fastest?: number;
}) {
  const { t, lang, locale } = usePrefs();
  const vids = useLiveQuery(async (): Promise<(Video | undefined)[]> => (run.videoIds.length ? db.videos.bulkGet(run.videoIds) : []), [run.videoIds.join(',')], [] as (Video | undefined)[]);
  const [open, setOpen] = useState(false);
  const set = (p: Partial<Run>) => onChange({ ...run, ...p });
  const statuses = competition ? RACE_STATUSES : RUN_STATUSES;
  return (
    <div className="rounded-2xl border border-line bg-card-2 p-3">
      <div className="flex items-center gap-3">
        <span className="num flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-card text-[15px] font-bold">{run.n}</span>
        {vids.filter(Boolean).slice(0, 2).map((v) => <VideoThumb key={v!.id} v={v!} className="h-12 w-20 shrink-0" />)}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[15px] font-semibold">{competition ? t(`Run ${run.n}`, `Przejazd ${run.n}`) : run.label || t(`Run ${run.n}`, `Przejazd ${run.n}`)}</span>
            <Badge tone={statusTone(run.status)}>{label(lang, RUN_STATUS[run.status])}</Badge>
            {fastest != null && run.time != null && run.time === fastest && run.status === 'finished' ? <Badge tone="blue">{t('Fastest', 'Najszybszy')}</Badge> : null}
          </div>
          <div className="num text-[12.5px] text-text-3">{run.time != null ? fmtTime(run.time) : t('no time', 'bez czasu')}{fastest != null && run.time != null && run.time > fastest ? ` (+${(run.time - fastest).toFixed(2)})` : ''}{run.recordedAt ? ` · ${fmtTimeOfDay(run.recordedAt, locale)}` : ''}{run.athleteRating ? ` · ${run.athleteRating}/10` : ''}</div>
        </div>
        <div className="flex shrink-0 items-center">
          <Button size="icon-sm" variant="ghost" disabled={index === 0} onClick={() => onMove(-1)} aria-label={t('Move up', 'W górę')}><ArrowUp className="h-4 w-4" /></Button>
          <Button size="icon-sm" variant="ghost" disabled={index === total - 1} onClick={() => onMove(1)} aria-label={t('Move down', 'W dół')}><ArrowDown className="h-4 w-4" /></Button>
          <Button size="sm" onClick={() => setOpen(!open)}>{open ? t('Done', 'Gotowe') : t('Edit', 'Edytuj')}</Button>
        </div>
      </div>
      {open ? (
        <div className="mt-3 space-y-3 border-t border-line pt-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t('Run time', 'Czas przejazdu')} hint={t('Official or your own timing, not the video length.', 'Oficjalny lub własny pomiar, nie długość filmu.')}><TimeInput value={run.time} onChange={(v) => set({ time: v })} /></Field>
            {competition ? <>
              <Field label={t('Position after this run', 'Miejsce po przejeździe')}><NumInput value={run.pos} onChange={(v) => set({ pos: v })} min={1} /></Field>
              <Field label={t('Behind the leader', 'Strata do lidera')}><TimeInput value={run.behind} onChange={(v) => set({ behind: v })} placeholder="0.84" /></Field>
              {run.n > 1 ? <Field label={t('Starting position', 'Pozycja startowa')}><NumInput value={run.startPos} onChange={(v) => set({ startPos: v })} min={1} /></Field> : null}
            </> : <Field label={t('Gates in this run', 'Bramki w przejeździe')} hint={t('Leave empty to use the course gates.', 'Puste = bramki z trasy.')}><NumInput value={run.gates} onChange={(v) => set({ gates: v })} min={0} /></Field>}
            {!competition ? <Field label={t('Name', 'Nazwa')} optional><Input value={run.label || ''} onChange={(e) => set({ label: e.target.value })} placeholder={t(`Run ${run.n}`, `Przejazd ${run.n}`)} /></Field> : null}
          </div>
          <Field label={t('Status', 'Status')}><Chips size="sm" clearable={false} options={statuses.map((s) => ({ value: s, label: label(lang, RUN_STATUS[s]) }))} value={run.status} onChange={(v) => v && set({ status: v })} /></Field>
          <Field label={t('Intermediate times', 'Międzyczasy')}><SplitsInput values={run.splits} onChange={(v) => set({ splits: v })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Rating10 id={`ar-${run.id}`} label={t('My rating', 'Moja ocena')} value={run.athleteRating} onChange={(v) => set({ athleteRating: v })} />
            <Rating10 id={`cr-${run.id}`} label={t('Coach rating', 'Ocena trenera')} value={run.coachRating} onChange={(v) => set({ coachRating: v })} />
          </div>
          <Field label={t('Technical mistakes', 'Błędy techniczne')}><TagPicker kind="mistake" values={run.mistakes} onChange={(v) => set({ mistakes: v })} /></Field>
          {!competition ? <Field label={t('Technical strengths', 'Mocne strony')}><TagPicker kind="strength" values={run.strengths} onChange={(v) => set({ strengths: v })} /></Field> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('My notes', 'Moje notatki')}><Textarea rows={2} value={run.notes || ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
            <Field label={t('Coach feedback', 'Uwagi trenera')}><Textarea rows={2} value={run.coachFeedback || ''} onChange={(e) => set({ coachFeedback: e.target.value })} /></Field>
          </div>
          {equipment.length ? (
            <Field label={t('Equipment used in this run', 'Sprzęt w tym przejeździe')}>
              <Chips size="sm" options={equipment.map((e) => ({ value: e.id, label: `${e.brand} ${e.model}`.trim() }))} values={run.equipmentIds} onChangeMulti={(v) => set({ equipmentIds: v })} />
            </Field>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={run.favorite ? 'gold' : 'secondary'} onClick={() => set({ favorite: !run.favorite })}><Star className="h-3.5 w-3.5" />{run.favorite ? t('Favorite', 'Ulubiony') : t('Mark favorite', 'Ulubiony')}</Button>
            <Button size="sm" variant="danger" onClick={onDelete}><Trash className="h-3.5 w-3.5" />{t('Delete run', 'Usuń przejazd')}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function useKnownValues() {
  return useLiveQuery(async () => {
    const s = await db.sessions.toArray();
    const uniq = (xs: (string | undefined)[]) => [...new Set(xs.map((x) => x?.trim()).filter(Boolean))] as string[];
    return { coaches: uniq(s.map((x) => x.coach)), groups: uniq(s.map((x) => x.group)), objectives: uniq(s.map((x) => x.objective)).slice(0, 20) };
  }, [], { coaches: [], groups: [], objectives: [] });
}
