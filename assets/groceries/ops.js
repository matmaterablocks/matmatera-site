// The grocery list's rules, shared by the page (so it reacts at once, even offline) and the server
// (functions/api/groceries.js, which has the final say). An item is known by its name, ignoring case.
// at: when it was added.
// state: 'need' = to get, 'cart' = picked up, 'past' = bought before, 'out' = sold out on this trip. star: don't forget. who: which face added it.
export const tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
export const norm = s => tidy(s).toLowerCase();

// Each store remembers its own order, learned from dragging: items.orders = { store: [norm, …] }, bought items included,
// so milk goes back to its spot next time. What hasn't been placed at that store comes last, oldest first.
const learned = (items, store) => { const o = items.orders?.[store]; return Array.isArray(o) ? o : []; };
export function inOrder(items, store = items.store || '') {
  const spot = new Map(learned(items, store).map((n, i) => [n, i])), at = i => spot.get(i.norm) ?? 1e9;
  return [...items.values()].filter(i => i.state === 'need').sort((a, b) => at(a) - at(b) || a.at - b.at);
}

// What the one who rang the bell has added since the last ring (three hours back at most). bell: { at, since, who }
export const news = (items, bell) => [...items.values()].filter(i => i.state === 'need' && i.who === bell.who && i.at > Math.max(bell.since || 0, bell.at - 108e5)).sort((a, b) => a.at - b.at);

// Changes `items` (a Map of norm -> item) in place. The store this trip is for rides along as items.store, the learned orders as items.orders.
export function apply(items, op) {
  if (op.op === 'store') {
    const to = tidy(op.name);
    if (to !== items.store) for (const [k, i] of items) if (i.state === 'out') items.set(k, { ...i, state: 'need' }); // another store may have it
    items.store = to; return;
  }
  const k = norm(op.name), it = items.get(k), t = Number(op.t) || 0;
  if (!k) return;
  const relearn = change => { for (const s of Object.keys(items.orders || {})) if (learned(items, s).includes(k)) items.orders = { ...items.orders, [s]: change(learned(items, s)) }; };
  switch (op.op) {
    case 'need':
      if (!it) items.set(k, { norm: k, name: tidy(op.name).replace(/^./u, c => c.toUpperCase()), note: tidy(op.note), state: 'need', times: 0, at: t, star: op.star ? 1 : 0, who: tidy(op.who) });
      else if (it.state !== 'need') items.set(k, op.keep ? { ...it, state: 'need' } : { ...it, state: 'need', at: t, star: op.star ? 1 : 0, who: tidy(op.who) });
      break;
    case 'cart':
      if (it && it.state !== 'cart') items.set(k, { ...it, state: 'cart' });
      break;
    case 'out': // the store didn't have it. Back on the list when the trip ends or the store changes
      if (it && it.state === 'need') items.set(k, { ...it, state: 'out' });
      break;
    case 'bought':
      if (it && it.state === 'cart') items.set(k, { ...it, state: 'past', times: it.times + 1 });
      break;
    case 'unbought':
      if (it && it.state === 'past') items.set(k, { ...it, state: 'cart', times: Math.max(0, it.times - 1) });
      break;
    case 'off': // taken off without buying: remembered only if it was ever bought
      if (it) it.times ? items.set(k, { ...it, state: 'past' }) : items.delete(k);
      break;
    case 'star':
      if (it) items.set(k, { ...it, star: op.on ? 1 : 0 });
      break;
    case 'place': { // dragged to a spot between two others, at op.store. Everything on the list then counts as placed there.
      const s = tidy(op.store), was = learned(items, s), known = new Set(was);
      const next = [...was, ...inOrder(items, s).map(i => i.norm).filter(n => !known.has(n))].filter(n => n !== k);
      const after = next.indexOf(norm(op.after)), i = after >= 0 ? after + 1 : next.indexOf(norm(op.before));
      if (i < 0) break; // both neighbours are gone
      next.splice(i, 0, k); items.orders = { ...items.orders, [s]: next.slice(0, 2000) };
      break;
    }
    case 'forget':
      relearn(o => o.filter(n => n !== k));
      items.delete(k);
      break;
    case 'edit': {
      const to = norm(op.to);
      if (!it || !to) break;
      const other = to !== k && items.get(to);
      if (to !== k) relearn(o => o.includes(to) ? o.filter(n => n !== k) : o.map(n => n === k ? to : n));
      items.delete(k);
      items.set(to, { ...it, norm: to, name: tidy(op.to), note: tidy(op.note), times: it.times + (other ? other.times : 0) });
    }
  }
}
