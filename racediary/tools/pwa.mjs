// Writes the web app manifest and the service worker for the base path of this build (BASE_PATH), so the diary can be installed and opened offline.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = process.env.BASE_PATH || '';
const version = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const manifest = {
  name: 'RaceDiary', short_name: 'RaceDiary', description: 'Alpine ski racing training diary',
  start_url: `${base}/`, scope: `${base}/`, display: 'standalone', orientation: 'any', background_color: '#050506', theme_color: '#050506',
  icons: [
    { src: `${base}/icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
    { src: `${base}/icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
    { src: `${base}/icons/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
writeFileSync(join(root, 'public', 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));
const sw = `// RaceDiary service worker (generated). The app works offline: pages and app files are cached; your diary itself lives in the browser's database.
const BASE = ${JSON.stringify(base)};
const CACHE = 'rd-${version}';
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
`;
writeFileSync(join(root, 'public', 'sw.js'), sw);
console.log('manifest and service worker written for base', JSON.stringify(base));
