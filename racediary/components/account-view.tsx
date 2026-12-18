'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { CheckCircle2, Cloud, KeyRound, Laptop, LogOut, Mail, ShieldCheck, Smartphone, Trash2, UserCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { Factor } from '@supabase/supabase-js';
import { usePrefs } from '@/lib/i18n';
import { useCloudStatus, setCloudStatus } from '@/lib/cloud/status';
import { rt } from '@/lib/cloud/runtime';
import { authSettings, getRemember, setRemember } from '@/lib/cloud/client';
import { deleteAccount, listDevices, resolveMerge, signOutCloud, signOutRisk, syncNow } from '@/lib/cloud/sync';
import { exportJson } from '@/lib/export';
import { BASE, fmtDateTime } from '@/lib/util';
import { Badge, Button, Card, CardTitle, Field, Input, PageHeader, Segmented, Sheet, Spinner, Switch, btnClass, useConfirm } from './ui';

const siteUrl = (path: string) => `${window.location.origin}${BASE}${path}`;

/** Supabase messages in plain words. */
function authError(e: unknown, t: (en: string, pl: string) => string): string {
  const m = (e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e)).toLowerCase();
  if (m.includes('invalid login credentials')) return t('The email or password is wrong.', 'Błędny e-mail lub hasło.');
  if (m.includes('email not confirmed')) return t('Confirm your email first: open the link we sent you.', 'Najpierw potwierdź e-mail: otwórz link, który wysłaliśmy.');
  if (m.includes('already registered') || m.includes('already been registered')) return t('An account with this email already exists. Sign in instead.', 'Konto z tym e-mailem już istnieje. Zaloguj się.');
  if (m.includes('password should be') || m.includes('weak')) return t('Choose a longer password with letters and numbers.', 'Wybierz dłuższe hasło z literami i cyframi.');
  if (m.includes('rate limit') || m.includes('too many')) return t('Too many attempts. Wait a minute and try again.', 'Zbyt wiele prób. Odczekaj minutę i spróbuj ponownie.');
  if (m.includes('provider is not enabled') || m.includes('unsupported provider')) return t('This sign-in method is not switched on for this diary yet.', 'Ta metoda logowania nie jest jeszcze włączona.');
  if (m.includes('invalid totp') || m.includes('invalid code') || m.includes('expired')) return t('That code is wrong or expired. Use the newest code from your app.', 'Kod jest błędny lub wygasł. Użyj najnowszego kodu z aplikacji.');
  if (m.includes('failed to fetch') || m.includes('network')) return t('No connection to the cloud. Check your internet.', 'Brak połączenia z chmurą. Sprawdź internet.');
  if (m.includes('same password') || m.includes('different from the old')) return t('The new password must be different from the old one.', 'Nowe hasło musi się różnić od starego.');
  return t('Something went wrong: ', 'Coś poszło nie tak: ') + m;
}

export function AccountView() {
  const { t } = usePrefs();
  const s = useCloudStatus();
  let body: ReactNode;
  if (!s.ready) body = <div className="flex justify-center py-16"><Spinner /></div>;
  else if (!s.configured) body = <NotConfigured />;
  else if (s.recovery) body = <NewPassword />;
  else if (s.mfaNeeded) body = <MfaChallenge />;
  else if (s.needsMerge) body = <MergeChoice n={s.needsMerge} />;
  else if (!s.signedIn) body = <SignInOrUp />;
  else body = <SignedIn />;
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PageHeader title={t('My account', 'Moje konto')} subtitle={t('One private diary, on all your devices.', 'Jeden prywatny dziennik na wszystkich urządzeniach.')} back="/" />
      {s.signedOutElsewhere && !s.signedIn ? (
        <div className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-[14px]">{t('You were signed out on this device (for example by “Log out everywhere”). Sign in again to keep syncing.', 'Wylogowano Cię na tym urządzeniu (np. przez „Wyloguj wszędzie”). Zaloguj się ponownie, aby dalej synchronizować.')}</div>
      ) : null}
      {body}
    </div>
  );
}

