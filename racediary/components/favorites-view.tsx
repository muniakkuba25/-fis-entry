'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { CalendarDays, Film, ListOrdered, MapPin, Star } from 'lucide-react';
import { usePrefs } from '@/lib/i18n';
import { db, save } from '@/lib/db';
import { useData } from '@/lib/stats';
import { RUN_STATUS, label } from '@/lib/labels';
import { flag, fmtDate, fmtTime } from '@/lib/util';
import type { Place, Run, Session, Video } from '@/lib/types';
import { Badge, Card, CardTitle, Empty, PageHeader, Spinner } from './ui';
import { SessionRow, sessionTitle } from './session-bits';
import { VideoThumb } from './fields';

function Unstar({ onClick, label: l }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={l} title={l} className="rounded-full p-2 text-gold hover:bg-card-2">
      <Star className="h-4 w-4 fill-current" />
    </button>
  );
}

export function FavoritesView() {
  const { t, lang, locale } = usePrefs();
  const router = useRouter();
  const d = useData();
  const fav = useMemo(() => {
    if (!d) return null;
    const sessionById = new Map(d.sessions.map((s) => [s.id, s]));
    return {
      sessions: d.sessions.filter((s) => s.favorite).reverse(),
      runs: d.runs.filter((r) => r.favorite).map((r) => ({ r, s: sessionById.get(r.sessionId) })).filter((x): x is { r: Run; s: Session } => !!x.s).sort((a, b) => b.s.date.localeCompare(a.s.date) || a.r.n - b.r.n),
      videos: d.videos.filter((v) => v.favorite).sort((a, b) => (b.recordedAt || b.createdAt) - (a.recordedAt || a.createdAt)),
      places: d.places.filter((p) => p.favorite).sort((a, b) => a.name.localeCompare(b.name)),
      sessionById,
    };
  }, [d]);
  if (!d || !fav) return <div className="flex justify-center py-20"><Spinner /></div>;
  const total = fav.sessions.length + fav.runs.length + fav.videos.length + fav.places.length;
  const unstar = t('Remove from favourites', 'Usuń z ulubionych');

  return (
    <div className="space-y-4">
      <PageHeader title={t('Favourites', 'Ulubione')} subtitle={total ? t(`${total} saved`, `Zapisane: ${total}`) : undefined} />
      {!total ? (
        <Empty icon={<Star />} title={t('No favourites yet', 'Brak ulubionych')} text={t('Tap the star on a training day, a run, a video or a resort, and it shows up here.', 'Dotknij gwiazdki przy dniu treningowym, przejeździe, filmie lub ośrodku, a pojawi się tutaj.')} />
      ) : null}
      {fav.sessions.length ? (
        <Card>
          <CardTitle icon={<CalendarDays />} title={t('Training days and races', 'Dni treningowe i zawody')} sub={String(fav.sessions.length)} />
          <div className="-mx-2 space-y-1">
            {fav.sessions.map((s) => (
              <div key={s.id} className="flex items-center gap-1">
                <SessionRow s={s} runs={d.runsBySession.get(s.id)} className="min-w-0 flex-1" />
                <Unstar label={unstar} onClick={() => save(db.sessions, { ...s, favorite: false })} />
              </div>
            ))}
          </div>
        </Card>
      ) : null}
      {fav.runs.length ? (
        <Card>
          <CardTitle icon={<ListOrdered />} title={t('Runs', 'Przejazdy')} sub={String(fav.runs.length)} />
          <div className="divide-y divide-line">
            {fav.runs.map(({ r, s }) => (
              <div key={r.id} className="flex items-center gap-2 py-2">
                <Link href={`/day/?d=${s.date}#s-${s.id}`} className="min-w-0 flex-1 rounded-xl px-1 py-0.5 hover:bg-card-2">
                  <div className="truncate text-[15px] font-semibold">{t('Run', 'Przejazd')} {r.n} · {sessionTitle(s, lang)}</div>
                  <div className="truncate text-[13px] text-text-2">
                    {fmtDate(s.date, locale)}{s.place?.name ? ` · ${s.place.cc ? flag(s.place.cc) + ' ' : ''}${s.place.name}` : ''}
                    {r.time ? ` · ${fmtTime(r.time)}` : ''}
                    {r.athleteRating ? ` · ${r.athleteRating}/10` : ''}
                  </div>
                </Link>
                {r.status !== 'finished' ? <Badge tone={r.status === 'dnf' || r.status === 'dsq' ? 'red' : 'gray'}>{label(lang, RUN_STATUS[r.status])}</Badge> : null}
                <Unstar label={unstar} onClick={() => save(db.runs, { ...r, favorite: false })} />
              </div>
            ))}
          </div>
        </Card>
      ) : null}
      {fav.videos.length ? (
        <Card>
          <CardTitle icon={<Film />} title={t('Videos', 'Filmy')} sub={String(fav.videos.length)} action={<Link href="/videos/?fav=1" className="text-[13px] font-semibold text-accent">{t('Video library', 'Biblioteka filmów')}</Link>} />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {fav.videos.map((v: Video) => {
              const s = v.sessionId ? fav.sessionById.get(v.sessionId) : undefined;
              return (
                <div key={v.id} className="min-w-0">
                  <VideoThumb v={v} className="aspect-video w-full" onClick={() => router.push(`/player/?v=${v.id}`)} />
                  <div className="mt-1 flex items-start gap-1">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold">{v.name}</div>
                      <div className="truncate text-[12px] text-text-3">{s ? `${fmtDate(s.date, locale)} · ${sessionTitle(s, lang)}` : t('Not in a session', 'Bez sesji')}</div>
                    </div>
                    <Unstar label={unstar} onClick={() => save(db.videos, { ...v, favorite: false })} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}
      {fav.places.length ? (
        <Card>
          <CardTitle icon={<MapPin />} title={t('Resorts', 'Ośrodki')} sub={String(fav.places.length)} />
          <div className="divide-y divide-line">
            {fav.places.map((p: Place) => {
              const days = new Set(d.sessions.filter((s) => s.place?.id === p.id).map((s) => s.date)).size;
              return (
                <div key={p.id} className="flex items-center gap-2 py-2">
                  <Link href={`/map/?p=${p.id}`} className="min-w-0 flex-1 rounded-xl px-1 py-0.5 hover:bg-card-2">
                    <div className="truncate text-[15px] font-semibold">{p.cc ? flag(p.cc) + ' ' : ''}{p.name}</div>
                    <div className="truncate text-[13px] text-text-2">{[p.region, p.country].filter(Boolean).join(', ')}{days ? ` · ${t(`${days} days`, `dni: ${days}`)}` : ''}</div>
                  </Link>
                  <Unstar label={unstar} onClick={() => save(db.places, { ...p, favorite: false })} />
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
