'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { toast } from 'sonner';
import {
  ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns2, Copy, Flag, Gauge, HeartPulse, ListOrdered, Medal, MoveRight, Pencil, Play, Plus, Sparkles, Star, Timer, Trash, TrendingUp, Trophy, Upload,
} from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { db, deleteSession, duplicateSession, save } from '@/lib/db';
import {
  COMP_CAT, COURSE_COND, DISC, EQUIP, RUN_STATUS, SNOW, STEEP, TECH, VISIBILITY, WATER, WEATHER, label, mistakeName, sessionTypeName, strengthName,
} from '@/lib/labels';
import { TECH_KEYS, type Equipment, type Run, type Session, type Video } from '@/lib/types';
import { addDays, avg, cn, flag, fmtDuration, fmtGap, fmtHours, fmtLongDate, fmtTime, fmtTimeOfDay, today } from '@/lib/util';
import { colorKeyOf, completion, runGates, runHighlights, sessionMinutes, topCounts } from '@/lib/stats';
import { renumberRuns } from '@/lib/video';
import { useBlobUrl } from '@/lib/hooks';
import { Badge, Button, Card, Empty, Input, KV, Menu, Sheet, Spinner, useConfirm } from './ui';
import { DiscTile, RunEditor, VideoThumb, statusTone } from './fields';
import { WeatherCard } from './weather-card';
import { ColorChip, KindBadge, conditionsLine, partLabel, sessionTitle } from './session-bits';
import { ImportWizard } from './import';
import { CoachComments, CoachPlansForDay, CoachRunRatings } from './coach-notes';

export function DayView() {
  const sp = useSearchParams();
  const router = useRouter();
  const { t, locale } = usePrefs();
  const d = sp.get('d') || today();
  const sessions = useLiveQuery(async () => (await db.sessions.where('date').equals(d).toArray()).sort((a, b) => (a.start || '99').localeCompare(b.start || '99') || a.createdAt - b.createdAt), [d]);
  const runs = useLiveQuery(async () => {
    if (!sessions?.length) return [] as Run[];
    return db.runs.where('sessionId').anyOf(sessions.map((s) => s.id)).toArray();
  }, [sessions?.map((s) => s.id).join(',')], [] as Run[]);
  const videos = useLiveQuery(async () => (sessions?.length ? db.videos.where('sessionId').anyOf(sessions.map((s) => s.id)).toArray() : [] as Video[]), [sessions?.map((s) => s.id).join(',')], [] as Video[]);
  const loose = useLiveQuery(async () => (await db.videos.filter((v) => !v.sessionId && v.recordedLocal?.slice(0, 10) === d).toArray()), [d], [] as Video[]);
  const wellness = useLiveQuery(() => db.wellness.get(d), [d]);
  const [importOpen, setImportOpen] = useState<{ sessionId?: string } | null>(null);

  useEffect(() => {
    if (!sessions?.length) return;
    const h = window.location.hash;
    if (h) setTimeout(() => document.querySelector(h)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  }, [sessions?.length]);

  const go = (n: number) => router.push(`/day/?d=${addDays(d, n)}`);
  const allRuns = runs || [];
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" onClick={() => go(-1)} aria-label={t('Previous day', 'Poprzedni dzień')}><ChevronLeft className="h-5 w-5" /></Button>
          <div>
            <div className="text-[12.5px] font-semibold uppercase tracking-wide text-text-3">{d === today() ? t('Today', 'Dziś') : t('Training diary', 'Dziennik')}</div>
            <h1 className="h-display text-[24px] sm:text-[30px]">{fmtLongDate(d, locale)}</h1>
          </div>
          <Button size="icon" variant="ghost" onClick={() => go(1)} aria-label={t('Next day', 'Następny dzień')}><ChevronRight className="h-5 w-5" /></Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setImportOpen({})}><Upload className="h-4 w-4" />{t('Import videos', 'Import filmów')}</Button>
          <Menu label={t('Add', 'Dodaj')} trigger={<span className="inline-flex items-center gap-1.5"><Plus className="h-4 w-4" />{t('Add', 'Dodaj')}</span>} items={[
            { label: t('Training', 'Trening'), icon: <Flag className="h-4 w-4 text-accent" />, onSelect: () => router.push(`/add/?kind=training&date=${d}`) },
            { label: t('Competition', 'Zawody'), icon: <Trophy className="h-4 w-4 text-gold" />, onSelect: () => router.push(`/add/?kind=competition&date=${d}`) },
            { label: t('Wellness check-in', 'Samopoczucie'), icon: <HeartPulse className="h-4 w-4" />, onSelect: () => router.push(`/wellness/?d=${d}`) },
          ]} />
        </div>
      </div>

      <CoachPlansForDay date={d} />
      {sessions === undefined ? <div className="flex justify-center py-16"><Spinner /></div> : !sessions.length ? (
        <Empty icon={<Flag className="h-7 w-7" />} title={t('Nothing recorded on this day', 'Brak wpisów tego dnia')} text={t('Add a training or competition, or import the videos you filmed.', 'Dodaj trening lub zawody albo zaimportuj nagrane filmy.')}
          action={<div className="flex flex-wrap justify-center gap-2"><Button variant="primary" onClick={() => router.push(`/add/?kind=training&date=${d}`)}><Plus className="h-4 w-4" />{t('Add training', 'Dodaj trening')}</Button><Button onClick={() => setImportOpen({})}><Upload className="h-4 w-4" />{t('Import videos', 'Import filmów')}</Button></div>} />
      ) : (
        <div className="space-y-8">
          {sessions.map((s) => <SessionBlock key={s.id} s={s} runs={allRuns.filter((r) => r.sessionId === s.id).sort((a, b) => a.n - b.n)} videos={videos} others={sessions} onImport={() => setImportOpen({ sessionId: s.id })} />)}
          <DaySummary sessions={sessions} runs={allRuns} />
        </div>
      )}

      {loose.length ? (
        <Card className="mt-6">
          <div className="mb-2 text-[15px] font-semibold">{t('Videos from this day not linked to a session', 'Filmy z tego dnia bez treningu')}</div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{loose.map((v) => <VideoThumb key={v.id} v={v} className="aspect-video w-full" onClick={() => router.push(`/player/?v=${v.id}`)} />)}</div>
        </Card>
      ) : null}

      {wellness ? (
        <Link href={`/wellness/?d=${d}`} className="mt-6 flex items-center gap-3 rounded-2xl border border-line bg-card p-4">
          <HeartPulse className="h-5 w-5 text-bad" />
          <div className="text-sm">
            <div className="font-semibold">{t('Wellness', 'Samopoczucie')}</div>
            <div className="text-text-2">{[wellness.sleepH != null ? t(`Sleep ${wellness.sleepH} h`, `Sen ${wellness.sleepH} h`) : '', wellness.energy != null ? t(`energy ${wellness.energy}/10`, `energia ${wellness.energy}/10`) : '', wellness.legFatigue != null ? t(`leg fatigue ${wellness.legFatigue}/10`, `zmęczenie nóg ${wellness.legFatigue}/10`) : ''].filter(Boolean).join(' · ')}</div>
          </div>
        </Link>
      ) : null}
      <ImportWizard open={!!importOpen} onOpenChange={(o) => !o && setImportOpen(null)} sessionId={importOpen?.sessionId} date={d} />
    </div>
  );
}

