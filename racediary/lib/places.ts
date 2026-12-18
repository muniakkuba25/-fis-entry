'use client';
import { db, getKv, now, save, setKv, uid } from './db';
import { asset, km, normalize } from './util';
import type { Lang } from './i18n';
import type { Place, PlaceSnap } from './types';

/** One search suggestion, from any source. */
export interface PlaceHit {
  key: string;
  name: string;
  country?: string;
  cc?: string;
  region?: string;
  lat?: number;
  lon?: number;
  elevation?: number;
  kind: 'ski' | 'glacier' | 'town' | 'peak' | 'other';
  source: 'saved' | 'builtin' | 'photon' | 'open-meteo';
  placeId?: string;
  distanceKm?: number;
  photoUrl?: string;
}

const PHOTON = 'https://photon.komoot.io';
const GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
const ELEV = 'https://api.open-meteo.com/v1/elevation';
const OVERPASS = 'https://overpass-api.de/api/interpreter';

async function getJson<T>(url: string, signal?: AbortSignal, init?: RequestInit, timeoutMs = 9000): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal });
    if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
    return (await r.json()) as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/* ---------- built-in ski venues (offline) ---------- */
interface Venue { n: string; c?: string; lat?: number; lon?: number; e?: number }
let venuesP: Promise<Venue[]> | null = null;
export function loadVenues(): Promise<Venue[]> {
  if (!venuesP) {
    venuesP = fetch(asset('/data/venues.json')).then((r) => (r.ok ? r.json() : { venues: [] })).then((j) => (j.venues || []) as Venue[]).catch(() => []);
  }
  return venuesP;
}
const countryName = (cc: string | undefined, lang: Lang) => {
  if (!cc) return undefined;
  try { return new Intl.DisplayNames([lang === 'pl' ? 'pl' : 'en'], { type: 'region' }).of(cc) || cc; } catch { return cc; }
};

/* ---------- search providers ---------- */
function matchScore(name: string, q: string) {
  const n = normalize(name), s = normalize(q);
  if (!s) return 0;
  if (n === s) return 100;
  if (n.startsWith(s)) return 80;
  if (n.split(/[\s\-/|(),]+/).some((w) => w.startsWith(s))) return 60;
  if (n.includes(s)) return 40;
  return 0;
}

