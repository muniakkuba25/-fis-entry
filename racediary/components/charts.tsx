'use client';
import { useMemo, useState, type ReactNode } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend,
} from 'recharts';
import { usePrefs } from '@/lib/i18n';
import { COLORS, discName, type ColorKey } from '@/lib/labels';
import type { Discipline } from '@/lib/types';
import { addDays, cn, fmtDate, parseYmd, ymd } from '@/lib/util';

/** Validated series colours (dataviz validator, both modes): training = ice blue, competitions = gold. */
export const SERIES = {
  training: { dark: '#3fa0e8', light: '#0a7fd4' },
  competition: { dark: '#d28e05', light: '#b57c00' },
};
const axisStyle = { fontSize: 11, fill: 'var(--text-3)' };

export function ChartTip({ active, payload, label: l, fmt }: { active?: boolean; payload?: { name?: string; value?: number | string; color?: string; payload?: Record<string, unknown> }[]; label?: ReactNode; fmt?: (v: number | string, name?: string) => ReactNode }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line bg-card px-3 py-2 text-[12.5px] shadow-xl">
      {l != null && l !== '' ? <div className="mb-1 font-semibold">{l}</div> : null}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span className="text-text-2">{p.name}</span>
          <span className="num ml-auto pl-3 font-semibold">{fmt ? fmt(p.value ?? '', p.name) : p.value}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------- discipline donut ---------- */
export function DisciplineDonut({ data, unit }: { data: { d: Discipline; n: number; pct: number }[]; unit: string }) {
  const { lang, theme } = usePrefs();
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((a, x) => a + x.n, 0);
  if (!total) return null;
  const rows = data.map((x) => ({ ...x, name: discName(lang, x.d), color: COLORS[x.d as ColorKey][theme] }));
  const h = hover != null ? rows[hover] : null;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative h-44 w-44 shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={rows} dataKey="n" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={rows.length > 1 ? 2 : 0} stroke="var(--card)" strokeWidth={2} cornerRadius={4}
              onMouseEnter={(_, i) => setHover(i)} onMouseLeave={() => setHover(null)} isAnimationActive>
              {rows.map((r, i) => <Cell key={r.d} fill={r.color} opacity={hover == null || hover === i ? 1 : 0.45} />)}
            </Pie>
            <Tooltip content={<ChartTip fmt={(v) => `${v} ${unit}`} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <div className="num text-[26px] font-bold leading-none">{h ? `${Math.round(h.pct)}%` : total}</div>
          <div className="mt-1 max-w-[90px] text-[11px] leading-tight text-text-3">{h ? h.name : unit}</div>
        </div>
      </div>
      <ul className="w-full space-y-1.5">
        {rows.map((r, i) => (
          <li key={r.d} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className={cn('flex items-center gap-2 rounded-lg px-2 py-1 text-[13.5px]', hover === i ? 'bg-card-2' : '')}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color }} />
            <span className="flex-1 truncate">{r.name}</span>
            <span className="num text-text-2">{r.n}</span>
            <span className="num w-11 text-right font-semibold">{Math.round(r.pct)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- monthly activity (stacked: training days + race days) ---------- */
export function MonthlyBars({ data, height = 200 }: { data: { month: string; training: number; races: number }[]; height?: number }) {
  const { t, locale, theme } = usePrefs();
  const rows = data.map((d) => ({ ...d, label: parseYmd(d.month + '-01').toLocaleDateString(locale, { month: 'short' }) }));
  const tr = t('Training days', 'Dni treningowe'), rc = t('Race days', 'Dni startowe');
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 8, right: 4, left: -24, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tick={axisStyle} axisLine={false} tickLine={false} interval={0} />
          <YAxis tick={axisStyle} axisLine={false} tickLine={false} allowDecimals={false} width={44} />
          <Tooltip cursor={{ fill: 'var(--card-2)' }} content={<ChartTip />} />
          <Legend verticalAlign="top" align="right" iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: 'var(--text-2)', paddingBottom: 4 }} />
          <Bar dataKey="training" name={tr} stackId="a" fill={SERIES.training[theme]} radius={[0, 0, 0, 0]} stroke="var(--card)" strokeWidth={1} />
          <Bar dataKey="races" name={rc} stackId="a" fill={SERIES.competition[theme]} radius={[4, 4, 0, 0]} stroke="var(--card)" strokeWidth={1} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------- single-series line over dates ---------- */
export function TrendLine({ data, name, domain, height = 200, color, fmt }: { data: { date: string; v: number }[]; name: string; domain?: [number, number]; height?: number; color?: string; fmt?: (v: number) => string }) {
  const { locale } = usePrefs();
  const rows = data.map((d) => ({ ...d, label: fmtDate(d.date, locale, { day: 'numeric', month: 'short' }) }));
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <LineChart data={rows} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tick={axisStyle} axisLine={false} tickLine={false} minTickGap={18} />
          <YAxis domain={domain || ['auto', 'auto']} tick={axisStyle} axisLine={false} tickLine={false} width={44} tickFormatter={fmt ? (v: number) => fmt(v) : undefined} />
          <Tooltip cursor={{ stroke: 'var(--line-strong)' }} content={<ChartTip fmt={(v) => (fmt && typeof v === 'number' ? fmt(v) : typeof v === 'number' ? v.toFixed(1) : v)} />} />
          <Line type="monotone" dataKey="v" name={name} stroke={color || 'var(--accent)'} strokeWidth={2} dot={rows.length < 40 ? { r: 3.5, strokeWidth: 2, stroke: 'var(--card)', fill: color || 'var(--accent)' } : false} activeDot={{ r: 5 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------- multi-line by series (e.g. FIS points per discipline) ---------- */
export function MultiLine({ series, height = 240, reversed, fmt }: { series: { key: string; name: string; color: string; points: { date: string; v: number }[] }[]; height?: number; reversed?: boolean; fmt?: (v: number) => string }) {
  const { locale } = usePrefs();
  const rows = useMemo(() => {
    const dates = [...new Set(series.flatMap((s) => s.points.map((p) => p.date)))].sort();
    return dates.map((d) => { const r: Record<string, number | string> = { date: d, label: fmtDate(d, locale, { day: 'numeric', month: 'short', year: '2-digit' }) }; for (const s of series) { const p = s.points.find((x) => x.date === d); if (p) r[s.key] = p.v; } return r; });
  }, [series, locale]);
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <LineChart data={rows} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tick={axisStyle} axisLine={false} tickLine={false} minTickGap={18} />
          <YAxis reversed={reversed} domain={['auto', 'auto']} tick={axisStyle} axisLine={false} tickLine={false} width={50} />
          <Tooltip cursor={{ stroke: 'var(--line-strong)' }} content={<ChartTip fmt={(v) => (fmt && typeof v === 'number' ? fmt(v) : v)} />} />
          {series.length > 1 ? <Legend verticalAlign="top" align="right" iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: 'var(--text-2)', paddingBottom: 4 }} /> : null}
          {series.map((s) => <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} connectNulls dot={{ r: 3.5, strokeWidth: 2, stroke: 'var(--card)', fill: s.color }} activeDot={{ r: 5 }} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------- technique radar (one or two periods) ---------- */
export function TechRadar({ data, aName, bName, height = 300 }: { data: { key: string; label: string; a?: number; b?: number }[]; aName: string; bName?: string; height?: number }) {
  const { theme } = usePrefs();
  const ca = SERIES.training[theme], cb = SERIES.competition[theme];
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <RadarChart data={data} outerRadius="72%">
          <PolarGrid stroke="var(--chart-grid)" />
          <PolarAngleAxis dataKey="label" tick={{ fontSize: 10.5, fill: 'var(--text-2)' }} />
          <PolarRadiusAxis domain={[0, 10]} tickCount={6} tick={{ fontSize: 9, fill: 'var(--text-3)' }} axisLine={false} angle={90} />
          <Tooltip content={<ChartTip fmt={(v) => (typeof v === 'number' ? v.toFixed(1) : v)} />} />
          {bName ? <Radar name={bName} dataKey="b" stroke={cb} fill={cb} fillOpacity={0.12} strokeWidth={2} /> : null}
          <Radar name={aName} dataKey="a" stroke={ca} fill={ca} fillOpacity={0.22} strokeWidth={2} />
          {bName ? <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: 'var(--text-2)' }} /> : null}
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------- simple vertical bars for one series ---------- */
export function SimpleBars({ data, name, height = 200, color, fmt }: { data: { label: string; v: number; title?: string }[]; name: string; height?: number; color?: string; fmt?: (v: number) => string }) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 4, left: -24, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tick={axisStyle} axisLine={false} tickLine={false} interval={0} />
          <YAxis tick={axisStyle} axisLine={false} tickLine={false} width={44} tickFormatter={fmt ? (v: number) => fmt(v) : undefined} />
          <Tooltip cursor={{ fill: 'var(--card-2)' }} content={<ChartTip fmt={(v) => (fmt && typeof v === 'number' ? fmt(v) : v)} />} labelFormatter={(_, p) => (p?.[0]?.payload?.title as string) || (p?.[0]?.payload?.label as string)} />
          <Bar dataKey="v" name={name} fill={color || 'var(--accent)'} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------- horizontal bar list (HTML, labels always visible) ---------- */
export function BarList({ rows, fmt, color, empty }: { rows: { label: ReactNode; v: number; sub?: ReactNode; color?: string; href?: string }[]; fmt?: (v: number) => ReactNode; color?: string; empty?: ReactNode }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  if (!rows.length) return <p className="text-sm text-text-3">{empty}</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r, i) => (
        <li key={i} className="text-[13.5px]">
          <div className="mb-0.5 flex items-baseline justify-between gap-2"><span className="min-w-0 truncate">{r.label}</span><span className="num shrink-0 font-semibold">{fmt ? fmt(r.v) : r.v}{r.sub ? <span className="ml-1 font-normal text-text-3">{r.sub}</span> : null}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-card-3"><div className="h-full rounded-full transition-all" style={{ width: `${(r.v / max) * 100}%`, background: r.color || color || 'var(--accent)' }} /></div>
        </li>
      ))}
    </ul>
  );
}

/* ---------- GitHub-style activity heatmap (one hue, more = brighter) ---------- */
export function Heatmap({ from, to, counts, unit }: { from: string; to: string; counts: Map<string, number>; unit: [string, string] }) {
  const { t, locale } = usePrefs();
  const start = (() => { const d = parseYmd(from); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return ymd(d); })();
  const weeks: string[][] = [];
  for (let d = start; d <= to; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  const max = Math.max(1, ...counts.values());
  const level = (n: number) => (n <= 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)));
  const alpha = [0, 0.28, 0.5, 0.75, 1];
  const cell = 12, gap = 3;
  const months: { x: number; label: string }[] = [];
  weeks.forEach((w, i) => { const first = w.find((d) => d.endsWith('-01')); if (first) months.push({ x: i * (cell + gap), label: parseYmd(first).toLocaleDateString(locale, { month: 'short' }) }); });
  const width = weeks.length * (cell + gap);
  const todayCol = weeks.findIndex((w) => w.includes(ymd(new Date())));
  return (
    <div>
      <div className="no-scrollbar overflow-x-auto" ref={(el) => { if (el && todayCol > 0 && !el.dataset.scrolled) { el.dataset.scrolled = '1'; el.scrollLeft = Math.max(0, todayCol * (cell + gap) - el.clientWidth + 6 * (cell + gap)); } }}>
        <svg width={width} height={7 * (cell + gap) + 16} role="img" aria-label={t('Activity heatmap', 'Mapa aktywności')}>
          {months.map((m) => <text key={m.x} x={m.x} y={10} fontSize={10} fill="var(--text-3)">{m.label}</text>)}
          {weeks.map((w, i) => w.map((d, j) => {
            if (d < from || d > to) return null;
            const n = counts.get(d) || 0;
            const lv = level(n);
            return (
              <rect key={d} x={i * (cell + gap)} y={16 + j * (cell + gap)} width={cell} height={cell} rx={3}
                fill={lv ? 'var(--accent)' : 'var(--card-3)'} fillOpacity={lv ? alpha[lv] : 1}>
                <title>{`${fmtDate(d, locale, { weekday: 'short', day: 'numeric', month: 'short' })}: ${n} ${n === 1 ? unit[0] : unit[1]}`}</title>
              </rect>
            );
          }))}
        </svg>
      </div>
      <div className="mt-1.5 flex items-center justify-end gap-1 text-[11px] text-text-3">
        {t('Less', 'Mniej')}
        {alpha.map((a, i) => <span key={i} className="h-2.5 w-2.5 rounded-[3px]" style={{ background: i ? 'var(--accent)' : 'var(--card-3)', opacity: i ? a : 1 }} />)}
        {t('More', 'Więcej')}
      </div>
    </div>
  );
}
