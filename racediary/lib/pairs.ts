import type { Data } from './stats';
import { snowOf } from './stats';
import type { Discipline, Run, Session, Video } from './types';
import { daysBetween } from './util';

/** Ready-made comparison pairs from the athlete's own videos. Each pair says why it was suggested. */
export interface Pair { key: string; en: string; pl: string; subEn: string; subPl: string; a: string; b: string }

interface RunVid { s: Session; r: Run; v: Video }

function runVideos(d: Data): RunVid[] {
  const vById = new Map(d.videos.map((v) => [v.id, v]));
  const sById = new Map(d.sessions.map((s) => [s.id, s]));
  const out: RunVid[] = [];
  for (const r of d.runs) {
    const s = sById.get(r.sessionId);
    const v = r.videoIds.map((id) => vById.get(id)).find((x): x is Video => !!x && x.hasBlob !== false);
    if (s && v) out.push({ s, r, v });
  }
  return out.sort((x, y) => x.s.date.localeCompare(y.s.date) || x.r.n - y.r.n);
}

const ratingOf = (r: Run) => r.coachRating ?? r.athleteRating;
const skisOf = (x: RunVid) => (x.r.equipmentIds.length ? x.r.equipmentIds : x.s.equipmentIds).slice().sort().join(',');

export function suggestPairs(d: Data, focus?: string): Pair[] {
  const rv = runVideos(d);
  const pairs: Pair[] = [];
  const add = (p: Pair) => { if (p.a !== p.b && !pairs.some((q) => (q.a === p.a && q.b === p.b) || (q.a === p.b && q.b === p.a))) pairs.push(p); };
  const focusRv = focus ? rv.find((x) => x.v.id === focus) : undefined;

  // sessions with at least two runs on video, latest first (or the focused video's session)
  const bySession = new Map<string, RunVid[]>();
  for (const x of rv) { const l = bySession.get(x.s.id); if (l) l.push(x); else bySession.set(x.s.id, [x]); }
  const sessIds = [...bySession.keys()].filter((id) => bySession.get(id)!.length >= 2)
    .sort((a, b) => bySession.get(b)![0].s.date.localeCompare(bySession.get(a)![0].s.date));
  if (focusRv && bySession.get(focusRv.s.id)?.length) sessIds.unshift(focusRv.s.id);
  const sid = sessIds[0];
  if (sid) {
    const l = bySession.get(sid)!;
    const first = l[0], last = l[l.length - 1];
    add({ key: 'firstlast', en: 'First run vs last run', pl: 'Pierwszy vs ostatni przejazd', subEn: `${first.s.date} · run ${first.r.n} and run ${last.r.n}`, subPl: `${first.s.date} · przejazd ${first.r.n} i ${last.r.n}`, a: first.v.id, b: last.v.id });
    const timed = l.filter((x) => x.r.time && x.r.status === 'finished').sort((x, y) => x.r.time! - y.r.time!);
    if (timed.length >= 2) {
      const f = timed[0], s = timed[timed.length - 1];
      add({ key: 'fastslow', en: 'Fastest vs slowest run', pl: 'Najszybszy vs najwolniejszy', subEn: `${f.s.date} · same course, ${(s.r.time! - f.r.time!).toFixed(2)} s apart`, subPl: `${f.s.date} · ten sam trening, różnica ${(s.r.time! - f.r.time!).toFixed(2)} s`, a: f.v.id, b: s.v.id });
    }
    const rated = l.filter((x) => ratingOf(x.r) != null).sort((x, y) => ratingOf(y.r)! - ratingOf(x.r)!);
    if (rated.length >= 2 && ratingOf(rated[0].r) !== ratingOf(rated[rated.length - 1].r)) {
      const b0 = rated[0], w0 = rated[rated.length - 1];
      add({ key: 'bestworst', en: 'Best vs worst rated run', pl: 'Najlepiej vs najgorzej oceniony', subEn: `${b0.s.date} · ${ratingOf(b0.r)}/10 vs ${ratingOf(w0.r)}/10`, subPl: `${b0.s.date} · ${ratingOf(b0.r)}/10 vs ${ratingOf(w0.r)}/10`, a: b0.v.id, b: w0.v.id });
    }
  }

  // same discipline over time
  const disc: Discipline | undefined = focusRv?.s.discipline ?? mostCommon(rv.map((x) => x.s.discipline));
  if (disc) {
    const same = rv.filter((x) => x.s.discipline === disc);
    if (same.length >= 2) {
      const latest = focusRv && focusRv.s.discipline === disc ? focusRv : same[same.length - 1];
      const seasonStart = same.find((x) => x.s.id !== latest.s.id && x.s.date >= seasonFrom(latest.s.date) && x.s.date < latest.s.date);
      if (seasonStart) add({ key: 'season', en: `Start vs end of season (${disc})`, pl: `Początek vs koniec sezonu (${disc})`, subEn: `${seasonStart.s.date} and ${latest.s.date}`, subPl: `${seasonStart.s.date} i ${latest.s.date}`, a: seasonStart.v.id, b: latest.v.id });
      const older = same.filter((x) => x.s.id !== latest.s.id && daysBetween(x.s.date, latest.s.date) >= 21);
      if (older.length) {
        const prev = older.reduce((p, x) => (Math.abs(daysBetween(x.s.date, latest.s.date) - 28) < Math.abs(daysBetween(p.s.date, latest.s.date) - 28) ? x : p));
        add({ key: 'technique', en: `Current vs previous technique (${disc})`, pl: `Obecna vs wcześniejsza technika (${disc})`, subEn: `${prev.s.date} → ${latest.s.date} (${daysBetween(prev.s.date, latest.s.date)} days)`, subPl: `${prev.s.date} → ${latest.s.date} (${daysBetween(prev.s.date, latest.s.date)} dni)`, a: prev.v.id, b: latest.v.id });
      }
      const withSkis = same.filter((x) => skisOf(x));
      const lastSkis = withSkis[withSkis.length - 1];
      const otherSkis = lastSkis ? [...withSkis].reverse().find((x) => skisOf(x) !== skisOf(lastSkis)) : undefined;
      if (lastSkis && otherSkis) {
        const eq = (x: RunVid) => d.equipment.find((e) => skisOf(x).split(',').includes(e.id) && e.kind === 'skis');
        const n1 = eq(otherSkis), n2 = eq(lastSkis);
        add({ key: 'equipment', en: `Different skis (${disc})`, pl: `Różne narty (${disc})`, subEn: `${n1 ? `${n1.brand} ${n1.model}` : otherSkis.s.date} vs ${n2 ? `${n2.brand} ${n2.model}` : lastSkis.s.date}`, subPl: `${n1 ? `${n1.brand} ${n1.model}` : otherSkis.s.date} vs ${n2 ? `${n2.brand} ${n2.model}` : lastSkis.s.date}`, a: otherSkis.v.id, b: lastSkis.v.id });
      }
      const withSnow = same.filter((x) => snowOf(x.s).length);
      const lastSnow = withSnow[withSnow.length - 1];
      const otherSnow = lastSnow ? [...withSnow].reverse().find((x) => snowOf(x.s)[0] !== snowOf(lastSnow.s)[0]) : undefined;
      if (lastSnow && otherSnow) add({ key: 'snow', en: `Different snow (${disc})`, pl: `Inny śnieg (${disc})`, subEn: `${snowOf(otherSnow.s)[0]} vs ${snowOf(lastSnow.s)[0]}`, subPl: `${snowOf(otherSnow.s)[0]} vs ${snowOf(lastSnow.s)[0]}`, a: otherSnow.v.id, b: lastSnow.v.id });
    }
  }

  // two camera angles of one run
  const vById = new Map(d.videos.map((v) => [v.id, v]));
  const multi = [...d.runs].reverse().find((r) => r.videoIds.filter((id) => vById.has(id)).length >= 2 && (!focusRv || r.id === focusRv.r.id)) || [...d.runs].reverse().find((r) => r.videoIds.filter((id) => vById.has(id)).length >= 2);
  if (multi) {
    const [x, y] = multi.videoIds.filter((id) => vById.has(id));
    add({ key: 'angles', en: 'Two camera angles of one run', pl: 'Dwa ujęcia jednego przejazdu', subEn: `${vById.get(x)!.angle || 'A'} and ${vById.get(y)!.angle || 'B'}`, subPl: `${vById.get(x)!.angle || 'A'} i ${vById.get(y)!.angle || 'B'}`, a: x, b: y });
  }
  // own video vs a reference video
  const ref = d.videos.filter((v) => v.reference).sort((a, b) => (b.recordedAt ?? b.createdAt) - (a.recordedAt ?? a.createdAt))[0];
  const own = focusRv?.v ?? rv[rv.length - 1]?.v;
  if (ref && own && ref.id !== own.id) add({ key: 'reference', en: 'My run vs reference video', pl: 'Mój przejazd vs film wzorcowy', subEn: ref.name, subPl: ref.name, a: own.id, b: ref.id });
  return pairs;
}

function mostCommon<T>(xs: T[]): T | undefined {
  const m = new Map<T, number>();
  for (const x of xs) m.set(x, (m.get(x) || 0) + 1);
  let best: T | undefined, n = 0;
  for (const [k, c] of m) if (c > n) { best = k; n = c; }
  return best;
}
const seasonFrom = (date: string) => { const y = Number(date.slice(0, 4)), mo = Number(date.slice(5, 7)); return `${mo >= 7 ? y : y - 1}-07-01`; };
