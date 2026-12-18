// RaceDiary service worker (generated). The app works offline: pages and app files are cached; your diary itself lives in the browser's database.
const BASE = "/-fis-entry/diary";
const CACHE = 'rd-20261218120106';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll([BASE + '/', BASE + '/manifest.webmanifest'])).catch(() => {})); });
self.addEventListener('activate', (e) => { e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('rd-') && k !== CACHE) await caches.delete(k); await self.clients.claim(); })()); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(BASE + '/')) return;
  if (url.pathname.includes('/ffmpeg/') || url.pathname.endsWith('.mp4')) return;
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try { const r = await fetch(req); if (r.ok) c.put(new Request(url.origin + url.pathname), r.clone()); return r; }
      catch { return (await c.match(new Request(url.origin + url.pathname))) || (await c.match(BASE + '/')) || Response.error(); }
    })());
    return;
  }
  if (url.pathname.endsWith('/config.json')) {
    // cloud settings: always the newest from the network, the cached copy only when offline
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try { const r = await fetch(req, { cache: 'no-store' }); if (r.ok) c.put(req, r.clone()); else c.delete(req); return r; }
      catch { return (await c.match(req)) || Response.error(); }
    })());
    return;
  }
  if (url.pathname.includes('/_next/') || url.pathname.includes('/icons/') || url.pathname.endsWith('.json') || url.pathname.endsWith('.webmanifest')) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(req);
      const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit || Response.error());
      return hit || net;
    })());
  }
});
