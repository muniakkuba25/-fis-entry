'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CalendarPlus, Check, ChevronDown, ClipboardCopy, Eye, Film, MessageSquareText, Share2, Star, Target, Trash2, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { usePrefs } from '@/lib/i18n';
import { useCloudStatus } from '@/lib/cloud/status';
import { rt } from '@/lib/cloud/runtime';
import {
  SHARE_GROUPS, type Share, type ShareGroup, acceptShare, deleteAthleteRecord, groupsOf, inviteCoach, listShares,
  loadAthleteRecords, removeShare, shareError, tablesFor, updateShare, writeAthleteRecord,
} from '@/lib/cloud/coach';
import { signedMediaUrl } from '@/lib/cloud/media';
import { useProfile } from '@/lib/hooks';
import { uid } from '@/lib/db';
import type { CoachNote, Discipline, Equipment, Goal, GoalPeriod, Run, Session, Video, Wellness } from '@/lib/types';
import { COMP_CAT, EQUIP, GOAL_PERIOD, RUN_STATUS, SNOW, WEATHER, discShort, label, mistakeName, sessionTypeName } from '@/lib/labels';
import { BASE, cn, fmtDate, fmtDuration, fmtTime, today } from '@/lib/util';
import { Badge, Button, Card, CardTitle, Empty, Field, Input, PageHeader, Rating10, Select, Sheet, Spinner, Switch, TabList, TabPanel, Tabs, Textarea, btnClass, useConfirm } from './ui';
import { CoachVideo } from './coach-video';

type Tr = (en: string, pl: string) => string;
const inviteUrl = () => `${window.location.origin}${BASE}/coaches/`;

export function CoachesView() {
  const { t } = usePrefs();
  const s = useCloudStatus();
  const sp = useSearchParams();
  const athlete = sp.get('a');
  const video = sp.get('v');
  if (!s.ready) return <div className="flex justify-center py-16"><Spinner /></div>;
  if (!s.configured || !s.signedIn) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <PageHeader title={t('Coaches', 'Trenerzy')} back="/" />
        <Card>
          <CardTitle icon={<Users />} title={t('Coaches need an account', 'Trenerzy potrzebują konta')} />
          <p className="text-[15px] text-text-2">
            {s.configured
              ? t('Sign in first. Then you can invite your coach, choose what they can see, and they can comment on your runs from their own account. Coaches sign in here too.', 'Najpierw się zaloguj. Potem zaprosisz trenera, wybierzesz, co może widzieć, a on skomentuje Twoje przejazdy ze swojego konta. Trenerzy też logują się tutaj.')
              : t('Accounts are not switched on for this diary yet, so coaches cannot be invited. Everything else works on this device.', 'Konta nie są jeszcze włączone w tym dzienniku, więc nie można zaprosić trenera. Wszystko inne działa na tym urządzeniu.')}
          </p>
          <Link href="/account/" className={btnClass('primary', 'md', 'mt-4')}>{s.configured ? t('Sign in or create an account', 'Zaloguj się lub załóż konto') : t('My account', 'Moje konto')}</Link>
        </Card>
      </div>
    );
  }
  if (athlete && video) return <CoachVideo athleteId={athlete} videoId={video} />;
  if (athlete) return <AthleteViewer athleteId={athlete} />;
  return <CoachesHome />;
}

/* ============================================================ home: my coaches + athletes I coach */