function NotConfigured() {
  const { t } = usePrefs();
  return (
    <Card>
      <CardTitle icon={<Cloud />} title={t('Accounts are not switched on yet', 'Konta nie są jeszcze włączone')} />
      <p className="text-[14px] text-text-2">{t('This copy of RaceDiary is not connected to a cloud project yet, so there is nothing to sign in to. Your diary is saved on this device and works fully offline.', 'Ta kopia RaceDiary nie jest jeszcze połączona z projektem w chmurze, więc nie ma gdzie się zalogować. Dziennik jest zapisany na tym urządzeniu i działa w pełni offline.')}</p>
      <p className="mt-2 text-[14px] text-text-2">{t('Accounts, sync between devices and video backup start working as soon as the site owner connects a Supabase project. You can also connect your own project under Cloud storage.', 'Konta, synchronizacja i kopia filmów zaczną działać, gdy właściciel strony podłączy projekt Supabase. Możesz też podłączyć własny projekt w zakładce Chmura.')}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/cloud/" className={btnClass('secondary', 'md')}>{t('Cloud storage', 'Chmura')}</Link>
        <Link href="/settings/" className={btnClass('ghost', 'md')}>{t('Back up this device', 'Kopia zapasowa')}</Link>
      </div>
    </Card>
  );
}

function OAuthButtons() {
  const { t } = usePrefs();
  const [prov, setProv] = useState<{ google: boolean; apple: boolean } | null | undefined>(undefined);
  useEffect(() => { if (rt.cfg) authSettings(rt.cfg).then(setProv); }, []);
  const go = async (provider: 'google' | 'apple') => {
    const { error } = await rt.sb!.auth.signInWithOAuth({ provider, options: { redirectTo: siteUrl('/account/') } });
    if (error) toast.error(authError(error, t));
  };
  // When the project's settings can't be read, both buttons stay on and Supabase explains if one is off.
  const on = (p: 'google' | 'apple') => prov === undefined || prov === null || prov[p];
  return (
    <div className="space-y-2">
      <Button className="w-full" disabled={!on('google')} onClick={() => go('google')}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" /><path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.7-4.9H1.3v3.1A12 12 0 0 0 12 24z" /><path fill="#FBBC05" d="M5.3 14.4a7.2 7.2 0 0 1 0-4.7V6.6H1.3a12 12 0 0 0 0 10.9l4-3.1z" /><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c1-2.9 3.6-4.9 6.7-4.9z" /></svg>
        {t('Continue with Google', 'Kontynuuj z Google')}
      </Button>
      <Button className="w-full" disabled={!on('apple')} onClick={() => go('apple')}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden fill="currentColor"><path d="M16.4 12.6c0-2.5 2.1-3.7 2.2-3.8a4.7 4.7 0 0 0-3.7-2c-1.6-.2-3.1.9-3.9.9s-2-.9-3.4-.9a5 5 0 0 0-4.2 2.6c-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6s1.8-.8 3.3-.8 2 .8 3.4.8 2.3-1.3 3.1-2.5a11 11 0 0 0 1.4-2.9 4.5 4.5 0 0 1-2.7-4.2zM13.9 5.2A4.5 4.5 0 0 0 15 1.9a4.6 4.6 0 0 0-3 1.5 4.3 4.3 0 0 0-1.1 3.2 3.8 3.8 0 0 0 3-1.4z" /></svg>
        {t('Continue with Apple', 'Kontynuuj z Apple')}
      </Button>
      {prov && (!prov.google || !prov.apple) ? (
        <p className="text-center text-[12px] text-text-3">{t('Greyed out: not switched on for this diary yet. Email and password always work.', 'Wyszarzone: jeszcze niewłączone. E-mail i hasło działają zawsze.')}</p>
      ) : null}
    </div>
  );
}