async function searchSaved(q: string, lang: Lang): Promise<PlaceHit[]> {
  const all = await db.places.toArray();
  return all
    .map((p) => ({ p, s: matchScore(p.name, q) + (p.favorite ? 10 : 0) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 6)
    .map(({ p }) => ({ key: 'saved:' + p.id, placeId: p.id, name: p.name, cc: p.cc, country: p.country || countryName(p.cc, lang), region: p.region, lat: p.lat, lon: p.lon, elevation: p.elevation, kind: 'ski' as const, source: 'saved' as const, photoUrl: p.photoUrl }));
}

async function searchBuiltin(q: string, lang: Lang): Promise<PlaceHit[]> {
  const vs = await loadVenues();
  return vs
    .map((v) => ({ v, s: matchScore(v.n, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 6)
    .map(({ v }) => ({ key: `builtin:${v.n}:${v.c}`, name: v.n, cc: v.c, country: countryName(v.c, lang), lat: v.lat, lon: v.lon, elevation: v.e, kind: 'ski' as const, source: 'builtin' as const }));
}

interface PhotonFeature { geometry: { coordinates: [number, number] }; properties: { osm_id: number; osm_type: string; osm_key: string; osm_value: string; name?: string; country?: string; countrycode?: string; state?: string; county?: string; city?: string } }
function photonKind(p: PhotonFeature['properties']): PlaceHit['kind'] {
  if (p.osm_value === 'winter_sports' || p.osm_key === 'piste' || p.osm_value === 'ski' || p.osm_value === 'ski_school') return 'ski';
  if (p.osm_value === 'glacier') return 'glacier';
  if (p.osm_value === 'peak') return 'peak';
  if (p.osm_key === 'place') return 'town';
  return 'other';
}
async function searchPhoton(q: string, lang: Lang, signal?: AbortSignal, bias?: { lat: number; lon: number }): Promise<PlaceHit[]> {
  const l = lang === 'pl' ? 'default' : 'en';
  const loc = bias ? `&lat=${bias.lat}&lon=${bias.lon}` : '';
  const base = `${PHOTON}/api/?q=${encodeURIComponent(q)}&lang=${l}${loc}`;
  const [ski, any] = await Promise.allSettled([
    getJson<{ features: PhotonFeature[] }>(`${base}&limit=6&osm_tag=landuse:winter_sports`, signal),
    getJson<{ features: PhotonFeature[] }>(`${base}&limit=8&osm_tag=place&osm_tag=natural:glacier&osm_tag=natural:peak&osm_tag=landuse:winter_sports`, signal),
  ]);
  const feats = [...(ski.status === 'fulfilled' ? ski.value.features : []), ...(any.status === 'fulfilled' ? any.value.features : [])];
  if (ski.status === 'rejected' && any.status === 'rejected') throw ski.reason;
  return feats.filter((f) => f.properties.name).map((f) => ({
    key: `photon:${f.properties.osm_type}${f.properties.osm_id}`,
    name: f.properties.name!,
    cc: f.properties.countrycode?.toUpperCase(),
    country: f.properties.country,
    region: f.properties.state || f.properties.county,
    lat: f.geometry.coordinates[1],
    lon: f.geometry.coordinates[0],
    kind: photonKind(f.properties),
    source: 'photon' as const,
  }));
}

interface OmGeo { id: number; name: string; latitude: number; longitude: number; elevation?: number; feature_code?: string; country_code?: string; country?: string; admin1?: string }
async function searchOpenMeteo(q: string, lang: Lang, signal?: AbortSignal): Promise<PlaceHit[]> {
  const j = await getJson<{ results?: OmGeo[] }>(`${GEOCODE}?name=${encodeURIComponent(q)}&count=8&language=${lang}&format=json`, signal);
  return (j.results || []).map((r) => ({
    key: `om:${r.id}`, name: r.name, cc: r.country_code?.toUpperCase(), country: r.country, region: r.admin1, lat: r.latitude, lon: r.longitude, elevation: r.elevation,
    kind: (r.feature_code === 'GLCR' ? 'glacier' : r.feature_code?.startsWith('PPL') ? 'town' : r.feature_code === 'PK' || r.feature_code === 'MT' ? 'peak' : 'other') as PlaceHit['kind'],
    source: 'open-meteo' as const,
  }));
}

const memo = new Map<string, PlaceHit[]>();
/** Live search across saved places, built-in ski venues, OpenStreetMap (Photon) and Open-Meteo. Results from the internet are cached for offline use. */
export async function searchPlaces(q: string, lang: Lang, signal?: AbortSignal, me?: { lat: number; lon: number }): Promise<{ hits: PlaceHit[]; offline: boolean }> {
  const query = q.trim();
  if (query.length < 2) return { hits: [], offline: false };
  const local = [...(await searchSaved(query, lang)), ...(await searchBuiltin(query, lang))];
  let remote: PlaceHit[] = [];
  let offline = false;
  const ck = `${lang}:${normalize(query)}`;
  if (memo.has(ck)) remote = memo.get(ck)!;
  else {
    const [ph, om] = await Promise.allSettled([searchPhoton(query, lang, signal, me), searchOpenMeteo(query, lang, signal)]);
    if (signal?.aborted) return { hits: [], offline: false };
    remote = [...(ph.status === 'fulfilled' ? ph.value : []), ...(om.status === 'fulfilled' ? om.value : [])];
    if (ph.status === 'rejected' && om.status === 'rejected') {
      offline = true;
      remote = (await getKv<Record<string, PlaceHit[]>>('placeCache', {}))[ck] || [];
    } else {
      memo.set(ck, remote);
      const cache = await getKv<Record<string, PlaceHit[]>>('placeCache', {});
      cache[ck] = remote;
      const keys = Object.keys(cache);
      if (keys.length > 300) for (const k of keys.slice(0, keys.length - 300)) delete cache[k];
      await setKv('placeCache', cache);
    }
  }
  // merge: saved first, then ski areas, then the rest; drop near-duplicates (same name within 3 km)
  const order: Record<PlaceHit['kind'], number> = { ski: 0, glacier: 1, town: 2, peak: 3, other: 4 };
  const merged: PlaceHit[] = [];
  const all = [...local, ...remote.sort((a, b) => order[a.kind] - order[b.kind] || matchScore(b.name, query) - matchScore(a.name, query))];
  for (const h of all) {
    if (me && h.lat != null && h.lon != null) h.distanceKm = km(me.lat, me.lon, h.lat, h.lon);
    const dup = merged.find((m) => normalize(m.name) === normalize(h.name) && (m.lat == null || h.lat == null || km(m.lat, m.lon!, h.lat, h.lon!) < 3) && (m.cc === h.cc || !m.cc || !h.cc));
    if (dup) {
      if (dup.lat == null && h.lat != null) { dup.lat = h.lat; dup.lon = h.lon; }
      if (!dup.region && h.region) dup.region = h.region;
      if (dup.elevation == null && h.elevation != null) dup.elevation = h.elevation;
      continue;
    }
    if (matchScore(h.name, query) === 0 && h.source !== 'photon' && h.source !== 'open-meteo') continue;
    merged.push({ ...h });
  }
  return { hits: merged.slice(0, 14), offline };
}

/** Reverse geocode a point to the nearest named place (for "Use my current location" and map picks). */
export async function reverseGeocode(lat: number, lon: number, lang: Lang): Promise<PlaceHit | null> {
  try {
    const j = await getJson<{ features: PhotonFeature[] }>(`${PHOTON}/reverse?lat=${lat}&lon=${lon}&lang=${lang === 'pl' ? 'default' : 'en'}&limit=1`);
    const f = j.features?.[0];
    if (!f) return null;
    const p = f.properties;
    return { key: `photon:${p.osm_type}${p.osm_id}`, name: p.name || p.city || p.county || p.state || `${lat.toFixed(4)}, ${lon.toFixed(4)}`, cc: p.countrycode?.toUpperCase(), country: p.country, region: p.state || p.county, lat, lon, kind: photonKind(p), source: 'photon' };
  } catch { return null; }
}

/** Ski areas near a point: OpenStreetMap ski areas (internet) plus built-in venues (offline). */
export async function nearbyResorts(lat: number, lon: number, lang: Lang, radiusKm = 80): Promise<PlaceHit[]> {
  const out: PlaceHit[] = [];
  try {
    const q = `[out:json][timeout:20];(way["landuse"="winter_sports"]["name"](around:${radiusKm * 1000},${lat},${lon});relation["landuse"="winter_sports"]["name"](around:${radiusKm * 1000},${lat},${lon}););out center tags 40;`;
    const j = await getJson<{ elements: { id: number; type: string; center?: { lat: number; lon: number }; tags: Record<string, string> }[] }>(OVERPASS, undefined, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 25000);
    for (const e of j.elements || []) {
      if (!e.center || !e.tags.name) continue;
      out.push({ key: `osm:${e.type}${e.id}`, name: e.tags.name, lat: e.center.lat, lon: e.center.lon, kind: 'ski', source: 'photon', distanceKm: km(lat, lon, e.center.lat, e.center.lon) });
    }
  } catch { /* offline: fall back to built-in list */ }
  const vs = await loadVenues();
  for (const v of vs) {
    if (v.lat == null || v.lon == null) continue;
    const d = km(lat, lon, v.lat, v.lon);
    if (d <= radiusKm && !out.some((o) => normalize(o.name) === normalize(v.n))) out.push({ key: `builtin:${v.n}:${v.c}`, name: v.n, cc: v.c, country: countryName(v.c, lang), lat: v.lat, lon: v.lon, elevation: v.e, kind: 'ski', source: 'builtin', distanceKm: d });
  }
  return out.sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9)).slice(0, 25);
}

export function currentPosition(timeout = 12000): Promise<{ lat: number; lon: number; acc: number }> {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) { rej(new Error('Location is not available in this browser.')); return; }
    navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }), (e) => rej(new Error(e.message || 'Location was blocked.')), { enableHighAccuracy: false, timeout, maximumAge: 300000 });
  });
}

