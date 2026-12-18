'use client';
import { db, now, uid, withoutOutbox } from './db';
import type { Lang } from './i18n';
import type { Equipment, Goal, Place, Run, Session, SnowKind, TechKey, Wellness, FisListPoint } from './types';
import { TECH_KEYS } from './types';
import { addDays, asset, today } from './util';
import { probeVideo } from './video';

/** Made-up example data so a new user can look around. Every record has demo: true and removeDemo() deletes all of it. */
export async function loadDemo(lang: Lang): Promise<number> {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const T = now();
  const pl = lang === 'pl';
  const stamp = { createdAt: T, updatedAt: T, demo: true as const };
  const places: Place[] = [
    { id: uid(), name: 'Pitztaler Gletscher', country: 'Austria', cc: 'at', region: 'Tyrol', lat: 46.927, lon: 10.879, elevation: 2840, baseElev: 1740, topElev: 3440, source: 'manual', slopes: ['Mittelberg race piste'], ...stamp },
    { id: uid(), name: 'Kaunertaler Gletscher', country: 'Austria', cc: 'at', region: 'Tyrol', lat: 46.866, lon: 10.716, elevation: 2750, baseElev: 2150, topElev: 3108, source: 'manual', ...stamp },
    { id: uid(), name: 'Sella Nevea', country: 'Italy', cc: 'it', region: 'Friuli Venezia Giulia', lat: 46.389, lon: 13.482, elevation: 1190, baseElev: 1140, topElev: 1800, source: 'manual', ...stamp },
    { id: uid(), name: 'Hintertux', country: 'Austria', cc: 'at', region: 'Tyrol', lat: 47.072, lon: 11.672, elevation: 2660, baseElev: 1500, topElev: 3250, source: 'manual', ...stamp },
  ];
  const eq: Equipment[] = [
    { id: uid(), kind: 'skis', brand: 'Atomic', model: 'Redster G9 FIS', discipline: 'GS', length: 188, radius: 30, skiNo: 'GS-1', baseEdge: 0.5, sideEdge: 87, ...stamp },
    { id: uid(), kind: 'skis', brand: 'Atomic', model: 'Redster G9 FIS (training)', discipline: 'GS', length: 183, radius: 23, skiNo: 'GS-2', baseEdge: 0.7, sideEdge: 87, ...stamp },
    { id: uid(), kind: 'skis', brand: 'Atomic', model: 'Redster S9 FIS', discipline: 'SL', length: 165, radius: 12.7, skiNo: 'SL-1', baseEdge: 0.5, sideEdge: 86, ...stamp },
    { id: uid(), kind: 'boots', brand: 'Atomic', model: 'Redster CTD 130', ...stamp },
  ];
  const coach = 'Mike Turner';
  const sessions: Session[] = [], runs: Run[] = [];
  const mistakes = ['backseat', 'latePressure', 'insideSki', 'handsLow', 'upperRotation', 'lateLine', 'skidding'];
  const strengths = ['earlyEdge', 'cleanLine', 'quietUpperBody', 'goodRhythm'];
  const base = today();
  const plan: [number, Session['discipline'], Session['sessionType'], number][] = [
    [-41, 'GS', 'gates', 0], [-40, 'GS', 'gates', 0], [-39, 'SL', 'gates', 0], [-37, 'FREE', 'free', 1], [-34, 'GS', 'gates', 1], [-33, 'SL', 'gates', 1],
    [-30, 'GS', 'physical', -1], [-27, 'SL', 'gates', 2], [-26, 'GS', 'gates', 2], [-20, 'DRILLS', 'technical', 3], [-19, 'GS', 'gates', 3], [-18, 'SL', 'gates', 3],
    [-13, 'GS', 'recovery', -1], [-9, 'GS', 'gates', 0], [-8, 'SL', 'gates', 0], [-3, 'GS', 'gates', 3], [-2, 'SL', 'gates', 3],
  ];
  for (const [off, disc, type, pi] of plan) {
    const date = addDays(base, off);
    const place = pi >= 0 ? places[pi] : undefined;
    const snowy = pi >= 0;
    const sn: SnowKind = pick(['ice', 'hard', 'hard', 'compact', 'compact', 'soft']);
    const tech: Partial<Record<TechKey, number>> = {};
    for (const k of TECH_KEYS.slice(0, 16)) tech[k] = Math.round(5 + rnd() * 3 + (off + 41) / 20);
    const gates = disc === 'SL' ? 48 + Math.floor(rnd() * 12) : disc === 'GS' ? 26 + Math.floor(rnd() * 8) : undefined;
    const s: Session = {
      id: uid(), kind: 'training', date, start: disc === 'SL' && off % 2 === 0 ? '13:30' : '08:45', end: disc === 'SL' && off % 2 === 0 ? '15:30' : '11:45',
      placeId: place?.id, place: place && { id: place.id, name: place.name, country: place.country, cc: place.cc, region: place.region, lat: place.lat, lon: place.lon, elevation: place.elevation },
      slope: pi === 0 ? 'Mittelberg race piste' : undefined, coach: snowy ? coach : undefined, group: snowy ? (pl ? 'Grupa FIS' : 'FIS group') : undefined, discipline: disc, sessionType: type,
      objective: type === 'gates' ? pick(pl ? ['Wczesny nacisk na zewnętrzną nartę', 'Linia w płaskim terenie', 'Rytm w kombinacjach'] : ['Early pressure on the outside ski', 'Line on the flats', 'Rhythm in combinations']) : undefined,
      course: { gates: type === 'gates' ? gates : undefined, turningGates: type === 'gates' ? gates : undefined, gateDistance: disc === 'SL' ? 10 : disc === 'GS' ? 25 : undefined, runsPlanned: type === 'gates' ? 7 : undefined, durationMin: type === 'physical' ? 75 : type === 'recovery' ? 45 : undefined, setter: type === 'gates' ? coach : undefined, timing: type === 'gates' ? (pl ? 'Fotokomórki' : 'Timing cells') : undefined },
      steepness: snowy ? pick(['moderate', 'steep', 'variable'] as const) : undefined,
      snow: { start: snowy ? [sn] : [], end: snowy ? [sn === 'hard' && rnd() > 0.5 ? 'compact' : sn] : [] },
      courseCond: snowy ? pick(['smooth', 'uneven', 'smallRuts'] as const) : undefined, visibility: snowy ? pick(['perfect', 'good', 'good', 'flat'] as const) : undefined,
      water: snowy ? pick(['injected', 'none', 'unknown'] as const) : undefined, weatherKinds: snowy ? [pick(['sunny', 'sunny', 'partly', 'cloudy', 'snow'] as const)] : [],
      difficulty: snowy ? 5 + Math.floor(rnd() * 4) : undefined, grip: snowy ? 4 + Math.floor(rnd() * 5) : undefined,
      equipmentIds: disc === 'GS' ? [eq[off > -25 ? 0 : 1].id, eq[3].id] : disc === 'SL' ? [eq[2].id, eq[3].id] : [], journal: {}, voiceNoteIds: [], tech: type === 'gates' ? tech : {},
      mistakes: type === 'gates' ? [pick(mistakes)] : [], strengths: type === 'gates' ? [pick(strengths)] : [], rating: snowy ? 6 + Math.floor(rnd() * 4) : undefined,
      coachFeedback: type === 'gates' ? pick(pl ? ['Za późno na nartę zewnętrzną w stromym. Ręce do przodu.', 'Lepsza linia, wejdź wyżej w bramkę.', 'Dobry rytm, utrzymaj biodra wyżej.'] : ['Too late on the outside ski on the steep. Hands forward.', 'Better line, start the turn higher.', 'Good rhythm, keep the hips higher.']) : undefined,
      goalsNext: type === 'gates' ? (pl ? 'Nacisk wcześniej, ręce przed sobą.' : 'Pressure earlier, hands in front.') : undefined, ...stamp,
    };
    if (type === 'gates') {
      s.journal = { wentWell: pl ? 'Dobre tempo w drugiej części.' : 'Good speed in the second half.', notWell: pl ? 'Spóźnione wejście w stromy fragment.' : 'Late into the steep section.', coachSaid: s.coachFeedback, focusTomorrow: s.goalsNext };
      const n = 5 + Math.floor(rnd() * 3);
      const baseTime = disc === 'SL' ? 44 + rnd() * 3 : 58 + rnd() * 4;
      for (let i = 0; i < n; i++) {
        const status = rnd() < 0.08 ? 'dnf' : 'finished';
        runs.push({ id: uid(), sessionId: s.id, n: i + 1, videoIds: [], recordedAt: new Date(`${date}T${s.start}:00`).getTime() + i * 22 * 60000, time: status === 'finished' ? Math.round((baseTime - i * 0.18 + rnd() * 0.9) * 100) / 100 : undefined, splits: [], status,
          athleteRating: 5 + Math.floor(rnd() * 5), coachRating: rnd() > 0.5 ? 5 + Math.floor(rnd() * 5) : undefined, mistakes: rnd() > 0.5 ? [pick(mistakes)] : [], strengths: rnd() > 0.6 ? [pick(strengths)] : [], equipmentIds: [], ...stamp });
      }
    }
    sessions.push(s);
  }
  // two races
  const race = (off: number, disc: 'GS' | 'SL', pi: number, cat: 'FIS' | 'NJR', name: string, times: [number, number], win: number, pen: number): void => {
    const date = addDays(base, off), place = places[pi];
    const total = times[0] + times[1], F = disc === 'GS' ? 1010 : 730, rp = Math.round(((total / win) - 1) * F * 100) / 100;
    const s: Session = { id: uid(), kind: 'competition', date, start: '09:30', end: '13:30', placeId: place.id, place: { id: place.id, name: place.name, country: place.country, cc: place.cc, region: place.region, lat: place.lat, lon: place.lon, elevation: place.elevation },
      coach, discipline: disc, sessionType: 'race', course: { gates: disc === 'GS' ? 42 : 58, turningGates: disc === 'GS' ? 40 : 56 }, snow: { start: ['hard'], end: ['hard'] }, courseCond: 'smallRuts', visibility: 'good', water: 'injected', weatherKinds: ['sunny'],
      equipmentIds: disc === 'GS' ? [eq[0].id, eq[3].id] : [eq[2].id, eq[3].id], journal: {}, voiceNoteIds: [], tech: {}, mistakes: ['lateLine'], strengths: ['goodRhythm'], rating: 7,
      comp: { category: cat, name, codex: String(1000 + Math.floor(rnd() * 8000)), bib: 34, startPos: 34, competitors: 96, runsCount: 2, winnerTime: win, total, finalPos: 23, behindWinner: Math.round((total - win) * 100) / 100, status: 'finished', racePoints: rp, penalty: pen, fisPoints: Math.round((rp + pen) * 100) / 100, pointsBefore: disc === 'GS' ? 71.4 : 78.9, posChange: 6,
        post: { satisfaction: 7, nervous: 6, followedPlan: 'partly', wentWell: pl ? 'Druga runda dużo lepsza.' : 'Second run much better.', lostTime: pl ? 'Płaski fragment w pierwszej rundzie.' : 'The flat section in run 1.', improve: pl ? 'Agresywniej od startu.' : 'More aggressive from the start.', coachSaid: pl ? 'Dobra walka w drugiej rundzie.' : 'Good fight in run 2.' } }, ...stamp };
    sessions.push(s);
    runs.push({ id: uid(), sessionId: s.id, n: 1, videoIds: [], time: times[0], splits: [], status: 'finished', pos: 29, startPos: 34, mistakes: ['lateLine'], strengths: [], equipmentIds: [], ...stamp });
    runs.push({ id: uid(), sessionId: s.id, n: 2, videoIds: [], time: times[1], splits: [], status: 'finished', pos: 23, startPos: 2, mistakes: [], strengths: ['goodRhythm'], equipmentIds: [], ...stamp });
  };
  race(-23, 'GS', 2, 'FIS', 'FIS Giant Slalom Sella Nevea', [63.12, 62.41], 121.38, 38.6);
  race(-6, 'SL', 1, 'NJR', 'NJR Slalom Kaunertal', [47.85, 48.2], 91.72, 41.2);
  sessions.sort((a, b) => a.date.localeCompare(b.date));
  const wellness: Wellness[] = [];
  for (let i = 13; i >= 0; i--) { const date = addDays(base, -i); wellness.push({ id: date, date, sleepH: Math.round((7 + rnd() * 2) * 2) / 2, sleepQ: 6 + Math.floor(rnd() * 4), energy: 5 + Math.floor(rnd() * 5), motivation: 6 + Math.floor(rnd() * 4), mental: 6 + Math.floor(rnd() * 4), stress: 2 + Math.floor(rnd() * 5), legFatigue: 2 + Math.floor(rnd() * 6), soreness: 2 + Math.floor(rnd() * 5), fatigue: 2 + Math.floor(rnd() * 5), rhr: 48 + Math.floor(rnd() * 8), recovery: i % 3 === 0 ? ['stretching'] : [], ...stamp } as Wellness); }
  const goals: Goal[] = [
    { id: uid(), period: 'season', title: pl ? '100 dni na śniegu' : '100 days on snow', metric: 'daysOnSnow', target: 100, start: addDays(base, -60), ...stamp },
    { id: uid(), period: 'technical', title: pl ? 'Lepszy nacisk na nartę zewnętrzną' : 'Better outside ski pressure', metric: 'tech', techKey: 'outsideSki' as TechKey, target: 8, ...stamp },
    { id: uid(), period: 'fis', title: pl ? 'GS poniżej 60 pkt FIS' : 'GS under 60 FIS points', metric: 'fisPoints', discipline: 'GS', target: 60, ...stamp },
  ];
  const fisList: FisListPoint[] = [
    { id: uid(), date: addDays(base, -45), discipline: 'GS', points: 74.2, ...stamp }, { id: uid(), date: addDays(base, -15), discipline: 'GS', points: 71.4, ...stamp },
    { id: uid(), date: addDays(base, -45), discipline: 'SL', points: 82.6, ...stamp }, { id: uid(), date: addDays(base, -15), discipline: 'SL', points: 78.9, ...stamp },
  ];
  await withoutOutbox(async () => {
    await db.places.bulkPut(places); await db.equipment.bulkPut(eq); await db.sessions.bulkPut(sessions); await db.runs.bulkPut(runs);
    await db.wellness.bulkPut(wellness); await db.goals.bulkPut(goals); await db.fisList.bulkPut(fisList);
    await db.services.bulkPut([{ id: uid(), equipmentId: eq[0].id, date: addDays(base, -10), wax: 'Cold race wax', edges: true, technician: pl ? 'Serwis klubowy' : 'Club service', ...stamp }]);
  });
  // two short example videos on the latest GS training
  const gs = [...sessions].reverse().find((s) => s.discipline === 'GS' && s.sessionType === 'gates');
  let videos = 0;
  if (gs) {
    const rr = runs.filter((r) => r.sessionId === gs.id).slice(0, 2);
    for (const [i, f] of ['run-a.mp4', 'run-b.mp4'].entries()) {
      try {
        const res = await fetch(asset('/demo/' + f));
        if (!res.ok || !rr[i]) continue;
        const blob = await res.blob();
        const p = await probeVideo(blob);
        const id = uid();
        await withoutOutbox(async () => {
          await db.blobs.put({ id, blob, kind: 'video', createdAt: T });
          if (p.thumb) await db.blobs.put({ id: 'thumb:' + id, blob: p.thumb, kind: 'thumb', createdAt: T });
          await db.videos.put({ id, sessionId: gs.id, runId: rr[i].id, name: `${pl ? 'Przejazd' : 'Run'} ${rr[i].n}`, fileName: f, size: blob.size, type: 'video/mp4', duration: p.duration, width: p.width, height: p.height, fps: 30, recordedAt: rr[i].recordedAt, fingerprint: 'demo-' + f, tags: ['demo'], hasBlob: true, ...stamp });
          await db.runs.put({ ...rr[i], videoIds: [id] });
        });
        videos++;
      } catch { /* demo videos are optional */ }
    }
  }
  return sessions.length + runs.length + wellness.length + goals.length + eq.length + videos;
}

export async function removeDemo(): Promise<number> {
  let n = 0;
  await withoutOutbox(async () => {
    const vids = await db.videos.filter((v) => !!v.demo).toArray();
    for (const v of vids) { await db.blobs.bulkDelete([v.id, 'thumb:' + v.id, 'orig:' + v.id]); }
    const tables = [db.videos, db.sessions, db.runs, db.places, db.equipment, db.services, db.wellness, db.goals, db.fisList, db.annotations, db.comparisons, db.frames, db.collections] as const;
    for (const tb of tables) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const keys = await (tb as any).filter((r: { demo?: boolean }) => !!r.demo).primaryKeys();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (tb as any).bulkDelete(keys); n += keys.length;
    }
  });
  return n;
}
