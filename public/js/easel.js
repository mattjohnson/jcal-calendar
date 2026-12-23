// The drawing paper with its paints and brushes, shared by Draw (draw.js) and the Arcade's Doodle Duel.
import { $, $$ } from './util.js';

const W = 1600, H = 900; // the screen's shape, so a drawing used as a background loses only its very edge
const COLORS = [['Black', '#22242b'], ['Gray', '#9aa0a8'], ['Brown', '#7d4e2d'], ['White', '#ffffff'], ['Red', '#e5383b'], ['Orange', '#fb8500'], ['Yellow', '#ffd60a'], ['Peach', '#f2b58c'],
  ['Light green', '#86c943'], ['Green', '#23893f'], ['Teal', '#1fb5ad'], ['Sky blue', '#4cc9f0'], ['Blue', '#2456d6'], ['Purple', '#7b3fc4'], ['Pink', '#ff70a6'], ['Tan', '#c08552']];
const SIZES = [['Small', 0.5], ['Medium', 1], ['Large', 2]];
const TAU = Math.PI * 2, rand = (a, b) => a + Math.random() * (b - a);

const cache = new Map();
const once = (key, make) => cache.get(key) ?? cache.set(key, make()).get(key);
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

// Color with holes in it, fixed to the paper, so wax and graphite only catch on the paper's bumps.
const grain = (g, color, cover, bump) => once(`grain ${color} ${cover}`, () => {
  const c = canvas(256, 256), p = c.getContext('2d');
  p.fillStyle = color;
  for (let y = 0; y < 256; y += bump) for (let x = 0; x < 256; x += bump) if (Math.random() < cover) p.fillRect(x, y, bump, bump);
  return g.createPattern(c, 'repeat');
});
// A wet drop: uneven, and darker at the rim where the pigment settles.
const drop = (color) => once(`drop ${color}`, () => {
  const c = canvas(128, 128), p = c.getContext('2d'), shade = p.createRadialGradient(64, 64, 0, 64, 64, 62);
  [[0, '88'], [0.7, 'aa'], [0.92, 'ff'], [1, '00']].forEach(([at, alpha]) => shade.addColorStop(at, color + alpha));
  p.fillStyle = shade;
  p.beginPath();
  for (let i = 0; i < 14; i++) p.lineTo(64 + Math.cos(i / 14 * TAU) * rand(46, 62), 64 + Math.sin(i / 14 * TAU) * rand(46, 62));
  p.fill();
  return c;
});
const lighter = (hex, by) => `rgb(${[1, 3, 5].map((i) => Math.max(0, Math.min(255, parseInt(hex.slice(i, i + 2), 16) + by))).join()})`;

function line(g, a, bend, b, dx = 0, dy = 0) {
  g.beginPath();
  g.moveTo(a.x + dx, a.y + dy);
  g.quadraticCurveTo(bend.x + dx, bend.y + dy, b.x + dx + 0.01, b.y + dy); // the 0.01: a line of no length draws no dot
  g.stroke();
}
// Calls f every `step` along the way from a to b, evenly however fast the finger goes.
function along(s, a, b, step, f) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  let t = s.due ?? 0;
  for (; t <= d; t += step) f(a.x + (b.x - a.x) * (t / (d || 1)), a.y + (b.y - a.y) * (t / (d || 1)));
  s.due = t - d;
}

