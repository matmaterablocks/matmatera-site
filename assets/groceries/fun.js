// The grocery list's small touches: bursts, bounces and sounds. They play on top of the list, so nothing ever waits for them.
// All sounds are made here, no files. A phone plays them even when its ringer is off, hence the switch at the bottom of the list.
const STILL = matchMedia('(prefers-reduced-motion: reduce)');
const CANDY = ['#ff5d8f', '#ffb627', '#35c2a5', '#5b8def', '#a66bff'];
const moves = () => !STILL.matches && !!document.body.animate && !document.hidden;
let audio = () => null, loud = () => true;
export const setup = (context, on) => { audio = context; loud = on; };

/* ---- sounds ---- */
function play(make) {
  const a = audio(); if (!a || !loud()) return;
  if (a.state === 'running') return make(a, a.currentTime + .005);
  const asked = performance.now(); a.resume().then(() => { if (performance.now() - asked < 300) make(a, a.currentTime + .005); }, () => {}); // the first touch wakes the sound
}
// One note: from one pitch to another, how loud, how long.
function note(a, t, from, to, vol, long, type = 'sine') {
  const o = a.createOscillator(), g = a.createGain(); o.type = type;
  o.frequency.setValueAtTime(from, t); if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + long * .5);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + long);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + long + .03);
}
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24], pitch = n => 523.25 * 2 ** (SCALE[Math.min(n, SCALE.length - 1)] / 12); // no two of these notes clash
const wood = (a, t, f, vol = .16) => { note(a, t, f, f, vol, .34); note(a, t, f * 3.98, f * 3.98, vol * .28, .09); }; // like a marimba
export const plop = () => play((a, t) => note(a, t, 230, 560, .16, .16));
export const back = () => play((a, t) => note(a, t, 520, 250, .11, .16));
export const land = () => play((a, t) => { note(a, t, 2350, 2350, .035, .13); note(a, t + .012, 3420, 3420, .022, .1); });
export const thud = () => play((a, t) => note(a, t, 190, 85, .2, .13));
export const twinkle = () => play((a, t) => [1046.5, 1568, 2093].forEach((f, n) => note(a, t + n * .055, f, f, .07, .28)));
export const fanfare = () => play((a, t) => [0, 2, 3, 5, 7, 8].forEach((n, i) => wood(a, t + i * .085, pitch(n), .15)));
export const climb = n => play((a, t) => wood(a, t, pitch(n % 11), .13));
export const honk = () => play((a, t) => { for (const [s, long] of [[0, .11], [.17, .26]]) for (const f of [392, 494]) note(a, t + s, f, f, .07, long, 'square'); });
export const drive = () => play((a, t) => { for (let n = 0; n < 16; n++) note(a, t + n * .1 - n * n * .0022, 62 + n * 4, 50 + n * 4, .1 * (1 - n / 17), .1, 'triangle'); });
export const swoosh = (low = false) => play((a, t) => {
  const long = .2, b = a.createBuffer(1, a.sampleRate * long, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = b; f.type = 'bandpass'; f.Q.value = 1.4;
  f.frequency.setValueAtTime(low ? 1300 : 500, t); f.frequency.exponentialRampToValueAtTime(low ? 300 : 2400, t + long);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12, t + .05); g.gain.linearRampToValueAtTime(0, t + long);
  s.connect(f).connect(g).connect(a.destination); s.start(t);
});

export const touch = ms => { try { navigator.vibrate?.(ms); } catch { /* not on this phone */ } }; // a tiny buzz: Android only

