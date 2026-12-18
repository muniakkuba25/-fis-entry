'use client';
// Export and import of the diary: a JSON backup of every record, CSV files for spreadsheets.
// (The PDF season report is a print page: /report/.)
import { db, SYNCED_TABLES, withoutOutbox } from './db';
import type { Run, Session } from './types';
import { download } from './util';

const VERSION = 1;

async function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
}
async function dataUrlToBlob(u: string): Promise<Blob> { return (await fetch(u)).blob(); }

/** Every record as JSON. Photos and voice notes can be included; video files never are (they are too large). */
export async function exportJson(withMedia: boolean): Promise<{ name: string; size: number }> {
  const tables: Record<string, unknown[]> = {};
  for (const t of SYNCED_TABLES) tables[t] = await db.table(t).toArray();
  let media: { id: string; kind: string; data: string }[] = [];
  if (withMedia) {
    const blobs = await db.blobs.filter((b) => b.kind === 'photo' || b.kind === 'voice' || b.kind === 'thumb' || b.kind === 'frame').toArray();
    media = await Promise.all(blobs.map(async (b) => ({ id: b.id, kind: b.kind, data: await blobToDataUrl(b.blob) })));
  }
  const out = { app: 'RaceDiary', version: VERSION, exportedAt: new Date().toISOString(), tables, media };
  const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
  const name = `racediary-backup-${new Date().toISOString().slice(0, 10)}.json`;
  download(blob, name);
  return { name, size: blob.size };
}

/** Merge a backup into this diary: a record replaces the one here only if it was changed more recently. */
export async function importJson(file: File): Promise<{ added: number; updated: number; skipped: number }> {
  const json = JSON.parse(await file.text());
  if (json?.app !== 'RaceDiary' || typeof json.tables !== 'object') throw new Error('not-a-backup');
  let added = 0, updated = 0, skipped = 0;
  await withoutOutbox(async () => {
    for (const t of SYNCED_TABLES) {
      const rows = (json.tables[t] || []) as { id: string; updatedAt?: number }[];
      const table = db.table(t);
      for (const r of rows) {
        if (!r || typeof r.id !== 'string') { skipped++; continue; }
        const cur = (await table.get(r.id)) as { updatedAt?: number } | undefined;
        if (!cur) { await table.put(r); added++; }
        else if ((r.updatedAt || 0) > (cur.updatedAt || 0)) { await table.put(r); updated++; }
        else skipped++;
      }
    }
    for (const m of (json.media || []) as { id: string; kind: 'photo' | 'voice' | 'thumb' | 'frame'; data: string }[]) {
      if (!(await db.blobs.get(m.id))) await db.blobs.put({ id: m.id, kind: m.kind, blob: await dataUrlToBlob(m.data), createdAt: Date.now() });
    }
  });
  return { added, updated, skipped };
}

/* ---------- CSV ---------- */
const esc = (v: unknown) => {
  if (v == null) return '';
  const s = Array.isArray(v) ? v.join('; ') : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function csv(rows: Record<string, unknown>[], cols: string[]): Blob {
  const lines = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))];
  return new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }); // BOM so Excel reads Polish letters
}

export async function exportCsv(kind: 'sessions' | 'runs' | 'competitions') {
  const sessions = (await db.sessions.toArray()).sort((a, b) => a.date.localeCompare(b.date));
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const eq = new Map((await db.equipment.toArray()).map((e) => [e.id, `${e.brand} ${e.model}`.trim()]));
  const stamp = new Date().toISOString().slice(0, 10);
  if (kind === 'sessions') {
    const runs = await db.runs.toArray();
    const count = new Map<string, Run[]>();
    for (const r of runs) count.set(r.sessionId, [...(count.get(r.sessionId) || []), r]);
    const rows = sessions.map((s: Session) => {
      const rs = count.get(s.id) || [];
      return {
        date: s.date, start: s.start, end: s.end, kind: s.kind, discipline: s.discipline, type: s.sessionType, place: s.place?.name, country: s.place?.cc, slope: s.slope, coach: s.coach, group: s.group,
        objective: s.objective, runs: rs.length, finished: rs.filter((r) => r.status === 'finished').length, gates: s.course.gates, duration_min: s.course.durationMin, rating: s.rating,
        snow_start: s.snow.start, snow_end: s.snow.end, course: s.courseCond, visibility: s.visibility, water: s.water, weather: s.weatherKinds, difficulty: s.difficulty, grip: s.grip,
        temp_c: s.weather?.manual?.temp ?? s.weather?.values.temp, equipment: s.equipmentIds.map((i) => eq.get(i) || ''), mistakes: s.mistakes, strengths: s.strengths,
        coach_feedback: s.coachFeedback, went_well: s.journal.wentWell, improve: s.journal.improve, focus_tomorrow: s.journal.focusTomorrow,
      };
    });
    download(csv(rows, Object.keys(rows[0] || { date: '' })), `racediary-sessions-${stamp}.csv`);
  } else if (kind === 'runs') {
    const runs = (await db.runs.toArray()).map((r) => ({ r, s: byId.get(r.sessionId) })).filter((x) => x.s).sort((a, b) => a.s!.date.localeCompare(b.s!.date) || a.r.n - b.r.n);
    const rows = runs.map(({ r, s }) => ({
      date: s!.date, place: s!.place?.name, discipline: s!.discipline, kind: s!.kind, run: r.n, status: r.status, time_s: r.time, splits: r.splits, athlete_rating: r.athleteRating, coach_rating: r.coachRating,
      gates: r.gates ?? s!.course.gates, course_id: s!.course.courseId, timing: s!.course.timing, equipment: (r.equipmentIds.length ? r.equipmentIds : s!.equipmentIds).map((i) => eq.get(i) || ''),
      mistakes: r.mistakes, strengths: r.strengths, notes: r.notes, coach_feedback: r.coachFeedback, videos: r.videoIds.length, position: r.pos, behind_s: r.behind,
    }));
    download(csv(rows, Object.keys(rows[0] || { date: '' })), `racediary-runs-${stamp}.csv`);
  } else {
    const rows = sessions.filter((s) => s.kind === 'competition').map((s) => ({
      date: s.date, name: s.comp?.name, category: s.comp?.category, fis_category: s.comp?.fisCat, codex: s.comp?.codex, discipline: s.discipline, place: s.place?.name, country: s.place?.cc,
      bib: s.comp?.bib, start_position: s.comp?.startPos, competitors: s.comp?.competitors, status: s.comp?.status, total_s: s.comp?.total, final_position: s.comp?.finalPos,
      behind_winner_s: s.comp?.behindWinner, winner_time_s: s.comp?.winnerTime, race_points: s.comp?.racePoints, penalty: s.comp?.penalty, fis_points: s.comp?.fisPoints, points_before: s.comp?.pointsBefore,
    }));
    download(csv(rows, Object.keys(rows[0] || { date: '' })), `racediary-competitions-${stamp}.csv`);
  }
}

/** Delete every diary record and file on this device. */
export async function deleteEverything() {
  await withoutOutbox(async () => {
    await Promise.all(db.tables.filter((t) => t.name !== 'kv').map((t) => t.clear()));
  });
}
