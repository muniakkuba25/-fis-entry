'use client';
import { rt, deviceId } from './runtime';

/** One athlete–coach link (the "shares" table). */
export interface Share {
  id: string;
  athlete_id: string;
  athlete_name: string | null;
  coach_email: string;
  coach_id: string | null;
  coach_name: string | null;
  tables: string[];
  can_comment: boolean;
  status: 'pending' | 'active';
  created_at: string;
  accepted_at: string | null;
}

/** What an athlete can let a coach see. The first table of each group decides whether the group is on. */
export const SHARE_GROUPS = [
  { key: 'training', tables: ['sessions', 'runs', 'places'], en: 'Training and races', pl: 'Treningi i zawody', den: 'Sessions, runs, times, notes, ratings, snow and weather', dpl: 'Treningi, przejazdy, czasy, notatki, oceny, śnieg i pogoda' },
  { key: 'videos', tables: ['videos', 'annotations', 'frames'], en: 'Videos', pl: 'Filmy', den: 'Videos you uploaded to your cloud, with your drawings and comments', dpl: 'Filmy wysłane do Twojej chmury, z rysunkami i komentarzami' },
  { key: 'wellness', tables: ['wellness'], en: 'Wellness', pl: 'Samopoczucie', den: 'Sleep, energy, fatigue and pain notes', dpl: 'Sen, energia, zmęczenie i notatki o bólu' },
  { key: 'equipment', tables: ['equipment', 'services'], en: 'Equipment', pl: 'Sprzęt', den: 'Skis, boots and service history', dpl: 'Narty, buty i historia serwisu' },
  { key: 'goals', tables: ['goals', 'fisList'], en: 'Goals and FIS points', pl: 'Cele i punkty FIS', den: 'Your goals and FIS points history', dpl: 'Twoje cele i historia punktów FIS' },
] as const;
export type ShareGroup = (typeof SHARE_GROUPS)[number]['key'];

export function tablesFor(groups: ShareGroup[], canComment: boolean): string[] {
  const set = new Set<string>(['coachNotes']); // coaches always see what coaches wrote
  for (const g of SHARE_GROUPS) if (groups.includes(g.key)) g.tables.forEach((t) => set.add(t));
  if (canComment) set.add('annotations'); // needed so a coach can save comments and drawings on videos
  return [...set];
}
export const groupsOf = (tables: string[]): ShareGroup[] => SHARE_GROUPS.filter((g) => tables.includes(g.tables[0])).map((g) => g.key);

const sb = () => {
  if (!rt.sb || !rt.userId) throw new Error('Not signed in');
  return rt.sb;
};

export async function listShares(): Promise<Share[]> {
  const { data, error } = await sb().from('shares').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as Share[];
}

export async function inviteCoach(p: { email: string; tables: string[]; canComment: boolean; athleteName: string }) {
  const { error } = await sb().from('shares').insert({ coach_email: p.email.trim(), tables: p.tables, can_comment: p.canComment, athlete_name: p.athleteName || null });
  if (error) throw error;
}
export async function updateShare(id: string, p: { tables: string[]; canComment: boolean; athleteName?: string }) {
  const patch: Record<string, unknown> = { tables: p.tables, can_comment: p.canComment };
  if (p.athleteName) patch.athlete_name = p.athleteName;
  const { error } = await sb().from('shares').update(patch).eq('id', id);
  if (error) throw error;
}
/** The athlete removes a coach, a coach stops coaching, or an invited person declines. */
export async function removeShare(id: string) {
  const { error } = await sb().from('shares').delete().eq('id', id);
  if (error) throw error;
}
export async function acceptShare(id: string, name: string) {
  const { error } = await sb().rpc('accept_share', { p_id: id, p_name: name });
  if (error) throw error;
}

type Rec = Record<string, unknown> & { id: string };
/** Everything an athlete shared with me, grouped by table. Row-level security leaves out what was not shared. */
export async function loadAthleteRecords(athleteId: string, tables: string[]): Promise<Record<string, Rec[]>> {
  const out: Record<string, Rec[]> = {};
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb().from('records').select('tbl,id,data')
      .eq('user_id', athleteId).eq('deleted', false).in('tbl', tables)
      .order('tbl').order('id').range(from, from + 999);
    if (error) throw error;
    for (const r of data || []) if (r.data) (out[r.tbl] ||= []).push(r.data as Rec);
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** A coach writes a comment, rating, goal, plan or drawing into the athlete's diary. It reaches the athlete's devices with their next sync. */
export async function writeAthleteRecord(athleteId: string, tbl: 'coachNotes' | 'annotations', rec: Rec & { updatedAt: number; coachId: string }) {
  const { error } = await sb().from('records').upsert(
    { user_id: athleteId, tbl, id: rec.id, data: rec, deleted: false, updated_at: rec.updatedAt, device: deviceId() },
    { onConflict: 'user_id,tbl,id' },
  );
  if (error) throw error;
}
export async function deleteAthleteRecord(athleteId: string, tbl: 'coachNotes' | 'annotations', id: string) {
  const { error } = await sb().from('records').upsert(
    { user_id: athleteId, tbl, id, data: { id, coachId: rt.userId }, deleted: true, updated_at: Date.now(), device: deviceId() },
    { onConflict: 'user_id,tbl,id' },
  );
  if (error) throw error;
}

/** Plain-words version of a database error. */
export function shareError(e: unknown, t: (en: string, pl: string) => string): string {
  const m = (e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e)).toLowerCase();
  if (m.includes('duplicate') || m.includes('shares_athlete_email')) return t('You already invited this email address.', 'Ten adres e-mail jest już zaproszony.');
  if (m.includes('confirm your email')) return t('Confirm your email address first: open the link we sent you.', 'Najpierw potwierdź adres e-mail: otwórz link, który wysłaliśmy.');
  if (m.includes('no invitation')) return t('This invitation was sent to a different email address.', 'To zaproszenie wysłano na inny adres e-mail.');
  if (m.includes('row-level security') || m.includes('permission')) return t('You are not allowed to do this. The athlete may have changed what you can see.', 'Nie masz do tego uprawnień. Zawodnik mógł zmienić, co możesz widzieć.');
  if (m.includes('failed to fetch') || m.includes('network')) return t('No connection to the cloud. Check your internet.', 'Brak połączenia z chmurą. Sprawdź internet.');
  if (m.includes('check constraint')) return t('Check the email address.', 'Sprawdź adres e-mail.');
  return t('Something went wrong: ', 'Coś poszło nie tak: ') + m;
}