function SignInOrUp() {
  const { t } = usePrefs();
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [remember, setRem] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<'confirm' | 'reset' | null>(null);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  useEffect(() => { setRem(getRemember()); }, []);
  const sb = rt.sb!;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const em = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(em)) { toast.error(t('Type a valid email address.', 'Wpisz poprawny adres e-mail.')); return; }
    setBusy(true);
    try {
      if (mode === 'forgot') {
        const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: siteUrl('/account/') });
        if (error) throw error;
        setSent('reset');
        return;
      }
      if (pw.length < 8) { toast.error(t('The password needs at least 8 characters.', 'Hasło musi mieć co najmniej 8 znaków.')); return; }
      setRemember(remember);
      if (mode === 'in') {
        const { error } = await sb.auth.signInWithPassword({ email: em, password: pw });
        if (error) { if (/not confirmed/i.test(error.message)) setNeedsConfirm(true); throw error; }
        toast.success(t('Signed in.', 'Zalogowano.'));
      } else {
        if (pw !== pw2) { toast.error(t('The two passwords are different.', 'Hasła się różnią.')); return; }
        const { data, error } = await sb.auth.signUp({ email: em, password: pw, options: { emailRedirectTo: siteUrl('/account/') } });
        if (error) throw error;
        // With email confirmation on, Supabase returns a user without identities when the email is already registered.
        if (data.user && (data.user.identities?.length ?? 1) === 0) { toast.error(t('An account with this email already exists. Sign in, or reset the password.', 'Konto z tym e-mailem już istnieje. Zaloguj się lub zresetuj hasło.')); setMode('in'); return; }
        if (!data.session) setSent('confirm');
        else toast.success(t('Account created.', 'Konto założone.'));
      }
    } catch (err) {
      toast.error(authError(err, t));
    } finally { setBusy(false); }
  };
  const resend = async () => {
    const { error } = await sb.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: siteUrl('/account/') } });
    if (error) toast.error(authError(error, t)); else toast.success(t('Sent again. Check your inbox and spam folder.', 'Wysłano ponownie. Sprawdź skrzynkę i folder spam.'));
  };

  if (sent) {
    return (
      <Card className="text-center">
        <Mail className="mx-auto mb-2 h-8 w-8 text-accent" />
        <p className="text-[16px] font-semibold">{t('Check your email', 'Sprawdź skrzynkę e-mail')}</p>
        <p className="mt-1 text-[14px] text-text-2">{sent === 'confirm'
          ? t(`We sent a link to ${email.trim()}. Open it to confirm your account, then sign in.`, `Wysłaliśmy link na ${email.trim()}. Otwórz go, aby potwierdzić konto, a potem się zaloguj.`)
          : t(`If ${email.trim()} has an account, a link to choose a new password is on its way.`, `Jeśli ${email.trim()} ma konto, wysłaliśmy link do ustawienia nowego hasła.`)}</p>
        <div className="mt-4 flex justify-center gap-2">
          {sent === 'confirm' ? <Button onClick={resend}>{t('Send again', 'Wyślij ponownie')}</Button> : null}
          <Button variant="primary" onClick={() => { setSent(null); setMode('in'); }}>{t('Back to sign in', 'Wróć do logowania')}</Button>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      {mode !== 'forgot' ? (
        <Segmented className="mb-4 w-full" value={mode} onChange={(v) => setMode(v)} options={[{ value: 'in', label: t('Sign in', 'Zaloguj się') }, { value: 'up', label: t('Create account', 'Załóż konto') }]} />
      ) : <p className="mb-3 text-[16px] font-semibold">{t('Reset your password', 'Zresetuj hasło')}</p>}
      {mode !== 'forgot' ? <><OAuthButtons /><div className="my-4 flex items-center gap-3 text-[12px] text-text-3"><span className="h-px flex-1 bg-line" />{t('or with email', 'lub e-mailem')}<span className="h-px flex-1 bg-line" /></div></> : null}
      <form onSubmit={submit} className="space-y-3">
        <Field label={t('Email', 'E-mail')}><Input type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        {mode !== 'forgot' ? (
          <Field label={t('Password', 'Hasło')} hint={mode === 'up' ? t('At least 8 characters.', 'Co najmniej 8 znaków.') : undefined}>
            <Input type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8} />
          </Field>
        ) : null}
        {mode === 'up' ? <Field label={t('Password again', 'Powtórz hasło')}><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required minLength={8} /></Field> : null}
        {mode !== 'forgot' ? <Switch checked={remember} onChange={setRem} label={t('Remember me on this device', 'Zapamiętaj mnie na tym urządzeniu')} desc={t('Off: you are signed out when the browser closes.', 'Wyłączone: wylogowanie po zamknięciu przeglądarki.')} /> : null}
        <Button type="submit" variant="primary" className="w-full" loading={busy}>
          {mode === 'in' ? t('Sign in', 'Zaloguj się') : mode === 'up' ? t('Create account', 'Załóż konto') : t('Send reset link', 'Wyślij link')}
        </Button>
      </form>
      <div className="mt-3 flex flex-wrap justify-between gap-2 text-[13px]">
        {mode === 'in' ? <button type="button" className="text-accent" onClick={() => setMode('forgot')}>{t('Forgot password?', 'Nie pamiętasz hasła?')}</button> : null}
        {mode === 'forgot' ? <button type="button" className="text-accent" onClick={() => setMode('in')}>{t('Back to sign in', 'Wróć do logowania')}</button> : null}
        {needsConfirm ? <button type="button" className="text-accent" onClick={resend}>{t('Send the confirmation email again', 'Wyślij ponownie e-mail potwierdzający')}</button> : null}
      </div>
      <p className="mt-4 text-[12.5px] text-text-3">{t('Your diary is private: only you can see it, and coaches you invite see only what you choose.', 'Twój dziennik jest prywatny: widzisz go tylko Ty, a zaproszeni trenerzy tylko to, co wybierzesz.')}</p>
    </Card>
  );
}

