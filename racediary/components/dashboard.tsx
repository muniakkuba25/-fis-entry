'use client';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import {
  Bell, CalendarDays, Clapperboard, Clock, Flag, Flame, Globe, Layers, MapPin, MessageSquareQuote, MountainSnow, Plus, Sparkles, Star, Target, Timer, Trophy, Upload,
} from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { useProfile } from '@/lib/hooks';
import { COMP_CAT, label, mistakeName } from '@/lib/labels';
import {
  byKind, dayCounts, disciplineShare, inSeason, monthlyActivity, seasonsIn, techSeries, totals, useData, useKindFilter, type Data,
} from '@/lib/stats';
import { goalProgress } from '@/lib/goals';
import { loadDemo } from '@/lib/demo';
import { cn, flag, fmtDate, fmtHours, seasonOf, seasonRange, today } from '@/lib/util';
import { Badge, Button, Card, CardTitle, Progress, Select, Spinner, Stat } from './ui';
import { Avatar } from './shell';
import { KindFilterBar, SessionRow, sessionTitle } from './session-bits';
import { DisciplineDonut, Heatmap, MonthlyBars, TrendLine } from './charts';
import { ImportWizard } from './import';
import { CoachUpdates } from './coach-notes';
import { toast } from 'sonner';

export function Dashboard() {
  const { t, lang, locale } = usePrefs();
  const profile = useProfile();
  const data = useData();
  const [kind] = useKindFilter();
  const [season, setSeason] = useState(seasonOf(today()));
  const [importOpen, setImportOpen] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const view = useMemo(() => {
    if (!data) return null;
    const all = data.sessions.filter(byKind(kind));
    const ss = all.filter(inSeason(season));
    return { all, ss, tot: totals(data, ss), share: disciplineShare(ss), monthly: monthlyActivity(ss, season), tech: techSeries(ss), heat: dayCounts(data, ss) };
  }, [data, kind, season]);

  if (!data || !view || profile === undefined) return <div className="flex justify-center py-20"><Spinner /></div>;
  const hour = new Date().getHours();
  const hello = hour < 12 ? t('Good morning', 'Dzień dobry') : hour < 18 ? t('Good afternoon', 'Dzień dobry') : t('Good evening', 'Dobry wieczór');
  const first = (profile?.name || '').split(/\s+/)[0];
  const { tot } = view;
  const [sFrom, sTo] = seasonRange(season);
  const empty = !data.sessions.length;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Link href="/profile/" aria-label={t('My profile', 'Mój profil')}><Avatar size={56} className="ring-2 ring-accent/40" /></Link>
          <div>
            <div className="text-[13px] font-medium text-text-3">{hello}</div>
            <h1 className="h-display text-[28px] leading-tight sm:text-[34px]">{first || t('Athlete', 'Zawodnik')}</h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] text-text-2">
              {profile?.cc ? <span>{flag(profile.cc)}</span> : null}
              <span>{profile?.sport || t('Alpine ski racing', 'Narciarstwo alpejskie')}</span>
              <Badge tone="blue">{t('Season', 'Sezon')} {season}</Badge>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select className="h-9 w-auto text-sm" value={season} onChange={(e) => setSeason(e.target.value)} aria-label={t('Season', 'Sezon')}>{seasonsIn(data).map((s) => <option key={s} value={s}>{s}</option>)}</Select>
          <KindFilterBar />
        </div>
      </header>

      {empty ? (
        <Card className="relative overflow-hidden border-accent/30 bg-gradient-to-br from-[#0d2436] via-card to-card p-6 sm:p-8">
          <div className="max-w-xl">
            <h2 className="h-display text-[26px]">{t('Your season starts here', 'Tu zaczyna się Twój sezon')}</h2>
            <p className="mt-2 text-text-2">{t('Record your first training or race, or import the videos you filmed today. Everything on this page is calculated from what you enter.', 'Zapisz pierwszy trening lub start albo zaimportuj dzisiejsze filmy. Wszystko na tej stronie liczy się z Twoich wpisów.')}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/add/?kind=training" className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-5 font-semibold text-accent-ink"><Plus className="h-4 w-4" />{t('Add training', 'Dodaj trening')}</Link>
              <Link href="/add/?kind=competition" className="inline-flex h-11 items-center gap-2 rounded-full bg-gold px-5 font-semibold text-black"><Trophy className="h-4 w-4" />{t('Add a race', 'Dodaj zawody')}</Link>
              <Button size="lg" onClick={() => setImportOpen(true)}><Upload className="h-4 w-4" />{t('Import videos', 'Import filmów')}</Button>
              <Button size="lg" variant="ghost" loading={demoBusy} onClick={async () => { setDemoBusy(true); const n = await loadDemo(lang); setDemoBusy(false); toast.success(t(`Demo data loaded (${n} sessions). Remove it any time in Settings.`, `Wczytano dane demo (${n}). Usuniesz je w Ustawieniach.`)); }}>{t('Look around with demo data', 'Zobacz z danymi demo')}</Button>
            </div>
          </div>
        </Card>
      ) : null}

      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        <LinkStat href="/calendar/" label={t('Days on snow', 'Dni na śniegu')} value={tot.daysOnSnow} icon={<MountainSnow />} />
        <LinkStat href="/diary/?kind=training" label={t('Training sessions', 'Treningi')} value={tot.trainingSessions} icon={<Flag />} />
        <LinkStat href="/competitions/" label={t('Race days', 'Dni startowe')} value={tot.raceDays} icon={<Trophy />} tone="gold" />
        <LinkStat href="/stats/" label={t('Runs', 'Przejazdy')} value={tot.runs} icon={<Layers />} />
        <LinkStat href="/stats/" label={t('Gates completed', 'Ukończone bramki')} value={tot.gates.toLocaleString(locale)} icon={<Flag />} />
        <LinkStat href="/stats/" label={t('Training hours', 'Godziny treningu')} value={tot.minutes ? fmtHours(tot.minutes) : '0'} icon={<Clock />} />
        <LinkStat href="/videos/" label={t('Videos', 'Filmy')} value={tot.videos} icon={<Clapperboard />} />
        <LinkStat href="/map/" label={t('Ski resorts', 'Ośrodki')} value={tot.resorts} icon={<MapPin />} />
        <LinkStat href="/passport/" label={t('Countries', 'Kraje')} value={tot.countries} icon={<Globe />} />
        <LinkStat href="/calendar/" label={t('Current streak', 'Seria dni')} value={tot.streak} sub={t('days in a row', 'dni z rzędu')} icon={<Flame />} tone="gold" />
        <LinkStat href="/stats/" label={t('Average rating', 'Średnia ocena')} value={tot.avgRating != null ? tot.avgRating.toFixed(1) : '–'} sub={tot.ratedSessions ? `n = ${tot.ratedSessions}` : t('no ratings yet', 'brak ocen')} icon={<Star />} />
        <LinkStat href="/stats/" label={t('Sessions this season', 'Wpisy w sezonie')} value={tot.sessions} icon={<CalendarDays />} />
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardTitle icon={<Clapperboard />} title={t('Latest sessions', 'Ostatnie treningi')} action={<Link href="/diary/" className="text-sm font-semibold text-accent">{t('All', 'Wszystkie')}</Link>} />
          {view.all.length ? (
            <div className="-mx-2">{[...view.all].reverse().slice(0, 5).map((s) => <SessionRow key={s.id} s={s} runs={data.runsBySession.get(s.id) || []} />)}</div>
          ) : <p className="text-sm text-text-2">{t('No sessions yet.', 'Brak treningów.')}</p>}
        </Card>
        <div className="space-y-4">
          <UpcomingRaces data={data} />
          <NextGoals data={data} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle icon={<Target />} title={t('Disciplines', 'Konkurencje')} sub={t('Share of days on snow this season', 'Udział dni na śniegu w sezonie')} />
          {view.share.length ? <DisciplineDonut data={view.share} unit={t('sessions', 'treningi')} /> : <p className="text-sm text-text-2">{t('Shows up after your first session.', 'Pojawi się po pierwszym treningu.')}</p>}
        </Card>
        <Card>
          <CardTitle icon={<CalendarDays />} title={t('Monthly activity', 'Aktywność miesięczna')} sub={t('Days with training or racing', 'Dni z treningiem lub startem')} />
          <MonthlyBars data={view.monthly} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle icon={<Sparkles />} title={t('Technical development', 'Rozwój techniki')} sub={t('Average of your technique ratings per session (1–10)', 'Średnia ocen techniki na trening (1–10)')} action={<Link href="/technique/" className="text-sm font-semibold text-accent">{t('Details', 'Szczegóły')}</Link>} />
          {view.tech.length >= 2 ? <TrendLine data={view.tech} name={t('Technique', 'Technika')} domain={[0, 10]} /> : <p className="text-sm text-text-2">{t('Rate your technique in the notes step of a few sessions to see the trend.', 'Oceń technikę w kroku notatek w kilku treningach, aby zobaczyć trend.')}{view.tech.length ? ` (n = ${view.tech.length})` : ''}</p>}
        </Card>
        <CoachFeedback data={data} />
      </div>

      <Reminders data={data} />

      <Card>
        <CardTitle icon={<Flame />} title={t('Activity', 'Aktywność')} sub={t(`Runs per day, season ${season}`, `Przejazdy dziennie, sezon ${season}`)} />
        <Heatmap from={sFrom} to={sTo} counts={new Map([...view.heat.entries()].map(([d, e]) => [d, Math.max(e.runs, e.sessions)]))} unit={[t('run', 'przejazd'), t('runs', 'przejazdy')]} />
      </Card>
      <ImportWizard open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
}

