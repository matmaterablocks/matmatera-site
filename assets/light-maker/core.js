/* Paint reference: the image engine. Runs in a Web Worker (and in Node for tests).
   photo -> open the shadows -> find shapes and merge them -> lose edges -> color, values or line drawing.
   All color work is in OKLab, where L is value (0 black, 1 white) and a, b are the color. */
"use strict";
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
const GAM = new Uint8ClampedArray(4097).map((_, i) => { const c = i / 4096; return 255 * (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055) + .5; });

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
function toRgb(L, A, B, n) {
  const out = new Uint8ClampedArray(n * 4), g = x => GAM[clamp(x, 0, 1) * 4096 | 0];
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const l = (L[i] + .3963377774 * A[i] + .2158037573 * B[i]) ** 3;
    const m = (L[i] - .1055613458 * A[i] - .0638541728 * B[i]) ** 3;
    const s = (L[i] - .0894841775 * A[i] - 1.291485548 * B[i]) ** 3;
    out[j] = g(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s);
    out[j + 1] = g(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s);
    out[j + 2] = g(-.0041960863 * l - .7034186147 * m + 1.707614701 * s);
    out[j + 3] = 255;
  }
  return out;
}

/* Box average with clamped borders, any radius, constant cost. */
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
/* Guided filter: smooths texture and keeps real edges. guide = value, so color follows value. */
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

/* Kuwahara filter: each pixel takes the calmest of the four areas around it. It squares up the thin
   in-between bands a lens leaves along edges, so an edge is one contour and not two. */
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

/* 1. Open the shadows: lift the broad darks, keep the small differences inside them, bring up their color. */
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

/* How much each spot matters, 0 to 1, from the marks. x, y and r are fractions (r of the long side). */
function focusMap(points, w, h) {
  const F = new Float32Array(w * h), m = Math.max(w, h);
  for (const p of points) for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const d = Math.hypot(x + .5 - p.x * w, y + .5 - p.y * h) / (p.r * m);
    if (d < 1.7) F[i] = Math.max(F[i], 1 - smooth(.65, 1.7, d));
  }
  return F;
}

/* Edge strength at each spot, led by value. */
function edgeMap([L, A, B], w, h, k) {
  const E = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const l = y * w + Math.max(0, x - k), r = y * w + Math.min(w - 1, x + k), u = Math.max(0, y - k) * w + x, d = Math.min(h - 1, y + k) * w + x;
    const f = c => (c[r] - c[l]) ** 2 + (c[d] - c[u]) ** 2;
    E[i] = Math.sqrt(f(L) + .6 * (f(A) + f(B)));
  }
  return E;
}

/* 2a. Cut the picture into thousands of small patches that respect edges (SLIC). */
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

/* 2b. Merge neighbors, cheapest first, and remember the order. Shapes with close values join early;
   shapes in a marked area cost more to join, so they last. */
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
function cut(lab, K, { order, m }, keep) {
  const up = new Int32Array(K).map((_, i) => i), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const steps = clamp(K - keep, 0, m);
  for (let i = 0; i < steps; i++) up[find(order[2 * i + 1])] = find(order[2 * i]);
  const ids = new Int32Array(K).fill(-1), out = new Int32Array(lab.length); let c = 0;
  for (let i = 0; i < lab.length; i++) { const r = find(lab[i]); if (ids[r] < 0) ids[r] = c++; out[i] = ids[r]; }
  return { shape: out, count: c };
}

/* Redraw the small shape map at full size with rounded, unhurried contours: each pixel takes the shape
   that holds most of the ground around it. */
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

/* Soften along rows and columns, but let nothing leak across an edge that should hold.
   wx, wy: how freely each pixel mixes with the one to its left / above (0 to 1). */
