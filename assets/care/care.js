// The care calendar's page. The rules are in ops.js, the faces in faces.js; names and visits come from /api/care.
import { FACE, clipNap, guessNap, nightSplit, sleepText, KINDS, nobodyOn, cash, hoursText, inWords, owed, ahead, SHIFT, SHIFTS, and, apply, around, awayOn, moot, blank, canUndo, clock, cost, dayName, dayText, daysText, happening, hourText, hours, iso, lateText, mins, monthDay, monthName, nthOf, unsure, news, nextDay, num, paid, payFor, payOn, personOf, routineText, sunday, tidy, timeText, titleOf, weekday } from '/assets/care/ops.js?v=5e4f5444';
import { HAIRS, HAIR_NAMES, HUES, SKINS, TONES, US, draw as drawFace, readLook, writeLook } from '/assets/care/faces.js?v=ee93f799';
window.CARE_ON = 1; sessionStorage.removeItem('care-again'); // it has started: see the page's own script
const KEY = window.KEY, $ = id => document.getElementById(id), API = '/api/care?k=' + encodeURIComponent(KEY), STORE = 'care-' + KEY;
const recall = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, remember = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage off */ } };
const el = (tag, cls, ...inside) => { const e = document.createElement(tag); if (cls) e.className = cls; if (tag === 'button') e.type = 'button'; e.append(...inside.filter(x => x != null && x !== '')); return e; };
const svg = (box, d, more = '') => `<svg viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${more}>${d}</svg>`;
const ICON = {
  left: svg(20, '<path d="M12.5 4l-6 6 6 6"/>'), right: svg(20, '<path d="M7.5 4l6 6-6 6"/>'), down: svg(20, '<path d="M4 7l6 6 6-6"/>'), plus: svg(20, '<path d="M10 4v12M4 10h12"/>'), check: svg(20, '<path d="M4 10.5 8.5 15 16 5.5"/>'),
  x: svg(20, '<path d="M5 5l10 10M15 5 5 15"/>'), star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>',
  phone: svg(20, '<path d="M4 3.500h3l1.5 4-2 1.500c.8 2 2.5 3.7 4.5 4.500l1.5-2 4 1.500v3c0 .6-.4 1-1 1C9 17 3 11 3 4.500c0-.6.4-1 1-1z" stroke-width="2"/>'), pen: svg(20, '<path d="M4 16l.8-3.600L13.200 4l2.800 2.800-8.400 8.400z" stroke-width="2"/>'), text: svg(20, '<path d="M3 4h14v9.500H9L5 17v-3.500H3z" stroke-width="2"/>'),
  sun: svg(20, '<circle cx="10" cy="10" r="3.6"/><path d="M10 1.800v1.600M10 16.600v1.600M1.8 10h1.600M16.6 10h1.600M4.2 4.200l1.1 1.100M14.7 14.700l1.1 1.100M4.2 15.800l1.1-1.100M14.7 5.300l1.1-1.1" stroke-width="2"/>'), sunrise: svg(20, '<path d="M5.400 14.500a4.600 4.600 0 0 1 9.200 0z" fill="currentColor"/><path d="M1.500 17.800h17M10 3.500v2.700M3.300 7l1.800 1.800M16.700 7l-1.800 1.800" stroke-width="2"/>'), moon: svg(20, '<path d="M16.5 12.200A7 7 0 0 1 7.8 3.500a7 7 0 1 0 8.7 8.700z" fill="currentColor" stroke-width="1.5"/>'),
};
const NOBODY = '<span class="nobody"><svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="15" cy="11.5" r="4"/><path d="M7.5 22.500c1-4.5 4-6 7.5-6s6.5 1.5 7.5 6"/></svg></span>';
const BELL = (cord = '') => `<svg viewBox="0 0 48 48" aria-hidden="true">${cord}<g class="clap"><circle cx="24" cy="40.5" r="4.2" fill="#a86a12"/></g><g class="swing"><path d="M24 3.500a3.7 3.7 0 0 1 3.7 3.700c0 .5-.1 1-.3 1.5 6 1.6 9.6 6.8 9.6 13.3 0 7 1.5 10 4.3 12.6 1.2 1.1.5 3.4-1.3 3.400H8c-1.8 0-2.5-2.3-1.3-3.400C9.5 32 11 29 11 22c0-6.5 3.6-11.7 9.6-13.3-.2-.5-.3-1-.3-1.500A3.7 3.7 0 0 1 24 3.500z" fill="#f7b92b"/><path d="M27.4 8.700C33.4 10.3 37 15.5 37 22c0 7 1.5 10 4.3 12.6 1.2 1.1.5 3.4-1.3 3.400h-9c2-4 2.5-9 2.3-15-.2-6.5-2.3-11.5-5.9-14.300z" fill="#dd9414"/><path d="M16.5 15.500c-1.7 2.3-2 5-2 8.5" fill="none" stroke="#ffe7a3" stroke-width="2.6" stroke-linecap="round"/><rect x="6" y="34" width="36" height="4" rx="2" fill="#c47f10"/></g></svg>`;
const CASE = '<svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" style="flex:none"><path d="M9.5 8V5.500c0-.8.7-1.5 1.5-1.500h4c.8 0 1.5.7 1.5 1.500V8" fill="none" stroke="#5b3a1e" stroke-width="2"/><rect x="3" y="7.5" width="20" height="14.5" rx="3" fill="#b4523a"/><path d="M8 7.500v14.500M18 7.500v14.5" stroke="#f7d9a0" stroke-width="2.2"/></svg>';

/* ---- what this phone knows ---- */
let server = blank(), state = blank(), rev = -1, queue = [], bell = null, called = {}, bad = '';
const load = () => { try { const s = JSON.parse(localStorage.getItem(STORE)); if (s?.server?.log) ({ server, rev, queue, bell = null, called = {} } = s); } catch { /* start fresh */ } };
const save = () => remember(STORE, JSON.stringify({ server, rev, queue, bell, called }));
const work = () => { state = { ...server }; queue.forEach(op => apply(state, op, called)); };
let me = recall('groceries-me'); // the same as in the grocery list: a phone belongs to one person
const other = () => Object.keys(US).find(f => f !== me), nameOf = who => called[who] || US[who].label, them = () => called[other()] || 'the other phone';
const FROM = new URLSearchParams(location.search).get('for') || ''; if (!US[me] && Object.hasOwn(US, FROM)) setMe(FROM); // a link we texted knows who it was for
function setMe(who) {
  me = who; remember('groceries-me', who);
  const m = document.querySelector('link[rel=manifest]'), to = m && window.MANIFEST(who); if (m && m.getAttribute('href') !== to) m.href = to;
}
const pad = n => String(n).padStart(2, '0'), nowAt = () => { const d = new Date(); return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, min: d.getHours() * 60 + d.getMinutes() }; };
const today = () => nowAt().date, plusDays = (d, n) => iso(num(d) + n), newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => 'abcdefghijkmnpqrstuvwxyz23456789'[b & 31]).join('');
const title = who => US[who] ? nameOf(who) : titleOf(personOf(state, who)), colours = who => HUES[personOf(state, who)?.hue ?? (who === 'blonde' ? 7 : 6)];
const present = () => state.people.filter(p => !p.gone);

/* ---- drawing ---- */
function tint(e, [c, f, n]) { e.style.setProperty('--c', c); e.style.setProperty('--f', f); e.style.setProperty('--n', n); e.classList.add('hue'); return e; }
function face(who, badge = true) {
  const p = typeof who === 'object' ? who : personOf(state, who), s = tint(el('span', 'face'), HUES[p?.hue] || colours(who)), label = US[who] ? nameOf(who) : titleOf(p);
  s.innerHTML = `<svg viewBox="0 0 64 64" role="img">${US[who] ? US[who].svg : drawFace(p || { hue: 8 }, badge)}</svg>`; s.firstChild.setAttribute('aria-label', label); return s;
}
// The house: pink brick, gray shingles, white trim. Whoever is here stands on the porch: HOUSE is behind the face, FRONT (roof, columns, railing) goes over it.
const HOUSE = lit => `<svg viewBox="0 0 84 78" aria-hidden="true"><g fill="light-dark(#fff,#b9c6d8)">${lit ? '<circle class="puff" cx="74" cy="8" r="3.6"/><circle class="puff" cx="75" cy="5" r="2.7"/>' : ''}</g><path d="M70 13h8v26h-8z" fill="#c8693f"/><path d="M69 11h10v4H69z" fill="#dd8152"/><path d="M53 38h26v34H53z" fill="#cc6880"/><path d="M61.500 45.500h12v15h-12z" fill="${lit ? '#ffe08a' : 'light-dark(#8fa9cb,#1f3350)'}" stroke="#fff" stroke-width="2.600"/><path d="M61.500 53h12" stroke="#fff" stroke-width="2"/><path d="M5 37h50v35H5z" fill="${lit ? '#ffdf8e' : 'light-dark(#a94f66,#83394e)'}"/>${lit ? '' : '<path d="M13 47h11v25H13z" fill="#f3ead9"/><path d="M33 47h13v13H33z" fill="light-dark(#8fa9cb,#1f3350)" stroke="#f3ead9" stroke-width="2.400"/>'}</svg>`;
const FRONT = '<svg viewBox="0 0 84 78" aria-hidden="true"><path d="M44 17h27.500c1 0 1.800.6 2.100 1.500L81 37.500H44z" fill="#74787f"/><path d="M55 37h27v3.600H55z" fill="#fff"/><path d="M29.200 4.300 1.200 34.200C-.2 35.700.4 37.500 2.400 37.500H60c2 0 2.700-1.800 1.300-3.300L33 4.300c-1.100-1.100-2.700-1.100-3.800 0z" fill="#92969c"/><path d="M12 27.500h38M20 19h22" stroke="#7f838a" stroke-width="1.600" stroke-linecap="round"/><path d="M0 36.500h62v4.200H0z" fill="#fff"/><path d="M5 40h4.600v32H5zM52 40h4.600v32H52z" fill="#fff"/><path d="M9 61.500h43M9 70.500h43" stroke="#fff" stroke-width="2.600"/><path d="M14.200 62v9M19.400 62v9M24.600 62v9M29.800 62v9M35 62v9M40.200 62v9M45.400 62v9" stroke="#fff" stroke-width="1.900"/><path d="M2 71.500h80V74a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="light-dark(#7fa24b,#6d9142)"/></svg>';
// It's 9 o'clock today for the one phone, so everything is drawn from one reading of the clock.
let view = 'week', anchor = '', days = 42, month = '', topDay = '', at = nowAt(), showing = null; const lit = new Map();
const wide = matchMedia('(min-width: 740px)'), STILL = matchMedia('(prefers-reduced-motion: reduce)');

