'use client';
// Calculations for the statistics, technique, equipment, map and passport pages.
// Everything here is computed from the user's own records. Small samples are reported with their size (n)
// so a page can say "not enough data" instead of drawing conclusions from one or two entries.
import type { Discipline, Equipment, Place, Run, Session, SessionType, SnowKind, TechKey, Video, Wellness } from './types';
import { SNOW_KINDS, TECH_KEYS } from './types';
import { completion, onSnow, runGates, sessionMinutes, snowOf, type Data } from './stats';
import { addDays, avg, daysBetween, parseYmd, seasonOf, startOfWeek, today, ymd } from './util';

/** Fewest entries before a comparison is shown as a result rather than "not enough data". */
export const MIN_N = 3;

/* ---------- filters ---------- */
export interface StatFilter {
  season: string; // 'all' or "2026/2027"
  from?: string;
  to?: string;
  discipline?: Discipline;
  cc?: string;
  placeId?: string;
  coach?: string;
  equipmentId?: string;
  snow?: SnowKind;
  sessionType?: SessionType;
}
export const sessionCc = (d: Data, s: Session) => (s.place?.cc || (s.placeId ? d.placeById.get(s.placeId)?.cc : undefined) || '').toUpperCase() || undefined;
export const usesEquipment = (d: Data, s: Session, id: string) => s.equipmentIds.includes(id) || (d.runsBySession.get(s.id) || []).some((r) => r.equipmentIds.includes(id));

export function applyFilter(d: Data, sessions: Session[], f: StatFilter): Session[] {
  return sessions.filter((s) => {
    if (f.season !== 'all' && seasonOf(s.date) !== f.season) return false;
    if (f.from && s.date < f.from) return false;
    if (f.to && s.date > f.to) return false;
    if (f.discipline && s.discipline !== f.discipline) return false;
    if (f.cc && sessionCc(d, s) !== f.cc) return false;
    if (f.placeId && s.placeId !== f.placeId) return false;
    if (f.coach && (s.coach || '').trim().toLowerCase() !== f.coach.toLowerCase()) return false;
    if (f.equipmentId && !usesEquipment(d, s, f.equipmentId)) return false;
    if (f.snow && !snowOf(s).includes(f.snow)) return false;
    if (f.sessionType && s.sessionType !== f.sessionType) return false;
    return true;
  });
}

/** Values offered in the filter sheet: only what appears in the diary. */
export function filterOptions(d: Data) {
  const coaches = new Map<string, string>();
  const ccs = new Set<string>();
  const places = new Map<string, Place>();
  for (const s of d.sessions) {
    if (s.coach?.trim()) coaches.set(s.coach.trim().toLowerCase(), s.coach.trim());
    const cc = sessionCc(d, s);
    if (cc) ccs.add(cc);
    if (s.placeId) { const p = d.placeById.get(s.placeId); if (p) places.set(p.id, p); }
  }
  return {
    coaches: [...coaches.values()].sort(),
    countries: [...ccs].sort(),
    places: [...places.values()].sort((a, b) => a.name.localeCompare(b.name)),
    equipment: d.equipment.filter((e) => !e.retired || d.sessions.some((s) => usesEquipment(d, s, e.id))),
  };
}

/* ---------- runs of a set of sessions ---------- */
export function runsOf(d: Data, sessions: Session[]): { r: Run; s: Session }[] {
  return sessions.flatMap((s) => (d.runsBySession.get(s.id) || []).map((r) => ({ r, s })));
}
export const runRating = (r: Run) => r.athleteRating ?? r.coachRating;

/* ---------- per-discipline runs ---------- */
export function runsPerDiscipline(d: Data, sessions: Session[]) {
  const m = new Map<Discipline, number>();
  for (const s of sessions) m.set(s.discipline, (m.get(s.discipline) || 0) + (d.runsBySession.get(s.id)?.length || 0));
  return [...m.entries()].filter(([, n]) => n > 0).map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n);
}

