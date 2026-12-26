// Storage for the care calendar (matmatera.com/care). Runs on Cloudflare, in the same D1 database as the grocery list, "groceries",
// and opens with the grocery list's code. Everything personal is in the database: never write a name, a number or the code in this public repo.
// Tables, made here on first use:
//   care (key TEXT PRIMARY KEY, rev INTEGER, state TEXT, bell TEXT)   state: JSON, see ops.js in assets/care. bell: JSON, the last ring { at, who, since, say, rung }
//   care_alerts: phones that want an alert, see alerts.js
import { apply, blank, news } from '../../assets/care/ops.js';
import { alertPhones, enlist, sender } from '../alerts.js';

const reply = (body, status = 200, type = 'application/json') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': type, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const parsed = s => { try { return JSON.parse(s) || null; } catch { return null; } };
const ready = db => db.batch([
  db.prepare('CREATE TABLE IF NOT EXISTS care (key TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL, bell TEXT NOT NULL DEFAULT \'\')'),
  db.prepare('CREATE TABLE IF NOT EXISTS care_alerts (endpoint TEXT PRIMARY KEY, list TEXT NOT NULL, who TEXT NOT NULL, made INTEGER NOT NULL)'),
]);

export async function onRequest({ request, env }) {
  const url = new URL(request.url), db = env.GROCERIES, key = url.searchParams.get('k') || '';
  const list = key && await db.prepare('SELECT names FROM lists WHERE key = ?').bind(key).first();
  if (!list) return reply({ error: 'no such calendar' }, 404);
  const names = parsed(list.names) || {};
  if (request.method === 'GET' && url.searchParams.has('manifest')) {
    const wall = /(^|;\s*)care-night=1/.test(request.headers.get('cookie') || '') ? '#14110e' : '#f2f2f0'; // the page says which mode the phone is in
    const who = (url.searchParams.get('for') || '').match(/^[a-z]{1,12}$/)?.[0]; // an iPhone's installed app starts with nothing remembered
    const icon = (n, round) => ({ src: `/assets/care/icon-${round ? 'round-' : ''}${n}.png?v=1`, sizes: `${n}x${n}`, type: 'image/png', ...(round ? { purpose: 'maskable' } : {}) });
    return reply({
      name: 'Care calendar', short_name: 'Care', id: '/care', scope: '/care', display: 'standalone', start_url: '/care?k=' + encodeURIComponent(key) + (who ? '&for=' + who : ''),
      background_color: wall, theme_color: wall, icons: [icon(192), icon(512), icon(192, 1), icon(512, 1)],
    }, 200, 'application/manifest+json');
  }
  const read = () => db.prepare('SELECT rev, state, bell FROM care WHERE key = ?').bind(key).first();
  let row;
  try { row = await read(); } catch (e) { if (!/no such table/i.test(String(e?.message))) throw e; await ready(db); }
  if (!row) { await db.prepare('INSERT OR IGNORE INTO care (key, rev, state) VALUES (?, 1, ?)').bind(key, JSON.stringify(blank())).run(); row = await read(); }
  const answer = r => reply({ rev: r.rev, state: parsed(r.state) || blank(), bell: parsed(r.bell), names });

  if (request.method === 'GET') {
    if (url.searchParams.has('sender')) return reply({ key: (await sender(db)).open });
    if (url.searchParams.get('view') === 'bell') { // asked by a phone that just got an alert
      const bell = parsed(row.bell), state = parsed(row.state) || blank();
      return reply({ from: names[bell?.who] || '', say: bell?.say || '', news: bell ? news(state, bell.who, bell.since, bell.at).map(l => `${l.what}: ${l.text}`) : [] });
    }
    if (url.searchParams.get('since') === String(row.rev)) return reply({ rev: row.rev });
    return answer(row);
  }
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);

  let said;
  try { said = await request.json() || {}; } catch { return reply({ error: 'bad request' }, 400); }
  const who = String(said.who ?? '').slice(0, 20);
  if (said.alert) return await enlist(db, 'care_alerts', key, who, said.alert) ? reply({ ok: 1 }) : reply({ error: 'bad request' }, 400);
  if (said.ring) {
    const last = parsed(row.bell), at = Date.now(), say = String(said.say ?? '').replace(/\s+/g, ' ').trim().slice(0, 160), rung = last?.rung || {}, n = (parsed(row.state) || blank()).n || 0;
    if (last && last.who === who && at - last.at < 4000) return reply({ sent: 0, soon: 1 }); // a double tap
    await db.prepare('UPDATE care SET rev = rev + 1, bell = ? WHERE key = ?').bind(JSON.stringify({ at, who, since: rung[who] || 0, say, rung: { ...rung, [who]: n } }), key).run();
    return reply({ sent: await alertPhones(db, 'care_alerts', key, who) });
  }
  if (!Array.isArray(said.ops) || said.ops.length > 300) return reply({ error: 'bad request' }, 400);
  // Both phones may save at the same moment: it's written only if nobody else has since it was read, else read again.
  for (let n = 0; n < 6; n++) {
    const state = parsed(row.state) || blank(), was = row.state;
    for (const op of said.ops) if (op && typeof op === 'object') apply(state, op, names);
    const now = JSON.stringify(state); if (now === was) return answer(row);
    if (now.length > 1.5e6) return reply({ error: 'calendar is full' }, 400);
    const done = await db.prepare('UPDATE care SET rev = rev + 1, state = ? WHERE key = ? AND rev = ?').bind(now, key, row.rev).run();
    if (done.meta.changes) return answer(await read());
    row = await read();
  }
  return reply({ error: 'busy' }, 503);
}
