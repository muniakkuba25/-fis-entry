'use client';
import Dexie, { type Table } from 'dexie';
import type {
  Annotation, BlobRec, CoachNote, Collection, Comparison, Conflict, CustomTag, Equipment, FisListPoint, Frame, Goal, Kv,
  Outbox, Place, Profile, Run, Service, Session, Template, Video, Wellness,
} from './types';

export class RaceDB extends Dexie {
  sessions!: Table<Session, string>;
  runs!: Table<Run, string>;
  videos!: Table<Video, string>;
  blobs!: Table<BlobRec, string>;
  annotations!: Table<Annotation, string>;
  comparisons!: Table<Comparison, string>;
  places!: Table<Place, string>;
  equipment!: Table<Equipment, string>;
  services!: Table<Service, string>;
  wellness!: Table<Wellness, string>;
  goals!: Table<Goal, string>;
  templates!: Table<Template, string>;
  collections!: Table<Collection, string>;
  tags!: Table<CustomTag, string>;
  fisList!: Table<FisListPoint, string>;
  frames!: Table<Frame, string>;
  profile!: Table<Profile, string>;
  kv!: Table<Kv, string>;
  outbox!: Table<Outbox, number>;
  conflicts!: Table<Conflict, string>;
  coachNotes!: Table<CoachNote, string>;

  constructor() {
    super('racediary');
    this.version(1).stores({
      sessions: 'id, date, kind, discipline, placeId, updatedAt',
      runs: 'id, sessionId, updatedAt',
      videos: 'id, sessionId, runId, recordedAt, fingerprint, updatedAt',
      blobs: 'id, kind',
      annotations: 'id, videoId, updatedAt',
      comparisons: 'id, updatedAt',
      places: 'id, name, cc, updatedAt',
      equipment: 'id, kind, updatedAt',
      services: 'id, equipmentId, date, updatedAt',
      wellness: 'id, date, updatedAt',
      goals: 'id, period, updatedAt',
      templates: 'id, updatedAt',
      collections: 'id, updatedAt',
      tags: 'id, kind, updatedAt',
      fisList: 'id, date, discipline, updatedAt',
      frames: 'id, videoId, updatedAt',
      profile: 'id',
      kv: 'key',
      outbox: '++seq, table, key',
      conflicts: 'id',
    });
    this.version(2).stores({ coachNotes: 'id, sessionId, runId, videoId, createdAt, updatedAt' });
  }
}

export const db = new RaceDB();

/** Tables whose rows are mirrored to the cloud when cloud sync is on. */
export const SYNCED_TABLES = [
  'sessions', 'runs', 'videos', 'annotations', 'comparisons', 'places', 'equipment', 'services', 'wellness',
  'goals', 'templates', 'collections', 'tags', 'fisList', 'frames', 'profile', 'coachNotes',
] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];

let recording = false; // set by the sync engine once cloud sync is configured and signed in
let suppress = 0; // > 0 while applying changes that came from the cloud
export function setOutboxRecording(on: boolean) { recording = on; }
export async function withoutOutbox<T>(fn: () => Promise<T>): Promise<T> {
  suppress++;
  try { return await fn(); } finally { suppress--; }
}

const remoteKeys = new Set<string>(); // "table:key" being written because the cloud sent it
/** Write records that came from the cloud without queueing them to be sent back. Only these keys are skipped. */
export async function applyRemote<T>(keys: string[], fn: () => Promise<T>): Promise<T> {
  keys.forEach((k) => remoteKeys.add(k));
  try { return await fn(); } finally { keys.forEach((k) => remoteKeys.delete(k)); }
}
export const isRecording = () => recording;

function track(table: string, key: string, op: 'put' | 'delete') {
  if (!recording || suppress > 0 || remoteKeys.has(table + ':' + key)) return;
  // Fire and forget: the outbox write runs in its own transaction.
  void db.outbox.add({ table, key, op, at: Date.now() }).catch(() => {});
  listeners.forEach((l) => l());
}
const listeners = new Set<() => void>();
export function onLocalChange(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }

for (const name of SYNCED_TABLES) {
  const t = db.table(name);
  const keyOf = (obj: { id?: string } | undefined, k: unknown) => String(k ?? obj?.id ?? '');
  t.hook('creating', function (primKey, obj) { const k = keyOf(obj, primKey); this.onsuccess = () => track(name, k, 'put'); });
  t.hook('updating', function (_mods, primKey) { const k = String(primKey); this.onsuccess = () => track(name, k, 'put'); });
  t.hook('deleting', function (primKey) { const k = String(primKey); this.onsuccess = () => track(name, k, 'delete'); });
}

