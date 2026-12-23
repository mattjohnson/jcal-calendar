import { stage, sfx, rand, pick, drawEmoji, drawDisc, shape } from './fx.js';

const JUNK = ['👟', '🥫', '🧦', '☂️', '🎸', '🧸'], BIG = ['🛋️', '🚲', '📺', '🛁'];
const LEVELS = { easy: { lives: 5, speed: 95, every: 1.3 }, medium: { lives: 3, speed: 140, every: 1 }, hard: { lives: 3, speed: 200, every: 0.75 } };
const ROPE = 190, TICK = 1 / 120;

export function start(root, ctx) {
  const L = LEVELS[ctx.mode], ship = { x: 800, y: 430, tx: 800, ty: 430, a: 0 }, ball = { x: 800, y: 600, px: 794, py: 600 };
  let junk = [], score = 0, lives = L.lives, smashed = 0, combo = 0, since = 9, safe = 2, huge = 0, next = 1, clock = 0, left = 0, finger = null;
  // The ship copies the finger's movement from wherever it is, so a hand never covers it.
  const s = stage(root, ctx, { update, draw, back, down: (x, y, id) => { finger ??= { id, x, y }; }, move: drag, up: (x, y, id) => { if (finger?.id === id) finger = null; } });
  const sector = () => 1 + Math.floor(smashed / 15), radius = () => (huge ? 66 : 42);

  function drag(x, y, id) {
    if (finger?.id !== id) return;
    ship.tx = Math.max(50, Math.min(s.w - 50, ship.tx + (x - finger.x) * 1.4));
    ship.ty = Math.max(50, Math.min(s.h - 50, ship.ty + (y - finger.y) * 1.4));
    finger = { id, x, y };
  }
  function launch() {
    const luck = Math.random(), gift = luck < 0.05 ? '❤️' : luck < 0.12 ? '⭐' : null, big = !gift && sector() > 1 && Math.random() < 0.25;
    const side = Math.floor(rand(0, 4)), r = big ? 72 : 42;
    const x = side === 0 ? -r : side === 1 ? s.w + r : rand(0, s.w), y = side === 2 ? -r : side === 3 ? s.h + r : rand(0, s.h);
    const a = Math.atan2(rand(180, 680) - y, rand(300, 1300) - x), v = L.speed * (1 + sector() * 0.08) * rand(0.7, 1.3) * (big ? 0.6 : 1);
    junk.push({ kind: gift || pick(big ? BIG : JUNK), gift, big, r, hp: big ? 3 : 1, hurt: 0, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a: rand(0, 6), va: gift ? 0 : rand(-2, 2) });
  }
  function swing() { // the comet coasts on, and the rope only ever pulls
    const k = 0.996, vx = (ball.x - ball.px) * k, vy = (ball.y - ball.py) * k;
    ship.x += (ship.tx - ship.x) * 0.12;
    ship.y += (ship.ty - ship.y) * 0.12;
    ball.px = ball.x; ball.py = ball.y;
    ball.x += vx; ball.y += vy;
    const dx = ball.x - ship.x, dy = ball.y - ship.y, far = Math.hypot(dx, dy);
    if (far > ROPE) { ball.x = ship.x + dx / far * ROPE; ball.y = ship.y + dy / far * ROPE; }
  }
  function smash(o) {
    o.hurt = 0.3;
    if (--o.hp > 0) {
      const a = Math.atan2(o.y - ball.y, o.x - ball.x), v = Math.hypot(o.vx, o.vy);
      o.vx = Math.cos(a) * v; o.vy = Math.sin(a) * v;
      s.shake(5);
      return sfx.hit();
    }
    o.dead = true;
    combo = since < 1.2 ? combo + 1 : 1;
    since = 0;
    const gain = (o.big ? 50 : 10) * Math.min(combo, 8), was = sector();
    score += gain;
    smashed++;
    s.text(o.x, o.y, combo > 2 ? `${combo} in a row! +${gain}` : `+${gain}`, combo > 2 ? '#ffe45c' : '#fff', combo > 2 ? 52 : 38);
    s.parts.burst(o.x, o.y, { n: o.big ? 30 : 14, emoji: ['✨', '🔩', '⭐'], size: 30, speed: 620, gravity: 0, life: 0.8 });
    sfx.pop(3 + combo);
    if (o.big) { sfx.boom(); s.shake(14); }
    if (sector() > was) { sfx.power(); s.text(800, 300, `Sector ${sector()}`, '#ffe45c', 100); }
  }
  function touch(o) {
    if (!o.gift && safe) return;
    o.dead = true;
    if (o.gift === '⭐') { huge = 9; sfx.power(); s.text(ship.x, ship.y - 80, 'Mega comet!', '#ffe45c', 54); }
    if (o.gift === '❤️') { lives++; sfx.coin(); }
    if (o.gift) return;
    lives--;
    safe = 2;
    combo = 0;
    sfx.bad();
    s.shake(20);
    s.parts.burst(ship.x, ship.y, { n: 24, emoji: ['💥', '💨'], size: 44, gravity: 0 });
    if (!lives) ctx.finish({ title: 'Back to the garage!', emoji: '☄️', score, text: `${smashed} pieces of junk smashed` });
  }
  function update(dt) {
    clock += dt;
    since += dt;
    safe = Math.max(0, safe - dt);
    huge = Math.max(0, huge - dt);
    for (left += dt; left >= TICK; left -= TICK) {
      swing();
      for (const o of junk) if (!o.gift && !o.dead && !o.hurt && Math.hypot(o.x - ball.x, o.y - ball.y) < o.r + radius()) smash(o);
    }
    if (Math.hypot(ship.tx - ship.x, ship.ty - ship.y) > 4) ship.a = Math.atan2(ship.ty - ship.y, ship.tx - ship.x) + Math.PI / 2;
    if ((next -= dt) <= 0) { launch(); next = L.every * Math.max(0.4, 0.93 ** sector()) * rand(0.6, 1.4); }
    for (const o of junk) {
      o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.va * dt;
      o.hurt = Math.max(0, o.hurt - dt);
      if (!o.dead && lives && Math.hypot(o.x - ship.x, o.y - ship.y) < o.r + 26) touch(o);
      if (o.x < -160 || o.x > s.w + 160 || o.y < -160 || o.y > s.h + 160) o.dead = true;
    }
    junk = junk.filter((o) => !o.dead);
    ctx.hud(`Sector <b>${sector()}</b> Score <b>${score.toLocaleString()}</b> <span class="lives">${'❤️'.repeat(Math.min(lives, 8))}</span>`);
  }
  function back(g) {
    for (let i = 0; i < 150; i++) { g.fillStyle = pick(['#fff6', '#ffe45c88', '#9ad7ff88']); g.beginPath(); g.arc(rand(0, 1600), rand(0, 860), rand(1, 3.5), 0, 7); g.fill(); }
    g.fillStyle = '#ffffff12';
    g.beginPath(); g.arc(1350, 190, 130, 0, 7); g.fill();
    g.beginPath(); g.arc(210, 720, 80, 0, 7); g.fill();
  }
  const truck = () => shape('space truck', 80, 100, (g) => { // seen from above, nose up
    g.fillStyle = '#ff7a3d'; g.beginPath(); g.roundRect(14, 34, 52, 56, 12); g.fill();
    g.fillStyle = '#ffd23d'; g.beginPath(); g.roundRect(18, 6, 44, 44, 18); g.fill();
    g.fillStyle = '#17324f'; g.beginPath(); g.roundRect(25, 14, 30, 16, 7); g.fill();
    g.fillStyle = '#d5dae6'; for (const x of [4, 64]) { g.beginPath(); g.roundRect(x, 58, 12, 34, 5); g.fill(); }
    g.beginPath(); g.arc(40, 74, 9, 0, 7); g.fill();
  });
  function draw(g) {
    g.strokeStyle = '#d5dae6';
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(ship.x, ship.y); g.lineTo(ball.x, ball.y); g.stroke();
    for (const o of junk) {
      if (o.gift) drawDisc(g, '#ffffff33', o.x, o.y, 46);
      drawEmoji(g, o.kind, o.x, o.y, o.r * (o.gift ? 1.4 : o.hurt ? 2.2 : 1.9), o.a);
    }
    const r = radius(), vx = ball.x - ball.px, vy = ball.y - ball.py;
    for (let i = 4; i > 0; i--) drawDisc(g, 'rgba(255,150,60,.3)', ball.x - vx * i * 3, ball.y - vy * i * 3, r * (1 - i * 0.13));
    drawDisc(g, huge ? '#ffe45c' : '#8fe3ff', ball.x, ball.y, r);
    drawDisc(g, '#ffffffaa', ball.x - r * 0.25, ball.y - r * 0.25, r * 0.45);
    if (safe && clock % 0.2 < 0.08) return;
    g.save();
    g.translate(ship.x, ship.y);
    g.rotate(ship.a);
    g.drawImage(truck(), -40, -50, 80, 100);
    g.restore();
  }
  s.text(800, 250, 'Swing the comet!', '#ffe45c', 90);
}
