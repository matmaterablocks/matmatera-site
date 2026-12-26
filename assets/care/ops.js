// The care calendar's rules, shared by the page (so it reacts at once, even offline) and the server
// (functions/api/care.js, which has the final say). Names, numbers and notes live only in the database, never in this public repo.
// state = { people, visits, away, log, n }
//   person: { id, name, job, via, phone, note, kind, hue, look, urgent, usual, pay, gone }   pay: [{ from, rate, night, by }], the newest that has started counts
//   visit:  { id, who, date, start, end, shift, note, with, every, days, until, ex }
//     who: a person's id, or one of our two faces. every: 0 = just once, else every so many weeks on `days` (0 = Sunday).
//     No end: just an arrival time. An end at or before the start is the next morning. ex: single days that differ, { date: { off } or { on, who, start, end, shift, note, with } }
//   away:   { id, from, to, name, who }   when we are the ones who are gone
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
  pay: (Array.isArray(p.pay) ? p.pay : []).slice(-20).map(r => ({ from: date(r?.from), rate: money(r?.rate), night: money(r?.night), by: r?.by === 'hour' ? 'hour' : 'night' })).sort((a, b) => a.from < b.from ? -1 : 1), gone: p.gone ? 1 : 0,
});
const cleanEx = e => e?.off ? { off: 1 } : { on: date(e.on), who: id(e.who), start: time(e.start), end: time(e.end), shift: one(e.shift, SHIFTS), note: tidy(e.note, 200), with: heads(e.with) };
const cleanVisit = v => {
  const every = [0, 1, 2, 3, 4].includes(v.every) ? v.every : 0, days = [...new Set((Array.isArray(v.days) ? v.days : []).filter(d => Number.isInteger(d) && d >= 0 && d < 7))].sort();
  const out = { id: id(v.id), who: id(v.who), date: date(v.date), start: time(v.start), end: time(v.end), shift: one(v.shift, SHIFTS), note: tidy(v.note, 200), with: heads(v.with), every, days: [], until: '', ex: {} };
  if (every) { out.days = days.length ? days : [weekday(num(out.date || '2026-01-01'))]; out.until = date(v.until); for (const [d, e] of Object.entries(v.ex || {}).slice(-400)) if (isDate(d) && e) out.ex[d] = cleanEx(e); }
  return out;
};
const cleanAway = a => { const from = date(a.from), to = date(a.to); return { id: id(a.id), from, to: to && num(to) - num(from) < 120 && to >= from ? to : from, name: tidy(a.name, 60), who: heads(a.who) }; };

