/* Paint reference: cutouts. Runs in its own Web Worker (and in Node for tests).
   findEdge: a loose loop drawn around an object -> a clean cutout of it.
   fillBehind: makes up what the objects were hiding, by borrowing matching pieces of the rest of the photo. */
"use strict";
if (typeof importScripts === "function") importScripts("core.js" + location.search);
else if (typeof require !== "undefined") Object.assign(globalThis, require("./core.js"));
{
const TINY = 1e-6, LEAN = 6, LEVEL = 8; // LEAN: trust that the loop was drawn near the object. LEVEL: borrow from about the same height in the photo

/* average a part of the photo down to w x h */
function sample(M, x0, y0, bw, bh, w, h) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xa = x0 + (x * bw / w | 0), xb = Math.max(xa + 1, x0 + ((x + 1) * bw / w | 0)), ya = y0 + (y * bh / h | 0), yb = Math.max(ya + 1, y0 + ((y + 1) * bh / h | 0));
    let r = 0, g = 0, b = 0, n = 0;
    for (let j = ya; j < yb; j++) for (let i = xa; i < xb; i++) { const o = (Math.min(j, M.h - 1) * M.w + Math.min(i, M.w - 1)) * 4; r += M.px[o]; g += M.px[o + 1]; b += M.px[o + 2]; n++; }
    const o = (y * w + x) * 4; px[o] = r / n; px[o + 1] = g / n; px[o + 2] = b / n; px[o + 3] = 255;
  }
  return px;
}
function inside(loop, w, h) { // which pixels are inside a closed loop
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const c = [], v = y + .5;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) { const [ax, ay] = loop[i], [bx, by] = loop[j]; if ((ay > v) !== (by > v)) c.push(ax + (v - ay) / (by - ay) * (bx - ax)); }
    c.sort((a, b) => a - b);
    for (let k = 0; k + 1 < c.length; k += 2) for (let x = Math.max(0, Math.ceil(c[k] - .5)); x < Math.min(w, c[k + 1] - .5 + TINY); x++) m[y * w + x] = 1;
  }
  return m;
}
/* steps from each pixel of m to the nearest pixel outside it; the photo's own edge doesn't count as outside */
function depth(m, w, h) {
  const d = new Float32Array(w * h).fill(1e9), D = Math.SQRT2;
  for (let i = 0; i < d.length; i++) if (!m[i]) d[i] = 0;
  const pull = (i, j, c) => { if (d[j] + c < d[i]) d[i] = d[j] + c; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) pull(i, i - 1, 1); if (y) { pull(i, i - w, 1); if (x) pull(i, i - w - 1, D); if (x < w - 1) pull(i, i - w + 1, D); } }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) pull(i, i + 1, 1); if (y < h - 1) { pull(i, i + w, 1); if (x < w - 1) pull(i, i + w + 1, D); if (x) pull(i, i + w - 1, D); } }
  return d;
}
const grow = (m, w, h, r) => { const d = depth(m.map(v => v ? 0 : 1), w, h); return m.map((v, i) => d[i] <= r ? 1 : 0); };