/* ---------- details: elevation, lifts and pistes, photo ---------- */
export async function pointElevation(lat: number, lon: number): Promise<number | undefined> {
  try {
    const j = await getJson<{ elevation: number[] }>(`${ELEV}?latitude=${lat}&longitude=${lon}`);
    return j.elevation?.[0];
  } catch { return undefined; }
}

export interface SlopeInfo { pistes: { name: string; difficulty?: string }[]; lifts: number; base?: number; top?: number }
/** Ski lifts and named pistes within 5 km (OpenStreetMap). Base and top elevation are estimated from the lift stations with a terrain model. */
export async function slopeInfo(lat: number, lon: number): Promise<SlopeInfo | null> {
  try {
    const q = `[out:json][timeout:25];way["aerialway"~"chair_lift|gondola|cable_car|drag_lift|t-bar|j-bar|platter|mixed_lift|magic_carpet|rope_tow"](around:5000,${lat},${lon})->.l;.l out geom 60;way["piste:type"="downhill"]["name"](around:5000,${lat},${lon});out tags 120;`;
    const j = await getJson<{ elements: { type: string; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[] }>(OVERPASS, undefined, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 30000);
    const lifts = j.elements.filter((e) => e.tags?.aerialway && e.geometry?.length);
    const names = new Map<string, string | undefined>();
    for (const e of j.elements) if (e.tags?.['piste:type'] === 'downhill' && e.tags.name) names.set(e.tags.name, e.tags['piste:difficulty']);
    let base: number | undefined, top: number | undefined;
    const pts: { lat: number; lon: number }[] = [];
    for (const l of lifts.slice(0, 45)) { pts.push(l.geometry![0], l.geometry![l.geometry!.length - 1]); }
    if (pts.length) {
      const e = await getJson<{ elevation: number[] }>(`${ELEV}?latitude=${pts.map((p) => p.lat.toFixed(5)).join(',')}&longitude=${pts.map((p) => p.lon.toFixed(5)).join(',')}`);
      const ev = (e.elevation || []).filter((x) => typeof x === 'number');
      if (ev.length) { base = Math.round(Math.min(...ev)); top = Math.round(Math.max(...ev)); }
    }
    return { pistes: [...names.entries()].map(([name, difficulty]) => ({ name, difficulty })).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 80), lifts: lifts.length, base, top };
  } catch { return null; }
}

