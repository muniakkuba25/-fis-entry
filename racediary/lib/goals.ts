'use client';
import type { Goal } from './types';
import { addDays, avg, today, seasonOf, seasonRange } from './util';
import { completion, onSnow, runGates, type Data } from './stats';

export interface GoalProgress { current?: number; target?: number; pct?: number; lowerIsBetter?: boolean; unit?: string; measurable: boolean }

/** Window a goal counts in: from its start (or creation / period start) to its deadline (or today). */
export function goalWindow(g: Goal): [string, string] {
  const created = new Date(g.createdAt);
  const c = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`;
  let from = g.start || c;
  if (!g.start) {
    if (g.period === 'season' || g.period === 'fis' || g.period === 'competition') from = seasonRange(seasonOf(c))[0];
    if (g.period === 'weekly') from = addDays(c, -((new Date(c).getDay() + 6) % 7));
    if (g.period === 'monthly') from = c.slice(0, 8) + '01';
  }
  return [from, g.deadline || today()];
}

export function goalProgress(g: Goal, d: Data): GoalProgress {
  const [from, to] = goalWindow(g);
  const ss = d.sessions.filter((s) => s.date >= from && s.date <= to && (!g.discipline || s.discipline === g.discipline));
  const runs = ss.flatMap((s) => (d.runsBySession.get(s.id) || []).map((r) => ({ r, s })));
  const target = g.target;
  const out = (current: number | undefined, opts: Partial<GoalProgress> = {}): GoalProgress => {
    let pct: number | undefined;
    if (current != null && target != null && target > 0) pct = opts.lowerIsBetter ? Math.min(100, current <= target ? 100 : (target / current) * 100) : Math.min(100, (current / target) * 100);
    if (g.done) pct = 100;
    return { current, target, pct, measurable: true, ...opts };
  };
  switch (g.metric) {
    case 'daysOnSnow': return out(new Set(ss.filter(onSnow).map((s) => s.date)).size, { unit: 'days' });
    case 'sessions': return out(ss.filter((s) => s.kind === 'training').length, { unit: 'sessions' });
    case 'runs': return out(runs.length, { unit: 'runs' });
    case 'gates': return out(runs.filter(({ r }) => r.status === 'finished').reduce((a, { r, s }) => a + (runGates(r, s) || 0), 0), { unit: 'gates' });
    case 'videos': return out(ss.reduce((a, s) => a + (d.videosBySession.get(s.id)?.length || 0), 0), { unit: 'videos' });
    case 'races': return out(ss.filter((s) => s.kind === 'competition').length, { unit: 'races' });
    case 'dnfPct': {
      const c = completion(runs.map((x) => x.r));
      return out(c == null ? undefined : Math.round((100 - c) * 10) / 10, { lowerIsBetter: true, unit: '%' });
    }
    case 'fisPoints': {
      const comps = d.sessions.filter((s) => s.kind === 'competition' && s.comp?.fisPoints != null && s.comp.status === 'finished' && (!g.discipline || s.discipline === g.discipline) && s.date >= from && s.date <= to);
      const list = d.fisList.filter((p) => (!g.discipline || p.discipline === g.discipline)).sort((a, b) => b.date.localeCompare(a.date));
      const latestList = list[0]?.points;
      const best = comps.length ? Math.min(...comps.map((s) => s.comp!.fisPoints!)) : undefined;
      return out(latestList ?? best, { lowerIsBetter: true, unit: 'pts' });
    }
    case 'tech': {
      if (!g.techKey) return { measurable: false, target };
      const vals = ss.map((s) => s.tech[g.techKey!]).filter((x): x is number => x != null);
      const recent = vals.slice(-5);
      return out(recent.length ? Math.round((avg(recent) || 0) * 10) / 10 : undefined, { unit: '/10' });
    }
    default:
      return out(g.manual, { measurable: g.target != null });
  }
}
