'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Cloud, CloudUpload, GitMerge, HardDrive, Minimize2, Pause, Play, RotateCcw, Server, Wifi, X } from 'lucide-react';
import { toast } from 'sonner';
import { usePrefs } from '@/lib/i18n';
import { db, storageEstimate } from '@/lib/db';
import { useCloudStatus } from '@/lib/cloud/status';
import { rt } from '@/lib/cloud/runtime';
import { checkConfigInput, hasDeviceCloudConfig, setDeviceCloudConfig } from '@/lib/cloud/config';
import {
  cancelUpload, getUploadPrefs, onWifi, pauseAllUploads, pauseUpload, queueVideoUploads, resumeUpload, setUploadPrefs,
  uploadErrorText, useUploadProgress,
} from '@/lib/cloud/media';
import { countPending, syncNow, useOtherVersion } from '@/lib/cloud/sync';
import type { Conflict, Video } from '@/lib/types';
import { fmtBytes, fmtDateTime } from '@/lib/util';
import { Badge, Button, Card, CardTitle, Field, Input, PageHeader, Progress, Switch, btnClass, useConfirm } from './ui';
import { VideoThumb } from './fields';

export function CloudView() {
  const { t, locale } = usePrefs();
  const s = useCloudStatus();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title={t('Cloud storage', 'Chmura')} subtitle={t('Sync between devices and video backup.', 'Synchronizacja między urządzeniami i kopia filmów.')} back="/" />
      <Card>
        <CardTitle icon={<Cloud />} title={t('Sync', 'Synchronizacja')} action={s.signedIn ? <Button size="sm" loading={s.syncing} onClick={() => syncNow()}>{t('Sync now', 'Synchronizuj')}</Button> : null} />
        {!s.configured ? (
          <p className="text-[14px] text-text-2">{t('No cloud project is connected to this diary yet, so everything is saved on this device only. Connect a project below, or ask the site owner to set one up.', 'Do tego dziennika nie podłączono jeszcze projektu w chmurze, więc wszystko jest zapisane tylko na tym urządzeniu. Podłącz projekt poniżej lub poproś właściciela strony.')}</p>
        ) : !s.signedIn ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px] text-text-2">{t('Sign in to keep your diary in your account and use it on all your devices.', 'Zaloguj się, aby trzymać dziennik na koncie i używać go na wszystkich urządzeniach.')}</p>
            <Link href="/account/" className={btnClass('primary', 'md')}>{t('Sign in', 'Zaloguj się')}</Link>
          </div>
        ) : (
          <div className="grid gap-2 text-[14px] sm:grid-cols-2">
            <div className="rounded-xl bg-card-2 p-3"><div className="text-[12px] text-text-3">{t('Account', 'Konto')}</div><div className="truncate font-semibold">{s.email}</div></div>
            <div className="rounded-xl bg-card-2 p-3"><div className="text-[12px] text-text-3">{t('Status', 'Stan')}</div>
              <div className="font-semibold">{!s.online ? t('Offline: changes wait on this device', 'Offline: zmiany czekają na urządzeniu') : s.syncing ? t('Syncing…', 'Synchronizacja…') : s.error ? t('Problem: ', 'Problem: ') + s.error : s.pending ? t(`${s.pending} changes waiting`, `${s.pending} zmian w kolejce`) : t('Everything is synced', 'Wszystko zsynchronizowane')}</div>
              {s.lastSync ? <div className="text-[12px] text-text-3">{t('Last sync', 'Ostatnio')}: {fmtDateTime(s.lastSync, locale)}</div> : null}
            </div>
          </div>
        )}
      </Card>
      {s.signedIn ? <Uploads /> : null}
      {s.signedIn ? <Conflicts /> : null}
      <DeviceStorage />
      <OwnProject />
    </div>
  );
}

