'use client';
import { useLiveQuery } from 'dexie-react-hooks';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import {
  ArrowUpRight, Bookmark, Camera, ChevronLeft, ChevronRight, Circle, Columns2, Crop, Download, Eraser, Hand, ImageDown, Info, Maximize, MessageSquareText,
  Minimize, Minus, MoveHorizontal, MoveVertical, Pause, Pencil, Play, Redo2, Repeat, RotateCw, Sparkles, Square, Star, StepBack, StepForward, Trash, Triangle,
  Undo2, Volume2, VolumeX, ZoomIn, ZoomOut, Scan, Wand2, LoaderCircle,
} from 'lucide-react';
import { db, deleteVideo, now, save, uid } from '@/lib/db';
import type { Annotation, Frame, Run, Session, Shape, Video } from '@/lib/types';
import { usePrefs } from '@/lib/i18n';
import { useBlobUrl, useVideoSrc } from '@/lib/hooks';
import { useCloudStatus } from '@/lib/cloud/status';
import { downloadVideoToDevice, queueVideoUploads, removeLocalVideoCopy, uploadErrorText, useUploadProgress } from '@/lib/cloud/media';
import { cn, download, fmtBytes, fmtDate, fmtDateTime, fmtDuration } from '@/lib/util';
import { PALETTE, WIDTHS, captureFrame, type Tool } from '@/lib/draw';
import { moveVideo } from '@/lib/video';
import { codecName } from '@/lib/mp4meta';
import { sessionTitle } from './session-bits';
import { VideoStage, type StageHandle } from './video-stage';
import { Badge, Button, Empty, Input, Menu, Select, Segmented, Spinner, Switch, Textarea, useConfirm, btnClass } from './ui';

export const SPEEDS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
export const clock = (t: number) => {
  if (!isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
};
type Op = { before: Annotation | null; after: Annotation | null };

export const TOOL_ICONS: { tool: Tool; icon: ReactNode; en: string; pl: string }[] = [
  { tool: 'pan', icon: <Hand className="h-4 w-4" />, en: 'Move and zoom', pl: 'Przesuwanie i zoom' },
  { tool: 'line', icon: <Minus className="h-4 w-4 -rotate-45" />, en: 'Line', pl: 'Linia' },
  { tool: 'free', icon: <Pencil className="h-4 w-4" />, en: 'Freehand', pl: 'Odręcznie' },
  { tool: 'arrow', icon: <ArrowUpRight className="h-4 w-4" />, en: 'Arrow', pl: 'Strzałka' },
  { tool: 'circle', icon: <Circle className="h-4 w-4" />, en: 'Circle', pl: 'Okrąg' },
  { tool: 'rect', icon: <Square className="h-4 w-4" />, en: 'Rectangle', pl: 'Prostokąt' },
  { tool: 'angle', icon: <Triangle className="h-4 w-4" />, en: 'Angle (3 taps)', pl: 'Kąt (3 dotknięcia)' },
  { tool: 'vline', icon: <MoveVertical className="h-4 w-4" />, en: 'Vertical reference line', pl: 'Pionowa linia odniesienia' },
  { tool: 'hline', icon: <MoveHorizontal className="h-4 w-4" />, en: 'Horizontal reference line', pl: 'Pozioma linia odniesienia' },
  { tool: 'eraser', icon: <Eraser className="h-4 w-4" />, en: 'Eraser', pl: 'Gumka' },
];

export function ToolButton({ active, onClick, title, children, disabled, className }: { active?: boolean; onClick: () => void; title: string; children: ReactNode; disabled?: boolean; className?: string }) {
  return (
    <button type="button" title={title} aria-label={title} aria-pressed={active} disabled={disabled} onClick={onClick}
      className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white/85 transition hover:bg-white/10 disabled:opacity-35', active && 'bg-white text-black hover:bg-white', className)}>
      {children}
    </button>
  );
}

/** Colour and thickness pickers for the drawing bars. */
export function PenPicker({ color, setColor, width, setWidth }: { color: string; setColor: (c: string) => void; width: number; setWidth: (w: number) => void }) {
  const { t } = usePrefs();
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {PALETTE.map((c) => (
        <button key={c} type="button" onClick={() => setColor(c)} aria-label={t('Colour', 'Kolor') + ' ' + c} aria-pressed={color === c}
          className={cn('h-6 w-6 rounded-full border-2 transition', color === c ? 'border-white scale-110' : 'border-transparent')} style={{ background: c }} />
      ))}
      <select value={width} onChange={(e) => setWidth(Number(e.target.value))} aria-label={t('Line thickness', 'Grubość linii')}
        className="h-8 rounded-lg border border-white/15 bg-black/40 px-1.5 text-xs text-white outline-none">
        {WIDTHS.map((w) => <option key={w} value={w}>{w}px</option>)}
      </select>
    </div>
  );
}

