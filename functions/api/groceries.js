// Storage for the shared grocery list (matmatera.com/groceries). Runs on Cloudflare, data in the D1 database "groceries".
// The list's secret code comes with each request. It is kept only in the database: never write it in this public repo.
// Tables:
//   lists (key TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 0, store TEXT NOT NULL DEFAULT '')
//   items (list TEXT, norm TEXT, name TEXT, note TEXT, state TEXT, times INTEGER, at INTEGER,
//          star INTEGER, who TEXT, PRIMARY KEY (list, norm)) WITHOUT ROWID
import { apply } from '../../assets/groceries/ops.js';
import { picture } from '../../assets/groceries/emoji.js';

const reply = (body, status = 200, type = 'application/json') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': type, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const ITEMS = 'SELECT norm, name, note, state, times, at, star, who FROM items WHERE list = ?';

// Mat's Android widget asks with &view=widget: only what's on this trip's list, in the page's order, with the pictures.
const forWidget = items => items.filter(i => i.state !== 'past')
  .sort((a, b) => (a.state === 'cart') - (b.state === 'cart') || b.star - a.star || a.at - b.at)
  .slice(0, 90).map(i => ({ name: i.name, note: i.note, star: i.star, cart: i.state === 'cart' ? 1 : 0, pic: picture(i.name) }));

export async function onRequest({ request, env }) {
  const url = new URL(request.url), db = env.GROCERIES, key = url.searchParams.get('k') || '';
  const view = url.searchParams.get('view') === 'widget' ? forWidget : items => items;
  const list = key && await db.prepare('SELECT rev, store FROM lists WHERE key = ?').bind(key).first();
  if (!list) return reply({ error: 'no such list' }, 404);

  if (request.method === 'GET') {
    if (url.searchParams.has('manifest')) {
      const icon = n => ({ src: `/assets/groceries/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' });
      return reply({
        name: 'Groceries', short_name: 'Groceries', id: '/groceries', scope: '/groceries', display: 'standalone',
        start_url: '/groceries?k=' + encodeURIComponent(key), background_color: '#f2f2f0', theme_color: '#f2f2f0', icons: [icon(192), icon(512)],
      }, 200, 'application/manifest+json');
    }
    // Phones ask every few seconds, so an unchanged list answers without reading the items.
    if (url.searchParams.get('since') === String(list.rev)) return reply({ rev: list.rev });
    const { results } = await db.prepare(ITEMS).bind(key).all();
    return reply({ rev: list.rev, store: list.store, items: view(results) });
  }
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);

  let ops;
  try { ops = (await request.json()).ops; } catch { /* handled below */ }
  if (!Array.isArray(ops) || ops.length > 300) return reply({ error: 'bad request' }, 400);

  const { results } = await db.prepare(ITEMS).bind(key).all();
  const before = new Map(results.map(i => [i.norm, i])), items = new Map(before);
  items.store = list.store;
  for (const op of ops) if (op && typeof op === 'object') apply(items, op);
  if (items.size > 3000) return reply({ error: 'list is full' }, 400);

  const changed = [...items.values()].filter(i => before.get(i.norm) !== i);
  const gone = [...before.keys()].filter(k => !items.has(k));
  const work = [];
  if (gone.length) work.push(db.prepare('DELETE FROM items WHERE list = ? AND norm IN (SELECT value FROM json_each(?))').bind(key, JSON.stringify(gone)));
  if (changed.length) work.push(db.prepare(`INSERT OR REPLACE INTO items (list, norm, name, note, state, times, at, star, who)
    SELECT ?, value->>'norm', value->>'name', value->>'note', value->>'state', value->>'times', value->>'at', value->>'star', value->>'who' FROM json_each(?)`).bind(key, JSON.stringify(changed)));
  const store = items.store === list.store ? null : items.store;
  if (work.length || store !== null) work.push(db.prepare('UPDATE lists SET rev = rev + 1, store = COALESCE(?, store) WHERE key = ?').bind(store, key));
  const out = await db.batch([...work, db.prepare('SELECT rev, store FROM lists WHERE key = ?').bind(key), db.prepare(ITEMS).bind(key)]);
  return reply({ ...out.at(-2).results[0], items: view(out.at(-1).results) });
}
