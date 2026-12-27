// The end of a shopping trip, in 3D: what was bought flies from the cart into the car, the hatch slams, and off it goes, home
// through a country of giant food. Drawn straight with WebGL, no library, so it also works with no signal.
// ride(canvas, { color, pale, cloth, night, name, pics, driver, still, lift }, tell) starts it: pics are square canvases, one a grocery; tell(what, n) is
// called when something lands, the hatch shuts, it honks and it sets off, for the sounds. It returns { stop, honk }.

/* ---- a little maths: 4 x 4 matrices, column by column ---- */
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const move = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const size = (x, y = x, z = x) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
const turnX = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
const turnY = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
const turnZ = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
const all = (...m) => m.reduce(mul);
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function look(eye, at) { const z = unit(eye.map((e, i) => e - at[i])), x = unit(cross([0, 1, 0], z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]); }
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const spring = x => x >= 1 ? 1 : 1 - Math.exp(-6 * x) * Math.cos(11 * x);

/* ---- shapes: lists of triangles, nine numbers a corner (place, normal, colour) ---- */
// A box with soft, round edges.
function round(w, h, d, r, n = 4) {
  const half = [w / 2, h / 2, d / 2]; r = Math.min(r, ...half); const out = [];
  const steps = a => { const s = []; for (let i = 0; i <= n; i++) s.push(-a + r - r * Math.tan((1 - i / n) * Math.PI / 4)); return [...s, ...s.map(x => -x).reverse()]; };
  for (let f = 0; f < 3; f++) for (const side of [-1, 1]) {
    const u = (f + 1) % 3, v = (f + 2) % 3, us = steps(half[u]), vs = steps(half[v]);
    const at = (i, j) => { const p = []; p[f] = side * half[f]; p[u] = us[i]; p[v] = vs[j]; const c = p.map((x, k) => clamp(x, r - half[k], half[k] - r)), q = unit(p.map((x, k) => x - c[k])); return [...c.map((x, k) => x + q[k] * r), ...q]; };
    for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < vs.length - 1; j++) { const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), e = at(i, j + 1); out.push(...side > 0 ? [a, b, c, a, c, e] : [a, c, b, a, e, c]); }
  }
  return out;
}
// A profile, [distance from the middle, height] from the bottom up, spun round the upright axis.
function spin(profile, n = 18, soft = true) {
  const out = [], side = profile.slice(1).map((p, i) => unit([p[1] - profile[i][1], profile[i][0] - p[0]]));
  const nor = (i, s) => soft ? unit([0, 1].map(k => (side[s - 1]?.[k] ?? side[s][k]) * (i === s ? 1 : 0) + (i === s ? side[s][k] : side[s][k] + (side[s + 1]?.[k] ?? 0)))) : side[s];
  for (let s = 0; s < side.length; s++) for (let k = 0; k < n; k++) {
    const at = (i, j) => { const a = j / n * Math.PI * 2, [r, y] = profile[i], [m, l] = nor(i, s); return [r * Math.cos(a), y, r * Math.sin(a), m * Math.cos(a), l, m * Math.sin(a)]; };
    const a = at(s, k), b = at(s, k + 1), c = at(s + 1, k + 1), d = at(s + 1, k); out.push(a, c, b, a, d, c);
  }
  return out;
}
const ball = (r, n = 14) => spin(Array.from({ length: 9 }, (_, i) => { const a = (i / 8 - .5) * Math.PI; return [r * Math.cos(a), r * Math.sin(a)]; }), n);
const ring = (R, r, from = 0, to = 1, n = 26) => spin(Array.from({ length: 13 }, (_, i) => { const a = (from + (to - from) * i / 12) * Math.PI * 2; return [R + r * Math.cos(a), r * Math.sin(a)]; }), n);
const drum = (r, h, n = 18, top = r) => spin([[0, -h / 2], [r, -h / 2], [top, h / 2], [0, h / 2]], n, false);
// Puts shapes together: [shape, '#colour', matrix], …
function build(parts) {
  const out = [];
  for (const [shape, colour, m = size(1)] of parts) {
    const c = rgb(colour), sx = [0, 1, 2].map(k => m[k * 4] ** 2 + m[k * 4 + 1] ** 2 + m[k * 4 + 2] ** 2);
    for (const [x, y, z, a, b, d] of shape) {
      const q = [a / sx[0], b / sx[1], d / sx[2]], n = unit([0, 1, 2].map(r => m[r] * q[0] + m[4 + r] * q[1] + m[8 + r] * q[2]));
      out.push(...[0, 1, 2].map(r => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]), ...n, ...c);
    }
  }
  return new Float32Array(out);
}