/** Keeps a video's current time in React state (throttled while playing) and exposes playback helpers. */
export function useVideoClock(get: () => HTMLVideoElement | null, deps: unknown[], onFrame?: (t: number) => void) {
  const [ct, setCt] = useState(0);
  const [dur, setDur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const cb = useRef(onFrame);
  cb.current = onFrame;
  useEffect(() => {
    const el = get();
    if (!el) return;
    let raf = 0, last = 0;
    const tick = (ts: number) => {
      cb.current?.(el.currentTime);
      if (ts - last > 80) { last = ts; setCt(el.currentTime); }
      raf = requestAnimationFrame(tick);
    };
    const onPlay = () => { setPlaying(true); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); };
    const onPause = () => { setPlaying(false); cancelAnimationFrame(raf); setCt(el.currentTime); cb.current?.(el.currentTime); };
    const onSeek = () => { setCt(el.currentTime); cb.current?.(el.currentTime); };
    const onMeta = () => { if (isFinite(el.duration)) setDur(el.duration); };
    el.addEventListener('play', onPlay); el.addEventListener('pause', onPause); el.addEventListener('ended', onPause);
    el.addEventListener('seeked', onSeek); el.addEventListener('timeupdate', onSeek); el.addEventListener('loadedmetadata', onMeta); el.addEventListener('durationchange', onMeta);
    onMeta();
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('play', onPlay); el.removeEventListener('pause', onPause); el.removeEventListener('ended', onPause);
      el.removeEventListener('seeked', onSeek); el.removeEventListener('timeupdate', onSeek); el.removeEventListener('loadedmetadata', onMeta); el.removeEventListener('durationchange', onMeta);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { ct, dur, playing, setCt };
}

/** Set a playback rate; returns false when the browser refuses it (then the caller steps frames itself). */
export function trySetRate(el: HTMLVideoElement | null, r: number) {
  if (!el) return true;
  try { el.playbackRate = r; return Math.abs(el.playbackRate - r) < 0.001; } catch { return false; }
}

export function Player() {
  const sp = useSearchParams();
  const id = sp.get('v') || '';
  const { t } = usePrefs();
  const v = useLiveQuery(async (): Promise<Video | null> => (id ? (await db.videos.get(id)) ?? null : null), [id]);
  if (v === undefined) return <div className="flex justify-center py-24"><Spinner /></div>;
  if (!v) return <Empty className="mt-10" title={t('Video not found', 'Nie znaleziono filmu')} text={t('It may have been deleted.', 'Mógł zostać usunięty.')} action={<Link href="/videos/" className={btnClass('primary')}>{t('Video library', 'Biblioteka filmów')}</Link>} />;
  return <PlayerInner key={v.id} v={v} />;
}

function PlayerInner({ v }: { v: Video }) {
  const { t, lang, locale } = usePrefs();
  const router = useRouter();
  const confirm = useConfirm();
  const { src, where } = useVideoSrc(v);
  const blobMissing = where === 'none';
  const cloud = useCloudStatus();
  const upProgress = useUploadProgress().get(v.id);
  const [fetching, setFetching] = useState<number | null>(null);
  const stage = useRef<StageHandle>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const timeLabel = useRef<HTMLSpanElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const vid = useCallback(() => stage.current?.video ?? null, []);
  const fps = v.fps && v.fps > 1 && v.fps < 1000 ? v.fps : 30;
  const frame = 1 / fps;

  const [tool, setToolState] = useState<Tool>('pan');
  const [color, setColor] = useState(PALETTE[0]);
  const [width, setWidth] = useState(3);
  const [hold, setHold] = useState(2);
  const [speed, setSpeed] = useState(1);
  const [muted, setMuted] = useState(true);
  const [ab, setAb] = useState<{ a?: number; b?: number }>({});
  const [loop, setLoop] = useState(false);
  const [full, setFull] = useState(false);
  const [error, setError] = useState(false);
  const [undo, setUndo] = useState<Op[]>([]);
  const [redo, setRedo] = useState<Op[]>([]);
  const [manualPlaying, setManualPlaying] = useState(false);
  const realFs = useRef(false);
  const st = useRef({ ab, loop, speed, manual: false });
  st.current = { ...st.current, ab, loop, speed };
  const timer = useRef<number | null>(null);

  const anns = useLiveQuery(async (): Promise<Annotation[]> => db.annotations.where('videoId').equals(v.id).sortBy('t'), [v.id], [] as Annotation[]);
  const frames = useLiveQuery(async (): Promise<Frame[]> => (await db.frames.where('videoId').equals(v.id).toArray()).sort((a, b) => a.t - b.t), [v.id], [] as Frame[]);
  const session = useLiveQuery(async (): Promise<Session | null> => (v.sessionId ? (await db.sessions.get(v.sessionId)) ?? null : null), [v.sessionId], null);
  const siblings = useLiveQuery(async (): Promise<Video[]> => {
    const list = v.sessionId ? await db.videos.where('sessionId').equals(v.sessionId).toArray() : await db.videos.filter((x) => !x.sessionId).toArray();
    const runs = v.sessionId ? await db.runs.where('sessionId').equals(v.sessionId).toArray() : [];
    const rn = new Map(runs.map((r) => [r.id, r.n]));
    return list.sort((a, b) => (rn.get(a.runId || '') ?? 999) - (rn.get(b.runId || '') ?? 999) || (a.recordedAt ?? 0) - (b.recordedAt ?? 0) || a.name.localeCompare(b.name));
  }, [v.sessionId], [] as Video[]);
  const idx = siblings.findIndex((x) => x.id === v.id);

  const onFrame = useCallback((time: number) => {
    const el = vid();
    if (timeLabel.current) timeLabel.current.textContent = clock(time);
    if (progress.current && el && el.duration) progress.current.style.width = `${(time / el.duration) * 100}%`;
    const { ab: r, loop: lp } = st.current;
    if (el && lp && r.b != null && time >= r.b - 0.01 && !el.paused) el.currentTime = r.a ?? 0;
  }, [vid]);
  const { ct, dur: elDur, playing: elPlaying } = useVideoClock(vid, [src, error], onFrame);
  const dur = elDur || v.duration || 0;
  const playing = elPlaying || manualPlaying;

  const stopManual = () => { if (timer.current != null) { clearInterval(timer.current); timer.current = null; } setManualPlaying(false); };
  useEffect(() => () => stopManual(), []);
  const pause = () => { stopManual(); vid()?.pause(); };
  const play = () => {
    const el = vid();
    if (!el) return;
    const { ab: r, loop: lp } = st.current;
    if (el.ended || el.currentTime >= (el.duration || 0) - 0.02 || (lp && r.b != null && el.currentTime >= r.b)) el.currentTime = lp ? r.a ?? 0 : 0;
    if (st.current.manual) {
      stopManual();
      setManualPlaying(true);
      timer.current = window.setInterval(() => {
        const { ab: rr, loop: l2 } = st.current;
        const n = el.currentTime + frame;
        if (l2 && rr.b != null && n >= rr.b) el.currentTime = rr.a ?? 0;
        else if (n >= el.duration) { el.currentTime = el.duration; stopManual(); }
        else el.currentTime = n;
      }, (1000 * frame) / st.current.speed);
      return;
    }
    trySetRate(el, st.current.speed);
    el.play().catch(() => {});
  };
  const toggle = () => (playing ? pause() : play());
  const seek = (time: number) => { const el = vid(); if (!el) return; el.currentTime = Math.max(0, Math.min(el.duration || dur, time)); onFrame(el.currentTime); };
  const step = (n: number) => { pause(); const el = vid(); if (!el) return; seek((Math.round(el.currentTime * fps) + n) / fps + 0.0005); };
  const setRate = (r: number) => {
    const wasPlaying = playing;
    if (wasPlaying) pause();
    setSpeed(r);
    st.current.speed = r;
    st.current.manual = !trySetRate(vid(), r);
    if (wasPlaying) setTimeout(play, 0);
  };
  useEffect(() => { st.current.manual = !trySetRate(vid(), speed); /* re-apply after the source loads */ }, [src]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = vid(); if (el) el.muted = muted; }, [muted, src, vid]);

  const setTool = (x: Tool) => { setToolState(x); if (x !== 'pan') pause(); };

  // drawings visible at the current time; the one exactly at this frame is the one being edited
  const eps = 0.5 / fps + 0.001;
  const drawings = anns.filter((a) => a.kind === 'drawing');
  const visible = drawings.filter((a) => ct >= a.t - eps && (a.dur <= 0 || ct < a.t + a.dur));
  const editable = !playing ? drawings.find((a) => Math.abs(a.t - ct) <= eps) : undefined;
  const visShapes = visible.flatMap((a) => (a.shapes || []).map((s, i) => ({ s, a, i })));

  const pushOp = (op: Op) => { setUndo((u) => [...u.slice(-60), op]); setRedo([]); };
  const put = async (a: Annotation | null, other: Annotation | null) => { if (a) await save(db.annotations, a); else if (other) await db.annotations.delete(other.id); };
  const commit = async (s: Shape) => {
    const el = vid();
    const at = el ? el.currentTime : ct;
    const cur = drawings.find((a) => Math.abs(a.t - at) <= eps);
    if (cur) {
      const after = { ...cur, shapes: [...(cur.shapes || []), s] };
      await put(after, null); pushOp({ before: cur, after });
    } else {
      const after: Annotation = { id: uid(), videoId: v.id, t: at, dur: hold, kind: 'drawing', shapes: [s], author: 'athlete', createdAt: now(), updatedAt: now(), demo: v.demo };
      await put(after, null); pushOp({ before: null, after });
    }
  };
  const erase = async (i: number) => {
    const x = visShapes[i];
    if (!x) return;
    const shapes = (x.a.shapes || []).filter((_, j) => j !== x.i);
    const after = shapes.length ? { ...x.a, shapes } : null;
    await put(after, x.a); pushOp({ before: x.a, after });
  };
  const doUndo = async () => { const op = undo[undo.length - 1]; if (!op) return; await put(op.before, op.after); setUndo((u) => u.slice(0, -1)); setRedo((r) => [...r, op]); };
  const doRedo = async () => { const op = redo[redo.length - 1]; if (!op) return; await put(op.after, op.before); setRedo((r) => r.slice(0, -1)); setUndo((u) => [...u, op]); };
  const clearHere = async () => { if (!editable) return; await put(null, editable); pushOp({ before: editable, after: null }); };
  const changeHold = async (h: number) => { setHold(h); if (editable) { const after = { ...editable, dur: h }; await put(after, null); pushOp({ before: editable, after }); } };

  const rotate = () => save(db.videos, { ...v, viewRotation: (((v.viewRotation || 0) + 90) % 360) });
  const setCrop = (c?: Video['crop']) => { save(db.videos, { ...v, crop: c }); setToolState('pan'); };

  const snap = async (withDrawings: boolean) => {
    const el = vid();
    if (!el) return;
    pause();
    const blob = await captureFrame(el, withDrawings ? visShapes.map((x) => x.s) : [], { crop: v.crop, rotation: v.viewRotation, cssWidth: stage.current?.frameWidth() });
    if (!blob) { toast.error(t('Could not capture this frame.', 'Nie udało się zapisać klatki.')); return; }
    const f: Frame = { id: uid(), videoId: v.id, t: el.currentTime, name: `${v.name} ${clock(el.currentTime)}${withDrawings ? ' ✎' : ''}`, createdAt: now(), updatedAt: now(), demo: v.demo };
    await db.blobs.put({ id: 'frame:' + f.id, blob, kind: 'frame', createdAt: now() });
    await save(db.frames, f);
    toast.success(withDrawings ? t('Screenshot with drawings saved', 'Zrzut z rysunkami zapisany') : t('Frame saved', 'Klatka zapisana'), {
      action: { label: t('Download', 'Pobierz'), onClick: () => download(blob, `${f.name.replace(/[^\w\d.-]+/g, '_')}.png`) },
    });
  };

  const toggleFull = async () => {
    if (full) {
      setFull(false);
      if (realFs.current && document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      realFs.current = false;
      return;
    }
    setFull(true);
    const el = wrap.current;
    if (el?.requestFullscreen && document.fullscreenEnabled) { try { await el.requestFullscreen(); realFs.current = true; } catch { realFs.current = false; } }
  };
  useEffect(() => {
    const f = () => { if (!document.fullscreenElement && realFs.current) { realFs.current = false; setFull(false); } };
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);

  // keyboard shortcuts
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
    const k = e.key;
    if (k === ' ') { e.preventDefault(); toggle(); }
    else if (k === 'ArrowRight') { e.preventDefault(); if (e.shiftKey) seek(ct + 1); else step(1); }
    else if (k === 'ArrowLeft') { e.preventDefault(); if (e.shiftKey) seek(ct - 1); else step(-1); }
    else if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); }
    else if (k === ']') setRate(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(speed) + 1)]);
    else if (k === '[') setRate(SPEEDS[Math.max(0, SPEEDS.indexOf(speed) - 1)]);
    else if (k === 'a') setAb((r) => ({ ...r, a: ct }));
    else if (k === 'b') setAb((r) => ({ ...r, b: ct }));
    else if (k === 'l') setLoop((x) => !x);
    else if (k === 'f') toggleFull();
    else if (k === 'm') addMarker('bookmark');
    else if (k === 'Escape' && full) toggleFull();
  };
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);

  const addMarker = async (kind: 'bookmark' | 'comment', text?: string, author: Annotation['author'] = 'athlete') => {
    const el = vid();
    const at = el ? el.currentTime : ct;
    const n = anns.filter((a) => a.kind === 'bookmark').length + 1;
    const a: Annotation = { id: uid(), videoId: v.id, t: at, dur: 0, kind, text: text ?? (kind === 'bookmark' ? `${t('Bookmark', 'Zakładka')} ${n}` : ''), author, createdAt: now(), updatedAt: now(), demo: v.demo };
    await save(db.annotations, a);
    if (kind === 'bookmark') toast.success(t('Bookmark added at ', 'Zakładka dodana w ') + clock(at));
  };

  const download0 = async () => {
    const b = (await db.blobs.get('orig:' + v.id)) || (await db.blobs.get(v.id));
    if (b) download(b.blob, v.fileName || `${v.name}.mp4`);
  };
  const remove = async () => {
    if (!(await confirm({ title: t('Delete this video?', 'Usunąć ten film?'), body: t('The video file, its drawings, comments and saved frames are deleted from this device (and from the cloud copy when you sync).', 'Plik, rysunki, komentarze i zapisane klatki zostaną usunięte z tego urządzenia (i z chmury przy synchronizacji).'), danger: true, confirm: t('Delete', 'Usuń') }))) return;
    await deleteVideo(v.id);
    toast.success(t('Video deleted', 'Film usunięty'));
    router.push(session ? `/day/?d=${session.date}` : '/videos/');
  };

  const back = session ? `/day/?d=${session.date}` : '/videos/';
  const markers = anns.filter((a) => a.kind !== 'drawing' || (a.shapes || []).length);
  const holdOpts = [1, 2, 3, 5, 0];

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-3 flex items-center gap-2">
        <Link href={back} className={btnClass('secondary', 'icon-sm')} aria-label={t('Back', 'Wstecz')}><ChevronLeft className="h-4 w-4" /></Link>
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 truncate text-[17px] font-bold tracking-tight"><span className="truncate">{v.name}</span>
            {fetching != null ? <Badge tone="blue">{t('Downloading', 'Pobieranie')} {Math.round(fetching * 100)}%</Badge>
              : upProgress != null ? <Badge tone="blue">{t('Uploading', 'Wysyłanie')} {Math.round(upProgress * 100)}%</Badge>
              : v.cloud?.state === 'done' ? <Badge tone="green">{where === 'cloud' ? t('Playing from cloud', 'Z chmury') : t('In cloud', 'W chmurze')}</Badge>
              : v.cloud?.state === 'error' ? <Badge tone="red" title={uploadErrorText(v.cloud.error, t)}>{t('Upload failed', 'Błąd wysyłania')}</Badge>
              : v.cloud?.state === 'queued' || v.cloud?.state === 'paused' ? <Badge tone="gray">{v.cloud.state === 'paused' ? t('Upload paused', 'Wstrzymano') : t('Waiting to upload', 'Czeka na wysłanie')}</Badge> : null}
          </h1>
          <p className="truncate text-xs text-text-2">
            {session ? <>{fmtDate(session.date, locale)} · {sessionTitle(session, lang)}</> : t('Library (no session)', 'Biblioteka (bez treningu)')}
            {v.recordedAt ? <> · {fmtDateTime(v.recordedAt, locale)}</> : null}
          </p>
        </div>
        <button type="button" onClick={() => save(db.videos, { ...v, favorite: !v.favorite })} className={btnClass('secondary', 'icon-sm')} aria-pressed={!!v.favorite} aria-label={t('Favorite', 'Ulubiony')}>
          <Star className={cn('h-4 w-4', v.favorite && 'fill-gold text-gold')} />
        </button>
        {siblings.length > 1 ? (
          <div className="flex items-center gap-1">
            <button type="button" disabled={idx <= 0} onClick={() => router.push(`/player/?v=${siblings[idx - 1].id}`)} className={btnClass('secondary', 'icon-sm')} aria-label={t('Previous video', 'Poprzedni film')}><ChevronLeft className="h-4 w-4" /></button>
            <span className="num w-10 text-center text-xs text-text-2">{idx + 1}/{siblings.length}</span>
            <button type="button" disabled={idx < 0 || idx >= siblings.length - 1} onClick={() => router.push(`/player/?v=${siblings[idx + 1].id}`)} className={btnClass('secondary', 'icon-sm')} aria-label={t('Next video', 'Następny film')}><ChevronRight className="h-4 w-4" /></button>
          </div>
        ) : null}
        <Menu label={t('More', 'Więcej')} items={[
          { label: t('Compare with another video', 'Porównaj z innym filmem'), icon: <Columns2 className="h-4 w-4" />, onSelect: () => router.push(`/compare/?a=${v.id}`) },
          { label: t('AI video analysis', 'Analiza AI filmu'), icon: <Sparkles className="h-4 w-4" />, onSelect: () => router.push(`/assistant/?video=${v.id}`) },
          cloud.signedIn && !v.demo && where === 'device' && (!v.cloud || v.cloud.state === 'error' || v.cloud.state === 'paused') && { label: t('Upload to my cloud', 'Wyślij do mojej chmury'), icon: <ArrowUpRight className="h-4 w-4" />, onSelect: async () => { const n = await queueVideoUploads([v.id]); if (n) toast.success(t('Uploading. You can keep using the app.', 'Wysyłanie. Możesz dalej korzystać z aplikacji.')); } },
          cloud.signedIn && where === 'cloud' && { label: t('Keep a copy on this device', 'Zachowaj kopię na tym urządzeniu'), icon: <Download className="h-4 w-4" />, onSelect: async () => { setFetching(0); const ok = await downloadVideoToDevice(v, (p) => setFetching(p)); setFetching(null); toast[ok ? 'success' : 'error'](ok ? t('Saved on this device. It plays without internet now.', 'Zapisano na tym urządzeniu. Działa teraz bez internetu.') : t('Could not download the video.', 'Nie udało się pobrać filmu.')); } },
          where === 'device' && v.cloud?.state === 'done' && { label: t('Remove from this device (keep in cloud)', 'Usuń z tego urządzenia (zostaw w chmurze)'), icon: <Trash className="h-4 w-4" />, onSelect: async () => { if (await confirm({ title: t('Remove this device’s copy?', 'Usunąć kopię z tego urządzenia?'), body: t('The video stays in your cloud account and still plays when you are online.', 'Film zostaje na koncie w chmurze i nadal działa, gdy jesteś online.'), confirm: t('Remove copy', 'Usuń kopię') })) await removeLocalVideoCopy(v); } },
          where === 'device' && { label: t('Download original', 'Pobierz oryginał'), icon: <Download className="h-4 w-4" />, onSelect: download0 },
          { label: t('Delete video', 'Usuń film'), icon: <Trash className="h-4 w-4" />, onSelect: remove, danger: true },
        ]} />
      </div>

      <div ref={wrap} className={cn('flex flex-col overflow-hidden bg-black text-white', full ? 'fixed inset-0 z-[70]' : 'rounded-2xl')}>
        <div className={cn('relative', full ? 'min-h-0 flex-1' : 'h-[max(200px,calc(100dvh-375px))] md:h-[min(58vh,640px)]')}>
          {error ? (
            <Unplayable v={v} onDownload={download0} />
          ) : blobMissing && !src ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-white/80">
              <Info className="h-6 w-6" />
              <p>{v.cloud?.state === 'done'
                ? t('This video is in your cloud account. Sign in to watch it here.', 'Ten film jest na Twoim koncie w chmurze. Zaloguj się, aby go tu obejrzeć.')
                : v.cloud?.state === 'uploading' || v.cloud?.state === 'queued' || v.cloud?.state === 'paused'
                  ? t('This video is still uploading from the device it was recorded on. It appears here when the upload finishes.', 'Ten film wciąż wysyła się z urządzenia, na którym go dodano. Pojawi się tu po zakończeniu wysyłania.')
                  : t('The video file is not on this device. It was added on another device and has not been uploaded to the cloud.', 'Pliku filmu nie ma na tym urządzeniu. Dodano go na innym urządzeniu i nie wysłano do chmury.')}</p>
              <Link href={v.cloud?.state === 'done' ? '/account/' : '/cloud/'} className={btnClass('secondary', 'sm')}>{v.cloud?.state === 'done' ? t('Sign in', 'Zaloguj się') : t('Cloud storage', 'Chmura')}</Link>
            </div>
          ) : (
            <VideoStage ref={stage} src={src} tool={tool} color={color} width={width} shapes={visShapes.map((x) => x.s)} onCommit={commit} onErase={erase}
              rotation={v.viewRotation} crop={v.crop} onCropDone={(c) => setCrop(c)} muted={muted} onError={() => setError(true)} />
          )}
          <div className="pointer-events-none absolute right-2 top-2 flex flex-col items-end gap-1">
            {speed !== 1 ? <span className="num rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] font-semibold">{speed}×</span> : null}
            {loop && ab.b != null ? <span className="num rounded-md bg-accent/80 px-1.5 py-0.5 text-[11px] font-semibold text-black">A–B</span> : null}
            {editable ? <span className="rounded-md bg-black/65 px-1.5 py-0.5 text-[11px]">{t('Drawing here', 'Rysunek tutaj')} · {editable.dur > 0 ? `${editable.dur} s` : t('to the end', 'do końca')}</span> : null}
          </div>
        </div>

        {/* timeline */}
        <div className="px-3 pt-2">
          <div className="relative h-3">
            {dur ? markers.map((a) => (
              <button key={a.id} type="button" onClick={() => { pause(); seek(a.t); }} title={`${clock(a.t)} ${a.text || ''}`} aria-label={`${clock(a.t)} ${a.kind}`}
                className={cn('absolute top-0 h-3 w-2 -translate-x-1/2 rounded-sm', a.kind === 'bookmark' ? 'bg-gold' : a.kind === 'comment' ? (a.author === 'coach' ? 'bg-[#ff9f0a]' : 'bg-accent') : 'bg-white/80')}
                style={{ left: `${(a.t / dur) * 100}%` }} />
            )) : null}
          </div>
          <div className="relative h-7">
            <div className="absolute inset-x-0 top-[11px] h-1.5 rounded-full bg-white/15" />
            {dur && ab.a != null ? <div className="absolute top-[9px] h-2.5 rounded bg-accent/35" style={{ left: `${(ab.a / dur) * 100}%`, width: `${(((ab.b ?? dur) - ab.a) / dur) * 100}%` }} /> : null}
            <div ref={progress} className="absolute left-0 top-[11px] h-1.5 rounded-full bg-accent" style={{ width: dur ? `${(ct / dur) * 100}%` : 0 }} />
            <input type="range" min={0} max={dur || 0} step={0.001} value={Math.min(ct, dur || 0)} aria-label={t('Position in video', 'Pozycja w filmie')}
              onChange={(e) => { pause(); seek(Number(e.target.value)); }} className="absolute inset-x-0 top-0 h-7 w-full cursor-pointer appearance-none bg-transparent opacity-0" />
          </div>
        </div>

        {/* transport */}
        <div className="flex items-center gap-1 overflow-x-auto px-2 pb-1 scrollbar-none">
          <ToolButton onClick={() => step(-1)} title={t('Previous frame (←)', 'Poprzednia klatka (←)')}><StepBack className="h-4 w-4" /></ToolButton>
          <button type="button" onClick={toggle} aria-label={playing ? t('Pause', 'Pauza') : t('Play', 'Odtwórz')} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-black">
            {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
          </button>
          <ToolButton onClick={() => step(1)} title={t('Next frame (→)', 'Następna klatka (→)')}><StepForward className="h-4 w-4" /></ToolButton>
          <span className="num ml-1 shrink-0 text-xs text-white/85"><span ref={timeLabel}>{clock(ct)}</span><span className="text-white/45"> / {clock(dur)}</span></span>
          <span className="flex-1" />
          <select value={speed} onChange={(e) => setRate(Number(e.target.value))} aria-label={t('Playback speed', 'Prędkość odtwarzania')}
            className="num h-8 shrink-0 rounded-lg border border-white/15 bg-black/40 px-1.5 text-xs text-white outline-none">
            {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
          </select>
          <ToolButton onClick={() => setAb((r) => ({ ...r, a: ct, b: r.b != null && r.b <= ct ? undefined : r.b }))} active={ab.a != null} title={t('Set loop start A (a)', 'Początek pętli A (a)')}><span className="text-xs font-bold">A</span></ToolButton>
          <ToolButton onClick={() => { setAb((r) => ({ a: r.a != null && r.a < ct ? r.a : 0, b: ct })); setLoop(true); }} active={ab.b != null} title={t('Set loop end B (b)', 'Koniec pętli B (b)')}><span className="text-xs font-bold">B</span></ToolButton>
          <ToolButton onClick={() => { if (loop) { setLoop(false); setAb({}); } else setLoop(true); }} active={loop} title={loop ? t('Stop looping (clears A–B)', 'Wyłącz pętlę (czyści A–B)') : t('Loop (l)', 'Pętla (l)')}><Repeat className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => setMuted((m) => !m)} title={muted ? t('Sound on', 'Włącz dźwięk') : t('Mute', 'Wycisz')}>{muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</ToolButton>
          <ToolButton onClick={toggleFull} title={full ? t('Exit full screen', 'Wyjdź z pełnego ekranu') : t('Full screen (f)', 'Pełny ekran (f)')}>{full ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}</ToolButton>
        </div>

        {/* drawing and view tools */}
        <div className="flex items-center gap-1 overflow-x-auto border-t border-white/10 px-2 py-1.5 scrollbar-none">
          {TOOL_ICONS.map((x) => <ToolButton key={x.tool} active={tool === x.tool} onClick={() => setTool(x.tool)} title={lang === 'pl' ? x.pl : x.en}>{x.icon}</ToolButton>)}
          <span className="mx-1 h-6 w-px shrink-0 bg-white/15" />
          <PenPicker color={color} setColor={setColor} width={width} setWidth={setWidth} />
          <select value={editable ? editable.dur : hold} onChange={(e) => changeHold(Number(e.target.value))} aria-label={t('How long a drawing stays on screen', 'Jak długo rysunek jest widoczny')}
            className="h-8 shrink-0 rounded-lg border border-white/15 bg-black/40 px-1.5 text-xs text-white outline-none">
            {holdOpts.map((h) => <option key={h} value={h}>{h ? `${t('shows', 'widać')} ${h} s` : t('shows to the end', 'widać do końca')}</option>)}
          </select>
          <ToolButton onClick={doUndo} disabled={!undo.length} title={t('Undo', 'Cofnij')}><Undo2 className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={doRedo} disabled={!redo.length} title={t('Redo', 'Ponów')}><Redo2 className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={clearHere} disabled={!editable} title={t('Clear the drawing at this frame', 'Usuń rysunek z tej klatki')}><Trash className="h-4 w-4" /></ToolButton>
          <span className="mx-1 h-6 w-px shrink-0 bg-white/15" />
          <ToolButton onClick={() => stage.current?.zoomBy(1.4)} title={t('Zoom in', 'Przybliż')}><ZoomIn className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => stage.current?.zoomBy(1 / 1.4)} title={t('Zoom out', 'Oddal')}><ZoomOut className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => stage.current?.reset()} title={t('Fit to screen', 'Dopasuj')}><Scan className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={rotate} title={t('Rotate 90°', 'Obróć o 90°')}><RotateCw className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => (v.crop ? setCrop(undefined) : setTool('crop'))} active={tool === 'crop' || !!v.crop} title={v.crop ? t('Remove crop', 'Usuń kadrowanie') : t('Crop (drag a box)', 'Kadruj (zaznacz obszar)')}><Crop className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => snap(false)} title={t('Save this frame', 'Zapisz klatkę')}><Camera className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => snap(true)} title={t('Screenshot with drawings', 'Zrzut z rysunkami')}><ImageDown className="h-4 w-4" /></ToolButton>
        </div>
      </div>

      <p className="mt-2 hidden text-xs text-text-3 md:block">{t('Keys: space play/pause · ←/→ one frame · shift+←/→ one second · [ ] speed · a/b loop points · l loop · m bookmark · f full screen · ctrl+z undo', 'Klawisze: spacja start/pauza · ←/→ klatka · shift+←/→ sekunda · [ ] prędkość · a/b pętla · l pętla · m zakładka · f pełny ekran · ctrl+z cofnij')}</p>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_340px]">
        <NotesPanel v={v} anns={anns} ct={ct} onSeek={(x) => { pause(); seek(x); }} addMarker={addMarker} />
        <div className="space-y-4">
          <FramesPanel frames={frames} onSeek={(x) => { pause(); seek(x); }} snap={snap} />
          <InfoPanel v={v} session={session} onDownload={download0} />
        </div>
      </div>
    </div>
  );
}

