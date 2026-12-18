'use client';
import * as tus from 'tus-js-client';
import { useSyncExternalStore } from 'react';
import { applyRemote, db, getKv, isMediaId, now, save, setKv } from '../db';
import type { BlobRec, Video } from '../types';
import { mediaPath, rt, signedIn, videoPath } from './runtime';
import { setCloudStatus } from './status';

/* ---------------- small files: photos, voice notes, thumbnails, frames ---------------- */
const kindOf = (id: string): BlobRec['kind'] => (id.split(':')[0] as BlobRec['kind']);

export async function uploadMedia(id: string): Promise<'ok' | 'skip' | 'retry'> {
  if (!signedIn()) return 'retry';
  const rec = await db.blobs.get(id);
  if (!rec) return 'skip';
  if (id.startsWith('thumb:')) {
    // A video's thumbnail is a picture from the video: it goes up only with the video.
    const v = await db.videos.get(id.slice(6));
    if (!v || v.cloud?.state !== 'done') return 'skip';
  }
  const { error } = await rt.sb!.storage.from('media').upload(mediaPath(rt.userId!, id), rec.blob, { upsert: true, contentType: rec.blob.type || 'application/octet-stream' });
  if (!error) return 'ok';
  const status = Number((error as { statusCode?: string | number }).statusCode || 0);
  return status >= 400 && status < 500 && status !== 401 && status !== 429 ? 'skip' : 'retry';
}
export async function removeMedia(ids: string[]) {
  if (!signedIn() || !ids.length) return;
  await rt.sb!.storage.from('media').remove(ids.map((id) => mediaPath(rt.userId!, id)));
}

const missing = new Set<string>();
const inflight = new Map<string, Promise<boolean>>();
/** A photo or thumbnail that is in the cloud but not on this device: download it once and keep it. */
export function fetchRemoteMedia(id: string): Promise<boolean> {
  if (!signedIn() || !isMediaId(id) || missing.has(id)) return Promise.resolve(false);
  let p = inflight.get(id);
  if (!p) {
    p = (async () => {
      const { data, error } = await rt.sb!.storage.from('media').download(mediaPath(rt.userId!, id));
      if (error || !data) { missing.add(id); return false; }
      await applyRemote(['blobs:' + id], () => db.blobs.put({ id, blob: data, kind: kindOf(id), createdAt: now() }));
      return true;
    })().finally(() => inflight.delete(id));
    inflight.set(id, p);
  }
  return p;
}
export const forgetMissingMedia = () => missing.clear();

/* ---------------- video files ---------------- */
const urlCache = new Map<string, { url: string; until: number }>();
/** A temporary private link to a video in the cloud (an hour). Works for the athlete and for coaches they shared videos with. */
export async function signedVideoUrl(videoId: string, owner = rt.userId): Promise<string | null> {
  if (!rt.sb || !owner) return null;
  const key = owner + '/' + videoId;
  const c = urlCache.get(key);
  if (c && c.until > Date.now() + 60_000) return c.url;
  const { data, error } = await rt.sb.storage.from('videos').createSignedUrl(videoPath(owner, videoId), 3600);
  if (error || !data?.signedUrl) return null;
  urlCache.set(key, { url: data.signedUrl, until: Date.now() + 3600_000 });
  return data.signedUrl;
}
export async function signedMediaUrl(blobId: string, owner: string): Promise<string | null> {
  if (!rt.sb) return null;
  const key = owner + '/m/' + blobId;
  const c = urlCache.get(key);
  if (c && c.until > Date.now() + 60_000) return c.url;
  const { data, error } = await rt.sb.storage.from('media').createSignedUrl(mediaPath(owner, blobId), 3600);
  if (error || !data?.signedUrl) return null;
  urlCache.set(key, { url: data.signedUrl, until: Date.now() + 3600_000 });
  return data.signedUrl;
}

/** Keep a cloud video on this device too, for watching without internet. */
export async function downloadVideoToDevice(v: Video, onProgress?: (p: number) => void): Promise<boolean> {
  const url = await signedVideoUrl(v.id);
  if (!url) return false;
  const res = await fetch(url);
  if (!res.ok || !res.body) return false;
  const total = Number(res.headers.get('content-length')) || v.size || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    if (total) onProgress?.(Math.min(1, got / total));
  }
  const blob = new Blob(parts as BlobPart[], { type: v.type || res.headers.get('content-type') || 'video/mp4' });
  await applyRemote(['videos:' + v.id], async () => {
    await db.blobs.put({ id: v.id, blob, kind: 'video', createdAt: now() });
    await db.videos.update(v.id, { hasBlob: true });
  });
  return true;
}
/** Free space: delete this device's copy of a video that is safely in the cloud. */
export async function removeLocalVideoCopy(v: Video) {
  if (v.cloud?.state !== 'done') return false;
  await applyRemote(['videos:' + v.id], async () => {
    // the cloud only has a smaller copy: keep the full-quality original
    await db.blobs.bulkDelete(v.smallerCopy ? [v.id] : [v.id, 'orig:' + v.id]);
    await db.videos.update(v.id, { hasBlob: false });
  });
  return true;
}