function NewPassword() {
  const { t } = usePrefs();
  const router = useRouter();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) { toast.error(t('The password needs at least 8 characters.', 'Hasło musi mieć co najmniej 8 znaków.')); return; }
    if (pw !== pw2) { toast.error(t('The two passwords are different.', 'Hasła się różnią.')); return; }
    setBusy(true);
    const { error } = await rt.sb!.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) { toast.error(authError(error, t)); return; }
    setCloudStatus({ recovery: false });
    history.replaceState(null, '', window.location.pathname);
    toast.success(t('New password saved.', 'Zapisano nowe hasło.'));
    router.push('/account/');
  };
  return (
    <Card>
      <CardTitle icon={<KeyRound />} title={t('Choose a new password', 'Ustaw nowe hasło')} />
      <form onSubmit={submit} className="space-y-3">
        <Field label={t('New password', 'Nowe hasło')}><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={8} required /></Field>
        <Field label={t('New password again', 'Powtórz nowe hasło')}><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} minLength={8} required /></Field>
        <Button type="submit" variant="primary" className="w-full" loading={busy}>{t('Save password', 'Zapisz hasło')}</Button>
      </form>
    </Card>
  );
}

function MfaChallenge() {
  const { t } = usePrefs();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data, error } = await rt.sb!.auth.mfa.listFactors();
      if (error) throw error;
      const f = data.totp.find((x) => x.status === 'verified');
      if (!f) throw new Error('No authenticator found');
      const r = await rt.sb!.auth.mfa.challengeAndVerify({ factorId: f.id, code: code.replace(/\s/g, '') });
      if (r.error) throw r.error;
      toast.success(t('Verified.', 'Zweryfikowano.'));
    } catch (err) { toast.error(authError(err, t)); } finally { setBusy(false); }
  };
  return (
    <Card>
      <CardTitle icon={<ShieldCheck />} title={t('Enter your 6-digit code', 'Wpisz 6-cyfrowy kod')} />
      <p className="mb-3 text-[14px] text-text-2">{t('Two-step verification is on. Open your authenticator app and type the code for RaceDiary.', 'Weryfikacja dwuetapowa jest włączona. Otwórz aplikację uwierzytelniającą i wpisz kod RaceDiary.')}</p>
      <form onSubmit={submit} className="space-y-3">
        <Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" className="num text-center text-[22px] tracking-[0.3em]" aria-label={t('Code', 'Kod')} />
        <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={code.replace(/\D/g, '').length < 6}>{t('Verify', 'Zweryfikuj')}</Button>
      </form>
      <button type="button" className="mt-3 text-[13px] text-text-3" onClick={() => signOutCloud('local')}>{t('Use another account', 'Użyj innego konta')}</button>
    </Card>
  );
}

