'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { CalendarDays, Check, Layers, MapPin, TriangleAlert, Upload, Video as VideoIcon } from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { db, getKv, now, save, uid } from '@/lib/db';
import { DISC, label } from '@/lib/labels';
import type { Place, Run, Session } from '@/lib/types';
import { cn, flag, fmtDuration, fmtLongDate, fmtBytes, pad2 } from '@/lib/util';
import { analyzeFiles, blankSession, sameMoment, storeVideo, suggestPlaceFor, type ImportItem } from '@/lib/video';
import { savePlaceFromHit, snap, type PlaceHit } from '@/lib/places';
import { Badge, Button, Input, Select, Sheet, Spinner, Switch } from './ui';
import { ThumbFromBlob } from './fields';

interface Row { it: ImportItem; include: boolean; date: string }
type Target = 'new' | 'none' | string;
interface PlaceSuggestion { placeId?: string; hit?: PlaceHit; distanceKm?: number; name?: string; cc?: string }

const VIDEO_RE = /\.(mov|mp4|m4v|hevc|3gp)$/i;
export const isVideoFile = (f: File) => f.type.startsWith('video/') || VIDEO_RE.test(f.name);

/**
 * Bulk video import: reads each file's recording date, groups the videos by day, sorts them, numbers them as runs
 * (videos filmed at the same moment become camera angles of one run), flags duplicates and suggests the place from GPS.
 * Nothing is stored until the user confirms, and nothing is uploaded to the internet.
 */