/* ---------- consistency ---------- */
export function weeklySessions(sessions: Session[], from: string, to: string) {
  const out: { week: string; n: number; days: number }[] = [];
  for (let w = startOfWeek(from); w <= to; w = addDays(w, 7)) {
    const end = addDays(w, 6);
    const ss = sessions.filter((s) => s.date >= w && s.date <= end && s.sessionType !== 'recovery');
    out.push({ week: w, n: ss.length, days: new Set(ss.map((s) => s.date)).size });
  }
  return out;
}
export function longestStreak(sessions: Session[]): { n: number; from?: string; to?: string } {
  const days = [...new Set(sessions.filter((s) => s.sessionType !== 'recovery').map((s) => s.date))].sort();
  let best = { n: 0, from: undefined as string | undefined, to: undefined as string | undefined };
  let run = 0, start = '';
  for (let i = 0; i < days.length; i++) {
    if (i && daysBetween(days[i - 1], days[i]) === 1) run++;
    else { run = 1; start = days[i]; }
    if (run > best.n) best = { n: run, from: start, to: days[i] };
  }
  return best;
}

/* ---------- ratings per month ---------- */
export function monthlyRatings(sessions: Session[], months: string[]) {
  return months.map((m) => {
    const vals = sessions.filter((s) => s.date.startsWith(m) && s.rating != null).map((s) => s.rating!);
    return { month: m, v: avg(vals), n: vals.length };
  });
}

/* ---------- seasons side by side ---------- */
export interface SeasonRow { season: string; days: number; sessions: number; races: number; runs: number; gates: number; minutes: number; avgRating?: number; ratedN: number; dnfPct?: number; videos: number }
export function seasonTable(d: Data, sessions: Session[]): SeasonRow[] {
  const by = new Map<string, Session[]>();
  for (const s of sessions) { const k = seasonOf(s.date); const l = by.get(k); if (l) l.push(s); else by.set(k, [s]); }
  return [...by.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([season, ss]) => {
    const runs = runsOf(d, ss);
    const rated = ss.filter((s) => s.rating != null);
    const c = completion(runs.map((x) => x.r));
    return {
      season, days: new Set(ss.filter(onSnow).map((s) => s.date)).size, sessions: ss.filter((s) => s.kind === 'training').length, races: ss.filter((s) => s.kind === 'competition').length,
      runs: runs.length, gates: runs.filter(({ r }) => r.status === 'finished').reduce((a, { r, s }) => a + (runGates(r, s) || 0), 0),
      minutes: ss.reduce((a, s) => a + (sessionMinutes(s) || 0), 0), avgRating: avg(rated.map((s) => s.rating!)), ratedN: rated.length,
      dnfPct: c == null ? undefined : 100 - c, videos: ss.reduce((a, s) => a + (d.videosBySession.get(s.id)?.length || 0), 0),
    };
  });
}