function Uploads() {
  const { t } = usePrefs();
  const s = useCloudStatus();
  const confirm = useConfirm();
  const progress = useUploadProgress();
  const videos = useLiveQuery(() => db.videos.toArray(), [], [] as Video[]);
  const [prefs, setPrefs] = useState<{ auto: boolean; wifiOnly: boolean } | null>(null);
  useEffect(() => { getUploadPrefs().then(setPrefs); }, []);
  const st = useMemo(() => {
    const by = (x: string) => videos.filter((v) => v.cloud?.state === x);
    const done = by('done');
    return {
      queue: videos.filter((v) => v.cloud && v.cloud.state !== 'done').sort((a, b) => (a.cloud!.state === 'uploading' ? -1 : 0) - (b.cloud!.state === 'uploading' ? -1 : 0)),
      done: done.length, doneBytes: done.reduce((a, v) => a + (v.size || 0), 0),
      notUploaded: videos.filter((v) => !v.demo && !v.cloud && v.hasBlob),
      failed: by('error'),
    };
  }, [videos]);
  const cap = (rt.cfg?.storageGB ?? 1) * 1024 ** 3;
  const wifi = onWifi();
  const set = async (p: Partial<{ auto: boolean; wifiOnly: boolean }>) => { const next = { ...prefs!, ...p }; setPrefs(next); await setUploadPrefs(p); };

  const uploadAll = async () => {
    const n = st.notUploaded.length;
    if (!n) return;
    const bytes = st.notUploaded.reduce((a, v) => a + v.size, 0);
    if (!(await confirm({ title: t(`Upload ${n} videos?`, `Wysłać ${n} filmów?`), body: t(`About ${fmtBytes(bytes)}. They upload one by one and continue after a lost connection.`, `Około ${fmtBytes(bytes)}. Wysyłają się po kolei i wznawiają po utracie połączenia.`), confirm: t('Upload', 'Wyślij') }))) return;
    const q = await queueVideoUploads(st.notUploaded.map((v) => v.id));
    toast.success(t(`${q} videos added to the upload queue.`, `Dodano ${q} filmów do kolejki.`));
  };

  return (
    <Card>
      <CardTitle icon={<CloudUpload />} title={t('Video uploads', 'Wysyłanie filmów')} />
      <p className="text-[13.5px] text-text-2">{t('Videos never upload without your say-so. Upload them one by one from the player, all at once here, or turn on automatic upload.', 'Filmy nigdy nie wysyłają się bez Twojej zgody. Wyślij je pojedynczo z odtwarzacza, wszystkie naraz tutaj albo włącz wysyłanie automatyczne.')}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <div className="rounded-xl bg-card-2 p-3"><div className="text-[12px] text-text-3">{t('In the cloud', 'W chmurze')}</div><div className="num text-[18px] font-semibold">{st.done}</div><div className="text-[12px] text-text-3">{fmtBytes(st.doneBytes)}</div></div>
        <div className="rounded-xl bg-card-2 p-3"><div className="text-[12px] text-text-3">{t('Waiting or uploading', 'W kolejce')}</div><div className="num text-[18px] font-semibold">{st.queue.length}</div></div>
        <div className="rounded-xl bg-card-2 p-3"><div className="text-[12px] text-text-3">{t('Only on this device', 'Tylko na urządzeniu')}</div><div className="num text-[18px] font-semibold">{st.notUploaded.length}</div></div>
      </div>
      <div className="mt-3">
        <div className="mb-1 flex justify-between text-[12px] text-text-3"><span>{t('Cloud space used by videos', 'Miejsce zajęte przez filmy')}</span><span className="num">{fmtBytes(st.doneBytes)} / {fmtBytes(cap)}</span></div>
        <Progress value={Math.min(1, st.doneBytes / cap)} tone={st.doneBytes / cap > 0.9 ? 'bad' : undefined} />
        <p className="mt-1 text-[12px] text-text-3">{t(`Largest video file: ${rt.cfg?.maxUploadMB ?? 50} MB (set by the storage plan).`, `Największy plik filmu: ${rt.cfg?.maxUploadMB ?? 50} MB (limit planu).`)}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" disabled={!st.notUploaded.length} onClick={uploadAll}><CloudUpload className="h-4 w-4" />{t(`Upload all (${st.notUploaded.length})`, `Wyślij wszystkie (${st.notUploaded.length})`)}</Button>
        {st.queue.some((v) => v.cloud?.state === 'queued' || v.cloud?.state === 'uploading') ? <Button onClick={() => pauseAllUploads()}><Pause className="h-4 w-4" />{t('Pause all', 'Wstrzymaj wszystkie')}</Button> : null}
        {st.failed.length ? <Button onClick={async () => { for (const v of st.failed) await resumeUpload(v.id); }}><RotateCcw className="h-4 w-4" />{t(`Retry failed (${st.failed.length})`, `Ponów nieudane (${st.failed.length})`)}</Button> : null}
      </div>
      {prefs ? (
        <div className="mt-3 border-t border-line pt-2">
          <Switch checked={prefs.auto} onChange={(v) => set({ auto: v })} label={t('Upload new videos automatically', 'Wysyłaj nowe filmy automatycznie')} desc={t('Off by default. When on, every video you add on this device is queued for upload.', 'Domyślnie wyłączone. Po włączeniu każdy film dodany na tym urządzeniu trafia do kolejki.')} />
          <Switch checked={prefs.wifiOnly} onChange={(v) => set({ wifiOnly: v })} label={t('Only on Wi-Fi', 'Tylko przez Wi-Fi')}
            desc={wifi === 'unknown' ? t('This browser does not say whether you are on Wi-Fi (Safari never does), so queued videos wait until you press Upload or Resume.', 'Ta przeglądarka nie podaje, czy jesteś na Wi-Fi (Safari nigdy), więc filmy czekają, aż naciśniesz Wyślij lub Wznów.') : wifi === 'yes' ? t('You are on Wi-Fi now.', 'Jesteś teraz na Wi-Fi.') : t('You are not on Wi-Fi now: queued videos wait.', 'Nie jesteś teraz na Wi-Fi: filmy czekają.')} />
          {s.waitingForWifi ? <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-warn"><Wifi className="h-3.5 w-3.5" />{t('Waiting for Wi-Fi.', 'Czekam na Wi-Fi.')}</p> : null}
        </div>
      ) : null}
      {st.queue.length ? (
        <ul className="mt-3 divide-y divide-line">
          {st.queue.map((v) => {
            const p = progress.get(v.id);
            const state = v.cloud!.state;
            return (
              <li key={v.id} className="flex items-center gap-3 py-2.5">
                <VideoThumb v={v} className="h-12 w-20 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-medium">{v.name}</div>
                  <div className="text-[12px] text-text-3">{fmtBytes(v.size)} · {state === 'uploading' ? t('Uploading', 'Wysyłanie') : state === 'queued' ? t('Waiting', 'Czeka') : state === 'paused' ? t('Paused', 'Wstrzymane') : t('Failed', 'Błąd')}</div>
                  {state === 'uploading' ? <Progress value={p ?? 0} className="mt-1" /> : null}
                  {state === 'error' ? <div className="mt-0.5 text-[12px] text-bad">{uploadErrorText(v.cloud!.error, t)}</div> : null}
                  {state === 'error' && v.cloud!.error?.startsWith('too-big') && v.hasBlob ? <SmallerCopy v={v} /> : null}
                  {state === 'uploading' && p == null ? <div className="text-[12px] text-text-3">{t('Uploading from another device', 'Wysyłane z innego urządzenia')}</div> : null}
                </div>
                {state === 'uploading' && p != null ? <Button size="icon-sm" onClick={() => pauseUpload(v.id)} aria-label={t('Pause', 'Wstrzymaj')}><Pause className="h-4 w-4" /></Button> : null}
                {state === 'paused' || state === 'error' ? <Button size="icon-sm" onClick={() => resumeUpload(v.id)} aria-label={state === 'error' ? t('Retry', 'Ponów') : t('Resume', 'Wznów')}>{state === 'error' ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}</Button> : null}
                {state !== 'uploading' || p != null ? <Button size="icon-sm" variant="ghost" onClick={() => cancelUpload(v.id)} aria-label={t('Cancel upload', 'Anuluj wysyłanie')}><X className="h-4 w-4" /></Button> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Card>
  );
}

/** A video over the plan's largest file: make a smaller MP4 copy on this device and upload that. */
function SmallerCopy({ v }: { v: Video }) {
  const { t } = usePrefs();
  const [p, setP] = useState<number | null>(null);
  const max = rt.cfg?.maxUploadMB ?? 50;
  const go = async () => {
    setP(0);
    try {
      const { shrinkForCloud } = await import('@/lib/transcode');
      const size = await shrinkForCloud(v.id, max, setP);
      toast.success(t(`Smaller copy ready (${fmtBytes(size)}). It is uploading now; the full-quality video stays on this device.`, `Mniejsza kopia gotowa (${fmtBytes(size)}). Teraz się wysyła; film w pełnej jakości zostaje na tym urządzeniu.`));
      await resumeUpload(v.id);
    } catch (e) {
      const code = (e as { code?: string }).code;
      toast.error(code === 'too-long' ? t(`This video is too long to fit in ${max} MB, even in lower quality. Shorten it first, for example in the Photos app.`, `Ten film jest za długi, żeby zmieścić się w ${max} MB nawet w niższej jakości. Najpierw go skróć, np. w aplikacji Zdjęcia.`)
        : code === 'still-too-big' ? t(`The smaller copy is still over ${max} MB. Shorten the video first.`, `Mniejsza kopia nadal ma ponad ${max} MB. Najpierw skróć film.`)
        : t('Could not make a smaller copy on this device.', 'Nie udało się zrobić mniejszej kopii na tym urządzeniu.'));
    } finally {
      setP(null);
    }
  };
  if (p != null) return (
    <div className="mt-1">
      <div className="text-[12px] text-text-3">{t(`Making a smaller copy… ${Math.round(p * 100)}%`, `Robię mniejszą kopię… ${Math.round(p * 100)}%`)}</div>
      <Progress value={p} className="mt-1" />
    </div>
  );
  return <Button size="sm" className="mt-1.5" onClick={go}><Minimize2 className="h-4 w-4" />{t('Make a smaller copy and upload', 'Zrób mniejszą kopię i wyślij')}</Button>;
}

function Conflicts() {
  const { t, locale } = usePrefs();
  const list = useLiveQuery(() => db.conflicts.orderBy('at').reverse().toArray(), [], [] as Conflict[]);
  if (!list.length) return null;
  const name = (c: Conflict) => {
    const o = (c.local || c.remote || {}) as { name?: string; title?: string; date?: string };
    return o.name || o.title || o.date || c.key;
  };
  return (
    <Card>
      <CardTitle icon={<GitMerge />} title={t('Changes made in two places', 'Zmiany w dwóch miejscach')} sub={String(list.length)} />
      <p className="text-[13.5px] text-text-2">{t('The same item was changed on two devices before they synced. RaceDiary kept the newer change. You can switch to the other one.', 'Ten sam element zmieniono na dwóch urządzeniach przed synchronizacją. RaceDiary zachował nowszą zmianę. Możesz wybrać drugą.')}</p>
      <ul className="mt-2 divide-y divide-line">
        {list.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-medium">{name(c)} <span className="text-text-3">({c.table})</span></div>
              <div className="text-[12px] text-text-3">{fmtDateTime(c.at, locale)} · {c.kept === 'local' ? t('kept this device’s version', 'zachowano wersję z tego urządzenia') : t('kept the other device’s version', 'zachowano wersję z innego urządzenia')}</div>
            </div>
            <Button size="sm" onClick={async () => { await useOtherVersion(c.id); toast.success(t('Switched to the other version.', 'Przywrócono drugą wersję.')); }}>{t('Use the other version', 'Użyj drugiej wersji')}</Button>
            <Button size="sm" variant="ghost" onClick={async () => { await db.conflicts.delete(c.id); await countPending(); }}>{t('Keep as is', 'Zostaw')}</Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function DeviceStorage() {
  const { t } = usePrefs();
  const est = useLiveQuery(storageEstimate, []);
  const local = useLiveQuery(async () => {
    const vids = await db.videos.toArray();
    let n = 0, bytes = 0;
    for (const v of vids) if (await db.blobs.get(v.id)) { n++; bytes += v.size || 0; }
    return { n, bytes };
  }, []);
  return (
    <Card>
      <CardTitle icon={<HardDrive />} title={t('On this device', 'Na tym urządzeniu')} />
      <div className="text-[14px] text-text-2">
        {local ? t(`${local.n} videos (${fmtBytes(local.bytes)}) are stored on this device.`, `${local.n} filmów (${fmtBytes(local.bytes)}) jest zapisanych na tym urządzeniu.`) : '…'}
        {est?.usage != null && est.quota ? ' ' + t(`The browser lets RaceDiary use ${fmtBytes(est.quota)}; ${fmtBytes(est.usage)} is in use.`, `Przeglądarka pozwala RaceDiary użyć ${fmtBytes(est.quota)}; zajęte: ${fmtBytes(est.usage)}.`) : ''}
      </div>
      <p className="mt-1 text-[12.5px] text-text-3">{t('To free space, open an uploaded video and choose “Remove from this device”. It keeps playing from the cloud.', 'Aby zwolnić miejsce, otwórz wysłany film i wybierz „Usuń z tego urządzenia”. Nadal odtworzysz go z chmury.')}</p>
    </Card>
  );
}

function OwnProject() {
  const { t } = usePrefs();
  const s = useCloudStatus();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const own = typeof window !== 'undefined' && hasDeviceCloudConfig();
  const connect = async () => {
    const r = checkConfigInput(url, key);
    if (!r.ok) {
      toast.error(r.reason === 'secret' ? t('That is a secret (service_role) key. Never put it in an app: use the public anon key.', 'To klucz tajny (service_role). Nigdy nie wpisuj go w aplikacji: użyj publicznego klucza anon.')
        : r.reason === 'url' ? t('The project URL looks like https://abcd.supabase.co', 'Adres projektu wygląda tak: https://abcd.supabase.co') : t('That key looks too short.', 'Klucz wygląda na za krótki.'));
      return;
    }
    if (s.signedIn && !(await confirm({ title: t('Switch cloud project?', 'Zmienić projekt w chmurze?'), body: t('You will be signed out of the current project on this device.', 'Zostaniesz wylogowany z obecnego projektu na tym urządzeniu.'), confirm: t('Switch', 'Zmień') }))) return;
    setDeviceCloudConfig({ supabaseUrl: r.config.supabaseUrl, supabaseAnonKey: r.config.supabaseAnonKey });
    window.location.reload();
  };
  return (
    <Card>
      <CardTitle icon={<Server />} title={t('Advanced: your own cloud project', 'Zaawansowane: własny projekt w chmurze')} action={<Button size="sm" variant="ghost" onClick={() => setOpen(!open)}>{open ? t('Hide', 'Ukryj') : t('Show', 'Pokaż')}</Button>} />
      {own ? <p className="mb-2 flex items-center gap-1.5 text-[13px] text-warn"><AlertTriangle className="h-4 w-4" />{t('This device uses its own cloud project, not the site’s.', 'To urządzenie używa własnego projektu, nie projektu strony.')}</p> : null}
      {open ? (
        <div className="space-y-3">
          <p className="text-[13.5px] text-text-2">{t('Run supabase/schema.sql from the RaceDiary source in a new Supabase project, then paste the project URL and its public anon key. They are saved on this device only.', 'Uruchom supabase/schema.sql ze źródeł RaceDiary w nowym projekcie Supabase, potem wklej adres projektu i publiczny klucz anon. Zapisują się tylko na tym urządzeniu.')}</p>
          <Field label={t('Project URL', 'Adres projektu')}><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://abcd.supabase.co" inputMode="url" autoCapitalize="none" /></Field>
          <Field label={t('Public anon key', 'Publiczny klucz anon')} hint={t('Never the service_role key.', 'Nigdy klucz service_role.')}><Input value={key} onChange={(e) => setKey(e.target.value)} autoCapitalize="none" autoComplete="off" /></Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={connect}>{t('Connect', 'Połącz')}</Button>
            {own ? <Button onClick={() => { setDeviceCloudConfig(null); window.location.reload(); }}>{t('Use the site’s project again', 'Wróć do projektu strony')}</Button> : null}
          </div>
        </div>
      ) : null}
      {!open && s.configured && !own ? <Badge tone="gray">{t('Using the site’s cloud project', 'Używa projektu strony')}</Badge> : null}
    </Card>
  );
}
