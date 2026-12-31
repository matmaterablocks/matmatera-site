// The care calendar's rules, shared by the page (so it reacts at once, even offline) and the server
// (functions/api/care.js, which has the final say). Names, numbers and notes live only in the database, never in this public repo.
// state = { people, visits, away, log, n }
//   person: { id, name, job, via, phone, note, kind, hue, look, urgent, usual, pay, gone }   pay: [{ from, rate, night, by, awake }] (night: an overnight's hours asleep, by the 'hour' or one price by the 'night'; awake: its hours awake), the newest that has started counts
//   visit:  { id, who, date, start, end, shift, note, with, every, days, until, ex }
//     who: a person's id, or one of our two faces. every: 0 = just once, else every so many weeks on `days` (0 = Sunday; the page offers only 1), or 'month': around the nth such weekday of each month, 5 = the last. That's only the usual day: each month's own date is moved in ex, or settled as it is with the mark `set`.
//     No end: just an arrival time. An end at or before the start is the next morning. ex: single days that differ, { date: { off } or { on, who, start, end, shift, note, with } }
//     marks: what happened on a day, apart from the plan, { date: { late, star, said, slept } }: minutes late, a star for a job well done, a few words to remember, and when he slept in an overnight, for the pay: [[from, to], ...] is when he was asleep, then each time he was up in between; [] is awake all night. guess: 1 while that was put down before the night was over. (wake: only hours awake, from before the times.)
//   checks: { id, who, on, sum, no, lines: [{ v, d, on, start, end, shift, wake, sum }] }: what they were paid, and for which visits (v: its id, d: its key).
//   away:   { id, from, to, name, who }   when we are the ones who are gone
//   ticks:  { id, name, gone }   the quick checkoffs under What happened. Their names are made on the page and live only in the database, never in this public file. A mark's `did` lists the ids.
//   log:    { n, at, who, what, text, date, id, undo, undone, back }   what each of us changed, newest last. undo: what puts it back, kept for the last 60 changes
const DAY = 864e5;
export const tidy = (s, most = 80) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
export const num = date => Math.round(Date.parse(date + 'T00:00Z') / DAY); // days since 1970, so no clock change ever shifts a day
export const iso = n => new Date(n * DAY).toISOString().slice(0, 10);
export const weekday = n => (((n + 4) % 7) + 7) % 7, sunday = n => n - weekday(n);
export const isDate = s => typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s + 'T00:00Z')) && iso(num(s)) === s;
export const mins = t => t ? +t.slice(0, 2) * 60 + +t.slice(3) : null;
export const clock = m => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const time = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : '';
const date = s => isDate(s) ? s : '', id = s => String(s ?? '').replace(/[^\w-]/g, '').slice(0, 16), one = (s, all) => all.includes(s) ? s : all[0];

export const KINDS = ['helper', 'nurse', 'doctor', 'family'], SHIFTS = ['day', 'eve', 'night'];
export const SHIFT = { day: 'Daytime', eve: 'Evening', night: 'Overnight' };
export const FACE = /^(blonde|scruffy)$/;