export function ImportWizard({ open, onOpenChange, sessionId, date, files: initialFiles }: { open: boolean; onOpenChange: (v: boolean) => void; sessionId?: string; date?: string; files?: File[] }) {
  const { t, lang, locale } = usePrefs();
  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<'pick' | 'reading' | 'preview' | 'saving' | 'done'>('pick');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [rows, setRows] = useState<Row[]>([]);
  const [targets, setTargets] = useState<Record<string, Target>>({});
  const [places, setPlaces] = useState<Record<string, PlaceSuggestion | null>>({});
  const [angles, setAngles] = useState(true);
  const [daySessions, setDaySessions] = useState<Record<string, Session[]>>({});
  const [result, setResult] = useState<{ date: string; sessionId?: string; videos: number; runs: number }[]>([]);
  const [drag, setDrag] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStage('pick'); setRows([]); setTargets({}); setPlaces({}); setResult([]);
    if (initialFiles?.length) analyze(initialFiles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const analyze = async (all: File[]) => {
    const files = all.filter(isVideoFile);
    if (!files.length) { toast.error(t('Those are not video files.', 'To nie są pliki wideo.')); return; }
    setStage('reading'); setProgress({ done: 0, total: files.length });
    try {
      const items = await analyzeFiles(files, (d, n) => setProgress({ done: d, total: n }));
      const rs = items.map((it) => ({ it, include: !it.duplicateOf, date: it.date }));
      setRows(rs);
      await prepareGroups(rs);
      setStage('preview');
    } catch (e) {
      toast.error(String((e as Error).message || e));
      setStage('pick');
    }
  };

  const prepareGroups = async (rs: Row[]) => {
    const dates = [...new Set(rs.map((r) => r.date))];
    const ds: Record<string, Session[]> = {};
    const tg: Record<string, Target> = { ...targets };
    const pl: Record<string, PlaceSuggestion | null> = { ...places };
    for (const d of dates) {
      ds[d] = (await db.sessions.where('date').equals(d).toArray()).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
      if (!(d in tg)) tg[d] = sessionId && ds[d].some((s) => s.id === sessionId) ? sessionId : ds[d].length === 1 ? ds[d][0].id : ds[d].length ? ds[d][0].id : 'new';
      if (!(d in pl)) {
        const gps = rs.find((r) => r.date === d && r.it.meta.gps)?.it.meta.gps;
        const sug = await suggestPlaceFor(gps);
        if (sug?.placeId) { const p = await db.places.get(sug.placeId); pl[d] = { ...sug, name: p?.name, cc: p?.cc }; }
        else if (sug?.hit) pl[d] = { ...sug, name: sug.hit.name, cc: sug.hit.cc };
        else pl[d] = null;
      }
    }
    setDaySessions(ds); setTargets(tg); setPlaces(pl);
  };

  const setRow = (key: string, p: Partial<Row>) => {
    const next = rows.map((r) => (r.it.key === key ? { ...r, ...p } : r));
    setRows(next);
    if (p.date) prepareGroups(next);
  };

  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of [...rows].sort((a, b) => a.it.recordedAt - b.it.recordedAt)) { const l = m.get(r.date); if (l) l.push(r); else m.set(r.date, [r]); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);

  /** Split a day's included rows into runs; videos filmed at the same moment are angles of one run. */
  const runsOf = (rs: Row[]) => {
    const out: Row[][] = [];
    for (const r of rs.filter((x) => x.include)) {
      const last = out[out.length - 1];
      if (angles && last && sameMoment({ recordedAt: last[0].it.recordedAt }, { recordedAt: r.it.recordedAt })) last.push(r);
      else out.push([r]);
    }
    return out;
  };

  const included = rows.filter((r) => r.include);
  const totalBytes = included.reduce((a, r) => a + r.it.file.size, 0);

  const confirm = async () => {
    setStage('saving');
    const total = included.length;
    let done = 0;
    setProgress({ done, total });
    const res: typeof result = [];
    const lastTraining = await getKv<Partial<Session>>('last:training', {});
    try {
      for (const [d, rs] of groups) {
        const runGroups = runsOf(rs);
        if (!runGroups.length) continue;
        const target = targets[d] || 'new';
        let sid: string | undefined;
        if (target === 'new') {
          const first = runGroups[0][0].it, lastG = runGroups[runGroups.length - 1], last = lastG[lastG.length - 1].it;
          const endMs = last.recordedAt + (last.meta.duration ?? last.probe.duration ?? 0) * 1000;
          const hhmm = (local: string) => local.slice(11, 16);
          const endLocal = (() => { const dd = new Date(endMs); return `${pad2(dd.getHours())}:${pad2(dd.getMinutes())}`; })();
          let place: Place | undefined;
          const sug = places[d];
          if (sug?.placeId) place = await db.places.get(sug.placeId);
          else if (sug?.hit) { try { place = await savePlaceFromHit(sug.hit, lang); } catch { /* offline: leave empty */ } }
          const s = blankSession(d, {
            discipline: lastTraining.discipline || 'GS', sessionType: lastTraining.sessionType || 'gates', coach: lastTraining.coach, group: lastTraining.group,
            equipmentIds: lastTraining.equipmentIds || [], placeId: place?.id, place: place ? snap(place) : undefined, start: hhmm(first.recordedLocal),
            end: endMs > first.recordedAt ? (d === first.recordedLocal.slice(0, 10) ? endLocal : undefined) : undefined,
          });
          await db.sessions.put(s);
          sid = s.id;
        } else if (target !== 'none') sid = target;
        let n = sid ? (await db.runs.where('sessionId').equals(sid).toArray()).reduce((m, r) => Math.max(m, r.n), 0) : 0;
        let nv = 0;
        for (const g of runGroups) {
          const runId = sid ? uid() : undefined;
          const ids: string[] = [];
          for (const [i, r] of g.entries()) {
            const v = await storeVideo(r.it, { sessionId: sid, runId, angle: g.length > 1 ? String.fromCharCode(65 + i) : undefined });
            ids.push(v.id); nv++;
            setProgress({ done: ++done, total });
          }
          if (sid && runId) {
            const run: Run = { id: runId, sessionId: sid, n: ++n, videoIds: ids, recordedAt: g[0].it.recordedAt, splits: [], status: 'finished', mistakes: [], strengths: [], equipmentIds: [], createdAt: now(), updatedAt: now() };
            await db.runs.put(run);
          }
        }
        if (sid) { const s = await db.sessions.get(sid); if (s) await save(db.sessions, s); }
        res.push({ date: d, sessionId: sid, videos: nv, runs: sid ? runGroups.length : 0 });
      }
      setResult(res);
      setStage('done');
    } catch (e) {
      toast.error(t('Saving stopped (is the device storage full?): ', 'Zapis przerwany (pełna pamięć urządzenia?): ') + String((e as Error).message || e));
      setResult(res);
      setStage('done');
    }
  };

  const title = stage === 'preview' ? t(`Import ${rows.length} videos`, `Import filmów: ${rows.length}`) : stage === 'done' ? t('Import finished', 'Import zakończony') : t('Import videos', 'Import filmów');
  return (
    <Sheet open={open} onOpenChange={(o) => { if (stage === 'saving') return; onOpenChange(o); }} size="xl" title={title}
      description={stage === 'preview' ? t('Grouped by recording day and sorted by time. Check, then confirm.', 'Pogrupowane wg dnia nagrania i posortowane. Sprawdź i potwierdź.') : undefined}
      footer={stage === 'preview' ? (
        <>
          <span className="mr-auto self-center text-[12.5px] text-text-3">{t(`${included.length} of ${rows.length} selected · ${fmtBytes(totalBytes)}`, `Wybrano ${included.length} z ${rows.length} · ${fmtBytes(totalBytes)}`)}</span>
          <Button onClick={() => onOpenChange(false)}>{t('Cancel', 'Anuluj')}</Button>
          <Button variant="primary" onClick={confirm} disabled={!included.length}><Check className="h-4 w-4" />{t('Import', 'Importuj')}</Button>
        </>
      ) : stage === 'done' ? <Button variant="primary" onClick={() => onOpenChange(false)}>{t('Done', 'Gotowe')}</Button> : undefined}>
      {stage === 'pick' ? (
        <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); analyze([...e.dataTransfer.files]); }}
          className={cn('flex flex-col items-center gap-4 rounded-3xl border-2 border-dashed px-6 py-12 text-center', drag ? 'border-accent bg-accent-soft' : 'border-line-strong')}>
          <Upload className="h-9 w-9 text-accent" aria-hidden />
          <div>
            <div className="text-[17px] font-semibold">{t('Choose all the videos from your training day', 'Wybierz wszystkie filmy z dnia treningowego')}</div>
            <p className="mx-auto mt-1 max-w-md text-[13.5px] text-text-2">{t('From your iPhone photo library, computer or tablet. RaceDiary reads when each was filmed, sorts them into days and runs, and shows you a preview first. Videos stay on this device; nothing is uploaded unless you turn on cloud backup.', 'Z galerii iPhone’a, komputera lub tabletu. RaceDiary odczyta, kiedy nagrano każdy film, ułoży je w dni i przejazdy i najpierw pokaże podgląd. Filmy zostają na urządzeniu; nic nie jest wysyłane bez włączenia kopii w chmurze.')}</p>
          </div>
          <Button variant="primary" size="lg" onClick={() => input.current?.click()}><VideoIcon className="h-5 w-5" />{t('Choose videos', 'Wybierz filmy')}</Button>
          <input ref={input} type="file" accept="video/*,.mov,.mp4,.m4v" multiple hidden onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) analyze(f); }} />
          <p className="text-[12px] text-text-3">MP4 · MOV · HEVC · H.264 · 4K · {t('slow motion', 'zwolnione')} · {t('portrait and landscape', 'pion i poziom')}</p>
        </div>
      ) : stage === 'reading' || stage === 'saving' ? (
        <div className="flex flex-col items-center gap-4 py-14 text-center">
          <Spinner className="h-7 w-7" />
          <div className="text-[15px] font-semibold">{stage === 'reading' ? t('Reading dates, places and thumbnails…', 'Odczytuję daty, miejsca i miniatury…') : t('Saving videos on this device…', 'Zapisuję filmy na urządzeniu…')}</div>
          <div className="h-2 w-64 overflow-hidden rounded-full bg-card-3"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} /></div>
          <div className="num text-sm text-text-2">{progress.done} / {progress.total}</div>
          {stage === 'saving' ? <p className="text-[12px] text-text-3">{t('Keep this page open until it finishes.', 'Nie zamykaj strony do końca zapisu.')}</p> : null}
        </div>
      ) : stage === 'done' ? (
        <div className="space-y-2">
          {result.map((r) => (
            <div key={r.date} className="flex items-center justify-between gap-3 rounded-2xl bg-card-2 p-3">
              <div>
                <div className="font-semibold">{fmtLongDate(r.date, locale)}</div>
                <div className="text-sm text-text-2">{t(`${r.videos} videos`, `Filmy: ${r.videos}`)}{r.runs ? t(` · ${r.runs} runs`, ` · przejazdy: ${r.runs}`) : t(' · in the library only', ' · tylko w bibliotece')}</div>
              </div>
              {r.sessionId ? <Link href={`/day/?d=${r.date}#s-${r.sessionId}`} onClick={() => onOpenChange(false)} className="text-sm font-semibold text-accent">{t('Open day', 'Otwórz dzień')} →</Link> : null}
            </div>
          ))}
          {!result.length ? <p className="text-sm text-text-2">{t('Nothing was imported.', 'Nic nie zaimportowano.')}</p> : null}
        </div>
      ) : (
        <div className="space-y-5">
          <Switch id="imp-angles" checked={angles} onChange={setAngles} label={t('Videos filmed at the same moment are camera angles of one run', 'Filmy z tej samej chwili to ujęcia jednego przejazdu')} desc={t('Within 25 seconds of each other.', 'Do 25 sekund różnicy.')} />
          {groups.map(([d, rs]) => {
            const runGroups = runsOf(rs);
            const sug = places[d];
            const ss = daySessions[d] || [];
            const fileDates = rs.some((r) => r.it.dateSource === 'file');
            let runNo = 0;
            return (
              <section key={d} className="rounded-3xl border border-line bg-card-2/50 p-3 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-[16px] font-semibold"><CalendarDays className="h-4 w-4 text-accent" />{fmtLongDate(d, locale)}</div>
                    <div className="mt-0.5 text-[13px] text-text-2">
                      {t(`${rs.filter((r) => r.include).length} videos → ${runGroups.length} runs`, `${rs.filter((r) => r.include).length} filmów → ${runGroups.length} przejazdów`)}
                      {sug?.name ? <> · <MapPin className="inline h-3.5 w-3.5" /> {flag(sug.cc)} {sug.name} {sug.distanceKm != null ? `(${t('from GPS', 'z GPS')}, ${sug.distanceKm.toFixed(1)} km)` : ''}</> : null}
                    </div>
                    {fileDates ? <div className="mt-1 flex items-center gap-1 text-[12px] text-warn"><TriangleAlert className="h-3.5 w-3.5" />{t('Some videos have no recording date inside; the file date is used. Check it below.', 'Część filmów nie ma daty nagrania; użyto daty pliku. Sprawdź poniżej.')}</div> : null}
                  </div>
                  <label className="min-w-[220px] text-[13px]">
                    <span className="mb-1 block text-text-2">{t('Add to', 'Dodaj do')}</span>
                    <Select value={targets[d] || 'new'} onChange={(e) => setTargets({ ...targets, [d]: e.target.value })}>
                      {ss.map((s) => <option key={s.id} value={s.id}>{s.start ? `${s.start} · ` : ''}{s.kind === 'competition' ? (s.comp?.name || t('Competition', 'Zawody')) : label(lang, DISC[s.discipline].name)}{s.place ? ` · ${s.place.name}` : ''}</option>)}
                      <option value="new">{t('New training session', 'Nowy trening')}</option>
                      <option value="none">{t('Library only (no session)', 'Tylko biblioteka (bez treningu)')}</option>
                    </Select>
                  </label>
                </div>
                <div className="mt-3 space-y-1.5">
                  {rs.map((r, i) => {
                    const prev = rs.slice(0, i).filter((x) => x.include).pop();
                    const sameRun = r.include && angles && prev && sameMoment({ recordedAt: prev.it.recordedAt }, { recordedAt: r.it.recordedAt });
                    if (r.include && !sameRun) runNo++;
                    const dur = r.it.meta.duration ?? r.it.probe.duration;
                    return (
                      <div key={r.it.key} className={cn('flex items-center gap-2.5 rounded-2xl border p-2', !r.include ? 'border-line opacity-55' : r.it.duplicateOf ? 'border-gold/40 bg-gold-soft' : 'border-line bg-card')}>
                        <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--accent)]" checked={r.include} onChange={(e) => setRow(r.it.key, { include: e.target.checked })} aria-label={t('Include', 'Uwzględnij')} />
                        <span className={cn('num flex h-8 w-12 shrink-0 items-center justify-center rounded-lg text-[12px] font-bold', r.include ? 'bg-accent-soft text-accent' : 'bg-card-3 text-text-3')}>
                          {r.include ? (sameRun ? <Layers className="h-4 w-4" /> : `#${runNo}`) : '–'}
                        </span>
                        <ThumbFromBlob blob={r.it.probe.thumb} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13.5px] font-semibold">{r.it.file.name}</div>
                          <div className="text-[12px] text-text-3">
                            {r.it.recordedLocal.slice(11, 19)}{dur ? ` · ${fmtDuration(dur)}` : ''}{r.it.probe.width ? ` · ${r.it.probe.width}×${r.it.probe.height}` : ''}{r.it.meta.fps ? ` · ${Math.round(r.it.meta.fps)} fps` : ''}{r.it.meta.codec ? ` · ${r.it.meta.codec}` : ''} · {fmtBytes(r.it.file.size)}
                          </div>
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            {sameRun ? <Badge tone="blue">{t('Second camera angle', 'Drugie ujęcie')}</Badge> : null}
                            {r.it.meta.slowMotion ? <Badge tone="blue">{t('Slow motion', 'Zwolnione tempo')}</Badge> : null}
                            {r.it.duplicateOf ? <Badge tone="gold">{r.it.duplicateOf === 'batch' ? t('Duplicate in this selection', 'Duplikat w tym wyborze') : t('Already in your library', 'Już w bibliotece')}</Badge> : null}
                            {!r.it.probe.playable ? <Badge tone="red">{t('This browser cannot play it; it will be kept as the original file', 'Ta przeglądarka go nie odtworzy; zostanie zachowany oryginał')}</Badge> : null}
                            {r.it.dateSource === 'file' ? <Input type="date" value={r.date} onChange={(e) => e.target.value && setRow(r.it.key, { date: e.target.value })} className="h-7 w-auto px-2 text-[12px]" aria-label={t('Recording date', 'Data nagrania')} /> : null}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </Sheet>
  );
}