/* the colors of a set of pixels, as a few soft clusters */
function palette(C, set, K = 5) {
  const step = Math.max(1, set.length / 4000 | 0), s = set.filter((_, i) => i % step === 0), cen = [C.map(c => c[s[0]] || 0)], near = new Float32Array(s.length).fill(1e9), who = new Uint8Array(s.length);
  const far = (i, c) => (C[0][i] - c[0]) ** 2 + (C[1][i] - c[1]) ** 2 + (C[2][i] - c[2]) ** 2;
  while (cen.length < K) { let bi = 0, bv = -1; s.forEach((p, i) => { near[i] = Math.min(near[i], far(p, cen[cen.length - 1])); const v = near[i] * (.5 + .5 * ((i * 7919 % 997) / 997)); if (v > bv) { bv = v; bi = i; } }); cen.push(C.map(c => c[s[bi]])); }
  for (let t = 0; t < 8; t++) {
    const a = cen.map(() => [0, 0, 0, 0]);
    s.forEach((p, i) => { let b = 0, bv = 1e9; cen.forEach((c, k) => { const v = far(p, c); if (v < bv) { bv = v; b = k; } }); who[i] = b; const q = a[b]; q[0] += C[0][p]; q[1] += C[1][p]; q[2] += C[2][p]; q[3]++; });
    a.forEach((q, k) => { if (q[3]) cen[k] = [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; });
  }
  return cen.map((c, k) => {
    const v = [0, 0, 0, 0, 0, 0]; let n = 0;
    s.forEach((p, i) => { if (who[i] !== k) return; const x = C[0][p] - c[0], y = C[1][p] - c[1], z = C[2][p] - c[2]; v[0] += x * x; v[1] += y * y; v[2] += z * z; v[3] += x * y; v[4] += x * z; v[5] += y * z; n++; });
    if (!n) return null;
    const [a, b, d, e, f, g] = v.map((q, i) => q / n + (i < 3 ? 1.5e-4 : 0)), det = a * (b * d - g * g) - e * (e * d - g * f) + f * (e * g - b * f);
    return { c, w: n / s.length / Math.sqrt(Math.max(det, 1e-18)), i: [(b * d - g * g) / det, (a * d - f * f) / det, (a * b - e * e) / det, (f * g - e * d) / det, (e * g - b * f) / det, (e * f - a * g) / det] };
  }).filter(Boolean);
}
function unlike(P, C, i) { // how badly a pixel fits a palette
  let s = 0;
  for (const { c, w, i: q } of P) { const x = C[0][i] - c[0], y = C[1][i] - c[1], z = C[2][i] - c[2]; s += w * Math.exp(-.5 * (q[0] * x * x + q[1] * y * y + q[2] * z * z + 2 * (q[3] * x * y + q[4] * x * z + q[5] * y * z))); }
  return -Math.log(s + 1e-12);
}
/* the best outline: follows real edges in the photo, keeps like colors together (a continuous min-cut) */
function outline(u, D, gx, gy, w, h, rounds) {
  const n = w * h, p = new Float32Array(n), q = new Float32Array(n), v = u.slice(), tau = .012, sig = 1 / (8 * tau);
  for (let t = 0; t < rounds; t++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x < w - 1) p[i] = clamp(p[i] + sig * (v[i + 1] - v[i]), -gx[i], gx[i]);
      if (y < h - 1) q[i] = clamp(q[i] + sig * (v[i + w] - v[i]), -gy[i], gy[i]);
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, o = u[i], z = clamp(o + tau * (p[i] - (x ? p[i - 1] : 0) + q[i] - (y ? q[i - w] : 0) - D[i]), 0, 1);
      u[i] = z; v[i] = 2 * z - o;
    }
  }
  return u;
}
/* keep the main piece (and sizable others), drop specks, close pinholes */
function tidy(m, w, h) {
  const lab = new Int32Array(w * h), st = [], size = [0];
  for (let i = 0; i < m.length; i++) if (!lab[i]) {
    const id = size.length, v = m[i]; let c = 0; lab[i] = id; st.push(i);
    while (st.length) { const k = st.pop(), x = k % w; c++; for (const j of [x ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (j >= 0 && j < m.length && !lab[j] && m[j] === v) { lab[j] = id; st.push(j); } }
    size.push(c);
  }
  let big = 0; m.forEach((v, i) => { if (v) big = Math.max(big, size[lab[i]]); });
  return m.map((v, i) => v ? (size[lab[i]] > big * .12 ? 1 : 0) : (size[lab[i]] < big * .004 ? 1 : 0));
}
const lerpUp = (s, sw, sh, w, h) => { // smooth enlargement
  const o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const fy = clamp((y + .5) * sh / h - .5, 0, sh - 1), a = fy | 0, b = Math.min(sh - 1, a + 1), t = fy - a;
    for (let x = 0; x < w; x++) { const fx = clamp((x + .5) * sw / w - .5, 0, sw - 1), c = fx | 0, d = Math.min(sw - 1, c + 1), r = fx - c; o[y * w + x] = (s[a * sw + c] * (1 - r) + s[a * sw + d] * r) * (1 - t) + (s[b * sw + c] * (1 - r) + s[b * sw + d] * r) * t; } }
  return o;
};

/* M: {px,w,h}; loop: [[x,y]...] in photo pixels */
function findEdge(M, loop) {
  let ax = 1e9, ay = 1e9, bx = 0, by = 0; for (const [x, y] of loop) { ax = Math.min(ax, x); ay = Math.min(ay, y); bx = Math.max(bx, x); by = Math.max(by, y); }
  const pad = .14 * Math.max(bx - ax, by - ay) + 6, X = Math.max(0, Math.floor(ax - pad)), Y = Math.max(0, Math.floor(ay - pad)), BW = Math.min(M.w, Math.ceil(bx + pad)) - X, BH = Math.min(M.h, Math.ceil(by + pad)) - Y;
  const k = Math.min(1, 340 / Math.max(BW, BH)), w = Math.max(8, Math.round(BW * k)), h = Math.max(8, Math.round(BH * k)), n = w * h;
  const L = inside(loop.map(([x, y]) => [(x - X) * w / BW, (y - Y) * h / BH]), w, h);
  let u = Float32Array.from(L);
  {
    const C = toLab(sample(M, X, Y, BW, BH, w, h), n), d = depth(L, w, h); let deep = 0; for (const v of d) if (v < 1e8) deep = Math.max(deep, v);
    const core = Math.max(3, deep * .5), G = 26, gx = new Float32Array(n), gy = new Float32Array(n), dist = (i, j) => (C[0][i] - C[0][j]) ** 2 + (C[1][i] - C[1][j]) ** 2 * 2 + (C[2][i] - C[2][j]) ** 2 * 2;
    let m2 = 0; for (let i = 0; i < n - w; i++) if ((i + 1) % w) m2 += dist(i, i + 1) + dist(i, i + w); m2 /= 2 * n;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x < w - 1) gx[i] = G * (.06 + Math.exp(-dist(i, i + 1) / (2 * m2 + TINY))); if (y < h - 1) gy[i] = G * (.06 + Math.exp(-dist(i, i + w) / (2 * m2 + TINY))); }
    let m = L.slice(); const D = new Float32Array(n);
    for (let t = 0; t < 5; t++) {
      const f = [], b = []; for (let i = 0; i < n; i++) (m[i] ? f : b).push(i);
      if (f.length < 20 || b.length < 20) break;
      const F = palette(C, f), B = palette(C, b);
      for (let i = 0; i < n; i++) D[i] = !L[i] ? 1e4 : d[i] > core && d[i] < 1e8 ? -1e4 : clamp(unlike(F, C, i) - unlike(B, C, i), -7, 7) - LEAN * smooth(.04, .3, Math.min(1, d[i] / deep));
      u = outline(Float32Array.from(m), D, gx, gy, w, h, t < 4 ? 70 : 200); m = Uint8Array.from(u, v => v > .5 ? 1 : 0);
    }
    m = tidy(m, w, h); let a = 0, all = 0; for (let i = 0; i < n; i++) { a += m[i]; all += L[i]; }
    u = a < all * .08 ? Float32Array.from(L) : Float32Array.from(m); // nothing to hold on to: use the loop
  }
  return settle(M, u, X, Y, BW, BH, w, h, k);
}
function settle(M, u, X, Y, BW, BH, w, h, k) { // move a soft outline onto the photo's own edge at full size
  let s = lerpUp(u, w, h, BW, BH); const z = Math.max(1, Math.round(.5 / k));
  if (z > 1) { const g = new Float32Array(BW * BH); for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) { const o = ((Y + y) * M.w + X + x) * 4; g[y * BW + x] = (.3 * M.px[o] + .59 * M.px[o + 1] + .11 * M.px[o + 2]) / 255; } s = guided(g, [s], BW, BH, 2 * z, 4e-4)[0]; }
  return crop(M, Float32Array.from(s, v => 255 * smooth(.42, .78, v)), X, Y, BW, BH);
}

