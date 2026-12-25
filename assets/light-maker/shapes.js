/* Light Maker: finds the shapes light makes in a photo. Runs in a Web Worker (and in Node for tests). Nothing leaves the device.
   Parts 1 and 2 are copied from Paint reference (core.js and cut.js): flat shapes the way a painter masses in, and a clean
   edge from a loose loop. Part 3 is new: it reads which of those shapes face the light, turn from it, or sit in the cast shadow. */
"use strict";
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });

/* ---- Part 1: flat shapes, from core.js. All color here is OKLab. ---- */
function toLab(px, n) {
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = LIN[px[j]], g = LIN[px[j + 1]], b = LIN[px[j + 2]];
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
    const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
    const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    L[i] = .2104542553 * l + .793617785 * m - .0040720468 * s;
    A[i] = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s;
    B[i] = .0259040371 * l + .7827717662 * m - .808675766 * s;
  }
  return [L, A, B];
}
function box(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w; let s = 0;
    for (let k = -r; k <= r; k++) s += src[o + clamp(k, 0, w - 1)];
    for (let x = 0; x < w; x++) { tmp[o + x] = s / (2 * r + 1); s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; }
  }
  const s = new Float64Array(w);
  for (let k = -r; k <= r; k++) { const o = clamp(k, 0, h - 1) * w; for (let x = 0; x < w; x++) s[x] += tmp[o + x]; }
  for (let y = 0; y < h; y++) {
    const o = y * w, p = Math.min(h - 1, y + r + 1) * w, q = Math.max(0, y - r) * w;
    for (let x = 0; x < w; x++) { out[o + x] = s[x] / (2 * r + 1); s[x] += tmp[p + x] - tmp[q + x]; }
  }
  return out;
}
function guided(guide, srcs, w, h, r, eps) {
  const n = w * h, mG = box(guide, w, h, r), t = new Float32Array(n);
  for (let i = 0; i < n; i++) t[i] = guide[i] * guide[i];
  const vG = box(t, w, h, r);
  for (let i = 0; i < n; i++) vG[i] = vG[i] - mG[i] * mG[i] + eps;
  return srcs.map(src => {
    const mS = box(src, w, h, r), a = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0; i < n; i++) t[i] = guide[i] * src[i];
    const c = box(t, w, h, r);
    for (let i = 0; i < n; i++) { a[i] = (c[i] - mG[i] * mS[i]) / vG[i]; b[i] = mS[i] - a[i] * mG[i]; }
    const A = box(a, w, h, r), B = box(b, w, h, r);
    for (let i = 0; i < n; i++) A[i] = A[i] * guide[i] + B[i];
    return A;
  });
}
function calm([L, A, B], w, h, k) {
  const n = w * h, t = new Float32Array(n), m = [L, A, B].map(c => box(c, w, h, k)), out = [0, 1, 2].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) t[i] = L[i] * L[i] + A[i] * A[i] + B[i] * B[i];
  const v = box(t, w, h, k);
  for (let i = 0; i < n; i++) v[i] -= m[0][i] ** 2 + m[1][i] ** 2 + m[2][i] ** 2;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const x0 = Math.max(0, x - k), x1 = Math.min(w - 1, x + k), y0 = Math.max(0, y - k) * w, y1 = Math.min(h - 1, y + k) * w;
    let b = y0 + x0; for (const q of [y0 + x1, y1 + x0, y1 + x1]) if (v[q] < v[b]) b = q;
    for (let c = 0; c < 3; c++) out[c][i] = m[c][b];
  }
  return out;
}
function openShadows([L, A, B], w, h, amt) {
  if (!amt) return [L, A, B];
  const n = w * h, r = Math.max(2, Math.round(Math.max(w, h) * .03)), [base] = guided(L, [L], w, h, r, .004);
  const l = new Float32Array(n), a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, base[i]), t = 1 - Math.min(1, v / .62), d = t * t;
    const nl = v + amt * .24 * d + (L[i] - base[i]) * (1 + amt * .7 * d);
    const k = 1 + (clamp(nl / Math.max(L[i], .04), 1, 2.4) - 1) * .75;
    l[i] = clamp(nl, 0, 1); a[i] = A[i] * k; b[i] = B[i] * k;
  }
  return [l, a, b];
}
function focusMap(points, w, h) {
  const F = new Float32Array(w * h), m = Math.max(w, h);
  for (const p of points) for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const d = Math.hypot(x + .5 - p.x * w, y + .5 - p.y * h) / (p.r * m);
    if (d < 1.7) F[i] = Math.max(F[i], 1 - smooth(.65, 1.7, d));
  }
  return F;
}
function edgeMap([L, A, B], w, h, k) {
  const E = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const l = y * w + Math.max(0, x - k), r = y * w + Math.min(w - 1, x + k), u = Math.max(0, y - k) * w + x, d = Math.min(h - 1, y + k) * w + x;
    const f = c => (c[r] - c[l]) ** 2 + (c[d] - c[u]) ** 2;
    E[i] = Math.sqrt(f(L) + .6 * (f(A) + f(B)));
  }
  return E;
}
function patches([L, A, B], w, h, S) {
  const n = w * h, gw = Math.max(1, Math.round(w / S)), gh = Math.max(1, Math.round(h / S)), K = gw * gh;
  const c = new Float64Array(K * 5), lab = new Int32Array(n), dist = new Float32Array(n), m = (.045 / S) ** 2;
  for (let k = 0; k < K; k++) {
    const x = Math.min(w - 1, ((k % gw) + .5) * w / gw | 0), y = Math.min(h - 1, ((k / gw | 0) + .5) * h / gh | 0), i = y * w + x;
    c.set([L[i], A[i], B[i], x, y], k * 5);
  }
  for (let it = 0; it < 6; it++) {
    dist.fill(1e9);
    for (let k = 0; k < K; k++) {
      const [cl, ca, cb, cx, cy] = c.subarray(k * 5, k * 5 + 5), R = Math.ceil(S * 1.6);
      for (let y = Math.max(0, cy - R | 0); y <= Math.min(h - 1, cy + R); y++) for (let x = Math.max(0, cx - R | 0); x <= Math.min(w - 1, cx + R); x++) {
        const i = y * w + x, d = (L[i] - cl) ** 2 + (A[i] - ca) ** 2 + (B[i] - cb) ** 2 + m * ((x - cx) ** 2 + (y - cy) ** 2);
        if (d < dist[i]) { dist[i] = d; lab[i] = k; }
      }
    }
    const s = new Float64Array(K * 6);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const o = lab[i] * 6; s[o] += L[i]; s[o + 1] += A[i]; s[o + 2] += B[i]; s[o + 3] += x; s[o + 4] += y; s[o + 5]++; }
    for (let k = 0; k < K; k++) if (s[k * 6 + 5]) for (let j = 0; j < 5; j++) c[k * 5 + j] = s[k * 6 + j] / s[k * 6 + 5];
  }
  // relabel by connected piece, so every patch is one shape
  const out = new Int32Array(n).fill(-1), st = new Int32Array(n); let id = 0;
  for (let i = 0; i < n; i++) if (out[i] < 0) {
    let top = 0; st[top++] = i; out[i] = id;
    while (top) {
      const p = st[--top], x = p % w, go = q => { if (out[q] < 0 && lab[q] === lab[i]) { out[q] = id; st[top++] = q; } };
      if (x) go(p - 1); if (x < w - 1) go(p + 1); if (p >= w) go(p - w); if (p < n - w) go(p + w);
    }
    id++;
  }
  return { lab: out, K: id };
}
function mergeOrder([L, A, B], E, F, lab, K, w, h) {
  const n = w * h, N = new Float64Array(K), l = new Float64Array(K), a = new Float64Array(K), b = new Float64Array(K), f = new Float64Array(K), ver = new Int32Array(K);
  const adj = Array.from({ length: K }, () => new Map());
  const touch = (p, q, e) => { const o = adj[p].get(q); if (o) { o[0]++; o[1] += e; } else { const v = [1, e]; adj[p].set(q, v); adj[q].set(p, v); } };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const p = lab[i]; N[p]++; l[p] += L[i]; a[p] += A[i]; b[p] += B[i]; f[p] += F[i];
    if (x < w - 1 && lab[i + 1] !== p) touch(p, lab[i + 1], (E[i] + E[i + 1]) / 2);
    if (y < h - 1 && lab[i + w] !== p) touch(p, lab[i + w], (E[i] + E[i + w]) / 2);
  }
  for (let k = 0; k < K; k++) { l[k] /= N[k]; a[k] /= N[k]; b[k] /= N[k]; f[k] /= N[k]; }
  const heap = []; // [cost, p, q, version p, version q]
  const push = e => { let i = heap.length; heap.push(e); while (i) { const p = i - 1 >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const pop = () => { const t = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return t; };
  const offer = (p, q, o) => {
    const d = (l[p] - l[q]) ** 2 + .8 * ((a[p] - a[q]) ** 2 + (b[p] - b[q]) ** 2) + 1e-6, edge = o[1] / o[0];
    const seen = clamp(edge / Math.sqrt(d), .12, 1); // a slow gradient has no edge of its own
    push([N[p] * N[q] / (N[p] + N[q]) * d * seen * (1 + 14 * Math.max(f[p], f[q])), p, q, ver[p], ver[q]]);
  };
  for (let p = 0; p < K; p++) for (const [q, o] of adj[p]) if (p < q) offer(p, q, o);
  const order = new Int32Array(2 * (K - 1)); let m = 0;
  while (heap.length && m < K - 1) {
    let [, p, q, vp, vq] = pop();
    if (ver[p] !== vp || ver[q] !== vq) continue;
    if (adj[p].size < adj[q].size) [p, q] = [q, p];
    const t = N[p] + N[q], x = N[p] / t, y = N[q] / t;
    l[p] = l[p] * x + l[q] * y; a[p] = a[p] * x + a[q] * y; b[p] = b[p] * x + b[q] * y; f[p] = Math.max(f[p], f[q]) * .5 + (f[p] * x + f[q] * y) * .5; N[p] = t;
    adj[p].delete(q);
    for (const [r, o] of adj[q]) if (r !== p) { adj[r].delete(q); const e = adj[p].get(r); if (e) { e[0] += o[0]; e[1] += o[1]; } else { adj[p].set(r, o); adj[r].set(p, o); } }
    adj[q].clear(); ver[p]++; ver[q] = -1;
    order[2 * m] = p; order[2 * m + 1] = q; m++;
    for (const [r, o] of adj[p]) offer(p, r, o);
  }
  return { order, m };
}
function redraw(shape, sw, sh, w, h, R) {
  const out = new Int32Array(w * h), kx = sw / w, ky = sh / h, id = new Int32Array(200), wt = new Float32Array(200), g = 1 / (R * R * .5);
  for (let y = 0, i = 0; y < h; y++) {
    const v = (y + .5) * ky - .5, y0 = Math.max(0, Math.ceil(v - R)), y1 = Math.min(sh - 1, Math.floor(v + R));
    for (let x = 0; x < w; x++, i++) {
      const u = (x + .5) * kx - .5, x0 = Math.max(0, Math.ceil(u - R)), x1 = Math.min(sw - 1, Math.floor(u + R));
      const first = shape[y0 * sw + x0];
      if (first === shape[y0 * sw + x1] && first === shape[y1 * sw + x0] && first === shape[y1 * sw + x1] && first === shape[Math.round(clamp(v, y0, y1)) * sw + Math.round(clamp(u, x0, x1))]) { out[i] = first; continue; }
      let c = 0, best = 0;
      for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
        const s = shape[yy * sw + xx], z = Math.exp(-((xx - u) ** 2 + (yy - v) ** 2) * g); let k = 0;
        while (k < c && id[k] !== s) k++;
        if (k === c) { id[c] = s; wt[c++] = 0; }
        wt[k] += z;
      }
      for (let k = 1; k < c; k++) if (wt[k] > wt[best]) best = k;
      out[i] = id[best];
    }
  }
  return out;
}
function shrink(px, w, h, sw, sh) {
  const s = new Float32Array(sw * sh * 4), out = new Uint8ClampedArray(sw * sh * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = ((y * sh / h | 0) * sw + (x * sw / w | 0)) * 4, i = (y * w + x) * 4;
    s[o] += px[i]; s[o + 1] += px[i + 1]; s[o + 2] += px[i + 2]; s[o + 3]++;
  }
  for (let i = 0; i < s.length; i += 4) { const d = s[i + 3] || 1; out[i] = s[i] / d; out[i + 1] = s[i + 1] / d; out[i + 2] = s[i + 2] / d; out[i + 3] = 255; }
  return out;
}
function cutAt(lab, K, { order, m }, keep) {
  const up = new Int32Array(K).map((_, i) => i), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const steps = clamp(K - keep, 0, m);
  for (let i = 0; i < steps; i++) up[find(order[2 * i + 1])] = find(order[2 * i]);
  const ids = new Int32Array(K).fill(-1), out = new Int32Array(lab.length); let c = 0;
  for (let i = 0; i < lab.length; i++) { const r = find(lab[i]); if (ids[r] < 0) ids[r] = c++; out[i] = ids[r]; }
  return { shape: out, count: c };
}