// s: one stroke, { color, size, ink }. draw() adds the piece from a to b, bending toward `bend`.
const TOOLS = {
  marker: { name: 'Marker', draw(g, s, a, bend, b) { g.lineWidth = 14 * s.size; g.strokeStyle = s.color; line(g, a, bend, b); } },
  pencil: { name: 'Pencil', draw(g, s, a, bend, b) { g.lineWidth = 5 * s.size; g.strokeStyle = grain(g, s.color, 0.6, 1); line(g, a, bend, b); } },
  crayon: { name: 'Crayon', draw(g, s, a, bend, b) {
    g.lineWidth = 24 * s.size; g.strokeStyle = grain(g, s.color, 0.55, 2); line(g, a, bend, b);
    g.lineWidth = 15 * s.size; g.strokeStyle = grain(g, s.color, 0.45, 3); line(g, a, bend, b); // pressed harder in the middle
  } },
  // Threads to the lines already nearby, which shades a drawing by itself (after Mr.doob's Harmony).
  sketch: { name: 'Sketch', draw(g, s, a, bend, b) {
    g.strokeStyle = s.color;
    g.lineWidth = 1.5 * s.size;
    g.globalAlpha = 0.7;
    line(g, a, bend, b);
    g.globalAlpha = 0.16;
    g.lineWidth = 1;
    g.beginPath();
    for (const p of s.ink) {
      const dx = p.x - b.x, dy = p.y - b.y;
      if (Math.hypot(dx, dy) > 65 * s.size || Math.random() < 0.4) continue;
      g.moveTo(b.x + dx * 0.2, b.y + dy * 0.2);
      g.lineTo(p.x - dx * 0.2, p.y - dy * 0.2);
    }
    g.stroke();
    s.ink.push(b);
    if (s.ink.length > 2500) s.ink.shift();
  } },
  finger: { name: 'Finger paint', draw(g, s, a, bend, b) {
    const r = 24 * s.size;
    s.ridges ??= Array.from({ length: 18 }, () => { const t = rand(0, TAU), d = Math.sqrt(Math.random()) * r; return { x: Math.cos(t) * d, y: Math.sin(t) * d, c: lighter(s.color, rand(-34, 34)), w: r * rand(0.2, 0.55) }; });
    for (const i of s.ridges) { g.strokeStyle = i.c; g.lineWidth = i.w; line(g, a, bend, b, i.x, i.y); }
  } },
  water: { name: 'Watercolor', draw(g, s, a, bend, b) {
    const img = drop(s.color);
    g.globalCompositeOperation = 'darken'; // like real washes: yellow over blue goes green, and it never goes muddy black
    g.globalAlpha = 0.1;
    along(s, a, b, 9 * s.size, (x, y) => {
      const r = 34 * s.size * rand(0.8, 1.15);
      g.save();
      g.translate(x, y);
      g.rotate(rand(0, TAU));
      g.drawImage(img, -r, -r, r * 2, r * 2);
      g.restore();
    });
  } },
  spray: { name: 'Spray paint', flows: true, draw(g, s, a, bend, b) {
    g.fillStyle = s.color;
    along(s, a, b, 7, (x, y) => {
      for (let i = 0; i < 16; i++) { const t = rand(0, TAU), d = 38 * s.size * Math.random(), w = rand(1, 3.2); g.fillRect(x + Math.cos(t) * d, y + Math.sin(t) * d, w, w); }
    });
  } },
  eraser: { name: 'Eraser', draw(g, s, a, bend, b) { g.lineWidth = 44 * s.size; g.strokeStyle = '#fff'; line(g, a, bend, b); } },
};
function lay(g, s, a, bend, b) {
  g.save();
  g.lineCap = g.lineJoin = 'round';
  TOOLS[s.tool].draw(g, s, a, bend, b);
  g.restore();
}

