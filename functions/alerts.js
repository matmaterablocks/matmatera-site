// Phone alerts, shared by the grocery list and the care calendar. Not a page of its own: it answers no address.
// table: 'alerts' for the groceries, 'care_alerts' for the calendar, as each app on a phone signs up by itself. (endpoint TEXT PRIMARY KEY, list, who, made)
/* ---- the bell: a phone alert (Web Push), free and with no account. It carries no text; the phone then asks us what's new. ---- */
const b64 = x => btoa(typeof x === 'string' ? x : String.fromCharCode(...new Uint8Array(x))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const EC = { name: 'ECDSA', namedCurve: 'P-256' };
const PUSHERS = /^https:\/\/(fcm\.googleapis\.com|[\w.-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com)\//;
export async function sender(db) {
  const saved = () => db.prepare('SELECT pair FROM sender WHERE id = 1').first();
  let row = await saved();
  if (!row) {
    const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
    const made = { open: b64(await crypto.subtle.exportKey('raw', pair.publicKey)), secret: await crypto.subtle.exportKey('jwk', pair.privateKey) };
    await db.prepare('INSERT OR IGNORE INTO sender (id, pair) VALUES (1, ?)').bind(JSON.stringify(made)).run();
    row = await saved();
  }
  return JSON.parse(row.pair);
}
export async function alertPhones(db, table, key, who) {
  const { results } = await db.prepare(`SELECT endpoint FROM ${table} WHERE list = ? AND who <> ?`).bind(key, who).all();
  if (!results.length) return 0;
  const { open, secret } = await sender(db), sign = await crypto.subtle.importKey('jwk', secret, EC, false, ['sign']);
  const sent = await Promise.all(results.map(async ({ endpoint }) => {
    try {
      const claim = b64('{"typ":"JWT","alg":"ES256"}') + '.' + b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 36000, sub: 'https://matmatera.com' }));
      const proof = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, sign, new TextEncoder().encode(claim)));
      const r = await fetch(endpoint, { method: 'POST', headers: { authorization: `vapid t=${claim}.${proof}, k=${open}`, ttl: '3600', urgency: 'high' }, signal: AbortSignal.timeout(8000) });
      if (r.status === 404 || r.status === 410) await db.prepare(`DELETE FROM ${table} WHERE endpoint = ?`).bind(endpoint).run(); // that phone turned them off
      return r.ok;
    } catch { return false; }
  }));
  return sent.filter(Boolean).length;
}
// A phone wants an alert when the bell rings.
export async function enlist(db, table, key, who, address) {
  const endpoint = String(address);
  if (endpoint.length > 1000 || !PUSHERS.test(endpoint)) return false;
  await db.prepare(`INSERT OR REPLACE INTO ${table} (endpoint, list, who, made) VALUES (?, ?, ?, ?)`).bind(endpoint, key, who, Date.now()).run();
  await db.prepare(`DELETE FROM ${table} WHERE list = ? AND endpoint NOT IN (SELECT endpoint FROM ${table} WHERE list = ? ORDER BY made DESC LIMIT 6)`).bind(key, key).run();
  return true;
}
