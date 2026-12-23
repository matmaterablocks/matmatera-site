// SurfacePaint web: painting engine, ported from CanvasView.cs.
// One RGBA pixel buffer at the exact canvas size, 64 x 64 tile undo (10 steps),
// stamp-based brushes (Round, Tattoo Inker, Angled Square) with per-stroke opacity.
'use strict';
(function () {
  const TILE = 64, SHIFT = 6, TILE_PX = TILE * TILE, MAX_UNDO = 10, POOL_MAX = 256;
  const GS = 128, GMASK = 127, GSHIFT = 7;
  const AS_ASPECT = 0.65, D2R = Math.PI / 180;
  const AS_COS = Math.cos(35 * D2R), AS_SIN = Math.sin(35 * D2R);
  const AS_COS_R = Math.cos(-55 * D2R), AS_SIN_R = Math.sin(-55 * D2R);
  const HOLD_MS = 520;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function hashCell(x, y, seed) {
    let v = ((Math.imul(x, 374761393) + Math.imul(y, 668265263)) ^ seed) >>> 0;
    v = Math.imul(v ^ (v >>> 13), 1274126177) >>> 0;
    v = (v ^ (v >>> 16)) >>> 0;
    return (v & 0xffff) / 65535;
  }
  function pnoise(x, y, period, seed) {
    const fx = x * period / GS, fy = y * period / GS;
    let x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
    x0 %= period; y0 %= period;
    const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const n00 = hashCell(x0, y0, seed), n10 = hashCell(x1, y0, seed);
    const n01 = hashCell(x0, y1, seed), n11 = hashCell(x1, y1, seed);
    const a = n00 + (n10 - n00) * sx, b = n01 + (n11 - n01) * sx;
    return a + (b - a) * sy;
  }
  function makeGrain() {
    const lut = new Uint8Array(GS * GS);
    for (let y = 0; y < GS; y++) for (let x = 0; x < GS; x++) {
      const c = pnoise(x, y, 24, 0x9E3779B9) * 0.25 + pnoise(x, y, 48, 0x85EBCA6B) * 0.45 + pnoise(x, y, 96, 0xC2B2AE35) * 0.30;
      lut[(y << GSHIFT) | x] = Math.round(clamp((c - 0.16) / 0.68, 0, 1) * 255);
    }
    return lut;
  }
  const GRAIN = makeGrain();

  // Pixels are stored little-endian RGBA, so a Uint32 reads 0xAABBGGRR.
  const pack = (c) => (0xff000000 | (c.b << 16) | (c.g << 8) | c.r) >>> 0;
  const packRgb = (c) => ((c.b << 16) | (c.g << 8) | c.r) >>> 0;

  class PaintSurface {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { desynchronized: true }) || canvas.getContext('2d');
      this.w = 0; this.h = 0;
      this.img = null; this.px = null;
      this.background = { r: 167, g: 162, b: 173 };
      this.brush = { r: 23, g: 23, b: 23 };
      this.size = 7; this.opacity = 1;
      this.kind = 0;   // 0 Round, 1 Tattoo Inker, 2 Angled Square
      this.edge = 0;   // 0 Hard, 1 Soft
      this.scale = 1; this.rotated = false;
      this.last = null; this.lastR = 0; this.lastP = 1;
      this.tattooIdx = 0;
      this.undo = []; this.active = null; this.activeCov = []; this.pool = [];
      this.tilesX = 0; this.tilesY = 0; this.tileSlot = new Int32Array(0);
      this.dirty = false; this.dl = 0; this.dt = 0; this.dr = 0; this.db = 0;
      this.flushQueued = false;
      // contact / long-press state
      this.holdTimer = 0; this.pending = false; this.loupe = false;
      this.cStart = null; this.cR = 0; this.cP = 1; this.eye = null;
      this.onColorPicked = null; this.onPaintingStarted = null; this.onLoupe = null; this.onStrokeDone = null;
    }

    // ---- canvas lifecycle ----
    setDimensions(w, h) {
      this.discardActive(); this.undo = [];
      this.alloc(w, h);
      this.px.fill(pack(this.background));
      this.markAll();
    }
    loadImageData(data) {
      this.discardActive(); this.undo = [];
      this.alloc(data.width, data.height);
      this.img.data.set(data.data);
      this.last = null;
      this.markAll();
    }
    alloc(w, h) {
      this.w = w; this.h = h;
      this.canvas.width = w; this.canvas.height = h;
      this.img = new ImageData(w, h);
      this.px = new Uint32Array(this.img.data.buffer);
      this.tilesX = (w + TILE - 1) >> SHIFT; this.tilesY = (h + TILE - 1) >> SHIFT;
      this.tileSlot = new Int32Array(this.tilesX * this.tilesY).fill(-1);
    }
    markAll() { this.addDirty(0, 0, this.w - 1, this.h - 1); this.flush(); }
    addDirty(l, t, r, b) {
      if (!this.dirty) { this.dl = l; this.dt = t; this.dr = r; this.db = b; this.dirty = true; }
      else { if (l < this.dl) this.dl = l; if (t < this.dt) this.dt = t; if (r > this.dr) this.dr = r; if (b > this.db) this.db = b; }
      if (!this.flushQueued) { this.flushQueued = true; requestAnimationFrame(() => this.flush()); }
    }
    flush() {
      this.flushQueued = false;
      if (!this.dirty || !this.img) return;
      this.dirty = false;
      this.ctx.putImageData(this.img, 0, 0, this.dl, this.dt, this.dr - this.dl + 1, this.db - this.dt + 1);
    }

    setSurface(background, brush) {
      if (background.r !== this.background.r || background.g !== this.background.g || background.b !== this.background.b) this.updateBackground(background);
      this.background = { ...background }; this.brush = { ...brush };
    }
    setBrush(size, opacity) { this.size = clamp(size, 1, 512); this.opacity = clamp(opacity, 0.01, 1); }

    updateBackground(next) {
      if (!this.px) return;
      const prev = packRgb(this.background), nv = pack(next), px = this.px, w = this.w, h = this.h;
      let minX = w, minY = h, maxX = -1, maxY = -1;
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          if (((px[row + x] & 0x00ffffff) >>> 0) === prev) {
            px[row + x] = nv;
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX >= minX) this.addDirty(minX, minY, maxX, maxY);
    }

    // ---- undo ----
    get canUndo() { return this.undo.length > 0; }
    doUndo() {
      if (!this.px || !this.undo.length) return false;
      this.restore(this.undo.pop());
      return true;
    }
    restore(stroke) {
      const px = this.px, w = this.w;
      for (const t of stroke.tiles) {
        for (let row = 0; row < t.h; row++) px.set(t.pixels.subarray(row * t.w, row * t.w + t.w), (t.y + row) * w + t.x);
      }
      if (stroke.has) this.addDirty(stroke.minX, stroke.minY, stroke.maxX, stroke.maxY);
    }
    captureTile(tx, ty, idx, stroke) {
      const x = tx << SHIFT, y = ty << SHIFT, w = Math.min(TILE, this.w - x), h = Math.min(TILE, this.h - y);
      const pixels = new Uint32Array(w * h);
      for (let row = 0; row < h; row++) pixels.set(this.px.subarray((y + row) * this.w + x, (y + row) * this.w + x + w), row * w);
      let cov = this.pool.pop();
      if (cov) cov.fill(0, 0, w * h); else cov = new Uint8Array(TILE_PX);
      const slot = stroke.tiles.length;
      stroke.tiles.push({ idx, x, y, w, h, pixels });
      this.activeCov.push(cov);
      this.tileSlot[idx] = slot;
      return slot;
    }
    releaseTracking(stroke) {
      for (const t of stroke.tiles) this.tileSlot[t.idx] = -1;
      for (const c of this.activeCov) if (this.pool.length < POOL_MAX) this.pool.push(c);
      this.activeCov = [];
    }
    finishStroke() {
      const s = this.active;
      if (s) {
        this.releaseTracking(s);
        if (s.tiles.length) {
          if (this.undo.length >= MAX_UNDO) this.undo.shift();
          this.undo.push(s);
          if (this.onStrokeDone) this.onStrokeDone();
        }
      }
      this.active = null;
    }
    discardActive() { if (this.active) { this.releaseTracking(this.active); this.active = null; } }
    // Phone addition: a second finger cancels a stroke already under way and removes its paint.
    revertActive() { if (this.active) { const s = this.active; this.releaseTracking(s); this.active = null; this.restore(s); } }

    // ---- input contact (pressure in 0..1) ----
    radiusFor(p) {
      p = clamp(p, 0, 1);
      if (this.kind === 1) return Math.max(0.55, this.size * (0.10 + Math.pow(p, 1.25) * 0.90) * 0.5);
      return this.size * (0.25 + p * 0.75) * 0.5;
    }
    get defaultPressure() { return this.kind === 1 ? 0.85 : 1.0; }

    beginContact(pt, r, p) {
      this.last = null; this.cStart = pt; this.cR = r; this.cP = p;
      this.pending = true; this.loupe = false;
      clearTimeout(this.holdTimer);
      this.holdTimer = setTimeout(() => {
        if (this.pending) { this.pending = false; this.loupe = true; this.eye = this.cStart; if (this.onLoupe) this.onLoupe(true, this.eye); }
      }, HOLD_MS);
    }
    continueContact(pt, r, p) {
      if (this.loupe) { this.eye = pt; this.pick(pt); if (this.onLoupe) this.onLoupe(true, pt); return; }
      if (this.pending) {
        const dx = pt.x - this.cStart.x, dy = pt.y - this.cStart.y;
        if (Math.sqrt(dx * dx + dy * dy) * this.scale < 12) return;
        clearTimeout(this.holdTimer); this.pending = false;
        this.addPoint(this.cStart.x, this.cStart.y, this.cR, this.cP);
      }
      this.addPoint(pt.x, pt.y, r, p);
    }
    endContact(pt, r, p) {
      clearTimeout(this.holdTimer);
      const wasLoupe = this.loupe;
      if (wasLoupe) { this.eye = pt; this.pick(pt); }
      else {
        if (this.pending) this.addPoint(this.cStart.x, this.cStart.y, this.cR, this.cP);
        this.addPoint(pt.x, pt.y, r, p);
      }
      this.finishStroke();
      this.pending = false; this.loupe = false; this.last = null;
      if (wasLoupe && this.onLoupe) this.onLoupe(false, null);
    }
    cancelContact(revert) {
      clearTimeout(this.holdTimer);
      const wasLoupe = this.loupe;
      this.pending = false; this.loupe = false; this.last = null;
      if (revert) this.revertActive(); else this.discardActive();
      if (wasLoupe && this.onLoupe) this.onLoupe(false, null);
    }
    sample(pt) {
      if (!this.px) return null;
      const v = this.px[clamp(Math.floor(pt.y), 0, this.h - 1) * this.w + clamp(Math.floor(pt.x), 0, this.w - 1)];
      return { r: v & 255, g: (v >>> 8) & 255, b: (v >>> 16) & 255 };
    }
    pick(pt) { const c = this.sample(pt); if (c && this.onColorPicked) this.onColorPicked(c); }

    addPoint(x, y, radius, pressure) {
      if (!this.px) return;
      const start = this.last, sR = this.lastR, sP = this.lastP;
      if (!start) {
        this.discardActive();
        this.active = { tiles: [], has: false, minX: 0, minY: 0, maxX: 0, maxY: 0 };
        if (this.onPaintingStarted) this.onPaintingStarted();
        this.stamp(x, y, radius, pressure);
      } else {
        const dx = x - start.x, dy = y - start.y, dist = Math.sqrt(dx * dx + dy * dy);
        const mr = Math.min(radius, sR);
        const spacing = this.kind === 1 ? Math.max(0.25, mr * 0.22) : this.kind === 2 ? Math.max(0.30, mr * 0.20) : Math.max(0.35, mr * 0.45);
        const count = Math.max(1, Math.ceil(dist / spacing));
        const dr = radius - sR, dp = pressure - sP;
        for (let i = 1; i <= count; i++) {
          const t = i / count;
          this.stamp(start.x + dx * t, start.y + dy * t, sR + dr * t, sP + dp * t);
        }
      }
      this.last = { x, y }; this.lastR = radius; this.lastP = pressure;
    }

    stamp(cx, cy, radius, pressure) {
      const isT = this.kind === 1, isA = this.kind === 2, soft = this.edge === 1;
      const W = this.w, H = this.h, px = this.px;
      const outerRad = radius + 0.5, halfW = radius, halfH = Math.max(0.6, radius * AS_ASPECT);
      const aFeather = soft ? clamp(radius * 0.25, 1.5, 6.0) : 0.9, aInv = 1 / aFeather;
      const cosA = this.rotated ? AS_COS_R : AS_COS, sinA = this.rotated ? AS_SIN_R : AS_SIN;
      let bx, by, cull;
      if (isA) {
        const ac = Math.abs(cosA), as = Math.abs(sinA);
        bx = halfW * ac + halfH * as + aFeather + 1; by = halfW * as + halfH * ac + aFeather + 1;
        const cr = Math.sqrt(halfW * halfW + halfH * halfH) + aFeather; cull = cr * cr;
      } else {
        const br = (soft || isT) ? outerRad : radius; bx = by = br;
        cull = (soft || isT) ? outerRad * outerRad : radius * radius;
      }
      const left = Math.max(0, Math.floor(cx - bx)), top = Math.max(0, Math.floor(cy - by));
      const right = Math.min(W - 1, Math.ceil(cx + bx)), bottom = Math.min(H - 1, Math.ceil(cy + by));
      if (right < left || bottom < top) return;
      this.addDirty(left, top, right, bottom);
      const stroke = this.active;
      if (!stroke.has) { stroke.has = true; stroke.minX = left; stroke.minY = top; stroke.maxX = right; stroke.maxY = bottom; }
      else { if (left < stroke.minX) stroke.minX = left; if (top < stroke.minY) stroke.minY = top; if (right > stroke.maxX) stroke.maxX = right; if (bottom > stroke.maxY) stroke.maxY = bottom; }

      const bR = this.brush.r, bG = this.brush.g, bB = this.brush.b, opaque = pack(this.brush);
      const op = Math.round(this.opacity * 255);
      const r2 = radius * radius, innerRad = Math.max(0, radius - 0.5), innerSq = innerRad * innerRad, outerSq = outerRad * outerRad;
      const tFeather = soft ? Math.max(2.8, outerRad * 0.52) : Math.max(2.2, outerRad * 0.34);
      const tCore = Math.max(0, outerRad - tFeather), tCoreSq = tCore * tCore, tInv = 1 / Math.max(0.5, tFeather);
      const tNoise = soft ? 0.45 : 0.52, tGain = soft ? 1.55 : 1.85;
      const tFlow = (soft ? 0.16 : 0.26) + clamp(pressure, 0, 1) * (soft ? 0.28 : 0.40);
      let offX = 0, offY = 0;
      if (isT) { const i = ++this.tattooIdx; offX = (i * 37) & GMASK; offY = (i * 59) & GMASK; }

      const tx0 = left >> SHIFT, tx1 = right >> SHIFT, ty0 = top >> SHIFT, ty1 = bottom >> SHIFT;
      for (let ty = ty0; ty <= ty1; ty++) {
        const oy = ty << SHIFT, yS = Math.max(top, oy), yE = Math.min(bottom, H - 1, oy + TILE - 1);
        const tdy = clamp(cy, yS + 0.5, yE + 0.5) - cy, tdySq = tdy * tdy;
        for (let tx = tx0; tx <= tx1; tx++) {
          const ox = tx << SHIFT, xS = Math.max(left, ox), xE = Math.min(right, W - 1, ox + TILE - 1);
          const tdx = clamp(cx, xS + 0.5, xE + 0.5) - cx;
          if (tdx * tdx + tdySq > cull) continue;
          const tileW = Math.min(TILE, W - ox), tIdx = ty * this.tilesX + tx;
          let slot = this.tileSlot[tIdx];
          if (slot < 0) slot = this.captureTile(tx, ty, tIdx, stroke);
          const base = stroke.tiles[slot].pixels, cov = this.activeCov[slot];
          for (let y = yS; y <= yE; y++) {
            const dy = y + 0.5 - cy, dySq = dy * dy, dySin = dy * sinA, dyCos = dy * cosA;
            const row = y * W, lRow = (y - oy) * tileW;
            const g1r = ((y + offY) & GMASK) << GSHIFT, g2r = (y & GMASK) << GSHIFT;
            for (let x = xS; x <= xE; x++) {
              const dx = x + 0.5 - cx, li = lRow + (x - ox);
              let fc;
              if (isT) {
                const d2 = dx * dx + dySq;
                if (d2 >= outerSq) continue;
                const old = cov[li];
                if (old >= 255) continue;
                const g = (GRAIN[g2r | (x & GMASK)] * 0.60 + GRAIN[g1r | ((x + offX) & GMASK)] * 0.40) / 255;
                let em;
                if (d2 <= tCoreSq) em = 0.82 + 0.18 * g;
                else {
                  const t = clamp((outerRad - Math.sqrt(d2)) * tInv, 0, 1), sm = t * t * (3 - 2 * t);
                  em = clamp((sm - (1 - g) * tNoise) * tGain, 0, 1);
                  if (em <= 0) continue;
                }
                const sc = (em * tFlow * 255 + 0.5) | 0;
                if (sc <= 0) continue;
                fc = old + Math.floor(((255 - old) * sc + 127) / 255);
                if (fc <= old) continue;
                if (fc > 255) fc = 255;
                cov[li] = fc;
              } else if (isA) {
                const u = Math.abs(dx * cosA + dySin), v = Math.abs(-dx * sinA + dyCos);
                const du = u - halfW, dv = v - halfH;
                if (du >= aFeather || dv >= aFeather) continue;
                let c;
                if (du <= 0 && dv <= 0) c = 255;
                else {
                  const out = (du > 0 && dv > 0) ? Math.sqrt(du * du + dv * dv) : Math.max(du, dv);
                  if (out >= aFeather) continue;
                  c = ((1 - out * aInv) * 255 + 0.5) | 0;
                  if (c <= 0) continue;
                }
                if (c <= cov[li]) continue;
                cov[li] = c; fc = c;
              } else {
                const d2 = dx * dx + dySq;
                let c;
                if (soft) {
                  if (d2 >= outerSq) continue;
                  c = d2 <= innerSq ? 255 : ((outerRad - Math.sqrt(d2)) * 255) | 0;
                  if (c <= 0) continue;
                } else {
                  if (d2 > r2) continue;
                  c = 255;
                }
                if (c <= cov[li]) continue;
                cov[li] = c; fc = c;
              }
              const a = fc === 255 ? op : Math.floor((fc * op + 127) / 255);
              if (a >= 255) px[row + x] = opaque;
              else if (a > 0) {
                const bc = base[li], inv = 255 - a;
                const r = Math.floor(((bc & 255) * inv + bR * a + 127) / 255);
                const gg = Math.floor((((bc >>> 8) & 255) * inv + bG * a + 127) / 255);
                const b = Math.floor((((bc >>> 16) & 255) * inv + bB * a + 127) / 255);
                px[row + x] = (0xff000000 | (b << 16) | (gg << 8) | r) >>> 0;
              }
            }
          }
        }
      }
    }
  }

  window.SP = window.SP || {};
  window.SP.PaintSurface = PaintSurface;
  window.SP.clamp = clamp;
})();