function MergeChoice({ n }: { n: number }) {
  const { t } = usePrefs();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const run = async (c: 'add' | 'fresh') => {
    if (c === 'fresh' && !(await confirm({ title: t('Remove this device’s diary?', 'Usunąć dziennik z tego urządzenia?'), body: t(`The ${n} items on this device are deleted here and are not added to your account. Make a backup first if you want to keep them.`, `${n} elementów na tym urządzeniu zostanie usuniętych i nie trafi na konto. Najpierw zrób kopię, jeśli chcesz je zachować.`), confirm: t('Remove', 'Usuń'), danger: true }))) return;
    setBusy(true);
    try { await resolveMerge(c); toast.success(c === 'add' ? t('Added to your account. Syncing now.', 'Dodano do konta. Trwa synchronizacja.') : t('Done. Your account’s diary is loading.', 'Gotowe. Wczytuję dziennik z konta.')); }
    finally { setBusy(false); }
  };
  return (
    <Card>
      <CardTitle icon={<Smartphone />} title={t('This device already has a diary', 'To urządzenie ma już dziennik')} />
      <p className="text-[14px] text-text-2">{t(`There are ${n} items (training days, runs, notes…) on this device that are not in your account yet. What should happen to them?`, `Na tym urządzeniu jest ${n} elementów (treningi, przejazdy, notatki…), których nie ma jeszcze na koncie. Co z nimi zrobić?`)}</p>
      <p className="mt-2 text-[13px] text-text-3">{t('Videos are not uploaded now: you choose that later, video by video or all at once.', 'Filmy nie są teraz wysyłane: zdecydujesz o tym później, pojedynczo lub wszystkie naraz.')}</p>
      <div className="mt-4 grid gap-2">
        <Button variant="primary" loading={busy} onClick={() => run('add')}>{t('Add them to my account', 'Dodaj je do mojego konta')}</Button>
        <Button onClick={async () => { const r = await exportJson(true); toast.success(t(`Backup saved (${r.name}).`, `Zapisano kopię (${r.name}).`)); }}>{t('Download a backup first', 'Najpierw pobierz kopię')}</Button>
        <Button variant="ghost" className="text-bad" disabled={busy} onClick={() => run('fresh')}>{t('Remove them from this device', 'Usuń je z tego urządzenia')}</Button>
      </div>
    </Card>
  );
}