/* ---- the models ---- */
const CANDY = ['#ff5d8f', '#ffb627', '#35c2a5', '#5b8def', '#a66bff', '#ff7a45', '#ffe066'];
const seeded = s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 1 | 0, (s >>> 0) / 2 ** 32);
const FOOD = {
  donut(k = 0) {
    const rnd = seeded(7 + k), icing = ['#ff8fb8', '#8a5136', '#fff3f6', '#8fd8ff'][k % 4], bits = [];
    for (let i = 0; i < 34; i++) { const a = rnd() * 6.3, b = .5 + rnd() * 2.1; bits.push([round(.05, .05, .19, .025, 1), CANDY[i % 7], all(turnY(-a), move(.72 + .4 * Math.cos(b), .405 * Math.sin(b) + .02, 0), turnY(rnd() * 3))]); }
    return build([[ring(.72, .38, .46, 1.04), '#e2a45c'], [ring(.72, .405, .03, .47), icing], ...bits].map(([s, c, m]) => [s, c, all(move(0, 1.1, 0), turnX(Math.PI / 2), m || size(1))]));
  },
  icecream(k = 0) {
    const [a, b] = [['#ffb3cf', '#fff4d6'], ['#b6ecd0', '#8a5136'], ['#ffd98a', '#ff9fb8']][k % 3];
    return build([[spin([[0, 0], [.62, 1.7], [.68, 1.76], [.56, 1.8], [0, 1.8]], 16, false), '#dfa056'], [ball(.72), a, move(0, 2.15, 0)], [ring(.58, .16), a, move(0, 1.84, 0)], [ball(.56), b, move(.05, 2.95, 0)], [ball(.17), '#e3223f', move(.08, 3.55, 0)]]);
  },
  broccoli() {
    const top = [[0, 2.35, 0, .72], [.62, 1.95, .1, .56], [-.6, 1.98, .12, .58], [.08, 1.95, .62, .56], [-.05, 1.95, -.6, .56], [.38, 2.45, .3, .42], [-.36, 2.5, -.2, .44]];
    return build([[spin([[.34, 0], [.24, .8], [.42, 1.7]], 12), '#a8d272'], ...top.map(([x, y, z, r], i) => [ball(r, 9), i % 2 ? '#3d9142' : '#4faa4a', move(x, y, z)])]);
  },
  lolly(k = 0) {
    const c = CANDY[k * 2 % 7];
    return build([[drum(.07, 2.4, 8), '#ffffff', move(0, 1.2, 0)], ...[.86, .64, .42, .2].map((r, i) => [spin([[0, -.17 - i * .012], [r - .06, -.17 - i * .012], [r, 0], [r - .06, .17 + i * .012], [0, .17 + i * .012]], 24), i % 2 ? '#ffffff' : c, all(move(0, 2.9, 0), turnX(Math.PI / 2))])]);
  },
  cupcake(k = 0) {
    const c = ['#ff9ec4', '#fff2d9', '#c7a4ff'][k % 3], pleats = Array.from({ length: 14 }, (_, i) => { const a = i / 14 * 6.283; return [round(.1, .86, .07, .03, 1), '#ffffff', all(turnY(a), move(0, .44, .7), turnX(.2))]; });
    return build([[spin([[0, 0], [.62, 0], [.84, .86], [0, .9]], 20, false), '#5b8def'], ...pleats, [ring(.52, .34), c, move(0, 1.05, 0)], [ball(.5), c, move(0, 1.2, 0)], [ring(.32, .27), c, move(0, 1.46, 0)], [ball(.26), c, move(0, 1.78, 0)], [ball(.16), '#e3223f', move(0, 2.06, 0)]]);
  },
  melon() {
    const half = r => spin(Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI / 2 - Math.PI / 2; return [r * Math.cos(a), r * Math.sin(a)]; }), 22), lid = (r, y) => spin([[r, y], [0, y + .01]], 22, false);
    const pips = Array.from({ length: 11 }, (_, i) => { const a = i * 2.4, r = .25 + i % 3 * .28; return [ball(.055, 6), '#2a1a16', all(move(r * Math.cos(a), .02, r * Math.sin(a)), size(1, .6, 1.7))]; });
    return build([[half(1.1), '#3f9a48'], [lid(1.1, 0), '#dff2c0'], [lid(1, .012), '#ff5667'], ...pips].map(([s, c, m]) => [s, c, all(move(0, 1, 0), turnX(1.15), m || size(1))]));
  },
  carrot() { return build([[spin([[0, 0], [.2, .25], [.42, 1.5], [.36, 1.72], [0, 1.78]], 14), '#ff8a2b'], ...[[.4, 0], [-.4, 1], [0, 2], [.25, 3], [-.25, 4]].map(([t, i]) => [spin([[.03, 0], [.13, .4], [0, 1]], 8), i % 2 ? '#4faa4a' : '#3d9142', all(move(0, 1.7, 0), turnY(i * 1.3), turnZ(t))])]); },
  bun() { return build([[spin([[0, 0], [.8, .03], [.95, .22], [.9, .36], [0, .38]], 22), '#e0a050'], [round(1.9, .1, 1.9, .05, 2), '#5cb84a', move(0, .43, 0)], [spin([[0, .46], [1, .46], [1.02, .58], [.96, .68], [0, .68]], 22), '#6b3a26'], [round(1.62, .07, 1.62, .03, 1), '#ffc93c', all(move(0, .72, 0), turnY(.785))], [spin([[0, .76], [.96, .76], [1, .9], [.86, 1.24], [.5, 1.46], [0, 1.54]], 22), '#e8ab58'], ...Array.from({ length: 16 }, (_, i) => { const a = i * 2.4, r = .15 + (i % 4) * .17; return [ball(.05, 6), '#fff2cf', all(move(r * Math.cos(a), 1.535 - r * r * .62, r * Math.sin(a)), size(1, .6, 1.5))]; })]); },
};
const cloud = () => build([[ball(1), '#ffffff'], [ball(.72), '#ffffff', move(1, -.15, .1)], [ball(.66), '#ffffff', move(-1, -.2, 0)], [ball(.45), '#ffffff', move(1.7, -.35, 0)]]);
const hill = c => build([[spin(Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI / 2; return [Math.cos(a), Math.sin(a)]; }), 24), c]]);
function carBody(c, pale) {
  const dark = '#26343d', trim = '#eef1f2';
  return build([
    [round(1.84, .7, 3.4, .3), c, move(0, .78, 0)], [round(1.56, .7, 1.95, .24), dark, move(0, 1.3, -.4)], [round(1.56, .17, 1.8, .085), pale, move(0, 1.67, -.42)],
    ...[-1, 1].flatMap(s => [
      [round(.1, .66, .12, .045, 2), pale, all(move(.735 * s, 1.34, .5), turnX(-.16))], [round(.07, .6, .13, .03, 2), pale, move(.765 * s, 1.36, -.42)], [round(.12, .62, .14, .05, 2), pale, move(.735 * s, 1.34, -1.27)],
      [ball(.2), '#fff6c9', all(move(.6 * s, .86, 1.62), size(1, 1, .5))], [ring(.2, .035), trim, all(move(.6 * s, .86, 1.64), turnX(Math.PI / 2))], [round(.26, .2, .1, .045, 2), '#e5322d', move(.68 * s, .88, -1.68)],
      [round(.14, .16, .2, .06, 2), c, move(1.0 * s, 1.1, .52)], [round(.05, .04, .26, .02, 1), trim, move(.93 * s, .98, -.18)], [round(.06, .06, 1.5, .03, 1), dark, move(.55 * s, 1.83, -.42)],
      ...[1.08, -1.08].map(z => [drum(.47, .1, 20), '#1a1f23', all(move(.88 * s, .44, z), turnZ(Math.PI / 2))]),
    ]),
    [round(1.74, .2, .26, .1, 3), trim, move(0, .5, 1.63)], [round(1.74, .2, .26, .1, 3), trim, move(0, .5, -1.63)], [round(.52, .17, .04, .02, 1), '#ffffff', move(0, .5, 1.78)], [round(.52, .17, .04, .02, 1), '#ffffff', move(0, .5, -1.78)],
    ...Array.from({ length: 7 }, (_, i) => { const x = (i - 3) / 3; return [ball(.045, 6), dark, move(x * .27, .73 + x * x * .07, 1.705)]; }), // it smiles
    [round(1.34, .66, .06, .03, 1), '#17110d', move(0, 1.2, -1.375)], [round(1.3, .06, .3, .03, 1), '#4a3a30', move(0, .93, -1.45)],
  ]);
}
const wheel = pale => build([[spin([[.2, -.14], [.36, -.14], [.41, -.08], [.41, .08], [.36, .14], [.2, .14]], 20), '#23282c'], [drum(.23, .24, 16), '#f4f5f5'], ...[0, 1, 2, 3, 4].map(i => [drum(.045, .27, 6), pale, all(turnY(i * 1.2566), move(.14, 0, 0))])].map(([s, c, m]) => [s, c, all(turnZ(Math.PI / 2), m || size(1))]));
const hatch = (c, pale) => build([[round(1.5, .5, .1, .05, 3), pale, move(0, -.25, 0)], [round(1.28, .36, .12, .05, 2), '#26343d', move(0, -.27, 0)], [round(1.56, .36, .13, .06, 3), c, move(0, -.63, 0)], [round(.34, .05, .06, .02, 1), '#eef1f2', move(0, -.6, -.08)]]);
function trolley(c) {
  const bar = (a, b, r = .035) => { const d = b.map((x, i) => x - a[i]), l = Math.hypot(...d), z = unit(d), x = unit(cross(Math.abs(z[1]) > .9 ? [1, 0, 0] : [0, 1, 0], z)), y = cross(z, x); return [round(r * 2, r * 2, l + r, r, 1), c, new Float32Array([...x, 0, ...y, 0, ...z, 0, ...a.map((p, i) => p + d[i] / 2), 1])]; };
  const lo = [[-.42, .62, -.55], [.42, .62, -.55], [.42, .62, .5], [-.42, .62, .5]], hi = [[-.52, 1.2, -.7], [.52, 1.2, -.7], [.52, 1.2, .62], [-.52, 1.2, .62]], out = [];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; out.push(bar(lo[i], lo[j]), bar(hi[i], hi[j], .045), bar(lo[i], hi[i])); for (let k = 1; k < 5; k++) out.push(bar(lo[i].map((x, n) => x + (lo[j][n] - x) * k / 5), hi[i].map((x, n) => x + (hi[j][n] - x) * k / 5), .016)); }
  for (const t of [.35, .68]) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, m = (a, b) => a.map((x, n) => x + (b[n] - x) * t); out.push(bar(m(lo[i], hi[i]), m(lo[j], hi[j]), .016)); }
  for (const s of [-1, 1]) out.push(bar([.42 * s, .62, -.55], [.4 * s, .2, -.5]), bar([.4 * s, .2, -.5], [.4 * s, .2, .5]), bar([.52 * s, 1.2, -.7], [.5 * s, 1.36, -.95]), [drum(.12, .07, 12), '#23282c', all(move(.4 * s, .12, .45), turnZ(Math.PI / 2))], [drum(.12, .07, 12), '#23282c', all(move(.4 * s, .12, -.45), turnZ(Math.PI / 2))]);
  return build([...out, bar([-.5, 1.36, -.95], [.5, 1.36, -.95], .055), [round(.84, .03, 1.05, .015, 1), c, move(0, .62, -.02)]]);
}
function shop(c, pale, cloth = '#ffffff') {
  const parts = [[round(9, 4.2, 4, .25, 3), pale, move(0, 2.1, 0)], [round(9.3, .4, 4.3, .15, 2), c, move(0, 4.3, 0)], [round(1.7, 2.3, .12, .05, 1), '#3b5561', move(0, 1.15, 2)], [round(2.5, 1.5, .12, .05, 1), '#a9dcec', move(-2.8, 1.35, 2)], [round(2.5, 1.5, .12, .05, 1), '#a9dcec', move(2.8, 1.35, 2)]];
  for (let i = 0; i < 14; i++) parts.push([round(.645, .1, 1.35, .05, 1), i % 2 ? cloth : c, all(move((i - 6.5) * .64, 2.65, 2.5), turnX(.42))], [spin([[0, -.05], [.32, -.05], [.32, .05], [0, .05]], 14, false), i % 2 ? cloth : c, all(move((i - 6.5) * .64, 2.36, 3.1), turnX(Math.PI / 2))]);
  return build(parts);
}
function ground(c, road) {
  const out = [], N = 60, L = 75, strip = (x0, x1, y, colour) => { const k = rgb(colour), xs = x1 - x0 > 20 ? 6 : 1; for (let i = 0; i < N; i++) for (let j = 0; j < xs; j++) { const z0 = -L + i * 2 * L / N, z1 = z0 + 2 * L / N, a = x0 + (x1 - x0) * j / xs, b = x0 + (x1 - x0) * (j + 1) / xs; for (const [x, z] of [[a, z0], [a, z1], [b, z1], [a, z0], [b, z1], [b, z0]]) out.push(x, y, z, 0, 1, 0, ...k); } };
  strip(-60, -2.5, 0, c); strip(2.5, 60, 0, c); strip(-2.5, -2.25, 0, '#fff7ec'); strip(2.25, 2.5, 0, '#fff7ec'); strip(-2.25, 2.25, 0, road);
  return new Float32Array(out);
}

