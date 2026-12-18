'use client';
import { useLiveQuery } from 'dexie-react-hooks';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Columns2, Download, FolderPlus, LayoutGrid, List, ListVideo, Search, SlidersHorizontal, Star, Trash, Upload, X, FolderInput, Clapperboard } from 'lucide-react';
import { db, deleteVideo, now, save, storageEstimate, uid } from '@/lib/db';
import type { Collection, Discipline, Equipment, Place, Run, Session, SnowKind, Video } from '@/lib/types';
import { usePrefs } from '@/lib/i18n';
import { byKind, inSeason, monthGrid, runHighlights, seasonsIn, snowOf, useData, useKindFilter, type Data } from '@/lib/stats';
import { DISC, SNOW, discShort, label, mistakeName } from '@/lib/labels';
import { cn, countryName, currentSeason, download, flag, fmtBytes, fmtDate, fmtTime, monthKey, normalize, parseYmd, pad2, sleep, today } from '@/lib/util';
import { moveVideo } from '@/lib/video';
import { ImportWizard, isVideoFile } from './import';
import { VideoThumb } from './fields';
import { KindFilterBar, sessionTitle } from './session-bits';
import { Badge, Button, Empty, Input, PageHeader, Segmented, Select, Sheet, Spinner, btnClass, useConfirm } from './ui';

type View = 'grid' | 'list' | 'timeline' | 'calendar';
type Sort = 'new' | 'old' | 'rating' | 'name' | 'size';
interface Row { v: Video; s?: Session; r?: Run; place?: Place; date: string; rating?: number; mistakes: string[]; snow: SnowKind[]; equip: string[]; fastest: boolean; hay: string }
interface Filters { season: string; from: string; to: string; cc: string; place: string; disc: string; coach: string; equip: string; snow: string; mistake: string; minRating: number; fav: boolean; tag: string }
const EMPTY: Filters = { season: 'all', from: '', to: '', cc: '', place: '', disc: '', coach: '', equip: '', snow: '', mistake: '', minRating: 0, fav: false, tag: '' };

const SMART: { id: string; en: string; pl: string; test: (x: Row) => boolean }[] = [
  { id: 'fav', en: 'Favorites', pl: 'Ulubione', test: (x) => !!(x.v.favorite || x.r?.favorite) },
  { id: 'bestGS', en: 'Best GS runs', pl: 'Najlepsze GS', test: (x) => x.s?.discipline === 'GS' && ((x.rating ?? 0) >= 8 || x.fastest) },
  { id: 'bestSL', en: 'Best SL runs', pl: 'Najlepsze SL', test: (x) => x.s?.discipline === 'SL' && ((x.rating ?? 0) >= 8 || x.fastest) },
  { id: 'race', en: 'Race videos', pl: 'Filmy z zawodów', test: (x) => x.s?.kind === 'competition' },
  { id: 'mistakes', en: 'Technical mistakes', pl: 'Błędy techniczne', test: (x) => x.mistakes.length > 0 },
  { id: 'coachFav', en: 'Coach favorites', pl: 'Wybrane przez trenera', test: (x) => (x.r?.coachRating ?? 0) >= 8 },
  { id: 'highlights', en: 'Season highlights', pl: 'Najlepsze w sezonie', test: (x) => !!x.s && inSeason(currentSeason())(x.s) && (!!x.v.favorite || !!x.r?.favorite || (x.rating ?? 0) >= 9 || x.fastest) },
  { id: 'reference', en: 'Reference videos', pl: 'Filmy wzorcowe', test: (x) => !!x.v.reference },
  { id: 'loose', en: 'Not in a session', pl: 'Bez treningu', test: (x) => !x.s },
];

function buildRows(d: Data): Row[] {
  const sById = new Map(d.sessions.map((s) => [s.id, s]));
  const rById = new Map(d.runs.map((r) => [r.id, r]));
  const fastestRun = new Set<string>();
  for (const [, runs] of d.runsBySession) { const h = runHighlights(runs); if (h.fastest) fastestRun.add(h.fastest); }
  return d.videos.map((v) => {
    const s = v.sessionId ? sById.get(v.sessionId) : undefined;
    const r = v.runId ? rById.get(v.runId) : undefined;
    const place = s?.placeId ? d.placeById.get(s.placeId) : undefined;
    const date = s?.date || (v.recordedLocal || '').slice(0, 10) || (v.recordedAt ? new Date(v.recordedAt).toISOString().slice(0, 10) : '');
    const mistakes = [...(r?.mistakes || []), ...(s?.mistakes || [])];
    const equip = [...(r?.equipmentIds || []), ...(s?.equipmentIds || [])];
    const rating = r?.coachRating ?? r?.athleteRating ?? s?.rating;
    const placeName = place?.name || s?.place?.name || '';
    const hay = normalize([v.name, v.fileName, v.tags.join(' '), placeName, s?.slope, s?.coach, s?.discipline, s?.journal?.coachSaid, s?.coachFeedback, r?.notes, r?.coachFeedback, ...mistakes, s?.comp?.name, v.angle].filter(Boolean).join(' '));
    return { v, s, r, place, date, rating, mistakes, snow: s ? snowOf(s) : [], equip, fastest: !!r && fastestRun.has(r.id), hay };
  });
}

