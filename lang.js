/* The app's language: English, Polish, German, Italian or French.
   It is picked with the buttons on the menu (and on 7 · Live FIS points); the first time, it follows the phone's language.
   Every page of the app keeps the same choice (localStorage "fisApp.lang"); the training diary, which has English and
   Polish, follows it too ("rd.lang").
   tr('English text', a, b) gives the text in the chosen language, with {0}, {1} … replaced by a, b …
   trh() does the same for a page's HTML: the text is escaped, and a, b … go in as they are (HTML).
   The translations are added with appLang.add({ 'English text': [Polish, German, Italian, French] }) (i18n.js);
   a text without one stays in English. When the language changes, window gets an "applang" event. */
(function (W) {
  'use strict';
  if (W.appLang) return;
  const LANGS = ['en', 'pl', 'de', 'it', 'fr'], KEY = 'fisApp.lang', OLD = 'fisLive.lang', DIARY = 'rd.lang';
  const LOC = { en: 'en-GB', pl: 'pl-PL', de: 'de-DE', it: 'it-IT', fr: 'fr-FR' };
  const NAMES = { en: 'English', pl: 'Polski', de: 'Deutsch', it: 'Italiano', fr: 'Français' };
  const stored = () => { try { const s = localStorage.getItem(KEY) || localStorage.getItem(OLD); return LANGS.includes(s) ? s : ''; } catch (e) { return ''; } };
  const fromPhone = () => {
    for (const l of navigator.languages || [navigator.language || '']) { const c = String(l).slice(0, 2).toLowerCase(); if (LANGS.includes(c)) return c; }
    return 'en';
  };
  let lang = stored() || fromPhone();
  const DICT = Object.create(null);
  const fill = (s, a) => (a.length ? String(s).replace(/\{(\d+)\}/g, (m, i) => (a[i] != null ? a[i] : '')) : s);
  const pick = s => { if (lang !== 'en') { const d = DICT[s], x = d && d[LANGS.indexOf(lang) - 1]; if (x) return x; } return s; };
  const tr = (s, ...a) => fill(pick(s), a);
  const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const trh = (s, ...a) => String(escH(pick(s))).replace(/\{(\d+)\}/g, (m, i) => (a[i] != null ? a[i] : ''));
  const html = () => { try { document.documentElement.lang = lang; } catch (e) { /* no page */ } };
  const changed = () => { html(); W.dispatchEvent(new CustomEvent('applang', { detail: lang })); };
  function set(l) {
    if (!LANGS.includes(l)) return;
    try { localStorage.setItem(KEY, l); localStorage.setItem(DIARY, l === 'pl' ? 'pl' : 'en'); } catch (e) { /* private mode: only this page */ }
    if (l !== lang) { lang = l; changed(); }
  }
  /* another page of the app changed the language: follow it when this page shows again */
  function sync() { const s = stored(); if (s && s !== lang) { lang = s; changed(); } }
  W.addEventListener('pageshow', sync);
  W.addEventListener('storage', e => { if (e.key === KEY) sync(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
  html();
  W.appLang = {
    LANGS, NAMES, tr, trh, set,
    get lang() { return lang; },
    get locale() { return LOC[lang]; },
    add(d) { Object.assign(DICT, d); },
    has: s => !!DICT[s],
    dict: DICT,
  };
})(window);