/* ---- Part 2: a loose loop becomes a clean outline, from cut.js. ---- */
const TINY = 1e-6, LEAN = 6;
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
function depth(m, w, h) {
  const d = new Float32Array(w * h).fill(1e9), D = Math.SQRT2;
  for (let i = 0; i < d.length; i++) if (!m[i]) d[i] = 0;
  const pull = (i, j, c) => { if (d[j] + c < d[i]) d[i] = d[j] + c; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) pull(i, i - 1, 1); if (y) { pull(i, i - w, 1); if (x) pull(i, i - w - 1, D); if (x < w - 1) pull(i, i - w + 1, D); } }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) pull(i, i + 1, 1); if (y < h - 1) { pull(i, i + w, 1); if (x < w - 1) pull(i, i + w + 1, D); if (x) pull(i, i + w - 1, D); } }
  return d;
}
const grow = (m, w, h, r) => { const d = depth(m.map(v => v ? 0 : 1), w, h); return m.map((v, i) => d[i] <= r ? 1 : 0); };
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
function findEdge(M, loop, rough) { // rough: {m, w, h}, a small map of about where the object is, used in place of a loop
  if (rough) { loop = []; const { m, w, h } = rough; for (let i = 0; i < m.length; i++) if (m[i]) loop.push([(i % w + .5) * M.w / w, ((i / w | 0) + .5) * M.h / h]); }
  let ax = 1e9, ay = 1e9, bx = 0, by = 0; for (const [x, y] of loop) { ax = Math.min(ax, x); ay = Math.min(ay, y); bx = Math.max(bx, x); by = Math.max(by, y); }
  const pad = .14 * Math.max(bx - ax, by - ay) + 6, X = Math.max(0, Math.floor(ax - pad)), Y = Math.max(0, Math.floor(ay - pad)), BW = Math.min(M.w, Math.ceil(bx + pad)) - X, BH = Math.min(M.h, Math.ceil(by + pad)) - Y;
  const k = Math.min(1, 340 / Math.max(BW, BH)), w = Math.max(8, Math.round(BW * k)), h = Math.max(8, Math.round(BH * k)), n = w * h;
  const L = rough ? new Uint8Array(n).map((_, i) => rough.m[Math.min(rough.h - 1, (Y + ((i / w | 0) + .5) * BH / h) * rough.h / M.h | 0) * rough.w + Math.min(rough.w - 1, (X + (i % w + .5) * BW / w) * rough.w / M.w | 0)]) : inside(loop.map(([x, y]) => [(x - X) * w / BW, (y - Y) * h / BH]), w, h);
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
  return onEdge(M, u, X, Y, BW, BH, w, h, k);
}
function onEdge(M, u, X, Y, BW, BH, w, h, k) { // settle a soft outline onto the photo's own edge at full size
  let s = lerpUp(u, w, h, BW, BH); const z = Math.max(1, Math.round(.5 / k));
  if (z > 1) { const g = new Float32Array(BW * BH); for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) { const o = ((Y + y) * M.w + X + x) * 4; g[y * BW + x] = (.3 * M.px[o] + .59 * M.px[o + 1] + .11 * M.px[o + 2]) / 255; } s = guided(g, [s], BW, BH, 2 * z, 4e-4)[0]; }
  const A = new Float32Array(M.w * M.h); for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) A[(Y + y) * M.w + X + x] = smooth(.42, .78, s[y * BW + x]);
  return A; // how much of each pixel is the object, 0 to 1
}

