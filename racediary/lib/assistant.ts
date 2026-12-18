/**
 * The training assistant's own answers: every number comes from the diary on this device.
 * Questions it cannot answer return null (then Claude can be asked, if the athlete connected it).
 */
import type { Data } from './stats';
import { onSnow, runGates, sessionMinutes, snowOf, topCounts, totals } from './stats';
import { MIN_N, allMistakes, coachNotes, runRating } from './analysis';
import type { Discipline, Session, SnowKind, TechKey } from './types';
import { TECH_KEYS } from './types';
import { DISC, SNOW, TECH, label, mistakeName } from './labels';
import { addDays, avg, currentSeason, fmtDate, fmtHours, fmtTime, normalize, seasonOf, seasonRange, today } from './util';

type Lang = 'en' | 'pl';
export interface AnswerItem { text: string; sub?: string; href?: string }
export interface Answer { title: string; items: AnswerItem[]; note?: string; kind: string }

const T = (lang: Lang) => (en: string, pl: string) => (lang === 'pl' ? pl : en);
/** Polish plural: 1 dzień, 2–4 dni, 5+ dni. */
const plForm = (n: number, one: string, few: string, many: string) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);
const dayHref = (s: Session) => `/day/?d=${s.date}#s-${s.id}`;
const has = (q: string, ...w: string[]) => w.some((x) => q.includes(x));

/* ---------------------------------------------------------------- reading the question */

const MONTHS: [number, string[]][] = [
  [1, ['january', 'jan ', 'styczen', 'styczn', 'styczni']], [2, ['february', 'feb ', 'luty', 'lutego', 'lutym']], [3, ['march', 'marzec', 'marca', 'marcu']],
  [4, ['april', 'kwiecien', 'kwietni']], [5, ['may ', 'maj ', 'maja', 'maju']], [6, ['june', 'czerwiec', 'czerwc']],
  [7, ['july', 'lipiec', 'lipca', 'lipcu']], [8, ['august', 'sierpien', 'sierpni']], [9, ['september', 'wrzesien', 'wrzesni']],
  [10, ['october', 'pazdziernik']], [11, ['november', 'listopad']], [12, ['december', 'grudzien', 'grudni', 'grudnia']],
];
function monthsIn(q: string): number[] {
  const out: { m: number; at: number }[] = [];
  for (const [m, words] of MONTHS) for (const w of words) { const i = q.indexOf(w); if (i >= 0) { out.push({ m, at: i }); break; } }
  return out.sort((a, b) => a.at - b.at).map((x) => x.m);
}
/** "2026-11" for a month number in the current season (July–June). */
function seasonMonth(m: number, season = currentSeason()) {
  const a = Number(season.slice(0, 4));
  return `${m >= 7 ? a : a + 1}-${String(m).padStart(2, '0')}`;
}