function SignedIn() {
  const { t, locale } = usePrefs();
  const router = useRouter();
  const confirm = useConfirm();
  const s = useCloudStatus();
  const [remember, setRem] = useState(true);
  const [pwOpen, setPwOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  useEffect(() => { setRem(getRemember()); }, []);

  const signOut = async () => {
    const risk = await signOutRisk();
    const lines = [t('Your diary stays in your account. This device’s copy is removed so the next person can’t see it.', 'Dziennik zostaje na koncie. Kopia na tym urządzeniu zostanie usunięta, żeby nikt inny jej nie zobaczył.')];
    if (risk.unsent) lines.push(t(`${risk.unsent} changes have not reached the cloud yet and will be lost.`, `${risk.unsent} zmian nie dotarło jeszcze do chmury i zostanie utraconych.`));
    if (risk.localOnlyVideos) lines.push(t(`${risk.localOnlyVideos} videos are only on this device and will be deleted. Upload them first under Cloud storage.`, `${risk.localOnlyVideos} filmów jest tylko na tym urządzeniu i zostanie usuniętych. Najpierw wyślij je w zakładce Chmura.`));
    if (!(await confirm({ title: t('Sign out on this device?', 'Wylogować na tym urządzeniu?'), body: lines.join(' '), confirm: t('Sign out', 'Wyloguj'), danger: !!(risk.unsent || risk.localOnlyVideos) }))) return;
    await signOutCloud('local');
    toast.success(t('Signed out.', 'Wylogowano.'));
    router.push('/');
  };

  return (
    <>
      <Card>
        <div className="flex items-center gap-3">
          <UserCircle className="h-10 w-10 text-accent" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[16px] font-semibold">{s.email}</div>
            <div className="mt-0.5 flex flex-wrap gap-1.5">
              {s.emailConfirmed ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" />{t('Email confirmed', 'E-mail potwierdzony')}</Badge> : <Badge tone="gold">{t('Email not confirmed', 'E-mail niepotwierdzony')}</Badge>}
            </div>
          </div>
        </div>
        <div className="mt-4 rounded-xl bg-card-2 p-3 text-[14px]">
          <div className="flex items-center justify-between gap-2">
            <span>{s.syncing ? t('Syncing…', 'Synchronizacja…') : s.error ? t('Sync problem: ', 'Problem z synchronizacją: ') + s.error : s.pending ? t(`${s.pending} changes waiting to sync`, `${s.pending} zmian czeka na synchronizację`) : t('Everything is synced', 'Wszystko zsynchronizowane')}</span>
            <Button size="sm" onClick={() => syncNow()} loading={s.syncing}>{t('Sync now', 'Synchronizuj')}</Button>
          </div>
          {s.lastSync ? <div className="mt-1 text-[12px] text-text-3">{t('Last sync', 'Ostatnia synchronizacja')}: {fmtDateTime(s.lastSync, locale)}</div> : null}
          <Link href="/cloud/" className="mt-2 inline-block text-[13px] font-semibold text-accent">{t('Cloud storage and video uploads', 'Chmura i wysyłanie filmów')}</Link>
        </div>
        <div className="mt-3 border-t border-line pt-3">
          <Switch checked={remember} onChange={async (v) => { setRem(v); setRemember(v); await rt.sb!.auth.refreshSession(); }} label={t('Remember me on this device', 'Zapamiętaj mnie na tym urządzeniu')} desc={t('Off: you are signed out when the browser closes.', 'Wyłączone: wylogowanie po zamknięciu przeglądarki.')} />
        </div>
      </Card>

      <Card>
        <CardTitle icon={<KeyRound />} title={t('Password', 'Hasło')} action={<Button size="sm" onClick={() => setPwOpen(true)}>{t('Change', 'Zmień')}</Button>} />
        <p className="text-[13.5px] text-text-2">{t('Signed in with Google or Apple? You can still add a password here.', 'Logujesz się przez Google lub Apple? Możesz też dodać tu hasło.')}</p>
      </Card>
      <ChangePassword open={pwOpen} onClose={() => setPwOpen(false)} />

      <TwoStep />
      <Devices />

      <Card>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button onClick={signOut}><LogOut className="h-4 w-4" />{t('Sign out', 'Wyloguj')}</Button>
          <Button variant="ghost" className="text-bad" onClick={() => setDelOpen(true)}><Trash2 className="h-4 w-4" />{t('Delete my account', 'Usuń moje konto')}</Button>
        </div>
      </Card>
      <DeleteAccount open={delOpen} onClose={() => setDelOpen(false)} />
    </>
  );
}

function ChangePassword({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = usePrefs();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (pw.length < 8) { toast.error(t('The password needs at least 8 characters.', 'Hasło musi mieć co najmniej 8 znaków.')); return; }
    if (pw !== pw2) { toast.error(t('The two passwords are different.', 'Hasła się różnią.')); return; }
    setBusy(true);
    const { error } = await rt.sb!.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) { toast.error(authError(error, t)); return; }
    toast.success(t('Password changed.', 'Hasło zmienione.'));
    setPw(''); setPw2(''); onClose();
  };
  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }} title={t('Change password', 'Zmień hasło')} size="sm"
      footer={<><Button onClick={onClose}>{t('Cancel', 'Anuluj')}</Button><Button variant="primary" loading={busy} onClick={submit}>{t('Save', 'Zapisz')}</Button></>}>
      <div className="space-y-3">
        <Field label={t('New password', 'Nowe hasło')}><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Field label={t('New password again', 'Powtórz nowe hasło')}><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}