/** A photo and short description from Wikipedia, when an article about the place exists. */
export async function wikiInfo(name: string, lat: number | undefined, lon: number | undefined, lang: Lang): Promise<{ photoUrl?: string; summary?: string; url?: string; credit?: string } | null> {
  const langs = lang === 'pl' ? ['pl', 'en'] : ['en'];
  for (const l of langs) {
    try {
      const s = await getJson<{ title: string; extract?: string; thumbnail?: { source: string }; originalimage?: { source: string }; content_urls?: { desktop?: { page?: string } }; coordinates?: { lat: number; lon: number }; type?: string }>(`https://${l}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name.replace(/ /g, '_'))}`);
      if (s.type === 'disambiguation') continue;
      if (lat != null && lon != null && s.coordinates && km(lat, lon, s.coordinates.lat, s.coordinates.lon) > 40) continue;
      if (lat != null && lon != null && !s.coordinates) continue;
      return { photoUrl: s.thumbnail?.source, summary: s.extract, url: s.content_urls?.desktop?.page, credit: `Wikipedia (${l})` };
    } catch { /* try the next */ }
  }
  if (lat == null || lon == null) return null;
  try {
    const g = await getJson<{ query?: { geosearch?: { title: string; dist: number }[] } }>(`https://${langs[0]}.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${lat}%7C${lon}&gsradius=10000&gslimit=8&format=json&origin=*`);
    const list = g.query?.geosearch || [];
    const n = normalize(name).split(/\s+/)[0];
    const pick = list.find((x) => normalize(x.title).includes(n));
    if (!pick) return null;
    const s = await getJson<{ extract?: string; thumbnail?: { source: string }; content_urls?: { desktop?: { page?: string } } }>(`https://${langs[0]}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pick.title.replace(/ /g, '_'))}`);
    return { photoUrl: s.thumbnail?.source, summary: s.extract, url: s.content_urls?.desktop?.page, credit: `Wikipedia (${langs[0]})` };
  } catch { return null; }
}

