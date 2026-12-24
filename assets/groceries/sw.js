// Lets the grocery list open with no signal in the store. The list itself is kept by the page.
const CACHE = 'groceries-1';
// A page is saved only once the scripts it names are saved too, so an update that arrives just before losing signal still opens.
async function keep(cache, page) {
  const files = (await page.clone().text()).match(/\/assets\/groceries\/\w+\.(js\?v=\w+|woff2)/g) || [];
  await Promise.all(files.map(async f => await cache.match(f) || cache.add(f)));
  await cache.put('/groceries', page);
}
self.addEventListener('install', e => { // save the page on the first visit, so the second can be offline
  self.skipWaiting();
  e.waitUntil((async () => {
    await keep(await caches.open(CACHE), await fetch('/groceries', { cache: 'no-cache' }));
  })());
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), page = e.request.mode === 'navigate';
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  const key = page ? '/groceries' : e.request;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), saved = await cache.match(key);
    const live = fetch(e.request).then(r => {
      if (r.ok && !r.redirected) e.waitUntil((page ? keep(cache, r.clone()) : cache.put(key, r.clone())).catch(() => {}));
      return r;
    });
    if (!saved) return live;
    e.waitUntil(live.catch(() => {}));
    // Weak signal: don't wait more than two seconds for a page we already have.
    return Promise.race([live.catch(() => saved), new Promise(ok => setTimeout(ok, 2000, saved))]);
  })());
});