/* seen: what the recognition model found, as a coarse map of the whole photo. Sharpen it onto the real edges. */
function fromSeen(M, S, loop) {
  const cx = M.w / S.w, cy = M.h / S.h, cell = Math.max(cx, cy); let hit = Uint8Array.from(S.m, v => v > 0 ? 1 : 0);
  if (loop) { const L = grow(inside(loop.map(([x, y]) => [x / cx, y / cy]), S.w, S.h), S.w, S.h, 2); hit = hit.map((v, i) => v & L[i]); }
  hit = tidy(hit, S.w, S.h); hit = grow(grow(hit, S.w, S.h, 1.5).map(v => 1 - v), S.w, S.h, 1.5).map((v, i) => (1 - v) | hit[i]); // close the gaps between specks
  let l = S.w, t = S.h, r = -1, b = -1; hit.forEach((v, i) => { if (v) { const x = i % S.w, y = i / S.w | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); } }); if (r < 0) return null;
  const pad = 5 + .06 * Math.max(r - l, b - t), X = Math.max(0, Math.floor((l - pad) * cx)), Y = Math.max(0, Math.floor((t - pad) * cy)), BW = Math.min(M.w, Math.ceil((r + 1 + pad) * cx)) - X, BH = Math.min(M.h, Math.ceil((b + 1 + pad) * cy)) - Y;
  const k = Math.min(1, 420 / Math.max(BW, BH)), w = Math.max(8, Math.round(BW * k)), h = Math.max(8, Math.round(BH * k)), n = w * h;
  const at = (P, x, y) => { x = clamp(x, 0, S.w - 1); y = clamp(y, 0, S.h - 1); const a = x | 0, c = y | 0, u = x - a, v = y - c, i = c * S.w + a, dx = a < S.w - 1 ? 1 : 0, dy = c < S.h - 1 ? S.w : 0; return (P[i] * (1 - u) + P[i + dx] * u) * (1 - v) + (P[i + dy] * (1 - u) + P[i + dy + dx] * u) * v; };
  const soft = new Float32Array(n), m0 = new Uint8Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const sx = (X + (x + .5) * BW / w) / cx - .5, sy = (Y + (y + .5) * BH / h) / cy - .5, i = y * w + x, q = at(hit, sx, sy); soft[i] = clamp(at(S.m, sx, sy), -5, 5) * .5 + (q - .5) * 5; m0[i] = q > .5 ? 1 : 0; }
  const C = toLab(sample(M, X, Y, BW, BH, w, h), n), din = depth(m0, w, h), dout = depth(m0.map(v => 1 - v), w, h), lock = Math.max(2.5, 3 * cell * k), D = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n), G = 16;
  const dist = (i, j) => (C[0][i] - C[0][j]) ** 2 + (C[1][i] - C[1][j]) ** 2 * 2 + (C[2][i] - C[2][j]) ** 2 * 2; let m2 = 0; for (let i = 0; i < n - w; i++) if ((i + 1) % w) m2 += dist(i, i + 1) + dist(i, i + w); m2 /= 2 * n;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x < w - 1) gx[i] = G * (.06 + Math.exp(-dist(i, i + 1) / (2 * m2 + TINY))); if (y < h - 1) gy[i] = G * (.06 + Math.exp(-dist(i, i + w) / (2 * m2 + TINY))); }
  const f = [], g = [], near = lock * 4; for (let i = 0; i < n; i++) if (m0[i]) { if (din[i] > lock * .6 && din[i] < near) f.push(i); } else if (dout[i] > lock * .6 && dout[i] < near) g.push(i);
  const F = f.length > 30 && g.length > 30 ? palette(C, f) : null, B = F && palette(C, g);
  for (let i = 0; i < n; i++) D[i] = m0[i] && din[i] > lock ? -1e4 : !m0[i] && dout[i] > lock ? 1e4 : -soft[i] + (F ? clamp(unlike(F, C, i) - unlike(B, C, i), -3, 3) : 0);
  const u = outline(Float32Array.from(m0), D, gx, gy, w, h, 160); return settle(M, Float32Array.from(tidy(Uint8Array.from(u, v => v > .5 ? 1 : 0), w, h)), X, Y, BW, BH, w, h, k);
}
const alphaOf = (c, X, Y, w, h) => { const A = new Uint8Array(w * h); for (let y = Math.max(0, Y - c.y); y < Math.min(c.h, Y + h - c.y); y++) for (let x = Math.max(0, X - c.x); x < Math.min(c.w, X + w - c.x); x++) A[(c.y + y - Y) * w + c.x + x - X] = c.px[(y * c.w + x) * 4 + 3]; return A; };
/* which of two objects stands in front: the one lower on the photo, or the one resting on the other */
function inFront(a, b) {
  const on = (p, q) => { // is q what you'd meet just below p, along most of its lower edge?
    let n = 0, all = 0; const drop = Math.max(3, p.h * .03);
    for (let k = 1; k < 20; k++) { const x = p.w * k / 20 | 0; let y = p.h - 1; while (y >= 0 && p.px[(y * p.w + x) * 4 + 3] < 128) y--; if (y < 0) continue; all++; const u = p.x + x - q.x, v = Math.round(p.y + y + drop - q.y); if (u >= 0 && v >= 0 && u < q.w && v < q.h && q.px[(v * q.w + u) * 4 + 3] > 127) n++; }
    return all && n / all > .7;
  };
  return on(a, b) ? true : on(b, a) ? false : a.y + a.h > b.y + b.h;
}
const shares = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/* an object partly hidden by nearer ones: make up the hidden part, as far as its outline suggests */
function complete(M, c, near) {
  near = near.filter(q => shares(c, q)); if (!near.length) return c;
  const A = new Float32Array(c.w * c.h), rows = []; for (let i = 0; i < A.length; i++) A[i] = c.px[i * 4 + 3];
  const N = near.map(q => alphaOf(q, c.x, c.y, c.w, c.h)); for (let i = 0; i < A.length; i++) for (const q of N) A[i] = Math.min(A[i], 255 - q[i]);
  for (let y = 0; y < c.h; y++) { let a = -1, b = -1; for (let x = 0; x < c.w; x++) if (A[y * c.w + x] > 127) { if (a < 0) a = x; b = x; } if (a >= 0) rows.push([a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]); } if (rows.length < 12) return c;
  rows.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const half = P => { const H = []; for (const p of P) { while (H.length > 1 && (H[H.length - 1][0] - H[H.length - 2][0]) * (p[1] - H[H.length - 2][1]) - (H[H.length - 1][1] - H[H.length - 2][1]) * (p[0] - H[H.length - 2][0]) <= 0) H.pop(); H.push(p); } return H.slice(0, -1); };
  const hull = inside([...half(rows), ...half(rows.reverse())], c.w, c.h), cover = grow(Uint8Array.from(A, (_, i) => N.some(q => q[i] > 8) ? 1 : 0), c.w, c.h, Math.max(2, Math.max(M.w, M.h) * .006)); let any = 0;
  const O = without(M, near), px = new Uint8ClampedArray(c.px.length);
  for (let i = 0; i < A.length; i++) { const made = hull[i] && cover[i]; if (made) { any++; } const o = ((c.y + (i / c.w | 0)) * M.w + c.x + i % c.w) * 4, P = cover[i] ? O.px : M.px; px[i * 4] = P[o]; px[i * 4 + 1] = P[o + 1]; px[i * 4 + 2] = P[o + 2]; px[i * 4 + 3] = made ? 255 : A[i]; }
  return any ? { ...c, px } : c;
}
function cutSeen(M, m) { // one new object, plus any farther ones that it turns out to cover
  let c = m.seen ? fromSeen(M, m.seen, m.loop) : findEdge(M, m.loop); if (!c) return { cut: null, also: [] };
  const front = m.others.filter(q => inFront(q, c)), rear = m.others.filter(q => !inFront(q, c));
  return { cut: complete(M, c, front), also: rear.filter(q => shares(q, c)).map(q => ({ old: q.id, cut: complete(M, q, [c]) })).filter(q => q.cut.px !== m.others.find(o => o.id === q.old).px), under: front.map(q => q.id) };
}
function changeSeen(M, m) { // add or take away the thing that was tapped
  const s = fromSeen(M, m.seen), c = m.base; if (!s) return null; const l = Math.min(c.x, s.x), t = Math.min(c.y, s.y), w = Math.max(c.x + c.w, s.x + s.w) - l, h = Math.max(c.y + c.h, s.y + s.h) - t, a = alphaOf(c, l, t, w, h), b = alphaOf(s, l, t, w, h);
  let both = 0, all = 0; for (let i = 0; i < a.length; i++) { both += a[i] > 127 && b[i] > 127; all += a[i] > 127; } if (!m.add && both > all * .8) return null;
  return crop(M, Float32Array.from(a, (v, i) => m.add ? Math.max(v, b[i]) : Math.min(v, 255 - b[i])), l, t, w, h);
}

