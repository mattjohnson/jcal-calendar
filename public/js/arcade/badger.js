import { stage, sfx, rand, pick, drawEmoji, drawFacing, drawDisc, steering, DIRS } from './fx.js';

const SIZE = 80, COLS = 20, ROWS = 10, TOP = 50, FINDS = ['💎', '🏺', '👑', '🥔', '🦴', '🪙'];
const LEVELS = { easy: { lives: 5, lizards: 2, speed: 1.7 }, medium: { lives: 3, lizards: 3, speed: 2.2 }, hard: { lives: 3, lizards: 4, speed: 2.8 } }; // speed: squares a second
const RUN = 5.2, DIG = 3.6;
const X = (c) => (c + 0.5) * SIZE, Y = (r) => TOP + (r + 0.5) * SIZE;

export function start(root, ctx) {
  const L = LEVELS[ctx.mode];
  let garden = 0, lives = L.lives, score = 0, dug, me, lizards, rocks, finds, bark = 0, ring = 0, safe = 0, clock = 0;
  const s = stage(root, ctx, { update, draw, back, ...steering(ctx, { turn: (d) => { me.want = DIRS[d]; me.fresh = true; me.halt = false; }, stop: () => { me.halt = true; }, tap: woof }) });
  const key = (c, r) => r * COLS + c, inside = (c, r) => c >= 0 && r >= 0 && c < COLS && r < ROWS;
  const walker = (c, r) => ({ c, r, pc: c, pr: r, t: 1, dir: 1 });
  const at = (w) => [X(w.pc + (w.c - w.pc) * w.t), Y(w.pr + (w.r - w.pr) * w.t)];
  const rockAt = (c, r) => rocks.find((o) => !o.gone && o.c === c && Math.round(o.y) === r);

  function plant() {
    dug = new Uint8Array(COLS * ROWS);
    for (let c = 0; c < COLS; c++) dug[key(c, 0)] = 1;
    const spots = [];
    for (let c = 1; c < COLS - 1; c++) for (let r = 2; r < ROWS; r++) if (Math.abs(c - 10) > 1 || r > 3) spots.push([c, r]);
    spots.sort(() => Math.random() - 0.5);
    const take = (n, ok = () => true) => { const out = []; for (let i = 0; i < spots.length && out.length < n; i++) if (ok(...spots[i])) out.push(...spots.splice(i--, 1)); return out; };
    rocks = take(5, (c, r) => r < ROWS - 2).map(([c, r]) => ({ c, y: r, wait: 0, falls: false }));
    finds = take(6).map(([c, r]) => ({ c, r, kind: pick(FINDS) }));
    lizards = take(Math.min(6, L.lizards + Math.floor(garden / 2)), (c, r) => r > 3 && Math.abs(c - 10) > 3).map(([c, r]) => {
      for (const n of [-1, 0, 1]) if (inside(c + n, r) && !rocks.some((o) => o.c === c + n && o.y === r)) dug[key(c + n, r)] = 1;
      return { ...walker(c, r), stun: 0, nap: rand(1.5, 4) };
    });
    me = { ...walker(10, 0), want: null };
    safe = 1;
    s.repaint();
    s.text(800, 330, `Garden ${garden + 1}`, '#ffe45c', 100);
  }
  function woof() { // stops the lizards nearby for a moment
    if (bark) return sfx.hit();
    bark = 3;
    ring = 0.4;
    sfx.bad();
    const [x, y] = at(me);
    s.text(x, y - 70, 'Grrr!', '#fff', 44);
    for (const z of lizards) { const [zx, zy] = at(z); if (Math.hypot(zx - x, zy - y) < 290) z.stun = 2; }
  }
  function go(w, c, r) { w.pc = w.c; w.pr = w.r; if (c !== w.c) w.dir = c > w.c ? 1 : -1; w.c = c; w.r = r; w.t = 0; }
  function dig(c, r) {
    if (dug[key(c, r)]) return false;
    dug[key(c, r)] = 1;
    s.repaint();
    return true;
  }
  function chase(z) { // the shortest way through the tunnels, or slowly through the dirt
    const from = new Map([[key(me.c, me.r), null]]), list = [[me.c, me.r]];
    for (let i = 0; i < list.length; i++) for (const [dx, dy] of Object.values(DIRS)) {
      const c = list[i][0] + dx, r = list[i][1] + dy;
      if (!inside(c, r) || !dug[key(c, r)] || rockAt(c, r) || from.has(key(c, r))) continue;
      from.set(key(c, r), list[i]);
      if (c === z.c && r === z.r) return go(z, ...list[i]);
      list.push([c, r]);
    }
    const ways = Object.values(DIRS).map(([dx, dy]) => [z.c + dx, z.r + dy]).filter(([c, r]) => inside(c, r) && !rockAt(c, r));
    if (!ways.length) return;
    const off = ([c, r]) => Math.abs(c - me.c) + Math.abs(r - me.r) + rand(0, 2.5); // a little aimless, so it finds its way round a rock
    const [c, r] = ways.map((w) => [w, off(w)]).sort((a, b) => a[1] - b[1])[0][0];
    z.slow = dig(c, r);
    go(z, c, r);
  }
  function moveRock(o, dt) {
    const below = Math.floor(o.y + 0.001) + 1, open = inside(o.c, below) && dug[key(o.c, below)] && !rocks.some((q) => q !== o && !q.gone && q.c === o.c && Math.floor(q.y) === below);
    if (!o.falls) {
      if (!open || me.c === o.c && me.r === below && !o.wait) return; // it waits until the badger steps out from under
      if ((o.wait += dt) > 0.6) { o.falls = true; sfx.flip(); }
      return;
    }
    const to = o.y + 9 * dt;
    if (open || to < below - 1 + 0.001) o.y = to; else {
      o.y = Math.round(o.y);
      o.falls = false;
      o.wait = 0;
      sfx.place();
      s.shake(8);
      if (o.hits) { o.gone = true; s.parts.burst(X(o.c), Y(o.y), { n: 16, emoji: ['🪨', '💨'], size: 34 }); }
      return;
    }
    for (const z of lizards) { const [zx, zy] = at(z); if (!z.gone && Math.abs(zx - X(o.c)) < 52 && Math.abs(zy - Y(o.y)) < 56) { z.gone = true; o.hits = (o.hits || 0) + 1; const gain = 100 * o.hits; score += gain; sfx.boom(); s.text(zx, zy, `Bonk! +${gain}`, '#ffe45c', 54); s.parts.burst(zx, zy, { n: 14, emoji: ['💫', '⭐'], size: 36 }); } }
    const [mx, my] = at(me);
    if (Math.abs(mx - X(o.c)) < 46 && Math.abs(my - Y(o.y)) < 50) ouch();
  }
  function ouch() {
    if (safe || !lives) return;
    lives--;
    safe = 2.5;
    sfx.bad();
    s.shake(16);
    const [x, y] = at(me);
    s.parts.burst(x, y, { n: 16, emoji: ['💫', '💥'], size: 36 });
    Object.assign(me, walker(10, 0), { want: null });
    for (const z of lizards) z.stun = 2;
    if (!lives) ctx.finish({ title: 'Dug out!', emoji: '🦡', score, text: `You reached garden ${garden + 1}` });
  }
  function update(dt) {
    clock += dt;
    bark = Math.max(0, bark - dt);
    ring = Math.max(0, ring - dt);
    safe = Math.max(0, safe - dt);
    me.t = Math.min(1, me.t + dt * (me.digs ? DIG : RUN));
    if (me.t === 1) {
      const i = finds.findIndex((f) => f.c === me.c && f.r === me.r);
      if (i >= 0) { score += 50; sfx.coin(); s.text(X(me.c), Y(me.r) - 50, '+50', '#ffe45c', 44); finds.splice(i, 1); }
      if (me.halt && !me.fresh) me.want = null; // let go: but a quick flick still goes one square
      me.fresh = false;
      if (me.want) { const c = me.c + me.want[0], r = me.r + me.want[1]; if (inside(c, r) && !rockAt(c, r)) { me.digs = dig(c, r); if (me.digs) { score++; sfx.tap(); } go(me, c, r); } }
    }
    for (const z of lizards) {
      if (z.nap > 0) { z.nap -= dt; continue; }
      if (z.stun) { z.stun = Math.max(0, z.stun - dt); continue; }
      z.t = Math.min(1, z.t + dt * L.speed * (1 + garden * 0.06) * (z.slow ? 0.45 : 1));
      if (z.t === 1) { z.slow = false; if (z.c !== me.c || z.r !== me.r) chase(z); }
      const [zx, zy] = at(z), [mx, my] = at(me);
      if (Math.hypot(zx - mx, zy - my) < 50) ouch();
    }
    for (const o of rocks) if (!o.gone) moveRock(o, dt);
    lizards = lizards.filter((z) => !z.gone);
    if (!finds.length) { score += 200; sfx.win(); s.parts.burst(800, 400, { n: 60, speed: 1100 }); garden++; plant(); s.text(800, 480, 'Every treasure! +200', '#fff', 56); }
    ctx.hud(`Garden <b>${garden + 1}</b> Score <b>${score.toLocaleString()}</b> Treasure <b>${finds.length}</b> <span class="lives">${'❤️'.repeat(lives)}</span>`);
  }
  function back(g) {
    g.fillStyle = '#a9ddf3'; g.fillRect(0, 0, 1600, 860);
    ['#a8693a', '#96592f', '#824a27'].forEach((color, i) => { g.fillStyle = color; g.fillRect(0, TOP + SIZE + i * 240, 1600, 860); });
    g.fillStyle = '#ffffff16'; for (let i = 0; i < 130; i++) { g.beginPath(); g.arc((i * 223) % 1600, 150 + (i * 131) % 700, 4 + i % 5, 0, 7); g.fill(); }
    g.fillStyle = '#5da83a'; g.fillRect(0, TOP + SIZE - 8, 1600, 16);
    g.strokeStyle = '#3a2013'; g.lineWidth = 66; g.lineCap = 'round';
    g.beginPath();
    for (let r = 1; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (dug[key(c, r)]) {
      g.moveTo(X(c), Y(r)); g.lineTo(X(c) + 0.1, Y(r));
      if (c + 1 < COLS && dug[key(c + 1, r)]) { g.moveTo(X(c), Y(r)); g.lineTo(X(c + 1), Y(r)); }
      if (dug[key(c, r - 1)]) { g.moveTo(X(c), Y(r)); g.lineTo(X(c), Y(r - 1) + (r === 1 ? 73 : 0)); }
    }
    g.stroke();
  }
  function draw(g) {
    for (const f of finds) drawEmoji(g, f.kind, X(f.c), Y(f.r), 50);
    for (const o of rocks) if (!o.gone) drawEmoji(g, '🪨', X(o.c) + (o.wait && !o.falls ? Math.sin(clock * 50) * 4 : 0), Y(o.y), 74);
    for (const z of lizards) { const [x, y] = at(z); drawFacing(g, '🦎', x, y, 68, z.dir); if (z.stun || z.nap > 0) drawEmoji(g, z.stun ? '💫' : '💤', x, y - 42, 36); }
    const [x, y] = at(me);
    if (ring) drawDisc(g, 'rgba(255,255,255,.25)', x, y, 290 * (1 - ring / 0.4));
    if (safe && clock % 0.2 < 0.08) return;
    drawFacing(g, '🦡', x, y, 74, me.dir, Math.sin(clock * 12) * (me.t < 1 ? 0.12 : 0.02));
  }
  plant();
}