export function VideoLibrary() {
  const { t, lang, locale } = usePrefs();
  const router = useRouter();
  const sp = useSearchParams();
  const confirm = useConfirm();
  const d = useData();
  const [kind] = useKindFilter();
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filters>(EMPTY);
  const [view, setView] = useState<View>('grid');
  const [sort, setSort] = useState<Sort>('new');
  const [coll, setColl] = useState<string>('all');
  const [sel, setSel] = useState<Set<string> | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [dropFiles, setDropFiles] = useState<File[] | undefined>();
  const [dragging, setDragging] = useState(false);
  const [collOpen, setCollOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [month, setMonth] = useState(monthKey(today()));
  const collections = useLiveQuery(async (): Promise<Collection[]> => (await db.collections.toArray()).sort((a, b) => a.name.localeCompare(b.name)), [], [] as Collection[]);
  const est = useLiveQuery(storageEstimate, []);

  useEffect(() => { const v = localStorage.getItem('rd.videoView') as View | null; if (v) setView(v); if (sp.get('import')) setImportOpen(true); const c = sp.get('collection'); if (c) setColl(c); if (sp.get('fav')) setF((x) => ({ ...x, fav: true })); }, [sp]);
  const changeView = (v: View) => { setView(v); localStorage.setItem('rd.videoView', v); };

  const rows = useMemo(() => (d ? buildRows(d) : []), [d]);
  const opts = useMemo(() => {
    const ccs = new Map<string, number>(), places = new Map<string, string>(), coaches = new Set<string>(), tags = new Set<string>(), mistakes = new Set<string>(), discs = new Set<Discipline>(), equip = new Set<string>();
    for (const x of rows) {
      const cc = x.place?.cc || x.s?.place?.cc;
      if (cc) ccs.set(cc, (ccs.get(cc) || 0) + 1);
      if (x.place) places.set(x.place.id, x.place.name);
      if (x.s?.coach) coaches.add(x.s.coach);
      x.v.tags.forEach((g) => tags.add(g));
      x.mistakes.forEach((m) => mistakes.add(m));
      if (x.s) discs.add(x.s.discipline);
      x.equip.forEach((e) => equip.add(e));
    }
    return { ccs: [...ccs.keys()], places: [...places].sort((a, b) => a[1].localeCompare(b[1])), coaches: [...coaches].sort(), tags: [...tags].sort(), mistakes: [...mistakes], discs: [...discs], equip: (d?.equipment || []).filter((e: Equipment) => equip.has(e.id)) };
  }, [rows, d]);

  const list = useMemo(() => {
    const nq = normalize(q.trim());
    const custom = collections.find((c) => c.id === coll);
    const smart = SMART.find((s) => s.id === coll);
    const out = rows.filter((x) => {
      if (kind !== 'all' && (!x.s || !byKind(kind)(x.s))) return false;
      if (custom && !custom.videoIds.includes(x.v.id)) return false;
      if (smart && !smart.test(x)) return false;
      if (nq && !nq.split(/\s+/).every((w) => x.hay.includes(w))) return false;
      if (f.season !== 'all' && !(x.date && inSeason(f.season)({ date: x.date }))) return false;
      if (f.from && (!x.date || x.date < f.from)) return false;
      if (f.to && (!x.date || x.date > f.to)) return false;
      if (f.cc && (x.place?.cc || x.s?.place?.cc) !== f.cc) return false;
      if (f.place && x.place?.id !== f.place) return false;
      if (f.disc && x.s?.discipline !== f.disc) return false;
      if (f.coach && x.s?.coach !== f.coach) return false;
      if (f.equip && !x.equip.includes(f.equip)) return false;
      if (f.snow && !x.snow.includes(f.snow as SnowKind)) return false;
      if (f.mistake && !x.mistakes.includes(f.mistake)) return false;
      if (f.minRating && (x.rating ?? 0) < f.minRating) return false;
      if (f.fav && !(x.v.favorite || x.r?.favorite)) return false;
      if (f.tag && !x.v.tags.includes(f.tag)) return false;
      return true;
    });
    const key = (x: Row) => x.date + (x.v.recordedLocal || '') + String(x.r?.n ?? 0).padStart(3, '0');
    out.sort((a, b) => sort === 'new' ? key(b).localeCompare(key(a)) : sort === 'old' ? key(a).localeCompare(key(b)) : sort === 'rating' ? (b.rating ?? -1) - (a.rating ?? -1) : sort === 'size' ? b.v.size - a.v.size : a.v.name.localeCompare(b.v.name));
    return out;
  }, [rows, q, f, kind, coll, collections, sort]);

  const active: { k: keyof Filters; text: string }[] = [];
  if (f.season !== 'all') active.push({ k: 'season', text: f.season });
  if (f.from) active.push({ k: 'from', text: `${t('from', 'od')} ${fmtDate(f.from, locale)}` });
  if (f.to) active.push({ k: 'to', text: `${t('to', 'do')} ${fmtDate(f.to, locale)}` });
  if (f.cc) active.push({ k: 'cc', text: `${flag(f.cc)} ${countryName(f.cc, locale)}` });
  if (f.place) active.push({ k: 'place', text: opts.places.find((p) => p[0] === f.place)?.[1] || '' });
  if (f.disc) active.push({ k: 'disc', text: discShort(lang, f.disc as Discipline) });
  if (f.coach) active.push({ k: 'coach', text: f.coach });
  if (f.equip) active.push({ k: 'equip', text: opts.equip.find((e) => e.id === f.equip)?.model || '' });
  if (f.snow) active.push({ k: 'snow', text: label(lang, SNOW[f.snow as SnowKind].name) });
  if (f.mistake) active.push({ k: 'mistake', text: mistakeName(lang, f.mistake) });
  if (f.minRating) active.push({ k: 'minRating', text: `≥ ${f.minRating}/10` });
  if (f.fav) active.push({ k: 'fav', text: t('Favorites', 'Ulubione') });
  if (f.tag) active.push({ k: 'tag', text: '#' + f.tag });

  const toggleSel = (id: string) => setSel((s) => { const n = new Set(s || []); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const open = (x: Row) => (sel ? toggleSel(x.v.id) : router.push(`/player/?v=${x.v.id}`));
  const selected = sel ? list.filter((x) => sel.has(x.v.id)) : [];
  const totalBytes = rows.reduce((n, x) => n + (x.v.size || 0), 0);

  const bulkFav = async () => { const on = !selected.every((x) => x.v.favorite); for (const x of selected) await save(db.videos, { ...x.v, favorite: on }); };
  const bulkDelete = async () => {
    if (!(await confirm({ title: t(`Delete ${selected.length} videos?`, `Usunąć ${selected.length} filmów?`), body: t('Their drawings, comments and frames are deleted too.', 'Rysunki, komentarze i klatki też zostaną usunięte.'), danger: true, confirm: t('Delete', 'Usuń') }))) return;
    for (const x of selected) await deleteVideo(x.v.id);
    setSel(new Set());
    toast.success(t('Deleted', 'Usunięto'));
  };
  const bulkDownload = async () => {
    for (const x of selected) {
      const b = (await db.blobs.get('orig:' + x.v.id)) || (await db.blobs.get(x.v.id));
      if (b) { download(b.blob, x.v.fileName || x.v.name + '.mp4'); await sleep(600); }
    }
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragging(false);
    const files = [...e.dataTransfer.files].filter(isVideoFile);
    if (!files.length) { toast.error(t('No video files in what you dropped.', 'Brak plików wideo.')); return; }
    setDropFiles(files); setImportOpen(true);
  };

  if (!d) return <div className="flex justify-center py-24"><Spinner /></div>;
  const seasons = seasonsIn(d);
  const smartCounts = new Map(SMART.map((s) => [s.id, rows.filter(s.test).length]));

  return (
    <div onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDragging(true); } }} onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }} onDrop={onDrop} className="relative">
      {dragging ? <div className="pointer-events-none fixed inset-4 z-50 grid place-items-center rounded-3xl border-2 border-dashed border-accent bg-black/60 text-lg font-semibold text-white">{t('Drop videos to import', 'Upuść filmy, aby zaimportować')}</div> : null}
      <PageHeader title={t('Videos', 'Filmy')} subtitle={`${rows.length} ${t('videos', 'filmów')} · ${fmtBytes(totalBytes)}${est?.quota ? ` · ${t('device storage', 'pamięć urządzenia')} ${Math.round(((est.usage || 0) / est.quota) * 100)}%` : ''}`}
        actions={<>
          <Link href="/compare/" className={btnClass('secondary', 'sm')}><Columns2 className="h-4 w-4" /><span className="hidden sm:inline">{t('Compare', 'Porównaj')}</span></Link>
          <Button size="sm" variant="primary" onClick={() => { setDropFiles(undefined); setImportOpen(true); }}><Upload className="h-4 w-4" />{t('Import', 'Importuj')}</Button>
        </>} />

      {!rows.length ? (
        <Empty icon={<Clapperboard className="h-6 w-6" />} title={t('No videos yet', 'Brak filmów')} text={t('Import training videos from your phone, tablet or computer. They are sorted by recording time into days and runs, and stay on this device until you choose to upload them.', 'Zaimportuj filmy z telefonu, tabletu lub komputera. Zostaną posortowane według czasu nagrania w dni i przejazdy i zostaną na tym urządzeniu, dopóki nie zdecydujesz się ich wysłać.')}
          action={<Button variant="primary" onClick={() => setImportOpen(true)}><Upload className="h-4 w-4" />{t('Import videos', 'Importuj filmy')}</Button>} />
      ) : (
        <>
          <div className="sticky top-0 z-20 -mx-4 mb-3 space-y-2 bg-bg/90 px-4 pb-2 pt-1 backdrop-blur md:static md:mx-0 md:bg-transparent md:px-0 md:backdrop-blur-none">
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search place, coach, tag, mistake…', 'Szukaj: miejsce, trener, tag, błąd…')} className="pl-9" aria-label={t('Search videos', 'Szukaj filmów')} />
              </div>
              <Button onClick={() => setFiltersOpen(true)} aria-label={t('Filters', 'Filtry')}><SlidersHorizontal className="h-4 w-4" /><span className="hidden sm:inline">{t('Filters', 'Filtry')}</span>{active.length ? <Badge tone="blue">{active.length}</Badge> : null}</Button>
              <Button variant={sel ? 'primary' : 'secondary'} onClick={() => setSel(sel ? null : new Set())}>{sel ? t('Done', 'Gotowe') : t('Select', 'Zaznacz')}</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <KindFilterBar />
              <Segmented size="sm" value={view} onChange={changeView} options={[
                { value: 'grid', label: <LayoutGrid className="h-4 w-4" aria-label={t('Grid', 'Siatka')} /> },
                { value: 'list', label: <List className="h-4 w-4" aria-label={t('List', 'Lista')} /> },
                { value: 'timeline', label: <ListVideo className="h-4 w-4" aria-label={t('Timeline', 'Oś czasu')} /> },
                { value: 'calendar', label: <CalendarDays className="h-4 w-4" aria-label={t('Calendar', 'Kalendarz')} /> },
              ]} />
              <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-9 w-auto text-sm" aria-label={t('Sort', 'Sortuj')}>
                <option value="new">{t('Newest first', 'Najnowsze')}</option><option value="old">{t('Oldest first', 'Najstarsze')}</option>
                <option value="rating">{t('Best rated', 'Najlepiej ocenione')}</option><option value="name">{t('Name', 'Nazwa')}</option><option value="size">{t('Largest files', 'Największe pliki')}</option>
              </Select>
            </div>
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 scrollbar-none">
              <CollChip active={coll === 'all'} onClick={() => setColl('all')}>{t('All', 'Wszystkie')} <span className="text-text-3">{rows.length}</span></CollChip>
              {SMART.filter((s) => smartCounts.get(s.id)).map((s) => <CollChip key={s.id} active={coll === s.id} onClick={() => setColl(s.id)}>{lang === 'pl' ? s.pl : s.en} <span className="text-text-3">{smartCounts.get(s.id)}</span></CollChip>)}
              {collections.map((c) => <CollChip key={c.id} active={coll === c.id} onClick={() => setColl(c.id)}><FolderInput className="h-3.5 w-3.5" />{c.name} <span className="text-text-3">{c.videoIds.length}</span></CollChip>)}
              <CollChip onClick={async () => { const name = prompt(t('Name of the new collection', 'Nazwa nowej kolekcji'), t('Before and After', 'Przed i po')); if (name?.trim()) { const c: Collection = { id: uid(), name: name.trim(), videoIds: [], createdAt: now(), updatedAt: now() }; await save(db.collections, c); setColl(c.id); } }}><FolderPlus className="h-3.5 w-3.5" />{t('New collection', 'Nowa kolekcja')}</CollChip>
            </div>
            {active.length ? (
              <div className="flex flex-wrap gap-1.5">
                {active.map((a) => <button key={a.k} type="button" onClick={() => setF({ ...f, [a.k]: EMPTY[a.k] })} className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-1 text-xs font-medium text-accent">{a.text}<X className="h-3 w-3" /></button>)}
                <button type="button" onClick={() => setF(EMPTY)} className="px-1 text-xs text-text-2 underline">{t('Clear all', 'Wyczyść')}</button>
              </div>
            ) : null}
          </div>

          {coll !== 'all' && collections.some((c) => c.id === coll) ? (
            <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-text-2">
              <span>{t('Custom collection. Use Select to add videos to it.', 'Własna kolekcja. Użyj „Zaznacz”, aby dodać filmy.')}</span>
              <Button size="sm" variant="ghost" onClick={async () => { const c = collections.find((x) => x.id === coll)!; const name = prompt(t('Rename collection', 'Zmień nazwę'), c.name); if (name?.trim()) await save(db.collections, { ...c, name: name.trim() }); }}>{t('Rename', 'Zmień nazwę')}</Button>
              <Button size="sm" variant="ghost" onClick={async () => { if (await confirm({ title: t('Delete this collection?', 'Usunąć kolekcję?'), body: t('The videos themselves are kept.', 'Same filmy zostaną.'), danger: true, confirm: t('Delete', 'Usuń') })) { await db.collections.delete(coll); setColl('all'); } }}>{t('Delete collection', 'Usuń kolekcję')}</Button>
            </div>
          ) : null}

          {!list.length ? <Empty title={t('No videos match', 'Brak pasujących filmów')} text={t('Change the search or filters.', 'Zmień wyszukiwanie lub filtry.')} /> : null}
          {view === 'grid' && list.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {list.map((x) => <GridCard key={x.v.id} x={x} sel={sel} onOpen={() => open(x)} />)}
            </div>
          ) : null}
          {view === 'list' && list.length ? (
            <ul className="divide-y divide-line rounded-2xl bg-card">
              {list.map((x) => (
                <li key={x.v.id}>
                  <button type="button" onClick={() => open(x)} className="flex w-full items-center gap-3 p-2.5 text-left hover:bg-card-2">
                    {sel ? <SelBox on={sel.has(x.v.id)} /> : null}
                    <div className="pointer-events-none w-24 shrink-0"><VideoThumb v={x.v} className="aspect-video w-full" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{title(x, t)}</p>
                      <p className="truncate text-xs text-text-2">{sub(x, lang, locale, t)}</p>
                    </div>
                    <div className="hidden shrink-0 text-right text-xs text-text-2 sm:block">
                      {x.r?.time ? <p className="num font-semibold text-text">{fmtTime(x.r.time)}</p> : null}
                      {x.rating != null ? <p>{x.rating}/10</p> : null}
                      <p>{fmtBytes(x.v.size)}</p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {view === 'timeline' && list.length ? <Timeline list={list} sel={sel} open={open} /> : null}
          {view === 'calendar' ? <CalendarGrid list={list} month={month} setMonth={setMonth} onDay={(day) => { setF({ ...f, from: day, to: day }); changeView('grid'); }} /> : null}
        </>
      )}

      {sel ? (
        <div className="fixed inset-x-0 bottom-[84px] z-40 mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-2 rounded-2xl bg-card-2/95 p-2.5 shadow-2xl backdrop-blur md:bottom-4 md:left-[var(--sidebar-w,0px)]">
          <span className="px-1 text-sm font-semibold">{selected.length} {t('selected', 'zaznaczono')}</span>
          <Button size="sm" variant="ghost" onClick={() => setSel(new Set(list.map((x) => x.v.id)))}>{t('All', 'Wszystkie')}</Button>
          <Button size="sm" disabled={!selected.length} onClick={() => setCollOpen(true)}><FolderPlus className="h-4 w-4" />{t('Collection', 'Kolekcja')}</Button>
          <Button size="sm" disabled={!selected.length} onClick={bulkFav}><Star className="h-4 w-4" />{t('Favorite', 'Ulubione')}</Button>
          <Button size="sm" disabled={!selected.length} onClick={() => setMoveOpen(true)}><FolderInput className="h-4 w-4" />{t('Move', 'Przenieś')}</Button>
          <Button size="sm" disabled={selected.length !== 2} onClick={() => router.push(`/compare/?a=${selected[0].v.id}&b=${selected[1].v.id}`)}><Columns2 className="h-4 w-4" />{t('Compare', 'Porównaj')}</Button>
          <Button size="sm" disabled={!selected.length} onClick={bulkDownload}><Download className="h-4 w-4" /></Button>
          <Button size="sm" variant="danger" disabled={!selected.length} onClick={bulkDelete}><Trash className="h-4 w-4" /></Button>
        </div>
      ) : null}

      <FilterSheet open={filtersOpen} onOpenChange={setFiltersOpen} f={f} setF={setF} seasons={seasons} opts={opts} />
      <CollectionSheet open={collOpen} onOpenChange={setCollOpen} ids={selected.map((x) => x.v.id)} collections={collections} />
      <MoveSheet open={moveOpen} onOpenChange={setMoveOpen} ids={selected.map((x) => x.v.id)} sessions={d.sessions} />
      <ImportWizard open={importOpen} onOpenChange={(o) => { setImportOpen(o); if (!o) setDropFiles(undefined); }} files={dropFiles} />
    </div>
  );
}

const title = (x: Row, t: (a: string, b: string) => string) => (x.r ? `${t('Run', 'Przejazd')} ${x.r.n}${x.v.angle ? ' · ' + x.v.angle : ''}` : x.v.name);
const sub = (x: Row, lang: 'en' | 'pl', locale: string, t: (a: string, b: string) => string) =>
  [x.date ? fmtDate(x.date, locale) : '', x.s ? discShort(lang, x.s.discipline) : x.v.reference ? t('Reference', 'Wzorcowy') : t('Library', 'Biblioteka'), x.place?.name || x.s?.place?.name].filter(Boolean).join(' · ');

function CollChip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} aria-pressed={active} className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition', active ? 'bg-text text-bg' : 'bg-card-2 text-text-2 hover:text-text')}>{children}</button>;
}
function SelBox({ on }: { on: boolean }) {
  return <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-md border-2', on ? 'border-accent bg-accent text-black' : 'border-text-3 bg-black/40')}>{on ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}</span>;
}

function GridCard({ x, sel, onOpen }: { x: Row; sel: Set<string> | null; onOpen: () => void }) {
  const { t, lang, locale } = usePrefs();
  const color = x.s?.kind === 'competition' ? 'bg-gold' : x.s ? 'bg-accent' : 'bg-text-3';
  return (
    <div className="group">
      <div className="relative">
        <VideoThumb v={x.v} className={cn('aspect-video w-full', sel?.has(x.v.id) && 'ring-2 ring-accent')} onClick={onOpen}
          badge={x.fastest ? <Badge tone="green">{t('Fastest', 'Najszybszy')}</Badge> : x.rating != null ? <Badge tone="gray" className="bg-black/70 text-white">{x.rating}/10</Badge> : undefined} />
        {sel ? <span className="pointer-events-none absolute left-1.5 top-1.5"><SelBox on={sel.has(x.v.id)} /></span> : null}
      </div>
      <button type="button" onClick={onOpen} className="mt-1.5 block w-full text-left">
        <p className="flex items-center gap-1.5 truncate text-sm font-semibold"><span className={cn('h-2 w-2 shrink-0 rounded-full', color)} />{title(x, t)}{x.r?.time ? <span className="num ml-auto text-xs font-normal text-text-2">{fmtTime(x.r.time)}</span> : null}</p>
        <p className="truncate text-xs text-text-2">{sub(x, lang, locale, t)}</p>
      </button>
    </div>
  );
}

function Timeline({ list, sel, open }: { list: Row[]; sel: Set<string> | null; open: (x: Row) => void }) {
  const { t, lang, locale } = usePrefs();
  const groups: { key: string; s?: Session; date: string; items: Row[] }[] = [];
  for (const x of list) {
    const key = x.s?.id || 'd:' + x.date;
    let g = groups.find((y) => y.key === key);
    if (!g) { g = { key, s: x.s, date: x.date, items: [] }; groups.push(g); }
    g.items.push(x);
  }
  return (
    <ol className="relative space-y-5 border-l border-line pl-5">
      {groups.map((g) => (
        <li key={g.key} className="relative">
          <span className={cn('absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-bg', g.s?.kind === 'competition' ? 'bg-gold' : g.s ? 'bg-accent' : 'bg-text-3')} />
          <div className="mb-2 flex flex-wrap items-baseline gap-x-2">
            <p className="text-sm font-semibold">{g.date ? fmtDate(g.date, locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : t('No date', 'Bez daty')}</p>
            {g.s ? <Link href={`/day/?d=${g.s.date}#s-${g.s.id}`} className="text-xs text-accent hover:underline">{sessionTitle(g.s, lang)}{g.s.place?.name ? ' · ' + g.s.place.name : ''}</Link> : null}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
            {g.items.map((x) => (
              <div key={x.v.id} className="relative w-36 shrink-0">
                <VideoThumb v={x.v} className={cn('aspect-video w-full', sel?.has(x.v.id) && 'ring-2 ring-accent')} onClick={() => open(x)} />
                {sel ? <span className="pointer-events-none absolute left-1.5 top-1.5"><SelBox on={sel.has(x.v.id)} /></span> : null}
                <p className="mt-1 truncate text-xs">{title(x, t)}{x.r?.time ? ` · ${fmtTime(x.r.time)}` : ''}</p>
              </div>
            ))}
          </div>
        </li>
      ))}
    </ol>
  );
}

function CalendarGrid({ list, month, setMonth, onDay }: { list: Row[]; month: string; setMonth: (m: string) => void; onDay: (d: string) => void }) {
  const { t, locale } = usePrefs();
  const byDay = new Map<string, Row[]>();
  for (const x of list) if (x.date) { const l = byDay.get(x.date); if (l) l.push(x); else byDay.set(x.date, [x]); }
  const cells = monthGrid(month);
  const shift = (n: number) => { const d = parseYmd(month + '-01'); d.setMonth(d.getMonth() + n); setMonth(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}`); };
  const wd = [...Array(7)].map((_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' }));
  return (
    <div className="rounded-2xl bg-card p-3">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => shift(-1)} className={btnClass('ghost', 'icon-sm')} aria-label={t('Previous month', 'Poprzedni miesiąc')}><ChevronLeft className="h-4 w-4" /></button>
        <p className="font-semibold capitalize">{parseYmd(month + '-01').toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</p>
        <button type="button" onClick={() => shift(1)} className={btnClass('ghost', 'icon-sm')} aria-label={t('Next month', 'Następny miesiąc')}><ChevronRight className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-text-3">{wd.map((w) => <div key={w}>{w}</div>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((day) => {
          const items = byDay.get(day) || [];
          const inMonth = day.startsWith(month);
          return (
            <button key={day} type="button" disabled={!items.length} onClick={() => onDay(day)} className={cn('relative aspect-square overflow-hidden rounded-lg bg-card-2 text-left', !inMonth && 'opacity-40', items.length && 'ring-1 ring-accent/50 hover:ring-accent')} aria-label={`${day}: ${items.length}`}>
              {items[0] ? <CellThumb id={items[0].v.id} /> : null}
              <span className={cn('absolute left-1 top-0.5 text-[11px] font-semibold', items.length ? 'text-white drop-shadow' : 'text-text-3')}>{Number(day.slice(8))}</span>
              {items.length ? <span className="num absolute bottom-0.5 right-1 rounded bg-black/70 px-1 text-[10px] font-semibold text-white">{items.length}</span> : null}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-text-3">{t('Tap a day to see its videos.', 'Dotknij dnia, aby zobaczyć filmy.')}</p>
    </div>
  );
}
function CellThumb({ id }: { id: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let u: string | undefined;
    db.blobs.get('thumb:' + id).then((b) => { if (b) { u = URL.createObjectURL(b.blob); setUrl(u); } });
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [id]);
  return url ? <img src={url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-80" /> : null;
}

function FilterSheet({ open, onOpenChange, f, setF, seasons, opts }: { open: boolean; onOpenChange: (v: boolean) => void; f: Filters; setF: (f: Filters) => void; seasons: string[]; opts: { ccs: string[]; places: [string, string][]; coaches: string[]; tags: string[]; mistakes: string[]; discs: Discipline[]; equip: Equipment[] } }) {
  const { t, lang, locale } = usePrefs();
  const set = (p: Partial<Filters>) => setF({ ...f, ...p });
  const sel = (lbl: string, value: string, onChange: (v: string) => void, options: [string, string][]) => (
    <label className="block text-sm text-text-2">{lbl}
      <Select className="mt-1" value={value} onChange={(e) => onChange(e.target.value)}><option value="">{t('Any', 'Dowolne')}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
    </label>
  );
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('Filter videos', 'Filtruj filmy')} footer={<><Button onClick={() => setF(EMPTY)}>{t('Clear', 'Wyczyść')}</Button><Button variant="primary" onClick={() => onOpenChange(false)}>{t('Show videos', 'Pokaż filmy')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-text-2">{t('Season', 'Sezon')}
          <Select className="mt-1" value={f.season} onChange={(e) => set({ season: e.target.value })}><option value="all">{t('All seasons', 'Wszystkie sezony')}</option>{seasons.map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        </label>
        {sel(t('Discipline', 'Dyscyplina'), f.disc, (disc) => set({ disc }), (Object.keys(DISC) as Discipline[]).filter((x) => opts.discs.includes(x)).map((x) => [x, discShort(lang, x)]))}
        <label className="block text-sm text-text-2">{t('From', 'Od')}<Input type="date" className="mt-1" value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="block text-sm text-text-2">{t('To', 'Do')}<Input type="date" className="mt-1" value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
        {sel(t('Country', 'Kraj'), f.cc, (cc) => set({ cc }), opts.ccs.map((c) => [c, `${flag(c)} ${countryName(c, locale)}`]))}
        {sel(t('Ski resort', 'Ośrodek'), f.place, (place) => set({ place }), opts.places)}
        {sel(t('Coach', 'Trener'), f.coach, (coach) => set({ coach }), opts.coaches.map((c) => [c, c]))}
        {sel(t('Equipment', 'Sprzęt'), f.equip, (equip) => set({ equip }), opts.equip.map((e) => [e.id, `${e.brand || ''} ${e.model || ''}`.trim() || e.id]))}
        {sel(t('Snow', 'Śnieg'), f.snow, (snow) => set({ snow }), (Object.keys(SNOW) as SnowKind[]).map((k) => [k, label(lang, SNOW[k].name)]))}
        {sel(t('Technical mistake', 'Błąd techniczny'), f.mistake, (mistake) => set({ mistake }), opts.mistakes.map((m) => [m, mistakeName(lang, m)]))}
        {sel(t('Tag', 'Tag'), f.tag, (tag) => set({ tag }), opts.tags.map((x) => [x, '#' + x]))}
        <label className="block text-sm text-text-2">{t('Minimum run rating', 'Minimalna ocena')}
          <Select className="mt-1" value={f.minRating} onChange={(e) => set({ minRating: Number(e.target.value) })}>{[0, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{n ? `≥ ${n}/10` : t('Any', 'Dowolna')}</option>)}</Select>
        </label>
        <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" checked={f.fav} onChange={(e) => set({ fav: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />{t('Favorites only', 'Tylko ulubione')}</label>
      </div>
      <p className="mt-3 text-xs text-text-3">{t('Training or competitions: use the switch above the videos.', 'Treningi lub zawody: użyj przełącznika nad filmami.')}</p>
    </Sheet>
  );
}

function CollectionSheet({ open, onOpenChange, ids, collections }: { open: boolean; onOpenChange: (v: boolean) => void; ids: string[]; collections: Collection[] }) {
  const { t } = usePrefs();
  const [name, setName] = useState('');
  const addTo = async (c: Collection) => { await save(db.collections, { ...c, videoIds: [...new Set([...c.videoIds, ...ids])] }); toast.success(t(`Added to ${c.name}`, `Dodano do: ${c.name}`)); onOpenChange(false); };
  const removeFrom = async (c: Collection) => { await save(db.collections, { ...c, videoIds: c.videoIds.filter((x) => !ids.includes(x)) }); toast.success(t('Removed', 'Usunięto')); };
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('Add to collection', 'Dodaj do kolekcji')} size="sm">
      <ul className="mb-3 divide-y divide-line">
        {collections.map((c) => (
          <li key={c.id} className="flex items-center gap-2 py-2">
            <span className="min-w-0 flex-1 truncate">{c.name} <span className="text-xs text-text-3">{c.videoIds.length}</span></span>
            {ids.some((x) => c.videoIds.includes(x)) ? <Button size="sm" variant="ghost" onClick={() => removeFrom(c)}>{t('Remove', 'Usuń')}</Button> : null}
            <Button size="sm" onClick={() => addTo(c)}>{t('Add', 'Dodaj')}</Button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('New collection, e.g. Best GS runs', 'Nowa kolekcja, np. Najlepsze GS')} aria-label={t('New collection name', 'Nazwa nowej kolekcji')} />
        <Button variant="primary" disabled={!name.trim()} onClick={async () => { const c: Collection = { id: uid(), name: name.trim(), videoIds: [], createdAt: now(), updatedAt: now() }; setName(''); await addTo(c); }}>{t('Create', 'Utwórz')}</Button>
      </div>
    </Sheet>
  );
}

function MoveSheet({ open, onOpenChange, ids, sessions }: { open: boolean; onOpenChange: (v: boolean) => void; ids: string[]; sessions: Session[] }) {
  const { t, lang, locale } = usePrefs();
  const [target, setTarget] = useState('');
  const sorted = [...sessions].sort((a, b) => b.date.localeCompare(a.date));
  const go = async () => {
    for (const id of ids) await moveVideo(id, target || undefined, target ? 'new' : undefined);
    toast.success(t('Moved', 'Przeniesiono'));
    onOpenChange(false);
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t(`Move ${ids.length} videos`, `Przenieś ${ids.length} filmów`)} size="sm"
      footer={<><Button onClick={() => onOpenChange(false)}>{t('Cancel', 'Anuluj')}</Button><Button variant="primary" onClick={go}>{t('Move', 'Przenieś')}</Button></>}>
      <Select value={target} onChange={(e) => setTarget(e.target.value)} aria-label={t('Session', 'Trening')}>
        <option value="">{t('— Library only (no session) —', '— Tylko biblioteka —')}</option>
        {sorted.map((s) => <option key={s.id} value={s.id}>{fmtDate(s.date, locale)} · {sessionTitle(s, lang)}</option>)}
      </Select>
      <p className="mt-2 text-xs text-text-3">{t('Each video becomes a new run in that session. You can merge runs or reorder them on the day page.', 'Każdy film stanie się nowym przejazdem. Przejazdy możesz łączyć i zmieniać kolejność na stronie dnia.')}</p>
    </Sheet>
  );
}