/* what the recognition model found at a tap or in a loop, as a coarse map of the whole photo -> the object's true edge. From cut.js. S: {m, w, h}, above 0 means "on the object". */
function seenEdge(M, S, loop) {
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
  const u = outline(Float32Array.from(m0), D, gx, gy, w, h, 160); return onEdge(M, Float32Array.from(tidy(Uint8Array.from(u, v => v > .5 ? 1 : 0), w, h)), X, Y, BW, BH, w, h, k);
}
/* everything that was tapped or looped, together. Each one is worked out once and remembered. */
function pickedObjects(P, things) {
  P.masks = P.masks || new Map(); let all = null;
  for (const t of things) {
    const key = JSON.stringify(t), loop = t.l && t.l.map(([x, y]) => [x * P.w, y * P.h]);
    if (!P.masks.has(key)) { if (P.masks.size > 7) P.masks.delete(P.masks.keys().next().value); P.masks.set(key, t.s ? seenEdge(P, { m: unpack(t.s, t.w * t.h), w: t.w, h: t.h }, loop) : findEdge(P, loop)); }
    const m = P.masks.get(key); if (m) all = all ? all.map((v, i) => Math.max(v, m[i])) : m;
  }
  return all;
}
/* a coarse map travels as text: a letter for the value, then how many cells in a row have it */
function unpack(s, n) { const m = new Float32Array(n); let i = 0; for (const [, c, k] of s.matchAll(/([a-u])(\d*)/g)) { const e = Math.min(n, i + (+k || 1)); m.fill((c.charCodeAt(0) - 107) / 2, i, e); i = e; } return m; }

/* ---- Part 3: reading the light. ---- */
const KINDS = 7, MAIN = 0, SIDE = 1, AWAY = 2, CAST = 3, GROUND = 4, KEEP = 5, BACK = 6; // the surfaces, in the order the page keeps them
const TINT = 2.4, SMALL = 560, SIZES = [70, 190, 520]; // how many pieces the picture is cut into: big, medium, small

