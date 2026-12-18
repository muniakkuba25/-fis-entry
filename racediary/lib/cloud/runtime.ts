'use client';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CloudConfig } from './config';

/** Shared state of the signed-in cloud session. */
export const rt: { cfg: CloudConfig | null; sb: SupabaseClient | null; userId: string | null; email: string | null } = {
  cfg: null, sb: null, userId: null, email: null,
};
export const signedIn = () => !!(rt.sb && rt.userId);

export function deviceId(): string {
  let id = localStorage.getItem('rd.device');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('rd.device', id); }
  return id;
}
export function deviceName(): string {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Device';
  const br = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const app = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
  return `${os} · ${app ? 'Home Screen app' : br}`;
}

export const videoPath = (owner: string, videoId: string) => `${owner}/${videoId}`;
/** "thumb:abc" → "<owner>/thumb/abc" in the media bucket. */
export const mediaPath = (owner: string, blobId: string) => `${owner}/${blobId.replace(':', '/')}`;