/* ---- reading the calendar ---- */
export const blank = () => ({ people: [], visits: [], away: [], log: [], n: 0 });
export const personOf = (state, who) => state.people.find(p => p.id === who);
export const titleOf = p => p ? p.name || p.job || 'Someone' : 'Someone';
const falls = (v, n) => v.days.includes(weekday(n)) && ((sunday(n) - sunday(num(v.date))) / 7) % v.every === 0 && n >= num(v.date) && (!v.until || n <= num(v.until));
const shown = (v, day, e) => ({ id: v.id, key: day, on: day, who: v.who, start: v.start, end: v.end, shift: v.shift, note: v.note, with: v.with, every: v.every, off: 0, changed: 0, was: '', ...(e ? e.off ? { off: 1 } : { ...e, on: e.on || day, changed: 1, was: e.who !== v.who ? v.who : '' } : {}) });
const order = v => mins(v.start) ?? { day: 540, eve: 1050, night: 1200 }[v.shift];
// Everything from one day to another, in order. key is the day it belongs to in its routine, on the day it happens.
export function happening(state, from, to) {
  const a = num(from), b = num(to), out = [];
  for (const v of state.visits) {
    if (!v.date) continue;
    if (!v.every) { if (v.date >= from && v.date <= to) out.push(shown(v, v.date)); continue; }
    for (let n = Math.max(a, num(v.date)); n <= b; n++) if (falls(v, n)) { const d = iso(n), e = v.ex[d]; if (!e?.on || e.on === d) out.push(shown(v, d, e)); }
    for (const [d, e] of Object.entries(v.ex)) if (e.on && e.on !== d && e.on >= from && e.on <= to && falls(v, num(d))) out.push(shown(v, d, e)); // moved here from another day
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
  const at = num(now.date) * 1440 + now.min, all = happening(state, iso(num(now.date) - 1), iso(num(now.date) + 60)).filter(v => !v.off).map(v => ({ v, s: span(v) }));
  return {
    here: all.filter(({ s }) => s && s.from <= at && at < s.to).map(x => x.v),
    next: (all.find(({ v, s }) => s ? s.from > at : v.on > now.date) || {}).v || null,
  };
}
export const awayOn = (state, day) => state.away.filter(a => a.from && a.from <= day && day <= a.to);

/* ---- pay ---- */
export const payOn = (p, day) => (p?.pay || []).filter(r => !r.from || r.from <= day).at(-1) || null;
export const paid = p => (p?.pay || []).some(r => r.rate || r.night);
// What one visit costs. null: a rate is there, but the hours aren't written down.
export function cost(p, v) {
  const r = payOn(p, v.on), h = hours(v); if (!r || v.off) return 0;
  if (v.shift === 'night' && r.night) return r.by === 'night' ? r.night : h === null ? null : h * r.night;
  return !r.rate ? 0 : h === null ? null : h * r.rate;
}
export function payFor(state, from, to, today) {
  const rows = new Map();
  for (const v of happening(state, from, to)) {
    const p = personOf(state, v.who); if (v.off || !p || p.kind === 'doctor') continue;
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
  if (!v.start && !v.end) return v.shift === 'night' ? 'Overnight' : v.shift === 'eve' ? 'Evening' : 'Time not set';
  if (!v.start) return 'Until ' + hourText(v.end);
  if (!v.end) return hourText(v.start);
  return `${hourText(v.start, !nextDay(v) && (v.start < '12:00') === (v.end < '12:00'))} – ${hourText(v.end)}`;
}
export const daysText = days => days.length === 7 ? 'every day' : days.join() === '1,2,3,4,5' ? 'Monday to Friday' : days.length === 1 ? DAYS[days[0]] + 's' : and(days.map(d => DAYS[d].slice(0, 3)));
export const routineText = v => (v.every > 1 ? `Every ${v.every} weeks, ` : '') + daysText(v.days);
const named = (state, who, ours) => FACE.test(who) ? ours[who] || 'One of us' : titleOf(personOf(state, who));

/* ---- changing it ---- */
const put = (list, x) => { const i = list.findIndex(y => y.id === x.id); return i < 0 ? [...list, x] : list.map((y, n) => n === i ? x : y); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const LISTS = ['people', 'visits', 'away'];
// What undoes the step from one state to the next: what was there before, and what wasn't.
function undoing(before, after) {
  const undo = { out: {} };
  for (const k of LISTS) { const had = new Set(before[k].map(x => x.id)); undo[k] = before[k].filter(x => !after[k].includes(x)); undo.out[k] = after[k].filter(x => !had.has(x.id)).map(x => x.id); }
  return undo;
}
const touched = u => LISTS.flatMap(k => [...u[k].map(x => x.id), ...u.out[k]]);
// A change can be taken back while nothing newer has built on it.
export function canUndo(state, l) {
  if (!l?.undo || l.undone) return false;
  const mine = new Set(touched(l.undo)); return !state.log.some(x => x.n > l.n && !x.undone && !x.back && (!x.undo || touched(x.undo).some(i => mine.has(i))));
}
// Changes `state` in place. op.by: which of us, op.t: when. ours: our names, for the words in the log.
export function apply(state, op, ours = {}) {
  const before = { ...state }, n = state.n; change(state, op, ours);
  if (state.n !== n) state.log = state.log.map(l => l.n === state.n ? { ...l, undo: undoing(before, state) } : l.undo && l.n <= state.n - 60 ? (({ undo, ...rest }) => rest)(l) : l);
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
      const p = cleanPerson(op.p || {}), was = personOf(state, p.id); if (!p.id || FACE.test(p.id) || !(p.name || p.job) || same(p, was) || (!was && state.people.length > 200)) return;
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
      const v = cleanVisit(op.v || {}), was = state.visits.find(x => x.id === v.id); if (!v.id || !v.who || !v.date || same(v, was) || (!was && state.visits.length > 8000)) return;
      state.visits = put(state.visits, v); note(was ? 'Changed' : 'Added', tell(v), v.every ? '' : v.date, v.id); return;
    }
    case 'day': { // one day of a routine: different, off, or (no ex) back to usual
      const v = state.visits.find(x => x.id === id(op.id)), d = date(op.date); if (!v?.every || !d || !falls(v, num(d))) return;
      const { [d]: was, ...rest } = v.ex, ex = op.ex ? cleanEx(op.ex) : null; if (ex && !ex.off && !ex.who) return;
      const now = { ...v, ex: ex ? { ...rest, [d]: ex } : rest }; if (same(now, v)) return;
      state.visits = put(state.visits, now); const s = shown(now, d, ex);
      note(ex?.off ? 'Not coming' : ex && !was?.off ? 'Changed' : 'Coming', tell(s, s.on) + (s.was ? `, instead of ${named(state, s.was, ours)}` : ''), s.on, v.id + d); return;
    }
    case 'from': { // from one day on it's different: the old routine ends the day before, a new one starts. What's written down for single days ahead goes along
      const v = state.visits.find(x => x.id === id(op.id)), d = date(op.date), next = cleanVisit({ ...op.v, date: op.date }); if (!v?.every || !d || d <= v.date || !next.id || !next.who || state.visits.some(x => x.id === next.id)) return;
      next.ex = Object.fromEntries(Object.entries(v.ex).filter(([k]) => k >= d));
      state.visits = [...put(state.visits, { ...v, until: iso(num(d) - 1) }), next]; note('Changed', `${tell(next)}, from ${dayText(d)} on`, d, next.id); return;
    }
    case 'stop': { // a routine ends. until: its last day
      const v = state.visits.find(x => x.id === id(op.id)), d = date(op.until); if (!v?.every || !d || v.until && v.until <= d) return;
      state.visits = d < v.date ? state.visits.filter(x => x !== v) : put(state.visits, { ...v, until: d }); note('Stopped', tell(v), '', v.id); return;
    }
    case 'drop': {
      const v = state.visits.find(x => x.id === id(op.id)); if (!v) return;
      state.visits = state.visits.filter(x => x !== v); note('Removed', tell(v), v.every ? '' : v.date, v.id); return;
    }
    case 'away': {
      const a = cleanAway(op.a || {}), was = state.away.find(x => x.id === a.id); if (!a.id || !a.from || same(a, was) || (!was && state.away.length > 300)) return;
      state.away = put(state.away, a); note(was ? 'Changed' : 'Added', `${a.name || 'Getaway'}, ${a.from === a.to ? dayText(a.from) : monthDay(a.from) + ' to ' + monthDay(a.to)}`, a.from, a.id); return;
    }
    case 'home': {
      const a = state.away.find(x => x.id === id(op.id)); if (!a) return;
      state.away = state.away.filter(x => x !== a); note('Removed', `${a.name || 'Getaway'}, ${monthDay(a.from)}`, a.from, a.id); return;
    }
    case 'undo': { // of, whose: which line of the log
      const l = state.log.find(l => l.at === Number(op.of) && l.who === op.whose); if (!canUndo(state, l)) return;
      for (const k of LISTS) state[k] = l.undo[k].reduce(put, state[k].filter(x => !l.undo.out[k].includes(x.id)));
      state.log = state.log.map(x => x === l ? (({ undo, ...rest }) => ({ ...rest, undone: 1 }))(l) : x);
      note(l.back ? 'Put back' : 'Took back', l.back ? l.text : `${l.what}: ${l.text}`, l.date, l.id + l.n);
      if (!l.back) state.log = state.log.map(x => x.n === state.n ? { ...x, back: 1 } : x);
    }
  }
}
// What the one who rang has changed since they last rang (three days back at most).
export const news = (state, who, since, now = Date.now()) => state.log.filter(l => l.who === who && l.n > since && !l.undone && now - l.at < 2592e5);
