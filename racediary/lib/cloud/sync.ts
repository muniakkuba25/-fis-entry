'use client';
import type { AuthChangeEvent, RealtimeChannel, Session as AuthSession } from '@supabase/supabase-js';
import { applyRemote, db, getKv, isMediaId, onLocalChange, setKv, setOutboxRecording, SYNCED_TABLES } from '../db';
import type { Outbox } from '../types';
import { getClient } from './client';
import { loadCloudConfig } from './config';
import { forgetMissingMedia, kickUploads, refreshUploadCount, removeMedia, uploadMedia } from './media';
import { deviceId, deviceName, rt, videoPath } from './runtime';
import { getCloudStatus, setCloudStatus } from './status';

/*
 * Sync model
 * - Every change on this device is written to IndexedDB first (works offline) and its key goes into the outbox.
 * - push(): sends the outbox to public.records (one row per record). The server keeps the version with the newest
 *   updatedAt, so a late, older edit never overwrites a newer one.
 * - pull(): fetches rows changed since the last pull (server_at cursor) and applies the ones newer than this device's copy.
 *   If both sides changed the same record, the newer one is kept and the other is saved in "conflicts" so it can be restored.
 * - Realtime: a change from another device (or a coach) wakes a pull right away.
 */

type Row = { tbl: string; id: string; data: Record<string, unknown> | null; deleted: boolean; updated_at: number; server_at: string; device: string | null };
type Rec = { id: string; updatedAt?: number; demo?: boolean } & Record<string, unknown>;
type OutRow = { user_id: string; tbl: string; id: string; data: Rec | null; deleted: boolean; updated_at: number; device: string };

const TABLES = new Set<string>(SYNCED_TABLES);
let channel: RealtimeChannel | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let busy = false;
let again = false;
let manualSignOut = false;
let started = false;
let waiting: { id: string; email: string | null } | null = null;

const errText = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));

export async function startCloud() {
  if (started) return;
  started = true;
  const cfg = await loadCloudConfig();
  rt.cfg = cfg;
  setCloudStatus({ configured: !!cfg, online: navigator.onLine });
  if (!cfg) { setCloudStatus({ ready: true }); return; }
  const sb = getClient(cfg);
  rt.sb = sb;
  if (/type=recovery/.test(location.hash)) setCloudStatus({ recovery: true });
  // Supabase asks not to call it from inside this callback, so the work runs right after it.
  sb.auth.onAuthStateChange((event, session) => { setTimeout(() => { void onAuthEvent(event, session); }, 0); });
  try {
    const { data } = await sb.auth.getSession();
    await useSession(data.session);
  } catch (e) { setCloudStatus({ error: errText(e) }); }
  setCloudStatus({ ready: true });
  window.addEventListener('online', () => { setCloudStatus({ online: true }); schedule(0); void kickUploads(); });
  window.addEventListener('offline', () => setCloudStatus({ online: false }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(300); });
  onLocalChange(() => { void countPending(); schedule(1500); });
  setInterval(() => { if (document.visibilityState === 'visible') schedule(0); }, 60_000);
  setInterval(() => { void heartbeat(); }, 30 * 60_000);
}

async function onAuthEvent(event: AuthChangeEvent, session: AuthSession | null) {
  if (event === 'PASSWORD_RECOVERY') setCloudStatus({ recovery: true });
  if (event === 'SIGNED_OUT') { await onSignedOut(); return; }
  await useSession(session);
}

async function useSession(session: AuthSession | null) {
  const sb = rt.sb!;
  if (!session) {
    if (rt.userId) await onSignedOut();
    else setCloudStatus({ signedIn: false, mfaNeeded: false });
    return;
  }
  const user = session.user;
  setCloudStatus({ email: user.email, emailConfirmed: !!user.email_confirmed_at });
  // Optional two-step verification: wait for the code before opening the diary.
  const aal = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.data && aal.data.nextLevel === 'aal2' && aal.data.currentLevel !== 'aal2') {
    setCloudStatus({ mfaNeeded: true, signedIn: false });
    return;
  }
  setCloudStatus({ mfaNeeded: false });
  if (rt.userId === user.id) { schedule(0); return; }
  if (waiting?.id === user.id) return; // still waiting for the merge answer
  const owner = await getKv<string | null>('cloud.owner', null);
  if (owner && owner !== user.id) await wipeLocal(); // another account's copy: never show it to this account
  if (owner !== user.id) {
    const n = await localRecordCount();
    if (n > 0) {
      waiting = { id: user.id, email: user.email ?? null };
      setCloudStatus({ needsMerge: n, signedIn: false });
      return;
    }
    await setKv('cloud.owner', user.id);
  }
  activate(user.id, user.email ?? null);
}

