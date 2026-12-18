'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  ArrowLeft, ArrowRight, BedDouble, Bookmark, Check, Dumbbell, Flag, Medal, MountainSnow, Plus, Ruler, Save, Search, Timer, Trash, Trophy, Layers,
} from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { db, getKv, now, save, setKv, uid } from '@/lib/db';
import { COMP_CAT, DISC, RUN_STATUS, SESSION_TYPE, label } from '@/lib/labels';
import {
  COMP_CATEGORIES, RACE_DISCIPLINES, SESSION_TYPES, type CompCategory, type CompetitionData, type Discipline, type Place, type Run, type Session,
} from '@/lib/types';
import { addDays, asset, BASE, cn, fmtGap, fmtLongDate, fmtTime, minutesBetween, today, flag } from '@/lib/util';
import { blankSession, sameMoment, type ImportItem } from '@/lib/video';
import { snap, savePlaceFromHit } from '@/lib/places';
import { fisPoints as calcFis, mapFisCategory, mapFisDiscipline, minPenaltyFor, racePoints as calcRp, runsForFormat, FIS_F } from '@/lib/fis';
import { IOC_TO_ISO } from '@/lib/countries';
import { Badge, Button, Card, ChoiceCards, Chips, Field, Input, NumInput, Rating10, Segmented, Sheet, Spinner, Switch, Textarea, useConfirm } from './ui';
import { PlacePicker } from './place-picker';
import { WeatherCard } from './weather-card';
import {
  CourseFields, DiscTile, EquipmentPicker, Reflection, RunEditor, SnowQuestions, TagPicker, TechRatings, TimeInput, VideoAdder, VideoThumb, VoiceNotes, useKnownValues,
} from './fields';

type Kind = 'training' | 'competition';
interface FlowState { v: 1; kind?: Kind; step: number; session: Session; runs: Run[]; editing?: boolean; at: number; touched?: { rp?: boolean; fis?: boolean; total?: boolean } }

const TRAIN_STEPS = ['discipline', 'where', 'snow', 'course', 'equipment', 'videos', 'runs', 'notes', 'save'] as const;
const COMP_STEPS = ['category', 'discipline', 'info', 'snow', 'equipment', 'results', 'post', 'save'] as const;
type StepName = (typeof TRAIN_STEPS)[number] | (typeof COMP_STEPS)[number];
const TRAIN_DISC: Discipline[] = ['SL', 'GS', 'SG', 'DH', 'PAR', 'FREE', 'DRILLS'];

function stepTitle(s: StepName, t: (a: string, b: string) => string) {
  return {
    discipline: t('Discipline', 'Konkurencja'), where: t('Date & place', 'Data i miejsce'), snow: t('Snow & weather', 'Śnieg i pogoda'), course: t('Course', 'Trasa'),
    equipment: t('Equipment', 'Sprzęt'), videos: t('Videos', 'Filmy'), runs: t('Runs', 'Przejazdy'), notes: t('Notes & feedback', 'Notatki i uwagi'), save: t('Save', 'Zapis'),
    category: t('Category', 'Kategoria'), info: t('Competition', 'Zawody'), results: t('Results', 'Wyniki'), post: t('After the race', 'Po starcie'),
  }[s];
}

export function GateSkierIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <path d="M12 50V18" stroke="#e5484d" strokeWidth="3" strokeLinecap="round" />
      <path d="M12 18l10 4-10 4z" fill="#e5484d" />
      <path d="M52 50V18" stroke="#2f6fed" strokeWidth="3" strokeLinecap="round" />
      <path d="M52 18l-10 4 10 4z" fill="#2f6fed" />
      <circle cx="35" cy="21" r="4" fill="currentColor" />
      <path d="M33 26l-6 8 7 4-3 9M33 26l8 6-6 2M24 46l18 6" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M27 33l-7-5M41 32l7-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function derive(st: FlowState) {
  const s = st.session, c = s.comp;
  if (!c) return null;
  const runs = st.runs;
  const finishedAll = runs.length > 0 && runs.every((r) => r.status === 'finished' && r.time != null);
  const sum = finishedAll ? Math.round(runs.reduce((a, r) => a + (r.time || 0), 0) * 100) / 100 : undefined;
  const total = st.touched?.total ? c.total : sum ?? c.total;
  const bad = runs.find((r) => r.status !== 'finished');
  const status = bad ? bad.status : runs.length ? 'finished' : c.status || 'finished';
  const ok = status === 'finished';
  const behindWinner = ok && total != null && c.winnerTime != null ? Math.round((total - c.winnerTime) * 100) / 100 : undefined;
  const rp = !ok ? undefined : st.touched?.rp ? c.racePoints : calcRp(s.discipline, total, c.winnerTime);
  const fp = !ok ? undefined : st.touched?.fis ? c.fisPoints : calcFis(rp, c.penalty);
  const posChange = runs.length > 1 && runs[0].pos != null && c.finalPos != null ? runs[0].pos - c.finalPos : undefined;
  return { total, status, behindWinner, racePoints: rp, fisPoints: fp, posChange };
}