const toldOf = v => [...(state.ticks || []).filter(x => v.did?.includes(x.id)).map(x => x.name), v.said].filter(Boolean).join(' · '); // what happened: the checkoffs, then the words
function visitRow(v, { dated } = {}) {
  const p = personOf(state, v.who), now = at.date, end = v.on < now || v.on === now && spanEnd(v) <= at.min, here = showing.here.some(h => h.id === v.id && h.key === v.key);
  const row = tint(el('button', 'visit' + (v.off ? ' off' : here ? ' now' : end ? ' past' : '')), colours(v.who)), words = el('span'), when = el('span', 't');
  if (v.shift !== 'day') when.innerHTML = v.shift === 'night' ? ICON.moon : ''; when.append((dated ? dayText(v.on) + ', ' : '') + timeText(v) + (nextDay(v) && v.end ? (v.shift === 'night' ? ' ' : ' the next day') : '')); if (v.shift === 'night' && v.end && nextDay(v)) { const s = el('span', 'dawn'); s.innerHTML = ICON.sunrise; s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'the next morning'); when.append(s); }
  words.append(el('b', '', title(v.who)), when);
  const lateNow = v.late && !v.off && v.on === now && !end && !here, late = v.late && !v.off ? lateNow || v.on > now ? `Running late${v.start ? ', around ' + hourText(clock(mins(v.start) + v.late)) : ` by ${lateText(v.late)}`}` : `${lateText(v.late).replace(/^a/, 'A')} late` : '';
  const about = [here ? 'Here now' : unsure(v, now) ? 'Date may change' : '', v.off ? 'Not coming' + (dated ? '' : ' today'.repeat(v.on === now)) : '', v.shift === 'night' && !v.off && !v.auto && (v.slept || v.wake) ? v.slept ? (v.guess ? 'a guess: ' : '') + sleepText(v.slept) : `he’s awake ${hoursText(v.wake)}` : '', p?.name ? p.kind === 'helper' ? '' : p.job : '', v.note].filter(Boolean);
  if (late) words.append(el('small', 'late', late)); if (about.length) words.append(el('small', '', about.join(' · '))); if (!v.off && toldOf(v)) words.append(el('small', 'said', toldOf(v)));
  row.append(face(v.who), words);
  if (!v.off && (v.with.length || p?.kind === 'doctor')) { const h = el('span', 'heads'); if (v.with.length) h.append(...v.with.map(w => face(w))); else h.innerHTML = NOBODY; row.append(h); }
  if (Date.now() - lit.get(v.id + v.on) < 2400) row.classList.add('lit');
  row.onclick = () => openVisit(v); const li = el('div', 'row', row); rowVisit.set(li, v);
  // A star for a job well done: once they've come.
  if (!v.off && (here || end) && !US[v.who] && p?.kind !== 'doctor') { const b = el('button', 'star' + (v.star ? ' on' : '')); b.innerHTML = ICON.star; b.setAttribute('aria-pressed', !!v.star); b.setAttribute('aria-label', `Good job, ${title(v.who)}`); b.onclick = () => star(v, !v.star); li.append(b); }
  return li;
}
const rowVisit = new WeakMap(), star = (v, on) => { if (act({ op: 'mark', id: v.id, date: v.key, k: 'star', to: on ? 1 : 0 }, { say: on ? `A star for ${title(v.who)}` : 'Star taken off' }) && on) sound('star'); };
const spanEnd = v => { const s = mins(v.start) ?? (v.shift === 'night' ? 1200 : v.shift === 'eve' ? 1050 : 1440), e = mins(v.end); return nextDay(v) ? 9999 : e ?? s + 60; };
const awayText = (a, d) => `${a.name || 'Getaway'}${a.from === a.to ? '' : d === a.from ? ', leaving' : d === a.to ? ', back today' : ''}`;
const bothAway = d => awayOn(state, d).find(a => a.who.length !== 1);
// Nobody yet for these, on a day we're both away.
// The one who jumps up and down on a day with nobody.
const HELLO = '<svg viewBox="0 0 72 72" aria-hidden="true"><g class="hop"><g stroke="#5b1d00" stroke-width="5" stroke-linecap="round" fill="none"><path class="arm" d="M17 38 7 21"/><path class="arm two" d="M55 38l10-17"/></g><circle cx="36" cy="40" r="22" fill="#ffe08a" stroke="#5b1d00" stroke-width="3"/><circle cx="28.500" cy="35" r="5" fill="#fff"/><circle cx="43.500" cy="35" r="5" fill="#fff"/><g fill="#5b1d00"><circle cx="28.500" cy="34.200" r="2.600"/><circle cx="43.500" cy="34.200" r="2.600"/><ellipse cx="36" cy="49" rx="5.500" ry="6.500"/></g><path d="M31.500 52.500q4.500-3 9 0-1.500 3-4.500 3t-4.500-3z" fill="#ff7d6b"/><g stroke="#5b1d00" stroke-width="3" stroke-linecap="round"><path d="M24 26.500l5-2M48 26.500l-5-2"/></g></g><g stroke="#5b1d00" stroke-width="4" stroke-linecap="round"><path d="M36 3v7M24 5.500l2 5M48 5.500l-2 5"/></g></svg>'.replace(/(\.\d*?)0+(?=\D)/g, '$1');
const alarm = (d, all, near) => {
  const box = el('div', 'alarm' + (near ? ' near' : '')), words = el('span', '', el('b', '', all.some(v => !v.off) ? 'No caretaker yet!' : 'Nobody yet!'), el('small', '', bothAway(d) ? 'And we’re both away' : 'Who can come?')); box.innerHTML = HELLO; box.append(words);
  if (!gaps(d, all).length) { const find = el('button', 'solid', 'Find someone'), mine = el('button', 'link', 'I’ve got it'); find.onclick = () => openVisit(null, { date: d, shift: 'day' }); mine.onclick = () => act({ op: 'visit', v: { id: newId(), who: me, date: d, shift: 'day' } }, { soon: d, slip: 1, say: `${dayText(d)} is yours` }); box.append(el('div', 'does', find, ...(me ? [mine] : []))); }
  return box;
};
const gaps = (d, all) => bothAway(d) && d >= at.date ? SHIFTS.filter(s => !all.some(v => !v.off && v.shift === s && !(personOf(state, v.who)?.kind === 'doctor')) && !(s === 'night' && bothAway(d).to === d)) : [];
function dayCard(d, all) {
  const n = num(d) - num(at.date), sec = el('section', 'day' + (n === 0 ? ' today' : n < 0 ? ' gone' : '')), head = el('header'), add = el('button', 'plus'); sec.id = 'd' + d; const bare = nobodyOn(state, d, all, at.date); if (bare) sec.classList.add('bare');
  add.innerHTML = ICON.plus; add.setAttribute('aria-label', 'Add to ' + dayText(d)); add.onclick = () => openVisit(null, { date: d });
  head.append(el('h2', '', n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : dayName(d)), el('span', 'grey', (n === 0 || n === 1 ? dayName(d).slice(0, 3) + ', ' : '') + monthDay(d) + ''), add); sec.append(head);
  for (const a of awayOn(state, d)) { const b = el('button', 'band'); b.innerHTML = CASE; b.append(el('span', '', awayText(a, d))); const h = el('span', 'heads'); h.append(...(a.who.length ? a.who : Object.keys(US)).map(w => face(w))); b.append(h); b.onclick = () => openTrip(a); sec.append(b); }
  if (bare) sec.append(alarm(d, all, n < 8)); sec.append(...all.filter(v => !moot(v, all)).map(v => visitRow(v)));
  const open = gaps(d, all); if (open.length) { const o = el('div', 'open', bare ? 'Find someone for:' : 'Nobody yet:'); o.append(...open.map(s => { const b = el('button', '', SHIFT[s]); b.onclick = () => openVisit(null, { date: d, shift: s }); return b; })); sec.append(o); }
  return sec;
}
const byDay = (from, to) => { const m = new Map(); for (const v of happening(state, from, to)) m.has(v.on) ? m.get(v.on).push(v) : m.set(v.on, [v]); return m; };
function drawWeek() {
  const m = byDay(anchor, plusDays(anchor, days - 1)), box = $('week'), out = [];
  if (me && state.visits.length && !recall('care-tips')) { const b = el('section', 'paper new-box'), ok = el('button', 'solid', 'Got it'), h = el('div', 'head', el('span', '', 'Quick ways')); ok.style.cssText = 'min-height:44px;padding:0 15px'; ok.onclick = () => { remember('care-tips', 1); draw(); }; h.append(ok); const p = el('p', 'pad', 'Swipe a visit left: not coming that day. Press and hold it: someone else, or late. Hold and drag it onto another: the two trade places. Each asks if it’s just this time or every time.'); b.append(h, p); out.push(b); }
  const fresh = me ? news(state, other(), +recall('care-seen') || 0) : [];
  if (fresh.length) {
    const b = el('section', 'paper new-box'), h = el('div', 'head', face(other()), el('span', '', `New from ${them()}`)), ok = el('button', 'solid', 'Got it'), ul = el('ul'); ok.style.cssText = 'min-height:44px;padding:0 15px';
    ok.onclick = () => { seenAll(); draw(); }; h.append(ok);
    ul.append(...fresh.slice(-5).reverse().map(l => { const b = el('button', '', el('b', '', l.what + ': '), l.text); b.onclick = () => l.date && go(l.date); return el('li', '', b); })); b.append(h, ul); out.push(b);
  }
  if (!state.visits.length && !state.away.length) out.push(el('section', 'paper tip', 'Tap + on a day to add who’s coming. For someone who comes every week, pick “Weekly” and it fills in by itself.'));
  for (let n = 0; n < days; n++) { const d = plusDays(anchor, n); out.push(dayCard(d, m.get(d) || [])); }
  box.replaceChildren(...out);
}
const seenAll = () => remember('care-seen', Math.max(+recall('care-seen') || 0, server.n || 0));
function drawStrip() {
  const first = iso(sunday(num(topDay))), m = byDay(first, plusDays(first, 6)), w = (num(first) - sunday(num(at.date))) / 7, last = plusDays(first, 6), year = Math.abs(w) < 26 ? '' : ', ' + last.slice(0, 4); // half a year away, it says which year
  if (view === 'week') $('title').textContent = w === 0 ? 'This week' : w === 1 ? 'Next week' : w === -1 ? 'Last week' : monthDay(first) + ' – ' + (first.slice(5, 7) === last.slice(5, 7) ? +last.slice(8) : monthDay(last)) + year;
  $('strip').replaceChildren(...Array.from({ length: 7 }, (_, n) => {
    const d = plusDays(first, n), all = (m.get(d) || []).filter(v => !v.off), b = el('button', (d === at.date ? 'today ' : d < at.date ? 'gone ' : '') + (d === topDay ? 'at' : '')), dots = el('span', 'dots');
    const bare = nobodyOn(state, d, all, at.date); if (bare) b.classList.add('bare-day'); dots.append(...all.slice(0, 4).map(v => tint(el('i'), colours(v.who)))); b.append('SMTWTFS'[n], el('b', '', +d.slice(8)), dots); if (awayOn(state, d).length) b.querySelector('b').style.boxShadow = '0 0 0 3px var(--ring)';
    b.setAttribute('aria-label', `${dayText(d)}, ${all.length ? and(all.map(v => title(v.who))) : 'nobody'}${bare && all.length ? ', no caretaker yet' : bare ? ' yet' : ''}`); b.onclick = () => go(d); return b;
  }));
}
function drawMonth() {
  const first = month + '-01', start = iso(sunday(num(first))), last = iso(num(plusDays(first, 31).slice(0, 8) + '01') - 1), weeks = Math.ceil((num(last) - num(start) + 1) / 7), m = byDay(start, plusDays(start, weeks * 7 - 1));
  const name = monthName(first) + (month.slice(0, 4) === at.date.slice(0, 4) ? '' : ' ' + month.slice(0, 4)), grid = el('div', 'grid'), head = el('div', 'month-head'), turn = (n, i) => { const b = el('button', 'turn'); b.innerHTML = i; b.setAttribute('aria-label', n < 0 ? 'Month before' : 'Month after'); b.onclick = () => turnMonth(n); return b; };
  head.append(turn(-1, ICON.left), el('h2', '', name), turn(1, ICON.right)); if (view === 'month') $('title').textContent = name;
  grid.append(...'SMTWTFS'.split('').map(x => el('i', '', x)));
  for (let n = 0; n < weeks * 7; n++) {
    const d = plusDays(start, n), all = (m.get(d) || []).filter(v => !v.off), a = awayOn(state, d)[0], who = [...new Set(all.map(v => v.who))];
    const c = el('button', 'cell' + (d === at.date ? ' today' : '') + (d.slice(0, 7) === month ? '' : ' out') + (a ? ' away' + (a.from === d ? ' first' : '') + (a.to === d ? ' last' : '') : '') + (view === 'week' && d === topDay ? ' at' : '')), w = el('span', 'who');
    if (nobodyOn(state, d, all, at.date)) w.append(el('em', '', '!'));
    w.append(...who.slice(0, who.length > 4 ? 3 : 4).map(x => face(x, false)), ...(who.length > 4 ? [el('small', '', '+' + (who.length - 3))] : []));
    c.append(el('b', '', +d.slice(8)), w); c.setAttribute('aria-label', `${dayText(d)}, ${all.length ? and(who.map(title)) : 'nobody'}`); c.onclick = () => go(d); grid.append(c);
  }
  $('month').replaceChildren(head, grid);
  // Beneath it, what isn't everyday: nurses, doctors, getaways.
  const special = happening(state, month === at.date.slice(0, 7) ? at.date : first, last).filter(v => ['nurse', 'doctor'].includes(personOf(state, v.who)?.kind)), trips = state.away.filter(a => a.from <= last && a.to >= first && (a.to >= at.date || month < at.date.slice(0, 7))), box = $('ahead'); box.hidden = !special.length && !trips.length;
  box.replaceChildren(el('h2', '', 'Appointments and getaways'), ...trips.map(a => { const b = el('button', 'band'); b.innerHTML = CASE; b.append(el('span', '', `${a.name || 'Getaway'}, ${a.from === a.to ? dayText(a.from) : monthDay(a.from) + ' – ' + monthDay(a.to)}`)); b.onclick = () => openTrip(a); return b; }), ...special.map(v => visitRow(v, { dated: 1 })));
}
const GROUPS = { helper: 'Helpers', nurse: 'Nurses', doctor: 'Doctors', family: 'Family and friends' }, KIND = { helper: 'Helper', nurse: 'Nurse', doctor: 'Doctor', family: 'Family' };
const digits = p => p.phone.replace(/[^\d+*#,]/g, '');
const alike = all => all.reduce((out, v) => { const n = v.every === 1 ? out.findIndex(x => x.every === 1 && x.start === v.start && x.end === v.end) : -1; if (n < 0) out.push(v); else out[n] = { ...out[n], days: [...new Set([...out[n].days, ...v.days])].sort() }; return out; }, []); // days with the same hours read as one line
const usualText = p => alike(weekOf(p.id).sort((a, b) => a.days[0] - b.days[0] || (a.start < b.start ? -1 : 1))).map(v => [routineText(v).replace(/^./, c => c.toUpperCase()), timeText(v)]);
function personCard(p) {
  const c = tint(el('div', 'card' + (p.urgent ? ' urgent' : '')), HUES[p.hue]), b = el('button', '', face(p), el('b', '', titleOf(p))), usual = usualText(p), sub = [p.name ? p.job : '', p.via].filter(Boolean).join(' · ');
  if (sub) b.append(el('small', '', sub)); b.append(...usual.map(([days, time]) => el('small', 'on', days, el('br'), time))); // all of them: this is the one place that lists them
  b.onclick = () => openCard(p.id); c.append(b); if (digits(p)) { const a = el('a'); a.href = 'tel:' + digits(p); a.innerHTML = ICON.phone; a.append('Call'); c.append(a); } return c;
}
let payOpen = false, payBy = 'week', payAt = '';
const round = h => +h.toFixed(2);
function paySection() {
  const box = el('section', 'paper'), h = el('button', 'head', el('span', '', 'Totals by week or month')); h.insertAdjacentHTML('beforeend', ICON.down); h.setAttribute('aria-expanded', payOpen); h.onclick = () => { payOpen = !payOpen; draw(); }; box.append(h); box.style.marginTop = '22px'; if (!payOpen) return box;
  payAt ||= at.date; const wk = payBy === 'week', from = wk ? iso(sunday(num(payAt))) : payAt.slice(0, 8) + '01', to = wk ? plusDays(from, 6) : iso(num(plusDays(from, 31).slice(0, 8) + '01') - 1);
  const seg = el('div', 'seg'); seg.style.margin = '0 12px 8px'; choose(seg, [['week', 'By week'], ['month', 'By month']], payBy, x => { payBy = x; draw(); });
  const span = el('div', 'span'), turn = (n, i, l) => { const b = el('button', 'turn'); b.innerHTML = i; b.setAttribute('aria-label', l); b.onclick = () => { payAt = n < 0 ? plusDays(from, -1) : plusDays(to, 1); draw(); }; return b; };
  span.append(turn(-1, ICON.left, 'Before'), el('b', '', wk ? `${monthDay(from)} – ${monthDay(to)}` : `${monthName(from)} ${from.slice(0, 4)}`), turn(1, ICON.right, 'After')); box.append(seg, span);
  const rows = payFor(state, from, to, at.date), any = present().some(paid); if (!rows.length) box.append(el('p', 'pad grey', 'Nobody comes in this time.'));
  for (const r of rows) {
    const some = [r.hours ? round(r.hours) + (r.hours === 1 ? ' hour' : ' hours') : '', r.nights ? r.nights + (r.nights === 1 ? ' overnight' : ' overnights') : '', !r.hours && !r.nights ? r.visits + (r.visits === 1 ? ' visit' : ' visits') : '', r.unknown ? `${r.unknown} not counted: hours or rate missing` : ''].filter(Boolean).join(', ');
    const e = el('button', 'pay-row', face(r.p, false), el('span', '', titleOf(r.p), el('small', '', some)), any ? el('b', '', paid(r.p) ? cash(r.cost) : '–') : ''); e.style.width = '100%'; e.onclick = () => openCard(r.p.id); box.append(e);
  }
  const all = rows.reduce((n, r) => n + r.cost, 0), so = rows.reduce((n, r) => n + r.sofar, 0);
  if (all) box.append(el('div', 'pay-row sum', el('span', '', 'Together', so && so < all ? el('small', '', cash(so) + ' of it before today') : ''), el('b', '', cash(all)))); else if (rows.length && !any) box.append(el('p', 'pad grey', 'To see the cost too, open someone’s card, tap Edit and add what they’re paid.'));
  return box;
}
/* ---- pay: a check for each helper ---- */
const left = new Set(), LACK = { rate: 'Hourly rate missing', hours: 'Tap to add when they left', asleep: 'Rate while he’s asleep missing', awake: 'Rate while he’s awake missing' }; // left: days taken off a check on this phone, still owed
const sumOf = lines => Math.round(lines.reduce((n, l) => n + (l.sum || 0), 0) * 100) / 100, madeOf = l => l.parts.map(x => x.h === undefined ? `the night, ${cash(x.rate)}` : `${hoursText(x.h)}${x.how ? ' he’s ' + x.how : ''} × ${cash(x.rate)}`).join(' + ');
const linesOn = r => r.lines.filter(l => l.sum !== null && !left.has(l.v.id + l.v.key + l.v.who));
function payLine(l) {
  const { v } = l, k = v.id + v.key + v.who, can = l.sum !== null, on = can && !left.has(k), row = el('div', 'pay-line' + (on ? '' : ' left')), tick = el('button', 'check'), what = el('button', 'what', el('b', '', dayText(v.on))), ends = mins(v.end), later = v.on === at.date && (nextDay(v) || ends === null || ends > at.min);
  tick.innerHTML = `<i>${ICON.check}</i>`; tick.setAttribute('role', 'checkbox'); tick.setAttribute('aria-checked', on); tick.setAttribute('aria-label', `${dayText(v.on)} on this check`); tick.disabled = !can; tick.onclick = () => { left.has(k) ? left.delete(k) : left.add(k); sound('plop'); draw(); };
  what.append(el('span', '', timeText(v) + (v.shift === 'night' && v.start ? ', overnight' : ''))); const more = [can ? madeOf(l) : LACK[l.need], later ? 'not over yet' : '', v.shift === 'night' && l.parts.some(x => !x.how) ? 'at the daytime rate' : '', v.late ? `came ${lateText(v.late)} late` : ''].filter(Boolean).join(' · '); what.append(el('small', can ? '' : 'need', more));
  what.onclick = () => ['rate', 'asleep', 'awake'].includes(l.need) ? openCard(v.who, 'pay') : openVisit(v); row.append(tick, what, el('b', 'sum', can ? cash(l.sum) : '–'));
  if (v.shift === 'night') { // the same number as on the visit itself
    const box = el('div', 'awake'), b = el('button', 'link', v.slept ? (v.guess ? 'A guess: ' + sleepText(v.slept) : sleepText(v.slept).replace(/^h/, 'H')) : later ? 'When is he asleep?' : 'When was he asleep?'); b.onclick = () => openVisit(v, { split: 1 }); box.append(b); if (v.guess && nightOver(v.on, v)) { const ok = el('button', 'link', 'That’s right'); ok.onclick = () => act({ op: 'mark', id: v.id, date: v.key, k: 'slept', to: v.slept }, { say: `${dayText(v.on)}: ${sleepText(v.slept)}` }); box.append(ok); } row.append(box);
  }
  return row;
}
function payCard(r) {
  const box = el('section', 'paper'), on = linesOn(r), sum = sumOf(on), head = el('button', 'pay-head', face(r.p, false), el('span', '', titleOf(r.p)), el('b', '', cash(sum))); head.onclick = () => openCard(r.p.id); box.append(head, ...r.lines.map(payLine));
  const foot = el('div', 'pay-foot'), add = el('button', 'link', 'Add a day'), go = el('button', 'solid', 'Write the check'); add.onclick = () => openVisit(null, { who: r.p.id, date: at.date }); go.disabled = !sum; go.onclick = () => openCheck(r.p, on, sum); foot.append(add, go); box.append(foot); return box;
}
// The rest of the week, before it happens: an outline instead of paper, nothing to tick and no check to write.
function soonBox() {
  const { rows, next } = ahead(state, at.date); if (!rows.length) return []; const box = el('section', 'soon'), all = rows.reduce((n, r) => n + r.sum, 0); box.append(el('div', 'soon-head', el('span', '', next ? 'Next week' : 'Still to come this week'), all ? el('b', '', 'about ' + cash(all)) : ''));
  for (const r of rows) { const days = [...new Set(r.lines.map(l => l.v.on))], h = sumHours(r.lines), row = el('button', 'pay-row', face(r.p, false), el('span', '', titleOf(r.p), el('small', '', [days.length === 1 ? dayName(days[0]) : and(days.map(d => dayName(d).slice(0, 3))), h ? hoursText(h) : '', r.lack ? r.lines.some(l => l.need && l.need !== 'hours') ? 'rate missing' : 'hours missing' : ''].filter(Boolean).join(' · '))), el('b', '', r.sum ? cash(r.sum) : '–')); row.onclick = () => openCard(r.p.id); box.append(row); }
  return [box];
}
let allPaid = false;
function drawPay() {
  $('title').textContent = 'Pay'; const all = owed(state, at.date), due = all.filter(r => paid(r.p)), bare = all.filter(r => !paid(r.p)), out = [], past = [...(state.checks || [])].sort((a, b) => a.on < b.on ? 1 : a.on > b.on ? -1 : 0).reverse().sort((a, b) => b.on.localeCompare(a.on));
  const cards = el('div', 'checks'); cards.append(...due.map(payCard)); if (due.length) out.push(cards);
  if (bare.length) { const box = el('section', 'paper'); box.append(el('div', 'head', el('span', '', 'What are they paid?'))); for (const r of bare) { const h = sumHours(r.lines), row = el('div', 'pay-bare', face(r.p, false), el('span', '', titleOf(r.p), el('small', '', `${r.lines.length} ${r.lines.length === 1 ? 'visit' : 'visits'}${h ? ', ' + hoursText(h) : ''}`))), a = el('button', 'solid', 'Add rate'), b = el('button', 'link', 'We don’t pay them'); a.onclick = () => openCard(r.p.id, 'pay'); b.onclick = () => act({ op: 'person', p: { ...r.p, elsewhere: 1 } }, { slip: 1, say: `${titleOf(r.p)} is paid by somebody else` }); row.append(a, b); box.append(row); } out.push(box); }
  if (!all.length) out.push(el('section', 'paper pad', past.length ? 'Everybody is paid.' : 'Nobody to pay yet. Visits show up here once their day comes.'));
  out.push(...soonBox());
  if (past.length) { const box = el('section', 'paper'); box.append(el('div', 'head', el('span', '', 'Paid'))); for (const c of allPaid ? past : past.slice(0, 5)) { const p = personOf(state, c.who), b = el('button', 'pay-row', face(p, false), el('span', '', titleOf(p), el('small', '', dayText(c.on) + (c.no ? ', check ' + c.no : ''))), el('b', '', cash(c.sum))); b.style.width = '100%'; b.onclick = () => openPaid(c); box.append(b); } if (past.length > 5 && !allPaid) { const b = el('button', 'link pad', `Show all ${past.length}`); b.onclick = () => { allPaid = true; draw(); }; box.append(b); } out.push(box); }
  $('pay').replaceChildren(...out, paySection());
}
const sumHours = lines => lines.reduce((n, l) => n + (hours(l.v) || 0), 0);
let K = null;
function openCheck(p, lines, sum) {
  K = { p, lines }; $('k-t').textContent = title(p.id); $('k-face').replaceChildren(face(p)); const a = lines[0].v.on, b = lines.at(-1).v.on; $('k-for').textContent = `${lines.length} ${lines.length === 1 ? 'visit' : 'visits'}, ${a === b ? dayText(a) : `${monthDay(a)} to ${monthDay(b)}`}${lines.some(l => l.v.guess) ? '. Some of his sleep hours are still a guess' : ''}`;
  $('k-sum').value = sum.toFixed(2); $('k-on').value = at.date; $('k-no').value = ''; checkWords(); show($('check'));
}
const checkSum = () => Math.round((parseFloat($('k-sum').value.replace(/[^\d.]/g, '')) || 0) * 100) / 100, checkWords = () => { const n = checkSum(); $('k-words').textContent = n ? inWords(n) : ''; $('k-save').disabled = !n; $('k-save').textContent = n ? `Mark ${cash(n)} as paid` : 'Mark as paid'; };
$('k-sum').oninput = checkWords;
$('check').querySelector('form').onsubmit = e => {
  e.preventDefault(); const sum = checkSum(), { p, lines } = K; if (!sum) return; $('check').close();
  if (act({ op: 'pay', c: { id: newId(), who: p.id, on: $('k-on').value || at.date, sum, no: $('k-no').value, lines: lines.map(({ v, sum }) => ({ v: v.id, d: v.key, on: v.on, start: v.start, end: v.end, shift: v.shift, wake: v.wake, sum })) } }, { slip: 1, say: `${titleOf(p)} is paid, ${cash(sum)}` })) { left.clear(); draw(); sound('star'); } else toast('Some of those days were just paid. Have another look.');
};
function openPaid(c) {
  const p = personOf(state, c.who), ul = el('ul', 'next'), box = $('c-in'), extra = Math.round((c.sum - sumOf(c.lines)) * 100) / 100, back = el('button', 'link', 'Not paid after all'), head = el('div', 'center', face(p), el('h2', '', `${titleOf(p)}, ${cash(c.sum)}`), el('p', 'grey', `Paid ${dayText(c.on)}${c.no ? ', check ' + c.no : ''}`));
  ul.append(...c.lines.map(l => el('li', 'split', el('span', '', `${dayText(l.on)}, ${timeText(l)}${l.wake ? `, he was awake ${hoursText(l.wake)}` : ''}`), el('span', '', cash(l.sum)))), ...(extra ? [el('li', 'split', el('span', '', extra > 0 ? 'Added on the check' : 'Taken off on the check'), el('span', '', cash(Math.abs(extra))))] : []));
  back.onclick = () => { $('card').close(); act({ op: 'unpay', id: c.id }, { slip: 1, say: `${titleOf(p)}’s days are owed again` }); }; box.replaceChildren(head, ul, el('div', 'foot', back)); show($('card'));
}
function drawPeople() {
  const out = [], all = present(), urgent = all.filter(p => p.urgent), cards = list => { const c = el('div', 'cards'); c.append(...list.map(personCard)); return c; };
  if (urgent.length) out.push(el('h2', 'group', 'In an emergency'), cards(urgent));
  const add = el('div', 'card add'), b = el('button'); b.innerHTML = ICON.plus; b.append('Add someone'); b.onclick = () => openPerson(); add.append(b);
  for (const k of KINDS) { const list = all.filter(p => p.kind === k && !p.urgent); if (list.length || k === 'helper') { const c = cards(list); if (k === 'helper') c.append(add); out.push(el('h2', 'group', GROUPS[k]), c); } }
  $('people').replaceChildren(...out); if (view === 'people') $('title').textContent = 'People';
}
function drawTop() {
  const { here, next } = showing, s = $('status'), show = here.filter(v => personOf(state, v.who)?.kind !== 'doctor').slice(0, 2), h = $('house'); s.replaceChildren();
  if (here.length) { const v = here[0], who = here.length > 1 ? and(here.slice(0, 2).map(v => title(v.who))) : title(v.who), end = here.length === 1 && v.end; s.append(el('b', '', who), here.length > 1 ? ' are here' : personOf(state, v.who)?.kind === 'doctor' ? ' now' : end ? ' is here until ' + hourText(v.end) : ' is here'); }
  else if (next) { const n = num(next.on) - num(at.date); s.append('Next: ', el('b', '', title(next.who)), ', ' + [n === 0 ? '' : n === 1 ? 'tomorrow' : n < 7 ? dayName(next.on) : monthDay(next.on), next.start ? hourText(clock(mins(next.start) + next.late)) + (next.late ? ', running late' : '') : next.shift === 'night' ? 'overnight' : ''].filter(Boolean).join(', ')); }
  else s.textContent = state.visits.length ? 'Nobody coming up' : 'Who’s coming, and when';
  h.innerHTML = HOUSE(show.length); show.forEach((v, n) => { const f = face(v.who, false); if (show.length > 1) f.classList.add('n2'); h.append(f); }); h.insertAdjacentHTML('beforeend', FRONT);
  h.setAttribute('aria-label', 'Go to today. ' + s.textContent);
  const n = me && bell !== undefined ? news(state, me, bell?.rung?.[me] || 0).length : 0, b = $('bell'); if (!b.firstChild) b.innerHTML = BELL(); b.querySelector('b')?.remove(); if (n) b.append(el('b', '', n > 9 ? '9+' : n)); b.setAttribute('aria-label', `Ring ${them()}${n ? `, ${n} changes to tell` : ''}`);
  $('self').replaceChildren(US[me] ? face(me) : ''); $('say').hidden = !bad; $('say').textContent = bad;
}
let waiting = false; // something arrived while a card was in hand: drawn once it's let go
function draw() {
  if (hand) { waiting = true; return; }
  at = nowAt(); showing = around(state, at); anchor ||= at.date; topDay ||= at.date; month ||= at.date.slice(0, 7); if (view === 'month' && wide.matches) view = 'week';
  const list = view === 'people' || view === 'pay'; document.body.className = list ? '' : wide.matches ? 'both' : '';
  $('week').hidden = view !== 'week'; $('side').hidden = list || view === 'week' && !wide.matches; $('people').hidden = view !== 'people'; $('pay').hidden = view !== 'pay'; $('strip').hidden = view !== 'week'; $('prev').hidden = $('next').hidden = list; $('title').style.marginLeft = list ? '11px' : '';
  document.querySelectorAll('.tabs [data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === view));
  drawTop(); if (view === 'week') { drawWeek(); drawStrip(); } if (!$('side').hidden) drawMonth(); if (view === 'people') drawPeople(); if (view === 'pay' && document.activeElement?.tagName !== 'SELECT') drawPay(); // never under an open list of hours
  document.querySelector('.tabs [data-view=pay]').classList.toggle('due', weekday(num(at.date)) === 5 && owed(state, at.date).some(r => paid(r.p))); // Friday is the usual day for the checks
  if ($('set').open) drawLog(); fit(); stick();
}
// A long name ("Jan 31 – Feb 6") shrinks a little to leave room for the bell.
function fit() { const h = $('title'), row = h.parentNode; h.style.fontSize = ''; const more = row.scrollWidth - row.clientWidth; if (more > 0) h.style.fontSize = Math.max(.62, 1 - more / h.offsetWidth) * parseFloat(getComputedStyle(h).fontSize) + 'px'; }
document.fonts?.ready.then(fit);
const stick = () => document.documentElement.style.setProperty('--stuck', document.querySelector('.top').offsetHeight + 'px');
addEventListener('resize', () => { fit(); stick(); }); wide.addEventListener('change', () => { draw(); if (view === 'week') jump(topDay); });

/* ---- getting around ---- */
function jump(d, smooth) { $('d' + d)?.scrollIntoView({ behavior: smooth && !STILL.matches ? 'smooth' : 'auto', block: 'start' }); }
let steering = 0; // while the page scrolls by itself, the day it's heading for stays the picked one
function go(d) {
  view = 'week'; const there = $('d' + d) && !$('week').hidden, near = there && Math.abs($('d' + d).getBoundingClientRect().top) < 2600;
  if (!there) { const s = iso(sunday(num(d))); anchor = d >= at.date && s <= at.date ? at.date : s; days = 42; }
  topDay = d; if (wide.matches) month = d.slice(0, 7); steering = Date.now() + (near ? 900 : 200); draw(); d === anchor ? scrollTo({ top: 0, behavior: near && !STILL.matches ? 'smooth' : 'auto' }) : jump(d, near);
}
let ticking = false;
addEventListener('scroll', () => {
  if (ticking || view !== 'week') return; ticking = true;
  requestAnimationFrame(() => {
    ticking = false; if (view !== 'week' || Date.now() < steering) return;
    const roof = document.querySelector('.top').getBoundingClientRect().bottom + 14, first = [...$('week').querySelectorAll('.day')].find(e => e.getBoundingClientRect().bottom > roof), d = first?.id.slice(1);
    if (d && d !== topDay) { topDay = d; drawStrip(); fit(); if (wide.matches) { month = d.slice(0, 7); drawMonth(); } }
    if (innerHeight + scrollY > document.documentElement.scrollHeight - 900 && days < 400) { days += 28; const m = byDay(plusDays(anchor, days - 28), plusDays(anchor, days - 1)); for (let n = days - 28; n < days; n++) { const d = plusDays(anchor, n); $('week').append(dayCard(d, m.get(d) || [])); } }
  });
}, { passive: true });
const turnMonth = n => { const y = +month.slice(0, 4), m = +month.slice(5) - 1 + n; month = `${y + Math.floor(m / 12)}-${pad(((m % 12) + 12) % 12 + 1)}`; drawMonth(); fit(); };
const turnBy = n => { if (view === 'month') return turnMonth(n); const s = iso(sunday(num(topDay)) + 7 * n); go(s < at.date && plusDays(s, 6) >= at.date ? at.date : s); };
$('prev').innerHTML = ICON.left; $('next').innerHTML = ICON.right; $('prev').setAttribute('aria-label', 'Before'); $('next').setAttribute('aria-label', 'After'); $('prev').onclick = () => turnBy(-1); $('next').onclick = () => turnBy(1);
$('house').onclick = () => { anchor = topDay = today(); month = anchor.slice(0, 7); days = 42; view = 'week'; draw(); scrollTo({ top: 0, behavior: STILL.matches ? 'auto' : 'smooth' }); };
document.querySelectorAll('.tabs [data-view]').forEach(b => { b.onclick = () => { if (view === b.dataset.view) return; view = b.dataset.view; if (view === 'month') month = topDay.slice(0, 7); draw(); view === 'week' && topDay !== anchor ? jump(topDay) : scrollTo(0, 0); }; });
// A finger sideways over the seven days or the month turns it.
for (const id of ['strip', 'month']) {
  let from = null; $(id).addEventListener('touchstart', e => { from = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
  $(id).addEventListener('touchend', e => { const t = e.changedTouches[0], dx = from ? t.clientX - from.clientX : 0; if (Math.abs(dx) > 50 && Math.abs(dx) > 1.6 * Math.abs(t.clientY - from.clientY)) { if (e.cancelable) e.preventDefault(); id === 'month' ? turnMonth(dx < 0 ? 1 : -1) : turnBy(dx < 0 ? 1 : -1); } from = null; });
}
// Pinching resizes the words, as in a messaging app; each phone keeps its own size.
let size = +recall('care-size') || 1, pinch = null; const spread = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), setSize = s => { size = Math.min(1.3, Math.max(.85, s)); document.documentElement.style.fontSize = size === 1 ? '' : size * 100 + '%'; }; setSize(size);
document.addEventListener('touchstart', e => { if (e.touches.length === 2) pinch = { from: spread(e.touches) || 1, size }; }, { passive: true });
document.addEventListener('touchmove', e => { if (!pinch || e.touches.length !== 2) return; if (e.cancelable) e.preventDefault(); setSize(pinch.size * spread(e.touches) / pinch.from); }, { passive: false });
document.addEventListener('touchend', e => { if (pinch && e.touches.length < 2) { pinch = null; remember('care-size', size); stick(); } });

/* ---- changing things ---- */
function act(op, { say, soon, slip } = {}) { // slip: a swipe or a drop, easily done by accident, so its message has an Undo
  op.by = me; op.t = Math.max(Date.now(), (queue.at(-1)?.t || 0) + 1); const n = state.n; const next = { ...state }; apply(next, op, called); if (next.n === n) return false;
  queue.push(op); state = next; save(); draw(); sync();
  const near = soon && num(soon) - num(at.date) <= 2 && num(soon) >= num(at.date); toast(say || 'Saved', near ? { text: `Tell ${them()}`, go: () => tapBell() } : null, slip ? () => act({ op: 'undo', of: op.t, whose: me }, { say: 'Taken back' }) : null); return true;
}
let toasting;
function toast(text, button, undo) {
  const t = $('toast'); clearTimeout(toasting); t.replaceChildren(el('span', '', text)); if (button) { const b = el(button.href ? 'a' : 'button', 'solid', button.text); if (button.href) b.href = button.href; b.onclick = () => { t.hidden = true; button.go?.(); }; t.append(b); }
  if (undo) { const u = el('button', 'link', 'Undo'); u.onclick = () => { t.hidden = true; undo(); }; t.firstChild.after(u); }
  t.hidden = false; toasting = setTimeout(() => { t.hidden = true; }, button || undo ? 9000 : 3500);
}
// A row of buttons with one picked. all: [[value, words], …]
function choose(box, all, now, pick) { box.replaceChildren(...all.map(([v, t]) => { const b = el('button', '', t); b.setAttribute('aria-pressed', v === now); b.onclick = () => pick(v); return b; })); }
const show = d => { d.showModal(); d.scrollTop = 0; };
document.querySelectorAll('dialog').forEach(d => { if (!['who', 'ask', 'bell-box'].includes(d.id)) { const x = el('button', 'x'); x.innerHTML = ICON.x; x.dataset.close = ''; x.setAttribute('aria-label', 'Close'); d.prepend(x); } d.addEventListener('click', e => { if (e.target === d && d.id !== 'who') d.close(); }); d.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => d.close(); }); });
const sure = (t, p, yes) => new Promise(ok => { $('ask-t').textContent = t; $('ask-p').textContent = p; $('ask-yes').textContent = yes; const d = $('ask'); d.returnValue = ''; d.onclose = () => ok(d.returnValue === 'yes'); show(d); });
function heads(box, on, pick) { box.replaceChildren(...Object.keys(US).map(w => { const b = el('button', '', face(w), nameOf(w)); b.setAttribute('aria-pressed', on.includes(w)); b.onclick = () => pick(on.includes(w) ? on.filter(x => x !== w) : [...on, w]); return b; })); }

/* ---- a visit ---- */
let F = null; // what's on the sheet: { v: the one that's changed, ... }
const START = { day: ['10:00', '14:00'], eve: ['17:30', '20:30'], night: ['', ''] };
// The hours to suggest: what this person did last for that shift, else anyone, else the usual.
function suggest(who, shift) {
  const all = happening(state, plusDays(at.date, -90), plusDays(at.date, 21)).filter(v => v.shift === shift && !v.off && (v.start || v.end)), mine = all.filter(v => v.who === who).at(-1);
  if (mine) return [mine.start, mine.end]; const p = personOf(state, who); if (p?.kind === 'nurse' || p?.kind === 'doctor') return ['10:00', ''];
  const any = all.filter(v => ['helper', 'family'].includes(personOf(state, v.who)?.kind)).at(-1); return any ? [any.start, any.end] : START[shift];
}
const plain = p => p && (p.kind === 'nurse' || p.kind === 'doctor'); // no shifts, just a time
function openVisit(v, given = {}) {
  const date = given.date || at.date;
  F = v ? { v, who: v.who, shift: v.shift, wake: v.wake, slept: v.auto ? null : v.slept, guess: v.guess, star: v.star, start: v.start, end: v.end, note: v.note, with: v.with, date: v.on, scope: 'day', every: 0, days: [], until: '' } : { v: null, wake: 0, slept: null, guess: 1, who: given.who || '', shift: given.shift || '', start: '', end: '', note: '', with: [], date, scope: 'day', every: 0, days: [weekday(num(date))], until: '', given: !!given.shift };
  const rule = v?.every ? state.visits.find(x => x.id === v.id) : null; if (rule) Object.assign(F, { rule, every: rule.every, days: rule.days, until: rule.until });
  if (!v) { if (!F.shift) F.shift = personOf(state, F.who)?.usual || (happening(state, date, date).some(x => x.shift === 'day' && !x.off) ? 'eve' : 'day'); [F.start, F.end] = suggest(F.who, F.shift); }
  $('v-note').value = F.note; $('v-said').value = v?.said || ''; F.did = [...(v?.did || [])]; $('v-date').value = F.date; F.key = 'day'; F.split = given.split; drawVisit(); show($('visit')); if (given.split) $('v-sleep').scrollIntoView({ block: 'center' });
}
const sheetHours = () => hours({ ...F, on: F.date });
// An overnight is four times in a row: comes, asleep, awake, leaves, a quarter of an hour at a time.
const quarter = t => t && clock(Math.round(mins(t) / 15) * 15), napNow = () => F.slept ? clipNap({ ...F, on: F.date }, F.slept[0] || [F.start, F.start]) : guessNap(state, { ...F, on: F.date })[0];
const nightOver = (d, v) => d < at.date && !(d === plusDays(at.date, -1) && nextDay(v) && (mins(v.end) ?? 480) > at.min) || d === at.date && !nextDay(v) && !!v.end && mins(v.end) <= at.min;
const wheel = f => APPLE && document.activeElement === f; // an iPhone's time wheel is still open on it
function setNap(k, t, step) {
  const all = sheetHours() * 60, a = mins(F.start), off = t => { const m = (mins(t) - a + 1440) % 1440; return m || t !== F.end ? m : all; }, now = napNow().map(off), [lo, hi] = k ? [now[0], all] : [0, now[1]], fits = m => m >= lo && m <= hi;
  let m = step ? Math.min(hi, Math.max(lo, now[k] + step)) : off(quarter(t)); if (!fits(m)) m = fits((m + 720) % 1440) ? (m + 720) % 1440 : m > all ? k ? all : 0 : k ? lo : hi; // AM for PM is an easy slip
  now[k] = m; F.guess = 0; F.slept = [now.map(m => clock(a + m))];
}
[['v-sleep', 0], ['v-woke', 1]].forEach(([id, k]) => { $(id).onchange = () => { if (!$(id).value) return drawVisit(); keep(); setNap(k, $(id).value); drawVisit(); }; });
for (const id of ['v-start', 'v-end', 'v-sleep', 'v-woke']) $(id).onblur = () => { if (APPLE) drawVisit(); };
$('visit').querySelectorAll('[data-nap]').forEach(b => { b.onclick = () => { const [id, n] = b.dataset.nap.split(','); keep(); setNap(id === 'woke' ? 1 : 0, '', +n); drawVisit(); }; });
// How it repeats, as the sheet has it. Once a month goes by the day picked: the 12th, a Tuesday, is around the second Tuesday. Each month's own date is then set by itself.
const plan = () => F.every !== 'month' ? { every: F.every, days: F.days } : F.rule?.every === 'month' && F.date === F.v.on ? { every: 'month', days: F.rule.days, nth: F.rule.nth } : { every: 'month', days: [weekday(num(F.date))], nth: nthOf(F.date) };
function drawVisit() {
  // An overnight is always a one-off, so it says nothing about repeating. Back to daytime or evening, what was picked before is there again.
  const { v, rule } = F, p = personOf(state, F.who), once = F.shift === 'night' && rule?.shift !== 'night'; if (once && F.scope !== 'day') { F.often = F.scope; F.scope = 'day'; } else if (!once && F.often) { F.scope = F.often; F.often = ''; }
  if (F.scope === 'month' && F.who && !plain(p)) F.scope = 'day'; // only a nurse or a doctor comes once a month
  const on = F.scope === 'on', monthly = F.scope === 'month', lasting = rule && monthly; F.every = monthly ? 'month' : 0; if (on && (!F.week || F.weekFor !== F.who)) startWeek(); const x = now();
  const wday = [...new Set(happening(state, plusDays(at.date, -45), plusDays(at.date, 21)).filter(x => x.shift === F.shift).map(x => x.who))];
  $('v-t').textContent = v ? dayText(v.on) : 'Who’s coming?';
  const rank = p => (p.id === F.v?.who ? -1 : p.usual === F.shift ? 0 : wday.includes(p.id) ? 1 : KINDS.indexOf(p.kind) + 2), list = present().sort((a, b) => rank(a) - rank(b)); if (v && !US[F.v.who] && !list.some(x => x.id === F.v.who) && personOf(state, F.v.who)) list.unshift(personOf(state, F.v.who));
  const row = $('v-who'), slid = row.scrollLeft; row.classList.toggle('line', !!v);
  row.replaceChildren(...[...list.map(p => p.id), ...Object.keys(US)].map(who => { const b = tint(el('button', '', face(who), title(who)), colours(who)); b.setAttribute('aria-pressed', who === F.who); if (who === F.who && personOf(state, who)) { b.classList.add('more'); b.setAttribute('aria-label', `${title(who)}, picked. Open their card`); } b.onclick = () => { const was = F.who; keep(); if (was === who && personOf(state, who)) return openCard(who); F.who = who; if (!v && was !== who) { const p = personOf(state, who); if (!F.given && p?.usual) F.shift = p.usual; [F.start, F.end] = suggest(who, F.shift); } drawVisit(); }; return b; }), (() => { const b = el('button'); b.innerHTML = `<span class="nobody">${ICON.plus}</span>`; b.append('New'); b.onclick = () => { keep(); openPerson(id => { F.who = id; const p = personOf(state, id); if (!v) { if (!F.given && p.usual) F.shift = p.usual; [F.start, F.end] = suggest(id, F.shift); } drawVisit(); }); }; return b; })()); row.scrollLeft = slid;
  $('v-shift-box').hidden = plain(p) || on; choose($('v-shift'), SHIFTS.map(s => [s, SHIFT[s]]), F.shift, s => { keep(); if (s !== F.shift) { F.shift = s; [F.start, F.end] = suggest(F.who, s); } drawVisit(); });
  const h = sheetHours(), night = F.shift === 'night', split = night && !!h && p?.kind === 'helper' && !v?.off && F.scope === 'day', nap = night && h ? napNow() : null, put = (id, t) => { if ($(id).value !== t && !wheel($(id))) $(id).value = t; };
  put('v-start', x?.start || ''); put('v-end', x?.end || ''); for (const id of ['v-start', 'v-end']) $(id).closest('.time').hidden = !x; $('v-note-box').hidden = !x; $('v-clear').hidden = !x?.end || night && !on; F.auto = !F.slept; F.wake = nap ? nightSplit({ ...F, on: F.date }, [nap]).awake : 0;
  $('v-split').hidden = !split; $('v-nap').hidden = !split;
  if (split) {
    const r = payOn(p, F.date); put('v-sleep', nap[0]); put('v-woke', nap[1]);
    $('v-split-sum').textContent = F.guess ? 'His bed and wake times are a guess.' : ''; $('v-split-sum').hidden = !F.guess;
    $('v-rates').hidden = !!p.elsewhere || !!(r?.night && (r.awake || r.rate)); $('v-rates').textContent = r?.rate && !r.night ? 'Add a rate for asleep' : 'Add their rates'; $('v-rates').onclick = () => { keep(); openCard(p.id, 'pay'); };
  }
  $('v-went').hidden = !v || v.off || v.on > at.date || on; const b = $('v-star'); b.hidden = !v || US[v.who] || personOf(state, v.who)?.kind === 'doctor'; b.innerHTML = ICON.star; b.append('Good job'); b.setAttribute('aria-checked', !!F.star); b.onclick = () => { keep(); F.star = F.star ? 0 : 1; drawVisit(); };
  $('v-did').replaceChildren(...(state.ticks || []).filter(x => !x.gone || F.did.includes(x.id)).map(x => { const c = el('button', 'check'), i = el('i'), on = F.did.includes(x.id); c.type = 'button'; i.innerHTML = ICON.check; c.append(i, x.name); c.setAttribute('role', 'checkbox'); c.setAttribute('aria-checked', on); c.onclick = () => { keep(); F.did = on ? F.did.filter(y => y !== x.id) : [...F.did, x.id]; drawVisit(); }; return c; }));
  $('v-scope-box').hidden = v?.off || once; choose($('v-scope'), plain(p) || rule?.every === 'month' ? [...SCOPES, ['month', 'Monthly']] : SCOPES, F.scope, s => { keep(); F.scope = s; drawVisit(); });
  $('v-date-box').hidden = on && !F.who; $('v-date').value = on ? F.from : F.date; $('v-date-t').textContent = on ? 'Starting' : monthly ? rule?.every === 'month' ? 'Usual day' : 'First one' : 'Day';
  $('v-every-box').hidden = !on && !monthly; $('v-days').hidden = !on || !F.who; $('v-twice').hidden = $('v-which').hidden = $('v-week-foot').hidden = true; if (on) drawDays(); else $('v-keeps').textContent = 'The other months are penciled in. Tap one to set its date.';
  const key = on ? 'on' + F.sel.map(s => F.week.indexOf(s)) : 'day'; if (key !== F.key) { F.key = key; $('v-note').value = x?.note || ''; } F.shown = { start: $('v-start').value, end: $('v-end').value, note: $('v-note').value };
  $('v-with-box').hidden = !plain(p) || !x; if (x) heads($('v-with'), x.with, w => { keep(); set('with', w); drawVisit(); });
  const off = $('v-off'); off.hidden = !rule || on; off.textContent = v?.off ? 'Coming after all' : lasting ? `Stop coming from ${monthDay(v.key)} on` : rule?.every === 'month' ? 'Not coming this month' : 'Not coming this day'; $('v-usual').hidden = !v?.changed || lasting || on; $('v-save').hidden = !!v?.off; $('v-drop').hidden = !v || !!rule || on; $('v-trip').hidden = !!v || on;
  sum();
}
/* Recurring days: the whole regular week of whoever is picked, one slot for each day they come. A tap on a day shows its hours and picks every day with the same ones, to change together;
   a tap on a picked one leaves it out. New days are picked together too. Nothing is sent before Save. */
const now = () => F.scope === 'on' ? F.sel[0] : F, set = (k, x) => { if (F.scope === 'on') F.sel.forEach(s => { s[k] = x; }); else F[k] = x; };
const nextOn = (d, from) => plusDays(from, (d - weekday(num(from)) + 7) % 7), later = (a, b) => a > b ? a : b;
// One regular week for each person, the same from whichever day it's opened: every routine that has no end. One that ends is only finishing its last visits, so it isn't part of it.
const weekOf = who => state.visits.filter(r => r.who === who && r.every && !r.until), runs = (r, d) => r && (!r.until || nextOn(d, later(F.from, r.date)) <= r.until);
function startWeek() {
  const { v, rule, who } = F, d = weekday(num(v ? v.key : F.date)); F.from ||= v ? later(v.on, at.date) : F.date; F.weekFor = who; F.gone = []; F.sel = [];
  F.week = weekOf(who).filter(r => r.every === 1 && r.shift !== 'night').flatMap(r => r.days.map(d => ({ id: r.id, d, start: r.start, end: r.end, note: r.note, with: r.with, shift: r.shift, was: r }))).sort((a, b) => a.d - b.d || (a.start < b.start ? -1 : 1));
  const mine = F.week.filter(s => s.d === d), hit = mine.find(s => s.id === rule?.id) || mine.find(s => (s.shift === 'day') === (F.shift === 'day')) || mine[0]; if (hit) group(hit);
}
// The day it was opened from, when it's not in the week yet: tapping it starts with that visit's hours, and takes that day over from whoever has it.
function opened(d) { const { v, rule, who } = F; return d === weekday(num(v ? v.key : F.date)) && F.shift !== 'night' && !F.week.some(s => s.d === d && (s.id === rule?.id || twin(s, F))) ? { start: F.start, end: F.end, with: F.with, more: { note: v ? F.note : '', take: rule && rule.who !== who ? rule.id : '', one: v && !rule ? v.id : '' } } : null; }
function fresh(d, like, more) { const s = { id: '', d, start: like?.start || '10:00', end: like ? like.end : '14:00', note: '', with: like?.with || [], shift: '', now: 1, ...more }; F.week.push(s); F.sel.push(s); }
const only = s => { F.week.forEach(x => { x.now = 0; }); F.sel = s ? [s] : []; };
const twin = (a, b) => a.start === b.start && a.end === b.end, group = s => { only(); F.sel = F.week.filter(x => twin(x, s)); };
function tapDay(d) {
  keep(); const slots = F.week.filter(s => s.d === d), s = slots[0], picked = F.sel.filter(x => x.d === d), like = F.sel[0] || F.last;
  if (picked.length) { F.last = { ...like }; F.week = F.week.filter(x => !(x.now && picked.includes(x))); F.sel = F.sel.filter(x => x.d !== d); }
  else if (!s) { const o = opened(d); if (o && !F.sel.length) fresh(d, o, o.more); else { if (!F.sel.every(x => x.now)) only(); fresh(d, F.sel.length || !o ? like : o, o?.more); } }
  else if (F.sel.length && F.sel.every(x => twin(x, slots.find(y => twin(y, F.sel[0])) || s))) F.sel.push(slots.find(y => twin(y, F.sel[0])) || s); else group(s);
  drawVisit();
}
const slotTime = s => { const a = s.start ? hourText(s.start, 1) : '', b = s.end ? hourText(s.end, 1) : ''; return !b ? [a] : (a + b).length < 5 ? [`${a}–${b}`] : [a + '–', b]; };
function drawDays() {
  const { sel, week } = F, days = [...new Set(sel.map(s => s.d))].sort(), pair = days.length === 1 ? week.filter(s => s.d === days[0]).sort((a, b) => a.start < b.start ? -1 : 1) : [];
  $('v-days').replaceChildren(...[...'SMTWTFS'].map((t, d) => { const slots = week.filter(s => s.d === d), b = el('button', slots.length ? 'has' : '', t, ...(slots.length > 1 ? [el('small', '', 'twice')] : slots.length ? slotTime(slots[0]).map(t => el('small', '', t)) : [])); b.setAttribute('aria-pressed', days.includes(d)); b.setAttribute('aria-label', [dayName(iso(d + 3)), ...slots.map(s => timeText(s))].join(', ')); b.onclick = () => tapDay(d); return b; }));
  const theirs = week.filter(s => s.take && weekOf(F.rule.who).some(r => r.id === s.take)), from = theirs.length && state.visits.find(r => r.id === theirs[0].take);
  $('v-keeps').textContent = !F.who ? 'Pick who’s coming first.' : from ? `${title(from.who)} won’t come on ${daysText(theirs.map(s => s.d))} anymore.` : !sel.length ? 'Tap a day to set its hours.' : '';
  $('v-twice').hidden = pair.length < 2; if (pair.length > 1) choose($('v-twice'), pair.map(s => [s, timeText(s)]), sel[0], s => { keep(); only(s); drawVisit(); });
  $('v-which').hidden = $('v-week-foot').hidden = !sel.length; $('v-which').textContent = daysText(days).replace(/^./, c => c.toUpperCase()); $('v-twice-add').hidden = pair.length !== 1 || !!sel[0]?.now; $('v-away').textContent = `Take off ${pair.length > 1 ? timeText(sel[0]) : daysText(days)}`;
}
$('v-away').onclick = () => { keep(); F.last = { ...F.sel[0] }; F.gone.push(...F.sel.filter(s => s.id)); F.week = F.week.filter(s => !F.sel.includes(s)); only(); drawVisit(); };
$('v-twice-add').onclick = () => { keep(); const s = F.sel[0], eve = mins(s.start) >= 960; const o = opened(s.d); only(); fresh(s.d, o || { start: START[eve ? 'day' : 'eve'][0], end: START[eve ? 'day' : 'eve'][1], with: s.with }, o?.more); drawVisit(); };
// What changed, for the server: days of one routine with the same new hours go together. A one-time visit becomes the first of them, unless they start after it.
function weekParts() {
  const parts = new Map(), half = s => s.shift === 'eve', ending = s => state.visits.find(r => r.who === F.who && r.every === 1 && r.until && r.days.includes(s.d) && half(r) === (eve(s) === 'eve') && runs(r, s.d))?.id, eve = s => s.was && s.start === s.was.start ? s.shift : mins(s.start) >= 960 ? 'eve' : 'day';
  for (const s of F.gone) { const p = parts.get('off' + s.id) || { off: 1, from: s.id, days: [], id: newId(), rest: newId() }; p.days.push(s.d); parts.set('off' + s.id, p); }
  for (const s of F.week) {
    const v = { start: s.start, end: s.end, note: tidy(s.note, 200), with: plain(personOf(state, F.who)) ? s.with : [], shift: eve(s) }; if (s.was && ['start', 'end', 'note'].every(k => v[k] === s.was[k]) && JSON.stringify(s.with) === JSON.stringify(s.was.with)) continue;
    const from = s.id || runs(state.visits.find(r => r.id === s.take), s.d) && s.take || ending(s) || '', key = from + JSON.stringify(v), p = parts.get(key) || { from, days: [], v, id: newId(), ...(state.visits.find(r => r.id === from)?.every === 1 ? { rest: newId() } : {}) }; p.days.push(s.d); if (s.one && nextOn(s.d, F.from) === F.v.on) p.id = s.one; parts.set(key, p);
  }
  return [...parts.values()].map(p => ({ ...p, days: p.days.sort() }));
}
const keep = () => {
  if (F.scope === 'on') { for (const k of ['start', 'end', 'note']) { const t = $('v-' + k).value; if (F.sel.length && t !== F.shown[k]) { set(k, t); F.shown[k] = t; } } F.from = $('v-date').value || F.from; return; }
  for (const k of ['start', 'end']) { const t = $('v-' + k).value; F[k] = F.shift === 'night' && t !== F.v?.[k] ? quarter(t) : t; } F.note = $('v-note').value; F.date = $('v-date').value || F.date;
};
function sum() {
  const p = personOf(state, F.who); const idle = !F.who || F.scope === 'on' && !weekParts().length && !(F.v && !F.v.off && F.v.on <= at.date); $('v-save').disabled = idle; $('v-save').style.opacity = idle ? .45 : ''; $('v-save').textContent = F.who ? 'Save' : 'Pick who’s coming';
  if (F.scope === 'on') { const all = F.week.map(s => ({ ...s, on: nextOn(s.d, F.from) })), h = all.reduce((n, s) => n + (hours(s) || 0), 0), c = p?.kind === 'helper' && !p.elsewhere ? all.reduce((n, s) => n + cost(p, s), 0) : 0, n = new Set(all.map(s => s.d)).size; $('v-sum').textContent = !F.who ? '' : [`${title(F.who)}, ${n ? `${n} ${n === 1 ? 'day' : 'days'} a week` : 'no regular days'}`, h ? `${round(h)} ${h === 1 ? 'hour' : 'hours'}` : '', c ? cash(c) + ' a week' : ''].filter(Boolean).join(' · '); return; }
  const v = { ...F, on: F.date }, h = hours(v), lasting = F.scope === 'month', c = p?.kind === 'helper' && !p.elsewhere ? cost(p, v) : 0;
  $('v-sum').textContent = !F.who ? '' : [`${title(F.who)}, ${lasting ? routineText(plan()) : dayText(F.date)}, ${timeText(v)}`, h && !$('v-nap').hidden ? `${hoursText(h - F.wake)} asleep, ${hoursText(F.wake)} awake` : h ? `${round(h)} ${h === 1 ? 'hour' : 'hours'}${nextDay(v) && F.shift !== 'night' ? ', until the next morning' : ''}` : '', c ? cash(c) + (lasting ? ' each time' : '') : ''].filter(Boolean).join(' · ');
}
for (const id of ['v-start', 'v-end', 'v-date']) $(id).onchange = () => { keep(); drawVisit(); }; $('v-note').oninput = () => { if (F.scope === 'on') { keep(); sum(); } };
$('visit').querySelectorAll('[data-step]').forEach(b => { b.onclick = () => { keep(); const [k, n] = b.dataset.step.split(','), x = now(), t = mins(x[k]), night = F.scope !== 'on' && F.shift === 'night', usual = START[F.scope === 'on' ? 'day' : F.shift]; set(k, t === null ? k === 'start' ? usual[0] || '20:00' : x.start ? clock(night ? 480 : mins(x.start) + 60) : usual[1] || '08:00' : clock(t + (night ? n / 2 : +n))); drawVisit(); }; });
$('v-clear').onclick = () => { keep(); set('end', ''); if (F.scope !== 'on' && F.shift === 'night') F.start = ''; drawVisit(); };
const lightUp = (id, d) => lit.set(id + d, Date.now());
$('visit').querySelector('form').onsubmit = e => {
  e.preventDefault(); keep(); if (!F.who) return; const { v, rule } = F, p = personOf(state, F.who), note = tidy(F.note, 200), shift = plain(p) ? mins(F.start) >= 960 ? 'eve' : 'day' : F.shift, base = { who: F.who, start: F.start, end: F.end, shift, note, with: plain(p) ? F.with : [] };
  $('visit').close(); let op, d = F.date;
  const went = v && !v.off && v.on <= at.date, marks = went ? [['star', F.star ? 1 : 0, v.star], ['said', tidy($('v-said').value, 300), v.said]].filter(([, a, b]) => a !== b) : [], did = went ? [...new Set([...F.did, ...v.did])].filter(x => F.did.includes(x) !== v.did.includes(x)) : [], sure = v?.guess && F.split && nightOver(d, F), naps = F.slept || sure ? [napNow()] : null, split = !$('v-split').hidden && naps && (JSON.stringify(naps) !== JSON.stringify(v?.slept) || sure) ? [['slept', naps]] : [], mark = () => { did.forEach(x => act({ op: 'mark', id: op.v?.id || rule?.id || v.id, date: op.op === 'visit' && !op.v.every ? d : v.key, k: 'did', tick: x, to: F.did.includes(x) ? 1 : 0 }, { say: 'Noted' })); [...marks, ...split].map(([k, to]) => act({ op: 'mark', id: op.v?.id || rule?.id || v.id, date: op.op === 'visit' && !op.v.every ? d : v.key, k, to, ...(k === 'slept' && !nightOver(d, F) ? { guess: 1 } : {}) }, { soon: k === 'slept' ? d : '', say: k === 'star' ? to ? `A star for ${title(F.who)}` : 'Star taken off' : k === 'slept' ? `${title(F.who)}, ${dayText(d)}: ${sleepText(to)}` : 'Noted' })); };
  if (F.scope === 'on') { op = {}; mark(); const parts = weekParts(); if (parts.length && act({ op: 'week', who: F.who, date: F.from, parts }, { soon: F.from, say: `${title(F.who)}’s regular days are saved` })) sound('plop'); return; }
  if (rule && F.scope === 'day') {
    op = { op: 'day', id: rule.id, date: v.key, ex: { ...base, on: d } }; lightUp(rule.id, d);
  } else if (rule) {
    const how = plan(), next = { ...rule, ...base, ...how, until: F.until }, rest = F.who !== rule.who && rule.days.some(x => !how.days.includes(x)); d = how.every === 'month' && F.date < v.key ? F.date : v.key;
    op = v.key <= rule.date && F.who === rule.who ? { op: 'visit', v: { ...next, date: d < rule.date ? d : rule.date, ex: Object.fromEntries(Object.entries(rule.ex || {}).filter(([k]) => k !== v.key)) } } : { op: 'from', id: rule.id, date: d, v: { ...next, id: newId() }, ...(rest ? { rest: newId() } : {}) };
  } else { const id = v?.id || newId(); op = { op: 'visit', v: { ...(v ? state.visits.find(x => x.id === id) : {}), ...base, id, date: d, ...plan(), ...(F.every ? {} : { days: [] }), until: F.every ? F.until : '', ex: {} } }; lightUp(id, d); }
  if (!act(op, { soon: d, say: `${title(F.who)}, ${op.op === 'day' || !F.every ? dayText(d) : routineText(plan()) + ', saved'}${op.op === 'day' || !F.every ? ', ' + timeText({ ...base }) : ''}` })) { if (op.op === 'day' && unsure(v, at.date)) act({ op: 'mark', id: rule.id, date: v.key, k: 'set', to: 1 }, { soon: d, say: `${title(F.who)}, ${dayText(d)}: the date is set` }); mark(); return; } mark();
  sound('plop'); if (!$('d' + d) || view !== 'week') return; const r = $('d' + d).getBoundingClientRect(); if (r.top < 120 || r.bottom > innerHeight) go(d);
};
$('v-off').onclick = () => { const { v, rule } = F; $('visit').close(); if (v.off) return act({ op: 'day', id: rule.id, date: v.key, ex: { who: v.who, on: v.on, start: v.start, end: v.end, shift: v.shift, note: v.note, with: v.with } }, { soon: v.key, say: `${title(v.who)} is coming ${dayText(v.key)}` }); F.scope === 'month' ? act({ op: 'stop', id: rule.id, until: plusDays(v.key, -1) }, { soon: v.key, say: `${title(rule.who)} no longer comes ${routineText(rule)}` }) : act({ op: 'day', id: rule.id, date: v.key, ex: { off: 1 } }, { soon: v.on, say: `${title(v.who)} isn’t coming ${dayText(v.on)}` }); };
$('v-usual').onclick = () => { const { v, rule } = F; $('visit').close(); act({ op: 'day', id: rule.id, date: v.key, ex: null }, { soon: v.on, say: 'Back to the usual' }); };
$('v-drop').onclick = () => { const { v } = F; $('visit').close(); act({ op: 'drop', id: v.id }, { soon: v.on, say: `Removed ${title(v.who)}, ${dayText(v.on)}` }); };
$('v-trip').onclick = () => { $('visit').close(); openTrip(null, F.date); };

// The checkoffs themselves: their names are only ever in the calendar's own data.
function openTicks() {
  const draw = () => $('k-list').replaceChildren(...(state.ticks || []).filter(x => !x.gone).map(x => { const li = el('li'), b = el('button', 'link', 'Remove'); b.type = 'button'; b.setAttribute('aria-label', `Remove ${x.name}`); b.onclick = () => { act({ op: 'tick', x: { ...x, gone: 1 } }, { say: `${x.name} is off the list`, slip: 1 }); draw(); }; li.append(el('span', '', x.name), b); return li; }));
  $('k-new').value = ''; draw(); show($('ticks')); $('ticks').querySelector('form').onsubmit = e => { e.preventDefault(); const name = tidy($('k-new').value, 24), old = (state.ticks || []).find(x => x.name.toLowerCase() === name.toLowerCase()); if (name && (!old || old.gone)) act({ op: 'tick', x: { id: old?.id || newId(), name } }, { say: `Added ${name}` }); $('k-new').value = ''; draw(); };
}
$('ticks').addEventListener('close', () => { if ($('visit').open) { keep(); drawVisit(); } }); $('v-ticks').onclick = () => { keep(); openTicks(); };

/* ---- the quick sheet, from holding a card: someone else for that day, or running late ---- */
const SCOPES = [['day', 'Just this day'], ['on', 'Recurring days']], each = (rule, v) => rule.every === 'month' ? 'every month' : rule.every === 1 ? dayName(v.key) + 's' : `every ${rule.every} weeks on ${dayName(v.key)}`; // the same two names everywhere, whoever and whatever it is
const giveOn = (v, who, rule) => act({ op: 'from', id: rule.id, date: v.key, v: { ...rule, id: newId(), who, days: [weekday(num(v.key))] }, rest: newId() }, { soon: v.on, slip: 1, say: `${title(who)}, ${each(rule, v)}` }); // the other weekdays stay as they are
const setWho = (v, who) => { const x = state.visits.find(y => y.id === v.id); if (!x) return; lightUp(v.id, v.on); const about = { soon: v.on, say: `${title(who)}, ${dayText(v.on)}` }; return act(x.every ? { op: 'day', id: x.id, date: v.key, ex: { who, on: v.on, start: v.start, end: v.end, shift: v.shift, note: v.note, with: v.with } } : { op: 'visit', v: { ...x, who } }, about); };
const lastingOf = v => { const r = v.every && state.visits.find(x => x.id === v.id); return r && (v.shift !== 'night' || r.shift === 'night') ? r : null; }; // a regular day that became an overnight, once, is a one-off
function openQuick(v) {
  const p = personOf(state, v.who), nurse = plain(p), over = v.on < at.date;
  $('q-t').textContent = title(v.who); $('q-when').textContent = `${dayText(v.on)}, ${timeText(v)}`;
  $('q-late').hidden = $('q-late-t').hidden = over; choose($('q-late'), [[15, '15 min'], [30, '30 min'], [60, '1 hour'], ...(v.late ? [[0, 'Not late']] : [])], v.late || -1, n => { $('quick').close(); act({ op: 'mark', id: v.id, date: v.key, k: 'late', to: n }, { soon: v.on, say: n ? `${title(v.who)} is late, about ${lateText(n)}` : `${title(v.who)} is on time after all` }); });
  const often = new Map(); for (const x of happening(state, plusDays(at.date, -45), plusDays(at.date, 14))) if (x.shift === v.shift) often.set(x.who, (often.get(x.who) || 0) + 1);
  const list = present().filter(x => x.id !== v.who && (nurse ? x.kind === p.kind : ['helper', 'family'].includes(x.kind))).sort((a, b) => (b.usual === v.shift) - (a.usual === v.shift) || (often.get(b.id) || 0) - (often.get(a.id) || 0)).map(x => x.id);
  const rule = lastingOf(v); let scope = 'day'; const pick = () => choose($('q-scope'), SCOPES, scope, s => { scope = s; pick(); }); if (rule) pick(); $('q-scope').hidden = !rule;
  $('q-who').replaceChildren(...[...list, ...(nurse ? [] : Object.keys(US).filter(w => w !== v.who))].map(who => { const b = tint(el('button', '', face(who), title(who)), colours(who)); b.onclick = () => { $('quick').close(); if (scope === 'on' && who !== rule.who) giveOn(v, who, rule); else setWho(v, who); sound('plop'); }; return b; }));
  $('q-who-t').hidden = !$('q-who').children.length; show($('quick'));
}

/* ---- one card dropped on another: the two trade places, just then or from now on ---- */
const trade = (v, to, always) => { lightUp(v.id, v.on); lightUp(to.id, to.on); if (act({ op: 'swap', a: { id: v.id, date: v.key }, b: { id: to.id, date: to.key }, ...(always ? { always: 1, ids: [newId(), newId(), newId(), newId()] } : {}) }, { soon: v.on < to.on ? v.on : to.on, slip: 1, say: `${title(v.who)} and ${title(to.who)} trade places${always ? ' from now on' : ''}` })) sound('plop'); };
function openTrade(v, to) {
  const then = (who, x) => { const r = x.every && state.visits.find(y => y.id === x.id); return `${title(who)}, ${r ? each(r, x) : dayText(x.on)}`; };
  $('x-day').replaceChildren(SCOPES[0][1], el('small', '', `${title(to.who)}, ${dayText(v.on)}`), el('small', '', `${title(v.who)}, ${dayText(to.on)}`)); $('x-on').replaceChildren(SCOPES[1][1], el('small', '', then(to.who, v)), el('small', '', then(v.who, to)));
  $('x-day').onclick = () => { $('trade').close(); trade(v, to); }; $('x-on').onclick = () => { $('trade').close(); trade(v, to, true); }; show($('trade'));
}

/* ---- a card in hand. Sideways: not coming that day. Held: let go for the quick sheet, or drop it on another card and the two trade places ---- */
let hand = null; const FAR = 104, mayTrade = (a, b) => { const k = v => { const p = personOf(state, v.who); return plain(p) ? p.kind : 'helper'; }; return a !== b && !b.off && a.who !== b.who && k(a) === k(b); };
function letGo(done) {
  const h = hand; if (!h) return; clearTimeout(h.timer); cancelAnimationFrame(h.frame); const free = () => { if (hand === h) hand = null; if (waiting) { waiting = false; draw(); } };
  if (h.how === 'swipe') {
    const go = done && h.dx < -FAR; h.how = 'over'; h.row.classList.add('back'); h.card.style.transform = go ? `translateX(${-h.row.offsetWidth - 20}px)` : '';
    setTimeout(() => { h.under.remove(); h.row.classList.remove('slid', 'back'); h.card.style.transform = ''; free(); if (go) dropDay(h.v); }, STILL.matches ? 20 : 180); return;
  }
  if (h.how === 'drag') {
    const { v, over, moved } = h; h.how = 'over'; h.row.classList.remove('held'); over?.classList.remove('over'); const to = over && rowVisit.get(over);
    if (to || !moved) { h.ghost.remove(); free(); } else { h.ghost.classList.add('settle'); setTimeout(() => { h.ghost.remove(); free(); }, STILL.matches ? 0 : 180); }
    if (done && to) { if ((lastingOf(v) || lastingOf(to)) && v.id !== to.id && ![v, to].some(x => x.every && !lastingOf(x))) openTrade(v, to); else trade(v, to); } else if (done && !moved) openQuick(v);
    return;
  }
  free();
}
function dropDay(v) {
  const x = state.visits.find(y => y.id === v.id); if (!x) return; const say = `${title(v.who)} isn’t coming ${v.on === at.date ? 'today' : dayText(v.on)}`;
  act(x.every ? { op: 'day', id: v.id, date: v.key, ex: { off: 1 } } : { op: 'drop', id: v.id }, { soon: v.on, slip: 1, say });
}
function lift() {
  const h = hand, r = h.row.getBoundingClientRect(); if (h.v.off) return; h.how = 'drag'; h.moved = false; navigator.vibrate?.(12);
  h.ghost = h.row.cloneNode(true); h.ghost.className = 'row ghost'; h.ghost.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px`; h.ghost.style.scale = STILL.matches ? '' : '1.03'; document.body.append(h.ghost); h.row.classList.add('held');
  const step = () => { // near the top or the bottom the days roll by
    if (hand !== h || h.how !== 'drag') return; const roof = document.querySelector('.top').getBoundingClientRect().bottom, up = roof + 50 - h.y, down = h.y - (innerHeight - 90);
    if (h.moved && up > 0) scrollBy(0, -Math.min(14, 2 + up / 6)); else if (h.moved && down > 0) scrollBy(0, Math.min(14, 2 + down / 6)); if (h.moved) aim(); h.frame = requestAnimationFrame(step);
  }; h.frame = requestAnimationFrame(step);
}
function aim() {
  const h = hand, under = document.elementFromPoint(h.x, h.y)?.closest('#week .row'), to = under && under !== h.row && !document.elementFromPoint(h.x, h.y).closest('.top') && rowVisit.get(under), over = to && mayTrade(h.v, to) ? under : null;
  if (over !== h.over) { h.over?.classList.remove('over'); over?.classList.add('over'); h.over = over; if (over) navigator.vibrate?.(8); }
}
function take(row, x, y) { const v = rowVisit.get(row); if (!v || hand) return; hand = { row, card: row.querySelector('.visit'), v, x, y, x0: x, y0: y, how: 'maybe' }; hand.timer = setTimeout(lift, 380); }
function move(x, y, mouse) { // says whether the finger is ours, so the page doesn't scroll
  const h = hand, dx = x - h.x0, dy = y - h.y0; h.x = x; h.y = y;
  if (h.how === 'maybe') {
    if (mouse) { if (Math.hypot(dx, dy) > 6) { clearTimeout(h.timer); lift(); } }
    else if (dx < -10 && -dx > Math.abs(dy) * 1.4 && !h.v.off) { clearTimeout(h.timer); h.how = 'swipe'; h.x0 = x; h.dx = 0; h.under = el('div', 'under', state.visits.find(z => z.id === h.v.id)?.every ? 'Not this day' : 'Remove'); h.row.classList.add('slid'); h.row.prepend(h.under); return true; }
    else { if (Math.hypot(dx, dy) > 9) letGo(false); return false; }
  }
  if (h.how === 'swipe') { h.dx = Math.min(0, dx); const far = h.dx < -FAR; if (far !== !!h.far) { h.far = far; h.under.classList.toggle('far', far); if (far) navigator.vibrate?.(8); } h.card.style.transform = `translateX(${h.dx}px)`; return true; }
  if (h.how === 'drag') { if (!h.moved && Math.hypot(dx, dy) > 9) { h.moved = true; h.ghost.className = 'ghost chip'; h.ghost.style.cssText = ''; h.ghost.replaceChildren(face(h.v.who)); } // only the face travels, so the card below can be read
    if (h.moved) { h.ghost.style.left = x - 34 + 'px'; h.ghost.style.top = y - (mouse ? 34 : 78) + 'px'; aim(); } return true; }
  return h.how === 'over';
}
$('week').addEventListener('touchstart', e => { if (e.touches.length > 1) return letGo(false); const row = e.target.closest('.row'); if (row && !e.target.closest('.star')) take(row, e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
document.addEventListener('touchmove', e => { if (hand && e.touches.length === 1 && move(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault(); }, { passive: false });
document.addEventListener('touchend', e => { if (hand && hand.how !== 'maybe' && e.cancelable) e.preventDefault(); letGo(true); }, { passive: false }); // letting go is not a tap
document.addEventListener('touchcancel', () => letGo(false)); document.addEventListener('contextmenu', e => { if (hand || e.target.closest?.('#week .row')) e.preventDefault(); });
let dragged = 0; $('week').addEventListener('pointerdown', e => { const row = e.target.closest('.row'); if (e.pointerType === 'mouse' && !e.button && row && !e.target.closest('.star')) take(row, e.clientX, e.clientY); });
document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && hand) move(e.clientX, e.clientY, true); });
document.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse' || !hand) return; if (hand.how !== 'maybe') dragged = Date.now(); letGo(true); });
document.addEventListener('click', e => { if (Date.now() - dragged < 80) { e.preventDefault(); e.stopPropagation(); } }, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(false); });

/* ---- a getaway: who covers which part of each day ---- */
let G = null;
function openTrip(a, date) { G = a ? { ...a } : { id: '', from: date, to: plusDays(date, 2), name: '', who: Object.keys(US) }; $('a-name').value = G.name; $('a-from').value = G.from; $('a-to').value = G.to; $('a-t').textContent = a ? G.name || 'Getaway' : 'We’re going away'; $('a-drop').hidden = !a; drawTrip(); show($('trip')); }
function drawTrip() {
  heads($('a-who'), G.who, w => { G.who = w; drawTrip(); }); const t = $('a-cover'); t.hidden = !G.id; if (!G.id) return;
  const head = el('tr'); head.append(el('th', '', ''), ...SHIFTS.map(s => el('th', '', SHIFT[s]))); t.replaceChildren(head); const m = byDay(G.from, G.to);
  for (let n = num(G.from); n <= num(G.to); n++) {
    const d = iso(n), tr = el('tr'); tr.append(el('td', '', dayText(d)));
    for (const s of SHIFTS) { const v = (m.get(d) || []).find(v => v.shift === s && !v.off), b = el('button'); if (v) b.append(face(v.who)); else b.innerHTML = `<span class="nobody">${ICON.plus}</span>`; b.setAttribute('aria-label', v ? `${SHIFT[s]}: ${title(v.who)}` : `${SHIFT[s]}: nobody yet`); b.onclick = () => { $('trip').close(); v ? openVisit(v) : openVisit(null, { date: d, shift: s }); $('visit').addEventListener('close', () => setTimeout(() => { const a = state.away.find(a => a.id === back); if (a && !document.querySelector('dialog[open]')) openTrip(a); }), { once: true }); }; const back = G.id; tr.append(el('td', '', b)); }
    t.append(tr);
  }
}
$('trip').querySelector('form').onsubmit = e => {
  e.preventDefault(); const from = $('a-from').value, to = $('a-to').value, id = G.id || newId(), fresh = !G.id; if (!from) return; $('trip').close();
  act({ op: 'away', a: { id, from, to: to < from ? from : to, name: $('a-name').value, who: G.who } }, { say: 'Getaway saved' }); go(from); if (fresh) openTrip(state.away.find(a => a.id === id)); // straight on to who covers it
};
$('a-drop').onclick = () => { $('trip').close(); act({ op: 'home', id: G.id }, { say: 'Getaway removed' }); };

/* ---- a person ---- */
// Somebody's card is only about the person; when they come is the calendar's. Everything on it is changed in place: tap the face, the name, what they do, the agency or a row, and it opens right there. Closing it, or the card, saves.
let P = null, was = null, part = '', done = null; const PARTS = ['maker', 'name', 'kind', 'via', 'phone', 'note', 'pay'], TYPED = ['name', 'job', 'via', 'phone', 'note'], holder = $('p-parts');
const partBox = k => $(k === 'maker' ? 'p-maker' : `p-${k}-box`);
function fill(p) {
  was = p; P = { ...p }; for (const k of TYPED) $('p-' + k).value = P[k]; const r = oldPay() || {}; $('p-rate').value = r.rate || ''; $('p-night').value = r.night || ''; $('p-awake').value = r.awake || ''; P.by = r.night && r.by || 'hour'; P.payOpen = !!P.pay.length; $('p-from').value = iso(sunday(num(at.date)));
}
// What's in the fields now, as a person; null when nothing says who it is.
function filled() {
  for (const k of TYPED) P[k] = $('p-' + k).value; if (!tidy(P.name) && !tidy(P.job)) return null;
  const amount = id => parseFloat($(id).value.replace(/[^\d.]/g, '')) || 0, rate = amount('p-rate'), night = amount('p-night'), awake = amount('p-awake'), o = oldPay(); let pay = P.pay;
  if (P.payOpen && (!o ? rate || night || awake : rate !== o.rate || night !== o.night || awake !== (o.awake || 0) || P.by !== (o.night && o.by || 'hour'))) { const from = o ? $('p-from').value : ''; pay = [...pay.filter(r => r.from !== from), { from, rate, night, by: P.by, awake }]; } // a raise leaves what's past as it was
  const { by, payOpen, fresh, other, ...p } = P; return { ...p, pay, look: fresh ? '' : p.look };
}
function openCard(id, open = '') { const p = personOf(state, id); if (!p) return; fill(p); drawCard(open); show($('card')); if (open) partBox(open).scrollIntoView({ block: 'center' }); }
function keepCard() { // only what was changed here is sent, so the other phone's changes to the same card stay
  if (!part) return; const p = filled(), id = was.id, now = personOf(state, id); part = ''; if (!now) return; if (!p) return fill(now), toast('Give them a name, or what they come for.');
  const changed = Object.fromEntries(Object.entries(p).filter(([k, v]) => { const to = typeof v === 'string' ? tidy(v) : v; return (to || was[k]) && JSON.stringify(to) !== JSON.stringify(was[k]); }));
  if (Object.keys(changed).length) { act({ op: 'person', some: 1, p: { id, ...changed } }, { say: `Saved ${titleOf({ ...now, ...changed })}` }); if ($('visit').open) drawVisit(); } fill(personOf(state, id) || now);
}
function openPart(k) { const same = part === k; keepCard(); drawCard(same ? '' : k); if (same) return; const f = { name: 'p-name', phone: 'p-phone', note: 'p-note', pay: P.elsewhere || P.pay.length ? '' : 'p-rate' }[k]; if (f) $(f).focus(); partBox(k).parentNode.scrollIntoView({ block: 'nearest' }); }
function drawCard(open) {
  part = open; const p = P, id = p.id, box = $('c-in'), n = digits(p), home = p.kind === 'helper' && !p.elsewhere;
  holder.append(...PARTS.map(partBox)); $('p-maker').hidden = open !== 'maker'; if (open === 'maker' && !P.look) { P.look = 's1-short-t1'; P.fresh = 1; } // only looked at: they keep their smile if (open === 'pay') P.payOpen = true;
  const tap = (k, cls, label, ...inside) => { const b = el('button', cls, ...inside); b.setAttribute('aria-expanded', open === k); if (label) b.setAttribute('aria-label', label); b.onclick = () => openPart(k); return b; };
  const panel = k => { if (open !== k) return ''; const ok = el('button', 'solid', 'Done'); ok.type = 'submit'; return el('div', 'c-open', partBox(k), ok); };
  const pen = el('i'); pen.innerHTML = ICON.pen; const top = tap('maker', 'c-face', 'Change their face', face(p, false), pen), name = el('h2', '', tap('name', 'c-name', '', titleOf(p))), via = p.via || p.kind !== 'family';
  const sub = el('div', 'c-sub', tap('kind', '', '', [p.name ? p.job : '', KIND[p.kind] === p.job ? '' : KIND[p.kind]].filter(Boolean).join(', ') || KIND[p.kind]), via ? '·' : '', via ? tap('via', '', '', p.via || 'Add agency') : '');
  const parts = [el('div', 'center', top, panel('maker'), name, panel('name'), sub), panel('kind'), panel('via')];
  if (n) { const calls = el('div', 'sheet-calls'), call = el('a'), text = el('a'); call.href = 'tel:' + n; call.innerHTML = ICON.phone; call.append('Call'); text.href = 'sms:' + n; text.innerHTML = ICON.text; text.append('Text'); calls.append(call, text); parts.push(calls); }
  const r = payOn(p, at.date) || p.pay.at(-1), paid = p.elsewhere ? 'Somebody else pays them' : r && (r.rate || r.night || r.awake) ? [r.rate ? cash(r.rate) + ' an hour' : '', r.night ? `asleep ${cash(r.night)} ${r.by === 'night' ? 'a night' : 'an hour'}` : '', r.awake ? `awake ${cash(r.awake)} an hour` : ''].filter(Boolean).join(', ').replace(/^a/, 'A') : '';
  const line = (k, t, v) => [tap(k, 'c-row', '', el('span', '', t), el('b', v ? '' : 'add', v || 'Add')), panel(k)]; parts.push(el('div', 'c-rows', ...(home || p.elsewhere && p.kind === 'helper' ? line('pay', 'Pay', paid) : []), ...line('phone', 'Phone', p.phone), ...line('note', 'Note', p.note)));
  const past = happening(state, plusDays(at.date, -190), at.date).filter(v => v.who === id && !v.off && (v.star || toldOf(v))), good = past.filter(v => v.star).length, ul = el('ul', 'next'); // what adds up from the calendar: stars, and what was written down
  if (good) { const s = el('span', 'stars'); s.innerHTML = ICON.star; s.append(`${good} ${good === 1 ? 'star' : 'stars'}`); ul.append(el('li', '', s)); } ul.append(...past.filter(v => toldOf(v)).slice(-4).reverse().map(v => el('li', '', el('span', 'grey', monthDay(v.on) + ': '), toldOf(v)))); if (ul.children.length) parts.push(ul);
  const leave = el('button', 'link grey', 'No longer comes'); leave.onclick = async () => { keepCard(); $('card').close(); if (await sure(`${titleOf(p)} no longer comes?`, 'Their card and the visits still ahead go. What’s past stays.', 'Yes, take them off')) $('visit').open && $('visit').close(), act({ op: 'leave', id, date: at.date }, { say: `${titleOf(p)} is off the calendar` }); };
  parts.push(el('div', 'foot', leave)); box.replaceChildren(...parts.filter(Boolean)); drawPerson();
}
$('c-in').onsubmit = e => { e.preventDefault(); if (part) { keepCard(); drawCard(''); } }; $('card').addEventListener('close', () => keepCard());
function openPerson(then) { // somebody new
  const used = present().map(x => x.hue), free = HUES.findIndex((_, n) => !used.includes(n)); part = ''; done = then || null;
  fill({ id: newId(), name: '', job: '', via: '', phone: '', note: '', kind: 'helper', hue: free < 0 ? present().length % HUES.length : free, look: '', urgent: 0, usual: '', pay: [], elsewhere: 0 });
  holder.append(...PARTS.map(partBox)); $('p-maker').hidden = true; drawPerson(); show($('person'));
}
const oldPay = () => P.pay.at(-1);
function drawPerson() {
  const typed = { ...P, name: $('p-name').value, job: $('p-job').value }; (part ? document.querySelector('.c-face .face') : $('p-face').firstChild || $('p-face').appendChild(el('span'))).replaceWith(face(typed, !part));
  const from = [...new Set(present().map(p => p.via).filter(Boolean))].sort(), via = tidy($('p-via').value), pick = v => { P.other = v === null; $('p-via').value = v || ''; if (part && !P.other) { keepCard(); drawCard(''); } else { drawPerson(); if (P.other) $('p-via').focus(); } }, typing = !from.length || P.other || !!via && !from.includes(via);
  choose($('p-vias'), from.length ? [...from.map(v => [v, v]), [null, 'Another…'], ['', 'No agency']] : [], typing ? null : via, pick); $('p-via').hidden = !typing; const ok = part === 'via' && document.querySelector('.c-open > .solid'); if (ok) ok.hidden = !typing; $('p-make').textContent = $('p-maker').hidden ? P.look ? 'Change their face' : 'Make their face' : 'Done with the face';
  choose($('p-kind'), KINDS.map(k => [k, KIND[k]]), P.kind, k => { P.kind = k; drawPerson(); }); $('p-usual-box').hidden = P.kind !== 'helper' && P.kind !== 'family'; choose($('p-usual'), SHIFTS.map(s => [s, SHIFT[s]]), P.usual, s => { P.usual = P.usual === s ? '' : s; drawPerson(); });
  $('p-urgent').firstChild.innerHTML = ICON.check; $('p-urgent').setAttribute('aria-checked', !!P.urgent); const ours = P.kind === 'helper' && !P.elsewhere; $('p-else').hidden = P.kind !== 'helper'; $('p-else').firstChild.innerHTML = ICON.check; $('p-else').setAttribute('aria-checked', !!P.elsewhere); $('p-pay-open').hidden = P.payOpen || !ours; $('p-pay').hidden = !P.payOpen || !ours; choose($('p-by'), [['hour', 'An hour'], ['night', 'A night']], P.by, b => { P.by = b; drawPerson(); });
  const o = oldPay(); $('p-from-box').hidden = !o || !(+$('p-rate').value !== +(o.rate || 0) || +$('p-night').value !== +(o.night || 0) || +$('p-awake').value !== +(o.awake || 0) || P.by !== (o.night && o.by || 'hour'));
  if (!$('p-maker').hidden) drawMaker();
}
function drawMaker() {
  const l = readLook(P.look) || { skin: 1, hair: 'short', tone: 1, glasses: false, beard: false }, set = x => { P.fresh = 0; P.look = writeLook({ ...l, ...x }); drawPerson(); }, group = (t, cls, all) => { const s = el('div', 'sw ' + cls); s.append(...all); return [el('span', 'lab', t), s]; };
  const dot = (c, on, label, go) => { const b = el('button'); b.style.backgroundColor = c; b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', label); b.onclick = go; return b; };
  $('p-maker').replaceChildren(...group('Skin', '', SKINS.map((c, n) => dot(c, l.skin === n, 'Skin ' + (n + 1), () => set({ skin: n })))), ...group('Hair', 'hair', HAIRS.map(h => { const b = el('button'); b.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true">${drawFace({ hue: P.hue, look: writeLook({ ...l, hair: h, glasses: false, beard: false }) }, false)}</svg>`; b.setAttribute('aria-pressed', l.hair === h); b.setAttribute('aria-label', HAIR_NAMES[h]); b.onclick = () => set({ hair: h }); return b; })), ...group('Hair color', '', TONES.map((c, n) => dot(c, l.tone === n, 'Color ' + (n + 1), () => set({ tone: n })))),
    ...[['glasses', 'Glasses'], ['beard', 'Beard']].map(([k, t]) => { const b = el('button', 'check'); b.innerHTML = `<i>${ICON.check}</i>`; b.append(t); b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', l[k]); b.onclick = () => set({ [k]: !l[k] }); return b; }), ...group('Card color', '', HUES.map(([c], n) => dot(c, P.hue === n, 'Card color ' + (n + 1), () => { P.fresh = 0; P.hue = n; drawPerson(); }))));
}
$('p-make').onclick = () => { $('p-maker').hidden = !$('p-maker').hidden; if (!$('p-maker').hidden && !P.look) P.look = 's1-short-t1'; drawPerson(); };
$('p-urgent').onclick = () => { P.urgent = P.urgent ? 0 : 1; drawPerson(); }; $('p-else').onclick = () => { P.elsewhere = P.elsewhere ? 0 : 1; drawPerson(); }; $('p-pay-open').onclick = () => { P.payOpen = true; drawPerson(); $('p-rate').focus(); }; $('p-rate').oninput = $('p-night').oninput = $('p-awake').oninput = drawPerson;
$('p-via').oninput = drawPerson;
$('person').querySelector('form').onsubmit = e => {
  e.preventDefault(); const p = filled(), go = done; if (!p) { $('p-name').focus(); return toast('Give them a name, or what they come for.'); }
  done = null; $('person').close(); act({ op: 'person', p }, { say: `Saved ${titleOf(p)}` }); go?.(p.id);
};

/* ---- settings: whose phone, sounds, and every recent change with its Undo ---- */
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 2 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 && new Date(t).getDate() === new Date().getDate() ? 'today, ' + hourText(clock(new Date(t).getHours() * 60 + new Date(t).getMinutes())) : new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
let logOpen = false; // the last three, until asked for more
function drawLog() {
  $('s-face').replaceChildren(US[me] ? face(me) : ''); $('s-t').textContent = US[me] ? (called[me] ? called[me] + '’s phone' : 'This phone') : 'This phone'; $('text').textContent = `Text ${them()} the link`; $('text').href = `sms:${number()}?&body=${encodeURIComponent('Our care calendar: ' + location.origin + path())}`; $('shop').href = '/groceries?k=' + encodeURIComponent(KEY) + (me ? '&for=' + me : '');
  $('sounds').lastChild.textContent = loud() ? 'On' : 'Off'; $('alerts').lastChild.textContent = CAN ? { granted: 'On', denied: 'Blocked', default: 'Turn on' }[Notification.permission] : APPLE ? 'How to' : 'Not here';
  const all = state.log.slice(logOpen ? -40 : -3).reverse(); $('log-all').hidden = logOpen || state.log.length <= 3; $('log').replaceChildren(...(all.length ? all : [null]).map(l => {
    if (!l) return el('li', 'grey', 'Nothing yet.'); const li = el('li', '', US[l.who] ? face(l.who) : el('span', 'nobody'), el('span', l.undone ? 'undone' : '', el('b', '', l.what + ': '), l.text, el('small', '', ago(l.at))));
    if (canUndo(state, l)) { const b = el('button', '', l.back ? 'Redo' : 'Undo'); b.setAttribute('aria-label', `${l.back ? 'Redo' : 'Undo'}: ${l.what}, ${l.text}`); b.onclick = () => act({ op: 'undo', of: l.at, whose: l.who }, { say: l.back ? 'Put back' : 'Taken back' }); li.append(b); } return li;
  }));
}
$('log-all').onclick = () => { logOpen = true; drawLog(); }; $('self').onclick = () => { logOpen = false; drawLog(); show($('set')); }; $('me-too').onclick = () => { $('set').close(); show($('who')); };
const number = () => { const n = recall('groceries-number'); return n === '-' ? '' : n; }, path = () => `/care?k=${KEY}` + (me ? '&for=' + other() : ''); // the grocery list may know the other one's number already
$('pick').append(...Object.keys(US).map(who => { const b = el('button'); b.append(face(who)); b.onclick = () => { setMe(who); $('who').close(); if (!recall('care-seen')) seenAll(); draw(); if (CAN && Notification.permission === 'granted') enlist().catch(() => {}); }; return b; }));

/* ---- the doorbell ---- */
let audio = null; const loud = () => recall('groceries-sounds') !== 'off', wake = () => { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume(); } catch { /* no sound */ } };
addEventListener('pointerup', wake); addEventListener('keydown', wake); // phones allow sound only after a touch
function sound(kind) {
  if (audio?.state !== 'running' || !loud()) return; const note = (s, f, to, vol, long) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + s + .02; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + long * .5); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + long); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + long + .05); };
  if (kind === 'star') return [1046.5, 1568, 2093].forEach((f, n) => note(n * .055, f, f, .07, .28)); if (kind === 'plop') return note(0, 230, 560, .16, .16); for (const [s, f] of [[0, 659.3], [.55, 523.3]]) for (const [r, v, l] of [[1, .28, 1.6], [2, .09, 1], [3.01, .05, .6], [5.4, .02, .25]]) note(s, f * r, f * r, v, l); // ding, dong
}
$('sounds').onclick = () => { remember('groceries-sounds', loud() ? 'off' : 'on'); wake(); sound(); drawLog(); };
const CAN = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, APPLE = /iPhone|iPad/.test(navigator.userAgent);
async function enlist() {
  const worker = await navigator.serviceWorker.ready; let sub = await worker.pushManager.getSubscription();
  if (!sub) { const { key } = await (await fetch(API + '&sender=1', { signal: AbortSignal.timeout(12000) })).json(); sub = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)) }); }
  const mark = me + ' ' + sub.endpoint; if (recall('care-alerts') === mark) return;
  const r = await fetch(API, { method: 'POST', body: JSON.stringify({ alert: sub.endpoint, who: me }) }); if (!r.ok) throw new Error(r.status); remember('care-alerts', mark);
}
let thenRing = false;
function askAlerts(ringAfter) {
  thenRing = ringAfter; $('bell-pic').innerHTML = BELL(); $('bell-pic').firstChild.style.cssText = 'width:84px;height:84px'; $('bell-p').textContent = CAN ? `When ${them()} rings about a change, you’ll get an alert, even with the calendar closed.` : APPLE ? 'An iPhone can do that once the calendar is on your Home Screen: tap Share, then Add to Home Screen. Open it from there and tap the bell again.' : 'This browser can’t show alerts.';
  $('bell-yes').textContent = CAN ? 'Yes, alert me' : 'Got it'; $('bell-no').hidden = !CAN; show($('bell-box'));
}
$('alerts').onclick = () => { if (CAN && Notification.permission !== 'default') return Notification.permission === 'granted' ? enlist().then(() => toast('Alerts are on.'), () => toast('That didn’t work just now. Try again later.')) : toast('Alerts are blocked for this page. You can allow them in the browser’s settings.'); $('set').close(); askAlerts(false); };
$('bell').onclick = () => tapBell();
function tapBell() { if (!US[me]) return show($('who')); const asked = recall('care-bell-asked'); if (asked === 'no' || (CAN ? Notification.permission !== 'default' : !APPLE || asked)) return ring(); askAlerts(true); }
$('bell-yes').onclick = async () => {
  if (!CAN) { remember('care-bell-asked', 'told'); $('bell-box').close(); return thenRing && ring(); }
  const allowed = await Notification.requestPermission().catch(() => 'denied'); $('bell-box').close(); if (allowed !== 'granted') { toast('Alerts are off for this page. You can allow them in the browser’s settings.'); return thenRing && ring(); }
  try { await enlist(); toast('Alerts are on.'); } catch { toast('That didn’t work just now. It’ll try again next time the calendar opens.'); } if (thenRing) ring();
};
$('bell-no').onclick = () => { remember('care-bell-asked', 'no'); $('bell-box').close(); if (thenRing) ring(); };
let ringing = false;
async function ring() {
  if (ringing) return; ringing = true; wake(); sound(); navigator.vibrate?.([40, 50, 40]); const b = $('bell'); b.classList.remove('ding'); void b.offsetWidth; b.classList.add('ding');
  const told = news(state, me, bell?.rung?.[me] || 0).map(l => `${l.what}: ${l.text}`), words = (told.length ? told.slice(-6).join('\n') : 'Take a look at the care calendar.') + '\n' + location.origin + path(), byText = { text: 'Text it', href: `sms:${number()}?&body=${encodeURIComponent(words)}` };
  try {
    for (let n = 0; n < 12 && queue.length; n++) { await sync(); if (queue.length) await new Promise(ok => setTimeout(ok, 400)); } if (queue.length) throw new Error('not sent'); // what's new goes first
    const r = await fetch(API, { method: 'POST', body: JSON.stringify({ ring: 1, who: me }), signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(r.status);
    const { sent, soon } = await r.json(); sent || soon ? toast(`Ding dong! Rang ${them()}.`) : toast(`Alerts aren’t on yet for ${them()}. It will show when the calendar is opened there.`, byText); sync();
  } catch { toast(`No connection, so it didn’t ring for ${them()}.`, byText); } setTimeout(() => { ringing = false; }, 3000);
}
function heard() { // the other phone rang
  if (!bell || !me || bell.who === me || bell.at <= +recall('care-heard') || document.hidden || hand || document.querySelector('dialog[open]')) return; remember('care-heard', bell.at); if (Date.now() - bell.at > 72e5) return;
  $('ding')?.remove(); const box = el('div'), sign = el('button'), words = el('span', '', el('b', '', 'Ding dong!')), said = news(state, bell.who, bell.since, bell.at); box.id = 'ding';
  box.innerHTML = BELL('<g class="swing"><path d="M24-40V5" stroke="#8a5a14" stroke-width="1.5"/></g>'); box.firstChild.classList.add('ding'); words.append(...(said.length ? said.slice(-3).map(l => el('small', '', `${l.what}: ${l.text}`)) : [el('small', '', `${nameOf(bell.who)} wants you to look at the calendar.`)]));
  if (US[bell.who]) sign.append(face(bell.who)); sign.append(words); sign.setAttribute('role', 'status'); box.append(sign); document.body.append(box); sound(); navigator.vibrate?.([90, 60, 220]);
  let gone = false; const day = said.at(-1)?.date, away = tapped => { if (gone) return; gone = true; box.classList.add('up'); setTimeout(() => box.remove(), STILL.matches ? 0 : 450); if (tapped === true && day) go(day); }; sign.onclick = () => away(true); setTimeout(away, 9000);
}

/* ---- keeping both phones the same ---- */
let busy = false, again = false;
async function sync() {
  if (busy) { again = true; return; } busy = true; again = false; const sent = queue.slice(0, 200); let ok = false; const was = bad;
  try {
    const signal = AbortSignal.timeout(12000), r = sent.length ? await fetch(API, { method: 'POST', body: JSON.stringify({ ops: sent }), signal }) : await fetch(`${API}&since=${rev}`, { signal });
    if (r.status === 404) bad = 'This link isn’t right. Open the full link again.';
    else {
      if (!r.ok) throw new Error(r.status); const d = await r.json(); ok = true; bad = '';
      if (d.state) { const first = rev < 0; server = d.state; rev = d.rev; bell = d.bell; called = d.names || {}; queue = queue.slice(sent.length); work(); save(); if (first && !recall('care-seen')) seenAll(); if (!pinch) draw(); }
    }
  } catch { bad = queue.length ? 'No connection. Your changes are saved here and will go through later.' : 'No connection. Showing the last calendar.'; }
  busy = false; if (bad !== was) drawTop(), stick(); heard(); if (ok && (again || queue.length)) sync();
}
// Looked at again after a while, it asks for the newest page and opens that, never while something is open or unsent.
let looked = Date.now();
async function renew() {
  if (document.hidden || Date.now() - looked < 60000) return; looked = Date.now();
  try {
    const next = (await (await fetch('/care', { cache: 'no-cache', signal: AbortSignal.timeout(12000) })).text()).match(/const BUILD = '([0-9a-f]{8})'/)?.[1], seen = (sessionStorage.getItem('care-build') || '') + ' ' + window.CARE_BUILD; if (!next || seen.includes(next)) return;
    if (queue.length || pinch || hand || document.hidden || document.querySelector('dialog[open], #ding')) { looked = 0; return; } sessionStorage.setItem('care-build', seen + ' ' + next); location.reload();
  } catch { /* no signal: later */ }
}
if (!KEY) { bad = 'Open the full link to see the calendar.'; document.querySelector('.tabs').hidden = true; $('title').textContent = 'Care'; $('say').hidden = false; $('say').textContent = bad; $('prev').hidden = $('next').hidden = $('bell').hidden = $('house').hidden = $('side').hidden = true; }
else {
  load(); work(); draw(); sync(); if (US[me]) setMe(me); else show($('who'));
  let minute = nowAt().min; setInterval(() => { if (document.hidden) return; sync(); const n = nowAt(); if (n.min !== minute) { minute = n.min; if (n.date !== at.date && anchor === at.date) { anchor = topDay = n.date; } if (!document.querySelector('dialog[open]')) draw(); } }, 5000); setInterval(renew, 300000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; const n = nowAt(); if (n.date !== at.date && anchor === at.date) anchor = topDay = n.date; if (!document.querySelector('dialog[open]')) draw(); sync(); renew(); });
  addEventListener('online', sync); addEventListener('pageshow', sync); addEventListener('storage', e => { if (e.key === STORE && !busy) { load(); work(); draw(); } }); // open twice on the same phone
  navigator.serviceWorker?.register(document.querySelector('meta[name=worker]').content, { scope: '/care' }).then(async () => { (await caches.open('care-1')).put('/care-api', new Response(API)); if (CAN && Notification.permission === 'granted' && me) await enlist(); }).catch(() => {});
  navigator.serviceWorker?.addEventListener('message', e => { if (e.data === 'bell') sync(); });
}