function disciplineIn(q: string): Discipline | undefined {
  if (/\b(gs|giant|gigant\w*)\b/.test(q)) return 'GS';
  if (/\b(sg|super-?g|supergigant\w*)\b/.test(q)) return 'SG';
  if (/\b(dh|downhill|zjazd\w*)\b/.test(q)) return 'DH';
  if (/\b(sl|slalom\w*)\b/.test(q)) return 'SL';
  if (/\b(ac|combined|kombinacj\w*)\b/.test(q)) return 'AC';
  return undefined;
}
function snowIn(q: string): SnowKind | undefined {
  if (/\b(ice|icy|lod\w*|lodz\w*|oblodz\w*)\b/.test(q)) return 'ice';
  if (/\b(hard|tward\w*)\b/.test(q)) return 'hard';
  if (/\b(compact|zbit\w*|ubit\w*)\b/.test(q)) return 'compact';
  if (/\b(soft|miek\w*)\b/.test(q)) return 'soft';
  if (/\b(wet|slush|mokr\w*|breja)\b/.test(q)) return 'wet';
  return undefined;
}
const words = (q: string) => q.split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
/** Places named in the question (prefix match, so "Pitztal" finds "Pitztaler Gletscher"). */
function placesIn(q: string, d: Data): Set<string> {
  const qw = words(q);
  const ids = new Set<string>();
  const names = new Map<string, string>(); // place id -> name
  d.places.forEach((p) => names.set(p.id, p.name));
  d.sessions.forEach((s) => { if (s.placeId && s.place?.name && !names.has(s.placeId)) names.set(s.placeId, s.place.name); });
  for (const [id, name] of names) {
    const pw = words(normalize(name));
    if (pw.some((w) => qw.some((x) => (x.length >= 5 && w.startsWith(x)) || (w.length >= 5 && x.startsWith(w))))) ids.add(id);
  }
  return ids;
}
const sessionPlaceName = (d: Data, s: Session) => s.place?.name || (s.placeId ? d.placeById.get(s.placeId)?.name : undefined) || '';
const sessionCc = (d: Data, s: Session) => (s.place?.cc || (s.placeId ? d.placeById.get(s.placeId)?.cc : undefined) || '').toUpperCase();
/** Countries named in the question, in English or Polish ("Austria", "w Austrii"). */
function countriesIn(q: string, d: Data): Set<string> {
  const ccs = new Set(d.sessions.map((s) => sessionCc(d, s)).filter(Boolean));
  const out = new Set<string>();
  const qw = words(q);
  for (const cc of ccs) {
    for (const loc of ['en', 'pl']) {
      let n = '';
      try { n = normalize(new Intl.DisplayNames([loc], { type: 'region' }).of(cc) || ''); } catch { /* old browser */ }
      const stem = n.split(' ')[0].slice(0, Math.max(4, Math.min(6, n.length - 1)));
      if (stem.length >= 4 && qw.some((w) => w.startsWith(stem))) out.add(cc);
    }
  }
  return out;
}

interface Scope { from: string; to: string; label: string }
function scopeOf(q: string, lang: Lang): Scope | null {
  const t = T(lang);
  if (has(q, 'this season', 'season', 'sezon')) { const [a, b] = seasonRange(currentSeason()); return { from: a, to: b, label: t('this season', 'w tym sezonie') }; }
  if (has(q, 'this month', 'tym miesiac')) { const m = today().slice(0, 7); return { from: `${m}-01`, to: `${m}-31`, label: t('this month', 'w tym miesiącu') }; }
  if (has(q, 'this week', 'tym tygodni', 'last 7 days', 'ostatnie 7')) return { from: addDays(today(), -6), to: today(), label: t('in the last 7 days', 'w ostatnich 7 dniach') };
  const ms = monthsIn(q);
  if (ms.length === 1) { const m = seasonMonth(ms[0]); return { from: `${m}-01`, to: `${m}-31`, label: m }; }
  return null;
}

/* ---------------------------------------------------------------- answers */