/* ---- drawing ---- */
const BEND = 'e.y -= e.z * e.z * .0042; e.x += e.z * e.z * .0011;'; // the world curves away, like a small planet
const SOLID = [`attribute vec3 p, n, c; uniform mat4 M, V, P; uniform vec3 eye; varying vec3 col, nor, to; varying float far;
void main() { vec4 w = M * vec4(p, 1.), e = V * w; far = -e.z; ${BEND} gl_Position = P * e; nor = mat3(M[0].xyz / dot(M[0].xyz, M[0].xyz), M[1].xyz / dot(M[1].xyz, M[1].xyz), M[2].xyz / dot(M[2].xyz, M[2].xyz)) * n; col = c; to = eye - w.xyz; }`,
`precision mediump float; varying vec3 col, nor, to; varying float far; uniform vec3 fog; uniform float gloss, dim;
void main() { vec3 N = normalize(nor), E = normalize(to), L = normalize(vec3(.45, .8, .5)); float d = dot(N, L) * .5 + .5, rim = pow(1. - max(dot(N, E), 0.), 3.);
vec3 k = col * mix(vec3(.5, .47, .68), vec3(1.1, 1.06, 1.), smoothstep(.12, .92, d)) + rim * .13 * (.4 + d) + gloss * pow(max(dot(N, normalize(L + E)), 0.), 60.) * .75; gl_FragColor = vec4(mix(k * dim, fog, smoothstep(26., 66., far)), 1.); }`];
const FLAT = [`attribute vec2 p; uniform mat4 M, V, P; varying vec2 uv; varying float far; void main() { uv = vec2(p.x + .5, .5 - p.y); vec4 e = V * M * vec4(p, 0., 1.); far = -e.z; ${BEND} gl_Position = P * e; }`,
`precision mediump float; varying vec2 uv; varying float far; uniform sampler2D t; uniform vec4 tint; uniform float cut; uniform vec3 fog; void main() { vec4 c = texture2D(t, uv); if (c.a < cut) discard; c = vec4(mix(c.rgb, tint.rgb * c.a, tint.a), c.a); float f = smoothstep(26., 66., far); gl_FragColor = vec4(mix(c.rgb, fog * c.a, f), c.a); }`];
const SKY = ['attribute vec2 p; varying float y; void main() { y = p.y + .5; gl_Position = vec4(p * 2., .999, 1.); }', 'precision mediump float; varying float y; uniform vec3 low, high; void main() { gl_FragColor = vec4(mix(low, high, smoothstep(.38, 1., y)), 1.); }'];
function program(gl, [v, f]) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
  ['p', 'n', 'c'].forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, u };
}
const canvasOf = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')); return c; };

