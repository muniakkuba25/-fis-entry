'use client';
import { db, now, save, uid } from './db';
import { readVideoMeta, type VideoMeta } from './mp4meta';
import { km, pad2, ymd } from './util';
import { loadVenues, type PlaceHit } from './places';
import type { Run, Session, Video } from './types';

/** Content fingerprint for duplicate detection: size + the first and last 64 KB. */
export async function fingerprint(file: Blob): Promise<string> {
  const head = await file.slice(0, 65536).arrayBuffer();
  const tail = await file.slice(Math.max(0, file.size - 65536)).arrayBuffer();
  const buf = new Uint8Array(head.byteLength + tail.byteLength + 8);
  buf.set(new Uint8Array(head), 0);
  buf.set(new Uint8Array(tail), head.byteLength);
  new DataView(buf.buffer).setFloat64(head.byteLength + tail.byteLength, file.size);
  try {
    const d = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    let h = 2166136261;
    for (let i = 0; i < buf.length; i += 7) h = Math.imul(h ^ buf[i], 16777619);
    return `${file.size.toString(36)}-${(h >>> 0).toString(36)}`;
  }
}

export interface Probe { thumb?: Blob; duration?: number; width?: number; height?: number; playable: boolean }
/** Decode a frame in the browser to make a thumbnail. Also tells whether this browser can play the file at all. */
export function probeVideo(src: Blob | string, at?: number, maxW = 480, timeoutMs = 12000): Promise<Probe> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const url = typeof src === 'string' ? src : URL.createObjectURL(src);
    let done = false;
    const finish = (p: Probe) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      v.removeAttribute('src');
      v.load();
      if (typeof src !== 'string') URL.revokeObjectURL(url);
      resolve(p);
    };
    const timer = setTimeout(() => finish({ playable: false }), timeoutMs);
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    v.onerror = () => finish({ playable: false });
    v.onloadedmetadata = () => {
      const d = isFinite(v.duration) ? v.duration : undefined;
      const t = at ?? Math.min(1.2, (d || 4) * 0.25);
      try { v.currentTime = Math.max(0.01, t); } catch { finish({ playable: false, duration: d }); }
    };
    v.onseeked = () => {
      const w = v.videoWidth, h = v.videoHeight;
      if (!w || !h) { finish({ playable: false, duration: isFinite(v.duration) ? v.duration : undefined }); return; }
      const s = Math.min(1, maxW / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.round(w * s);
      c.height = Math.round(h * s);
      const ctx = c.getContext('2d');
      if (!ctx) { finish({ playable: true, duration: v.duration, width: w, height: h }); return; }
      ctx.drawImage(v, 0, 0, c.width, c.height);
      c.toBlob((b) => finish({ thumb: b || undefined, duration: isFinite(v.duration) ? v.duration : undefined, width: w, height: h, playable: true }), 'image/jpeg', 0.82);
    };
    v.src = url;
  });
}