export function answerQuestion(question: string, d: Data, lang: Lang, locale: string): Answer | null {
  const t = T(lang);
  const q = ` ${normalize(question)} `;
  const disc = disciplineIn(q);
  const snow = snowIn(q);
  const places = placesIn(q, d);
  const countries = countriesIn(q, d);
  const scope = scopeOf(q, lang);
  const past = d.sessions.filter((s) => s.date <= today());
  const filtered = (opts: { useScope?: boolean } = {}) => past.filter((s) =>
    (!disc || s.discipline === disc) && (!snow || snowOf(s).includes(snow)) &&
    (!places.size || (s.placeId && places.has(s.placeId))) && (!countries.size || countries.has(sessionCc(d, s))) &&
    (!opts.useScope || !scope || (s.date >= scope.from && s.date <= scope.to)));
  const where = [disc ? DISC[disc].short : '', snow ? label(lang, SNOW[snow].name).toLowerCase() : '', [...places].map((id) => d.placeById.get(id)?.name || '').filter(Boolean).join(', '), scope?.label || ''].filter(Boolean).join(' · ');

  // reports
  if (has(q, 'report', 'summary', 'summar', 'raport', 'podsumow')) {
    const kind = has(q, 'week', 'tydzien', 'tygodni') ? 'weekly' : has(q, 'month', 'miesiac') ? 'monthly' : has(q, 'season', 'sezon') ? 'season' : 'daily';
    return report(kind, d, lang, locale);
  }

  // "What did my coach tell me during my last training in Pitztal?"
  if (has(q, 'coach', 'trener') && has(q, 'tell', 'told', 'said', 'say', 'feedback', 'mowil', 'powiedzial', 'uwag', 'radzil', 'komentarz')) {
    const list = filtered({ useScope: true }).filter((s) => s.kind === 'training' || has(q, 'race', 'zawod'));
    const notesAll = coachNotes(d, list);
    const last = [...list].reverse().find((s) => notesAll.some((n) => n.sessionId === s.id)) || list[list.length - 1];
    if (!last) return { kind: 'coach', title: t('What your coach said', 'Co mówił trener'), items: [], note: t('No matching training found in your diary.', 'Nie znaleziono pasującego treningu w dzienniku.') };
    const notes = notesAll.filter((n) => n.sessionId === last.id);
    return {
      kind: 'coach', title: t(`Coach notes from ${fmtDate(last.date, locale)}`, `Uwagi trenera z ${fmtDate(last.date, locale)}`) + (sessionPlaceName(d, last) ? ` · ${sessionPlaceName(d, last)}` : ''),
      items: notes.map((n) => ({ text: `“${n.text}”`, sub: [n.by, n.runN ? t(`run ${n.runN}`, `przejazd ${n.runN}`) : ''].filter(Boolean).join(' · ') || undefined, href: dayHref(last) })),
      note: notes.length ? undefined : t('Nothing your coach said was written down for that training.', 'Przy tym treningu nie zapisano nic od trenera.'),
    };
  }

  // "What is my most common GS mistake?"
  if (has(q, 'mistake', 'error', 'blad', 'bled', 'bledy')) {
    const list = filtered({ useScope: true });
    const top = topCounts(list.flatMap((s) => allMistakes(d, s)), 5);
    const withAny = list.filter((s) => allMistakes(d, s).length).length;
    return {
      kind: 'mistakes', title: t('Your most common mistakes', 'Twoje najczęstsze błędy') + (where ? ` · ${where}` : ''),
      items: top.map((x, i) => ({ text: `${i + 1}. ${mistakeName(lang, x.k)}`, sub: t(`marked ${x.n}×`, `zaznaczony ${x.n}×`) })),
      note: !top.length ? t('No mistakes are tagged for these sessions yet. Tag them in a session’s notes or on a run.', 'Brak oznaczonych błędów. Oznacz je w notatkach treningu albo przy przejeździe.')
        : t(`Counted from ${withAny} session(s) with tagged mistakes.`, `Policzone z ${withAny} treningów z oznaczonymi błędami.`) + (withAny < MIN_N ? t(' Few sessions: treat this as a first hint.', ' Mało danych: traktuj to jako wstępną wskazówkę.') : ''),
    };
  }

  // "Which skis have I rated highest on hard snow?"
  if (has(q, 'ski ', 'skis', 'narty', 'nart ', 'nartach', 'nartami') && has(q, 'rate', 'rated', 'highest', 'best', 'ocen', 'najlep', 'najwyz')) {
    const list = filtered({ useScope: true });
    const skis = d.equipment.filter((e) => e.kind === 'skis');
    const rows = skis.map((e) => {
      const ratings: number[] = [];
      for (const s of list) {
        const rs = d.runsBySession.get(s.id) || [];
        const used = rs.filter((r) => r.equipmentIds.includes(e.id) || (!r.equipmentIds.length && s.equipmentIds.includes(e.id)));
        const rr = used.map(runRating).filter((x): x is number => x != null);
        if (rr.length) ratings.push(...rr); else if (s.equipmentIds.includes(e.id) && s.rating != null) ratings.push(s.rating);
      }
      return { e, avg: avg(ratings), n: ratings.length };
    }).filter((x) => x.n > 0).sort((a, b) => b.avg! - a.avg! || b.n - a.n);
    return {
      kind: 'skis', title: t('Your highest-rated skis', 'Najwyżej oceniane narty') + (where ? ` · ${where}` : ''),
      items: rows.slice(0, 5).map((x) => ({ text: `${[x.e.brand, x.e.model].filter(Boolean).join(' ')}${x.e.length ? ` ${x.e.length} cm` : ''}`, sub: `${x.avg!.toFixed(1)}/10 · ${t(`${x.n} rating(s)`, `${x.n} ocen`)}${x.n < MIN_N ? t(' · few data', ' · mało danych') : ''}`, href: `/equipment/` })),
      note: rows.length ? t('Average of your run ratings (or the session rating) when you used these skis.', 'Średnia Twoich ocen przejazdów (albo treningu) na tych nartach.') : t('No rated runs with skis assigned match this. Add skis to sessions or runs and rate them.', 'Brak ocenionych przejazdów z przypisanymi nartami.'),
    };
  }

  // "Show me all my GS videos recorded in Austria."
  if (has(q, 'video', 'film', 'nagran')) {
    const list = new Map(filtered({ useScope: true }).map((s) => [s.id, s]));
    const vids = d.videos.filter((v) => v.sessionId && list.has(v.sessionId)).sort((a, b) => (b.recordedAt || b.createdAt) - (a.recordedAt || a.createdAt));
    return {
      kind: 'videos', title: t('Your videos', 'Twoje filmy') + (where ? ` · ${where}` : '') + (countries.size ? ` · ${[...countries].join(', ')}` : ''),
      items: vids.slice(0, 40).map((v) => { const s = list.get(v.sessionId!)!; return { text: v.name, sub: `${fmtDate(s.date, locale)} · ${DISC[s.discipline]?.short || s.discipline} · ${sessionPlaceName(d, s)}`, href: `/player/?v=${v.id}` }; }),
      note: vids.length ? (vids.length > 40 ? t(`Showing 40 of ${vids.length}. Use the video library filters for all.`, `Pokazano 40 z ${vids.length}. Wszystkie znajdziesz w bibliotece filmów.`) : t(`${vids.length} video(s).`, `${vids.length} film(ów).`)) : t('No videos match.', 'Brak pasujących filmów.'),
    };
  }

  // "Compare my technique ratings from November and December."
  if (has(q, 'compare', 'porownaj', 'porownan') && has(q, 'techni', 'rating', 'ocen')) {
    const ms = monthsIn(q);
    const [a, b] = ms.length >= 2 ? [seasonMonth(ms[0]), seasonMonth(ms[1])] : [addDays(today().slice(0, 7) + '-01', -1).slice(0, 7), today().slice(0, 7)];
    const inMonth = (m: string) => past.filter((s) => s.date.startsWith(m) && (!disc || s.discipline === disc));
    const avgOf = (ss: Session[], k: TechKey) => avg(ss.map((s) => s.tech[k]).filter((x): x is number => x != null));
    const sa = inMonth(a), sb = inMonth(b);
    const rows = TECH_KEYS.map((k) => ({ k, a: avgOf(sa, k), b: avgOf(sb, k) })).filter((x) => x.a != null || x.b != null);
    return {
      kind: 'tech', title: t(`Technique ratings: ${a} vs ${b}`, `Oceny techniki: ${a} i ${b}`),
      items: rows.map((x) => ({ text: label(lang, TECH[x.k]), sub: `${x.a?.toFixed(1) ?? '–'} → ${x.b?.toFixed(1) ?? '–'}${x.a != null && x.b != null ? ` (${x.b - x.a >= 0 ? '+' : ''}${(x.b - x.a).toFixed(1)})` : ''}` })),
      note: rows.length ? t(`From ${sa.filter((s) => Object.keys(s.tech).length).length} and ${sb.filter((s) => Object.keys(s.tech).length).length} rated session(s).`, `Z ${sa.filter((s) => Object.keys(s.tech).length).length} i ${sb.filter((s) => Object.keys(s.tech).length).length} ocenionych treningów.`) : t('No technique ratings in those months.', 'Brak ocen techniki w tych miesiącach.'),
    };
  }

  // "Show me my best five slalom runs."
  if (has(q, 'best', 'top', 'najlep') && has(q, 'run', 'przejazd')) {
    const nMatch = q.match(/\b(\d{1,2})\b/);
    const nWord: Record<string, number> = { three: 3, five: 5, ten: 10, trzy: 3, piec: 5, dziesiec: 10 };
    const n = nMatch ? Number(nMatch[1]) : Object.entries(nWord).find(([w]) => q.includes(` ${w} `))?.[1] || 5;
    const runs = filtered({ useScope: true }).flatMap((s) => (d.runsBySession.get(s.id) || []).map((r) => ({ r, s }))).filter((x) => runRating(x.r) != null)
      .sort((x, y) => runRating(y.r)! - runRating(x.r)! || (x.r.time ?? 1e9) - (y.r.time ?? 1e9));
    return {
      kind: 'runs', title: t(`Your best ${n} runs`, `Twoje ${n} najlepszych przejazdów`) + (where ? ` · ${where}` : ''),
      items: runs.slice(0, n).map(({ r, s }) => ({ text: `${runRating(r)}/10 · ${t('run', 'przejazd')} ${r.n}${r.time ? ` · ${fmtTime(r.time)}` : ''}`, sub: `${fmtDate(s.date, locale)} · ${sessionPlaceName(d, s)}`, href: dayHref(s) })),
      note: runs.length ? t('Ranked by your own run rating (times from different courses are not comparable).', 'Według Twojej oceny przejazdu (czasy z różnych tras nie są porównywalne).') : t('No rated runs match. Rate runs on the day page.', 'Brak ocenionych przejazdów. Oceń je na stronie dnia.'),
    };
  }

  // "How many days have I trained on ice this season?" / "How many gates have I completed this season?"
  if (has(q, 'how many', 'how much', 'number of', 'ile ', 'liczba', 'total')) {
    const sc = scope || (has(q, 'ever', 'all time', 'career', 'kariera', 'lacznie', 'wszystkich') ? null : { from: seasonRange(currentSeason())[0], to: seasonRange(currentSeason())[1], label: t('this season', 'w tym sezonie') });
    const list = past.filter((s) => (!disc || s.discipline === disc) && (!snow || snowOf(s).includes(snow)) && (!places.size || (s.placeId && places.has(s.placeId))) && (!countries.size || countries.has(sessionCc(d, s))) && (!sc || (s.date >= sc.from && s.date <= sc.to)));
    const tot = totals(d, list);
    const scopeTxt = [where.replace(scope?.label || '\u0000', '').replace(/ · $/, ''), sc?.label || t('in total', 'łącznie')].filter(Boolean).join(' · ');
    let v: string; let what: string;
    const w = (n: number, en1: string, en: string, pl1: string, pl2: string, pl5: string) => { v = String(n); what = lang === 'pl' ? plForm(n, pl1, pl2, pl5) : n === 1 ? en1 : en; };
    v = ''; what = '';
    if (has(q, 'gate', 'bram')) w(tot.gates, 'gate completed', 'gates completed', 'ukończona bramka', 'ukończone bramki', 'ukończonych bramek');
    else if (has(q, 'run', 'przejazd')) w(tot.runs, 'run', 'runs', 'przejazd', 'przejazdy', 'przejazdów');
    else if (has(q, 'race', 'zawod', 'start')) w(tot.races, 'race', 'races', 'start', 'starty', 'startów');
    else if (has(q, 'video', 'film')) w(tot.videos, 'video', 'videos', 'film', 'filmy', 'filmów');
    else if (has(q, 'hour', 'godzin')) { v = fmtHours(tot.minutes); what = t('of training', 'treningu'); }
    else if (has(q, 'session', 'training', 'trening')) w(tot.sessions, 'session', 'sessions', 'wpis', 'wpisy', 'wpisów');
    else w(tot.daysOnSnow, 'day on snow', 'days on snow', 'dzień na śniegu', 'dni na śniegu', 'dni na śniegu');
    return { kind: 'count', title: `${v} ${what}`, items: [{ text: scopeTxt }], note: t('Counted from your diary.', 'Policzone z Twojego dziennika.') + (has(q, 'gate', 'bram') ? t(' Only finished runs with a gate count.', ' Tylko ukończone przejazdy z podaną liczbą bramek.') : '') };
  }

  return null;
}

