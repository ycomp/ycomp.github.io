/* A round face, drawn live on a canvas. No mouth and no words, on purpose. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2, VIEW = 2.5;
  const COLORS = {                       // body, glow (null = none), as [r, g, b] 0..1
    'quiet':     { body: [0.30, 0.30, 0.30], glow: null },
    'working':   { body: [0.22, 0.40, 0.75], glow: [0.36, 0.62, 1.00] },
    'needs-you': { body: [1.00, 0.70, 0.20], glow: [1.00, 0.70, 0.20] },
    'stuck':     { body: [1.00, 0.35, 0.32], glow: [1.00, 0.35, 0.32] },
    'done':      { body: [0.30, 0.80, 0.48], glow: [0.30, 0.80, 0.48] }
  };
  const rgba = (c, a) => `rgba(${c.map((v) => Math.round(v * 255)).join(',')},${a})`;
  const mix = (c, o, k) => c.map((v) => v + (o - v) * k);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const ease = (p) => { const q = clamp(p, 0, 1); return q * q * (3 - 2 * q); };
  const mod = (a, n) => a - n * Math.floor(a / n);
  // The app's hand pop: 0 -> about 1.08 -> 1 in 0.4 s.
  const pop = (x) => x <= 0 ? 0 : x >= 0.6 ? 1 : 1 - Math.exp(-x * 9) * Math.cos(x * 11);
  // A repeatable "random" number for slot n. (The app hashes in 64 bits; this one is 32-bit, so blinks fall at other moments.)
  const noise = (n, salt = 0) => {
    let x = (Math.imul(n, 7919) + Math.imul(salt, 104729) + 0x9E3779B9) | 0;
    x = Math.imul(x ^ (x >>> 16), 0x45D9F3B); x = Math.imul(x ^ (x >>> 16), 0x45D9F3B); x ^= x >>> 16;
    return ((x >>> 0) % 10000) / 10000;
  };

  const still = () => ({ sx: 1, sy: 1, lift: 0, tilt: 0, open: 1, wide: 1, lx: 0, ly: 0, spin: 0 });

  /* Where he is in his routine: a pure function of the clock t (s), the time since the mood changed, and the mood. */
  function life(t, age, mood, gaze) {
    const l = still(), wave = (period) => Math.sin(TAU * t / period);
    // Blink: one per 4.4 s slot, sometimes doubled. Shut in 0.07 s, hold 0.03 s, open in 0.13 s.
    const n = Math.floor(t / 4.4), local = t - n * 4.4, at = noise(n) * 1.8;
    const lid = (s) => { const p = local - at - s; return p < 0 || p > 0.23 ? 1 : p < 0.07 ? 1 - ease(p / 0.07) : p < 0.1 ? 0 : ease((p - 0.1) / 0.13); };
    l.open = Math.min(lid(0), noise(n, 1) < 0.3 ? lid(0.28) : 1);
    // Glances: a new spot every 2.25 s, often straight ahead.
    const k = Math.floor(t / 2.25);
    let look = noise(k, 7) < 0.45 ? [0, 0] : [(noise(k, 3) - 0.5) * 1.6, (noise(k, 5) - 0.5) * 0.9];
    if (gaze) look = gaze;
    let breath = wave(mood === 'quiet' ? 5.2 : 3.2) * 0.022;
    if (mood === 'needs-you') {
      l.wide = 1.12;
      const h = mod(t, 2.6);                                  // a hop every 2.6 s: crouch, spring up, land
      if (h < 0.12) { const p = h / 0.12; l.sy = 1 - 0.1 * p; l.sx = 1 + 0.08 * p; }
      else if (h < 0.44) { const p = (h - 0.12) / 0.32; l.lift = -0.2 * 4 * p * (1 - p); l.sy = 1.07; l.sx = 0.95; }
      else if (h < 0.6) { const p = (h - 0.44) / 0.16; l.sy = 0.9 + 0.1 * p; l.sx = 1.07 - 0.07 * p; }
      breath *= 0.5;
      if (!gaze) look = [look[0] * 0.4, -0.2];
    } else if (mood === 'stuck') {
      l.tilt = 5 * wave(1.7) * (0.6 + 0.4 * wave(5.3));       // an uneasy wobble
    } else if (mood === 'working') {
      l.spin = mod(t * 210, 360);
      l.lift = -0.018 * Math.abs(Math.sin(TAU * t * 2.1));
      if (!gaze) look = [0.35 + look[0] * 0.25, 0.45];
    } else if (mood === 'done') {
      l.lift = -0.06 * Math.max(0, Math.sin(TAU * mod(t, 1.4) / 1.4));
      l.tilt = 4 * wave(2.8);
    } else {
      l.wide = 0.85;                                          // dozing: nods off, then startles awake
      const nod = mod(t, 9.5);
      if (nod > 7.6 && nod < 8.9) { l.open = 0.12; l.tilt = -6 * ease((nod - 7.6) / 0.5); }
      else if (nod >= 8.9 && nod < 9.2) { l.open = 1.15; l.lift = -0.04; }
      look = [look[0] * 0.5, 0.25 + look[1] * 0.3];
    }
    l.sy *= 1 + breath; l.sx *= 1 - breath * 0.45;
    l.lx = look[0]; l.ly = look[1];
    if (age >= 0 && age < 0.34) {                             // a new mood: one clean pop, +11 %, no wobble
      const p = age / 0.34, s = p < 0.3 ? Math.sin(Math.PI / 2 * p / 0.3) : 0.5 * (1 + Math.cos(Math.PI * (p - 0.3) / 0.7));
      l.sx *= 1 + s * 0.11; l.sy *= 1 + s * 0.11; l.wide *= 1 + s * 0.11 * 0.8;
    }
    return l;
  }

  /* c: 2d context already scaled so 1 unit = one face size, origin = the ball's center. px = device pixels per unit. */
  function capsule(c, w, h) {
    const r = Math.min(w, h) / 2;
    c.beginPath(); c.moveTo(-w / 2 + r, -h / 2); c.arcTo(w / 2, -h / 2, w / 2, h / 2, r); c.arcTo(w / 2, h / 2, -w / 2, h / 2, r);
    c.arcTo(-w / 2, h / 2, -w / 2, -h / 2, r); c.arcTo(-w / 2, -h / 2, w / 2, -h / 2, r); c.closePath(); c.fill();
  }
  function ball(c, px, mood, l) {
    const { body, glow } = COLORS[mood];
    c.save();
    const g = c.createRadialGradient(-0.15, -0.2, 0.025, -0.15, -0.2, 0.7);
    g.addColorStop(0, rgba(body, 0.97)); g.addColorStop(1, rgba(body, 0.78));
    c.fillStyle = g;
    if (glow) { c.shadowColor = rgba(glow, 0.55); c.shadowBlur = (mood === 'needs-you' ? 0.5 : 0.25) * px * RoundFace.GLOW; }
    c.beginPath(); c.arc(0, 0, 0.5, 0, TAU); c.fill();
    c.shadowColor = 'transparent'; c.shadowBlur = 0;
    c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 0.025; c.stroke();
    // The soft highlight: only the blurred shadow of an ellipse drawn far off the canvas (works in Safari too).
    // (Shadow offsets ignore the canvas transform, so the way back has to follow his tilt and squash.)
    const far = 40, tilt = l.tilt * Math.PI / 180;
    c.shadowColor = 'rgba(255,255,255,0.16)'; c.shadowBlur = 0.06 * px; c.shadowOffsetX = far * px * l.sx * Math.cos(tilt); c.shadowOffsetY = far * px * l.sx * Math.sin(tilt); c.fillStyle = '#fff';
    c.beginPath(); c.ellipse(-0.16 - l.lx * 0.03 - far, -0.24 - l.ly * 0.02, 0.17, 0.1, 0, 0, TAU); c.fill();
    c.restore();
    if (mood === 'working') {
      c.save(); c.lineWidth = 0.05; c.lineCap = 'round';
      c.strokeStyle = 'rgba(255,255,255,0.14)'; c.beginPath(); c.arc(0, 0, 0.44, 0, TAU); c.stroke();
      const a = (-60 + l.spin) * Math.PI / 180;
      c.strokeStyle = 'rgba(255,255,255,0.9)'; c.beginPath(); c.arc(0, 0, 0.44, a, a + 0.3 * TAU); c.stroke();
      c.restore();
    }
    // Eyes. Each mood has its own: [width, height, ink]; done = two happy arcs.
    const e = 0.11, open = Math.max(0.08, l.open);
    const eye = { 'quiet': [e * 1.3, e * 0.55 * l.wide, 'rgba(255,255,255,0.75)'], 'working': [e, e * 1.4, 'rgba(255,255,255,0.92)'],
      'needs-you': [e * 1.15 * l.wide, e * 1.9 * l.wide, 'rgba(0,0,0,0.8)'], 'stuck': [e * 1.4, e * 0.8, 'rgba(0,0,0,0.8)'],
      'done': [e * 1.6, e, 'rgba(0,0,0,0.75)'] }[mood];
    const dx = (eye[0] + 0.17) / 2;
    for (const side of [-1, 1]) {
      c.save(); c.translate(side * dx + l.lx * 0.07, -0.03 + l.ly * 0.05);
      if (mood === 'done') {
        c.scale(1, l.open < 0.5 ? 0.6 : 1); c.strokeStyle = eye[2]; c.lineWidth = 0.05; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-eye[0] / 2, e / 2); c.quadraticCurveTo(0, -e / 2 - e * 0.6, eye[0] / 2, e / 2); c.stroke();
      } else {
        if (mood === 'stuck') c.rotate(side * 18 * Math.PI / 180);
        c.scale(1, open); c.fillStyle = eye[2]; capsule(c, eye[0], eye[1]);
      }
      c.restore();
    }
  }

  const P = (x, y) => [x, y];
  /* A floating hand: a little ball in his color, popping out of the ball's edge. a = how far out (0..1.08). */
  function hand(c, body, at, a) {
    const d = Math.hypot(at[0], at[1]), s = d > 0.01 ? [at[0] / d * 0.4, at[1] / d * 0.4] : at, k = Math.min(1.08, a);
    const x = s[0] + (at[0] - s[0]) * k, y = s[1] + (at[1] - s[1]) * k, r = 0.085 * clamp(a * 1.4, 0, 1);
    if (r <= 0) return;
    const gx = x - r * 0.3, gy = y - r * 0.4, g = c.createRadialGradient(gx, gy, 0, gx, gy, r * 1.6);
    g.addColorStop(0, rgba(mix(body, 1, 0.45), 1)); g.addColorStop(0.5, rgba(body, 1)); g.addColorStop(1, rgba(mix(body, 0, 0.25), 1));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 0.018; c.stroke();
  }
  function rect(c, x, y, w, h, white, r) {
    c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h);
    const v = Math.round(white * 255); c.fillStyle = `rgb(${v},${v},${v})`; c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.7)'; c.lineWidth = 0.028; c.lineJoin = 'round'; c.stroke();
  }
  const FONT = 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
  function text(c, s, x, y, size, a, style) {
    if (a <= 0) return;
    c.save(); c.translate(x, y); c.scale(size / 100, size / 100); c.font = `${style} 100px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = `rgba(255,255,255,${a})`; c.fillText(s, 0, 0); c.restore();
  }
  /* What the hands do, u seconds into the mood. */
  function hands(c, mood, u, a, skin) {
    const body = COLORS[skin || mood].body;
    c.save(); c.globalAlpha = Math.min(1, a * 1.6);
    if (mood === 'working') {                                 // a keyboard: quick bursts, then a hand to the chin
      const p = mod(u, 2.6), keys = [-0.33, -0.2, -0.07, 0.06, 0.19, 0.32], order = [1, 4, 2, 5, 0, 3, 4, 1, 3, 5, 2, 0, 4, 2, 5, 1];
      const tap = Math.floor(p / 0.11), press = p < 1.7 && p - tap * 0.11 < 0.05, lit = keys[order[tap % 16]];
      rect(c, -0.46, 0.6, 0.92, 0.15, 0.22, 0.04);
      for (const x of keys) rect(c, x - 0.045, 0.635, 0.09, 0.04, press && x === lit ? 0.95 : 0.55, 0.012);
      rect(c, -0.2, 0.69, 0.4, 0.035, 0.5, 0.012);
      const two = Math.floor(tap / 2) * 2, L = keys[order[two % 16] % 3], R = keys[3 + order[(two + 1) % 16] % 3];
      let l = P(L, press && tap % 2 === 0 ? 0.6 : 0.53), r = P(R, press && tap % 2 === 1 ? 0.6 : 0.53);
      if (p >= 1.7) { const q = pop(p - 1.7); r = P(R + (0.36 - R) * q, 0.53 - 0.23 * q); l = P(L, 0.56); }
      hand(c, body, l, a); hand(c, body, r, a);
    } else if (mood === 'needs-you') {                        // a hand pops up and waves
      const w = Math.sin(TAU * u * 2.4);
      c.lineWidth = 0.02; c.lineCap = 'round'; c.strokeStyle = `rgba(255,255,255,${0.5 * Math.abs(w)})`;
      for (const r of [0.14, 0.21]) { c.beginPath(); c.arc(0.62, -0.46, r, -70 * Math.PI / 180, -20 * Math.PI / 180); c.stroke(); }
      hand(c, body, P(0.62 + 0.07 * w, -0.46 - 0.03 * Math.abs(Math.cos(TAU * u * 2.4))), a);
    } else if (mood === 'stuck') {                            // scratches his head
      const p = mod(u, 1.6), s = p < 0.9 ? 0.035 * Math.sin(p * TAU * 7) : 0;
      hand(c, body, P(0.3 + s, -0.47 - Math.abs(s) * 0.5), a);
    } else if (mood === 'done' && u < 2.4) {                  // wipes his brow once
      const x = u < 0.25 ? -0.34 : u < 0.95 ? -0.34 + 0.66 * (u - 0.25) / 0.7 : 0.32 + 0.3 * Math.min(1, (u - 0.95) / 0.3);
      hand(c, body, P(x, -0.36 - 0.03 * Math.sin(Math.PI * clamp((u - 0.25) / 0.7, 0, 1))), a * (u > 1.3 ? Math.max(0, 1 - (u - 1.3) / 0.3) : 1));
      // ycomp's home page: he never talks, so the word next to his brow is left out here

    }
    c.restore();
  }
  /* z's while he dozes, a sweat drop when stuck, sparkles when done. */
  function props(c, mood, t) {
    if (mood === 'quiet') for (let k = 0; k < 2; k++) {
      const p = mod((t + k * 1.6) / 3.2, 1);
      text(c, 'z', 0.34 + 0.12 * p, -0.28 - 0.3 * p, 0.16 + 0.08 * p, 0.75 * Math.sin(Math.PI * p), '700');
    } else if (mood === 'stuck') {
      const p = mod(t / 2.6, 1), a = p < 0.7 ? Math.sin(Math.PI * p / 0.7) : 0;
      c.save(); c.translate(0.42, -0.22 + 0.28 * p); c.fillStyle = `rgba(158,214,255,${a})`;
      c.beginPath(); c.moveTo(0, -0.09); c.bezierCurveTo(0.02, -0.05, 0.055, -0.01, 0.055, 0.03); c.arc(0, 0.03, 0.055, 0, Math.PI); c.bezierCurveTo(-0.055, -0.01, -0.02, -0.05, 0, -0.09); c.fill(); c.restore();
    } else if (mood === 'done') [[-0.46, -0.38], [0.48, -0.3], [0.4, 0.42]].forEach(([x, y], k) => {
      const s = Math.max(0, Math.sin(Math.PI * mod((t + k * 0.7) / 2.1, 1))), r = 0.105 * (0.4 + 0.6 * s);
      c.save(); c.translate(x, y); c.scale(r, r); c.fillStyle = `rgba(255,255,255,${0.9 * s})`;
      c.beginPath(); c.moveTo(0, -1);
      for (const [cx, cy, ex, ey] of [[0.14, -0.14, 1, 0], [0.14, 0.14, 0, 1], [-0.14, 0.14, -1, 0], [-0.14, -0.14, 0, -1]]) c.quadraticCurveTo(cx, cy, ex, ey);
      c.fill(); c.restore();
    });
  }

  function draw(canvas, s) {                                  // s: { mood, t, life, u, a, leaving, showHands }
    const c = canvas.getContext('2d'), px = canvas.width / VIEW, l = s.life;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height);
    c.setTransform(px, 0, 0, px, canvas.width / 2, canvas.height / 2);
    c.save();
    c.translate(0, l.lift); c.rotate(l.tilt * Math.PI / 180);
    c.translate(0, 0.5); c.scale(l.sx, l.sy); c.translate(0, -0.5);
    ball(c, px, s.mood, l); c.restore();
    c.save(); c.translate(0, l.lift);
    if (s.a > 0.01) hands(c, s.mood, s.u, s.a);
    if (s.leaving) hands(c, s.leaving.mood, s.leaving.u, s.leaving.a, s.mood);
    c.restore();
    props(c, s.mood, s.t);
  }

  function mount(canvas, opts) {
    const o = Object.assign({ mood: 'quiet', hands: true }, opts);
    const calm = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    let mood = o.mood, since = -100, prev = null, gaze = null, lx = 0, ly = 0, last = 0, raf = 0, seen = true;
    const fit = () => { const d = Math.min(3, root.devicePixelRatio || 1), n = Math.max(1, Math.round(canvas.clientWidth * d)); if (canvas.width !== n || canvas.height !== n) canvas.width = canvas.height = n; };
    const frame = (ms) => {
      raf = 0; fit();
      const t = ms / 1000;
      if (calm.matches) { draw(canvas, { mood, t: 0.8, life: still(), u: 1, a: 0 }); return; }
      const l = life(t, t - since, mood, gaze), dt = last ? clamp(t - last, 0, 0.1) : 1; last = t;
      if (o.hands && mood === 'working') { const p = mod(t - since, 2.6); [l.lx, l.ly] = p < 1.7 ? [0.05, 0.75] : [0.45, -0.45]; }
      if (o.hands && mood === 'quiet') { const q = mod(t, 6.5); if (q < 1.6) { const n = Math.sin(Math.PI * q / 1.6); l.lift += 0.035 * n; l.tilt -= 5 * n; l.open = Math.min(l.open, 1 - 0.5 * n); } }
      if (o.hands && mood === 'stuck') l.tilt += 4 * Math.sin(TAU * (t - since) / 1.4);
      const k = 1 - Math.exp(-(gaze ? 11 : 18) * dt);         // the eyes glide to a new spot in about 0.15 s
      lx += (l.lx - lx) * k; ly += (l.ly - ly) * k; l.lx = lx; l.ly = ly;
      const out = prev ? 1 - (t - prev.at) / 0.22 : 0;
      draw(canvas, { mood, t, life: l, u: t - since, a: o.hands ? pop(t - since - 0.08) : 0, leaving: o.hands && out > 0 ? { mood: prev.mood, u: t - prev.since, a: out } : null });
      if (seen && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const io = root.IntersectionObserver ? new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; if (seen) wake(); }) : null;
    if (io) io.observe(canvas);
    document.addEventListener('visibilitychange', wake); root.addEventListener('resize', wake);
    if (calm.addEventListener) calm.addEventListener('change', wake);
    wake();
    return {
      setMood(m) { if (!COLORS[m] || m === mood) return; const t = performance.now() / 1000; prev = { mood, since, at: t }; mood = m; since = t; wake(); },
      lookAt(x, y) { gaze = x == null ? null : [clamp(x, -1, 1), clamp(y, -1, 1)]; wake(); },
      get mood() { return mood; },
      destroy() { cancelAnimationFrame(raf); raf = 0; seen = false; if (io) io.disconnect(); document.removeEventListener('visibilitychange', wake); root.removeEventListener('resize', wake); }
    };
  }
  const RoundFace = { mount, draw, life, still, COLORS, MOODS: Object.keys(COLORS), GLOW: 1 };
  root.RoundFace = RoundFace;
})(typeof window !== 'undefined' ? window : globalThis);
