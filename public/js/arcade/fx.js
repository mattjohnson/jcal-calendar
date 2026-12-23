// Sounds, particles and the drawing surface every arcade game shares. Sounds are made on the spot, so there are no audio files.
let ac, out, hiss;
let muted = localStorage.getItem('arcade-muted') === '1';
export const isMuted = () => muted;
export function setMuted(m) { muted = m; localStorage.setItem('arcade-muted', m ? '1' : '0'); }

// Browsers allow sound only after a finger has lifted once.
function wake() {
  if (!ac) {
    ac = new AudioContext();
    out = ac.createDynamicsCompressor(); // many sounds at once stay clear instead of crackling
    out.connect(ac.destination);
    hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
}
addEventListener('pointerup', wake, true);

function envelope(vol, t, dur) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out);
  return g;
}
export function tone(freq, dur = 0.12, { type = 'sine', vol = 0.25, to = freq, at = 0 } = {}) {
  if (muted || ac?.state !== 'running') return;
  const t = ac.currentTime + at, o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  o.connect(envelope(vol, t, dur));
  o.start(t);
  o.stop(t + dur + 0.02);
}
export function noise(dur = 0.2, { vol = 0.3, freq = 1200, to = freq, type = 'lowpass', at = 0 } = {}) {
  if (muted || ac?.state !== 'running') return;
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter();
  s.buffer = hiss;
  s.loop = true;
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  s.connect(f).connect(envelope(vol, t, dur));
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}
const SCALE = [262, 294, 330, 392, 440, 523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760]; // no two of these notes clash
export const note = (n, opts) => tone(SCALE[Math.max(0, Math.min(n, SCALE.length - 1))], 0.18, { type: 'triangle', ...opts });
export const sfx = {
  tap: () => tone(520, 0.06, { type: 'triangle', to: 700, vol: 0.15 }),
  place: () => { tone(300, 0.1, { type: 'triangle', to: 180 }); noise(0.04, { vol: 0.12, freq: 2500 }); },
  flip: () => noise(0.07, { vol: 0.12, freq: 1500, to: 4000, type: 'bandpass' }),
  pop: (n = 4) => { tone(SCALE[Math.min(n, 14)], 0.1, { to: SCALE[Math.min(n, 14)] * 1.6, vol: 0.22 }); },
  hit: () => tone(240, 0.06, { type: 'square', to: 160, vol: 0.08 }),
  slice: () => noise(0.14, { vol: 0.25, freq: 900, to: 6000, type: 'bandpass' }),
  coin: () => { tone(988, 0.08, { type: 'square', vol: 0.07 }); tone(1319, 0.22, { type: 'square', vol: 0.07, at: 0.07 }); },
  power: () => [0, 1, 2, 3].forEach((i) => tone(330 * 1.26 ** i, 0.12, { type: 'triangle', at: i * 0.05 })),
  bad: () => tone(220, 0.3, { type: 'sawtooth', to: 90, vol: 0.12 }),
  boom: () => { noise(0.6, { vol: 0.6, freq: 1400, to: 60 }); tone(120, 0.5, { to: 35, vol: 0.5 }); },
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => { tone(f, 0.28, { type: 'triangle', at: i * 0.11 }); tone(f / 2, 0.28, { type: 'square', vol: 0.05, at: i * 0.11 }); }),
  lose: () => [392, 349, 311, 262].forEach((f, i) => tone(f, 0.3, { type: 'triangle', at: i * 0.17 })),
};

/* ---------- particles ---------- */
const TAU = Math.PI * 2;
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
export const PARTY = ['#ff5d5d', '#ffb52e', '#ffe45c', '#3ddc97', '#3fc1ff', '#b388ff', '#ff8ad8'];

