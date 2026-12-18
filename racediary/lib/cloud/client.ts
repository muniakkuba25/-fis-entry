'use client';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { CloudConfig } from './config';

const REMEMBER = 'rd.remember';
export const getRemember = () => { try { return localStorage.getItem(REMEMBER) !== '0'; } catch { return true; } };
export const setRemember = (on: boolean) => { try { localStorage.setItem(REMEMBER, on ? '1' : '0'); } catch { /* private mode */ } };

/** "Remember me" off keeps the sign-in only until the browser or app is closed. */
const storage = {
  getItem: (k: string) => sessionStorage.getItem(k) ?? localStorage.getItem(k),
  setItem: (k: string, v: string) => {
    if (getRemember()) { localStorage.setItem(k, v); sessionStorage.removeItem(k); } else { sessionStorage.setItem(k, v); localStorage.removeItem(k); }
  },
  removeItem: (k: string) => { localStorage.removeItem(k); sessionStorage.removeItem(k); },
};

let client: SupabaseClient | null = null;
let forUrl = '';
export function getClient(cfg: CloudConfig): SupabaseClient {
  if (!client || forUrl !== cfg.supabaseUrl) {
    client = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: {
        storage, storageKey: 'rd-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
        // Email links (confirm, reset password) often open on another device: the implicit flow works there too.
        flowType: 'implicit',
      },
    });
    forUrl = cfg.supabaseUrl;
  }
  return client;
}
export const currentClient = () => client;

/** Which sign-in methods the project has switched on (Google, Apple, new sign-ups). */
export async function authSettings(cfg: CloudConfig): Promise<{ google: boolean; apple: boolean; signupDisabled: boolean } | null> {
  try {
    const r = await fetch(`${cfg.supabaseUrl}/auth/v1/settings`, { headers: { apikey: cfg.supabaseAnonKey } });
    if (!r.ok) return null;
    const j = await r.json();
    return { google: !!j?.external?.google, apple: !!j?.external?.apple, signupDisabled: !!j?.disable_signup };
  } catch { return null; }
}