/* the photo with nearer objects taken away, so a farther one can be cut out whole */
function without(M, near) {
  const px = M.px.slice();
  for (const p of fillBehind(M, near)) for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const i = (y * p.w + x) * 4, o = ((p.y + y) * M.w + p.x + x) * 4, a = p.px[i + 3] / 255; if (a) for (let b = 0; b < 3; b++) px[o + b] = px[o + b] * (1 - a) + p.px[i + b] * a; }
  return { px, w: M.w, h: M.h };
}
/* add a looped area to a cutout, or take one away */
function editCut(M, c, loop, add) {
  let l = c.x, t = c.y, r = c.x + c.w, b = c.y + c.h;
  if (add) for (const [x, y] of loop) { l = Math.min(l, x); t = Math.min(t, y); r = Math.max(r, x); b = Math.max(b, y); }
  l = clamp(Math.floor(l), 0, M.w - 1); t = clamp(Math.floor(t), 0, M.h - 1); r = clamp(Math.ceil(r), l + 1, M.w); b = clamp(Math.ceil(b), t + 1, M.h);
  const w = r - l, h = b - t, A = new Float32Array(w * h), soft = box(Float32Array.from(inside(loop.map(([x, y]) => [x - l, y - t]), w, h), v => v * 255), w, h, 1);
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) A[(c.y - t + y) * w + c.x - l + x] = c.px[(y * c.w + x) * 4 + 3];
  for (let i = 0; i < A.length; i++) A[i] = add ? Math.max(A[i], soft[i]) : Math.min(A[i], 255 - soft[i]);
  return crop(M, A, l, t, w, h);
}
function crop(M, A, X, Y, W, H) { // the photo inside a mask, trimmed to size
  let l = W, t = H, r = -1, b = -1;
  for (let i = 0; i < A.length; i++) if (A[i] > 8) { const x = i % W, y = i / W | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  if (r - l < 3 || b - t < 3) return null;
  const w = r - l + 1, h = b - t + 1, px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = ((Y + t + y) * M.w + X + l + x) * 4, i = (y * w + x) * 4; px[i] = M.px[q]; px[i + 1] = M.px[q + 1]; px[i + 2] = M.px[q + 2]; px[i + 3] = A[(t + y) * W + l + x]; }
  return { x: X + l, y: Y + t, w, h, px, touch: { l: X + l <= 1, t: Y + t <= 1, r: X + l + w >= M.w - 1, b: Y + t + h >= M.h - 1 } };
}