/** Small files (photos, voice notes, thumbnails, saved frames) follow the diary to the cloud. Videos only upload when the user says so. */
export const MEDIA_KINDS = ['photo', 'voice', 'frame', 'thumb'] as const;
export const isMediaId = (id: string) => /^(photo|voice|frame|thumb):/.test(id);
const blobs = db.table('blobs');
blobs.hook('creating', function (primKey, obj) { const k = String(primKey ?? obj?.id ?? ''); if (isMediaId(k)) this.onsuccess = () => track('blobs', k, 'put'); });
blobs.hook('updating', function (_m, primKey) { const k = String(primKey); if (isMediaId(k)) this.onsuccess = () => track('blobs', k, 'put'); });
blobs.hook('deleting', function (primKey) { const k = String(primKey); if (isMediaId(k)) this.onsuccess = () => track('blobs', k, 'delete'); });

export const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
export const now = () => Date.now();

/** Put a record, keeping createdAt and refreshing updatedAt. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function save<T extends { id: string; createdAt?: number; updatedAt?: number }>(table: { put: (rec: any) => Promise<unknown> }, rec: T): Promise<T> {
  const t = now();
  const out = { ...rec, createdAt: rec.createdAt ?? t, updatedAt: t } as T;
  await table.put(out);
  return out;
}

export async function getKv<T>(key: string, fallback: T): Promise<T> {
  const r = await db.kv.get(key);
  return r ? (r.value as T) : fallback;
}
export async function setKv(key: string, value: unknown) { await db.kv.put({ key, value }); }

/** Delete a video with its file, thumbnail, drawings and saved frames, and take it out of runs and collections. */
export async function deleteVideo(id: string) {
  await db.transaction('rw', [db.videos, db.blobs, db.annotations, db.frames, db.runs, db.collections, db.comparisons], async () => {
    const frames = await db.frames.where('videoId').equals(id).toArray();
    await db.blobs.bulkDelete([id, 'thumb:' + id, 'orig:' + id, ...frames.map((f) => 'frame:' + f.id)]);
    await db.frames.bulkDelete(frames.map((f) => f.id));
    await db.annotations.where('videoId').equals(id).delete();
    const runs = await db.runs.filter((r) => r.videoIds.includes(id)).toArray();
    for (const r of runs) await save(db.runs, { ...r, videoIds: r.videoIds.filter((v) => v !== id) });
    const cols = await db.collections.filter((c) => c.videoIds.includes(id)).toArray();
    for (const c of cols) await save(db.collections, { ...c, videoIds: c.videoIds.filter((v) => v !== id) });
    const cmps = await db.comparisons.filter((c) => c.a === id || c.b === id).toArray();
    await db.comparisons.bulkDelete(cmps.map((c) => c.id));
    await db.videos.delete(id);
  });
}

/** Delete a session and its runs. Its videos are deleted too, or kept as unassigned videos. */
export async function deleteSession(id: string, withVideos: boolean) {
  const vids = await db.videos.where('sessionId').equals(id).toArray();
  if (withVideos) for (const v of vids) await deleteVideo(v.id);
  else for (const v of vids) await save(db.videos, { ...v, sessionId: undefined, runId: undefined });
  await db.runs.where('sessionId').equals(id).delete();
  await db.sessions.delete(id);
}

/** Copy a session (and its runs, without videos) to a new date. */
export async function duplicateSession(id: string, date: string): Promise<string | null> {
  const s = await db.sessions.get(id);
  if (!s) return null;
  const nid = uid();
  const t = now();
  await db.sessions.put({ ...s, id: nid, date, createdAt: t, updatedAt: t, demo: false, weather: undefined, ai: [] });
  const runs = await db.runs.where('sessionId').equals(id).toArray();
  for (const r of runs) await db.runs.put({ ...r, id: uid(), sessionId: nid, videoIds: [], time: undefined, splits: [], recordedAt: undefined, createdAt: t, updatedAt: t, demo: false });
  return nid;
}

export async function storageEstimate(): Promise<{ usage?: number; quota?: number; persisted?: boolean }> {
  try {
    const e = await navigator.storage?.estimate?.();
    const persisted = await navigator.storage?.persisted?.();
    return { usage: e?.usage, quota: e?.quota, persisted };
  } catch { return {}; }
}
export async function askPersistentStorage(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
