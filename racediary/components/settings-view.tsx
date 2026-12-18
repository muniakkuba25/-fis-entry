'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Cloud, Database, Download, FileJson, FileSpreadsheet, FileText, HardDrive, Languages, LayoutTemplate, Moon, Shield, Smartphone, Sparkles, Sun, Trash2, Upload, UserCircle } from 'lucide-react';
import { toast } from 'sonner';
import { usePrefs } from '@/lib/i18n';
import { askPersistentStorage, db, storageEstimate } from '@/lib/db';
import { loadDemo, removeDemo } from '@/lib/demo';
import { deleteEverything, exportCsv, exportJson, importJson } from '@/lib/export';
import { useCloudStatus } from '@/lib/cloud/status';
import { fmtBytes, fmtDate } from '@/lib/util';
import { Badge, Button, Card, CardTitle, PageHeader, Segmented, Switch, useConfirm } from './ui';

export function SettingsView() {
  const { t, lang, setLang, theme, setTheme, locale } = usePrefs();
  const confirm = useConfirm();
  const cloud = useCloudStatus();
  const [est, setEst] = useState<{ usage?: number; quota?: number; persisted?: boolean }>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [withMedia, setWithMedia] = useState(true);
  const file = useRef<HTMLInputElement>(null);
  const counts = useLiveQuery(async () => {
    const [sessions, videos, demoS, demoV, templates] = await Promise.all([
      db.sessions.count(), db.videos.count(), db.sessions.filter((s) => !!s.demo).count(), db.videos.filter((v) => !!v.demo).count(), db.templates.toArray(),
    ]);
    const vids = await db.videos.toArray();
    return { sessions, videos, demo: demoS + demoV, demoS, templates, videoBytes: vids.reduce((a, v) => a + (v.hasBlob ? v.size : 0), 0) };
  }, []);
  const refresh = () => storageEstimate().then(setEst);
  useEffect(() => { refresh(); }, [counts?.videos]);

  const run = async (key: string, fn: () => Promise<void>) => { setBusy(key); try { await fn(); } catch (e) { toast.error(String((e as Error)?.message || e)); } finally { setBusy(null); } };
  const standalone = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title={t('Settings', 'Ustawienia')} />

      <Card>
        <CardTitle icon={<Languages />} title={t('Language and look', 'Język i wygląd')} />
        <div className="flex flex-wrap items-center justify-between gap-3 py-1.5">
          <span className="text-[15px]">{t('Language', 'Język')}</span>
          <Segmented value={lang} onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'pl', label: 'Polski' }]} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 py-1.5">
          <span className="text-[15px]">{t('Theme', 'Motyw')}</span>
          <Segmented value={theme} onChange={setTheme} options={[{ value: 'dark', label: <span className="inline-flex items-center gap-1.5"><Moon className="h-3.5 w-3.5" />{t('Dark', 'Ciemny')}</span> }, { value: 'light', label: <span className="inline-flex items-center gap-1.5"><Sun className="h-3.5 w-3.5" />{t('Light', 'Jasny')}</span> }]} />
        </div>
        <p className="text-[12.5px] text-text-3">{t('Dates and times follow your device’s time zone.', 'Daty i godziny są w strefie czasowej urządzenia.')} ({Intl.DateTimeFormat().resolvedOptions().timeZone})</p>
      </Card>

      <Card>
        <CardTitle icon={<UserCircle />} title={t('Account and cloud', 'Konto i chmura')} />
        <p className="text-[14px] text-text-2">
          {cloud.signedIn ? t(`Signed in as ${cloud.email}. Your diary syncs to your account.`, `Zalogowano jako ${cloud.email}. Dziennik synchronizuje się z kontem.`)
            : cloud.configured ? t('Sign in to keep your diary in your account and use it on all your devices.', 'Zaloguj się, aby trzymać dziennik na koncie i używać go na wszystkich urządzeniach.')
            : t('Right now your diary is saved only on this device. Accounts and cloud sync need a one-time setup.', 'Na razie dziennik zapisuje się tylko na tym urządzeniu. Konta i synchronizacja wymagają jednorazowej konfiguracji.')}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/account/" className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-4 text-[14px] font-semibold text-accent-ink"><UserCircle className="h-4 w-4" />{cloud.signedIn ? t('My account', 'Moje konto') : t('Sign in or create an account', 'Zaloguj się lub załóż konto')}</Link>
          <Link href="/cloud/" className="inline-flex h-10 items-center gap-2 rounded-full bg-card-2 px-4 text-[14px] font-semibold"><Cloud className="h-4 w-4" />{t('Cloud storage', 'Chmura')}</Link>
        </div>
      </Card>

      <Card>
        <CardTitle icon={<HardDrive />} title={t('Storage on this device', 'Pamięć na tym urządzeniu')} />
        <div className="grid gap-2 text-[14px] sm:grid-cols-3">
          <div className="rounded-xl bg-card-2 p-3"><div className="text-[12px] text-text-3">{t('Used by RaceDiary', 'Zajęte przez RaceDiary')}</div><div className="num text-[18px] font-bold">{est.usage != null ? fmtBytes(est.usage) : '–'}</div>{est.quota ? <div className="text-[11.5px] text-text-3">{t('of about', 'z około')} {fmtBytes(est.quota)}</div> : null}</div>
          <div className="rounded-xl bg-card-2 p-3"><div className="text-[12px] text-text-3">{t('Videos', 'Filmy')}</div><div className="num text-[18px] font-bold">{counts?.videos ?? '–'}</div><div className="text-[11.5px] text-text-3">{fmtBytes(counts?.videoBytes)}</div></div>
          <div className="rounded-xl bg-card-2 p-3"><div className="text-[12px] text-text-3">{t('Sessions', 'Wpisy')}</div><div className="num text-[18px] font-bold">{counts?.sessions ?? '–'}</div></div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {est.persisted ? <Badge tone="green"><Shield className="h-3 w-3" />{t('Protected from automatic clean-up', 'Chronione przed automatycznym czyszczeniem')}</Badge> : (
            <Button size="sm" onClick={async () => { const ok = await askPersistentStorage(); refresh(); toast[ok ? 'success' : 'message'](ok ? t('Storage is now protected.', 'Pamięć jest teraz chroniona.') : t('The browser did not allow it. Installing the app to your home screen usually helps.', 'Przeglądarka nie pozwoliła. Zwykle pomaga dodanie aplikacji do ekranu głównego.')); }}><Shield className="h-4 w-4" />{t('Protect my data from clean-up', 'Chroń dane przed czyszczeniem')}</Button>
          )}
        </div>
        <p className="mt-2 text-[12.5px] text-text-3">{t('Browsers can delete website data when a device runs out of space. Keep a backup (below) or turn on cloud sync.', 'Przeglądarki mogą usuwać dane stron, gdy brakuje miejsca. Rób kopię zapasową (poniżej) albo włącz synchronizację.')}</p>
      </Card>

      {!standalone ? (
        <Card>
          <CardTitle icon={<Smartphone />} title={t('Install on your phone', 'Zainstaluj na telefonie')} />
          <p className="text-[14px] text-text-2">{t('iPhone: open this page in Safari, tap Share, then “Add to Home Screen”. Android: open the browser menu and tap “Install app”. It then opens full screen like an app and keeps working without internet.', 'iPhone: otwórz stronę w Safari, stuknij Udostępnij, potem „Do ekranu początkowego”. Android: w menu przeglądarki wybierz „Zainstaluj aplikację”. Otworzy się na pełnym ekranie i działa bez internetu.')}</p>
          <Button size="sm" className="mt-3" data-home-guide-open="">{t('Show me how', 'Pokaż jak')}</Button>
        </Card>
      ) : null}

      <Card>
        <CardTitle icon={<Download />} title={t('Export your data', 'Eksport danych')} />
        <div className="space-y-2">
          <Switch checked={withMedia} onChange={setWithMedia} label={t('Include photos, voice notes and thumbnails in the backup', 'Dołącz zdjęcia, notatki głosowe i miniatury')} desc={t('Video files are never in the backup: download those from the video library.', 'Pliki wideo nie trafiają do kopii: pobierzesz je z biblioteki filmów.')} />
          <div className="flex flex-wrap gap-2">
            <Button loading={busy === 'json'} onClick={() => run('json', async () => { const r = await exportJson(withMedia); toast.success(t(`Backup saved (${fmtBytes(r.size)}).`, `Zapisano kopię (${fmtBytes(r.size)}).`)); })}><FileJson className="h-4 w-4" />{t('Full backup (JSON)', 'Pełna kopia (JSON)')}</Button>
            <Button loading={busy === 'csv1'} onClick={() => run('csv1', () => exportCsv('sessions'))}><FileSpreadsheet className="h-4 w-4" />{t('Sessions (CSV)', 'Treningi (CSV)')}</Button>
            <Button loading={busy === 'csv2'} onClick={() => run('csv2', () => exportCsv('runs'))}><FileSpreadsheet className="h-4 w-4" />{t('Runs (CSV)', 'Przejazdy (CSV)')}</Button>
            <Button loading={busy === 'csv3'} onClick={() => run('csv3', () => exportCsv('competitions'))}><FileSpreadsheet className="h-4 w-4" />{t('Competitions (CSV)', 'Zawody (CSV)')}</Button>
            <Link href="/report/" className="inline-flex h-10 items-center gap-2 rounded-full bg-card-2 px-4 text-[14px] font-semibold"><FileText className="h-4 w-4" />{t('Season report (PDF)', 'Raport sezonu (PDF)')}</Link>
          </div>
        </div>
      </Card>

      <Card>
        <CardTitle icon={<Upload />} title={t('Restore a backup', 'Przywróć kopię')} />
        <p className="text-[14px] text-text-2">{t('Choose a RaceDiary backup file. Entries are merged: nothing here is deleted, and a record is only replaced by a newer version.', 'Wybierz plik kopii RaceDiary. Wpisy są łączone: nic nie zostanie usunięte, a wpis zastąpi tylko nowsza wersja.')}</p>
        <Button className="mt-3" loading={busy === 'import'} onClick={() => file.current?.click()}><Upload className="h-4 w-4" />{t('Choose backup file', 'Wybierz plik kopii')}</Button>
        <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; run('import', async () => {
          try { const r = await importJson(f); toast.success(t(`Restored: ${r.added} new, ${r.updated} updated, ${r.skipped} unchanged.`, `Przywrócono: ${r.added} nowych, ${r.updated} zaktualizowanych, ${r.skipped} bez zmian.`)); }
          catch (err) { toast.error((err as Error).message === 'not-a-backup' ? t('This is not a RaceDiary backup file.', 'To nie jest plik kopii RaceDiary.') : t('Could not read this file.', 'Nie udało się odczytać pliku.')); }
        }); }} />
      </Card>

      <Card>
        <CardTitle icon={<Sparkles />} title={t('Demo data', 'Dane demo')} />
        <p className="text-[14px] text-text-2">{counts?.demo ? t(`${counts.demoS} demo sessions and their videos are in your diary. They are marked “Demo”.`, `W dzienniku jest ${counts.demoS} przykładowych treningów z filmami. Mają znak „Demo”.`) : t('No demo data in your diary.', 'W dzienniku nie ma danych demo.')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {counts?.demo ? <Button variant="danger" loading={busy === 'demo'} onClick={async () => { if (await confirm({ title: t('Remove all demo data?', 'Usunąć wszystkie dane demo?'), body: t('Only entries marked “Demo” are deleted. Your own entries stay.', 'Usunięte zostaną tylko wpisy oznaczone „Demo”. Twoje wpisy zostaną.'), danger: true, confirm: t('Remove', 'Usuń') })) run('demo', async () => { await removeDemo(); toast.success(t('Demo data removed.', 'Usunięto dane demo.')); }); }}><Trash2 className="h-4 w-4" />{t('Remove demo data', 'Usuń dane demo')}</Button>
            : <Button loading={busy === 'demo'} onClick={() => run('demo', async () => { const n = await loadDemo(lang); toast.success(t(`Demo data loaded (${n} sessions).`, `Wczytano dane demo (${n}).`)); })}><Sparkles className="h-4 w-4" />{t('Load demo data', 'Wczytaj dane demo')}</Button>}
        </div>
      </Card>

      <Card>
        <CardTitle icon={<LayoutTemplate />} title={t('Training templates', 'Szablony treningów')} sub={t('Saved from the last step of the training form.', 'Zapisywane w ostatnim kroku formularza treningu.')} />
        {counts?.templates.length ? (
          <ul className="divide-y divide-line">
            {counts.templates.map((tp) => (
              <li key={tp.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0"><span className="block truncate text-[14.5px] font-medium">{tp.name}</span><span className="text-[12px] text-text-3">{[tp.data.discipline, tp.data.place?.name, tp.data.coach].filter(Boolean).join(' · ')} · {fmtDate(new Date(tp.updatedAt).toISOString().slice(0, 10), locale)}</span></span>
                <Button size="icon-sm" variant="ghost" aria-label={t('Delete template', 'Usuń szablon')} onClick={async () => { if (await confirm({ title: t(`Delete the template “${tp.name}”?`, `Usunąć szablon „${tp.name}”?`), danger: true, confirm: t('Delete', 'Usuń') })) await db.templates.delete(tp.id); }}><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        ) : <p className="text-[14px] text-text-2">{t('No templates yet.', 'Brak szablonów.')}</p>}
      </Card>

      <Card className="border-bad/30">
        <CardTitle icon={<Database />} title={t('Delete everything on this device', 'Usuń wszystko z tego urządzenia')} />
        <p className="text-[14px] text-text-2">{t('Deletes every session, video, photo and setting stored by RaceDiary in this browser. Make a backup first if you want to keep anything.', 'Usuwa wszystkie treningi, filmy, zdjęcia i ustawienia RaceDiary w tej przeglądarce. Najpierw zrób kopię, jeśli chcesz coś zachować.')}{cloud.signedIn ? ' ' + t('Your cloud account is not affected.', 'Konto w chmurze pozostaje bez zmian.') : ''}</p>
        <Button variant="danger" className="mt-3" loading={busy === 'wipe'} onClick={async () => {
          if (!(await confirm({ title: t('Delete everything?', 'Usunąć wszystko?'), body: t('This cannot be undone.', 'Tego nie można cofnąć.'), danger: true, confirm: t('Continue', 'Dalej') }))) return;
          if (!(await confirm({ title: t('Are you completely sure?', 'Na pewno?'), body: t(`${counts?.sessions ?? 0} sessions and ${counts?.videos ?? 0} videos will be deleted from this device.`, `Z urządzenia zostanie usunięte ${counts?.sessions ?? 0} wpisów i ${counts?.videos ?? 0} filmów.`), danger: true, confirm: t('Delete everything', 'Usuń wszystko') }))) return;
          run('wipe', async () => { await deleteEverything(); toast.success(t('Everything was deleted.', 'Wszystko usunięto.')); setTimeout(() => location.assign(location.pathname.replace(/settings\/?$/, '')), 600); });
        }}><Trash2 className="h-4 w-4" />{t('Delete everything', 'Usuń wszystko')}</Button>
      </Card>

      <p className="pb-4 text-center text-[12px] text-text-3">RaceDiary · {t('Your training data belongs to you. Without cloud sync it never leaves this device.', 'Twoje dane należą do Ciebie. Bez synchronizacji nie opuszczają tego urządzenia.')}</p>
    </div>
  );
}
