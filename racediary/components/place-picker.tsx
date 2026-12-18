'use client';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { toast } from 'sonner';
import { ExternalLink, LocateFixed, MapPin, Mountain, Navigation, Plus, Search, Star, X, Snowflake, Pencil } from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { db, save } from '@/lib/db';
import { countryOptions } from '@/lib/countries';
import { cn, flag, num } from '@/lib/util';
import {
  currentPosition, enrichPlace, nearbyResorts, reverseGeocode, saveManualPlace, savePlaceFromHit, searchPlaces, usageStats, type PlaceHit,
} from '@/lib/places';
import type { Place, PlaceSnap } from '@/lib/types';
import { Badge, Button, Field, Input, NumInput, Select, Sheet, Skeleton, Spinner } from './ui';

const MapView = dynamic(() => import('./map-view'), { ssr: false, loading: () => <Skeleton className="h-[260px] w-full" /> });

function kindLabel(k: PlaceHit['kind'], t: (a: string, b: string) => string) {
  return { ski: t('Ski area', 'Ośrodek'), glacier: t('Glacier', 'Lodowiec'), town: t('Town', 'Miejscowość'), peak: t('Peak', 'Szczyt'), other: t('Place', 'Miejsce') }[k];
}

/** Worldwide ski resort search with live suggestions, current location, nearby resorts, favorites, recent and manual entry. */
export function PlacePicker({ value, onChange }: { value?: PlaceSnap; onChange: (p?: Place) => void }) {
  const { t, lang } = usePrefs();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [me, setMe] = useState<{ lat: number; lon: number }>();
  const [manual, setManual] = useState(false);
  const [nearby, setNearby] = useState<PlaceHit[] | null>(null);
  const [nearBusy, setNearBusy] = useState(false);
  const [details, setDetails] = useState(false);
  const [usage, setUsage] = useState<{ recent: Place[]; frequent: { place: Place; count: number }[] }>({ recent: [], frequent: [] });
  const favorites = useLiveQuery(() => db.places.filter((p) => !!p.favorite).toArray(), [], []);
  const ctl = useRef<AbortController | null>(null);

  useEffect(() => { usageStats().then(setUsage); }, []);
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setHits([]); setBusy(false); return; }
    setBusy(true);
    const timer = setTimeout(async () => {
      ctl.current?.abort();
      const c = new AbortController();
      ctl.current = c;
      try {
        const r = await searchPlaces(query, lang, c.signal, me);
        if (!c.signal.aborted) { setHits(r.hits); setOffline(r.offline); }
      } finally { if (!c.signal.aborted) setBusy(false); }
    }, 250);
    return () => clearTimeout(timer);
  }, [q, lang, me]);

  const choose = async (h: PlaceHit) => {
    const p = await savePlaceFromHit(h, lang);
    onChange(p);
    setQ(''); setHits([]); setNearby(null);
    enrichPlace(p.id, lang).catch(() => {});
  };
  const pickPlace = (p: Place) => { onChange(p); setQ(''); setHits([]); enrichPlace(p.id, lang).catch(() => {}); };

  const useLocation = async () => {
    setNearBusy(true);
    try {
      const pos = await currentPosition();
      setMe({ lat: pos.lat, lon: pos.lon });
      const near = await nearbyResorts(pos.lat, pos.lon, lang, 15);
      if (near.length && near[0].distanceKm! < 8) { await choose(near[0]); toast.success(t(`You are at ${near[0].name}.`, `Jesteś w: ${near[0].name}.`)); }
      else {
        const r = await reverseGeocode(pos.lat, pos.lon, lang);
        if (r) await choose({ ...r, lat: pos.lat, lon: pos.lon });
        else await pickPlace(await saveManualPlace({ name: t('My location', 'Moja lokalizacja'), lat: pos.lat, lon: pos.lon, source: 'map' }, lang));
      }
    } catch (e) { toast.error(String((e as Error).message || e)); }
    setNearBusy(false);
  };
  const findNearby = async () => {
    setNearBusy(true);
    try {
      const pos = me || (await currentPosition());
      setMe({ lat: pos.lat, lon: pos.lon });
      const list = await nearbyResorts(pos.lat, pos.lon, lang, 80);
      setNearby(list);
      if (!list.length) toast(t('No ski areas found within 80 km.', 'Brak ośrodków w promieniu 80 km.'));
    } catch (e) { toast.error(String((e as Error).message || e)); }
    setNearBusy(false);
  };

  if (value) {
    return (
      <>
        <SelectedPlace id={value.id} snap={value} onClear={() => onChange(undefined)} onDetails={() => setDetails(true)} />
        <PlaceDetails id={value.id} open={details} onOpenChange={setDetails} />
      </>
    );
  }

  const quick = [...favorites, ...usage.recent.filter((r) => !favorites.some((f) => f.id === r.id))].slice(0, 8);
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search ski resorts, glaciers, towns…', 'Szukaj ośrodków, lodowców, miejscowości…')} className="pl-10 pr-10" aria-label={t('Search ski resort', 'Szukaj ośrodka')} autoComplete="off" />
        {busy ? <Spinner className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2" /> : q ? <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-text-3" onClick={() => setQ('')} aria-label={t('Clear', 'Wyczyść')}><X className="h-4 w-4" /></button> : null}
      </div>
      {q.trim().length >= 2 ? (
        <div className="mt-2 overflow-hidden rounded-2xl border border-line bg-card" role="listbox">
          {offline ? <div className="border-b border-line px-4 py-2 text-[12px] text-warn">{t('Offline: showing saved places and earlier results.', 'Offline: pokazuję zapisane miejsca i wcześniejsze wyniki.')}</div> : null}
          {hits.map((h) => <HitRow key={h.key} h={h} onPick={() => choose(h)} />)}
          {!busy && !hits.length ? <div className="px-4 py-3 text-sm text-text-2">{t('No match. You can add it yourself.', 'Brak wyników. Możesz dodać je ręcznie.')}</div> : null}
          <button type="button" onClick={() => setManual(true)} className="flex w-full items-center gap-2 border-t border-line px-4 py-3 text-left text-sm font-medium text-accent hover:bg-card-2"><Plus className="h-4 w-4" />{t(`Add “${q.trim()}” manually`, `Dodaj „${q.trim()}” ręcznie`)}</button>
        </div>
      ) : (
        <>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button size="sm" onClick={useLocation} loading={nearBusy}><LocateFixed className="h-4 w-4" />{t('Use my current location', 'Użyj mojej lokalizacji')}</Button>
            <Button size="sm" onClick={findNearby} disabled={nearBusy}><Navigation className="h-4 w-4" />{t('Find nearby ski resorts', 'Ośrodki w pobliżu')}</Button>
            <Button size="sm" onClick={() => setManual(true)}><Pencil className="h-4 w-4" />{t('Add location manually', 'Dodaj ręcznie')}</Button>
          </div>
          {nearby ? (
            <div className="mt-2 overflow-hidden rounded-2xl border border-line bg-card">
              <div className="flex items-center justify-between border-b border-line px-4 py-2 text-[12px] font-semibold text-text-3">{t('Nearby ski areas', 'Ośrodki w pobliżu')}<button type="button" onClick={() => setNearby(null)} aria-label={t('Close', 'Zamknij')}><X className="h-4 w-4" /></button></div>
              {nearby.map((h) => <HitRow key={h.key} h={h} onPick={() => choose(h)} />)}
            </div>
          ) : null}
          {quick.length ? (
            <div className="mt-3">
              <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-text-3">{t('Favorites and recently visited', 'Ulubione i ostatnio odwiedzone')}</div>
              <div className="flex flex-wrap gap-2">
                {quick.map((p) => (
                  <button key={p.id} type="button" onClick={() => pickPlace(p)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-card-2 px-3 text-[13px] font-medium hover:border-line-strong">
                    {p.favorite ? <Star className="h-3.5 w-3.5 fill-gold text-gold" aria-hidden /> : null}<span>{flag(p.cc)}</span>{p.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {usage.frequent.length > 1 ? (
            <div className="mt-3">
              <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-text-3">{t('Frequently visited', 'Najczęściej odwiedzane')}</div>
              <div className="flex flex-wrap gap-2">
                {usage.frequent.map(({ place: p, count }) => (
                  <button key={p.id} type="button" onClick={() => pickPlace(p)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-card-2 px-3 text-[13px] font-medium hover:border-line-strong">
                    <span>{flag(p.cc)}</span>{p.name}<span className="num text-text-3">×{count}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
      <ManualPlace open={manual} onOpenChange={setManual} initialName={q.trim()} near={me} onSaved={(p) => { setManual(false); pickPlace(p); }} />
    </div>
  );
}

function HitRow({ h, onPick }: { h: PlaceHit; onPick: () => void }) {
  const { t } = usePrefs();
  return (
    <button type="button" role="option" aria-selected={false} onClick={onPick} className="flex w-full items-center gap-3 border-b border-line px-4 py-2.5 text-left last:border-0 hover:bg-card-2">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-card-2 text-xl">
        {h.photoUrl ? <img src={h.photoUrl} alt="" className="h-full w-full object-cover" /> : (flag(h.cc) || <MapPin className="h-4 w-4 text-text-3" />)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{h.name}</span>
        <span className="block truncate text-[12.5px] text-text-3">{[h.region, h.country].filter(Boolean).join(', ') || '—'}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <Badge tone={h.kind === 'ski' || h.kind === 'glacier' ? 'blue' : 'gray'}>{h.source === 'saved' ? t('Saved', 'Zapisane') : kindLabel(h.kind, t)}</Badge>
        {h.distanceKm != null ? <span className="num text-[11.5px] text-text-3">{h.distanceKm < 10 ? h.distanceKm.toFixed(1) : Math.round(h.distanceKm)} km</span> : null}
      </span>
    </button>
  );
}

function SelectedPlace({ id, snap, onClear, onDetails }: { id: string; snap: PlaceSnap; onClear: () => void; onDetails: () => void }) {
  const { t } = usePrefs();
  const p = useLiveQuery(() => db.places.get(id), [id]);
  const place = p || (snap as Place);
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-card-2 p-2.5">
      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-card-3">
        {place.photoUrl ? <img src={place.photoUrl} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center text-2xl">{flag(place.cc) || <Mountain className="h-5 w-5 text-text-3" />}</div>}
      </div>
      <button type="button" onClick={onDetails} className="min-w-0 flex-1 text-left">
        <div className="flex items-center gap-1.5 truncate text-[15px] font-semibold">{flag(place.cc)} {place.name}{p?.favorite ? <Star className="h-3.5 w-3.5 shrink-0 fill-gold text-gold" aria-label={t('Favorite', 'Ulubione')} /> : null}</div>
        <div className="truncate text-[12.5px] text-text-3">
          {[place.region, place.country].filter(Boolean).join(', ')}
          {place.elevation != null ? ` · ${Math.round(place.elevation)} m` : ''}
          {p?.baseElev != null && p.topElev != null ? ` · ${p.baseElev}–${p.topElev} m` : ''}
        </div>
      </button>
      <Button size="sm" variant="ghost" onClick={onDetails}>{t('Details', 'Szczegóły')}</Button>
      <Button size="icon-sm" variant="ghost" onClick={onClear} aria-label={t('Change place', 'Zmień miejsce')}><X className="h-4 w-4" /></Button>
    </div>
  );
}

const DIFF_COLOR: Record<string, string> = { novice: '#3ddc6f', easy: '#338ced', intermediate: '#ff5a4f', advanced: '#a1a1a8', expert: '#f0bd4f', freeride: '#e76624' };

export function PlaceDetails({ id, open, onOpenChange }: { id: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t, lang, locale } = usePrefs();
  const p = useLiveQuery(() => db.places.get(id), [id]);
  const [slope, setSlope] = useState('');
  const [loading, setLoading] = useState(false);
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    if (open && p && p.lat != null && (p.baseElev == null || !p.photoUrl) && !loading) {
      setLoading(true);
      enrichPlace(p.id, lang).finally(() => setLoading(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, p?.id]);
  if (!p) return null;
  const markers = p.lat != null && p.lon != null ? [{ id: p.id, lat: p.lat, lon: p.lon, color: '#8fd3ff', label: p.name }] : [];
  const addSlope = async () => {
    const s = slope.trim();
    if (!s) return;
    await save(db.places, { ...p, slopes: [...new Set([...(p.slopes || []), s])] });
    setSlope('');
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange} size="lg" title={<span>{flag(p.cc)} {p.name}</span>} description={[p.region, p.country].filter(Boolean).join(', ')}
      footer={<>
        <Button onClick={() => save(db.places, { ...p, favorite: !p.favorite })}><Star className={cn('h-4 w-4', p.favorite && 'fill-gold text-gold')} />{p.favorite ? t('Saved as favorite', 'W ulubionych') : t('Save as favorite', 'Dodaj do ulubionych')}</Button>
        <Button onClick={() => setEdit(true)}><Pencil className="h-4 w-4" />{t('Edit', 'Edytuj')}</Button>
      </>}
    >
      {p.photoUrl ? (
        <figure className="mb-4 overflow-hidden rounded-2xl">
          <img src={p.photoUrl} alt={p.name} className="max-h-60 w-full object-cover" />
          <figcaption className="bg-card-2 px-3 py-1.5 text-[11px] text-text-3">{t('Photo', 'Zdjęcie')}: {p.wikiUrl ? <a className="underline" href={p.wikiUrl} target="_blank" rel="noreferrer">{p.photoCredit || 'Wikipedia'}</a> : p.photoCredit}</figcaption>
        </figure>
      ) : null}
      {markers.length ? <MapView markers={markers} height={240} zoom={11} center={[p.lat!, p.lon!]} fit={false} className="mb-4 overflow-hidden rounded-2xl" /> : <p className="mb-4 rounded-xl bg-card-2 p-3 text-sm text-text-2">{t('No map position yet. Use Edit to pick it on the map.', 'Brak pozycji na mapie. Użyj Edytuj, aby wskazać ją na mapie.')}</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Info label={t('Elevation here', 'Wysokość punktu')} value={p.elevation != null ? `${Math.round(p.elevation)} m` : '–'} />
        <Info label={t('Base (est.)', 'Dół (szac.)')} value={p.baseElev != null ? `${p.baseElev} m` : loading ? '…' : '–'} />
        <Info label={t('Top (est.)', 'Góra (szac.)')} value={p.topElev != null ? `${p.topElev} m` : loading ? '…' : '–'} />
        <Info label={t('Lifts', 'Wyciągi')} value={p.lifts != null ? String(p.lifts) : loading ? '…' : '–'} />
      </div>
      <p className="mt-2 text-[12px] text-text-3">
        {p.lat != null ? `GPS ${p.lat.toFixed(5)}, ${p.lon!.toFixed(5)} · ` : ''}
        {t('Base and top are estimated from OpenStreetMap lift stations and a terrain model.', 'Dół i góra są szacowane z położenia stacji wyciągów (OpenStreetMap) i modelu terenu.')}
      </p>
      {p.summary ? <p className="mt-3 text-sm leading-relaxed text-text-2">{p.summary}</p> : null}

      <div className="mt-5">
        <div className="mb-2 text-sm font-semibold">{t('My training slopes here', 'Moje trasy treningowe tutaj')}</div>
        <div className="flex flex-wrap gap-2">
          {(p.slopes || []).map((s) => (
            <span key={s} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-card-2 pl-3 pr-1.5 text-[13px]">{s}
              <button type="button" aria-label={t('Remove', 'Usuń')} onClick={() => save(db.places, { ...p, slopes: (p.slopes || []).filter((x) => x !== s) })} className="rounded-full p-1 text-text-3 hover:text-bad"><X className="h-3.5 w-3.5" /></button>
            </span>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <Input value={slope} onChange={(e) => setSlope(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addSlope(); }} placeholder={t('e.g. Race slope, Training slope 2', 'np. Trasa zawodów, Trasa 2')} />
          <Button onClick={addSlope} disabled={!slope.trim()}><Plus className="h-4 w-4" />{t('Add', 'Dodaj')}</Button>
        </div>
      </div>
      {p.pistes?.length ? (
        <div className="mt-5">
          <div className="mb-2 text-sm font-semibold">{t('Pistes on the map (OpenStreetMap)', 'Trasy na mapie (OpenStreetMap)')}</div>
          <div className="flex flex-wrap gap-1.5">
            {p.pistes.map((x) => (
              <button key={x.name} type="button" title={t('Add to my slopes', 'Dodaj do moich tras')} onClick={() => save(db.places, { ...p, slopes: [...new Set([...(p.slopes || []), x.name])] })} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line px-2.5 text-[12.5px] hover:bg-card-2">
                <span className="h-2 w-2 rounded-full" style={{ background: DIFF_COLOR[x.difficulty || ''] || 'var(--text-3)' }} />{x.name}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11.5px] text-text-3">{t('Tap a piste to add it to your slopes. Colours: piste difficulty.', 'Dotknij trasę, aby dodać ją do swoich. Kolory: trudność trasy.')}</p>
        </div>
      ) : null}
      <EditPlace place={p} open={edit} onOpenChange={setEdit} locale={locale} />
    </Sheet>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-card-2 p-2.5"><div className="text-[11.5px] text-text-3">{label}</div><div className="num text-[15px] font-semibold">{value}</div></div>;
}

function EditPlace({ place, open, onOpenChange, locale }: { place: Place; open: boolean; onOpenChange: (v: boolean) => void; locale: string }) {
  const { t } = usePrefs();
  const [d, setD] = useState(place);
  useEffect(() => { if (open) setD(place); }, [open, place]);
  const countries = useMemo(() => countryOptions(locale), [locale]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('Edit place', 'Edytuj miejsce')} size="lg"
      footer={<Button variant="primary" onClick={async () => { const c = countries.find((x) => x.cc === d.cc); await save(db.places, { ...d, country: c?.name || d.country }); onOpenChange(false); }}>{t('Save', 'Zapisz')}</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Name', 'Nazwa')}><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <Field label={t('Country', 'Kraj')}><Select value={d.cc || ''} onChange={(e) => setD({ ...d, cc: e.target.value || undefined })}><option value="">—</option>{countries.map((c) => <option key={c.cc} value={c.cc}>{flag(c.cc)} {c.name}</option>)}</Select></Field>
        <Field label={t('Region', 'Region')}><Input value={d.region || ''} onChange={(e) => setD({ ...d, region: e.target.value })} /></Field>
        <Field label={t('Elevation (m)', 'Wysokość (m)')}><NumInput value={d.elevation} onChange={(v) => setD({ ...d, elevation: v })} unit="m" /></Field>
      </div>
      <div className="mt-3 text-sm text-text-2">{t('Tap the map to set the exact point.', 'Dotknij mapę, aby ustawić dokładny punkt.')}</div>
      <MapView height={260} zoom={d.lat != null ? 12 : 4} center={d.lat != null ? [d.lat, d.lon!] : [46.5, 11]} fit={false} pick={d.lat != null ? { lat: d.lat, lon: d.lon! } : null} onMapClick={(lat, lon) => setD({ ...d, lat, lon })} className="mt-2 overflow-hidden rounded-2xl" />
    </Sheet>
  );
}

/** Add any place by hand, including small private slopes missing from online maps. */
export function ManualPlace({ open, onOpenChange, initialName, near, onSaved }: { open: boolean; onOpenChange: (v: boolean) => void; initialName?: string; near?: { lat: number; lon: number }; onSaved: (p: Place) => void }) {
  const { t, lang, locale } = usePrefs();
  const countries = useMemo(() => countryOptions(locale), [locale]);
  const [name, setName] = useState('');
  const [cc, setCc] = useState('');
  const [region, setRegion] = useState('');
  const [pt, setPt] = useState<{ lat: number; lon: number } | null>(null);
  const [lat, setLat] = useState(''); const [lon, setLon] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setName(initialName || ''); setPt(near || null); } }, [open, initialName, near]);
  useEffect(() => { if (pt) { setLat(pt.lat.toFixed(5)); setLon(pt.lon.toFixed(5)); } }, [pt]);
  const onMap = async (la: number, lo: number) => {
    setPt({ lat: la, lon: lo });
    const r = await reverseGeocode(la, lo, lang);
    if (r) { if (!name) setName(r.name); if (!cc && r.cc) setCc(r.cc); if (!region && r.region) setRegion(r.region); }
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('Add a place', 'Dodaj miejsce')} description={t('For small or private training slopes too.', 'Także dla małych lub prywatnych stoków.')} size="lg"
      footer={<Button variant="primary" loading={busy} disabled={!name.trim()} onClick={async () => {
        setBusy(true);
        const la = num(lat), lo = num(lon);
        const p = await saveManualPlace({ name, cc: cc || undefined, region: region || undefined, lat: la, lon: lo, source: pt ? 'map' : 'manual' }, lang);
        setBusy(false);
        onSaved(p);
      }}>{t('Save place', 'Zapisz miejsce')}</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Name', 'Nazwa')}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('e.g. Club training slope', 'np. Stok klubowy')} /></Field>
        <Field label={t('Country', 'Kraj')}><Select value={cc} onChange={(e) => setCc(e.target.value)}><option value="">—</option>{countries.map((c) => <option key={c.cc} value={c.cc}>{flag(c.cc)} {c.name}</option>)}</Select></Field>
        <Field label={t('Region', 'Region')} optional><Input value={region} onChange={(e) => setRegion(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('Latitude', 'Szerokość')} optional><Input inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} /></Field>
          <Field label={t('Longitude', 'Długość')} optional><Input inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} /></Field>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 text-sm text-text-2"><Snowflake className="h-4 w-4 text-accent" />{t('Or tap the map to select the point.', 'Albo dotknij mapę, aby wskazać punkt.')}</div>
      <MapView height={280} zoom={pt ? 12 : 4} center={pt ? [pt.lat, pt.lon] : [46.5, 11]} fit={false} pick={pt} onMapClick={onMap} className="mt-2 overflow-hidden rounded-2xl" />
      <p className="mt-2 text-[12px] text-text-3"><ExternalLink className="mr-1 inline h-3 w-3" />{t('Map data © OpenStreetMap contributors.', 'Dane mapy © autorzy OpenStreetMap.')}</p>
    </Sheet>
  );
}