/* ---- things that move ---- */
const mid = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; };
function bit(x, y, css, frames, how) {
  const e = document.createElement('i'); e.className = 'bit'; e.style.cssText = `left:${x}px;top:${y}px;${css}`; document.body.append(e);
  const a = e.animate(frames, { fill: 'both', ...how }), gone = () => e.remove(); a.finished.then(gone, gone); return e;
}
export function burst(from, colour, { count = 12, far = 46 } = {}) {
  if (!moves()) return;
  const [x, y, w] = mid(from), colours = [colour, colour, ...CANDY];
  bit(x, y, `width:${w}px;height:${w}px;margin:${-w / 2}px;border:3px solid ${colour};border-radius:50%`, [{ transform: 'scale(.6)', opacity: .9 }, { transform: 'scale(2.1)', opacity: 0 }], { duration: 380, easing: 'ease-out' });
  for (let n = 0; n < count; n++) {
    const a = (n + Math.random() * .7) / count * Math.PI * 2, d = far * (.65 + Math.random() * .6), s = 5 + Math.random() * 6, dx = Math.cos(a) * d, dy = Math.sin(a) * d;
    bit(x, y, `width:${s}px;height:${s}px;margin:${-s / 2}px;background:${colours[n % colours.length]};border-radius:${n % 3 ? '50%' : '2px'}`, [
      { transform: 'none', opacity: 1, easing: 'cubic-bezier(.1,.8,.4,1)' },
      { transform: `translate(${dx}px,${dy}px) rotate(${a}rad)`, opacity: 1, offset: .55, easing: 'ease-in' },
      { transform: `translate(${dx * 1.15}px,${dy + 26}px) rotate(${a * 2}rad) scale(.2)`, opacity: 0 }], { duration: 480 + Math.random() * 200 });
  }
}
// Ticked one after another, the notes climb; now and then a word pops up.
let run = 0, lastTick = 0;
const WORDS = { 5: 'Fresh!', 10: 'Juicy!', 15: 'Ripe on!', 20: 'What a haul!' };
export function tick(box, colour) {
  const now = Date.now(); run = now - lastTick < 12000 ? run + 1 : 1; lastTick = now;
  play((a, t) => { note(a, t, 420, 900, .1, .07); wood(a, t + .03, pitch((run - 1) % 16)); });
  touch(12); burst(box, colour, { count: Math.min(18, 9 + run) });
  if (WORDS[run] && moves()) {
    const [x, y] = mid(box), e = bit(Math.max(90, Math.min(innerWidth - 90, x + 90)), Math.max(90, y - 14), `color:${colour}`, [
      { transform: 'translate(-50%,-50%) scale(.2) rotate(-14deg)', opacity: 0 }, { transform: 'translate(-50%,-90%) scale(1.15) rotate(-6deg)', opacity: 1, offset: .25 },
      { transform: 'translate(-50%,-110%) rotate(-5deg)', opacity: 1, offset: .7 }, { transform: 'translate(-50%,-190%) rotate(-5deg)', opacity: 0 }], { duration: 1050, easing: 'ease-out' });
    e.classList.add('word'); e.textContent = WORDS[run];
  }
  return run;
}
const SQUISH = [{ transform: 'scale(.94,.55)' }, { transform: 'scale(1.03,1.12)', offset: .45 }, { transform: 'scale(.99,.96)', offset: .75 }, { transform: 'none' }];
export const squish = (e, duration = 340) => { if (e && moves()) e.animate(SQUISH, { duration, easing: 'ease-out' }); };
export const whirl = e => { if (e && moves()) e.animate([{ transform: 'scale(.3) rotate(-150deg)' }, { transform: 'scale(1.45) rotate(12deg)', offset: .6 }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.2,.8,.4,1)' }); };

// A row is picked up: whatever is still moving in the lists is at its place at once, as the drag measures them.
export const rest = root => root.getAnimations?.({ subtree: true }).forEach(a => { if (!(a instanceof CSSAnimation) && !(a instanceof CSSTransition)) a.finish(); });
// When a row leaves, joins or moves, the others drop into place instead of jumping. look() before the lists are drawn again, settle(…) after.
export function look(lists) {
  if (!moves()) return null;
  return new Map(lists.map(ul => { const top = ul.getBoundingClientRect().top; return [ul, { high: ul.offsetHeight, rows: new Map([...ul.children].map(li => [li.dataset.norm, li.getBoundingClientRect().top - top])) }]; }));
}
export function settle(before, lists) {
  if (!before) return;
  for (const ul of lists) {
    const was = before.get(ul); if (!was || !was.rows.size || !ul.offsetHeight || !was.high) continue;
    const moved = [...ul.children].map(li => [li, was.rows.get(li.dataset.norm) - li.offsetTop + ul.offsetTop * (li.offsetParent === ul.offsetParent)]).filter(([, d]) => Math.abs(d) > 2 && Math.abs(d) < innerHeight);
    moved.forEach(([li, d], n) => { const over = -Math.sign(d) * Math.min(5, Math.abs(d) * .08); li.animate([{ transform: `translateY(${d}px)`, easing: 'cubic-bezier(.45,0,.6,1)' }, { transform: `translateY(${over}px)`, offset: .68, easing: 'ease-out' }, { transform: 'none' }], { duration: 300, delay: Math.min(n, 9) * 16, fill: 'backwards' }); });
    const less = was.high - ul.offsetHeight; if (less > 2 && less < innerHeight) ul.animate([{ marginBottom: less + 'px' }, { marginBottom: 0 }], { duration: 260, easing: 'ease-in-out' }); // the paper follows
  }
}