/* ---------------------------------------------------------------- reports */

export type ReportKind = 'daily' | 'weekly' | 'monthly' | 'season';

export function report(kind: ReportKind | string, d: Data, lang: Lang, locale: string): Answer {
  const t = T(lang);
  const past = d.sessions.filter((s) => s.date <= today());
  let from: string, to = today(), title: string;
  if (kind === 'daily') { const last = past[past.length - 1]?.date || today(); from = to = last; title = t(`Day report · ${fmtDate(last, locale)}`, `Raport dnia · ${fmtDate(last, locale)}`); }
  else if (kind === 'weekly') { from = addDays(today(), -6); title = t('Last 7 days', 'Ostatnie 7 dni'); }
  else if (kind === 'monthly') { from = `${today().slice(0, 7)}-01`; title = t('This month', 'Ten miesiąc'); }
  else { [from, to] = seasonRange(seasonOf(today())); title = t(`Season ${currentSeason()}`, `Sezon ${currentSeason()}`); }
  const list = past.filter((s) => s.date >= from && s.date <= to);
  if (!list.length) return { kind: 'report', title, items: [], note: t('Nothing recorded in this period yet.', 'Brak wpisów w tym okresie.') };
  const tot = totals(d, list);
  const runs = list.flatMap((s) => (d.runsBySession.get(s.id) || []).map((r) => ({ r, s })));
  const rated = runs.filter((x) => runRating(x.r) != null);
  const best = [...rated].sort((a, b) => runRating(b.r)! - runRating(a.r)!)[0];
  const mistakes = topCounts(list.flatMap((s) => allMistakes(d, s)), 3);
  const notes = coachNotes(d, list).slice(0, 3);
  const minutes = list.reduce((a, s) => a + (sessionMinutes(s) || 0), 0);
  const disc = topCounts(list.filter(onSnow).map((s) => s.discipline), 4);
  const items: AnswerItem[] = [
    { text: t(`${tot.daysOnSnow} day(s) on snow · ${tot.sessions} session(s) · ${tot.races} race(s)`, `${tot.daysOnSnow} dni na śniegu · ${tot.sessions} wpisów · ${tot.races} startów`) },
    { text: t(`${tot.runs} runs · ${tot.gates} gates${minutes ? ` · ${fmtHours(minutes)}` : ''}`, `${tot.runs} przejazdów · ${tot.gates} bramek${minutes ? ` · ${fmtHours(minutes)}` : ''}`), sub: tot.dnfRuns ? t(`${tot.dnfRuns} DNF/DSQ`, `${tot.dnfRuns} DNF/DSQ`) : undefined },
  ];
  if (disc.length) items.push({ text: t('Disciplines: ', 'Konkurencje: ') + disc.map((x) => `${DISC[x.k]?.short || x.k} ${x.n}`).join(', ') });
  if (tot.avgRating != null) items.push({ text: t(`Average session rating ${tot.avgRating.toFixed(1)}/10`, `Średnia ocena treningu ${tot.avgRating.toFixed(1)}/10`), sub: t(`from ${tot.ratedSessions} rated`, `z ${tot.ratedSessions} ocenionych`) });
  if (best) items.push({ text: t(`Best-rated run: ${runRating(best.r)}/10, run ${best.r.n}`, `Najlepiej oceniony przejazd: ${runRating(best.r)}/10, nr ${best.r.n}`), sub: `${fmtDate(best.s.date, locale)} · ${sessionPlaceName(d, best.s)}`, href: dayHref(best.s) });
  if (mistakes.length) items.push({ text: t('Most tagged mistakes: ', 'Najczęstsze błędy: ') + mistakes.map((x) => `${mistakeName(lang, x.k)} (${x.n})`).join(', ') });
  for (const n of notes) items.push({ text: `“${n.text}”`, sub: [t('Coach', 'Trener'), n.by, fmtDate(n.date, locale)].filter(Boolean).join(' · ') });
  const focus = [...list].reverse().find((s) => s.goalsNext || s.journal.focusTomorrow);
  if (focus) items.push({ text: t('Next focus: ', 'Następny cel: ') + (focus.goalsNext || focus.journal.focusTomorrow), href: dayHref(focus) });
  return { kind: 'report', title, items, note: t('Made from your diary entries. Nothing is guessed.', 'Na podstawie Twoich wpisów. Nic nie jest zgadywane.') };
}

