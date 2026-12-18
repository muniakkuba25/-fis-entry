'use client';
import { BASE } from '../util';

/** Where the diary's cloud lives. The site's config.json sets it; an advanced user can set their own project on one device. */
export interface CloudConfig {
  supabaseUrl: string;
  supabaseAnonKey: string; // the public "anon" / publishable key; never the service_role key
  maxUploadMB: number; // largest video file the storage plan accepts (Supabase Free plan: 50)
  storageGB?: number; // storage included in the plan, for the usage bar
  source: 'site' | 'device';
}

const LS = 'rd.cloud.config';
let cached: Promise<CloudConfig | null> | null = null;

function clean(c: unknown, source: CloudConfig['source']): CloudConfig | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>;
  const url = typeof o.supabaseUrl === 'string' ? o.supabaseUrl.trim().replace(/\/+$/, '') : '';
  const key = typeof o.supabaseAnonKey === 'string' ? o.supabaseAnonKey.trim() : '';
  const okUrl = /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url);
  if (!okUrl || key.length < 20) return null;
  if (looksLikeSecretKey(key)) return null;
  const max = Number(o.maxUploadMB);
  return {
    supabaseUrl: url, supabaseAnonKey: key, source,
    maxUploadMB: isFinite(max) && max > 0 ? max : 50,
    storageGB: Number(o.storageGB) > 0 ? Number(o.storageGB) : undefined,
  };
}

/** A service_role / secret key must never sit in a web page. */
export function looksLikeSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  try {
    const part = key.split('.')[1];
    if (!part) return false;
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return json?.role === 'service_role';
  } catch { return false; }
}

export function loadCloudConfig(): Promise<CloudConfig | null> {
  if (!cached) {
    cached = (async () => {
      try {
        const own = localStorage.getItem(LS);
        if (own) { const c = clean(JSON.parse(own), 'device'); if (c) return c; }
      } catch { /* ignore a broken override */ }
      try {
        const r = await fetch(`${BASE}/config.json`, { cache: 'no-store' });
        if (r.ok) return clean(await r.json(), 'site');
      } catch { /* offline or no file */ }
      return null;
    })();
  }
  return cached;
}

export function checkConfigInput(url: string, key: string): { ok: true; config: CloudConfig } | { ok: false; reason: 'url' | 'key' | 'secret' } {
  if (looksLikeSecretKey(key.trim())) return { ok: false, reason: 'secret' };
  const c = clean({ supabaseUrl: url, supabaseAnonKey: key }, 'device');
  if (!c) return { ok: false, reason: /^https?:\/\//.test(url.trim()) ? 'key' : 'url' };
  return { ok: true, config: c };
}

export function setDeviceCloudConfig(c: { supabaseUrl: string; supabaseAnonKey: string; maxUploadMB?: number } | null) {
  if (c) localStorage.setItem(LS, JSON.stringify(c)); else localStorage.removeItem(LS);
  cached = null;
}
export const hasDeviceCloudConfig = () => { try { return !!localStorage.getItem(LS); } catch { return false; } };
