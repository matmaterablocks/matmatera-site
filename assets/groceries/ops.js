// The grocery list's rules, shared by the page (so it reacts at once, even offline) and the server
// (functions/api/groceries.js, which has the final say). An item is known by its name, ignoring case.
// at: when it was added.
// state: 'need' = to get, 'cart' = picked up, 'past' = bought before, 'out' = sold out on this trip. star: don't forget. who: which face added it.
export const tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
export const norm = s => tidy(s).toLowerCase();

// Usually one store is open: items.store. When you split up, items.more lists the others: ['Market Basket', …], and an item's
// `shop` says which of them it's for. No shop, or one that isn't open, means the first store.
export const ANY = 'Any store'; // things you can get anywhere. A store like the others, so it can be open beside them (a blank store is a list that never had one, and looks the same)
const SHORT = { 'Market Basket': 'MB', 'Whole Foods': 'W Foods', 'Stop & Shop': 'S&S', 'Trader Joe’s': 'TJ’s', [ANY]: 'Any', '': 'Any' };
export const short = store => SHORT[store] ?? store;
export const open = items => [items.store || '', ...(items.more || [])];
export const shopOf = (items, i) => (items.more || []).includes(i.shop) ? i.shop : items.store || '';

// Each store remembers its own order, learned from dragging: items.orders = { store: [norm, …] }, bought items included,
// so milk goes back to its spot next time. What hasn't been placed at that store comes last, oldest first.
const learned = (items, store) => { const o = items.orders?.[store]; return Array.isArray(o) ? o : []; };
export function inOrder(items, store = items.store || '') {
  const spot = new Map(learned(items, store).map((n, i) => [n, i])), at = i => spot.get(i.norm) ?? 1e9;
  const here = open(items).includes(store) ? i => shopOf(items, i) === store : () => true;
  return [...items.values()].filter(i => i.state === 'need' && here(i)).sort((a, b) => at(a) - at(b) || a.at - b.at);
}

// What the one who rang the bell has added since they last rang it (three hours back at most). bell: { at, since, who, shops, rung }
// With more stores open each has its own bell: shops says which one was rung (none: the whole list), rung when each was, { 'who|store': at }.
export const news = (items, bell) => [...items.values()].filter(i => i.state === 'need' && i.who === bell.who && (!bell.shops?.length || bell.shops.includes(shopOf(items, i))) && i.at > Math.max(bell.since || 0, bell.at - 108e5)).sort((a, b) => a.at - b.at);

export function rang(items, last, who, shop, at, say = '') {
  const kept = last?.ride ? { ride: last.ride } : {}; // the last ride home stays to be watched
  const one = open(items).length > 1 && open(items).includes(shop) ? shop : '', me = who + '|';
  const rung = Object.fromEntries(Object.entries(last?.rung || (last ? { [last.who + '|']: last.at } : {})).filter(([, t]) => at - t < 108e5)); // older ones no longer matter
  if (say) return { at, since: at, who, shops: [], rung, say, ...kept }; // a message: what's new still waits for a bell
  const since = Math.max(0, ...Object.entries(rung).filter(([k]) => k === me || (one ? k === me + one : k.startsWith(me))).map(([, t]) => t));
  const both = one && last?.shops?.length && last.who === who && at - last.at < 6000; // two bells right after each other: tell about both
  return { at, since: both ? Math.min(since, last.since || 0) : since, who, shops: one ? [...new Set([...(both ? last.shops : []), one])] : [], rung: { ...rung, [me + one]: at }, ...kept };
}

// Who's going to which store: items.going = { face: { store, also, at } }. One person can make several stops: also holds the others, in the order picked. It lasts a day's shopping, then nobody is anywhere again.
const stops = g => g ? [g.store, ...(g.also || [])] : [];
const withStops = (all, at) => ({ store: all[0], at, ...(all.length > 1 ? { also: all.slice(1, 6) } : {}) });
export const goingTo = (items, who, now = Date.now()) => { const g = items.going?.[who]; return g && now - g.at < 72e6 ? stops(g).filter(s => open(items).includes(s)) : []; };
// The open stores as one of you sees them: your own stops first.
export const seenBy = (items, who, now) => { const all = open(items), mine = goingTo(items, who, now); return [...mine, ...all.filter(s => !mine.includes(s))]; };

