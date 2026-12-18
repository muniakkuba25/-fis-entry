'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { useProfile } from '@/lib/hooks';
import { disciplineShare, inSeason, seasonsIn, totals, useData } from '@/lib/stats';
import { coachNotes, countValues, allMistakes, equipmentUse, placeDays, raceBests } from '@/lib/analysis';
import { goalProgress } from '@/lib/goals';
import { COMP_CAT, discName, label, mistakeName, RUN_STATUS, SESSION_TYPE, SNOW } from '@/lib/labels';
import { countryName, flag, fmtDate, fmtHours, fmtTime, seasonOf, today } from '@/lib/util';
import { Logo } from './shell';

/** A clean, printable season summary. "Print" → "Save as PDF" turns it into a PDF on any device. */
export function ReportView() {
  const { t, lang, locale } = usePrefs();
  const data = useData();
  const profile = useProfile();
  const [season, setSeason] = useState(seasonOf(today()));
  const v = useMemo(() => {
    if (!data) return null;
    const ss = data.sessions.filter(inSeason(season));
    return {
      ss, tot: totals(data, ss), share: disciplineShare(ss), races: ss.filter((s) => s.kind === 'competition'), bests: raceBests(ss), places: placeDays(data, ss).slice(0, 8),
      mistakes: countValues(ss.map((s) => allMistakes(data, s))).slice(0, 6), notes: coachNotes(data, ss).slice(0, 5), equipment: equipmentUse(data, ss).slice(0, 6),
      goals: data.goals.map((g) => ({ g, p: goalProgress(g, data) })),
    };
  }, [data, season]);
  if (!data || !v) return null;
  const { tot } = v;
  const th = 'border-b border-line px-1.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-text-3';
  const td = 'border-b border-line px-1.5 py-1.5 align-top';

  return (
    <div className="light-scope min-h-dvh">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line bg-white/90 px-4 py-2.5 backdrop-blur print:hidden">
        <Link href="/settings/" className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[14px] font-medium hover:bg-card-2"><ArrowLeft className="h-4 w-4" />{t('Back', 'Wróć')}</Link>
        <select className="h-9 rounded-full border border-line bg-white px-3 text-[14px]" value={season} onChange={(e) => setSeason(e.target.value)} aria-label={t('Season', 'Sezon')}>
          {seasonsIn(data).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button type="button" onClick={() => window.print()} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0a6fc0] px-4 text-[14px] font-semibold text-white"><Printer className="h-4 w-4" />{t('Print or save as PDF', 'Drukuj lub zapisz jako PDF')}</button>
      </div>
      <article className="mx-auto max-w-[820px] px-6 py-8 text-[13px] leading-relaxed">
        <header className="report-section flex items-center justify-between gap-4 border-b-2 border-[#111] pb-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-3">RaceDiary · {t('Season report', 'Raport sezonu')}</div>
            <h1 className="text-[26px] font-bold leading-tight">{profile?.name || t('Athlete', 'Zawodnik')}</h1>
            <div className="text-text-2">{t('Season', 'Sezon')} {season}{profile?.cc ? ` · ${flag(profile.cc)} ${countryName(profile.cc, locale)}` : ''}{profile?.club ? ` · ${profile.club}` : ''}{profile?.fisCode ? ` · FIS ${profile.fisCode}` : ''}</div>
          </div>
          <Logo size={40} />
        </header>

        {!v.ss.length ? <p className="mt-6">{t('No sessions in this season.', 'Brak wpisów w tym sezonie.')}</p> : <>
          <section className="report-section mt-5 grid grid-cols-4 gap-2">
            {[
              [t('Days on snow', 'Dni na śniegu'), tot.daysOnSnow], [t('Training sessions', 'Treningi'), tot.trainingSessions], [t('Races', 'Starty'), tot.races], [t('Runs', 'Przejazdy'), tot.runs],
              [t('Gates', 'Bramki'), tot.gates.toLocaleString(locale)], [t('Training time', 'Czas treningu'), tot.minutes ? fmtHours(tot.minutes) : '–'], [t('Resorts', 'Ośrodki'), tot.resorts], [t('Average rating', 'Średnia ocena'), tot.avgRating != null ? `${tot.avgRating.toFixed(1)} (n=${tot.ratedSessions})` : '–'],
            ].map(([k, val]) => <div key={String(k)} className="rounded-lg border border-line p-2"><div className="text-[10.5px] uppercase tracking-wide text-text-3">{k}</div><div className="text-[17px] font-bold">{val}</div></div>)}
          </section>

          {v.share.length ? (
            <section className="report-section mt-5">
              <h2 className="mb-1 text-[15px] font-bold">{t('Disciplines', 'Konkurencje')}</h2>
              <p>{v.share.map((x) => `${discName(lang, x.d)} ${Math.round(x.pct)}% (${x.n})`).join(' · ')}</p>
            </section>
          ) : null}

          {v.races.length ? (
            <section className="report-section mt-5">
              <h2 className="mb-1 text-[15px] font-bold">{t('Competitions', 'Zawody')}</h2>
              <table className="w-full border-collapse">
                <thead><tr><th className={th}>{t('Date', 'Data')}</th><th className={th}>{t('Race', 'Zawody')}</th><th className={th}>{t('Disc.', 'Konk.')}</th><th className={th}>{t('Result', 'Wynik')}</th><th className={th}>{t('Time', 'Czas')}</th><th className={th}>{t('FIS pts', 'Pkt FIS')}</th></tr></thead>
                <tbody>{v.races.map((s) => (
                  <tr key={s.id}>
                    <td className={td}>{fmtDate(s.date, locale, { day: 'numeric', month: 'short' })}</td>
                    <td className={td}>{s.comp?.name || s.place?.name}<div className="text-[11px] text-text-3">{s.comp ? label(lang, COMP_CAT[s.comp.category]) : ''}{s.place?.name && s.comp?.name ? ` · ${s.place.name}` : ''}</div></td>
                    <td className={td}>{s.discipline}</td>
                    <td className={td}>{s.comp?.status && s.comp.status !== 'finished' ? label(lang, RUN_STATUS[s.comp.status]) : s.comp?.finalPos != null ? `${s.comp.finalPos}.${s.comp.competitors ? ` / ${s.comp.competitors}` : ''}` : '–'}</td>
                    <td className={td}>{fmtTime(s.comp?.total) || '–'}</td>
                    <td className={td}>{s.comp?.fisPoints != null ? s.comp.fisPoints.toFixed(2) : '–'}</td>
                  </tr>
                ))}</tbody>
              </table>
              {v.bests.some((b) => b.bestFis) ? <p className="mt-1.5 text-text-2">{t('Best FIS points', 'Najlepsze punkty FIS')}: {v.bests.filter((b) => b.bestFis).map((b) => `${b.discipline} ${b.bestFis!.v.toFixed(2)}`).join(' · ')}</p> : null}
            </section>
          ) : null}

          <section className="report-section mt-5">
            <h2 className="mb-1 text-[15px] font-bold">{t('Training log', 'Dziennik treningów')}</h2>
            <table className="w-full border-collapse">
              <thead><tr><th className={th}>{t('Date', 'Data')}</th><th className={th}>{t('Place', 'Miejsce')}</th><th className={th}>{t('Type', 'Rodzaj')}</th><th className={th}>{t('Runs', 'Przejazdy')}</th><th className={th}>{t('Snow', 'Śnieg')}</th><th className={th}>{t('Rating', 'Ocena')}</th></tr></thead>
              <tbody>{v.ss.filter((s) => s.kind === 'training').map((s) => (
                <tr key={s.id}>
                  <td className={td}>{fmtDate(s.date, locale, { day: 'numeric', month: 'short' })}</td>
                  <td className={td}>{s.place?.name || '–'}</td>
                  <td className={td}>{s.discipline} · {label(lang, SESSION_TYPE[s.sessionType])}</td>
                  <td className={td}>{data.runsBySession.get(s.id)?.length || 0}</td>
                  <td className={td}>{[...new Set([...s.snow.start, ...s.snow.end])].map((k) => label(lang, SNOW[k].name)).join(', ') || '–'}</td>
                  <td className={td}>{s.rating ?? '–'}</td>
                </tr>
              ))}</tbody>
            </table>
          </section>

          <section className="report-section mt-5 grid grid-cols-2 gap-5">
            <div>
              <h2 className="mb-1 text-[15px] font-bold">{t('Most common mistakes', 'Najczęstsze błędy')}</h2>
              {v.mistakes.length ? <ol className="list-decimal pl-5">{v.mistakes.map((m) => <li key={m.k}>{mistakeName(lang, m.k)} ({m.n})</li>)}</ol> : <p className="text-text-3">–</p>}
            </div>
            <div>
              <h2 className="mb-1 text-[15px] font-bold">{t('Resorts', 'Ośrodki')}</h2>
              {v.places.length ? <ul>{v.places.map((p) => <li key={p.key}>{flag(p.cc || p.place?.cc)} {p.name}: {p.n} {t('days', 'dni')}</li>)}</ul> : <p className="text-text-3">–</p>}
            </div>
          </section>

          {v.notes.length ? (
            <section className="report-section mt-5">
              <h2 className="mb-1 text-[15px] font-bold">{t('Coach feedback', 'Uwagi trenera')}</h2>
              <ul className="space-y-1">{v.notes.map((n, i) => <li key={i}><span className="text-text-3">{fmtDate(n.date, locale, { day: 'numeric', month: 'short' })}:</span> “{n.text}”</li>)}</ul>
            </section>
          ) : null}

          {v.goals.length ? (
            <section className="report-section mt-5">
              <h2 className="mb-1 text-[15px] font-bold">{t('Goals', 'Cele')}</h2>
              <ul>{v.goals.map(({ g, p }) => <li key={g.id}>{g.done ? '✓' : '○'} {g.title}{p.current != null ? ` — ${p.current}${p.target != null ? ` / ${p.target}` : ''}` : ''}</li>)}</ul>
            </section>
          ) : null}

          {v.equipment.length ? (
            <section className="report-section mt-5">
              <h2 className="mb-1 text-[15px] font-bold">{t('Equipment used', 'Używany sprzęt')}</h2>
              <p>{v.equipment.map((x) => `${`${x.e.brand} ${x.e.model}`.trim()} (${x.n})`).join(' · ')}</p>
            </section>
          ) : null}
        </>}
        <footer className="mt-8 border-t border-line pt-2 text-[11px] text-text-3">{t('Generated', 'Wygenerowano')} {new Date().toLocaleString(locale)} · RaceDiary</footer>
      </article>
    </div>
  );
}
