import { stage, sfx, rand, pick, drawEmoji, drawFacing, steering, DIRS } from './fx.js';

const LEVELS = { easy: { lives: 5, speed: 0.7, creep: 0.12 }, medium: { lives: 3, speed: 1, creep: 0.25 }, hard: { lives: 3, speed: 1.35, creep: 0.4 } };
const SIZE = 100, COLS = 16, LOOP = 2000, HOP = 0.13, POND = 10;
const TRAFFIC = ['🚗', '🚕', '🚙', '🚌', '🚲', '🚜'];

export function start(root, ctx) {
  const L = LEVELS[ctx.mode], rows = new Map();
  let me = { x: 750, row: 0, fx: 750, fr: 0, t: 1, dir: 1 }, brood = [], trail = [], cam = 0, lives = L.lives, score = 0, best = 0, home = 0, safe = 0, clock = 0;
  const s = stage(root, ctx, { update, draw, ...steering(ctx, { turn: hop, tap: () => hop('up') }) });

  // Rows are made as they come into view: grass, roads, streams (its current carries you), and a pond every tenth row.
  function rowAt(n) {
    if (rows.has(n)) return rows.get(n);
    const type = n < 2 ? 'grass' : n % POND === 0 ? 'pond' : rowAt(n - 1).type === 'road' && rowAt(n - 2).type === 'road' && Math.random() < 0.6 ? 'grass' : pick(['grass', 'road', 'road', 'road', 'stream']);
    const row = { type, dir: pick([-1, 1]), v: rand(130, 260) * L.speed * (1 + Math.min(1, n / 120)), movers: [], trees: new Set(), chicks: [] };
    if (type === 'road') { const n2 = pick([3, 4, 5]), kind = pick(TRAFFIC); for (let i = 0; i < n2; i++) row.movers.push({ kind, x: i * LOOP / n2 + rand(0, 130) }); }
    if (type === 'stream') { row.v *= 0.6; for (let i = 0; i < 2; i++) row.movers.push({ kind: '🐊', x: i * 1000 + rand(0, 300) }); }
    if (type === 'grass' && n > 1) {
      for (let c = 0; c < COLS; c++) if (Math.random() < 0.14) row.trees.add(c);
      if (Math.random() < 0.75) { let c; do c = Math.floor(rand(1, COLS - 1)); while (row.trees.has(c)); row.chicks.push(c * SIZE + 50); }
    }
    rows.set(n, row);
    return row;
  }
  const spot = (row, m) => ((m.x + row.dir * row.v * clock) % LOOP + LOOP) % LOOP - 200;
  const up = (row) => 720 - (row - cam) * SIZE;

  function hop(way) {
    const [dx, dy] = DIRS[way], x = Math.max(50, Math.min(1550, me.x + dx * SIZE)), row = Math.max(0, me.row - dy);
    if (me.t < 0.6 || row < cam - 1 || rowAt(row).trees.has(Math.floor(x / SIZE))) return;
    trail.unshift([me.x, me.row]);
    trail.length = Math.min(trail.length, 30);
    me = { x, row, fx: me.x, fr: me.row, t: 0, dir: dx || me.dir };
    sfx.pop(4);
    if (row > best) { score += 5 * (row - best); best = row; }
  }
  function landed() {
    const row = rowAt(me.row);
    row.chicks = row.chicks.filter((x) => { if (Math.abs(x - me.x) > 75) return true; brood.push({ x, row: me.row }); sfx.coin(); return false; });
    if (row.type !== 'pond' || !brood.length) return;
    const gain = brood.length * 25 + (brood.length > 4 ? 100 : 0);
    score += gain;
    home += brood.length;
    s.text(me.x, up(me.row) - 70, `${brood.length} home safe! +${gain}`, '#ffe45c', 56);
    s.parts.burst(me.x, up(me.row), { n: 24, emoji: ['🐥', '💛'], size: 40 });
    sfx.win();
    brood = [];
  }
  function bump(text) {
    s.shake(14);
    sfx.bad();
    s.parts.burst(me.x, up(me.row), { n: 16, emoji: ['🪶', '💫'], size: 38 });
    safe = 2;
    if (brood.length && !text) { s.text(me.x, up(me.row) - 60, 'The ducklings ran off!', '#fff', 44); brood = []; return; }
    brood = [];
    lives--;
    if (!lives) return ctx.finish({ title: 'Quack, quack!', emoji: '🦆', score, text: `${home} ducklings brought home` });
    let row = Math.max(me.row, Math.ceil(cam) + 1);
    while (rowAt(row).type !== 'grass' && rowAt(row).type !== 'pond') row++;
    rowAt(row).trees.delete(7);
    me = { x: 750, row, fx: 750, fr: row, t: 1, dir: 1 };
  }
  function update(dt) {
    clock += dt;
    safe = Math.max(0, safe - dt);
    if (me.t < 1 && (me.t += dt / HOP) >= 1) { me.t = 1; landed(); }
    if (clock > 4) cam += L.creep * dt; // the parade must move on
    cam += Math.max(0, me.row - 2 - cam) * Math.min(1, dt * 4);
    const row = rowAt(me.row);
    if (row.type === 'stream' && me.t === 1) me.x = Math.max(40, Math.min(1560, me.x + row.dir * row.v * 0.5 * dt));
    if (!safe && me.t > 0.7 && row.movers.some((m) => Math.abs(spot(row, m) - me.x) < 74)) bump();
    if (me.row < cam - 1.7) bump('late');
    brood.forEach((c, i) => { const [tx, tr] = trail[i] || [me.x, me.row], k = Math.min(1, dt * 12); c.x += (tx - c.x) * k; c.row += (tr - c.row) * k; });
    for (const n of rows.keys()) if (n < cam - 4) rows.delete(n);
    ctx.hud(`Score <b>${score.toLocaleString()}</b> 🐥 <b>${brood.length}</b> Home <b>${home}</b> <span class="lives">${'❤️'.repeat(Math.max(0, lives))}</span>`);
  }
  function draw(g) {
    const first = Math.max(0, Math.floor(cam) - 2), last = Math.ceil(cam) + 8;
    g.fillStyle = '#6fae4d'; g.fillRect(0, 0, 1600, 860);
    for (let n = first; n <= last; n++) {
      const row = rowAt(n), y = up(n) - 50;
      g.fillStyle = { grass: n % 2 ? '#7dbb58' : '#74b350', road: '#565c6b', stream: '#3f9fcf', pond: '#59c3e0' }[row.type];
      g.fillRect(0, y, 1600, SIZE + 1);
      g.fillStyle = '#ffffff55';
      if (row.type === 'road') for (let x = 30; x < 1600; x += 160) g.fillRect(x, y + 1, 80, 5);
      if (row.type === 'stream') for (let i = 0; i < 6; i++) g.fillRect(((i * 290 + row.dir * row.v * 0.5 * clock) % 1740 + 1740) % 1740 - 90, y + 24 + (i % 3) * 24, 80, 5);
      if (row.type === 'pond') for (let x = 120; x < 1600; x += 270) drawEmoji(g, '🪷', x, y + 26, 40);
    }
    for (let n = last; n >= first; n--) {
      const row = rowAt(n), y = up(n);
      for (const c of row.trees) drawEmoji(g, '🌳', c * SIZE + 50, y - 12, 96);
      for (const x of row.chicks) drawEmoji(g, '🐥', x, y + Math.sin(clock * 7) * 5, 56);
      for (const m of row.movers) drawFacing(g, m.kind, spot(row, m), y, 104, row.dir);
    }
    for (const c of brood) drawEmoji(g, '🐥', c.x, up(c.row) + 8, 50, Math.sin(clock * 10 + c.x) * 0.12);
    if (safe && clock % 0.2 < 0.08) return;
    const x = me.fx + (me.x - me.fx) * me.t, r = me.fr + (me.row - me.fr) * me.t;
    drawFacing(g, '🦆', x, up(r) - Math.sin(me.t * Math.PI) * 34, 92, me.dir);
  }
  s.text(800, 260, 'Swipe to hop!', '#ffe45c', 90);
}