function CoachesHome() {
  const { t } = usePrefs();
  const s = useCloudStatus();
  const profile = useProfile();
  const [shares, setShares] = useState<Share[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<Share | 'new' | null>(null);
  const load = useCallback(async () => {
    try { setShares(await listShares()); setErr(null); } catch (e) { setErr(shareError(e, t)); }
  }, [t]);
  useEffect(() => {
    void load();
    const f = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [load]);
  const mine = (shares || []).filter((x) => x.athlete_id === rt.userId);
  const coaching = (shares || []).filter((x) => x.athlete_id !== rt.userId);
  const coachFirst = profile?.role === 'coach';
  const athleteBlock = <MyCoaches key="c" shares={mine} onInvite={() => setEdit('new')} onEdit={setEdit} reload={load} />;
  const coachBlock = <MyAthletes key="a" shares={coaching} reload={load} emailConfirmed={!!s.emailConfirmed} />;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={t('Coaches', 'Trenerzy')} subtitle={t('Share your diary with your coach, and see what they wrote.', 'Udostępnij dziennik trenerowi i zobacz, co napisał.')} back="/" />
      {err ? <div className="rounded-2xl border border-bad/40 bg-bad/10 p-4 text-[14px]">{err} <button type="button" className="underline" onClick={load}>{t('Try again', 'Spróbuj ponownie')}</button></div> : null}
      {!shares && !err ? <div className="flex justify-center py-10"><Spinner /></div> : null}
      {shares ? (coachFirst ? [coachBlock, athleteBlock] : [athleteBlock, coachBlock]) : null}
      <InviteSheet value={edit} onClose={() => setEdit(null)} onSaved={load} />
    </div>
  );
}

function groupNames(tables: string[], t: Tr) {
  return groupsOf(tables).map((k) => { const g = SHARE_GROUPS.find((x) => x.key === k)!; return t(g.en, g.pl); });
}

function MyCoaches({ shares, onInvite, onEdit, reload }: { shares: Share[]; onInvite: () => void; onEdit: (s: Share) => void; reload: () => void }) {
  const { t, locale } = usePrefs();
  const confirm = useConfirm();
  const remove = async (x: Share) => {
    if (!(await confirm({ title: t('Remove this coach?', 'Usunąć tego trenera?'), body: t(`${x.coach_name || x.coach_email} will no longer see your diary. What they already wrote stays in your diary.`, `${x.coach_name || x.coach_email} nie będzie już widzieć Twojego dziennika. To, co już napisał, zostaje w dzienniku.`), confirm: t('Remove', 'Usuń'), danger: true }))) return;
    try { await removeShare(x.id); toast.success(t('Coach removed', 'Trener usunięty')); reload(); } catch (e) { toast.error(shareError(e, t)); }
  };
  return (
    <Card>
      <CardTitle icon={<Users />} title={t('My coaches', 'Moi trenerzy')} sub={t('Who can see your diary. Private until you invite someone.', 'Kto widzi Twój dziennik. Prywatny, dopóki kogoś nie zaprosisz.')}
        action={<Button size="sm" variant="primary" onClick={onInvite}><UserPlus className="h-4 w-4" />{t('Invite', 'Zaproś')}</Button>} />
      {shares.length ? (
        <ul className="divide-y divide-line">
          {shares.map((x) => (
            <li key={x.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-semibold">{x.coach_name || x.coach_email}</span>
                {x.status === 'active' ? <Badge tone="green">{t('Active', 'Aktywny')}</Badge> : <Badge tone="gold">{t('Invitation sent', 'Zaproszenie wysłane')}</Badge>}
              </div>
              {x.coach_name ? <div className="text-[13px] text-text-3">{x.coach_email}</div> : null}
              <div className="mt-1 text-[13px] text-text-2">{t('Can see: ', 'Widzi: ')}{groupNames(x.tables, t).join(', ') || t('only coach notes', 'tylko notatki trenerów')}{x.can_comment ? t(' · can comment and rate', ' · może komentować i oceniać') : t(' · read only', ' · tylko podgląd')}</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {x.status === 'pending' ? <CopyInvite email={x.coach_email} name={x.athlete_name} /> : <span className="text-[12px] text-text-3">{t('Accepted ', 'Przyjęte ')}{x.accepted_at ? fmtDate(x.accepted_at.slice(0, 10), locale) : ''}</span>}
                <Button size="sm" onClick={() => onEdit(x)}>{t('Change access', 'Zmień dostęp')}</Button>
                <Button size="sm" variant="ghost" onClick={() => remove(x)}><Trash2 className="h-4 w-4" />{t('Remove', 'Usuń')}</Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[14px] text-text-2">{t('No coaches yet. Invite your coach by email: they create a free account with that email and accept. You choose exactly what they can see, and you can change it or remove them at any time.', 'Brak trenerów. Zaproś trenera przez e-mail: zakłada darmowe konto na ten adres i akceptuje. Ty decydujesz, co widzi, i w każdej chwili możesz to zmienić lub go usunąć.')}</p>
      )}
    </Card>
  );
}

function inviteText(email: string, name: string | null, t: Tr) {
  return t(
    `Hi! ${name ? name + ' would' : 'I would'} like you to see ${name ? 'their' : 'my'} ski training diary in RaceDiary.\n1. Open ${inviteUrl()}\n2. Create a free account (or sign in) with ${email}\n3. Open “Coaches” and accept the invitation.`,
    `Cześć! ${name ? name + ' chce' : 'Chcę'}, żebyś ${name ? 'widział(a) jego/jej' : 'widział(a) mój'} dziennik treningowy w RaceDiary.\n1. Otwórz ${inviteUrl()}\n2. Załóż darmowe konto (lub zaloguj się) na ${email}\n3. Otwórz „Trenerzy” i przyjmij zaproszenie.`,
  );
}

function CopyInvite({ email, name }: { email: string; name: string | null }) {
  const { t } = usePrefs();
  const text = inviteText(email, name, t);
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast.success(t('Invitation copied. Paste it into a message to your coach.', 'Skopiowano zaproszenie. Wklej je w wiadomości do trenera.')); }
    catch { toast.error(t('Could not copy. Select the text in “Change access” and copy it.', 'Nie udało się skopiować.')); }
  };
  return (
    <>
      <Button size="sm" onClick={copy}><ClipboardCopy className="h-4 w-4" />{t('Copy invitation', 'Kopiuj zaproszenie')}</Button>
      {canShare ? <Button size="sm" onClick={() => navigator.share({ text }).catch(() => undefined)}><Share2 className="h-4 w-4" />{t('Send…', 'Wyślij…')}</Button> : null}
    </>
  );
}

function InviteSheet({ value, onClose, onSaved }: { value: Share | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const { t } = usePrefs();
  const profile = useProfile();
  const [email, setEmail] = useState('');
  const [groups, setGroups] = useState<ShareGroup[]>(['training', 'videos']);
  const [canComment, setCanComment] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (!value) return;
    setDone(null);
    if (value === 'new') { setEmail(''); setGroups(['training', 'videos']); setCanComment(true); }
    else { setEmail(value.coach_email); setGroups(groupsOf(value.tables)); setCanComment(value.can_comment); }
  }, [value]);
  const isNew = value === 'new';
  const save = async () => {
    const e = email.trim();
    if (isNew && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { toast.error(t('Check the email address.', 'Sprawdź adres e-mail.')); return; }
    if (isNew && e.toLowerCase() === (rt.email || '').toLowerCase()) { toast.error(t('That is your own email address.', 'To Twój własny adres e-mail.')); return; }
    setBusy(true);
    try {
      const tables = tablesFor(groups, canComment);
      if (isNew) { await inviteCoach({ email: e, tables, canComment, athleteName: profile?.name || '' }); setDone(e); }
      else if (value) { await updateShare(value.id, { tables, canComment, athleteName: profile?.name }); toast.success(t('Access changed', 'Dostęp zmieniony')); onClose(); }
      onSaved();
    } catch (er) { toast.error(shareError(er, t)); } finally { setBusy(false); }
  };
  const toggle = (k: ShareGroup) => setGroups((g) => (g.includes(k) ? g.filter((x) => x !== k) : [...g, k]));
  return (
    <Sheet open={!!value} onOpenChange={(o) => { if (!o) onClose(); }} title={done ? t('Invitation ready', 'Zaproszenie gotowe') : isNew ? t('Invite a coach', 'Zaproś trenera') : t('What this coach can see', 'Co widzi ten trener')}
      footer={done ? <Button variant="primary" onClick={onClose}>{t('Done', 'Gotowe')}</Button> : <>
        <Button onClick={onClose}>{t('Cancel', 'Anuluj')}</Button>
        <Button variant="primary" loading={busy} onClick={save}>{isNew ? t('Invite', 'Zaproś') : t('Save', 'Zapisz')}</Button>
      </>}>
      {done ? (
        <div className="space-y-3 text-[15px]">
          <p>{t(`Now send this to your coach. The app cannot send emails itself.`, `Teraz wyślij to trenerowi. Aplikacja sama nie wysyła e-maili.`)}</p>
          <Textarea readOnly value={inviteText(done, profile?.name || null, t)} rows={6} aria-label={t('Invitation text', 'Treść zaproszenia')} onFocus={(e) => e.currentTarget.select()} />
          <div className="flex flex-wrap gap-2"><CopyInvite email={done} name={profile?.name || null} /></div>
          <p className="text-[13px] text-text-3">{t('Your coach sees your diary only after they sign in with exactly this email and accept.', 'Trener zobaczy dziennik dopiero po zalogowaniu na dokładnie ten adres i przyjęciu zaproszenia.')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {isNew ? (
            <Field label={t('Coach’s email', 'E-mail trenera')}><Input type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="coach@example.com" /></Field>
          ) : <p className="text-[15px] font-semibold">{email}</p>}
          <div>
            <div className="mb-2 text-[13px] font-medium text-text-2">{t('What they can see', 'Co może widzieć')}</div>
            <div className="space-y-2">
              {SHARE_GROUPS.map((g) => (
                <label key={g.key} className={cn('flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition', groups.includes(g.key) ? 'border-accent bg-accent/10' : 'border-line bg-card-2')}>
                  <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--color-accent)]" checked={groups.includes(g.key)} onChange={() => toggle(g.key)} />
                  <span><span className="block text-[15px] font-semibold">{t(g.en, g.pl)}</span><span className="block text-[13px] text-text-2">{t(g.den, g.dpl)}</span></span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-text-3">{t('Coaches never see your account details, other coaches’ access, or anything you did not tick. Videos must be uploaded to your cloud first.', 'Trener nie widzi danych konta ani niczego, czego nie zaznaczysz. Filmy muszą być najpierw wysłane do Twojej chmury.')}</p>
          </div>
          <Switch checked={canComment} onChange={setCanComment} label={t('Can comment, rate runs and set goals', 'Może komentować, oceniać przejazdy i ustawiać cele')} desc={t('What they write appears in your diary, marked with their name.', 'To, co napisze, pojawi się w dzienniku z jego imieniem.')} />
        </div>
      )}
    </Sheet>
  );
}

function MyAthletes({ shares, reload, emailConfirmed }: { shares: Share[]; reload: () => void; emailConfirmed: boolean }) {
  const { t, locale } = usePrefs();
  const confirm = useConfirm();
  const profile = useProfile();
  const [busy, setBusy] = useState<string | null>(null);
  const pending = shares.filter((x) => x.status === 'pending');
  const active = shares.filter((x) => x.status === 'active');
  const accept = async (x: Share) => {
    setBusy(x.id);
    try { await acceptShare(x.id, profile?.name || rt.email || ''); toast.success(t('Invitation accepted', 'Zaproszenie przyjęte')); reload(); }
    catch (e) { toast.error(shareError(e, t)); } finally { setBusy(null); }
  };
  const leave = async (x: Share, pendingOne: boolean) => {
    if (!(await confirm({ title: pendingOne ? t('Decline this invitation?', 'Odrzucić zaproszenie?') : t('Stop coaching this athlete?', 'Przestać trenować tego zawodnika?'), body: pendingOne ? undefined : t('You will no longer see their diary. They can invite you again.', 'Nie będziesz już widzieć dziennika. Zawodnik może zaprosić Cię ponownie.'), confirm: pendingOne ? t('Decline', 'Odrzuć') : t('Stop', 'Zakończ'), danger: true }))) return;
    try { await removeShare(x.id); reload(); } catch (e) { toast.error(shareError(e, t)); }
  };
  return (
    <Card>
      <CardTitle icon={<Eye />} title={t('Athletes I coach', 'Moi zawodnicy')} sub={t('For coaches: diaries that athletes shared with you.', 'Dla trenerów: dzienniki udostępnione Ci przez zawodników.')} />
      {pending.length ? (
        <ul className="mb-3 space-y-2">
          {pending.map((x) => (
            <li key={x.id} className="rounded-xl border border-gold/40 bg-gold/10 p-3">
              <div className="text-[15px]"><b>{x.athlete_name || t('An athlete', 'Zawodnik')}</b> {t('invited you to see their diary.', 'zaprasza Cię do swojego dziennika.')}</div>
              <div className="mt-0.5 text-[13px] text-text-2">{t('Shared: ', 'Udostępnia: ')}{groupNames(x.tables, t).join(', ') || '–'}</div>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="primary" loading={busy === x.id} onClick={() => accept(x)}><Check className="h-4 w-4" />{t('Accept', 'Przyjmij')}</Button>
                <Button size="sm" onClick={() => leave(x, true)}>{t('Decline', 'Odrzuć')}</Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {active.length ? (
        <ul className="divide-y divide-line">
          {active.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-2 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{x.athlete_name || t('Athlete', 'Zawodnik')}</div>
                <div className="text-[13px] text-text-2">{groupNames(x.tables, t).join(', ') || t('only coach notes', 'tylko notatki trenerów')}{x.accepted_at ? ` · ${t('since', 'od')} ${fmtDate(x.accepted_at.slice(0, 10), locale)}` : ''}</div>
              </div>
              <Link href={`/coaches/?a=${x.athlete_id}`} className={btnClass('primary', 'sm')}>{t('Open diary', 'Otwórz dziennik')}</Link>
              <Button size="sm" variant="ghost" onClick={() => leave(x, false)} aria-label={t('Stop coaching', 'Zakończ')}><Trash2 className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
      ) : !pending.length ? (
        <p className="text-[14px] text-text-2">
          {emailConfirmed
            ? t('No athletes yet. When an athlete invites your email address, the invitation shows up here.', 'Brak zawodników. Gdy zawodnik zaprosi Twój adres e-mail, zaproszenie pojawi się tutaj.')
            : t('Confirm your email address first (open the link we sent you). Invitations show up here after that.', 'Najpierw potwierdź adres e-mail (link w wiadomości od nas). Potem zaproszenia pojawią się tutaj.')}
        </p>
      ) : null}
    </Card>
  );
}

/* ============================================================ coach: one athlete's diary */

interface AthleteData {
  share: Share;
  sessions: Session[]; runs: Run[]; videos: Video[]; wellness: Wellness[]; equipment: Equipment[]; goals: Goal[]; notes: CoachNote[];
  runsBySession: Map<string, Run[]>;
}

export function useAthleteData(athleteId: string) {
  const { t } = usePrefs();
  const [d, setD] = useState<AthleteData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const share = (await listShares()).find((x) => x.athlete_id === athleteId && x.coach_id === rt.userId && x.status === 'active');
      if (!share) { setErr(t('This athlete has not shared a diary with you, or removed you as coach.', 'Ten zawodnik nie udostępnił Ci dziennika albo usunął Cię jako trenera.')); return; }
      const r = await loadAthleteRecords(athleteId, share.tables);
      const runs = (r.runs || []) as unknown as Run[];
      const runsBySession = new Map<string, Run[]>();
      for (const x of runs) { const l = runsBySession.get(x.sessionId); if (l) l.push(x); else runsBySession.set(x.sessionId, [x]); }
      for (const l of runsBySession.values()) l.sort((a, b) => a.n - b.n);
      setD({
        share, runs, runsBySession,
        sessions: ((r.sessions || []) as unknown as Session[]).sort((a, b) => b.date.localeCompare(a.date) || (b.start || '').localeCompare(a.start || '')),
        videos: (r.videos || []) as unknown as Video[],
        wellness: ((r.wellness || []) as unknown as Wellness[]).sort((a, b) => b.date.localeCompare(a.date)),
        equipment: (r.equipment || []) as unknown as Equipment[],
        goals: (r.goals || []) as unknown as Goal[],
        notes: ((r.coachNotes || []) as unknown as CoachNote[]).sort((a, b) => b.createdAt - a.createdAt),
      });
      setErr(null);
    } catch (e) { setErr(shareError(e, t)); }
  }, [athleteId, t]);
  useEffect(() => { void load(); }, [load]);
  return { d, err, reload: load, setD };
}

function AthleteViewer({ athleteId }: { athleteId: string }) {
  const { t } = usePrefs();
  const { d, err, reload, setD } = useAthleteData(athleteId);
  const [tab, setTab] = useState('diary');
  if (err) return <div className="mx-auto max-w-2xl space-y-4"><PageHeader title={t('Coaches', 'Trenerzy')} back="/coaches/" /><Card><p className="text-[15px]">{err}</p><Button className="mt-3" onClick={reload}>{t('Try again', 'Spróbuj ponownie')}</Button></Card></div>;
  if (!d) return <div className="flex justify-center py-16"><Spinner /></div>;
  const g = groupsOf(d.share.tables);
  // keep a new or edited note on screen at once; it is already saved in the cloud
  const onNote = (n: CoachNote, removed?: boolean) => setD((x) => x && ({ ...x, notes: removed ? x.notes.filter((y) => y.id !== n.id) : [n, ...x.notes.filter((y) => y.id !== n.id)] }));
  const tabs = [
    g.includes('training') && { value: 'diary', label: t('Diary', 'Dziennik') },
    g.includes('videos') && { value: 'videos', label: t('Videos', 'Filmy') },
    (d.share.can_comment || g.includes('goals')) && { value: 'plan', label: t('Goals and plans', 'Cele i plany') },
    g.includes('wellness') && { value: 'wellness', label: t('Wellness', 'Samopoczucie') },
    g.includes('equipment') && { value: 'equipment', label: t('Equipment', 'Sprzęt') },
  ].filter(Boolean) as { value: string; label: string }[];
  const cur = tabs.some((x) => x.value === tab) ? tab : tabs[0]?.value;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader eyebrow={t('Coach view', 'Widok trenera')} title={d.share.athlete_name || t('Athlete', 'Zawodnik')} back="/coaches/"
        subtitle={d.share.can_comment ? t('You can comment, rate runs and set goals. The athlete sees them with your name.', 'Możesz komentować, oceniać przejazdy i ustawiać cele. Zawodnik zobaczy je z Twoim imieniem.') : t('Read only: the athlete did not allow comments.', 'Tylko podgląd: zawodnik nie zezwolił na komentarze.')}
        actions={<Button size="sm" onClick={reload}>{t('Refresh', 'Odśwież')}</Button>} />
      {!tabs.length ? <Empty icon={<Eye />} title={t('Nothing shared yet', 'Nic jeszcze nie udostępniono')} text={t('The athlete has not ticked anything for you to see.', 'Zawodnik nie zaznaczył nic do udostępnienia.')} /> : (
        <Tabs value={cur} onValueChange={setTab}>
          <TabList items={tabs} />
          <TabPanel value="diary" className="mt-4 space-y-3"><DiaryTab d={d} athleteId={athleteId} onNote={onNote} /></TabPanel>
          <TabPanel value="videos" className="mt-4"><VideosTab d={d} athleteId={athleteId} /></TabPanel>
          <TabPanel value="plan" className="mt-4 space-y-4"><PlanTab d={d} athleteId={athleteId} onNote={onNote} /></TabPanel>
          <TabPanel value="wellness" className="mt-4"><WellnessTab d={d} /></TabPanel>
          <TabPanel value="equipment" className="mt-4"><EquipmentTab d={d} /></TabPanel>
        </Tabs>
      )}
    </div>
  );
}

function newNote(kind: CoachNote['kind'], p: Partial<CoachNote>): CoachNote {
  const now = Date.now();
  return { id: uid(), coachId: rt.userId!, coachName: '', kind, createdAt: now, updatedAt: now, ...p };
}
function useCoachName() {
  const profile = useProfile();
  return profile?.name || rt.email || 'Coach';
}

function DiaryTab({ d, athleteId, onNote }: { d: AthleteData; athleteId: string; onNote: (n: CoachNote, removed?: boolean) => void }) {
  const { t } = usePrefs();
  const [kind, setKind] = useState<'all' | 'training' | 'competition'>('all');
  const [n, setN] = useState(15);
  const list = d.sessions.filter((s) => kind === 'all' || s.kind === kind);
  if (!d.sessions.length) return <Empty icon={<Eye />} title={t('No sessions yet', 'Brak treningów')} text={t('Sessions show up here once the athlete adds them and their device syncs.', 'Treningi pojawią się tu, gdy zawodnik je doda, a jego urządzenie się zsynchronizuje.')} />;
  return (
    <>
      <div className="flex gap-2">
        {(['all', 'training', 'competition'] as const).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={cn('rounded-full px-3 py-1.5 text-[13px] font-semibold', kind === k ? 'bg-text text-bg' : 'bg-card-2 text-text-2')}>
            {k === 'all' ? t('All', 'Wszystko') : k === 'training' ? t('Training', 'Treningi') : t('Races', 'Zawody')}
          </button>
        ))}
      </div>
      {list.slice(0, n).map((s) => <CoachSessionCard key={s.id} s={s} d={d} athleteId={athleteId} onNote={onNote} />)}
      {list.length > n ? <Button className="w-full" onClick={() => setN((x) => x + 15)}>{t('Show more', 'Pokaż więcej')}</Button> : null}
    </>
  );
}

function CoachSessionCard({ s, d, athleteId, onNote }: { s: Session; d: AthleteData; athleteId: string; onNote: (n: CoachNote, removed?: boolean) => void }) {
  const { t, lang, locale } = usePrefs();
  const [open, setOpen] = useState(false);
  const runs = d.runsBySession.get(s.id) || [];
  const notes = d.notes.filter((x) => x.sessionId === s.id);
  const comp = s.kind === 'competition';
  const j = s.journal || {};
  const qa: [string, string | undefined][] = [
    [t('What went well', 'Co poszło dobrze'), j.wentWell], [t('What did not go well', 'Co nie wyszło'), j.notWell], [t('Biggest mistake', 'Największy błąd'), j.biggestMistake],
    [t('To improve', 'Do poprawy'), j.improve], [t('Focus tomorrow', 'Jutro skupić się na'), j.focusTomorrow], [t('Best run', 'Najlepszy przejazd'), j.bestRun], [t('Learned', 'Czego się nauczył(a)'), j.learned],
  ];
  return (
    <Card className="p-0">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-left">
        <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[13px] font-bold', comp ? 'bg-gold/20 text-gold' : 'bg-accent/15 text-accent')}>{discShort(lang, s.discipline)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{comp ? s.comp?.name || label(lang, s.comp ? COMP_CAT[s.comp.category] : undefined) : sessionTypeName(lang, s.sessionType)}{s.place?.name ? ` · ${s.place.name}` : ''}</span>
          <span className="block text-[13px] text-text-2">{fmtDate(s.date, locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}{s.start ? ` · ${s.start}` : ''} · {runs.length} {t('runs', 'przejazdów')}{s.rating ? ` · ${t('own rating', 'ocena własna')} ${s.rating}/10` : ''}</span>
        </span>
        {notes.length ? <Badge tone="gold">{notes.length}</Badge> : null}
        <ChevronDown className={cn('h-5 w-5 shrink-0 text-text-3 transition', open && 'rotate-180')} />
      </button>
      {open ? (
        <div className="space-y-4 border-t border-line p-4">
          <div className="flex flex-wrap gap-1.5 text-[13px]">
            {[...new Set([...(s.snow?.start || []), ...(s.snow?.end || [])])].map((k) => <Badge key={k}>{label(lang, SNOW[k]?.name)}</Badge>)}
            {(s.weatherKinds || []).map((k) => <Badge key={k}>{label(lang, WEATHER[k])}</Badge>)}
            {s.weather?.values?.temp != null ? <Badge>{Math.round(s.weather.values.temp)}°C</Badge> : null}
            {s.course?.gates ? <Badge>{s.course.gates} {t('gates', 'bramek')}</Badge> : null}
            {s.coach ? <Badge>{t('Coach: ', 'Trener: ')}{s.coach}</Badge> : null}
          </div>
          {s.objective ? <p className="text-[14px]"><span className="text-text-3">{t('Objective: ', 'Cel: ')}</span>{s.objective}</p> : null}
          {runs.length ? (
            <div className="space-y-2">
              {runs.map((r) => <CoachRunRow key={r.id} r={r} s={s} d={d} athleteId={athleteId} onNote={onNote} />)}
            </div>
          ) : null}
          {s.mistakes?.length ? <p className="text-[14px]"><span className="text-text-3">{t('Mistakes: ', 'Błędy: ')}</span>{s.mistakes.map((m) => mistakeName(lang, m)).join(', ')}</p> : null}
          {qa.some(([, a]) => a?.trim()) ? (
            <dl className="space-y-1.5 text-[14px]">
              {qa.filter(([, a]) => a?.trim()).map(([q, a]) => <div key={q}><dt className="text-[12px] text-text-3">{q}</dt><dd className="whitespace-pre-wrap">{a}</dd></div>)}
            </dl>
          ) : null}
          {s.coachFeedback ? <p className="text-[14px]"><span className="text-text-3">{t('Coach feedback written by the athlete: ', 'Uwagi trenera zapisane przez zawodnika: ')}</span>{s.coachFeedback}</p> : null}
          <NotesThread notes={notes.filter((x) => x.kind === 'comment' && !x.runId)} athleteId={athleteId} canWrite={d.share.can_comment} onNote={onNote} base={{ sessionId: s.id }} />
        </div>
      ) : null}
    </Card>
  );
}

function CoachRunRow({ r, s, d, athleteId, onNote }: { r: Run; s: Session; d: AthleteData; athleteId: string; onNote: (n: CoachNote, removed?: boolean) => void }) {
  const { t, lang } = usePrefs();
  const name = useCoachName();
  const mine = d.notes.find((x) => x.kind === 'rating' && x.runId === r.id && x.coachId === rt.userId);
  const others = d.notes.filter((x) => x.kind === 'rating' && x.runId === r.id && x.coachId !== rt.userId);
  const vids = d.videos.filter((v) => v.runId === r.id && v.cloud?.state === 'done');
  const [text, setText] = useState(mine?.text || '');
  const [busy, setBusy] = useState(false);
  const rate = async (v: number | undefined, note = text) => {
    setBusy(true);
    try {
      if (v == null && !note.trim()) { if (mine) { await deleteAthleteRecord(athleteId, 'coachNotes', mine.id); onNote(mine, true); } return; }
      // one rating per coach per run: the id is fixed, so a new rating replaces the old one
      const n: CoachNote = { ...(mine || newNote('rating', {})), id: mine?.id || `rate-${rt.userId}-${r.id}`, coachName: name, sessionId: s.id, runId: r.id, rating: v, text: note.trim() || undefined, updatedAt: Date.now() };
      await writeAthleteRecord(athleteId, 'coachNotes', n as never);
      onNote(n);
    } catch (e) { toast.error(shareError(e, t)); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-xl bg-card-2 p-3">
      <div className="flex flex-wrap items-center gap-2 text-[14px]">
        <b>{t('Run', 'Przejazd')} {r.n}</b>
        <span className="num">{r.time ? fmtTime(r.time) : '–'}</span>
        <Badge tone={r.status === 'finished' ? 'gray' : 'red'}>{label(lang, RUN_STATUS[r.status])}</Badge>
        {r.athleteRating ? <span className="text-text-2">{t('athlete', 'zawodnik')} {r.athleteRating}/10</span> : null}
        {others.map((o) => <span key={o.id} className="text-text-2">{o.coachName} {o.rating ?? '–'}/10</span>)}
        {vids.map((v, i) => <Link key={v.id} href={`/coaches/?a=${athleteId}&v=${v.id}`} className={btnClass('secondary', 'sm', 'h-7')}><Film className="h-3.5 w-3.5" />{vids.length > 1 ? `${t('Video', 'Film')} ${i + 1}` : t('Video', 'Film')}</Link>)}
      </div>
      {r.notes ? <p className="mt-1 whitespace-pre-wrap text-[13px] text-text-2">{r.notes}</p> : null}
      {r.mistakes?.length ? <p className="mt-1 text-[13px] text-text-2">{r.mistakes.map((m) => mistakeName(lang, m)).join(', ')}</p> : null}
      {d.share.can_comment ? (
        <div className="mt-2 space-y-2">
          <Rating10 value={mine?.rating} onChange={(v) => rate(v)} label={t('Your rating', 'Twoja ocena')} />
          <div className="flex gap-2">
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Short note for this run', 'Krótka uwaga do przejazdu')} aria-label={t('Note for this run', 'Uwaga do przejazdu')} />
            <Button size="sm" loading={busy} disabled={(text.trim() || '') === (mine?.text || '')} onClick={() => rate(mine?.rating, text)}>{t('Save', 'Zapisz')}</Button>
          </div>
        </div>
      ) : mine ? <p className="mt-1 text-[13px]">{t('Your rating: ', 'Twoja ocena: ')}{mine.rating}/10</p> : null}
    </div>
  );
}

/** Comments by coaches on a session (or on the whole diary), with a box to add one. */
function NotesThread({ notes, athleteId, canWrite, onNote, base }: { notes: CoachNote[]; athleteId: string; canWrite: boolean; onNote: (n: CoachNote, removed?: boolean) => void; base: Partial<CoachNote> }) {
  const { t } = usePrefs();
  const name = useCoachName();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { const n = newNote('comment', { ...base, coachName: name, text: text.trim() }); await writeAthleteRecord(athleteId, 'coachNotes', n as never); onNote(n); setText(''); toast.success(t('Comment saved. The athlete sees it after their next sync.', 'Komentarz zapisany. Zawodnik zobaczy go po synchronizacji.')); }
    catch (e) { toast.error(shareError(e, t)); } finally { setBusy(false); }
  };
  const del = async (n: CoachNote) => { try { await deleteAthleteRecord(athleteId, 'coachNotes', n.id); onNote(n, true); } catch (e) { toast.error(shareError(e, t)); } };
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-text-2"><MessageSquareText className="h-4 w-4" />{t('Coach comments', 'Komentarze trenera')}</div>
      {notes.length ? (
        <ul className="mb-2 space-y-2">
          {notes.map((n) => (
            <li key={n.id} className="rounded-xl bg-card-2 p-3 text-[14px]">
              <p className="whitespace-pre-wrap">{n.text}</p>
              <div className="mt-1 flex items-center gap-2 text-[12px] text-text-3">
                <span>{n.coachName}</span>
                {n.coachId === rt.userId && canWrite ? <button type="button" onClick={() => del(n)} className="underline">{t('Delete', 'Usuń')}</button> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {canWrite ? (
        <div className="space-y-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder={t('Write feedback for the athlete…', 'Napisz uwagi dla zawodnika…')} aria-label={t('Comment', 'Komentarz')} />
          <Button size="sm" variant="primary" loading={busy} disabled={!text.trim()} onClick={add}>{t('Add comment', 'Dodaj komentarz')}</Button>
        </div>
      ) : null}
    </div>
  );
}

function VideosTab({ d, athleteId }: { d: AthleteData; athleteId: string }) {
  const { t, locale } = usePrefs();
  const vids = d.videos.filter((v) => v.cloud?.state === 'done').sort((a, b) => (b.recordedAt || b.createdAt) - (a.recordedAt || a.createdAt));
  const waiting = d.videos.length - vids.length;
  return (
    <>
      {waiting > 0 ? <p className="mb-3 text-[13px] text-text-2">{t(`${waiting} more video(s) are only on the athlete’s device. They appear here once uploaded to the cloud.`, `${waiting} film(y) są tylko na urządzeniu zawodnika. Pojawią się tu po wysłaniu do chmury.`)}</p> : null}
      {vids.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {vids.map((v) => (
            <Link key={v.id} href={`/coaches/?a=${athleteId}&v=${v.id}`} className="group overflow-hidden rounded-xl bg-card-2">
              <CloudThumb owner={athleteId} id={v.id} />
              <div className="p-2">
                <div className="truncate text-[13px] font-semibold">{v.name}</div>
                <div className="text-[12px] text-text-3">{v.recordedLocal ? fmtDate(v.recordedLocal.slice(0, 10), locale) : ''}{v.duration ? ` · ${fmtDuration(v.duration)}` : ''}</div>
              </div>
            </Link>
          ))}
        </div>
      ) : <Empty icon={<Film />} title={t('No videos in the cloud yet', 'Brak filmów w chmurze')} text={t('The athlete uploads videos from “Cloud storage” or from a video’s menu.', 'Zawodnik wysyła filmy z „Chmury” albo z menu filmu.')} />}
    </>
  );
}

export function CloudThumb({ owner, id, className }: { owner: string; id: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let on = true; void signedMediaUrl(`thumb:${id}`, owner).then((u) => { if (on) setUrl(u); }); return () => { on = false; }; }, [owner, id]);
  return (
    <div className={cn('aspect-video w-full bg-black/40', className)}>
      {url ? <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" onError={() => setUrl(null)} /> : <div className="grid h-full place-items-center text-text-3"><Film className="h-6 w-6" /></div>}
    </div>
  );
}

function PlanTab({ d, athleteId, onNote }: { d: AthleteData; athleteId: string; onNote: (n: CoachNote, removed?: boolean) => void }) {
  const { t, lang, locale } = usePrefs();
  const name = useCoachName();
  const [goal, setGoal] = useState<{ title: string; period: GoalPeriod; deadline: string; discipline: '' | Discipline }>({ title: '', period: 'weekly', deadline: '', discipline: '' });
  const [plan, setPlan] = useState({ date: today(), title: '' });
  const [busy, setBusy] = useState<string | null>(null);
  const mine = d.notes.filter((x) => (x.kind === 'goal' || x.kind === 'plan'));
  const write = async (n: CoachNote, what: string) => {
    setBusy(what);
    try { await writeAthleteRecord(athleteId, 'coachNotes', n as never); onNote(n); toast.success(t('Saved. The athlete sees it after their next sync.', 'Zapisano. Zawodnik zobaczy to po synchronizacji.')); return true; }
    catch (e) { toast.error(shareError(e, t)); return false; } finally { setBusy(null); }
  };
  const addGoal = async () => {
    if (!goal.title.trim()) return;
    if (await write(newNote('goal', { coachName: name, goal: { title: goal.title.trim(), period: goal.period, deadline: goal.deadline || undefined, discipline: goal.discipline || undefined } }), 'goal')) setGoal({ ...goal, title: '', deadline: '' });
  };
  const addPlan = async () => {
    if (!plan.title.trim() || !plan.date) return;
    if (await write(newNote('plan', { coachName: name, plan: { date: plan.date, title: plan.title.trim() } }), 'plan')) setPlan({ ...plan, title: '' });
  };
  const del = async (n: CoachNote) => { try { await deleteAthleteRecord(athleteId, 'coachNotes', n.id); onNote(n, true); } catch (e) { toast.error(shareError(e, t)); } };
  return (
    <>
      {d.share.can_comment ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardTitle icon={<Target />} title={t('Suggest a goal', 'Zaproponuj cel')} sub={t('The athlete can add it to their goals with one tap.', 'Zawodnik doda go do celów jednym dotknięciem.')} />
            <div className="space-y-3">
              <Field label={t('Goal', 'Cel')}><Input value={goal.title} onChange={(e) => setGoal({ ...goal, title: e.target.value })} placeholder={t('e.g. More pressure on the outside ski', 'np. Większy nacisk na zewnętrzną nartę')} /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label={t('Period', 'Okres')}><Select value={goal.period} onChange={(e) => setGoal({ ...goal, period: e.target.value as GoalPeriod })}>{(Object.keys(GOAL_PERIOD) as GoalPeriod[]).map((p) => <option key={p} value={p}>{label(lang, GOAL_PERIOD[p])}</option>)}</Select></Field>
                <Field label={t('Deadline', 'Termin')} optional><Input type="date" value={goal.deadline} onChange={(e) => setGoal({ ...goal, deadline: e.target.value })} /></Field>
              </div>
              <Field label={t('Discipline', 'Konkurencja')} optional><Select value={goal.discipline} onChange={(e) => setGoal({ ...goal, discipline: e.target.value as Discipline | '' })}><option value="">–</option>{(['SL', 'GS', 'SG', 'DH'] as Discipline[]).map((x) => <option key={x} value={x}>{x}</option>)}</Select></Field>
              <Button variant="primary" loading={busy === 'goal'} disabled={!goal.title.trim()} onClick={addGoal}>{t('Send goal', 'Wyślij cel')}</Button>
            </div>
          </Card>
          <Card>
            <CardTitle icon={<CalendarPlus />} title={t('Training plan', 'Plan treningu')} sub={t('What to do on a day. It shows on that day in the athlete’s diary.', 'Co robić danego dnia. Pokaże się w dzienniku zawodnika.')} />
            <div className="space-y-3">
              <Field label={t('Day', 'Dzień')}><Input type="date" value={plan.date} onChange={(e) => setPlan({ ...plan, date: e.target.value })} /></Field>
              <Field label={t('Plan', 'Plan')}><Textarea rows={3} value={plan.title} onChange={(e) => setPlan({ ...plan, title: e.target.value })} placeholder={t('e.g. GS, 6 runs, focus on early pressure', 'np. GS, 6 przejazdów, wczesny nacisk')} /></Field>
              <Button variant="primary" loading={busy === 'plan'} disabled={!plan.title.trim()} onClick={addPlan}>{t('Send plan', 'Wyślij plan')}</Button>
            </div>
          </Card>
        </div>
      ) : null}
      <Card>
        <CardTitle icon={<Star />} title={t('Goals and plans from coaches', 'Cele i plany od trenerów')} />
        {mine.length ? (
          <ul className="divide-y divide-line">
            {mine.map((n) => (
              <li key={n.id} className="flex items-start gap-3 py-2.5 text-[14px]">
                <Badge tone={n.kind === 'goal' ? 'blue' : 'gold'}>{n.kind === 'goal' ? t('Goal', 'Cel') : t('Plan', 'Plan')}</Badge>
                <div className="min-w-0 flex-1">
                  <div className="whitespace-pre-wrap">{n.kind === 'goal' ? n.goal?.title : n.plan?.title}</div>
                  <div className="text-[12px] text-text-3">{n.coachName}{n.kind === 'plan' && n.plan ? ` · ${fmtDate(n.plan.date, locale)}` : n.goal?.deadline ? ` · ${t('by', 'do')} ${fmtDate(n.goal.deadline, locale)}` : ''}</div>
                </div>
                {n.coachId === rt.userId && d.share.can_comment ? <Button size="sm" variant="ghost" onClick={() => del(n)} aria-label={t('Delete', 'Usuń')}><Trash2 className="h-4 w-4" /></Button> : null}
              </li>
            ))}
          </ul>
        ) : <p className="text-[14px] text-text-2">{t('None yet.', 'Jeszcze brak.')}</p>}
      </Card>
      {groupsOf(d.share.tables).includes('goals') ? (
        <Card>
          <CardTitle icon={<Target />} title={t('The athlete’s own goals', 'Własne cele zawodnika')} />
          {d.goals.length ? (
            <ul className="divide-y divide-line">
              {d.goals.map((g) => <li key={g.id} className="flex items-center gap-2 py-2 text-[14px]"><span className="min-w-0 flex-1">{g.title}</span>{g.done ? <Badge tone="green">{t('Done', 'Zrobione')}</Badge> : <Badge>{label(lang, GOAL_PERIOD[g.period])}</Badge>}</li>)}
            </ul>
          ) : <p className="text-[14px] text-text-2">{t('No goals yet.', 'Brak celów.')}</p>}
        </Card>
      ) : null}
    </>
  );
}

function WellnessTab({ d }: { d: AthleteData }) {
  const { t, locale } = usePrefs();
  if (!d.wellness.length) return <Empty icon={<Eye />} title={t('No wellness entries yet', 'Brak wpisów o samopoczuciu')} />;
  const cols: [string, (w: Wellness) => ReactNode][] = [
    [t('Sleep', 'Sen'), (w) => (w.sleepH != null ? `${w.sleepH} h` : '–')], [t('Energy', 'Energia'), (w) => w.energy ?? '–'], [t('Fatigue', 'Zmęcz.'), (w) => w.fatigue ?? '–'],
    [t('Legs', 'Nogi'), (w) => w.legFatigue ?? '–'], [t('Stress', 'Stres'), (w) => w.stress ?? '–'], ['RPE', (w) => w.rpe ?? '–'], [t('Pain', 'Ból'), (w) => w.pain ?? '–'],
  ];
  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full min-w-[520px] text-[14px]">
        <thead className="text-left text-[12px] text-text-3"><tr><th className="p-3">{t('Day', 'Dzień')}</th>{cols.map(([h]) => <th key={h} className="p-3">{h}</th>)}<th className="p-3">{t('Notes', 'Notatki')}</th></tr></thead>
        <tbody className="divide-y divide-line">
          {d.wellness.slice(0, 30).map((w) => (
            <tr key={w.id}><td className="whitespace-nowrap p-3">{fmtDate(w.date, locale, { day: 'numeric', month: 'short' })}</td>{cols.map(([h, f]) => <td key={h} className="num p-3">{f(w)}</td>)}<td className="p-3 text-text-2">{[w.painNotes, w.injury].filter(Boolean).join(' · ')}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="p-3 text-[12px] text-text-3">{t('Scores are 1–10 as the athlete reported them. Not medical advice.', 'Oceny 1–10 według zawodnika. To nie jest porada medyczna.')}</p>
    </Card>
  );
}

function EquipmentTab({ d }: { d: AthleteData }) {
  const { t, lang } = usePrefs();
  if (!d.equipment.length) return <Empty icon={<Eye />} title={t('No equipment yet', 'Brak sprzętu')} />;
  return (
    <Card>
      <ul className="divide-y divide-line">
        {d.equipment.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-2 py-2.5 text-[14px]">
            <Badge>{label(lang, EQUIP[e.kind])}</Badge>
            <span className="min-w-0 flex-1 font-semibold">{[e.brand, e.model].filter(Boolean).join(' ')}</span>
            <span className="text-text-2">{[e.discipline, e.length ? `${e.length} cm` : '', e.radius ? `R ${e.radius} m` : ''].filter(Boolean).join(' · ')}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
