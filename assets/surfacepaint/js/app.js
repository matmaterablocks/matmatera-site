// SurfacePaint web: wiring for the canvas, panels and pickers (MainWindow.xaml.cs).
'use strict';
{
  const { PaintSurface, AltPicker, PainterWindow, BgPicker, clampWindow, onTap, css, same, clamp } = window.SP;
  const $ = (id) => document.getElementById(id);
  const LIMIT_SIDE = 8192, LIMIT_PX = 16000000; // lower than the Surface build (12,000 / 64M) to fit phone memory
  // Gently graduated steps: ~40% of bar for bottom 20% of sizes (1..100) and top 20% of opacities (80..100).
  const SIZE_OPTS = [], OP_OPTS = [];
  for (let s = 1; s <= 32; s++) SIZE_OPTS.push(s);
  for (let s = 34; s <= 100; s += 2) SIZE_OPTS.push(s);
  for (let s = 104; s <= 512; s += 4) SIZE_OPTS.push(s);
  for (let o = 0; o <= 60; o += 3) OP_OPTS.push(o);
  for (let o = 62; o <= 78; o += 2) OP_OPTS.push(o);
  for (let o = 80; o <= 100; o++) OP_OPTS.push(o);
  // Legacy v1..v4 graduated tables kept solely to migrate previously saved indices without shifting Mat's brush settings.
  const LEGACY_SIZE_OPTS = [], LEGACY_OP_OPTS = [];
  for (let s = 1; s <= 32; s++) LEGACY_SIZE_OPTS.push(s);
  for (let s = 36; s <= 64; s += 4) LEGACY_SIZE_OPTS.push(s);
  for (let s = 72; s <= 128; s += 8) LEGACY_SIZE_OPTS.push(s);
  for (let s = 144; s <= 256; s += 16) LEGACY_SIZE_OPTS.push(s);
  for (let s = 288; s <= 512; s += 32) LEGACY_SIZE_OPTS.push(s);
  for (let o = 0; o <= 50; o += 5) LEGACY_OP_OPTS.push(o);
  for (let o = 51; o <= 100; o++) LEGACY_OP_OPTS.push(o);
  function nearestIdx(arr, val) {
    let best = 0, bestD = Infinity;
    for (let i = 0; i < arr.length; i++) {
      const d = Math.abs(arr[i] - val);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }
  const KEY = 'surfacepaint.settings.v1';

  const S = { brush: { r: 23, g: 23, b: 23 }, bg: { r: 167, g: 162, b: 173 }, sizeIdx: SIZE_OPTS.indexOf(7), opIdx: OP_OPTS.indexOf(100),
    kind: 0, edge: 0, pressureSize: 1, taper: false, pscale: 1, prevShape: 0, prevScale: 1, straightLine: true, twoFingerFill: true, sliderVer: 2,
    imported: false, dx: 0, dy: 0, panelMin: false };

  const paint = new PaintSurface($('paint'));
  const alt = new AltPicker(), painter = new PainterWindow(), bgp = new BgPicker();
  let downloads = null;

  // ---------- settings persistence ----------
  function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage may be off */ } }
  function readSettings(hot) {
    let src = hot && hot.settings;
    if (!src) { try { src = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { src = null; } }
    let migrated = false;
    if (src && typeof src === 'object') {
      const sv = src.sliderVer | 0;
      for (const k of Object.keys(S)) if (k in src) S[k] = src[k];
      if (sv < 2) {
        if ('sizeIdx' in src) {
          const oldSize = sv === 1
            ? clamp((src.sizeIdx | 0) + 1, 1, 512)
            : LEGACY_SIZE_OPTS[clamp(src.sizeIdx | 0, 0, LEGACY_SIZE_OPTS.length - 1)];
          S.sizeIdx = nearestIdx(SIZE_OPTS, oldSize);
        }
        if ('opIdx' in src) {
          const oldOp = sv === 1
            ? clamp(src.opIdx | 0, 0, 100)
            : LEGACY_OP_OPTS[clamp(src.opIdx | 0, 0, LEGACY_OP_OPTS.length - 1)];
          S.opIdx = nearestIdx(OP_OPTS, oldOp);
        }
        S.sliderVer = 2;
        migrated = true;
      }
    }
    S.sizeIdx = clamp(S.sizeIdx | 0, 0, SIZE_OPTS.length - 1); S.opIdx = clamp(S.opIdx | 0, 0, OP_OPTS.length - 1);
    S.kind = clamp(S.kind | 0, 0, 4);
    S.pressureSize = [0, 0.5, 1, 1.5, 2].includes(+S.pressureSize) ? +S.pressureSize : 1;
    S.prevShape = clamp(S.prevShape | 0, 0, 2);
    S.prevScale = S.prevScale === 0.6 ? 0.6 : 1;
    S.straightLine = S.straightLine !== false;
    S.twoFingerFill = S.twoFingerFill !== false;
    S.sliderVer = 2;
    if (migrated) saveSettings();
  }

  // ---------- autosave of the painting (IndexedDB) ----------
  let dbp = null, saveTimer = 0;
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open('surfacepaint', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('doc');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function dbGet() { const d = await db(); return new Promise((res, rej) => { const q = d.transaction('doc').objectStore('doc').get('current'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function dbPut(v) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('doc', 'readwrite'); t.objectStore('doc').put(v, 'current'); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
  function scheduleSave(ms = 1500) { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, ms); }
  function saveNow(onDone) {
    clearTimeout(saveTimer);
    if (!paint.w) { if (onDone) onDone(); return; }
    paint.flush();
    try {
      $('paint').toBlob((blob) => {
        if (!blob) { if (onDone) onDone(); return; }
        dbPut({ blob, w: paint.w, h: paint.h, bg: S.bg, imported: S.imported }).catch(() => {}).finally(() => { if (onDone) onDone(); });
      }, 'image/png');
    } catch (e) { if (onDone) onDone(); }
  }
  async function blobToImageData(blob) {
    const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0);
    const data = x.getImageData(0, 0, bmp.width, bmp.height);
    bmp.close && bmp.close();
    return data;
  }

  // ---------- brush-type popup menu ----------
  const typeMenu = $('brushTypeMenu');
  const typeOpts = [...typeMenu.querySelectorAll('.bopt')];
  function syncBrushTypeUI() {
    $('shape').value = String(S.kind);
    for (const b of typeOpts) b.setAttribute('aria-selected', +b.dataset.kind === S.kind ? 'true' : 'false');
  }
  function closeTypeMenu() { typeMenu.hidden = true; }
  function positionTypeMenu() {
    if (typeMenu.hidden) return;
    const pr = $('brushPanel').getBoundingClientRect();
    const br = $('brushTypeBtn').getBoundingClientRect();
    const mw = typeMenu.offsetWidth, mh = typeMenu.offsetHeight;
    const gap = 8;
    const placeLeft = pr.left - mw - gap >= 8 || pr.right + mw + gap > innerWidth - 8;
    const left = clamp(placeLeft ? pr.left - mw - gap : pr.right + gap, 8, Math.max(8, innerWidth - mw - 8));
    const top = clamp(br.top, 8, Math.max(8, innerHeight - mh - 8));
    typeMenu.style.left = left + 'px';
    typeMenu.style.top = top + 'px';
  }
  function toggleTypeMenu() {
    if (!typeMenu.hidden) { closeTypeMenu(); return; }
    syncBrushTypeUI();
    typeMenu.hidden = false;
    positionTypeMenu();
  }
  function setBrushKind(kind) {
    S.kind = paint.kind = clamp(kind | 0, 0, 4);
    syncBrushTypeUI();
    saveSettings();
  }
  for (const b of typeOpts) {
    onTap(b, () => { setBrushKind(+b.dataset.kind); closeTypeMenu(); });
  }

  // ---------- colors & minimized color picker button ----------
  function syncColorSwatch() {
    const col = css(S.brush);
    $('swatch').style.background = col;
    const dot = $('colorRestoreDot');
    if (dot) dot.setAttribute('fill', col);
  }
  function applyPreviewSettings() {
    alt.setPreviewStyle(S.prevShape, S.prevScale);
    painter.setPreviewStyle(S.prevShape, S.prevScale);
  }
  function applyPicked(c, background) {
    if (background) S.bg = { ...c };
    else { S.brush = { ...c }; syncColorSwatch(); }
    paint.setSurface(S.bg, S.brush);
    saveSettings();
    if (background) scheduleSave();
  }
  paint.onColorPicked = (c) => {
    if (bgp.visible) { bgp.setColorFromCanvas(c); applyPicked(c, true); return; }
    if (alt.visible) alt.setColor(c);
    applyPicked(c, false);
  };
  paint.onPaintingStarted = () => { flushThreeTapUndo(); closeTypeMenu(); };
  paint.onStrokeDone = () => scheduleSave();
  alt.onChange = (c) => applyPicked(c, false);
  alt.onClose = () => { $('colorRestore').hidden = false; };
  painter.onChange = (c) => applyPicked(c, false);
  bgp.onChange = (c) => applyPicked(c, true);
  function openBrushPicker() {
    $('colorRestore').hidden = true;
    if (alt.visible) { alt.activate(); return; }
    alt.open(S.brush);
  }
  onTap($('colorRestore'), openBrushPicker);

  // ---------- canvas fit (rotates 90° when the screen and canvas orientations differ) ----------
  let framed = true;
  try { framed = window.top !== window; } catch (e) { framed = true; }
  const vp = $('viewport'), cv = $('paint'), ov = $('overlay');
  let ovCtx = null, vr = { left: 0, top: 0, width: 1, height: 1 };
  function fit() {
    const vw = vp.clientWidth, vh = vp.clientHeight;
    const br = vp.getBoundingClientRect(); vr = { left: br.left, top: br.top, width: br.width, height: br.height };
    const d = devicePixelRatio || 1;
    ov.width = Math.round(vw * d); ov.height = Math.round(vh * d);
    ov.style.width = vw + 'px'; ov.style.height = vh + 'px';
    ovCtx = ov.getContext('2d'); ovCtx.setTransform(d, 0, 0, d, 0, 0);
    if (!paint.w || !vw || !vh) return;
    const rot = paint.w !== paint.h && (vh > vw) !== (paint.h > paint.w);
    const dw = rot ? paint.h : paint.w, dh = rot ? paint.w : paint.h;
    const s = Math.max(0.01, Math.min(vw / dw, vh / dh));
    paint.scale = s; paint.rotated = rot;
    cv.style.width = paint.w * s + 'px'; cv.style.height = paint.h * s + 'px';
    cv.style.left = (vw - paint.w * s) / 2 + 'px'; cv.style.top = (vh - paint.h * s) / 2 + 'px';
    cv.style.transform = rot ? 'rotate(90deg)' : 'none';
  }
  function toPixel(e) {
    const r = vr, s = paint.scale;
    const sx = e.clientX - (r.left + r.width / 2), sy = e.clientY - (r.top + r.height / 2);
    const a = paint.rotated ? sy / s : sx / s, b = paint.rotated ? -sx / s : sy / s;
    return { x: a + paint.w / 2, y: b + paint.h / 2 };
  }
  function toScreen(p) {
    const r = vr, s = paint.scale, a = p.x - paint.w / 2, b = p.y - paint.h / 2;
    return paint.rotated ? { x: r.width / 2 - b * s, y: r.height / 2 + a * s } : { x: r.width / 2 + a * s, y: r.height / 2 + b * s };
  }

  // ---------- eyedropper loupe (samples right at the crosshairs just above your touch) ----------
  paint.eyeTarget = (touchPt) => {
    const p = toScreen(touchPt), vh = vp.clientHeight;
    const baseOffset = 64;
    const effOffset = p.y > vh - 80 ? baseOffset * clamp((vh - p.y - 8) / 72, 0, 1) : baseOffset;
    const tp = toPixel({ clientX: vr.left + p.x, clientY: vr.top + Math.max(0, p.y - effOffset) });
    return { x: clamp(tp.x, 0, Math.max(0, paint.w - 1)), y: clamp(tp.y, 0, Math.max(0, paint.h - 1)) };
  };
  paint.onLoupe = (on, pt) => {
    const vw = vp.clientWidth, vh = vp.clientHeight;
    ovCtx.clearRect(0, 0, vw, vh);
    if (!on || !pt) return;
    paint.flush();
    const D = 104, rad = D / 2, R = 14, zoom = D / (2 * R), sp = toScreen(pt);
    const cx = clamp(sp.x, rad + 6, Math.max(rad + 6, vw - rad - 6));
    const cy = clamp(sp.y, rad + 6, Math.max(rad + 6, vh - rad - 6));

    const pxX = clamp(Math.floor(pt.x), 0, paint.w - 1) + 0.5;
    const pxY = clamp(Math.floor(pt.y), 0, paint.h - 1) + 0.5;
    const sx0 = clamp(Math.floor(pxX - R), 0, paint.w);
    const sy0 = clamp(Math.floor(pxY - R), 0, paint.h);
    const sx1 = clamp(Math.ceil(pxX + R), 0, paint.w);
    const sy1 = clamp(Math.ceil(pxY + R), 0, paint.h);
    const sw = sx1 - sx0, sh = sy1 - sy0;

    const c = ovCtx;
    c.save();
    c.beginPath(); c.arc(cx, cy, rad, 0, Math.PI * 2); c.clip();
    c.translate(cx, cy);
    if (paint.rotated) c.rotate(Math.PI / 2);
    c.fillStyle = '#181818';
    c.fillRect(-rad, -rad, D, D);
    c.imageSmoothingEnabled = false;
    if (sw > 0 && sh > 0) {
      c.drawImage(cv, sx0, sy0, sw, sh, (sx0 - pxX) * zoom, (sy0 - pxY) * zoom, sw * zoom, sh * zoom);
    }
    c.restore();

    // Subtle open-center target crosshairs around the exact sampled pixel
    const gIn = 4, gOut = 11;
    const drawCross = (stroke, width) => {
      c.strokeStyle = stroke; c.lineWidth = width; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(cx - gOut, cy); c.lineTo(cx - gIn, cy);
      c.moveTo(cx + gIn, cy); c.lineTo(cx + gOut, cy);
      c.moveTo(cx, cy - gOut); c.lineTo(cx, cy - gIn);
      c.moveTo(cx, cy + gIn); c.lineTo(cx, cy + gOut);
      c.stroke();
    };
    drawCross('rgba(0,0,0,0.38)', 2.2);
    drawCross('rgba(255,255,255,0.74)', 1.0);

    c.lineWidth = 2.5; c.strokeStyle = 'rgba(255,255,255,0.88)'; c.beginPath(); c.arc(cx, cy, rad, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,0.48)'; c.beginPath(); c.arc(cx, cy, rad - 1.75, 0, Math.PI * 2); c.stroke();
  };

  // ---------- painting input ----------
  const ptrs = new Map();
  let drawId = -1, gesture = null, taperP = 1, lastPos = null, lastT = 0, slowMs = 0, slowDist = 0;
  function inputFor(e, mode) {
    if (e.pointerType === 'pen') { const p = clamp(e.pressure, 0, 1); return [paint.radiusFor(p), p]; }
    if (S.taper) {
      if (mode === 'down') {
        taperP = 1; slowMs = 0; slowDist = 0;
        lastPos = { x: e.clientX, y: e.clientY }; lastT = e.timeStamp;
      } else if (mode === 'up') {
        // Lifting a finger naturally slows to zero; preserve the stroke's ending width instead of fattening.
        return [paint.radiusFor(taperP), taperP];
      } else {
        const rawDt = e.timeStamp - lastT;
        const dist = Math.hypot(e.clientX - lastPos.x, e.clientY - lastPos.y);
        if (rawDt > 0 || dist > 0) {
          const dt = Math.max(1, rawDt);
          const v = dist / dt;
          const target = clamp(1 - (v - 0.3) / 2.2, 0, 1);
          if (target <= taperP) {
            // Speeding up / staying fast: thin responsively and reset slowdown counters.
            const alpha = 1 - Math.exp(-dt / 45);
            taperP += (target - taperP) * alpha;
            slowMs = 0; slowDist = 0;
          } else {
            // Slowing down: ignore natural stopping deceleration at the end of a line;
            // only thicken if the finger continues moving deliberately slowly (>180ms and >36px).
            slowMs += dt;
            slowDist += dist;
            if (slowMs > 180 && slowDist > 36) {
              const alpha = 1 - Math.exp(-dt / 220);
              taperP += (target - taperP) * alpha;
            }
          }
          lastPos = { x: e.clientX, y: e.clientY }; lastT = e.timeStamp;
        }
      }
      return [paint.radiusFor(taperP), taperP];
    }
    return [paint.size / 2, paint.defaultPressure];
  }
  let threeTapTimer = 0;
  function clearThreeTapTimer() { if (threeTapTimer) { clearTimeout(threeTapTimer); threeTapTimer = 0; } }
  function flushThreeTapUndo() {
    if (!threeTapTimer) return;
    clearThreeTapTimer();
    if (paint.doUndo()) scheduleSave();
  }
  const doUndo = () => { flushThreeTapUndo(); if (paint.doUndo()) scheduleSave(); };
  const doRedo = () => { clearThreeTapTimer(); if (paint.doRedo()) scheduleSave(); };
  function rightClick() {
    paint.cancelContact(false); drawId = -1;
    if (gesture && gesture.ribbon) { paint.cancelRibbon(false); gesture.ribbon = false; gesture.ribbonDone = true; }
    openBrushPicker();
  }
  vp.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  vp.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button === 2) { rightClick(); return; }
    if (e.pointerType === 'pen' && (e.buttons & 2)) { rightClick(); return; }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { vp.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    if (ptrs.size >= 2) {
      // Multi-finger touch: drop any 1-finger stroke under way and track 2-finger (picker/fill) or 3-finger (undo/redo).
      if (drawId !== -1) { paint.cancelContact(true); drawId = -1; }
      if (!gesture) {
        const ids = [...ptrs.keys()];
        const isSecondThree = ptrs.size === 3 && !!threeTapTimer;
        if (isSecondThree) clearThreeTapTimer();
        gesture = {
          t: e.timeStamp,
          moved: false,
          maxFingers: ptrs.size,
          isSecondThree,
          ribbon: false,
          ribbonDone: false,
          idA: ids[0],
          idB: ids[1],
          starts: new Map([...ptrs].map(([k, v]) => [k, { ...v }]))
        };
      } else if (!gesture.ribbon) {
        gesture.starts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (ptrs.size > gesture.maxFingers) gesture.maxFingers = ptrs.size;
        if (gesture.maxFingers === 3 && threeTapTimer) {
          clearThreeTapTimer();
          gesture.isSecondThree = true;
        }
      }
      return;
    }
    if (gesture || drawId !== -1) return;
    drawId = e.pointerId;
    const [r, p] = inputFor(e, 'down');
    paint.beginContact(toPixel(e), r, p);
  });
  vp.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture) {
      if (gesture.ribbon) {
        if (e.pointerId !== gesture.idA && e.pointerId !== gesture.idB) return;
        const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
        const evs = list.length ? list : [e];
        for (const ce of evs) {
          ptrs.set(ce.pointerId, { x: ce.clientX, y: ce.clientY });
          const cA = ptrs.get(gesture.idA), cB = ptrs.get(gesture.idB);
          if (cA && cB) paint.continueRibbon(toPixel({ clientX: cA.x, clientY: cA.y }), toPixel({ clientX: cB.x, clientY: cB.y }));
        }
        return;
      }
      if (gesture.ribbonDone) return;
      const st = gesture.starts.get(e.pointerId);
      const dist = st ? Math.hypot(e.clientX - st.x, e.clientY - st.y) : 0;
      if (S.twoFingerFill && gesture.maxFingers === 2 && ptrs.has(gesture.idA) && ptrs.has(gesture.idB) && dist >= 16) {
        gesture.moved = true;
        gesture.ribbon = true;
        const sA = gesture.starts.get(gesture.idA), sB = gesture.starts.get(gesture.idB);
        const cA = ptrs.get(gesture.idA), cB = ptrs.get(gesture.idB);
        paint.beginRibbon(
          toPixel({ clientX: sA.x, clientY: sA.y }),
          toPixel({ clientX: sB.x, clientY: sB.y }),
          toPixel({ clientX: cA.x, clientY: cA.y }),
          toPixel({ clientX: cB.x, clientY: cB.y })
        );
        return;
      }
      if (dist > 28) gesture.moved = true;
      return;
    }
    if (e.pointerId !== drawId) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    const evs = list.length ? list : [e];
    for (const ce of evs) { const [r, p] = inputFor(ce, 'move'); paint.continueContact(toPixel(ce), r, p); }
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (gesture) {
      if (gesture.ribbon && (e.pointerId === gesture.idA || e.pointerId === gesture.idB)) {
        if (e.type === 'pointercancel') paint.cancelRibbon(false);
        else paint.endRibbon();
        gesture.ribbon = false;
        gesture.ribbonDone = true;
      }
      if (ptrs.size === 0) {
        const cleanTap = !gesture.ribbonDone && !gesture.moved && e.timeStamp - gesture.t < 500 && e.type === 'pointerup';
        if (cleanTap && gesture.maxFingers === 3) {
          if (gesture.isSecondThree) {
            doRedo();
          } else {
            threeTapTimer = setTimeout(() => {
              threeTapTimer = 0;
              if (paint.doUndo()) scheduleSave();
            }, 300);
          }
        } else if (cleanTap && gesture.maxFingers === 2) {
          flushThreeTapUndo();
          openBrushPicker();
        }
        gesture = null;
      }
      return;
    }
    if (e.pointerId === drawId) {
      const [r, p] = inputFor(e, 'up');
      paint.endContact(toPixel(e), r, p);
      drawId = -1;
    }
  };
  vp.addEventListener('pointerup', up);
  vp.addEventListener('pointercancel', up);

  // ---------- settings panel & top-left undo ----------
  const msg = (t) => { $('msg').textContent = t || ''; };
  const toggleSettings = () => { $('settings').hidden = !$('settings').hidden; msg(''); };
  onTap($('settingsBtn'), toggleSettings);
  onTap($('topUndoBtn'), doUndo);
  $('setClose').addEventListener('click', toggleSettings);
  function setStatus() { $('status').textContent = `${paint.w} × ${paint.h} px`; $('wBox').value = paint.w; $('hBox').value = paint.h; $('bgBtn').disabled = S.imported; }
  $('newBtn').addEventListener('click', () => {
    const ws = $('wBox').value.trim(), hs = $('hBox').value.trim();
    const w = /^\d+$/.test(ws) ? +ws : 0, h = /^\d+$/.test(hs) ? +hs : 0;
    if (w < 1 || h < 1 || w > LIMIT_SIDE || h > LIMIT_SIDE || w * h > LIMIT_PX) {
      msg('Enter pixel sizes from 1 to 8,192 per side, up to 16 million pixels in all.'); return;
    }
    msg('');
    clearThreeTapTimer();
    S.imported = false; saveSettings();
    paint.setDimensions(w, h); setStatus(); fit(); scheduleSave(200);
  });
  $('shape').addEventListener('change', (e) => setBrushKind(+e.target.value));
  $('edge').addEventListener('change', (e) => { S.edge = paint.edge = +e.target.value; saveSettings(); });
  $('pressureSize').addEventListener('change', (e) => { S.pressureSize = paint.pressureSize = +e.target.value; saveSettings(); });
  $('straightLine').addEventListener('change', (e) => { S.straightLine = paint.straightLineHold = e.target.checked; saveSettings(); });
  $('twoFingerFill').addEventListener('change', (e) => { S.twoFingerFill = e.target.checked; saveSettings(); });
  $('prevShape').addEventListener('change', (e) => { S.prevShape = clamp(+e.target.value | 0, 0, 2); applyPreviewSettings(); saveSettings(); });
  $('prevSize').addEventListener('change', (e) => { S.prevScale = +e.target.value === 0.6 ? 0.6 : 1; applyPreviewSettings(); saveSettings(); });
  $('painterBtn').addEventListener('click', () => painter.open());
  $('swatchBtn').addEventListener('click', openBrushPicker);
  $('bgBtn').addEventListener('click', () => { if (!S.imported) bgp.open(S.bg); });
  $('taper').addEventListener('change', (e) => { S.taper = e.target.checked; saveSettings(); });
  $('pscale').addEventListener('change', (e) => { S.pscale = +e.target.value; alt.setScale(S.pscale); saveSettings(); });
  $('undoBtn').addEventListener('click', doUndo);
  $('openBtn').addEventListener('click', () => { $('fileIn').value = ''; $('fileIn').click(); });
  $('fileIn').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      const data = await blobToImageData(f);
      if (data.width > LIMIT_SIDE || data.height > LIMIT_SIDE || data.width * data.height > LIMIT_PX)
        throw new Error('Images can be up to 8,192 pixels per side and 16 million pixels in all.');
      clearThreeTapTimer();
      paint.loadImageData(data);
      S.imported = true; saveSettings();
      setStatus(); fit(); msg(''); scheduleSave(200);
    } catch (err) { msg('The PNG could not be opened. ' + (err && err.message ? err.message : '')); }
  });
  $('saveBtn').addEventListener('click', () => {
    paint.flush();
    if (!downloads && !framed) { saveDirect(); return; }
    if (!downloads) { msg('Saving is not available in this view. Open the page in Chrome to save.'); return; }
    $('paint').toBlob((blob) => {
      if (!blob) { msg('The canvas could not be saved.'); return; }
      downloads.save({ filename: 'SurfacePaint.png', data: blob })
        .then(() => msg(''))
        .catch((err) => {
          const c = err && err.code;
          if (c === 'declined') msg('');
          else if (c === 'host_unavailable') msg('This app cannot save files. Open the page in Chrome to save.');
          else if (c === 'rate_limited') msg('A save is already waiting. Try again in a moment.');
          else msg('The canvas could not be saved.');
        });
    }, 'image/png');
  });
  // On its own site (not inside the Claude page), save through the phone's share sheet or a download.
  function saveDirect() {
    $('paint').toBlob(async (blob) => {
      if (!blob) { msg('The canvas could not be saved.'); return; }
      const file = new File([blob], 'SurfacePaint.png', { type: 'image/png' });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'SurfacePaint' }); msg(''); return; }
      } catch (err) { if (err && err.name === 'AbortError') return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'SurfacePaint.png';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      msg('');
    }, 'image/png');
  }
  function fsLabel() { $('fsBtn').textContent = document.fullscreenElement ? 'Exit full screen' : 'Enter full screen'; }
  function toggleFs() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => msg('Full screen is not available in this view.'));
    else msg('Full screen is not available in this view.');
  }
  $('fsBtn').addEventListener('click', toggleFs);
  document.addEventListener('fullscreenchange', fsLabel);
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); }
    else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); doRedo(); }
    else if (e.key === 'F11') { e.preventDefault(); toggleFs(); }
  });

  // ---------- slim brush panel: centered vertical bars, drag, brush picker, minimize ----------
  function slider(el, max, get, set) {
    const thumb = el.querySelector('.thumb');
    const fill = el.querySelector('.fill');
    const pad = 9;
    let id = -1;
    let norm = get() / max;
    const render = (p) => {
      const h = Math.max(1, el.clientHeight - pad * 2);
      const y = pad + (1 - p) * h;
      thumb.style.top = y + 'px';
      fill.style.height = Math.max(0, p * h) + 'px';
    };
    const draw = () => { norm = get() / max; render(norm); };
    const from = (e) => {
      const r = el.getBoundingClientRect(), h = Math.max(1, r.height - pad * 2);
      const p = clamp(1 - (e.clientY - r.top - pad) / h, 0, 1);
      norm = p;
      const next = Math.round(p * max);
      if (next !== get()) set(next);
      render(norm);
    };
    el.addEventListener('pointerdown', (e) => {
      if (id !== -1 || e.button > 0) return;
      closeTypeMenu();
      id = e.pointerId;
      el.classList.add('active');
      el.setPointerCapture(id);
      e.preventDefault();
      e.stopPropagation();
      from(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      from(list.length ? list[list.length - 1] : e);
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = -1;
      el.classList.remove('active');
      saveSettings();
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    return draw;
  }
  function applyBrush() {
    const size = SIZE_OPTS[S.sizeIdx], op = OP_OPTS[S.opIdx];
    $('sizeSlider').setAttribute('aria-valuenow', String(size));
    $('opSlider').setAttribute('aria-valuenow', String(op));
    paint.setBrush(size, op / 100);
  }
  const drawSize = slider($('sizeSlider'), SIZE_OPTS.length - 1, () => S.sizeIdx, (v) => { S.sizeIdx = v; applyBrush(); });
  const drawOp = slider($('opSlider'), OP_OPTS.length - 1, () => S.opIdx, (v) => { S.opIdx = v; applyBrush(); });
  const panel = $('brushPanel');
  function setOffset() { panel.style.setProperty('--dx', S.dx + 'px'); panel.style.setProperty('--dy', S.dy + 'px'); }
  function clampPanel() {
    if (panel.hidden) return;
    const r = panel.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
    if (r.left < 0) S.dx -= r.left; else if (r.right > vw) S.dx -= r.right - vw;
    if (r.height > vh) S.dy -= r.top; else if (r.top < 0) S.dy -= r.top; else if (r.bottom > vh) S.dy -= r.bottom - vh;
    setOffset();
  }
  // Top drag pill moves the brush panel.
  {
    const grip = $('grip'); let id = -1, sx = 0, sy = 0, odx = 0, ody = 0, r0 = null;
    grip.addEventListener('pointerdown', (e) => {
      if (id !== -1 || e.button > 0) return;
      closeTypeMenu();
      id = e.pointerId; grip.setPointerCapture(id); e.preventDefault();
      sx = e.clientX; sy = e.clientY; odx = S.dx; ody = S.dy; r0 = panel.getBoundingClientRect();
    });
    grip.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const ddx = clamp(e.clientX - sx, -r0.left, innerWidth - r0.right), ddy = clamp(e.clientY - sy, -r0.top, innerHeight - r0.bottom);
      S.dx = odx + ddx; S.dy = ody + ddy; setOffset();
    });
    const end = (e) => { if (e.pointerId === id) { id = -1; saveSettings(); } };
    grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  }
  // BRUSH pill: tap toggles the brush-type menu, drag moves the brush panel.
  {
    const btn = $('brushTypeBtn'); let id = -1, sx = 0, sy = 0, odx = 0, ody = 0, r0 = null, dragged = false, lastPtr = 0;
    btn.addEventListener('pointerdown', (e) => {
      if (id !== -1 || e.button > 0) return;
      id = e.pointerId; dragged = false; lastPtr = performance.now();
      btn.setPointerCapture(id); e.preventDefault(); e.stopPropagation();
      sx = e.clientX; sy = e.clientY; odx = S.dx; ody = S.dy; r0 = panel.getBoundingClientRect();
    });
    btn.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!dragged) {
        if (Math.hypot(dx, dy) < 8) return;
        dragged = true;
        closeTypeMenu();
      }
      const ddx = clamp(dx, -r0.left, innerWidth - r0.right), ddy = clamp(dy, -r0.top, innerHeight - r0.bottom);
      S.dx = odx + ddx; S.dy = ody + ddy; setOffset();
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = -1;
      if (dragged) saveSettings();
      else if (e.type === 'pointerup') toggleTypeMenu();
    };
    btn.addEventListener('pointerup', end); btn.addEventListener('pointercancel', end);
    btn.addEventListener('click', () => { if (performance.now() - lastPtr < 450) return; toggleTypeMenu(); });
  }
  function showPanel(min, keep) {
    if (min) closeTypeMenu();
    panel.hidden = min; $('bpRestore').hidden = !min;
    if (!keep) { S.panelMin = min; saveSettings(); }
    if (!min) layout();
  }
  onTap($('bpMin'), () => showPanel(true));
  onTap($('bpRestore'), () => showPanel(false));

  // Clicking or tapping outside the brush-type menu closes the menu (brush panel only minimizes via its minimize button).
  document.addEventListener('pointerdown', (e) => {
    const t = e.target;
    if (!typeMenu.hidden && !typeMenu.contains(t) && !$('brushTypeBtn').contains(t)) {
      closeTypeMenu();
    }
  }, true);

  function layout() {
    const sh = clamp(innerHeight * 0.25, 130, 210) + 'px';
    $('sizeSlider').style.height = sh; $('opSlider').style.height = sh;
    closeTypeMenu();
    drawSize(); drawOp();
    fit();
    clampPanel();
    for (const w of document.querySelectorAll('.float')) clampWindow(w);
    if (painter.visible) { painter.fit(); clampWindow(painter.win); if (!painter.preview.hidden) clampWindow(painter.preview); }
    if (ovCtx && paint.loupe && paint.eye) paint.onLoupe(true, paint.eye);
  }
  new ResizeObserver(layout).observe(vp);

  // Hosted on its own site: work offline, auto-update the installed phone app when a new
  // version is published, and go full screen after the first touch.
  const APP_CACHE = 'surfacepaint-v9';
  if (!framed) {
    if ('serviceWorker' in navigator) {
      let pendingReload = false;
      let hasController = !!navigator.serviceWorker.controller;
      const reloadForUpdate = (ver) => {
        const key = 'surfacepaint.reloaded';
        if (ver && sessionStorage.getItem(key) === ver) return;
        if (drawId !== -1 || ptrs.size > 0) { pendingReload = true; return; }
        if (ver) { try { sessionStorage.setItem(key, ver); } catch (_) { /* ignore */ } }
        let reloaded = false;
        const go = () => { if (!reloaded) { reloaded = true; location.reload(); } };
        saveNow(go);
        setTimeout(go, 800);
      };
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hasController) { hasController = true; return; }
        reloadForUpdate('ctrl-' + APP_CACHE);
      });
      navigator.serviceWorker.register('sw.js?v=' + encodeURIComponent(APP_CACHE), { updateViaCache: 'none' }).catch(() => {});

      let lastCheck = 0;
      const checkUpdate = async () => {
        if (document.visibilityState !== 'visible' || Date.now() - lastCheck < 30000) return;
        lastCheck = Date.now();
        try {
          // Unique query bypasses Cloudflare's /assets/* CDN cache as well as the browser HTTP cache.
          const res = await fetch('sw.js?_=' + Date.now(), { cache: 'no-store' });
          if (!res.ok) return;
          const m = (await res.text()).match(/const\s+CACHE\s*=\s*'([^']+)'/);
          if (m && m[1] !== APP_CACHE) {
            // Register the new versioned worker URL so Chrome installs the fresh cache and activates it.
            await navigator.serviceWorker.register('sw.js?v=' + encodeURIComponent(m[1]), { updateViaCache: 'none' });
          }
        } catch (_) { /* offline: stay on cached copy */ }
      };
      setTimeout(checkUpdate, 2000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
      addEventListener('online', checkUpdate);
      addEventListener('pointerup', () => { if (pendingReload && drawId === -1 && ptrs.size === 0) { pendingReload = false; reloadForUpdate('done-' + APP_CACHE); } });
    }
    const fsMode = () => matchMedia('(display-mode: fullscreen)').matches || !!document.fullscreenElement;
    let asked = false;
    addEventListener('pointerup', () => {
      if (asked || fsMode() || !document.documentElement.requestFullscreen) return;
      asked = true;
      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }, true);
  }

  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
  addEventListener('pagehide', () => saveNow());

  // ---------- start ----------
  async function start(hot) {
    readSettings(hot);
    paint.kind = S.kind; paint.edge = S.edge; paint.pressureSize = S.pressureSize; paint.straightLineHold = S.straightLine;
    syncBrushTypeUI(); $('edge').value = String(S.edge);
    $('pressureSize').value = String(S.pressureSize);
    $('straightLine').checked = !!S.straightLine;
    $('twoFingerFill').checked = !!S.twoFingerFill;
    $('prevShape').value = String(S.prevShape);
    $('prevSize').value = String(S.prevScale);
    $('taper').checked = !!S.taper; $('pscale').value = String(S.pscale);
    syncColorSwatch();
    paint.background = { ...S.bg }; paint.brush = { ...S.brush };
    applyBrush(); setOffset();
    let restored = false;
    try {
      const rec = await dbGet();
      if (rec && rec.blob) {
        const data = await blobToImageData(rec.blob);
        if (rec.bg) { S.bg = rec.bg; paint.background = { ...rec.bg }; }
        S.imported = !!rec.imported;
        paint.loadImageData(data); restored = true;
      }
    } catch (e) { restored = false; }
    if (!restored) { S.imported = false; paint.setDimensions(1500, 1000); }
    setStatus();
    alt.setScale(S.pscale);
    applyPreviewSettings();
    showPanel(!!S.panelMin || innerWidth < 600, true); // start minimized on a folded phone, without changing the saved choice
    layout();
    openBrushPicker(); // the Surface build opens the picker at launch
    const h = window.claude && window.claude.hot;
    if (h && h.snapshot) h.snapshot(() => ({ settings: S }));
    try { if (window.claude && window.claude.use) window.claude.use('downloads').then((d) => { downloads = d; }).catch(() => {}); } catch (e) { /* none */ }
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
}