/* what the objects hide. cuts: [{x,y,w,h,px}]. Returns one patch of made-up photo per cutout. */
function fillBehind(M, cuts, avoid = []) { // avoid: other objects, whose pieces shouldn't be borrowed
  const K = Math.min(1, 380 / Math.max(M.w, M.h)), W = Math.max(8, Math.round(M.w * K)), H = Math.max(8, Math.round(M.h * K)), R = 3;
  const cover = (list, hole = new Uint8Array(W * H)) => { for (const c of list) for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) if (c.px[(y * c.w + x) * 4 + 3] > 8) hole[Math.min(H - 1, (c.y + y) * H / M.h | 0) * W + Math.min(W - 1, (c.x + x) * W / M.w | 0)] = 1; return grow(hole, W, H, 3.5); };
  const hole = cover(cuts), ban = avoid.length ? cover(avoid) : new Uint8Array(W * H);
  const lv = [{ w: W, h: H, C: toLab(sample(M, 0, 0, M.w, M.h, W, H), W * H), hole, ban }];
  while (Math.min(lv[0].w, lv[0].h) > 44 && lv.length < 5) {
    const a = lv[0], w = a.w >> 1, h = a.h >> 1, C = a.C.map(() => new Float32Array(w * h)), m = new Uint8Array(w * h), b = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = [0, 1, a.w, a.w + 1].map(o => 2 * y * a.w + 2 * x + o), good = s.filter(i => !a.hole[i]), i = y * w + x; m[i] = good.length < 4 ? 1 : 0; b[i] = s.some(j => a.ban[j]) ? 1 : 0; C.forEach((c, z) => c[i] = good.length ? good.reduce((v, j) => v + a.C[z][j], 0) / good.length : 0); }
    lv.unshift({ w, h, C, hole: m, ban: b });
  }
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  let from = null, last = null;
  lv.forEach((a, z) => {
    const { w, h, C, hole, ban } = a, n = w * h, ok = new Uint8Array(n), good = [], todo = [], near = grow(hole, w, h, R), at = (x, y) => y * w + x;
    for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) if (!near[at(x, y)]) { let bad = 0; for (let j = -R; j <= R && !bad; j += R) for (let i = -R; i <= R; i += R) bad |= hole[at(x + i, y + j)] | ban[at(x + i, y + j)]; if (!bad) { ok[at(x, y)] = 1; good.push(at(x, y)); } }
    if (!good.length) { a.from = null; return; }
    for (let i = 0; i < n; i++) if (near[i]) todo.push(i);
    const I = C.map(c => c.slice()), src = new Int32Array(n).fill(-1), cost = new Float32Array(n).fill(1e9), rowGood = Array.from({ length: h }, () => []); good.forEach(i => rowGood[i / w | 0].push(i));
    if (!from) { // first guess: color flows in, mostly sideways, as floors and walls do
      const v = Float32Array.from(hole, q => q ? 0 : 1); I.forEach(c => { for (let i = 0; i < n; i++) if (hole[i]) c[i] = 0; });
      for (let left = 1, g = 0; left && g < 400; g++) { left = 0; const add = []; for (let i = 0; i < n; i++) if (!v[i]) { const x = i % w; let s = 0, c = [0, 0, 0]; for (const [j, q] of [[x ? i - 1 : -1, 1], [x < w - 1 ? i + 1 : -1, 1], [i - w, .15], [i + w, .15]]) if (j >= 0 && j < n && v[j]) { s += q; I.forEach((e, b) => c[b] += q * e[j]); } if (s) add.push([i, c.map(e => e / s)]); else left = 1; } add.forEach(([i, c]) => { v[i] = 1; I.forEach((e, b) => e[i] = c[b]); }); }
    } else for (const i of todo) { // carry the guess up from the smaller size
      const x = i % w, y = i / w | 0, p = last, px = Math.min(p.w - 1, x >> 1), py = Math.min(p.h - 1, y >> 1), s = from[py * p.w + px];
      if (s >= 0) { const sx = clamp((s % p.w) * 2 + (x & 1), R, w - R - 1), sy = clamp((s / p.w | 0) * 2 + (y & 1), R, h - R - 1); if (ok[at(sx, sy)]) src[i] = at(sx, sy); }
      if (hole[i]) I.forEach((c, b) => c[i] = src[i] >= 0 ? C[b][src[i]] : last.I[b][py * p.w + px]);
    }
    const bias = LEVEL / (h * h), diff = (i, s, stop) => { // how well a piece matches; prefers pieces from about the same height
      const x = i % w, y = i / w | 0, dy = y - (s / w | 0); let e = bias * dy * dy * 49;
      for (let j = -R; j <= R; j++) { const yy = clamp(y + j, 0, h - 1) * w; for (let k = -R; k <= R; k++) { const p = yy + clamp(x + k, 0, w - 1), q = s + j * w + k, a = I[0][p] - C[0][q], b = I[1][p] - C[1][q], c = I[2][p] - C[2][q]; e += a * a + 2 * (b * b + c * c); } if (e > stop) return 1e9; }
      return e;
    };
    const rounds = z === lv.length - 1 ? 2 : z ? 4 : 10;
    for (let t = 0; t < rounds; t++) {
      for (const i of todo) { if (src[i] < 0) { const r = rowGood[i / w | 0]; src[i] = r.length ? r[rnd() * r.length | 0] : good[rnd() * good.length | 0]; } cost[i] = diff(i, src[i], 1e9); }
      for (let g = 0; g < 3; g++) {
        const s = g & 1 ? -1 : 1;
        for (let k = 0; k < todo.length; k++) {
          const i = todo[s > 0 ? k : todo.length - 1 - k], x = i % w, y = i / w | 0, tryIt = q => { if (q >= 0 && q < n && ok[q] && q !== src[i]) { const e = diff(i, q, cost[i]); if (e < cost[i]) { cost[i] = e; src[i] = q; } } };
          if (x - s >= 0 && x - s < w && src[i - s] >= 0) tryIt(src[i - s] + s);
          if (y - s >= 0 && y - s < h && src[i - s * w] >= 0) tryIt(src[i - s * w] + s * w);
          for (let r = Math.max(w, h); r >= 1; r /= 3) { const sx = (src[i] % w) + ((rnd() * 2 - 1) * r | 0), sy = (src[i] / w | 0) + ((rnd() * 2 - 1) * r * .5 | 0); if (sx >= 0 && sx < w && sy >= 0 && sy < h) tryIt(at(sx, sy)); }
        }
      }
      const sum = [0, 1, 2].map(() => new Float32Array(n)), wt = new Float32Array(n); // every piece that covers a spot votes on its color
      for (const i of todo) { const x = i % w, y = i / w | 0, q = 1 / (cost[i] + .004); for (let j = -R; j <= R; j++) { if (y + j < 0 || y + j >= h) continue; for (let k = -R; k <= R; k++) { if (x + k < 0 || x + k >= w) continue; const p = at(x + k, y + j); if (!hole[p]) continue; const s = src[i] + j * w + k; wt[p] += q; sum[0][p] += q * C[0][s]; sum[1][p] += q * C[1][s]; sum[2][p] += q * C[2][s]; } } }
      for (let i = 0; i < n; i++) if (hole[i] && wt[i]) I.forEach((c, b) => c[i] = sum[b][i] / wt[i]);
    }
    a.I = I; from = src; last = a; a.from = src;
  });
  const top = lv[lv.length - 1], base = top.I ? toRgb(...top.I, W * H) : sample(M, 0, 0, M.w, M.h, W, H), kx = M.w / W, ky = M.h / H, low = sample(M, 0, 0, M.w, M.h, W, H);
  const B = [0, 1, 2].map(c => Float32Array.from({ length: W * H }, (_, i) => base[i * 4 + c])), S = [0, 1, 2].map(c => Float32Array.from({ length: W * H }, (_, i) => low[i * 4 + c]));
  const read = (P, fx, fy) => { fx = clamp(fx, 0, W - 1); fy = clamp(fy, 0, H - 1); const x = fx | 0, y = fy | 0, r = fx - x, t = fy - y, i = y * W + x, dx = x < W - 1 ? 1 : 0, dy = y < H - 1 ? W : 0; return (P[i] * (1 - r) + P[i + dx] * r) * (1 - t) + (P[i + dy] * (1 - r) + P[i + dy + dx] * r) * t; };
  return cuts.map(c => { // smooth color from the vote, sharp grain from the borrowed place
    const g = Math.ceil(3.2 * Math.max(kx, ky)), x0 = Math.max(0, c.x - g), y0 = Math.max(0, c.y - g), w = Math.min(M.w, c.x + c.w + g) - x0, h = Math.min(M.h, c.y + c.h + g) - y0, m = new Uint8Array(w * h), px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) if (c.px[(y * c.w + x) * 4 + 3] > 8) m[(c.y - y0 + y) * w + c.x - x0 + x] = 1;
    const d = depth(m.map(v => v ? 0 : 1), w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, a = 1 - smooth(g * .55, g, d[i]); if (a <= 0) continue;
      const X = x0 + x, Y = y0 + y, fx = (X + .5) / kx - .5, fy = (Y + .5) / ky - .5, p = clamp(Math.round(fy), 0, H - 1) * W + clamp(Math.round(fx), 0, W - 1), s = top.from ? top.from[p] : -1;
      let sx = -1, sy = 0; if (s >= 0) { sx = clamp(Math.round(X + ((s % W) - p % W) * kx), 0, M.w - 1); sy = clamp(Math.round(Y + ((s / W | 0) - (p / W | 0)) * ky), 0, M.h - 1); }
      for (let b = 0; b < 3; b++) px[i * 4 + b] = read(B[b], fx, fy) + (sx < 0 ? 0 : M.px[(sy * M.w + sx) * 4 + b] - read(S[b], (sx + .5) / kx - .5, (sy + .5) / ky - .5));
      px[i * 4 + 3] = 255 * a;
    }
    return { x: x0, y: y0, w, h, px };
  });
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  let M = null;
  onmessage = ({ data: m }) => {
    try {
      if (m.type === "photo") M = m;
      else if (m.type === "edge") { const r = !m.base ? cutSeen(M, m) : { cut: m.seen ? changeSeen(M, m) : editCut(M, m.base, m.loop, m.add), also: [] }; postMessage({ type: "edge", photo: M.photo, id: m.id, old: m.old, ...r }); }
      else if (m.type === "fill") { const f = fillBehind(M, m.cuts, m.avoid); postMessage({ type: "fill", photo: M.photo, key: m.key, ids: m.ids, f }, f.map(p => p.px.buffer)); }
    } catch (e) { postMessage({ type: "error", during: m.type, photo: M && M.photo, id: m.id, key: m.key, message: String(e && e.message || e) }); }
  };
} else if (typeof module !== "undefined") module.exports = { findEdge, editCut, fillBehind, without, fromSeen, complete, cutSeen, changeSeen, inFront };
globalThis.cutTools = { inside, depth };
}
