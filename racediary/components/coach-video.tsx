'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, StepBack, StepForward, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { usePrefs } from '@/lib/i18n';
import { rt } from '@/lib/cloud/runtime';
import { deleteAthleteRecord, listShares, shareError, writeAthleteRecord, type Share } from '@/lib/cloud/coach';
import { signedVideoUrl } from '@/lib/cloud/media';
import { useProfile } from '@/lib/hooks';
import { uid } from '@/lib/db';
import { PALETTE, type Tool } from '@/lib/draw';
import type { Annotation, Shape, Video } from '@/lib/types';
import { cn } from '@/lib/util';
import { Badge, Button, Card, Input, PageHeader, Spinner } from './ui';
import { VideoStage, type StageHandle } from './video-stage';
import { PenPicker, SPEEDS, TOOL_ICONS, ToolButton, clock, trySetRate, useVideoClock } from './player';

/** A coach watches one of the athlete's cloud videos, and adds comments and drawings at a moment of the run. */
export function CoachVideo({ athleteId, videoId }: { athleteId: string; videoId: string }) {
  const { t, lang } = usePrefs();
  const profile = useProfile();
  const [share, setShare] = useState<Share | null>(null);
  const [v, setV] = useState<Video | null>(null);
  const [anns, setAnns] = useState<Annotation[]>([]);
  const [src, setSrc] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [videoErr, setVideoErr] = useState(false);

  useEffect(() => {
    let on = true;
    (async () => {
      try {
        const sh = (await listShares()).find((x) => x.athlete_id === athleteId && x.coach_id === rt.userId && x.status === 'active');
        if (!sh || !sh.tables.includes('videos')) { if (on) setErr(t('This athlete does not share videos with you.', 'Ten zawodnik nie udostępnia Ci filmów.')); return; }
        const sb = rt.sb!;
        const [vr, ar] = await Promise.all([
          sb.from('records').select('data').eq('user_id', athleteId).eq('tbl', 'videos').eq('id', videoId).eq('deleted', false).maybeSingle(),
          sb.from('records').select('data').eq('user_id', athleteId).eq('tbl', 'annotations').eq('deleted', false).eq('data->>videoId', videoId),
        ]);
        if (vr.error) throw vr.error;
        if (!vr.data) { if (on) setErr(t('This video is not in the athlete’s cloud (any more).', 'Tego filmu nie ma (już) w chmurze zawodnika.')); return; }
        const url = await signedVideoUrl(videoId, athleteId);
        if (!on) return;
        setShare(sh);
        setV(vr.data.data as Video);
        setAnns(((ar.data || []).map((x) => x.data) as Annotation[]).sort((a, b) => a.t - b.t));
        if (url) setSrc(url); else setErr(t('The video file could not be opened. The upload may not have finished.', 'Nie udało się otworzyć pliku. Wysyłanie mogło się nie zakończyć.'));
      } catch (e) { if (on) setErr(shareError(e, t)); }
    })();
    return () => { on = false; };
  }, [athleteId, videoId, t]);

  const stage = useRef<StageHandle>(null);
  const vid = useCallback(() => stage.current?.video ?? null, []);
  const { ct, dur, playing } = useVideoClock(vid, [src]);
  const fps = v?.fps && v.fps > 1 && v.fps < 1000 ? v.fps : 30;
  const [tool, setToolState] = useState<Tool>('pan');
  const [color, setColor] = useState(PALETTE[0]);
  const [width, setWidth] = useState(3);
  const [speed, setSpeed] = useState(1);
  const [draft, setDraft] = useState<Shape[]>([]);
  const [hold, setHold] = useState(2);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  if (err) return <div className="mx-auto max-w-2xl space-y-4"><PageHeader title={t('Video', 'Film')} back={`/coaches/?a=${athleteId}`} /><Card><p className="text-[15px]">{err}</p></Card></div>;
  if (!v || !share) return <div className="flex justify-center py-16"><Spinner /></div>;

  const canWrite = share.can_comment;
  const name = profile?.name || rt.email || 'Coach';
  const seek = (x: number) => { const el = vid(); if (el) el.currentTime = Math.max(0, Math.min(el.duration || dur, x)); };
  const pause = () => vid()?.pause();
  const toggle = () => { const el = vid(); if (!el) return; if (el.paused) { trySetRate(el, speed); void el.play().catch(() => undefined); } else el.pause(); };
  const step = (n: number) => { pause(); const el = vid(); if (el) seek((Math.round(el.currentTime * fps) + n) / fps + 0.0005); };
  const setTool = (x: Tool) => { setToolState(x); if (x !== 'pan') pause(); };
  const eps = 0.5 / fps + 0.001;
  const visible = anns.filter((a) => a.kind === 'drawing' && ct >= a.t - eps && (a.dur <= 0 || ct < a.t + a.dur));
  const saved = visible.flatMap((a) => a.shapes || []);
  const onErase = (i: number) => { if (i >= saved.length) setDraft((d) => d.filter((_, j) => j !== i - saved.length)); };

  const add = async (a: Annotation) => {
    setBusy(true);
    try { await writeAthleteRecord(athleteId, 'annotations', a as never); setAnns((x) => [...x, a].sort((p, q) => p.t - q.t)); return true; }
    catch (e) { toast.error(shareError(e, t)); return false; } finally { setBusy(false); }
  };
  const base = () => { const now = Date.now(); const el = vid(); return { id: uid(), videoId, t: el ? el.currentTime : ct, createdAt: now, updatedAt: now, author: 'coach' as const, authorName: name, coachId: rt.userId! }; };
  const saveDrawing = async () => { if (draft.length && (await add({ ...base(), kind: 'drawing', dur: hold, shapes: draft }))) { setDraft([]); toast.success(t('Drawing saved', 'Rysunek zapisany')); } };
  const saveComment = async () => { if (text.trim() && (await add({ ...base(), kind: 'comment', dur: 0, text: text.trim() }))) setText(''); };
  const del = async (a: Annotation) => { try { await deleteAthleteRecord(athleteId, 'annotations', a.id); setAnns((x) => x.filter((y) => y.id !== a.id)); } catch (e) { toast.error(shareError(e, t)); } };

  return (
    <div className="mx-auto max-w-4xl space-y-3">
      <PageHeader eyebrow={share.athlete_name || t('Athlete', 'Zawodnik')} title={v.name} back={`/coaches/?a=${athleteId}`} />
      <div className="overflow-hidden rounded-2xl bg-black text-white">
        <div className="relative aspect-video w-full">
          {videoErr ? <div className="grid h-full place-items-center p-6 text-center text-sm">{t('This browser cannot play this video format. Try Safari or Chrome.', 'Ta przeglądarka nie odtworzy tego formatu. Spróbuj Safari lub Chrome.')}</div>
            : <VideoStage ref={stage} src={src || undefined} tool={tool} color={color} width={width} shapes={[...saved, ...draft]} onCommit={(s) => setDraft((d) => [...d, s])} onErase={onErase} rotation={v.viewRotation} crop={v.crop} onError={() => setVideoErr(true)} />}
        </div>
        <div className="px-3 pt-2">
          <div className="relative h-3">
            {dur ? anns.map((a) => <button key={a.id} type="button" onClick={() => { pause(); seek(a.t); }} aria-label={clock(a.t)} className={cn('absolute top-0 h-3 w-2 -translate-x-1/2 rounded-sm', a.kind === 'comment' ? (a.author === 'coach' ? 'bg-[#ff9f0a]' : 'bg-accent') : 'bg-white/80')} style={{ left: `${(a.t / dur) * 100}%` }} />) : null}
          </div>
          <input type="range" min={0} max={dur || 0} step={0.001} value={Math.min(ct, dur || 0)} onChange={(e) => { pause(); seek(Number(e.target.value)); }} aria-label={t('Position in video', 'Pozycja w filmie')} className="w-full accent-[var(--color-accent)]" />
        </div>
        <div className="flex items-center gap-1 overflow-x-auto px-2 pb-1 scrollbar-none">
          <ToolButton onClick={() => step(-1)} title={t('Previous frame', 'Poprzednia klatka')}><StepBack className="h-4 w-4" /></ToolButton>
          <button type="button" onClick={toggle} aria-label={playing ? t('Pause', 'Pauza') : t('Play', 'Odtwórz')} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-black">{playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}</button>
          <ToolButton onClick={() => step(1)} title={t('Next frame', 'Następna klatka')}><StepForward className="h-4 w-4" /></ToolButton>
          <span className="num ml-1 shrink-0 text-xs text-white/85">{clock(ct)}<span className="text-white/45"> / {clock(dur)}</span></span>
          <span className="flex-1" />
          <select value={speed} onChange={(e) => { const r = Number(e.target.value); setSpeed(r); trySetRate(vid(), r); }} aria-label={t('Playback speed', 'Prędkość odtwarzania')} className="num h-8 shrink-0 rounded-lg border border-white/15 bg-black/40 px-1.5 text-xs text-white outline-none">
            {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
          </select>
        </div>
        {canWrite ? (
          <div className="flex items-center gap-1 overflow-x-auto border-t border-white/10 px-2 py-1.5 scrollbar-none">
            {TOOL_ICONS.map((x) => <ToolButton key={x.tool} active={tool === x.tool} onClick={() => setTool(x.tool)} title={lang === 'pl' ? x.pl : x.en}>{x.icon}</ToolButton>)}
            <span className="mx-1 h-6 w-px shrink-0 bg-white/15" />
            <PenPicker color={color} setColor={setColor} width={width} setWidth={setWidth} />
            <select value={hold} onChange={(e) => setHold(Number(e.target.value))} aria-label={t('How long a drawing stays on screen', 'Jak długo rysunek jest widoczny')} className="h-8 shrink-0 rounded-lg border border-white/15 bg-black/40 px-1.5 text-xs text-white outline-none">
              {[1, 2, 3, 5, 0].map((h) => <option key={h} value={h}>{h ? `${t('shows', 'widać')} ${h} s` : t('shows to the end', 'widać do końca')}</option>)}
            </select>
            {draft.length ? <>
              <Button size="sm" variant="primary" className="ml-1 shrink-0" loading={busy} onClick={saveDrawing}>{t('Save drawing', 'Zapisz rysunek')} {clock(ct)}</Button>
              <Button size="sm" className="shrink-0" onClick={() => setDraft([])}>{t('Clear', 'Wyczyść')}</Button>
            </> : null}
          </div>
        ) : null}
      </div>
      {canWrite ? (
        <div className="flex gap-2">
          <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void saveComment(); }} placeholder={t(`Comment at ${clock(ct)}…`, `Komentarz w ${clock(ct)}…`)} aria-label={t('Comment at this moment', 'Komentarz w tym momencie')} />
          <Button variant="primary" loading={busy} disabled={!text.trim()} onClick={saveComment}>{t('Add', 'Dodaj')}</Button>
        </div>
      ) : null}
      <Card>
        {anns.length ? (
          <ul className="divide-y divide-line">
            {anns.map((a) => (
              <li key={a.id} className="flex items-start gap-3 py-2.5">
                <button type="button" onClick={() => { pause(); seek(a.t); }} className="num mt-0.5 shrink-0 rounded-md bg-card-2 px-1.5 py-0.5 text-xs font-semibold text-accent">{clock(a.t)}</button>
                <div className="min-w-0 flex-1 text-sm">
                  <div className="mb-0.5 flex items-center gap-1.5 text-xs text-text-2">
                    {a.kind === 'drawing' ? t('Drawing', 'Rysunek') : a.kind === 'bookmark' ? t('Bookmark', 'Zakładka') : t('Comment', 'Komentarz')}
                    {a.author === 'coach' ? <Badge tone="gold">{a.authorName || t('Coach', 'Trener')}</Badge> : a.author === 'ai' ? <Badge tone="blue">AI</Badge> : <Badge>{t('Athlete', 'Zawodnik')}</Badge>}
                  </div>
                  {a.text ? <p className="whitespace-pre-wrap break-words">{a.text}</p> : null}
                </div>
                {a.coachId === rt.userId && canWrite ? <Button size="sm" variant="ghost" onClick={() => del(a)} aria-label={t('Delete', 'Usuń')}><Trash2 className="h-4 w-4" /></Button> : null}
              </li>
            ))}
          </ul>
        ) : <p className="text-[14px] text-text-2">{canWrite ? t('No comments yet. Pause where something happens, then write a comment or draw on the picture and save it.', 'Brak komentarzy. Zatrzymaj w ważnym momencie, napisz komentarz albo narysuj i zapisz.') : t('No comments yet.', 'Brak komentarzy.')}</p>}
      </Card>
    </div>
  );
}
