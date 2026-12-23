/* Paint reference: the Cutouts screen. Tap or loop an object to lift it off the photo, then move or resize it.
   see.js recognizes the object, cut.js cuts it out cleanly and fills in behind it.
   Positions are kept in photo pixels: x, y = how far it moved, s = its size, measured from its foot so it stays standing. */
"use strict";
function makeCutouts({ $, say, remember, state, idle }) {
  const box = $("cuts"), scene = $("scene"), over = $("over"), grip = $("grip"), size = $("size");
  let worker = null, seer = null, stage = "", got = 0, spot = null, M = null, photo = 0, cuts = [], pick = 0, mode = "", loop = null, act = null, nextId = 1, waiting = false, filling = "", trouble = "", isOpen = false;
  const data = new Map(), behind = new Map(); // cutout pictures by id; what's behind them, by which cutouts exist
  const key = () => cuts.map(c => c.id).sort((a, b) => a - b).join(), chosen = () => cuts.find(c => c.id === pick), moved = c => c.x || c.y || c.s !== 1;
  const canvas = (w, h, px) => { const c = document.createElement("canvas"); c.width = w; c.height = h; if (px) c.getContext("2d").putImageData(new ImageData(px, w, h), 0, 0); return c; };

  const jobs = new Map(); // taps and loops waiting for an answer
  const finish = (id, d) => { d.c = canvas(d.w, d.h, d.px); d.line = trace(d); data.set(id, d); };
  function swap(from, to) { // a new outline for the same object; keep it where it stood
    const o = data.get(from), d = data.get(to); cuts = cuts.map(c => { if (c.id !== from) return c; const n = { ...c, id: to }; n.x = c.x + (o.x + o.w / 2 - d.x - d.w / 2) * (1 - c.s); n.y = c.y + (o.y + o.h - d.y - d.h) * (1 - c.s); return moved(c) ? hold(n) : n; }); if (pick === from) pick = to;
  }

  function hint() {
    if (trouble) return trouble;
    if (waiting) return stage === "load" ? `Getting the object finder${got ? `, ${got}%` : ""}. The first time takes longer.` : stage === "study" ? "Studying the photo, once for each photo…" : "Finding it…";
    if (mode) return mode === "more" ? "Tap or loop the part to add." : "Tap or loop the part to take away.";
    if (filling) return "Filling in behind it…";
    const c = chosen(); if (!c) return cuts.length ? "Tap another object, or tap a cutout to pick it." : "Tap an object to cut it out, or loop it.";
    return Object.values(data.get(c.id).touch).some(Boolean) ? "This one runs off the photo, so it stays at that edge." : "Drag it to move it. Drag the dot to resize it.";
  }
  function start() {
    worker = new Worker(FILES + "cut.js" + V);
    worker.onmessage = ({ data: m }) => {
      if (m.photo !== photo) return;
      if (m.type === "fill") { behind.set(m.key, new Map(m.f.map((p, i) => [m.ids[i], { ...p, px: null, c: canvas(p.w, p.h, p.px) }]))); if (behind.size > 8) behind.delete(behind.keys().next().value); filling = ""; fill(); }
      else if (m.type === "error" && m.during === "fill") { filling = ""; trouble = "The space behind it couldn’t be filled in. Try again with fewer cutouts."; }
      else {
        waiting = false; spot = null; const d = m.cut;
        if (!d) trouble = m.old ? "That didn’t change it. Try a loop instead." : "Nothing to cut out there. Try a loop around it.";
        else {
          const before = state(), old = cuts.find(c => c.id === m.old); finish(m.id, d); if (m.old && !old) return refresh();
          if (old) swap(old.id, m.id);
          else {
            const n = { id: m.id, x: 0, y: 0, s: 1 }, i = cuts.findIndex(c => (m.under || []).includes(c.id)); cuts = i < 0 ? [...cuts, n] : [...cuts.slice(0, i), n, ...cuts.slice(i)]; // behind whatever stands in front of it
            for (const { old: o, cut } of m.also || []) if (cuts.some(c => c.id === o)) { const id = nextId++; finish(id, cut); swap(o, id); }
          }
          pick = m.id; mode = ""; remember(before); fill();
        }
      }
      refresh();
    };
    worker.onerror = () => { waiting = false; filling = ""; trouble = "Cutouts didn’t load. Reload the page to try again."; refresh(); };
    seer = new Worker(FILES + "see.js" + V);
    seer.onmessage = ({ data: m }) => {
      if (m.photo !== photo) return;
      if (m.type === "stage") { stage = m.stage; got = m.done || 0; }
      else if (m.type === "seen") cutOut(m.id, m.seen);
      else if (m.during === "photo") stage = "failed";
      else cutOut(m.id, null);
      refresh();
    };
    seer.onerror = () => { stage = "failed"; for (const id of [...jobs.keys()]) cutOut(id, null); refresh(); };
  }
  /* ask what object is at a tap or in a loop, then cut it out */
  function find(job) {
    const id = nextId++, k = Math.max(M.w, M.h), n = ([x, y]) => [x / k, y / k]; jobs.set(id, job); waiting = true; trouble = "";
    if (stage === "failed") cutOut(id, null); else seer.postMessage({ type: "look", photo, id, small: job.add === false, tap: job.tap && n(job.tap), loop: job.loop && job.loop.map(n) });
  }
  function cutOut(id, seen) {
    const j = jobs.get(id); if (!j) return; jobs.delete(id);
    if (!seen && j.tap) { waiting = false; spot = null; trouble = "Tapping didn’t work here. Draw a close loop around it instead."; return; }
    if (j.old) { if (!data.has(j.old)) { waiting = false; return; } worker.postMessage({ type: "edge", id, old: j.old, base: bare(j.old), add: j.add, seen }); }
    else worker.postMessage({ type: "edge", id, seen, loop: j.loop, others: cuts.map(c => ({ ...bare(c.id), id: c.id })) });
  }
  const bare = i => { const { x, y, w, h, px } = data.get(i); return { x, y, w, h, px, touch: data.get(i).touch }; };
  function fill() { // make up the hidden parts, once per set of cutouts
    if (filling || !cuts.length || behind.has(key()) || !worker) return;
    filling = key(); const ids = cuts.map(c => c.id), spare = [...data.keys()].filter(i => !ids.includes(i)).slice(-6); // objects put back still shouldn't be borrowed from
    worker.postMessage({ type: "fill", key: filling, ids, cuts: ids.map(bare), avoid: spare.map(bare) });
  }
  function trace(d) { // a light line with a dark one around it, just outside the cutout
    const k = Math.min(1, 700 / Math.max(d.w, d.h)), p = 5, w = Math.ceil(d.w * k), h = Math.ceil(d.h * k), c = canvas(w + 2 * p, h + 2 * p), x = c.getContext("2d");
    const flat = canvas(c.width, c.height), f = flat.getContext("2d"), ring = (color, r) => { f.globalCompositeOperation = "source-over"; f.clearRect(0, 0, c.width, c.height); f.drawImage(d.c, p, p, w, h); f.globalCompositeOperation = "source-in"; f.fillStyle = color; f.fillRect(0, 0, c.width, c.height); for (let a = 0; a < 16; a++) x.drawImage(flat, Math.cos(a * Math.PI / 8) * r, Math.sin(a * Math.PI / 8) * r); };
    ring("#000", 4); ring("#fff", 2.6); x.globalCompositeOperation = "destination-out"; for (let i = 0; i < 3; i++) x.drawImage(d.c, p, p, w, h);
    return { c, k, p };
  }
  const place = c => { const d = data.get(c.id); return { x: d.x + d.w / 2 + c.x - d.w * c.s / 2, y: d.y + d.h + c.y - d.h * c.s, w: d.w * c.s, h: d.h * c.s }; };
  function hold(c) { // whatever the photo cut off stays cut off by the frame
    const d = data.get(c.id), t = d.touch, o = { ...c, s: Math.min(1.6, Math.max((t.l && t.r) || (t.t && t.b) ? 1 : .5, c.s)) };
    let p = place(o); o.x += Math.min(M.w - p.x - p.w / 2, Math.max(-p.x - p.w / 2, 0)); o.y += Math.min(M.h - p.y - p.h / 2, Math.max(-p.y - p.h / 2, 0));
    p = place(o); if (t.l && p.x > 0) o.x -= p.x; if (t.r && p.x + p.w < M.w) o.x += M.w - p.x - p.w; if (t.t && p.y > 0) o.y -= p.y; if (t.b && p.y + p.h < M.h) o.y += M.h - p.y - p.h;
    return o;
  }
  function compose(x, W, H) {
    const k = W / M.w, l = H / M.h, B = behind.get(key()); x.imageSmoothingQuality = "high"; x.drawImage(M.c, 0, 0, W, H);
    if (B) for (const c of cuts) if (moved(c)) { const p = B.get(c.id); x.drawImage(p.c, p.x * k, p.y * l, p.w * k, p.h * l); }
    for (const c of cuts) { const p = place(c); x.drawImage(data.get(c.id).c, p.x * k, p.y * l, p.w * k, p.h * l); }
  }
  function draw() {
    if (!isOpen || !M) return;
    const r = devicePixelRatio || 1, cw = box.clientWidth, ch = box.clientHeight, k = Math.min(r, M.w / cw || 1, 1600 / Math.max(cw, ch)), W = Math.max(1, Math.round(cw * k)), H = Math.max(1, Math.round(ch * k));
    if (scene.width !== W || scene.height !== H) { scene.width = W; scene.height = H; } compose(scene.getContext("2d"), W, H);
    const V = Math.max(1, Math.round(cw * r)), U = Math.max(1, Math.round(ch * r)); if (over.width !== V || over.height !== U) { over.width = V; over.height = U; }
    const x = over.getContext("2d"), q = V / M.w; x.clearRect(0, 0, V, U);
    const c = chosen(); grip.hidden = !c || !!mode || !!loop || waiting;
    if (c) {
      const p = place(c), { c: l, k: lk, p: pad } = data.get(c.id).line, g = pad / lk * c.s; x.drawImage(l, (p.x - g) * q, (p.y - g) * q, l.width / lk * c.s * q, l.height / lk * c.s * q);
      grip.style.left = Math.min(cw - 14, Math.max(14, (p.x + p.w) * cw / M.w)) + "px"; grip.style.top = Math.min(ch - 14, Math.max(14, p.y * ch / M.h)) + "px";
    }
    if (spot) for (const [w, c] of [[9, "#000"], [7, "#fff"]]) { x.fillStyle = c; x.beginPath(); x.arc(spot[0] * q, spot[1] * q, w * r, 0, 7); x.fill(); }
    if (loop && loop.length > 1) for (const [w, s] of [[5, "#000"], [2.5, "#fff"]]) { x.lineWidth = w * r; x.strokeStyle = s; x.lineJoin = x.lineCap = "round"; x.beginPath(); loop.forEach(([a, b], i) => x[i ? "lineTo" : "moveTo"](a * q, b * q)); x.stroke(); }
  }
  let queued = 0; const later = () => { queued ||= requestAnimationFrame(() => { queued = 0; draw(); }); };
  function refresh() {
    const c = chosen(); if (!c) mode = "";
    for (const b of ["more", "less", "front", "back", "size"]) $(b).disabled = !c || waiting;
    $("more").setAttribute("aria-pressed", mode === "more"); $("less").setAttribute("aria-pressed", mode === "less"); if (c) size.value = c.s * 100; else size.value = 100;
    if (isOpen) idle(); draw();
  }
  const change = (c, f) => { cuts = cuts.map(q => q.id === c.id ? hold({ ...q, ...f }) : q); };

  /* fingers: inside a cutout moves it, anywhere else draws a loop, two fingers resize */
  const at = e => { const b = box.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * M.w, (e.clientY - b.top) / b.height * M.h]; };
  const hit = ([x, y]) => [...cuts].reverse().find(c => { const d = data.get(c.id), p = place(c), u = Math.floor((x - p.x) / c.s), v = Math.floor((y - p.y) / c.s); return u >= 0 && v >= 0 && u < d.w && v < d.h && d.px[(v * d.w + u) * 4 + 3] > 60; });
  const grab = p => { const c = hit(p); if (!c) return; const q = place(c), g = Math.min(Math.max(M.w, M.h) * .018, Math.min(q.w, q.h) * .12); return [[g, 0], [-g, 0], [0, g], [0, -g]].every(([u, v]) => hit([p[0] + u, p[1] + v]) || (p[0] + u < 0 || p[1] + v < 0 || p[0] + u >= M.w || p[1] + v >= M.h)) ? c : null; }; // at an object's edge you are more likely starting a loop
  box.onpointerdown = e => {
    if (!M || waiting || e.button) return; trouble = "";
    if (act) { // a second finger
      if (act.two || !chosen()) return; loop = null; const c = act.move ? cuts.find(q => q.id === act.move.id) : chosen(), a = act.now, b = [e.clientX, e.clientY];
      act = { ...act, two: e.pointerId, other: b, move: null, c: { ...c }, d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m0: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; box.setPointerCapture(e.pointerId); return later();
    }
    const p = at(e), c = mode ? null : grab(p), now = [e.clientX, e.clientY];
    if (e.target === grip) { const q = chosen(), f = place(q), foot = [f.x + f.w / 2, f.y + f.h]; act = { id: e.pointerId, now, before: state(), size: { ...q }, foot, d0: Math.hypot(p[0] - foot[0], p[1] - foot[1]) || 1 }; }
    else act = { id: e.pointerId, now, p, from: now, before: state(), move: c ? { ...c } : null, was: pick, far: false };
    if (!c && e.target !== grip) loop = [p]; if (c) pick = c.id;
    box.setPointerCapture(e.pointerId); refresh();
  };
  box.onpointermove = e => {
    if (!act || (e.pointerId !== act.id && e.pointerId !== act.two)) return;
    const n = [e.clientX, e.clientY], k = M.w / box.clientWidth; if (e.pointerId === act.two) act.other = n; else act.now = n;
    if (act.two) { const [a, b] = [act.now, act.other], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; act.far = true; change(act.c, { s: act.c.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / act.d0, x: act.c.x + (m[0] - act.m0[0]) * k, y: act.c.y + (m[1] - act.m0[1]) * k }); }
    else if (act.size) { const p = at(e); act.far = true; change(act.size, { x: act.size.x, y: act.size.y, s: act.size.s * Math.hypot(p[0] - act.foot[0], p[1] - act.foot[1]) / act.d0 }); }
    else {
      if (Math.hypot(n[0] - act.from[0], n[1] - act.from[1]) > (e.pointerType === "mouse" ? 5 : 12)) act.far = true; if (!act.far) return;
      if (act.move) change(act.move, { x: act.move.x + (n[0] - act.from[0]) * k, y: act.move.y + (n[1] - act.from[1]) * k });
      else for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = at(q), l = loop[loop.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > k * 2) loop.push(p.map((v, i) => Math.min(i ? M.h : M.w, Math.max(0, v)))); }
    }
    if (chosen()) size.value = chosen().s * 100; later();
  };
  box.onpointerup = e => {
    if (!act || (e.pointerId !== act.id && e.pointerId !== act.two)) return;
    const a = act, l = loop; act = null; loop = null;
    if (a.move && !a.far && a.was === a.move.id) pick = 0; // tapping the picked one lets go of it
    if (a.two || a.size || a.move) { if (a.far && state() !== a.before) remember(a.before); return refresh(); }
    const xs = l.map(p => p[0]), ys = l.map(p => p[1]), big = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), c = chosen();
    if (l.length < 6 || big < Math.max(Math.max(M.w, M.h) * .02, 16 * M.w / box.clientWidth)) { // a tap
      const h = mode ? null : hit(a.p); if (h) { pick = h.id; return refresh(); }
      spot = a.p; let t = a.p; if (mode) { const p = place(c), d = data.get(c.id); t = [Math.min(M.w - 1, Math.max(0, (t[0] - p.x) / c.s + d.x)), Math.min(M.h - 1, Math.max(0, (t[1] - p.y) / c.s + d.y))]; find({ tap: t, old: c.id, add: mode === "more" }); } else { pick = 0; find({ tap: t }); }
      return refresh();
    }
    if (!mode) for (const q of l) for (const [i, z] of [[0, M.w], [1, M.h]]) { if (q[i] < z * .006) q[i] = 0; if (q[i] > z * .994) q[i] = z; } // near the edge of the photo means up to it
    if (mode) { // the loop is drawn where the cutout now stands; bring it back to where it came from
      const p = place(c), d = data.get(c.id); worker.postMessage({ type: "edge", id: nextId++, old: c.id, base: bare(c.id), add: mode === "more", loop: l.map(([u, v]) => [(u - p.x) / c.s + d.x, (v - p.y) / c.s + d.y]) });
    } else { pick = 0; find({ loop: l }); }
    waiting = true; refresh();
  };
  box.onpointercancel = () => { if (act && act.far && state() !== act.before) remember(act.before); act = null; loop = null; refresh(); };
  box.onkeydown = e => {
    const c = chosen(), g = M ? Math.max(M.w, M.h) * .01 : 0, step = { ArrowLeft: [-g, 0], ArrowRight: [g, 0], ArrowUp: [0, -g], ArrowDown: [0, g] }[e.key], before = state();
    if (waiting) return;
    if (/^n$/i.test(e.key) && cuts.length) pick = cuts[(cuts.indexOf(c) + 1) % cuts.length].id;
    else if (c && step) change(c, { x: c.x + step[0], y: c.y + step[1] });
    else if (c && /^[-_+=]$/.test(e.key)) change(c, { s: c.s + (/[-_]/.test(e.key) ? -.02 : .02) });
    else if (c && /^(Delete|Backspace)$/.test(e.key)) return $("back").onclick();
    else return;
    e.preventDefault(); trouble = ""; if (state() !== before) remember(before); refresh();
  };

  /* controls */
  let sizing = null;
  size.oninput = () => { const c = chosen(); if (!c) return; sizing ||= { b: state(), c: { ...c } }; change(c, { x: sizing.c.x, y: sizing.c.y, s: size.value / 100 }); draw(); };
  size.onchange = () => { if (sizing && state() !== sizing.b) remember(sizing.b); sizing = null; refresh(); };
  for (const b of ["more", "less"]) $(b).onclick = () => { trouble = ""; mode = mode === b ? "" : b; refresh(); };
  $("front").onclick = () => { const c = chosen(), b = state(); cuts = [...cuts.filter(q => q !== c), c]; if (state() !== b) remember(b); refresh(); };
  $("back").onclick = () => { const b = state(); cuts = cuts.filter(c => c.id !== pick); pick = 0; remember(b); fill(); refresh(); };

  return {
    hint, draw, compose,
    get: () => cuts, changed: () => !!M && cuts.some(moved),
    set(c) { cuts = c || []; if (!chosen()) pick = 0; trouble = ""; if (worker) fill(); refresh(); },
    reset() { cuts = []; data.clear(); behind.clear(); jobs.clear(); M = null; pick = 0; photo++; waiting = false; filling = ""; spot = null; },
    warm(get) { // study the photo ahead of time, so the first tap is quick
      if (M) return; if (!worker) start(); const { c, d } = get(); M = { c, w: c.width, h: c.height }; worker.postMessage({ type: "photo", photo, px: d.data, w: M.w, h: M.h }, [d.data.buffer]);
      const k = 1024 / Math.max(M.w, M.h), s = canvas(Math.max(1, Math.round(M.w * k)), Math.max(1, Math.round(M.h * k))), x = s.getContext("2d", { willReadFrequently: true }); x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, s.width, s.height);
      const p = x.getImageData(0, 0, s.width, s.height); if (stage !== "load") stage = "study"; seer.postMessage({ type: "photo", photo, px: p.data, w: s.width, h: s.height }, [p.data.buffer]);
    },
    open(get) { isOpen = true; trouble = ""; this.warm(get); refresh(); },
    close() { isOpen = false; mode = ""; loop = null; act = null; }
  };
}