/* ---------------- the upload queue ---------------- */
const progress = new Map<string, number>();
const subs = new Set<() => void>();
let snapshot = new Map(progress);
const emit = () => { snapshot = new Map(progress); subs.forEach((f) => f()); };
export function useUploadProgress(): Map<string, number> {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => snapshot, () => snapshot);
}

const active = new Map<string, tus.Upload>();
let working = false;
let manualStart = false; // the user pressed "Upload now", so the Wi-Fi rule does not hold uploads back this time

export async function getUploadPrefs() {
  return { auto: await getKv<boolean>('cloud.autoUpload', false), wifiOnly: await getKv<boolean>('cloud.wifiOnly', false) };
}
export async function setUploadPrefs(p: { auto?: boolean; wifiOnly?: boolean }) {
  if (p.auto !== undefined) await setKv('cloud.autoUpload', p.auto);
  if (p.wifiOnly !== undefined) await setKv('cloud.wifiOnly', p.wifiOnly);
  void kickUploads();
}

/** 'yes' / 'no' when the browser says, 'unknown' when it does not (Safari never says). */
export function onWifi(): 'yes' | 'no' | 'unknown' {
  const c = (navigator as unknown as { connection?: { type?: string; saveData?: boolean } }).connection;
  if (!c || !c.type || c.type === 'unknown') return 'unknown';
  return c.type === 'wifi' || c.type === 'ethernet' ? 'yes' : 'no';
}

async function setVideoCloud(id: string, cloud: Video['cloud']) {
  const v = await db.videos.get(id);
  if (v) await save(db.videos, { ...v, cloud });
}

/** Put videos in the upload queue. Nothing uploads without this (or the user's "upload new videos" setting). */
export async function queueVideoUploads(ids: string[], startNow = true) {
  if (!signedIn()) return 0;
  let n = 0;
  for (const id of ids) {
    const v = await db.videos.get(id);
    if (!v || v.demo || v.cloud?.state === 'done' || v.cloud?.state === 'uploading') continue;
    if (!(await db.blobs.get(id))) continue;
    await setVideoCloud(id, { path: videoPath(rt.userId!, id), state: 'queued' });
    n++;
  }
  if (startNow) manualStart = true;
  void kickUploads();
  return n;
}
export async function pauseUpload(id: string) {
  const up = active.get(id);
  if (up) { await up.abort(false).catch(() => {}); active.delete(id); }
  const v = await db.videos.get(id);
  if (v?.cloud && v.cloud.state !== 'done') await setVideoCloud(id, { ...v.cloud, state: 'paused', error: undefined });
  progress.delete(id); emit();
}
export async function resumeUpload(id: string) {
  const v = await db.videos.get(id);
  if (!v?.cloud || v.cloud.state === 'done') return;
  await setVideoCloud(id, { ...v.cloud, state: 'queued', error: undefined });
  manualStart = true;
  void kickUploads();
}
export async function cancelUpload(id: string) {
  const up = active.get(id);
  if (up) { await up.abort(true).catch(() => {}); active.delete(id); }
  const v = await db.videos.get(id);
  if (v && v.cloud?.state !== 'done') await save(db.videos, { ...v, cloud: undefined });
  progress.delete(id); emit();
}
export async function pauseAllUploads() {
  for (const id of [...active.keys()]) await pauseUpload(id);
  const vs = await db.videos.filter((v) => v.cloud?.state === 'queued').toArray();
  for (const v of vs) await setVideoCloud(v.id, { ...v.cloud!, state: 'paused' });
}

export async function uploadStats() {
  const vs = await db.videos.toArray();
  const by = (s: string) => vs.filter((v) => v.cloud?.state === s);
  const done = by('done');
  return {
    queued: by('queued').length, uploading: by('uploading').length, paused: by('paused').length, error: by('error').length,
    done: done.length, doneBytes: done.reduce((a, v) => a + (v.size || 0), 0),
    notUploaded: vs.filter((v) => !v.demo && !v.cloud && v.hasBlob).length,
  };
}

export async function refreshUploadCount() {
  const s = await uploadStats();
  setCloudStatus({ uploads: s.queued + s.uploading + s.paused + s.error });
}

/** Upload queued videos one at a time, resumably (an interrupted upload continues where it stopped). */
export async function kickUploads() {
  if (working) return;
  working = true;
  try {
    // Videos left "uploading" by a closed tab continue from where they stopped.
    for (const v of await db.videos.filter((x) => x.cloud?.state === 'uploading' && !active.has(x.id)).toArray()) {
      if (await db.blobs.get(v.id)) await setVideoCloud(v.id, { ...v.cloud!, state: 'queued' });
    }
    const prefs = await getUploadPrefs();
    if (prefs.auto && signedIn()) {
      const fresh = await db.videos.filter((v) => !v.cloud && !v.demo && v.hasBlob).toArray();
      if (fresh.length) await queueVideoUploads(fresh.map((v) => v.id), false);
    }
    for (;;) {
      if (!signedIn() || !navigator.onLine) break;
      const wifi = onWifi();
      if (prefs.wifiOnly && !manualStart && wifi !== 'yes') { setCloudStatus({ waitingForWifi: true }); break; }
      setCloudStatus({ waitingForWifi: false });
      const next = (await db.videos.filter((v) => v.cloud?.state === 'queued').toArray()).sort((a, b) => (a.recordedAt || a.createdAt) - (b.recordedAt || b.createdAt))[0];
      if (!next) { manualStart = false; break; }
      await uploadOne(next);
    }
  } finally {
    working = false;
    await refreshUploadCount();
  }
}