function activate(id: string, email: string | null) {
  rt.userId = id;
  rt.email = email;
  forgetMissingMedia();
  setOutboxRecording(true);
  setCloudStatus({ signedIn: true, userId: id, email: email ?? undefined, needsMerge: undefined, signedOutElsewhere: false, error: undefined });
  subscribeRealtime();
  void heartbeat();
  schedule(0);
  void kickUploads();
}

/** The user chose what happens to the diary that was on this device before signing in. */
export async function resolveMerge(choice: 'add' | 'fresh') {
  if (!waiting) return;
  const u = waiting;
  if (choice === 'fresh') await wipeLocal();
  else await enqueueEverything();
  await setKv('cloud.owner', u.id);
  waiting = null;
  setCloudStatus({ needsMerge: undefined });
  activate(u.id, u.email);
}

async function localRecordCount() {
  let n = 0;
  for (const name of ['sessions', 'runs', 'videos', 'equipment', 'wellness', 'goals', 'fisList', 'annotations'] as const) {
    n += await db.table(name).filter((r: Rec) => !r.demo).count();
  }
  return n;
}

async function enqueueEverything() {
  const at = Date.now();
  const items: Outbox[] = [];
  for (const name of SYNCED_TABLES) {
    for (const r of (await db.table(name).toArray()) as Rec[]) if (!r.demo) items.push({ table: name, key: String(r.id), op: 'put', at });
  }
  for (const k of await db.blobs.toCollection().primaryKeys()) {
    const id = String(k);
    if (isMediaId(id)) items.push({ table: 'blobs', key: id, op: 'put', at });
  }
  await db.outbox.bulkAdd(items);
}

/** Remove the account's copy from this device (on sign-out, or before another account signs in). */
export async function wipeLocal() {
  setOutboxRecording(false);
  const tables = [...SYNCED_TABLES.map((t) => db.table(t)), db.blobs, db.outbox, db.conflicts];
  await db.transaction('rw', tables, async () => { for (const t of tables) await t.clear(); });
  await setKv('cloud.owner', null);
  await setKv('cloud.cursor', null);
  setCloudStatus({ pending: 0, conflicts: 0, uploads: 0 });
}

async function onSignedOut() {
  const wasActive = !!rt.userId;
  unsubscribeRealtime();
  rt.userId = null;
  rt.email = null;
  setOutboxRecording(false);
  if (wasActive && !manualSignOut) {
    // Ended from elsewhere ("log out everywhere", password change, account removed). Remove this device's copy
    // unless something here never reached the cloud: then keep it, so nothing is lost, and ask to sign in again.
    const unsent = await db.outbox.count();
    const localOnlyVideos = await db.videos.filter((v) => !v.demo && v.hasBlob && v.cloud?.state !== 'done').count();
    if (!unsent && !localOnlyVideos) await wipeLocal();
    setCloudStatus({ signedOutElsewhere: true });
  }
  manualSignOut = false;
  setCloudStatus({ signedIn: false, userId: undefined, syncing: false, mfaNeeded: false });
}

/** Sign out. 'local': this device. 'global': every device. 'others': every device except this one. */
export async function signOutCloud(scope: 'local' | 'global' | 'others' = 'local') {
  const sb = rt.sb;
  if (!sb) return;
  if (scope === 'others') {
    const { error } = await sb.auth.signOut({ scope: 'others' });
    if (error) throw error;
    await sb.from('devices').delete().neq('id', deviceId());
    return;
  }
  manualSignOut = true;
  try { if (navigator.onLine) await push(); } catch { /* the warning before sign-out covered this */ }
  if (scope === 'global') await sb.from('devices').delete().neq('id', '').then(() => {}, () => {});
  else await sb.from('devices').delete().eq('id', deviceId()).then(() => {}, () => {});
  const { error } = await sb.auth.signOut({ scope });
  if (error && scope === 'global') { manualSignOut = false; throw error; }
  unsubscribeRealtime();
  rt.userId = null;
  await wipeLocal();
  setCloudStatus({ signedIn: false, userId: undefined, email: undefined });
}

/** What would be lost by signing out on this device now. */
export async function signOutRisk() {
  const unsent = new Set((await db.outbox.toArray()).map((o) => o.table + ':' + o.key)).size;
  const localOnlyVideos = await db.videos.filter((v) => !v.demo && !!v.hasBlob && v.cloud?.state !== 'done').count();
  return { unsent, localOnlyVideos };
}