/** A compact copy of the diary for Claude (only when the athlete connected Claude and asks something). */
export function diaryContext(d: Data, maxSessions = 80) {
  const past = d.sessions.filter((s) => s.date <= today()).slice(-maxSessions);
  const eq = new Map(d.equipment.map((e) => [e.id, [e.kind, e.brand, e.model, e.length ? `${e.length}cm` : ''].filter(Boolean).join(' ')]));
  return {
    today: today(), season: currentSeason(),
    totals_this_season: totals(d, d.sessions.filter((s) => s.date >= seasonRange(currentSeason())[0] && s.date <= today())),
    sessions: past.map((s) => ({
      date: s.date, kind: s.kind, discipline: s.discipline, type: s.sessionType, place: sessionPlaceName(d, s), country: sessionCc(d, s) || undefined,
      snow: snowOf(s), weather: s.weatherKinds, temp: s.weather?.values?.temp, rating: s.rating, tech: s.tech, mistakes: s.mistakes, strengths: s.strengths,
      coach_feedback: s.coachFeedback, journal: s.journal, focus_next: s.goalsNext, equipment: s.equipmentIds.map((id) => eq.get(id)).filter(Boolean),
      race: s.comp ? { category: s.comp.category, name: s.comp.name, codex: s.comp.codex, final_position: s.comp.finalPos, fis_points: s.comp.fisPoints, post_race: s.comp.post } : undefined,
      runs: (d.runsBySession.get(s.id) || []).map((r) => ({ n: r.n, time: r.time, status: r.status, rating: r.athleteRating, coach_rating: r.coachRating, gates: runGates(r, s), mistakes: r.mistakes, notes: r.notes, coach: r.coachFeedback, equipment: r.equipmentIds.map((id) => eq.get(id)).filter(Boolean) })),
    })),
    coach_notes_from_coach_accounts: d.coachNotes.map((n) => ({ kind: n.kind, by: n.coachName, session: n.sessionId ? d.sessions.find((s) => s.id === n.sessionId)?.date : undefined, text: n.text, rating: n.rating, goal: n.goal, plan: n.plan })),
    wellness_last_30: d.wellness.filter((w) => w.date >= addDays(today(), -30)).map(({ id: _i, createdAt: _c, updatedAt: _u, demo: _d, ...w }) => w),
    goals: d.goals.map((g) => ({ title: g.title, period: g.period, metric: g.metric, target: g.target, deadline: g.deadline, done: g.done })),
    fis_points: d.fisList.map((f) => ({ date: f.date, discipline: f.discipline, points: f.points })),
  };
}