function open(px, w, h) {
  const k = Math.min(1, SMALL / Math.max(w, h)), sw = Math.max(1, Math.round(w * k)), sh = Math.max(1, Math.round(h * k));
  const lab = toLab(k < 1 ? shrink(px, w, h, sw, sh) : px, sw * sh), smoothed = guided(lab[0], lab, sw, sh, 2, .0008), edge = box(edgeMap(smoothed, sw, sh, 2), sw, sh, 1);
  const soft = calm(calm(smoothed, sw, sh, 2), sw, sh, 1), pat = patches(soft, sw, sh, 6);
  return { px, w, h, sw, sh, lab, soft, edge, pat, merge: mergeOrder(soft, edge, new Float32Array(sw * sh), pat.lab, pat.K, sw, sh), cuts: [] };
}
/* the picture as flat pieces, at one of three sizes: each pixel's piece number */
function pieces(P, size) {
  if (!P.cuts[size]) { const c = cutAt(P.pat.lab, P.pat.K, P.merge, SIZES[size]); P.cuts[size] = { ids: redraw(c.shape, P.sw, P.sh, P.w, P.h, 3.2), count: c.count }; }
  return P.cuts[size];
}
/* the small pieces as a map of neighbors: size, middle, color, how much of the picture's border each holds, and how hard the edge between two is */
function graph(P) {
  if (P.graph) return P.graph;
  const { sw, sh } = P, { shape, count } = cutAt(P.pat.lab, P.pat.K, P.merge, SIZES[2]), G = { shape, count, n: new Float64Array(count), x: new Float64Array(count), y: new Float64Array(count), c: Array.from({ length: count }, () => [0, 0, 0]), rim: new Float64Array(count), near: Array.from({ length: count }, () => new Map()) };
  const link = (p, q, e) => { for (const [a, b] of [[p, q], [q, p]]) { const o = G.near[a].get(b); if (o) { o[0]++; o[1] += e; } else G.near[a].set(b, [1, e]); } };
  for (let y = 0, i = 0; y < sh; y++) for (let x = 0; x < sw; x++, i++) {
    const k = shape[i]; G.n[k]++; G.x[k] += x; G.y[k] += y; for (let c = 0; c < 3; c++) G.c[k][c] += P.soft[c][i];
    if (!x || !y || x === sw - 1 || y === sh - 1) G.rim[k]++;
    if (x < sw - 1 && shape[i + 1] !== k) link(k, shape[i + 1], P.edge[i]); if (y < sh - 1 && shape[i + sw] !== k) link(k, shape[i + sw], P.edge[i]);
  }
  for (let k = 0; k < count; k++) { G.x[k] /= G.n[k]; G.y[k] /= G.n[k]; G.c[k] = G.c[k].map(v => v / G.n[k]); }
  return P.graph = G;
}
/* a first guess at the object: what stands apart from the picture's border, near the middle. Color counts for more than value, since a shadow is mostly a change of value. */
function guessObject(P) {
  const G = graph(P), { sw, sh } = P, N = G.count, f = G.c.map(([L, a, b]) => [L * .75, a * 2.2, b * 2.2]), gap = (p, q) => Math.hypot(f[p][0] - f[q][0], f[p][1] - f[q][1], f[p][2] - f[q][2]);
  const walk = Array.from({ length: N }, (_, p) => { // easiest walk from p to every other piece
    const d = new Float64Array(N).fill(1e9), done = new Uint8Array(N); d[p] = 0;
    for (let t = 0; t < N; t++) { let b = -1; for (let q = 0; q < N; q++) if (!done[q] && (b < 0 || d[q] < d[b])) b = q; if (b < 0 || d[b] > .6) break; done[b] = 1; for (const q of G.near[b].keys()) { const v = d[b] + Math.max(0, gap(b, q) - .012); if (v < d[q]) d[q] = v; } }
    return d;
  });
  const back = new Float64Array(N); // how much each piece belongs with the border
  for (let p = 0; p < N; p++) { let area = 0, rim = 0; for (let q = 0; q < N; q++) { const s = Math.exp(-(walk[p][q] ** 2) / (2 * .075 ** 2)); area += s * G.n[q]; rim += s * G.rim[q]; } back[p] = 1 - Math.exp(-((rim / Math.sqrt(area)) ** 2) / 2); }
  const sal = new Float64Array(N), big = Math.max(sw, sh); let top = 0;
  for (let p = 0; p < N; p++) {
    let v = 0, w = 0; for (let q = 0; q < N; q++) { const z = back[q] * G.n[q] * Math.exp(-(((G.x[p] - G.x[q]) ** 2 + (G.y[p] - G.y[q]) ** 2) / (2 * (.4 * big) ** 2))); v += z * gap(p, q); w += z; }
    const mid = Math.exp(-(((G.x[p] - sw / 2) / (sw * .42)) ** 2 + ((G.y[p] - sh * .52) / (sh * .42)) ** 2) / 2); sal[p] = w ? v / w * (1 - back[p]) * (.25 + .75 * mid) : 0;
  }
  // settle neighbors toward each other where no edge divides them, then take the pieces that stand out
  for (let t = 0; t < 3; t++) { const o = sal.slice(); for (let p = 0; p < N; p++) { let v = 2 * o[p], w = 2; for (const [q, m] of G.near[p]) { const z = Math.exp(-gap(p, q) / .06) * Math.min(1, m[0] / 12); v += z * o[q]; w += z; } sal[p] = v / w; } }
  for (const v of sal) top = Math.max(top, v); if (top < .01) return null;
  const order = [...sal.keys()].sort((a, b) => sal[a] - sal[b]); let cut = 0, best = -1, n0 = 0, s0 = 0, n1 = 0, s1 = 0; for (const p of order) { n1 += G.n[p]; s1 += G.n[p] * sal[p]; }
  for (const p of order) { n0 += G.n[p]; s0 += G.n[p] * sal[p]; n1 -= G.n[p]; s1 -= G.n[p] * sal[p]; if (n1 < 1) break; const v = n0 * n1 * (s0 / n0 - s1 / n1) ** 2; if (v > best) { best = v; cut = sal[p]; } }
  const on = Array.from(sal, v => v > cut * .85), seen = new Uint8Array(N), groups = [];
  for (let p = 0; p < N; p++) if (on[p] && !seen[p]) { const g = [p]; seen[p] = 1; for (let i = 0; i < g.length; i++) for (const [q, m] of G.near[g[i]]) if (on[q] && !seen[q] && m[0] > 3) { seen[q] = 1; g.push(q); } groups.push([g, g.reduce((s, q) => s + G.n[q] * sal[q], 0)]); }
  if (!groups.length) return null;
  groups.sort((a, b) => b[1] - a[1]); const keep = new Uint8Array(N); for (const [g, s] of groups) if (s > groups[0][1] * .45) for (const q of g) keep[q] = 1;
  // close gaps and reach a little past it, so the edge finder has room to settle
  const pad = Math.ceil(big * .08), W = sw + 2 * pad, H = sh + 2 * pad; let m = new Uint8Array(W * H); for (let i = 0; i < sw * sh; i++) m[((i / sw | 0) + pad) * W + i % sw + pad] = keep[G.shape[i]];
  m = grow(m, W, H, big * .06); const out = grow(m.map(v => 1 - v), W, H, big * (.06 - .025));
  return { m: new Uint8Array(sw * sh).map((_, i) => 1 - out[((i / sw | 0) + pad) * W + i % sw + pad]), w: sw, h: sh };
}
/* the object, found without any help: the guess, its true edge, and then without the shadow it stands in */
function findObject(P) {
  const R = guessObject(P); if (!R) return null;
  const mask = findEdge(P, null, R); if (!mask) return null;
  return dropShadow(P, mask);
}
/* table that slipped in with the object: the color of the table, only darker, and open to the outside */
function dropShadow(P, mask) {
  const G = graph(P), { sw, sh, w, h } = P, N = G.count, inn = new Float64Array(N), open_ = new Float64Array(N), small = new Uint8Array(sw * sh);
  for (let y = 0, i = 0; y < sh; y++) for (let x = 0; x < sw; x++, i++) if (small[i] = mask[Math.min(h - 1, (y + .5) * h / sh | 0) * w + Math.min(w - 1, (x + .5) * w / sw | 0)] > .5 ? 1 : 0) inn[G.shape[i]]++;
  let t = sh, b = 0; for (let i = 0; i < small.length; i++) if (small[i]) { const y = i / sw | 0; t = Math.min(t, y); b = Math.max(b, y); }
  const mean = f => { const s = [0, 0, 0]; let n = 0; for (let k = 0; k < N; k++) { const v = f(k); n += v; for (let c = 0; c < 3; c++) s[c] += v * G.c[k][c]; } return s.map(v => v / (n || 1)); };
  const obj = mean(k => inn[k]), floor = mean(k => (inn[k] < G.n[k] * .3 && G.y[k] > t + (b - t) * .3 ? G.n[k] - inn[k] : 0)), hue = (p, q) => Math.hypot(p[1] - q[1], p[2] - q[2]); if (hue(obj, floor) < .025) return mask;
  for (let i = 0; i < small.length; i++) if (small[i]) { const x = i % sw; if ((x && !small[i - 1]) || (x < sw - 1 && !small[i + 1]) || (i + sw < small.length && !small[i + sw])) open_[G.shape[i]]++; }
  const like = k => inn[k] > 0 && G.y[k] > t + (b - t) * .45 && G.c[k][0] < floor[0] + .02 && hue(G.c[k], floor) < .5 * hue(G.c[k], obj) && hue(G.c[k], floor) < .04, out = new Uint8Array(N), go = [];
  for (let k = 0; k < N; k++) if (like(k) && open_[k] > 4) { out[k] = 1; go.push(k); }
  while (go.length) for (const q of G.near[go.pop()].keys()) if (!out[q] && like(q)) { out[q] = 1; go.push(q); }
  let gone = 0, all = 0; for (let k = 0; k < N; k++) { all += inn[k]; if (out[k]) gone += inn[k]; } if (!gone || gone > all * .3) return mask;
  const { ids } = pieces(P, 2), cut = new Float32Array(w * h); for (let i = 0; i < cut.length; i++) cut[i] = out[ids[i]] ? 0 : 1;
  const soft = box(cut, w, h, 1); return mask.map((v, i) => v * soft[i]);
}
/* three groups of values, split where the gaps are widest for their area */
function threeGroups(v, n) {
  const o = v.map((_, i) => i).filter(i => n[i] > 0).sort((a, b) => v[a] - v[b]), N = [0], S = [0], Q = [0];
  for (const i of o) { N.push(N[N.length - 1] + n[i]); S.push(S[S.length - 1] + n[i] * v[i]); Q.push(Q[Q.length - 1] + n[i] * v[i] * v[i]); }
  const err = (a, b) => { const m = N[b] - N[a]; return m ? Q[b] - Q[a] - (S[b] - S[a]) ** 2 / m : 0; }, L = o.length; let best = [Infinity, 1, 2];
  for (let a = 1; a < L - 1; a++) for (let b = a + 1; b < L; b++) { const e = err(0, a) + err(a, b) + err(b, L); if (e < best[0]) best = [e, a, b]; }
  return L < 3 ? [-Infinity, -Infinity] : [v[o[best[1]]], v[o[best[2]]]]; // at or above the second: main light; below the first: turned away
}
/* mask: the object, 0 to 1. Returns which kind of light each pixel is in, and which way the light comes from. */
function readLight(P, mask) {
  const { w, h } = P, { ids, count } = pieces(P, 2), n = w * h, st = () => ({ n: new Float64Array(count), l: new Float64Array(count), a: new Float64Array(count), b: new Float64Array(count), x: new Float64Array(count), y: new Float64Array(count) }), I = st(), O = st();
  let l = w, t = h, r = 0, b = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const sx = Math.min(P.sw - 1, x * P.sw / w | 0), sy = Math.min(P.sh - 1, y * P.sh / h | 0), j = sy * P.sw + sx, on = mask[i] > .5, q = on ? I : O, k = ids[i];
    if (on) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    q.n[k]++; q.l[k] += P.soft[0][j]; q.a[k] += P.soft[1][j]; q.b[k] += P.soft[2][j]; q.x[k] += x; q.y[k] += y;
  }
  for (const q of [I, O]) for (let k = 0; k < count; k++) if (q.n[k]) { q.l[k] /= q.n[k]; q.a[k] /= q.n[k]; q.b[k] /= q.n[k]; q.x[k] /= q.n[k]; q.y[k] /= q.n[k]; }
  // light has a color as well as a value: find the one line through value and color along which the object varies most, brighter end first
  const F = [I.l, I.a.map(v => v * TINT), I.b.map(v => v * TINT)], tot = I.n.reduce((s, v) => s + v, 0); if (!tot) return null;
  const mean = F.map(f => f.reduce((s, v, k) => s + v * I.n[k], 0) / tot), cov = F.map((f, p) => F.map((g, q) => f.reduce((s, v, k) => s + I.n[k] * (v - mean[p]) * (g[k] - mean[q]), 0) / tot)); let ax = [1, 0, 0];
  for (let t = 0; t < 40; t++) { ax = cov.map(c => c[0] * ax[0] + c[1] * ax[1] + c[2] * ax[2]); const m = Math.hypot(...ax) || 1; ax = ax.map(v => v / m); } if (ax[0] < 0) ax = ax.map(v => -v);
  for (let k = 0; k < count; k++) I.l[k] = I.n[k] ? F.reduce((s, f, p) => s + (f[k] - mean[p]) * ax[p], 0) : 0;
  // which way the values climb across the object: a first guess at where the light comes from
  let N = 0, mx = 0, my = 0, ml = 0; for (let k = 0; k < count; k++) { N += I.n[k]; mx += I.n[k] * I.x[k]; my += I.n[k] * I.y[k]; ml += I.n[k] * I.l[k]; }
  if (!N) return null; mx /= N; my /= N; ml /= N;
  let xx = 1, yy = 1, xy = 0, xl = 0, yl = 0, ll = 0; for (let k = 0; k < count; k++) { const a = I.x[k] - mx, c = I.y[k] - my, v = I.l[k] - ml, m = I.n[k]; if (!m) continue; xx += m * a * a; yy += m * c * c; xy += m * a * c; xl += m * a * v; yl += m * c * v; ll += m * v * v; }
  const det = xx * yy - xy * xy || 1, gx = (xl * yy - yl * xy) / det, gy = (yl * xx - xl * xy) / det, gl = Math.hypot(gx, gy) || 1, sd = Math.sqrt(ll / N), rad = Math.sqrt((xx + yy) / N);
  // value decides, helped by which side of the object a piece is on. A dark patch on the lit side is more likely dark paint than shade.
  const score = Array.from(I.l, (v, k) => v + .35 * sd * clamp(((I.x[k] - mx) * gx + (I.y[k] - my) * gy) / gl / rad, -1.6, 1.6)), [lo, hi] = threeGroups(score, I.n);
  const inK = score.map(v => v >= hi ? MAIN : v < lo ? AWAY : SIDE);
  // small pieces follow their neighbors, so sparkles and crumbs don't break up a side
  const near = Array.from({ length: count }, () => new Map()), nearO = Array.from({ length: count }, () => new Map()), touch = new Float64Array(count);
  const join = (M, a, c) => { M[a].set(c, (M[a].get(c) || 0) + 1); M[c].set(a, (M[c].get(a) || 0) + 1); };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) for (const j of [x < w - 1 ? i + 1 : -1, y < h - 1 ? i + w : -1]) if (j >= 0) {
    const p = mask[i] > .5, q = mask[j] > .5; if (p === q) { if (ids[i] !== ids[j]) join(p ? near : nearO, ids[i], ids[j]); } else touch[p ? ids[j] : ids[i]]++;
  }
  for (let pass = 0; pass < 3; pass++) for (let k = 0; k < count; k++) if (I.n[k] && I.n[k] < N * .012) { const v = [0, 0, 0]; for (const [q, m] of near[k]) v[inK[q]] += m * (I.n[q] >= N * .012 ? 2 : 1); const m = v.indexOf(Math.max(...v)); if (v[m] > .62 * (v[0] + v[1] + v[2])) inK[k] = m; }
  // the cast shadow: darker table that starts where the object stands and spreads from there
  const H = b - t, W = r - l, reach = Math.max(H, W), low = k => O.y[k] > t + H * .45, ring = []; for (let k = 0; k < count; k++) if (O.n[k] && low(k) && O.x[k] > l - reach * .7 && O.x[k] < r + reach * .7 && O.y[k] < b + reach * .7) ring.push(k);
  ring.sort((p, q) => O.l[p] - O.l[q]); const all = ring.reduce((s, k) => s + O.n[k], 0), at = f => { let s = 0; for (const k of ring) { s += O.n[k]; if (s >= all * f) return O.l[k]; } return 1; };
  const lit = at(.65), dark = at(.03), span = Math.max(.05, lit - dark), outK = new Uint8Array(count).fill(GROUND), go = [], inRing = new Set(ring);
  if (lit - dark > .05) for (const k of ring) if (touch[k] > reach * .03 && O.l[k] < lit - .5 * span) { outK[k] = CAST; go.push(k); }
  while (go.length) { const k = go.pop(); for (const [q, m] of nearO[k]) if (outK[q] === GROUND && inRing.has(q) && m > reach * .02 && O.l[q] < lit - .52 * span) { outK[q] = CAST; go.push(q); } }
  const kind = new Uint8Array(n), c = Array.from({ length: 4 }, () => [0, 0, 0]);
  for (let i = 0; i < n; i++) { const k = kind[i] = mask[i] > .5 ? inK[ids[i]] : outK[ids[i]]; if (k < 4) { c[k][0]++; c[k][1] += i % w; c[k][2] += i / w | 0; } }
  const mid = c.map(q => q[0] ? [q[1] / q[0], q[2] / q[0]] : null);
  return { kind, above: !!(mid[0] && mid[1] && mid[1][1] - mid[0][1] > H * .1), from: [-gx / gl, -gy / gl] };
}

