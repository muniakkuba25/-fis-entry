'use client';
import type { Lang } from './i18n';
import type { WeatherData, WeatherField } from './types';
import { daysBetween, today } from './util';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const HOURLY_ALL = ['temperature_2m', 'apparent_temperature', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'relative_humidity_2m', 'cloud_cover', 'snowfall', 'rain', 'weather_code', 'freezing_level_height'];
const FIELD_OF: Record<string, WeatherField> = {
  temperature_2m: 'temp', apparent_temperature: 'feels', wind_speed_10m: 'wind', wind_direction_10m: 'windDir', wind_gusts_10m: 'gusts',
  relative_humidity_2m: 'humidity', cloud_cover: 'cloud', snowfall: 'snowfall', rain: 'rain', freezing_level_height: 'freezing',
};
export const WEATHER_FIELDS: WeatherField[] = ['temp', 'feels', 'wind', 'windDir', 'gusts', 'humidity', 'cloud', 'snowfall', 'rain', 'freezing'];
export const FIELD_UNITS: Record<WeatherField, string> = { temp: '°C', feels: '°C', wind: 'km/h', windDir: '°', gusts: 'km/h', humidity: '%', cloud: '%', snowfall: 'cm', rain: 'mm', freezing: 'm' };
export const FIELD_NAMES: Record<WeatherField, [string, string]> = {
  temp: ['Temperature', 'Temperatura'], feels: ['Feels like', 'Odczuwalna'], wind: ['Wind', 'Wiatr'], windDir: ['Wind direction', 'Kierunek wiatru'], gusts: ['Gusts', 'Porywy'],
  humidity: ['Humidity', 'Wilgotność'], cloud: ['Cloud cover', 'Zachmurzenie'], snowfall: ['Snowfall', 'Opad śniegu'], rain: ['Rain', 'Deszcz'], freezing: ['Freezing level', 'Izoterma 0°C'],
};

export type WeatherResult = { ok: true; data: WeatherData } | { ok: false; reason: 'future' | 'network' | 'nodata' | 'nocoords'; message: string };

const hh = (s: string | undefined, d: number) => (s && /^\d{1,2}:\d{2}/.test(s) ? Number(s.split(':')[0]) : d);

/**
 * Weather for a place, date and time window, from Open-Meteo.
 * Recent and upcoming days use the forecast model (about 3 months back to 16 days ahead); older days use the historical archive (ERA5).
 * Values are averages over the training hours (snowfall and rain are sums, gusts the maximum). Nothing is invented: a value the model does not give stays empty.
 */
