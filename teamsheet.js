/* 6 · Team races: the races in a team's Google Sheet (one tab per race) made into an entry form.
   The sheet must be shared as "Anyone with the link can view". This browser reads it straight from
   Google; nothing goes through this website. The sheet's link is kept only on this phone.
   The e-mail column of the sheet is never downloaded, and e-mail addresses in other cells are dropped.
   A tab looks like this: row 1 labels and row 2 the race (Category, Competition, date, Quota, DEADLINE,
   Events, sent yes/no), row 3 labels and from row 4 the athletes (FIS Code, Surname, Gender, YoB, …,
   UWAGI = notes in column J, TRENER = coach in column L).
   The pure part (teamSheetCore) runs in Node too, for tests. */
(function (W) {
  'use strict';
  /* ---------------------------------------------------------------- reading ---------------------------------------------------------------- */
  const DCOLS = ['DH', 'SG', 'GS', 'SL', 'AC', 'PAR'];
  const NORM = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').replace(/ß/g, 'ss').toLowerCase();
  /* place names are written in many ways: Soelden / Sölden / Solden, Kitzbuehel / Kitzbühel */
  const FOLD = s => NORM(s).replace(/oe/g, 'o').replace(/ue/g, 'u').replace(/ae/g, 'a');
  const STOP = new Set(['val', 'valle', 'vall', 'san', 'santa', 'sankt', 'saint', 'st', 'ste', 'mount', 'mountain', 'mountains', 'resort', 'pass', 'alpe', 'alpi', 'lago',
    'mont', 'monte', 'di', 'de', 'del', 'della', 'dei', 'la', 'le', 'les', 'el', 'im', 'am', 'an', 'auf', 'sur', 'en', 'ski', 'area', 'park', 'the', 'and', 'und', 'spruce', 'peak']);
  const nameKey = s => NORM(s).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  const noMail = s => String(s == null ? '' : s).replace(/\S+@\S+/g, ' ').replace(/\s+/g, ' ').trim();
  const clean = s => { const t = noMail(s); return /^#(N\/A|REF!|VALUE!|NAME\?|DIV\/0!)$/i.test(t) ? '' : t; };
  const pad2 = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad2(m)}-${pad2(d)}` : ''; };
  const addDays = (s, n) => { const t = new Date(s + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  /* "11.01.2027" (or 11.01.27) -> 2027-01-11 */
  const toIso = s => { const m = String(s || '').match(/^\s*(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})\s*$/); if (!m) return ''; const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return iso(y, +m[2], +m[1]); };
  /* the season 2026/27 runs from July 2026 to June 2027 */
  const seasonYear = today => { const [y, m] = String(today).split('-').map(Number); return m >= 7 ? y : y - 1; };
  const yearOf = (m, y0) => m >= 7 ? y0 : y0 + 1;

  function parseCsv(text) {
    const s = String(text || ''), rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  const unJs = s => s.replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, '$1');
  const unHtml = s => String(s || '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  /* the sheet's own page lists its tabs: items.push({name: "2-4.01 Telfs", pageUrl: "…", gid: "123"}) */
  function parseTabList(html) {
    const tabs = [], re = /items\.push\(\{name: "((?:[^"\\]|\\.)*)", pageUrl: "(?:[^"\\]|\\.)*", gid: "(\d+)"/g;
    let m; while ((m = re.exec(html))) tabs.push({ name: unJs(m[1]).replace(/\s+/g, ' ').trim(), gid: m[2] });
    const t = String(html).match(/<title>([^<]*)<\/title>/i);
    const title = t ? unHtml(t[1]).replace(/\s+-\s+(Google|Arkusze|Dysk)\b.*$/i, '').replace(/\.(xlsx|xls|ods|csv)$/i, '').trim() : '';
    return { title, tabs };
  }

  /* "11-15.01 Zauchensee (EC)", "10,12.01 Kronplatz", "31.01-01.02 Yongpyong (FEC)", "25-26 San Candido", "Perito Moreno 4-7.08" */
  const DEXP = '\\d{1,2}(?:\\.\\d{1,2})?(?:\\s*[-–,]\\s*\\d{1,2}(?:\\.\\d{1,2})?)*';
  function parseName(name, y0) {
    let s = String(name || '').replace(/\s+/g, ' ').trim(), tag = '';
    if (/lista|list\b/i.test(s)) return null;
    const tm = s.match(/\(([^)]+)\)\s*$/); if (tm) { tag = tm[1].trim(); s = s.slice(0, tm.index).trim(); }
    let m = s.match(new RegExp('^(' + DEXP + ')\\.?\\s+(.+)$')), expr, place;
    if (m) { expr = m[1]; place = m[2]; }
    else if ((m = s.match(new RegExp('^(.+?)\\s+(' + DEXP + ')\\.?$')))) { place = m[1]; expr = m[2]; }
    else return null;
    if (!/[.,–-]/.test(expr) || !/[a-z]/i.test(place)) return null; /* "26 lista" is not a race */
    const parts = expr.split(/\s*,\s*/), one = x => { const [d, mo] = x.split('.'); return { d: +d, m: mo ? +mo : null }; };
    let lastM = null;
    for (let i = parts.length - 1; i >= 0 && lastM == null; i--) { const mm = parts[i].match(/\.(\d{1,2})\s*$/); if (mm) lastM = +mm[1]; }
    const spans = parts.map(p => {
      const r = p.split(/\s*[-–]\s*/);
      if (r.length >= 2) { const a = one(r[0]), b = one(r[r.length - 1]); if (b.m == null) b.m = lastM; if (a.m == null) a.m = b.m; return [a, b]; }
      const a = one(r[0]); if (a.m == null) a.m = lastM; return [a, a];
    });
    const days = spans.flatMap(([a, b]) => [a.d, b.d]);
    if (days.some(d => !(d >= 1 && d <= 31))) return null;
    const out = { place: place.trim(), tag, days: [...new Set(spans.flatMap(([a, b]) => a.m === b.m && b.d >= a.d ? Array.from({ length: b.d - a.d + 1 }, (_, i) => a.d + i) : [a.d, b.d]))], spans, dates: [] };
    out.dates = spanDates(spans, y0);
    return out;
  }
  function spanDates(spans, y0) {
    if (spans.some(([a, b]) => a.m == null || b.m == null)) return [];
    const ds = [];
    for (const [a, b] of spans) {
      const from = iso(yearOf(a.m, y0), a.m, a.d), to = iso(yearOf(b.m, y0), b.m, b.d);
      if (!from || !to || to < from) return [];
      for (let d = from, n = 0; d <= to && n < 12; d = addDays(d, 1), n++) ds.push(d);
    }
    return [...new Set(ds)].sort();
  }

  /* rows 1-2 of a tab: the labels and the race */
  function parseHead(rows) {
    const L = (rows[0] || []).map(x => NORM(x).replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim()), V = (rows[1] || []).map(clean);
    const yn = v => /^tak$/i.test(v) ? true : /^nie$/i.test(v) ? false : null;
    const ynNext = i => { for (const j of [i + 1, i + 2]) { const y = yn(V[j] || ''); if (y != null) return y; } return null; };
    const h = { template: L[0] === 'events' ? 'wcec' : 'fis', category: '', competition: '', place: '', nat: '', start: '', quota: '', deadline: '', preEntry: '', preSent: null, entry: '', entrySent: null, final: null, events: '', sent: null };
    L.forEach((k, i) => {
      const v = V[i] || '';
      if (k === 'category') h.category = v;
      else if (k === 'competition') h.competition = v;
      else if (/^(begin+ing of (the )?race|date of (the )?race|date)$/.test(k)) h.start = toIso(v);
      else if (k === 'quota') h.quota = v;
      else if (/deadline/.test(k)) h.deadline = toIso(v);
      else if (k === 'pre entry') { h.preEntry = toIso(v); h.preSent = ynNext(i); }
      else if (k === 'entry') { h.entry = toIso(v); h.entrySent = ynNext(i); }
      else if (k === 'final') h.final = yn(v);
      else if (k === 'events') h.events = v;
      else if (/zgloszenie/.test(k)) h.sent = yn(v);
    });
    if (h.template === 'fis' && !h.category && !L[0]) h.category = V[0] || '';
    if (/^x+y+z+$/i.test(h.competition)) h.competition = ''; /* the empty template */
    const cm = h.competition.match(/^(.*?)\s*\(([A-Za-z]{3})\)\s*$/);
    h.place = (cm ? cm[1] : h.competition).trim(); h.nat = cm ? cm[2].toUpperCase() : '';
    return h;
  }
  /* "GS, SL" / "2xSL, 2xGS" / "DH (F) Q2" -> disciplines (+ women or men for World and Europa Cup tabs) */
  function parseEvents(s) {
    const t = String(s || '').toUpperCase().replace(/(\d)\s*X\s*/g, '$1 '), disc = [];
    for (const m of t.matchAll(/(^|[^A-Z])(SL|GS|SG|DH|AC|SC|PAR|PSL|PGS)(?=[^A-Z]|$)/g)) { const c = m[2] === 'SC' ? 'AC' : m[2][0] === 'P' ? 'PAR' : m[2]; if (!disc.includes(c)) disc.push(c); }
    return { disc: DCOLS.filter(c => disc.includes(c)), g: /\((F|W|K)\)/.test(t) ? 'F' : /\(M\)/.test(t) ? 'M' : '' };
  }
  /* from row 4: FIS Code, Surname First, Gender, YoB, notes, coach (the query leaves out the e-mail column) */
  function parsePeople(rows, fisMap) {
    const out = [], seen = new Set();
    for (const r of rows.slice(1)) {
      const code = String(r[0] || '').replace(/\D+/g, ''), name = clean(r[1]);
      if (!code && !name) continue;
      if (seen.has(code || name)) continue; seen.add(code || name);
      const hit = code ? fisMap.get(code) : null, sg = clean(r[2]).toUpperCase();
      let last = '', first = '';
      if (hit) { last = hit[1]; first = hit[2]; }
      else { const w = name.split(/\s+/), k = w.findIndex(x => !/^[^a-z]*$/.test(x) || !/[A-ZÀ-Ž]/.test(x)); last = (k > 0 ? w.slice(0, k) : w).join(' '); first = k > 0 ? w.slice(k).join(' ') : ''; }
      const coach = clean(r[5]);
      out.push({
        fis: code, found: !!hit, last, first, g: hit ? hit[3] : sg === 'M' ? 'M' : /^(W|K|F)$/.test(sg) ? 'F' : '', yb: hit ? hit[4] : (clean(r[3]).match(/\b(19|20)\d\d\b/) || [''])[0],
        nat: hit ? hit[5] : '', note: clean(r[4]), coach: (coach.match(/[a-z]/gi) || []).length >= 3 ? coach : '',
      });
    }
    return out;
  }
  /* the same coach written as "Kowalski Paweł", "Kowalski Pawel" and "Paweł Kowalski" */
  function coachesOf(people) {
    const by = new Map();
    for (const p of people) {
      if (!p.coach) continue;
      const k = nameKey(p.coach); let c = by.get(k);
      if (!c) { c = { k, n: 0, names: new Map() }; by.set(k, c); }
      c.n++; c.names.set(p.coach, (c.names.get(p.coach) || 0) + 1);
    }
    const marks = s => (s.match(/[^\x00-\x7f]/g) || []).length;
    return [...by.values()].map(c => ({ k: c.k, n: c.n, name: [...c.names.entries()].sort((a, b) => b[1] - a[1] || marks(b[0]) - marks(a[0]))[0][0] }))
      .sort((a, b) => b.n - a.n);
  }

  /* ------------------------------------------------------- the FIS calendar for a tab ------------------------------------------------------- */
  const tokCache = new Map();
  function placeToks(s) {
    if (tokCache.has(s)) return tokCache.get(s);
    const t = FOLD(s).split(/[^a-z0-9]+/).filter(Boolean), k = t.filter(x => x.length >= 3 && !STOP.has(x));
    const v = k.length ? k : t.filter(x => x.length >= 2); tokCache.set(s, v); return v;
  }
  const placeHit = (toks, place) => { const c = placeToks(place); return toks.some(t => c.some(x => x === t || (t.length >= 4 && x.length >= 4 && (x.startsWith(t) || t.startsWith(x))))); };
  /* the sheet's category -> FIS calendar categories, closest first (national championships are FIS races) */
  const CATMAP = { FIS: [['FIS'], ['NC', 'UNI']], NJR: [['NJR'], ['NJC']], NC: [['NC'], ['FIS']], NJC: [['NJC'], ['NJR']], FEC: [['FEC']], NORAM: [['NAC']], NAC: [['NAC']], SAC: [['SAC']], ANC: [['ANC']],
    CIT: [['CIT'], ['FIS', 'ENL']], ENL: [['ENL'], ['FIS']], EC: [['EC']], COC: [['EC', 'NAC', 'SAC', 'FEC', 'ANC']], WC: [['WC']], CHI: [['CHI', 'CHL']], CHL: [['CHL', 'CHI']], UNI: [['UNI'], ['FIS']],
    WJC: [['WJC']], EYOF: [['EYOF']], YOG: [['YOG']], MAS: [['MAS']] };
  const catsOf = s => CATMAP[String(s || '').toUpperCase().replace(/[^A-Z]+/g, '')] || null;
  /* the dates of a tab: from its name, or from "Date of race" when the name has no month ("25-26 San Candido") */
  function tabDates(t, h, y0, CAL) {
    if (t.dates.length) return t.dates;
    if (h && h.start) { const [y, m] = h.start.split('-').map(Number), ds = spanDates(t.spans.map(([a, b]) => [{ d: a.d, m: a.m || m }, { d: b.d, m: b.m || m }]), y0); if (ds.length && ds.includes(h.start)) return ds; return [h.start]; }
    /* no month: the month in which the FIS calendar has races at this place on these days */
    const toks = placeToks(t.place), first = t.days[0];
    const r = (CAL || []).find(x => +x.date.slice(8) === first && placeHit(toks, x.place));
    if (!r) return [];
    const m = +r.date.slice(5, 7);
    return spanDates(t.spans.map(([a, b]) => [{ d: a.d, m: a.m || m }, { d: b.d, m: b.m || m }]), y0);
  }
  /* The FIS calendar races of a tab: the same place and dates, then the sheet's country, category, events and the genders
     of its athletes. A race counts only when all of these fit; when none fits, the races at that place and time are
     returned as "others", to tick by hand. */
  function racesFor(t, h, people, CAL, y0) {
    const dates = tabDates(t, h, y0, CAL), notes = [], order = L => L.sort((a, b) => (a.date + a.g + a.codex).localeCompare(b.date + b.g + b.codex));
    if (!dates.length || !CAL || !CAL.length) return { races: [], others: [], dates, notes };
    const toks = [...new Set([...placeToks(t.place), ...(h && h.place ? placeToks(h.place) : [])])];
    const at = ds => CAL.filter(r => ds.has(r.date) && placeHit(toks, r.place));
    let R = at(new Set(dates));
    if (!R.length) { const w = new Set(); dates.forEach(d => { w.add(addDays(d, -1)); w.add(d); w.add(addDays(d, 1)); }); R = at(w); if (R.length) notes.push('dates differ by a day'); }
    const all = R.slice(), ev = parseEvents(h && h.events), G = new Set((people || []).map(p => p.g).filter(Boolean));
    if (!G.size && ev.g) G.add(ev.g);
    const need = (f, why) => { if (!R.length) return; const K = R.filter(f); if (K.length) R = K; else { R = []; notes.push(why); } };
    if (h && h.nat) need(r => r.nat === h.nat, 'another country');
    const cats = catsOf(h && h.category) || catsOf(t.tag);
    if (cats && R.length) { const lv = cats.map(c => R.filter(r => c.includes(r.cat))).find(x => x.length); if (lv) R = lv; else { R = []; notes.push('another category'); } }
    if (ev.disc.length) need(r => ev.disc.includes(r.disc), 'other events');
    if (G.size) need(r => !r.g || G.has(r.g), 'other genders');
    return { races: order(R), others: R.length ? [] : order(all), dates, notes };
  }
  /* "Tylko GS", "GS+SL?", "tylko 15.01", "tylko 21.12 GS" -> the disciplines this athlete enters; anything else is only shown */
  function noteDisc(note, base, races, y0) {
    const n = String(note || '').toUpperCase().replace(/(\d)\s*X\s*/g, '$1 ');
    if (!n.trim() || !base.length) return base;
    const said = DCOLS.filter(c => new RegExp('(^|[^A-Z])' + c + '([^A-Z]|$)').test(n));
    if (said.length) { const x = base.filter(c => said.includes(c)); return x.length ? x : base; }
    const ds = new Set();
    for (const m of n.matchAll(/(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\.(\d{1,2})(?!\.\d)/g)) {
      const mo = +m[3], a = +m[1], b = m[2] ? +m[2] : a;
      for (let d = a; d <= b && d - a < 10; d++) { const s = iso(yearOf(mo, y0), mo, d); if (s) ds.add(s); }
    }
    if (!ds.size) return base;
    const x = base.filter(c => races.some(r => ds.has(r.date) && r.disc === c));
    return x.length ? x : base;
  }
  /* ---------------------------------------------------- one tab -> one entry for Combine ---------------------------------------------------- */
  const CATS = ['FIS', 'NJR', 'ENL', 'CIT', 'COC', 'UNI', 'CHI', 'MAS'];
  const catBox = c => { c = String(c || '').toUpperCase().replace(/[^A-Z]+/g, ''); if (CATS.includes(c)) return c; if (['EC', 'NAC', 'NORAM', 'SAC', 'ANC', 'FEC', 'AUC'].includes(c)) return 'COC'; if (c === 'NJC') return 'NJR'; if (c === 'NC') return 'FIS'; if (c === 'CHL') return 'CHI'; return ''; };
  const short = d => { const [y, m, dd] = d.split('-'); return `${dd}.${m}.${y.slice(2)}`; };
  /* 14.01.27 + 15.01.27 -> 14/15.01.27 (as on the other entry forms) */
  function joinDates(ds) {
    ds = [...ds].sort(); if (!ds.length) return '';
    const p = ds.map(d => d.split('-')), yy = p.map(x => x[0].slice(2));
    if (new Set(yy).size > 1) return ds.map(short).join('/');
    if (new Set(p.map(x => x[1])).size === 1) return p.map(x => x[2]).join('/') + '.' + p[0][1] + '.' + yy[0];
    return p.map(x => x[2] + '.' + x[1]).join('/') + '.' + yy[0];
  }
  function discFor(p, races, h, y0) {
    const mine = races.filter(r => !r.g || !p.g || r.g === p.g);
    const base = races.length ? DCOLS.filter(c => mine.some(r => r.disc === c)) : parseEvents(h && h.events).disc;
    return noteDisc(p.note, base, mine, y0);
  }
  function entryFrom(t, h, people, races, opt) {
    const o = opt || {}, y0 = o.y0, book = o.phones || {}, notes = [];
    const rows = people.map(p => ({ fis: p.fis, name: `${p.last} ${p.first}`.trim(), yb: p.yb, g: p.g || 'M', disc: discFor(p, races, h, y0), arr: '', dep: '', coach: p.coach, note: p.note }));
    rows.sort((a, b) => (a.g === 'F') - (b.g === 'F'));
    const C = coachesOf(people), main = C[0];
    let competition, dates, categories;
    if (races.length) {
      const r0 = races[0], codes = [...new Set(races.map(r => r.codex))].join(', '), base = `${r0.place} (${r0.nat})`;
      competition = base + ((base + ' – codex ' + codes).length <= 62 ? ' – codex ' + codes : '');
      dates = joinDates([...new Set(races.map(r => r.date))]);
      categories = [...new Set(races.map(r => catBox(r.cat)).filter(Boolean))];
    } else {
      competition = h && h.competition ? h.competition : t.place;
      dates = joinDates(o.dates || []) || (h && h.start ? short(h.start) : '');
      categories = [catBox((h && h.category) || t.tag)].filter(Boolean);
      notes.push('Not found in the FIS calendar: write the codex in step 5');
    }
    const lost = people.filter(p => !p.found);
    if (lost.length) notes.push(`Not in the FIS list: ${lost.map(p => `${p.last} ${p.first}`.trim() + (p.fis ? ` (FIS ${p.fis})` : '')).join(', ')}`);
    if (!main) notes.push('No coach written in the sheet');
    return {
      rows, men: rows.some(r => r.g !== 'F'), women: rows.some(r => r.g === 'F'),
      respName: main ? main.name : '', respPhone: main ? book[main.k] || '' : '',
      officials: C.slice(1).map(c => ({ name: c.name, role: 'trainer', phone: book[c.k] || '', arr: '', dep: '' })),
      competition, dates, categories, nsa: '', notes,
    };
  }

  const core = { parseCsv, parseTabList, parseName, parseHead, parseEvents, parsePeople, coachesOf, racesFor, tabDates, noteDisc, entryFrom, discFor, joinDates, catBox, nameKey, seasonYear, placeToks, placeHit, toIso };
  W.teamSheetCore = core;

  /* ------------------------------------------------------------------ the page ------------------------------------------------------------------ */
  const D = W.document, el = D && D.getElementById('team'), A = W.entryApp;
  if (!el || !A) return;
  const { esc, flash, fmtDate, today } = A;
  const tr = A.tr || (s => s), trh = A.trh || tr, L = () => (W.appLang ? W.appLang.locale : 'en-GB');
  const DISC = { SL: 'Slalom', GS: 'Giant slalom', SG: 'Super-G', DH: 'Downhill', AC: 'Alpine combined', PAR: 'Parallel' };
  const dName = d => (DISC[d] ? tr(DISC[d]) : d || '');
  /* why no FIS race fits the sheet (kept in English by racesFor, shown in the chosen language) */
  const trNote = n => { const m = String(n).match(/^Not in the FIS list: (.+)$/); return m ? tr('Not in the FIS list: {0}', m[1]) : tr(n); };
  const LS = 'fisTeamSheet.v1', PH = 'fisPhones.v1';
  const NAT = {
    AUT: ['AT', 'Austria', 'austria'], ITA: ['IT', 'Italy', 'wlochy italia'], SUI: ['CH', 'Switzerland', 'szwajcaria schweiz'], FRA: ['FR', 'France', 'francja'], GER: ['DE', 'Germany', 'niemcy deutschland'],
    SLO: ['SI', 'Slovenia', 'slowenia slovenija'], SVK: ['SK', 'Slovakia', 'slowacja slovensko'], CZE: ['CZ', 'Czechia', 'czechy czech republic'], POL: ['PL', 'Poland', 'polska'], NOR: ['NO', 'Norway', 'norwegia norge'],
    SWE: ['SE', 'Sweden', 'szwecja sverige'], FIN: ['FI', 'Finland', 'finlandia suomi'], USA: ['US', 'USA', 'united states america stany zjednoczone'], CAN: ['CA', 'Canada', 'kanada'], ESP: ['ES', 'Spain', 'hiszpania espana'],
    AND: ['AD', 'Andorra', 'andora'], ARM: ['AM', 'Armenia', 'armenia'], AZE: ['AZ', 'Azerbaijan', 'azerbejdzan'], KOR: ['KR', 'South Korea', 'korea poludniowa'], CHN: ['CN', 'China', 'chiny'], JPN: ['JP', 'Japan', 'japonia'],
    UAE: ['AE', 'United Arab Emirates', 'emiraty arabskie dubai'], LTU: ['LT', 'Lithuania', 'litwa'], LAT: ['LV', 'Latvia', 'lotwa'], EST: ['EE', 'Estonia', 'estonia'], CHI: ['CL', 'Chile', 'chile'], ARG: ['AR', 'Argentina', 'argentyna'],
    NZL: ['NZ', 'New Zealand', 'nowa zelandia'], AUS: ['AU', 'Australia', 'australia'], BUL: ['BG', 'Bulgaria', 'bulgaria'], CRO: ['HR', 'Croatia', 'chorwacja'], ROU: ['RO', 'Romania', 'rumunia'], SRB: ['RS', 'Serbia', 'serbia'],
    BIH: ['BA', 'Bosnia and Herzegovina', 'bosnia'], MNE: ['ME', 'Montenegro', 'czarnogora'], MKD: ['MK', 'North Macedonia', 'macedonia'], GRE: ['GR', 'Greece', 'grecja'], TUR: ['TR', 'Türkiye', 'turcja turkey'],
    ISL: ['IS', 'Iceland', 'islandia'], LIE: ['LI', 'Liechtenstein', 'liechtenstein'], GBR: ['GB', 'Great Britain', 'wielka brytania uk england'], UKR: ['UA', 'Ukraine', 'ukraina'], HUN: ['HU', 'Hungary', 'wegry'],
    BEL: ['BE', 'Belgium', 'belgia'], NED: ['NL', 'Netherlands', 'holandia'], DEN: ['DK', 'Denmark', 'dania'], GEO: ['GE', 'Georgia', 'gruzja'], KAZ: ['KZ', 'Kazakhstan', 'kazachstan'], ISR: ['IL', 'Israel', 'izrael'],
    LIB: ['LB', 'Lebanon', 'liban'], IRI: ['IR', 'Iran', 'iran'], IND: ['IN', 'India', 'indie'],
  };
  const flag = n => { const a = NAT[n]; return a ? String.fromCodePoint(...[...a[0]].map(c => 0x1f1a5 + c.charCodeAt(0))) : ''; };
  /* the country's name in the chosen language (Intl), else in English */
  const natName = n => { const a = NAT[n]; if (!a) return n || ''; try { return new Intl.DisplayNames([L()], { type: 'region' }).of(a[0]) || a[1]; } catch (e) { return a[1]; } };
  const monName = (y, m) => { try { const s = new Date(Date.UTC(+y, +m - 1, 15)).toLocaleDateString(L(), { month: 'long', year: 'numeric', timeZone: 'UTC' }); return s.charAt(0).toUpperCase() + s.slice(1); } catch (e) { return `${MON[+m - 1]} ${y}`; } };
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MON_PL = ['styczen stycznia', 'luty lutego', 'marzec marca', 'kwiecien kwietnia', 'maj maja', 'czerwiec czerwca', 'lipiec lipca', 'sierpien sierpnia', 'wrzesien wrzesnia', 'pazdziernik pazdziernika', 'listopad listopada', 'grudzien grudnia'];

  let S = { id: '', title: '' };
  try { const d = JSON.parse(localStorage.getItem(LS) || 'null'); if (d && d.id) S = { id: String(d.id), title: String(d.title || '') }; } catch (e) {}
  const saveS = () => { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} urlJoin(); };
  /* Team races: the connected sheet is in the page's address too (…/team/?join=<id>). A Home Screen app starts at the
     address it was added from and has its own storage, so it opens connected; without a sheet, the address has none. */
  function urlJoin() {
    if (W.APP !== 'team') return;
    try {
      const u = new URL(location.href);
      if (S.id) u.searchParams.set('join', S.id); else u.searchParams.delete('join');
      if (u.href !== location.href) history.replaceState(history.state, '', u.href);
      if (S.id) localStorage.setItem('fisTeamSheet.join', S.id); /* that link is this sheet already: opening it again changes nothing */
    } catch (e) {}
  }
  const phones = () => { try { return JSON.parse(localStorage.getItem(PH) || '{}') || {}; } catch (e) { return {}; } };
  let tabs = null, tabsAt = 0, tabsErr = null, busy = false, q = '', past = false, open = '', draft = '', note = '';
  const T = {};   /* gid -> { at, h, people, err, busy } */
  const pick = {}; /* gid -> Map(race id -> ticked), what you changed */
  const isOn = (gid, r, dflt, m) => { m = m || pick[gid]; return !r.x && (m && m.has(r.id) ? m.get(r.id) : dflt); };
  /* the races of an open tab with whether each is ticked: the matching ones are, the others only when you tick them */
  function chosen(t, c, m) {
    const R = racesFor(t.n, c.h, c.people, A.CAL(), y0());
    const list = [...R.races.map(r => ({ r, on: isOn(t.gid, r, true, m) })), ...R.others.map(r => ({ r, on: isOn(t.gid, r, false, m) }))];
    return { ...R, list, sel: list.filter(x => x.on).map(x => x.r).sort((a, b) => (a.date + a.g + a.codex).localeCompare(b.date + b.g + b.codex)) };
  }
  const y0 = () => seasonYear(today());
  const idOf = s => { s = String(s || '').trim(); const m = s.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/(?:e\/)?([A-Za-z0-9_-]{20,})/) || s.match(/[?&#]join=([A-Za-z0-9_-]{20,})/) || s.match(/^([A-Za-z0-9_-]{30,})$/); return m ? m[1] : ''; };
  const base = () => 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(S.id);
  const BAD = 'Couldn’t read the sheet. Check that you’re online and that the sheet is shared as “Anyone with the link can view”.';
  /* errors keep the English text; they are shown with tr() */
  async function getText(url) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 25000);
    try {
      const r = await fetch(url, { signal: ctl.signal, credentials: 'omit', cache: 'no-store' });
      if (!r.ok) { const e = new Error(BAD); e.code = r.status; e.mine = true; throw e; }
      return await r.text();
    } catch (e) { if (e && e.mine) throw e; throw new Error(e && e.name === 'AbortError' ? 'Google took too long to answer. Try again.' : BAD); }
    finally { clearTimeout(t); }
  }
  const errText = e => (e ? tr(e.msg) + (e.code ? ' (' + e.code + ')' : '') : '');
  const errOf = e => ({ msg: (e && e.message) || BAD, code: (e && e.code) || '' });
  const gviz = (gid, range, tq) => `${base()}/gviz/tq?tqx=out:csv&headers=1&gid=${encodeURIComponent(gid)}&range=${range}${tq ? '&tq=' + encodeURIComponent(tq) : ''}`;

  /* bg: a re-read nobody asked for (every 5 minutes, or coming back to the app). The screen changes only if the sheet
     did, and if Google can't be reached then, what is on the screen stays. */
  async function loadTabs(force, bg) {
    if (busy || !S.id) return;
    if (!force && tabs && Date.now() - tabsAt < 60e3) return;
    bg = !!(bg && tabs && !tabsErr);
    const before = bg ? JSON.stringify([tabs, S.title]) : '';
    busy = true; if (!bg) { tabsErr = null; render(); }
    try {
      const L = parseTabList(await getText(`${base()}/htmlview`));
      if (!L.tabs.length) throw new Error('No race tabs were found in this sheet. Is it the right link?');
      const nt = L.tabs.map(x => ({ ...x, n: parseName(x.name, y0()) })).filter(x => x.n);
      if (!nt.length) throw new Error('This sheet has no tabs named like a race (e.g. “2-4.01 Telfs”).');
      tabs = nt; tabsAt = Date.now(); if (L.title) { S.title = L.title; saveS(); }
    } catch (e) { if (!bg) tabsErr = errOf(e); }
    busy = false;
    if (!bg || JSON.stringify([tabs, S.title]) !== before) render(); else stamp();
    loadHeads(force);
  }
  /* The list shows what each upcoming tab's head says (category, events, deadline, sent or not): read those few cells
     in the background, four tabs at a time, and redraw only the list, so typing in the search box isn't disturbed. */
  let hGen = 0, listTimer = 0;
  const relist = () => { if (listTimer) return; listTimer = setTimeout(() => { listTimer = 0; const L = !open && D.getElementById('tList'); if (L && A.CAL().length) L.innerHTML = listHtml(); }, 300); };
  function loadHeads(force) {
    const g = ++hGen, id = S.id, now = today();
    if (!tabs || !id) return;
    const queue = tabs.filter(t => { const c = T[t.gid]; if (c && c.lh && (force ? c.lhAt >= tabsAt : Date.now() - c.lhAt < 5 * 60e3)) return false; const ds = tabDates(t.n, c && (c.h || c.lh), y0(), A.CAL()); return !ds.length || ds[ds.length - 1] >= now; });
    const work = async () => {
      for (let t; g === hGen && S.id === id && (t = queue.shift());) {
        try {
          const v = await getText(gviz(t.gid, 'A1:M2'));
          if (g !== hGen || S.id !== id) return;
          if (!/^\s*</.test(v)) { const c = T[t.gid] || (T[t.gid] = {}), nh = parseHead(parseCsv(v)), was = JSON.stringify(c.lh); c.lh = nh; c.lhAt = Date.now(); if (JSON.stringify(nh) !== was) relist(); }
        } catch (e) { /* the row keeps what the tab's name and the FIS calendar say */ }
      }
    };
    for (let i = 0; i < 4; i++) work();
  }
  async function loadTab(gid, force, bg) {
    const c = T[gid] || (T[gid] = {});
    if (c.busy || (!force && c.h && Date.now() - c.at < 60e3)) return;
    bg = !!(bg && c.h);
    const before = bg ? JSON.stringify([c.h, c.people]) : '';
    c.busy = true; c.err = null; if (!bg) render();
    try {
      const [head, ppl] = await Promise.all([getText(gviz(gid, 'A1:M2')), getText(gviz(gid, 'A3:L400', 'select A,B,C,D,J,L'))]);
      if (/^\s*</.test(head) || /^\s*</.test(ppl)) throw new Error('This tab couldn’t be read.');
      const fisMap = new Map(A.FIS().map(a => [a[0], a]));
      c.h = parseHead(parseCsv(head)); c.people = parsePeople(parseCsv(ppl), fisMap); c.at = Date.now(); c.lh = c.h; c.lhAt = c.at;
    } catch (e) { c.err = errOf(e); }
    c.busy = false;
    if (!bg || (!c.err && JSON.stringify([c.h, c.people]) !== before)) render(); else stamp();
    if (!c.err) syncEntry(gid);
  }
  /* only the time it was read changes on the screen */
  const hhmm = t => new Date(t).toTimeString().slice(0, 5);
  function stamp() {
    const a = D.getElementById('tAt'), c = open && T[open]; if (!a) return;
    a.textContent = open ? (c && c.at ? tr('Read from the sheet at {0}', hhmm(c.at)) : '') : tabsAt ? tr('read at {0}', hhmm(tabsAt)) : '';
  }

  /* what a tab looks like in the list: its head (read in the background), its name and the FIS calendar */
  function rowInfo(t) {
    const c = T[t.gid], h = c && (c.h || c.lh), CAL = A.CAL();
    const R = racesFor(t.n, h, c && c.people, CAL, y0()), races = R.races.length ? R.races : R.others, dates = R.dates;
    const nat = (h && h.nat) || (races[0] && races[0].nat) || '';
    const cats = h && h.category ? [h.category] : [...new Set(races.map(r => r.cat))];
    if (!cats.length && t.n.tag) cats.push(t.n.tag);
    const discs = DCOLS.filter(d => races.some(r => r.disc === d)).concat(parseEvents(h && h.events).disc).filter((d, i, a) => a.indexOf(d) === i);
    const wc = h && h.template === 'wcec', due = h ? (wc ? h.entry : h.deadline) : '', sent = h ? (wc ? h.entrySent : h.sent) : null;
    return { races, dates, nat, cats, discs, due, sent };
  }
  const span = ds => {
    if (!ds.length) return '';
    const p = ds.map(d => d.split('-')), seq = ds.every((d, i) => !i || addDays(ds[i - 1], 1) === d);
    if (ds.length === 1) return `${p[0][2]}.${p[0][1]}`;
    if (seq) return p[0][1] === p[p.length - 1][1] ? `${p[0][2]}–${p[p.length - 1][2]}.${p[0][1]}` : `${p[0][2]}.${p[0][1]}–${p[p.length - 1][2]}.${p[p.length - 1][1]}`;
    return [...new Set(p.map(x => x[1]))].length === 1 ? `${p.map(x => x[2]).join(', ')}.${p[0][1]}` : p.map(x => `${x[2]}.${x[1]}`).join(', ');
  };
  function listHtml() {
    if (!tabs) return '';
    const now = today(), toks = NORM(q).split(/\s+/).filter(Boolean);
    const all = tabs.map(t => ({ t, i: rowInfo(t) }));
    const hay = ({ t, i }) => NORM([t.name, t.n.place, t.n.tag, i.nat, NAT[i.nat] ? NAT[i.nat][1] + ' ' + NAT[i.nat][2] + ' ' + natName(i.nat) : '', i.cats.join(' '), i.discs.map(d => d + ' ' + DISC[d] + ' ' + dName(d)).join(' '),
      i.dates.map(d => `${d.slice(8)}.${d.slice(5, 7)} ${+d.slice(8)}.${d.slice(5, 7)} ${+d.slice(8)}.${+d.slice(5, 7)} ${MON[+d.slice(5, 7) - 1]} ${MON_PL[+d.slice(5, 7) - 1]} ${monName(d.slice(0, 4), d.slice(5, 7))}`).join(' '), i.races.map(r => r.codex).join(' ')].join(' '));
    const hits = all.filter(x => toks.every(k => hay(x).includes(k)));
    const up = hits.filter(x => !x.i.dates.length || x.i.dates[x.i.dates.length - 1] >= now).sort((a, b) => (a.i.dates[0] || '9999').localeCompare(b.i.dates[0] || '9999') || a.t.name.localeCompare(b.t.name));
    const gone = hits.filter(x => x.i.dates.length && x.i.dates[x.i.dates.length - 1] < now).sort((a, b) => b.i.dates[0].localeCompare(a.i.dates[0]));
    const line = ({ t, i }) => `<button class="trow" data-tab="${esc(t.gid)}"><span class="td">${esc(span(i.dates) || '—')}</span><span class="tm"><strong>${esc(t.n.place)}</strong>`
      + `<small>${[i.nat && `${flag(i.nat)} ${esc(natName(i.nat))}`, i.cats.length && esc(i.cats.join(', ')), i.discs.length && esc(i.discs.join(', '))].filter(Boolean).join(' · ') || esc(tr('Open to read the race'))}</small>`
      + `${i.sent === true ? `<small><span class="tag ok">${esc(tr('Entry sent'))}</span></small>` : i.due && i.due >= now ? `<small>${trh('Deadline {0}', i.due === now ? `<strong>${esc(tr('today'))}</strong>` : i.due === addDays(now, 1) ? esc(tr('tomorrow')) : esc(i.due.slice(8) + '.' + i.due.slice(5, 7)))}${i.sent === false ? ' · ' + esc(tr('not sent yet')) : ''}</small>` : ''}</span><span class="arrow" aria-hidden="true">→</span></button>`;
    const group = L => { let out = '', cur = ''; for (const x of L) { const d = x.i.dates[0], m = d ? monName(d.slice(0, 4), d.slice(5, 7)) : tr('Date not clear'); if (m !== cur) { out += `${cur ? '</div>' : ''}<p class="tmon">${esc(m)}</p><div class="tl">`; cur = m; } out += line(x); } return out + (cur ? '</div>' : ''); };
    return `${up.length ? group(up) : `<p class="mute" style="margin-top:14px">${esc(toks.length ? tr('No upcoming race matches “{0}”.', q) : tr('No upcoming races in the sheet.'))}</p>`}
      ${gone.length ? `<div class="row" style="margin-top:18px"><button class="sm" id="tPast" aria-expanded="${past}">${esc(past ? tr('Hide past races') : tr('Show past races ({0})', gone.length))}</button></div>${past ? group(gone) : ''}` : ''}`;
  }

  function detailHtml(t) {
    const c = T[t.gid] || {}, back = `<p style="margin:0"><button class="linkbtn" id="tBack">${esc(tr('← All team races'))}</button></p>`;
    if (!c.h) return back + (c.err ? `<div class="msg">${esc(errText(c.err))}</div><div class="row"><button class="go" id="tReread">${esc(tr('Try again'))}</button></div>` : `<p class="mute" style="margin-top:14px">${esc(tr('Reading {0} from the sheet…', t.name))}</p>`);
    if (!A.FIS().length || !A.CAL().length) return back + `<p class="mute" style="margin-top:14px">${esc(tr('Loading the FIS calendar and list…'))}</p>`;
    const h = c.h, P = c.people, { races, others, dates, notes, list, sel } = chosen(t, c), nat = h.nat || (races[0] && races[0].nat) || '';
    const yes = (v, a, b) => v === true ? `<span class="tag ok">${esc(tr(a))}</span>` : v === false ? `<span class="tag no">${esc(tr(b))}</span>` : '';
    const fact = (k, v) => `<span>${esc(tr(k))} <strong>${esc(v)}</strong>`;
    const facts = [
      h.category && fact('Category', h.category) + '</span>', h.events && fact('Events', h.events) + '</span>',
      h.quota && !/^#|^\?$/.test(h.quota) && fact('Quota', h.quota) + '</span>', h.deadline && fact('Deadline', fmtDate(h.deadline)) + '</span>',
      h.preEntry && `${fact('Pre-entry', fmtDate(h.preEntry))} ${yes(h.preSent, 'sent', 'not sent')}</span>`, h.entry && `${fact('Entry', fmtDate(h.entry))} ${yes(h.entrySent, 'sent', 'not sent')}</span>`,
      h.template === 'fis' ? yes(h.sent, 'Entry sent', 'Entry not sent yet') : '',
    ].filter(Boolean);
    const C = coachesOf(P), ent = entryFrom(t.n, h, P, sel, { y0: y0(), phones: phones(), dates });
    const discOf = new Map(P.map((p, i) => [p, ent.rows.find(r => r.fis === p.fis && r.name === `${p.last} ${p.first}`.trim())]));
    const n = W.combineApp ? W.combineApp.count() : 0;
    const box = x => `<label class="choice"${x.r.x ? ' style="opacity:.7"' : ''}><input type="checkbox" data-trace="${esc(x.r.id)}"${x.on ? ' checked' : ''}${x.r.x ? ' disabled' : ''}>`
      + `<span><strong>${esc(fmtDate(x.r.date))} · ${esc(dName(x.r.disc))} · ${esc(tr(x.r.g === 'F' ? 'women' : x.r.g === 'M' ? 'men' : 'men and women'))}</strong>${x.r.x ? ` <span class="tag no">${esc(tr('Cancelled'))}</span>` : ''}<small>${esc(x.r.place)} (${esc(x.r.nat)}) · ${esc(x.r.cat)} · codex ${esc(x.r.codex)}</small></span></label>`;
    const raceHtml = races.length ? `<div class="choices tchoices">${list.map(box).join('')}</div>`
      : others.length ? `<div class="msg">${esc(tr('No race in the FIS calendar fits the sheet exactly ({0}). These are at the same place and time: tick only the ones the team enters.', notes.filter(x => x !== 'dates differ by a day').map(x => tr(x)).join(', ') || tr('other dates')))}</div><div class="choices tchoices" style="margin-top:10px">${list.map(box).join('')}</div>`
      : `<div class="msg">${esc(tr('No race found in the FIS calendar for {0} on {1}. You can still make the form: write the codex numbers in step 5 on the next screen.', t.n.place, span(dates) || tr('these dates')))}</div>`;
    /* no FIS code, or one not in the FIS list: say if the FIS list has someone with that name (used on the next screen) */
    const natN = {}; P.forEach(p => { if (p.nat) natN[p.nat] = (natN[p.nat] || 0) + 1; });
    const nat0 = Object.keys(natN).sort((x, y) => natN[y] - natN[x])[0] || '';
    const hint = p => { const cs = A.byName ? A.byName(`${p.last} ${p.first}`, p.yb, { nat: nat0, g: p.g }) : [];
      return cs.length === 1 && cs[0].fis !== p.fis ? `<br><small>${esc(tr('In the FIS list by name: FIS {0} ({1}, {2}). Check it on the next screen.', cs[0].fis, cs[0].yb, cs[0].nat))}</small>`
        : cs.length > 1 ? `<br><small>${esc(tr('More than one person with this name in the FIS list: pick the right one on the next screen.'))}</small>` : ''; };
    const ppl = P.length ? P.map(p => { const r = discOf.get(p);
      return `<div class="hit"><span><strong>${esc(String(p.last).toUpperCase())} ${esc(p.first)}</strong><br><small>${[p.g === 'F' ? esc(tr('Women')) : p.g === 'M' ? esc(tr('Men')) : '', esc(p.yb), p.fis ? 'FIS ' + esc(p.fis) : '', p.coach && esc(tr('coach {0}', p.coach))].filter(Boolean).join(' · ')}</small>`
        + `${!p.found ? ` <span class="tag no">${esc(tr(p.fis ? 'Not in the FIS list: check the code' : 'No FIS code'))}</span>${hint(p)}` : ''}${p.note ? `<br><small>${esc(tr('Note: {0}', p.note))}</small>` : ''}</span>`
        + `<span class="mute">${r && r.disc.length ? esc(r.disc.join(', ')) : `<span class="tag no">${esc(tr('no race'))}</span>`}</span></div>`; }).join('') : `<p class="mute">${esc(tr('No athletes in this tab yet.'))}</p>`;
    return `${back}
      <h3 class="thead">${nat ? flag(nat) + ' ' : ''}${esc(h.competition || t.n.place)}</h3>
      <p style="margin:4px 0 0">${dates.length ? esc(span(dates)) + '.' + esc(dates[0].slice(0, 4)) : esc(tr('Tab: {0}', t.name))}</p>
      ${facts.length ? `<div class="tinfo">${facts.join('')}</div>` : ''}
      <h3>${esc(tr('Races in the FIS calendar'))}</h3>
      <p class="help">${races.length ? esc(tr('Untick a race the team doesn’t enter. The codex numbers, dates and category on the form come from these.')) : ''}${notes.includes('dates differ by a day') ? ' ' + esc(tr('The dates in the FIS calendar differ by a day from the sheet: check them.')) : ''}</p>
      ${raceHtml}
      <h3>${esc(tr('Athletes ({0})', P.length))}</h3>
      <p class="help">${esc(tr(P.some(p => p.note) ? 'Each athlete’s disciplines come from the races above for their gender, and from the note when it says which ones. On the next screen you can still untick athletes or change a discipline.' : 'Each athlete’s disciplines come from the races above for their gender. On the next screen you can still untick athletes or change a discipline.'))}</p>
      <div class="list" style="max-height:none">${ppl}</div>
      <h3>${esc(tr('Coaches'))}</h3>
      <p class="help">${esc(tr(C.length ? 'The coach with the most athletes is the main coach: responsible for the entry, and the one who signs. The others go on page 2 as trainers. You can change this on the next screen.' : 'No coach is written in the sheet for this race: add the main coach on the next screen.'))}</p>
      ${C.length ? `<div class="list" style="max-height:none">${C.map((x, i) => `<div class="hit"><span><strong>${esc(x.name.toUpperCase())}</strong><br><small>${esc(x.n === 1 ? tr('1 athlete') : tr('{0} athletes', x.n))} · ${esc(tr(i ? 'trainer' : 'main coach'))}</small></span></div>`).join('')}</div>` : ''}
      <div class="row" style="margin-top:20px"><button class="go" id="tMake"${P.length ? '' : ' disabled'}>${esc(tr('Make the entry form'))}</button>${n ? `<button id="tAdd"${P.length ? '' : ' disabled'}>${esc(n === 1 ? tr('Add to the form already started') : tr('Add to the form already started ({0} entries)', n))}</button>` : ''}</div>
      <p class="mute" style="margin-top:10px">${esc(tr('Next: check who goes, add the main coach’s phone and sign. Then download the PDF or send it by email.'))}</p>
      <div class="msg" id="tMsg" role="status"${note ? '' : ' hidden'}>${note ? esc(tr(note)) : ''}</div>
      <p class="mute" style="margin-top:18px"><span id="tAt">${esc(tr('Read from the sheet at {0}', hhmm(c.at)))}</span> · <button class="linkbtn" id="tReread">${esc(tr('Read again'))}</button></p><p class="mute" style="margin-top:6px">${esc(tr('The sheet is read again every 5 minutes while the app is open, and when you come back to it. An entry you’ve started follows the changes.'))}</p>`;
  }

  function render() {
    const tab = open && tabs && tabs.find(x => x.gid === open);
    if (!S.id) {
      el.innerHTML = `<h3 class="thead">${esc(tr('Connect your team sheet'))}</h3>
        <p class="help">${esc(tr('Paste the link of your team’s Google Sheet, the one with a tab for every race (for example “2-4.01 Telfs”) and the athletes with their FIS codes. You do this once. The link stays on this phone: the website doesn’t keep it.'))}</p>
        <p class="help">${esc(tr('Got a share link from your team? Just open it, or paste it here.'))}</p>
        <input id="tLink" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://docs.google.com/spreadsheets/d/…" value="${esc(draft)}">
        <div class="row"><button class="go" id="tConnect">${esc(tr('Connect'))}</button></div>
        <p class="mute" style="margin-top:12px">${esc(tr('The sheet must be shared as “Anyone with the link can view”. Only its races, athletes, notes and coaches are read; never its e-mail addresses.'))}</p>
        <div class="msg" id="tMsg" role="status"${note ? '' : ' hidden'}>${note ? esc(tr(note)) : ''}</div>`;
      return;
    }
    if (tab) { el.innerHTML = detailHtml(tab); return; }
    const head = `<div class="row" style="margin-top:0"><input id="tQ" type="search" autocomplete="off" placeholder="${esc(tr('Search: country, place or date, e.g. {0}', natName('AUT')))}" value="${esc(q)}" aria-label="${esc(tr('Search the team races'))}" style="flex:1 1 240px;width:auto"></div>`;
    const foot = `<p class="mute" style="margin-top:22px">${S.title ? trh('Sheet: {0}', `<strong>${esc(S.title)}</strong>`) : esc(tr('Your team sheet'))}${tabsAt ? ' · <span id="tAt">' + esc(tr('read at {0}', hhmm(tabsAt))) + '</span>' : ''} · <button class="linkbtn" id="tReload">${esc(tr('Read again'))}</button> · <button class="linkbtn" id="tForget">${esc(tr('Use another sheet'))}</button></p>`
      + `<div class="row" style="margin-top:16px"><button class="sm" id="tInvite">${esc(tr('Share with your team'))}</button></div><p class="mute" style="margin-top:6px">${esc(tr('The link opens Team races with this sheet already connected, so nobody pastes anything. Anyone with the link can see the team races, as with the sheet itself: send it only to your team.'))}</p><div id="tInviteOut" hidden></div>`
      + `<p class="mute" style="margin-top:6px">${esc(tr('The sheet is read again every 5 minutes while the app is open, and when you come back to it. An entry you’ve started follows the changes.'))}</p>`;
    if (tabsErr) { el.innerHTML = `<div class="msg">${esc(errText(tabsErr))}</div><div class="row"><button class="go" id="tReload">${esc(tr('Try again'))}</button><button class="sm" id="tForget">${esc(tr('Use another sheet'))}</button></div>`; return; }
    if (!tabs) { el.innerHTML = `<p class="mute">${busy ? esc(tr('Reading the team sheet…')) : ''}</p>${foot}`; return; }
    el.innerHTML = `${head}<div id="tList">${A.CAL().length ? listHtml() : `<p class="mute">${esc(tr('Loading the FIS calendar…'))}</p>`}</div>${foot}`;
  }

  function make(mode) {
    const t = tabs && tabs.find(x => x.gid === open), c = t && T[t.gid];
    if (!t || !c || !c.h || !W.combineApp) return;
    const { dates, sel } = chosen(t, c);
    const data = entryFrom(t.n, c.h, c.people, sel, { y0: y0(), phones: phones(), dates });
    const src = { name: `Team sheet: ${t.name}`, kind: 'sheet', sheetTab: t.gid, sheetId: S.id, sheetName: t.name, sheetPick: pick[t.gid] ? [...pick[t.gid]] : [], data };
    const nA = data.rows.length, parts = [nA === 1 ? tr('1 athlete') : tr('{0} athletes', nA)];
    if (data.respName) parts.push(tr('main coach {0}', data.respName.toUpperCase()));
    if (sel.length) parts.push(sel.length === 1 ? tr('1 race from the FIS calendar') : tr('{0} races from the FIS calendar', sel.length));
    const said = parts.join(', ');
    W.combineApp.put(src, mode, tr('From the team sheet: {0}. {1}. Check who goes, add the phone and sign.', t.name, said.charAt(0).toUpperCase() + said.slice(1)));
    note = '';
    A.show('combine', true);
  }

  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab) { open = b.dataset.tab; note = ''; restorePick(open); render(); W.scrollTo(0, 0); loadTab(open); return; }
    if (b.id === 'tBack') { open = ''; render(); return; }
    if (b.id === 'tConnect') {
      const f = D.getElementById('tLink'), id = idOf(f ? f.value : '');
      draft = f ? f.value : '';
      if (!id) { note = 'That isn’t a Google Sheets link. It looks like https://docs.google.com/spreadsheets/d/…'; render(); return; } /* kept in English, shown with tr() */
      S = { id, title: '' }; saveS(); draft = ''; note = ''; tabs = null; loadTabs(true); return;
    }
    if (b.id === 'tReload') { loadTabs(true); return; }
    if (b.id === 'tInvite') { invite(); return; }
    if (b.id === 'tReread') { if (open) loadTab(open, true); return; }
    if (b.id === 'tForget') {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = tr('Forget this sheet?'); return; }
      S = { id: '', title: '' }; saveS(); tabs = null; tabsErr = null; open = ''; q = ''; for (const k in T) delete T[k]; render(); return;
    }
    if (b.id === 'tPast') { past = !past; const L = D.getElementById('tList'); if (L) L.innerHTML = listHtml(); return; }
    if (b.id === 'tMake') { make('replace'); return; }
    if (b.id === 'tAdd') { make('add'); }
  });
  el.addEventListener('change', e => {
    const t = e.target; if (!t.dataset.trace || !open) return;
    (pick[open] || (pick[open] = new Map())).set(t.dataset.trace, t.checked);
    const y = W.scrollY; render(); W.scrollTo(0, y);
  });
  el.addEventListener('input', e => { if (e.target.id === 'tLink') { draft = e.target.value; return; } /* a link typed or pasted stays when the screen is drawn again (e.g. when the FIS calendar arrives) */
    if (e.target.id !== 'tQ') return; q = e.target.value; const L = D.getElementById('tList'); if (L) L.innerHTML = listHtml(); });
  el.addEventListener('keydown', e => { if (e.target.id === 'tLink' && e.key === 'Enter') { e.preventDefault(); const b = D.getElementById('tConnect'); if (b) b.click(); } });

  const css = D.createElement('style');
  css.textContent = `.tl{display:grid;gap:6px}
.trow{display:flex;align-items:center;gap:14px;width:100%;min-height:64px;margin:0;padding:11px 16px;border:0;border-radius:16px;background:var(--soft);color:var(--ink);font:inherit;letter-spacing:inherit;text-align:left;cursor:pointer;transition:background .2s,transform .2s}
.trow:hover{background:var(--fill2,var(--soft))}
.trow:active{transform:scale(.985)}
.trow .td{flex:none;width:96px;font-weight:600;font-variant-numeric:tabular-nums;font-size:15px;color:var(--accent,var(--ink))}
.trow .tm{flex:1;min-width:0}.trow .tm strong{display:block;font-weight:600;font-size:17px;letter-spacing:-.016em}
.trow .tm small{display:block;margin-top:2px;color:var(--mute);font-size:14px;line-height:1.38}
.trow .arrow{flex:none;color:var(--mute)}
.tmon{margin:24px 4px 8px;color:var(--mute);font-size:13px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
.thead{border-top:0!important;padding-top:0!important;margin-top:14px!important}
.tinfo{display:flex;flex-wrap:wrap;gap:8px 18px;margin-top:12px;font-size:15px}
.tchoices{grid-template-columns:1fr}
@media(max-width:420px){.trow{gap:10px;padding:10px 12px}.trow .td{width:78px;font-size:14px}}`;
  D.head.appendChild(css);

  /* ----------------------------- the share link: Team races (team/) with this sheet in it, for the team chat ----------------------------- */
  const inviteUrl = () => new URL('team/?join=' + encodeURIComponent(S.id), D.baseURI).href; /* the site's root, also from team/ */
  async function invite() {
    const url = inviteUrl(), out = D.getElementById('tInviteOut');
    const say = (t, show) => {
      if (!out) return; out.hidden = false;
      out.innerHTML = `<div class="msg" role="status" style="margin-top:10px">${esc(t)}</div>` + (show ? `<input type="url" readonly value="${esc(url)}" aria-label="${esc(tr('Share link'))}" style="margin-top:8px">` : '');
      const i = show && out.querySelector('input'); if (i) { i.focus(); i.select(); }
    };
    if (navigator.share) { /* the phone's share sheet: WhatsApp, Messages, … */
      try { await navigator.share({ title: tr('Team races'), text: tr('Team races: open this link and the team sheet is already connected.'), url }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); say(tr('Link copied. Paste it in your team chat.')); }
    catch (e) { say(tr('Copy this link and send it to your team:'), true); }
  }

  /* ------------------------------------- the sheet changes all the time: keep reading it, and keep a started entry in step ------------------------------------- */
  const entries = () => (W.combineApp && W.combineApp.sheetFiles ? W.combineApp.sheetFiles() : []).filter(f => Array.isArray(f.sheetPick) && (!f.sheetId || f.sheetId === S.id));
  /* after the app restarts, a race shows the races ticked as in the entry made from it */
  function restorePick(gid) { if (pick[gid]) return; const f = entries().find(x => x.sheetTab === gid); if (f && f.sheetPick.length) pick[gid] = new Map(f.sheetPick); }
  /* someone typing or signing isn't disturbed: the change waits a moment */
  const busyNow = () => { const a = D.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !/^(checkbox|radio|button)$/.test(a.type)) || !!(W.combineApp && W.combineApp.signing && W.combineApp.signing()); };
  const syncWait = {};
  /* The tab of an entry already started was read again: when the athletes, coaches, races or notes changed, the entry
     changes with them (with the races ticked when it was made) and says what changed. Your own changes stay. */
  function syncEntry(gid) {
    const f = entries().find(x => x.sheetTab === gid), c = T[gid];
    if (!f || !c || !c.h || !c.people || !A.FIS().length || !A.CAL().length) return;
    if (busyNow()) { clearTimeout(syncWait[gid]); syncWait[gid] = setTimeout(() => syncEntry(gid), 15000); return; }
    const tab = tabs && tabs.find(x => x.gid === gid), name = tab ? tab.name : f.sheetName, n = tab ? tab.n : parseName(name || '', y0());
    if (!n) return;
    const { dates, sel } = chosen({ gid, name, n }, c, new Map(f.sheetPick));
    const data = entryFrom(n, c.h, c.people, sel, { y0: y0(), phones: phones(), dates });
    /* phones are left out: the ones you typed are kept by the entry anyway */
    const key = d => JSON.stringify([(d.rows || []).map(r => [r.fis, r.name, r.yb, r.g, r.disc, r.coach, r.note]), d.respName, (d.officials || []).map(o => [o.name, o.role]), d.competition, d.dates, d.categories]);
    if (key(data) === key(f.data)) return;
    const who = r => r.fis ? 'f' + r.fis : 'n' + nameKey(r.name), was = new Set(f.data.rows.map(who)), now = new Set(data.rows.map(who));
    const list = L => L.slice(0, 6).map(r => r.name.toUpperCase()).join(', ') + (L.length > 6 ? ` +${L.length - 6}` : '');
    const added = data.rows.filter(r => !was.has(who(r))), gone = f.data.rows.filter(r => !now.has(who(r)));
    const msg = [tr('Updated from the team sheet at {0}.', new Date(c.at).toTimeString().slice(0, 5))];
    if (added.length) msg.push(tr('Added: {0}.', list(added)));
    if (gone.length) msg.push(tr('Removed: {0}.', list(gone)));
    if (!added.length && !gone.length) msg.push(tr('Coaches, races or notes changed.'));
    msg.push(tr('Check who goes before you sign or send it.'));
    W.combineApp.update({ ...f, name: `Team sheet: ${name}`, sheetName: name, data }, msg.join(' '));
  }
  const syncAll = () => { for (const f of entries()) syncEntry(f.sheetTab); };
  /* every 5 minutes while you look at the team races or at an entry made from them (an iPhone pauses a closed app;
     coming back to it reads the sheet at once, below) */
  const EVERY = 5 * 60e3;
  function refresh(age) {
    if (!S.id || D.visibilityState === 'hidden' || !A.screen) return;
    const scr = A.screen(), now = Date.now();
    if ((scr !== 'team' && scr !== 'combine') || busyNow()) return;
    if (scr === 'team' && !open && (!tabs || now - tabsAt >= age)) loadTabs(true, true);
    const gids = new Set(scr === 'combine' ? entries().map(f => f.sheetTab) : open ? [open] : []);
    for (const g of gids) { const c = T[g]; if (!c || !c.at || now - c.at >= age) loadTab(g, true, true); }
  }
  setInterval(() => refresh(EVERY), 60e3);

  /* the screen shows, or the app comes back: read the sheet again if it was read more than a minute ago */
  const shown = () => { render(); if (S.id) { loadTabs(false, true); if (open) loadTab(open, false, true); } };
  D.addEventListener('entryscreen', e => { if (e.detail === 'team') shown(); else if (e.detail === 'combine') refresh(60e3); });
  /* another language: drawn again (a hidden screen is drawn again when it shows) */
  W.addEventListener('applang', () => { if (A.screen && A.screen() === 'team') render(); });
  /* the FIS calendar and list load after this script */
  const wait = setInterval(() => { if (A.CAL().length && A.FIS().length) { clearInterval(wait); render(); syncAll(); refresh(60e3); } }, 300);
  setTimeout(() => clearInterval(wait), 30000);
  const band = D.getElementById('teamBand');
  if (band && !band.hidden) shown(); else render(); /* opened straight on #team-races */
  D.addEventListener('visibilitychange', () => { if (D.visibilityState !== 'visible') return; if (band && !band.hidden) shown(); else refresh(60e3); });
})(typeof window !== 'undefined' ? window : globalThis);