function soften(chs, wx, wy, w, h, sigma) {
  for (let it = 0; it < 3; it++) {
    const a = Math.exp(-Math.SQRT2 / (sigma * Math.sqrt(3) * 2 ** (2 - it) / Math.sqrt(63)));
    for (const c of chs) {
      for (let y = 0; y < h; y++) {
        const o = y * w;
        for (let i = o + 1; i < o + w; i++) c[i] += a * wx[i] * (c[i - 1] - c[i]);
        for (let i = o + w - 2; i >= o; i--) c[i] += a * wx[i + 1] * (c[i + 1] - c[i]);
      }
      for (let i = w; i < w * h; i++) c[i] += a * wy[i] * (c[i - w] - c[i]);
      for (let i = w * (h - 1) - 1; i >= 0; i--) c[i] += a * wy[i + w] * (c[i + w] - c[i]);
    }
  }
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

/* Small working copy used only to find shapes, so a preview and a saved picture get the same ones. */
const SMALL = 560;
function prepare(px, w, h) {
  const k = Math.min(1, SMALL / Math.max(w, h)), sw = Math.max(1, Math.round(w * k)), sh = Math.max(1, Math.round(h * k));
  const lab = toLab(k < 1 ? shrink(px, w, h, sw, sh) : px, sw * sh);
  let black = 0, white = 0;
  for (let i = 0; i < w * h * 4; i += 4) { if (Math.max(px[i], px[i + 1], px[i + 2]) < 9) black++; if (Math.min(px[i], px[i + 1], px[i + 2]) > 251) white++; }
  return { sw, sh, lab, key: "", black: black / (w * h), white: white / (w * h) };
}
function findShapes(P, open, points, keep) {
  const { sw, sh } = P;
  if (P.openKey !== open) {
    const o = openShadows(P.lab, sw, sh, open);
    P.soft = guided(o[0], o, sw, sh, 2, .0008);
    P.edge = box(edgeMap(P.soft, sw, sh, 2), sw, sh, 1);
    P.soft = calm(calm(P.soft, sw, sh, 2), sw, sh, 1);
    P.pat = patches(P.soft, sw, sh, 6);
    P.openKey = open; P.key = "";
  }
  const key = JSON.stringify(points);
  if (P.key !== key) { P.merge = mergeOrder(P.soft, P.edge, focusMap(points, sw, sh), P.pat.lab, P.pat.K, sw, sh); P.key = key; }
  return cut(P.pat.lab, P.pat.K, P.merge, keep);
}
const shapesFor = s => Math.round(Math.exp(Math.log(2600) + (Math.log(14) - Math.log(2600)) * s ** .8));

/* 4. Felt size: marked areas swell and everything else gives way, like a rubber sheet held at the frame.
   The push is the slope of a smooth hill (a Poisson solve), so nothing folds, tears or leaves the picture.
   Returns the push on a coarse grid, in fractions of the picture: ux on vertical cell walls, uy on horizontal ones. */
const SWELL = .8;
function feltMap(points, w, h, amt) {
  if (!amt || !points.length) return null;
  const m = Math.max(w, h), gw = Math.max(8, Math.round(96 * w / m)), gh = Math.max(8, Math.round(96 * h / m)), n = gw * gh;
  const F = focusMap(points, gw, gh), f = new Float64Array(n), phi = new Float64Array(n); let mean = 0;
  for (let i = 0; i < n; i++) mean += F[i] / n;
  for (let i = 0; i < n; i++) f[i] = SWELL * amt * (F[i] - mean);
  for (let it = 0; it < 260; it++) for (let y = 0, i = 0; y < gh; y++) for (let x = 0; x < gw; x++, i++) {
    let s = 0, c = 0;
    if (x) { s += phi[i - 1]; c++; } if (x < gw - 1) { s += phi[i + 1]; c++; } if (y) { s += phi[i - gw]; c++; } if (y < gh - 1) { s += phi[i + gw]; c++; }
    phi[i] += 1.9 * ((s - f[i]) / c - phi[i]);
  }
  const ux = new Float32Array((gw + 1) * gh), uy = new Float32Array(gw * (gh + 1));
  for (let y = 0; y < gh; y++) for (let x = 1; x < gw; x++) ux[y * (gw + 1) + x] = (phi[y * gw + x] - phi[y * gw + x - 1]) / gw;
  for (let y = 1; y < gh; y++) for (let x = 0; x < gw; x++) uy[y * gw + x] = (phi[y * gw + x] - phi[(y - 1) * gw + x]) / gh;
  return { gw, gh, ux, uy };
}
function grid(g, W, H, x, y) {
  x = clamp(x, 0, W - 1); y = clamp(y, 0, H - 1);
  const a = Math.min(W - 2, x | 0), b = Math.min(H - 2, y | 0), s = x - a, t = y - b, i = b * W + a;
  return (g[i] * (1 - s) + g[i + 1] * s) * (1 - t) + (g[i + W] * (1 - s) + g[i + W + 1] * s) * t;
}
/* photo position -> where it lands, and back again (positions are fractions) */
function toFelt(M, x, y) { return M ? [x + grid(M.ux, M.gw + 1, M.gh, x * M.gw, y * M.gh - .5), y + grid(M.uy, M.gw, M.gh + 1, x * M.gw - .5, y * M.gh)] : [x, y]; }
function fromFelt(M, x, y) {
  if (!M) return [x, y];
  let a = x, b = y;
  for (let k = 0; k < 14; k++) { const [p, q] = toFelt(M, a, b); a = clamp(a + x - p, 0, 1); b = clamp(b + y - q, 0, 1); }
  return [a, b];
}
function reshape(px, w, h, M) {
  if (!M) return px;
  const gw = M.gw * 2 + 1, gh = M.gh * 2 + 1, X = new Float32Array(gw * gh), Y = new Float32Array(gw * gh), out = new Uint8ClampedArray(px.length);
  for (let y = 0, i = 0; y < gh; y++) for (let x = 0; x < gw; x++, i++) [X[i], Y[i]] = fromFelt(M, x / (gw - 1), y / (gh - 1));
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
    const u = (x + .5) / w * (gw - 1), v = (y + .5) / h * (gh - 1), a = clamp(grid(X, gw, gh, u, v) * w - .5, 0, w - 1), b = clamp(grid(Y, gw, gh, u, v) * h - .5, 0, h - 1);
    const x0 = a | 0, y0 = b | 0, s = a - x0, t = b - y0, i = (y0 * w + x0) * 4, j = x0 < w - 1 ? 4 : 0, k = y0 < h - 1 ? w * 4 : 0;
    for (let c = 0; c < 3; c++) out[o + c] = (px[i + c] * (1 - s) + px[i + j + c] * s) * (1 - t) + (px[i + k + c] * (1 - s) + px[i + j + k + c] * s) * t + .5;
    out[o + 3] = 255;
  }
  return out;
}

