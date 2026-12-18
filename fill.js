/* Fills the FIS alpine entry form PDF by field position, so small differences in field names don't matter,
   and reads a filled one back the same way.
   The finished PDF is flat: every box is drawn into the page, so it looks the same in every viewer
   (no extra frames or coloured highlights around the boxes). Its entry data is saved inside the file,
   so readEntryPdf can still read it.
   fillEntryPdf(PDFLib, fontkit, pdfBytes, fontBytes, data) -> Uint8Array
   readEntryPdf(PDFLib, pdfBytes) -> { competition, dates, respName, respPhone, nsa, categories, men, women, rows, officials, ... } */
(function (root) {
  const DCOLS = ['DH', 'SG', 'GS', 'SL', 'AC', 'PAR'];
  const ROLE_ROWS = { captain: [0], trainer: [1, 2, 3, 4, 5, 6], doctor: [7, 8], physio: [9, 10], technician: [11], service: [12, 13, 14, 15, 16, 17, 18, 19] };

  function cluster(vals, tol) { // descending row centres
    const s = [...vals].sort((a, b) => b - a), out = [];
    for (const v of s) if (!out.length || out[out.length - 1] - v > tol) out.push(v);
    return out;
  }
  const nearest = (arr, v) => arr.reduce((bi, x, i) => Math.abs(x - v) < Math.abs(arr[bi] - v) ? i : bi, 0);

  /* Finds every box of the form by its position on the page. */
  function mapForm(PDFLib, doc) {
    const pages = doc.getPages();
    /* Repair: some copies of this form list fields that are not the widgets drawn on the pages.
       Rebuild the field list from the pages' own widgets so what we fill is what shows. */
    const N = n => PDFLib.PDFName.of(n), fieldRefs = [], seen = new Set();
    pages.forEach(p => {
      const a = p.node.Annots(); if (!a) return;
      a.asArray().forEach(r => {
        if (!(r instanceof PDFLib.PDFRef)) return;
        const o = doc.context.lookup(r);
        if (!o || !o.get || String(o.get(N('Subtype'))) !== '/Widget') return;
        o.set(N('P'), p.ref);
        let top = r, cur = o;
        while (cur.get(N('Parent'))) { top = cur.get(N('Parent')); cur = doc.context.lookup(top); }
        if (!seen.has(top.toString())) { seen.add(top.toString()); fieldRefs.push(top); }
      });
    });
    if (fieldRefs.length) {
      const acro = doc.catalog.getOrCreateAcroForm();
      acro.dict.set(N('Fields'), doc.context.obj(fieldRefs));
      acro.dict.delete(N('NeedAppearances'));
    }
    const form = doc.getForm();
    const dictPage = new Map();
    pages.forEach((p, i) => { const a = p.node.Annots(); if (a) a.asArray().forEach(r => { const o = r instanceof PDFLib.PDFRef ? doc.context.lookup(r) : r; if (o) dictPage.set(o, i); }); });

    const items = [];
    for (const f of form.getFields()) {
      const isText = f instanceof PDFLib.PDFTextField, isBox = f instanceof PDFLib.PDFCheckBox;
      if (!isText && !isBox) continue;
      f.acroField.getWidgets().forEach((w, wi) => {
        const pg = dictPage.get(w.dict);
        const r = w.getRectangle();
        items.push({ f, isText, isBox, wi, pg: pg ?? 0, x: r.x + r.width / 2, y: r.y + r.height / 2, x0: r.x, y0: r.y });
      });
    }
    /* page 1 header */
    const p0 = items.filter(i => i.pg === 0);
    const head = p0.filter(i => i.isText && i.y > 570);
    const at = (arr, fx, fy) => arr.find(i => fx(i.x) && fy(i.y));
    const H = {
      competition: at(head, x => x < 332, y => y > 690), dates: at(head, x => x > 332, y => y > 690),
      respName: at(head, x => x < 332, y => y > 655 && y < 690), respPhone: at(head, x => x < 332, y => y > 620 && y < 655),
      nsa: at(head, x => x < 332, y => y < 620),
    };
    const boxes = p0.filter(i => i.isBox);
    const colA = boxes.filter(b => b.x < 400).sort((a, b) => b.y - a.y);
    const colB = boxes.filter(b => b.x >= 400 && b.x < 500).sort((a, b) => b.y - a.y);
    const colG = boxes.filter(b => b.x >= 500).sort((a, b) => b.y - a.y);
    const cats = {}; ['COC', 'FIS', 'CIT', 'NJR'].forEach((c, i) => cats[c] = colA[i]); ['MAS', 'ENL', 'UNI', 'CHI'].forEach((c, i) => cats[c] = colB[i]);
    /* competitors grid (15 rows) */
    const grid = p0.filter(i => i.isText && i.y < 560 && i.y > 190);
    const rows = cluster(grid.filter(i => i.x < 100).map(i => i.y), 8);
    const colOf = x => x < 100 ? 'fis' : x < 220 ? 'name' : x < 249 ? 'yb' : x < 461 ? DCOLS[Math.min(5, Math.floor((x - 249) / 35.3))] : x < 515 ? 'arr' : 'dep';
    const cell = {};
    for (const i of grid) cell[nearest(rows, i.y) + ':' + colOf(i.x)] = i;
    /* page 2: officials, place and date */
    const p1 = items.filter(i => i.pg === 1 && i.isText);
    const orow = cluster(p1.filter(i => i.x < 191 && i.y > 145).map(i => i.y), 8);
    const ocell = {};
    for (const i of p1.filter(i => i.y > 145)) { const c = i.x < 191 ? 'name' : i.x < 276 ? 'arr' : i.x < 361 ? 'dep' : 'pos'; ocell[nearest(orow, i.y) + ':' + c] = i; }
    const placeDate = p1.find(i => i.y < 150 && i.x < 280);
    return { N, form, pages, H, cats, women: colG[0], men: colG[colG.length - 1], rows, cell, orow, ocell, placeDate, hasPage2: p1.length > 0 };
  }

  /* pdf-lib draws an empty frame path around each text box and never paints it (the path ends "h h Q").
     Apple's PDF viewers (iPhone, iPad, Mac) draw it anyway, so every box got a second black line.
     End that path without painting it ("n"). */
  const textLook = PDFLib => (field, widget, font) => {
    const ops = PDFLib.defaultTextFieldAppearanceProvider(field, widget, font);
    for (let i = 1; i + 1 < ops.length; i++)
      if (String(ops[i]) === 'h' && String(ops[i - 1]) === 'h' && String(ops[i + 1]) === 'Q') ops[i] = PDFLib.endPath();
    return ops;
  };

  /* Draws every box's look into its page and removes the form, so no viewer adds frames or highlights.
     A tick box uses the look of its own state (AS): paired boxes share one field, and both may be ticked. */
  function flatten(PDFLib, doc, N) {
    const C = doc.context, num = a => a.asArray().map(x => x.asNumber());
    for (const page of doc.getPages()) {
      const annots = page.node.Annots(); if (!annots) continue;
      for (let k = annots.size() - 1; k >= 0; k--) {
        const w = C.lookup(annots.get(k));
        if (!w || !w.get || String(w.get(N('Subtype'))) !== '/Widget') continue;
        annots.remove(k);
        const fl = w.lookup(N('F')); if (fl && (fl.asNumber() & (2 | 32))) continue; /* hidden */
        const ap = w.lookup(N('AP')); let ref = ap && ap.get(N('N')), look = C.lookup(ref);
        if (look instanceof PDFLib.PDFDict) { const as = w.get(N('AS')); ref = as ? look.get(as) : undefined; look = C.lookup(ref); }
        if (!(ref instanceof PDFLib.PDFRef) || !(look instanceof PDFLib.PDFStream)) continue;
        const bb = look.dict.lookup(N('BBox')), rc = w.lookup(N('Rect')); if (!bb || !rc) continue;
        const [b0, b1, b2, b3] = num(bb), mx = look.dict.lookup(N('Matrix')), [a, b, c, d, e, f] = mx ? num(mx) : [1, 0, 0, 1, 0, 0];
        const xs = [], ys = [];
        for (const [x, y] of [[b0, b1], [b0, b3], [b2, b1], [b2, b3]]) { xs.push(a * x + c * y + e); ys.push(b * x + d * y + f); }
        const tx0 = Math.min(...xs), ty0 = Math.min(...ys), tw = Math.max(...xs) - tx0, th = Math.max(...ys) - ty0;
        const r = num(rc), rx = Math.min(r[0], r[2]), ry = Math.min(r[1], r[3]), rw = Math.abs(r[2] - r[0]), rh = Math.abs(r[3] - r[1]);
        if (!(tw > 0 && th > 0 && rw > 0 && rh > 0)) continue;
        const sx = rw / tw, sy = rh / th, key = page.node.newXObject('FlatBox', ref);
        page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(sx, 0, 0, sy, rx - tx0 * sx, ry - ty0 * sy), PDFLib.drawObject(key), PDFLib.popGraphicsState());
      }
    }
    doc.catalog.delete(N('AcroForm'));
  }

  /* The entry data travels inside the PDF (document info), for reading a flat PDF back. */
  const DATA_KEY = 'EntryFormData';
  function infoDict(PDFLib, doc, create) {
    const C = doc.context; let d = C.lookup(C.trailerInfo.Info);
    if (d instanceof PDFLib.PDFDict) return d;
    if (!create) return null;
    d = C.obj({}); C.trailerInfo.Info = C.register(d); return d;
  }
  function savedData(PDFLib, doc) {
    try {
      const d = infoDict(PDFLib, doc, false), v = d && d.lookup(PDFLib.PDFName.of(DATA_KEY));
      if (!v || !v.decodeText) return null;
      const o = JSON.parse(v.decodeText());
      return o && o.v === 1 && Array.isArray(o.rows) ? Object.assign(o, { formFound: true }) : null;
    } catch (e) { return null; }
  }

  /* What a filled form holds, read from its boxes. */
  function extract(PDFLib, M) {
    const N = M.N;
    const txt = it => { if (!it) return ''; try { const v = it.f.getText(); return v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); } catch (e) { return ''; } };
    const on = b => { if (!b) return false; const w = b.f.acroField.getWidgets()[b.wi], as = w && w.dict.get(N('AS')); return !!as && String(as) !== '/Off'; };
    const rows = M.rows.map((_, r) => {
      const g = c => txt(M.cell[r + ':' + c]);
      const a = { fis: g('fis'), name: g('name'), yb: g('yb'), arr: g('arr'), dep: g('dep'), disc: DCOLS.filter(c => g(c)) };
      return a.fis || a.name ? a : null; /* an empty row: the gap between men and women */
    });
    while (rows.length && !rows[rows.length - 1]) rows.pop();
    const roleOf = r => Object.keys(ROLE_ROWS).find(k => ROLE_ROWS[k].includes(r)) || 'service';
    const officials = [];
    M.orow.forEach((_, r) => { const name = txt(M.ocell[r + ':name']); if (name) officials.push({ role: roleOf(r), name, arr: txt(M.ocell[r + ':arr']), dep: txt(M.ocell[r + ':dep']) }); });
    return {
      formFound: M.rows.length >= 10,
      competition: txt(M.H.competition), dates: txt(M.H.dates), respName: txt(M.H.respName), respPhone: txt(M.H.respPhone), nsa: txt(M.H.nsa),
      categories: Object.keys(M.cats).filter(c => on(M.cats[c])), women: on(M.women), men: on(M.men),
      rows, officials, placeDate: txt(M.placeDate),
    };
  }

  async function fillEntryPdf(PDFLib, fontkit, pdfBytes, fontBytes, d) {
    const doc = await PDFLib.PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    doc.registerFontkit(fontkit);
    const font = await doc.embedFont(fontBytes, { subset: true });
    const M = mapForm(PDFLib, doc), { N, form, pages, H, cats } = M;
    const put = (it, v, size) => { if (!it) return; if (size) try { it.f.setFontSize(size) } catch (e) {} it.f.setText(v == null ? '' : String(v)); };
    const C = doc.context;

    /* ---- page 1 header ---- */
    put(H.competition, d.competition, (d.competition || '').length > 40 ? 9 : 11);
    put(H.dates, d.dates, 11);
    if (d.respName) put(H.respName, d.respName);
    if (d.respPhone) put(H.respPhone, d.respPhone);
    put(H.nsa, d.nsa, 11);
    /* Paired boxes in this form share one field, so tick each widget on its own:
       give every box its own on-state name, set its look, then the field value. */
    const renameOn = (b, name) => {
      const w = b.f.acroField.getWidgets()[b.wi], ap = w.dict.lookup(N('AP'));
      for (const k of ['N', 'D']) { const sub = ap && ap.lookup(N(k)); if (!sub) continue; const cur = sub.keys().find(x => String(x) !== '/Off'); if (cur && String(cur) !== '/' + name) { sub.set(N(name), sub.get(cur)); sub.delete(cur); } }
      /* draw our own tick: a black square, like the form's own, without the form's broken colour resources */
      const r = w.getRectangle(), bw = r.width, bh = r.height, m = Math.min(bw, bh) * 0.18;
      const on = C.register(C.stream(`q 0 g ${m.toFixed(2)} ${m.toFixed(2)} ${(bw - 2 * m).toFixed(2)} ${(bh - 2 * m).toFixed(2)} re f Q`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, bw, bh] }));
      const off = C.register(C.stream('', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, bw, bh] }));
      w.dict.set(N('AP'), C.obj({ N: { [name]: on, Off: off } }));
      return w;
    };
    const fieldOn = new Map();
    const setBox = (b, on, name) => {
      if (!b) return; const w = renameOn(b, name);
      w.dict.set(N('AS'), N(on ? name : 'Off'));
      if (on || !fieldOn.has(b.f)) fieldOn.set(b.f, on ? name : (fieldOn.get(b.f) || 'Off'));
    };
    /* d.category may list several boxes, e.g. "FIS,NJR" when one form holds FIS and NJR races */
    const catOn = String(d.category || '').split(/[,+]/).map(s => s.trim());
    for (const c in cats) setBox(cats[c], catOn.includes(c), 'cat' + c);
    const women = d.women != null ? d.women : d.gender === 'F', men = d.men != null ? d.men : d.gender === 'M';
    setBox(M.women, !!women, 'Women'); setBox(M.men, !!men, 'Men');
    for (const [f, v] of fieldOn) f.acroField.dict.set(N('V'), N(v));

    /* ---- competitors grid (15 rows) ---- */
    const { rows, cell } = M;
    rows.forEach((_, r) => ['fis', 'name', 'yb', 'arr', 'dep', ...DCOLS].forEach(c => put(cell[r + ':' + c], '')));
    (d.athletes || []).slice(0, rows.length).forEach((a, r) => {
      if (!a) return; /* an empty row: the gap between men and women */
      put(cell[r + ':fis'], a.fis, 8); put(cell[r + ':name'], a.name, (a.name || '').length > 22 ? 7 : 9); put(cell[r + ':yb'], a.yb, 8);
      put(cell[r + ':arr'], a.arr, 8); put(cell[r + ':dep'], a.dep, 8);
      DCOLS.forEach(c => put(cell[r + ':' + c], a.disc && a.disc[c] ? a.disc[c] : '', 10));
    });

    /* ---- page 2: officials ---- */
    if (M.hasPage2) {
      const { orow, ocell } = M;
      if (d.officials && d.officials.length) orow.forEach((_, r) => ['name', 'arr', 'dep'].forEach(c => put(ocell[r + ':' + c], '')));
      const used = {};
      for (const o of d.officials || []) {
        const slots = ROLE_ROWS[o.role] || ROLE_ROWS.service; used[o.role] = used[o.role] || 0;
        const r = slots[used[o.role]++]; if (r == null) continue;
        put(ocell[r + ':name'], o.name, 10); put(ocell[r + ':arr'], o.arr, 9); put(ocell[r + ':dep'], o.dep, 9);
      }
      put(M.placeDate, d.placeDate, 10);
    }

    /* ---- drawn signature: replaces the signature stamp in the Signature box on page 2 ---- */
    if (d.signature && pages[1]) {
      const pg = pages[1], ann = pg.node.Annots();
      if (ann) for (let k = ann.size() - 1; k >= 0; k--) {
        const o = doc.context.lookup(ann.get(k));
        if (!o || !o.get || String(o.get(N('Subtype'))) !== '/Stamp') continue;
        const rc = o.lookup(N('Rect')); const y = rc && rc.asArray().map(n => n.asNumber());
        if (y && y[1] > 90 && y[3] < 160) ann.remove(k);
      }
      const img = await doc.embedPng(d.signature);
      const bx = 288, by = 116, bw = 270, bh = 22, sc = Math.min(bw / img.width, bh / img.height);
      pg.drawImage(img, { x: bx, y: by, width: img.width * sc, height: img.height * sc });
    }

    /* every text box gets a clean look, also the ones left empty */
    const look = textLook(PDFLib);
    for (const f of form.getFields()) if (f instanceof PDFLib.PDFTextField) f.updateAppearances(font, look);
    const data = extract(PDFLib, M); delete data.formFound;
    infoDict(PDFLib, doc, true).set(N(DATA_KEY), PDFLib.PDFHexString.fromText(JSON.stringify(Object.assign({ v: 1 }, data))));
    flatten(PDFLib, doc, N);
    return await doc.save({ updateFieldAppearances: false });
  }
  /* Reads a filled entry form: one made on this page, or the FIS form filled in on a computer.
     A scan or a photo has no form fields, so nothing can be read from it (formFound is false). */
  async function readEntryPdf(PDFLib, pdfBytes) {
    const doc = await PDFLib.PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    return savedData(PDFLib, doc) || extract(PDFLib, mapForm(PDFLib, doc));
  }

  root.fillEntryPdf = fillEntryPdf;
  root.readEntryPdf = readEntryPdf;
  if (typeof module !== 'undefined') { module.exports = fillEntryPdf; module.exports.readEntryPdf = readEntryPdf; }
})(typeof window !== 'undefined' ? window : globalThis);