export function AddFlow() {
  const { t, lang, locale, theme } = usePrefs();
  const router = useRouter();
  const sp = useSearchParams();
  const confirm = useConfirm();
  const editId = sp.get('edit');
  const qDate = sp.get('date');
  const qKind = sp.get('kind') as Kind | null;
  const qStep = sp.get('step');
  const [st, setSt] = useState<FlowState | null>(null);
  const [resume, setResume] = useState<FlowState | null>(null);
  const [saving, setSaving] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplOn, setTplOn] = useState(false);
  const [groupAngles, setGroupAngles] = useState(true);
  const top = useRef<HTMLDivElement>(null);
  const known = useKnownValues();
  const templates = useLiveQuery(() => db.templates.orderBy('updatedAt').reverse().toArray(), [], []);
  const equipment = useLiveQuery(() => db.equipment.toArray(), [], []);

  const fresh = async (kind?: Kind, date?: string): Promise<FlowState> => {
    const d = date || today();
    if (!kind) return { v: 1, step: 0, session: blankSession(d), runs: [], at: now() };
    const last = await getKv<Partial<Session>>(`last:${kind}`, {});
    const keep = kind === 'training'
      ? { discipline: last.discipline || 'GS', sessionType: last.sessionType || 'gates', placeId: last.placeId, place: last.place, slope: last.slope, coach: last.coach, group: last.group, equipmentIds: last.equipmentIds || [] }
      : { discipline: last.discipline || 'GS', coach: last.coach, equipmentIds: last.equipmentIds || [] };
    const s = blankSession(d, { ...keep, kind });
    if (kind === 'competition') { s.sessionType = 'race'; s.comp = { category: last.comp?.category || 'FIS', post: {} }; }
    return { v: 1, kind, step: 0, session: s, runs: [], at: now() };
  };

  useEffect(() => {
    (async () => {
      if (editId) {
        const s = await db.sessions.get(editId);
        if (!s) { toast.error(t('That entry no longer exists.', 'Ten wpis już nie istnieje.')); router.replace('/add/'); return; }
        const runs = (await db.runs.where('sessionId').equals(editId).toArray()).sort((a, b) => a.n - b.n);
        const steps: readonly StepName[] = s.kind === 'competition' ? COMP_STEPS : TRAIN_STEPS;
        const i = qStep ? Math.max(0, steps.indexOf(qStep as StepName)) : 0;
        setSt({ v: 1, kind: s.kind, step: i, session: { ...s, journal: s.journal || {}, tech: s.tech || {}, mistakes: s.mistakes || [], strengths: s.strengths || [], voiceNoteIds: s.voiceNoteIds || [] }, runs, editing: true, at: now(), touched: { rp: true, fis: true, total: true } });
        return;
      }
      const d = await getKv<FlowState | null>('draft', null);
      if (d?.kind && !qKind) setResume(d);
      setSt(await fresh(qKind || undefined, qDate || undefined));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  // keep an unsaved draft safe (not while editing an existing entry)
  useEffect(() => {
    if (!st?.kind || st.editing) return;
    const timer = setTimeout(() => setKv('draft', { ...st, at: now() }), 400);
    return () => clearTimeout(timer);
  }, [st]);

  if (!st) return <div className="flex justify-center py-20"><Spinner /></div>;
  const s = st.session;
  const set = (p: Partial<Session>) => setSt((x) => (x ? { ...x, session: { ...x.session, ...p } } : x));
  const setComp = (p: Partial<CompetitionData>) => setSt((x) => (x && x.session.comp ? { ...x, session: { ...x.session, comp: { ...x.session.comp, ...p } } } : x));
  const setRuns = (runs: Run[]) => setSt((x) => (x ? { ...x, runs: runs.map((r, i) => ({ ...r, n: i + 1 })) } : x));
  const steps: readonly StepName[] = st.kind === 'competition' ? COMP_STEPS : TRAIN_STEPS;
  const step = steps[st.step] || steps[0];
  const go = (i: number) => { setSt((x) => (x ? { ...x, step: Math.max(0, Math.min(steps.length - 1, i)) } : x)); top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  const chooseKind = async (k: Kind) => {
    const f = await fresh(k, s.date !== today() ? s.date : qDate || undefined);
    setSt(f);
    if (resume) setResume(null);
  };

  const newRun = (extra?: Partial<Run>): Run => ({ id: uid(), sessionId: s.id, n: st.runs.length + 1, videoIds: [], splits: [], status: 'finished', mistakes: [], strengths: [], equipmentIds: [], createdAt: now(), updatedAt: now(), ...extra });

  const onVideos = (ids: string[], items?: ImportItem[]) => {
    const runs = [...st.runs];
    ids.forEach((id, i) => {
      const it = items?.[i];
      const at = it?.recordedAt;
      const prev = runs[runs.length - 1];
      if (groupAngles && it && prev?.recordedAt && sameMoment({ recordedAt: prev.recordedAt }, { recordedAt: at! })) { prev.videoIds = [...prev.videoIds, id]; return; }
      runs.push(newRun({ videoIds: [id], recordedAt: at }));
    });
    runs.sort((a, b) => (a.recordedAt ?? 9e15) - (b.recordedAt ?? 9e15));
    setRuns(runs);
    toast.success(t(`${ids.length} video(s) added.`, `Dodano filmy: ${ids.length}.`));
  };

  const doSave = async () => {
    if (!st.kind) return;
    setSaving(true);
    try {
      const d = derive(st);
      const out: Session = { ...s, kind: st.kind, updatedAt: now(), createdAt: s.createdAt || now() };
      if (st.kind === 'competition' && out.comp && d) out.comp = { ...out.comp, total: d.total, status: d.status, behindWinner: d.behindWinner, racePoints: d.racePoints, fisPoints: d.fisPoints, posChange: d.posChange, runsCount: st.runs.length || out.comp.runsCount };
      const minutes = minutesBetween(out.start, out.end);
      if (minutes && !out.course.durationMin) out.course = { ...out.course, durationMin: minutes };
      await db.transaction('rw', [db.sessions, db.runs, db.videos], async () => {
        await db.sessions.put(out);
        const existing = await db.runs.where('sessionId').equals(out.id).toArray();
        const keepIds = new Set(st.runs.map((r) => r.id));
        for (const r of existing) if (!keepIds.has(r.id)) await db.runs.delete(r.id);
        for (const [i, r] of st.runs.entries()) await db.runs.put({ ...r, sessionId: out.id, n: i + 1, updatedAt: now() });
        const used = new Set<string>();
        for (const r of st.runs) for (const vid of r.videoIds) {
          used.add(vid);
          const v = await db.videos.get(vid);
          if (v && (v.sessionId !== out.id || v.runId !== r.id)) await save(db.videos, { ...v, sessionId: out.id, runId: r.id });
        }
        const orphans = await db.videos.where('sessionId').equals(out.id).toArray();
        for (const v of orphans) if (!used.has(v.id) && v.runId) await save(db.videos, { ...v, runId: undefined });
      });
      await setKv(`last:${st.kind}`, { discipline: out.discipline, sessionType: out.sessionType, placeId: out.placeId, place: out.place, slope: out.slope, coach: out.coach, group: out.group, equipmentIds: out.equipmentIds, comp: out.comp ? { category: out.comp.category } : undefined });
      if (tplOn && tplName.trim()) {
        await db.templates.put({ id: uid(), name: tplName.trim(), data: { kind: out.kind, discipline: out.discipline, sessionType: out.sessionType, placeId: out.placeId, place: out.place, slope: out.slope, coach: out.coach, group: out.group, objective: out.objective, course: out.course, steepness: out.steepness, equipmentIds: out.equipmentIds }, createdAt: now(), updatedAt: now() });
      }
      if (!st.editing) await db.kv.delete('draft');
      toast.success(st.editing ? t('Changes saved.', 'Zapisano zmiany.') : st.kind === 'competition' ? t('Competition saved.', 'Zawody zapisane.') : t('Training saved.', 'Trening zapisany.'));
      router.push(`/day/?d=${out.date}#s-${out.id}`);
    } catch (e) {
      toast.error(t('Saving failed: ', 'Zapis nieudany: ') + String((e as Error).message || e));
    }
    setSaving(false);
  };

  const discard = async () => {
    const vids = st.runs.flatMap((r) => r.videoIds);
    const unassigned = vids.length ? (await db.videos.bulkGet(vids)).filter((v) => v && !v.sessionId) : [];
    const ok = await confirm({ title: t('Discard this entry?', 'Odrzucić ten wpis?'), body: unassigned.length ? t(`The ${unassigned.length} video(s) you added stay in your video library.`, `Dodane filmy (${unassigned.length}) zostaną w bibliotece.`) : undefined, confirm: t('Discard', 'Odrzuć'), danger: true });
    if (!ok) return;
    await db.kv.delete('draft');
    setSt(await fresh(undefined, s.date));
  };

  /* ------------ kind chooser ------------ */
  if (!st.kind) {
    return (
      <div ref={top}>
        <header className="mb-6">
          <h1 className="h-display text-[30px] sm:text-[36px]">{t('New entry', 'Nowy wpis')}</h1>
          <p className="mt-1 text-text-2">{t('What did you do?', 'Co dziś robiłeś?')} · {fmtLongDate(s.date, locale)}</p>
        </header>
        {resume ? (
          <Card className="mb-5 flex flex-wrap items-center justify-between gap-3 border-accent/40">
            <div><div className="font-semibold">{t('You have an unsaved entry', 'Masz niezapisany wpis')}</div><div className="text-sm text-text-2">{resume.kind === 'competition' ? t('Competition', 'Zawody') : t('Training', 'Trening')} · {fmtLongDate(resume.session.date, locale)}</div></div>
            <div className="flex gap-2">
              <Button onClick={async () => { await db.kv.delete('draft'); setResume(null); }}>{t('Discard', 'Odrzuć')}</Button>
              <Button variant="primary" onClick={() => { setSt(resume); setResume(null); }}>{t('Continue', 'Kontynuuj')}</Button>
            </div>
          </Card>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <motion.button type="button" whileTap={{ scale: 0.98 }} onClick={() => chooseKind('training')}
            className="group relative overflow-hidden rounded-[28px] border border-accent/30 bg-gradient-to-br from-[#0d2436] via-[#0b1a26] to-[#071019] p-6 text-left text-white shadow-[0_20px_60px_-20px_rgba(79,184,255,.45)]">
            <div className="absolute -right-10 -top-10 h-44 w-44 rounded-full bg-[#8fd3ff]/20 blur-2xl transition group-hover:bg-[#8fd3ff]/30" />
            <GateSkierIcon className="h-20 w-20 text-[#bfe6ff]" />
            <div className="mt-5 text-[26px] font-bold tracking-tight">{t('Training', 'Trening')}</div>
            <p className="mt-1.5 max-w-xs text-[15px] text-white/70">{t('Record a training session, upload runs and analyze your technique.', 'Zapisz trening, dodaj przejazdy i analizuj technikę.')}</p>
            <span className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#8fd3ff] px-4 py-2 text-sm font-semibold text-[#03131f]">{t('Start', 'Zacznij')}<ArrowRight className="h-4 w-4" /></span>
          </motion.button>
          <motion.button type="button" whileTap={{ scale: 0.98 }} onClick={() => chooseKind('competition')}
            className="group relative overflow-hidden rounded-[28px] border border-[#f0bd4f]/35 bg-gradient-to-br from-[#2e220a] via-[#1d1607] to-[#110d05] p-6 text-left text-white shadow-[0_20px_60px_-20px_rgba(240,189,79,.4)]">
            <div className="absolute -right-10 -top-10 h-44 w-44 rounded-full bg-[#f0bd4f]/20 blur-2xl transition group-hover:bg-[#f0bd4f]/30" />
            <Trophy className="h-20 w-20 text-[#f0bd4f]" strokeWidth={1.5} aria-hidden />
            <div className="mt-5 text-[26px] font-bold tracking-tight">{t('Competition', 'Zawody')}</div>
            <p className="mt-1.5 max-w-xs text-[15px] text-white/70">{t('Record a race, upload race videos and track competition results.', 'Zapisz start, dodaj filmy ze startu i śledź wyniki.')}</p>
            <span className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#f0bd4f] px-4 py-2 text-sm font-semibold text-[#1a1203]">{t('Start', 'Zacznij')}<ArrowRight className="h-4 w-4" /></span>
          </motion.button>
        </div>
        {templates.length ? (
          <div className="mt-8">
            <div className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-text-3">{t('Your templates', 'Twoje szablony')}</div>
            <div className="flex flex-wrap gap-2">
              {templates.map((tp) => (
                <span key={tp.id} className="inline-flex items-center gap-1 rounded-full border border-line bg-card-2 pl-1">
                  <button type="button" className="inline-flex h-9 items-center gap-2 rounded-full px-3 text-sm font-medium" onClick={async () => {
                    const f = await fresh((tp.data.kind as Kind) || 'training', qDate || undefined);
                    f.session = { ...f.session, ...tp.data, id: f.session.id, date: f.session.date, kind: (tp.data.kind as Kind) || 'training', course: { ...(tp.data.course || {}) } };
                    f.step = 1;
                    setSt(f);
                  }}>{tp.data.discipline ? <DiscTile d={tp.data.discipline} /> : null}{tp.name}</button>
                  <button type="button" aria-label={t('Delete template', 'Usuń szablon')} className="mr-1 rounded-full p-1.5 text-text-3 hover:text-bad" onClick={async () => { if (await confirm({ title: t(`Delete template “${tp.name}”?`, `Usunąć szablon „${tp.name}”?`), danger: true, confirm: t('Delete', 'Usuń') })) await db.templates.delete(tp.id); }}><Trash className="h-3.5 w-3.5" /></button>
                </span>
              ))}
            </div>
          </div>
        ) : null}
        <p className="mt-8 text-center text-[13px] text-text-3">{t('Tip: tap Training, pick a discipline and the snow, then Save. That takes under a minute; add the rest whenever you like.', 'Wskazówka: Trening → konkurencja → śnieg → Zapisz. To mniej niż minuta, resztę dodasz później.')}</p>
      </div>
    );
  }

  const d = derive(st);
  const isComp = st.kind === 'competition';
  const place = s.place;
  const weatherElev = s.course.startElev != null && s.course.finishElev != null ? (s.course.startElev + s.course.finishElev) / 2 : s.course.startElev ?? place?.elevation;

  let body: ReactNode = null;
  switch (step) {
    case 'category':
      body = (
        <StepBox title={t('Which competition category?', 'Jaka kategoria zawodów?')}>
          <ChoiceCards cols={3} options={COMP_CATEGORIES.map((c) => ({ value: c, label: label(lang, COMP_CAT[c]), icon: ['WC', 'OWG', 'WSC', 'WJC', 'EC'].includes(c) ? <Trophy className="text-gold" /> : <Medal className="text-gold" /> }))}
            value={s.comp?.category} onChange={(v) => v && setComp({ category: v as CompCategory })} />
        </StepBox>
      );
      break;
    case 'discipline':
      body = isComp ? (
        <StepBox title={t('Which discipline?', 'Która konkurencja?')}>
          <ChoiceCards cols={3} options={RACE_DISCIPLINES.map((x) => ({ value: x, label: label(lang, DISC[x].name), icon: <DiscTile d={x} /> }))} value={s.discipline} onChange={(v) => v && set({ discipline: v as Discipline })} />
        </StepBox>
      ) : (
        <StepBox title={t('What did you train?', 'Co trenowałeś?')}>
          <ChoiceCards cols={4} options={TRAIN_DISC.map((x) => ({ value: x, label: label(lang, DISC[x].name), icon: <DiscTile d={x} /> }))} value={s.discipline} onChange={(v) => v && set({ discipline: v as Discipline })} />
          <h3 className="mb-2.5 mt-7 text-[16px] font-semibold">{t('Session type', 'Rodzaj treningu')}</h3>
          <ChoiceCards cols={4} options={SESSION_TYPES.map((x) => ({ value: x, label: label(lang, SESSION_TYPE[x]), icon: { gates: <Flag />, free: <MountainSnow />, technical: <Ruler />, race: <Trophy />, official: <Timer />, physical: <Dumbbell />, recovery: <BedDouble /> }[x] }))}
            value={s.sessionType} onChange={(v) => v && set({ sessionType: v as Session['sessionType'] })} />
          {s.sessionType === 'race' ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gold-soft p-3.5 text-sm">
              <span>{t('Racing? Competition mode records your results and FIS points.', 'Start w zawodach? Tryb Zawody zapisze wyniki i punkty FIS.')}</span>
              <Button variant="gold" size="sm" onClick={() => setSt({ ...st, kind: 'competition', step: 0, session: { ...s, kind: 'competition', comp: s.comp || { category: 'FIS', post: {} } } })}>{t('Switch to Competition', 'Przełącz na Zawody')}</Button>
            </div>
          ) : null}
        </StepBox>
      );
      break;
    case 'where':
    case 'info':
      body = (
        <StepBox title={isComp ? t('Competition information', 'Informacje o zawodach') : t('When and where?', 'Kiedy i gdzie?')}>
          {isComp ? <FisCalendarPick date={s.date} onPick={async (r) => {
            const disc = mapFisDiscipline(r.disc) || s.discipline;
            const cc = IOC_TO_ISO[r.nat];
            let p: Place | undefined;
            try { p = await savePlaceFromHit({ key: `fis:${r.place}`, name: r.place, cc, kind: 'ski', source: 'builtin' }, lang); } catch { /* offline */ }
            set({ date: r.date, discipline: disc, placeId: p?.id, place: p ? snap(p) : s.place, comp: { ...(s.comp || { post: {}, category: 'FIS' }), category: mapFisCategory(r.cat), fisCat: r.cat, codex: r.codex, name: `${r.place} ${label(lang, DISC[disc].name)}${r.g ? (r.g === 'M' ? t(' men', ' mężczyźni') : t(' women', ' kobiety')) : ''}` } });
            toast.success(t('Filled in from the FIS calendar.', 'Uzupełniono z kalendarza FIS.'));
          }} /> : null}
          <div className="grid gap-3 sm:grid-cols-3">
            {isComp ? <Field label={t('Competition name', 'Nazwa zawodów')} className="sm:col-span-3"><Input value={s.comp?.name || ''} onChange={(e) => setComp({ name: e.target.value })} placeholder={t('e.g. FIS Slalom Men', 'np. FIS Slalom mężczyzn')} /></Field> : null}
            <Field label={t('Date', 'Data')}><Input type="date" value={s.date} onChange={(e) => e.target.value && set({ date: e.target.value })} /></Field>
            <Field label={t('Start time', 'Początek')} optional><Input type="time" value={s.start || ''} onChange={(e) => set({ start: e.target.value || undefined })} /></Field>
            {!isComp ? <Field label={t('End time', 'Koniec')} optional hint={minutesBetween(s.start, s.end) ? t(`${minutesBetween(s.start, s.end)} min`, `${minutesBetween(s.start, s.end)} min`) : undefined}><Input type="time" value={s.end || ''} onChange={(e) => set({ end: e.target.value || undefined })} /></Field> : null}
          </div>
          <Field label={t('Ski resort', 'Ośrodek')} className="mt-4"><PlacePicker value={s.place} onChange={(p) => set({ placeId: p?.id, place: p ? snap(p) : undefined, slope: p?.id === s.placeId ? s.slope : undefined })} /></Field>
          <SlopeField placeId={s.placeId} value={s.slope} onChange={(v) => set({ slope: v })} />
          {isComp ? (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label={t('FIS codex', 'Kodeks FIS')}><Input inputMode="numeric" value={s.comp?.codex || ''} onChange={(e) => setComp({ codex: e.target.value })} placeholder="0123" /></Field>
              <Field label={t('Bib number', 'Numer startowy')}><NumInput value={s.comp?.bib} onChange={(v) => setComp({ bib: v })} min={1} /></Field>
              <Field label={t('Starting position', 'Pozycja startowa')}><NumInput value={s.comp?.startPos} onChange={(v) => setComp({ startPos: v })} min={1} /></Field>
              <Field label={t('Number of competitors', 'Liczba zawodników')}><NumInput value={s.comp?.competitors} onChange={(v) => setComp({ competitors: v })} min={1} /></Field>
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Field label={t('Coach', 'Trener')}><Input list="dl-coaches" value={s.coach || ''} onChange={(e) => set({ coach: e.target.value })} /></Field>
              <Field label={t('Training group', 'Grupa treningowa')}><Input list="dl-groups" value={s.group || ''} onChange={(e) => set({ group: e.target.value })} /></Field>
              <Field label={t('Training objective', 'Cel treningu')}><Input list="dl-obj" value={s.objective || ''} onChange={(e) => set({ objective: e.target.value })} placeholder={t('e.g. Early edge in steep turns', 'np. Wczesna krawędź na stromym')} /></Field>
            </div>
          )}
          {isComp ? <Field label={t('Coach', 'Trener')} className="mt-3"><Input list="dl-coaches" value={s.coach || ''} onChange={(e) => set({ coach: e.target.value })} /></Field> : null}
          <datalist id="dl-coaches">{known.coaches.map((x) => <option key={x} value={x} />)}</datalist>
          <datalist id="dl-groups">{known.groups.map((x) => <option key={x} value={x} />)}</datalist>
          <datalist id="dl-obj">{known.objectives.map((x) => <option key={x} value={x} />)}</datalist>
        </StepBox>
      );
      break;
    case 'snow':
      body = (
        <StepBox title={t('Snow and weather', 'Śnieg i pogoda')}>
          <SnowQuestions s={s} set={set} />
          <h3 className="mb-2.5 mt-8 text-[16px] font-semibold">{t('Weather data', 'Dane pogodowe')}</h3>
          <WeatherCard weather={s.weather} onChange={(w) => set({ weather: w })} lat={place?.lat} lon={place?.lon} elevation={weatherElev} date={s.date} start={s.start} end={s.end} />
        </StepBox>
      );
      break;
    case 'course':
      body = <StepBox title={t('Course information', 'Informacje o trasie')}><CourseFields s={s} set={set} /></StepBox>;
      break;
    case 'equipment':
      body = <StepBox title={t('Which equipment did you use?', 'Jakiego sprzętu używałeś?')}><EquipmentPicker ids={s.equipmentIds} onChange={(v) => set({ equipmentIds: v })} discipline={s.discipline} /></StepBox>;
      break;
    case 'videos':
      body = (
        <StepBox title={t('Training videos', 'Filmy z treningu')} sub={t('Each video becomes a run, numbered by recording time.', 'Każdy film to przejazd, numerowany wg czasu nagrania.')}>
          <VideoAdder date={s.date} onAdded={onVideos} existingIds={st.runs.flatMap((r) => r.videoIds)} />
          <div className="mt-3"><Switch checked={groupAngles} onChange={setGroupAngles} label={t('Videos filmed at the same moment are camera angles of one run', 'Filmy z tej samej chwili to ujęcia jednego przejazdu')} desc={t('Within 25 seconds of each other.', 'Do 25 sekund różnicy.')} id="sw-angles" /></div>
          {st.runs.some((r) => r.videoIds.length) ? (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {st.runs.map((r, i) => r.videoIds.length ? (
                <div key={r.id} className="rounded-2xl border border-line bg-card-2 p-2">
                  <div className="mb-1.5 flex items-center justify-between px-1 text-[13px] font-semibold"><span>{t(`Run ${i + 1}`, `Przejazd ${i + 1}`)}</span>{r.videoIds.length > 1 ? <Badge tone="blue"><Layers className="h-3 w-3" />{r.videoIds.length}</Badge> : null}</div>
                  <RunVideos ids={r.videoIds} />
                  <div className="mt-1.5 flex gap-1">
                    {i > 0 ? <Button size="sm" variant="ghost" onClick={() => { const runs = [...st.runs]; runs[i - 1] = { ...runs[i - 1], videoIds: [...runs[i - 1].videoIds, ...r.videoIds] }; runs.splice(i, 1); setRuns(runs); }}>{t('Merge with previous', 'Połącz z poprzednim')}</Button> : null}
                    <Button size="sm" variant="ghost" onClick={() => { const runs = [...st.runs]; runs[i] = { ...r, videoIds: [] }; setRuns(runs.filter((x) => x.videoIds.length || x.time != null || x.notes)); }}>{t('Remove', 'Usuń')}</Button>
                  </div>
                </div>
              ) : null)}
            </div>
          ) : null}
        </StepBox>
      );
      break;
    case 'runs':
      body = (
        <StepBox title={t('Runs', 'Przejazdy')} sub={t('Times are your official or own timing, never the video length.', 'Czasy to oficjalny lub własny pomiar, nie długość filmu.')}>
          <RunsList st={st} setRuns={setRuns} equipment={equipment.filter((e) => s.equipmentIds.includes(e.id))} />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => setRuns([...st.runs, newRun()])}><Plus className="h-4 w-4" />{t('Add run', 'Dodaj przejazd')}</Button>
            {s.course.runsPlanned && s.course.runsPlanned > st.runs.length ? <Button onClick={() => setRuns([...st.runs, ...Array.from({ length: s.course.runsPlanned! - st.runs.length }, () => newRun())])}>{t(`Add ${s.course.runsPlanned - st.runs.length} runs`, `Dodaj ${s.course.runsPlanned - st.runs.length} przejazdy`)}</Button> : null}
          </div>
        </StepBox>
      );
      break;
    case 'notes':
      body = (
        <StepBox title={t('Notes and feedback', 'Notatki i uwagi')}>
          <Rating10 id="overall" label={t('How was this training overall?', 'Jak oceniasz cały trening?')} value={s.rating} onChange={(v) => set({ rating: v })} low={t('Bad', 'Słabo')} high={t('Excellent', 'Świetnie')} />
          <Sub title={t('Reflection', 'Refleksja')}><Reflection journal={s.journal} onChange={(j) => set({ journal: j })} /></Sub>
          <Sub title={t('What did your coach say?', 'Co powiedział trener?')}><Textarea value={s.coachFeedback || ''} onChange={(e) => set({ coachFeedback: e.target.value })} placeholder={t('Coach feedback for the whole session', 'Uwagi trenera do całego treningu')} /></Sub>
          <Sub title={t('Technical ratings (1–10)', 'Oceny techniczne (1–10)')}><TechRatings tech={s.tech} onChange={(v) => set({ tech: v })} discipline={s.discipline} /></Sub>
          <Sub title={t('Technical mistakes', 'Błędy techniczne')}><TagPicker kind="mistake" values={s.mistakes} onChange={(v) => set({ mistakes: v })} /></Sub>
          <Sub title={t('Technical strengths', 'Mocne strony')}><TagPicker kind="strength" values={s.strengths} onChange={(v) => set({ strengths: v })} /></Sub>
          <Sub title={t('Goals for the next session', 'Cele na następny trening')}><Textarea value={s.goalsNext || ''} onChange={(e) => set({ goalsNext: e.target.value })} /></Sub>
          <Sub title={t('Voice notes', 'Notatki głosowe')}><VoiceNotes ids={s.voiceNoteIds} onChange={(v) => set({ voiceNoteIds: v })} /></Sub>
        </StepBox>
      );
      break;
    case 'results':
      body = (
        <StepBox title={t('Race results', 'Wyniki')}>
          <Field label={t('Runs in this race', 'Liczba przejazdów')}>
            <Segmented options={[1, 2, 3].map((n) => ({ value: String(n), label: String(n) }))} value={String(Math.max(1, st.runs.length || runsForFormat(s.discipline)))}
              onChange={(v) => { const n = Number(v); const runs = [...st.runs]; while (runs.length < n) runs.push(newRun()); setRuns(runs.slice(0, n)); }} />
          </Field>
          {!st.runs.length ? <Button className="mt-3" variant="primary" onClick={() => setRuns(Array.from({ length: runsForFormat(s.discipline) }, () => newRun()))}><Plus className="h-4 w-4" />{t(`Enter ${runsForFormat(s.discipline)} run(s)`, `Wpisz przejazdy (${runsForFormat(s.discipline)})`)}</Button> : null}
          <div className="mt-4 space-y-3">
            {st.runs.map((r, i) => (
              <div key={r.id} className="space-y-2">
                <RunEditor run={r} index={i} total={st.runs.length} competition equipment={equipment.filter((e) => s.equipmentIds.includes(e.id))}
                  onChange={(nr) => setRuns(st.runs.map((x) => (x.id === r.id ? nr : x)))} onDelete={() => setRuns(st.runs.filter((x) => x.id !== r.id))}
                  onMove={(dir) => { const runs = [...st.runs]; const j = i + dir; [runs[i], runs[j]] = [runs[j], runs[i]]; setRuns(runs); }} />
                <VideoAdder compact date={s.date} existingIds={r.videoIds} onAdded={(ids) => setRuns(st.runs.map((x) => (x.id === r.id ? { ...x, videoIds: [...x.videoIds, ...ids] } : x)))} />
              </div>
            ))}
          </div>
          <Card className="mt-5 border-gold/30">
            <div className="mb-3 flex items-center gap-2 text-[15px] font-semibold"><Trophy className="h-4 w-4 text-gold" />{t('Final result', 'Wynik końcowy')}</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label={t('Total time', 'Czas łączny')} hint={st.touched?.total ? undefined : t('Sum of your runs', 'Suma przejazdów')}><TimeInput value={d?.total} onChange={(v) => { setSt({ ...st, touched: { ...st.touched, total: true }, session: { ...s, comp: { ...s.comp!, total: v } } }); }} /></Field>
              <Field label={t('Final position', 'Miejsce końcowe')}><NumInput value={s.comp?.finalPos} onChange={(v) => setComp({ finalPos: v })} min={1} /></Field>
              <Field label={t("Winner's time", 'Czas zwycięzcy')}><TimeInput value={s.comp?.winnerTime} onChange={(v) => setComp({ winnerTime: v })} /></Field>
              <Field label={t('Behind the winner', 'Strata do zwycięzcy')}><div className="num flex h-11 items-center rounded-xl bg-card-2 px-3.5 text-[15px] font-semibold">{d?.behindWinner != null ? fmtGap(d.behindWinner) : '–'}</div></Field>
              <Field label={t('Race points', 'Punkty za bieg')} hint={FIS_F[s.discipline] ? `F = ${FIS_F[s.discipline]}` : t('No formula for this discipline', 'Brak wzoru dla tej konkurencji')}><NumInput value={d?.racePoints} onChange={(v) => setSt({ ...st, touched: { ...st.touched, rp: true }, session: { ...s, comp: { ...s.comp!, racePoints: v } } })} /></Field>
              <Field label={t('Race penalty', 'Dodatek (penalty)')} hint={minPenaltyFor(s.comp!.category, s.comp?.fisCat) != null ? t(`Minimum for this category: ${minPenaltyFor(s.comp!.category, s.comp?.fisCat)}`, `Minimum w tej kategorii: ${minPenaltyFor(s.comp!.category, s.comp?.fisCat)}`) : t('From the official results', 'Z oficjalnych wyników')}>
                <NumInput value={s.comp?.penalty} onChange={(v) => setComp({ penalty: v })} />
              </Field>
              <Field label={t('FIS points', 'Punkty FIS')} hint={t('Race points + penalty', 'Punkty za bieg + dodatek')}><NumInput value={d?.fisPoints} onChange={(v) => setSt({ ...st, touched: { ...st.touched, fis: true }, session: { ...s, comp: { ...s.comp!, fisPoints: v } } })} /></Field>
              <Field label={t('My FIS points before', 'Moje punkty FIS przed')}><NumInput value={s.comp?.pointsBefore} onChange={(v) => setComp({ pointsBefore: v })} /></Field>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge tone={d?.status === 'finished' ? 'green' : 'red'}>{label(lang, RUN_STATUS[d?.status || 'finished'])}</Badge>
              {d?.posChange != null ? <Badge tone={d.posChange >= 0 ? 'green' : 'red'}>{d.posChange >= 0 ? t(`Gained ${d.posChange} places`, `Awans o ${d.posChange}`) : t(`Lost ${-d.posChange} places`, `Spadek o ${-d.posChange}`)}</Badge> : null}
              <PbBadge discipline={s.discipline} fis={d?.fisPoints} exclude={s.id} />
              {minPenaltyFor(s.comp!.category, s.comp?.fisCat) != null && s.comp?.penalty == null ? <Button size="sm" onClick={() => setComp({ penalty: minPenaltyFor(s.comp!.category, s.comp?.fisCat) })}>{t('Use the category minimum', 'Użyj minimum kategorii')}</Button> : null}
            </div>
            <p className="mt-3 text-[12px] text-text-3">{t('Calculated from your times with the FIS formula. The official result list is what counts; enter its penalty and points if they differ.', 'Wyliczone z czasów wzorem FIS. Liczy się oficjalna lista wyników; wpisz jej dodatek i punkty, jeśli się różnią.')}</p>
          </Card>
        </StepBox>
      );
      break;
    case 'post': {
      const pr = s.comp?.post || {};
      const setPost = (p: Partial<typeof pr>) => setComp({ post: { ...pr, ...p } });
      body = (
        <StepBox title={t('After the race', 'Po starcie')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Rating10 id="sat" label={t('How satisfied are you with your performance?', 'Jak bardzo jesteś zadowolony ze startu?')} value={pr.satisfaction} onChange={(v) => setPost({ satisfaction: v })} />
            <Rating10 id="nerv" label={t('How nervous were you before the start?', 'Jak bardzo się denerwowałeś przed startem?')} value={pr.nervous} onChange={(v) => setPost({ nervous: v })} low={t('Calm', 'Spokój')} high={t('Very nervous', 'Bardzo')} />
          </div>
          <Field label={t('Did you follow your race plan?', 'Czy trzymałeś się planu?')} className="mt-4"><Chips options={[{ value: 'yes', label: t('Yes', 'Tak') }, { value: 'partly', label: t('Partly', 'Częściowo') }, { value: 'no', label: t('No', 'Nie') }]} value={pr.followedPlan} onChange={(v) => setPost({ followedPlan: v as 'yes' | 'partly' | 'no' | undefined })} /></Field>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label={t('What went well?', 'Co poszło dobrze?')}><Textarea value={pr.wentWell || ''} onChange={(e) => setPost({ wentWell: e.target.value })} /></Field>
            <Field label={t('Where did you lose time?', 'Gdzie straciłeś czas?')}><Textarea value={pr.lostTime || ''} onChange={(e) => setPost({ lostTime: e.target.value })} /></Field>
            <Field label={t('What should you improve?', 'Co poprawić?')}><Textarea value={pr.improve || ''} onChange={(e) => setPost({ improve: e.target.value })} /></Field>
            <Field label={t('What did your coach say?', 'Co powiedział trener?')}><Textarea value={pr.coachSaid || ''} onChange={(e) => setPost({ coachSaid: e.target.value })} /></Field>
          </div>
          <Sub title={t('Technical mistakes in this race', 'Błędy techniczne w tym starcie')}><TagPicker kind="mistake" values={s.mistakes} onChange={(v) => set({ mistakes: v })} /></Sub>
          <Sub title={t('Voice notes', 'Notatki głosowe')}><VoiceNotes ids={s.voiceNoteIds} onChange={(v) => set({ voiceNoteIds: v })} /></Sub>
        </StepBox>
      );
      break;
    }
    case 'save':
      body = (
        <StepBox title={st.editing ? t('Save changes', 'Zapisz zmiany') : t('Ready to save', 'Gotowe do zapisu')}>
          <Card className={cn('border', isComp ? 'border-gold/30' : 'border-accent/30')}>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={isComp ? 'gold' : 'blue'}>{isComp ? t('Competition', 'Zawody') : t('Training', 'Trening')}</Badge>
              <DiscTile d={s.discipline} />
              <span className="text-[17px] font-semibold">{isComp ? s.comp?.name || label(lang, DISC[s.discipline].name) : label(lang, DISC[s.discipline].name)}</span>
            </div>
            <div className="mt-2 text-sm text-text-2">{fmtLongDate(s.date, locale)}{s.place ? ` · ${flag(s.place.cc)} ${s.place.name}` : ''}{s.slope ? ` · ${s.slope}` : ''}</div>
            <div className="mt-3 flex flex-wrap gap-2 text-[13px]">
              <Badge>{t(`${st.runs.length} runs`, `Przejazdy: ${st.runs.length}`)}</Badge>
              <Badge>{t(`${st.runs.reduce((a, r) => a + r.videoIds.length, 0)} videos`, `Filmy: ${st.runs.reduce((a, r) => a + r.videoIds.length, 0)}`)}</Badge>
              {s.snow.start.length ? <Badge>{t('Snow noted', 'Śnieg zapisany')}</Badge> : null}
              {s.weather ? <Badge tone="blue">{t('Weather', 'Pogoda')}</Badge> : null}
              {isComp && d?.fisPoints != null ? <Badge tone="gold">{d.fisPoints.toFixed(2)} {t('FIS points', 'pkt FIS')}</Badge> : null}
              {isComp && d?.total != null ? <Badge>{fmtTime(d.total)}</Badge> : null}
            </div>
          </Card>
          {!isComp ? (
            <div className="mt-4 rounded-2xl bg-card-2 p-3.5">
              <Switch checked={tplOn} onChange={setTplOn} label={t('Save these settings as a template', 'Zapisz ustawienia jako szablon')} desc={t('Discipline, place, slope, coach, course and equipment, for next time.', 'Konkurencja, miejsce, trasa, trener, ustawienia trasy i sprzęt.')} id="sw-tpl" />
              {tplOn ? <Input className="mt-2" value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder={t('Template name, e.g. Pitztal GS morning', 'Nazwa, np. Pitztal GS rano')} /> : null}
            </div>
          ) : null}
        </StepBox>
      );
      break;
  }

  return (
    <div ref={top} className="scroll-mt-24">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge tone={isComp ? 'gold' : 'blue'} className="h-7 px-3 text-[12.5px]">{isComp ? <Trophy className="h-3.5 w-3.5" /> : <Flag className="h-3.5 w-3.5" />}{isComp ? t('Competition', 'Zawody') : t('Training', 'Trening')}</Badge>
          <span className="text-sm text-text-2">{st.editing ? t('Editing', 'Edycja') : fmtLongDate(s.date, locale)}</span>
        </div>
        <div className="flex gap-2">
          {!st.editing ? <Button size="sm" variant="ghost" onClick={discard}><Trash className="h-4 w-4" />{t('Discard', 'Odrzuć')}</Button> : <Button size="sm" variant="ghost" onClick={() => router.back()}>{t('Cancel', 'Anuluj')}</Button>}
          <Button size="sm" variant={isComp ? 'gold' : 'primary'} onClick={doSave} loading={saving}><Save className="h-4 w-4" />{t('Save', 'Zapisz')}</Button>
        </div>
      </div>
      <nav className="no-scrollbar -mx-1 mb-5 flex gap-1 overflow-x-auto px-1" aria-label={t('Steps', 'Kroki')}>
        {steps.map((x, i) => (
          <button key={x} type="button" onClick={() => go(i)} aria-current={i === st.step ? 'step' : undefined}
            className={cn('flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition', i === st.step ? (isComp ? 'bg-gold text-black' : 'bg-accent text-accent-ink') : i < st.step ? 'bg-card-2 text-text' : 'bg-card-2 text-text-3')}>
            <span className="num">{i < st.step ? <Check className="h-3.5 w-3.5" /> : i + 1}</span>{stepTitle(x, t)}
          </button>
        ))}
      </nav>
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.18 }}>{body}</motion.div>
      </AnimatePresence>
      <div className="sticky bottom-[88px] z-20 mt-6 md:bottom-4">
        <div className="glass flex items-center justify-between gap-2 rounded-full border border-line p-1.5 shadow-lg">
          <Button variant="ghost" onClick={() => (st.step === 0 ? setSt({ ...st, kind: undefined }) : go(st.step - 1))}><ArrowLeft className="h-4 w-4" />{st.step === 0 ? t('Type', 'Rodzaj') : t('Back', 'Wstecz')}</Button>
          <span className="num text-[12.5px] text-text-3">{st.step + 1} / {steps.length}</span>
          {st.step < steps.length - 1
            ? <Button variant={isComp ? 'gold' : 'primary'} onClick={() => go(st.step + 1)}>{t('Next', 'Dalej')}<ArrowRight className="h-4 w-4" /></Button>
            : <Button variant={isComp ? 'gold' : 'primary'} onClick={doSave} loading={saving}><Save className="h-4 w-4" />{st.editing ? t('Save changes', 'Zapisz zmiany') : t('Save', 'Zapisz')}</Button>}
        </div>
      </div>
      {theme ? null : null}
    </div>
  );
}

function StepBox({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="h-display text-[24px] sm:text-[28px]">{title}</h2>
      {sub ? <p className="mt-1 text-[14px] text-text-2">{sub}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}
function Sub({ title, children }: { title: string; children: ReactNode }) {
  return <div className="mt-6"><h3 className="mb-2.5 text-[15px] font-semibold">{title}</h3>{children}</div>;
}

function RunVideos({ ids }: { ids: string[] }) {
  const vids = useLiveQuery(() => db.videos.bulkGet(ids), [ids.join(',')], []);
  return <div className="grid grid-cols-1 gap-1.5">{vids.filter(Boolean).map((v) => <VideoThumb key={v!.id} v={v!} className="aspect-video w-full" />)}</div>;
}

function RunsList({ st, setRuns, equipment }: { st: FlowState; setRuns: (r: Run[]) => void; equipment: import('@/lib/types').Equipment[] }) {
  const { t } = usePrefs();
  const fastest = st.runs.filter((r) => r.status === 'finished' && r.time != null).reduce<number | undefined>((m, r) => (m == null || r.time! < m ? r.time : m), undefined);
  if (!st.runs.length) return <p className="rounded-2xl bg-card-2 p-4 text-sm text-text-2">{t('No runs yet. Add videos in the previous step, or add runs here.', 'Brak przejazdów. Dodaj filmy w poprzednim kroku albo przejazdy tutaj.')}</p>;
  return (
    <div className="space-y-2.5">
      {st.runs.map((r, i) => (
        <RunEditor key={r.id} run={r} index={i} total={st.runs.length} fastest={fastest} equipment={equipment}
          onChange={(nr) => setRuns(st.runs.map((x) => (x.id === r.id ? nr : x)))} onDelete={() => setRuns(st.runs.filter((x) => x.id !== r.id))}
          onMove={(dir) => { const runs = [...st.runs]; const j = i + dir; [runs[i], runs[j]] = [runs[j], runs[i]]; setRuns(runs); }} />
      ))}
    </div>
  );
}

function SlopeField({ placeId, value, onChange }: { placeId?: string; value?: string; onChange: (v?: string) => void }) {
  const { t } = usePrefs();
  const p = useLiveQuery(async (): Promise<Place | undefined> => (placeId ? db.places.get(placeId) : undefined), [placeId]);
  const [txt, setTxt] = useState('');
  if (!placeId) return null;
  const slopes = p?.slopes || [];
  const add = async () => {
    const v = txt.trim();
    if (!v || !p) return;
    await save(db.places, { ...p, slopes: [...new Set([...slopes, v])] });
    onChange(v); setTxt('');
  };
  return (
    <Field label={t('Training slope', 'Trasa treningowa')} className="mt-3">
      {slopes.length ? <Chips size="sm" options={slopes.map((x) => ({ value: x, label: x }))} value={value} onChange={(v) => onChange(v)} /> : null}
      <div className="flex gap-2">
        <Input value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder={t('New slope name', 'Nazwa nowej trasy')} className="h-9 text-sm" />
        <Button size="sm" onClick={add} disabled={!txt.trim()}><Plus className="h-3.5 w-3.5" />{t('Save slope', 'Zapisz trasę')}</Button>
      </div>
    </Field>
  );
}

function PbBadge({ discipline, fis, exclude }: { discipline: Discipline; fis?: number; exclude: string }) {
  const { t } = usePrefs();
  const best = useLiveQuery(async () => {
    const all = await db.sessions.where('kind').equals('competition').toArray();
    const xs = all.filter((x) => x.id !== exclude && x.discipline === discipline && x.comp?.fisPoints != null && x.comp.status === 'finished').map((x) => x.comp!.fisPoints!);
    return xs.length ? Math.min(...xs) : null;
  }, [discipline, exclude]);
  if (fis == null || best === undefined) return null;
  if (best === null) return <Badge tone="blue">{t('First FIS result in this discipline', 'Pierwszy wynik FIS w tej konkurencji')}</Badge>;
  return fis < best ? <Badge tone="gold"><Medal className="h-3 w-3" />{t('Personal best!', 'Rekord życiowy!')}</Badge> : <Badge tone="gray">{t(`Best so far ${best.toFixed(2)}`, `Najlepszy dotąd ${best.toFixed(2)}`)}</Badge>;
}

interface FisRace { id: string; codex: string; date: string; place: string; nat: string; cat: string; disc: string; g?: string; x?: number }
function FisCalendarPick({ date, onPick }: { date: string; onPick: (r: FisRace) => void }) {
  const { t, locale } = usePrefs();
  const [open, setOpen] = useState(false);
  const [races, setRaces] = useState<FisRace[] | null>(null);
  const [err, setErr] = useState<string>();
  const [q, setQ] = useState('');
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (!open || races) return;
    const url = BASE ? `${BASE.replace(/\/[^/]+$/, '')}/calendar.json` : asset('/data/fis-calendar.json');
    fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((j) => setRaces(j.races || [])).catch(() => setErr(t('The FIS calendar could not be loaded (offline?).', 'Nie udało się wczytać kalendarza FIS (offline?).')));
  }, [open, races, t]);
  const list = useMemo(() => {
    if (!races) return [];
    const lo = addDays(date, wide ? -60 : -7), hi = addDays(date, wide ? 60 : 7);
    const n = q.trim().toLowerCase();
    return races.filter((r) => r.date >= lo && r.date <= hi && (!n || r.place.toLowerCase().includes(n) || r.codex.includes(n) || r.cat.toLowerCase() === n)).sort((a, b) => a.date.localeCompare(b.date) || a.place.localeCompare(b.place)).slice(0, 150);
  }, [races, q, date, wide]);
  return (
    <>
      <Button className="mb-4" onClick={() => setOpen(true)}><Search className="h-4 w-4" />{t('Find it in the FIS calendar', 'Znajdź w kalendarzu FIS')}</Button>
      <Sheet open={open} onOpenChange={setOpen} size="lg" title={t('FIS race calendar', 'Kalendarz zawodów FIS')} description={t('From the official FIS calendar, updated twice a day.', 'Z oficjalnego kalendarza FIS, aktualizowany dwa razy dziennie.')}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Place or codex', 'Miejsce lub kodeks')} />
        <label className="mt-2 flex items-center gap-2 text-sm text-text-2"><input type="checkbox" checked={wide} onChange={(e) => setWide(e.target.checked)} className="h-4 w-4" />{t('Search ±60 days (instead of ±7)', 'Szukaj ±60 dni (zamiast ±7)')}</label>
        {err ? <p className="mt-3 text-sm text-bad">{err}</p> : !races ? <div className="mt-4 flex justify-center"><Spinner /></div> : (
          <div className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line">
            {list.map((r) => (
              <button key={r.id} type="button" disabled={!!r.x} onClick={() => { onPick(r); setOpen(false); }} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-card-2 disabled:opacity-50">
                <span className="num w-16 shrink-0 text-[12.5px] text-text-3">{new Date(r.date + 'T12:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short' })}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{flag(IOC_TO_ISO[r.nat])} {r.place}</span><span className="text-[12px] text-text-3">{r.cat} · {r.disc} · {r.g === 'M' ? t('Men', 'Mężczyźni') : r.g === 'W' || r.g === 'L' ? t('Women', 'Kobiety') : ''} · {t('codex', 'kodeks')} {r.codex}</span></span>
                {r.x ? <Badge tone="red">{t('Cancelled', 'Odwołane')}</Badge> : <Badge tone="gold">{r.cat}</Badge>}
              </button>
            ))}
            {!list.length ? <p className="p-4 text-sm text-text-2">{t('No races in this period.', 'Brak zawodów w tym okresie.')}</p> : null}
          </div>
        )}
      </Sheet>
    </>
  );
}
