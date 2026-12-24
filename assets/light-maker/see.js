/* Paint reference: finding objects. Runs in its own Web Worker.
   A small recognition model studies the photo once, then answers "what object is here?" for a tap or a loop. */
"use strict";
if (typeof importScripts === "function") { importScripts("cut.js" + location.search, "see/ort.wasm.min.js"); ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = location.href.replace(/[^/]*$/, "see/"); }
{
const { inside, depth } = globalThis.cutTools, CELL = 256;
let looker = null, picker = null, V = null; // V: what the model saw in this photo
const SIZE = 20446637; // both model files, in bytes
async function load(get) { // get(name) gives a model file's bytes
  const o = { executionProviders: ["wasm"] }; if (picker && looker) return;
  const [a, b] = await Promise.all([get("pick.bin"), get("look.bin")]); picker = await ort.InferenceSession.create(a, o); looker = await ort.InferenceSession.create(b, o);
}
function getter(tell) { // download with progress
  let have = 0, said = -1;
  return async name => { const r = await fetch("see/" + name); if (!r.ok) throw Error(name + " " + r.status); const parts = [], rd = r.body.getReader(); let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; have += value.length; const p = Math.min(99, Math.floor(have / SIZE * 100)); if (p >= said + 3) tell(said = p); } const all = new Uint8Array(n); n = 0; for (const p of parts) { all.set(p, n); n += p.length; } return all; };
}
/* px: the photo with its long side at 1024 */
async function study(px, w, h) {
  const x = new Float32Array(3 * 1024 * 1024), mean = [.485, .456, .406], dev = [.229, .224, .225];
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) for (let c = 0; c < 3; c++) x[c * 1048576 + y * 1024 + i] = (px[(y * w + i) * 4 + c] / 255 - mean[c]) / dev[c];
  const r = await looker.run({ pixel_values: new ort.Tensor("float32", x, [1, 3, 1024, 1024]) });
  V = { e: r.image_embeddings, p: r.image_positional_embeddings, w, h, vw: Math.max(1, Math.round(w / 4)), vh: Math.max(1, Math.round(h / 4)) };
}
/* sets of [x, y, isIt] in 1024 space -> three guesses each, small to large parts */
async function ask(sets) {
  const n = Math.max(...sets.map(s => s.length)), X = new Float32Array(sets.length * n * 2), Y = new BigInt64Array(sets.length * n).fill(-1n);
  sets.forEach((s, i) => s.forEach(([x, y, v], j) => { X[(i * n + j) * 2] = x; X[(i * n + j) * 2 + 1] = y; Y[i * n + j] = v ? 1n : 0n; }));
  const r = await picker.run({ input_points: new ort.Tensor("float32", X, [1, sets.length, n, 2]), input_labels: new ort.Tensor("int64", Y, [1, sets.length, n]), image_embeddings: V.e, image_positional_embeddings: V.p }), out = [];
  for (let g = 0; g < sets.length * 3; g++) {
    const m = new Float32Array(V.vw * V.vh); let a = 0;
    for (let y = 0; y < V.vh; y++) for (let x = 0; x < V.vw; x++) { const v = r.pred_masks.data[g * CELL * CELL + y * CELL + x]; m[y * V.vw + x] = v; if (v > 0) a++; }
    out.push({ m, conf: r.iou_scores.data[g], area: a / m.length });
  }
  return out;
}
function spread(m, over, count = 4) { // a few points well inside an area
  const d = depth(Uint8Array.from(m, v => v > over ? 1 : 0), V.vw, V.vh), P = []; for (let i = 0; i < d.length; i++) if (d[i] > 1e8) d[i] = 0;
  let top = 0; for (const v of d) top = Math.max(top, v);
  while (P.length < count && top) { let b = 0; for (let i = 0; i < d.length; i++) if (d[i] > d[b]) b = i; if (d[b] < top * .35) break; const x = b % V.vw, y = b / V.vw | 0, r = Math.max(3, top * 1.3); P.push([x * 4 + 2, y * 4 + 2, 1]); for (let j = Math.max(0, y - r | 0); j < Math.min(V.vh, y + r + 1); j++) for (let i = Math.max(0, x - r | 0); i < Math.min(V.vw, x + r + 1); i++) if ((i - x) ** 2 + (j - y) ** 2 < r * r) d[j * V.vw + i] = 0; }
  return P;
}
const same = (a, b) => { let n = 0, u = 0; for (let i = 0; i < a.length; i++) { const p = a[i] > 0, q = b[i] > 0; n += p && q; u += p || q; } return n / (u || 1); };
async function atTap(x, y, small) {
  const p = [x, y, 1], g = (await ask([[p]])).sort((a, b) => b.area - a.area), sure = g.filter(c => c.conf >= .87 && c.area < .6);
  if (small) return sure[sure.length - 1] || g[2];
  let best = sure[0] || g[0]; const speck = best.area < .005, wide = sure.length ? g.find(c => c.conf >= .6 && c.conf < .87 && c.area > best.area * 1.15 && c.area < .6) : best;
  if (wide) { // unsure about something bigger: look again, with more of it pointed out
    const ok = (await ask([[p, ...spread(wide.m, 1)]])).filter(c => c.conf >= (speck ? .78 : .9) && c.area >= wide.area * .75 && c.area < wide.area * 1.6).sort((a, b) => b.conf - a.conf); if (ok[0]) best = ok[0]; else if (speck) best = wide;
  }
  const again = (await ask([[p, ...spread(best.m, 0)]])).map(c => ({ ...c, s: same(c.m, best.m) })).sort((a, b) => b.s + b.conf / 2 - a.s - a.conf / 2)[0];
  return again.s > .8 && again.conf >= best.conf - .02 ? again : best;
}
async function inLoop(loop) {
  const L = inside(loop.map(([x, y]) => [x / 4, y / 4]), V.vw, V.vh), d = depth(L, V.vw, V.vh); let c = 0; for (let i = 0; i < d.length; i++) if (d[i] < 1e8 && (d[c] > 1e8 || d[i] > d[c])) c = i;
  const cx = c % V.vw * 4 + 2, cy = (c / V.vw | 0) * 4 + 2, mid = [cx, cy, 1], P = spread(L, 0, 5), N = [];
  for (let k = 0; k < 8; k++) { let b = null, bv = 9; for (const [x, y] of loop) { const t = Math.abs(Math.atan2(Math.sin(Math.atan2(y - cy, x - cx) - k * Math.PI / 4), Math.cos(Math.atan2(y - cy, x - cx) - k * Math.PI / 4))); if (t < bv) { bv = t; b = [x, y]; } } if (b && bv < .4 && b[0] > 8 && b[1] > 8 && b[0] < V.w - 8 && b[1] < V.h - 8) N.push([b[0] + Math.sign(b[0] - cx) * 4, b[1] + Math.sign(b[1] - cy) * 4, 0]); }
  let best = null; for (const g of await ask([[mid], P, [mid, ...N], [...P, ...N]])) { const s = same(g.m, L) + .35 * g.conf; if (!best || s > best.s) best = { ...g, s }; }
  return best;
}
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  let line = Promise.resolve(), photo = 0;
  onmessage = ({ data: m }) => { line = line.then(async () => {
    try {
      if (m.type === "photo") { photo = m.photo; V = null; if (!looker) postMessage({ type: "stage", photo, stage: "load" }); await load(getter(done => postMessage({ type: "stage", photo, stage: "load", done }))); postMessage({ type: "stage", photo, stage: "study" }); await study(m.px, m.w, m.h); postMessage({ type: "stage", photo, stage: "ready" }); }
      else if (m.photo === photo) { if (!V) throw Error("not ready"); const k = Math.max(V.w, V.h), to = ([x, y]) => [x * k, y * k], g = m.loop ? await inLoop(m.loop.map(to)) : await atTap(...to(m.tap), m.small); postMessage({ type: "seen", photo, id: m.id, seen: { m: g.m, w: V.vw, h: V.vh, conf: g.conf } }); }
    } catch (e) { postMessage({ type: "error", photo: m.photo, id: m.id, during: m.type, message: String(e && e.message || e) }); }
  }); };
} else if (typeof module !== "undefined") module.exports = { load, study, atTap, inLoop, view: () => V };
}