function Unplayable({ v, onDownload }: { v: Video; onDownload: () => void }) {
  const { t } = usePrefs();
  const [busy, setBusy] = useState<number | null>(null);
  const convert = async () => {
    setBusy(0);
    try {
      const { transcodeStoredVideo } = await import('@/lib/transcode');
      await transcodeStoredVideo(v.id, (p) => setBusy(p));
      toast.success(t('Converted to MP4 (H.264). The original was kept as a download.', 'Przekonwertowano do MP4 (H.264). Oryginał można pobrać.'));
      location.reload();
    } catch (e) {
      toast.error(t('Conversion failed: ', 'Konwersja nie powiodła się: ') + (e instanceof Error ? e.message : String(e)));
      setBusy(null);
    }
  };
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <Info className="h-7 w-7 text-white/80" />
      <p className="max-w-md text-sm text-white/85">
        {t('This browser can\'t play this video', 'Ta przeglądarka nie może odtworzyć tego filmu')} {v.codec ? `(${codecName(v.codec)})` : ''}.{' '}
        {t('HEVC videos from iPhones play in Safari, but not in every browser on Windows or Android.', 'Filmy HEVC z iPhone’a działają w Safari, ale nie w każdej przeglądarce na Windows czy Androidzie.')}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="primary" onClick={convert} disabled={busy != null}>
          {busy != null ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
          {busy != null ? `${t('Converting', 'Konwersja')} ${Math.round(busy * 100)}%` : t('Convert to MP4 on this device', 'Konwertuj do MP4 na tym urządzeniu')}
        </Button>
        <Button onClick={onDownload}><Download className="h-4 w-4" />{t('Download original', 'Pobierz oryginał')}</Button>
      </div>
      <p className="max-w-md text-xs text-white/55">{t('Conversion runs in your browser (nothing is uploaded). It needs a one-time download of the converter (about 30 MB) and can take a few minutes for long or 4K videos.', 'Konwersja działa w przeglądarce (nic nie jest wysyłane). Wymaga jednorazowego pobrania konwertera (ok. 30 MB) i może potrwać kilka minut dla długich filmów lub 4K.')}</p>
    </div>
  );
}