/* ---------- counts by place / equipment / snow / weather ---------- */
export function placeDays(d: Data, sessions: Session[]) {
  const m = new Map<string, { place: Place | undefined; name: string; cc?: string; days: Set<string>; sessions: number }>();
  for (const s of sessions) {
    const key = s.placeId || (s.place?.name ? 'name:' + s.place.name : '');
    if (!key) continue;
    const e = m.get(key) || { place: s.placeId ? d.placeById.get(s.placeId) : undefined, name: s.place?.name || d.placeById.get(s.placeId || '')?.name || '', cc: s.place?.cc, days: new Set<string>(), sessions: 0 };
    e.days.add(s.date); e.sessions++;
    m.set(key, e);
  }
  return [...m.entries()].map(([key, e]) => ({ key, ...e, n: e.days.size })).sort((a, b) => b.n - a.n || b.sessions - a.sessions);
}
export function equipmentUse(d: Data, sessions: Session[]) {
  return d.equipment.map((e) => ({ e, n: sessions.filter((s) => usesEquipment(d, s, e.id)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
}
export function countValues<T extends string>(lists: T[][]) {
  const m = new Map<T, number>();
  for (const l of lists) for (const x of new Set(l)) m.set(x, (m.get(x) || 0) + 1);
  return [...m.entries()].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n);
}

/* ---------- snow condition analysis ---------- */
export interface SnowRow {
  snow: SnowKind; sessions: number; avgRating?: number; ratedN: number; runs: number; dnfPct?: number; countedRuns: number;
  bestSki?: { e: Equipment; avg: number; n: number }; topMistake?: { k: string; n: number };
}
export function snowAnalysis(d: Data, sessions: Session[]): SnowRow[] {
  const skis = d.equipment.filter((e) => e.kind === 'skis');
  return SNOW_KINDS.map((snow) => {
    const ss = sessions.filter((s) => snowOf(s).includes(snow));
    const rated = ss.filter((s) => s.rating != null);
    const runs = runsOf(d, ss).map((x) => x.r);
    const counted = runs.filter((r) => ['finished', 'dnf', 'dsq', 'interrupted'].includes(r.status));
    const c = completion(runs);
    let bestSki: SnowRow['bestSki'];
    for (const e of skis) {
      const vals = rated.filter((s) => usesEquipment(d, s, e.id)).map((s) => s.rating!);
      if (vals.length >= 2) { const a = avg(vals)!; if (!bestSki || a > bestSki.avg) bestSki = { e, avg: a, n: vals.length }; }
    }
    const mistakes = countValues(ss.map((s) => [...s.mistakes, ...(d.runsBySession.get(s.id) || []).flatMap((r) => r.mistakes)]));
    return { snow, sessions: ss.length, avgRating: avg(rated.map((s) => s.rating!)), ratedN: rated.length, runs: runs.length, dnfPct: c == null ? undefined : 100 - c, countedRuns: counted.length, bestSki, topMistake: mistakes[0] };
  }).filter((r) => r.sessions > 0);
}

/* ---------- personal bests ---------- */
export interface CourseBest { key: string; courseId: string; discipline: Discipline; timing?: string; best: number; date: string; sessionId: string; runs: number; lastTime?: number }
/** Fastest training time per course. Times are only compared on the same course ID, discipline and timing system. */
export function courseBests(d: Data, sessions: Session[]): CourseBest[] {
  const m = new Map<string, CourseBest>();
  for (const s of sessions) {
    if (s.kind !== 'training' || !s.course.courseId?.trim()) continue;
    const key = [s.course.courseId.trim().toLowerCase(), s.discipline, (s.course.timing || '').trim().toLowerCase()].join('|');
    for (const r of d.runsBySession.get(s.id) || []) {
      if (r.status !== 'finished' || r.time == null) continue;
      const e = m.get(key);
      if (!e) m.set(key, { key, courseId: s.course.courseId.trim(), discipline: s.discipline, timing: s.course.timing, best: r.time, date: s.date, sessionId: s.id, runs: 1, lastTime: r.time });
      else { e.runs++; e.lastTime = r.time; if (r.time < e.best) { e.best = r.time; e.date = s.date; e.sessionId = s.id; } }
    }
  }
  return [...m.values()].sort((a, b) => b.runs - a.runs);
}
export interface RaceBest { discipline: Discipline; bestFis?: { v: number; s: Session }; bestPos?: { v: number; s: Session }; races: number }
export function raceBests(sessions: Session[]): RaceBest[] {
  const m = new Map<Discipline, RaceBest>();
  for (const s of sessions) {
    if (s.kind !== 'competition' || !s.comp) continue;
    const e = m.get(s.discipline) || { discipline: s.discipline, races: 0 };
    e.races++;
    if (s.comp.status === 'finished' || s.comp.status == null) {
      if (s.comp.fisPoints != null && (!e.bestFis || s.comp.fisPoints < e.bestFis.v)) e.bestFis = { v: s.comp.fisPoints, s };
      if (s.comp.finalPos != null && (!e.bestPos || s.comp.finalPos < e.bestPos.v)) e.bestPos = { v: s.comp.finalPos, s };
    }
    m.set(s.discipline, e);
  }
  return [...m.values()];
}
/** True when this race's FIS points were the best so far in its discipline (earlier races only). */
export function isPersonalBest(all: Session[], s: Session): boolean {
  const v = s.comp?.fisPoints;
  if (v == null || s.comp?.status && s.comp.status !== 'finished') return false;
  const earlier = all.filter((x) => x.kind === 'competition' && x.discipline === s.discipline && x.id !== s.id && (x.date < s.date || (x.date === s.date && x.createdAt < s.createdAt)) && x.comp?.fisPoints != null && (!x.comp.status || x.comp.status === 'finished'));
  return earlier.length > 0 && earlier.every((x) => v < x.comp!.fisPoints!);
}

/* ---------- coach feedback ---------- */
export interface CoachNote { date: string; text: string; sessionId: string; runN?: number; place?: string; by?: string }
export function coachNotes(d: Data, sessions: Session[]): CoachNote[] {
  const out: CoachNote[] = [];
  for (const s of sessions) {
    if (s.coachFeedback?.trim()) out.push({ date: s.date, text: s.coachFeedback.trim(), sessionId: s.id, place: s.place?.name });
    if (s.journal.coachSaid?.trim()) out.push({ date: s.date, text: s.journal.coachSaid.trim(), sessionId: s.id, place: s.place?.name });
    if (s.comp?.post.coachSaid?.trim()) out.push({ date: s.date, text: s.comp.post.coachSaid.trim(), sessionId: s.id, place: s.place?.name });
    for (const r of d.runsBySession.get(s.id) || []) if (r.coachFeedback?.trim()) out.push({ date: s.date, text: r.coachFeedback.trim(), sessionId: s.id, runN: r.n, place: s.place?.name });
  }
  // written by coaches from their own accounts
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const runN = new Map(d.runs.map((r) => [r.id, r.n]));
  for (const n of d.coachNotes || []) {
    const s = n.sessionId ? byId.get(n.sessionId) : undefined;
    if (!s || !n.text?.trim() || (n.kind !== 'comment' && n.kind !== 'rating')) continue;
    out.push({ date: s.date, text: n.text.trim(), sessionId: s.id, runN: n.runId ? runN.get(n.runId) : undefined, place: s.place?.name, by: n.coachName });
  }
  const seen = new Set<string>();
  return out.filter((n) => { const k = `${n.sessionId}|${n.runN ?? ''}|${n.text}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => b.date.localeCompare(a.date));
}
const STOP = new Set((
  'the and for with that this you your are was were but not have has had more less into from when then than they them their there what which while about after before again also just very much like over only some such ' +
  'turn turns run runs skiing ski skis today good better well make made more need needs should would could keep try trying gate gates course ' +
  'oraz albo jest był była było były się nie tak jak ale też tylko bardzo przy przez dla jego jej ich może musisz trzeba więcej mniej kiedy żeby jeszcze potem teraz zawsze ' +
  'skręt skręty skrętu przejazd przejazdy przejeździe dzisiaj dziś dobrze lepiej bramki bramka bramek trasa trasie narty nart'
).split(' '));
/** Words that come back again and again in coach feedback, with how many notes they appear in. */
export function recurringWords(notes: CoachNote[], n = 10) {
  const m = new Map<string, { n: number; example: CoachNote }>();
  for (const note of notes) {
    const words = new Set(note.text.toLowerCase().normalize('NFC').split(/[^\p{L}\p{N}-]+/u).filter((w) => w.length >= 4 && !STOP.has(w)));
    for (const w of words) { const e = m.get(w); if (e) e.n++; else m.set(w, { n: 1, example: note }); }
  }
  return [...m.entries()].filter(([, e]) => e.n >= 2).map(([w, e]) => ({ w, ...e })).sort((a, b) => b.n - a.n).slice(0, n);
}

/* ---------- technique ---------- */
export function techAverages(sessions: Session[], keys: readonly TechKey[]) {
  return keys.map((k) => {
    const vals = sessions.map((s) => s.tech[k]).filter((x): x is number => x != null);
    return { key: k, v: avg(vals), n: vals.length };
  });
}
export function techCategorySeries(sessions: Session[], k: TechKey) {
  return sessions.filter((s) => s.tech[k] != null).map((s) => ({ date: s.date, v: s.tech[k]! }));
}
export function ratedTechKeys(sessions: Session[]): TechKey[] {
  return TECH_KEYS.filter((k) => sessions.some((s) => s.tech[k] != null));
}
export const allMistakes = (d: Data, s: Session) => [...s.mistakes, ...(d.runsBySession.get(s.id) || []).flatMap((r) => r.mistakes)];

/** How often each mistake shows up per session in two windows (recent vs before). Needs MIN_N sessions in both. */
export function mistakeTrend(d: Data, sessions: Session[], days = 30, end = today()) {
  const midFrom = addDays(end, -days + 1), prevFrom = addDays(end, -2 * days + 1), prevTo = addDays(end, -days);
  const recent = sessions.filter((s) => s.date >= midFrom && s.date <= end);
  const before = sessions.filter((s) => s.date >= prevFrom && s.date <= prevTo);
  const rate = (ss: Session[]) => { const m = new Map<string, number>(); for (const s of ss) for (const k of new Set(allMistakes(d, s))) m.set(k, (m.get(k) || 0) + 1); return m; };
  const a = rate(recent), b = rate(before);
  const keys = new Set([...a.keys(), ...b.keys()]);
  const rows = [...keys].map((k) => ({ k, recent: (a.get(k) || 0) / Math.max(1, recent.length), before: (b.get(k) || 0) / Math.max(1, before.length), nRecent: a.get(k) || 0, nBefore: b.get(k) || 0 }));
  return { enough: recent.length >= MIN_N && before.length >= MIN_N, recentN: recent.length, beforeN: before.length, improving: rows.filter((r) => r.recent < r.before).sort((x, y) => (y.before - y.recent) - (x.before - x.recent)), worse: rows.filter((r) => r.recent > r.before).sort((x, y) => (y.recent - y.before) - (x.recent - x.before)) };
}

/** What to work on next: frequent mistakes in the last sessions and the lowest technique ratings. */
export function priorities(d: Data, sessions: Session[], last = 5) {
  const recent = sessions.filter((s) => s.kind === 'training').slice(-last);
  const mistakes = countValues(recent.map((s) => allMistakes(d, s))).slice(0, 3);
  const low = techAverages(recent, TECH_KEYS).filter((x) => x.n >= 2 && x.v != null).sort((a, b) => a.v! - b.v!).slice(0, 3);
  return { sessions: recent.length, mistakes, low };
}

/* ---------- equipment ---------- */
export interface EquipStats { days: number; sessions: number; runs: number; gates: number; lastUsed?: string; lastService?: string; daysSinceService?: number; usedSinceService: number; avgRating?: number; ratedN: number; avgRunRating?: number; runRatedN: number; preferredSnow?: { snow: SnowKind; avg: number; n: number }; mostSnow?: { snow: SnowKind; n: number } }
export function equipmentStats(d: Data, e: Equipment): EquipStats {
  const ss = d.sessions.filter((s) => usesEquipment(d, s, e.id));
  const runs = ss.flatMap((s) => (d.runsBySession.get(s.id) || []).filter((r) => r.equipmentIds.includes(e.id) || (!r.equipmentIds.length && s.equipmentIds.includes(e.id))).map((r) => ({ r, s })));
  const services = d.services.filter((x) => x.equipmentId === e.id).sort((a, b) => a.date.localeCompare(b.date));
  const lastService = services[services.length - 1]?.date;
  const rated = ss.filter((s) => s.rating != null);
  const runRated = runs.filter(({ r }) => runRating(r) != null);
  let preferredSnow: EquipStats['preferredSnow'];
  for (const snow of SNOW_KINDS) {
    const vals = rated.filter((s) => snowOf(s).includes(snow)).map((s) => s.rating!);
    if (vals.length >= 2) { const a = avg(vals)!; if (!preferredSnow || a > preferredSnow.avg) preferredSnow = { snow, avg: a, n: vals.length }; }
  }
  const snowCounts = countValues(ss.map(snowOf));
  return {
    days: new Set(ss.map((s) => s.date)).size, sessions: ss.length, runs: runs.length,
    gates: runs.filter(({ r }) => r.status === 'finished').reduce((a, { r, s }) => a + (runGates(r, s) || 0), 0),
    lastUsed: ss[ss.length - 1]?.date, lastService, daysSinceService: lastService ? daysBetween(lastService, today()) : undefined,
    usedSinceService: lastService ? new Set(ss.filter((s) => s.date >= lastService).map((s) => s.date)).size : new Set(ss.map((s) => s.date)).size,
    avgRating: avg(rated.map((s) => s.rating!)), ratedN: rated.length, avgRunRating: avg(runRated.map(({ r }) => runRating(r)!)), runRatedN: runRated.length,
    preferredSnow, mostSnow: snowCounts[0] ? { snow: snowCounts[0].k, n: snowCounts[0].n } : undefined,
  };
}

/* ---------- places (map) ---------- */
export interface PlaceStats { place: Place; sessions: Session[]; days: number; runs: number; races: number; lastVisit?: string; firstVisit?: string; avgRating?: number; ratedN: number; snow: { k: SnowKind; n: number }[]; videos: Video[]; visits: number }
/** Visits = separate trips: days with a gap of more than 3 days start a new visit. */
export function placeStats(d: Data, sessions: Session[]): PlaceStats[] {
  const by = new Map<string, Session[]>();
  for (const s of sessions) if (s.placeId) { const l = by.get(s.placeId); if (l) l.push(s); else by.set(s.placeId, [s]); }
  const out: PlaceStats[] = [];
  for (const [id, ss] of by) {
    const place = d.placeById.get(id);
    if (!place) continue;
    const days = [...new Set(ss.map((s) => s.date))].sort();
    let visits = 0;
    days.forEach((x, i) => { if (!i || daysBetween(days[i - 1], x) > 3) visits++; });
    const rated = ss.filter((s) => s.rating != null);
    out.push({
      place, sessions: ss, days: days.length, runs: ss.reduce((a, s) => a + (d.runsBySession.get(s.id)?.length || 0), 0), races: ss.filter((s) => s.kind === 'competition').length,
      lastVisit: days[days.length - 1], firstVisit: days[0], avgRating: avg(rated.map((s) => s.rating!)), ratedN: rated.length, snow: countValues(ss.map(snowOf)),
      videos: ss.flatMap((s) => d.videosBySession.get(s.id) || []), visits,
    });
  }
  return out.sort((a, b) => b.days - a.days);
}

/* ---------- passport ---------- */
export function highestElevation(d: Data, sessions: Session[]): { m: number; where: string; date: string } | undefined {
  let best: { m: number; where: string; date: string } | undefined;
  for (const s of sessions) {
    if (!onSnow(s)) continue;
    const p = s.placeId ? d.placeById.get(s.placeId) : undefined;
    const cands = [s.course.startElev, p?.topElev, s.place?.elevation ?? p?.elevation].filter((x): x is number => x != null && x > 0 && x < 9000);
    // Prefer the course start (where the athlete actually skied); the resort top is the upper bound.
    const m = s.course.startElev ?? (cands.length ? Math.max(...cands) : undefined);
    if (m != null && (!best || m > best.m)) best = { m, where: s.place?.name || p?.name || '', date: s.date };
  }
  return best;
}
export function countryDays(d: Data, sessions: Session[]) {
  const m = new Map<string, Set<string>>();
  for (const s of sessions) { if (!onSnow(s)) continue; const cc = sessionCc(d, s); if (!cc) continue; const e = m.get(cc) || new Set<string>(); e.add(s.date); m.set(cc, e); }
  return [...m.entries()].map(([cc, days]) => ({ cc, n: days.size, first: [...days].sort()[0] })).sort((a, b) => b.n - a.n);
}

export interface Achievement { id: string; en: string; pl: string; icon: string; target: number; current: number; date?: string; tone: 'blue' | 'gold' }
/** Milestones from the diary, with the date each was reached (scanning sessions in order). */
export function achievements(d: Data, sessions: Session[]): Achievement[] {
  const defs: { id: string; en: string; pl: string; icon: string; target: number; tone: 'blue' | 'gold'; measure: 'days' | 'runs' | 'gates' | 'countries' | 'resorts' | 'races' | 'fis' | 'videos' | 'streak' | 'elev' | 'hours' }[] = [
    { id: 'day1', en: 'First day on snow', pl: 'Pierwszy dzień na śniegu', icon: '⛷️', target: 1, tone: 'blue', measure: 'days' },
    { id: 'days10', en: '10 days on snow', pl: '10 dni na śniegu', icon: '🏔️', target: 10, tone: 'blue', measure: 'days' },
    { id: 'days50', en: '50 days on snow', pl: '50 dni na śniegu', icon: '🏔️', target: 50, tone: 'blue', measure: 'days' },
    { id: 'days100', en: '100 days on snow', pl: '100 dni na śniegu', icon: '🏆', target: 100, tone: 'gold', measure: 'days' },
    { id: 'runs100', en: '100 runs', pl: '100 przejazdów', icon: '🎿', target: 100, tone: 'blue', measure: 'runs' },
    { id: 'runs1000', en: '1,000 runs', pl: '1000 przejazdów', icon: '🎿', target: 1000, tone: 'gold', measure: 'runs' },
    { id: 'gates1000', en: '1,000 gates', pl: '1000 bramek', icon: '🚩', target: 1000, tone: 'blue', measure: 'gates' },
    { id: 'gates10000', en: '10,000 gates', pl: '10 000 bramek', icon: '🚩', target: 10000, tone: 'gold', measure: 'gates' },
    { id: 'hours50', en: '50 hours of training', pl: '50 godzin treningu', icon: '⏱️', target: 50, tone: 'blue', measure: 'hours' },
    { id: 'cc3', en: '3 countries', pl: '3 kraje', icon: '🌍', target: 3, tone: 'blue', measure: 'countries' },
    { id: 'cc5', en: '5 countries', pl: '5 krajów', icon: '🌍', target: 5, tone: 'gold', measure: 'countries' },
    { id: 'res5', en: '5 ski resorts', pl: '5 ośrodków', icon: '📍', target: 5, tone: 'blue', measure: 'resorts' },
    { id: 'res15', en: '15 ski resorts', pl: '15 ośrodków', icon: '📍', target: 15, tone: 'gold', measure: 'resorts' },
    { id: 'race1', en: 'First race', pl: 'Pierwszy start', icon: '🏁', target: 1, tone: 'gold', measure: 'races' },
    { id: 'race10', en: '10 races', pl: '10 startów', icon: '🏁', target: 10, tone: 'gold', measure: 'races' },
    { id: 'fis1', en: 'First FIS points', pl: 'Pierwsze punkty FIS', icon: '🥇', target: 1, tone: 'gold', measure: 'fis' },
    { id: 'vid1', en: 'First video', pl: 'Pierwszy film', icon: '🎬', target: 1, tone: 'blue', measure: 'videos' },
    { id: 'vid50', en: '50 videos', pl: '50 filmów', icon: '🎬', target: 50, tone: 'blue', measure: 'videos' },
    { id: 'streak7', en: '7 days in a row', pl: '7 dni z rzędu', icon: '🔥', target: 7, tone: 'gold', measure: 'streak' },
    { id: 'elev3000', en: 'Trained above 3,000 m', pl: 'Trening powyżej 3000 m', icon: '❄️', target: 3000, tone: 'blue', measure: 'elev' },
  ];
  const cur = { days: new Set<string>(), runs: 0, gates: 0, minutes: 0, countries: new Set<string>(), resorts: new Set<string>(), races: 0, fis: 0, videos: 0, streak: 0, elev: 0 };
  const reached = new Map<string, string>();
  let prevDay = '';
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    if (onSnow(s)) cur.days.add(s.date);
    const rs = d.runsBySession.get(s.id) || [];
    cur.runs += rs.length;
    cur.gates += rs.filter((r) => r.status === 'finished').reduce((a, r) => a + (runGates(r, s) || 0), 0);
    cur.minutes += sessionMinutes(s) || 0;
    const cc = sessionCc(d, s); if (cc && onSnow(s)) cur.countries.add(cc);
    if (s.placeId && onSnow(s)) cur.resorts.add(s.placeId);
    if (s.kind === 'competition') cur.races++;
    if (s.kind === 'competition' && s.comp?.fisPoints != null) cur.fis++;
    cur.videos += d.videosBySession.get(s.id)?.length || 0;
    if (s.sessionType !== 'recovery' && s.date !== prevDay) { cur.streak = prevDay && daysBetween(prevDay, s.date) === 1 ? cur.streak + 1 : 1; prevDay = s.date; }
    const el = s.course.startElev ?? (s.placeId ? d.placeById.get(s.placeId)?.topElev : undefined);
    if (el != null && onSnow(s) && el > cur.elev) cur.elev = el;
    for (const def of defs) if (!reached.has(def.id) && value(def.measure) >= def.target) reached.set(def.id, s.date);
  }
  let bestStreak = 0; { let r = 0, p = ''; for (const x of [...new Set(sessions.filter((s) => s.sessionType !== 'recovery').map((s) => s.date))].sort()) { r = p && daysBetween(p, x) === 1 ? r + 1 : 1; p = x; bestStreak = Math.max(bestStreak, r); } }
  function value(m: (typeof defs)[number]['measure']): number {
    switch (m) {
      case 'days': return cur.days.size; case 'runs': return cur.runs; case 'gates': return cur.gates; case 'hours': return cur.minutes / 60;
      case 'countries': return cur.countries.size; case 'resorts': return cur.resorts.size; case 'races': return cur.races; case 'fis': return cur.fis;
      case 'videos': return cur.videos; case 'streak': return cur.streak; case 'elev': return cur.elev;
    }
  }
  return defs.map((def) => ({ id: def.id, en: def.en, pl: def.pl, icon: def.icon, target: def.target, tone: def.tone, date: reached.get(def.id), current: def.measure === 'streak' ? bestStreak : Math.round(value(def.measure)) }));
}

/* ---------- wellness vs performance ---------- */
export interface WellCompare { key: string; en: string; pl: string; goodLabel: [string, string]; poorLabel: [string, string]; good?: number; goodN: number; poor?: number; poorN: number }
/** Average session rating on days when a wellness value was high versus low. Only days with both entries count. */
export function wellnessVsRating(sessions: Session[], wellness: Wellness[]): WellCompare[] {
  const byDate = new Map(wellness.map((w) => [w.date, w]));
  const days = new Map<string, number[]>();
  for (const s of sessions) if (s.rating != null && onSnow(s)) { const l = days.get(s.date) || []; l.push(s.rating); days.set(s.date, l); }
  const pairs = [...days.entries()].map(([date, r]) => ({ w: byDate.get(date), r: avg(r)! })).filter((x) => x.w) as { w: Wellness; r: number }[];
  const split = (key: string, en: string, pl: string, get: (w: Wellness) => number | undefined, isGood: (v: number) => boolean, goodLabel: [string, string], poorLabel: [string, string]): WellCompare => {
    const g: number[] = [], p: number[] = [];
    for (const x of pairs) { const v = get(x.w); if (v == null) continue; (isGood(v) ? g : p).push(x.r); }
    return { key, en, pl, goodLabel, poorLabel, good: avg(g), goodN: g.length, poor: avg(p), poorN: p.length };
  };
  return [
    split('sleepH', 'Sleep duration', 'Długość snu', (w) => w.sleepH, (v) => v >= 8, ['8 h or more', '8 h lub więcej'], ['under 8 h', 'poniżej 8 h']),
    split('sleepQ', 'Sleep quality', 'Jakość snu', (w) => w.sleepQ, (v) => v >= 7, ['7–10', '7–10'], ['1–6', '1–6']),
    split('energy', 'Energy', 'Energia', (w) => w.energy, (v) => v >= 7, ['7–10', '7–10'], ['1–6', '1–6']),
    split('legFatigue', 'Leg fatigue', 'Zmęczenie nóg', (w) => w.legFatigue, (v) => v <= 4, ['1–4 (fresh legs)', '1–4 (świeże nogi)'], ['5–10', '5–10']),
    split('stress', 'Stress', 'Stres', (w) => w.stress, (v) => v <= 4, ['1–4 (low)', '1–4 (niski)'], ['5–10', '5–10']),
  ];
}

/* ---------- small helpers ---------- */
export const dateRangeOf = (sessions: Session[]): [string, string] | undefined => (sessions.length ? [sessions[0].date, sessions[sessions.length - 1].date] : undefined);
export function weekLabel(week: string, locale: string) { return parseYmd(week).toLocaleDateString(locale, { day: 'numeric', month: 'short' }); }
export const isoToday = () => ymd(new Date());