function TwoStep() {
  const { t } = usePrefs();
  const confirm = useConfirm();
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => { const { data } = await rt.sb!.auth.mfa.listFactors(); setFactors(data?.totp ?? []); };
  useEffect(() => { void load(); }, []);
  const verified = factors?.find((f) => f.status === 'verified');

  const start = async () => {
    setBusy(true);
    try {
      // Leftovers from an unfinished set-up block a new one.
      for (const f of (await rt.sb!.auth.mfa.listFactors()).data?.all ?? []) if (f.status !== 'verified') await rt.sb!.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await rt.sb!.auth.mfa.enroll({ factorType: 'totp', friendlyName: `RaceDiary ${new Date().toISOString().slice(0, 10)}` });
      if (error) throw error;
      setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    } catch (e) { toast.error(authError(e, t)); } finally { setBusy(false); }
  };
  const finish = async () => {
    if (!enroll) return;
    setBusy(true);
    const { error } = await rt.sb!.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: code.replace(/\s/g, '') });
    setBusy(false);
    if (error) { toast.error(authError(error, t)); return; }
    toast.success(t('Two-step verification is on.', 'Weryfikacja dwuetapowa włączona.'));
    setEnroll(null); setCode(''); await load();
  };
  const off = async () => {
    if (!verified || !(await confirm({ title: t('Turn off two-step verification?', 'Wyłączyć weryfikację dwuetapową?'), body: t('Signing in will only need your password again.', 'Do logowania znowu wystarczy samo hasło.'), confirm: t('Turn off', 'Wyłącz'), danger: true }))) return;
    const { error } = await rt.sb!.auth.mfa.unenroll({ factorId: verified.id });
    if (error) { toast.error(authError(error, t)); return; }
    await rt.sb!.auth.refreshSession();
    toast.success(t('Two-step verification is off.', 'Weryfikacja dwuetapowa wyłączona.'));
    await load();
  };

  return (
    <Card>
      <CardTitle icon={<ShieldCheck />} title={t('Two-step verification', 'Weryfikacja dwuetapowa')} sub={t('Optional', 'Opcjonalna')}
        action={factors === null ? <Spinner /> : verified ? <Badge tone="green">{t('On', 'Włączona')}</Badge> : <Badge tone="gray">{t('Off', 'Wyłączona')}</Badge>} />
      <p className="text-[13.5px] text-text-2">{t('After your password, sign-in also asks for a code from an authenticator app (Google Authenticator, 1Password, Apple Passwords…).', 'Po haśle logowanie wymaga też kodu z aplikacji uwierzytelniającej (Google Authenticator, 1Password, Hasła Apple…).')}</p>
      {enroll ? (
        <div className="mt-3 space-y-3">
          <p className="text-[14px]">{t('1. Scan this QR code with your authenticator app.', '1. Zeskanuj ten kod QR w aplikacji uwierzytelniającej.')}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enroll.qr} alt={t('QR code for your authenticator app', 'Kod QR dla aplikacji uwierzytelniającej')} className="mx-auto h-48 w-48 rounded-xl bg-white p-2" />
          <p className="text-[12.5px] text-text-3">{t('Can’t scan? Type this key:', 'Nie możesz zeskanować? Wpisz ten klucz:')} <code className="break-all text-text-2">{enroll.secret}</code></p>
          <p className="text-[14px]">{t('2. Type the 6-digit code it shows.', '2. Wpisz 6-cyfrowy kod z aplikacji.')}</p>
          <Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" className="num text-center text-[20px] tracking-[0.3em]" aria-label={t('Code', 'Kod')} />
          <div className="flex gap-2"><Button onClick={() => setEnroll(null)}>{t('Cancel', 'Anuluj')}</Button><Button variant="primary" loading={busy} disabled={code.replace(/\D/g, '').length < 6} onClick={finish}>{t('Turn on', 'Włącz')}</Button></div>
        </div>
      ) : (
        <div className="mt-3">{verified ? <Button variant="ghost" className="text-bad" onClick={off}>{t('Turn off', 'Wyłącz')}</Button> : <Button loading={busy} onClick={start}>{t('Set up', 'Skonfiguruj')}</Button>}</div>
      )}
    </Card>
  );
}

