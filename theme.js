/* Dark mode: the moon / sun button at the top of the menu, the entry forms, Team races and Live FIS points.
   Without a choice the pages follow the phone's light or dark setting. A tap shows the other one and keeps it on
   this phone (localStorage "fisApp.theme"); tapping back to what the phone shows follows the phone again.
   The training diary gets the same choice (its own "rd.theme"). Compare your runs is always dark: no button there.
   Each page sets data-theme in its <head> before it is drawn, so a chosen dark mode never flashes light. */
(() => {
  'use strict';
  const KEY = 'fisApp.theme', DIARY = 'rd.theme', root = document.documentElement;
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : { matches: false };
  const NAME = { en: 'Dark mode', pl: 'Tryb ciemny', de: 'Dunkelmodus', it: 'Modalità scura', fr: 'Mode sombre' };
  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.6 14.9A8.6 8.6 0 0 1 9.1 3.4a8.6 8.6 0 1 0 11.5 11.5z" fill="currentColor"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.4" fill="currentColor"/><path d="M12 2.3v2.4M12 19.3v2.4M2.3 12h2.4M19.3 12h2.4M5.1 5.1l1.7 1.7M17.2 17.2l1.7 1.7M5.1 18.9l1.7-1.7M17.2 6.8l1.7-1.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  let mem = '';   // when the phone keeps nothing (storage blocked): this page only
  const chosen = () => { try { const t = localStorage.getItem(KEY); return t === 'dark' || t === 'light' ? t : ''; } catch (e) { return mem; } };
  const phone = () => (mq.matches ? 'dark' : 'light');
  const shown = () => chosen() || phone();
  const metas = [...document.querySelectorAll('meta[name="theme-color"]')];
  metas.forEach(m => { if (!m.dataset.c) m.dataset.c = m.getAttribute('content') || ''; });

  function apply() {
    const t = chosen(), dark = shown() === 'dark';
    if (t) root.setAttribute('data-theme', t); else root.removeAttribute('data-theme');
    /* Safari's bar above the page: the page's colour (both lines say the same when a mode is chosen) */
    metas.forEach(m => m.setAttribute('content', t ? (dark ? '#000000' : '#f2f2f7') : m.dataset.c));
    const name = NAME[(root.lang || 'en').slice(0, 2)] || NAME.en;
    document.querySelectorAll('[data-theme-btn]').forEach(b => {
      if (b.dataset.dark !== String(dark)) { b.innerHTML = dark ? SUN : MOON; b.dataset.dark = String(dark); }
      b.setAttribute('aria-pressed', String(dark)); b.setAttribute('aria-label', name); b.title = name;
    });
  }
  function toggle() {
    const next = shown() === 'dark' ? 'light' : 'dark', follow = next === phone();
    try {
      if (follow) localStorage.removeItem(KEY); else localStorage.setItem(KEY, next);
      localStorage.setItem(DIARY, next);
    } catch (e) { mem = follow ? '' : next; }
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (document.startViewTransition && !calm) document.startViewTransition(apply); else apply();   // a soft cross-fade where the browser can
  }

  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-theme-btn]'); if (b) { e.preventDefault(); toggle(); } });
  if (mq.addEventListener) mq.addEventListener('change', apply); else if (mq.addListener) mq.addListener(apply);
  addEventListener('applang', apply);                                      // the button's name in the new language
  addEventListener('storage', e => { if (e.key === KEY) apply(); });       // chosen on another page that is open
  addEventListener('pageshow', apply);                                     // back to a page the browser kept
  apply();
})();
