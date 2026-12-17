/* Reads an entry that was written in Google Docs (copied and pasted, or downloaded as Word .docx),
   in Google Sheets, an email or a message: athletes (found in the FIS list), coaches, the race
   (found in the FIS calendar), dates, category and ski association.
   It gives the same shape as readEntryPdf in fill.js, so Combine entries can merge it with PDFs.
   Nothing leaves this browser. */
(function (root) {
  const DCOLS = ['DH', 'SG', 'GS', 'SL', 'AC', 'PAR'];
  const CATS = ['FIS', 'NJR', 'ENL', 'CIT', 'COC', 'UNI', 'CHI', 'MAS'];
  const ON = '☒☑✓✔✗✘■⊠⊗◉';            /* a ticked box */
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase();
  const nk = s => norm(s).replace(/[^a-z0-9]+/g, ' ').trim();          /* "Wiśniewski-Kos" -> "wisniewski kos" */
  const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L'); /* accents off, case kept */
  const pad4 = s => String(s).padStart(4, '0');
  const catBox = c => { c = String(c || '').toUpperCase().trim(); if (CATS.includes(c)) return c; if (['EC', 'NAC', 'SAC', 'ANC', 'FEC', 'AUC'].includes(c)) return 'COC'; if (c === 'NJC') return 'NJR'; if (c === 'NC') return 'FIS'; if (c === 'CHL') return 'CHI'; return ''; };
  const short = d => { const [y, m, dd] = d.split('-'); return `${dd}.${m}.${y.slice(2)}`; };
  function joinDates(ds) { /* 14.01.27 + 15.01.27 -> 14/15.01.27 (as on the rest of the page) */
    ds = [...ds].sort(); if (!ds.length) return '';
    const p = ds.map(d => d.split('-')), yy = p.map(x => x[0].slice(2));
    if (new Set(yy).size > 1) return ds.map(short).join('/');
    if (new Set(p.map(x => x[1])).size === 1) return p.map(x => x[2]).join('/') + '.' + p[0][1] + '.' + yy[0];
    return p.map(x => x[2] + '.' + x[1]).join('/') + '.' + yy[0];
  }

  /* ---------- 1. from what was pasted or chosen to "blocks": lines, and tables of cells ---------- */
  /* a table cell is {text, span}: span is how many columns it covers */
  function blocksFromText(text) {
    const out = []; let tab = null;
    for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
      if (raw.includes('\t')) { /* Google Sheets and some tables paste as tab-separated rows */
        if (!tab) { tab = { t: 'table', rows: [] }; out.push(tab); }
        tab.rows.push(raw.split('\t').map(s => ({ text: s.trim(), span: 1 }))); continue;
      }
      tab = null; const t = raw.trim(); if (t) out.push({ t: 'p', text: t });
    }
    return out;
  }

  const BLOCK = /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|UL|OL|DL|DT|DD|TR|TABLE|TBODY|THEAD|TFOOT|CAPTION|FIGURE)$/;
  function htmlText(n) { /* the text of an element, with line breaks where the lines break */
    let s = '';
    const walk = x => {
      if (x.nodeType === 3) { s += x.nodeValue.replace(/\s+/g, ' '); return; }
      if (x.nodeType !== 1) return;
      const t = x.tagName;
      if (/^(STYLE|SCRIPT|TITLE|META|HEAD|TEMPLATE)$/.test(t)) return;
      if (t === 'BR') { s += '\n'; return; }
      if (t === 'INPUT' && /checkbox|radio/i.test(x.type)) { s += (x.checked || x.hasAttribute('checked') ? '☒' : '☐') + ' '; return; }
      if (t === 'IMG') { const a = x.getAttribute('alt') || ''; if (/check|tick|x/i.test(a)) s += '☒ '; return; }
      const ck = x.getAttribute('aria-checked'); /* Google Docs checklists */
      if (ck != null) s += (ck === 'true' ? '☒' : '☐') + ' ';
      const blk = BLOCK.test(t) || t === 'TD' || t === 'TH';
      if (blk && s && !s.endsWith('\n')) s += '\n';
      for (const c of x.childNodes) walk(c);
      if (blk && !s.endsWith('\n')) s += '\n';
    };
    walk(n);
    return s.replace(/\u00a0/g, ' ').split('\n').map(l => l.trim()).filter(Boolean).join('\n');
  }
  function blocksFromHtml(html) {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html'), out = [];
    let buf = '';
    const flush = () => { buf.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).forEach(text => out.push({ t: 'p', text })); buf = ''; };
    const visit = n => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { buf += c.nodeValue; continue; }
        if (c.nodeType !== 1) continue;
        const t = c.tagName;
        if (/^(STYLE|SCRIPT|TITLE|META|HEAD|TEMPLATE)$/.test(t)) continue;
        if (t === 'BR') { buf += '\n'; continue; }
        if (t === 'TABLE') {
          flush();
          const rows = [];
          for (const tr of c.rows) rows.push([...tr.cells].map(td => ({ text: htmlText(td), span: Math.max(1, Math.min(20, +td.colSpan || 1)) })));
          out.push({ t: 'table', rows }); continue;
        }
        if (c.querySelector('table')) { flush(); visit(c); flush(); continue; }
        if (BLOCK.test(t)) { flush(); buf = htmlText(c); flush(); continue; }
        buf += htmlText(c).replace(/\n/g, ' ') + ' ';
      }
    };
    visit(doc.body || doc.documentElement);
    flush();
    return out;
  }

  /* a Word file is a zip: find word/document.xml and unpack it (the browser does the inflating) */
  async function unzipEntry(buf, name) {
    const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), dec = new TextDecoder();
    let e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) return null;
    let p = dv.getUint32(e + 16, true);
    for (let k = 0, n = dv.getUint16(e + 10, true); k < n && p + 46 <= u8.length; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true),
        xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      if (dec.decode(u8.subarray(p + 46, p + 46 + nlen)) === name) {
        const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), data = u8.subarray(start, start + csize);
        if (method === 0) return dec.decode(data);
        if (method !== 8) throw new Error('this Word file is packed in a way that can’t be read');
        if (typeof DecompressionStream === 'undefined') throw new Error('this browser can’t open Word files: copy and paste the text instead');
        const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
        return dec.decode(out);
      }
      p += 46 + nlen + xlen + clen;
    }
    return null;
  }
  async function blocksFromDocx(buf) {
    const xml = await unzipEntry(buf, 'word/document.xml');
    if (!xml) throw new Error('not a Word (.docx) file');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const kids = (x, name) => [...x.children].filter(c => c.localName === name);
    const val = x => x.getAttribute('w:val') ?? x.getAttribute('w14:val') ?? x.getAttribute('val');
    const textOf = node => {
      let s = '';
      const walk = x => {
        const ln = x.localName;
        if (ln === 't') { s += x.textContent; return; }
        if (ln === 'tab') { s += ' '; return; }
        if (ln === 'br' || ln === 'cr') { s += '\n'; return; }
        if (ln === 'noBreakHyphen') { s += '-'; return; }
        if (ln === 'sym') { const c = String(x.getAttribute('w:char') || '').toUpperCase(); s += /^(F0FE|F078|F0FD|F0FC|F0D6|F0FB|F0FF|F054)$/.test(c) ? '☒' : /^(F0A8|F06F|F071|F072|F0A1|F0A3)$/.test(c) ? '☐' : ''; return; }
        if (ln === 'fldChar') { /* old Word form check boxes */
          const cb = x.getElementsByTagName('w:checkBox')[0];
          if (cb) { const ch = kids(cb, 'checked')[0], df = kids(cb, 'default')[0]; const on = ch ? !/^(0|false)$/i.test(val(ch) || '1') : df ? /^(1|true)$/i.test(val(df) || '') : false; s += (on ? '☒' : '☐') + ' '; }
          return;
        }
        if (/^(pPr|rPr|sdtPr|instrText|delText|tblPr|trPr|tcPr|sectPr|footnoteReference|commentReference|fldData)$/.test(ln)) return;
        if (ln === 'p' && s && !s.endsWith('\n')) s += '\n';
        for (const c of x.children) walk(c);
        if (ln === 'p' && !s.endsWith('\n')) s += '\n';
      };
      walk(node);
      return s.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
    };
    const out = [];
    const visit = n => {
      for (const c of n.children) {
        const ln = c.localName;
        if (ln === 'p') textOf(c).split('\n').filter(Boolean).forEach(text => out.push({ t: 'p', text }));
        else if (ln === 'tbl') {
          const rows = [];
          for (const tr of kids(c, 'tr')) {
            const cells = [];
            for (const tc of kids(tr, 'tc')) {
              const pr = kids(tc, 'tcPr')[0], gs = pr && kids(pr, 'gridSpan')[0];
              cells.push({ text: textOf(tc), span: Math.max(1, Math.min(20, +(gs && val(gs)) || 1)) });
            }
            rows.push(cells);
          }
          out.push({ t: 'table', rows });
        } else if (ln === 'sdt') { const sc = kids(c, 'sdtContent')[0]; if (sc) visit(sc); }
        else if (ln === 'customXml' || ln === 'smartTag' || ln === 'ins') visit(c);
      }
    };
    const body = doc.getElementsByTagName('w:body')[0] || doc.documentElement;
    visit(body);
    return out;
  }

  /* ---------- 2. from blocks to an entry ---------- */
  const LABEL = {
    comp: /^(competition|zawody|nazwa zawodow|wettkampf|veranstaltung|competizione|competicion|course)\b|^(race|event|miejsce|place|venue|wyscig|impreza)\s*:/,
    dates: /^(date of race|dates? of (the )?races?|data zawodow|termin( zawodow)?|datum|dates)\b|^(date|data|daty)\s*:/,
    resp: /^(responsible( for( the)? entry)?|odpowiedzialn\w*|osoba odpowiedzialna|zglaszajac\w*|osoba zglaszajaca|zglasza|verantwortlich\w*|responsabile)\b/,
    nsa: /^(national ski association|ski association|national association|nsa|zwiazek( narciarski)?|federation|federacja|verband|federazione)\b/,
    cat: /^(category|categories|kategoria|kategorie|categoria|kat\.?)\b/,
    gender: /^(gender|plec|sex|geschlecht|sesso)\b/,
  };
  const isLabel = s => { const n = nk(s); return Object.keys(LABEL).some(k => LABEL[k].test(n)); };
  /* "Competition (Name/Place): Rogla" -> "Rogla" */
  const afterLabel = (s, re) => {
    const lines = String(s).split('\n'), first = lines[0];
    const m = nk(first).match(re); if (!m) return null;
    /* cut the label off the original text: as many words as the label had */
    const words = m[0].trim().split(/\s+/).filter(Boolean).length;
    let rest = plain(first).replace(/^\W*/, ''), orig = first.replace(/^\W*/, '');
    for (let i = 0; i < words; i++) { const w = rest.match(/^[A-Za-z0-9]+\W*/); if (!w) break; rest = rest.slice(w[0].length); orig = orig.slice(w[0].length); }
    /* and the words that only explain the box: "(Name/Place)", "/ Name / Telephone", "imię i nazwisko" */
    orig = orig.replace(/^\s*\([^)]*\)/, '')
      .replace(/^(?:(?:[\s\/|,:;\-–—]|\band\b|\bi\b|\bund\b)*(?:names?|place|telephone|phone|tel|mobile|e-?mail|imi[eę]|imiona|nazwisk[oa]|nazwa|miejsce|telefon|surname|first ?name)\b\.?)+/i, '')
      .replace(/^[\s:;\-–—=.\/|]+/, '').trim();
    return [orig, ...lines.slice(1)].filter(Boolean).join('\n').trim();
  };

  const ROLE = [ /* [role on the form, words that say it] */
    ['captain', /\b(team captains?|team leaders?|captains?|kierownik\w*( ekipy| grupy| reprezentacji)?|mannschaftsfuhrer\w*|capitano|caposquadra)\b/],
    ['doctor', /\b(doctors?|lekarz\w*|arzt|arztin|medico|team doctor)\b/],
    ['physio', /\b(physio\w*|fizjo\w*|masseur\w*|masazysta|masazystka)\b/],
    ['technician', /\b(ski technicians?|technicians?|technik\w*|skitechniker)\b/],
    ['service', /\b(service( personnel| men| man)?|serwis\w*|servicem[ae]n|skiservice)\b/],
    ['trainer', /\b(head coach(es)?|main coach(es)?|coach(es)?|trainers?|trener\w*|allenator[ei]|entrenador\w*)\b/],
  ];
  const roleOf = s => { const n = nk(s); for (const [r, re] of ROLE) if (re.test(n)) return r; return null; };

  const PHONE = /(?:\+|\b00)\d[\d\s\-()./]{6,}\d|\b\d{3}[\s\-]\d{3}[\s\-]\d{3,4}\b|\b\d{2,3}[\s\-]\d{2,4}[\s\-]\d{2,4}[\s\-]\d{2,4}\b/;
  const phoneIn = s => { const m = String(s).match(PHONE); return m && m[0].replace(/\D/g, '').length >= 8 ? m[0].trim() : ''; };
  const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
  /* a person's name out of a line: no phone, no e-mail, no role words, no numbers */
  const personName = s => {
    let t = String(s).replace(EMAIL, ' ').replace(PHONE, ' ');
    t = t.replace(/\([^)]*\)/g, ' ').replace(/\b(tel|phone|telefon|mobile|kom|e-?mail|mail)\b\.?:?/gi, ' ');
    t = t.split(/[:\-–—]\s+|\s+[–—-]\s+/).map(x => x.trim()).filter(Boolean).filter(x => !roleOf(x) && !isLabel(x)).join(' ');
    t = t.replace(/[^A-Za-zÀ-žĀ-ſ'’.\- ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const ws = t.split(' ').filter(w => /[A-Za-zÀ-ž]{2,}/.test(w) && !/^(i|and|und|e|oraz|or|the|nr|no|tel)$/i.test(w));
    return ws.slice(0, 5).join(' ');
  };

  /* disciplines written in a line or a cell */
  function discIn(s) {
    let n = ' ' + nk(s) + ' '; const out = new Set();
    const take = (re, c) => { if (re.test(n)) { out.add(c); n = n.replace(re, ' '); } };
    take(/ (giant slalom|slalom gigant\w*|riesenslalom|slalom gigante|gigant\w*|giant|gs|rs|gsl) /g, 'GS');
    take(/ (super ?g|supergigant\w*|super gigant\w*|sg) /g, 'SG');
    take(/ (downhill|zjazd\w*|abfahrt|discesa( libera)?|dh) /g, 'DH');
    take(/ (alpine combined|combined|kombinacj\w*|superkombinacj\w*|kombination|combinata|ac|sc|ak) /g, 'AC');
    take(/ (parallel\w*|rownolegl\w*|par|pgs|psl) /g, 'PAR');
    take(/ (slalom\w*|torlauf|speciale|sl) /g, 'SL');
    return DCOLS.filter(c => out.has(c));
  }
  /* a section line like "Men", "Kobiety", "Dziewczęta:" */
  const genderLine = s => { const n = nk(s).replace(/\b(athletes?|zawodni\w*|competitors?|team|druzyna)\b/g, '').trim();
    if (/^(men|man|male|boys?|herren|uomini|maschile|mezczyzni|panowie|chlopcy|juniorzy|m)$/.test(n)) return 'M';
    if (/^(women|woman|ladies|female|girls?|damen|donne|femminile|kobiety|panie|dziewczeta|dziewczyny|juniorki|k|w|f)$/.test(n)) return 'F';
    return null; };

  const thisYear = new Date().getFullYear();
  const birthYears = s => [...String(s).matchAll(/(?<![\d.\/\-])(19[4-9]\d|20[0-4]\d)(?![\d.\/\-])/g)].map(m => +m[1]).filter(y => y <= thisYear - 4);
  const fisCodes = s => [...String(s).matchAll(/(?<![\d+.\/\-])\d{5,8}(?![\d.\/\-])/g)].map(m => m[0]);

  /* the FIS list by code and by name (kept between calls) */
  function index(FIS, ctx) {
    if (ctx.idx && ctx.idx.n === FIS.length) return ctx.idx;
    const byCode = new Map(), byName = new Map();
    for (const a of FIS) { byCode.set(String(a[0]), a); const k = nk(a[1]) + '|' + nk(a[2]); const l = byName.get(k); if (l) l.push(a); else byName.set(k, [a]); }
    return (ctx.idx = { n: FIS.length, byCode, byName });
  }
  /* find an athlete of the FIS list in a line: "Kowalski Jan", "Jan KOWALSKI", "kowalski jan 2010" */
  function nameHits(line, idx) {
    const toks = nk(line).split(' ').filter(Boolean), hits = new Map();
    for (let s = 0; s < toks.length; s++)
      for (let ln = 1; ln <= 3; ln++) for (let fn = 1; fn <= 2; fn++) {
        if (s + ln + fn > toks.length) continue;
        const A = toks.slice(s, s + ln).join(' '), B = toks.slice(s + ln, s + ln + fn).join(' ');
        for (const k of [A + '|' + B, B + '|' + A]) for (const a of idx.byName.get(k) || []) hits.set(a[0], { a, at: s, len: ln + fn });
      }
    return [...hits.values()];
  }
  const pickOne = (list, yb, g) => {
    let c = list; if (yb) { const y = c.filter(h => String(h.a[4]) === String(yb)); if (y.length) c = y; }
    if (g && c.length > 1) { const x = c.filter(h => h.a[3] === g); if (x.length) c = x; }
    if (c.length > 1) { const best = Math.max(...c.map(h => h.len)); c = c.filter(h => h.len === best); }
    return c.length === 1 ? c[0].a : null;
  };

  /* dates written in the text, as YYYY-MM-DD in this season */
  const MONTHS = [/^(jan|stycz|janv|genn|janu)/, /^(feb|lut|fevr|febb|febr)/, /^(mar|marz|mars|marzo)/, /^(apr|kwie|avr|apri)/, /^(may|maj|mai|magg)/, /^(jun|czerw|juin|giug)/, /^(jul|lip|juil|lugl)/, /^(aug|sierp|aout|agos)/, /^(sep|wrze|sett)/, /^(oct|okt|pazdz|ott)/, /^(nov|listop|nove)/, /^(dec|grud|dez|dice)/];
  function datesIn(text, today) {
    const t0 = today ? new Date(today + 'T12:00:00') : new Date(), y0 = t0.getMonth() >= 6 ? t0.getFullYear() : t0.getFullYear() - 1;
    const iso = (d, m, y) => { if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null; y = y ? (+y < 100 ? 2000 + +y : +y) : (m >= 7 ? y0 : y0 + 1); return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
    const out = new Set(), s = plain(text);
    for (const m of s.matchAll(/(?<![\d.])(\d{1,2})\.(\d{1,2})\.?\s*[-–\/]\s*(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?(?![\d])/g)) { [iso(+m[1], +m[2], m[5]), iso(+m[3], +m[4], m[5])].forEach(x => x && out.add(x)); }
    for (const m of s.matchAll(/(?<![\d.])(\d{1,2})(?:\.)?\s*[-–\/+&]\s*(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?(?![\d])/g)) { [iso(+m[1], +m[3], m[4]), iso(+m[2], +m[3], m[4])].forEach(x => x && out.add(x)); }
    for (const m of s.matchAll(/(?<![\d.:\/\-])(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?(?![\d:])/g)) { const x = iso(+m[1], +m[2], m[3]); if (x) out.add(x); }
    for (const m of s.matchAll(/(?<![\d])(\d{4})-(\d{2})-(\d{2})(?![\d])/g)) out.add(`${m[1]}-${m[2]}-${m[3]}`);
    for (const m of s.matchAll(/(?<![\d])(\d{1,2})(?:\s*[-–\/&]\s*(\d{1,2}))?\.?\s+([A-Za-z]{3,})\w*\.?(?:\s+(\d{4}))?/g)) {
      const mi = MONTHS.findIndex(re => re.test(m[3].toLowerCase())); if (mi < 0) continue;
      [m[1], m[2]].filter(Boolean).forEach(d => { const x = iso(+d, mi + 1, m[4]); if (x) out.add(x); });
    }
    return [...out].sort();
  }

  /* boxes next to words: "FIS ☒ NJR ☐" or "☒ FIS ☐ NJR" (whichever way the form is written) */
  const TICK = `(?:[${ON}]|\\[\\s*[xX✓✔]\\s*\\]|\\(\\s*[xX]\\s*\\))`, BOX = `(?:[${ON}☐□]|\\[\\s*[xX✓✔ ]?\\s*\\]|\\(\\s*[xX ]?\\s*\\))`;
  function tickedIn(src, words, alias) {
    const w = c => (alias && alias[c]) || c;
    const after = words.filter(c => new RegExp(`\\b(${w(c)})\\s*[:\\-]?\\s*${BOX}`, 'i').test(src)).length;
    const before = words.filter(c => new RegExp(`${BOX}\\s*(${w(c)})\\b`, 'i').test(src)).length;
    return words.filter(c => after >= before
      ? new RegExp(`\\b(${w(c)})\\s*[:\\-]?\\s*(?:${TICK}|\\bX\\b(?!\\w))`, 'i').test(src)
      : new RegExp(`(?:${TICK}|\\bX\\b)\\s*(${w(c)})\\b`, 'i').test(src));
  }

  function readEntryBlocks(blocks, ctx) {
    ctx = ctx || {};
    const FIS = ctx.FIS || [], CAL = (ctx.CAL || []).filter(r => !r.x), idx = index(FIS, ctx);
    const res = { kind: 'doc', formFound: true, competition: '', dates: '', respName: '', respPhone: '', nsa: '', categories: [], women: false, men: false, rows: [], officials: [], placeDate: '', notes: [] };
    const all = blocks.map(b => b.t === 'p' ? b.text : b.rows.map(r => r.map(c => c.text).join(' \t ')).join('\n')).join('\n');

    /* --- labels: Competition / Date of race / Responsible / Ski association / Category --- */
    const found = {}, used = new Set();
    const take = (k, v, how) => { if (v && !found[k]) { found[k] = v; if (how) used.add(how); } };
    blocks.forEach((b, bi) => {
      if (b.t === 'p') {
        for (const k in LABEL) {
          const v = afterLabel(b.text, LABEL[k]); if (v == null) continue;
          if (v) take(k, v, 'p' + bi);
          else { const nx = blocks[bi + 1]; if (nx && nx.t === 'p' && !isLabel(nx.text)) { take(k, nx.text, 'p' + bi); used.add('p' + (bi + 1)); } else used.add('p' + bi); }
          break;
        }
        return;
      }
      b.rows.forEach((row, ri) => row.forEach((cell, ci) => {
        for (const k in LABEL) {
          const v = afterLabel(cell.text, LABEL[k]); if (v == null) continue;
          let val = v;
          if (!val) { const right = row[ci + 1], below = b.rows[ri + 1] && b.rows[ri + 1][ci];
            if (right && right.text && !isLabel(right.text)) val = right.text; else if (below && below.text && !isLabel(below.text)) val = below.text; }
          if (k === 'cat' && !val) val = cell.text;
          take(k, val, 't' + bi + ':' + ri);
          break;
        }
      }));
    });

    /* --- the race: codex numbers, or a place of the FIS calendar and the dates --- */
    let races = [];
    const codes = new Set();
    for (const m of plain(all).matchAll(/\b(?:codex|kodeks|cod)\b\.?\s*(?:nr\.?|no\.?|#|:)?\s*((?:\d{3,4}(?:\s*(?:[,;\/&+]|\band\b|\bi\b|\boraz\b|\bund\b)?\s*))+)/gi))
      for (const c of m[1].match(/\d{3,4}/g) || []) codes.add(pad4(c));
    if (codes.size && CAL.length) races = CAL.filter(r => codes.has(r.codex));
    const dIn = datesIn((found.dates || '') + '\n' + all, ctx.today);
    const discSaid = discIn([found.comp, found.dates, ...blocks.filter(b => b.t === 'p').slice(0, 4).map(b => b.text)].filter(Boolean).join(' '));
    const catsSaid = CATS.filter(c => new RegExp('\\b' + c + '\\b').test(plain(found.comp || '') + ' ' + plain(found.cat || '')));
    if (!races.length && CAL.length) {
      const text = plain(all), places = new Map();
      for (const r of CAL) if (!places.has(r.place)) places.set(r.place, r);
      let best = null;
      for (const p of places.keys()) {
        const P = plain(p), re = new RegExp('(^|[^A-Za-z])(' + P.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '|' + P.toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![A-Za-z])');
        if (P.length >= 3 && re.test(text) && (!best || P.length > plain(best).length)) best = p;
      }
      if (best) {
        let R = CAL.filter(r => r.place === best);
        const D = R.filter(r => dIn.includes(r.date));
        /* dates of this season written but no race on them: don't guess another event at that place */
        const t0 = new Date((ctx.today || new Date().toISOString().slice(0, 10)) + 'T12:00:00'), day = d => (new Date(d + 'T12:00:00') - t0) / 864e5;
        const seasonDates = dIn.filter(d => day(d) > -60 && day(d) < 300);
        if (D.length) R = D;
        else if (seasonDates.length) R = [];
        else { const first = R.slice().sort((a, b) => a.date.localeCompare(b.date))[0]; R = R.filter(r => Math.abs(new Date(r.date) - new Date(first.date)) < 4 * 864e5); }
        if (discSaid.length) { const x = R.filter(r => discSaid.includes(r.disc)); if (x.length) R = x; }
        if (catsSaid.length) { const x = R.filter(r => catsSaid.includes(catBox(r.cat))); if (x.length) R = x; }
        races = R;
      }
    }

    /* --- athletes from tables with a header row (FIS code, Surname, YB, DH … PAR, Arrival, Departure) --- */
    const rows = [], officials = [];
    const H = {
      fis: s => /\bfis\b/.test(s) && /\b(code|kod|nr|no|number|id)\b/.test(s) || /^(fis|fis ?#|fis code|kod fis|nr fis|fis nr|fis no|codice fis)$/.test(s),
      last: s => /^(surname|last ?name|family name|nazwisko|cognome|nachname|apellido)$/.test(s),
      first: s => /^(first ?name|given name|name first|imie|imiona|nome|vorname|nombre)$/.test(s),
      name: s => /(surname|nazwisk|athlete|competitor|zawodni|name|imie|cognome|nachname|vorname)/.test(s),
      yb: s => /^(yb|yob|y\.?o\.?b\.?|year( of birth)?|birth( year)?|born|rok( ur\w*)?|rocznik|data ur\w*|jg|jahrgang|anno|ur)\b/.test(s),
      g: s => /^(sex|gender|plec|m ?\/ ?f|m ?\/ ?w|k ?\/ ?m|m ?\/ ?k|geschlecht|sesso)$/.test(s),
      arr: s => /(arriv|przyjazd|anreise|arrivo|llegada)/.test(s),
      dep: s => /(depart|wyjazd|abreise|partenza|salida)/.test(s),
      role: s => /^(function|funkcja|role|rola|funktion|funzione)$/.test(s),
    };
    const consumed = new Set();
    blocks.forEach((b, bi) => {
      if (b.t !== 'table') return;
      for (let ri = 0; ri < b.rows.length; ri++) {
        const hdr = b.rows[ri].map(c => nk(c.text.split('\n')[0]));
        const cols = []; let pos = 0;
        b.rows[ri].forEach((c, i) => {
          const s = hdr[i], up = c.text.trim().toUpperCase();
          const k = DCOLS.includes(up) ? 'd:' + up : H.fis(s) ? 'fis' : H.last(s) ? 'last' : H.first(s) ? 'first' : H.yb(s) ? 'yb' : H.g(s) ? 'g' : H.arr(s) ? 'arr' : H.dep(s) ? 'dep' : H.role(s) ? 'role' : H.name(s) ? 'name' : null;
          cols.push({ from: pos, to: pos + c.span, k }); pos += c.span;
        });
        const has = k => cols.some(c => c.k === k), nd = cols.filter(c => c.k && c.k.startsWith('d:')).length;
        const isAth = (has('name') || has('last') || has('fis')) && (has('fis') || has('yb') || nd >= 2) && !has('role');
        const isOff = has('role') && (has('name') || has('last'));
        if (!isAth && !isOff) continue;
        consumed.add(bi + ':' + ri);
        let gap = false, sect = null, rj = ri + 1;
        for (; rj < b.rows.length; rj++) {
          const cells = b.rows[rj], vals = {}; let p2 = 0;
          for (const c of cells) {
            const col = cols.find(x => p2 >= x.from && p2 < x.to) || null; p2 += c.span;
            if (!col || !col.k) continue; vals[col.k] = vals[col.k] ? vals[col.k] + ' ' + c.text : c.text;
          }
          const rowText = cells.map(c => c.text).join(' ');
          if (isAth && cells.filter(c => c.text).length === 1 && !fisCodes(rowText).length) { const g = genderLine(rowText.replace(/[:.]+$/, '')); if (g) { sect = g; consumed.add(bi + ':' + rj); continue; }
            if (isLabel(rowText) || /\b(officials|team officials|staff|osoby towarzyszace|betreuer|accompanying)\b/.test(nk(rowText))) break; }
          if (isAth && cells.some(c => H.role(nk(c.text)) || (H.fis(nk(c.text)) && !/\d/.test(c.text)))) break; /* a new header row */
          const roleCell = isAth && !/\d{4,8}/.test(String(vals.fis || '')) ? cells.find(c => roleOf(c.text) && nk(c.text).split(' ').length <= 4) : null;
          if (roleCell) { /* a coach inside the athletes' table: "Trener | Jan Kowalski | +48 …" */
            const name = personName(cells.filter(c => c !== roleCell).map(c => c.text).join(' '));
            if (name.split(' ').length >= 2) officials.push({ role: roleOf(roleCell.text), name, arr: String(vals.arr || '').trim(), dep: String(vals.dep || '').trim(), phone: phoneIn(rowText) });
            consumed.add(bi + ':' + rj); continue;
          }
          if (isAth) {
            const name = [vals.last, vals.first].filter(Boolean).join(' ') || vals.name || '';
            const fis = (String(vals.fis || '').match(/\d{4,8}/) || [''])[0];
            if (!name.trim() && !fis) { if (rows.length) gap = true; consumed.add(bi + ':' + rj); continue; }
            const disc = DCOLS.filter(d => String(vals['d:' + d] || '').trim() && !/^(-|–|0|no|nie|—)$/i.test(String(vals['d:' + d]).trim()));
            const g = /^(f|w|k|female|women|woman|kobieta|k\.)$/i.test(String(vals.g || '').trim()) ? 'F' : /^(m|male|men|man|mezczyzna)$/i.test(String(vals.g || '').trim()) ? 'M' : sect || (gap ? 'F' : null);
            rows.push({ fis, name: name.replace(/\s+/g, ' ').trim(), yb: (String(vals.yb || '').match(/(19|20)\d{2}/) || [''])[0], arr: String(vals.arr || '').trim(), dep: String(vals.dep || '').trim(), disc, g, table: true });
            consumed.add(bi + ':' + rj);
          } else {
            const role = roleOf(vals.role || '') || null, name = personName([vals.last, vals.first].filter(Boolean).join(' ') || vals.name || '');
            if (role && name) officials.push({ role, name, arr: String(vals.arr || '').trim(), dep: String(vals.dep || '').trim(), phone: phoneIn(rowText) });
            consumed.add(bi + ':' + rj);
          }
        }
        ri = rj - 1; /* go on from where this part ended: the officials' part may follow */
      }
    });

    /* --- everything else, line by line: coaches, then athletes --- */
    const lines = [];
    blocks.forEach((b, bi) => {
      if (b.t === 'p') { if (!used.has('p' + bi)) lines.push(b.text); return; }
      b.rows.forEach((r, ri) => { if (!consumed.has(bi + ':' + ri) && !used.has('t' + bi + ':' + ri)) {
        const t = r.map(c => c.text).filter(Boolean).join(' ');
        if (r.length >= 2 && roleOf(r[0].text) && !isLabel(r[0].text)) lines.push(r[0].text + ': ' + r.slice(1).map(c => c.text).filter(Boolean).join(' '));
        else if (t) lines.push(t);
      } });
    });
    let sect = null; const unknown = [];
    for (const raw of lines) {
      for (const line of raw.split('\n')) {
        const t = line.trim(); if (!t) continue;
        const g0 = genderLine(t.replace(/[:.]+$/, '')); if (g0) { sect = g0; continue; }
        if (isLabel(t)) continue;
        const role = roleOf(t);
        const codesHere = fisCodes(t).filter(c => idx.byCode.has(c));
        if (role && !codesHere.length) {
          /* "Trener: Jan Kowalski, Anna Nowak +48 600 000 000" */
          const body = t.replace(ROLE.find(r => r[0] === role)[1], m => ' ').replace(/^[\s:\-–—]+/, '');
          const phone = phoneIn(body);
          body.split(/\s*[,;]\s*|\s+(?:i|and|und|oraz|e)\s+/).map(personName).filter(n => n.split(' ').length >= 2).forEach((name, i) => officials.push({ role, name, arr: '', dep: '', phone: i === 0 ? phone : '' }));
          continue;
        }
        if (codesHere.length) { codesHere.forEach(c => rows.push({ fis: c, name: '', yb: '', arr: '', dep: '', disc: codesHere.length === 1 ? discIn(t) : [], g: sect })); continue; }
        const yb = birthYears(t)[0] || '';
        const hit = pickOne(nameHits(t, idx), yb, sect);
        if (hit) { rows.push({ fis: hit[0], name: '', yb: '', arr: '', dep: '', disc: discIn(t), g: sect }); continue; }
        if (yb && !phoneIn(t)) {
          const name = personName(t.replace(/\b(19|20)\d{2}\b/g, ' ').replace(/^\s*\d+[.)]\s*/, '').replace(/\b(DH|SG|GS|SL|AC|PAR|FIS|NJR|ENL|CIT|COC|UNI|CHI|MAS)\b/g, ' '));
          if (name.split(' ').length >= 2) { rows.push({ fis: '', name, yb: String(yb), arr: '', dep: '', disc: discIn(t), g: sect }); unknown.push(name); }
        }
      }
    }

    /* --- fill in from the FIS list, and drop doubles --- */
    const seen = new Set(), final = [];
    for (const r of rows) {
      let a = r.fis ? idx.byCode.get(r.fis) : null;
      if (!a && r.name) { a = pickOne(nameHits(r.name, idx), r.yb, r.g); if (a && r.table) r.fis = a[0]; }
      if (a && !r.fis) r.fis = a[0];
      if (a) { r.name = r.name || (a[1] + ' ' + a[2]); r.yb = r.yb || String(a[4]); r.g = a[3]; }
      const key = r.fis ? 'f' + r.fis : 'n' + nk(r.name) + '|' + r.yb;
      if (seen.has(key)) continue; seen.add(key);
      if (!a && r.name && !unknown.includes(r.name)) unknown.push(r.name);
      final.push(r);
    }
    /* disciplines: what the line or table said, else the races of the athlete's gender, else what the title said */
    for (const r of final) {
      if (r.disc.length) continue;
      const fromRaces = [...new Set(races.filter(x => !r.g || !x.g || x.g === r.g).map(x => x.disc))].filter(d => DCOLS.includes(d));
      r.disc = DCOLS.filter(d => (fromRaces.length ? fromRaces : discSaid).includes(d));
    }
    if (found.gender) {
      const gs = tickedIn(plain(found.gender), ['M', 'F'], { M: 'men|male|man|mezczyzni|herren', F: 'women|ladies|female|woman|kobiety|damen' });
      if (gs.length === 1) for (const r of final) if (!r.g) r.g = gs[0];
    }
    /* only the races of this entry's genders: a women's entry lists the women's codex numbers */
    if (races.length && final.length && final.every(r => r.g)) { const gs = new Set(final.map(r => r.g)), x = races.filter(r => !r.g || gs.has(r.g)); if (x.length) races = x; }
    /* men first, then women (the form keeps one empty line between them) */
    const M = final.filter(r => r.g !== 'F'), W = final.filter(r => r.g === 'F');
    res.rows = (M.length && W.length ? [...M, null, ...W] : [...M, ...W]).map(r => r && { fis: r.fis || '', name: r.name, yb: r.yb || '', arr: r.arr || '', dep: r.dep || '', disc: r.disc, g: r.g || '' });
    res.men = M.length > 0; res.women = W.length > 0;

    /* --- the rest of the form --- */
    if (races.length) {
      const R = races.slice().sort((a, b) => (a.date + a.g).localeCompare(b.date + b.g)), r0 = R[0], cs = [...new Set(R.map(r => r.codex))].join(', ');
      res.competition = `${r0.place} (${r0.nat})` + (`${r0.place} (${r0.nat}) – codex ${cs}`.length <= 62 ? ' – codex ' + cs : '');
      res.dates = joinDates([...new Set(R.map(r => r.date))]);
      res.categories = CATS.filter(c => R.some(r => catBox(r.cat) === c));
      res.races = R.map(r => ({ id: r.id, codex: r.codex, date: r.date, disc: r.disc, g: r.g, place: r.place, cat: r.cat }));
    } else {
      res.competition = (found.comp || '').split('\n').join(' ').trim();
      res.dates = (found.dates || '').split('\n')[0].trim() || (dIn.length ? joinDates(dIn) : '');
    }
    if (!res.categories.length) {
      /* ticked boxes: "FIS ☒", "☒ NJR", "[x] ENL"; or the category written after its label */
      const src = plain(found.cat || all), ticked = tickedIn(src, CATS);
      if (ticked.length) res.categories = ticked;
      else if (found.cat && !/[☐□]/.test(found.cat)) res.categories = CATS.filter(c => new RegExp('\\b' + c + '\\b', 'i').test(plain(found.cat).replace(/\bnjc\b/i, 'NJR')))
        .concat(/national junior|junior race|krajow/i.test(found.cat) ? ['NJR'] : []).filter((c, i, a) => a.indexOf(c) === i);
    }
    const resp = found.resp || '';
    res.respPhone = phoneIn(resp);
    res.respName = personName(resp.replace(/\n/g, ' '));
    res.nsa = (found.nsa || '').split('\n')[0].replace(/^[\s:\-–]+/, '').trim();
    /* one person named as responsible and also as coach: keep the phone with them */
    for (const o of officials) if (!res.respPhone && o.phone && nk(o.name) === nk(res.respName)) res.respPhone = o.phone;
    res.officials = officials.filter((o, i) => officials.findIndex(x => nk(x.name) === nk(o.name) && x.role === o.role) === i);
    if (unknown.length) res.notes.push('Not in the FIS list: ' + unknown.join(', '));
    if (!races.length) res.notes.push('Race not found in the FIS calendar');
    return res;
  }

  const api = { blocksFromText, blocksFromHtml, blocksFromDocx, readEntryBlocks, datesIn, discIn };
  root.readDoc = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
