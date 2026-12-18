'use client';
import { useLiveQuery } from 'dexie-react-hooks';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeftRight, ChevronLeft, Columns2, Crosshair, Flag, Layers, Link2, Pause, Play, Plus, Redo2, Rows2, Save, Scan, StepBack, StepForward, Trash, Undo2, Unlink2 } from 'lucide-react';
import { db, now, save, uid } from '@/lib/db';
import type { Comparison, Shape, Video } from '@/lib/types';
import { usePrefs } from '@/lib/i18n';
import { useBlobUrl, useVideoSrc } from '@/lib/hooks';
import { cn, fmtDate } from '@/lib/util';
import { PALETTE, type Tool } from '@/lib/draw';
import { suggestPairs } from '@/lib/pairs';
import { useData } from '@/lib/stats';
import { VideoStage, type StageHandle } from './video-stage';
import { PenPicker, SPEEDS, TOOL_ICONS, ToolButton, clock, trySetRate, useVideoClock } from './player';
import { VideoPickerSheet, useVideoLabels } from './video-picker';
import { VideoThumb } from './fields';
import { Button, Empty, Input, Menu, PageHeader, Segmented, Sheet, Spinner, btnClass } from './ui';

type Mode = Comparison['mode'];

export function Compare() {
  const sp = useSearchParams();
  const a = sp.get('a') || '', b = sp.get('b') || '', c = sp.get('c') || '';
  const cmp = useLiveQuery(async (): Promise<Comparison | null> => (c ? (await db.comparisons.get(c)) ?? null : null), [c]);
  if (c && cmp === undefined) return <div className="flex justify-center py-24"><Spinner /></div>;
  const A = cmp?.a || a, B = cmp?.b || b;
  if (A && B) return <CompareView key={`${A}|${B}|${cmp?.id || ''}`} aId={A} bId={B} saved={cmp || undefined} />;
  return <CompareHome a={A} b={B} />;
}

/* ---------------- choose two videos ---------------- */
function Slot({ id, label, onPick, onClear }: { id?: string; label: string; onPick: () => void; onClear: () => void }) {
  const { t } = usePrefs();
  const v = useLiveQuery(async () => (id ? db.videos.get(id) : undefined), [id]);
  const labels = useVideoLabels(id ? [id] : []);
  return (
    <div className="rounded-2xl bg-card p-3">
      <p className="mb-2 text-xs font-semibold text-text-2">{label}</p>
      {v ? (
        <>
          <VideoThumb v={v} className="aspect-video w-full" onClick={onPick} />
          <div className="mt-2 flex items-center gap-2">
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{labels.get(v.id)?.title}</p><p className="truncate text-xs text-text-2">{labels.get(v.id)?.sub}</p></div>
            <button type="button" className={btnClass('ghost', 'icon-sm')} onClick={onClear} aria-label={t('Remove', 'Usuń')}><Trash className="h-4 w-4" /></button>
          </div>
        </>
      ) : (
        <button type="button" onClick={onPick} className="flex aspect-video w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-sm text-text-2 hover:border-accent hover:text-accent">
          <Plus className="h-5 w-5" />{t('Choose video', 'Wybierz film')}
        </button>
      )}
    </div>
  );
}