async function uploadOne(v: Video) {
  const cfg = rt.cfg!;
  const sb = rt.sb!;
  const owner = rt.userId!;
  const rec = await db.blobs.get(v.id);
  if (!rec) { await setVideoCloud(v.id, { path: videoPath(owner, v.id), state: 'error', error: 'missing-file' }); return; }
  const blob = rec.blob;
  if (blob.size > cfg.maxUploadMB * 1024 * 1024) {
    await setVideoCloud(v.id, { path: videoPath(owner, v.id), state: 'error', error: `too-big:${cfg.maxUploadMB}` });
    return;
  }
  await setVideoCloud(v.id, { path: videoPath(owner, v.id), state: 'uploading', progress: 0 });
  progress.set(v.id, 0); emit();
  const token = async () => (await sb.auth.getSession()).data.session?.access_token || '';
  const outcome = await new Promise<string>((resolve) => {
    let settled = false;
    let check: ReturnType<typeof setInterval> | undefined;
    const settle = (x: string) => { if (settled) return; settled = true; if (check) clearInterval(check); resolve(x); };
    const up = new tus.Upload(blob, {
      endpoint: `${cfg.supabaseUrl}/storage/v1/upload/resumable`,
      retryDelays: [0, 2000, 5000, 10000, 20000, 30000],
      headers: { 'x-upsert': 'true' },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: 6 * 1024 * 1024, // Supabase needs exactly 6 MB parts
      metadata: { bucketName: 'videos', objectName: videoPath(owner, v.id), contentType: blob.type || v.type || 'video/mp4', cacheControl: '3600' },
      fingerprint: async () => `racediary-${owner}-${v.id}-${blob.size}`,
      onBeforeRequest: async (req) => { req.setHeader('authorization', `Bearer ${await token()}`); },
      onProgress: (sent, total) => { progress.set(v.id, total ? sent / total : 0); emit(); },
      onSuccess: () => settle('ok'),
      onError: (e) => {
        const res = (e as tus.DetailedError).originalResponse;
        const code = res?.getStatus?.() || 0;
        settle(code === 413 ? `too-big:${cfg.maxUploadMB}` : code ? `http-${code}` : navigator.onLine ? 'network' : 'offline');
      },
    });
    active.set(v.id, up);
    // pauseUpload() and cancelUpload() take the upload out of `active`
    check = setInterval(() => { if (!active.has(v.id)) settle('paused'); }, 400);
    up.findPreviousUploads().then((prev) => { if (prev.length) up.resumeFromPreviousUpload(prev[0]); up.start(); }).catch(() => up.start());
  });
  active.delete(v.id);
  progress.delete(v.id); emit();
  if (outcome === 'paused') return;
  if (outcome === 'ok') {
    await setVideoCloud(v.id, { path: videoPath(owner, v.id), state: 'done', progress: 1, uploadedAt: now() });
    if (await db.blobs.get('thumb:' + v.id)) await uploadMedia('thumb:' + v.id);
  } else {
    await setVideoCloud(v.id, { path: videoPath(owner, v.id), state: 'error', error: outcome });
    if (outcome === 'offline' || outcome === 'network') await new Promise((r) => setTimeout(r, 1500));
  }
}

export function uploadErrorText(err: string | undefined, t: (en: string, pl: string) => string): string {
  if (!err) return '';
  if (err.startsWith('too-big:')) { const mb = err.split(':')[1]; return t(`The video is bigger than ${mb} MB, the largest file your cloud storage plan accepts. It stays on this device; you can upload a smaller copy.`, `Film jest większy niż ${mb} MB, czyli największy plik, jaki przyjmuje Twój plan w chmurze. Zostaje na tym urządzeniu; możesz wysłać mniejszą kopię.`); }
  if (err === 'missing-file') return t('The video file is not on this device.', 'Pliku filmu nie ma na tym urządzeniu.');
  if (err === 'offline' || err === 'network') return t('No internet connection. Try again when you are online.', 'Brak internetu. Spróbuj ponownie, gdy będziesz online.');
  if (err === 'http-401' || err === 'http-403') return t('The cloud refused the upload. Sign in again and retry.', 'Chmura odrzuciła wysyłanie. Zaloguj się ponownie i spróbuj jeszcze raz.');
  return t(`Upload failed (${err}). Try again.`, `Wysyłanie nie powiodło się (${err}). Spróbuj ponownie.`);
}