// Leaving a store: its items get another shop, and what was sold out there is wanted again, as another store may have it.
function leave(items, from, shop) {
  for (const [k, i] of items) if (i.state !== 'past' && shopOf(items, i) === from) items.set(k, { ...i, shop, state: i.state === 'out' ? 'need' : i.state });
}
// Changes `items` (a Map of norm -> item) in place. The store this trip is for rides along as items.store, the learned orders as items.orders.
export function apply(items, op) {
  if (op.op === 'store') {
    const to = tidy(op.name), from = tidy(op.from ?? items.store), more = items.more || [];
    if (to === from) return;
    for (const [who, g] of Object.entries(items.going || {})) if (stops(g).includes(from)) items.going = { ...items.going, [who]: withStops([...new Set(stops(g).map(s => s === from ? to : s))], g.at) };
    if (more.includes(from)) { // one of the others becomes another store
      if (!open(items).includes(to)) { leave(items, from, to); items.more = more.map(s => s === from ? to : s); }
    } else {
      if (more.includes(to)) { leave(items, to, ''); items.more = more.filter(s => s !== to); }
      leave(items, items.store || '', ''); items.store = to;
    }
    return;
  }
  if (op.op === 'open') { const s = tidy(op.name); if (s && !open(items).includes(s) && open(items).length < 6) items.more = [...(items.more || []), s]; return; }
  if (op.op === 'close') { // what's left there moves to the first store; closing the first makes the next one first
    const s = tidy(op.name), more = items.more || [];
    if (more.includes(s)) { leave(items, s, ''); items.more = more.filter(m => m !== s); }
    else if (more.length && s === (items.store || '')) { leave(items, s, ''); leave(items, more[0], ''); items.store = more[0]; items.more = more.slice(1); }
    return;
  }
  if (op.op === 'ride') { // Done shopping: what's on its way home, for the other phone to watch. Kept with the bell
    items.ride = { at: Number(op.t) || 0, who: tidy(op.who), store: tidy(op.name), names: (Array.isArray(op.names) ? op.names : []).slice(0, 60).map(tidy).filter(Boolean) }; return;
  }
  if (op.op === 'usual') { // what you always get at a store, picked by hand: items.usual = { store: [name, …] }. The whole set comes each time
    const s = tidy(op.name), { [s]: _, ...rest } = items.usual || {}, names = [...new Map((Array.isArray(op.names) ? op.names : []).slice(0, 200).map(n => [norm(n), tidy(n)])).values()].filter(Boolean);
    if (s && Object.keys(rest).length < 20) items.usual = names.length ? { ...rest, [s]: names } : rest;
    return;
  }
  if (op.op === 'going') { // name: the store, off: not there after all (no name: nowhere). face: whose
    const who = tidy(op.face), store = tidy(op.name), { [who]: _, ...rest } = items.going || {};
    if (!who || (op.name != null && !open(items).includes(store)) || Object.keys(rest).length > 5) return;
    const t = Number(op.t) || 0, all = goingTo(items, who, t).filter(s => s !== store || !op.off);
    if (op.name != null && !op.off && !all.includes(store)) all.push(store);
    items.going = op.name == null || !all.length ? rest : { ...rest, [who]: withStops(all, t) }; return;
  }
  const k = norm(op.name), it = items.get(k), t = Number(op.t) || 0;
  if (!k) return;
  const relearn = change => { for (const s of Object.keys(items.orders || {})) if (learned(items, s).includes(k)) items.orders = { ...items.orders, [s]: change(learned(items, s)) }; };
  const reuse = change => { for (const [s, names] of Object.entries(items.usual || {})) if (names.some(n => norm(n) === k)) { const { [s]: _, ...rest } = items.usual, now = change(names); items.usual = now.length ? { ...rest, [s]: now } : rest; } };
  switch (op.op) {
    case 'need':
      if (!it) items.set(k, { norm: k, name: tidy(op.name).replace(/^./u, c => c.toUpperCase()), note: tidy(op.note), state: 'need', times: 0, at: t, star: op.star ? 1 : 0, who: tidy(op.who), shop: tidy(op.shop) });
      else if (it.state !== 'need') items.set(k, op.keep ? { ...it, state: 'need' } : { ...it, state: 'need', at: t, star: op.star ? 1 : 0, who: tidy(op.who), shop: tidy(op.shop) });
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
    case 'shelve': // swiped away: remembered in Bought before, even if it was only just typed in
      if (it) items.set(k, { ...it, state: 'past' });
      break;
    case 'off': // taken off without buying: remembered only if it was ever bought
      if (it) it.times ? items.set(k, { ...it, state: 'past' }) : items.delete(k);
      break;
    case 'star':
      if (it) items.set(k, { ...it, star: op.on ? 1 : 0 });
      break;
    case 'place': { // dragged to a spot between two others, at op.store. Everything on that store's list then counts as placed there.
      const s = tidy(op.store);
      if (it && open(items).includes(s) && shopOf(items, it) !== s) items.set(k, { ...it, shop: s === (items.store || '') ? '' : s, state: it.state === 'out' ? 'need' : it.state }); // from another store
      const was = learned(items, s), known = new Set(was);
      const next = [...was, ...inOrder(items, s).map(i => i.norm).filter(n => !known.has(n))].filter(n => n !== k);
      const after = next.indexOf(norm(op.after)), i = after >= 0 ? after + 1 : next.indexOf(norm(op.before));
      if (i < 0) break; // no neighbours, or both are gone: it goes to the spot it has
      next.splice(i, 0, k); items.orders = { ...items.orders, [s]: next.slice(0, 2000) };
      break;
    }
    case 'forget':
      relearn(o => o.filter(n => n !== k)); reuse(all => all.filter(n => norm(n) !== k));
      items.delete(k);
      break;
    case 'edit': {
      const to = norm(op.to);
      if (!it || !to) break;
      const other = to !== k && items.get(to);
      if (to !== k) relearn(o => o.includes(to) ? o.filter(n => n !== k) : o.map(n => n === k ? to : n));
      reuse(all => all.filter(n => norm(n) !== to || to === k).map(n => norm(n) === k ? tidy(op.to) : n));
      items.delete(k);
      items.set(to, { ...it, norm: to, name: tidy(op.to), note: tidy(op.note), times: it.times + (other ? other.times : 0) });
    }
  }
}
