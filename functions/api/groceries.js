// Storage for the shared grocery list (matmatera.com/groceries). Runs on Cloudflare, data in the D1 database "groceries".
// The list's secret code comes with each request. It is kept only in the database: never write it in this public repo.
// Tables:
//   lists (key TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 0, store TEXT NOT NULL DEFAULT '',
//          orders TEXT NOT NULL DEFAULT '{}')  orders: JSON, each store's learned order of items
//   items (list TEXT, norm TEXT, name TEXT, note TEXT, state TEXT, times INTEGER, at INTEGER,
//          star INTEGER, who TEXT, PRIMARY KEY (list, norm)) WITHOUT ROWID
import { apply, inOrder } from '../../assets/groceries/ops.js';
import { picture } from '../../assets/groceries/emoji.js';

const reply = (body, status = 200, type = 'application/json') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': type, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const ITEMS = 'SELECT norm, name, note, state, times, at, star, who FROM items WHERE list = ?';

// Mat's Android widget asks with &view=widget: only what's on this trip's list, in the page's order, with the pictures.
const forWidget = items => [...inOrder(items), ...[...items.values()].filter(i => i.state === 'cart').sort((a, b) => a.at - b.at)]
  .slice(0, 90).map(i => ({ name: i.name, note: i.note, star: i.star, cart: i.state === 'cart' ? 1 : 0, pic: picture(i.name) }));

const gather = (results, list) => {
  const items = new Map(results.map(i => [i.norm, i])); items.store = list.store;
  try { items.orders = JSON.parse(list.orders) || {}; } catch { items.orders = {}; }
  return items;
};

export async function onRequest({ request, env }) {
  const url = new URL(request.url), db = env.GROCERIES, key = url.searchParams.get('k') || '';
  const answer = (results, list) => {
    const items = gather(results, list), base = { rev: list.rev, store: list.store };
    return reply(url.searchParams.get('view') === 'widget' ? { ...base, items: forWidget(items) } : { ...base, orders: items.orders, items: results });
  };
  const list = key && await db.prepare('SELECT rev, store, orders FROM lists WHERE key = ?').bind(key).first();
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
    return answer(results, list);
  }
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);

  let ops;
  try { ops = (await request.json()).ops; } catch { /* handled below */ }
  if (!Array.isArray(ops) || ops.length > 300) return reply({ error: 'bad request' }, 400);

  const { results } = await db.prepare(ITEMS).bind(key).all();
  const before = new Map(results.map(i => [i.norm, i])), items = gather(results, list), orders = items.orders;
  for (const op of ops) if (op && typeof op === 'object') apply(items, op);
  if (items.size > 3000) return reply({ error: 'list is full' }, 400);

  const changed = [...items.values()].filter(i => before.get(i.norm) !== i);
  const gone = [...before.keys()].filter(k => !items.has(k));
  const work = [];
  if (gone.length) work.push(db.prepare('DELETE FROM items WHERE list = ? AND norm IN (SELECT value FROM json_each(?))').bind(key, JSON.stringify(gone)));
  if (changed.length) work.push(db.prepare(`INSERT OR REPLACE INTO items (list, norm, name, note, state, times, at, star, who)
    SELECT ?, value->>'norm', value->>'name', value->>'note', value->>'state', value->>'times', value->>'at', value->>'star', value->>'who' FROM json_each(?)`).bind(key, JSON.stringify(changed)));
  const store = items.store === list.store ? null : items.store;
  const placed = items.orders === orders ? null : JSON.stringify(items.orders);
  if (work.length || store !== null || placed) work.push(db.prepare('UPDATE lists SET rev = rev + 1, store = COALESCE(?, store), orders = COALESCE(?, orders) WHERE key = ?').bind(store, placed, key));
  const out = await db.batch([...work, db.prepare('SELECT rev, store, orders FROM lists WHERE key = ?').bind(key), db.prepare(ITEMS).bind(key)]);
  return answer(out.at(-1).results, out.at(-2).results[0]);
}