function NotesPanel({ v, anns, ct, onSeek, addMarker }: { v: Video; anns: Annotation[]; ct: number; onSeek: (t: number) => void; addMarker: (k: 'bookmark' | 'comment', text?: string, author?: Annotation['author']) => Promise<void> }) {
  const { t } = usePrefs();
  const [text, setText] = useState('');
  const [author, setAuthor] = useState<'athlete' | 'coach'>('athlete');
  const [edit, setEdit] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const sorted = [...anns].sort((a, b) => a.t - b.t);
  const add = async () => { if (!text.trim()) return; await addMarker('comment', text.trim(), author); setText(''); };
  return (
    <section className="rounded-2xl bg-card p-4">
      <h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold"><MessageSquareText className="h-4 w-4 text-accent" />{t('Comments, bookmarks and drawings', 'Komentarze, zakładki i rysunki')}</h2>
      <div className="space-y-2">
        <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Comment at ', 'Komentarz w ') + clock(ct)} aria-label={t('Comment', 'Komentarz')} />
        <div className="flex flex-wrap items-center gap-2">
          <Segmented size="sm" value={author} onChange={setAuthor} options={[{ value: 'athlete', label: t('Me', 'Ja') }, { value: 'coach', label: t('Coach', 'Trener') }]} />
          <span className="flex-1" />
          <Button size="sm" onClick={() => addMarker('bookmark')}><Bookmark className="h-4 w-4" />{t('Bookmark', 'Zakładka')}</Button>
          <Button size="sm" variant="primary" onClick={add} disabled={!text.trim()}>{t('Add at ', 'Dodaj w ')}{clock(ct)}</Button>
        </div>
      </div>
      {sorted.length ? (
        <ul className="mt-4 divide-y divide-line">
          {sorted.map((a) => (
            <li key={a.id} className="flex items-start gap-3 py-2.5">
              <button type="button" onClick={() => onSeek(a.t)} className="num mt-0.5 shrink-0 rounded-md bg-card-2 px-1.5 py-0.5 text-xs font-semibold text-accent hover:bg-card-3">{clock(a.t)}</button>
              <div className="min-w-0 flex-1 text-sm">
                <div className="mb-0.5 flex items-center gap-1.5 text-xs text-text-2">
                  {a.kind === 'bookmark' ? <><Bookmark className="h-3.5 w-3.5 text-gold" />{t('Bookmark', 'Zakładka')}</> : a.kind === 'comment' ? <><MessageSquareText className="h-3.5 w-3.5" />{t('Comment', 'Komentarz')}</> : <><Pencil className="h-3.5 w-3.5" />{t('Drawing', 'Rysunek')} · {(a.shapes || []).length} · {a.dur > 0 ? `${a.dur} s` : t('to the end', 'do końca')}</>}
                  {a.author === 'coach' ? <Badge tone="gold">{a.authorName || t('Coach', 'Trener')}</Badge> : a.author === 'ai' ? <Badge tone="blue">AI</Badge> : null}
                </div>
                {edit === a.id ? (
                  <div className="flex gap-2">
                    <Input value={editText} onChange={(e) => setEditText(e.target.value)} autoFocus aria-label={t('Edit', 'Edytuj')} />
                    <Button size="sm" variant="primary" onClick={async () => { await save(db.annotations, { ...a, text: editText }); setEdit(null); }}>{t('Save', 'Zapisz')}</Button>
                  </div>
                ) : a.text ? <p className="whitespace-pre-wrap break-words">{a.text}</p> : null}
              </div>
              <Menu label={t('Options', 'Opcje')} items={[
                a.kind !== 'drawing' && { label: t('Edit', 'Edytuj'), onSelect: () => { setEdit(a.id); setEditText(a.text || ''); } },
                a.kind === 'comment' && !a.coachId && { label: a.author === 'coach' ? t('Mark as my comment', 'Oznacz jako mój') : t('Mark as coach comment', 'Oznacz jako trenera'), onSelect: () => save(db.annotations, { ...a, author: a.author === 'coach' ? 'athlete' : 'coach' }) },
                { label: t('Delete', 'Usuń'), danger: true, icon: <Trash className="h-4 w-4" />, onSelect: () => db.annotations.delete(a.id) },
              ]} />
            </li>
          ))}
        </ul>
      ) : <p className="mt-4 text-sm text-text-3">{t('Nothing yet. Pause on a moment, then draw on the video, add a comment or a bookmark. Drawings appear again at the same moment every time you play the video.', 'Jeszcze nic. Zatrzymaj film, rysuj, dodaj komentarz lub zakładkę. Rysunki pojawią się w tym samym momencie przy każdym odtworzeniu.')}</p>}
      {v.ai?.length ? (
        <div className="mt-4 rounded-xl bg-card-2 p-3 text-sm">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-text-2"><Sparkles className="h-3.5 w-3.5" />{t('AI observations (not coach feedback)', 'Obserwacje AI (nie są uwagami trenera)')}</p>
          {v.ai.map((n, i) => <p key={i} className="whitespace-pre-wrap">{n.text}</p>)}
        </div>
      ) : null}
    </section>
  );
}

