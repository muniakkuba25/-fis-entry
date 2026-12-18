'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { byKind, seasonsIn, inSeason, useData, useKindFilter } from '@/lib/stats';
import { DISC, label } from '@/lib/labels';
import { DISCIPLINES } from '@/lib/types';
import { normalize, parseYmd, seasonOf, today } from '@/lib/util';
import { Empty, Input, PageHeader, Select, Spinner } from '@/components/ui';
import { KindFilterBar, SessionRow } from '@/components/session-bits';

function Diary() {
  const { t, lang, locale } = usePrefs();
  const sp = useSearchParams();
  const data = useData();
  const [kind, setKind] = useKindFilter();
  const [q, setQ] = useState('');
  const [season, setSeason] = useState(seasonOf(today()));
  const [disc, setDisc] = useState('');
  useEffect(() => { const k = sp.get('kind'); if (k === 'training' || k === 'competition') setKind(k); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const list = useMemo(() => {
    if (!data) return [];
    const n = normalize(q.trim());
    return data.sessions.filter(byKind(kind)).filter(season === 'all' ? () => true : inSeason(season)).filter((s) => !disc || s.discipline === disc)
      .filter((s) => !n || normalize([s.place?.name, s.slope, s.coach, s.group, s.objective, s.comp?.name, s.coachFeedback, s.journal.coachSaid, s.journal.wentWell, s.goalsNext].filter(Boolean).join(' ')).includes(n))
      .reverse();
  }, [data, kind, season, disc, q]);
  const months = useMemo(() => {
    const m = new Map<string, typeof list>();
    for (const s of list) { const k = s.date.slice(0, 7); const l = m.get(k); if (l) l.push(s); else m.set(k, [s]); }
    return [...m.entries()];
  }, [list]);
  if (!data) return <div className="flex justify-center py-20"><Spinner /></div>;
  return (
    <div>
      <PageHeader title={t('Training diary', 'Dziennik treningów')} subtitle={t(`${list.length} entries`, `Wpisy: ${list.length}`)} actions={<KindFilterBar />} />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3" /><Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search place, coach, notes…', 'Szukaj: miejsce, trener, notatki…')} /></div>
        <Select value={season} onChange={(e) => setSeason(e.target.value)} aria-label={t('Season', 'Sezon')}><option value="all">{t('All seasons', 'Wszystkie sezony')}</option>{seasonsIn(data).map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <Select value={disc} onChange={(e) => setDisc(e.target.value)} aria-label={t('Discipline', 'Konkurencja')}><option value="">{t('All disciplines', 'Wszystkie konkurencje')}</option>{DISCIPLINES.map((d) => <option key={d} value={d}>{label(lang, DISC[d].name)}</option>)}</Select>
      </div>
      {!list.length ? <Empty title={t('Nothing found', 'Nic nie znaleziono')} text={t('Change the filters or add a session with the + button.', 'Zmień filtry albo dodaj wpis przyciskiem +.')} /> : (
        <div className="space-y-5">
          {months.map(([m, ss]) => (
            <section key={m}>
              <h2 className="mb-1 px-2 text-[13px] font-semibold uppercase tracking-wide text-text-3">{parseYmd(m + '-01').toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</h2>
              <div className="card divide-y divide-line p-1">{ss.map((s) => <SessionRow key={s.id} s={s} runs={data.runsBySession.get(s.id) || []} className="rounded-xl" />)}</div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
export default function DiaryPage() { return <Suspense fallback={null}><Diary /></Suspense>; }
