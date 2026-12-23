import { stage, sfx, rand, pick, roundRect, drawDisc } from './fx.js';

// Every color has its own mark, so it can be played without telling colors apart.
const KINDS = [['#ff5d5d', '♥'], ['#3fb8ff', '★'], ['#ffd23d', '●'], ['#3ddc97', '▲'], ['#b07cff', '◆'], ['#ff9d2e', '■']];
const R = 30, COLS = 15, ROWH = R * 1.74, X0 = (1600 - (COLS * 2 + 1) * R) / 2, X1 = 1600 - X0, LAST = 13, SHOOT = { x: 800, y: 815 };
const SETUP = { easy: { kinds: 4, rows: 5, shots: 9 }, medium: { kinds: 5, rows: 6, shots: 7 }, hard: { kinds: 6, rows: 7, shots: 5 } };

export function start(root, ctx) {
  const L = SETUP[ctx.mode];
  let grid, odd, level = 1, score = 0, shots = L.shots, ball = null, now, next, aim = -Math.PI / 2, aiming = false, falling = [];
  const s = stage(root, ctx, {
    update, draw, back,
    down: (x, y) => { aiming = true; point(x, y); }, move: (x, y) => { if (aiming) point(x, y); },
    up: (x, y) => { if (aiming) { aiming = false; fire(); } },
  });
  // Bubbles as pictures, drawn once.
  const pics = KINDS.map(([color, mark]) => {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = 128;
    g.fillStyle = color;
    g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,.14)';
    g.beginPath(); g.arc(64, 64, 62, 0.3, Math.PI - 0.3); g.fill();
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.font = '54px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`${mark}\uFE0E`, 64, 70);
    g.fillStyle = 'rgba(255,255,255,.6)';
    g.beginPath(); g.ellipse(42, 30, 17, 9, -0.6, 0, 7); g.fill();
    return c;
  });
  const bubble = (g, k, x, y, r = R) => g.drawImage(pics[k], x - r, y - r, r * 2, r * 2);
  const at = (r, c) => [X0 + R + c * R * 2 + ((r + odd) % 2 ? R : 0), R + r * ROWH];
  const near = (r, c) => { const d = (r + odd) % 2 ? 0 : -1; return [[r, c - 1], [r, c + 1], [r - 1, c + d], [r - 1, c + d + 1], [r + 1, c + d], [r + 1, c + d + 1]].filter(([y, x]) => y >= 0 && x >= 0 && x < COLS); };
  const has = (r, c) => grid[r]?.[c] !== undefined && grid[r][c] >= 0;
  const row = () => { let k = Math.floor(rand(0, L.kinds)); return Array.from({ length: COLS }, () => (Math.random() < 0.55 ? k : (k = Math.floor(rand(0, L.kinds))))); }; // in little runs, so there's always something to hit
  const left = () => [...new Set(grid.flat().filter((k) => k >= 0))];
  const load = () => { now = next ?? pick(left()); const live = left(); if (!live.includes(now)) now = pick(live); next = pick(live); };
  const hud = () => ctx.hud(`Level <b>${level}</b> Score <b>${score.toLocaleString()}</b> Next row in <b>${shots}</b>`);

  function setup() {
    odd = 0;
    grid = Array.from({ length: Math.min(9, L.rows + level - 1) }, row);
    next = undefined;
    shots = L.shots;
    load();
    s.repaint();
    s.text(800, 600, `Level ${level}`, '#ffe45c', 100);
  }
  function point(x, y) { aim = Math.max(-Math.PI + 0.15, Math.min(-0.15, Math.atan2(Math.min(y, SHOOT.y - 20) - SHOOT.y, x - SHOOT.x))); }
  function fire() {
    if (ball || now === undefined) return;
    ball = { x: SHOOT.x, y: SHOOT.y, vx: Math.cos(aim), vy: Math.sin(aim), k: now };
    sfx.flip();
    now = undefined;
  }
  // Moves a ball one step. Returns the grid cell where it sticks, or null.
  function travel(b, d) {
    b.x += b.vx * d;
    b.y += b.vy * d;
    if (b.x < X0 + R) { b.x = X0 + R; b.vx = Math.abs(b.vx); }
    if (b.x > X1 - R) { b.x = X1 - R; b.vx = -Math.abs(b.vx); }
    let stop = b.y <= R;
    const r0 = Math.round((b.y - R) / ROWH);
    for (let r = Math.max(0, r0 - 1); r <= r0 + 1 && !stop; r++) for (let c = 0; c < COLS; c++) {
      if (has(r, c)) { const [x, y] = at(r, c); if (Math.hypot(x - b.x, y - b.y) < R * 1.75) { stop = true; break; } }
    }
    if (!stop) return null;
    let best = null, dist = Infinity;
    for (let r = Math.max(0, r0 - 1); r <= r0 + 1; r++) for (let c = 0; c < COLS; c++) {
      if (has(r, c)) continue;
      const [x, y] = at(r, c), far = Math.hypot(x - b.x, y - b.y);
      if (far < dist && (r === 0 || near(r, c).some(([y2, x2]) => has(y2, x2)))) { dist = far; best = [r, c]; }
    }
    return best;
  }
  function flood(from, ok) {
    const seen = new Map(from.map((p) => [p.join(), p])), queue = [...from];
    while (queue.length) for (const p of near(...queue.pop())) if (!seen.has(p.join()) && has(...p) && ok(p)) { seen.set(p.join(), p); queue.push(p); }
    return [...seen.values()];
  }
  function land([r, c]) {
    s.repaint();
    while (grid.length <= r) grid.push(Array(COLS).fill(-1));
    grid[r][c] = ball.k;
    const k = ball.k, same = flood([[r, c]], ([y, x]) => grid[y][x] === k);
    ball = null;
    if (same.length >= 3) {
      same.forEach(([y, x], i) => {
        grid[y][x] = -1;
        const [bx, by] = at(y, x);
        ctx.later(() => { sfx.pop(3 + i); s.parts.burst(bx, by, { n: 9, colors: [KINDS[k][0], '#fff'], size: 15, speed: 360, life: 0.6 }); }, i * 45);
      });
      const held = new Set(flood(grid[0].flatMap((v, x) => (v >= 0 ? [[0, x]] : [])), () => true).map((p) => p.join()));
      let loose = 0;
      grid.forEach((line, y) => line.forEach((v, x) => {
        if (v < 0 || held.has(`${y},${x}`)) return;
        const [bx, by] = at(y, x);
        falling.push({ k: v, x: bx, y: by, vx: rand(-120, 120), vy: rand(-260, 0) });
        line[x] = -1;
        loose++;
      }));
      const gain = same.length * 10 + loose * 25;
      score += gain;
      const [x, y] = at(r, c);
      s.text(x, y, loose > 4 ? `Avalanche! +${gain}` : `+${gain}`, loose ? '#ffe45c' : '#fff', loose > 4 ? 72 : 44);
      if (loose > 4) { s.shake(12); sfx.coin(); }
    } else {
      sfx.place();
      if (--shots <= 0) { // the ceiling comes down a row
        grid.unshift(row());
        odd = 1 - odd;
        shots = L.shots;
        s.shake(8);
        sfx.bad();
      }
    }
    while (grid.length && grid.at(-1).every((v) => v < 0)) grid.pop();
    if (!grid.length) {
      score += 500;
      level++;
      sfx.win();
      s.parts.burst(800, 300, { n: 80, speed: 1200, size: 22, life: 1.6 });
      return setup();
    }
    if (grid.length > LAST) return ctx.finish({ title: 'The bubbles got you!', emoji: '🫧', score, text: `You reached level ${level}` });
    load();
  }
  function update(dt) {
    for (let d = 1700 * dt; ball && d > 0; d -= 10) { const cell = travel(ball, Math.min(10, d)); if (cell) land(cell); }
    for (const f of falling) { f.vy += 1500 * dt; f.x += f.vx * dt; f.y += f.vy * dt; if (f.y > 790) { s.parts.burst(f.x, 790, { n: 6, colors: [KINDS[f.k][0]], size: 13, speed: 300, life: 0.5 }); sfx.pop(Math.floor(rand(5, 13))); f.gone = true; } }
    falling = falling.filter((f) => !f.gone);
    hud();
  }
  function back(g) {
    g.fillStyle = 'rgba(6,14,36,.4)';
    roundRect(g, X0 - 10, -30, X1 - X0 + 20, 920, 24);
    g.strokeStyle = 'rgba(255,255,255,.3)';
    g.lineWidth = 3;
    g.setLineDash([12, 14]);
    g.beginPath(); g.moveTo(X0, R + LAST * ROWH - R); g.lineTo(X1, R + LAST * ROWH - R); g.stroke();
    g.setLineDash([]);
    grid.forEach((line, r) => line.forEach((k, c) => { if (k >= 0) bubble(g, k, ...at(r, c)); }));
    if (next !== undefined) { bubble(g, next, 660, 822, 22); g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '24px Outfit, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText('Next', 628, 822); }
  }
  function draw(g) {
    for (const f of falling) bubble(g, f.k, f.x, f.y);
    if (!ball && now !== undefined) { // where it will go
      const p = { x: SHOOT.x, y: SHOOT.y, vx: Math.cos(aim), vy: Math.sin(aim) };
      g.globalAlpha = aiming ? 0.85 : 0.35;
      for (let i = 0; i < 90; i++) { if (travel(p, 14)) break; if (i % 3 === 2) drawDisc(g, '#fff', p.x, p.y, 5); }
      g.globalAlpha = 1;
      bubble(g, now, SHOOT.x, SHOOT.y);
    }
    if (ball) bubble(g, ball.k, ball.x, ball.y);
  }
  setup();
}
