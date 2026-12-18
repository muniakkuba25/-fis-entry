'use client';
import { useSyncExternalStore } from 'react';

export interface CloudStatus {
  configured: boolean; // a Supabase project is set up (config.json or Cloud setup)
  signedIn: boolean;
  email?: string;
  userId?: string;
  syncing: boolean;
  online: boolean;
  lastSync?: number;
  pending: number; // local changes not yet in the cloud
  uploads: number; // videos waiting or uploading
  error?: string;
  ready: boolean; // the first check of the sign-in has finished
  emailConfirmed?: boolean;
  mfaNeeded?: boolean; // signed in with the password, the authenticator code is still needed
  recovery?: boolean; // opened from a "reset password" email
  needsMerge?: number; // records already on this device before signing in: ask what to do
  waitingForWifi?: boolean;
  conflicts: number;
  signedOutElsewhere?: boolean; // the session ended (e.g. "log out everywhere" on another device)
}
let state: CloudStatus = { configured: false, signedIn: false, syncing: false, online: true, pending: 0, uploads: 0, ready: false, conflicts: 0 };
const subs = new Set<() => void>();
export function setCloudStatus(p: Partial<CloudStatus>) {
  state = { ...state, ...p };
  subs.forEach((f) => f());
}
export const getCloudStatus = () => state;
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useCloudStatus() { return useSyncExternalStore(subscribe, () => state, () => state); }
