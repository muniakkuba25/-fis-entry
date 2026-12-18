'use client';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import type { ColorKey } from './labels';
import type { CoachNote as CoachNoteRec, Discipline, Equipment, FisListPoint, Goal, Place, Run, Service, Session, SnowKind, Video, Wellness } from './types';
import { TECH_KEYS } from './types';
import { avg, minutesBetween, parseYmd, addDays, today, seasonOf, seasonRange, ymd } from './util';

export interface Data {
  sessions: Session[]; runs: Run[]; videos: Video[]; places: Place[]; equipment: Equipment[]; services: Service[];
  wellness: Wellness[]; goals: Goal[]; fisList: FisListPoint[]; coachNotes: CoachNoteRec[];
  runsBySession: Map<string, Run[]>; videosBySession: Map<string, Video[]>; placeById: Map<string, Place>;
}

export async function loadData(): Promise<Data> {
  const [sessions, runs, videos, places, equipment, services, wellness, goals, fisList, coachNotes] = await Promise.all([
    db.sessions.toArray(), db.runs.toArray(), db.videos.toArray(), db.places.toArray(), db.equipment.toArray(), db.services.toArray(),
    db.wellness.toArray(), db.goals.toArray(), db.fisList.toArray(), db.coachNotes.toArray(),
  ]);
  sessions.sort((a, b) => a.date.localeCompare(b.date) || (a.start || '').localeCompare(b.start || '') || a.createdAt - b.createdAt);
  const runsBySession = new Map<string, Run[]>();
  for (const r of runs) { const l = runsBySession.get(r.sessionId); if (l) l.push(r); else runsBySession.set(r.sessionId, [r]); }
  for (const l of runsBySession.values()) l.sort((a, b) => a.n - b.n);
  const videosBySession = new Map<string, Video[]>();
  for (const v of videos) if (v.sessionId) { const l = videosBySession.get(v.sessionId); if (l) l.push(v); else videosBySession.set(v.sessionId, [v]); }
  return { sessions, runs, videos, places, equipment, services, wellness, goals, fisList, coachNotes, runsBySession, videosBySession, placeById: new Map(places.map((p) => [p.id, p])) };
}
export function useData(): Data | undefined {
  return useLiveQuery(loadData, []);
}

/* ---------- global activity filter (All / Training / Competitions) ---------- */
export type KindFilter = 'all' | 'training' | 'competition';
const KF_KEY = 'rd.kind';
export function useKindFilter(): [KindFilter, (k: KindFilter) => void] {
  const [k, setK] = useState<KindFilter>('all');
  useEffect(() => {
    const read = () => { const v = localStorage.getItem(KF_KEY) as KindFilter | null; setK(v === 'training' || v === 'competition' ? v : 'all'); };
    read();
    window.addEventListener('rd-kind', read);
    window.addEventListener('storage', read);
    return () => { window.removeEventListener('rd-kind', read); window.removeEventListener('storage', read); };
  }, []);
  const set = (v: KindFilter) => { localStorage.setItem(KF_KEY, v); window.dispatchEvent(new Event('rd-kind')); };
  return [k, set];
}
export const byKind = (k: KindFilter) => (s: Session) => k === 'all' || s.kind === k;

/* ---------- session helpers ---------- */
export const onSnow = (s: Session) => s.kind === 'competition' || !['physical', 'recovery'].includes(s.sessionType);
export const sessionMinutes = (s: Session) => s.course.durationMin ?? minutesBetween(s.start, s.end);
export const runGates = (r: Run, s?: Session) => r.gates ?? s?.course.gates;
export function colorKeyOf(s: Session): ColorKey {
  if (s.kind === 'competition') return 'RACE';
  if (s.sessionType === 'recovery') return 'RECOVERY';
  if (s.sessionType === 'physical') return 'GYM';
  return s.discipline as ColorKey;
}
export function partOfDay(start?: string): 'morning' | 'afternoon' | 'evening' | undefined {
  if (!start) return undefined;
  const h = Number(start.slice(0, 2));
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}
export function inSeason(season: string) {
  const [a, b] = seasonRange(season);
  return (s: { date: string }) => s.date >= a && s.date <= b;
}
export function seasonsIn(d: Data | undefined): string[] {
  const set = new Set<string>([seasonOf(today())]);
  d?.sessions.forEach((s) => set.add(seasonOf(s.date)));
  d?.wellness.forEach((w) => set.add(seasonOf(w.date)));
  return [...set].sort().reverse();
}

