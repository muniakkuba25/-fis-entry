/* Combine entries: reads several entries for the same place and makes one entry form from them
   (one form per 15 lines): filled FIS entry form PDFs, Word files, or text pasted from Google Docs.
   You tick who goes, pick the main coach and the ski association, and sign.
   Uses window.entryApp (index.html), readEntryPdf (fill.js) and readDoc (readdoc.js). Everything stays in this browser. */
(function () {
  const A = window.entryApp, el = document.getElementById('comb');
  if (!A || !el) return;
  const { esc, norm, uid, flash, DCOLS, CATS, catOrder, catLabel, fmtDate, today, tr, trh } = A;
  /* what the readers note about an entry (kept in English, shown in the chosen language) */
  const trNote = n => { const m = String(n).match(/^Not in the FIS list: (.+)$/); return m ? tr('Not in the FIS list: {0}', m[1]) : tr(n); };
  const badText = f => tr(f.bad) + (f.badInfo ? ': ' + tr(f.badInfo) : '');
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  let pasteOpen = false, pasteDraft = '', pasteHtml = '', pasteText = ''; /* the Google Docs box (not saved) */
  const RC = {}; /* the FIS list index for readdoc.js, kept between reads */
  const docCtx = () => Object.assign(RC, { FIS: A.FIS(), CAL: A.CAL ? A.CAL() : [], today: today() });
  const loadJs = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(tr('reload the page and try again'))); document.head.appendChild(s); });
  const loadReader = async () => { if (!window.readDoc) await loadJs('readdoc.js?v=' + (window.APPV || 1)); return window.readDoc; };
  const LS = 'fisCombine.v1', PH = 'fisPhones.v1';
  /* coaches' phones, remembered on this phone for the next entry (also used by 6 · Team races) */
  const book = () => { try { return JSON.parse(localStorage.getItem(PH) || '{}') || {}; } catch (e) { return {}; } };
  const keepPhone = (k, v) => { if (!k) return; const b = book(); v = String(v || '').trim(); if (v) b[k] = v; else delete b[k]; try { localStorage.setItem(PH, JSON.stringify(b)); } catch (e) {} };
  let topMsg = ''; /* what 6 · Team races just put here (not saved) */
  let signing = false; /* the main coach is drawing the signature right now: the team sheet waits */
  const ROLES = [['main', 'Main coach'], ['coach', 'Coach'], ['captain', 'Team captain'], ['doctor', 'Doctor'], ['physio', 'Physiotherapist'], ['technician', 'Technician'], ['service', 'Service']];
  const FORM_ROLE = { captain: 'captain', trainer: 'coach', doctor: 'doctor', physio: 'physio', technician: 'technician', service: 'service' };
  const SLOTS = { trainer: 6, captain: 1, doctor: 2, physio: 2, technician: 1, service: 8 }; /* rows on page 2 of the form */

  const css = document.createElement('style');
  css.textContent = `.filebtn{position:relative;display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:999px;background:var(--accent,var(--red));border:0;color:#fff;font:600 16px var(--font,system-ui);letter-spacing:-.014em;cursor:pointer;transition:transform .2s}
.filebtn:active{transform:scale(.97)}
.filebtn:focus-within{outline:3px solid color-mix(in srgb,var(--accent,var(--ink)) 50%,transparent);outline-offset:2px}
.filebtn input{position:absolute;inset:0;width:100%;height:100%;min-height:0;opacity:0;cursor:pointer}
.ck{display:flex;gap:12px;align-items:center;cursor:pointer;flex:1 1 220px}
.ck input{width:24px;height:24px;min-height:0;flex:none;margin:0;accent-color:var(--accent,var(--red))}
.hit.out{opacity:.55}.hit.out strong{text-decoration:line-through}
.hit select{width:auto;min-height:36px;padding:4px 32px 4px 12px;font-size:15px;background-color:var(--paper,#fff)}
.gbtn{min-height:34px;padding:0 12px;font-size:14px;border-radius:999px}
.pastebox{margin-top:12px;padding:16px;border:0;border-radius:16px;background:var(--soft)}
.pastebox textarea{min-height:150px}
.notes{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}.notes .tag{white-space:normal}`;
  document.head.appendChild(css);

  const blank = () => ({ files: [], aths: [], offs: [], nsaMode: '', nsa: '', nsaOther: '', comp: '', dates: '', place: '', sig: '', compUser: false, datesUser: false, placeUser: false, cats: [], catsUser: false, sigK: '', picks: {} });
  let C = blank();
  try { const d = JSON.parse(localStorage.getItem(LS) || 'null'); if (d && Array.isArray(d.files)) C = { ...blank(), ...d }; } catch (e) {}
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(C)); } catch (e) {} };

  /* "ROSSI MARCO" and "Marco Rossi" are the same person */
  const nameKey = s => norm(s).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  const placeOf = comp => String(comp || '').split(/\s[–-]\s|\s\(/)[0].trim();
  const files = () => C.files.filter(f => !f.bad);
  const mainCoach = () => C.offs.find(o => o.role === 'main');
  /* "Rogla (SLO) – codex 0699, 0711" + "Rogla (SLO) – codex 5669" -> "Rogla (SLO) – codex 0699, 0711, 5669" */
  function mergedComp(fs) {
    const P = fs.map(f => { const t = String(f.data.competition || '').trim(), m = t.match(/^(.*?)\s+[–-]\s+codex\s+(.+)$/i); return m ? { base: m[1].trim(), codes: m[2].split(/[\s,;]+/).filter(Boolean) } : { base: t, codes: [] }; }).filter(p => p.base);
    if (!P.length) return '';
    if (new Set(P.map(p => p.base)).size > 1) return String(fs.find(f => f.data.competition).data.competition);
    const codes = [...new Set(P.flatMap(p => p.codes))];
    return P[0].base + (codes.length ? ' – codex ' + codes.join(', ') : '');
  }
  const nsaValue = () => C.nsaMode === 'other' ? C.nsaOther.trim() : C.nsaMode === 'none' ? '' : C.nsa;

  /* ---------- from the read forms to one list of athletes and one of officials ---------- */
  function rebuild() {
    const oldA = new Map(C.aths.flatMap(a => a.nk ? [[a.nk, a], [a.key, a]] : [[a.key, a]])), oldO = new Map(C.offs.map(o => [o.k, o]));
    const FIS = A.FIS();
    C.aths = []; C.offs = [];
    const addOff = (name, role, info, ix, resp) => {
      name = String(name || '').trim(); if (!name) return;
      const k = nameKey(name); let o = C.offs.find(x => x.k === k);
      if (!o) { o = { key: uid(), k, name, role, phone: '', arr: '', dep: '', go: true, resp: false, from: [] }; C.offs.push(o); }
      if (!o.from.includes(ix)) o.from.push(ix);
      if (resp) o.resp = true;
      for (const f of ['phone', 'arr', 'dep']) if (info[f] && !o[f]) o[f] = info[f];
    };
    C.files.forEach((f, ix) => {
      if (f.bad) return;
      const r = f.data, gap = r.rows.indexOf(null);
      r.rows.forEach((row, i) => {
        if (!row) return;
        /* gender: from the FIS list; otherwise the form's Gender boxes (with both: men, empty line, women) */
        let fis = row.fis, hit = fis ? FIS.find(a => a[0] === fis) : null;
        /* no FIS code, or one that isn't in the FIS list: the code picked from the FIS list (found by name), if any */
        const nk = 'n' + nameKey(row.name) + '|' + row.yb, pick = !hit && FIS.length && C.picks ? C.picks[nk] : '';
        const ph = pick ? FIS.find(a => a[0] === pick) : null;
        if (ph) { fis = pick; hit = ph; }
        const g = hit ? hit[3] : row.g ? row.g : r.women && !r.men ? 'F' : r.women && r.men && gap >= 0 && i > gap ? 'F' : 'M';
        const key = fis ? 'f' + fis : nk;
        let a = C.aths.find(x => x.key === key);
        if (!a) {
          a = { key, fis, last: hit ? hit[1] : row.name, first: hit ? hit[2] : '', yb: ph ? ph[4] : row.yb || (hit ? hit[4] : ''), g, nat: hit ? hit[5] : '', disc: {}, arr: row.arr, dep: row.dep, go: true, from: [], coach: row.coach || '', note: row.note || '' };
          C.aths.push(a);
        }
        if (ph) { a.picked = pick; a.nk = nk; } else if (hit) a.direct = true; else { a.nk = nk; a.look = FIS.length > 0; }
        if (!a.coach && row.coach) a.coach = row.coach; if (!a.note && row.note) a.note = row.note;
        row.disc.forEach(c => a.disc[c] = true);
        if (!a.from.includes(ix)) a.from.push(ix);
        if (!a.arr) a.arr = row.arr; if (!a.dep) a.dep = row.dep;
      });
      addOff(r.respName, 'coach', { phone: r.respPhone }, ix, true);
      r.officials.forEach(o => addOff(o.name, FORM_ROLE[o.role] || 'service', o, ix, false));
    });
    /* keep what was already decided */
    C.aths.forEach(a => { const o = oldA.get(a.key) || (a.nk && oldA.get(a.nk)); if (!o) return; a.go = o.go; if (o.gUser) { a.g = o.g; a.gUser = true; } if (o.discUser) { a.disc = o.disc; a.discUser = true; } });
    C.offs.forEach(o => { const p = oldO.get(o.k); if (p) { o.key = p.key; o.go = p.go; o.role = p.role; if (p.phone) o.phone = p.phone; } });
    for (const o of oldO.values()) if (o.manual && !C.offs.some(x => x.k === o.k)) C.offs.push(o);
    const B = book(); C.offs.forEach(o => { if (!o.phone && B[o.k]) o.phone = B[o.k]; });
    const mains = C.offs.filter(o => o.role === 'main');
    mains.slice(1).forEach(o => o.role = 'coach');
    if (!mains.length) { const m = C.offs.find(o => o.resp) || C.offs.find(o => o.role === 'coach'); if (m) m.role = 'main'; }
    const fs = files();
    if (!fs.length) { const keep = C.sig; C = { ...blank(), files: C.files, sig: keep }; return; }
    /* competition, dates and place follow the entries until you change them */
    if (!C.compUser) C.comp = mergedComp(fs);
    if (!C.datesUser) C.dates = (fs.find(f => f.data.dates) || fs[0]).data.dates;
    if (!C.placeUser) C.place = placeOf(C.comp);
    const nsas = fs.map(f => f.data.nsa).filter(Boolean);
    if (!C.nsaMode || (C.nsaMode === 'found' && !nsas.includes(C.nsa))) { C.nsaMode = nsas.length ? 'found' : 'none'; C.nsa = nsas[0] || ''; }
  }

  async function readFiles(list) {
    if (!list.length) return;
    flash('cMsg', list.length === 1 ? tr('Reading 1 file…') : tr('Reading {0} files…', list.length));
    try {
      await A.getLibs();
      if (!window.readEntryPdf) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'fill.js?v=' + (window.APPV || Date.now()); s.onload = res; s.onerror = () => rej(new Error(tr('reload the page and try again'))); document.head.appendChild(s); });
    } catch (e) { flash('cMsg', tr('Could not start reading: {0}', e && e.message || e)); return; }
    for (const f of list) {
      try {
        if (/\.docx$/i.test(f.name) || f.type === DOCX) {
          if (!A.FIS().length) { C.files.push({ name: f.name, bad: 'The FIS list was still loading. Remove this and add the file again.' }); continue; }
          const R = await loadReader();
          addDoc({ name: f.name, kind: 'docx' }, R.readEntryBlocks(await R.blocksFromDocx(await f.arrayBuffer()), docCtx()));
          continue;
        }
        if (/\.doc$/i.test(f.name) || f.type === 'application/msword') { C.files.push({ name: f.name, bad: 'Old Word files (.doc) can’t be read. Save it as .docx, or copy the text and use Paste from Google Docs.' }); continue; }
        if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { C.files.push({ name: f.name, bad: 'Only PDF and Word (.docx) files can be read. For a photo or a scan, type the entry in Google Docs and paste it.' }); continue; }
        const r = await window.readEntryPdf(window.PDFLib, await f.arrayBuffer());
        const n = r.rows.filter(Boolean).length;
        if (!r.formFound) C.files.push({ name: f.name, bad: 'This PDF has no form boxes to read (a scan, a photo, or a Google Doc saved as PDF). From Google Docs, copy the text and use Paste from Google Docs, or download it as Word (.docx).' });
        else if (!n && !r.respName && !r.officials.length) C.files.push({ name: f.name, bad: 'Nothing filled in was found in this form.' });
        else C.files.push({ name: f.name, kind: 'pdf', data: r });
      } catch (e) {
        C.files.push({ name: f.name, bad: 'This file could not be read', badInfo: e && e.message ? String(e.message) : '' });
      }
    }
    rebuild(); save(); render();
    const ok = files().length;
    flash('cMsg', ok ? (ok === 1 ? tr('1 entry read. Check who goes below.') : tr('{0} entries read. Check who goes below.', ok)) : tr('No entry could be read.'));
  }
  function addDoc(f, r) {
    if (!r.rows.filter(Boolean).length && !r.respName && !r.officials.length) C.files.push({ name: f.name, bad: 'No athletes or coaches were found in it.' });
    else C.files.push({ ...f, data: r });
  }
  /* text copied from Google Docs (or Sheets, an email, a message) */
  async function addPaste() {
    const ta = document.getElementById('cPaste'), text = ta ? ta.value : pasteDraft;
    if (!text.trim()) { flash('cMsg', tr('Paste the entry into the box first.')); return; }
    if (!A.FIS().length) { flash('cMsg', tr('Still loading the FIS list. Try again in a moment.')); return; }
    let R;
    try { R = await loadReader(); } catch (e) { flash('cMsg', tr('Could not start reading: {0}', e && e.message || e)); return; }
    const ctx = docCtx(), score = r => r.rows.filter(Boolean).length * 2 + r.officials.length + (r.respName ? 1 : 0) + (r.races ? 1 : 0);
    let r = R.readEntryBlocks(R.blocksFromText(text), ctx), title = text.split('\n').map(x => x.trim()).find(Boolean) || tr('Pasted entry');
    if (pasteHtml && text.trim() === pasteText.trim()) { /* the copy from Google Docs keeps its tables: use it when it reads better */
      try { const hb = R.blocksFromHtml(pasteHtml), h = R.readEntryBlocks(hb, ctx); if (score(h) >= score(r)) { r = h; const p0 = hb.find(x => x.t === 'p'); if (p0) title = p0.text; } } catch (e) {}
    }
    addDoc({ name: title.length > 48 ? title.slice(0, 47) + '…' : title, kind: 'paste' }, r);
    pasteOpen = false; pasteDraft = ''; pasteHtml = ''; pasteText = '';
    rebuild(); save(); render();
    const last = C.files[C.files.length - 1];
    const na = last.bad ? 0 : last.data.rows.filter(Boolean).length, nc = last.bad ? 0 : last.data.officials.length;
    flash('cMsg', last.bad ? badText(last) : nc ? tr('Added: {0} athletes, {1} coaches. Check who goes below.', na, nc) : tr('Added: {0} athletes. Check who goes below.', na));
  }

  /* ---------- the combined form(s) ---------- */
  function lines() {
    const go = C.aths.filter(a => a.go), M = go.filter(a => a.g !== 'F'), W = go.filter(a => a.g === 'F');
    return M.length && W.length ? [...M, null, ...W] : [...M, ...W];
  }
  function forms() { /* 15 lines on a FIS form; a form never starts or ends with the empty line */
    const out = []; let cur = [];
    const close = () => { while (cur.length && !cur[cur.length - 1]) cur.pop(); if (cur.length) out.push(cur); cur = []; };
    for (const x of lines()) { if (!x && !cur.length) continue; cur.push(x); if (cur.length === 15) close(); }
    close();
    return out;
  }
  function officials() {
    const go = C.offs.filter(o => o.go), main = go.find(o => o.role === 'main'), list = [], left = [], used = {};
    const add = (o, role) => { used[role] = (used[role] || 0) + 1; if (used[role] > SLOTS[role]) left.push(o.name); else list.push({ name: o.name, role, arr: o.arr || '', dep: o.dep || '' }); };
    if (main) add(main, 'trainer');
    go.filter(o => o !== main).forEach(o => add(o, o.role === 'coach' || o.role === 'main' ? 'trainer' : o.role));
    return { list, left };
  }
  function category() { return (C.catsUser ? catOrder(C.cats) : catOrder(files().flatMap(f => f.data.categories))).join(','); }
  function needed() {
    const m = mainCoach(), n = [];
    if (!C.aths.some(a => a.go)) n.push('at least one athlete who goes');
    if (!m || !m.go) n.push('the main coach'); else if (!String(m.phone || '').trim()) n.push('the main coach’s phone');
    if (!C.comp.trim()) n.push('the competition');
    if (!C.sig) n.push('the main coach’s signature');
    return n.map(x => tr(x));
  }
  function snap(i, F, m, sig, offs) {
    const rows = F[i] || [];
    const name = `Entry ${placeOf(C.comp) || 'race'} combined ${C.dates}${F.length > 1 ? ` (${i + 1} of ${F.length})` : ''}`;
    return {
      comp: C.comp, dates: C.dates, category: category(), resp: m.name, phone: m.phone, nsa: nsaValue(), arr: '', dep: '', place: C.place, contact: '',
      officials: offs, races: [], sig, at: Date.now(),
      rows: rows.map(a => a ? { fis: a.fis || '', first: a.first || '', last: a.last || '', yb: String(a.yb || ''), g: a.g, disc: DCOLS.filter(c => a.disc[c]), arr: a.arr || '', dep: a.dep || '' } : null),
      fileName: name.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() + '.pdf',
    };
  }
  async function download(i, btn, how) {
    const n = needed();
    if (n.length) { flash('cMsg', tr('Still needed: {0}.', n.join(', '))); return; }
    if (!C.place.trim()) C.place = placeOf(C.comp);
    const F = forms(), m = mainCoach(), sig = await A.trimSig(C.sig), offs = officials().list;
    if (how) A[how === 'send' ? 'sendPdf' : 'emailPdf'](F.map((_, j) => snap(j, F, m, sig, offs)), 'cMsg', btn); // every form in one email
    else A.savePdf(snap(i, F, m, sig, offs), 'cMsg', btn);
  }

  /* ---------- page ---------- */
  function render() {
    const m0 = mainCoach();
    if (C.sig && m0) { if (!C.sigK) C.sigK = m0.k; else if (C.sigK !== m0.k) { C.sig = ''; C.sigK = ''; save(); } } /* a new main coach signs again */
    const fs = files(), places = [...new Set(fs.map(f => placeOf(f.data.competition)).filter(Boolean))];
    const L = lines(), F = forms(), goN = C.aths.filter(a => a.go).length, m = mainCoach(), off = officials();
    const nsas = [...new Set(fs.map(f => f.data.nsa).filter(Boolean))], dateList = [...new Set(fs.map(f => f.data.dates).filter(Boolean))];
    const kindOf = f => tr(f.kind === 'sheet' ? 'Team sheet' : f.kind === 'paste' ? 'pasted' : f.kind === 'docx' ? 'Word file' : 'PDF');
    const fileName = f => f.kind === 'sheet' ? String(f.name).replace(/^Team sheet: /, '') : f.name;
    const fileLine = (f, i) => `<div class="hit"><span><strong>${esc(fileName(f))}</strong><br><small>${f.bad ? `<span class="tag no" style="white-space:normal">${esc(badText(f))}</span>`
      : `${esc(kindOf(f))} · ${esc(f.data.competition || tr('no competition written'))}${f.data.dates ? ' · ' + esc(f.data.dates) : ''} · ${esc((n => n === 1 ? tr('1 athlete') : tr('{0} athletes', n))(f.data.rows.filter(Boolean).length))}${f.data.respName ? ' · ' + esc(f.data.respName) : f.data.officials.length ? ' · ' + esc(f.data.officials[0].name) : ''}`}</small>
      ${!f.bad && (f.data.notes || []).length ? `<span class="notes">${f.data.notes.map(n => `<span class="tag no">${esc(trNote(n))}</span>`).join('')}</span>` : ''}</span><button class="sm" data-cfile="${i}">${esc(tr('Remove'))}</button></div>`;
    const who = ix => { const d = C.files[ix] && C.files[ix].data; return d ? d.respName || (d.officials[0] && d.officials[0].name) || C.files[ix].name : ''; };
    const from = a => [...new Set(a.from.map(who).filter(Boolean))].join(', ');
    /* athletes with no FIS code (or one not in the FIS list): who has that name in the FIS list, to tap if it's them */
    const natN = {}; C.aths.forEach(a => { if (a.nat) natN[a.nat] = (natN[a.nat] || 0) + 1; });
    const nat0 = Object.keys(natN).sort((x, y) => natN[y] - natN[x])[0] || '';
    const pickBox = a => {
      if (a.picked && !a.direct) return `<div class="pick"><small>${esc(tr('FIS code found in the FIS list by name.'))} <button class="linkbtn" data-cunpick="${esc(a.key)}">${esc(tr('Undo'))}</button></small></div>`;
      if (!a.look) return '';
      const cs = A.byName ? A.byName(`${a.last} ${a.first}`, a.yb, { nat: nat0, g: a.g }) : [];
      if (!cs.length) return a.fis ? '' : `<div class="pick"><small>${esc(tr('Not found in the FIS list by name.'))}</small></div>`;
      return `<div class="pick"><small>${esc(tr(cs.length === 1 ? 'Found in the FIS list by name. Is it the same person?' : 'Found in the FIS list by name. Pick the right person:'))}</small>${cs.map(c => `<div class="pickrow"><span><strong>${esc(String(c.last).toUpperCase())} ${esc(c.first)}</strong><br><small>${esc(c.yb || '—')}${c.ybDiff ? ` <span class="tag no">${esc(tr('the entry says {0}', a.yb))}</span>` : ''} · ${esc(c.nat)} · FIS ${esc(c.fis)}</small></span>`
        + `<button class="sm" data-cpick="${esc(a.key)}" data-code="${esc(c.fis)}" aria-label="${esc(tr('Use FIS code {0} for {1}', c.fis, a.last))}">${esc(tr('Use this code'))}</button></div>`).join('')}</div>`;
    };
    const athLine = a => `<div class="hit${a.go ? '' : ' out'}"><label class="ck"><input type="checkbox" data-cgo="${esc(a.key)}"${a.go ? ' checked' : ''}><span><strong>${esc(String(a.last).toUpperCase())} ${esc(a.first)}</strong><br>
      <small>${esc(a.yb || '—')} · ${a.fis ? 'FIS ' + esc(a.fis) + (a.look ? ` <span class="tag no">${esc(tr('Not in the FIS list: check the code'))}</span>` : '') : `<span class="tag no">${esc(tr('no FIS code'))}</span>`}${a.coach ? ' · ' + esc(tr('coach {0}', a.coach)) : from(a) ? ' · ' + esc(tr('from {0}', from(a))) : ''}</small>${a.note ? `<br><small>${esc(tr('Note: {0}', a.note))}</small>` : ''}</span></label>
      <span class="row" style="margin:0;gap:6px"><button class="gbtn" data-cg="${esc(a.key)}" aria-label="${esc(tr('Gender of {0}: {1}, tap to change', a.last, tr(a.g === 'F' ? 'women' : 'men')))}">${esc(tr(a.g === 'F' ? 'Women' : 'Men'))}</button>
      <span class="chips">${DCOLS.map(c => `<button class="chip" aria-pressed="${!!a.disc[c]}" data-cdx="${esc(a.key)}|${c}" aria-label="${esc(tr('{0} for {1}', c, a.last))}">${c}</button>`).join('')}</span></span>${pickBox(a)}</div>`;
    const offLine = o => `<div class="hit${o.go ? '' : ' out'}"><label class="ck"><input type="checkbox" data-ogo="${esc(o.key)}"${o.go ? ' checked' : ''}><span><strong>${esc(String(o.name).toUpperCase())}</strong><br>
      <small>${esc(tr(o.go ? 'goes' : 'doesn’t go'))}${o.phone ? ' · ' + esc(o.phone) : ''}</small></span></label>
      <select data-orole="${esc(o.key)}" aria-label="${esc(tr('Role of {0}', o.name))}">${ROLES.map(([v, t]) => `<option value="${v}"${o.role === v ? ' selected' : ''}>${esc(tr(t))}</option>`).join('')}</select></div>`;
    const people = C.aths.length || C.offs.length;
    const groups = []; for (const a of C.aths) { if (!a.coach) continue; const k = nameKey(a.coach), g = groups.find(x => x.k === k); if (g) g.n++; else groups.push({ k, name: a.coach, n: 1 }); }
    el.innerHTML = `
      <h3>${esc(tr('1. Entries'))}</h3>
      <p class="help only-entry">${esc(tr('Add the entries for the same place: filled entry form PDFs (made on this page, or the FIS form filled in on a computer), Word files, or an entry copied from Google Docs. You can add more later.'))}</p>
      ${topMsg ? `<div class="msg" style="margin:0 0 12px">${esc(topMsg)}</div>` : ''}
      <div class="row only-entry" style="margin-top:0"><label class="filebtn"><input type="file" id="cFile" accept="application/pdf,.pdf,.docx,${DOCX}" multiple aria-label="${esc(tr('Choose files (PDF or Word)'))}">${esc(tr('Choose files (PDF or Word)'))}</label>
        <button id="cPasteOpen" aria-expanded="${pasteOpen}">${esc(tr('Paste from Google Docs'))}</button></div>
      ${pasteOpen ? `<div class="pastebox only-entry"><p class="help" style="margin-top:0">${esc(tr('In Google Docs, select everything (Select all), copy, and paste it here. A list from Google Sheets, an email or WhatsApp works too. The athletes are found in the FIS list and the race in the FIS calendar.'))}</p>
        <textarea id="cPaste" placeholder="${esc(tr('Paste the entry here'))}" aria-label="${esc(tr('Entry copied from Google Docs'))}">${esc(pasteDraft)}</textarea>
        <div class="row"><button class="go" id="cPasteAdd">${esc(tr('Add this entry'))}</button><button class="sm" id="cPasteClose">${esc(tr('Cancel'))}</button></div></div>` : ''}
      <div class="list" style="margin-top:10px;max-height:none">${C.files.length ? C.files.map(fileLine).join('') : `<p class="mute">${esc(tr('No entries yet.'))}</p>`}</div>
      ${dateList.length > 1 ? `<div class="msg">${esc(tr('These entries have different dates: {0}. Check the Date of race in step 5.', dateList.join(', ')))}</div>` : ''}
      ${places.length > 1 ? `<div class="msg">${esc(tr('These entries are for different places: {0}. One form is for one place: remove the ones that don’t belong.', places.join(', ')))}</div>` : ''}
      ${people ? `
      <h3>${esc(tr('2. Who goes?'))}</h3>
      <p class="help">${esc(tr('Untick the athletes who don’t go. Men go first on the form, then an empty line, then women. Tap Men / Women or a discipline to change it.'))}</p>
      <div class="row" style="margin:0 0 8px"><button class="sm" data-call="1">${esc(tr('Everyone goes'))}</button><button class="sm" data-call="0">${esc(tr('Nobody goes'))}</button>${groups.length > 1 ? groups.map(g => `<button class="sm" data-cby="${esc(g.k)}">${esc(tr('Only {0}’s athletes ({1})', g.name, g.n))}</button>`).join('') : ''}
        <span class="mute">${esc(tr('{0} of {1} go', goN, C.aths.length))} · ${esc(L.length === 1 ? tr('1 line') : tr('{0} lines', L.length))}${F.length > 1 ? ' · ' + esc(tr('{0} forms (a form has 15 lines)', F.length)) : ''}</span></div>
      <div class="list" style="max-height:none">${C.aths.length ? [...C.aths.filter(a => a.g !== 'F'), ...C.aths.filter(a => a.g === 'F')].map(athLine).join('') : `<p class="mute">${esc(tr('No athletes in these forms.'))}</p>`}</div>

      <h3>${esc(tr('3. Coaches'))}</h3>
      <p class="help">${esc(tr('Pick the main coach: they are responsible for the entry and sign it. The other coaches who go are listed as trainers on page 2.'))}</p>
      <div class="list" style="max-height:none">${C.offs.length ? C.offs.map(offLine).join('') : `<p class="mute">${esc(tr('No coaches in these entries yet: add the main coach below.'))}</p>`}</div>
      <div class="row"><input id="cNewCoach" placeholder="${esc(tr('Add a coach: first name and surname'))}" aria-label="${esc(tr('Add a coach'))}" style="flex:1 1 220px;width:auto"><button class="sm" id="cAddCoach">${esc(tr('Add coach'))}</button></div>
      ${m ? `<div class="grid" style="margin-top:10px"><label>${esc(tr('Main coach’s phone'))}<input data-cphone="1" type="tel" value="${esc(m.phone)}" placeholder="${esc(tr('e.g. {0}', '+1 555 010 0199'))}" autocomplete="tel"></label></div>` : ''}
      ${off.left.length ? `<div class="msg">${esc(tr('No room on the form for {0}: it has 6 trainer lines, 1 team captain, 2 doctors, 2 physiotherapists, 1 technician and 8 service lines.', off.left.join(', ')))}</div>` : ''}

      <h3>${esc(tr('4. Ski association'))}</h3>
      <p class="help">${esc(tr('Which National Ski Association goes on the form.'))}</p>
      <div class="choices">${nsas.map(n => `<label class="choice"><input type="radio" name="cnsa" value="found" data-nsa="${esc(n)}"${C.nsaMode === 'found' && C.nsa === n ? ' checked' : ''}><span><strong>${esc(n)}</strong></span></label>`).join('')}
        <label class="choice"><input type="radio" name="cnsa" value="other"${C.nsaMode === 'other' ? ' checked' : ''}><span><strong>${esc(tr('Another one'))}</strong><small>${esc(tr('type it below'))}</small></span></label>
        <label class="choice"><input type="radio" name="cnsa" value="none"${C.nsaMode === 'none' ? ' checked' : ''}><span><strong>${esc(tr('None'))}</strong><small>${esc(tr('leave the box empty'))}</small></span></label></div>
      ${C.nsaMode === 'other' ? `<input data-cnsa="1" value="${esc(C.nsaOther)}" placeholder="${esc(tr('e.g. {0}', 'Polski Związek Narciarski'))}" style="margin-top:8px">` : ''}

      <h3>${esc(tr('5. Check, sign, then download or send by email'))}</h3>
      <div class="grid"><label>${esc(tr('Competition (name / place)'))}<input data-cf="comp" value="${esc(C.comp)}"></label><label>${esc(tr('Date of race'))}<input data-cf="dates" value="${esc(C.dates)}"></label><label>${esc(tr('Place where you sign'))}<input data-cf="place" value="${esc(C.place)}"></label></div>
      <p style="margin:14px 0 6px">${trh('Category: {0}', `<strong>${esc(catLabel(category()) || tr('none yet'))}</strong>`)} <span class="mute">${esc(tr(C.catsUser ? '(changed by you)' : '(from the entries and the FIS calendar; tap to change)'))}</span></p>
      <div class="chips">${CATS.map(([c, t]) => `<button class="chip" data-ccat="${c}" aria-pressed="${category().split(',').includes(c)}" title="${esc(tr(t))}">${c}</button>`).join('')}</div>
      <p style="margin-top:10px">${esc((() => { const mm = L.some(a => a && a.g !== 'F'), ww = L.some(a => a && a.g === 'F'); return tr(mm && ww ? 'Men and women' : mm ? 'Men' : ww ? 'Women' : 'No athletes'); })())} · ${esc(tr('signed {0}', fmtDate(today())))}</p>
      ${C.aths.some(a => a.go && !a.fis) ? `<p><span class="tag no" style="white-space:normal">${esc(tr('FIS code missing for {0}', C.aths.filter(a => a.go && !a.fis).map(a => a.last).join(', ')))}</span></p>` : ''}
      ${C.aths.some(a => a.go && !DCOLS.some(c => a.disc[c])) ? `<p><span class="tag no" style="white-space:normal">${esc(tr('No discipline for {0}', C.aths.filter(a => a.go && !DCOLS.some(c => a.disc[c])).map(a => a.last).join(', ')))}</span></p>` : ''}
      <p class="help" style="margin-top:12px">${esc(tr('Main coach’s signature'))}${m ? ' (' + esc(String(m.name).toUpperCase()) + ')' : ''}</p>
      <canvas class="pad" id="cpad" aria-label="${esc(tr('Main coach signature'))}"></canvas>
      <div class="row"><button class="sm" id="cpadClear">${esc(tr('Clear signature'))}</button><span class="mute" id="csigNote">${esc(tr(C.sig ? 'Signature saved.' : 'Not signed yet.'))}</span></div>
      <div class="row">${(F.length > 1 ? F : [F[0]]).map((f, i) => `<button class="go" data-cdl="${i}">${esc(F.length > 1 ? tr('Download form {0} of {1}', i + 1, F.length) : tr('Download PDF'))}</button>`).join('')}</div>
      <p style="margin:20px 0 0"><strong>${esc(tr('Send by email'))}</strong></p>
      ${A.mailBox('c', F.length > 1)}` : ''}
      <div class="msg" id="cMsg" role="status"></div>${people ? `
      <div class="row" style="margin-top:22px"><button class="sm" id="cReset">${esc(tr('Start again'))}</button></div>` : ''}`;
    if (people) pad();
  }

  /* the main coach's signature, kept apart from the questions above */
  function pad() {
    const c = document.getElementById('cpad'), r = c.getBoundingClientRect(), k = 2;
    c.width = Math.max(1, Math.round(r.width * k)); c.height = Math.max(1, Math.round(r.height * k));
    const g = c.getContext('2d'); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#101820'; g.fillStyle = '#101820'; g.lineWidth = 2.6 * k;
    if (C.sig) { const im = new Image(); im.onload = () => g.drawImage(im, 0, 0, c.width, c.height); im.src = C.sig; }
    let drawing = false, last = null;
    const pt = e => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) * k, (e.clientY - b.top) * k]; };
    c.addEventListener('pointerdown', e => { drawing = signing = true; last = pt(e); try { c.setPointerCapture(e.pointerId); } catch (_) {} g.beginPath(); g.arc(last[0], last[1], g.lineWidth / 2, 0, 7); g.fill(); });
    c.addEventListener('pointermove', e => { if (!drawing) return; const p = pt(e); g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(p[0], p[1]); g.stroke(); last = p; });
    const end = () => { if (!drawing) return; drawing = signing = false; C.sig = c.toDataURL('image/png'); C.sigK = (mainCoach() || {}).k || ''; save(); flash('csigNote', tr('Signature saved.')); };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  }

  /* ---------- what you tap and type ---------- */
  const athOf = k => C.aths.find(a => a.key === k), offOf = k => C.offs.find(o => o.key === k);
  el.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'cFile') { const list = [...t.files]; t.value = ''; readFiles(list); return; }
    if (t.dataset.cgo) { const a = athOf(t.dataset.cgo); if (a) a.go = t.checked; }
    else if (t.dataset.ogo) { const o = offOf(t.dataset.ogo); if (o) o.go = t.checked; }
    else if (t.dataset.orole) {
      const o = offOf(t.dataset.orole); if (!o) return;
      if (t.value === 'main') C.offs.forEach(x => { if (x.role === 'main') x.role = 'coach'; });
      o.role = t.value; if (t.value === 'main') o.go = true;
    } else if (t.name === 'cnsa') { C.nsaMode = t.value; if (t.value === 'found') C.nsa = t.dataset.nsa; }
    else return;
    save(); render();
  });
  el.addEventListener('paste', e => { /* keep the tables of a Google Docs copy, show its plain text */
    const t = e.target; if (t.id !== 'cPaste' || !e.clipboardData) return;
    const html = e.clipboardData.getData('text/html');
    let text = e.clipboardData.getData('text/plain');
    if (!html && !text) return;
    if (!text && html) text = new DOMParser().parseFromString(html, 'text/html').body.textContent || '';
    e.preventDefault();
    const a = t.selectionStart ?? t.value.length, b = t.selectionEnd ?? t.value.length, whole = !t.value.trim() || (a === 0 && b === t.value.length);
    t.setRangeText(text, a, b, 'end');
    pasteDraft = t.value;
    if (html && whole) { pasteHtml = html; pasteText = t.value; } else { pasteHtml = ''; pasteText = ''; }
  });
  el.addEventListener('keydown', e => { if (e.target.id === 'cNewCoach' && e.key === 'Enter') { e.preventDefault(); addCoach(); } });
  function addCoach() {
    const f = document.getElementById('cNewCoach'), name = (f && f.value || '').replace(/\s+/g, ' ').trim();
    if (!name) { flash('cMsg', tr('Write the coach’s name first.')); return; }
    const k = nameKey(name);
    if (!C.offs.some(o => o.k === k)) C.offs.push({ key: uid(), k, name, role: C.offs.some(o => o.role === 'main') ? 'coach' : 'main', phone: '', arr: '', dep: '', go: true, resp: false, from: [], manual: true });
    save(); render();
  }
  el.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'cPaste') { pasteDraft = t.value; return; }
    if (t.dataset.cf) { C[t.dataset.cf] = t.value; C[t.dataset.cf + 'User'] = true; }
    else if (t.dataset.cphone) { const m = mainCoach(); if (m) { m.phone = t.value; keepPhone(m.k, t.value); } }
    else if (t.dataset.cnsa) C.nsaOther = t.value;
    else return;
    save();
  });
  el.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.cfile != null) { C.files.splice(+t.dataset.cfile, 1); rebuild(); save(); render(); return; }
    if (t.dataset.call != null) { C.aths.forEach(a => a.go = t.dataset.call === '1'); C.onlyBy = ''; save(); render(); return; }
    if (t.dataset.cby != null) { /* only one coach's athletes: that coach is the main coach */
      const k = t.dataset.cby; C.aths.forEach(a => a.go = !!a.coach && nameKey(a.coach) === k); C.onlyBy = k;
      const o = C.offs.find(x => x.k === k); if (o) { C.offs.forEach(x => { if (x.role === 'main') x.role = 'coach'; }); o.role = 'main'; o.go = true; }
      save(); render(); return;
    }
    if (t.dataset.cg) { const a = athOf(t.dataset.cg); if (a) { a.g = a.g === 'F' ? 'M' : 'F'; a.gUser = true; save(); render(); } return; }
    if (t.dataset.cpick) { const a = athOf(t.dataset.cpick); if (a && a.nk && t.dataset.code) { C.picks = { ...(C.picks || {}), [a.nk]: t.dataset.code }; rebuild(); save(); render(); } return; }
    if (t.dataset.cunpick) { const a = athOf(t.dataset.cunpick); if (a && a.nk && C.picks) { delete C.picks[a.nk]; rebuild(); save(); render(); } return; }
    if (t.dataset.cdx) { const s = t.dataset.cdx, j = s.lastIndexOf('|'), k = s.slice(0, j), c = s.slice(j + 1), a = athOf(k); if (a) { a.disc[c] = !a.disc[c]; a.discUser = true; t.setAttribute('aria-pressed', String(!!a.disc[c])); save(); } return; }
    if (t.dataset.cdl != null) { download(+t.dataset.cdl, t); return; }
    if (t.id === 'cShare') { download(0, t, 'email'); return; }
    if (t.id === 'cSend') { download(0, t, 'send'); return; }
    if (t.dataset.ccat) { const cur = category().split(',').filter(Boolean), c = t.dataset.ccat; C.cats = cur.includes(c) ? cur.filter(x => x !== c) : [...cur, c]; C.catsUser = true; save(); render(); return; }
    if (t.id === 'cPasteOpen') { pasteOpen = !pasteOpen; render(); if (pasteOpen) { const ta = document.getElementById('cPaste'); if (ta) ta.focus(); } return; }
    if (t.id === 'cPasteClose') { pasteOpen = false; pasteDraft = ''; pasteHtml = ''; pasteText = ''; render(); return; }
    if (t.id === 'cPasteAdd') { t.disabled = true; addPaste().finally(() => { t.disabled = false; }); return; }
    if (t.id === 'cAddCoach') { addCoach(); return; }
    if (t.id === 'cpadClear') { C.sig = ''; C.sigK = ''; save(); render(); return; }
    if (t.id === 'cReset') { if (t.dataset.sure !== '1') { t.dataset.sure = '1'; t.textContent = tr('Clear everything?'); return; } C = blank(); topMsg = ''; save(); render(); }
  });

  /* 6 · Team races (teamsheet.js) puts a race from the team sheet here: as the only entry, or next to the others */
  window.combineApp = {
    count: () => files().length,
    put(src, mode, msg) {
      if (mode === 'replace') { const keep = { nsaMode: C.nsaMode === 'other' ? 'other' : '', nsaOther: C.nsaOther, sig: C.sigK ? C.sig : '', sigK: C.sigK }; /* the signature stays only for the same main coach (render) */ C = { ...blank(), ...keep }; C.files = [src]; }
      else { C.files = C.files.filter(f => !(f.kind === 'sheet' && f.sheetTab === src.sheetTab)); C.files.push(src); }
      pasteOpen = false; topMsg = msg || '';
      rebuild(); save(); render();
    },
    /* the team sheet changed: the entry from that tab is swapped in place. Who goes, phones, the signature (same main
       coach) and your changes stay; someone new goes, unless you picked only one coach's athletes. */
    sheetFiles: () => C.files.filter(f => f.kind === 'sheet' && f.data),
    update(src, msg) {
      const i = C.files.findIndex(f => f.kind === 'sheet' && f.sheetTab === src.sheetTab); if (i < 0) return false;
      const had = new Set(C.aths.map(a => a.key));
      C.files[i] = src; if (msg) topMsg = msg;
      rebuild();
      if (C.onlyBy) C.aths.forEach(a => { if (!had.has(a.key)) a.go = !!a.coach && nameKey(a.coach) === C.onlyBy; });
      save(); render(); return true;
    },
    signing: () => signing,
  };

  /* the signature box gets its real size only once this screen shows */
  document.addEventListener('entryscreen', e => { if (e.detail === 'combine') render(); });
  /* another language: drawn again (a hidden screen is drawn again when it shows) */
  window.addEventListener('applang', () => { if (A.screen && A.screen() === 'combine') render(); });

  /* the FIS list (for genders and names) loads after this script: tidy up once it is there */
  const wait = setInterval(() => { if (A.FIS().length) { clearInterval(wait); if (C.files.length) { rebuild(); save(); } render(); } }, 300);
  setTimeout(() => clearInterval(wait), 30000);
  render();
})();
