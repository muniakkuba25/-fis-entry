import type { Shape } from './types';

/** Drawing helpers shared by the player, the comparison and screenshot export. Shape points are normalised 0..1 in the video frame. */
export type Tool = 'pan' | Shape['type'] | 'eraser' | 'crop';
export const DRAW_TOOLS: Shape['type'][] = ['line', 'free', 'arrow', 'circle', 'rect', 'angle', 'vline', 'hline'];
export const PALETTE = ['#ff453a', '#ffd60a', '#32d74b', '#64d2ff', '#ffffff', '#bf5af2'];
export const WIDTHS = [2, 3, 5, 8];

export function angleAt(a: [number, number], v: [number, number], b: [number, number], w: number, h: number) {
  const ax = (a[0] - v[0]) * w, ay = (a[1] - v[1]) * h, bx = (b[0] - v[0]) * w, by = (b[1] - v[1]) * h;
  const d = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  return Math.abs((d * 180) / Math.PI);
}

/** Draw shapes on a 2D context sized w×h (pixels). `scale` multiplies line widths (e.g. for full-resolution export). */
export function drawShapes(ctx: CanvasRenderingContext2D, shapes: Shape[], w: number, h: number, scale = 1, preview?: Shape | null) {
  const all = preview ? [...shapes, preview] : shapes;
  for (const s of all) {
    const P = s.pts.map(([x, y]) => [x * w, y * h] as [number, number]);
    if (!P.length) continue;
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = s.width * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 3 * scale;
    ctx.beginPath();
    switch (s.type) {
      case 'free': P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); break;
      case 'line': case 'vline': case 'hline': {
        const [a, b] = [P[0], P[1] || P[0]];
        if (s.type !== 'line') ctx.setLineDash([10 * scale, 7 * scale]);
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); break;
      }
      case 'arrow': {
        const [a, b] = [P[0], P[1] || P[0]];
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const L = Math.max(12, s.width * 4) * scale;
        ctx.beginPath();
        ctx.moveTo(b[0], b[1]);
        ctx.lineTo(b[0] - L * Math.cos(ang - 0.45), b[1] - L * Math.sin(ang - 0.45));
        ctx.lineTo(b[0] - L * Math.cos(ang + 0.45), b[1] - L * Math.sin(ang + 0.45));
        ctx.closePath(); ctx.fill(); break;
      }
      case 'rect': {
        const [a, b] = [P[0], P[1] || P[0]];
        ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); break;
      }
      case 'circle': {
        const [a, b] = [P[0], P[1] || P[0]];
        const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
        ctx.ellipse(cx, cy, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, Math.PI * 2); ctx.stroke(); break;
      }
      case 'angle': {
        P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
        for (const [x, y] of P) { ctx.beginPath(); ctx.arc(x, y, Math.max(3, s.width) * scale, 0, Math.PI * 2); ctx.fill(); }
        if (P.length === 3) {
          const deg = angleAt(s.pts[0], s.pts[1], s.pts[2], w, h);
          const a1 = Math.atan2(P[0][1] - P[1][1], P[0][0] - P[1][0]), a2 = Math.atan2(P[2][1] - P[1][1], P[2][0] - P[1][0]);
          ctx.beginPath();
          let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
          ctx.arc(P[1][0], P[1][1], 26 * scale, a1, a1 + d, d < 0); ctx.stroke();
          const label = `${deg.toFixed(1)}°`;
          ctx.font = `600 ${15 * scale}px -apple-system, system-ui, sans-serif`;
          const tw = ctx.measureText(label).width;
          const lx = P[1][0] + 32 * scale, ly = P[1][1] - 10 * scale;
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(0,0,0,0.72)';
          ctx.fillRect(lx - 5 * scale, ly - 15 * scale, tw + 10 * scale, 21 * scale);
          ctx.fillStyle = s.color;
          ctx.fillText(label, lx, ly);
        }
        break;
      }
    }
    ctx.restore();
  }
}

/** Index of the shape nearest to point p (normalised), within `tol` (normalised), or -1. */
export function hitShape(shapes: Shape[], p: [number, number], tol = 0.03): number {
  let best = -1, bd = tol;
  const distSeg = (a: [number, number], b: [number, number]) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
  };
  shapes.forEach((s, i) => {
    let d = Infinity;
    const P = s.pts;
    if (s.type === 'rect' || s.type === 'circle') {
      const [a, b] = [P[0], P[1] || P[0]];
      const corners: [number, number][] = [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]];
      for (let k = 0; k < 4; k++) d = Math.min(d, distSeg(corners[k], corners[(k + 1) % 4]));
    } else for (let k = 0; k < P.length - 1; k++) d = Math.min(d, distSeg(P[k], P[k + 1]));
    if (P.length === 1) d = Math.hypot(p[0] - P[0][0], p[1] - P[0][1]);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

/** Capture the current video frame (optionally cropped and with drawings) as a PNG blob at the video's resolution. */
export async function captureFrame(video: HTMLVideoElement, shapes: Shape[], opts: { crop?: { x: number; y: number; w: number; h: number }; rotation?: number; cssWidth?: number } = {}): Promise<Blob | null> {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return null;
  const c = opts.crop || { x: 0, y: 0, w: 1, h: 1 };
  const sw = Math.round(c.w * vw), sh = Math.round(c.h * vh);
  const rot = ((opts.rotation || 0) % 360 + 360) % 360;
  const canvas = document.createElement('canvas');
  canvas.width = rot % 180 ? sh : sw;
  canvas.height = rot % 180 ? sw : sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.translate(-sw / 2, -sh / 2);
  ctx.drawImage(video, c.x * vw, c.y * vh, sw, sh, 0, 0, sw, sh);
  if (shapes.length) {
    ctx.translate(-c.x * vw, -c.y * vh);
    const scale = opts.cssWidth ? vw / opts.cssWidth : vw / 800;
    drawShapes(ctx, shapes, vw, vh, scale);
  }
  return new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'));
}