/* ---------- totals ---------- */
export interface Totals {
  sessions: number; daysOnSnow: number; trainingSessions: number; raceDays: number; races: number; runs: number; finishedRuns: number; dnfRuns: number;
  gates: number; minutes: number; videos: number; resorts: number; countries: number; streak: number; avgRating?: number; ratedSessions: number;
  firstDate?: string; lastDate?: string;
}
export function totals(d: Data, sessions: Session[]): Totals {
  const days = new Set<string>(), raceDays = new Set<string>(), resorts = new Set<string>(), countries = new Set<string>();
  let runs = 0, finished = 0, dnf = 0, gates = 0, minutes = 0, videos = 0, training = 0, races = 0;
  for (const s of sessions) {
    if (onSnow(s)) days.add(s.date);
    if (s.kind === 'competition') { raceDays.add(s.date); races++; } else training++;
    if (s.placeId) resorts.add(s.placeId);
    const cc = s.place?.cc || (s.placeId ? d.placeById.get(s.placeId)?.cc : undefined);
    if (cc) countries.add(cc.toUpperCase());
    const rs = d.runsBySession.get(s.id) || [];
    runs += rs.length;
    for (const r of rs) {
      if (r.status === 'finished') { finished++; gates += runGates(r, s) || 0; }
      if (r.status === 'dnf' || r.status === 'dsq') dnf++;
    }
    minutes += sessionMinutes(s) || 0;
    videos += d.videosBySession.get(s.id)?.length || 0;
  }
  const rated = sessions.filter((s) => s.rating != null);
  return {
    sessions: sessions.length, daysOnSnow: days.size, trainingSessions: training, raceDays: raceDays.size, races, runs, finishedRuns: finished, dnfRuns: dnf, gates, minutes, videos,
    resorts: resorts.size, countries: countries.size, streak: streak(sessions), avgRating: avg(rated.map((s) => s.rating!)), ratedSessions: rated.length,
    firstDate: sessions[0]?.date, lastDate: sessions[sessions.length - 1]?.date,
  };
}
/** Consecutive days with any activity except recovery, ending today (or yesterday if nothing yet today). */
export function streak(sessions: Session[]): number {
  const days = new Set(sessions.filter((s) => s.sessionType !== 'recovery').map((s) => s.date));
  let d = today();
  if (!days.has(d)) d = addDays(d, -1);
  let n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

/* ---------- distributions ---------- */
export const DONUT_DISC: Discipline[] = ['SL', 'GS', 'SG', 'DH', 'FREE', 'DRILLS', 'PAR', 'AC'];
export function disciplineShare(sessions: Session[]) {
  const m = new Map<Discipline, number>();
  for (const s of sessions) if (onSnow(s)) m.set(s.discipline, (m.get(s.discipline) || 0) + 1);
  const total = [...m.values()].reduce((a, b) => a + b, 0);
  return DONUT_DISC.filter((x) => m.get(x)).map((x) => ({ d: x, n: m.get(x)!, pct: total ? (m.get(x)! / total) * 100 : 0 }));
}
export function monthsOfSeason(season: string): string[] {
  const a = Number(season.slice(0, 4));
  return Array.from({ length: 12 }, (_, i) => { const m = (6 + i) % 12; const y = m >= 6 ? a : a + 1; return `${y}-${String(m + 1).padStart(2, '0')}`; });
}
export function monthlyActivity(sessions: Session[], season: string) {
  return monthsOfSeason(season).map((m) => {
    const ss = sessions.filter((s) => s.date.startsWith(m));
    const tDays = new Set(ss.filter((s) => s.kind === 'training').map((s) => s.date)).size;
    const rDays = new Set(ss.filter((s) => s.kind === 'competition').map((s) => s.date)).size;
    return { month: m, training: tDays, races: rDays, sessions: ss.length, minutes: ss.reduce((a, s) => a + (sessionMinutes(s) || 0), 0) };
  });
}
export function dayCounts(d: Data, sessions: Session[]) {
  const m = new Map<string, { sessions: number; runs: number; kinds: Set<string> }>();
  for (const s of sessions) {
    const e = m.get(s.date) || { sessions: 0, runs: 0, kinds: new Set<string>() };
    e.sessions++; e.runs += d.runsBySession.get(s.id)?.length || 0; e.kinds.add(s.kind);
    m.set(s.date, e);
  }
  return m;
}
export function techAverage(s: Session): number | undefined {
  const v = TECH_KEYS.map((k) => s.tech[k]).filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
}
export function techSeries(sessions: Session[]) {
  return sessions.map((s) => ({ date: s.date, id: s.id, v: techAverage(s), rating: s.rating })).filter((x) => x.v != null) as { date: string; id: string; v: number; rating?: number }[];
}

/* ---------- runs ---------- */
export interface RunHighlights { fastest?: string; topRated?: string; improved?: string; fastestTime?: number }
export function runHighlights(runs: Run[]): RunHighlights {
  const timed = runs.filter((r) => r.status === 'finished' && r.time != null);
  const fastest = timed.reduce<Run | undefined>((m, r) => (!m || r.time! < m.time! ? r : m), undefined);
  const rating = (r: Run) => r.athleteRating ?? r.coachRating;
  const rated = runs.filter((r) => rating(r) != null);
  const topRated = rated.length > 1 ? rated.reduce((m, r) => (rating(r)! > rating(m)! ? r : m)) : undefined;
  let improved: Run | undefined, best = 0;
  for (let i = 1; i < timed.length; i++) { const gain = timed[i - 1].time! - timed[i].time!; if (gain > best) { best = gain; improved = timed[i]; } }
  return { fastest: timed.length > 1 ? fastest?.id : undefined, fastestTime: fastest?.time, topRated: topRated?.id, improved: improved?.id };
}
export function completion(runs: Run[]) {
  const counted = runs.filter((r) => ['finished', 'dnf', 'dsq', 'interrupted'].includes(r.status));
  if (!counted.length) return undefined;
  return (counted.filter((r) => r.status === 'finished').length / counted.length) * 100;
}
export function topCounts<T extends string>(xs: T[], n = 5): { k: T; n: number }[] {
  const m = new Map<T, number>();
  for (const x of xs) m.set(x, (m.get(x) || 0) + 1);
  return [...m.entries()].map(([k, c]) => ({ k, n: c })).sort((a, b) => b.n - a.n).slice(0, n);
}
export function sessionMistakes(d: Data, s: Session): string[] {
  return [...s.mistakes, ...(d.runsBySession.get(s.id) || []).flatMap((r) => r.mistakes)];
}
export const snowOf = (s: Session): SnowKind[] => [...new Set([...s.snow.start, ...s.snow.end])];

/* ---------- calendar grid helpers ---------- */
export function monthGrid(month: string): string[] {
  const first = parseYmd(month + '-01');
  const wd = (first.getDay() + 6) % 7;
  const start = new Date(first); start.setDate(first.getDate() - wd);
  const out: string[] = [];
  for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); out.push(ymd(d)); }
  // drop a trailing week that is entirely in the next month
  return out.slice(35).every((x) => !x.startsWith(month)) ? out.slice(0, 35) : out;
}
export const sampleNote = (n: number, lang: 'en' | 'pl') => (lang === 'pl' ? `n = ${n}` : `n = ${n}`);