function FrameItem({ f, onSeek }: { f: Frame; onSeek: (t: number) => void }) {
  const { t } = usePrefs();
  const url = useBlobUrl('frame:' + f.id);
  const dl = async () => { const b = await db.blobs.get('frame:' + f.id); if (b) download(b.blob, `${f.name.replace(/[^\w\d.-]+/g, '_')}.png`); };
  const del = async () => { await db.blobs.delete('frame:' + f.id); await db.frames.delete(f.id); };
  return (
    <li className="flex items-center gap-3 py-2">
      <button type="button" onClick={() => onSeek(f.t)} className="h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-card-3" aria-label={clock(f.t)}>
        {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : null}
      </button>
      <div className="min-w-0 flex-1 text-sm"><p className="truncate">{f.name}</p><p className="num text-xs text-text-2">{clock(f.t)}</p></div>
      <button type="button" onClick={dl} className={btnClass('ghost', 'icon-sm')} aria-label={t('Download', 'Pobierz')}><Download className="h-4 w-4" /></button>
      <button type="button" onClick={del} className={btnClass('ghost', 'icon-sm')} aria-label={t('Delete', 'Usuń')}><Trash className="h-4 w-4" /></button>
    </li>
  );
}

function FramesPanel({ frames, onSeek, snap }: { frames: Frame[]; onSeek: (t: number) => void; snap: (withDrawings: boolean) => void }) {
  const { t } = usePrefs();
  return (
    <section className="rounded-2xl bg-card p-4">
      <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold"><Camera className="h-4 w-4 text-accent" />{t('Saved frames', 'Zapisane klatki')}</h2>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => snap(false)}><Camera className="h-4 w-4" />{t('Save frame', 'Zapisz klatkę')}</Button>
        <Button size="sm" onClick={() => snap(true)}><ImageDown className="h-4 w-4" />{t('With drawings', 'Z rysunkami')}</Button>
      </div>
      {frames.length ? <ul className="mt-2 divide-y divide-line">{frames.map((f) => <FrameItem key={f.id} f={f} onSeek={onSeek} />)}</ul> : <p className="mt-2 text-sm text-text-3">{t('Frames are saved at full video resolution as PNG.', 'Klatki są zapisywane w pełnej rozdzielczości jako PNG.')}</p>}
    </section>
  );
}

