import type { CompCategory, Discipline } from './types';

/**
 * FIS alpine points (rules for the 2026/27 season).
 *   Race points = F × (athlete time / winner time) − F, rounded to 0.01
 *   FIS points  = race points + applied race penalty (from the official result list)
 */
export const FIS_F: Partial<Record<Discipline, number>> = { SL: 730, GS: 1010, SG: 1190, DH: 1250, AC: 1360 };
/** Maximum FIS points per discipline. */
export const FIS_MAX: Partial<Record<Discipline, number>> = { SL: 165, GS: 220, SG: 270, DH: 330, AC: 270 };
/** Minimum applied penalty per category (FIS points), where the category scores FIS points. */
export const CAT_MIN: Partial<Record<CompCategory, number>> = { WC: 0, OWG: 0, WSC: 0, EC: 15, WJC: 15, NC: 20, FIS: 23, NJR: 23, ICC: 23, CIT: 40 };
/** Categories that give FIS points at all. */
export const POINTS_CATEGORIES: CompCategory[] = ['FIS', 'CIT', 'NJR', 'NC', 'EC', 'WC', 'WJC', 'WSC', 'OWG', 'ICC'];

const r2 = (x: number) => Math.round(x * 100 + 1e-9) / 100;

export function racePoints(d: Discipline, time?: number, winnerTime?: number): number | undefined {
  const F = FIS_F[d];
  if (!F || !time || !winnerTime || time <= 0 || winnerTime <= 0) return undefined;
  return r2((F * time) / winnerTime - F);
}
export function fisPoints(rp?: number, penalty?: number): number | undefined {
  if (rp == null || penalty == null) return undefined;
  return r2(rp + penalty);
}
/** Slowest time that still gives `target` FIS points with this penalty. */
export function timeForPoints(d: Discipline, winnerTime: number, target: number, penalty: number): number | undefined {
  const F = FIS_F[d];
  if (!F || target < penalty) return undefined;
  return Math.floor(winnerTime * (1 + (target - penalty) / F) * 100 + 1e-9) / 100;
}
/** Usual number of runs: two for slalom, giant slalom and combined, one for speed events. */
export const runsForFormat = (d: Discipline) => (d === 'SL' || d === 'GS' || d === 'AC' ? 2 : 1);

/** Minimum penalties by the category codes used in the FIS calendar. */
export const FIS_CAT_MIN: Record<string, number> = {
  OWG: 0, WSC: 0, WC: 0, EC: 15, ECOM: 15, NAC: 15, SAC: 15, ANC: 15, FEC: 15, WJC: 15, EQUA: 23, NC: 20,
  FIS: 23, NJR: 23, NJC: 23, JUN: 23, UNI: 23, CISM: 23, EYOF: 23, YOG: 23, CHI: 23, MAS: 23, CHL: 40, CIT: 40, ENL: 60,
};
/** FIS calendar category → diary category. */
export function mapFisCategory(c: string): CompCategory {
  const m: Record<string, CompCategory> = { FIS: 'FIS', NJR: 'NJR', NJC: 'NC', NC: 'NC', CIT: 'CIT', CITWC: 'CIT', EC: 'EC', ECOM: 'EC', WC: 'WC', WJC: 'WJC', WSC: 'WSC', OWG: 'OWG', CHI: 'ICC' };
  return m[c] || 'OTHER';
}
export function mapFisDiscipline(d: string): Discipline | undefined {
  if (['SL', 'GS', 'SG', 'DH', 'AC'].includes(d)) return d as Discipline;
  if (/^P/.test(d) || d === 'PAR') return 'PAR';
  return undefined;
}
export function minPenaltyFor(category: CompCategory, fisCat?: string): number | undefined {
  if (fisCat && FIS_CAT_MIN[fisCat] != null) return FIS_CAT_MIN[fisCat];
  return CAT_MIN[category];
}
