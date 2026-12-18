import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...v: ClassValue[]) => twMerge(clsx(v));
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
export const asset = (p: string) => `${BASE}${p.startsWith('/') ? p : '/' + p}`;

/* ---------- dates (sessions use local YYYY-MM-DD strings) ---------- */
export const pad2 = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const today = () => ymd(new Date());
export const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const addDays = (s: string, n: number) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const daysBetween = (a: string, b: string) => Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / 864e5);
export const startOfWeek = (s: string) => { const d = parseYmd(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return ymd(d); };
export const monthKey = (s: string) => s.slice(0, 7);

/** Ski season label for a date: July 1 to June 30, e.g. 2026-12-20 -> "2026/2027". */
export const seasonOf = (s: string) => { const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)); const a = m >= 7 ? y : y - 1; return `${a}/${a + 1}`; };
export const seasonRange = (season: string): [string, string] => { const a = Number(season.slice(0, 4)); return [`${a}-07-01`, `${a + 1}-06-30`]; };
export const currentSeason = () => seasonOf(today());

export function fmtDate(s: string | undefined, locale: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!s) return '';
  try { return parseYmd(s).toLocaleDateString(locale, opts); } catch { return s; }
}
export const fmtLongDate = (s: string, locale: string) => fmtDate(s, locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export function fmtDateTime(ms: number | undefined, locale: string) {
  if (!ms) return '';
  return new Date(ms).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
export function fmtTimeOfDay(ms: number | undefined, locale: string) {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
}

/** Race/run times: 67.42 -> "1:07.42"; 42.1 -> "42.10". */
export function fmtTime(s?: number | null) {
  if (s == null || !isFinite(s)) return '';
  const neg = s < 0; s = Math.abs(s);
  const m = Math.floor(s / 60), r = s - m * 60;
  const out = m ? `${m}:${r.toFixed(2).padStart(5, '0')}` : r.toFixed(2);
  return neg ? '-' + out : out;
}
export const fmtGap = (s?: number | null) => (s == null || !isFinite(s) ? '' : (s >= 0 ? '+' : '−') + fmtTime(Math.abs(s)));
/** Parse "1:07.42", "67.42", "1.07,42", "1:07,42" into seconds. */
export function parseTime(v: string): number | undefined {
  const t = v.trim().replace(',', '.');
  if (!t) return undefined;
  let m = t.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = t.match(/^(\d+)\.(\d{2})\.(\d{1,3})$/); // 1.07.42
  if (m) return Number(m[1]) * 60 + Number(m[2]) + Number('0.' + m[3]);
  const n = Number(t);
  return isFinite(n) && n > 0 ? n : undefined;
}
export const fmtDuration = (sec?: number) => {
  if (sec == null || !isFinite(sec)) return '';
  const m = Math.floor(sec / 60), s = Math.round(sec - m * 60);
  return m ? `${m}:${pad2(s)}` : `0:${pad2(s)}`;
};
export const fmtHours = (min: number) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? `${h} h ${m ? m + ' min' : ''}`.trim() : `${m} min`; };
export const fmtBytes = (b?: number) => {
  if (b == null) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = b;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
};
export const minutesBetween = (a?: string, b?: string) => {
  if (!a || !b) return undefined;
  const [h1, m1] = a.split(':').map(Number), [h2, m2] = b.split(':').map(Number);
  const d = h2 * 60 + m2 - (h1 * 60 + m1);
  return d > 0 ? d : undefined;
};
export const num = (v: string): number | undefined => { const t = v.trim().replace(',', '.'); if (!t) return undefined; const n = Number(t); return isFinite(n) ? n : undefined; };
export const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : undefined);
export const round1 = (n?: number) => (n == null ? undefined : Math.round(n * 10) / 10);
export const fmt1 = (n?: number, locale?: string) => (n == null ? '–' : n.toLocaleString(locale, { maximumFractionDigits: 1 }));

/** Country code -> flag emoji. */
export const flag = (cc?: string) => (cc && /^[a-z]{2}$/i.test(cc) ? String.fromCodePoint(...cc.toUpperCase().split('').map((c) => 127397 + c.charCodeAt(0))) : '');
export const countryName = (cc: string | undefined, locale: string) => {
  if (!cc) return '';
  try { return new Intl.DisplayNames([locale], { type: 'region' }).of(cc.toUpperCase()) || cc; } catch { return cc; }
};
/** Great-circle distance in km. */
export function km(aLat: number, aLon: number, bLat: number, bLon: number) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLon = (bLon - aLon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase();

export function download(blob: Blob, name: string) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60_000);
}
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
