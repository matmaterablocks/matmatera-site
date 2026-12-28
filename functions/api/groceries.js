// Storage for the shared grocery list (matmatera.com/groceries). Runs on Cloudflare, data in the D1 database "groceries".
// The list's secret code comes with each request. It is kept only in the database: never write it in this public repo.
// Tables:
//   lists (key TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 0, store TEXT NOT NULL DEFAULT '',
//          orders TEXT NOT NULL DEFAULT '{}', bell TEXT NOT NULL DEFAULT '', more TEXT NOT NULL DEFAULT '[]',
//          going TEXT NOT NULL DEFAULT '{}', names TEXT NOT NULL DEFAULT '{}')
//          names: JSON, what each face is called { face: name }. Only here, never in the repo.
//          orders: JSON, each store's learned order of items. bell: JSON, the last ring, see news in ops.js, and the last ride home. more: JSON, other stores open beside `store`. going: JSON, who's going to which store { face: { store, also, at } }
//   usuals (list TEXT PRIMARY KEY, items TEXT)  what they always get at each store, picked by hand: JSON { store: [name] }. Made here on first use
//   alerts (endpoint TEXT PRIMARY KEY, list, who, made)  phones that want an alert when the bell rings
//   sender (id = 1, pair)  the key pair that signs those alerts. Made here on first use; it never leaves the database.
//   items (list TEXT, norm TEXT, name TEXT, note TEXT, state TEXT, times INTEGER, at INTEGER,
//          star INTEGER, who TEXT, shop TEXT, PRIMARY KEY (list, norm)) WITHOUT ROWID
import { apply, inOrder, news, rang, open, shopOf, short, ANY } from '../../assets/groceries/ops.js';
import { picture } from '../../assets/groceries/emoji.js';
import { alertPhones, enlist, sender } from '../alerts.js';

const reply = (body, status = 200, type = 'application/json') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': type, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const ITEMS = 'SELECT norm, name, note, state, times, at, star, who, shop FROM items WHERE list = ?';

// Mat's Android widget asks with &view=widget: only what's on this trip's list, in the page's order, with the pictures.
// With more than one store open they follow each other, and the store's short name goes before the note.
const forWidget = items => [...open(items).flatMap(s => inOrder(items, s)), ...[...items.values()].filter(i => i.state === 'cart').sort((a, b) => a.at - b.at)]
  .slice(0, 90).map(i => ({ name: i.name, note: items.more.length ? [short(shopOf(items, i)), i.note].filter(Boolean).join(' · ') : i.note, star: i.star, cart: i.state === 'cart' ? 1 : 0, pic: picture(i.name) }));

const gather = (results, list) => {
  const items = new Map(results.map(i => [i.norm, i])); items.store = list.store;
  try { items.orders = JSON.parse(list.orders) || {}; } catch { items.orders = {}; }
  items.more = parsed(list.more) || []; items.going = parsed(list.going) || {};
  return items;
};

const parsed = s => { try { return JSON.parse(s) || null; } catch { return null; } };

