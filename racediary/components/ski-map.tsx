'use client';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clapperboard, Map as MapIcon, MapPin, Snowflake, Star, Trophy } from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { seasonsIn, useData } from '@/lib/stats';
import { placeStats, type PlaceStats } from '@/lib/analysis';
import { label, SNOW } from '@/lib/labels';
import { countryName, flag, fmtDate, seasonOf, today } from '@/lib/util';
import { Badge, Card, Empty, PageHeader, Segmented, Select, Skeleton, Spinner } from './ui';
import { SERIES } from './charts';
import { SessionRow } from './session-bits';
import { VideoThumb } from './fields';

const MapView = dynamic(() => import('./map-view'), { ssr: false, loading: () => <Skeleton className="h-[420px] w-full" /> });

export function SkiMap() {
  const { t, locale, theme } = usePrefs();
  const data = useData();
  const [scope, setScope] = useState<'season' | 'all'>('all');
  const [season, setSeason] = useState(seasonOf(today()));
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => { const p = new URLSearchParams(window.location.search).get('p'); if (p) setSel(p); }, []);

  const places = useMemo(() => {
    if (!data) return [];
    const ss = scope === 'all' ? data.sessions : data.sessions.filter((s) => seasonOf(s.date) === season);
    return placeStats(data, ss);
  }, [data, scope, season]);
  if (!data) return <div className="flex justify-center py-20"><Spinner /></div>;

  const withCoords = places.filter((p) => p.place.lat != null && p.place.lon != null);
  const maxDays = Math.max(1, ...withCoords.map((p) => p.days));
  const markers = withCoords.map((p) => ({
    id: p.place.id, lat: p.place.lat!, lon: p.place.lon!, label: `${p.place.name} · ${p.days} ${t(p.days === 1 ? 'day' : 'days', 'dni')}`,
    color: p.races && p.races >= p.sessions.length / 2 ? SERIES.competition[theme] : SERIES.training[theme], size: 14 + Math.round((p.days / maxDays) * 14),
  }));
  const current = places.find((p) => p.place.id === sel);

  return (
    <div className="space-y-4">
      <PageHeader title={t('Ski map', 'Mapa')} subtitle={t('Every resort you trained or raced at.', 'Każdy ośrodek, w którym trenowałeś lub startowałeś.')} />
      <div className="flex flex-wrap items-center gap-2">
        <Segmented size="sm" value={scope} onChange={setScope} options={[{ value: 'all', label: t('Career', 'Kariera') }, { value: 'season', label: t('One season', 'Jeden sezon') }]} />
        {scope === 'season' ? <Select className="h-9 w-auto text-sm" value={season} onChange={(e) => setSeason(e.target.value)}>{seasonsIn(data).map((s) => <option key={s} value={s}>{s}</option>)}</Select> : null}
        <span className="text-[13px] text-text-3">{t(`${places.length} resorts`, `${places.length} ośrodków`)} · <span style={{ color: SERIES.training[theme] }}>●</span> {t('mostly training', 'głównie trening')} · <span style={{ color: SERIES.competition[theme] }}>●</span> {t('mostly racing', 'głównie zawody')}</span>
      </div>
      {!places.length ? <Empty icon={<MapIcon />} title={t('No places yet', 'Brak miejsc')} text={t('Choose a ski resort when you add a session and it appears on the map.', 'Wybierz ośrodek przy dodawaniu treningu, a pojawi się na mapie.')} /> : (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <Card className="overflow-hidden p-0">
            <MapView markers={markers} height="min(62vh, 560px)" zoom={5} onMarkerClick={(id) => setSel(id)} />
          </Card>
          <div className="space-y-3">
            {current ? <PlaceCard p={current} onClose={() => setSel(null)} /> : null}
            <Card className="p-2">
              <ul className="max-h-[480px] overflow-y-auto">
                {places.map((p) => (
                  <li key={p.place.id}>
                    <button type="button" onClick={() => setSel(p.place.id)} className={`flex w-full items-center gap-3 rounded-xl p-2.5 text-left hover:bg-card-2 ${sel === p.place.id ? 'bg-card-2' : ''}`}>
                      <span className="text-[20px]">{flag(p.place.cc) || '📍'}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-semibold">{p.place.name}</span><span className="block truncate text-[12px] text-text-3">{p.place.region || countryName(p.place.cc, locale)}{p.lastVisit ? ` · ${t('last', 'ostatnio')} ${fmtDate(p.lastVisit, locale)}` : ''}</span></span>
                      <span className="text-right"><span className="num block text-[15px] font-bold">{p.days}</span><span className="block text-[11px] text-text-3">{t('days', 'dni')}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
              {places.length > withCoords.length ? <p className="px-2.5 pb-2 text-[12px] text-text-3">{t(`${places.length - withCoords.length} place(s) have no map position; add one by editing the place in a session.`, `${places.length - withCoords.length} miejsc nie ma pozycji na mapie; dodasz ją, edytując miejsce w treningu.`)}</p> : null}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function PlaceCard({ p, onClose }: { p: PlaceStats; onClose: () => void }) {
  const { t, lang, locale } = usePrefs();
  const [all, setAll] = useState(false);
  const list = [...p.sessions].reverse();
  return (
    <Card className="overflow-hidden p-0">
      {p.place.photoUrl ? <div className="relative h-36 w-full bg-card-2"><img src={p.place.photoUrl} alt="" className="h-full w-full object-cover" />{p.place.photoCredit ? <span className="absolute bottom-1 right-2 text-[10px] text-white/80 drop-shadow">{p.place.photoCredit}</span> : null}</div> : null}
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[18px] font-bold">{flag(p.place.cc)} {p.place.name}</h2>
            <div className="text-[13px] text-text-2">{[p.place.region, countryName(p.place.cc, locale)].filter(Boolean).join(', ')}{p.place.topElev ? ` · ${p.place.baseElev ? `${p.place.baseElev}–` : ''}${p.place.topElev} m` : ''}</div>
          </div>
          <button type="button" onClick={onClose} className="text-[13px] text-text-3 hover:text-text">{t('Close', 'Zamknij')}</button>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <Num icon={<CalendarDays />} v={p.days} l={t('days trained', 'dni treningu')} />
          <Num icon={<MapPin />} v={p.visits} l={t('visits', 'wizyty')} />
          <Num icon={<Snowflake />} v={p.runs} l={t('runs', 'przejazdy')} />
          <Num icon={<Trophy />} v={p.races} l={t('competitions', 'zawody')} />
          <Num icon={<Star />} v={p.avgRating != null ? p.avgRating.toFixed(1) : '–'} l={`${t('avg rating', 'śr. ocena')} · n=${p.ratedN}`} />
          <Num icon={<Clapperboard />} v={p.videos.length} l={t('videos', 'filmy')} />
        </div>
        <div className="mt-3 text-[12.5px] text-text-2">{t('First visit', 'Pierwsza wizyta')}: {fmtDate(p.firstVisit, locale)} · {t('last visit', 'ostatnia')}: {fmtDate(p.lastVisit, locale)}</div>
        {p.snow.length ? <div className="mt-2 flex flex-wrap gap-1.5">{p.snow.map((s) => <Badge key={s.k} tone="blue">{label(lang, SNOW[s.k].name)} ×{s.n}</Badge>)}</div> : null}
        {p.videos.length ? (
          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
            {p.videos.slice(0, 8).map((v) => <Link key={v.id} href={`/player/?v=${v.id}`} className="w-28 shrink-0"><VideoThumb v={v} className="aspect-video w-full rounded-xl" /></Link>)}
          </div>
        ) : null}
        <div className="-mx-2 mt-3">
          {(all ? list : list.slice(0, 4)).map((s) => <SessionRow key={s.id} s={s} />)}
        </div>
        {list.length > 4 ? <button type="button" onClick={() => setAll(!all)} className="mt-1 text-sm font-semibold text-accent">{all ? t('Show less', 'Pokaż mniej') : t(`Show all ${list.length}`, `Pokaż wszystkie (${list.length})`)}</button> : null}
      </div>
    </Card>
  );
}
function Num({ icon, v, l }: { icon: React.ReactNode; v: React.ReactNode; l: string }) {
  return <div className="rounded-xl bg-card-2 p-2"><div className="mx-auto mb-0.5 flex justify-center text-accent [&>svg]:h-3.5 [&>svg]:w-3.5">{icon}</div><div className="num text-[16px] font-bold">{v}</div><div className="truncate text-[10.5px] text-text-3">{l}</div></div>;
}