function Devices() {
  const { t, locale } = usePrefs();
  const router = useRouter();
  const confirm = useConfirm();
  const [list, setList] = useState<Awaited<ReturnType<typeof listDevices>> | null>(null);
  const load = () => listDevices().then(setList).catch(() => setList([]));
  useEffect(() => { void load(); }, []);
  const others = async () => {
    if (!(await confirm({ title: t('Log out of all other devices?', 'Wylogować wszystkie inne urządzenia?'), body: t('Every other phone, tablet and computer is signed out. This one stays signed in.', 'Wszystkie inne telefony, tablety i komputery zostaną wylogowane. To urządzenie pozostanie zalogowane.'), confirm: t('Log out others', 'Wyloguj inne') }))) return;
    try { await signOutCloud('others'); toast.success(t('Other devices are signed out.', 'Inne urządzenia wylogowane.')); void load(); } catch (e) { toast.error(authError(e, t)); }
  };
  const everywhere = async () => {
    const risk = await signOutRisk();
    if (!(await confirm({ title: t('Log out everywhere?', 'Wylogować wszędzie?'), body: t('Every device is signed out, this one too. Use it if you lost a phone.', 'Wszystkie urządzenia zostaną wylogowane, także to. Użyj, jeśli zgubisz telefon.') + (risk.localOnlyVideos ? ' ' + t(`${risk.localOnlyVideos} videos only on this device will be deleted.`, `${risk.localOnlyVideos} filmów tylko na tym urządzeniu zostanie usuniętych.`) : ''), confirm: t('Log out everywhere', 'Wyloguj wszędzie'), danger: true }))) return;
    try { await signOutCloud('global'); toast.success(t('Signed out everywhere.', 'Wylogowano wszędzie.')); router.push('/'); } catch (e) { toast.error(authError(e, t)); }
  };
  return (
    <Card>
      <CardTitle icon={<Laptop />} title={t('Devices', 'Urządzenia')} sub={t('Where you are signed in', 'Gdzie jesteś zalogowany')} />
      {list === null ? <Spinner /> : !list.length ? <p className="text-[13.5px] text-text-3">{t('No devices listed yet.', 'Brak urządzeń.')}</p> : (
        <ul className="divide-y divide-line">
          {list.map((d) => (
            <li key={d.id} className="flex items-center gap-3 py-2.5">
              {/iPhone|Android/.test(d.name || '') ? <Smartphone className="h-5 w-5 text-text-3" /> : <Laptop className="h-5 w-5 text-text-3" />}
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14.5px] font-medium">{d.name || t('Device', 'Urządzenie')}</div>
                <div className="text-[12px] text-text-3">{t('Last active', 'Ostatnio aktywne')}: {fmtDateTime(Date.parse(d.last_seen), locale)}</div>
              </div>
              {d.current ? <Badge tone="blue">{t('This device', 'To urządzenie')}</Badge> : null}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Button onClick={others}>{t('Log out other devices', 'Wyloguj inne urządzenia')}</Button>
        <Button variant="ghost" className="text-bad" onClick={everywhere}>{t('Log out everywhere', 'Wyloguj wszędzie')}</Button>
      </div>
      <p className="mt-2 text-[12px] text-text-3">{t('To remove one device: log out the others, then sign in again on the ones you keep.', 'Aby usunąć jedno urządzenie: wyloguj inne, a potem zaloguj się ponownie na tych, które zostawiasz.')}</p>
    </Card>
  );
}

function DeleteAccount({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, lang } = usePrefs();
  const router = useRouter();
  const word = lang === 'pl' ? 'USUŃ' : 'DELETE';
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await deleteAccount();
      toast.success(t('Your account and all its data are deleted.', 'Konto i wszystkie dane zostały usunięte.'));
      onClose(); router.push('/');
    } catch (e) { toast.error(authError(e, t)); } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }} title={t('Delete my account', 'Usuń moje konto')} size="sm"
      description={t('This deletes your account, every diary entry, video and photo in the cloud, and this device’s copy. It cannot be undone.', 'Usuwa konto, wszystkie wpisy, filmy i zdjęcia w chmurze oraz kopię na tym urządzeniu. Tego nie można cofnąć.')}
      footer={<><Button onClick={onClose}>{t('Cancel', 'Anuluj')}</Button><Button variant="danger" loading={busy} disabled={typed.trim().toUpperCase() !== word} onClick={run}>{t('Delete forever', 'Usuń na zawsze')}</Button></>}>
      <div className="space-y-3">
        <Button onClick={async () => { const r = await exportJson(true); toast.success(t(`Backup saved (${r.name}).`, `Zapisano kopię (${r.name}).`)); }}>{t('Download a backup first', 'Najpierw pobierz kopię')}</Button>
        <Field label={t(`Type ${word} to confirm`, `Wpisz ${word}, aby potwierdzić`)}><Input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" /></Field>
      </div>
    </Sheet>
  );
}