export async function fetchWeather(opts: { lat?: number; lon?: number; date: string; start?: string; end?: string; elevation?: number }, lang: Lang): Promise<WeatherResult> {
  const { lat, lon, date } = opts;
  if (lat == null || lon == null) return { ok: false, reason: 'nocoords', message: lang === 'pl' ? 'To miejsce nie ma współrzędnych.' : 'This place has no coordinates.' };
  const ago = daysBetween(date, today());
  if (ago < -15) return { ok: false, reason: 'future', message: lang === 'pl' ? 'Prognoza jest dostępna najwyżej 16 dni naprzód.' : 'Forecasts reach at most 16 days ahead.' };
  const api: 'forecast' | 'archive' = ago > 85 ? 'archive' : 'forecast';
  const hourly = api === 'archive' ? HOURLY_ALL.filter((h) => h !== 'freezing_level_height') : HOURLY_ALL;
  const params = new URLSearchParams({
    latitude: lat.toFixed(4), longitude: lon.toFixed(4), start_date: date, end_date: date, hourly: hourly.join(','),
    daily: 'sunrise,sunset,temperature_2m_max,temperature_2m_min', timezone: 'auto', wind_speed_unit: 'kmh',
  });
  if (opts.elevation != null && isFinite(opts.elevation)) params.set('elevation', String(Math.round(opts.elevation)));
  let j: { hourly?: Record<string, (number | null)[]> & { time: string[] }; daily?: { sunrise?: string[]; sunset?: string[]; temperature_2m_max?: (number | null)[]; temperature_2m_min?: (number | null)[] }; elevation?: number; timezone?: string };
  try {
    const r = await fetch(`${api === 'archive' ? ARCHIVE : FORECAST}?${params}`);
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      return { ok: false, reason: 'nodata', message: (lang === 'pl' ? 'Brak danych pogodowych: ' : 'No weather data: ') + (t.slice(0, 160) || r.status) };
    }
    j = await r.json();
  } catch {
    return { ok: false, reason: 'network', message: lang === 'pl' ? 'Brak internetu. Wpisz pogodę ręcznie lub spróbuj później.' : 'No internet. Enter the weather yourself or try again later.' };
  }
  const H = j.hourly;
  if (!H?.time?.length) return { ok: false, reason: 'nodata', message: lang === 'pl' ? 'Brak danych dla tego dnia.' : 'No data for this day.' };
  const h0 = hh(opts.start, 9), h1 = Math.max(h0, hh(opts.end, Math.max(h0 + 3, 13)) - (opts.end && /:00$/.test(opts.end) ? 1 : 0));
  const idx = H.time.map((t, i) => [Number(t.slice(11, 13)), i] as const).filter(([h]) => h >= h0 && h <= h1).map(([, i]) => i);
  const values: WeatherData['values'] = {};
  const unavailable: WeatherField[] = [];
  for (const key of HOURLY_ALL) {
    if (key === 'weather_code') continue;
    const f = FIELD_OF[key];
    const series = (H[key] || []) as (number | null)[];
    const xs = idx.map((i) => series[i]).filter((v): v is number => typeof v === 'number');
    if (!xs.length) { unavailable.push(f); continue; }
    if (f === 'snowfall' || f === 'rain') values[f] = Math.round(xs.reduce((a, b) => a + b, 0) * 10) / 10;
    else if (f === 'gusts') values[f] = Math.round(Math.max(...xs));
    else if (f === 'windDir') {
      const r = Math.PI / 180;
      const sx = xs.reduce((a, d) => a + Math.sin(d * r), 0), cx = xs.reduce((a, d) => a + Math.cos(d * r), 0);
      values[f] = Math.round(((Math.atan2(sx, cx) / r) + 360) % 360);
    } else values[f] = Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * (f === 'temp' || f === 'feels' ? 10 : 1)) / (f === 'temp' || f === 'feels' ? 10 : 1);
  }
  const codes = idx.map((i) => (H.weather_code as (number | null)[] | undefined)?.[i]).filter((v): v is number => typeof v === 'number');
  const code = codes.length ? mostTelling(codes) : undefined;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    ok: true,
    data: {
      source: 'open-meteo', api, fetchedAt: Date.now(), lat, lon, elevation: opts.elevation ?? j.elevation, timezone: j.timezone,
      from: `${date}T${pad(h0)}:00`, to: `${date}T${pad(h1)}:59`, values, code,
      tempMin: j.daily?.temperature_2m_min?.[0] ?? undefined, tempMax: j.daily?.temperature_2m_max?.[0] ?? undefined,
      sunrise: j.daily?.sunrise?.[0]?.slice(11, 16), sunset: j.daily?.sunset?.[0]?.slice(11, 16), unavailable,
    },
  };
}

/** Of the hourly weather codes, keep the most significant one (snow and rain over clouds). */
function mostTelling(codes: number[]) {
  const rank = (c: number) => (c >= 95 ? 9 : c >= 71 && c <= 86 ? 8 : c >= 51 && c <= 67 ? 7 : c >= 45 && c <= 48 ? 6 : c === 3 ? 4 : c === 2 ? 3 : c === 1 ? 2 : 1);
  const count = new Map<number, number>();
  for (const c of codes) count.set(c, (count.get(c) || 0) + 1);
  const top = [...count.entries()].filter(([, n]) => n >= Math.max(1, codes.length / 4));
  return (top.length ? top : [...count.entries()]).sort((a, b) => rank(b[0]) - rank(a[0]))[0][0];
}

/** WMO weather code → short label and icon name. */
export function weatherCodeInfo(code: number | undefined, lang: Lang): { label: string; icon: 'sun' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm' } {
  const L = (en: string, pl: string) => (lang === 'pl' ? pl : en);
  if (code == null) return { label: '', icon: 'cloud' };
  if (code === 0) return { label: L('Clear sky', 'Bezchmurnie'), icon: 'sun' };
  if (code === 1) return { label: L('Mainly clear', 'Przeważnie pogodnie'), icon: 'sun' };
  if (code === 2) return { label: L('Partly cloudy', 'Częściowe zachmurzenie'), icon: 'partly' };
  if (code === 3) return { label: L('Overcast', 'Pochmurno'), icon: 'cloud' };
  if (code === 45 || code === 48) return { label: L('Fog', 'Mgła'), icon: 'fog' };
  if (code >= 51 && code <= 57) return { label: L('Drizzle', 'Mżawka'), icon: 'drizzle' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: L('Rain', 'Deszcz'), icon: 'rain' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: L('Snow', 'Śnieg'), icon: 'snow' };
  if (code >= 95) return { label: L('Thunderstorm', 'Burza'), icon: 'storm' };
  return { label: '', icon: 'cloud' };
}

/** Value shown for a field: the athlete's correction wins over the model. */
export function shownValue(w: WeatherData | undefined, f: WeatherField): { v?: number; manual: boolean } {
  if (!w) return { manual: false };
  if (w.manual && w.manual[f] != null) return { v: w.manual[f], manual: true };
  return { v: w.values?.[f], manual: false };
}
export const compass = (deg?: number) => (deg == null ? '' : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((deg % 360) + 360) % 360 / 45) % 8]);