/* o: {open, simple, lose, felt} from 0 to 1, points: [{x, y, r}], view: "color" | "values" | "lines" */
function render(px, w, h, P, o, keepCache) {
  const M = feltMap(o.points, w, h, o.felt || 0), key = JSON.stringify([o.open, o.simple, o.lose, o.points, o.view]);
  let D = P.done; // moving only Felt size reuses the finished picture
  if (!keepCache || !D || D.key !== key) { D = { key, ...paint(px, w, h, P, o, keepCache) }; if (keepCache) P.done = D; }
  return { px: M ? reshape(D.px, w, h, M) : D.px.slice(), count: D.count, map: M };
}
function paint(px, w, h, P, o, keepCache) {
  const n = w * h, big = Math.max(w, h), F = focusMap(o.points, w, h);
  const { shape, count } = findShapes(P, o.open, o.points, shapesFor(o.simple));
  const ids = redraw(shape, P.sw, P.sh, w, h, 3.6);
  let C = P.cache; // the preview keeps these between slider moves; a save works them out fresh
  if (!C || C.px !== px || C.open !== o.open) {
    const O = openShadows(toLab(px, n), w, h, o.open);
    C = { px, open: o.open, O, S: guided(O[0], O, w, h, Math.max(1, Math.round(big * .005)), .0015) };
    if (keepCache) P.cache = C;
  }
  const O = C.O, S = o.simple ? C.S : O;

  // one color per shape
  const sum = new Float64Array(count * 4), flat = [0, 1, 2].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) { const k = ids[i] * 4; sum[k] += S[0][i]; sum[k + 1] += S[1][i]; sum[k + 2] += S[2][i]; sum[k + 3]++; }
  for (let i = 0; i < n; i++) { const k = ids[i] * 4; for (let c = 0; c < 3; c++) flat[c][i] = sum[k + c] / sum[k + 3]; }

  // how lost each spot's edge is: close values go first, marked areas hold
  const lost = new Float32Array(n), T = .035 + o.lose * .2, kx = P.sw / w, ky = P.sh / h;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const e = P.edge[Math.min(P.sh - 1, y * ky | 0) * P.sw + Math.min(P.sw - 1, x * kx | 0)];
    lost[i] = 1 - smooth(T * .45, T * 1.25, e * (1 + (o.view === "lines" ? .4 : 1.6) * F[i]));
  }
  // an edge is only as strong as the difference between the two shapes it divides
  const mix = (i, j) => {
    if (ids[i] === ids[j]) return 1;
    const d = Math.sqrt((flat[0][i] - flat[0][j]) ** 2 + .6 * ((flat[1][i] - flat[1][j]) ** 2 + (flat[2][i] - flat[2][j]) ** 2));
    return Math.max(Math.min(lost[i], lost[j]), 1 - smooth(T * .45, T * 1.25, d * (1 + F[i])));
  };
  const wx = new Float32Array(n), wy = new Float32Array(n), dx = new Float32Array(n), dy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const free = o.lose * (1 - F[i]);
    if (i % w) { const c = mix(i, i - 1); wx[i] = c; dx[i] = c * free; }
    if (i >= w) { const c = mix(i, i - w); wy[i] = c; dy[i] = c * free; }
  }

  if (o.view === "lines") {
    const ink = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = Math.max(i % w && ids[i] !== ids[i - 1] ? 1 - wx[i] : 0, i >= w && ids[i] !== ids[i - w] ? 1 - wy[i] : 0);
      ink[i] = v * v * (.6 + .4 * F[i]);
    }
    const r = Math.max(1, Math.round(big / 1100)), t = box(box(ink, w, h, r), w, h, r), out = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) { const d = Math.min(1, t[i] * (2 * r + 1) * 1.25); out[i * 4] = 247 - 214 * d; out[i * 4 + 1] = 246 - 200 * d; out[i * 4 + 2] = 242 - 184 * d; out[i * 4 + 3] = 255; }
    return { px: out, count };
  }

  if (o.simple) soften(flat, wx, wy, w, h, big * (.007 + .012 * o.lose));
  const D = S.map(c => c === O[0] || !o.lose ? c : c.slice());
  if (o.lose) soften(D, dx, dy, w, h, big * .01 * o.lose);
  const away = (1 - o.simple) ** 2.2, near = 1 - .5 * o.simple;
  for (let i = 0; i < n; i++) { const d = away + (near - away) * F[i]; for (let c = 0; c < 3; c++) flat[c][i] += d * (D[c][i] - flat[c][i]); }
  // take the stair-steps off the hard contours
  const src = flat.map(c => c.slice());
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, s = ids[i];
    if (ids[i - 1] !== s || ids[i + 1] !== s || ids[i - w] !== s || ids[i + w] !== s)
      for (let c = 0; c < 3; c++) { const q = src[c]; flat[c][i] = q[i] * .28 + (q[i - 1] + q[i + 1] + q[i - w] + q[i + w]) * .13 + (q[i - w - 1] + q[i - w + 1] + q[i + w - 1] + q[i + w + 1]) * .05; }
  }
  if (o.view === "values") { flat[1].fill(0); flat[2].fill(0); }
  return { px: toRgb(...flat, n), count };
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  let cur = null;
  onmessage = ({ data: m }) => {
    try {
      if (m.type === "load") { cur = { px: m.px, w: m.w, h: m.h, P: prepare(m.px, m.w, m.h) }; postMessage({ type: "loaded", photo: m.photo, black: cur.P.black, white: cur.P.white }); return; }
      const big = m.type === "save", src = big ? { px: m.px, w: m.w, h: m.h, P: cur.P } : cur, r = render(src.px, src.w, src.h, src.P, m.o, !big);
      postMessage({ type: m.type, photo: m.photo, px: r.px, w: src.w, h: src.h, count: r.count, map: r.map }, [r.px.buffer]);
    } catch (e) { postMessage({ type: "error", during: m.type, photo: m.photo, message: String(e && e.message || e) }); }
  };
} else if (typeof module !== "undefined") module.exports = { prepare, render, feltMap, toFelt, fromFelt, clamp, smooth, toLab, toRgb, guided, box };
