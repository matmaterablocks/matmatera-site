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

  // Immediate first-contact tap for floating chrome buttons (keeps keyboard click working without double-firing).
  function onTap(el, fn) {
    let lastDown = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      lastDown = performance.now();
      e.preventDefault();
      e.stopPropagation();
      fn(e);
    });
    el.addEventListener('click', (e) => {
      if (performance.now() - lastDown < 450) return;
      fn(e);
    });
  }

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
    const l = clamp(parseFloat(el.style.left) || 0, 8 - Math.max(0, w - vw + 16), Math.max(8, vw - w - 8));
    const t = clamp(parseFloat(el.style.top) || 0, 8 - Math.max(0, h - vh + 16), Math.max(8, vh - h - 8));
    el.style.left = l + 'px'; el.style.top = t + 'px';
  }
  function centerWindow(el) {
    el.style.left = (innerWidth - el.offsetWidth) / 2 + 'px';
    el.style.top = (innerHeight - el.offsetHeight) / 2 + 'px';
    clampWindow(el);
  }
  // Drags the window by a handle (TouchWindowDrag.cs), keeping it clamped on screen.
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

  function applyPreviewShape(el, shape) {
    el.classList.toggle('prev-circle', shape === 1);
    el.classList.toggle('prev-diamond', shape === 2);
  }

  // ---------- default picker: minimal hue ring + SV square (AlternateColorPickerWindow) ----------
  class AltPicker {
    constructor() {
      this.win = makeWindow('alt');
      this.win.innerHTML = '<div class="alt-prev" title="Drag to move picker"></div><canvas class="alt-pad"></canvas><button class="alt-x" aria-label="Minimize color picker" title="Minimize color picker">−</button>';
      this.prev = this.win.querySelector('.alt-prev');
      this.cv = this.win.querySelector('.alt-pad');
      onTap(this.win.querySelector('.alt-x'), () => this.close());
      attachDrag(this.prev, this.win);
      this.hsv = { h: 0, s: 0, v: 0 }; this.color = { r: 0, g: 0, b: 0 };
      this.ring = false; this.region = 0; // 0 none, 1 ring, 2 square
      this.scale = 1;
      this.prevShape = 0;
      this.prevScale = 1;
      this.onChange = null; this.onClose = null;
      track(this.cv, (x, y) => this.start(x, y), (x, y) => this.setFrom(x, y), () => { if (this.onChange) this.onChange(this.color); });
      this.setScale(1);
    }
    get visible() { return !this.win.hidden; }
    setScale(s) {
      this.scale = s;
      const S = 220 * s;
      this.win.style.width = 260 * s + 'px';
      this.updatePreview();
      this.ctx = hiDpiCanvas(this.cv, S, S);
      this.draw();
      clampWindow(this.win);
    }
    setPreviewStyle(shape, scale) {
      this.prevShape = shape | 0;
      this.prevScale = clamp(+scale || 1, 0.5, 1.25);
      this.updatePreview();
      clampWindow(this.win);
    }
    updatePreview() {
      const sz = Math.round(98 * this.scale * this.prevScale);
      this.prev.style.width = this.prev.style.height = sz + 'px';
      applyPreviewShape(this.prev, this.prevShape);
    }
    open(color) { this.win.hidden = false; this.win.style.zIndex = ++zTop; this.setColor(color); centerWindow(this.win); }
    activate() { clampWindow(this.win); this.win.style.zIndex = ++zTop; }
    close() { if (this.win.hidden) return; this.win.hidden = true; if (this.onClose) this.onClose(); }
    setColor(c) { this.color = { ...c }; this.hsv = toHsv(c, this.hsv); this.prev.style.background = css(c); this.draw(); }
    geom() { const s = this.scale, S = 220 * s; return { cx: S / 2, cy: S / 2, outer: 104 * s, inner: 78.4 * s, box: 107.2 * s }; }
    draw() {
      const ctx = this.ctx, g = this.geom(), S = 220 * this.scale;
      ctx.clearRect(0, 0, S, S);
      ctx.fillStyle = 'rgba(170,170,170,0.086)';
      ctx.beginPath(); ctx.arc(g.cx, g.cy, g.outer, 0, Math.PI * 2); ctx.fill();
      const span = 13 * Math.PI / 180, inset = 2 * this.scale;
      const wedge = (a, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(g.cx, g.cy, g.outer - inset, a - span, a + span); ctx.arc(g.cx, g.cy, g.inner + inset, a + span, a - span, true); ctx.closePath(); ctx.fill(); };
      wedge(-Math.PI / 2, 'rgba(225,65,65,0.345)');
      wedge(Math.PI / 6, 'rgba(65,200,85,0.345)');
      wedge(5 * Math.PI / 6, 'rgba(70,125,235,0.373)');
      const guide = 'rgba(235,235,235,0.188)', active = 'rgba(245,245,245,0.463)';
      const ring = (r, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(g.cx, g.cy, r, 0, Math.PI * 2); ctx.stroke(); };
      if (this.region === 1) { ring(g.outer, active, 1.35); ring(g.inner, active, 1.35); } else ring(g.outer, guide, 1);
      ctx.strokeStyle = this.region === 2 ? active : guide; ctx.lineWidth = this.region === 2 ? 1.35 : 1;
      ctx.strokeRect(g.cx - g.box / 2, g.cy - g.box / 2, g.box, g.box);
      const ha = this.hsv.h * Math.PI * 2 - Math.PI / 2, mid = (g.inner + g.outer) / 2;
      this.mark(g.cx + Math.cos(ha) * mid, g.cy + Math.sin(ha) * mid);
      this.mark(g.cx - g.box / 2 + this.hsv.s * g.box, g.cy + g.box / 2 - this.hsv.v * g.box);
    }
    mark(x, y) {
      const ctx = this.ctx, r = Math.max(4.5, 6 * this.scale);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(25,25,25,0.275)'; ctx.fill();
      ctx.strokeStyle = 'rgba(248,248,248,0.714)'; ctx.lineWidth = 1.75; ctx.stroke();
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

  // ---------- Painter 2: smooth continuous RYB / CMY pigment triangle (PainterTwoColorPad) ----------
  const SIDE_COS = 0.8944271909999159; // 2 / sqrt(5) for isosceles triangle of width == height
  function mixSixWedge(wT, wL, wR, tR, tG, tB, lR, lG, lB, rR, rG, rB, tlR, tlG, tlB, lrR, lrG, lrB, rtR, rtG, rtB, cR, cG, cB) {
    let a, b, c, pR, pG, pB, mR, mG, mB;
    if (wT >= wL && wT >= wR) {
      a = wT; pR = tR; pG = tG; pB = tB;
      if (wL >= wR) { b = wL; c = wR; mR = tlR; mG = tlG; mB = tlB; }
      else { b = wR; c = wL; mR = rtR; mG = rtG; mB = rtB; }
    } else if (wL >= wT && wL >= wR) {
      a = wL; pR = lR; pG = lG; pB = lB;
      if (wT >= wR) { b = wT; c = wR; mR = tlR; mG = tlG; mB = tlB; }
      else { b = wR; c = wT; mR = lrR; mG = lrG; mB = lrB; }
    } else {
      a = wR; pR = rR; pG = rG; pB = rB;
      if (wL >= wT) { b = wL; c = wT; mR = lrR; mG = lrG; mB = lrB; }
      else { b = wT; c = wL; mR = rtR; mG = rtG; mB = rtB; }
    }
    const alpha = a - b, beta = 2 * (b - c), gamma = 3 * c;
    return rgb(pR * alpha + mR * beta + cR * gamma, pG * alpha + mG * beta + cG * gamma, pB * alpha + mB * beta + cB * gamma);
  }

  class PainterPad {
    constructor(cv) {
      this.cv = cv;
      this.wTop = 1 / 3; this.wLeft = 1 / 3; this.wRight = 1 / 3;
      this.brightness = 0.5; // 0 = white (top), 0.5 = pure pigment, 1 = black (bottom)
      this.saturation = 1.0; // 1 = full color (top), 0 = gray (bottom)
      this.sub = false; this.cmy = false;
      this.zone = 0; // 0 none, 1 triangle, 2 brightness, 3 saturation
      this.triImg = null; this.triDirty = true;
      this.color = this.adjusted(this.wTop, this.wLeft, this.wRight);
      this.onPreview = null; this.onChange = null;
      track(cv,
        (x, y) => this.beginZone(x, y),
        (x, y) => this.updateFrom(x, y),
        (x, y) => { this.updateFrom(x, y); this.zone = 0; if (this.onChange) this.onChange(this.color); });
    }
    resize(w, h) { this.W = w; this.H = h; this.ctx = hiDpiCanvas(this.cv, w, h); this.build(); this.draw(); }
    build() {
      const W = this.W, H = this.H;
      const bar = Math.max(20, Math.min(28, W * 0.075)), gap = Math.max(7, Math.min(12, W * 0.03));
      const size = Math.max(32, Math.min(H - 24, W - 2 * (bar + gap) - 8));
      const gl = (W - (size + 2 * (bar + gap))) / 2, top = (H - size) / 2 + 6, left = gl + bar + gap;
      this.tri = { x: left, y: top, w: size, h: size };
      this.bB = { x: gl, y: top, w: bar, h: size };
      this.sB = { x: left + size + gap, y: top, w: bar, h: size };
      this.triDirty = true;
    }
    pigment(wT, wL, wR) {
      const base = this.cmy
        ? mixSixWedge(wT, wL, wR, 255, 0, 255, 255, 255, 0, 0, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255, 115, 115, 115)
        : mixSixWedge(wT, wL, wR, 239, 32, 32, 255, 222, 26, 35, 75, 220, 229, 112, 23, 48, 139, 62, 116, 66, 156, 139, 69, 19);
      if (!this.sub) return base;
      const mix = 1 - Math.max(wT, wL, wR);
      const k = clamp(3 * Math.min(wT, wL, wR), 0, 1);
      const refl = this.cmy ? 1 - 0.14 * mix - 0.52 * k : 1 - 0.55 * mix;
      return rgb(base.r * refl, base.g * refl, base.b * refl);
    }
    bright(c) {
      if (this.brightness <= 0.5) {
        const a = this.brightness * 2;
        return rgb(255 + (c.r - 255) * a, 255 + (c.g - 255) * a, 255 + (c.b - 255) * a);
      }
      const d = (1 - this.brightness) * 2;
      return rgb(c.r * d, c.g * d, c.b * d);
    }
    static sat(c, amt) {
      const gr = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
      return rgb(gr + (c.r - gr) * amt, gr + (c.g - gr) * amt, gr + (c.b - gr) * amt);
    }
    adjusted(wT, wL, wR) { return this.bright(PainterPad.sat(this.pigment(wT, wL, wR), this.saturation)); }
    setToggles(cmy, sub) {
      if (this.cmy === cmy && this.sub === sub) return;
      this.cmy = cmy; this.sub = sub;
      this.triDirty = true;
      this.color = this.adjusted(this.wTop, this.wLeft, this.wRight);
      if (this.onPreview) this.onPreview(this.color);
      this.draw();
    }
    ensureTriangleBitmap() {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const n = clamp(Math.ceil(this.tri.w * dpr), 64, 480);
      if (!this.triDirty && this.triImg && this.triImg.width === n) return;
      if (!this.triImg || this.triImg.width !== n) {
        this.triImg = document.createElement('canvas');
        this.triImg.width = this.triImg.height = n;
      }
      const x2 = this.triImg.getContext('2d');
      const im = x2.createImageData(n, n);
      const d = im.data;
      const inv = 1 / n;
      for (let py = 0; py < n; py++) {
        const ny = (py + 0.5) * inv;
        const t = clamp(ny, 0, 1);
        const halfW = 0.5 * t;
        const distTB = Math.max(-ny * n, (ny - 1) * n);
        const rowOff = py * n * 4;
        for (let px = 0; px < n; px++) {
          const nx = (px + 0.5) * inv;
          const distSide = (Math.abs(nx - 0.5) - halfW) * n * SIDE_COS;
          const sd = Math.max(distSide, distTB);
          const off = rowOff + px * 4;
          if (sd >= 0.75) { d[off + 3] = 0; continue; }
          const u = t > 1e-6 ? clamp((nx - (0.5 - halfW)) / t, 0, 1) : 0.5;
          const c = this.adjusted(1 - t, t * (1 - u), t * u);
          d[off] = c.r; d[off + 1] = c.g; d[off + 2] = c.b;
          d[off + 3] = sd <= -0.75 ? 255 : Math.round(clamp(0.5 - sd / 1.5, 0, 1) * 255);
        }
      }
      x2.putImageData(im, 0, 0);
      this.triDirty = false;
    }
    draw() {
      const ctx = this.ctx; if (!ctx || !this.tri) return;
      ctx.clearRect(0, 0, this.W, this.H);
      this.ensureTriangleBitmap();
      if (this.triImg) ctx.drawImage(this.triImg, this.tri.x, this.tri.y, this.tri.w, this.tri.h);

      // Smooth continuous Brightness strip
      const bGrad = ctx.createLinearGradient(0, this.bB.y, 0, this.bB.y + this.bB.h);
      bGrad.addColorStop(0, '#fff'); bGrad.addColorStop(1, '#000');
      ctx.fillStyle = bGrad; ctx.fillRect(this.bB.x, this.bB.y, this.bB.w, this.bB.h);
      ctx.strokeStyle = 'rgba(235,235,235,0.22)'; ctx.lineWidth = 1;
      ctx.strokeRect(this.bB.x, this.bB.y, this.bB.w, this.bB.h);

      // Smooth continuous Saturation strip
      const pig = this.pigment(this.wTop, this.wLeft, this.wRight);
      const sGrad = ctx.createLinearGradient(0, this.sB.y, 0, this.sB.y + this.sB.h);
      sGrad.addColorStop(0, css(this.bright(pig)));
      sGrad.addColorStop(1, css(this.bright(PainterPad.sat(pig, 0))));
      ctx.fillStyle = sGrad; ctx.fillRect(this.sB.x, this.sB.y, this.sB.w, this.sB.h);
      ctx.strokeRect(this.sB.x, this.sB.y, this.sB.w, this.sB.h);

      // Strip markers
      ctx.strokeStyle = 'rgba(248,248,248,0.80)'; ctx.lineWidth = 1.75;
      const mh = 8;
      const by = this.bB.y + this.brightness * this.bB.h;
      const sy = this.sB.y + (1 - this.saturation) * this.sB.h;
      ctx.strokeRect(this.bB.x - 2, by - mh / 2, this.bB.w + 4, mh);
      ctx.strokeRect(this.sB.x - 2, sy - mh / 2, this.sB.w + 4, mh);

      // Labels
      ctx.fillStyle = 'rgb(205,205,205)'; ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText('B', this.bB.x + this.bB.w / 2, this.bB.y - 16);
      ctx.fillText('S', this.sB.x + this.sB.w / 2, this.sB.y - 16);

      // Selection circle inside triangle
      const topX = this.tri.x + this.tri.w * 0.5, topY = this.tri.y;
      const leftX = this.tri.x, bottomY = this.tri.y + this.tri.h, rightX = this.tri.x + this.tri.w;
      const sx = topX * this.wTop + leftX * this.wLeft + rightX * this.wRight;
      const syPt = topY * this.wTop + bottomY * (this.wLeft + this.wRight);
      ctx.beginPath(); ctx.arc(sx, syPt, 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20,20,20,0.255)'; ctx.fill();
      ctx.strokeStyle = 'rgba(248,248,248,0.80)'; ctx.lineWidth = 1.75; ctx.stroke();
    }
    beginZone(x, y) {
      const hit = (r, px, py) => x >= r.x - px && x <= r.x + r.w + px && y >= r.y - py && y <= r.y + r.h + py;
      if (hit(this.bB, 5, 6)) this.zone = 2;
      else if (hit(this.sB, 5, 6)) this.zone = 3;
      else if (hit(this.tri, 6, 6)) this.zone = 1;
      else this.zone = 0;
      this.updateFrom(x, y);
    }
    updateFrom(x, y) {
      if (this.zone === 1) {
        const t = clamp((y - this.tri.y) / Math.max(1, this.tri.h), 0, 1);
        const halfSpan = t * (this.tri.w * 0.5);
        const cx = this.tri.x + this.tri.w * 0.5;
        const u = halfSpan > 1e-6 ? clamp((x - (cx - halfSpan)) / (2 * halfSpan), 0, 1) : 0.5;
        this.wTop = 1 - t; this.wLeft = t * (1 - u); this.wRight = t * u;
      } else if (this.zone === 2) {
        const nb = clamp((y - this.bB.y) / Math.max(1, this.bB.h), 0, 1);
        if (Math.abs(nb - this.brightness) > 1e-4) { this.brightness = nb; this.triDirty = true; }
      } else if (this.zone === 3) {
        const ns = 1 - clamp((y - this.sB.y) / Math.max(1, this.sB.h), 0, 1);
        if (Math.abs(ns - this.saturation) > 1e-4) { this.saturation = ns; this.triDirty = true; }
      } else return;
      this.color = this.adjusted(this.wTop, this.wLeft, this.wRight);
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
      this.win.querySelectorAll('.tog').forEach((b) => onTap(b, () => {
        b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
        const on = (k) => this.win.querySelector(`.tog[data-k=${k}]`).getAttribute('aria-pressed') === 'true';
        this.pad.setToggles(on('cmy'), on('sub'));
      }));
      onTap(this.win.querySelector('.p-x'), () => this.close());
      this.preview = makeWindow('p-prev');
      this.preview.title = 'Drag to move · double-tap to close';
      attachDrag(this.preview, this.preview, { onDoubleTap: () => { this.preview.hidden = true; } });
      this.pad.onPreview = (c) => { this.preview.style.background = css(c); };
      this.onChange = null;
      this.pad.onChange = (c) => { if (this.onChange) this.onChange(c); };
      this.sized = 0;
      this.prevSize = 88;
    }
    get visible() { return !this.win.hidden; }
    setPreviewStyle(shape, scale) {
      this.prevSize = Math.round(88 * clamp(+scale || 1, 0.5, 1.25));
      this.preview.style.width = this.preview.style.height = this.prevSize + 'px';
      applyPreviewShape(this.preview, shape | 0);
      clampWindow(this.preview);
    }
    open() {
      if (this.visible) {
        clampWindow(this.win);
        this.win.style.zIndex = ++zTop;
        if (!this.preview.hidden) { clampWindow(this.preview); this.preview.style.zIndex = ++zTop; }
        return;
      }
      this.win.hidden = false; this.win.style.zIndex = ++zTop;
      this.fit();
      centerWindow(this.win);
      this.preview.hidden = false; this.preview.style.zIndex = ++zTop;
      this.preview.style.background = css(this.pad.color);
      let pLeft = this.win.offsetLeft - this.prevSize - 12;
      if (pLeft < 8) pLeft = this.win.offsetLeft + this.win.offsetWidth + 12;
      this.preview.style.left = pLeft + 'px';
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
      onTap(this.win.querySelector('.bg-x'), () => this.close());
      onTap(this.sizeBtn, () => this.setSize((this.mode + 1) % 3));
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

  Object.assign(window.SP, { AltPicker, PainterWindow, BgPicker, clampWindow, attachDrag, onTap, css, same, rgb });
})();
