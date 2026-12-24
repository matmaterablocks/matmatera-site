// Lets the grocery list open with no signal in the store. The list itself is kept by the page.
const CACHE = 'groceries-1';
self.addEventListener('install', e => { // save the page on the first visit, so the second can be offline
  self.skipWaiting();
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE), page = await fetch('/groceries', { cache: 'no-cache' });
    const files = (await page.clone().text()).match(/\/assets\/groceries\/\w+\.(js\?v=\w+|woff2)/g);
    await Promise.all([cache.put('/groceries', page), cache.addAll(files)]);
  })());
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), page = e.request.mode === 'navigate';
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  const key = page ? '/groceries' : e.request;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), saved = await cache.match(key);
    const live = fetch(e.request).then(async r => { if (r.ok && !r.redirected) await cache.put(key, r.clone()); return r; });
    if (!saved) return live;
    e.waitUntil(live.catch(() => {}));
    // Weak signal: don't wait more than two seconds for a page we already have.
    return Promise.race([live.catch(() => saved), new Promise(ok => setTimeout(ok, 2000, saved))]);
  })());
});
