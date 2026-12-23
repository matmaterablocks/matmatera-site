// SurfacePaint web: floating windows and the three color pickers, ported from
// AlternateColorPickerWindow.cs, PainterTwoColorPad.cs / PainterTwoPickerWindow.cs,
// PainterPreviewWindow.cs and ColorPickerWindow.cs.
'use strict';
(function () {
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const css = (c, a) => (a == null ? `rgb(${c.r},${c.g},${c.b})` : `rgba(${c.r},${c.g},${c.b},${a})`);
  const rgb = (r, g, b) => ({ r: clamp(Math.round(r), 0, 255), g: clamp(Math.round(g), 0, 255), b: clamp(Math.round(b), 0, 255) });
  const same = (a, b) => a.r === b.r && a.g === b.g && a.b === b.b;
  let zTop = 40;

  // ---------- floating windows ----------
  const layer = () => document.getElementById('floating');
  function makeWindow(cls) {
    const el = document.createElement('div');
    el.className = 'float ' + cls;
    el.hidden = true;
    el.addEventListener('pointerdown', () => { el.style.zIndex = ++zTop; }, true);
    layer().appendChild(el);
    return el;
  }
  function clampWindow(el) {
    if (el.hidden) return;
    const vw = innerWidth, vh = innerHeight, w = el.offsetWidth, h = el.offsetHeight;
    const l = clamp(parseFloat(el.style.left) || 0, 8 - Math.max(0, w - vw + 16) , Math.max(8, vw - w - 8));
    const t = clamp(parseFloat(el.style.top) || 0, 8 - Math.max(0, h - vh + 16), Math.max(8, vh - h - 8));
    el.style.left = l + 'px'; el.style.top = t + 'px';
  }
  function centerWindow(el) {
    el.style.left = (innerWidth - el.offsetWidth) / 2 + 'px';
    el.style.top = (innerHeight - el.offsetHeight) / 2 + 'px';
    clampWindow(el);
  }
  // Drags the window by a handle (TouchWindowDrag.cs). Returns true from onTap to let a tap through.
  function attachDrag(handle, win, opts = {}) {
    let id = -1, sx = 0, sy = 0, ox = 0, oy = 0, moved = false, lastTap = 0;
    handle.addEventListener('pointerdown', (e) => {
      if (id !== -1 || e.button > 0) return;
      id = e.pointerId; moved = false;
      sx = e.clientX; sy = e.clientY; ox = parseFloat(win.style.left) || 0; oy = parseFloat(win.style.top) || 0;
      handle.setPointerCapture(id); e.preventDefault(); e.stopPropagation();
    });
    handle.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      win.style.left = ox + dx + 'px'; win.style.top = oy + dy + 'px';
      clampWindow(win);
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = -1;
      if (!moved && opts.onDoubleTap) {
        const now = e.timeStamp;
        if (now - lastTap < 350) { lastTap = 0; opts.onDoubleTap(); } else lastTap = now;
      }
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }
  function hiDpiCanvas(cv, w, h) {
    const d = devicePixelRatio || 1;
    cv.width = Math.round(w * d); cv.height = Math.round(h * d);
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    const ctx = cv.getContext('2d');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    return ctx;
  }
  // Single-pointer tracking on a canvas.
  function track(cv, down, move, up) {
    let id = -1;
    cv.addEventListener('pointerdown', (e) => {
      if (id !== -1) return;
      id = e.pointerId; cv.setPointerCapture(id); e.preventDefault(); e.stopPropagation();
      const r = cv.getBoundingClientRect(); down(e.clientX - r.left, e.clientY - r.top);
    });
    cv.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const r = cv.getBoundingClientRect();
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      const last = list.length ? list[list.length - 1] : e;
      move(last.clientX - r.left, last.clientY - r.top);
    });
    const fin = (e) => { if (e.pointerId !== id) return; id = -1; const r = cv.getBoundingClientRect(); up(e.clientX - r.left, e.clientY - r.top); };
    cv.addEventListener('pointerup', fin);
    cv.addEventListener('pointercancel', fin);
  }

  // ---------- HSV helpers ----------
  function hsvA(h, s, v) { // AlternateColorPickerWindow.Hsv
    const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
    let r, g, b;
    switch (((i % 6) + 6) % 6) { case 0: [r, g, b] = [v, t, p]; break; case 1: [r, g, b] = [q, v, p]; break; case 2: [r, g, b] = [p, v, t]; break;
      case 3: [r, g, b] = [p, q, v]; break; case 4: [r, g, b] = [t, p, v]; break; default: [r, g, b] = [v, p, q]; }
    return rgb(r * 255, g * 255, b * 255);
  }
  function hsvB(h, s, v) { // ColorPickerWindow.FromHsv
    const sector = (h - Math.floor(h)) * 6, ch = v * s, x = ch * (1 - Math.abs(sector % 2 - 1)), m = v - ch;
    let r, g, b;
    switch (Math.floor(sector)) { case 0: [r, g, b] = [ch, x, 0]; break; case 1: [r, g, b] = [x, ch, 0]; break; case 2: [r, g, b] = [0, ch, x]; break;
      case 3: [r, g, b] = [0, x, ch]; break; case 4: [r, g, b] = [x, 0, ch]; break; default: [r, g, b] = [ch, 0, x]; }
    return rgb((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }
  function toHsv(c, prev) { // keeps hue on grays and saturation on black, like the original
    const r = c.r / 255, g = c.g / 255, b = c.b / 255, max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = prev ? prev.h : 0, s = prev ? prev.s : 0;
    if (d > 0) { h = max === r ? ((g - b) / d % 6) / 6 : max === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6; if (h < 0) h += 1; }
    if (max > 0) s = d / max; else if (!prev) s = 0;
    return { h, s, v: max };
  }

  // ---------- default picker: minimal hue ring + SV square (AlternateColorPickerWindow) ----------
  class AltPicker {
    constructor() {
      this.win = makeWindow('alt');
      this.win.innerHTML = '<div class="alt-prev" title="Drag to move picker"></div><canvas class="alt-pad"></canvas><button class="alt-x" aria-label="Close color picker">×</button>';
      this.prev = this.win.querySelector('.alt-prev');
      this.cv = this.win.querySelector('.alt-pad');
      this.win.querySelector('.alt-x').addEventListener('click', () => this.close());
      attachDrag(this.prev, this.win);
      this.hsv = { h: 0, s: 0, v: 0 }; this.color = { r: 0, g: 0, b: 0 };
      this.ring = false; this.region = 0; // 0 none, 1 ring, 2 square
      this.scale = 1;
      this.onChange = null; this.onClose = null;
      track(this.cv, (x, y) => this.start(x, y), (x, y) => this.setFrom(x, y), () => { if (this.onChange) this.onChange(this.color); });
      this.setScale(1);
    }
    get visible() { return !this.win.hidden; }
    setScale(s) {
      this.scale = s;
      const S = 220 * s;
      this.win.style.width = 260 * s + 'px';
      this.prev.style.width = this.prev.style.height = 98 * s + 'px';
      this.ctx = hiDpiCanvas(this.cv, S, S);
      this.draw();
      clampWindow(this.win);
    }
    open(color) { this.win.hidden = false; this.win.style.zIndex = ++zTop; this.setColor(color); centerWindow(this.win); }
    activate() { this.win.style.zIndex = ++zTop; }
    close() { if (this.win.hidden) return; this.win.hidden = true; if (this.onClose) this.onClose(); }
    setColor(c) { this.color = { ...c }; this.hsv = toHsv(c, this.hsv); this.prev.style.background = css(c); this.draw(); }
    geom() { const s = this.scale, S = 220 * s; return { cx: S / 2, cy: S / 2, outer: 104 * s, inner: 78.4 * s, box: 107.2 * s }; }
    draw() {
      const ctx = this.ctx, g = this.geom(), S = 220 * this.scale;
      ctx.clearRect(0, 0, S, S);
      ctx.fillStyle = 'rgba(170,170,170,0.086)';
      ctx.beginPath(); ctx.arc(g.cx, g.cy, g.outer, 0, Math.PI * 2); ctx.fill();
      const span = 13 * Math.PI / 180;
      const wedge = (a, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(g.cx, g.cy, g.outer - 2, a - span, a + span); ctx.arc(g.cx, g.cy, g.inner + 2, a + span, a - span, true); ctx.closePath(); ctx.fill(); };
      wedge(-Math.PI / 2, 'rgba(225,65,65,0.345)');
      wedge(Math.PI / 6, 'rgba(65,200,85,0.345)');
      wedge(5 * Math.PI / 6, 'rgba(70,125,235,0.373)');
      const guide = 'rgba(235,235,235,0.188)', active = 'rgba(255,255,255,0.863)';
      const ring = (r, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(g.cx, g.cy, r, 0, Math.PI * 2); ctx.stroke(); };
      if (this.region === 1) { ring(g.outer, active, 1.75); ring(g.inner, active, 1.75); } else ring(g.outer, guide, 1);
      ctx.strokeStyle = this.region === 2 ? active : guide; ctx.lineWidth = this.region === 2 ? 1.75 : 1;
      ctx.strokeRect(g.cx - g.box / 2, g.cy - g.box / 2, g.box, g.box);
      const ha = this.hsv.h * Math.PI * 2 - Math.PI / 2, mid = (g.inner + g.outer) / 2;
      this.mark(g.cx + Math.cos(ha) * mid, g.cy + Math.sin(ha) * mid);
      this.mark(g.cx - g.box / 2 + this.hsv.s * g.box, g.cy + g.box / 2 - this.hsv.v * g.box);
    }
    mark(x, y) {
      const ctx = this.ctx;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(25,25,25,0.275)'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    }
    start(x, y) {
      const g = this.geom(), half = g.box / 2;
      const inBox = x >= g.cx - half && x <= g.cx + half && y >= g.cy - half && y <= g.cy + half;
      this.ring = inBox ? false : Math.hypot(x - g.cx, y - g.cy) >= g.inner - 6 * this.scale;
      this.region = this.ring ? 1 : 2;
      this.setFrom(x, y);
    }
    setFrom(x, y) {
      const g = this.geom();
      if (this.ring) this.hsv.h = ((Math.atan2(y - g.cy, x - g.cx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
      else {
        this.hsv.s = clamp((x - (g.cx - g.box / 2)) / g.box, 0, 1);
        this.hsv.v = clamp(1 - (y - (g.cy - g.box / 2)) / g.box, 0, 1);
      }
      this.color = hsvA(this.hsv.h, this.hsv.s, this.hsv.v);
      this.prev.style.background = css(this.color);
      this.draw();
    }
  }

  // ---------- Painter 2: stepped RYB / CMY pigment triangle (PainterTwoColorPad) ----------
  const DIV = 10, STEPS = 11;
  function inTri(p, a, b, c, ca, cb, cc) {
    const den = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    if (Math.abs(den) < 1e-10) return null;
    const wa = ((b.y - c.y) * (p.x - c.x) + (c.x - b.x) * (p.y - c.y)) / den;
    const wb = ((c.y - a.y) * (p.x - c.x) + (a.x - c.x) * (p.y - c.y)) / den;
    const wc = 1 - wa - wb;
    if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) return null;
    return rgb(ca.r * wa + cb.r * wb + cc.r * wc, ca.g * wa + cb.g * wb + cc.g * wc, ca.b * wa + cb.b * wb + cc.b * wc);
  }
  function mixWedges(q, P, C, fallback) {
    const W = [[P.a, C.a, P.ab, C.ab, P.m, C.m], [P.a, C.a, P.m, C.m, P.ca, C.ca], [P.b, C.b, P.bc, C.bc, P.m, C.m],
      [P.b, C.b, P.m, C.m, P.ab, C.ab], [P.c, C.c, P.ca, C.ca, P.m, C.m], [P.c, C.c, P.m, C.m, P.bc, C.bc]];
    for (const w of W) { const r = inTri(q, w[0], w[2], w[4], w[1], w[3], w[5]); if (r) return r; }
    return fallback;
  }
  const P0 = { a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, c: { x: 0, y: 1 }, ab: { x: 0.5, y: 0 }, bc: { x: 0.5, y: 0.5 }, ca: { x: 0, y: 0.5 }, m: { x: 1 / 3, y: 1 / 3 } };
  const RYB = { a: rgb(239, 32, 32), b: rgb(255, 222, 26), c: rgb(35, 75, 220), ab: rgb(229, 112, 23), bc: rgb(48, 139, 62), ca: rgb(116, 66, 156), m: rgb(139, 69, 19) };
  const CMY = { a: rgb(255, 0, 255), b: rgb(255, 255, 0), c: rgb(0, 255, 255), ab: rgb(255, 0, 0), bc: rgb(0, 255, 0), ca: rgb(0, 0, 255), m: rgb(115, 115, 115) };

  class PainterPad {
    constructor(cv) {
      this.cv = cv; this.sw = []; this.sel = 0; this.bStep = 5; this.sStep = 10;
      this.init = false; this.sub = false; this.cmy = false; this.color = rgb(165, 42, 42);
      this.onPreview = null; this.onChange = null;
      track(cv, (x, y) => this.setFrom(x, y), (x, y) => this.setFrom(x, y), () => { if (this.onChange) this.onChange(this.color); });
    }
    resize(w, h) { this.W = w; this.H = h; this.ctx = hiDpiCanvas(this.cv, w, h); this.build(); this.draw(); }
    build() {
      const W = this.W, H = this.H;
      const bar = Math.max(20, Math.min(28, W * 0.075)), gap = Math.max(7, Math.min(12, W * 0.03));
      const size = Math.max(32, Math.min(H - 12, W - 2 * (bar + gap) - 8));
      const gl = (W - (size + 2 * (bar + gap))) / 2, top = (H - size) / 2, left = gl + bar + gap;
      this.tri = { x: left, y: top, w: size, h: size };
      this.bB = { x: gl, y: top, w: bar, h: size };
      this.sB = { x: left + size + gap, y: top, w: bar, h: size };
      const R = { x: left + size / 2, y: top }, Y = { x: left, y: top + size }, B = { x: left + size, y: top + size };
      this.corners = [R, Y, B];
      const rows = [];
      for (let row = 0; row <= DIV; row++) {
        const pts = [];
        for (let c = 0; c <= row; c++) pts.push({ x: R.x + (Y.x - R.x) * (row - c) / DIV + (B.x - R.x) * c / DIV, y: R.y + (Y.y - R.y) * (row - c) / DIV + (B.y - R.y) * c / DIV });
        rows.push(pts);
      }
      this.sw = [];
      for (let row = 0; row < DIV; row++) for (let c = 0; c <= row; c++) {
        this.add(rows[row][c], rows[row + 1][c], rows[row + 1][c + 1]);
        if (c < row) this.add(rows[row][c], rows[row + 1][c + 1], rows[row][c + 1]);
      }
      if (!this.init) {
        const m = { x: (R.x + Y.x + B.x) / 3, y: (R.y + Y.y + B.y) / 3 };
        let best = Infinity;
        this.sw.forEach((s, i) => { const d = (s.ctr.x - m.x) ** 2 + (s.ctr.y - m.y) ** 2; if (d < best) { best = d; this.sel = i; } });
        this.init = true;
        this.color = this.adjusted(this.sw[this.sel]);
      }
    }
    weights(p) {
      const [r, y, b] = this.corners;
      const den = (y.y - b.y) * (r.x - b.x) + (b.x - y.x) * (r.y - b.y);
      const wr = ((y.y - b.y) * (p.x - b.x) + (b.x - y.x) * (p.y - b.y)) / den;
      const wy = ((b.y - r.y) * (p.x - b.x) + (r.x - b.x) * (p.y - b.y)) / den;
      return [wr, wy, 1 - wr - wy];
    }
    add(a, b, c) {
      const ctr = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
      const [t, l, r] = this.weights(ctr);
      const q = { x: l, y: r };
      this.sw.push({ a, b, c, ctr, ryb: mixWedges(q, P0, RYB, RYB.m), cmy: mixWedges(q, P0, CMY, CMY.m),
        mix: 1 - Math.max(t, l, r), k: clamp(3 * Math.min(t, l, r), 0, 1) });
    }
    pigment(s) {
      const base = this.cmy ? s.cmy : s.ryb;
      if (!this.sub) return base;
      const refl = this.cmy ? 1 - 0.14 * s.mix - 0.52 * s.k : 1 - 0.55 * s.mix;
      return rgb(base.r * refl, base.g * refl, base.b * refl);
    }
    bright(c) {
      const pos = this.bStep / (STEPS - 1);
      if (pos <= 0.5) { const a = pos * 2; return rgb(255 + (c.r - 255) * a, 255 + (c.g - 255) * a, 255 + (c.b - 255) * a); }
      const d = (1 - pos) * 2; return rgb(c.r * d, c.g * d, c.b * d);
    }
    static sat(c, amt) { const gr = c.r * 0.299 + c.g * 0.587 + c.b * 0.114; return rgb(gr + (c.r - gr) * amt, gr + (c.g - gr) * amt, gr + (c.b - gr) * amt); }
    adjusted(s) { return this.bright(PainterPad.sat(this.pigment(s), this.sStep / (STEPS - 1))); }
    setToggles(cmy, sub) {
      this.cmy = cmy; this.sub = sub;
      this.color = this.adjusted(this.sw[this.sel]);
      if (this.onPreview) this.onPreview(this.color);
      this.draw();
    }
    draw() {
      const ctx = this.ctx; if (!ctx) return;
      ctx.clearRect(0, 0, this.W, this.H);
      const [R, Y, B] = this.corners;
      ctx.save(); ctx.beginPath(); ctx.moveTo(R.x, R.y); ctx.lineTo(Y.x, Y.y); ctx.lineTo(B.x, B.y); ctx.closePath(); ctx.clip();
      ctx.lineWidth = 0.9; ctx.lineJoin = 'round';
      for (const s of this.sw) {
        const col = css(this.adjusted(s));
        ctx.fillStyle = col; ctx.strokeStyle = col;
        ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.lineTo(s.c.x, s.c.y); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
      const bh = this.bB.h / STEPS, sh = this.sB.h / STEPS, pig = this.pigment(this.sw[this.sel]);
      for (let i = 0; i < STEPS; i++) {
        const gr = 255 - Math.floor(i * 255 / (STEPS - 1));
        ctx.fillStyle = `rgb(${gr},${gr},${gr})`; ctx.fillRect(this.bB.x, this.bB.y + i * bh, this.bB.w, bh + 0.5);
        ctx.fillStyle = css(this.bright(PainterPad.sat(pig, 1 - i / (STEPS - 1)))); ctx.fillRect(this.sB.x, this.sB.y + i * sh, this.sB.w, sh + 0.5);
      }
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.strokeRect(this.bB.x - 2, this.bB.y + this.bStep * bh, this.bB.w + 4, bh);
      ctx.strokeRect(this.sB.x - 2, this.sB.y + (STEPS - 1 - this.sStep) * sh, this.sB.w + 4, sh);
      ctx.fillStyle = 'rgb(205,205,205)'; ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText('B', this.bB.x + this.bB.w / 2, this.bB.y - 16);
      ctx.fillText('S', this.sB.x + this.sB.w / 2, this.sB.y - 16);
      const c = this.sw[this.sel].ctr;
      ctx.beginPath(); ctx.arc(c.x, c.y, 6, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.157)'; ctx.fill(); ctx.stroke();
    }
    setFrom(x, y) {
      const ps = this.sel, pb = this.bStep, pss = this.sStep;
      const inR = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      if (inR(this.tri)) {
        let best = Infinity;
        this.sw.forEach((s, i) => { const d = (s.ctr.x - x) ** 2 + (s.ctr.y - y) ** 2; if (d < best) { best = d; this.sel = i; } });
      } else if (inR(this.bB)) this.bStep = clamp(Math.floor((y - this.bB.y) / (this.bB.h / STEPS)), 0, STEPS - 1);
      else if (inR(this.sB)) this.sStep = STEPS - 1 - clamp(Math.floor((y - this.sB.y) / (this.sB.h / STEPS)), 0, STEPS - 1);
      else return;
      if (ps === this.sel && pb === this.bStep && pss === this.sStep) return;
      this.color = this.adjusted(this.sw[this.sel]);
      if (this.onPreview) this.onPreview(this.color);
      this.draw();
    }
  }

  class PainterWindow {
    constructor() {
      this.win = makeWindow('painter');
      this.win.innerHTML = '<div class="p-head"><span class="p-title">PAINTER 2</span><button class="tog" data-k="cmy" aria-pressed="false" title="Cyan, magenta, yellow primaries">CMY</button><button class="tog" data-k="sub" aria-pressed="false" title="Darker subtractive mix">Pigment test</button><button class="p-x" aria-label="Close Painter 2">×</button></div><canvas class="p-pad"></canvas>';
      this.pad = new PainterPad(this.win.querySelector('.p-pad'));
      attachDrag(this.win.querySelector('.p-title'), this.win);
      this.win.querySelectorAll('.tog').forEach((b) => b.addEventListener('click', () => {
        b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
        const on = (k) => this.win.querySelector(`.tog[data-k=${k}]`).getAttribute('aria-pressed') === 'true';
        this.pad.setToggles(on('cmy'), on('sub'));
      }));
      this.win.querySelector('.p-x').addEventListener('click', () => this.close());
      this.preview = makeWindow('p-prev');
      this.preview.title = 'Drag to move · double-tap to close';
      attachDrag(this.preview, this.preview, { onDoubleTap: () => { this.preview.hidden = true; } });
      this.pad.onPreview = (c) => { this.preview.style.background = css(c); };
      this.onChange = null;
      this.pad.onChange = (c) => { if (this.onChange) this.onChange(c); };
      this.sized = 0;
    }
    get visible() { return !this.win.hidden; }
    open() {
      if (this.visible) { this.win.style.zIndex = ++zTop; return; }
      this.win.hidden = false; this.win.style.zIndex = ++zTop;
      this.fit();
      centerWindow(this.win);
      this.preview.hidden = false; this.preview.style.zIndex = ++zTop;
      this.preview.style.background = css(this.pad.color);
      this.preview.style.left = Math.max(8, this.win.offsetLeft - 88 - 12) + 'px';
      this.preview.style.top = this.win.offsetTop + 40 + 'px';
      clampWindow(this.preview);
    }
    fit() { // 390 x 390 window, smaller only if the screen is narrower
      const s = Math.min(390, innerWidth - 16, innerHeight - 16);
      if (s === this.sized) return;
      this.sized = s;
      this.win.style.width = this.win.style.height = s + 'px';
      this.pad.resize(s - 14, s - 34 - 14);
    }
    close() { this.win.hidden = true; this.preview.hidden = true; }
  }

  // ---------- background picker: colored hue ring + SV square with comparison loupe (ColorPickerWindow) ----------
  const SIZES = [[310, 130, 98, 134, 'Mini'], [390, 170, 128, 176, 'Small'], [470, 205, 154, 210, 'Large']];
  class BgPicker {
    constructor() {
      this.win = makeWindow('bgp');
      this.win.innerHTML = '<canvas class="bg-pad"></canvas><div class="bg-move" title="Drag to move color picker"></div><button class="bg-size">Mini</button><button class="bg-x" aria-label="Close color picker">×</button>';
      this.cv = this.win.querySelector('.bg-pad');
      this.move = this.win.querySelector('.bg-move');
      this.sizeBtn = this.win.querySelector('.bg-size');
      attachDrag(this.move, this.win);
      this.win.querySelector('.bg-x').addEventListener('click', () => this.close());
      this.sizeBtn.addEventListener('click', () => this.setSize((this.mode + 1) % 3));
      this.hsv = { h: 0, s: 0, v: 0 }; this.sel = rgb(0, 0, 0); this.base = this.sel;
      this.tracking = false; this.onRing = false; this.ptr = { x: 0, y: 0 };
      this.onChange = null; this.mode = 0;
      track(this.cv, (x, y) => { this.ptr = { x, y }; this.onRing = this.inRing(x, y); this.tracking = false; this.mv(x, y); },
        (x, y) => this.mv(x, y),
        (x, y) => { if (this.tracking) this.mv(x, y); this.tracking = false; if (this.onChange) this.onChange(this.sel); this.draw(); });
    }
    get visible() { return !this.win.hidden; }
    open(color) {
      this.win.hidden = false; this.win.style.zIndex = ++zTop;
      this.base = { ...color }; this.setColorFromCanvas(color);
      this.setSize(this.mode); centerWindow(this.win);
    }
    close() { this.win.hidden = true; }
    setSize(m) {
      this.mode = m;
      const [d, o, i, sq, label] = SIZES[m];
      this.D = d; this.outer = o; this.inner = i; this.sq = sq;
      this.win.style.width = this.win.style.height = d + 'px';
      this.sizeBtn.textContent = label;
      this.ctx = hiDpiCanvas(this.cv, d, d);
      this.ringImg = null; this.makeRing(); this.makeSquare(); this.draw(); clampWindow(this.win);
    }
    setColorFromCanvas(c) { this.hsv = toHsv(c); this.makeSquare(); this.sel = { ...c }; this.move.style.background = css(c); this.draw(); }
    makeRing() {
      const dpr = devicePixelRatio || 1, n = Math.round(this.outer * 2 * dpr), c = n / 2, oi = this.inner * dpr, oo = this.outer * dpr;
      const cv = document.createElement('canvas'); cv.width = cv.height = n;
      const x2 = cv.getContext('2d'), im = x2.createImageData(n, n), u = new Uint32Array(im.data.buffer);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const dx = x + 0.5 - c, dy = y + 0.5 - c, d2 = dx * dx + dy * dy;
        if (d2 < oi * oi || d2 > oo * oo) continue;
        const col = hsvB((Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2), 1, 1);
        u[y * n + x] = (0xff000000 | (col.b << 16) | (col.g << 8) | col.r) >>> 0;
      }
      x2.putImageData(im, 0, 0); this.ringImg = cv;
    }
    makeSquare() {
      if (!this.sq) return;
      const dpr = devicePixelRatio || 1, n = Math.round(this.sq * dpr);
      if (!this.sqImg || this.sqImg.width !== n) { this.sqImg = document.createElement('canvas'); this.sqImg.width = this.sqImg.height = n; }
      const x2 = this.sqImg.getContext('2d'), im = x2.createImageData(n, n), u = new Uint32Array(im.data.buffer);
      const p = hsvB(this.hsv.h, 1, 1), hr = p.r / 255, hg = p.g / 255, hb = p.b / 255, inv = 1 / Math.max(1, n - 1);
      for (let y = 0; y < n; y++) {
        const v = (1 - y * inv) * 255;
        for (let x = 0; x < n; x++) {
          const s = x * inv, o = 1 - s;
          u[y * n + x] = (0xff000000 | (((v * (o + s * hb) + 0.5) | 0) << 16) | (((v * (o + s * hg) + 0.5) | 0) << 8) | ((v * (o + s * hr) + 0.5) | 0)) >>> 0;
        }
      }
      x2.putImageData(im, 0, 0);
      this.sel = hsvB(this.hsv.h, this.hsv.s, this.hsv.v);
    }
    get sqRect() { const c = this.D / 2; return { x: c - this.sq / 2, y: c - this.sq / 2, w: this.sq, h: this.sq }; }
    draw() {
      const ctx = this.ctx; if (!ctx) return;
      const D = this.D, c = D / 2, r = this.sqRect;
      ctx.clearRect(0, 0, D, D);
      ctx.fillStyle = 'rgb(37,37,37)'; ctx.beginPath(); ctx.arc(c, c, c, 0, Math.PI * 2); ctx.fill();
      if (this.ringImg) ctx.drawImage(this.ringImg, c - this.outer, c - this.outer, this.outer * 2, this.outer * 2);
      ctx.strokeStyle = 'rgb(105,105,105)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(c, c, this.outer, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(c, c, this.inner, 0, Math.PI * 2); ctx.stroke();
      const a = this.hsv.h * Math.PI * 2 - Math.PI / 2, m = (this.outer + this.inner) / 2;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(c + Math.cos(a) * m, c + Math.sin(a) * m, 9, 0, Math.PI * 2); ctx.stroke();
      if (this.sqImg) ctx.drawImage(this.sqImg, r.x, r.y, r.w, r.h);
      ctx.strokeStyle = 'rgb(235,235,235)'; ctx.lineWidth = 1; ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(r.x + this.hsv.s * r.w, r.y + r.h - this.hsv.v * r.h, 8, 0, Math.PI * 2); ctx.stroke();
      if (this.tracking) this.drawLoupe();
    }
    drawLoupe() {
      const ctx = this.ctx, L = 164, D = this.D, p = this.ptr;
      let x = p.x + 56, y = p.y - L - 46;
      if (x + L > D - 8) x = p.x - L - 56;
      if (y < 8) y = p.y + 52;
      x = clamp(x, 8, D - L - 8); y = clamp(y, 8, D - L - 8);
      ctx.save(); ctx.beginPath(); ctx.arc(x + L / 2, y + L / 2, L / 2, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = css(this.base); ctx.fillRect(x, y, L / 2, L);
      ctx.fillStyle = css(this.sel); ctx.fillRect(x + L / 2, y, L / 2, L);
      ctx.restore();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x + L / 2, y + L / 2, L / 2, 0, Math.PI * 2); ctx.stroke();
    }
    inRing(x, y) {
      const r = this.sqRect;
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return false;
      return Math.hypot(x - this.D / 2, y - this.D / 2) >= this.inner - 6;
    }
    mv(x, y) {
      this.ptr = { x, y }; this.tracking = true;
      const c = this.D / 2;
      if (this.onRing) { this.hsv.h = (Math.atan2(y - c, x - c) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2); this.makeSquare(); }
      else {
        const r = this.sqRect;
        this.hsv.s = clamp((x - r.x) / r.w, 0, 1); this.hsv.v = clamp(1 - (y - r.y) / r.h, 0, 1);
        this.sel = hsvB(this.hsv.h, this.hsv.s, this.hsv.v);
      }
      this.draw();
    }
  }

  Object.assign(window.SP, { AltPicker, PainterWindow, BgPicker, clampWindow, attachDrag, css, same, rgb });
})();