const blur = (a, w, h, r) => box(box(box(a, w, h, r), w, h, r), w, h, r);
/* flat kinds -> soft weights. Hard where the photo has a hard edge, gradual where the form rolls away from the light. */
function feather(P, kind, mask) {
  const { w, h } = P, n = w * h, wide = Math.max(3, Math.round(Math.max(w, h) * .011)), roll = lerpUp(box(Float32Array.from(P.edge, e => 1 - smooth(.035, .11, e)), P.sw, P.sh, 2), P.sw, P.sh, w, h), W = Array.from({ length: KINDS }, () => new Float32Array(n));
  for (const inside of [1, 0]) {
    const zone = Float32Array.from(mask, v => (v > .5) === !!inside ? 1 : 0), za = box(zone, w, h, 1), zb = blur(zone, w, h, wide), used = inside ? [MAIN, SIDE, AWAY] : [CAST, GROUND, KEEP], got = [];
    for (const k of used) { const m = new Float32Array(n); let any = 0; for (let i = 0; i < n; i++) if (zone[i] && kind[i] === k) { m[i] = 1; any = 1; } if (any) got.push([k, box(m, w, h, 1), blur(m, w, h, wide)]); }
    for (const [k, a, b] of got) for (let i = 0; i < n; i++) { const s = inside ? mask[i] : 1 - mask[i]; if (s <= 0) continue; const f = za[i] ? a[i] / za[i] : zb[i] > 1e-4 ? b[i] / zb[i] : 0, g = zb[i] > 1e-4 ? b[i] / zb[i] : f; W[k][i] += s * (f + (g - f) * roll[i]); }
  }
  return settle(W, n);
}
/* the wall, sky or room behind everything, told apart from the table: one line across the picture. Above it the color stops looking like the table the object stands on, and the line prefers a real edge.
   Moves that part of the ground's weight over to BACK. */