export async function deleteAccount() {
  const sb = rt.sb!;
  const uid = rt.userId!;
  const clear = async (bucket: string, folder: string) => {
    for (let i = 0; i < 200; i++) {
      const { data, error } = await sb.storage.from(bucket).list(folder, { limit: 100 });
      if (error) throw error;
      const files = (data || []).filter((f) => f.id);
      if (!files.length) return;
      const { error: e2 } = await sb.storage.from(bucket).remove(files.map((f) => `${folder}/${f.name}`));
      if (e2) throw e2;
    }
  };
  await clear('videos', uid);
  for (const f of ['photo', 'voice', 'frame', 'thumb']) await clear('media', `${uid}/${f}`);
  const { error } = await sb.rpc('delete_my_account');
  if (error) throw error;
  manualSignOut = true;
  unsubscribeRealtime();
  rt.userId = null;
  await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  await wipeLocal();
  setCloudStatus({ signedIn: false, userId: undefined, email: undefined });
}

/* ---------------- sync passes ---------------- */
function schedule(ms: number) {
  if (!rt.userId) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void syncNow(); }, ms);
}

export async function syncNow() {
  if (!rt.userId || !rt.sb) return;
  if (!navigator.onLine) { setCloudStatus({ online: false }); return; }
  if (busy) { again = true; return; }
  busy = true;
  setCloudStatus({ syncing: true, online: true });
  try {
    await push();
    await pull();
    await push();
    setCloudStatus({ error: undefined, lastSync: Date.now() });
  } catch (e) {
    setCloudStatus({ error: errText(e) });
  } finally {
    busy = false;
    setCloudStatus({ syncing: false });
    await countPending();
    await refreshUploadCount();
    if (again) { again = false; schedule(500); }
  }
}

export async function countPending() {
  const keys = new Set((await db.outbox.toArray()).map((o) => o.table + ':' + o.key));
  setCloudStatus({ pending: keys.size, conflicts: await db.conflicts.count() });
}

async function push() {
  const sb = rt.sb!;
  const uid = rt.userId!;
  const dev = deviceId();
  for (let round = 0; round < 50; round++) {
    const items = await db.outbox.orderBy('seq').limit(400).toArray();
    if (!items.length) return;
    const latest = new Map<string, Outbox>();
    for (const it of items) latest.set(it.table + ':' + it.key, it);
    const rows: OutRow[] = [];
    const mediaPut: string[] = [], mediaDel: string[] = [], videoDel: string[] = [];
    for (const it of latest.values()) {
      if (it.table === 'blobs') { (it.op === 'put' ? mediaPut : mediaDel).push(it.key); continue; }
      if (!TABLES.has(it.table)) continue;
      const rec = it.op === 'put' ? ((await db.table(it.table).get(it.key)) as Rec | undefined) : undefined;
      if (rec?.demo) continue; // example data stays on the device
      if (!rec) {
        rows.push({ user_id: uid, tbl: it.table, id: it.key, data: null, deleted: true, updated_at: Date.now(), device: dev });
        if (it.table === 'videos') videoDel.push(it.key);
        continue;
      }
      rows.push({ user_id: uid, tbl: it.table, id: it.key, data: rec, deleted: false, updated_at: rec.updatedAt || Date.now(), device: dev });
    }
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await sb.from('records').upsert(rows.slice(i, i + 200), { onConflict: 'user_id,tbl,id' });
      if (error) throw error;
    }
    for (const id of mediaPut) {
      const r = await uploadMedia(id);
      if (r === 'retry') throw new Error('A photo or voice note could not be uploaded yet.');
    }
    if (mediaDel.length) await removeMedia(mediaDel);
    if (videoDel.length) {
      await sb.storage.from('videos').remove(videoDel.map((id) => videoPath(uid, id)));
      await removeMedia(videoDel.map((id) => 'thumb:' + id));
    }
    const maxSeq = items[items.length - 1].seq!;
    await db.outbox.where('seq').belowOrEqual(maxSeq).delete();
    if (items.length < 400) return;
  }
}

async function pull() {
  const sb = rt.sb!;
  const uid = rt.userId!;
  const cursor = await getKv<string | null>('cloud.cursor', null);
  const first = !cursor;
  // Re-read the last two minutes: a write that committed late is not missed. Applying a row twice changes nothing.
  // (server times have microseconds; keep milliseconds so every browser can read them)
  const cursorMs = cursor ? Date.parse(cursor.replace(/(\.\d{3})\d+/, '$1')) : NaN;
  const since = Number.isFinite(cursorMs) ? new Date(cursorMs - 120_000).toISOString() : '1970-01-01T00:00:00.000Z';
  const pending = new Set((await db.outbox.toArray()).map((o) => o.table + ':' + o.key));
  let newest = cursor;
  let gotProfile = false;
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await sb.from('records')
      .select('tbl,id,data,deleted,updated_at,server_at,device')
      .eq('user_id', uid).gt('server_at', since)
      .order('server_at', { ascending: true }).order('tbl').order('id')
      .range(offset, offset + 499);
    if (error) throw error;
    const rows = (data || []) as Row[];
    for (const r of rows) {
      if (r.tbl === 'profile') gotProfile = true;
      await applyRow(r, pending);
    }
    if (rows.length) newest = rows[rows.length - 1].server_at;
    if (rows.length < 500) break;
  }
  if (newest && newest !== cursor) await setKv('cloud.cursor', newest);
  // A brand-new account: send this device's profile up.
  if (first && !gotProfile && (await db.profile.get('me'))) await db.outbox.add({ table: 'profile', key: 'me', op: 'put', at: Date.now() });
}

