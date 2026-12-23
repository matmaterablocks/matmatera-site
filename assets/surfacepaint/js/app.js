// SurfacePaint web: wiring for the canvas, panels and pickers (MainWindow.xaml.cs).
'use strict';
{
  const { PaintSurface, AltPicker, PainterWindow, BgPicker, clampWindow, css, same, clamp } = window.SP;
  const $ = (id) => document.getElementById(id);
  const LIMIT_SIDE = 8192, LIMIT_PX = 16000000; // lower than the Surface build (12,000 / 64M) to fit phone memory
  const SIZE_OPTS = [], OP_OPTS = [];
  for (let s = 1; s <= 32; s++) SIZE_OPTS.push(s);
  for (let s = 36; s <= 64; s += 4) SIZE_OPTS.push(s);
  for (let s = 72; s <= 128; s += 8) SIZE_OPTS.push(s);
  for (let s = 144; s <= 256; s += 16) SIZE_OPTS.push(s);
  for (let s = 288; s <= 512; s += 32) SIZE_OPTS.push(s);
  for (let o = 0; o <= 50; o += 5) OP_OPTS.push(o);
  for (let o = 51; o <= 100; o++) OP_OPTS.push(o);
  const KEY = 'surfacepaint.settings.v1';

  const S = { brush: { r: 23, g: 23, b: 23 }, bg: { r: 167, g: 162, b: 173 }, sizeIdx: SIZE_OPTS.indexOf(7), opIdx: OP_OPTS.indexOf(100),
    kind: 0, edge: 0, taper: false, pscale: 1, imported: false, dx: 0, dy: 0, panelMin: false };

  const paint = new PaintSurface($('paint'));
  const alt = new AltPicker(), painter = new PainterWindow(), bgp = new BgPicker();
  let brushBefore = S.brush, pending = false;
  let downloads = null;

  // ---------- settings persistence ----------
  function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage may be off */ } }
  function readSettings(hot) {
    let src = hot && hot.settings;
    if (!src) { try { src = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { src = null; } }
    if (src && typeof src === 'object') for (const k of Object.keys(S)) if (k in src) S[k] = src[k];
    S.sizeIdx = clamp(S.sizeIdx | 0, 0, SIZE_OPTS.length - 1); S.opIdx = clamp(S.opIdx | 0, 0, OP_OPTS.length - 1);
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
  function saveNow() {
    clearTimeout(saveTimer);
    if (!paint.w) return;
    paint.flush();
    try {
      $('paint').toBlob((blob) => { if (blob) dbPut({ blob, w: paint.w, h: paint.h, bg: S.bg, imported: S.imported }).catch(() => {}); }, 'image/png');
    } catch (e) { /* ignore */ }
  }
  async function blobToImageData(blob) {
    const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0);
    const data = x.getImageData(0, 0, bmp.width, bmp.height);
    bmp.close && bmp.close();
    return data;
  }

  // ---------- colors ----------
  function applyPicked(c, background) {
    if (background) S.bg = { ...c };
    else { S.brush = { ...c }; $('swatch').style.background = css(c); }
    paint.setSurface(S.bg, S.brush);
    saveSettings();
    if (background) scheduleSave();
  }
  paint.onColorPicked = (c) => {
    if (bgp.visible) { bgp.setColorFromCanvas(c); applyPicked(c, true); return; }
    if (alt.visible) { alt.setColor(c); brushBefore = c; pending = false; }
    applyPicked(c, false);
  };
  paint.onPaintingStarted = () => { if (pending) { pending = false; brushBefore = S.brush; } };
  paint.onStrokeDone = () => scheduleSave();
  alt.onChange = (c) => { pending = !same(c, brushBefore); applyPicked(c, false); };
  alt.onClose = () => { if (pending) { pending = false; applyPicked(brushBefore, false); } };
  painter.onChange = (c) => applyPicked(c, false);
  bgp.onChange = (c) => applyPicked(c, true);
  function openBrushPicker() {
    if (alt.visible) { alt.activate(); return; }
    brushBefore = S.brush; pending = false;
    alt.open(S.brush);
  }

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

  // ---------- eyedropper loupe ----------
  paint.onLoupe = (on, pt) => {
    const vw = vp.clientWidth, vh = vp.clientHeight;
    ovCtx.clearRect(0, 0, vw, vh);
    if (!on || !pt) return;
    paint.flush();
    const D = 112, R = 14, p = toScreen(pt);
    let x = p.x - D / 2 + 36, y = p.y - D / 2 - 80;
    if (x + D > vw - 4) x = p.x - D / 2 - 36;
    if (y < 4) y = p.y + 24;
    x = clamp(x, 4, Math.max(4, vw - D - 4)); y = clamp(y, 4, Math.max(4, vh - D - 4));
    const sxp = clamp(Math.floor(pt.x) - R, 0, Math.max(0, paint.w - 2 * R)), syp = clamp(Math.floor(pt.y) - R, 0, Math.max(0, paint.h - 2 * R));
    const sw = Math.min(2 * R, paint.w), sh = Math.min(2 * R, paint.h);
    const c = ovCtx, cx = x + D / 2, cy = y + D / 2;
    c.save(); c.beginPath(); c.arc(cx, cy, D / 2, 0, Math.PI * 2); c.clip();
    c.translate(cx, cy); if (paint.rotated) c.rotate(Math.PI / 2);
    c.drawImage(cv, sxp, syp, sw, sh, -D / 2, -D / 2, D, D);
    c.restore();
    c.lineWidth = 3; c.strokeStyle = '#fff'; c.beginPath(); c.arc(cx, cy, D / 2, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 1; c.strokeStyle = '#000'; c.beginPath(); c.arc(cx, cy, D / 2 - 2, 0, Math.PI * 2); c.stroke();
  };

  // ---------- painting input ----------
  const ptrs = new Map();
  let drawId = -1, gesture = null, taperP = 1, lastPos = null, lastT = 0;
  function inputFor(e, first) {
    if (e.pointerType === 'pen') { const p = clamp(e.pressure, 0, 1); return [paint.radiusFor(p), p]; }
    if (S.taper) {
      if (first) { taperP = 1; }
      else {
        const dt = Math.max(1, e.timeStamp - lastT), v = Math.hypot(e.clientX - lastPos.x, e.clientY - lastPos.y) / dt;
        const target = clamp(1 - (v - 0.3) / 2.2, 0, 1);
        taperP += (target - taperP) * 0.25;
      }
      lastPos = { x: e.clientX, y: e.clientY }; lastT = e.timeStamp;
      return [paint.radiusFor(taperP), taperP];
    }
    return [paint.size / 2, paint.defaultPressure];
  }
  function rightClick() {
    paint.cancelContact(false); drawId = -1;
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
      // A second finger: drop the stroke under way and treat it as a two-finger tap (the Surface right-tap).
      if (drawId !== -1) { paint.cancelContact(true); drawId = -1; }
      if (!gesture) gesture = { t: e.timeStamp, moved: ptrs.size > 2, starts: new Map([...ptrs].map(([k, v]) => [k, { ...v }])) };
      else gesture.moved = true;
      return;
    }
    if (gesture || drawId !== -1) return;
    drawId = e.pointerId;
    const [r, p] = inputFor(e, true);
    paint.beginContact(toPixel(e), r, p);
  });
  vp.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture) {
      const st = gesture.starts.get(e.pointerId);
      if (st && Math.hypot(e.clientX - st.x, e.clientY - st.y) > 24) gesture.moved = true;
      return;
    }
    if (e.pointerId !== drawId) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    const evs = list.length ? list : [e];
    for (const ce of evs) { const [r, p] = inputFor(ce, false); paint.continueContact(toPixel(ce), r, p); }
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (gesture) {
      if (ptrs.size === 0) {
        if (!gesture.moved && e.timeStamp - gesture.t < 500 && e.type === 'pointerup') openBrushPicker();
        gesture = null;
      }
      return;
    }
    if (e.pointerId === drawId) {
      const [r, p] = inputFor(e, false);
      paint.endContact(toPixel(e), r, p);
      drawId = -1;
    }
  };
  vp.addEventListener('pointerup', up);
  vp.addEventListener('pointercancel', up);

  // ---------- settings panel ----------
  const msg = (t) => { $('msg').textContent = t || ''; };
  const toggleSettings = () => { $('settings').hidden = !$('settings').hidden; msg(''); };
  $('settingsBtn').addEventListener('click', toggleSettings);
  $('setClose').addEventListener('click', toggleSettings);
  function setStatus() { $('status').textContent = `${paint.w} × ${paint.h} px`; $('wBox').value = paint.w; $('hBox').value = paint.h; $('bgBtn').disabled = S.imported; }
  $('newBtn').addEventListener('click', () => {
    const ws = $('wBox').value.trim(), hs = $('hBox').value.trim();
    const w = /^\d+$/.test(ws) ? +ws : 0, h = /^\d+$/.test(hs) ? +hs : 0;
    if (w < 1 || h < 1 || w > LIMIT_SIDE || h > LIMIT_SIDE || w * h > LIMIT_PX) {
      msg('Enter pixel sizes from 1 to 8,192 per side, up to 16 million pixels in all.'); return;
    }
    msg('');
    S.imported = false; saveSettings();
    paint.setDimensions(w, h); setStatus(); fit(); scheduleSave(200);
  });
  $('shape').addEventListener('change', (e) => { S.kind = paint.kind = +e.target.value; saveSettings(); });
  $('edge').addEventListener('change', (e) => { S.edge = paint.edge = +e.target.value; saveSettings(); });
  $('painterBtn').addEventListener('click', () => painter.open());
  $('swatchBtn').addEventListener('click', openBrushPicker);
  $('bgBtn').addEventListener('click', () => { if (!S.imported) bgp.open(S.bg); });
  $('taper').addEventListener('change', (e) => { S.taper = e.target.checked; saveSettings(); });
  $('pscale').addEventListener('change', (e) => { S.pscale = +e.target.value; alt.setScale(S.pscale); saveSettings(); });
  const doUndo = () => { if (paint.doUndo()) scheduleSave(); };
  $('undoBtn').addEventListener('click', doUndo);
  $('bpUndo').addEventListener('click', doUndo);
  $('openBtn').addEventListener('click', () => { $('fileIn').value = ''; $('fileIn').click(); });
  $('fileIn').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      const data = await blobToImageData(f);
      if (data.width > LIMIT_SIDE || data.height > LIMIT_SIDE || data.width * data.height > LIMIT_PX)
        throw new Error('Images can be up to 8,192 pixels per side and 16 million pixels in all.');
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
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); doUndo(); }
    else if (e.key === 'F11') { e.preventDefault(); toggleFs(); }
  });

  // ---------- brush panel: size and opacity sliders, drag, minimize ----------
  function slider(el, max, get, set) {
    const thumb = el.querySelector('.thumb');
    let id = -1;
    const draw = () => { const h = el.clientHeight - 48; thumb.style.top = (1 - get() / max) * h + 'px'; };
    const from = (e) => {
      const r = el.getBoundingClientRect(), h = Math.max(1, r.height - 48);
      const prog = 1 - clamp((e.clientY - r.top - 24) / h, 0, 1);
      set(Math.round(prog * max)); draw();
    };
    el.addEventListener('pointerdown', (e) => { if (id !== -1) return; id = e.pointerId; el.setPointerCapture(id); e.preventDefault(); from(e); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) from(e); });
    const end = (e) => { if (e.pointerId === id) { id = -1; saveSettings(); } };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    return draw;
  }
  function applyBrush() {
    const size = SIZE_OPTS[S.sizeIdx], op = OP_OPTS[S.opIdx];
    $('sizeText').textContent = size + ' px'; $('opText').textContent = op + '%';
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
  {
    const grip = $('grip'); let id = -1, sx = 0, sy = 0, odx = 0, ody = 0, r0 = null;
    grip.addEventListener('pointerdown', (e) => { if (id !== -1) return; id = e.pointerId; grip.setPointerCapture(id); e.preventDefault(); sx = e.clientX; sy = e.clientY; odx = S.dx; ody = S.dy; r0 = panel.getBoundingClientRect(); });
    grip.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const ddx = clamp(e.clientX - sx, -r0.left, innerWidth - r0.right), ddy = clamp(e.clientY - sy, -r0.top, innerHeight - r0.bottom);
      S.dx = odx + ddx; S.dy = ody + ddy; setOffset();
    });
    const end = (e) => { if (e.pointerId === id) { id = -1; saveSettings(); } };
    grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  }
  function showPanel(min, keep) { panel.hidden = min; $('bpRestore').hidden = !min; if (!keep) { S.panelMin = min; saveSettings(); } if (!min) { layout(); } }
  $('bpMin').addEventListener('click', () => showPanel(true));
  $('bpRestore').addEventListener('click', () => showPanel(false));

  function layout() {
    const sh = clamp(innerHeight * 0.25, 130, 210) + 'px';
    $('sizeSlider').style.height = sh; $('opSlider').style.height = sh;
    drawSize(); drawOp();
    fit();
    clampPanel();
    for (const w of document.querySelectorAll('.float')) clampWindow(w);
    if (painter.visible) { painter.fit(); clampWindow(painter.win); }
    if (ovCtx && paint.loupe && paint.eye) paint.onLoupe(true, paint.eye);
  }
  new ResizeObserver(layout).observe(vp);

  // Hosted on its own site: work offline, and go full screen after the first touch when the
  // installed app isn't already full screen (the browser only allows it after a tap).
  if (!framed) {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    const fsMode = () => matchMedia('(display-mode: fullscreen)').matches || !!document.fullscreenElement;
    let asked = false;
    addEventListener('pointerup', () => {
      if (asked || fsMode() || !document.documentElement.requestFullscreen) return;
      asked = true;
      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }, true);
  }

  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
  addEventListener('pagehide', saveNow);

  // ---------- start ----------
  async function start(hot) {
    readSettings(hot);
    paint.kind = S.kind; paint.edge = S.edge;
    $('shape').value = String(S.kind); $('edge').value = String(S.edge);
    $('taper').checked = !!S.taper; $('pscale').value = String(S.pscale);
    $('swatch').style.background = css(S.brush);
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