/* ---- what may be written down ---- */
const heads = a => [...new Set((Array.isArray(a) ? a : []).filter(w => FACE.test(w)))];
const money = x => { const m = Math.round(parseFloat(x) * 100) / 100; return m > 0 && m < 100000 ? m : 0; };
const cleanPerson = p => ({
  id: id(p.id), name: tidy(p.name, 40), job: tidy(p.job, 40), via: tidy(p.via, 40), phone: String(p.phone ?? '').replace(/[^\d+*#,; ()x.-]/g, '').slice(0, 30), note: tidy(p.note, 300),
  kind: one(p.kind, KINDS), hue: Math.min(9, Math.max(0, p.hue | 0)), look: String(p.look ?? '').replace(/[^\w-]/g, '').slice(0, 30), urgent: p.urgent ? 1 : 0, usual: SHIFTS.includes(p.usual) ? p.usual : '',
  pay: (Array.isArray(p.pay) ? p.pay : []).slice(-20).map(r => ({ from: date(r?.from), rate: money(r?.rate), night: money(r?.night), by: r?.by === 'night' && money(r?.night) ? 'night' : 'hour', awake: money(r?.awake) })).sort((a, b) => a.from < b.from ? -1 : 1), elsewhere: p.elsewhere ? 1 : 0, gone: p.gone ? 1 : 0,
});
const cleanEx = e => e?.off && !e.who ? { off: 1 } : { ...(e.off ? { off: 1 } : {}), on: date(e.on), who: id(e.who), start: time(e.start), end: time(e.end), shift: one(e.shift, SHIFTS), note: tidy(e.note, 200), with: heads(e.with) };
const awake = m => Math.min(24, Math.max(0, Math.round((Number(m?.wake) || 0) * 60) / 60));
const cleanCheck = c => ({ id: id(c.id), who: id(c.who), on: date(c.on), sum: money(c.sum), no: tidy(c.no, 20), lines: (Array.isArray(c.lines) ? c.lines : []).slice(0, 250).map(l => ({ v: id(l?.v), d: date(l?.d), on: date(l?.on), start: time(l?.start), end: time(l?.end), shift: one(l?.shift, SHIFTS), wake: awake(l), sum: money(l?.sum) })).filter(l => l.v && l.d) });
const slept = m => { if (!Array.isArray(m?.slept)) return null; const all = m.slept.slice(0, 9).map(s => [time(s?.[0]), time(s?.[1])]); return !all.length ? all : all[0][0] && all[0][1] ? all.filter(s => s[0] && s[1]) : null; };
const dids = m => [...new Set((Array.isArray(m?.did) ? m.did : []).map(id).filter(Boolean))].slice(0, 20);
const cleanMark = m => { const late = Math.min(600, Math.max(0, m?.late | 0)), said = tidy(m?.said, 300); const nap = slept(m), did = dids(m); return did.length || late || m?.star || said || nap || m?.set || awake(m) ? { ...(m.set ? { set: 1 } : {}), ...(late ? { late } : {}), ...(m.star ? { star: 1 } : {}), ...(said ? { said } : {}), ...(did.length ? { did } : {}), ...(nap ? { slept: nap, ...(m.guess ? { guess: 1 } : {}) } : awake(m) ? { wake: awake(m) } : {}) } : null; };
const nightOnly = m => cleanMark({ did: m?.did, slept: m?.slept, guess: m?.guess, wake: m?.wake }); // what's left when somebody else took the visit: late, a star and the words were about the first one; his sleep and the checkoffs are about him
const cleanVisit = v => {
  const every = [0, 1, 2, 3, 4, 'month'].includes(v.every) ? v.every : 0, days = [...new Set((Array.isArray(v.days) ? v.days : []).filter(d => Number.isInteger(d) && d >= 0 && d < 7))].sort();
  const out = { id: id(v.id), who: id(v.who), date: date(v.date), start: time(v.start), end: time(v.end), shift: one(v.shift, SHIFTS), note: tidy(v.note, 200), with: heads(v.with), every, days: [], until: '', ex: {}, marks: {} };
  for (const [d, m] of Object.entries(v.marks || {}).slice(-1500)) { const c = isDate(d) && cleanMark(m); if (c) out.marks[d] = c; }
  if (every) { out.days = days.length ? days : [weekday(num(out.date || '2026-01-01'))]; if (every === 'month') { out.days = out.days.slice(0, 1); out.nth = [1, 2, 3, 4, 5].includes(v.nth) ? v.nth : nthOf(out.date || '2026-01-01'); } out.until = date(v.until); for (const [d, e] of Object.entries(v.ex || {}).slice(-400)) if (isDate(d) && e) out.ex[d] = cleanEx(e); }
  return out;
};
const cleanAway = a => { const from = date(a.from), to = date(a.to); return { id: id(a.id), from, to: to && num(to) - num(from) < 120 && to >= from ? to : from, name: tidy(a.name, 60), who: heads(a.who) }; };

/* ---- reading the calendar ---- */
export const blank = () => ({ people: [], visits: [], away: [], checks: [], ticks: [], log: [], n: 0 });
export const personOf = (state, who) => state.people.find(p => p.id === who);
export const titleOf = p => p ? p.name || p.job || 'Someone' : 'Someone';
export const unsure = (v, today) => v.every === 'month' && !v.changed && !v.set && !v.off && v.on >= today; // a month's visit still on the usual day, that nobody has settled
export const nthOf = d => Math.min(5, Math.ceil(+d.slice(8) / 7)); // which one of its weekday in the month; from the 29th on it's the last
const falls = (v, n) => v.days.includes(weekday(n)) && (v.every === 'month' ? v.nth === 5 ? iso(n + 7).slice(0, 7) !== iso(n).slice(0, 7) : nthOf(iso(n)) === v.nth : ((sunday(n) - sunday(num(v.date))) / 7) % v.every === 0) && n >= num(v.date) && (!v.until || n <= num(v.until));
// How a night divides, from the times he slept: hours asleep and awake, and whether a time falls outside the visit, where it doesn't count.
export function nightSplit(v, naps) {
  const all = hours(v) * 60, a = mins(v.start); let out = false;
  const part = ([f, t]) => { let x = (mins(f) - a + 1440) % 1440, y = (mins(t) - a + 1440) % 1440; if (f === t) return all === 1440 && x === 0 ? [0, all] : [0, 0]; if (x >= all || y > all) out = true; if (y <= x) { if (x >= all) x = 0; else y = all; } return [Math.min(x, all), Math.min(y, all)]; };
  if (!naps?.length) return { asleep: 0, awake: all / 60, out };
  const [[from, to], ...ups] = naps.filter(s => s[0] && s[1]).map(part), down = new Uint8Array(1441); down.fill(1, from, to); for (const [x, y] of ups) down.fill(0, x, y);
  const h = down.reduce((n, x) => n + x, 0) / 60; return { asleep: h, awake: all / 60 - h, out };
}
// Nobody has said yet when he slept: a guess (Mat, 2026-12-26), the times of the last night they did, or else 10 to 6, within the visit's own hours.
export function clipNap(v, [f, t]) { // kept within the visit's own hours
  const all = hours(v) * 60, a = mins(v.start), at = t => { const m = (mins(t) - a + 1440) % 1440; return m <= all ? m : m > (all + 1440) / 2 ? 0 : all; }, x = at(f); let y = at(t); if (y < x || y === 0 && f !== t) y = all; return [clock(a + x), clock(a + y)];
}
export function guessNap(state, v) {
  let last = '', nap = ['22:00', '06:00']; if (!v.start || !v.end) return null;
  for (const x of state.visits) for (const [d, m] of Object.entries(x.marks || {})) if (m.slept?.length && m.slept[0][0] !== m.slept[0][1] && d < v.on && d > last) { last = d; nap = m.slept[0]; }
  return [clipNap(v, nap)];
}
const guessed = (state, x) => { if (x.shift !== 'night' || x.slept || x.wake) return x; const nap = guessNap(state, x); return nap ? { ...x, slept: nap, guess: 1, auto: 1, wake: nightSplit(x, nap).awake } : x; };
export const sleepText = naps => !naps.length || naps[0][0] === naps[0][1] ? 'he’s awake all night' : `he’s asleep ${timeText({ start: naps[0][0], end: naps[0][1] })}${naps.length > 1 ? ', up ' + and(naps.slice(1).map(([start, end]) => timeText({ start, end }))) : ''}`;
const shown = (v, day, e) => { const x = planned(v, day, e); if (x.slept && x.start && x.end) x.wake = nightSplit(x, x.slept).awake; return x; };
const planned = (v, day, e) => ({ id: v.id, key: day, on: day, who: v.who, start: v.start, end: v.end, shift: v.shift, note: v.note, with: v.with, every: v.every, off: 0, changed: 0, was: '', late: 0, star: 0, said: '', did: [], slept: null, guess: 0, auto: 0, set: 0, ...v.marks?.[day], ...(e ? e.off && !e.who ? { off: 1 } : { ...e, on: e.on || day, changed: 1, was: e.who !== v.who ? v.who : '' } : {}), wake: v.marks?.[day]?.wake || 0 });
const order = v => mins(v.start) ?? { day: 540, eve: 1050, night: 1200 }[v.shift];
// Everything from one day to another, in order. key is the day it belongs to in its routine, on the day it happens.
export function happening(state, from, to) {
  const a = num(from), b = num(to), out = [];
  for (const v of state.visits) {
    if (!v.date) continue;
    if (!v.every) { if (v.date >= from && v.date <= to) out.push(guessed(state, shown(v, v.date))); continue; }
    for (let n = Math.max(a, num(v.date)); n <= b; n++) if (falls(v, n)) { const d = iso(n), e = v.ex[d]; if (!e?.on || e.on === d) out.push(guessed(state, shown(v, d, e))); }
    for (const [d, e] of Object.entries(v.ex)) if (e.on && e.on !== d && e.on >= from && e.on <= to && falls(v, num(d))) out.push(guessed(state, shown(v, d, e))); // moved here from another day
  }
  return out.sort((x, y) => x.on < y.on ? -1 : x.on > y.on ? 1 : order(x) - order(y) || (x.id < y.id ? -1 : 1));
}
export const nextDay = v => v.shift === 'night' ? !v.end || !v.start || mins(v.end) <= mins(v.start) : !!v.end && !!v.start && mins(v.end) <= mins(v.start);
// When it starts and ends, in minutes from midnight at the start of `day` 0. An overnight with no hours written down is taken as 8 to 8.
export function span(v) {
  const base = num(v.on) * 1440, s = mins(v.start) ?? (v.shift === 'night' ? 1200 : null); if (s === null) return null;
  const e = mins(v.end) ?? (v.shift === 'night' ? 480 : null);
  return { from: base + s, to: e === null ? base + s + 60 : base + e + (nextDay({ ...v, start: clock(s), end: clock(e) }) ? 1440 : 0), open: !v.end && v.shift !== 'night' };
}
export const hours = v => { if (!v.start || !v.end) return null; const s = span(v); return (s.to - s.from) / 60; };
// Who's there at this moment, and who's next. now: { date, min }
export function around(state, now) {
  const at = num(now.date) * 1440 + now.min, all = happening(state, iso(num(now.date) - 1), iso(num(now.date) + 60)).filter(v => !v.off).map(v => { const s = span(v); return { v, s: s && { ...s, from: s.from + v.late } }; }); // running late: not there yet
  return {
    here: all.filter(({ s }) => s && s.from <= at && at < s.to).map(x => x.v),
    next: (all.find(({ v, s }) => s ? s.from > at : v.on > now.date) || {}).v || null,
  };
}
// A day ahead without anybody to help: a nurse or a doctor's visit doesn't count, one of us or family does. all: that day's visits.
export const nobodyOn = (state, day, all, today) => day >= today && !!state.visits.length && !all.some(v => !v.off && (FACE.test(v.who) || ['helper', 'family'].includes(personOf(state, v.who)?.kind)));
export const awayOn = (state, day) => state.away.filter(a => a.from && a.from <= day && day <= a.to);

/* ---- pay ---- */
export const payOn = (p, day) => (p?.pay || []).filter(r => !r.from || r.from <= day).at(-1) || null;
export const paid = p => p?.kind === 'helper' && (p.pay || []).some(r => r.rate || r.night || r.awake);
// How one visit's pay is worked out. parts: [{ h, rate, how }] (no h: a flat price for the night). sum null: something is missing, and need says what:
// better not counted than wrong. An overnight has hours asleep and hours awake (v.wake), each at its own rate. Awake is the usual rate by the hour unless it has its own; with no rate for asleep either, it's all paid like the day.
export function reckon(p, v) {
  const r = payOn(p, v.on), h = hours(v); if (!r || v.off) return { sum: 0, parts: [], need: 'rate' };
  const parts = [], lack = need => ({ sum: null, parts: [], need });
  if (v.shift === 'night' && (r.night || r.awake)) {
    const up = h === null ? v.wake || 0 : Math.min(v.wake || 0, h), flat = r.by === 'night';
    if (h === null && !flat) return lack('hours');
    if (h === null || h > up) { if (!r.night) return lack('asleep'); parts.push(flat ? { rate: r.night, how: 'night' } : { h: h - up, rate: r.night, how: 'asleep' }); } else if (flat && r.night) parts.push({ rate: r.night, how: 'night' });
    if (up && !(flat && !r.awake && v.auto)) { if (!(r.awake || r.rate)) return lack('awake'); parts.push({ h: up, rate: r.awake || r.rate, how: 'awake' }); }
  } else { if (!r.rate) return lack('rate'); if (h === null) return lack('hours'); parts.push({ h, rate: r.rate, how: '' }); }
  return { sum: Math.round(parts.reduce((n, x) => n + (x.h ?? 1) * x.rate, 0) * 100) / 100, parts, need: '' };
}
export const cost = (p, v) => reckon(p, v).sum;
// Who is owed what: every visit up to today that no check covers yet, so it doesn't matter which day they're paid. Only helpers are paid; nurses, doctors and family never are, nor a helper somebody else pays (an agency).
export const owed = (state, today) => unpaid(state, iso(num(today) - 200), today);
function unpaid(state, from, to) {
  const done = new Set((state.checks || []).flatMap(c => c.lines.map(l => `${c.who}|${l.v}|${l.d}`))), rows = new Map();
  for (const v of happening(state, from, to)) {
    const p = personOf(state, v.who); if (v.off || !p || p.elsewhere || p.kind !== 'helper' || done.has(`${p.id}|${v.id}|${v.key}`)) continue;
    const r = rows.get(p.id) || { p, lines: [] }; rows.set(p.id, r); r.lines.push({ v, ...reckon(p, v) });
  }
  return [...rows.values()];
}
// What the rest of this week will come to if everybody comes as the calendar has it, Sunday to Saturday like the calendar. On a Saturday it's the week after.
export function ahead(state, today) {
  const from = iso(num(today) + 1), to = iso(num(from) + 6 - weekday(num(from)));
  return { from, to, next: weekday(num(from)) === 0, rows: unpaid(state, from, to).map(r => ({ ...r, sum: Math.round(r.lines.reduce((n, l) => n + (l.sum || 0), 0) * 100) / 100, lack: r.lines.filter(l => l.sum === null || l.need).length })) };
}
export function payFor(state, from, to, today) {
  const rows = new Map();
  for (const v of happening(state, from, to)) {
    const p = personOf(state, v.who); if (v.off || p?.kind !== 'helper') continue;
    const r = rows.get(p.id) || { p, hours: 0, nights: 0, visits: 0, cost: 0, sofar: 0, unknown: 0 }, c = cost(p, v), h = hours(v); rows.set(p.id, r);
    r.visits++; if (v.shift === 'night') r.nights++; r.hours += h || 0; if (c === null) r.unknown++; else { r.cost += c; if (v.on < today) r.sofar += c; } // today counts once it's over
  }
  return [...rows.values()].sort((a, b) => b.cost - a.cost || b.hours - a.hours);
}

/* ---- in words ---- */
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayName = d => DAYS[weekday(num(d))], monthName = d => MONTHS[+d.slice(5, 7) - 1], monthDay = d => monthName(d).slice(0, 3) + ' ' + +d.slice(8);
export const dayText = d => `${dayName(d).slice(0, 3)}, ${monthDay(d)}`;
export const and = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
export const hourText = (t, bare) => { const m = mins(t), h = Math.floor(m / 60), q = m % 60; return (h % 12 || 12) + (q ? ':' + String(q).padStart(2, '0') : '') + (bare ? '' : h < 12 ? ' AM' : ' PM'); };
export function timeText(v) {
  if (!v.start && !v.end) return v.shift === 'night' ? 'Overnight' : v.shift === 'eve' ? 'Evening' : FACE.test(v.who) ? 'All day' : 'Time not set';
  if (!v.start) return 'Until ' + hourText(v.end);
  if (!v.end) return hourText(v.start);
  return `${hourText(v.start, !nextDay(v) && (v.start < '12:00') === (v.end < '12:00'))} – ${hourText(v.end)}`;
}
export const cash = n => '$' + n.toLocaleString('en-US', n % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {}), hoursText = h => `${+h.toFixed(2)} hr`;
// The amount as it's written out on a check.
export function inWords(sum) {
  const small = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const under = n => [n >= 100 ? small[Math.floor(n / 100)] + ' hundred' : '', n % 100 < 20 ? small[n % 100] : tens[Math.floor(n % 100 / 10)] + (n % 10 ? '-' + small[n % 10] : '')].filter(Boolean).join(' ');
  const c = Math.round(sum * 100), d = Math.floor(c / 100), words = [d >= 1000 ? under(Math.floor(d / 1000)) + ' thousand' : '', under(d % 1000)].filter(Boolean).join(' ') || 'zero';
  return `${words[0].toUpperCase()}${words.slice(1)} and ${String(c % 100).padStart(2, '0')}/100`;
}
export const lateText = m => m % 60 ? m > 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min` : m === 60 ? 'an hour' : `${m / 60} hours`;
export const daysText = days => days.length === 7 ? 'every day' : days.join() === '1,2,3,4,5' ? 'Monday to Friday' : days.length === 1 ? DAYS[days[0]] + 's' : and(days.map(d => DAYS[d].slice(0, 3)));
export const routineText = v => v.every === 'month' ? `monthly, around the ${['first', 'second', 'third', 'fourth', 'last'][v.nth - 1]} ${DAYS[v.days[0]]}` : (v.every > 1 ? `Every ${v.every} weeks, ` : '') + daysText(v.days);
const named = (state, who, ours) => FACE.test(who) ? ours[who] || 'One of us' : titleOf(personOf(state, who));

/* ---- changing it ---- */
const put = (list, x) => { const i = list.findIndex(y => y.id === x.id); return i < 0 ? [...list, x] : list.map((y, n) => n === i ? x : y); };
// One day of a map set, or taken out.
const only = (map, d, x) => { const { [d]: _, ...rest } = map || {}; return x ? { ...rest, [d]: x } : rest; };
// A single day of a routine as it should be written: nothing at all when it's just the usual.
const PLAN = ['who', 'start', 'end', 'shift', 'note'], asUsual = (v, d, e) => !e || !e.off && (!e.on || e.on === d) && PLAN.every(k => (e[k] || '') === (v[k] || '')) && same(e.with, v.with) ? null : e;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// From one day on a routine is different: the old one ends the day before and a new one starts, or takes its place if it hadn't started. What's written down for single days ahead goes along.
// rest: an id for a routine with the weekdays the new one doesn't take. Without it they end.
function onward(state, v, d, next, rest) {
  const days = v.days.filter(x => !next.days.includes(x)), first = d <= v.date, other = next.who !== v.who; if (!days.length) rest = ''; if (first && !rest) next = { ...next, id: v.id };
  if (rest === next.id || state.visits.some(x => x !== v && (x.id === next.id || x.id === rest)) || !first && next.id === v.id) return null;
  const theirs = k => rest && days.includes(weekday(num(k))), pick = (map, ok, make = x => x) => Object.fromEntries(Object.entries(map || {}).filter(([k]) => k >= d && ok(k)).map(([k, x]) => [k, make(x, k)]).filter(([, x]) => x));
  next.ex = pick(v.ex, k => k !== d && !theirs(k), (e, k) => asUsual(next, k, other && e.who === v.who ? { ...e, who: next.who } : e)); next.marks = pick(v.marks, k => !theirs(k), m => other ? nightOnly(m) : m);
  const kept = rest ? { ...v, id: first ? v.id : rest, date: d, days, ex: pick(v.ex, theirs), marks: pick(v.marks, theirs) } : null;
  state.visits = first ? [...put(state.visits, kept || next), ...(kept ? [next] : [])] : [...put(state.visits, { ...v, until: iso(num(d) - 1) }), ...(kept ? [kept] : []), next];
  const onto = l => l.v === v.id && l.d >= d ? { ...l, v: theirs(l.d) ? kept.id : next.id } : l; state.checks = state.checks.map(c => c.lines.some(l => !same(onto(l), l)) ? { ...c, lines: c.lines.map(onto) } : c); // what was paid stays paid
  return { next, kept };
}
// Somebody no longer comes on a weekday: from d on, they leave whatever else has them there that part of the day (or the whole day, once nothing regular is left on it):
// single visits, routines that are only finishing, and days they took over from somebody else. Never an overnight, a monthly visit, or one with something written on it.
function takeOff(state, who, d, { day, shift }) {
  const on = k => k >= d && weekday(num(k)) === day, left = state.visits.some(v => v.who === who && v.every === 1 && !v.until && v.shift !== 'night' && v.days.includes(day)), hit = x => x.shift !== 'night' && (!left || x.shift === shift);
  state.visits = state.visits.filter(v => v.who !== who || v.every || !on(v.date) || !hit(v) || Object.keys(v.marks || {}).length).map(v => {
    if (!v.every) return v; const ex = { ...v.ex };
    for (const [k, e] of Object.entries(ex)) if (e.who === who && !e.off && v.who !== who && on(e.on || k) && hit(e)) ex[k] = { ...e, off: 1 };
    if (v.who === who && v.every === 1 && v.until && v.days.includes(day) && hit(v)) for (let n = Math.max(num(d), num(v.date)); n <= num(v.until); n++) { const k = iso(n), e = ex[k]; if (weekday(n) === day && falls(v, n) && (!e?.who || e.who === who)) ex[k] = e?.who ? { ...e, off: 1 } : { off: 1 }; }
    return same(ex, v.ex || {}) ? v : { ...v, ex };
  });
}
const LISTS = ['people', 'visits', 'away', 'checks', 'ticks'];
// What undoes the step from one state to the next: what was there before, and what wasn't. byDay: only single days of routines changed, so only
// those days are put back, and taking back one Monday doesn't depend on the other Mondays.
function undoing(before, after, byDay) {
  const undo = { out: {} };
  for (const k of LISTS) { const had = new Set(before[k].map(x => x.id)); undo[k] = before[k].filter(x => !after[k].includes(x)); undo.out[k] = after[k].filter(x => !had.has(x.id)).map(x => x.id); }
  if (byDay) {
    undo.days = [];
    for (const v of undo.visits.filter(v => v.every)) { const now = after.visits.find(x => x.id === v.id); for (const d of new Set([v, now].flatMap(x => [...Object.keys(x.ex), ...Object.keys(x.marks || {})]))) if (!same(v.ex[d], now.ex[d]) || !same(v.marks?.[d], now.marks?.[d])) undo.days.push({ id: v.id, date: d, ex: v.ex[d] || null, mark: v.marks?.[d] || null }); }
    undo.visits = undo.visits.filter(v => !v.every);
  }
  return undo;
}
const touched = u => [...LISTS.flatMap(k => [...(u[k] || []).map(x => x.id), ...(u.out[k] || [])]), ...(u.days || []).map(d => d.id + '#' + d.date)], clash = (a, b) => a === b || a.startsWith(b + '#') || b.startsWith(a + '#');
// A change can be taken back while nothing newer has built on it.
export function canUndo(state, l) {
  if (!l?.undo || l.undone) return false;
  const mine = touched(l.undo); return !state.log.some(x => x.n > l.n && !x.undone && !x.back && (!x.undo || touched(x.undo).some(i => mine.some(m => clash(i, m)))));
}
// Changes `state` in place. op.by: which of us, op.t: when. ours: our names, for the words in the log.
export function apply(state, op, ours = {}) {
  state.checks ||= []; state.ticks ||= []; const before = { ...state }, n = state.n, byDay = ['day', 'mark', 'swap'].includes(op.op) && !op.always || op.op === 'undo' && !!state.log.find(l => l.at === Number(op.of) && l.who === op.whose)?.undo?.days; change(state, op, ours);
  if (state.n !== n) state.log = state.log.map(l => l.n === state.n ? { ...l, undo: undoing(before, state, byDay) } : l.undo && l.n <= state.n - 60 ? (({ undo, ...rest }) => rest)(l) : l);
}
function change(state, op, ours) {
  const at = Number(op.t) || 0, by = FACE.test(op.by) ? op.by : '';
  const note = (what, text, day = '', of = '') => {
    if (state.log.some(l => l.at === at && l.who === by && l.what === what && l.id === of)) return; // sent twice on a weak signal
    state.n = (state.n || 0) + 1; state.log = [...state.log, { n: state.n, at, who: by, what, text, date: day, id: of }].slice(-120);
  };
  const tell = (v, day) => `${named(state, v.who, ours)}, ${v.every && !day ? routineText(v) : dayText(day || v.date)}, ${timeText(v)}`;
  switch (op.op) {
    case 'person': {
      const was = personOf(state, id(op.p?.id)); if (op.some && !was) return; const p = cleanPerson(op.some ? { ...was, ...op.p } : op.p || {}); if (!p.id || FACE.test(p.id) || !(p.name || p.job) || was && same(p, cleanPerson(was)) || (!was && state.people.length > 200)) return;
      state.people = put(state.people, p); note(was ? 'Changed' : 'Added', titleOf(p) + (was ? '’s card' : ''), '', p.id); return;
    }
    case 'leave': { // no longer comes: their card and what's still ahead go, what's past stays
      const p = personOf(state, id(op.id)), day = date(op.date); if (!p || p.gone || !day) return;
      state.people = put(state.people, { ...p, gone: 1 }); const last = iso(num(day) - 1);
      state.visits = state.visits.filter(v => v.who !== p.id || v.date < day).map(v => {
        if (!v.every) return v;
        if (v.who === p.id) return !v.until || v.until > last ? { ...v, until: last } : v;
        const ex = Object.fromEntries(Object.entries(v.ex).filter(([d, e]) => e.who !== p.id || (e.on || d) < day)); return same(ex, v.ex) ? v : { ...v, ex };
      });
      note('Removed', titleOf(p), '', p.id); return;
    }
    case 'visit': {
      const was = state.visits.find(x => x.id === id(op.v?.id)), v = cleanVisit({ ...op.v, marks: was?.marks }); if (!v.id || !v.who || !v.date || was && same(v, cleanVisit(was)) || (!was && state.visits.length > 8000)) return;
      if (was && !v.every && was.who !== v.who && v.marks[was.date]) v.marks = only(v.marks, was.date, nightOnly(v.marks[was.date]));
      if (v.every === 'month' && was?.every !== 'month') v.marks = { ...v.marks, [v.date]: { ...v.marks[v.date], set: 1 } }; // the first one is on the day picked, for sure
      state.visits = put(state.visits, v); if (was && !v.every && was.date !== v.date && v.marks[was.date]) v.marks = { [v.date]: v.marks[was.date] }; note(was ? 'Changed' : 'Added', tell(v), v.every ? '' : v.date, v.id); return;
    }
    case 'day': { // one day of a routine: different, off, or (no ex) back to usual
      const v = state.visits.find(x => x.id === id(op.id)), d = date(op.date); if (!v?.every || !d || !falls(v, num(d))) return;
      const was = v.ex[d], given = op.ex ? cleanEx(op.ex.off && was?.who ? { ...was, off: 1 } : op.ex) : null; if (given && !given.off && !given.who) return;
      const ex = asUsual(v, d, given), other = shown(v, d, ex).who !== shown(v, d, was).who, now = { ...v, ex: only(v.ex, d, ex), ...(other ? { marks: only(v.marks, d, nightOnly(v.marks?.[d])) } : {}) }; if (same(ex, was || null)) return;
      state.visits = put(state.visits, now); const s = shown(now, d, ex);
      note(ex?.off ? 'Removed' : ex && !was?.off ? 'Changed' : 'Coming', tell(s, s.on) + (s.was ? `, instead of ${named(state, s.was, ours)}` : ''), s.on, v.id + d); return;
    }
    case 'tick': { // a checkoff is added, or goes from the list. gone: what was checked before keeps its name
      const x = { id: id(op.x?.id), name: tidy(op.x?.name, 24), ...(op.x?.gone ? { gone: 1 } : {}) }, was = state.ticks.find(y => y.id === x.id), here = state.ticks.filter(y => !y.gone && y.id !== x.id);
      if (!x.id || !x.name || was && same(was, x) || !x.gone && (here.length >= 12 || here.some(y => y.name.toLowerCase() === x.name.toLowerCase()))) return;
      state.ticks = put(state.ticks, x); note(x.gone ? 'Removed' : 'Added', `the checkoff ${x.name}`, '', x.id); return;
    }
    case 'mark': { // what happened that day: late, star, said or wake, one at a time
      const v = state.visits.find(x => x.id === id(op.id)), d = date(op.date), k = one(op.k, ['late', 'star', 'said', 'wake', 'slept', 'set', 'did']); if (!v || !d || (v.every ? !falls(v, num(d)) : d !== v.date)) return;
      const was = v.marks?.[d] || null, tick = k === 'did' ? state.ticks.find(x => x.id === id(op.tick)) : null; if (k === 'did' && !tick) return; const m = cleanMark({ ...was, [k]: k === 'did' ? op.to ? [...dids(was), tick.id] : dids(was).filter(x => x !== tick.id) : op.to, ...(k === 'slept' ? { guess: op.guess ? 1 : 0 } : {}) }); if (same(m, was)) return;
      state.visits = put(state.visits, { ...v, marks: only(v.marks, d, m) }); const s = shown(v, d, v.ex[d]), who = `${named(state, s.who, ours)}, ${dayText(s.on)}`;
      if (tick) { note(op.to ? 'Checked' : 'Unchecked', `${who}: ${tick.name}`, s.on, v.id + d + k + tick.id); return; } note(k === 'set' ? 'Date set' : k === 'late' ? m?.late ? 'Late' : 'On time after all' : k === 'wake' || k === 'slept' ? 'Overnight' : k === 'star' ? m?.star ? 'Star' : 'Star taken off' : 'Note', k === 'late' && m?.late ? `${who}, about ${lateText(m.late)}${s.start ? `, so ${hourText(clock(mins(s.start) + m.late))}` : ''}` : k === 'said' && m?.said ? `${who}: ${tidy(m.said, 90)}` : k === 'slept' ? `${who}, ${m?.guess ? 'a guess: ' : ''}${sleepText(m?.slept || [])}` : k === 'wake' ? `${who}, ${m?.wake ? 'he’s awake ' + hoursText(m.wake) : 'he’s asleep all night'}` : who, s.on, v.id + d + k); return;
    }
    case 'swap': { // two people trade places, for those days only. a, b: { id, date }. always: from now on, each on the other's weekday; ids: four, for the routines that makes
      const [a, b] = [op.a, op.b].map(x => { const v = state.visits.find(y => y.id === id(x?.id)), d = date(x?.date); return v && d && (v.every ? falls(v, num(d)) : d === v.date) ? { v, d, s: shown(v, d, v.ex[d]) } : null; });
      if (!a || !b || a.s.off || b.s.off || a.s.who === b.s.who) return;
      if (op.always) {
        const ids = (Array.isArray(op.ids) ? op.ids : []).map(id); if (a.v.id === b.v.id || !a.v.every && !b.v.every || new Set(ids).size !== 4 || ids.some(i => !i || state.visits.some(x => x.id === i))) return;
        for (const [x, who, n] of [[a, b.s.who, 0], [b, a.s.who, 2]]) {
          if (!x.v.every) state.visits = put(state.visits, { ...x.v, who, marks: only(x.v.marks, x.d, nightOnly(x.v.marks?.[x.d])) });
          else if (who === x.v.who) state.visits = put(state.visits, { ...x.v, ex: only(x.v.ex, x.d, null) }); // it was theirs already, somebody stood in
          else onward(state, x.v, x.d, cleanVisit({ ...x.v, id: ids[n], who, date: x.d, days: [weekday(num(x.d))], ex: {}, marks: {} }), ids[n + 1]);
        }
        const now = (who, x) => `${named(state, who, ours)}, ${x.v.every ? routineText({ ...x.v, days: [weekday(num(x.d))] }) : dayText(x.s.on)}, ${timeText(x.v)}`; note('Swapped', `from now on ${now(b.s.who, a)}, and ${now(a.s.who, b)}`, a.s.on, a.v.id + a.d + b.v.id + b.d); return;
      }
      for (const [x, y] of [[a, b], [b, a]]) {
        const v = state.visits.find(z => z.id === x.v.id), marks = only(v.marks, x.d, nightOnly(v.marks?.[x.d])); // late or a star was about the one who isn't coming now
        state.visits = put(state.visits, v.every ? { ...v, marks, ex: only(v.ex, x.d, asUsual(v, x.d, cleanEx({ ...x.s, who: y.s.who }))) } : { ...v, marks, who: y.s.who });
      }
      const at = (who, s) => `${named(state, who, ours)}, ${dayText(s.on)}, ${timeText(s)}`; note('Swapped', `${at(b.s.who, a.s)}, and ${at(a.s.who, b.s)}`, a.s.on, a.v.id + a.d + b.v.id + b.d); return;
    }
    case 'from': { // from one day on it's different. rest: an id, when somebody else took only some of the weekdays and whoever came before keeps the others
      const v = state.visits.find(x => x.id === id(op.id)), d = date(op.date), next = cleanVisit({ ...op.v, date: op.date }); if (!v?.every || !d || !next.id || !next.who || d <= v.date && v.who === next.who) return;
      const got = onward(state, v, d, next, id(op.rest)); if (!got) return;
      note('Changed', `${tell(got.next)}, from ${dayText(d)} on${got.kept ? `. ${named(state, v.who, ours)} keeps ${daysText(got.kept.days)}` : ''}`, d, got.next.id); return;
    }
    case 'week': { // somebody's regular week, from one day on. parts: some weekdays of a routine get other hours (from), are new (no from), or go (off). A routine of somebody else's in from: they take those days over
      const who = id(op.who), d0 = date(op.date), live = new Map(), offs = [], was = JSON.stringify(state.visits); if (!who || !d0) return;
      for (const p of (Array.isArray(op.parts) ? op.parts : []).slice(0, 30)) {
        const from = id(p.from), v = from ? state.visits.find(x => x.id === (live.get(from) || from)) : null, old = from ? null : state.visits.find(x => x.id === id(p.id)); if (from && !v?.every || old?.every) continue;
        const d = v && v.date > d0 ? v.date : d0, next = cleanVisit({ ...(p.off ? v : p.v), id: p.id, who: p.off ? v.who : who, date: d, every: 1, days: p.days, until: p.off ? v.until : '', ex: {}, marks: old?.marks || {} }); if (!next.id || !next.days.length || state.visits.length > 8000) continue;
        // The same visit, put in by hand for one of those days before, would only show twice.
        if (!p.off) state.visits = state.visits.filter(x => x.every || x.who !== who || x.id === next.id || x.date < d || !next.days.includes(weekday(num(x.date))) || x.start !== next.start || x.end !== next.end || x.note || Object.keys(x.marks || {}).length);
        if (!v) { state.visits = put(state.visits, next); continue; }
        const got = onward(state, v, d, next, id(p.rest)); if (!got) continue; if (got.kept) live.set(from, got.kept.id); const own = v.ex?.[d];
        // A single day already given to somebody else, or called off, stays that way: this is about the regular days only.
        if (p.off && v.who === who) offs.push(...next.days.map(day => ({ day, shift: v.shift })));
        if (!p.off) { if (own && next.days.includes(weekday(num(d))) && own.who !== who && (own.who || v.who === who)) got.next.ex = { ...got.next.ex, [d]: own }; continue; }
        state.visits = state.visits.filter(x => x !== got.next); for (const [k, e] of Object.entries(v.ex || {})) if (k >= d && next.days.includes(weekday(num(k))) && e.who && e.who !== v.who) { const one = cleanVisit({ ...e, id: next.id + k.slice(5).replace('-', ''), date: e.on || k, every: 0, marks: v.marks?.[k] ? { [e.on || k]: v.marks[k] } : {} }); if (one.id) state.visits = put(state.visits, one); }
      }
      for (const o of offs) takeOff(state, who, d0, o);
      if (JSON.stringify(state.visits) === was) return; const all = state.visits.filter(v => v.who === who && v.every && !v.until).sort((a, b) => a.days[0] - b.days[0]);
      note('Changed', `${named(state, who, ours)}, regular days from ${dayText(d0)} on: ${all.map(v => `${routineText(v)}, ${timeText(v)}`).join('; ') || 'none'}`, d0, who + 'week'); return;
    }
    case 'stop': { // a routine ends. until: its last day
      const v = state.visits.find(x => x.id === id(op.id)), d = date(op.until); if (!v?.every || !d || v.until && v.until <= d) return;
      const left = { ...v, until: d }, came = d >= v.date && happening({ ...state, visits: [left] }, v.date, iso(num(d) + 7)).some(x => !x.off); // never once came: it was a mistake, so nothing of it stays
      state.visits = came ? put(state.visits, left) : state.visits.filter(x => x !== v); note('Stopped', tell(v), '', v.id); return;
    }
    case 'drop': {
      const v = state.visits.find(x => x.id === id(op.id)); if (!v) return;
      state.visits = state.visits.filter(x => x !== v); note('Removed', tell(v), v.every ? '' : v.date, v.id); return;
    }
    case 'away': {
      const a = cleanAway(op.a || {}), was = state.away.find(x => x.id === a.id); if (!a.id || !a.from || same(a, was) || (!was && state.away.length > 300)) return;
      state.away = put(state.away, a); note(was ? 'Changed' : 'Added', `${a.name || 'Getaway'}, ${a.from === a.to ? dayText(a.from) : monthDay(a.from) + ' to ' + monthDay(a.to)}`, a.from, a.id); return;
    }
    case 'pay': { // a check was written. Both of us at once: the first one counts
      const c = cleanCheck(op.c || {}), p = personOf(state, c.who); if (!c.id || !p || !c.on || !c.sum || !c.lines.length || state.checks.length > 4000 || state.checks.some(x => x.id === c.id || x.who === c.who && x.lines.some(l => c.lines.some(m => m.v === l.v && m.d === l.d)))) return;
      state.checks = [...state.checks, c]; note('Paid', `${titleOf(p)}, ${cash(c.sum)}${c.no ? ', check ' + c.no : ''}`, c.on, c.id); return;
    }
    case 'unpay': {
      const c = state.checks.find(x => x.id === id(op.id)); if (!c) return;
      state.checks = state.checks.filter(x => x !== c); note('Not paid after all', `${titleOf(personOf(state, c.who))}, ${cash(c.sum)}`, c.on, c.id); return;
    }
    case 'home': {
      const a = state.away.find(x => x.id === id(op.id)); if (!a) return;
      state.away = state.away.filter(x => x !== a); note('Removed', `${a.name || 'Getaway'}, ${monthDay(a.from)}`, a.from, a.id); return;
    }
    case 'undo': { // of, whose: which line of the log
      const l = state.log.find(l => l.at === Number(op.of) && l.who === op.whose); if (!canUndo(state, l)) return;
      for (const k of LISTS) if (l.undo[k]) state[k] = l.undo[k].reduce(put, state[k].filter(x => !l.undo.out[k].includes(x.id)));
      for (const { id: i, date: d, ex, mark } of l.undo.days || []) { const v = state.visits.find(x => x.id === i); if (v) state.visits = put(state.visits, { ...v, ex: only(v.ex, d, ex), marks: only(v.marks, d, mark) }); }
      state.log = state.log.map(x => x === l ? (({ undo, ...rest }) => ({ ...rest, undone: 1 }))(l) : x);
      note(l.back ? 'Put back' : 'Took back', l.back ? l.text : `${l.what}: ${l.text}`, l.date, l.id + l.n);
      if (!l.back) state.log = state.log.map(x => x.n === state.n ? { ...x, back: 1 } : x);
    }
  }
}
// What the one who rang has changed since they last rang (three days back at most).
export const news = (state, who, since, now = Date.now()) => state.log.filter(l => l.who === who && l.n > since && !l.undone && now - l.at < 2592e5);