async function applyRow(r: Row, pending: Set<string>) {
  const key = r.tbl + ':' + r.id;
  if (r.tbl === 'blobs') { if (r.deleted) await applyRemote([key], () => db.blobs.delete(r.id)); return; }
  if (!TABLES.has(r.tbl)) return;
  const t = db.table(r.tbl);
  const local = (await t.get(r.id)) as Rec | undefined;
  const isPending = pending.has(key);
  const lu = local?.updatedAt || 0;
  if (r.deleted) {
    if (!local) return;
    if (isPending && lu > r.updated_at) return; // changed here after it was deleted elsewhere: keep it, it will be sent
    if (isPending) { await saveConflict(r.tbl, r.id, local, null, 'remote'); await dropPending(r.tbl, r.id); }
    await applyRemote([key, 'blobs:thumb:' + r.id], async () => {
      await t.delete(r.id);
      if (r.tbl === 'videos') await db.blobs.bulkDelete([r.id, 'orig:' + r.id, 'thumb:' + r.id]);
    });
    return;
  }
  if (!r.data) return;
  if (local && lu === r.updated_at) return; // already have this version
  if (local && lu > r.updated_at) {
    if (!isPending) await db.outbox.add({ table: r.tbl, key: r.id, op: 'put', at: Date.now() }); // newer here but never sent
    else if (r.device && r.device !== deviceId()) await saveConflict(r.tbl, r.id, local, r.data, 'local');
    return;
  }
  if (local && isPending && r.device && r.device !== deviceId()) {
    await saveConflict(r.tbl, r.id, local, r.data, 'remote');
    await dropPending(r.tbl, r.id);
  }
  let rec = r.data as Rec;
  if (r.tbl === 'videos') rec = { ...rec, hasBlob: !!(await db.blobs.get(r.id)) };
  await applyRemote([key], () => t.put(rec));
}

async function saveConflict(table: string, key: string, local: unknown, remote: unknown, kept: 'local' | 'remote') {
  if (JSON.stringify(local) === JSON.stringify(remote)) return;
  await db.conflicts.put({ id: `${table}:${key}:${Date.now()}`, table, key, local, remote, at: Date.now(), kept });
}
async function dropPending(table: string, key: string) {
  await db.outbox.where('table').equals(table).filter((o) => o.key === key).delete();
}

/** Restore the version that was not kept. */
export async function useOtherVersion(conflictId: string) {
  const c = await db.conflicts.get(conflictId);
  if (!c) return;
  const other = (c.kept === 'local' ? c.remote : c.local) as Rec | null;
  const t = db.table(c.table);
  if (other) await t.put({ ...other, updatedAt: Date.now() });
  else await t.delete(c.key);
  await db.conflicts.delete(conflictId);
  await countPending();
}

/* ---------------- realtime and devices ---------------- */
function subscribeRealtime() {
  unsubscribeRealtime();
  const sb = rt.sb!;
  channel = sb.channel('records-' + rt.userId)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `user_id=eq.${rt.userId}` }, (p) => {
      const row = (p.new || {}) as { device?: string };
      if (row.device && row.device === deviceId()) return; // this device's own change
      schedule(400);
    })
    .subscribe();
}
function unsubscribeRealtime() {
  if (channel && rt.sb) void rt.sb.removeChannel(channel);
  channel = null;
}

async function heartbeat() {
  if (!rt.sb || !rt.userId || !navigator.onLine) return;
  await rt.sb.from('devices').upsert({ id: deviceId(), name: deviceName(), last_seen: new Date().toISOString() }, { onConflict: 'user_id,id' }).then(() => {}, () => {});
}

export async function listDevices(): Promise<{ id: string; name: string | null; last_seen: string; created_at: string; current: boolean }[]> {
  if (!rt.sb || !rt.userId) return [];
  const { data, error } = await rt.sb.from('devices').select('id,name,last_seen,created_at').order('last_seen', { ascending: false });
  if (error) throw error;
  const me = deviceId();
  return (data || []).map((d) => ({ ...d, current: d.id === me }));
}

export const cloudReady = () => getCloudStatus().ready;
