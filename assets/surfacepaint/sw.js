// SurfacePaint offline cache: serves the exact installed release from cache so stale CDN
// edge copies can never downgrade the phone app between launches, while still working offline.
const CACHE = 'surfacepaint-v3';
const VER = '3';
const FILES = ['./index.html', './js/engine.js?v=3', './js/pickers.js?v=3', './js/app.js?v=3', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // Fetch index.html with ?v=VER so Cloudflare's 24h /assets/* cache can never hand back an older page,
    // then store it under both './' and './index.html' for instant, consistent launches.
    const htmlRes = await fetch('./index.html?v=' + VER, { cache: 'reload' });
    if (!htmlRes.ok) throw new Error('index.html fetch failed');
    await c.put('./', htmlRes.clone());
    await c.put('./index.html', htmlRes);
    const rest = FILES.filter((f) => f !== './index.html');
    await c.addAll(rest.map((f) => new Request(f, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  // Never cache or intercept sw.js itself so update checks always reach the server.
  if (u.pathname.endsWith('/sw.js')) return;

  if (e.request.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match('./index.html') || await c.match('./');
      if (hit) return hit;
      return fetch('./index.html?v=' + VER, { cache: 'reload' });
    })());
    return;
  }

  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(e.request) || await c.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    return fetch(e.request, { cache: 'reload' });
  })());
});