function SessionBlock({ s, runs, videos, others, onImport }: { s: Session; runs: Run[]; videos: Video[]; others: Session[]; onImport: () => void }) {
  const { t, lang, locale, theme } = usePrefs();
  const router = useRouter();
  const confirm = useConfirm();
  const equipment = useLiveQuery(async () => (s.equipmentIds.length ? (await db.equipment.bulkGet(s.equipmentIds)).filter(Boolean) as Equipment[] : []), [s.equipmentIds.join(',')], [] as Equipment[]);
  const [editRun, setEditRun] = useState<Run | null>(null);
  const [moveRun, setMoveRun] = useState<Run | null>(null);
  const [dupOpen, setDupOpen] = useState(false);
  const hl = useMemo(() => runHighlights(runs), [runs]);
  const isComp = s.kind === 'competition';
  const gates = runs.filter((r) => r.status === 'finished').reduce((a, r) => a + (runGates(r, s) || 0), 0);
  const temp = s.weather?.manual?.temp ?? s.weather?.values?.temp;
  const vidsById = new Map(videos.map((v) => [v.id, v]));
  const fastestVideo = runs.find((r) => r.id === hl.fastest)?.videoIds[0];

  const del = async () => {
    const nv = videos.filter((v) => v.sessionId === s.id).length;
    const ok = await confirm({ title: t('Delete this entry?', 'Usunąć ten wpis?'), body: nv ? t(`It has ${nv} video(s). They will be kept in your video library.`, `Ma ${nv} film(y). Zostaną w bibliotece filmów.`) : undefined, confirm: t('Delete', 'Usuń'), danger: true });
    if (!ok) return;
    let withVideos = false;
    if (nv) withVideos = await confirm({ title: t('Also delete its videos?', 'Usunąć też filmy?'), body: t('Choose “Delete videos” to remove the video files from this device too.', 'Wybierz „Usuń filmy”, aby usunąć też pliki z urządzenia.'), confirm: t('Delete videos', 'Usuń filmy'), cancel: t('Keep videos', 'Zostaw filmy'), danger: true });
    await deleteSession(s.id, withVideos);
    toast.success(t('Deleted.', 'Usunięto.'));
  };
  const saveRun = async (r: Run) => { await save(db.runs, r); };
  const moveUpDown = async (i: number, dir: -1 | 1) => {
    const a = runs[i], b = runs[i + dir];
    if (!a || !b) return;
    await save(db.runs, { ...a, n: b.n }); await save(db.runs, { ...b, n: a.n });
  };
  const delRun = async (r: Run) => {
    if (!(await confirm({ title: t(`Delete run ${r.n}?`, `Usunąć przejazd ${r.n}?`), body: r.videoIds.length ? t('Its videos stay in your library.', 'Filmy zostaną w bibliotece.') : undefined, confirm: t('Delete', 'Usuń'), danger: true }))) return;
    for (const vid of r.videoIds) { const v = await db.videos.get(vid); if (v) await save(db.videos, { ...v, runId: undefined }); }
    await db.runs.delete(r.id);
    const rest = runs.filter((x) => x.id !== r.id);
    for (const [i, x] of rest.entries()) if (x.n !== i + 1) await save(db.runs, { ...x, n: i + 1 });
    setEditRun(null);
  };

  return (
    <section id={`s-${s.id}`} className="scroll-mt-24">
      <Card className={cn('overflow-hidden p-0', isComp ? 'border-gold/30' : '')}>
        <div className="relative p-4 sm:p-5" style={{ background: `linear-gradient(135deg, ${(isComp ? '#f0bd4f' : '#8fd3ff')}${theme === 'dark' ? '14' : '1f'}, transparent 60%)` }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <KindBadge s={s} />
                <ColorChip k={colorKeyOf(s)} />
                {s.start ? <Badge>{partLabel(s.start, t)} · {s.start}{s.end ? `–${s.end}` : ''}</Badge> : null}
                {s.demo ? <Badge tone="demo">{t('Demo', 'Demo')}</Badge> : null}
              </div>
              <h2 className="h-display text-[22px] sm:text-[26px]">{sessionTitle(s, lang)}</h2>
              <div className="mt-1 text-[14px] text-text-2">
                {s.place ? <Link className="hover:text-text" href={`/map/?place=${s.placeId || ''}`}>{flag(s.place.cc)} {s.place.name}{s.place.country ? `, ${s.place.country}` : ''}</Link> : t('No place', 'Brak miejsca')}
                {s.slope ? ` · ${s.slope}` : ''}{s.coach ? ` · ${t('Coach', 'Trener')}: ${s.coach}` : ''}{s.group ? ` · ${s.group}` : ''}
              </div>
              {!isComp && s.sessionType !== 'gates' ? <div className="mt-0.5 text-[13px] text-text-3">{sessionTypeName(lang, s.sessionType)}</div> : null}
              {s.objective ? <div className="mt-1 text-[13.5px]"><span className="text-text-3">{t('Objective', 'Cel')}:</span> {s.objective}</div> : null}
            </div>
            <div className="flex items-center gap-1.5">
              <Button size="icon" variant="ghost" aria-label={s.favorite ? t('Remove from favorites', 'Usuń z ulubionych') : t('Add to favorites', 'Dodaj do ulubionych')} onClick={() => save(db.sessions, { ...s, favorite: !s.favorite })}><Star className={cn('h-5 w-5', s.favorite ? 'fill-gold text-gold' : '')} /></Button>
              <Button size="sm" onClick={() => router.push(`/add/?edit=${s.id}`)}><Pencil className="h-4 w-4" />{t('Edit', 'Edytuj')}</Button>
              <Menu label={t('More actions', 'Więcej')} items={[
                { label: t('Add videos to this session', 'Dodaj filmy do treningu'), icon: <Upload className="h-4 w-4" />, onSelect: onImport },
                { label: t('Renumber runs by recording time', 'Numeruj przejazdy wg czasu nagrania'), icon: <ListOrdered className="h-4 w-4" />, onSelect: () => renumberRuns(s.id) },
                { label: t('Duplicate', 'Duplikuj'), icon: <Copy className="h-4 w-4" />, onSelect: () => setDupOpen(true) },
                { label: t('Ask the AI assistant for a summary', 'Podsumowanie od asystenta AI'), icon: <Sparkles className="h-4 w-4" />, onSelect: () => router.push(`/assistant/?session=${s.id}`) },
                { label: t('Delete', 'Usuń'), icon: <Trash className="h-4 w-4" />, onSelect: del, danger: true },
              ]} />
            </div>
          </div>
          <div className="num mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[15px] font-semibold">
            <span>{t(`${runs.length} Runs`, `Przejazdy: ${runs.length}`)}</span>
            {gates ? <span className="text-text-2">|</span> : null}{gates ? <span>{t(`${gates} Gates`, `Bramki: ${gates}`)}</span> : null}
            {temp != null ? <><span className="text-text-2">|</span><span>{temp.toFixed(0)}°C</span></> : null}
            {sessionMinutes(s) ? <><span className="text-text-2">|</span><span>{fmtHours(sessionMinutes(s) || 0)}</span></> : null}
            {s.rating != null ? <><span className="text-text-2">|</span><span>{t('Rating', 'Ocena')} {s.rating}/10</span></> : null}
          </div>
          {conditionsLine(s, lang) ? <div className="mt-1 text-[14px] text-text-2">{conditionsLine(s, lang)}</div> : null}
        </div>

        <div className="space-y-5 p-4 pt-1 sm:p-5 sm:pt-1">
          {isComp && s.comp ? <CompetitionResult s={s} runs={runs} /> : null}

          <div className="grid gap-4 lg:grid-cols-2">
            <WeatherCard weather={s.weather} onChange={(w) => save(db.sessions, { ...s, weather: w })} lat={s.place?.lat} lon={s.place?.lon} elevation={s.course.startElev ?? s.place?.elevation} date={s.date} start={s.start} end={s.end} auto={false} />
            <div className="rounded-2xl border border-line bg-card-2/60 p-4">
              <div className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-text-3">{t('Conditions', 'Warunki')}</div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[14px]">
                <KV k={t('Snow', 'Śnieg')} v={s.snow.start.length ? s.snow.start.map((k) => label(lang, SNOW[k].name)).join(', ') + (s.snow.end.length ? ` → ${s.snow.end.map((k) => label(lang, SNOW[k].name)).join(', ')}` : '') : '–'} />
                <KV k={t('Course', 'Trasa')} v={s.courseCond ? label(lang, COURSE_COND[s.courseCond]) : '–'} />
                <KV k={t('Visibility', 'Widoczność')} v={s.visibility ? label(lang, VISIBILITY[s.visibility]) : '–'} />
                <KV k={t('Water', 'Woda')} v={s.water ? label(lang, WATER[s.water]) : '–'} />
                <KV k={t('Weather', 'Pogoda')} v={s.weatherKinds.length ? s.weatherKinds.map((k) => label(lang, WEATHER[k])).join(', ') : '–'} />
                <KV k={t('Difficulty · grip', 'Trudność · przyczepność')} v={`${s.difficulty ?? '–'}/10 · ${s.grip ?? '–'}/10`} />
              </div>
            </div>
          </div>

          <CourseBlock s={s} />

          {equipment.length ? (
            <div className="flex flex-wrap gap-1.5">
              {equipment.map((e) => <Link key={e.id} href={`/equipment/?id=${e.id}`}><Badge>{label(lang, EQUIP[e.kind])}: {e.brand} {e.model}{e.length ? ` ${e.length}` : ''}</Badge></Link>)}
            </div>
          ) : null}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[17px] font-semibold">{t('Runs', 'Przejazdy')}</h3>
              <div className="flex gap-2">
                <Button size="sm" onClick={onImport}><Upload className="h-3.5 w-3.5" />{t('Add videos', 'Dodaj filmy')}</Button>
                <Button size="sm" onClick={async () => { const n = runs.reduce((m, r) => Math.max(m, r.n), 0) + 1; const r: Run = { id: crypto.randomUUID(), sessionId: s.id, n, videoIds: [], splits: [], status: 'finished', mistakes: [], strengths: [], equipmentIds: [], createdAt: Date.now(), updatedAt: Date.now() }; await db.runs.put(r); setEditRun(r); }}><Plus className="h-3.5 w-3.5" />{t('Add run', 'Dodaj przejazd')}</Button>
              </div>
            </div>
            {runs.length ? (
              <div className="grid gap-3 md:grid-cols-2">
                {runs.map((r, i) => (
                  <RunCard key={r.id} r={r} s={s} vids={r.videoIds.map((id) => vidsById.get(id)).filter(Boolean) as Video[]} hl={hl} equipment={equipment} isComp={isComp}
                    onEdit={() => setEditRun(r)} onMove={() => setMoveRun(r)} onUp={i > 0 ? () => moveUpDown(i, -1) : undefined} onDown={i < runs.length - 1 ? () => moveUpDown(i, 1) : undefined}
                    onFav={() => save(db.runs, { ...r, favorite: !r.favorite })} compareWith={fastestVideo && r.videoIds[0] && r.videoIds[0] !== fastestVideo ? fastestVideo : undefined} />
                ))}
              </div>
            ) : <p className="rounded-2xl bg-card-2 p-4 text-sm text-text-2">{t('No runs yet. Add the videos you filmed, or add runs by hand.', 'Brak przejazdów. Dodaj nagrane filmy albo przejazdy ręcznie.')}</p>}
          </div>

          <NotesBlock s={s} />
          <CoachComments sessionId={s.id} />
        </div>
      </Card>

      <Sheet open={!!editRun} onOpenChange={(o) => !o && setEditRun(null)} size="lg" title={editRun ? t(`Run ${editRun.n}`, `Przejazd ${editRun.n}`) : ''} footer={<Button variant="primary" onClick={() => setEditRun(null)}>{t('Done', 'Gotowe')}</Button>}>
        {editRun ? <LiveRunEditor id={editRun.id} s={s} equipment={equipment} onDelete={delRun} fastest={hl.fastestTime} /> : null}
      </Sheet>
      <MoveRunSheet run={moveRun} from={s} others={others} onClose={() => setMoveRun(null)} />
      <DuplicateSheet open={dupOpen} onOpenChange={setDupOpen} s={s} />
    </section>
  );
}

/** RunEditor bound to the database: every change is saved straight away. */
function LiveRunEditor({ id, s, equipment, onDelete, fastest }: { id: string; s: Session; equipment: Equipment[]; onDelete: (r: Run) => void; fastest?: number }) {
  const r = useLiveQuery(() => db.runs.get(id), [id]);
  const [local, setLocal] = useState<Run | undefined>();
  useEffect(() => { if (r && (!local || local.id !== r.id)) setLocal(r); }, [r, local]);
  if (!local) return <Spinner />;
  return <RunEditor run={local} index={0} total={1} competition={s.kind === 'competition'} equipment={equipment} fastest={fastest} onMove={() => {}} onDelete={() => onDelete(local)} onChange={(nr) => { setLocal(nr); save(db.runs, nr); }} />;
}

function RunCard({ r, s, vids, hl, equipment, isComp, onEdit, onMove, onUp, onDown, onFav, compareWith }: {
  r: Run; s: Session; vids: Video[]; hl: ReturnType<typeof runHighlights>; equipment: Equipment[]; isComp: boolean; onEdit: () => void; onMove: () => void; onUp?: () => void; onDown?: () => void; onFav: () => void; compareWith?: string;
}) {
  const { t, lang, locale } = usePrefs();
  const router = useRouter();
  const main = vids[0];
  const gap = hl.fastestTime != null && r.time != null && r.status === 'finished' ? r.time - hl.fastestTime : undefined;
  const eq = equipment.filter((e) => r.equipmentIds.includes(e.id));
  return (
    <div className={cn('rounded-2xl border bg-card-2/50 p-3', r.id === hl.fastest ? 'border-accent/50' : 'border-line')}>
      <div className="flex gap-3">
        <div className="relative w-[42%] max-w-[220px] shrink-0">
          {main ? (
            <VideoThumb v={main} className="aspect-video w-full" onClick={() => router.push(`/player/?v=${main.id}`)} badge={<span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white"><Play className="h-3.5 w-3.5 fill-white" /></span>} />
          ) : <button type="button" onClick={onEdit} className="flex aspect-video w-full items-center justify-center rounded-xl bg-card-3 text-[12px] text-text-3">{t('No video', 'Brak filmu')}</button>}
          {vids.length > 1 ? (
            <div className="mt-1 flex gap-1">{vids.slice(1, 4).map((v, i) => <VideoThumb key={v.id} v={v} className="aspect-video w-1/3" onClick={() => router.push(`/player/?v=${v.id}`)} badge={<span className="rounded bg-black/60 px-1 text-[10px] font-bold text-white">{v.angle || String.fromCharCode(66 + i)}</span>} />)}</div>
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="num flex h-7 min-w-7 items-center justify-center rounded-lg bg-card px-1.5 text-[13px] font-bold">{r.n}</span>
              <span className="truncate text-[14.5px] font-semibold">{r.label || (isComp ? t(`Run ${r.n}`, `Przejazd ${r.n}`) : t(`Run ${r.n}`, `Przejazd ${r.n}`))}</span>
            </div>
            <button type="button" onClick={onFav} aria-label={t('Favorite', 'Ulubiony')} className="p-1"><Star className={cn('h-4 w-4', r.favorite ? 'fill-gold text-gold' : 'text-text-3')} /></button>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="num text-[22px] font-bold leading-tight">{r.time != null ? fmtTime(r.time) : '–'}</span>
            {gap != null && gap > 0.004 ? <span className="num text-[13px] font-semibold text-bad">{fmtGap(gap)}</span> : null}
          </div>
          <div className="text-[12px] text-text-3">
            {r.time == null ? t('No run time entered', 'Brak czasu przejazdu') : t('Run time', 'Czas przejazdu')}
            {r.recordedAt ? ` · ${t('filmed', 'nagrano')} ${fmtTimeOfDay(r.recordedAt, locale)}` : ''}
            {main?.duration ? ` · ${t('video', 'film')} ${fmtDuration(main.duration)}` : ''}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {r.status !== 'finished' ? <Badge tone={statusTone(r.status)}>{label(lang, RUN_STATUS[r.status])}</Badge> : null}
            {r.id === hl.fastest ? <Badge tone="blue"><Timer className="h-3 w-3" />{t('Fastest', 'Najszybszy')}</Badge> : null}
            {r.id === hl.topRated ? <Badge tone="gold"><Medal className="h-3 w-3" />{t('Highest rated', 'Najwyżej oceniony')}</Badge> : null}
            {r.id === hl.improved ? <Badge tone="green"><TrendingUp className="h-3 w-3" />{t('Most improved', 'Największy postęp')}</Badge> : null}
            {r.favorite ? <Badge tone="gold"><Star className="h-3 w-3" />{t('Favorite', 'Ulubiony')}</Badge> : null}
            {isComp && r.pos ? <Badge>{t(`Position ${r.pos}`, `Miejsce ${r.pos}`)}</Badge> : null}
            {isComp && r.behind != null ? <Badge>{fmtGap(r.behind)}</Badge> : null}
          </div>
        </div>
      </div>
      {r.splits.length ? <div className="num mt-2 flex flex-wrap gap-1.5 text-[12.5px]">{r.splits.map((x, i) => <span key={i} className="rounded-md bg-card px-1.5 py-0.5">{t('Split', 'Międzyczas')} {i + 1}: {fmtTime(x)}</span>)}</div> : null}
      {r.athleteRating != null || r.coachRating != null ? <div className="mt-2 flex gap-3 text-[13px]"><span>{t('Me', 'Ja')}: <b>{r.athleteRating ?? '–'}</b>/10</span><span>{t('Coach', 'Trener')}: <b>{r.coachRating ?? '–'}</b>/10</span></div> : null}
      {r.notes ? <p className="mt-2 whitespace-pre-wrap text-[13.5px]">{r.notes}</p> : null}
      {r.coachFeedback ? <p className="mt-2 whitespace-pre-wrap rounded-xl bg-accent-soft px-3 py-2 text-[13.5px]"><span className="font-semibold">{t('Coach', 'Trener')}:</span> {r.coachFeedback}</p> : null}
      <CoachRunRatings runId={r.id} />
      {r.mistakes.length || r.strengths.length ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {r.mistakes.map((m) => <Badge key={m} tone="red">{mistakeName(lang, m)}</Badge>)}
          {r.strengths.map((m) => <Badge key={m} tone="green">{strengthName(lang, m)}</Badge>)}
        </div>
      ) : null}
      {eq.length ? <div className="mt-2 text-[12px] text-text-3">{eq.map((e) => `${e.brand} ${e.model}`).join(' · ')}</div> : null}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <Button size="sm" onClick={onEdit}><Pencil className="h-3.5 w-3.5" />{t('Edit', 'Edytuj')}</Button>
        {compareWith ? <Button size="sm" onClick={() => router.push(`/compare/?a=${r.videoIds[0]}&b=${compareWith}`)}><Columns2 className="h-3.5 w-3.5" />{t('Compare with fastest', 'Porównaj z najszybszym')}</Button> : null}
        <Button size="sm" variant="ghost" onClick={onMove}><MoveRight className="h-3.5 w-3.5" />{t('Move', 'Przenieś')}</Button>
        {onUp ? <Button size="icon-sm" variant="ghost" onClick={onUp} aria-label={t('Move up', 'W górę')}><ArrowUp className="h-4 w-4" /></Button> : null}
        {onDown ? <Button size="icon-sm" variant="ghost" onClick={onDown} aria-label={t('Move down', 'W dół')}><ArrowDown className="h-4 w-4" /></Button> : null}
      </div>
    </div>
  );
}

function CourseBlock({ s }: { s: Session }) {
  const { t, lang } = usePrefs();
  const c = s.course;
  const items: [string, ReactNode][] = [];
  if (c.gates != null) items.push([t('Gates', 'Bramki'), c.gates]);
  if (c.turningGates != null) items.push([t('Turning gates', 'Bramki skrętne'), c.turningGates]);
  if (c.gateDistance != null) items.push([t('Gate distance', 'Odległość bramek'), `${c.gateDistance} m`]);
  if (c.offset != null) items.push([t('Offset', 'Przesunięcie'), `${c.offset} m`]);
  if (c.startElev != null) items.push([t('Start', 'Start'), `${c.startElev} m`]);
  if (c.finishElev != null) items.push([t('Finish', 'Meta'), `${c.finishElev} m`]);
  const drop = c.verticalDrop ?? (c.startElev != null && c.finishElev != null ? c.startElev - c.finishElev : undefined);
  if (drop != null) items.push([t('Vertical drop', 'Przewyższenie'), `${drop} m`]);
  if (c.length != null) items.push([t('Length', 'Długość'), `${c.length} m`]);
  if (c.runsPlanned != null) items.push([t('Runs planned', 'Plan przejazdów'), c.runsPlanned]);
  if (s.steepness) items.push([t('Steepness', 'Nachylenie'), label(lang, STEEP[s.steepness])]);
  if (c.setter) items.push([t('Course setter', 'Ustawiający'), c.setter]);
  if (c.timing) items.push([t('Timing', 'Pomiar czasu'), c.timing]);
  if (c.courseId) items.push([t('Course ID', 'ID trasy'), c.courseId]);
  if (!items.length) return null;
  return (
    <div className="rounded-2xl border border-line p-4">
      <div className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-text-3">{t('Course', 'Trasa')}</div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[14px] sm:grid-cols-3 lg:grid-cols-4">{items.map(([k, v]) => <KV key={k} k={k} v={v} />)}</div>
    </div>
  );
}

function CompetitionResult({ s, runs }: { s: Session; runs: Run[] }) {
  const { t, lang } = usePrefs();
  const c = s.comp!;
  const best = useLiveQuery(async () => {
    const all = await db.sessions.where('kind').equals('competition').toArray();
    const xs = all.filter((x) => x.id !== s.id && x.discipline === s.discipline && x.date < s.date && x.comp?.fisPoints != null && x.comp.status === 'finished').map((x) => x.comp!.fisPoints!);
    return xs.length ? Math.min(...xs) : null;
  }, [s.id, s.discipline, s.date]);
  const pb = c.fisPoints != null && best !== undefined && (best === null ? false : c.fisPoints < best);
  return (
    <div className="rounded-2xl border border-gold/30 bg-gold-soft/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
          <Badge tone="gold">{label(lang, COMP_CAT[c.category])}{c.fisCat && c.fisCat !== c.category ? ` (${c.fisCat})` : ''}</Badge>
          <DiscTile d={s.discipline} />
          {c.codex ? <Badge>{t('Codex', 'Kodeks')} {c.codex}</Badge> : null}
          {c.bib ? <Badge>{t('Bib', 'Nr')} {c.bib}</Badge> : null}
          {c.startPos ? <Badge>{t('Start pos.', 'Poz. startowa')} {c.startPos}</Badge> : null}
          {c.competitors ? <Badge>{t(`${c.competitors} competitors`, `Zawodników: ${c.competitors}`)}</Badge> : null}
        </div>
        {pb ? <Badge tone="gold"><Medal className="h-3 w-3" />{t('Personal best', 'Rekord życiowy')}</Badge> : null}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <BigStat label={t('Final position', 'Miejsce')} value={c.status && c.status !== 'finished' ? label(lang, RUN_STATUS[c.status]) : c.finalPos ?? '–'} gold />
        <BigStat label={t('Total time', 'Czas łączny')} value={c.total != null ? fmtTime(c.total) : '–'} />
        <BigStat label={t('Behind winner', 'Strata')} value={c.behindWinner != null ? fmtGap(c.behindWinner) : '–'} />
        <BigStat label={t('FIS points', 'Punkty FIS')} value={c.fisPoints != null ? c.fisPoints.toFixed(2) : '–'} gold />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[13.5px] sm:grid-cols-4">
        <KV k={t('Race points', 'Punkty za bieg')} v={c.racePoints != null ? c.racePoints.toFixed(2) : '–'} />
        <KV k={t('Penalty', 'Dodatek')} v={c.penalty != null ? c.penalty.toFixed(2) : '–'} />
        <KV k={t('Winner', 'Zwycięzca')} v={c.winnerTime != null ? fmtTime(c.winnerTime) : '–'} />
        <KV k={t('Places gained', 'Zmiana miejsc')} v={c.posChange != null ? (c.posChange > 0 ? `+${c.posChange}` : String(c.posChange)) : '–'} />
        {c.pointsBefore != null ? <KV k={t('Points before', 'Punkty przed')} v={c.pointsBefore.toFixed(2)} /> : null}
      </div>
      {runs.length ? (
        <div className="mt-3 overflow-hidden rounded-xl border border-line">
          <table className="w-full text-[13.5px]">
            <thead className="bg-card-2 text-left text-[12px] text-text-3"><tr><th className="px-3 py-1.5">{t('Run', 'Przejazd')}</th><th className="px-3 py-1.5">{t('Time', 'Czas')}</th><th className="px-3 py-1.5">{t('Pos.', 'Miejsce')}</th><th className="px-3 py-1.5">{t('Behind', 'Strata')}</th><th className="px-3 py-1.5">{t('Status', 'Status')}</th></tr></thead>
            <tbody>{runs.map((r) => <tr key={r.id} className="border-t border-line"><td className="px-3 py-1.5">{r.n}{r.startPos ? <span className="text-text-3"> · {t('start', 'start')} {r.startPos}</span> : null}</td><td className="num px-3 py-1.5 font-semibold">{r.time != null ? fmtTime(r.time) : '–'}</td><td className="px-3 py-1.5">{r.pos ?? '–'}</td><td className="num px-3 py-1.5">{r.behind != null ? fmtGap(r.behind) : '–'}</td><td className="px-3 py-1.5">{label(lang, RUN_STATUS[r.status])}</td></tr>)}</tbody>
          </table>
        </div>
      ) : null}
      {c.post && Object.values(c.post).some((v) => v != null && v !== '') ? (
        <div className="mt-3 grid gap-2 text-[13.5px] sm:grid-cols-2">
          {c.post.satisfaction != null ? <KV k={t('Satisfaction', 'Zadowolenie')} v={`${c.post.satisfaction}/10`} /> : null}
          {c.post.nervous != null ? <KV k={t('Nerves before start', 'Stres przed startem')} v={`${c.post.nervous}/10`} /> : null}
          {c.post.followedPlan ? <KV k={t('Followed the race plan', 'Plan startu')} v={{ yes: t('Yes', 'Tak'), partly: t('Partly', 'Częściowo'), no: t('No', 'Nie') }[c.post.followedPlan]} /> : null}
          {c.post.wentWell ? <QA q={t('What went well', 'Co poszło dobrze')} a={c.post.wentWell} /> : null}
          {c.post.lostTime ? <QA q={t('Where I lost time', 'Gdzie straciłem czas')} a={c.post.lostTime} /> : null}
          {c.post.improve ? <QA q={t('To improve', 'Do poprawy')} a={c.post.improve} /> : null}
          {c.post.coachSaid ? <QA q={t('Coach said', 'Trener powiedział')} a={c.post.coachSaid} /> : null}
        </div>
      ) : null}
    </div>
  );
}
function BigStat({ label: l, value, gold }: { label: string; value: ReactNode; gold?: boolean }) {
  return <div className="rounded-xl bg-card p-3"><div className="text-[12px] text-text-3">{l}</div><div className={cn('num mt-0.5 text-[22px] font-bold', gold ? 'text-gold' : '')}>{value}</div></div>;
}
function QA({ q, a }: { q: string; a: string }) {
  return <div className="rounded-xl bg-card p-2.5"><div className="text-[12px] text-text-3">{q}</div><div className="whitespace-pre-wrap">{a}</div></div>;
}

function NotesBlock({ s }: { s: Session }) {
  const { t, lang } = usePrefs();
  const j = s.journal;
  const qa: [string, string | undefined][] = [
    [t('What went well', 'Co poszło dobrze'), j.wentWell], [t('What did not go well', 'Co nie wyszło'), j.notWell], [t('Coach told me', 'Trener powiedział'), j.coachSaid],
    [t('Biggest technical mistake', 'Największy błąd'), j.biggestMistake], [t('To improve', 'Do poprawy'), j.improve], [t('Focus tomorrow', 'Jutro skupiam się na'), j.focusTomorrow],
    [t('Best run and why', 'Najlepszy przejazd i dlaczego'), j.bestRun], [t('What I learned', 'Czego się nauczyłem'), j.learned],
  ];
  const tech = TECH_KEYS.filter((k) => s.tech[k] != null);
  const has = qa.some(([, a]) => a) || tech.length || s.mistakes.length || s.strengths.length || s.coachFeedback || s.goalsNext || s.voiceNoteIds.length || s.ai?.length;
  if (!has) return null;
  return (
    <div className="space-y-4">
      <h3 className="text-[17px] font-semibold">{t('Notes and feedback', 'Notatki i uwagi')}</h3>
      {s.coachFeedback ? <div className="rounded-2xl bg-accent-soft p-3.5 text-[14px]"><div className="mb-0.5 text-[12px] font-semibold uppercase tracking-wide text-accent">{t('Coach feedback', 'Uwagi trenera')}</div><div className="whitespace-pre-wrap">{s.coachFeedback}</div></div> : null}
      {qa.some(([, a]) => a) ? <div className="grid gap-2 sm:grid-cols-2">{qa.filter(([, a]) => a).map(([q, a]) => <QA key={q} q={q} a={a!} />)}</div> : null}
      {tech.length ? (
        <div className="rounded-2xl border border-line p-3.5">
          <div className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold uppercase tracking-wide text-text-3"><Gauge className="h-3.5 w-3.5" />{t('Technique ratings', 'Oceny techniki')}</div>
          <div className="grid gap-x-5 gap-y-1.5 sm:grid-cols-2">
            {tech.map((k) => (
              <div key={k} className="flex items-center gap-2 text-[13px]">
                <span className="w-40 shrink-0 truncate text-text-2">{label(lang, TECH[k])}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-card-3"><span className="block h-full rounded-full bg-accent" style={{ width: `${(s.tech[k]! / 10) * 100}%` }} /></span>
                <span className="num w-6 text-right font-semibold">{s.tech[k]}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {s.mistakes.length || s.strengths.length ? (
        <div className="flex flex-wrap gap-1.5">
          {s.mistakes.map((m) => <Badge key={m} tone="red">{mistakeName(lang, m)}</Badge>)}
          {s.strengths.map((m) => <Badge key={m} tone="green">{strengthName(lang, m)}</Badge>)}
        </div>
      ) : null}
      {s.goalsNext ? <QA q={t('Goals for the next session', 'Cele na następny trening')} a={s.goalsNext} /> : null}
      {s.voiceNoteIds.length ? <div className="space-y-2">{s.voiceNoteIds.map((id) => <VoicePlayer key={id} id={id} />)}</div> : null}
      {s.ai?.length ? s.ai.map((a, i) => (
        <div key={i} className="rounded-2xl border border-dashed border-line-strong p-3.5 text-[14px]">
          <div className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-text-3"><Sparkles className="h-3.5 w-3.5" />{t('AI observation (not coach feedback)', 'Obserwacja AI (nie uwagi trenera)')}</div>
          <div className="whitespace-pre-wrap">{a.text}</div>
        </div>
      )) : null}
    </div>
  );
}
function VoicePlayer({ id }: { id: string }) {
  const url = useBlobUrl(id);
  return url ? <audio controls src={url} className="h-10 w-full" /> : null;
}

function DaySummary({ sessions, runs }: { sessions: Session[]; runs: Run[] }) {
  const { t, lang } = usePrefs();
  const training = sessions.filter((s) => s.kind === 'training');
  const rated = runs.map((r) => r.athleteRating).filter((x): x is number => x != null);
  const done = completion(runs);
  const gates = runs.filter((r) => r.status === 'finished').reduce((a, r) => a + (runGates(r, sessions.find((s) => s.id === r.sessionId)) || 0), 0);
  const mistakes = topCounts(sessions.flatMap((s) => [...s.mistakes, ...runs.filter((r) => r.sessionId === s.id).flatMap((r) => r.mistakes)]), 4);
  const goals = sessions.map((s) => s.journal.focusTomorrow || s.goalsNext).filter(Boolean) as string[];
  const minutes = sessions.reduce((a, s) => a + (sessionMinutes(s) || 0), 0);
  // comparable times only within one session (same course and timing)
  const perSession = sessions.map((s) => {
    const ts = runs.filter((r) => r.sessionId === s.id && r.status === 'finished' && r.time != null).map((r) => r.time!);
    return { s, n: ts.length, avg: avg(ts), best: ts.length ? Math.min(...ts) : undefined };
  }).filter((x) => x.n);
  if (!runs.length && !training.length) return null;
  return (
    <Card className="bg-gradient-to-br from-card to-card-2">
      <h3 className="h-display mb-3 text-[20px]">{t('Day summary', 'Podsumowanie dnia')}</h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <BigStat label={t('Sessions · runs', 'Treningi · przejazdy')} value={`${sessions.length} · ${runs.length}`} />
        <BigStat label={t('Gates completed', 'Ukończone bramki')} value={gates || '–'} />
        <BigStat label={t('Completion', 'Ukończone przejazdy')} value={done != null ? `${Math.round(done)}%` : '–'} />
        <BigStat label={t('Average run rating', 'Średnia ocena przejazdów')} value={rated.length ? `${(avg(rated) || 0).toFixed(1)}/10` : '–'} />
      </div>
      {perSession.length ? (
        <div className="mt-3 space-y-1 text-[14px]">
          {perSession.map(({ s, n, avg: a, best }) => (
            <div key={s.id} className="flex flex-wrap justify-between gap-2 rounded-xl bg-card p-2.5">
              <span className="text-text-2">{sessionTitle(s, lang)}{s.start ? ` · ${s.start}` : ''}</span>
              <span className="num">{t('fastest', 'najszybszy')} <b>{fmtTime(best)}</b> · {t('average', 'średnio')} <b>{fmtTime(a)}</b> <span className="text-text-3">(n = {n})</span></span>
            </div>
          ))}
          <p className="text-[12px] text-text-3">{t('Times are only compared within one session, where the course and timing were the same.', 'Czasy porównujemy tylko w ramach jednego treningu (ta sama trasa i pomiar).')}</p>
        </div>
      ) : null}
      {minutes ? <p className="mt-3 text-[14px] text-text-2">{t('Session time', 'Czas treningu')}: <b className="text-text">{fmtHours(minutes)}</b></p> : null}
      {mistakes.length ? <div className="mt-3"><div className="mb-1 text-[13px] text-text-3">{t('Main technical mistakes', 'Główne błędy techniczne')}</div><div className="flex flex-wrap gap-1.5">{mistakes.map((m) => <Badge key={m.k} tone="red">{mistakeName(lang, m.k)} ×{m.n}</Badge>)}</div></div> : null}
      {goals.length ? <div className="mt-3"><div className="mb-1 text-[13px] text-text-3">{t('Goals for tomorrow', 'Cele na jutro')}</div>{goals.map((g, i) => <p key={i} className="whitespace-pre-wrap text-[14px]">• {g}</p>)}</div> : null}
    </Card>
  );
}

function MoveRunSheet({ run, from, others, onClose }: { run: Run | null; from: Session; others: Session[]; onClose: () => void }) {
  const { t, lang, locale } = usePrefs();
  const [date, setDate] = useState(from.date);
  useEffect(() => { if (run) setDate(from.date); }, [run, from.date]);
  const targets = useLiveQuery(async () => (await db.sessions.where('date').equals(date).toArray()).filter((s) => s.id !== from.id), [date, from.id], [] as Session[]);
  const move = async (to: Session) => {
    if (!run) return;
    const n = (await db.runs.where('sessionId').equals(to.id).toArray()).reduce((m, r) => Math.max(m, r.n), 0) + 1;
    await save(db.runs, { ...run, sessionId: to.id, n });
    for (const vid of run.videoIds) { const v = await db.videos.get(vid); if (v) await save(db.videos, { ...v, sessionId: to.id }); }
    const rest = (await db.runs.where('sessionId').equals(from.id).toArray()).sort((a, b) => a.n - b.n);
    for (const [i, x] of rest.entries()) if (x.n !== i + 1) await save(db.runs, { ...x, n: i + 1 });
    toast.success(t('Run moved.', 'Przeniesiono przejazd.'));
    onClose();
  };
  void others;
  return (
    <Sheet open={!!run} onOpenChange={(o) => !o && onClose()} title={t('Move run to another session', 'Przenieś przejazd do innego treningu')}>
      <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      <div className="mt-3 space-y-2">
        {targets.map((s) => <button key={s.id} type="button" onClick={() => move(s)} className="flex w-full items-center justify-between rounded-xl bg-card-2 p-3 text-left hover:bg-card-3"><span>{sessionTitle(s, lang)}{s.start ? ` · ${s.start}` : ''}{s.place ? ` · ${s.place.name}` : ''}</span><MoveRight className="h-4 w-4" /></button>)}
        {!targets.length ? <p className="text-sm text-text-2">{t(`No other session on ${fmtLongDate(date, locale)}.`, `Brak innego treningu ${fmtLongDate(date, locale)}.`)}</p> : null}
      </div>
    </Sheet>
  );
}

function DuplicateSheet({ open, onOpenChange, s }: { open: boolean; onOpenChange: (v: boolean) => void; s: Session }) {
  const { t } = usePrefs();
  const router = useRouter();
  const [date, setDate] = useState(addDays(s.date, 1));
  return (
    <Sheet open={open} onOpenChange={onOpenChange} size="sm" title={t('Duplicate session', 'Duplikuj trening')} description={t('Copies the settings, course and runs (without videos and times).', 'Kopiuje ustawienia, trasę i przejazdy (bez filmów i czasów).')}
      footer={<Button variant="primary" onClick={async () => { const id = await duplicateSession(s.id, date); onOpenChange(false); if (id) { toast.success(t('Duplicated.', 'Zduplikowano.')); router.push(`/day/?d=${date}#s-${id}`); } }}><Copy className="h-4 w-4" />{t('Duplicate', 'Duplikuj')}</Button>}>
      <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
    </Sheet>
  );
}
void DISC;