function splitBack(P, W) {
  const { sw, sh, w, h, mask } = P, n = sw * sh, on = new Uint8Array(n), cast = new Uint8Array(n); if (!mask) return W;
  let t = sh, b = -1, foot = 0; for (let y = 0, i = 0; y < sh; y++) for (let x = 0; x < sw; x++, i++) { const j = Math.min(h - 1, (y + .5) * h / sh | 0) * w + Math.min(w - 1, (x + .5) * w / sw | 0); cast[i] = W[CAST][j] > .5 ? 1 : 0; if (mask[j] > .4) { on[i] = 1; t = Math.min(t, y); b = Math.max(b, y); if (y > sh - 4) foot++; } }
  if (b < 0) return W;
  let up; if (foot > 3 * .3 * sw) up = new Float32Array(n).fill(1); // cut off by the bottom of the picture, like a portrait: all of it is behind
  else {
    const seeds = []; for (let y = Math.min(sh - 6, Math.round(b - (b - t) * .04)); y < sh; y++) for (let x = 0; x < sw; x++) { const i = y * sw + x; if (!on[i]) seeds.push(i); }
    if (seeds.length < 60) return W;
    const F = palette(P.soft, seeds), C = P.soft, near = (s, i) => { let v = 9; for (const j of s) v = Math.min(v, Math.hypot(.8 * (C[0][i] - C[0][j]), 2 * (C[1][i] - C[1][j]), 2 * (C[2][i] - C[2][j]))); return v; };
    const few = seeds.filter((_, k) => k % Math.ceil(seeds.length / 160) === 0), un = new Float32Array(n); // above 0: not like the table
    for (let i = 0; i < n; i++) un[i] = on[i] ? 0 : cast[i] || i >= b * sw ? -1 : clamp(near(few, i) / .035 - 1.6, -1, 1);
    // cheapest line, column by column. S is the y where the table starts
    const cost = new Float64Array(sw * (sh + 1)), from = new Int16Array(sw * (sh + 1)), run = new Float64Array(sh + 1);
    for (let x = 0; x < sw; x++) {
      let below = 0; for (let y = 0; y < sh; y++) below += un[y * sw + x]; let above = 0;
      for (let y = 0; y <= sh; y++) { const i = y * sw + x, e = y && y < sh ? (on[i] ? .05 : smooth(.02, .12, P.edge[i])) : .3; run[y] = below - above - 14 * e; if (y < sh) { below -= un[i]; above += un[i]; } }
      if (!x) { for (let y = 0; y <= sh; y++) cost[y] = run[y]; continue; }
      const p = (x - 1) * (sh + 1), q = x * (sh + 1), step = 7; let best = 0; // the line may climb, at a price for every row
      for (let y = 0; y <= sh; y++) { if (y && cost[p + y] > cost[p + best] + step * (y - best)) from[q + y] = best; else { best = y; from[q + y] = y; } cost[q + y] = cost[p + best] + step * (y - best); }
      best = sh; for (let y = sh; y >= 0; y--) { if (cost[p + y] <= cost[p + best] + step * (best - y)) best = y; const v = cost[p + best] + step * (best - y); if (v < cost[q + y]) { cost[q + y] = v; from[q + y] = best; } cost[q + y] += run[y]; }
    }
    up = new Float32Array(n); let y = 0, all = 0; const last = (sw - 1) * (sh + 1); for (let k = 0; k <= sh; k++) if (cost[last + k] < cost[last + y]) y = k;
    for (let x = sw - 1; x >= 0; x--) { for (let k = 0; k < y; k++) { up[k * sw + x] = 1; all += on[k * sw + x] ? 0 : 1; } y = from[x * (sh + 1) + y]; }
    if (all < n * .01) return W; // one plain ground all the way up
  }
  const m = onEdge(P, up, 0, 0, w, h, sw, sh, sw / w), back = foot > 3 * .3 * sw ? null : m; for (let i = 0; i < w * h; i++) { const v = back ? back[i] : 1; W[BACK][i] = W[GROUND][i] * v; W[GROUND][i] *= 1 - v; }
  return W;
}
function settle(W, n) { for (let i = 0; i < n; i++) { let s = 0; for (const c of W) s += c[i]; if (s > 1e-4) for (const c of W) c[i] /= s; else W[GROUND][i] = 1; } return W; }
/* ---- Part 4: corrections. A click names a rough spot, and the shape of light around it comes along. ---- */
const OBJECT = 7; // a correction to the object itself, not to one of its sides
/* every small piece, split where the object's edge crosses it: size, color, middle, neighbors, and the surface it is on now */
function nodes(P) {
  const { sw, sh, w, h } = P, G = graph(P), N = G.count * 2, at = new Int32Array(sw * sh), T = { at, N, n: new Float64Array(N), x: new Float64Array(N), y: new Float64Array(N), c: Array.from({ length: N }, () => [0, 0, 0]), near: Array.from({ length: N }, () => new Map()), kind: new Uint8Array(N).fill(GROUND) };
  const sum = Array.from({ length: N }, () => new Float64Array(KINDS)); P.on = new Uint8Array(N); for (let k = 1; k < N; k += 2) P.on[k] = 1;
  for (let y = 0, i = 0; y < sh; y++) for (let x = 0; x < sw; x++, i++) {
    const j = Math.min(h - 1, (y + .5) * h / sh | 0) * w + Math.min(w - 1, (x + .5) * w / sw | 0), k = at[i] = G.shape[i] * 2 + (P.mask && P.mask[j] > .5 ? 1 : 0);
    T.n[k]++; T.x[k] += x; T.y[k] += y; for (let c = 0; c < 3; c++) T.c[k][c] += P.soft[c][i]; for (let c = 0; c < KINDS; c++) sum[k][c] += P.W[c][j];
  }
  const link = (p, q, e) => { for (const [a, b] of [[p, q], [q, p]]) { const o = T.near[a].get(b); if (o) { o[0]++; o[1] += e; } else T.near[a].set(b, [1, e]); } };
  for (let y = 0, i = 0; y < sh; y++) for (let x = 0; x < sw; x++, i++) { if (x < sw - 1 && at[i] !== at[i + 1]) link(at[i], at[i + 1], P.edge[i]); if (y < sh - 1 && at[i] !== at[i + sw]) link(at[i], at[i + sw], P.edge[i]); }
  for (let k = 0; k < N; k++) if (T.n[k]) { T.x[k] /= T.n[k]; T.y[k] /= T.n[k]; T.c[k] = T.c[k].map(v => v / T.n[k]); T.kind[k] = sum[k].indexOf(Math.max(...sum[k])); }
  T.base = T.kind.slice(); return P.nodes = T;
}
/* the shape around a spot: starts from the pieces under a small zone and spreads while the color holds, no edge gets in the way, and it isn't too far. It stays within the surface it started on. reach runs 0 to 1. */
function grab(P, x, y, reach, back) { // back: the surface a click would take pieces out of. There, what an earlier click added comes out by itself.
  const T = P.nodes, { sw, sh } = P, big = Math.max(sw, sh), X = clamp(x * sw | 0, 0, sw - 1), Y = clamp(y * sh | 0, 0, sh - 1), first = T.at[Y * sw + X], kind = T.kind[first], obj = P.on[first], r = Math.round(big * .014), hits = new Map();
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) { const a = X + i, b = Y + j; if (a >= 0 && b >= 0 && a < sw && b < sh) { const k = T.at[b * sw + a]; hits.set(k, (hits.get(k) || 0) + 1); } }
  const undo = back === kind || (back === OBJECT && obj), was = k => T.base[k] * 2 + (k & 1), ok = k => T.n[k] && T.kind[k] === kind && P.on[k] === obj && (!undo || was(k) === was(first)), seeds = [first]; for (const [k, m] of hits) if (k !== first && ok(k) && m > r * r * .5) seeds.push(k);
  const mean = [0, 0, 0]; let n = 0; for (const k of seeds) { const m = hits.get(k) || 1; n += m; for (let c = 0; c < 3; c++) mean[c] += m * T.c[k][c]; } for (let c = 0; c < 3; c++) mean[c] /= n;
  const far = (p, q) => Math.hypot(p[0] - q[0], 1.4 * (p[1] - q[1]), 1.4 * (p[2] - q[2])), cost = new Map(seeds.map(k => [k, 0])), done = new Set(), limit = .021 * 9 ** (reach + (obj ? .22 : -.02));
  for (;;) {
    let b = -1, bv = limit; for (const [k, v] of cost) if (!done.has(k) && v < bv) { bv = v; b = k; } if (b < 0) break; done.add(b);
    for (const [q, [m, e]] of T.near[b]) { if (!ok(q) || done.has(q) || m < 2) continue; const wall = .75 + 1.1 * smooth(.03, .12, e / m), v = Math.max(bv, (.55 * far(T.c[q], mean) + .45 * far(T.c[q], T.c[b])) * wall + .16 * Math.hypot(T.x[q] - X, T.y[q] - Y) / big * (T.n[q] > 60 ? 1 : .6)); if (v < (cost.get(q) ?? 9)) cost.set(q, v); }
  }
  // crumbs come along: bits of the same surface that would be left on their own once the shape is gone
  const seen = new Set(done); for (const d of [...done]) for (const s of T.near[d].keys()) if (ok(s) && !seen.has(s)) {
    const bit = [s]; let size = 0; seen.add(s); for (let i = 0; i < bit.length; i++) { size += T.n[bit[i]]; for (const q of T.near[bit[i]].keys()) if (ok(q) && !seen.has(q)) { seen.add(q); bit.push(q); } }
    if (size < sw * sh * .003) for (const k of bit) done.add(k);
  }
  return { list: [...done], kind, obj };
}
/* carry out one correction. e: {k, p: [[x, y], ...], g}. A first click on something already in the section takes it out. Returns the pieces it touches. */
function apply(P, e, pretend) {
  const T = P.nodes, got = new Map(), { sw, sh } = P; let out = null;
  const means = Array.from({ length: KINDS }, (_, c) => { const s = [0, 0, 0]; let n = 0; for (let k = 0; k < T.N; k++) if (T.base[k] === c) { n += T.n[k]; for (let q = 0; q < 3; q++) s[q] += T.n[k] * T.c[k][q]; } return n ? s.map(v => v / n) : null; });
  const best = (k, from) => { let b = from[0], v = 9; for (const c of from) if (means[c]) { const m = means[c], d = Math.hypot(...T.c[k].map((x, i) => (x - m[i]) * (i ? 1.4 : 1))); if (d < v) { v = d; b = c; } } return b; };
  if (e.l || e.x !== undefined) { // corrections saved by the first version of this page
    const size = clamp(e.d | 0, 0, 2), tot = new Float64Array(T.N), hit = new Float64Array(T.N), m = e.l && inside(e.l.map(([x, y]) => [x * sw, y * sh]), sw, sh), id = !e.l && cutAt(P.pat.lab, P.pat.K, P.merge, SIZES[size]).shape, c = !e.l && id[clamp(e.y * sh | 0, 0, sh - 1) * sw + clamp(e.x * sw | 0, 0, sw - 1)], side = !e.l && P.on[T.at[clamp(e.y * sh | 0, 0, sh - 1) * sw + clamp(e.x * sw | 0, 0, sw - 1)]];
    for (let i = 0; i < T.at.length; i++) { tot[T.at[i]]++; if (m ? m[i] : id[i] === c) hit[T.at[i]]++; }
    for (let k = 0; k < T.N; k++) if (tot[k] && hit[k] > .5 * tot[k] && (e.k === KEEP || (e.l ? P.on[k] === (e.k < 3 ? 1 : 0) : P.on[k] === side))) got.set(k, e.k);
  } else for (const [x, y] of e.p) {
    const g = grab(P, x, y, e.g ?? .5, e.k), mine = e.k === OBJECT ? g.obj === 1 : g.kind === e.k; if (out === null) out = mine; if (mine !== out) continue;
    for (const k of g.list) got.set(k, e.k === OBJECT ? (out ? best(k, [GROUND, CAST, BACK]) : best(k, [MAIN, SIDE, AWAY])) : !out ? e.k : T.base[k] !== e.k ? T.base[k] : best(k, (P.on[k] ? [MAIN, SIDE, AWAY] : [CAST, GROUND, BACK]).filter(c => c !== e.k)));
  }
  if (!pretend) for (const [k, c] of got) { T.kind[k] = c; if (e.k === OBJECT) P.on[k] = out ? 0 : 1; else if (c < 3) P.on[k] = 1; }
  return { got, out: !!out };
}
function correct(P, edits) {
  const T = P.nodes; T.kind.set(T.base); for (let k = 0; k < T.N; k++) P.on[k] = k & 1; for (const e of edits) apply(P, e);
  let any = false; for (let k = 0; k < T.N; k++) if (T.kind[k] !== T.base[k]) any = true; if (!any) return P.W;
  const { w, h } = P, n = w * h, { ids } = pieces(P, 2), out = P.W.map(c => c.slice()), sum = new Float32Array(n), add = [];
  // a sliver of the old surface that sits in a neighboring piece goes along with the change, so no crumbs are left behind
  const swap = Array.from({ length: T.N }, (_, k) => { let o = null; if (T.n[k] && T.kind[k] === T.base[k]) for (const q of T.near[k].keys()) if ((q & 1) === (k & 1) && T.kind[q] !== T.base[q] && T.base[q] !== T.base[k]) (o || (o = {}))[T.base[q]] = T.kind[q]; return o; });
  const to = new Int8Array(n).fill(-1), some = new Uint8Array(KINDS);
  for (let i = 0; i < n; i++) {
    const k = ids[i] * 2 + (P.mask && P.mask[i] > .5 ? 1 : 0); if (!T.n[k]) continue; let c = -1;
    if (T.kind[k] !== T.base[k]) c = T.kind[k]; else if (swap[k]) { let b = 0; for (let q = 1; q < KINDS; q++) if (P.W[q][i] > P.W[b][i]) b = q; if (b !== T.base[k] && swap[k][b] !== undefined) c = swap[k][b]; }
    if (c >= 0) { to[i] = c; some[c] = 1; }
  }
  for (let c = 0; c < KINDS; c++) if (some[c]) { const m = new Float32Array(n); for (let i = 0; i < n; i++) if (to[i] === c) m[i] = 1; const s = box(m, w, h, 1); for (let i = 0; i < n; i++) sum[i] += s[i]; add.push([c, s]); }
  for (let i = 0; i < n; i++) if (sum[i]) { const s = Math.min(1, sum[i]); for (const c of out) c[i] *= 1 - s; }
  for (const [k, s] of add) for (let i = 0; i < n; i++) out[k][i] += s[i];
  return settle(out, n);
}
/* what a click would take, as a small picture: 1 = goes in, 2 = comes out */
function peek(P, e) { const { got, out } = apply(P, e, true), m = new Uint8Array(P.sw * P.sh); for (let i = 0; i < m.length; i++) if (got.has(P.nodes.at[i])) m[i] = out ? 2 : 1; return m; }
/* a picture as flat pieces of color, the way a painter blocks in: each piece keeps to one surface and takes its average color */
function flatten(P, px) {
  const { w, h, nodes: T } = P, n = w * h, { ids, count } = pieces(P, 1), fine = pieces(P, 2).ids, sum = new Float64Array(count * KINDS * 4), at = new Int32Array(n), out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) { const o = at[i] = (ids[i] * KINDS + T.kind[fine[i] * 2 + (P.mask && P.mask[i] > .5 ? 1 : 0)]) * 4; for (let c = 0; c < 3; c++) sum[o + c] += LIN[px[i * 4 + c]]; sum[o + 3]++; }
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) out[i * 4 + c] = 0; out[i * 4 + 3] = 255; }
  const tone = new Uint8ClampedArray(sum.length); for (let o = 0; o < sum.length; o += 4) if (sum[o + 3]) for (let c = 0; c < 3; c++) { const v = sum[o + c] / sum[o + 3]; tone[o + c] = 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055) + .5; }
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const a = at[i], r = x < w - 1 ? at[i + 1] : a, d = y < h - 1 ? at[i + w] : a; for (let c = 0; c < 3; c++) out[i * 4 + c] = a === r && a === d ? tone[a + c] : (2 * tone[a + c] + tone[r + c] + tone[d + c]) / 4; }
  return out;
}
/* the color of each surface: the average of the pixels that belong to it, without its sparkles and cracks */
function colors(P, W) {
  const { px, w, h } = P, n = w * h;
  return W.map(c => {
    const L = []; for (let i = 0; i < n; i += 3) if (c[i] > .85) L.push(i); if (L.length < 30) return null;
    const v = i => .2126 * LIN[px[i * 4]] + .7152 * LIN[px[i * 4 + 1]] + .0722 * LIN[px[i * 4 + 2]]; L.sort((a, b) => v(a) - v(b));
    const s = [0, 0, 0], a = L.length * .15 | 0, z = L.length * .85 | 0; for (let j = a; j < z; j++) for (let q = 0; q < 3; q++) s[q] += LIN[px[L[j] * 4 + q]]; return s.map(q => q / (z - a));
  });
}
const pack = (W, o, c, n) => { const b = new Uint8Array(n * c); for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) b[i * c + k] = W[k + o][i] * 255 + .5; return b; }; // main, half, away, then shadow, ground, left alone, back