// Drawing a color emoji as text is slow; drawing a picture of it is not.
const sprites = new Map();
export function sprite(emoji, size) {
  const px = Math.ceil(size * Math.min(devicePixelRatio, 2) / 16) * 16, key = `${emoji}${px}`;
  if (!sprites.has(key)) {
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(px * 1.3);
    const g = c.getContext('2d');
    g.font = `${px}px "Noto Color Emoji", "Apple Color Emoji", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const m = g.measureText(emoji);
    g.fillText(emoji, c.width / 2, c.height / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    sprites.set(key, c);
  }
  return sprites.get(key);
}
export function drawEmoji(g, emoji, x, y, size, angle = 0) {
  const s = size * 1.3, img = sprite(emoji, size);
  if (!angle) return void g.drawImage(img, x - s / 2, y - s / 2, s, s);
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.drawImage(img, -s / 2, -s / 2, s, s);
  g.restore();
}

// Any other drawing kept as a picture: on a Pi, curves and outlines cost far more to draw each frame than a copy does.
const shapes = new Map();
export function shape(key, w, h, paint) {
  let c = shapes.get(key);
  if (!c) { shapes.set(key, c = picture(w, h, paint)); c.w = w; c.h = h; }
  return c;
}
// For canvases painted once and then only copied: this has the processor paint them. The Pi 4's graphics chip took over a second.
const ONCE = { willReadFrequently: true };
export function picture(w, h, paint) {
  const c = document.createElement('canvas'), k = 1.25 * Math.min(devicePixelRatio, 2);
  c.width = Math.ceil(w * k);
  c.height = Math.ceil(h * k);
  const g = c.getContext('2d', ONCE);
  g.scale(k, k);
  paint(g);
  return c;
}
// An SVG drawing as a picture. The browser loads it in its own time, so this is a promise.
export const raster = (svg, w, h) => new Promise((done, fail) => {
  const img = new Image();
  img.onload = () => done(picture(w, h, (g) => g.drawImage(img, 0, 0, w, h)));
  img.onerror = () => fail(new Error('A drawing did not load'));
  img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
});
export function drawDisc(g, color, x, y, r, full = 40) {
  const c = shape(`disc ${color} ${full}`, full * 2, full * 2, (p) => { p.fillStyle = color; p.beginPath(); p.arc(full, full, full, 0, 7); p.fill(); });
  g.drawImage(c, x - r, y - r, r * 2, r * 2);
}

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export class Particles {
  list = [];
  // emoji: a list to throw; without it, colored confetti. angle/spread: which way they fly (radians, up is -PI/2).
  burst(x, y, { n = 24, emoji, colors = PARTY, speed = 600, size = 14, gravity = 1200, life = 1.1, angle = 0, spread = TAU } = {}) {
    if (calm) n = Math.ceil(n / 4);
    for (let i = 0; i < n && this.list.length < 350; i++) {
      const a = angle + rand(-spread / 2, spread / 2), v = speed * rand(0.35, 1), t = life * rand(0.6, 1.1);
      this.list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity, size: size * rand(0.7, 1.3), rot: rand(0, TAU), vr: rand(-8, 8), t, life: t, emoji: emoji && pick(emoji), color: pick(colors) });
    }
  }
  step(dt) {
    for (const p of this.list) {
      p.vy += p.gravity * dt;
      p.vx *= 1 - dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.t -= dt;
    }
    this.list = this.list.filter((p) => p.t > 0);
  }
  draw(g) {
    for (const p of this.list) {
      g.globalAlpha = Math.min(1, p.t / p.life * 2.5);
      if (p.emoji) { drawEmoji(g, p.emoji, p.x, p.y, p.size, p.rot); continue; }
      const c = Math.cos(p.rot), s = Math.sin(p.rot);
      g.fillStyle = p.color;
      g.beginPath(); // a tumbling slip of paper
      g.moveTo(p.x - c * p.size / 2, p.y - s * p.size / 2);
      g.lineTo(p.x + s * p.size / 4, p.y - c * p.size / 4);
      g.lineTo(p.x + c * p.size / 2, p.y + s * p.size / 2);
      g.lineTo(p.x - s * p.size / 4, p.y + c * p.size / 4);
      g.fill();
    }
    g.globalAlpha = 1;
  }
}

/* ---------- particles over the whole page ---------- */
const sky = new Particles();
let skyCanvas, skyOn = false, showers = [];
export function raiseFx() { // the browser's top layer, above an open dialog
  if (!skyCanvas) {
    skyCanvas = document.createElement('canvas');
    skyCanvas.id = 'fx';
    skyCanvas.popover = 'manual';
    document.body.append(skyCanvas);
  }
  if (skyCanvas.matches(':popover-open')) skyCanvas.hidePopover();
  skyCanvas.showPopover();
}
function runSky() {
  if (skyOn) return;
  skyOn = true;
  if (!skyCanvas) raiseFx();
  skyCanvas.width = innerWidth;
  skyCanvas.height = innerHeight;
  const g = skyCanvas.getContext('2d');
  let last = performance.now();
  const frame = (now) => {
    sky.step(Math.min((now - last) / 1000, 0.04));
    last = now;
    g.clearRect(0, 0, skyCanvas.width, skyCanvas.height);
    sky.draw(g);
    skyOn = sky.list.length > 0;
    if (skyOn) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
export function burst(x, y, opts) { sky.burst(x, y, opts); runSky(); }
export function burstAt(el, opts) {
  const r = el.getBoundingClientRect();
  burst(r.x + r.width / 2, r.y + r.height / 2, opts);
}
export function celebrate(emoji) {
  sfx.win();
  const W = innerWidth, H = innerHeight;
  const cannon = () => {
    burst(0, H, { n: 26, size: 20, speed: 1500, angle: -1.05, spread: 0.7, life: 2.2, gravity: 1100 });
    burst(W, H, { n: 26, size: 20, speed: 1500, angle: -2.1, spread: 0.7, life: 2.2, gravity: 1100 });
    burst(rand(W * 0.25, W * 0.75), rand(H * 0.2, H * 0.5), { n: 14, size: 48, emoji, speed: 700, life: 1.8 });
  };
  cannon();
  showers = [450, 900].map((ms) => setTimeout(cannon, ms));
}
export function stopFx() { showers.forEach(clearTimeout); sky.list = []; }

/* ---------- canvas games ---------- */
// A canvas of w x h game units, scaled to fit `root`. update(dt) and draw(g) run each frame; down/move/up get game
// units and a pointer id, so several fingers work at once. The loop rests while paused or once the game is over.
// back(g) draws what rarely changes, on its own canvas behind; call s.repaint() when it has changed.
export function stage(root, ctx, { w = 1600, h = 860, update, draw, back, down, move, up }) {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  const behind = document.createElement('canvas'), bg = behind.getContext('2d', ONCE);
  behind.className = 'stage behind';
  canvas.className = 'stage';
  root.append(behind, canvas);
  let scale = 1, last = 0, raf = 0, shake = 0, shaken = false, texts = [], stale = true;
  const s = {
    w, h, canvas, parts: new Particles(),
    shake: (n) => { if (!calm) shake = Math.max(shake, n); },
    wipe: (x, y, ww, hh) => bg.clearRect(x, y, ww, hh), // a spot of the back canvas
    repaint: () => { stale = true; },
    text(x, y, str, color = '#fff', size = 44) {
      const font = `${size}px "Lilita One", Outfit, sans-serif`;
      g.font = font;
      const tw = g.measureText(str).width + size / 2, th = size * 1.5;
      texts.push({ x, y, tw, th, t: 1, img: picture(tw, th, (p) => {
        p.font = font;
        p.textAlign = 'center';
        p.textBaseline = 'middle';
        p.lineWidth = size / 6;
        p.lineJoin = 'round';
        p.strokeStyle = 'rgba(10, 16, 34, .8)';
        p.strokeText(str, tw / 2, th / 2);
        p.fillStyle = color;
        p.fillText(str, tw / 2, th / 2);
      }) });
    },
  };
  const frame = (now) => {
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.034)); // a frame can be stamped a little before run() was called
    last = now;
    raf = 0;
    if (!ctx.paused) {
      if (!ctx.over) update(dt);
      s.parts.step(dt);
      shake = Math.max(0, shake - dt * 60);
      texts.forEach((t) => { t.t -= dt; t.y -= 60 * dt; });
      texts = texts.filter((t) => t.t > 0);
    }
    const k = scale * Math.min(devicePixelRatio, 2);
    if (shake || shaken) {
      shaken = shake > 0;
      canvas.style.translate = behind.style.translate = shaken ? `${rand(-shake, shake)}px ${rand(-shake, shake)}px` : '';
    }
    if (stale && back) {
      stale = false;
      bg.setTransform(k, 0, 0, k, 0, 0);
      bg.clearRect(0, 0, w, h);
      back(bg);
    }
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, w, h);
    draw(g);
    s.parts.draw(g);
    for (const t of texts) {
      g.globalAlpha = Math.min(1, t.t * 2);
      g.drawImage(t.img, t.x - t.tw / 2, t.y - t.th / 2, t.tw, t.th);
    }
    g.globalAlpha = 1;
    if (!ctx.paused && !(ctx.over && !s.parts.list.length && !texts.length)) raf = requestAnimationFrame(frame);
  };
  const run = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  const fit = () => {
    const box = getComputedStyle(root);
    scale = Math.min((root.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight)) / w, (root.clientHeight - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom)) / h);
    const dpr = Math.min(devicePixelRatio, 2);
    for (const c of [behind, canvas]) {
      c.width = Math.round(w * scale * dpr);
      c.height = Math.round(h * scale * dpr);
      c.style.width = `${w * scale}px`;
      c.style.height = `${h * scale}px`;
    }
    stale = true;
    run();
  };
  const watch = new ResizeObserver(fit);
  watch.observe(root);
  // Fingers count anywhere in the play area, not only on the canvas.
  const at = (e, f) => {
    if (!f || ctx.paused || ctx.over) return;
    const r = canvas.getBoundingClientRect();
    f((e.clientX - r.left) / scale, (e.clientY - r.top) / scale, e.pointerId);
  };
  root.onpointerdown = (e) => { if (e.target.closest('button')) return; root.setPointerCapture(e.pointerId); at(e, down); };
  root.onpointermove = (e) => at(e, move);
  root.onpointerup = root.onpointercancel = (e) => at(e, up);
  ctx.onResume = run;
  ctx.onStop(() => { cancelAnimationFrame(raf); watch.disconnect(); });
  return s;
}

// Calls turn('left' | 'right' | 'up' | 'down', startX) as soon as a finger has moved far enough, and again if it changes direction.
export function swipes(turn, far = 32) {
  const starts = new Map();
  return {
    down: (x, y, id) => starts.set(id, { x, y, x0: x }),
    move: (x, y, id) => {
      const s = starts.get(id);
      if (!s) return;
      const dx = x - s.x, dy = y - s.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < far) return;
      turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'), s.x0);
      Object.assign(s, { x, y });
    },
    up: (x, y, id) => starts.delete(id),
  };
}
export const DIRS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
export const roundRect = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
// For walking about: turn(direction, startX) when a finger slides that way or an arrow key goes down, and stop() once it's let go.
// tap(x, y) is a finger that never slid, or the space bar, so one hand can steer while the other taps. WASD steers from the
// left half of the screen, for two players.
export function steering(ctx, { turn, stop = () => {}, tap = () => {} }) {
  const slid = new Map(), keys = [], KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
  let finger;
  const s = swipes((dir, x) => { slid.set(finger, true); turn(dir, x); });
  const go = (key) => turn(KEYS[key], key.length > 1 ? 1200 : 400);
  const key = (e) => {
    const down = e.type === 'keydown', i = keys.indexOf(e.key);
    if (e.key === ' ') { e.preventDefault(); if (down && !e.repeat) tap(800, 0); return; }
    if (!KEYS[e.key]) return;
    e.preventDefault();
    if (down) { if (i < 0) { keys.push(e.key); go(e.key); } return; }
    if (i < 0) return;
    keys.splice(i, 1);
    if (keys.length) go(keys.at(-1)); else stop(); // back to the key still held
  };
  addEventListener('keydown', key);
  addEventListener('keyup', key);
  ctx.onStop(() => { removeEventListener('keydown', key); removeEventListener('keyup', key); });
  return {
    down: (x, y, id) => { slid.set(id, false); s.down(x, y, id); },
    move: (x, y, id) => { finger = id; s.move(x, y, id); },
    up: (x, y, id) => {
      const was = slid.get(id);
      slid.delete(id);
      s.up(x, y, id);
      if (was === false) tap(x, y); else if (was && ![...slid.values()].includes(true)) stop();
    },
  };
}
// Animal and car emoji look to the left; this turns them to face the way they're going.
export function drawFacing(g, emoji, x, y, size, dir, angle = 0) {
  g.save();
  g.translate(x, y);
  if (dir > 0) g.scale(-1, 1);
  drawEmoji(g, emoji, 0, 0, size, angle);
  g.restore();
}