function LinkStat({ href, ...p }: { href: string; label: ReactNode; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: 'gold' | 'accent' }) {
  return <Link href={href} className="transition active:scale-[0.98]"><Stat {...p} className="h-full hover:bg-card-2" /></Link>;
}

function UpcomingRaces({ data }: { data: Data }) {
  const { t, lang, locale } = usePrefs();
  const up = data.sessions.filter((s) => s.kind === 'competition' && s.date >= today()).slice(0, 4);
  return (
    <Card>
      <CardTitle icon={<Trophy />} title={t('Upcoming races', 'Najbliższe starty')} action={<Link href="/add/?kind=competition" className="text-sm font-semibold text-gold">+ {t('Add', 'Dodaj')}</Link>} />
      {up.length ? (
        <ul className="space-y-2">
          {up.map((s) => (
            <li key={s.id}>
              <Link href={`/day/?d=${s.date}#s-${s.id}`} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-card-2">
                <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-gold-soft text-gold">
                  <span className="num text-[15px] font-bold leading-none">{Number(s.date.slice(8))}</span>
                  <span className="text-[10px] uppercase">{fmtDate(s.date, locale, { month: 'short' })}</span>
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-semibold">{sessionTitle(s, lang)}</div>
                  <div className="truncate text-[12.5px] text-text-2">{s.comp ? label(lang, COMP_CAT[s.comp.category]) : ''}{s.place ? ` · ${flag(s.place.cc)} ${s.place.name}` : ''}</div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-text-2">{t('No races planned. Add one from the FIS calendar in the + menu.', 'Brak zaplanowanych startów. Dodaj z kalendarza FIS w menu +.')}</p>}
    </Card>
  );
}

function NextGoals({ data }: { data: Data }) {
  const { t } = usePrefs();
  const lastTraining = [...data.sessions].reverse().find((s) => s.kind === 'training' && (s.goalsNext || s.journal.focusTomorrow));
  const active = data.goals.filter((g) => !g.done).slice(0, 3);
  return (
    <Card>
      <CardTitle icon={<Target />} title={t('Goals for the next session', 'Cele na następny trening')} action={<Link href="/goals/" className="text-sm font-semibold text-accent">{t('Goals', 'Cele')}</Link>} />
      {lastTraining ? <p className="whitespace-pre-wrap rounded-xl bg-accent-soft p-3 text-[14px]">{lastTraining.goalsNext || lastTraining.journal.focusTomorrow}</p> : null}
      {active.length ? (
        <ul className="mt-3 space-y-2.5">
          {active.map((g) => { const p = goalProgress(g, data); return (
            <li key={g.id} className="text-[13.5px]">
              <div className="flex justify-between gap-2"><span className="truncate">{g.title}</span><span className="num shrink-0 text-text-2">{p.current != null ? p.current : '–'}{p.target != null ? ` / ${p.target}` : ''}</span></div>
              {p.pct != null ? <Progress value={p.pct / 100} className="mt-1" /> : null}
            </li>
          ); })}
        </ul>
      ) : !lastTraining ? <p className="text-sm text-text-2">{t('Write what to focus on next in a session’s notes, or set a goal.', 'Wpisz, na czym się skupić, w notatkach treningu albo ustaw cel.')}</p> : null}
    </Card>
  );
}

function CoachFeedback({ data }: { data: Data }) {
  const { t, locale } = usePrefs();
  const items = useMemo(() => {
    const out: { date: string; text: string; href: string; where: string }[] = [];
    for (const s of data.sessions) {
      if (s.coachFeedback) out.push({ date: s.date, text: s.coachFeedback, href: `/day/?d=${s.date}#s-${s.id}`, where: s.place?.name || '' });
      if (s.journal.coachSaid) out.push({ date: s.date, text: s.journal.coachSaid, href: `/day/?d=${s.date}#s-${s.id}`, where: s.place?.name || '' });
      for (const r of data.runsBySession.get(s.id) || []) if (r.coachFeedback) out.push({ date: s.date, text: r.coachFeedback, href: `/day/?d=${s.date}#s-${s.id}`, where: `${s.place?.name || ''} · ${t('run', 'przejazd')} ${r.n}` });
    }
    // written by coaches from their own accounts
    const byId = new Map(data.sessions.map((s) => [s.id, s]));
    for (const n of data.coachNotes) {
      const s = n.sessionId ? byId.get(n.sessionId) : undefined;
      if (!s || !n.text || (n.kind !== 'comment' && n.kind !== 'rating')) continue;
      out.push({ date: s.date, text: n.text, href: `/day/?d=${s.date}#s-${s.id}`, where: `${n.coachName} · ${s.place?.name || ''}` });
    }
    return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  }, [data, t]);
  return (
    <Card>
      <CardTitle icon={<MessageSquareQuote />} title={t('Recent coach feedback', 'Ostatnie uwagi trenera')} />
      <CoachUpdates />
      {items.length ? (
        <ul className="space-y-2">
          {items.map((x, i) => (
            <li key={i}><Link href={x.href} className="block rounded-xl bg-card-2 p-3 hover:bg-card-3">
              <div className="line-clamp-3 whitespace-pre-wrap text-[14px]">“{x.text}”</div>
              <div className="mt-1 text-[12px] text-text-3">{fmtDate(x.date, locale)}{x.where ? ` · ${x.where}` : ''}</div>
            </Link></li>
          ))}
        </ul>
      ) : <p className="text-sm text-text-2">{t('Coach feedback you write in sessions and runs shows up here.', 'Tu pojawią się uwagi trenera z treningów i przejazdów.')}</p>}
    </Card>
  );
}

function Reminders({ data }: { data: Data }) {
  const { t, lang, locale } = usePrefs();
  const last = [...data.sessions].reverse().filter((s) => s.kind === 'training' && s.date <= today()).slice(0, 2);
  const notes = last.flatMap((s) => {
    const out: { s: typeof s; label: string; text: string }[] = [];
    if (s.journal.biggestMistake) out.push({ s, label: t('Biggest mistake', 'Największy błąd'), text: s.journal.biggestMistake });
    if (s.journal.improve) out.push({ s, label: t('To improve', 'Do poprawy'), text: s.journal.improve });
    if (s.mistakes.length) out.push({ s, label: t('Mistakes tagged', 'Oznaczone błędy'), text: s.mistakes.map((m) => mistakeName(lang, m)).join(', ') });
    return out;
  });
  if (!notes.length) return null;
  return (
    <Card>
      <CardTitle icon={<Bell />} title={t('Reminders from previous training', 'Przypomnienia z poprzednich treningów')} />
      <div className="grid gap-2 sm:grid-cols-2">
        {notes.map((n, i) => (
          <Link key={i} href={`/day/?d=${n.s.date}#s-${n.s.id}`} className={cn('rounded-xl border border-line p-3 hover:bg-card-2')}>
            <div className="text-[12px] text-text-3">{fmtDate(n.s.date, locale)} · {n.label}</div>
            <div className="mt-0.5 text-[14px]">{n.text}</div>
          </Link>
        ))}
      </div>
    </Card>
  );
}
void Timer;
