'use client';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Shape } from '@/lib/types';
import { drawShapes, hitShape, type Tool } from '@/lib/draw';
import { cn } from '@/lib/util';

export interface Crop { x: number; y: number; w: number; h: number }
export interface StageHandle {
  video: HTMLVideoElement | null;
  frameWidth: () => number;
  reset: () => void;
  zoomBy: (f: number) => void;
}
interface View { z: number; tx: number; ty: number }

/**
 * A video with an exact-size drawing layer, pinch/wheel zoom, pan, rotation and crop.
 * Drawings are stored in normalised video-frame coordinates, so they stay on the same spot of the picture at any zoom.
 */
export const VideoStage = forwardRef<StageHandle, {
  src?: string; tool: Tool; color: string; width: number; shapes: Shape[];
  onCommit?: (s: Shape) => void; onErase?: (i: number) => void;
  rotation?: number; crop?: Crop; onCropDone?: (c: Crop) => void;
  className?: string; videoClassName?: string; opacity?: number; muted?: boolean; children?: ReactNode;
  onError?: () => void; overlay?: boolean;
}>(function VideoStage({ src, tool, color, width, shapes, onCommit, onErase, rotation = 0, crop, onCropDone, className, videoClassName, opacity = 1, muted = true, children, onError, overlay }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ W: 0, H: 0 });
  const [nat, setNat] = useState({ w: 16, h: 9 });
  const [view, setView] = useState<View>({ z: 1, tx: 0, ty: 0 });
  const [draft, setDraft] = useState<Shape | null>(null);
  const [cropDraft, setCropDraft] = useState<Crop | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ kind: 'pan' | 'pinch' | 'draw' | 'crop'; start: View; p0: { x: number; y: number }; d0?: number; m0?: { x: number; y: number }; c0?: [number, number] } | null>(null);
  const rot = ((rotation % 360) + 360) % 360;
  const rad = (rot * Math.PI) / 180;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ W: el.clientWidth, H: el.clientHeight }));
    ro.observe(el);
    setSize({ W: el.clientWidth, H: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // fitted frame size (before zoom), so the rotated frame fits the box
  const { fw, fh } = (() => {
    const { W, H } = size;
    if (!W || !H) return { fw: 0, fh: 0 };
    const s = rot % 180 ? Math.min(W / nat.h, H / nat.w) : Math.min(W / nat.w, H / nat.h);
    return { fw: nat.w * s, fh: nat.h * s };
  })();

  const fitView = useCallback((): View => {
    if (!crop || !fw) return { z: 1, tx: 0, ty: 0 };
    const cz = rot % 180 ? Math.min(size.W / (crop.h * fh), size.H / (crop.w * fw)) : Math.min(size.W / (crop.w * fw), size.H / (crop.h * fh));
    const ox = (crop.x + crop.w / 2 - 0.5) * fw, oy = (crop.y + crop.h / 2 - 0.5) * fh;
    const rx = ox * Math.cos(rad) - oy * Math.sin(rad), ry = ox * Math.sin(rad) + oy * Math.cos(rad);
    return { z: cz, tx: -cz * rx, ty: -cz * ry };
  }, [crop, fw, fh, rad, rot, size.W, size.H]);
  useEffect(() => { setView(fitView()); }, [fitView]);

  useImperativeHandle(ref, () => ({
    get video() { return videoRef.current; },
    frameWidth: () => fw,
    reset: () => setView(fitView()),
    zoomBy: (f: number) => setView((v) => ({ z: Math.max(0.5, Math.min(12, v.z * f)), tx: v.tx * f, ty: v.ty * f })),
  }), [fw, fitView]);

  // map a pointer position to normalised frame coordinates
  const toFrame = (clientX: number, clientY: number, v = view): [number, number] => {
    const r = box.current!.getBoundingClientRect();
    let dx = clientX - r.left - size.W / 2 - v.tx, dy = clientY - r.top - size.H / 2 - v.ty;
    dx /= v.z; dy /= v.z;
    const x = dx * Math.cos(-rad) - dy * Math.sin(-rad), y = dx * Math.sin(-rad) + dy * Math.cos(-rad);
    return [x / fw + 0.5, y / fh + 0.5];
  };
  const clamp01 = (p: [number, number]): [number, number] => [Math.max(0, Math.min(1, p[0])), Math.max(0, Math.min(1, p[1]))];

  // render drawings
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !fw) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    c.width = Math.round(fw * dpr); c.height = Math.round(fh * dpr);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    drawShapes(ctx, shapes, c.width, c.height, dpr, draft);
    if (cropDraft) {
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.clearRect(cropDraft.x * c.width, cropDraft.y * c.height, cropDraft.w * c.width, cropDraft.h * c.height);
      ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 2 * dpr; ctx.setLineDash([8 * dpr, 6 * dpr]);
      ctx.strokeRect(cropDraft.x * c.width, cropDraft.y * c.height, cropDraft.w * c.width, cropDraft.h * c.height);
      ctx.restore();
    }
  }, [shapes, draft, cropDraft, fw, fh]);

  const isDraw = tool !== 'pan' && tool !== 'eraser' && tool !== 'crop';
  // the shape being drawn lives in a ref (handlers can run before React re-renders) and is mirrored to state for drawing
  const draftRef = useRef<Shape | null>(null);
  const cropRef = useRef<Crop | null>(null);
  const setD = (d: Shape | null) => { draftRef.current = d; setDraft(d); };
  const setC = (c: Crop | null) => { cropRef.current = c; setCropDraft(c); };
  const onDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = draftRef.current;
      setD(d?.type === 'angle' && d.pts.length > 1 ? { ...d, pts: d.pts.slice(0, -1).concat([d.pts[d.pts.length - 2]]) } : null);
      gesture.current = { kind: 'pinch', start: view, p0: a, d0: Math.hypot(a.x - b.x, a.y - b.y), m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      return;
    }
    const p = toFrame(e.clientX, e.clientY);
    if (tool === 'eraser') { const i = hitShape(shapes, p, 0.035 / view.z); if (i >= 0) onErase?.(i); return; }
    if (tool === 'pan' || !fw) { gesture.current = { kind: 'pan', start: view, p0: { x: e.clientX, y: e.clientY } }; return; }
    const q = clamp01(p);
    if (tool === 'crop') { gesture.current = { kind: 'crop', start: view, p0: { x: e.clientX, y: e.clientY }, c0: q }; setC({ x: q[0], y: q[1], w: 0, h: 0 }); return; }
    gesture.current = { kind: 'draw', start: view, p0: { x: e.clientX, y: e.clientY } };
    if (tool === 'angle') {
      // pts = the points tapped so far + a moving preview point (the last one)
      const d = draftRef.current;
      setD(d && d.type === 'angle' ? { ...d, pts: [...d.pts.slice(0, -1), q] } : { type: 'angle', pts: [q], color, width });
      return;
    }
    if (tool === 'vline') setD({ type: 'vline', pts: [[q[0], 0], [q[0], 1]], color, width });
    else if (tool === 'hline') setD({ type: 'hline', pts: [[0, q[1]], [1, q[1]]], color, width });
    else if (tool === 'free') setD({ type: 'free', pts: [q], color, width });
    else setD({ type: tool as Shape['type'], pts: [q, q], color, width });
  };
  const onMove = (e: React.PointerEvent) => {
    const d = draftRef.current;
    if (!pointers.current.has(e.pointerId)) {
      if (tool === 'angle' && d?.type === 'angle' && d.pts.length > 1 && fw) setD({ ...d, pts: [...d.pts.slice(0, -1), clamp01(toFrame(e.clientX, e.clientY))] });
      return;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'pinch' && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const f = Math.max(0.5 / g.start.z, Math.min(12 / g.start.z, dist / (g.d0 || dist)));
      const r = box.current!.getBoundingClientRect();
      const px = g.m0!.x - r.left - size.W / 2, py = g.m0!.y - r.top - size.H / 2;
      setView({ z: g.start.z * f, tx: px - (px - g.start.tx) * f + (m.x - g.m0!.x), ty: py - (py - g.start.ty) * f + (m.y - g.m0!.y) });
      return;
    }
    if (g.kind === 'pan') { setView({ ...g.start, tx: g.start.tx + e.clientX - g.p0.x, ty: g.start.ty + e.clientY - g.p0.y }); return; }
    const q = clamp01(toFrame(e.clientX, e.clientY));
    if (g.kind === 'crop' && g.c0) { setC({ x: Math.min(g.c0[0], q[0]), y: Math.min(g.c0[1], q[1]), w: Math.abs(q[0] - g.c0[0]), h: Math.abs(q[1] - g.c0[1]) }); return; }
    if (g.kind === 'draw' && d) {
      if (d.type === 'free') setD({ ...d, pts: [...d.pts, q] });
      else if (d.type === 'vline') setD({ ...d, pts: [[q[0], 0], [q[0], 1]] });
      else if (d.type === 'hline') setD({ ...d, pts: [[0, q[1]], [1, q[1]]] });
      else if (d.type === 'angle') setD({ ...d, pts: [...d.pts.slice(0, -1), q] });
      else setD({ ...d, pts: [d.pts[0], q] });
    }
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size) return;
    gesture.current = null;
    if (!g) return;
    const c = cropRef.current;
    if (g.kind === 'crop' && c) {
      if (c.w > 0.04 && c.h > 0.04) onCropDone?.(c);
      setC(null);
      return;
    }
    const d = draftRef.current;
    if (g.kind !== 'draw' || !d) return;
    if (d.type === 'angle') {
      if (d.pts.length >= 3) { onCommit?.({ ...d, pts: d.pts.slice(0, 3) }); setD(null); }
      else setD({ ...d, pts: [...d.pts, d.pts[d.pts.length - 1]] });
      return;
    }
    const a0 = d.pts[0], a1 = d.pts[d.pts.length - 1];
    const tiny = d.type !== 'vline' && d.type !== 'hline' && Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) < 0.006;
    if (!tiny) onCommit?.(d.type === 'free' ? { ...d, pts: simplify(d.pts) } : d);
    setD(null);
  };
  const onWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && view.z === 1 && !crop) return;
    e.preventDefault();
    const f = Math.exp(-e.deltaY * 0.0018);
    const r = box.current!.getBoundingClientRect();
    const px = e.clientX - r.left - size.W / 2, py = e.clientY - r.top - size.H / 2;
    setView((v) => { const z = Math.max(0.5, Math.min(12, v.z * f)); const k = z / v.z; return { z, tx: px - (px - v.tx) * k, ty: py - (py - v.ty) * k }; });
  };
  useEffect(() => { if (tool !== 'angle') { draftRef.current = null; setDraft(null); } }, [tool]);

  const clip = crop && !cropDraft && tool !== 'crop' ? `inset(${crop.y * 100}% ${(1 - crop.x - crop.w) * 100}% ${(1 - crop.y - crop.h) * 100}% ${crop.x * 100}%)` : undefined;
  return (
    <div ref={box} className={cn('relative h-full w-full touch-none select-none overflow-hidden', overlay ? '' : 'bg-black', isDraw || tool === 'crop' ? 'cursor-crosshair' : tool === 'eraser' ? 'cursor-cell' : 'cursor-grab', className)}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel}
      onDoubleClick={() => { if (tool === 'pan') setView(fitView()); }}>
      <div className="absolute left-1/2 top-1/2" style={{ width: fw, height: fh, transform: `translate(-50%, -50%) translate(${view.tx}px, ${view.ty}px) scale(${view.z}) rotate(${rot}deg)`, clipPath: clip, opacity }}>
        {src ? (
          <video ref={videoRef} src={src} crossOrigin={src && /^https?:/.test(src) ? 'anonymous' : undefined} playsInline preload="auto" muted={muted} className={cn('pointer-events-none block h-full w-full', videoClassName)}
            onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.videoWidth && v.videoHeight) setNat({ w: v.videoWidth, h: v.videoHeight }); }}
            onError={onError} />
        ) : null}
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
      </div>
      {children}
      {view.z !== 1 && !crop ? <span className="num pointer-events-none absolute left-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white">{view.z.toFixed(1)}×</span> : null}
    </div>
  );
});

function simplify(pts: [number, number][], tol = 0.0025): [number, number][] {
  if (pts.length < 3) return pts;
  const out: [number, number][] = [pts[0]];
  for (const p of pts.slice(1)) { const l = out[out.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > tol) out.push(p); }
  if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
  return out;
}