/* j: {things, made, ready, edits}. things: what was tapped or looped, [{s, w, h, l}]: s is the recognized map, l a loop, either may be missing. With none the object is guessed. made: use ready, shapes made ahead of time and sent once, three pictures side by side (left/top/right, shadow/ground/keep, object). */
function build(P, j) {
  const { w, h } = P, n = w * h, key = j.made ? "made" : JSON.stringify(j.things || null);
  if (j.ready) P.ready = j.ready;
  if (P.key !== key) {
    P.key = key; P.mask = null; P.read = null; P.W = Array.from({ length: KINDS }, () => new Float32Array(n));
    if (j.made) { P.mask = new Float32Array(n); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) for (let q = 0; q < 3; q++) { const o = (y * w * 3 + x + q * w) * 4; if (q === 2) P.mask[i] = P.ready[o] / 255; else for (let c = 0; c < 3; c++) P.W[q * 3 + c][i] = P.ready[o + c] / 255; } settle(P.W, n); }
    else { P.mask = j.things ? pickedObjects(P, j.things) : findObject(P); P.read = null; if (P.mask) P.read = readLight(P, P.mask); if (P.read) P.W = feather(P, P.read.kind, P.mask); else P.mask = null; }
    if (!P.mask) P.W[KEEP].fill(1); else splitBack(P, P.W);
    nodes(P);
  }
  const W = correct(P, j.edits || []);
  return { W, colors: colors(P, W), above: !!P.read?.above };
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  let P = null;
  onmessage = ({ data: m }) => {
    try {
      if (m.type === "photo") { P = open(m.px, m.w, m.h); P.photo = m.photo; }
      else if (m.type === "build") { const r = build(P, m), n = P.w * P.h, a = pack(r.W, 0, 3, n), b = pack(r.W, 3, 4, n);  postMessage({ type: "built", photo: P.photo, job: m.job, w: P.w, h: P.h, a, b, colors: r.colors, above: r.above, found: !!P.mask }, [a.buffer, b.buffer]); }
      else if (m.type === "flat") { const f = flatten(P, m.px); postMessage({ type: "flat", photo: P.photo, w: P.w, h: P.h, px: f }, [f.buffer]); }
      else if (m.type === "peek") { const s = P && P.nodes ? peek(P, m.e) : null; postMessage({ type: "peek", photo: P && P.photo, turn: m.turn, w: P && P.sw, h: P && P.sh, m: s }, s ? [s.buffer] : []); }
    } catch (e) { postMessage({ type: "error", photo: P && P.photo, job: m.job, message: String(e && e.message || e) }); }
  };
} else if (typeof module !== "undefined") module.exports = { seenEdge, unpack, findObject, guessObject, graph, findEdge, open, pieces, build, peek, flatten, readLight, inside };