export async function onRequest({ request, env }) {
  const url = new URL(request.url), db = env.GROCERIES, key = url.searchParams.get('k') || '';
  // The usual items. Before anyone has picked any there's no table yet; if they can't be read, the list still answers without them.
  const usuals = async () => parsed((await db.prepare('SELECT items FROM usuals WHERE list = ?').bind(key).first())?.items) || {};
  const answer = async (results, list) => {
    const items = gather(results, list), base = { rev: list.rev, store: list.store };
    return reply(url.searchParams.get('view') === 'widget' ? { ...base, store: items.more.length || list.store === ANY ? '' : list.store, items: forWidget(items) } : { ...base, more: items.more, going: items.going, names: parsed(list.names) || {}, orders: items.orders, bell: parsed(list.bell), usual: await usuals().catch(e => /no such table/.test(e) ? {} : undefined), items: results });
  };
  const list = key && await db.prepare('SELECT rev, store, orders, bell, more, going, names FROM lists WHERE key = ?').bind(key).first();
  if (!list) return reply({ error: 'no such list' }, 404);

  if (request.method === 'GET') {
    if (url.searchParams.has('manifest')) {
      const wall = /(^|;\s*)groceries-night=1/.test(request.headers.get('cookie') || '') ? '#14110e' : '#f2f2f0'; // the page says which mode the phone is in
      const who = (url.searchParams.get('for') || '').match(/^[a-z]{1,12}$/)?.[0]; // an iPhone's installed app starts with nothing remembered
      const icon = n => ({ src: `/assets/groceries/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' });
      const round = n => ({ ...icon(n), src: `/assets/groceries/icon-round-${n}.png?v=3`, purpose: 'maskable' }); // Android cuts this one to its circle; the square one it would put on a white disc. A changed picture needs a new v
      return reply({
        name: 'Groceries', short_name: 'Groceries', id: '/groceries', scope: '/groceries', display: 'standalone',
        start_url: '/groceries?k=' + encodeURIComponent(key) + (who ? '&for=' + who : ''), background_color: wall, theme_color: wall, icons: [icon(192), icon(512), round(192), round(512)],
      }, 200, 'application/manifest+json');
    }
    if (url.searchParams.has('sender')) return reply({ key: (await sender(db)).open });
    if (url.searchParams.get('view') === 'bell') { // asked by a phone that just got an alert
      const bell = parsed(list.bell), { results } = await db.prepare(ITEMS).bind(key).all();
      return reply({ bell, from: parsed(list.names)?.[bell?.who] || '', say: bell?.say || '', ride: bell?.say && bell.ride ? 1 : 0, shops: bell?.shops || [], names: bell && !bell.say ? news(gather(results, list), bell).map(i => i.name) : [] });
    }
    // Phones ask every few seconds, so an unchanged list answers without reading the items.
    if (url.searchParams.get('since') === String(list.rev)) return reply({ rev: list.rev });
    const { results } = await db.prepare(ITEMS).bind(key).all();
    return answer(results, list);
  }
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);

  let ops, said = {};
  try { said = await request.json() || {}; ops = said.ops; } catch { /* handled below */ }
  const who = String(said.who ?? '').slice(0, 20);
  if (said.ring) {
    const last = parsed(list.bell), at = Date.now();
    const say = String(said.say ?? '').replace(/\s+/g, ' ').trim().slice(0, 160); // a message instead of what's new
    const now = rang(gather([], list), last, who, String(said.shop ?? ''), at, say);
    if (say ? last?.say === say && last.who === who && at - last.at < 4000 : last && !last.say && at - last.at < 4000 && (last.who !== who || now.shops.every(s => last.shops?.includes(s)))) return reply({ sent: 0, soon: 1 }); // a double tap
    await db.prepare('UPDATE lists SET rev = rev + 1, bell = ? WHERE key = ?').bind(JSON.stringify(now), key).run();
    return reply({ sent: await alertPhones(db, 'alerts', key, who) });
  }
  if (said.alert) return await enlist(db, 'alerts', key, who, said.alert) ? reply({ ok: 1 }) : reply({ error: 'bad request' }, 400);
  if (!Array.isArray(ops) || ops.length > 300) return reply({ error: 'bad request' }, 400);

  const { results } = await db.prepare(ITEMS).bind(key).all();
  const before = new Map(results.map(i => [i.norm, i])), items = gather(results, list), orders = items.orders, more = items.more, going = items.going;
  const picked = ops.some(op => ['usual', 'forget', 'edit'].includes(op?.op)); // these can change the usual items
  if (picked) { await db.prepare("CREATE TABLE IF NOT EXISTS usuals (list TEXT PRIMARY KEY, items TEXT NOT NULL DEFAULT '{}')").run(); items.usual = await usuals(); }
  const usual = items.usual;
  for (const op of ops) if (op && typeof op === 'object') apply(items, op);
  if (items.size > 3000) return reply({ error: 'list is full' }, 400);

  const changed = [...items.values()].filter(i => before.get(i.norm) !== i);
  const gone = [...before.keys()].filter(k => !items.has(k));
  const work = [];
  if (gone.length) work.push(db.prepare('DELETE FROM items WHERE list = ? AND norm IN (SELECT value FROM json_each(?))').bind(key, JSON.stringify(gone)));
  if (changed.length) work.push(db.prepare(`INSERT OR REPLACE INTO items (list, norm, name, note, state, times, at, star, who, shop)
    SELECT ?, value->>'norm', value->>'name', value->>'note', value->>'state', value->>'times', value->>'at', value->>'star', value->>'who', COALESCE(value->>'shop', '') FROM json_each(?)`).bind(key, JSON.stringify(changed)));
  const store = items.store === list.store ? null : items.store;
  const placed = items.orders === orders ? null : JSON.stringify(items.orders);
  const others = items.more === more ? null : JSON.stringify(items.more);
  const heads = items.going === going ? null : JSON.stringify(items.going);
  const rides = items.ride ? JSON.stringify({ at: 0, who: '', ...parsed(list.bell), ride: items.ride }) : null; // rings nothing: the bell's time stays
  if (items.usual !== usual) work.push(db.prepare('INSERT OR REPLACE INTO usuals (list, items) VALUES (?, ?)').bind(key, JSON.stringify(items.usual)));
  if (work.length || store !== null || placed || others || heads || rides) work.push(db.prepare('UPDATE lists SET rev = rev + 1, store = COALESCE(?, store), orders = COALESCE(?, orders), more = COALESCE(?, more), going = COALESCE(?, going), bell = COALESCE(?, bell) WHERE key = ?').bind(store, placed, others, heads, rides, key));
  const out = await db.batch([...work, db.prepare('SELECT rev, store, orders, bell, more, going, names FROM lists WHERE key = ?').bind(key), db.prepare(ITEMS).bind(key)]);
  return answer(out.at(-1).results, out.at(-2).results[0]);
}