// Fills `root` with the tools and the paper.
export function easel(root) {
  root.innerHTML = `<div class="easel"><div class="side"><div class="tools">
      <div class="brushes">${Object.entries(TOOLS).map(([id, t]) => `<button data-tool="${id}">${id === 'eraser' ? '<i>🧽</i>' : '<canvas width="150" height="60"></canvas>'}<span>${t.name}</span></button>`).join('')}</div>
      <div class="sizes">${SIZES.map(([name, n], i) => `<button data-size="${n}" aria-label="${name}"><i style="--d:${[12, 22, 38][i]}px"></i></button>`).join('')}</div>
      <div class="colors">${COLORS.map(([name, c]) => `<button data-color="${c}" aria-label="${name}" style="--c:${c}"></button>`).join('')}</div>
      <div class="fix"><button data-fix="undo">↩️ Undo</button><button data-fix="clear">🗑️ Clear</button></div></div></div>
    <div class="paper"><canvas width="${W}" height="${H}" aria-label="Paper"></canvas></div></div>`;
  const page = $('.paper canvas', root), g = page.getContext('2d'), tools = $('.tools', root), strokes = new Map();
  let tool = 'marker', size = 1, color = COLORS[0][1], ink = [], past = [], locked = false;

  const blank = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); ink = []; };
  const remember = () => {
    const c = past.length < 10 ? canvas(W, H) : past.shift(); // shortcut: 10 undos at 6 MB each; keep strokes instead if that's ever too few
    c.getContext('2d').drawImage(page, 0, 0);
    past.push(c);
    me.dirty = true;
  };
  const me = {
    dirty: false, // drawn on since it was last saved
    side: $('.side', root),
    lock(on) { locked = tools.inert = on; if (on) strokes.clear(); },
    wipe() { blank(); past = []; strokes.clear(); me.dirty = false; },
    async load(url) {
      const img = new Image();
      img.src = url;
      await img.decode();
      me.wipe();
      g.drawImage(img, 0, 0, W, H);
    },
    jpeg: () => page.toDataURL('image/jpeg', 0.92),
  };

  function show() {
    for (const b of $$('button', tools)) {
      const on = b.dataset.tool === tool || Number(b.dataset.size) === size || b.dataset.color === color;
      b.classList.toggle('on', on);
      if (!b.dataset.fix) b.setAttribute('aria-pressed', on);
    }
    for (const c of $$('.brushes canvas', tools)) { // each brush shows its own mark, in the color picked
      const p = c.getContext('2d'), s = { tool: c.parentNode.dataset.tool, color, size: 0.7, ink: [] };
      p.clearRect(0, 0, 150, 60);
      const at = (i) => ({ x: 28 + i * 4, y: 30 + Math.sin(i / 3.4) * 9 });
      for (let i = 0; i < 24; i++) lay(p, s, at(i), at(i + 0.5), at(i + 1));
    }
  }
  tools.onclick = (e) => {
    const d = e.target.closest('button')?.dataset;
    if (!d || strokes.size) return; // another finger is still drawing
    if (d.tool) tool = d.tool;
    if (d.size) size = Number(d.size);
    if (d.color) { color = d.color; if (tool === 'eraser') tool = 'marker'; }
    if (d.fix === 'clear') { remember(); blank(); }
    if (d.fix === 'undo' && past.length) { g.drawImage(past.pop(), 0, 0); ink = []; me.dirty = true; }
    if (!d.fix) show();
  };

  const spot = (e) => { const r = page.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  page.onpointerdown = (e) => {
    if (locked || e.button) return;
    page.setPointerCapture(e.pointerId);
    if (!strokes.size) remember();
    const p = spot(e), s = { tool, size, color, ink, last: p, end: p };
    strokes.set(e.pointerId, s);
    lay(g, s, p, p, p);
    if (!TOOLS[tool].flows) return;
    const can = setInterval(() => { // paint keeps coming while the finger rests
      if (strokes.get(e.pointerId) !== s || !page.isConnected) return clearInterval(can);
      s.due = 0;
      lay(g, s, s.last, s.last, s.last);
    }, 40);
  };
  page.onpointermove = (e) => {
    const s = strokes.get(e.pointerId);
    if (!s) return;
    const steps = e.getCoalescedEvents();
    for (const step of steps.length ? steps : [e]) { // curves through the middles of the finger's steps, so fast lines aren't jagged
      const p = spot(step), end = mid(s.last, p);
      lay(g, s, s.end, s.last, end);
      s.last = p;
      s.end = end;
    }
  };
  page.onpointerup = page.onpointercancel = (e) => {
    const s = strokes.get(e.pointerId);
    if (s) lay(g, s, s.end, s.last, s.last);
    strokes.delete(e.pointerId);
  };
  blank();
  show();
  return me;
}
