'use client';
import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarCheck, Target } from 'lucide-react';
import { toast } from 'sonner';
import { usePrefs } from '@/lib/i18n';
import { db, now, save } from '@/lib/db';
import type { CoachNote, Goal } from '@/lib/types';
import { GOAL_PERIOD, label } from '@/lib/labels';
import { fmtDate, today } from '@/lib/util';
import { Badge, Button, Card, CardTitle } from './ui';

/** Comments, ratings, goals and plans that coaches wrote from their own accounts (they arrive with cloud sync). */
export const useCoachNotes = () => useLiveQuery(() => db.coachNotes.toArray(), [], [] as CoachNote[]);

/** Coach comments on one session, shown under that session in the day page. */
export function CoachComments({ sessionId }: { sessionId: string }) {
  const { t } = usePrefs();
  const notes = useLiveQuery(() => db.coachNotes.where('sessionId').equals(sessionId).toArray(), [sessionId], [] as CoachNote[]);
  const comments = notes.filter((n) => n.kind === 'comment' && n.text).sort((a, b) => a.createdAt - b.createdAt);
  if (!comments.length) return null;
  return (
    <div className="space-y-2">
      {comments.map((n) => (
        <div key={n.id} className="rounded-2xl border border-gold/30 bg-gold/10 p-3.5 text-[14px]">
          <div className="mb-0.5 text-[12px] font-semibold uppercase tracking-wide text-gold">{t('From your coach', 'Od trenera')} · {n.coachName}</div>
          <div className="whitespace-pre-wrap">{n.text}</div>
        </div>
      ))}
    </div>
  );
}

/** Ratings and short notes coaches gave one run. */
export function CoachRunRatings({ runId }: { runId: string }) {
  const notes = useLiveQuery(() => db.coachNotes.where('runId').equals(runId).toArray(), [runId], [] as CoachNote[]);
  const r = notes.filter((n) => n.kind === 'rating');
  if (!r.length) return null;
  return (
    <div className="mt-2 space-y-1 text-[13px]">
      {r.map((n) => (
        <div key={n.id} className="rounded-xl bg-gold/10 px-3 py-1.5">
          <b>{n.coachName}</b>{n.rating != null ? <>: <b>{n.rating}</b>/10</> : null}{n.text ? <span className="whitespace-pre-wrap"> · {n.text}</span> : null}
        </div>
      ))}
    </div>
  );
}

/** Training plans a coach set for this day. */
export function CoachPlansForDay({ date }: { date: string }) {
  const { t } = usePrefs();
  const notes = useCoachNotes();
  const plans = notes.filter((n) => n.kind === 'plan' && n.plan?.date === date);
  if (!plans.length) return null;
  return (
    <div className="mb-5 space-y-2">
      {plans.map((n) => (
        <div key={n.id} className="flex gap-3 rounded-2xl border border-gold/30 bg-gold/10 p-3.5 text-[14px]">
          <CalendarCheck className="mt-0.5 h-5 w-5 shrink-0 text-gold" />
          <div><div className="text-[12px] font-semibold uppercase tracking-wide text-gold">{t('Plan from', 'Plan od')} {n.coachName}</div><div className="whitespace-pre-wrap">{n.plan?.title}</div></div>
        </div>
      ))}
    </div>
  );
}

/** Upcoming plans and the newest comments, for the home screen. */
export function CoachUpdates() {
  const { t, locale } = usePrefs();
  const notes = useCoachNotes();
  const plans = notes.filter((n) => n.kind === 'plan' && n.plan && n.plan.date >= today()).sort((a, b) => a.plan!.date.localeCompare(b.plan!.date)).slice(0, 3);
  if (!plans.length) return null;
  return (
    <ul className="mb-3 space-y-2">
      {plans.map((n) => (
        <li key={n.id} className="rounded-xl bg-gold/10 p-3 text-[14px]">
          <div className="text-[12px] font-semibold text-gold">{t('Plan', 'Plan')} · {fmtDate(n.plan!.date, locale, { weekday: 'short', day: 'numeric', month: 'short' })} · {n.coachName}</div>
          <div className="line-clamp-3 whitespace-pre-wrap">{n.plan!.title}</div>
        </li>
      ))}
    </ul>
  );
}

/** Goals coaches suggested; the athlete adds them to their own goals with one tap. */
export function CoachGoalSuggestions() {
  const { t, lang, locale } = usePrefs();
  const notes = useCoachNotes();
  const goals = useLiveQuery(() => db.goals.toArray(), [], [] as Goal[]);
  const list = notes.filter((n) => n.kind === 'goal' && n.goal).sort((a, b) => b.createdAt - a.createdAt);
  if (!list.length) return null;
  const added = (n: CoachNote) => goals.some((g) => g.id === `coach-${n.id}`);
  const add = async (n: CoachNote) => {
    const g = n.goal!;
    await save(db.goals, { id: `coach-${n.id}`, period: g.period, title: g.title, metric: 'manual', discipline: g.discipline, deadline: g.deadline, start: today(), assignedBy: n.coachName, createdAt: now(), updatedAt: now() } as Goal);
    toast.success(t('Added to your goals', 'Dodano do celów'));
  };
  return (
    <Card>
      <CardTitle icon={<Target />} title={t('Suggested by your coach', 'Propozycje trenera')} />
      <ul className="divide-y divide-line">
        {list.map((n) => (
          <li key={n.id} className="flex flex-wrap items-center gap-2 py-2.5 text-[14px]">
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{n.goal!.title}</div>
              <div className="text-[12px] text-text-3">{n.coachName} · {label(lang, GOAL_PERIOD[n.goal!.period])}{n.goal!.deadline ? ` · ${t('by', 'do')} ${fmtDate(n.goal!.deadline, locale)}` : ''}{n.goal!.discipline ? ` · ${n.goal!.discipline}` : ''}</div>
            </div>
            {added(n) ? <Badge tone="green">{t('In your goals', 'W Twoich celach')}</Badge> : <Button size="sm" variant="primary" onClick={() => add(n)}>{t('Add to my goals', 'Dodaj do celów')}</Button>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

