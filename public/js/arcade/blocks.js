import { stage, sfx, note, roundRect, shape } from './fx.js';

const W = 10, H = 20, C = 42, X0 = 590, Y0 = 10;
// Squares of each piece in its n x n box, and its color.
const PIECES = [
  { n: 4, at: [[0, 1], [1, 1], [2, 1], [3, 1]], c: '#ff8ad8' }, { n: 2, at: [[0, 0], [1, 0], [0, 1], [1, 1]], c: '#7ee04f' },
  { n: 3, at: [[1, 0], [0, 1], [1, 1], [2, 1]], c: '#ffb52e' }, { n: 3, at: [[1, 0], [2, 0], [0, 1], [1, 1]], c: '#3fc1ff' },
  { n: 3, at: [[0, 0], [1, 0], [1, 1], [2, 1]], c: '#ff5d5d' }, { n: 3, at: [[0, 0], [0, 1], [1, 1], [2, 1]], c: '#fff3d6' }, { n: 3, at: [[2, 0], [0, 1], [1, 1], [2, 1]], c: '#b07cff' },
];
const PACE = { easy: 1, medium: 0.7, hard: 0.42 };

export function start(root, ctx) {
  const grid = Array.from({ length: H }, () => Array(W).fill(-1));
  let bag = [], piece, hold = null, held = false, fall = 0, lines = 0, score = 0, clearing = null, blink = 0, soft = false, drag = null, ground = 0;
  const queue = [];
  const s = stage(root, ctx, { update, draw, back, down, move, up });
  root.insertAdjacentHTML('beforeend', `<div class="pads left"><button data-k="left" aria-label="Left">◀</button><button data-k="hold">Hold</button></div>
    <div class="pads right"><button data-k="right" aria-label="Right">▶</button><button data-k="turn" aria-label="Turn">↻</button><button data-k="drop" aria-label="Drop">⤓</button></div>`);
  const level = () => 1 + Math.floor(lines / 10);
  const draw7 = () => { if (!bag.length) bag = [0, 1, 2, 3, 4, 5, 6].sort(() => Math.random() - 0.5); return bag.pop(); };
  const fits = (at, x, y) => at.every(([a, b]) => a + x >= 0 && a + x < W && b + y < H && (b + y < 0 || grid[b + y][a + x] < 0));
  const spawn = (k) => {
    while (queue.length < 4) queue.push(draw7());
    k ??= queue.shift();
    while (queue.length < 4) queue.push(draw7());
    piece = { k, at: PIECES[k].at, x: Math.floor((W - PIECES[k].n) / 2), y: -1 };
    fall = ground = 0;
    soft = false;
    s.repaint();
    if (drag) drag.used = true; // a finger still down must not drag the new piece
    if (!fits(piece.at, piece.x, piece.y)) {
      sfx.boom();
      s.shake(24);
      grid.forEach((r, y) => r.forEach((c, x) => { if (c >= 0) s.parts.burst(X0 + x * C, Y0 + y * C, { n: 2, colors: [PIECES[c].c], size: 26, speed: 700 }); }));
      ctx.finish({ title: 'Stacked to the top!', emoji: '🧱', score, text: `${lines} lines, level ${level()}` });
    }
  };
  const shift = (d) => { if (clearing || !fits(piece.at, piece.x + d, piece.y)) return false; piece.x += d; ground = 0; sfx.tap(); return true; };
  function turn() {
    if (clearing) return;
    const n = PIECES[piece.k].n, at = piece.at.map(([x, y]) => [n - 1 - y, x]);
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, -1], [2, 0], [-2, 0], [1, -1], [-1, -1]]) { // nudged off walls and neighbors
      if (fits(at, piece.x + dx, piece.y + dy)) { Object.assign(piece, { at, x: piece.x + dx, y: piece.y + dy }); ground = 0; return sfx.pop(6); }
    }
  }
  const bottom = () => { let y = piece.y; while (fits(piece.at, piece.x, y + 1)) y++; return y; };
  function drop() {
    if (clearing) return;
    const y = bottom();
    score += (y - piece.y) * 2;
    piece.y = y;
    s.shake(7);
    piece.at.forEach(([a, b]) => s.parts.burst(X0 + (piece.x + a + 0.5) * C, Y0 + (y + b + 1) * C, { n: 3, colors: ['#fff'], size: 9, speed: 260, life: 0.35, angle: -1.57, spread: 2 }));
    lock();
  }
  function keep() {
    if (held || clearing) return;
    const k = hold;
    hold = piece.k;
    spawn(k ?? undefined);
    held = true;
    s.repaint();
    sfx.flip();
  }
  function lock() {
    sfx.place();
    let over = false;
    for (const [a, b] of piece.at) { if (piece.y + b < 0) over = true; else grid[piece.y + b][piece.x + a] = piece.k; }
    held = false;
    const full = grid.flatMap((r, y) => (r.every((c) => c >= 0) ? [y] : []));
    if (!full.length || over) return spawn();
    clearing = full;
    s.repaint();
    blink = 0.32;
    const gain = [0, 100, 300, 500, 800][full.length] * level(), before = level();
    score += gain;
    lines += full.length;
    full.forEach((y, i) => {
      note(5 + i * 2, { at: i * 0.07 });
      grid[y].forEach((c, x) => s.parts.burst(X0 + (x + 0.5) * C, Y0 + (y + 0.5) * C, { n: full.length === 4 ? 6 : 3, colors: [PIECES[c].c, '#fff'], size: 20, speed: 200 + full.length * 200 }));
    });
    if (full.length === 4) { s.shake(28); sfx.boom(); }
    s.text(800, Y0 + full[0] * C, full.length === 4 ? `FOUR LINES! +${gain}` : `+${gain}`, '#ffe45c', full.length === 4 ? 90 : 56);
    if (level() > before) { sfx.power(); s.text(800, 300, `Level ${level()}`, '#fff', 90); }
  }
  function update(dt) {
    ctx.hud(`Score <b>${score.toLocaleString()}</b> Lines <b>${lines}</b> Level <b>${level()}</b>`);
    if (clearing) {
      if ((blink -= dt) > 0) return;
      for (const y of clearing) { grid.splice(y, 1); grid.unshift(Array(W).fill(-1)); }
      clearing = null;
      return spawn();
    }
    const pace = PACE[ctx.mode] * 0.85 ** (level() - 1);
    if (fits(piece.at, piece.x, piece.y + 1)) {
      fall += dt / (soft ? Math.min(0.05, pace) : pace);
      while (fall >= 1 && fits(piece.at, piece.x, piece.y + 1)) { fall--; piece.y++; }
    } else if ((ground += dt) > 0.45) lock(); // a moment to slide it into place
  }
  // Drag sideways to move, tap to turn, drag down to hurry, flick down to drop.
  function down(x, y, id) { if (!drag) drag = { id, x, y, x0: x, y0: y, t: performance.now(), used: false, moved: false }; }
  function move(x, y, id) {
    if (drag?.id !== id || drag.used) return;
    while (Math.abs(x - drag.x) > C) { const d = Math.sign(x - drag.x); drag.x += d * C; drag.moved = true; if (!shift(d)) break; }
    if (y - drag.y0 > 70 && !drag.moved) soft = true;
  }
  function up(x, y, id) {
    if (drag?.id !== id) return;
    const d = drag, quick = performance.now() - d.t < 260;
    drag = null;
    soft = false;
    if (d.used) return;
    if (quick && y - d.y0 > 90 && Math.abs(x - d.x0) < y - d.y0) return drop();
    if (!d.moved && Math.hypot(x - d.x0, y - d.y0) < 25) turn();
  }
  const act = { left: () => shift(-1), right: () => shift(1), turn, drop, hold: keep };
  for (const b of root.querySelectorAll('.pads button')) {
    let again;
    b.onpointerdown = (e) => {
      if (ctx.over || ctx.paused) return;
      b.setPointerCapture(e.pointerId);
      const f = act[b.dataset.k];
      f();
      if (b.dataset.k === 'left' || b.dataset.k === 'right') again = ctx.later(() => { again = ctx.every(f, 60); }, 220);
    };
    b.onpointerup = b.onpointercancel = () => { clearTimeout(again); clearInterval(again); };
  }
  const keys = (e) => {
    const k = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'turn', ' ': 'drop', c: 'hold' }[e.key];
    if (k && !ctx.over && !ctx.paused) { e.preventDefault(); act[k](); }
    if (e.key === 'ArrowDown') soft = e.type === 'keydown';
  };
  addEventListener('keydown', keys);
  const release = (e) => { if (e.key === 'ArrowDown') soft = false; };
  addEventListener('keyup', release);
  ctx.onStop(() => { removeEventListener('keydown', keys); removeEventListener('keyup', release); });

  // Each square is a little creature.
  const cell = (g, x, y, k, size = C) => g.drawImage(shape(`block ${k} ${size}`, size, size, (p) => creature(p, 0, 0, k, size)), x, y, size, size);
  function creature(g, x, y, k, size) {
    g.fillStyle = PIECES[k].c;
    roundRect(g, x + 1.5, y + 1.5, size - 3, size - 3, size * 0.24);
    g.fillStyle = 'rgba(0,0,0,.16)';
    roundRect(g, x + 1.5, y + size * 0.72, size - 3, size * 0.25, size * 0.12);
    g.fillStyle = '#1b2236';
    g.beginPath();
    g.arc(x + size * 0.34, y + size * 0.42, size * 0.075, 0, 7);
    g.arc(x + size * 0.66, y + size * 0.42, size * 0.075, 0, 7);
    g.fill();
  }
  const small = (g, k, x, y) => { const n = PIECES[k].n; PIECES[k].at.forEach(([a, b]) => cell(g, x + (a - n / 2) * 32, y + b * 32, k, 32)); };
  function back(g) {
    g.fillStyle = 'rgba(6,14,36,.55)';
    roundRect(g, X0 - 10, Y0 - 8, W * C + 20, H * C + 16, 18);
    g.fillStyle = 'rgba(255,255,255,.045)';
    for (let x = 0; x < W; x += 2) g.fillRect(X0 + x * C, Y0, C, H * C);
    grid.forEach((r, y) => { if (!clearing?.includes(y)) r.forEach((k, x) => { if (k >= 0) cell(g, X0 + x * C, Y0 + y * C, k); }); });
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.font = '28px "Lilita One", Outfit, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('Next', 1110, 40);
    g.fillText('Hold', 490, 40);
    queue.slice(0, 3).forEach((k, i) => small(g, k, 1110, 80 + i * 110));
    if (hold !== null) { g.globalAlpha = held ? 0.4 : 1; small(g, hold, 490, 80); g.globalAlpha = 1; }
  }
  function draw(g) {
    if (clearing) { g.fillStyle = `rgba(255,255,255,${Math.max(0, blink / 0.32)})`; for (const y of clearing) g.fillRect(X0, Y0 + y * C, W * C, C); }
    if (!piece || clearing || ctx.over) return;
    const y = bottom(), ghost = shape('ghost', C, C, (p) => { p.strokeStyle = 'rgba(255,255,255,.5)'; p.lineWidth = 2.5; p.beginPath(); p.roundRect(4, 4, C - 8, C - 8, 9); p.stroke(); });
    for (const [a, b] of piece.at) if (y + b >= 0) g.drawImage(ghost, X0 + (piece.x + a) * C, Y0 + (y + b) * C, C, C);
    for (const [a, b] of piece.at) if (piece.y + b >= 0) cell(g, X0 + (piece.x + a) * C, Y0 + (piece.y + b) * C, piece.k);
  }
  spawn();
}
