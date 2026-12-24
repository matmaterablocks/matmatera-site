// Lets the grocery list open with no signal in the store. The list itself is kept by the page.
const CACHE = 'groceries-2';
// A script's address ends in the first 8 characters of its own fingerprint (scripts/bust_cache.py). For a moment after an update the
// site can hand out the old script at the new address, so what comes is checked: a mismatch is asked for again and never saved.
const VERSION = /^\/assets\/groceries\/\w+\.js\?v=([0-9a-f]{8})$/;
async function script(cache, address) {
  const saved = await cache.match(address);
  if (saved) return saved;
  const want = address.match(VERSION)[1];
  let last;
  for (let n = 0; n < 4; n++) {
    if (n) await new Promise(ok => setTimeout(ok, n * 800));
    last = await fetch(n ? `${address}&again=${Date.now()}` : address, { cache: 'no-store' });
    if (!last.ok) continue;
    const print = new Uint8Array(await crypto.subtle.digest('SHA-256', await last.clone().arrayBuffer()));
    if ([...print.slice(0, 4)].map(b => b.toString(16).padStart(2, '0')).join('') !== want) continue;
    await cache.put(address, last.clone());
    return last;
  }
  return last; // better than nothing for the open page, but not saved
}
// A page is saved only once the scripts it names are saved too, so an update that arrives just before losing signal still opens.
async function keep(cache, page) {
  const files = (await page.clone().text()).match(/\/assets\/groceries\/\w+\.(js\?v=\w+|woff2)/g) || [];
  await Promise.all(files.map(async f => {
    if (await cache.match(f)) return;
    if (!VERSION.test(f)) return cache.add(f);
    await script(cache, f);
    if (!await cache.match(f)) throw new Error('not the right version yet');
  }));
  await cache.put('/groceries', page);
  for (const old of await cache.keys()) { const u = new URL(old.url), f = u.pathname + u.search; if (/\.js\?v=/.test(f) && !files.includes(f)) await cache.delete(old); }
}
self.addEventListener('install', e => { // save the page on the first visit, so the second can be offline
  self.skipWaiting();
  e.waitUntil((async () => {
    await keep(await caches.open(CACHE), await fetch('/groceries', { cache: 'no-cache' }));
  })());
});
self.addEventListener('activate', e => e.waitUntil(caches.delete('groceries-1').then(() => self.clients.claim())));
// The bell rang: the alert itself is empty, so ask the list what's new. The page leaves the list's address in the cache for this.
self.addEventListener('push', e => e.waitUntil((async () => {
  const api = await (await (await caches.open(CACHE)).match('/groceries-api'))?.text(), pages = await self.clients.matchAll({ type: 'window' });
  const open = pages.filter(p => p.visibilityState === 'visible'); open.forEach(p => p.postMessage('bell'));
  if (open.length && /Chrome|Firefox/.test(navigator.userAgent)) return; // the page itself makes the show. An iPhone wants an alert every time
  let names = [], shops = [], say = '', ride = 0, from = '';
  try { ({ names, shops = [], say = '', ride = 0, from = '' } = await (await fetch(api + '&view=bell', { signal: AbortSignal.timeout(6000) })).json()); } catch { /* say it without */ }
  const more = names.length - 3, body = say ? say + (ride ? ' Tap to watch the ride.' : '') : (names.length ? `New ${shops.length ? 'at ' + shops.join(' and ') : 'on the list'}: ` + names.slice(0, 3).join(', ') + (more > 0 ? ` and ${more} more` : '') : `${from || 'Someone'} wants you to look at the ${shops.length ? shops.join(' and ') : 'grocery'} list.`);
  await self.registration.showNotification(!from ? 'Ding ding!' : say ? from : `Ding ding! It’s ${from}`, { body, icon: '/assets/groceries/icon-192.png', badge: '/assets/groceries/badge.png', tag: 'bell', data: { ride }, renotify: true, vibrate: [90, 60, 90, 60, 220] });
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close(); const ride = e.notification.data?.ride;
  e.waitUntil((async () => {
    const page = (await self.clients.matchAll({ type: 'window' })).find(p => new URL(p.url).pathname === '/groceries');
    if (page) { if (ride) page.postMessage('ride'); return page.focus(); }
    const api = await (await (await caches.open(CACHE)).match('/groceries-api'))?.text();
    await self.clients.openWindow('/groceries' + (api ? new URL(api, location).search + (ride ? '&ride=1' : '') : ''));
  })());
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), page = e.request.mode === 'navigate';
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (!page && u.pathname === '/groceries') return; // the page asking if there's a newer one: not saved here, as its scripts must be saved first
  if (VERSION.test(u.pathname + u.search)) return e.respondWith(caches.open(CACHE).then(c => script(c, u.pathname + u.search)));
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
