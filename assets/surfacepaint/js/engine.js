// SurfacePaint web: painting engine, ported from CanvasView.cs.
// One RGBA pixel buffer at the exact canvas size, 64 x 64 tile undo (10 steps),
// stamp-based brushes (Round, Tattoo Inker, Angled Square, Achilles, Achilles Roller) with per-stroke opacity.
'use strict';
(function () {
  const TILE = 64, SHIFT = 6, TILE_PX = TILE * TILE, MAX_UNDO = 20, POOL_MAX = 256;
  const GS = 128, GMASK = 127, GSHIFT = 7;
  const AS_ASPECT = 0.65, D2R = Math.PI / 180;
  const AS_COS = Math.cos(35 * D2R), AS_SIN = Math.sin(35 * D2R);
  const AS_COS_R = Math.cos(-55 * D2R), AS_SIN_R = Math.sin(-55 * D2R);
  const HOLD_MS = 520, LINE_HOLD_MS = 700;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  function distSqSeg(px, py, x1, y1, x2, y2) {
    const vx = x2 - x1, vy = y2 - y1, len2 = vx * vx + vy * vy;
    let t = len2 > 1e-6 ? ((px - x1) * vx + (py - y1) * vy) / len2 : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    const dx = px - (x1 + vx * t), dy = py - (y1 + vy * t);
    return dx * dx + dy * dy;
  }
  function inTri(px, py, ax, ay, bx, by, cx, cy) {
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-4) return false;
    const s1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    const s2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
    const s3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
    return area > 0 ? (s1 >= 0 && s2 >= 0 && s3 >= 0) : (s1 <= 0 && s2 <= 0 && s3 <= 0);
  }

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
  function makeAchillesGrain() {
    const lut = new Uint8Array(GS * GS);
    const wf = 2 * Math.PI * 16 / GS;
    for (let y = 0; y < GS; y++) {
      const wy = Math.sin(y * wf);
      for (let x = 0; x < GS; x++) {
        const coarse = pnoise(x, y, 10, 0xA511E9B3);
        const medium = pnoise(x, y, 22, 0x63D83595);
        const fine = pnoise(x, y, 48, 0x1B873593);
        const weave = 0.5 + 0.5 * Math.sin(x * wf) * wy;
        const c = coarse * 0.34 + medium * 0.34 + fine * 0.18 + weave * 0.14;
        lut[(y << GSHIFT) | x] = Math.round(clamp((c - 0.18) / 0.64, 0, 1) * 255);
      }
    }
    return lut;
  }
  const GRAIN = makeGrain();
  const ACH_GRAIN = makeAchillesGrain();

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
      this.kind = 0;   // 0 Round, 1 Tattoo Inker, 2 Angled Square, 3 Achilles, 4 Achilles Roller
      this.edge = 0;   // 0 Hard, 1 Soft
      this.pressureSize = 1; // 0 None .. 1 Normal .. 2 Dramatic
      this.straightLineHold = true;
      this.scale = 1; this.rotated = false;
      this.last = null; this.lastR = 0; this.lastP = 1;
      this.tattooIdx = 0;
      this.strokeAngle = 0; this.hasStrokeAngle = false;
      this.ribbonPrevA = null; this.ribbonPrevB = null;
      this.ribbonPhase = 0; this.ribbonOffX = 0; this.ribbonOffY = 0;
      this.undo = []; this.redo = []; this.active = null; this.activeCov = []; this.pool = [];
      this.tilesX = 0; this.tilesY = 0; this.tileSlot = new Int32Array(0);
      this.dirty = false; this.dl = 0; this.dt = 0; this.dr = 0; this.db = 0;
      this.flushQueued = false;
      // contact / long-press / straight-line state
      this.holdTimer = 0; this.lineTimer = 0;
      this.pending = false; this.loupe = false;
      this.hasMovedLine = false; this.lineSnapped = false;
      this.cStart = null; this.cR = 0; this.cP = 1; this.eye = null;
      this.lineAnchor = null; this.curPt = null; this.curR = 0; this.curP = 1;
      this.onColorPicked = null; this.onPaintingStarted = null; this.onLoupe = null; this.onStrokeDone = null;
    }

    // ---- canvas lifecycle ----
    setDimensions(w, h) {
      this.discardActive(); this.undo = []; this.redo = [];
      this.alloc(w, h);
      this.px.fill(pack(this.background));
      this.markAll();
    }
    loadImageData(data) {
      this.discardActive(); this.undo = []; this.redo = [];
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

    // ---- undo & redo (up to 20 steps) ----
    get canUndo() { return this.undo.length > 0; }
    get canRedo() { return this.redo.length > 0; }
    doUndo() {
      if (!this.px || !this.undo.length) return false;
      const inverse = this.swapStroke(this.undo.pop());
      if (this.redo.length >= MAX_UNDO) this.redo.shift();
      this.redo.push(inverse);
      return true;
    }
    doRedo() {
      if (!this.px || !this.redo.length) return false;
      const inverse = this.swapStroke(this.redo.pop());
      if (this.undo.length >= MAX_UNDO) this.undo.shift();
      this.undo.push(inverse);
      return true;
    }
    swapStroke(stroke) {
      const px = this.px, w = this.w;
      const saved = { tiles: [], has: stroke.has, minX: stroke.minX, minY: stroke.minY, maxX: stroke.maxX, maxY: stroke.maxY };
      for (const t of stroke.tiles) {
        const cur = new Uint32Array(t.w * t.h);
        for (let row = 0; row < t.h; row++) {
          const dst = (t.y + row) * w + t.x;
          cur.set(px.subarray(dst, dst + t.w), row * t.w);
          px.set(t.pixels.subarray(row * t.w, row * t.w + t.w), dst);
        }
        saved.tiles.push({ idx: t.idx, x: t.x, y: t.y, w: t.w, h: t.h, pixels: cur });
      }
      if (stroke.has) this.addDirty(stroke.minX, stroke.minY, stroke.maxX, stroke.maxY);
      return saved;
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
          this.redo = [];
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
      const amt = clamp(this.pressureSize, 0, 2);
      const minFloor = this.kind === 1 ? 0.55 : this.kind === 3 ? 1.0 : this.kind === 4 ? 1.5 : 0.4;
      if (amt <= 0) return Math.max(minFloor, this.size * 0.5);
      const baseMin = this.kind === 1 ? 0.10 : this.kind === 3 ? 0.42 : this.kind === 4 ? 0.88 : 0.25;
      const baseExp = this.kind === 1 ? 1.25 : 1.0;
      let factor;
      if (amt <= 1) {
        const baseFactor = baseMin + Math.pow(p, baseExp) * (1 - baseMin);
        factor = 1 - amt * (1 - baseFactor);
      } else {
        const extra = amt - 1;
        const lo = this.kind === 4 ? Math.max(0.20, baseMin - 0.55 * extra) : baseMin * (1 - 0.85 * extra);
        const hi = 1 + 0.25 * extra;
        const exp = baseExp + (this.kind === 1 ? 0.55 : 0.65) * extra;
        factor = lo + Math.pow(p, exp) * (hi - lo);
      }
      return Math.max(minFloor, this.size * factor * 0.5);
    }
    get defaultPressure() { return this.kind === 1 ? 0.85 : (this.kind === 3 || this.kind === 4) ? 0.78 : 1.0; }

    spacingFor(mr) {
      if (this.kind === 1) return Math.max(0.25, mr * 0.22);
      if (this.kind === 2) return Math.max(0.30, mr * 0.20);
      if (this.kind === 3) return Math.max(0.35, mr * 0.22);
      if (this.kind === 4) return Math.max(0.35, Math.max(1.6, mr * 0.28) * 0.42);
      return Math.max(0.35, mr * 0.45);
    }
    updateStrokeAngle(from, to, snapImmediate) {
      const dx = to.x - from.x, dy = to.y - from.y;
      if (dx * dx + dy * dy < 0.75) return;
      const target = Math.atan2(dy, dx);
      if (snapImmediate || !this.hasStrokeAngle) { this.strokeAngle = target; this.hasStrokeAngle = true; return; }
      let diff = target - this.strokeAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.strokeAngle += diff * 0.35;
    }

    eyeFor(pt) { return this.eyeTarget ? this.eyeTarget(pt) : pt; }

    beginContact(pt, r, p) {
      this.last = null; this.cStart = pt; this.cR = r; this.cP = p;
      this.curPt = pt; this.curR = r; this.curP = p;
      this.lineAnchor = pt; this.hasMovedLine = false; this.lineSnapped = false;
      this.hasStrokeAngle = false; this.strokeAngle = this.rotated ? -Math.PI / 2 : 0;
      this.pending = true; this.loupe = false;
      clearTimeout(this.holdTimer);
      clearTimeout(this.lineTimer);
      this.holdTimer = setTimeout(() => {
        if (this.pending) {
          this.pending = false; this.loupe = true;
          this.eye = this.eyeFor(this.cStart);
          this.pick(this.eye);
          if (this.onLoupe) this.onLoupe(true, this.eye);
        }
      }, HOLD_MS);
    }
    continueContact(pt, r, p) {
      this.curPt = pt; this.curR = r; this.curP = p;
      if (this.loupe) { this.eye = this.eyeFor(pt); this.pick(this.eye); if (this.onLoupe) this.onLoupe(true, this.eye); return; }
      if (this.pending) {
        const dx = pt.x - this.cStart.x, dy = pt.y - this.cStart.y;
        if (Math.sqrt(dx * dx + dy * dy) * this.scale < 12) return;
        clearTimeout(this.holdTimer); this.pending = false;
        this.updateStrokeAngle(this.cStart, pt, true);
        this.addPoint(this.cStart.x, this.cStart.y, this.cR, this.cP);
      }
      if (this.lineSnapped) {
        this.snapToLine(pt, r, p);
        return;
      }
      this.addPoint(pt.x, pt.y, r, p);
      if (this.straightLineHold) {
        if (!this.hasMovedLine && Math.hypot(pt.x - this.cStart.x, pt.y - this.cStart.y) * this.scale >= 18) this.hasMovedLine = true;
        if (this.hasMovedLine) {
          if (!this.lineTimer || Math.hypot(pt.x - this.lineAnchor.x, pt.y - this.lineAnchor.y) * this.scale >= 8) {
            this.lineAnchor = pt;
            clearTimeout(this.lineTimer);
            this.lineTimer = setTimeout(() => {
              this.lineTimer = 0;
              if (this.straightLineHold && !this.pending && !this.loupe && this.hasMovedLine && this.active) {
                this.lineSnapped = true;
                this.snapToLine(this.curPt, this.curR, this.curP);
              }
            }, LINE_HOLD_MS);
          }
        }
      }
    }
    endContact(pt, r, p) {
      clearTimeout(this.holdTimer);
      clearTimeout(this.lineTimer); this.lineTimer = 0;
      const wasLoupe = this.loupe;
      if (wasLoupe) { this.eye = this.eyeFor(pt); this.pick(this.eye); }
      else if (this.lineSnapped) { this.snapToLine(pt, r, p); }
      else {
        if (this.pending) this.addPoint(this.cStart.x, this.cStart.y, this.cR, this.cP);
        this.addPoint(pt.x, pt.y, r, p);
      }
      this.finishStroke();
      this.pending = false; this.loupe = false; this.hasMovedLine = false; this.lineSnapped = false; this.last = null;
      if (wasLoupe && this.onLoupe) this.onLoupe(false, null);
    }
    cancelContact(revert) {
      clearTimeout(this.holdTimer);
      clearTimeout(this.lineTimer); this.lineTimer = 0;
      const wasLoupe = this.loupe;
      this.pending = false; this.loupe = false; this.hasMovedLine = false; this.lineSnapped = false; this.last = null;
      if (revert) this.revertActive(); else this.discardActive();
      if (wasLoupe && this.onLoupe) this.onLoupe(false, null);
    }
    snapToLine(endPt, endR, endP) {
      if (!this.px || !this.cStart) return;
      this.revertActive();
      this.active = { tiles: [], has: false, minX: 0, minY: 0, maxX: 0, maxY: 0 };
      this.updateStrokeAngle(this.cStart, endPt, true);
      const dx = endPt.x - this.cStart.x, dy = endPt.y - this.cStart.y;
      const dist = Math.hypot(dx, dy);
      const spacing = this.spacingFor(Math.min(this.cR, endR));
      const count = Math.max(1, Math.ceil(dist / spacing));
      const dr = endR - this.cR, dp = endP - this.cP;
      this.stamp(this.cStart.x, this.cStart.y, this.cR, this.cP);
      for (let i = 1; i <= count; i++) {
        const t = i / count;
        this.stamp(this.cStart.x + dx * t, this.cStart.y + dy * t, this.cR + dr * t, this.cP + dp * t);
      }
      this.last = { x: endPt.x, y: endPt.y }; this.lastR = endR; this.lastP = endP;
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
        this.updateStrokeAngle(start, { x, y }, false);
        const dx = x - start.x, dy = y - start.y, dist = Math.sqrt(dx * dx + dy * dy);
        const spacing = this.spacingFor(Math.min(radius, sR));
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
      const isT = this.kind === 1, isA = this.kind === 2, isAch = this.kind === 3, isRoll = this.kind === 4;
      const isBox = isA || isAch || isRoll, soft = this.edge === 1;
      const pClamped = clamp(pressure, 0, 1);
      const W = this.w, H = this.h, px = this.px;
      const outerRad = radius + 0.5;
      let halfW, halfH, boxFeather, cosA, sinA;
      if (isAch) {
        halfW = Math.max(0.8, radius * 0.62);
        halfH = Math.max(1.0, radius);
        boxFeather = soft ? clamp(radius * 0.28, 1.8, 7.0) : clamp(radius * 0.14, 1.1, 3.2);
        cosA = Math.cos(this.strokeAngle); sinA = Math.sin(this.strokeAngle);
      } else if (isRoll) {
        halfW = Math.max(1.6, radius * 0.28);
        halfH = Math.max(1.8, radius * 1.15);
        boxFeather = soft ? clamp(radius * 0.16, 1.2, 3.6) : 1.0;
        cosA = Math.cos(this.strokeAngle); sinA = Math.sin(this.strokeAngle);
      } else {
        halfW = radius;
        halfH = Math.max(0.6, radius * AS_ASPECT);
        boxFeather = soft ? clamp(radius * 0.25, 1.5, 6.0) : 0.9;
        cosA = this.rotated ? AS_COS_R : AS_COS; sinA = this.rotated ? AS_SIN_R : AS_SIN;
      }
      const boxInv = 1 / boxFeather;
      let bx, by, cull;
      if (isBox) {
        const ac = Math.abs(cosA), as = Math.abs(sinA);
        bx = halfW * ac + halfH * as + boxFeather + 1; by = halfW * as + halfH * ac + boxFeather + 1;
        const cr = Math.sqrt(halfW * halfW + halfH * halfH) + boxFeather; cull = cr * cr;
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
      const tFlow = (soft ? 0.16 : 0.26) + pClamped * (soft ? 0.28 : 0.40);
      const achLoad = isRoll ? (0.24 + pClamped * 0.76) : (0.28 + pClamped * 0.72);
      const achFlow = isRoll ? ((soft ? 0.22 : 0.34) + pClamped * (soft ? 0.34 : 0.44)) : ((soft ? 0.20 : 0.30) + pClamped * (soft ? 0.32 : 0.44));
      const achEdgeNoise = isRoll ? (0.32 - 0.14 * pClamped) : (0.48 - 0.22 * pClamped);
      const invHalfH = 1 / Math.max(1, halfH), inv255 = 1 / 255;

      let offX = 0, offY = 0, bristlePhase = 0;
      if (isT || isAch || isRoll) {
        const i = ++this.tattooIdx;
        offX = (i * 37) & GMASK; offY = (i * 59) & GMASK;
        bristlePhase = (i & 31) * 0.1963495;
      }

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
                const g = (GRAIN[g2r | (x & GMASK)] * 0.60 + GRAIN[g1r | ((x + offX) & GMASK)] * 0.40) * inv255;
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
              } else if (isAch || isRoll) {
                const uSigned = dx * cosA + dySin, vSigned = -dx * sinA + dyCos;
                const du = Math.abs(uSigned) - halfW, dv = Math.abs(vSigned) - halfH;
                if (du >= boxFeather || dv >= boxFeather) continue;
                const old = cov[li];
                if (old >= 255) continue;
                let shapeMask;
                if (du <= 0 && dv <= 0) shapeMask = 1;
                else {
                  const out = (du > 0 && dv > 0) ? Math.sqrt(du * du + dv * dv) : Math.max(du, dv);
                  if (out >= boxFeather) continue;
                  const t = 1 - out * boxInv;
                  shapeMask = t * t * (3 - 2 * t);
                }
                const gCanvas = ACH_GRAIN[g2r | (x & GMASK)] * inv255;
                let tex;
                if (isRoll) {
                  const gNap = GRAIN[g1r | ((x + offX) & GMASK)] * inv255;
                  tex = gCanvas * 0.55 + gNap * 0.45;
                  const vRatio = Math.abs(vSigned) * invHalfH;
                  if (vRatio > 0.86) shapeMask = clamp(shapeMask - (vRatio - 0.86) * 5 * (1 - tex) * 0.45, 0, 1);
                } else {
                  const bristle = 0.5 + 0.5 * Math.sin(vSigned * 0.65 + bristlePhase);
                  tex = gCanvas * 0.74 + bristle * 0.26;
                }
                const edgeMask = shapeMask >= 0.999 ? 1 : clamp((shapeMask - (1 - tex) * achEdgeNoise) * 1.65, 0, 1);
                if (edgeMask <= 0) continue;
                const density = clamp((tex - (1 - achLoad) * 0.58) * 1.85, 0, 1);
                const sc = (edgeMask * (0.35 * achLoad + 0.65 * density) * achFlow * 255 + 0.5) | 0;
                if (sc <= 0) continue;
                fc = old + Math.floor(((255 - old) * sc + 127) / 255);
                if (fc <= old) continue;
                if (fc > 255) fc = 255;
                cov[li] = fc;
              } else if (isA) {
                const u = Math.abs(dx * cosA + dySin), v = Math.abs(-dx * sinA + dyCos);
                const du = u - halfW, dv = v - halfH;
                if (du >= boxFeather || dv >= boxFeather) continue;
                let c;
                if (du <= 0 && dv <= 0) c = 255;
                else {
                  const out = (du > 0 && dv > 0) ? Math.sqrt(du * du + dv * dv) : Math.max(du, dv);
                  if (out >= boxFeather) continue;
                  c = ((1 - out * boxInv) * 255 + 0.5) | 0;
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

    // ---- two-finger ribbon fill (works with any active brush) ----
    beginRibbon(a0, b0, a1, b1) {
      if (!this.px) return;
      this.discardActive();
      this.active = { tiles: [], has: false, minX: 0, minY: 0, maxX: 0, maxY: 0 };
      const idx = ++this.tattooIdx;
      this.ribbonOffX = (idx * 37) & GMASK;
      this.ribbonOffY = (idx * 59) & GMASK;
      this.ribbonPhase = (idx & 31) * 0.1963495;
      this.ribbonPrevA = a0;
      this.ribbonPrevB = b0;
      if (this.onPaintingStarted) this.onPaintingStarted();
      this.sweepRibbon(a0, b0, a1, b1, 0);
      this.ribbonPrevA = a1;
      this.ribbonPrevB = b1;
    }
    continueRibbon(a, b) {
      if (!this.px || !this.active || !this.ribbonPrevA || !this.ribbonPrevB) return;
      this.sweepRibbon(this.ribbonPrevA, this.ribbonPrevB, a, b, 0);
      this.ribbonPrevA = a;
      this.ribbonPrevB = b;
    }
    endRibbon() {
      this.finishStroke();
      this.ribbonPrevA = null;
      this.ribbonPrevB = null;
    }
    cancelRibbon(revert) {
      this.ribbonPrevA = null;
      this.ribbonPrevB = null;
      if (revert) this.revertActive(); else this.discardActive();
    }
    sweepRibbon(a0, b0, a1, b1, depth) {
      if (depth < 4) {
        const v0x = b0.x - a0.x, v0y = b0.y - a0.y;
        const v1x = b1.x - a1.x, v1y = b1.y - a1.y;
        const l0 = Math.hypot(v0x, v0y), l1 = Math.hypot(v1x, v1y);
        const sharpTurn = l0 > 2 && l1 > 2 && (v0x * v1x + v0y * v1y) < l0 * l1 * 0.94;
        const dax = a1.x - a0.x, day = a1.y - a0.y;
        const c1 = dax * (b0.y - a0.y) - day * (b0.x - a0.x);
        const c2 = dax * (b1.y - a0.y) - day * (b1.x - a0.x);
        const dbx = b1.x - b0.x, dby = b1.y - b0.y;
        const c3 = dbx * (a0.y - b0.y) - dby * (a0.x - b0.x);
        const c4 = dbx * (a1.y - b0.y) - dby * (a1.x - b0.x);
        const crossed = (c1 * c2 < 0) && (c3 * c4 < 0);
        if (sharpTurn || crossed) {
          const ma = { x: (a0.x + a1.x) * 0.5, y: (a0.y + a1.y) * 0.5 };
          const mb = { x: (b0.x + b1.x) * 0.5, y: (b0.y + b1.y) * 0.5 };
          this.sweepRibbon(a0, b0, ma, mb, depth + 1);
          this.sweepRibbon(ma, mb, a1, b1, depth + 1);
          return;
        }
      }
      this.stampRibbon(a0, b0, a1, b1);
    }
    stampRibbon(a0, b0, a1, b1) {
      const W = this.w, H = this.h, px = this.px, stroke = this.active;
      if (!px || !stroke) return;
      const isT = this.kind === 1, isA = this.kind === 2, isAch = this.kind === 3, isRoll = this.kind === 4;
      const soft = this.edge === 1;
      const a0x = a0.x, a0y = a0.y, b0x = b0.x, b0y = b0.y;
      const a1x = a1.x, a1y = a1.y, b1x = b1.x, b1y = b1.y;

      const midX = (a0x + b0x + a1x + b1x) * 0.25;
      const midY = (a0y + b0y + a1y + b1y) * 0.25;
      const sx = ((b0x - a0x) + (b1x - a1x)) * 0.5;
      const sy = ((b0y - a0y) + (b1y - a1y)) * 0.5;
      const span = Math.hypot(sx, sy);
      const halfSpan = Math.max(1, span * 0.5);
      const eyX = span > 0.001 ? sx / span : 1;
      const eyY = span > 0.001 ? sy / span : 0;

      const brushRad = Math.max(1, this.size * 0.5);
      const capR = isA
        ? clamp(brushRad * 0.35, 1.0, Math.min(4.0, Math.max(1.2, span * 0.15)))
        : clamp(brushRad, 1.25, Math.min(18.0, Math.max(1.5, span * 0.22)));
      let feather;
      if (isT) feather = soft ? clamp(capR * 1.1 + 3.0, 4.0, 14.0) : clamp(capR * 0.8 + 2.2, 3.0, 10.0);
      else if (isAch) feather = soft ? clamp(capR * 0.75 + 2.4, 3.0, 9.0) : clamp(capR * 0.45 + 1.4, 2.0, 5.5);
      else if (isRoll) feather = soft ? clamp(capR * 0.55 + 1.6, 2.0, 6.0) : 1.2;
      else if (isA) feather = soft ? clamp(capR * 0.9 + 1.8, 2.0, 6.5) : 0.9;
      else feather = soft ? clamp(capR * 0.65 + 1.5, 2.0, 8.0) : 0.75;

      const outerMax = capR + feather;
      const outerMaxSq = outerMax * outerMax;
      const pad = outerMax + 1;
      const left = Math.max(0, Math.floor(Math.min(a0x, b0x, a1x, b1x) - pad));
      const top = Math.max(0, Math.floor(Math.min(a0y, b0y, a1y, b1y) - pad));
      const right = Math.min(W - 1, Math.ceil(Math.max(a0x, b0x, a1x, b1x) + pad));
      const bottom = Math.min(H - 1, Math.ceil(Math.max(a0y, b0y, a1y, b1y) + pad));
      if (right < left || bottom < top) return;

      this.addDirty(left, top, right, bottom);
      if (!stroke.has) { stroke.has = true; stroke.minX = left; stroke.minY = top; stroke.maxX = right; stroke.maxY = bottom; }
      else { if (left < stroke.minX) stroke.minX = left; if (top < stroke.minY) stroke.minY = top; if (right > stroke.maxX) stroke.maxX = right; if (bottom > stroke.maxY) stroke.maxY = bottom; }

      const bR = this.brush.r, bG = this.brush.g, bB = this.brush.b, opaque = pack(this.brush);
      const op = Math.round(this.opacity * 255);
      const invFeather = 1 / Math.max(0.5, feather);
      const invHalfSpan = 1 / halfSpan, inv255 = 1 / 255;
      const tNoise = soft ? 0.45 : 0.52, tGain = soft ? 1.55 : 1.85;
      const tInZone = feather * 0.45, tDenomInv = 1 / Math.max(0.5, capR + feather * 1.45);
      const tScale = soft ? 0.86 : 0.96;
      const achEdgeNoise = isRoll ? 0.26 : 0.40;
      const achScale = soft ? 0.92 : 1.0;
      const offX = this.ribbonOffX, offY = this.ribbonOffY, phase = this.ribbonPhase;
      const tileCullSq = (outerMax + 46) * (outerMax + 46);

      const tx0 = left >> SHIFT, tx1 = right >> SHIFT, ty0 = top >> SHIFT, ty1 = bottom >> SHIFT;
      for (let ty = ty0; ty <= ty1; ty++) {
        const oy = ty << SHIFT, yS = Math.max(top, oy), yE = Math.min(bottom, H - 1, oy + TILE - 1);
        const tcy = (yS + yE + 1) * 0.5;
        for (let tx = tx0; tx <= tx1; tx++) {
          const ox = tx << SHIFT, xS = Math.max(left, ox), xE = Math.min(right, W - 1, ox + TILE - 1);
          const tcx = (xS + xE + 1) * 0.5;
          const tileIn = inTri(tcx, tcy, a0x, a0y, b0x, b0y, b1x, b1y) || inTri(tcx, tcy, a0x, a0y, b1x, b1y, a1x, a1y);
          if (!tileIn) {
            const td = Math.min(
              distSqSeg(tcx, tcy, a0x, a0y, a1x, a1y),
              distSqSeg(tcx, tcy, b0x, b0y, b1x, b1y),
              distSqSeg(tcx, tcy, a0x, a0y, b0x, b0y),
              distSqSeg(tcx, tcy, a1x, a1y, b1x, b1y)
            );
            if (td > tileCullSq) continue;
          }
          const tileW = Math.min(TILE, W - ox), tIdx = ty * this.tilesX + tx;
          let slot = this.tileSlot[tIdx];
          if (slot < 0) slot = this.captureTile(tx, ty, tIdx, stroke);
          const base = stroke.tiles[slot].pixels, cov = this.activeCov[slot];
          for (let y = yS; y <= yE; y++) {
            const py = y + 0.5, row = y * W, lRow = (y - oy) * tileW;
            const g1r = ((y + offY) & GMASK) << GSHIFT, g2r = (y & GMASK) << GSHIFT;
            const dym = (py - midY) * eyY;
            for (let x = xS; x <= xE; x++) {
              const li = lRow + (x - ox);
              const old = cov[li];
              if (old >= 255) continue;
              const pxx = x + 0.5;
              const inside = inTri(pxx, py, a0x, a0y, b0x, b0y, b1x, b1y) || inTri(pxx, py, a0x, a0y, b1x, b1y, a1x, a1y);
              const dA = distSqSeg(pxx, py, a0x, a0y, a1x, a1y);
              const dB = distSqSeg(pxx, py, b0x, b0y, b1x, b1y);
              const d0 = distSqSeg(pxx, py, a0x, a0y, b0x, b0y);
              const d1 = distSqSeg(pxx, py, a1x, a1y, b1x, b1y);
              const dEdgeSq = Math.min(dA, dB, d0, d1);
              if (!inside && dEdgeSq >= outerMaxSq) continue;
              const outDist = inside ? 0 : Math.sqrt(dEdgeSq);

              let fc;
              if (isT) {
                const g = (GRAIN[g2r | (x & GMASK)] * 0.60 + GRAIN[g1r | ((x + offX) & GMASK)] * 0.40) * inv255;
                const dSide = Math.sqrt(Math.min(dA, dB));
                const coreEm = 0.84 + 0.16 * g;
                let em;
                if (inside && dSide > tInZone) em = coreEm;
                else {
                  const signed = inside ? -dSide : outDist;
                  const t = clamp((outerMax - signed) * tDenomInv, 0, 1);
                  const sm = t * t * (3 - 2 * t);
                  em = Math.min(coreEm, clamp((sm - (1 - g) * tNoise) * tGain, 0, 1));
                  if (em <= 0) continue;
                }
                fc = (clamp(em * tScale, 0, 1) * 255 + 0.5) | 0;
              } else if (isAch || isRoll) {
                let shapeMask;
                if (outDist <= capR) shapeMask = 1;
                else {
                  const t = clamp(1 - (outDist - capR) * invFeather, 0, 1);
                  if (t <= 0) continue;
                  shapeMask = t * t * (3 - 2 * t);
                }
                const gCanvas = ACH_GRAIN[g2r | (x & GMASK)] * inv255;
                const vSigned = (pxx - midX) * eyX + dym;
                let tex;
                if (isRoll) {
                  const gNap = GRAIN[g1r | ((x + offX) & GMASK)] * inv255;
                  tex = gCanvas * 0.55 + gNap * 0.45;
                  const vRatio = Math.abs(vSigned) * invHalfSpan;
                  if (vRatio > 0.86) shapeMask = clamp(shapeMask - (vRatio - 0.86) * 4.5 * (1 - tex) * 0.45, 0, 1);
                } else {
                  const bristle = 0.5 + 0.5 * Math.sin(vSigned * 0.55 + phase);
                  tex = gCanvas * 0.72 + bristle * 0.28;
                }
                const edgeMask = shapeMask >= 0.999 ? 1 : clamp((shapeMask - (1 - tex) * achEdgeNoise) * 1.65, 0, 1);
                if (edgeMask <= 0) continue;
                const density = clamp((tex - 0.14) * 1.55, 0, 1);
                const paintVal = edgeMask * (0.48 + 0.52 * density);
                fc = (clamp(paintVal * achScale, 0, 1) * 255 + 0.5) | 0;
              } else if (isA) {
                if (outDist <= capR) fc = 255;
                else {
                  const t = clamp(1 - (outDist - capR) * invFeather, 0, 1);
                  fc = (t * 255 + 0.5) | 0;
                }
              } else {
                if (!soft) {
                  if (outDist > capR) continue;
                  fc = 255;
                } else if (outDist <= capR) {
                  fc = 255;
                } else {
                  const t = clamp(1 - (outDist - capR) * invFeather, 0, 1);
                  fc = (t * t * (3 - 2 * t) * 255 + 0.5) | 0;
                }
              }

              if (fc <= old) continue;
              if (fc > 255) fc = 255;
              cov[li] = fc;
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