function CompareHome({ a, b }: { a: string; b: string }) {
  const { t, lang, locale } = usePrefs();
  const router = useRouter();
  const d = useData();
  const [pick, setPick] = useState<'a' | 'b' | null>(null);
  const [sel, setSel] = useState({ a, b });
  const pairs = useMemo(() => (d ? suggestPairs(d, sel.a || undefined) : []), [d, sel.a]);
  const saved = useLiveQuery(async (): Promise<Comparison[]> => (await db.comparisons.toArray()).sort((x, y) => y.updatedAt - x.updatedAt), [], [] as Comparison[]);
  const go = (x: string, y: string) => router.push(`/compare/?a=${x}&b=${y}`);
  const choose = (id: string) => {
    const next = { ...sel, [pick!]: id };
    setSel(next);
    if (next.a && next.b) go(next.a, next.b);
  };
  if (d && !d.videos.length) return (
    <>
      <PageHeader title={t('Compare videos', 'Porównanie filmów')} back="/videos/" />
      <Empty title={t('No videos yet', 'Brak filmów')} text={t('Import your training videos first, then compare any two of them side by side or on top of each other.', 'Najpierw zaimportuj filmy z treningu, potem porównaj dowolne dwa obok siebie lub nałożone.')} action={<Link href="/videos/?import=1" className={btnClass('primary')}>{t('Import videos', 'Importuj filmy')}</Link>} />
    </>
  );
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t('Compare videos', 'Porównanie filmów')} subtitle={t('Pick two videos from any day, resort or season.', 'Wybierz dwa filmy z dowolnego dnia, ośrodka lub sezonu.')} back="/videos/" />
      <div className="grid grid-cols-2 gap-3">
        <Slot id={sel.a} label="A" onPick={() => setPick('a')} onClear={() => setSel({ ...sel, a: '' })} />
        <Slot id={sel.b} label="B" onPick={() => setPick('b')} onClear={() => setSel({ ...sel, b: '' })} />
      </div>
      {pairs.length ? (
        <section className="mt-6">
          <h2 className="mb-2 text-[15px] font-semibold">{t('Suggested comparisons', 'Proponowane porównania')}</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {pairs.map((p) => (
              <button key={p.key} type="button" onClick={() => go(p.a, p.b)} className="flex items-center gap-3 rounded-2xl bg-card p-3 text-left transition hover:bg-card-2">
                <PairThumbs a={p.a} b={p.b} />
                <div className="min-w-0"><p className="text-sm font-semibold">{lang === 'pl' ? p.pl : p.en}</p><p className="truncate text-xs text-text-2">{lang === 'pl' ? p.subPl : p.subEn}</p></div>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {saved.length ? (
        <section className="mt-6">
          <h2 className="mb-2 text-[15px] font-semibold">{t('Saved comparisons', 'Zapisane porównania')}</h2>
          <ul className="divide-y divide-line rounded-2xl bg-card">
            {saved.map((c) => (
              <li key={c.id} className="flex items-center gap-3 p-3">
                <Link href={`/compare/?c=${c.id}`} className="flex min-w-0 flex-1 items-center gap-3"><PairThumbs a={c.a} b={c.b} />
                  <div className="min-w-0"><p className="truncate text-sm font-semibold">{c.name}</p><p className="text-xs text-text-2">{fmtDate(new Date(c.updatedAt).toISOString().slice(0, 10), locale)} · {c.mode === 'overlay' ? t('Overlay', 'Nałożenie') : t('Side by side', 'Obok siebie')}</p></div>
                </Link>
                <button type="button" className={btnClass('ghost', 'icon-sm')} onClick={() => db.comparisons.delete(c.id)} aria-label={t('Delete', 'Usuń')}><Trash className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <VideoPickerSheet open={!!pick} onOpenChange={(o) => !o && setPick(null)} onPick={choose} exclude={[sel.a, sel.b].filter(Boolean)} title={pick === 'a' ? t('Video A', 'Film A') : t('Video B', 'Film B')} />
    </div>
  );
}

function PairThumbs({ a, b }: { a: string; b: string }) {
  const ua = useBlobUrl('thumb:' + a), ub = useBlobUrl('thumb:' + b);
  return (
    <div className="flex shrink-0 gap-0.5 overflow-hidden rounded-lg">
      {[ua, ub].map((u, i) => <div key={i} className="h-11 w-14 bg-card-3">{u ? <img src={u} alt="" className="h-full w-full object-cover" /> : null}</div>)}
    </div>
  );
}

/* ---------------- the comparison ---------------- */
function CompareView({ aId, bId, saved }: { aId: string; bId: string; saved?: Comparison }) {
  const { t, lang } = usePrefs();
  const router = useRouter();
  const va = useLiveQuery(async () => db.videos.get(aId), [aId]);
  const vb = useLiveQuery(async () => db.videos.get(bId), [bId]);
  const srcA = useVideoSrc(va).src, srcB = useVideoSrc(vb).src;
  const labels = useVideoLabels([aId, bId]);
  const sa = useRef<StageHandle>(null), sb = useRef<StageHandle>(null);
  const getA = useCallback(() => sa.current?.video ?? null, []);
  const getB = useCallback(() => sb.current?.video ?? null, []);

  const portrait = (v?: Video) => !!v && (v.height || 0) > (v.width || 0);
  const [mode, setMode] = useState<Mode>(saved?.mode || 'side');
  useEffect(() => {
    if (saved || !va || !vb) return;
    if (!portrait(va) && !portrait(vb) && window.innerWidth < 760) setMode('stack');
  }, [va, vb, saved]);
  const [linked, setLinked] = useState(true);
  const [offset, setOffset] = useState(saved?.offset ?? 0);
  const [opacity, setOpacity] = useState(saved?.opacity ?? 0.5);
  const [speed, setSpeed] = useState(1);
  const [speedA, setSpeedA] = useState(1), [speedB, setSpeedB] = useState(1);
  const [tool, setTool] = useState<Tool>('pan');
  const [color, setColor] = useState(PALETTE[1]);
  const [width, setWidth] = useState(3);
  const [shapesA, setShapesA] = useState<Shape[]>(saved?.shapesA || []);
  const [shapesB, setShapesB] = useState<Shape[]>(saved?.shapesB || []);
  const [hist, setHist] = useState<{ side: 'a' | 'b'; before: Shape[]; after: Shape[] }[]>([]);
  const [fwd, setFwd] = useState<typeof hist>([]);
  const [top, setTop] = useState<'a' | 'b'>('b');
  const [marks, setMarks] = useState<{ a?: number; b?: number }>({});
  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState(saved?.name || '');
  const [pick, setPick] = useState<'a' | 'b' | null>(null);
  const [manual, setManual] = useState(false);
  const timer = useRef<number | null>(null);
  const st = useRef({ offset, linked, speed });
  st.current = { offset, linked, speed };

  const fpsA = va?.fps && va.fps > 1 ? va.fps : 30, fpsB = vb?.fps && vb.fps > 1 ? vb.fps : 30;
  const clampB = (x: number) => { const el = getB(); return Math.max(0, Math.min((el?.duration || 1e9) - 0.01, x)); };
  const follow = useCallback((tA: number) => {
    const b = getB(), a = getA();
    if (!b || !a || !st.current.linked) return;
    const want = tA + st.current.offset;
    if (a.paused) { if (!b.paused) b.pause(); if (Math.abs(b.currentTime - clampB(want)) > 0.002) b.currentTime = clampB(want); return; }
    if (want < 0 || want > (b.duration || 0)) { if (!b.paused) b.pause(); b.currentTime = clampB(want); return; }
    const drift = b.currentTime - want;
    if (Math.abs(drift) > 0.25 || b.paused) { b.currentTime = want; if (b.paused) b.play().catch(() => {}); }
    else trySetRate(b, st.current.speed * Math.max(0.5, Math.min(1.5, 1 - drift * 1.5)));
  }, [getA, getB]); // eslint-disable-line react-hooks/exhaustive-deps
  const A = useVideoClock(getA, [srcA, mode], follow);
  const B = useVideoClock(getB, [srcB, mode]);

  const stopManual = () => { if (timer.current != null) clearInterval(timer.current); timer.current = null; setManual(false); };
  useEffect(() => () => stopManual(), []);
  const pauseBoth = () => { stopManual(); getA()?.pause(); getB()?.pause(); };
  const playLinked = () => {
    const a = getA(), b = getB();
    if (!a || !b) return;
    if (a.ended || a.currentTime >= a.duration - 0.02) a.currentTime = 0;
    if (!trySetRate(a, speed) || !trySetRate(b, speed)) {
      setManual(true);
      const fr = 1 / fpsA;
      timer.current = window.setInterval(() => {
        const n = a.currentTime + fr;
        if (n >= a.duration) { stopManual(); return; }
        a.currentTime = n; b.currentTime = clampB(n + st.current.offset);
      }, (1000 * fr) / speed);
      return;
    }
    a.play().catch(() => {});
  };
  const playingLinked = A.playing || manual;
  const stepBoth = (n: number) => {
    pauseBoth();
    const a = getA(), b = getB();
    if (!a || !b) return;
    a.currentTime = Math.max(0, (Math.round(a.currentTime * fpsA) + n) / fpsA + 0.0005);
    b.currentTime = clampB(a.currentTime + offset);
  };
  const stepOne = (which: 'a' | 'b', n: number) => {
    const el = which === 'a' ? getA() : getB(), f = which === 'a' ? fpsA : fpsB;
    if (!el) return;
    el.pause();
    el.currentTime = Math.max(0, (Math.round(el.currentTime * f) + n) / f + 0.0005);
  };
  const seekLinked = (x: number) => { const a = getA(); if (!a) return; a.currentTime = x; follow(x); };
  const applyOffset = (o: number) => {
    const r = Math.round(o * 1000) / 1000;
    setOffset(r); st.current.offset = r;
    const a = getA(), b = getB();
    if (a && b && linked) { b.pause(); b.currentTime = clampB(a.currentTime + r); }
  };
  const setLink = (on: boolean) => {
    pauseBoth();
    setLinked(on);
    const a = getA(), b = getB();
    if (on && a && b) applyOffset(b.currentTime - a.currentTime);
    if (!on) { trySetRate(a, speedA); trySetRate(b, speedB); }
  };
  useEffect(() => { if (linked) { trySetRate(getA(), speed); trySetRate(getB(), speed); } }, [speed, linked, getA, getB, srcA, srcB]);
  useEffect(() => { if (!linked) trySetRate(getA(), speedA); }, [speedA, linked, getA]);
  useEffect(() => { if (!linked) trySetRate(getB(), speedB); }, [speedB, linked, getB]);

  const markGate = (which: 'a' | 'b') => {
    const el = which === 'a' ? getA() : getB();
    if (!el) return;
    el.pause();
    const m = { ...marks, [which]: el.currentTime };
    setMarks(m);
    if (m.a != null && m.b != null) {
      setLinked(true); st.current.linked = true;
      applyOffset(m.b - m.a);
      toast.success(t('Synced: both videos are at the same gate.', 'Zsynchronizowano: oba filmy są przy tej samej bramce.'));
    }
  };

  const commit = (side: 'a' | 'b') => (s: Shape) => {
    const before = side === 'a' ? shapesA : shapesB, after = [...before, s];
    (side === 'a' ? setShapesA : setShapesB)(after);
    setHist((h) => [...h, { side, before, after }]); setFwd([]);
  };
  const erase = (side: 'a' | 'b') => (i: number) => {
    const before = side === 'a' ? shapesA : shapesB, after = before.filter((_, j) => j !== i);
    (side === 'a' ? setShapesA : setShapesB)(after);
    setHist((h) => [...h, { side, before, after }]); setFwd([]);
  };
  const undo = () => { const op = hist[hist.length - 1]; if (!op) return; (op.side === 'a' ? setShapesA : setShapesB)(op.before); setHist(hist.slice(0, -1)); setFwd([...fwd, op]); };
  const redo = () => { const op = fwd[fwd.length - 1]; if (!op) return; (op.side === 'a' ? setShapesA : setShapesB)(op.after); setFwd(fwd.slice(0, -1)); setHist([...hist, op]); };

  const doSave = async () => {
    const rec: Comparison = { id: saved?.id || uid(), name: name.trim() || `${labels.get(aId)?.title || 'A'} vs ${labels.get(bId)?.title || 'B'}`, a: aId, b: bId, offset, mode, opacity, shapesA, shapesB, createdAt: saved?.createdAt || now(), updatedAt: now(), demo: va?.demo && vb?.demo };
    await save(db.comparisons, rec);
    setSaveOpen(false);
    toast.success(t('Comparison saved', 'Porównanie zapisane'));
    if (!saved) router.replace(`/compare/?c=${rec.id}`);
  };
  const swap = () => router.push(`/compare/?a=${bId}&b=${aId}`);
  const replace = (which: 'a' | 'b', id: string) => router.push(which === 'a' ? `/compare/?a=${id}&b=${bId}` : `/compare/?a=${aId}&b=${id}`);

  if (va === undefined || vb === undefined) return <div className="flex justify-center py-24"><Spinner /></div>;
  if (!va || !vb) return <Empty className="mt-10" title={t('Video not found', 'Nie znaleziono filmu')} action={<Link href="/compare/" className={btnClass('primary')}>{t('Choose videos', 'Wybierz filmy')}</Link>} />;

  const tag = (which: 'a' | 'b', time: number) => {
    const l = labels.get(which === 'a' ? aId : bId);
    return (
      <div className="pointer-events-none absolute left-2 top-2 z-10 max-w-[75%] rounded-lg bg-black/65 px-2 py-1 text-[11px] leading-tight text-white">
        <span className={cn('mr-1 inline-grid h-4 w-4 place-items-center rounded font-bold text-black', which === 'a' ? 'bg-accent' : 'bg-gold')}>{which.toUpperCase()}</span>
        <span className="font-semibold">{l?.title}</span> <span className="num opacity-80">{clock(time)}</span>
        <div className="truncate opacity-75">{l?.sub}</div>
      </div>
    );
  };
  const stageA = (extra?: string) => (
    <VideoStage ref={sa} src={srcA} tool={mode === 'overlay' && top !== 'a' ? 'pan' : tool} color={color} width={width} shapes={shapesA} onCommit={commit('a')} onErase={erase('a')} rotation={va.viewRotation} crop={va.crop} className={extra} />
  );
  const stageB = (extra?: string, overlay?: boolean) => (
    <VideoStage ref={sb} src={srcB} tool={mode === 'overlay' && top !== 'b' ? 'pan' : tool} color={color} width={width} shapes={shapesB} onCommit={commit('b')} onErase={erase('b')} rotation={vb.viewRotation} crop={vb.crop} className={extra} overlay={overlay} opacity={overlay ? opacity : 1} />
  );
  const fitBtn = (which: 'a' | 'b') => (
    <button type="button" onClick={() => (which === 'a' ? sa : sb).current?.reset()} className="absolute bottom-2 right-2 z-10 grid h-8 w-8 place-items-center rounded-lg bg-black/60 text-white" aria-label={t('Fit', 'Dopasuj') + ' ' + which.toUpperCase()}><Scan className="h-4 w-4" /></button>
  );
  const indControls = (which: 'a' | 'b') => {
    const C = which === 'a' ? A : B, el = which === 'a' ? getA : getB, sp = which === 'a' ? speedA : speedB, setSp = which === 'a' ? setSpeedA : setSpeedB;
    return (
      <div className="flex items-center gap-1 px-2 py-1">
        <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded text-[11px] font-bold text-black', which === 'a' ? 'bg-accent' : 'bg-gold')}>{which.toUpperCase()}</span>
        <ToolButton onClick={() => stepOne(which, -1)} title={t('Previous frame', 'Poprzednia klatka')}><StepBack className="h-4 w-4" /></ToolButton>
        <ToolButton onClick={() => { const x = el(); if (x) { if (x.paused) x.play().catch(() => {}); else x.pause(); } }} title={C.playing ? t('Pause', 'Pauza') : t('Play', 'Odtwórz')}>{C.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</ToolButton>
        <ToolButton onClick={() => stepOne(which, 1)} title={t('Next frame', 'Następna klatka')}><StepForward className="h-4 w-4" /></ToolButton>
        <input type="range" min={0} max={C.dur || 0} step={0.001} value={Math.min(C.ct, C.dur || 0)} onChange={(e) => { const x = el(); if (x) { x.pause(); x.currentTime = Number(e.target.value); } }} className="mx-1 min-w-0 flex-1 accent-[var(--accent)]" aria-label={t('Position', 'Pozycja') + ' ' + which.toUpperCase()} />
        <span className="num shrink-0 text-xs text-white/80">{clock(C.ct)}</span>
        <select value={sp} onChange={(e) => setSp(Number(e.target.value))} className="num h-8 shrink-0 rounded-lg border border-white/15 bg-black/40 px-1 text-xs text-white" aria-label={t('Speed', 'Prędkość') + ' ' + which.toUpperCase()}>
          {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
        </select>
        <ToolButton onClick={() => markGate(which)} active={marks[which] != null} title={t('Mark sync gate here', 'Zaznacz bramkę synchronizacji')}><Flag className="h-4 w-4" /></ToolButton>
      </div>
    );
  };

  const frameStep = 1 / fpsB;
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-3 flex items-center gap-2">
        <Link href="/compare/" className={btnClass('secondary', 'icon-sm')} aria-label={t('Back', 'Wstecz')}><ChevronLeft className="h-4 w-4" /></Link>
        <h1 className="min-w-0 flex-1 truncate text-[17px] font-bold tracking-tight">{saved?.name || t('Compare', 'Porównanie')}</h1>
        <Button size="sm" variant="primary" onClick={() => { setName(saved?.name || ''); setSaveOpen(true); }}><Save className="h-4 w-4" />{t('Save', 'Zapisz')}</Button>
        <Menu label={t('More', 'Więcej')} items={[
          { label: t('Swap A and B', 'Zamień A i B'), icon: <ArrowLeftRight className="h-4 w-4" />, onSelect: swap },
          { label: t('Change video A', 'Zmień film A'), onSelect: () => setPick('a') },
          { label: t('Change video B', 'Zmień film B'), onSelect: () => setPick('b') },
          { label: t('Open A in the player', 'Otwórz A w odtwarzaczu'), onSelect: () => router.push(`/player/?v=${aId}`) },
          { label: t('Open B in the player', 'Otwórz B w odtwarzaczu'), onSelect: () => router.push(`/player/?v=${bId}`) },
          !!saved && { label: t('Delete saved comparison', 'Usuń zapisane porównanie'), danger: true, icon: <Trash className="h-4 w-4" />, onSelect: async () => { await db.comparisons.delete(saved.id); router.push('/compare/'); } },
        ]} />
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Segmented size="sm" value={mode} onChange={(m) => { pauseBoth(); setMode(m); }} options={[
          { value: 'side', label: <span className="flex items-center gap-1"><Columns2 className="h-3.5 w-3.5" />{t('Side by side', 'Obok siebie')}</span> },
          { value: 'stack', label: <span className="flex items-center gap-1"><Rows2 className="h-3.5 w-3.5" />{t('Stacked', 'Jeden pod drugim')}</span> },
          { value: 'overlay', label: <span className="flex items-center gap-1"><Layers className="h-3.5 w-3.5" />{t('Overlay', 'Nałożenie')}</span> },
        ]} />
        <Button size="sm" variant={linked ? 'primary' : 'secondary'} onClick={() => setLink(!linked)} aria-pressed={linked}>
          {linked ? <Link2 className="h-4 w-4" /> : <Unlink2 className="h-4 w-4" />}{linked ? t('Linked playback', 'Wspólne odtwarzanie') : t('Independent', 'Niezależnie')}
        </Button>
      </div>

      <div className="overflow-hidden rounded-2xl bg-black text-white">
        {mode === 'overlay' ? (
          <div className="relative h-[max(220px,calc(100dvh-430px))] md:h-[min(58vh,640px)]">
            <div className={cn('absolute inset-0', top !== 'a' && 'pointer-events-none')}>{stageA()}</div>
            <div className={cn('absolute inset-0', top !== 'b' && 'pointer-events-none')}>{stageB(undefined, true)}</div>
            {tag('a', A.ct)}
            <div className="absolute right-2 top-2 z-10 flex items-center gap-1 rounded-lg bg-black/65 p-1 text-[11px]">
              <span className="px-1 opacity-80">{t('Move / draw on', 'Przesuń / rysuj na')}</span>
              {(['a', 'b'] as const).map((w) => <button key={w} type="button" onClick={() => setTop(w)} aria-pressed={top === w} className={cn('h-6 w-6 rounded font-bold', top === w ? (w === 'a' ? 'bg-accent text-black' : 'bg-gold text-black') : 'bg-white/10')}>{w.toUpperCase()}</button>)}
            </div>
            {fitBtn(top)}
          </div>
        ) : (
          <div className={cn('grid gap-0.5', mode === 'side' ? 'grid-cols-2' : 'grid-rows-2')}>
            <div className={cn('relative', mode === 'side' ? 'h-[max(200px,calc(100dvh-430px))] md:h-[min(56vh,600px)]' : 'h-[max(130px,calc(50dvh-215px))] md:h-[min(33vh,360px)]')}>{stageA()}{tag('a', A.ct)}{fitBtn('a')}</div>
            <div className={cn('relative', mode === 'side' ? 'h-[max(200px,calc(100dvh-430px))] md:h-[min(56vh,600px)]' : 'h-[max(130px,calc(50dvh-215px))] md:h-[min(33vh,360px)]')}>{stageB()}{tag('b', B.ct)}{fitBtn('b')}</div>
          </div>
        )}

        {mode === 'overlay' ? (
          <div className="flex items-center gap-2 border-t border-white/10 px-3 py-1.5 text-xs">
            <span className="shrink-0 text-white/75">{t('B see-through', 'Przezroczystość B')}</span>
            <input type="range" min={0.05} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="min-w-0 flex-1" aria-label={t('Transparency of B', 'Przezroczystość B')} />
            <span className="num w-9 text-right">{Math.round(opacity * 100)}%</span>
          </div>
        ) : null}

        {linked ? (
          <div className="border-t border-white/10">
            <div className="px-3 pt-2">
              <input type="range" min={0} max={A.dur || 0} step={0.001} value={Math.min(A.ct, A.dur || 0)} onChange={(e) => { pauseBoth(); seekLinked(Number(e.target.value)); }} className="w-full" aria-label={t('Position (A)', 'Pozycja (A)')} />
            </div>
            <div className="flex items-center gap-1 overflow-x-auto px-2 pb-1.5 scrollbar-none">
              <ToolButton onClick={() => stepBoth(-1)} title={t('Previous frame (both)', 'Poprzednia klatka (oba)')}><StepBack className="h-4 w-4" /></ToolButton>
              <button type="button" onClick={() => (playingLinked ? pauseBoth() : playLinked())} aria-label={playingLinked ? t('Pause', 'Pauza') : t('Play both', 'Odtwórz oba')} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-black">
                {playingLinked ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
              </button>
              <ToolButton onClick={() => stepBoth(1)} title={t('Next frame (both)', 'Następna klatka (oba)')}><StepForward className="h-4 w-4" /></ToolButton>
              <span className="num ml-1 shrink-0 text-xs"><span className="text-accent">A</span> {clock(A.ct)} <span className="ml-1 text-gold">B</span> {clock(B.ct)}</span>
              <span className="flex-1" />
              <select value={speed} onChange={(e) => { pauseBoth(); setSpeed(Number(e.target.value)); }} className="num h-8 shrink-0 rounded-lg border border-white/15 bg-black/40 px-1.5 text-xs text-white" aria-label={t('Speed', 'Prędkość')}>
                {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
              </select>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-white/10 border-t border-white/10">{indControls('a')}{indControls('b')}</div>
        )}

        <div className="flex items-center gap-1 overflow-x-auto border-t border-white/10 px-2 py-1.5 scrollbar-none">
          {TOOL_ICONS.map((x) => <ToolButton key={x.tool} active={tool === x.tool} onClick={() => { setTool(x.tool); if (x.tool !== 'pan') pauseBoth(); }} title={lang === 'pl' ? x.pl : x.en}>{x.icon}</ToolButton>)}
          <span className="mx-1 h-6 w-px shrink-0 bg-white/15" />
          <PenPicker color={color} setColor={setColor} width={width} setWidth={setWidth} />
          <ToolButton onClick={undo} disabled={!hist.length} title={t('Undo', 'Cofnij')}><Undo2 className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={redo} disabled={!fwd.length} title={t('Redo', 'Ponów')}><Redo2 className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => { setHist([...hist, { side: 'a', before: shapesA, after: [] }, { side: 'b', before: shapesB, after: [] }]); setShapesA([]); setShapesB([]); }} disabled={!shapesA.length && !shapesB.length} title={t('Clear all drawings', 'Usuń wszystkie rysunki')}><Trash className="h-4 w-4" /></ToolButton>
        </div>
      </div>

      <section className="mt-4 rounded-2xl bg-card p-4">
        <h2 className="mb-1 flex items-center gap-2 text-[15px] font-semibold"><Crosshair className="h-4 w-4 text-accent" />{t('Sync at a gate', 'Synchronizacja na bramce')}</h2>
        <p className="mb-3 text-sm text-text-2">{t('Switch to Independent, move each video to the same gate (frame by frame), and tap the flag on A and on B. Or set the offset yourself.', 'Przełącz na Niezależnie, ustaw oba filmy na tej samej bramce (klatka po klatce) i dotknij flagi na A i na B. Albo ustaw przesunięcie ręcznie.')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-text-2">{t('B starts', 'B przesunięty o')}</span>
          <Button size="sm" onClick={() => applyOffset(offset - 0.1)}>−0.1 s</Button>
          <Button size="sm" onClick={() => applyOffset(offset - frameStep)}>−1 {t('frame', 'klatka')}</Button>
          <Input type="number" step={0.01} value={offset} onChange={(e) => applyOffset(Number(e.target.value) || 0)} className="num h-9 w-24 text-center" aria-label={t('Offset in seconds', 'Przesunięcie w sekundach')} />
          <Button size="sm" onClick={() => applyOffset(offset + frameStep)}>+1 {t('frame', 'klatka')}</Button>
          <Button size="sm" onClick={() => applyOffset(offset + 0.1)}>+0.1 s</Button>
          <Button size="sm" variant="ghost" onClick={() => { applyOffset(0); setMarks({}); }}>{t('Reset', 'Zeruj')}</Button>
        </div>
        <p className="mt-2 text-xs text-text-3">
          {marks.a != null || marks.b != null ? <>{t('Gate marks', 'Znaczniki bramki')}: A {marks.a != null ? clock(marks.a) : '–'} · B {marks.b != null ? clock(marks.b) : '–'}. </> : null}
          {t('Offset: B time = A time ', 'Przesunięcie: czas B = czas A ')}{offset >= 0 ? '+' : '−'} {Math.abs(offset).toFixed(3)} s
        </p>
        {linked ? <div className="mt-3"><Button size="sm" onClick={() => setLink(false)}><Unlink2 className="h-4 w-4" />{t('Unlink to set gate marks', 'Rozłącz, aby zaznaczyć bramki')}</Button></div> : null}
      </section>

      <Sheet open={saveOpen} onOpenChange={setSaveOpen} title={t('Save comparison', 'Zapisz porównanie')} size="sm"
        footer={<><Button onClick={() => setSaveOpen(false)}>{t('Cancel', 'Anuluj')}</Button><Button variant="primary" onClick={doSave}>{t('Save', 'Zapisz')}</Button></>}>
        <label className="block text-sm text-text-2">{t('Name', 'Nazwa')}
          <Input className="mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder={`${labels.get(aId)?.title || 'A'} vs ${labels.get(bId)?.title || 'B'}`} autoFocus />
        </label>
        <p className="mt-2 text-xs text-text-3">{t('Saves the two videos, the sync offset, the view mode, transparency and drawings.', 'Zapisuje oba filmy, przesunięcie, tryb widoku, przezroczystość i rysunki.')}</p>
      </Sheet>
      <VideoPickerSheet open={!!pick} onOpenChange={(o) => !o && setPick(null)} onPick={(id) => pick && replace(pick, id)} exclude={[aId, bId]} />
    </div>
  );
}