/* ---------- saving places ---------- */
export function snap(p: Place): PlaceSnap {
  return { id: p.id, name: p.name, country: p.country, cc: p.cc, region: p.region, lat: p.lat, lon: p.lon, elevation: p.elevation };
}

/** Turn a search hit into a saved place (or return the saved one), filling coordinates and elevation when possible. */
export async function savePlaceFromHit(h: PlaceHit, lang: Lang): Promise<Place> {
  if (h.placeId) { const p = await db.places.get(h.placeId); if (p) return p; }
  const existing = (await db.places.toArray()).find((p) => normalize(p.name) === normalize(h.name) && (p.cc || '') === (h.cc || '') && (p.lat == null || h.lat == null || km(p.lat, p.lon!, h.lat, h.lon!) < 5));
  if (existing) return existing;
  let { lat, lon, elevation } = h;
  if (lat == null) {
    try {
      const r = await searchOpenMeteo(h.name.split(/[|/]/)[0].trim(), lang);
      const m = r.find((x) => !h.cc || x.cc === h.cc) || r[0];
      if (m) { lat = m.lat; lon = m.lon; elevation = m.elevation; }
    } catch { /* offline: saved without coordinates */ }
  }
  if (lat != null && lon != null && elevation == null) elevation = await pointElevation(lat, lon);
  const p: Place = { id: uid(), name: h.name, cc: h.cc, country: h.country || countryName(h.cc, lang), region: h.region, lat, lon, elevation, source: h.source === 'builtin' ? 'fis' : 'geocoder', slopes: [], createdAt: now(), updatedAt: now() };
  await db.places.put(p);
  return p;
}

export async function saveManualPlace(d: { name: string; cc?: string; region?: string; lat?: number; lon?: number; elevation?: number; source?: 'manual' | 'map' }, lang: Lang): Promise<Place> {
  let elevation = d.elevation;
  if (elevation == null && d.lat != null && d.lon != null) elevation = await pointElevation(d.lat, d.lon);
  const p: Place = { id: uid(), name: d.name.trim(), cc: d.cc, country: countryName(d.cc, lang), region: d.region, lat: d.lat, lon: d.lon, elevation, source: d.source || 'manual', slopes: [], createdAt: now(), updatedAt: now() };
  await db.places.put(p);
  return p;
}

/** Fetch slope information, elevations and a photo for a saved place (runs in the background after picking it). */
export async function enrichPlace(id: string, lang: Lang): Promise<Place | undefined> {
  const p = await db.places.get(id);
  if (!p || p.lat == null || p.lon == null) return p;
  const [info, wiki] = await Promise.all([p.baseElev == null ? slopeInfo(p.lat, p.lon) : Promise.resolve(null), p.photoUrl ? Promise.resolve(null) : wikiInfo(p.name, p.lat, p.lon, lang)]);
  const fresh = (await db.places.get(id)) || p;
  const next: Place = { ...fresh };
  if (info) {
    if (info.base != null) next.baseElev = info.base;
    if (info.top != null) next.topElev = info.top;
    next.pistes = info.pistes;
    next.lifts = info.lifts;
  }
  if (wiki) { next.photoUrl = wiki.photoUrl; next.summary = wiki.summary; next.wikiUrl = wiki.url; next.photoCredit = wiki.credit; }
  if (next.elevation == null) next.elevation = await pointElevation(p.lat, p.lon);
  await save(db.places, next);
  return next;
}

/** Recently and frequently used places, from your sessions. */
export async function usageStats(): Promise<{ recent: Place[]; frequent: { place: Place; count: number }[] }> {
  const sessions = await db.sessions.orderBy('date').reverse().toArray();
  const places = new Map((await db.places.toArray()).map((p) => [p.id, p]));
  const seen = new Set<string>();
  const recent: Place[] = [];
  const counts = new Map<string, number>();
  for (const s of sessions) {
    if (!s.placeId) continue;
    counts.set(s.placeId, (counts.get(s.placeId) || 0) + 1);
    const p = places.get(s.placeId);
    if (p && !seen.has(p.id) && recent.length < 8) { seen.add(p.id); recent.push(p); }
  }
  const frequent = [...counts.entries()].filter(([id]) => places.has(id)).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, count]) => ({ place: places.get(id)!, count }));
  return { recent, frequent };
}
