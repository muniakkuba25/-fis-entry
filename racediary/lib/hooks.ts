'use client';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, isMediaId } from './db';
import type { Profile, Video } from './types';
import { useCloudStatus } from './cloud/status';
import { fetchRemoteMedia, signedVideoUrl } from './cloud/media';

/** undefined while loading, null when there is no profile yet. */
export function useProfile(): Profile | null | undefined {
  return useLiveQuery(async () => (await db.profile.get('me')) ?? null, []);
}

/** Object URL for a stored blob (video, thumbnail, photo); revoked when it changes or unmounts. */
export function useBlobUrl(id?: string | null): string | undefined {
  const blob = useLiveQuery(async () => (id ? (await db.blobs.get(id))?.blob ?? null : null), [id]);
  const signedIn = useCloudStatus().signedIn;
  // A photo or thumbnail made on another device: fetch it from the cloud once.
  useEffect(() => { if (blob === null && id && signedIn && isMediaId(id)) void fetchRemoteMedia(id); }, [blob, id, signedIn]);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) { setUrl(undefined); return; }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function useMediaQuery(q: string) {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const f = () => setM(mq.matches);
    f();
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [q]);
  return m;
}

export function useOnline() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const f = () => setOn(navigator.onLine);
    f();
    window.addEventListener('online', f);
    window.addEventListener('offline', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, []);
  return on;
}

/** Where a video plays from: this device's copy first, otherwise a private link to the cloud copy. */
export function useVideoSrc(v?: Video | null): { src?: string; where: 'device' | 'cloud' | 'none' | 'loading' } {
  const local = useBlobUrl(v?.id);
  const hasLocal = useLiveQuery(async () => (v ? !!(await db.blobs.get(v.id)) : false), [v?.id]);
  const signedIn = useCloudStatus().signedIn;
  const [remote, setRemote] = useState<{ id: string; url: string } | null>(null);
  const inCloud = v?.cloud?.state === 'done';
  useEffect(() => {
    let off = false;
    if (v && hasLocal === false && signedIn && inCloud) signedVideoUrl(v.id).then((u) => { if (!off && u) setRemote({ id: v.id, url: u }); });
    return () => { off = true; };
  }, [v?.id, hasLocal, signedIn, inCloud]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v || hasLocal === undefined) return { where: 'loading' };
  if (local) return { src: local, where: 'device' };
  if (remote && remote.id === v.id) return { src: remote.url, where: 'cloud' };
  if (hasLocal) return { where: 'loading' };
  return { where: signedIn && inCloud ? 'loading' : 'none' };
}
