import { stage, sfx, rand, pick, drawEmoji, steering, DIRS } from './fx.js';

const CELL = 25, COLS = 64, ROWS = 34, TO = 3, COLORS = ['#ff5d5d', '#3fb8ff', '#ffd23d', '#7ee04f'];
const LEVELS = { easy: { cats: 2, step: 0.075, sloppy: 0.12 }, medium: { cats: 3, step: 0.062, sloppy: 0.05 }, hard: { cats: 4, step: 0.052, sloppy: 0.015 }, '2p': { cats: 2, step: 0.062 } };
const STARTS = [[10, 17, 1, 0], [53, 17, -1, 0], [32, 5, 0, 1], [32, 28, 0, -1]];

export function start(root, ctx) {
  const L = LEVELS[ctx.mode], two = ctx.mode === '2p', people = two ? 2 : 1, wins = Array(L.cats).fill(0);
  let cats, full, wait, tick, live;
  const s = stage(root, ctx, { update, draw, back, ...steering(ctx, { turn }) });
  const free = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && !full[y * COLS + x];

  function deal() {
    full = new Uint8Array(COLS * ROWS);
    cats = STARTS.slice(0, L.cats).map(([x, y, dx, dy]) => { full[y * COLS + x] = 1; return { x, y, dx, dy, turns: [], corners: [[x, y]], up: true }; });
    wait = 1.2;
    tick = 0;
    live = true;
    s.text(800, 300, 'Ready… roll!', '#ffe45c', 90);
  }
  function turn(dir, x) {
    const c = cats[two && x > 800 ? 1 : 0], [dx, dy] = DIRS[dir], last = c.turns.at(-1) || [c.dx, c.dy];
    if (dx * last[0] + dy * last[1] === 0 && c.turns.length < 2) { c.turns.push([dx, dy]); sfx.tap(); }
  }
  function room(x, y, most = 260) { // how many squares can still be reached from here
    if (!free(x, y)) return 0;
    const seen = new Set([y * COLS + x]), list = [[x, y]];
    for (let i = 0; i < list.length && list.length < most; i++) for (const [dx, dy] of Object.values(DIRS)) {
      const nx = list[i][0] + dx, ny = list[i][1] + dy, k = ny * COLS + nx;
      if (free(nx, ny) && !seen.has(k)) { seen.add(k); list.push([nx, ny]); }
    }
    return list.length;
  }
  function think(c) {
    const clear = free(c.x + c.dx, c.y + c.dy) && free(c.x + c.dx * 2, c.y + c.dy * 2);
    if (clear && Math.random() > 0.04 || Math.random() < L.sloppy) return;
    const ways = [[c.dx, c.dy], [c.dy, c.dx], [-c.dy, -c.dx]].map(([dx, dy]) => ({ dx, dy, n: room(c.x + dx, c.y + dy) + rand(0, 12) }));
    const { dx, dy } = ways.sort((a, b) => b.n - a.n)[0];
    if (dx !== c.dx) c.turns = [[dx, dy]];
  }
  function move() {
    cats.forEach((c, p) => { if (c.up && p >= people) think(c); });
    for (const c of cats) if (c.up) {
      const t = c.turns.shift();
      if (t) { [c.dx, c.dy] = t; c.corners.push([c.x, c.y]); }
      c.x += c.dx;
      c.y += c.dy;
      c.out = !free(c.x, c.y) || cats.some((o) => o !== c && o.up && o.x === c.x && o.y === c.y);
    }
    // Checked before anyone's new square is filled, so two cats meeting head on are both out.
    for (const c of cats) if (c.up) for (const o of cats) if (o !== c && o.up && o.x === c.x && o.y === c.y) c.out = o.out = true;
    cats.forEach((c) => {
      if (!c.up) return;
      if (!c.out) { full[c.y * COLS + c.x] = 1; return; }
      c.up = false;
      sfx.bad();
      s.shake(12);
      s.parts.burst((c.x + 0.5) * CELL, (c.y + 0.5) * CELL, { n: 24, emoji: ['🧶', '💫'], size: 36 });
    });
    const up = cats.filter((c) => c.up);
    if (up.length > 1 && (two || cats[0].up)) return;
    live = false;
    const p = cats.indexOf(up[0]); // with you out, the round goes to a cat still rolling
    if (p < 0) s.text(800, 400, 'A tangle! Nobody wins', '#fff', 70); else { wins[p]++; s.text(800, 400, p < people ? `${name(p)} wins the round!` : 'Tangled! A computer cat wins', COLORS[p], 70); sfx.coin(); }
    ctx.later(() => {
      if (p < 0 || wins[p] < TO) return deal();
      ctx.finish(p >= people ? { title: 'The computer cats win', emoji: '😼', lost: true } : { title: `${name(p)} wins!`, emoji: '🧶', win: true, by: p, text: `${wins[p]} rounds won` });
    }, 1500);
  }
  const name = (p) => ctx.name(p, two ? ['Red', 'Blue'][p] : 'Red');
  function update(dt) {
    const label = (p) => (p < people ? ctx.tag(p, two ? ['Left', 'Right'][p] : 'You') : 'Cat');
    ctx.hud(wins.map((n, p) => `<span class="pl on" style="background:${['#c93a3a', '#1f7fb8', '#a87a08', '#3e8a22'][p]}">${label(p)} <b>${n}</b></span>`).join(''));
    if (wait > 0) { wait -= dt; return; }
    for (tick += dt; tick >= L.step && live; tick -= L.step) move();
  }
  function back(g) {
    g.fillStyle = '#3d2c4d'; g.fillRect(0, 0, 1600, 860);
    g.fillStyle = '#4a3760'; for (let i = 0; i < 16; i++) for (let j = 0; j < 9; j++) if ((i + j) % 2) g.fillRect(i * 100, j * 100, 100, 100);
  }
  function draw(g) {
    g.lineCap = g.lineJoin = 'round';
    const mid = (n) => (n + 0.5) * CELL;
    cats.forEach((c, p) => {
      for (const [w, color] of [[17, COLORS[p]], [4, '#ffffff66']]) {
        g.strokeStyle = color; g.lineWidth = w;
        g.beginPath();
        for (const [x, y] of c.corners) g.lineTo(mid(x), mid(y));
        g.lineTo(mid(c.x), mid(c.y));
        g.stroke();
      }
    });
    cats.forEach((c, p) => drawEmoji(g, c.up ? ['🐱', '😺', '😼', '😸'][p] : '🙀', mid(c.x), mid(c.y), 54));
  }
  deal();
}
