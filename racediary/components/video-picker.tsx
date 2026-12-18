'use client';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Search, Star } from 'lucide-react';
import { db } from '@/lib/db';
import type { Run, Session, Video } from '@/lib/types';
import { usePrefs } from '@/lib/i18n';
import { fmtDate, normalize } from '@/lib/util';
import { discShort } from '@/lib/labels';
import { VideoThumb } from './fields';
import { Badge, Input, Sheet } from './ui';

export interface VideoLabel { title: string; sub: string }

/** "12 Dec 2026 · GS · run 3" style labels for videos. */
export function useVideoLabels(ids: string[]): Map<string, VideoLabel> {
  const { lang, locale, t } = usePrefs();
  const data = useLiveQuery(async () => {
    const vids = (await db.videos.bulkGet(ids)).filter((v): v is Video => !!v);
    const ss = (await db.sessions.bulkGet([...new Set(vids.map((v) => v.sessionId).filter(Boolean) as string[])])).filter((s): s is Session => !!s);
    const rs = (await db.runs.bulkGet([...new Set(vids.map((v) => v.runId).filter(Boolean) as string[])])).filter((r): r is Run => !!r);
    return { vids, ss, rs };
  }, [ids.join(',')]);
  return useMemo(() => {
    const m = new Map<string, VideoLabel>();
    if (!data) return m;
    for (const v of data.vids) {
      const s = data.ss.find((x) => x.id === v.sessionId);
      const r = data.rs.find((x) => x.id === v.runId);
      const title = r ? `${t('Run', 'Przejazd')} ${r.n}${v.angle ? ` · ${v.angle}` : ''}` : v.name;
      const sub = s ? `${fmtDate(s.date, locale)} · ${discShort(lang, s.discipline)}` : v.reference ? t('Reference video', 'Film wzorcowy') : t('Library', 'Biblioteka');
      m.set(v.id, { title, sub });
    }
    return m;
  }, [data, lang, locale, t]);
}

/** Choose one video from everything on this device: reference videos first, then by date. */
export function VideoPickerSheet({ open, onOpenChange, onPick, exclude, title }: { open: boolean; onOpenChange: (v: boolean) => void; onPick: (id: string) => void; exclude?: string[]; title?: string }) {
  const { t, lang, locale } = usePrefs();
  const [q, setQ] = useState('');
  const data = useLiveQuery(async () => {
    if (!open) return null;
    const [videos, sessions, runs, places] = await Promise.all([db.videos.toArray(), db.sessions.toArray(), db.runs.toArray(), db.places.toArray()]);
    return { videos, sessions: new Map(sessions.map((s) => [s.id, s])), runs: new Map(runs.map((r) => [r.id, r])), places: new Map(places.map((p) => [p.id, p])) };
  }, [open]);
  const groups = useMemo(() => {
    if (!data) return [];
    const nq = normalize(q.trim());
    const rows = data.videos.filter((v) => !exclude?.includes(v.id)).map((v) => {
      const s = v.sessionId ? data.sessions.get(v.sessionId) : undefined;
      const r = v.runId ? data.runs.get(v.runId) : undefined;
      const place = s?.placeId ? data.places.get(s.placeId)?.name : s?.place?.name;
      const date = s?.date || (v.recordedLocal || '').slice(0, 10) || '';
      const hay = normalize([v.name, v.tags.join(' '), place, s?.discipline, s ? discShort(lang, s.discipline) : '', s?.coach, date].filter(Boolean).join(' '));
      return { v, s, r, place, date, hay };
    }).filter((x) => !nq || nq.split(/\s+/).every((w) => x.hay.includes(w)));
    rows.sort((a, b) => Number(!!b.v.reference) - Number(!!a.v.reference) || b.date.localeCompare(a.date) || (a.r?.n ?? 0) - (b.r?.n ?? 0));
    const out: { key: string; label: string; items: typeof rows }[] = [];
    for (const x of rows) {
      const key = x.v.reference ? 'ref' : x.date || 'none';
      let g = out.find((o) => o.key === key);
      if (!g) { g = { key, label: key === 'ref' ? t('Reference videos', 'Filmy wzorcowe') : key === 'none' ? t('No date', 'Bez daty') : `${fmtDate(key, locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}${x.place ? ' · ' + x.place : ''}`, items: [] }; out.push(g); }
      g.items.push(x);
    }
    return out;
  }, [data, q, exclude, lang, locale, t]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title || t('Choose a video', 'Wybierz film')} size="lg">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search: place, GS, tag, coach…', 'Szukaj: miejsce, GS, tag, trener…')} className="pl-9" aria-label={t('Search videos', 'Szukaj filmów')} />
      </div>
      {!groups.length ? <p className="py-8 text-center text-sm text-text-3">{data ? t('No videos found.', 'Nie znaleziono filmów.') : '…'}</p> : null}
      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g.key}>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-text-3">{g.label}</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {g.items.map(({ v, s, r }) => (
                <button key={v.id} type="button" onClick={() => { onPick(v.id); onOpenChange(false); }} className="group text-left">
                  <div className="pointer-events-none"><VideoThumb v={v} className="aspect-video w-full" badge={v.favorite ? <Star className="h-3.5 w-3.5 fill-gold text-gold" /> : undefined} /></div>
                  <p className="mt-1 truncate text-xs font-medium group-hover:text-accent">{r ? `${t('Run', 'Przejazd')} ${r.n}${v.angle ? ' · ' + v.angle : ''}` : v.name}</p>
                  <p className="truncate text-[11px] text-text-3">{s ? discShort(lang, s.discipline) : ''}{v.reference ? <Badge tone="outline" className="ml-1">{t('Ref.', 'Wzór')}</Badge> : null}</p>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