/** Local wall-clock time "YYYY-MM-DDTHH:MM:SS" for a moment, in this device's time zone. */
export function localStamp(ms: number) {
  const d = new Date(ms);
  return `${ymd(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export interface ImportItem {
  key: string;
  file: File;
  meta: VideoMeta;
  probe: Probe;
  fingerprint: string;
  duplicateOf?: string; // id of an existing video with the same content
  recordedAt: number;
  recordedLocal: string;
  dateSource: 'metadata' | 'file' | 'manual';
  date: string;
  name: string;
}

/** Read metadata, fingerprint and a thumbnail for each file. Runs two at a time to keep memory low on phones. */
export async function analyzeFiles(files: File[], onProgress?: (done: number, total: number) => void): Promise<ImportItem[]> {
  const out: ImportItem[] = new Array(files.length);
  const existing = new Map((await db.videos.toArray()).map((v) => [v.fingerprint, v.id]));
  let done = 0;
  const one = async (i: number) => {
    const f = files[i];
    const [meta, fp, probe] = await Promise.all([readVideoMeta(f).catch(() => ({} as VideoMeta)), fingerprint(f), probeVideo(f)]);
    const fromMeta = meta.creation?.getTime();
    const recordedAt = fromMeta ?? f.lastModified ?? Date.now();
    const recordedLocal = meta.creationLocal ?? localStamp(recordedAt);
    out[i] = {
      key: `${i}-${fp}`, file: f, meta, probe, fingerprint: fp, duplicateOf: existing.get(fp), recordedAt, recordedLocal,
      dateSource: fromMeta ? 'metadata' : 'file', date: recordedLocal.slice(0, 10), name: f.name.replace(/\.[^.]+$/, ''),
    };
    onProgress?.(++done, files.length);
  };
  let next = 0;
  const worker = async () => { while (next < files.length) { const i = next++; await one(i); } };
  await Promise.all([worker(), worker()]);
  // duplicates inside the same selection
  const seen = new Map<string, string>();
  for (const it of out) { if (!it.duplicateOf && seen.has(it.fingerprint)) it.duplicateOf = 'batch'; seen.set(it.fingerprint, it.key); }
  return out.sort((a, b) => a.recordedAt - b.recordedAt);
}

/** Nearest saved place (15 km) or built-in ski venue (25 km) to a GPS point. */
export async function suggestPlaceFor(gps?: { lat: number; lon: number }): Promise<{ placeId?: string; hit?: PlaceHit; distanceKm?: number } | null> {
  if (!gps) return null;
  let best: { placeId?: string; hit?: PlaceHit; distanceKm: number } | null = null;
  for (const p of await db.places.toArray()) {
    if (p.lat == null || p.lon == null) continue;
    const d = km(gps.lat, gps.lon, p.lat, p.lon);
    if (d <= 15 && (!best || d < best.distanceKm)) best = { placeId: p.id, distanceKm: d };
  }
  if (best) return best;
  for (const v of await loadVenues()) {
    if (v.lat == null || v.lon == null) continue;
    const d = km(gps.lat, gps.lon, v.lat, v.lon);
    if (d <= 25 && (!best || d < best.distanceKm)) best = { hit: { key: `builtin:${v.n}:${v.c}`, name: v.n, cc: v.c, lat: v.lat, lon: v.lon, elevation: v.e, kind: 'ski', source: 'builtin' }, distanceKm: d };
  }
  return best;
}

/** Videos recorded within `gapS` seconds of each other: likely the same run filmed from two cameras. */
export function sameMoment(a: { recordedAt: number; duration?: number }, b: { recordedAt: number }, gapS = 25) {
  return Math.abs(a.recordedAt - b.recordedAt) <= gapS * 1000;
}

/** Store one imported file: the video itself (on this device), its thumbnail and its record. */
export async function storeVideo(it: ImportItem, opts: { sessionId?: string; runId?: string; angle?: string; demo?: boolean }): Promise<Video> {
  const id = uid();
  const t = now();
  await db.blobs.put({ id, blob: it.file, kind: 'video', createdAt: t });
  if (it.probe.thumb) await db.blobs.put({ id: 'thumb:' + id, blob: it.probe.thumb, kind: 'thumb', createdAt: t });
  const m = it.meta;
  const rot = m.rotation || 0;
  const v: Video = {
    id, sessionId: opts.sessionId, runId: opts.runId, angle: opts.angle, name: it.name, fileName: it.file.name, size: it.file.size, type: it.file.type || (it.file.name.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4'),
    duration: m.duration ?? it.probe.duration, width: it.probe.width ?? (rot % 180 ? m.height : m.width), height: it.probe.height ?? (rot % 180 ? m.width : m.height), rotation: rot, fps: m.fps, codec: m.codec,
    recordedAt: it.recordedAt, recordedLocal: it.recordedLocal, tzOffsetMin: m.tzOffsetMin, dateSource: it.dateSource, gps: m.gps,
    fingerprint: it.fingerprint, tags: [], hasBlob: true, createdAt: t, updatedAt: t, demo: opts.demo,
  };
  await db.videos.put(v);
  return v;
}

/** Make a run for a video in a session (numbered after the session's existing runs). */
export async function addRunWithVideos(sessionId: string, videoIds: string[], recordedAt?: number, demo?: boolean): Promise<Run> {
  const runs = await db.runs.where('sessionId').equals(sessionId).toArray();
  const n = runs.reduce((m, r) => Math.max(m, r.n), 0) + 1;
  const r: Run = { id: uid(), sessionId, n, videoIds, recordedAt, splits: [], status: 'finished', mistakes: [], strengths: [], equipmentIds: [], createdAt: now(), updatedAt: now(), demo };
  await db.runs.put(r);
  for (const vid of videoIds) { const v = await db.videos.get(vid); if (v) await save(db.videos, { ...v, sessionId, runId: r.id }); }
  return r;
}

/** Renumber a session's runs by recording time (runs without a time keep their order at the end). */
export async function renumberRuns(sessionId: string) {
  const runs = await db.runs.where('sessionId').equals(sessionId).toArray();
  runs.sort((a, b) => (a.recordedAt ?? 9e15) - (b.recordedAt ?? 9e15) || a.n - b.n);
  for (let i = 0; i < runs.length; i++) if (runs[i].n !== i + 1) await save(db.runs, { ...runs[i], n: i + 1 });
}

/** A new, empty training session for a day (used when importing videos for a day without one). */
export function blankSession(date: string, extra?: Partial<Session>): Session {
  return {
    id: uid(), kind: 'training', date, discipline: 'GS', sessionType: 'gates', course: {}, snow: { start: [], end: [] }, weatherKinds: [], equipmentIds: [],
    journal: {}, voiceNoteIds: [], tech: {}, mistakes: [], strengths: [], createdAt: now(), updatedAt: now(), ...extra,
  };
}

/** Thumbnail for a video, made on demand when it is missing (e.g. a video that arrived from the cloud). */
export async function ensureThumb(videoId: string): Promise<void> {
  if (await db.blobs.get('thumb:' + videoId)) return;
  const b = await db.blobs.get(videoId);
  if (!b) return;
  const p = await probeVideo(b.blob);
  if (p.thumb) await db.blobs.put({ id: 'thumb:' + videoId, blob: p.thumb, kind: 'thumb', createdAt: now() });
}

/** Move a video to another session and run ('new' makes a new run for it), or out of any session (library only). */
export async function moveVideo(id: string, sessionId?: string, runId?: string) {
  const v = await db.videos.get(id);
  if (!v) return;
  if (v.runId && v.runId !== runId) {
    const old = await db.runs.get(v.runId);
    if (old) await save(db.runs, { ...old, videoIds: old.videoIds.filter((x) => x !== id) });
  }
  if (sessionId && runId === 'new') { await addRunWithVideos(sessionId, [id], v.recordedAt, v.demo); return; }
  const rid = sessionId ? runId : undefined;
  if (rid) {
    const r = await db.runs.get(rid);
    if (r && !r.videoIds.includes(id)) await save(db.runs, { ...r, videoIds: [...r.videoIds, id] });
  }
  await save(db.videos, { ...v, sessionId, runId: rid });
}