function InfoPanel({ v, session, onDownload }: { v: Video; session: Session | null; onDownload: () => void }) {
  const { t, lang, locale } = usePrefs();
  const [name, setName] = useState(v.name);
  const [tags, setTags] = useState(v.tags.join(', '));
  useEffect(() => { setName(v.name); setTags(v.tags.join(', ')); }, [v.name, v.tags]);
  const sessions = useLiveQuery(async (): Promise<Session[]> => (await db.sessions.orderBy('date').reverse().limit(400).toArray()), [], [] as Session[]);
  const runs = useLiveQuery(async (): Promise<Run[]> => (v.sessionId ? (await db.runs.where('sessionId').equals(v.sessionId).toArray()).sort((a, b) => a.n - b.n) : []), [v.sessionId], [] as Run[]);
  const rows: [string, ReactNode][] = [
    [t('Recorded', 'Nagrano'), v.recordedAt ? `${fmtDateTime(v.recordedAt, locale)}${v.dateSource === 'file' ? ' ' + t('(file date)', '(data pliku)') : v.dateSource === 'manual' ? ' ' + t('(set by you)', '(ustawione)') : ''}` : '–'],
    [t('Length', 'Długość'), v.duration ? fmtDuration(v.duration) : '–'],
    [t('Picture', 'Obraz'), [v.width && v.height ? `${v.width}×${v.height}` : '', v.fps ? `${Math.round(v.fps)} fps${v.fps >= 100 ? ' (slow motion)' : ''}` : '', v.codec ? codecName(v.codec) : ''].filter(Boolean).join(' · ') || '–'],
    [t('File', 'Plik'), `${v.fileName} · ${fmtBytes(v.size)}`],
    [t('GPS', 'GPS'), v.gps ? <a className="text-accent underline-offset-2 hover:underline" href={`https://www.openstreetmap.org/?mlat=${v.gps.lat}&mlon=${v.gps.lon}#map=14/${v.gps.lat}/${v.gps.lon}`} target="_blank" rel="noreferrer">{v.gps.lat.toFixed(4)}, {v.gps.lon.toFixed(4)}</a> : '–'],
    [t('Cloud', 'Chmura'), v.cloud ? (v.cloud.state === 'done' ? t('Uploaded', 'Wysłany') : v.cloud.state) : t('Only on this device', 'Tylko na tym urządzeniu')],
  ];
  return (
    <section className="rounded-2xl bg-card p-4">
      <h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold"><Info className="h-4 w-4 text-accent" />{t('Video details', 'Szczegóły filmu')}</h2>
      <div className="space-y-3">
        <label className="block text-xs text-text-2">{t('Name', 'Nazwa')}
          <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== v.name && save(db.videos, { ...v, name: name.trim() })} className="mt-1" />
        </label>
        <label className="block text-xs text-text-2">{t('Tags (comma separated)', 'Tagi (po przecinku)')}
          <Input value={tags} onChange={(e) => setTags(e.target.value)} onBlur={() => save(db.videos, { ...v, tags: [...new Set(tags.split(',').map((x) => x.trim()).filter(Boolean))] })} className="mt-1" placeholder={t('e.g. before, gate 12', 'np. przed, bramka 12')} />
        </label>
        <label className="block text-xs text-text-2">{t('Training session', 'Trening')}
          <Select className="mt-1" value={v.sessionId || ''} onChange={(e) => moveVideo(v.id, e.target.value || undefined, e.target.value ? 'new' : undefined)}>
            <option value="">{t('— Library only (no session) —', '— Tylko biblioteka —')}</option>
            {sessions.map((s) => <option key={s.id} value={s.id}>{fmtDate(s.date, locale)} · {sessionTitle(s, lang)}</option>)}
          </Select>
        </label>
        {v.sessionId ? (
          <div className="grid grid-cols-[1fr_120px] gap-2">
            <label className="block text-xs text-text-2">{t('Run', 'Przejazd')}
              <Select className="mt-1" value={v.runId || ''} onChange={(e) => moveVideo(v.id, v.sessionId, e.target.value || undefined)}>
                <option value="">{t('— No run —', '— Bez przejazdu —')}</option>
                {runs.map((r) => <option key={r.id} value={r.id}>{t('Run', 'Przejazd')} {r.n}{r.videoIds.length > 1 || (r.videoIds.length === 1 && r.videoIds[0] !== v.id) ? ` (${r.videoIds.length} ${t('videos', 'filmy')})` : ''}</option>)}
                <option value="new">{t('+ New run', '+ Nowy przejazd')}</option>
              </Select>
            </label>
            <label className="block text-xs text-text-2">{t('Camera angle', 'Ujęcie')}
              <Input className="mt-1" defaultValue={v.angle || ''} onBlur={(e) => e.target.value !== (v.angle || '') && save(db.videos, { ...v, angle: e.target.value || undefined })} placeholder={t('e.g. Side', 'np. Bok')} />
            </label>
          </div>
        ) : null}
        <Switch checked={!!v.reference} onChange={(x) => save(db.videos, { ...v, reference: x })} label={t('Reference video', 'Film wzorcowy')} desc={t('e.g. another athlete to compare with', 'np. inny zawodnik do porównań')} />
        <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-1.5 text-sm">
          {rows.map(([k, val]) => <div key={k} className="contents"><dt className="text-text-2">{k}</dt><dd className="min-w-0 break-words">{val}</dd></div>)}
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onDownload}><Download className="h-4 w-4" />{t('Download original', 'Pobierz oryginał')}</Button>
          {session ? <Link href={`/day/?d=${session.date}#s-${session.id}`} className={btnClass('secondary', 'sm')}>{t('Open training day', 'Otwórz dzień')}</Link> : null}
        </div>
      </div>
    </section>
  );
}

export default Player;
