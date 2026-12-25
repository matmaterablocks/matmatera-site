// SurfacePaint offline cache: serves the exact installed release from cache so stale CDN
// edge copies can never downgrade the phone app between launches, while still working offline.
const CACHE = 'surfacepaint-v7';
const VER = '7';
const FILES = ['./', './js/engine.js?v=7', './js/pickers.js?v=7', './js/app.js?v=7', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];

// Chrome rejects a Response with redirected === true when returned to a navigation request.
// Re-wrapping strips the redirected flag if Cloudflare Pages ever redirects (e.g. index.html -> /).
async function cleanResponse(res) {
  if (!res || !res.redirected) return res;
  const body = await res.arrayBuffer();
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // Fetch canonical './?v=VER' (avoids Cloudflare Pretty URLs index.html -> / redirect) and ensure non-redirected Response.
    const htmlRes = await cleanResponse(await fetch('./?v=' + VER, { cache: 'reload' }));
    if (!htmlRes.ok) throw new Error('page fetch failed');
    await c.put('./', htmlRes.clone());
    await c.put('./index.html', htmlRes);
    const rest = FILES.filter((f) => f !== './');
    await Promise.all(rest.map(async (f) => {
      const r = await cleanResponse(await fetch(f, { cache: 'reload' }));
      if (!r.ok) throw new Error('fetch failed: ' + f);
      await c.put(f, r);
    }));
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
      const hit = await c.match('./') || await c.match('./index.html');
      if (hit) return cleanResponse(hit);
      return cleanResponse(await fetch('./?v=' + VER, { cache: 'reload' }));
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