export function ride(canvas, { color, pale, cloth, night, name, pics, driver, still, lift = 0 }, tell = () => {}) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('no 3D here');
  const solid = program(gl, SOLID), flat = program(gl, FLAT), sky = program(gl, SKY);
  const buffer = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
  const mesh = data => ({ b: buffer(data), n: data.length / 9 }), square = buffer(new Float32Array([-.5, -.5, .5, -.5, .5, .5, -.5, -.5, .5, .5, -.5, .5]));
  const texture = c => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  // a white border round each grocery, so it's a thick sticker from any side
  const outlined = pic => canvasOf(128, 128, g => { const w = canvasOf(128, 128, h => { h.drawImage(pic, 13, 13, 102, 102); h.globalCompositeOperation = 'source-in'; h.fillStyle = '#fff'; h.fillRect(0, 0, 128, 128); }); for (let i = 0; i < 16; i++) g.drawImage(w, 6 * Math.cos(i * .3927), 6 * Math.sin(i * .3927)); g.drawImage(pic, 13, 13, 102, 102); });
  const dark = night, low = dark ? mix(rgb(night), rgb(color), .45) : mix(rgb(pale), [1, 1, 1], .45), high = dark ? rgb(night).map(x => x * .55) : mix(rgb(pale), rgb(color), .24), dim = dark ? .82 : 1;
  const M = {
    body: mesh(carBody(color, cloth || '#fffaf0')), wheel: mesh(wheel(color)), hatch: mesh(hatch(color, cloth || '#fffaf0')), cart: mesh(trolley('#c9d1d6')), shop: mesh(shop(color, '#fff3df', cloth)), cloud: mesh(cloud()),
    ground: mesh(ground(dark ? '#3c7a5b' : '#a8dd8f', dark ? '#4a4d63' : '#7d8099')), dash: mesh(build([[round(.16, .03, 1.7, .015, 1), '#fff7ec']])), paper: mesh(build([[round(.13, .012, .2, .005, 1), '#ffffff']])), hill: mesh(hill(dark ? '#2f6650' : '#8fcf7c')),
    ...Object.fromEntries(CANDY.map((c, i) => ['bit' + i, mesh(build([[round(.13, .014, .2, .006, 1), c]]))])),
  };
  const kinds = [['donut', 0], ['broccoli', 0], ['icecream', 0], ['lolly', 0], ['cupcake', 0], ['melon', 0], ['bun', 0], ['donut', 1], ['icecream', 1], ['lolly', 1], ['carrot', 0], ['cupcake', 1], ['donut', 3], ['lolly', 2]].map(([k, n]) => mesh(FOOD[k](n)));
  const T = { shade: texture(canvasOf(64, 64, g => { const r = g.createRadialGradient(32, 32, 4, 32, 32, 31); r.addColorStop(0, 'rgba(20,16,50,.5)'); r.addColorStop(.6, 'rgba(20,16,50,.28)'); r.addColorStop(1, 'rgba(20,16,50,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); })) };
  const goods = pics.slice(0, 16).map(p => texture(outlined(p))), n = goods.length; if (driver) T.driver = texture(driver);
  T.sign = texture(canvasOf(512, 128, g => { g.fillStyle = color; g.fillRect(0, 0, 512, 128); g.fillStyle = '#fff'; g.font = '600 78px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name || 'Groceries', 256, 70, 480); }));

  const rnd = seeded(41), WORLD = 120;
  const props = Array.from({ length: 34 }, (_, i) => { const s = i % 2 ? 1 : -1, near = i % 3 === 0; return { m: kinds[(i * 5 + (i >> 2)) % kinds.length], x: s * (near ? 4.6 + rnd() * 1.6 : 8 + rnd() * 13), z: i / 34 * WORLD, k: near ? .75 + rnd() * .35 : 1.2 + rnd() * 1.5, a: rnd() * 6.3, w: rnd() * 6 }; });
  const hills = Array.from({ length: 12 }, (_, i) => ({ x: (i % 2 ? 1 : -1) * (22 + rnd() * 18), z: i * 10, r: 7 + rnd() * 8, h: 3 + rnd() * 4 }));
  const clouds = Array.from({ length: 9 }, (_, i) => ({ x: -26 + rnd() * 52, y: 9 + rnd() * 6, z: i * WORLD / 9, k: 1 + rnd() * 1.4 }));
  const hoppers = [0, 6, 4, 10].map((k, i) => ({ m: kinds[k], x: (i % 2 ? 1 : -1) * (3 + rnd() * .5), z: [2.1, -3, -1, -5][i], w: i * 1.7, k: .5 }));
  const bits = Array.from({ length: 90 }, (_, i) => ({ m: M['bit' + i % 7], x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, a: rnd() * 6, b: rnd() * 6, s: 3 + rnd() * 6 }));

  // when things happen, in seconds
  const EVERY = n > 9 ? .15 : .2, FLY = .62, loaded = .5 + Math.max(0, n - 1) * EVERY + FLY, shuts = loaded + .22, honks = shuts + .55, goes = honks + .8;
  let t = still ? goes + 6 : 0, last = 0, landed = 0, did = 0, dist = still ? 30 : 0, speed = 0, bob = 0, bv = 0, hop = 0, hv = 0, frame = 0, dead = false, own = 0, ownV = 0, held = null;
  const confetti = () => { for (const b of bits) { const a = rnd() * 6.3, k = 2 + rnd() * 4; Object.assign(b, { x: 0, y: 1.6, z: -.6, vx: Math.cos(a) * k, vy: 5 + rnd() * 6, vz: Math.sin(a) * k }); } };
  const honk = () => { hv = 3.4; tell('honk'); };

  gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  let V, P, eye;
  const use = pr => { gl.useProgram(pr.p); gl.uniformMatrix4fv(pr.u.V, false, V); gl.uniformMatrix4fv(pr.u.P, false, P); gl.uniform3fv(pr.u.fog, low); };
  const put = (m, at, gloss = 0) => { gl.bindBuffer(gl.ARRAY_BUFFER, m.b); for (let i = 0; i < 3; i++) gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); gl.uniformMatrix4fv(solid.u.M, false, at); gl.uniform1f(solid.u.gloss, gloss); gl.drawArrays(gl.TRIANGLES, 0, m.n); };
  const print = (tex, at, tint = [0, 0, 0, 0], cut = .4) => { gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniformMatrix4fv(flat.u.M, false, at); gl.uniform4fv(flat.u.tint, tint); gl.uniform1f(flat.u.cut, cut); gl.drawArrays(gl.TRIANGLES, 0, 6); };
  const thick = (tex, at, k) => { for (let i = 0; i < 6; i++) print(tex, all(at, move(0, 0, (i - 2.5) * .022 * k), size(k)), i === 0 || i === 5 ? [0, 0, 0, 0] : [.93, .93, .96, 1]); };

  function draw(now) {
    if (dead) return; frame = still ? 0 : requestAnimationFrame(draw);
    const dt = still ? 0 : Math.min(.04, (now - (last || now)) / 1000); last = now; t += dt;
    const W = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio)), H = Math.round(canvas.clientHeight * Math.min(2, devicePixelRatio)); if (!W || !H) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } gl.viewport(0, 0, W, H);
    // what happens now
    while (landed < n && t > .5 + landed * EVERY + FLY) { bv -= 1.5; tell('land', landed++); }
    if (did < 1 && t > shuts + .16) { did = 1; bv -= 2.6; confetti(); if (!still) tell('shut'); }
    if (did < 2 && t > honks) { did = 2; if (!still) honk(); }
    if (did < 3 && t > goes) { did = 3; if (!still) tell('go'); }
    bv += (-160 * bob - 11 * bv) * dt; bob += bv * dt; hv -= 17 * dt; hop += hv * dt; if (hop < 0) { if (hv < -1.5) bv -= 1.2; hop = 0; hv = 0; }
    const drive = t - goes; speed = 14 * ease(drive / 1.8); dist += speed * dt;
    if (!held) { own += ownV * dt; ownV *= Math.exp(-2.2 * dt); }

    // the camera: behind the open hatch, then round to the front as it sets off
    const swing = ease((drive + .25) / 3.2), wander = drive > 3 ? Math.sin((drive - 3) * .32) * .75 * ease((drive - 3) / 3) : 0, yaw = 2.62 + (.62 - 2.62) * swing + wander + own, pitch = .3 - .1 * swing + Math.sin(t * .4) * .02;
    const fy = .8, ty = Math.tan(fy / 2), tx = ty * W / H, D = Math.max(7.6 + 1.8 * (1 - swing), (2.35 + .95 * (1 - swing)) / tx), at = [-.95 * (1 - swing), 1.05 + .35 * (1 - swing), -1.5 * (1 - swing)];
    eye = [at[0] + D * Math.sin(yaw) * Math.cos(pitch), at[1] + D * Math.sin(pitch), at[2] + D * Math.cos(yaw) * Math.cos(pitch)]; V = look(eye, at);
    const N = .3, F = 160; P = new Float32Array([1 / tx, 0, 0, 0, 0, 1 / ty, 0, 0, 0, -lift, (F + N) / (N - F), -1, 0, 0, 2 * F * N / (N - F), 0]);

    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT); gl.disable(gl.BLEND);
    gl.useProgram(sky.p); gl.uniform3fv(sky.u.low, low); gl.uniform3fv(sky.u.high, high); gl.bindBuffer(gl.ARRAY_BUFFER, square); gl.enableVertexAttribArray(0); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.depthMask(true);

    const wrap = z => ((z - dist) % WORLD + WORLD) % WORLD - WORLD / 2, edge = z => ease((WORLD / 2 - Math.abs(z)) / 9);
    const sway = Math.sin(t * 1.3) * .22 * ease(drive / 3), lean = Math.cos(t * 1.3) * .05 * ease(drive / 3), rumble = speed ? Math.sin(t * 23) * .012 : 0;
    const car = all(move(sway, hop + bob * .5 + rumble, 0), turnY(lean), turnZ(-lean * .6 + bob * .12), turnX(bob * .1 - (drive > 0 && drive < 1.2 ? Math.sin(drive / 1.2 * Math.PI) * .07 : 0)), size(1 - bob * .35, 1 + bob * .9, 1 - bob * .35));
    use(solid); gl.uniform3fv(solid.u.eye, eye); gl.uniform1f(solid.u.dim, dim); for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
    put(M.ground, size(1));
    for (let i = 0; i < 24; i++) { const z = ((i * 4 - dist) % 96 + 96) % 96 - 48; put(M.dash, move(0, .035, z)); }
    for (const h of hills) { const z = wrap(h.z); put(M.hill, all(move(h.x, -.2, z), size(h.r, h.h * edge(z) + .01, h.r))); }
    for (const c of clouds) { const z = wrap(c.z + dist * .6); put(M.cloud, all(move(c.x, c.y, z), size(c.k * edge(z) + .01))); }
    const shopZ = 3.4 - dist, clear = x => Math.abs(x) < 13; // room for the store at the start
    for (const p of props) { const z = wrap(p.z); if (dist < 70 && z + dist < 16 && z + dist > -14 && clear(p.x)) continue; const g = 1 + Math.sin(t * 3 + p.w) * .035, k = p.k * edge(z) * ease((Math.hypot(p.x - eye[0], z - eye[2]) - 3.5) / 3.5) + .001; // none right in front of the camera
      put(p.m, all(move(p.x, 0, z), turnY(p.a + t * .5), size(k / Math.sqrt(g), k * g, k / Math.sqrt(g))), .35); }
    if (shopZ > -60) put(M.shop, all(move(-7.6, 0, shopZ), turnY(Math.PI / 2 + .25)));
    if (dist < 40) put(M.cart, all(move(-1.6, 0, -3.3 - dist), turnY(.55 + (1 - ease(t / .5)) * .5)), .5);
    put(M.body, car, 1);
    const roll = turnX(dist / .41); for (const x of [-.9, .9]) for (const z of [1.08, -1.08]) put(M.wheel, all(move(sway, hop, 0), turnY(lean), move(x, .41, z), roll), .3);
    const open = t < shuts ? spring((t - .05) / .5) : t < shuts + .16 ? 1 - ((t - shuts) / .16) ** 2 : 0; put(M.hatch, all(car, move(0, 1.68, -1.4), turnX(open * 1.95)), 1);
    const chase = ease((drive - 1.4) / 1.6); if (chase > 0) for (const h of hoppers) { const p = t * 5.2 + h.w, j = Math.abs(Math.sin(p)), q = 1 + (j - .35) * .3; put(h.m, all(move(h.x, j * 1.15, h.z - (1 - chase) * 9), turnY(Math.sin(p * .5) * .7 + h.w), size(h.k / Math.sqrt(q), h.k * q, h.k / Math.sqrt(q))), .35); }
    for (const b of bits) { if (b.y < -5) continue; b.vy -= 9 * dt; b.vx *= 1 - 1.1 * dt; b.vz *= 1 - 1.1 * dt; b.vy = Math.max(b.vy, -2.4); b.x += (b.vx + Math.sin(t * 3 + b.a) * .8) * dt; b.y += b.vy * dt; b.z += (b.vz - speed) * dt; if (b.y > .03) put(b.m, all(move(b.x, b.y, b.z), turnY(b.a + t * b.s), turnX(b.b + t * b.s * 1.3))); else if (drive > 0 && t < goes + 30) b.y = -9; else { b.y = .03; b.vx = b.vz = b.vy = 0; put(b.m, all(move(b.x, .03, b.z), turnY(b.a))); } }

    use(flat); gl.bindBuffer(gl.ARRAY_BUFFER, square); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.enable(gl.BLEND);
    if (shopZ > -60) print(T.sign, all(move(-7.6, 0, shopZ), turnY(Math.PI / 2 + .25), move(0, 3.55, 2.06), size(4.4, 1.1, 1)));
    // shadows on the ground
    gl.depthMask(false); const shade = (x, z, w, l, y = .07) => print(T.shade, all(move(x, y, z), turnX(-Math.PI / 2), size(w, l, 1)), undefined, .004);
    const thin = 1 / (1 + hop); shade(sway, 0, 3 * thin, 5 * thin); if (dist < 40) shade(-1.6, -3.3 - dist, 1.9, 2.1); if (chase > 0) for (const h of hoppers) { const j = Math.abs(Math.sin(t * 5.2 + h.w)); shade(h.x, h.z - (1 - chase) * 9, 1.7 - j * .7, 1.7 - j * .7); }
    for (const p of props) { const z = wrap(p.z); if (Math.abs(p.x) < 7 && Math.abs(z) < 30 && !(dist < 70 && z + dist < 16 && z + dist > -14)) shade(p.x, z, p.k * 2.6, p.k * 2.6, .05); }
    gl.depthMask(true);
    if (T.driver) { // seen through the window that faces you, never two at once
      const ahead = ease((.42 - Math.abs(Math.atan2(Math.sin(yaw - lean), Math.cos(yaw - lean)))) / .16), head = .56 * (1 - ahead) + .001;
      for (const [x, a] of [[.787, Math.PI / 2], [-.787, -Math.PI / 2]]) print(T.driver, all(car, move(x, 1.36, .1), turnY(a), size(head)), undefined, .3);
      print(T.driver, all(car, move(.34, 1.36, .582), size(.56 * ahead + .001)), undefined, .3);
    }
    // the groceries: out of the cart, into the car, then dancing round it
    for (let i = 0; i < n; i++) {
      const f = (t - .5 - i * EVERY) / FLY, side = i % 2 ? 1 : -1;
      if (f < 0) { const r = i % 3 - 1; thick(goods[i], all(move(-1.6 + r * .24, 1.12 + (i % 4) * .17 + Math.sin(t * 6 + i) * .02, -3.3 + ((i >> 1) % 3 - 1) * .26), turnY(yaw + side * .35), turnZ(side * .25)), .62); continue; }
      if (f < 1) { const x = -1.6 * (1 - f) + (i % 3 - 1) * .3 * f, y = 1.3 * (1 - f) + 1.2 * f + Math.sin(f * Math.PI) * 1.9, z = -3.3 * (1 - f) - 1.35 * f; thick(goods[i], all(move(x, y, z), turnY(yaw + f * 9 * side), turnZ(f * 5 * side)), .62 + Math.sin(f * Math.PI) * .5 - f * .12); continue; }
      const out = ease((drive - 1 - i * .12) / 1.1);
      if (out <= 0) { if (t < shuts + .1) thick(goods[i], all(car, move((i % 5 - 2) * .24, 1.06 + (i / 5 | 0) * .2, -1.47 - (i % 2) * .05), turnZ((i % 3 - 1) * .3)), .44); continue; }
      const a = i / n * Math.PI * 2 + t * .75, R = (2.05 + (i % 3) * .28) * out, y = 1.7 + Math.sin(t * 2.1 + i * 1.7) * .55 + (i % 3) * .5; thick(goods[i], all(move(sway + Math.cos(a) * R, y * out + 1.6 * (1 - out), Math.sin(a) * R * 1.1 - .2), turnY(yaw + Math.sin(t * 1.6 + i) * .8 + (1 - out) * 9), turnZ(Math.sin(t * 2 + i * 2) * .3)), (.62 + .12 * (i % 2)) * (.4 + .6 * out));
    }
  }
  // a finger turns it round; a tap honks
  const down = e => { held = { x: e.clientX, y: e.clientY, moved: 0, at: e.timeStamp }; }, slide = e => { if (!held) return; const d = e.clientX - held.x; held.x = e.clientX; held.moved += Math.abs(d); own -= d * .009; ownV = clamp(-d * .009 / .016, -6, 6); }, up = () => { if (held && held.moved < 8 && t > goes) honk(); held = null; };
  canvas.addEventListener('pointerdown', down); addEventListener('pointermove', slide); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  if (still) requestAnimationFrame(draw); else frame = requestAnimationFrame(draw);
  return { honk, stop() { dead = true; cancelAnimationFrame(frame); removeEventListener('pointermove', slide); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
}
