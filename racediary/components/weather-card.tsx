'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Pencil, RefreshCw, RotateCcw, Sun, Sunrise, Sunset } from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { FIELD_NAMES, FIELD_UNITS, WEATHER_FIELDS, compass, fetchWeather, shownValue, weatherCodeInfo } from '@/lib/weather';
import type { WeatherData, WeatherField } from '@/lib/types';
import { cn } from '@/lib/util';
import { Badge, Button, NumInput } from './ui';

export function WeatherIcon({ code, className }: { code?: number; className?: string }) {
  const i = weatherCodeInfo(code, 'en').icon;
  const C = { sun: Sun, partly: CloudSun, cloud: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, snow: CloudSnow, storm: CloudLightning }[i];
  return <C className={className} aria-hidden />;
}

/** Automatic weather for the session (Open-Meteo), with every value correctable by the athlete. */
export function WeatherCard({ weather, onChange, lat, lon, elevation, date, start, end, auto = true }: {
  weather?: WeatherData; onChange: (w?: WeatherData) => void; lat?: number; lon?: number; elevation?: number; date: string; start?: string; end?: string; auto?: boolean;
}) {
  const { t, lang } = usePrefs();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [editing, setEditing] = useState<WeatherField | null>(null);
  const [expanded, setExpanded] = useState(false);
  const lastKey = useRef('');
  const key = `${lat?.toFixed(3)},${lon?.toFixed(3)},${date},${start || ''},${end || ''},${elevation ?? ''}`;
  const stale = weather?.source === 'open-meteo' && (weather.from?.slice(0, 10) !== date || (lat != null && weather.lat != null && Math.abs(weather.lat - lat) > 0.02));

  const load = async () => {
    if (lat == null || lon == null) return;
    setBusy(true); setErr(undefined);
    const r = await fetchWeather({ lat, lon, date, start, end, elevation }, lang);
    setBusy(false);
    if (r.ok) onChange({ ...r.data, manual: weather?.manual });
    else setErr(r.message);
  };
  useEffect(() => {
    if (!auto || lat == null || lon == null || key === lastKey.current) return;
    if (weather && !stale) { lastKey.current = key; return; }
    lastKey.current = key;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, auto]);

  const setManual = (f: WeatherField, v?: number) => {
    const base: WeatherData = weather || { source: 'manual', values: {} };
    const manual = { ...(base.manual || {}) };
    if (v == null) delete manual[f]; else manual[f] = v;
    onChange({ ...base, manual });
  };
  const info = weatherCodeInfo(weather?.code, lang);
  const temp = shownValue(weather, 'temp');

  return (
    <div className="rounded-2xl border border-line bg-gradient-to-br from-card-2 to-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent"><WeatherIcon code={weather?.code} className="h-6 w-6" /></div>
          <div>
            <div className="num text-[28px] font-bold leading-none">{temp.v != null ? `${temp.v.toFixed(1)}°C` : '–'}</div>
            <div className="mt-1 text-[13px] text-text-2">{info.label || t('Weather', 'Pogoda')}{weather?.tempMin != null && weather.tempMax != null ? ` · ${t('day', 'dzień')} ${Math.round(weather.tempMin)}° / ${Math.round(weather.tempMax)}°` : ''}</div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          {weather?.source === 'open-meteo'
            ? <Badge tone="blue" title={t('Model estimate, not a measurement on your slope', 'Szacunek modelu, nie pomiar na stoku')}>{t('Estimated', 'Szacunek')} · Open-Meteo {weather.api === 'archive' ? t('archive', 'archiwum') : t('forecast model', 'model')}</Badge>
            : weather ? <Badge tone="gold">{t('Reported by you', 'Twoje dane')}</Badge> : null}
          <Button size="sm" variant="ghost" onClick={load} loading={busy} disabled={lat == null}><RefreshCw className="h-3.5 w-3.5" />{weather?.source === 'open-meteo' ? t('Refresh', 'Odśwież') : t('Get weather', 'Pobierz pogodę')}</Button>
        </div>
      </div>
      {lat == null && !weather ? <p className="mt-3 text-[13px] text-text-3">{t('Pick a place to get the weather automatically, or type values yourself.', 'Wybierz miejsce, aby pobrać pogodę, albo wpisz wartości sam.')}</p> : null}
      {err ? <p className="mt-3 rounded-xl bg-bad-soft px-3 py-2 text-[13px] text-bad">{err}</p> : null}
      {stale ? <p className="mt-3 rounded-xl bg-gold-soft px-3 py-2 text-[13px] text-gold">{t('The date or place changed. Refresh to update the weather.', 'Zmieniła się data lub miejsce. Odśwież pogodę.')}</p> : null}
      {!weather && !expanded ? (
        <Button size="sm" className="mt-3" onClick={() => setExpanded(true)}><Pencil className="h-3.5 w-3.5" />{t('Enter values yourself', 'Wpisz wartości sam')}</Button>
      ) : <>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {WEATHER_FIELDS.map((f) => {
          const s = shownValue(weather, f);
          const na = weather?.unavailable?.includes(f) && !s.manual;
          return (
            <div key={f} className={cn('rounded-xl border p-2.5', s.manual ? 'border-gold/40 bg-gold-soft' : 'border-line bg-card')}>
              <div className="flex items-center justify-between gap-1 text-[11.5px] text-text-3">
                <span className="truncate">{lang === 'pl' ? FIELD_NAMES[f][1] : FIELD_NAMES[f][0]}</span>
                {s.manual ? <button type="button" onClick={() => setManual(f)} title={t('Back to the model value', 'Przywróć wartość modelu')} className="text-gold"><RotateCcw className="h-3 w-3" /></button>
                  : <button type="button" onClick={() => setEditing(editing === f ? null : f)} title={t('Correct this value', 'Popraw tę wartość')} className="text-text-3 hover:text-text"><Pencil className="h-3 w-3" /></button>}
              </div>
              {editing === f ? (
                <NumInput value={s.v} onChange={(v) => setManual(f, v)} unit={FIELD_UNITS[f]} className="mt-1" aria-label={FIELD_NAMES[f][0]} />
              ) : (
                <div className="num mt-0.5 flex items-center gap-1 text-[15px] font-semibold">
                  {f === 'windDir' && s.v != null ? <ArrowUp className="h-3.5 w-3.5 text-accent" style={{ transform: `rotate(${(s.v + 180) % 360}deg)` }} aria-hidden /> : null}
                  {s.v != null ? (f === 'windDir' ? `${compass(s.v)} ${Math.round(s.v)}°` : `${f === 'freezing' ? Math.round(s.v).toLocaleString() : s.v} ${FIELD_UNITS[f]}`) : na ? <span className="text-[12px] font-normal text-text-3">{t('Not available', 'Brak danych')}</span> : '–'}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-text-3">
        {weather?.sunrise ? <span className="inline-flex items-center gap-1"><Sunrise className="h-3.5 w-3.5" />{weather.sunrise}</span> : null}
        {weather?.sunset ? <span className="inline-flex items-center gap-1"><Sunset className="h-3.5 w-3.5" />{weather.sunset}</span> : null}
        {weather?.from ? <span>{t('Hours', 'Godziny')} {weather.from.slice(11, 16)}–{weather.to?.slice(11, 16)}</span> : null}
        {weather?.elevation != null ? <span>{t('Elevation used', 'Wysokość')} {Math.round(weather.elevation)} m</span> : null}
        <span>{t('Tap ✎ to correct a value. Your corrections are shown in gold.', 'Dotknij ✎, aby poprawić wartość. Twoje poprawki są złote.')}</span>
      </div>
      </>}
    </div>
  );
}
