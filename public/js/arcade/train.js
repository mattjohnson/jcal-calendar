import { stage, sfx, rand, pick, drawEmoji, drawFacing, drawDisc, shape } from './fx.js';

const LEVELS = { easy: { lives: 5, speed: 6 }, medium: { lives: 3, speed: 8 }, hard: { lives: 3, speed: 10.5 } }; // speed: squares a second
const SIZE = 64, COLS = 25, ROWS = 13, YARD = 9; // the snowman keeps to the rows from YARD down
const mid = (n) => (n + 0.5) * SIZE;

export function start(root, ctx) {
  const L = LEVELS[ctx.mode], me = { x: 800, y: 760, tx: 800, ty: 760 }, drifts = new Map();
  let trains = [], balls = [], penguin = null, lives = L.lives, score = 0, wave = 0, reload = 0, safe = 0, clock = 0;
  const s = stage(root, ctx, { update, draw, back, down: go, move: go });
  const key = (c, r) => r * 100 + c;
  function go(x, y) { me.tx = Math.max(40, Math.min(1560, x)); me.ty = Math.max(YARD * SIZE + 30, Math.min(800, y - 70)); } // above the finger

  // A train is the squares its cars are on, engine first, and one more: the square the last car is leaving.
  function depart() {
    if (wave) { score += 100; sfx.win(); s.text(800, 420, 'All aboard! +100', '#fff', 56); }
    wave++;
    const cars = Math.min(20, 8 + wave * 2);
    trains.push({ at: Array.from({ length: cars + 1 }, (_, i) => [-1 - i, 0]), dir: 1, down: 1, p: 0 });
    s.text(800, 300, `Train ${wave}`, '#ffe45c', 100);
  }
  function step(t) {
    let [c, r] = t.at[0];
    const next = c + t.dir;
    if ((t.dir > 0 ? next >= COLS : next < 0) || drifts.has(key(next, r))) {
      if (r + t.down >= ROWS) t.down = -1; else if (r + t.down < YARD && t.down < 0) t.down = 1;
      r += t.down;
      t.dir *= -1;
      drifts.delete(key(c, r)); // it plows straight down through one
    } else c = next;
    t.at.unshift([c, r]);
    t.at.pop();
  }
  const place = (t, i) => { const [c, r] = t.at[i], [pc, pr] = t.at[i + 1]; return [mid(pc + (c - pc) * t.p), mid(pr + (r - pr) * t.p)]; };
  function uncouple(t, i) {
    const [c, r] = t.at[i], [x, y] = place(t, i), gain = i ? 10 : 50;
    score += gain;
    s.text(x, y, `+${gain}`, '#fff', 36);
    s.parts.burst(x, y, { n: 12, colors: ['#fff', '#cfeaff'], size: 18, speed: 420, life: 0.7 });
    sfx.pop(5 + i % 8);
    trains = trains.filter((o) => o !== t);
    if (i) trains.push({ ...t, at: t.at.slice(0, i + 1) });
    if (t.at.length - i > 2) trains.push({ ...t, at: t.at.slice(i + 1), dir: -t.dir }); // the back half gets its own engine
    if (c >= 0 && c < COLS && r < YARD) drifts.set(key(c, r), { c, r, hp: 3 }); // never in the yard: a wall there would trap a train
  }
  function hurt() {
    if (safe) return;
    lives--;
    safe = 2.5;
    sfx.bad();
    s.shake(18);
    s.parts.burst(me.x, me.y, { n: 24, colors: ['#fff', '#cfeaff'], size: 24 });
    if (!lives) ctx.finish({ title: 'Snowed under!', emoji: '⛄', score, text: `You reached train ${wave}` });
  }
  function throwAt(b) {
    if (penguin && Math.hypot(penguin.x - b.x, penguin.y - b.y) < 50) { score += 50; s.text(penguin.x, penguin.y, '+50', '#ffe45c', 44); s.parts.burst(penguin.x, penguin.y, { n: 12, emoji: ['🐟', '❄️'], size: 34 }); sfx.coin(); penguin = null; return true; }
    for (const t of trains) for (let i = 0; i < t.at.length - 1; i++) { const [x, y] = place(t, i); if (Math.abs(x - b.x) < 36 && Math.abs(y - b.y) < 38) { uncouple(t, i); return true; } }
    const c = Math.floor(b.x / SIZE), r = Math.floor(b.y / SIZE), d = drifts.get(key(c, r));
    if (!d) return false;
    if (--d.hp <= 0) { drifts.delete(key(c, r)); score += 2; }
    sfx.hit();
    return true;
  }
  function update(dt) {
    clock += dt;
    safe = Math.max(0, safe - dt);
    me.x += (me.tx - me.x) * Math.min(1, dt * 15);
    me.y += (me.ty - me.y) * Math.min(1, dt * 15);
    if ((reload -= dt) <= 0) { reload = 0.2; balls.push({ x: me.x, y: me.y - 50 }); }
    for (const b of balls) for (let n = 0; n < 2 && !b.done; n++) { b.y -= 550 * dt; b.done = b.y < -20 || throwAt(b); }
    balls = balls.filter((b) => !b.done);
    for (const t of trains) {
      t.p += L.speed * (1 + wave * 0.07) * dt;
      while (t.p >= 1) { t.p--; step(t); }
      for (let i = 0; i < t.at.length - 1; i++) { const [x, y] = place(t, i); if (Math.hypot(x - me.x, y - me.y) < 54) hurt(); }
    }
    if (!penguin && Math.random() < dt / 9) penguin = { x: mid(Math.floor(rand(1, COLS - 1))), y: -40, row: -1 };
    if (penguin) {
      penguin.y += 260 * dt;
      const r = Math.floor(penguin.y / SIZE), c = Math.floor(penguin.x / SIZE);
      if (r !== penguin.row) { penguin.row = r; if (r > 0 && r < YARD && Math.random() < 0.5) drifts.set(key(c, r), { c, r, hp: 3 }); }
      if (Math.hypot(penguin.x - me.x, penguin.y - me.y) < 60) hurt();
      if (penguin.y > 900) penguin = null;
    }
    if (!trains.length) depart();
    ctx.hud(`Train <b>${wave}</b> Score <b>${score.toLocaleString()}</b> <span class="lives">${'❤️'.repeat(lives)}</span>`);
  }
  function back(g) {
    g.fillStyle = '#7fb2d6'; g.fillRect(0, 0, 1600, 860);
    g.fillStyle = '#8fc0e0'; for (let r = 0; r < ROWS; r += 2) g.fillRect(0, r * SIZE, 1600, SIZE);
    g.fillStyle = '#a9d2ea'; g.fillRect(0, YARD * SIZE, 1600, 860);
  }
  const pile = (hp) => shape(`drift ${hp}`, 64, 64, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(18, 46, 8 + hp * 3, 0, 7); g.arc(44, 46, 9 + hp * 3, 0, 7); g.arc(32, 38, 6 + hp * 5, 0, 7); g.fill(); g.fillStyle = '#d4e9f7'; g.beginPath(); g.ellipse(32, 57, 26, 6, 0, 0, 7); g.fill(); });
  const car = (color) => shape(`car ${color}`, 64, 60, (g) => { g.fillStyle = '#1b2236'; for (const cx of [16, 48]) { g.beginPath(); g.arc(cx, 50, 9, 0, 7); g.fill(); } g.fillStyle = color; g.beginPath(); g.roundRect(3, 12, 58, 35, 9); g.fill(); g.fillStyle = '#fffc'; g.beginPath(); g.roundRect(12, 19, 16, 13, 3); g.roundRect(36, 19, 16, 13, 3); g.fill(); });
  function draw(g) {
    for (const d of drifts.values()) g.drawImage(pile(d.hp), d.c * SIZE, d.r * SIZE, SIZE, SIZE);
    for (const t of trains) for (let i = t.at.length - 2; i >= 0; i--) {
      const [x, y] = place(t, i);
      if (i) g.drawImage(car(['#e0483e', '#3c9a5f', '#e8a92e', '#7a5bd0'][i % 4]), x - 32, y - 30, 64, 60); else drawFacing(g, '🚂', x, y, 72, t.dir);
    }
    if (penguin) drawEmoji(g, '🐧', penguin.x, penguin.y, 72, Math.sin(clock * 9) * 0.2);
    for (const b of balls) drawDisc(g, '#fff', b.x, b.y, 12);
    if (safe && clock % 0.2 < 0.08) return;
    drawEmoji(g, '⛄', me.x, me.y, 96);
  }
  for (let i = 0; i < 26; i++) { const c = Math.floor(rand(0, COLS)), r = Math.floor(rand(1, YARD)); drifts.set(key(c, r), { c, r, hp: pick([2, 3]) }); }
  depart();
}
