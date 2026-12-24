// The grocery list's rules, shared by the page (so it reacts at once, even offline) and the server
// (functions/api/groceries.js, which has the final say). An item is known by its name, ignoring case.
// at: its place in the list, at first the time it was added.
// state: 'need' = to get, 'cart' = picked up, 'past' = bought before. star: don't forget. who: which face added it.
export const tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
export const norm = s => tidy(s).toLowerCase();

// Changes `items` (a Map of norm -> item) in place. The store this trip is for rides along as items.store.
export function apply(items, op) {
  if (op.op === 'store') { items.store = tidy(op.name); return; }
  if (op.op === 'order') { // dragged into a new order: these items trade places among themselves, so anything added meanwhile stays put
    const its = [...new Set((Array.isArray(op.names) ? op.names : []).map(norm))].map(n => items.get(n)).filter(i => i?.state === 'need');
    const ats = its.map(i => i.at).sort((a, b) => a - b);
    let last = -Infinity;
    its.forEach((i, n) => { last = Math.max(ats[n], last + 1); if (i.at !== last) items.set(i.norm, { ...i, at: last }); });
    return;
  }
  const k = norm(op.name), it = items.get(k), t = Number(op.t) || 0;
  if (!k) return;
  switch (op.op) {
    case 'need':
      if (!it) items.set(k, { norm: k, name: tidy(op.name).replace(/^./u, c => c.toUpperCase()), note: tidy(op.note), state: 'need', times: 0, at: t, star: op.star ? 1 : 0, who: tidy(op.who) });
      else if (it.state !== 'need') items.set(k, op.keep ? { ...it, state: 'need' } : { ...it, state: 'need', at: t, star: op.star ? 1 : 0, who: tidy(op.who) });
      break;
    case 'cart':
      if (it && it.state !== 'cart') items.set(k, { ...it, state: 'cart' });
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
    case 'forget':
      items.delete(k);
      break;
    case 'edit': {
      const to = norm(op.to);
      if (!it || !to) break;
      const other = to !== k && items.get(to);
      items.delete(k);
      items.set(to, { ...it, norm: to, name: tidy(op.to), note: tidy(op.note), times: it.times + (other ? other.times : 0) });
    }
  }
}
