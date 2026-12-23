import { stage, sfx, rand, pick, drawEmoji, drawDisc, shape } from './fx.js';

const LEVELS = { easy: { lives: 5, dive: 2.6, ink: 0.15 }, medium: { lives: 3, dive: 1.8, ink: 0.35 }, hard: { lives: 3, dive: 1.1, ink: 0.55 } };
const SCHOOLS = ['🐠', '🐟', '🦐', '🦑'], TAU = Math.PI * 2, Y = 770;

export function start(root, ctx) {
  const L = LEVELS[ctx.mode];
  let x = 800, aim = 800, lives = L.lives, score = 0, depth = 0, fish = [], darts = [], ink = [], pearls = [], twin = 0, safe = 0, reload = 0, next = 3, clock = 0;
  const s = stage(root, ctx, { update, draw, back, down: (fx) => { aim = fx; }, move: (fx) => { aim = fx; } });

  function dive() {
    if (depth) { score += 100; sfx.win(); s.text(800, 460, 'Reef cleared! +100', '#fff', 56); }
    depth++;
    next = 3.5;
    s.text(800, 330, `Depth ${depth}`, '#ffe45c', 100);
    if (depth % 3 === 0) fish.push({ kind: '🐙', boss: true, hp: 18 + depth * 3, max: 18 + depth * 3, x: 800, y: -150, t: 0, spit: 2 });
    const schools = depth % 3 === 0 ? 1 : Math.min(4, 1 + Math.ceil(depth / 2));
    for (let n = 0; n < schools; n++) for (let i = 0; i < 8; i++) fish.push({ kind: SCHOOLS[n], ring: n, i, hp: n === 3 ? 2 : 1, t: -n * 1.5 - i * 0.14, how: 'arrive', sx: n % 2 ? 1720 : -120, sy: 560, x: -200, y: 0 });
  }
  // Each school circles the others: rings turning in turn, not rows.
  function spot(f) {
    const a = clock * 0.55 * (f.ring % 2 ? -1 : 1) + f.i / 8 * TAU;
    return [800 + Math.sin(clock * 0.4) * 130 + Math.cos(a) * (150 + f.ring * 125), 285 + Math.sin(a) * (55 + f.ring * 52)];
  }
  function swim(f, dt) {
    f.t += dt;
    if (f.boss) {
      f.x = 800 + Math.sin(f.t * 0.7) * 480;
      f.y += (240 - f.y) * Math.min(1, dt);
      if ((f.spit -= dt) <= 0) { f.spit = ctx.mode === 'easy' ? 2.4 : 1.6; for (const vx of [-190, 0, 190]) ink.push({ x: f.x, y: f.y + 80, vx }); }
      return;
    }
    if (f.how === 'dive') {
      f.y += (300 + depth * 14) * dt;
      f.x += (Math.sign(x - f.x) * 110 + Math.cos(f.t * 5) * 260) * dt;
      if (f.y > 930) Object.assign(f, { how: 'arrive', t: 0, sx: f.x, sy: -90 });
      return;
    }
    const [tx, ty] = spot(f);
    if (f.t < 0) return;
    const p = Math.min(1, f.t / 2), k = p * p * (3 - 2 * p), loop = Math.sin(p * Math.PI);
    f.x = f.sx + (tx - f.sx) * k + Math.sin(p * TAU) * 150 * loop;
    f.y = f.sy + (ty - f.sy) * k - Math.sin(p * TAU) * 120 * loop;
    if (p === 1) f.how = 'ring';
  }
  function hurt() {
    if (safe) return;
    lives--;
    safe = 2.2;
    twin = 0;
    sfx.boom();
    s.shake(20);
    s.parts.burst(x, Y, { n: 24, emoji: ['💥', '🫧'], size: 44 });
    if (!lives) ctx.finish({ title: 'Time to surface!', emoji: '🐙', score, text: `You dived to depth ${depth}` });
  }
  function hit(f) {
    f.hurt = 0.12;
    if (--f.hp > 0) return sfx.hit();
    f.dead = true;
    const gain = f.boss ? 500 : f.how === 'dive' ? 30 : 10;
    score += gain;
    s.text(f.x, f.y, `+${gain}`, '#fff', f.boss ? 80 : 34);
    s.parts.burst(f.x, f.y, { n: f.boss ? 70 : 9, colors: ['#bff3ff', '#fff', '#7fd8ff'], size: 18, speed: f.boss ? 1100 : 400, gravity: -200, life: 0.8 });
    if (f.boss) { sfx.boom(); s.shake(30); } else sfx.pop(rand(4, 9) | 0);
    if (f.boss || Math.random() < 0.05) pearls.push({ x: f.x, y: f.y });
  }
  function update(dt) {
    clock += dt;
    safe = Math.max(0, safe - dt);
    twin = Math.max(0, twin - dt);
    x += (Math.max(60, Math.min(1540, aim)) - x) * Math.min(1, dt * 15);
    if ((reload -= dt) <= 0) { reload = 0.27; for (const dx of twin ? [-30, 30] : [0]) darts.push({ x: x + dx, y: Y - 60 }); sfx.tap(); }
    if ((next -= dt) <= 0) {
      const f = pick(fish.filter((o) => o.how === 'ring'));
      if (f) { f.how = 'dive'; f.t = 0; sfx.flip(); if (Math.random() < L.ink) ink.push({ x: f.x, y: f.y, vx: 0 }); }
      next = L.dive * 0.94 ** depth * rand(0.6, 1.4);
    }
    for (const f of fish) { swim(f, dt); f.hurt = Math.max(0, (f.hurt || 0) - dt); if (Math.hypot(f.x - x, f.y - Y) < (f.boss ? 130 : 66)) hurt(); }
    for (const d of darts) {
      d.y -= 1050 * dt;
      const f = fish.find((o) => !o.dead && Math.hypot(o.x - d.x, o.y - d.y) < (o.boss ? 100 : 42));
      if (f) { d.y = -99; hit(f); }
    }
    for (const b of ink) { b.y += 330 * dt; b.x += b.vx * dt; if (Math.hypot(b.x - x, b.y - Y) < 48) { b.y = 999; hurt(); } }
    for (const p of pearls) { p.y += 210 * dt; if (Math.hypot(p.x - x, p.y - Y) < 80) { p.y = 999; twin = 10; score += 50; sfx.power(); s.text(x, Y - 110, 'Twin darts!', '#ffe45c', 52); } }
    fish = fish.filter((f) => !f.dead);
    darts = darts.filter((d) => d.y > -20);
    ink = ink.filter((b) => b.y < 900);
    pearls = pearls.filter((p) => p.y < 900);
    if (!fish.length) dive();
    ctx.hud(`Depth <b>${depth}</b> Score <b>${score.toLocaleString()}</b> <span class="lives">${'❤️'.repeat(lives)}</span>`);
  }
  function back(g) {
    const sea = g.createLinearGradient(0, 0, 0, 860);
    sea.addColorStop(0, '#1b86b8');
    sea.addColorStop(1, '#0a2a52');
    g.fillStyle = sea; g.fillRect(0, 0, 1600, 860);
    g.fillStyle = '#ffffff14'; for (const sx of [200, 620, 1180]) { g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx + 130, 0); g.lineTo(sx - 70, 860); g.lineTo(sx - 330, 860); g.fill(); }
    for (let i = 0; i < 12; i++) drawEmoji(g, pick(['🪸', '🌿']), 60 + i * 135, 842, 70);
  }
  const sub = () => shape('sub', 120, 110, (g) => {
    g.fillStyle = '#ffce3a'; g.beginPath(); g.ellipse(60, 68, 38, 42, 0, 0, 7); g.fill();
    g.fillStyle = '#e8772e'; g.beginPath(); g.roundRect(12, 58, 22, 40, 9); g.roundRect(86, 58, 22, 40, 9); g.fill();
    g.fillStyle = '#d5dae6'; g.beginPath(); g.roundRect(53, 4, 14, 30, 6); g.fill();
    g.fillStyle = '#16405f'; g.beginPath(); g.arc(60, 62, 21, 0, 7); g.fill();
    g.fillStyle = '#9fe8ff'; g.beginPath(); g.arc(60, 62, 15, 0, 7); g.fill();
  });
  function draw(g) {
    for (const f of fish) if (f.boss || f.t >= 0 || f.how !== 'arrive') drawEmoji(g, f.kind, f.x, f.y, f.boss ? (f.hurt ? 225 : 205) : f.hurt ? 80 : 68, Math.sin(clock * 4 + (f.i || 0)) * 0.15);
    const boss = fish.find((f) => f.boss);
    if (boss) { g.fillStyle = '#0008'; g.fillRect(boss.x - 90, boss.y - 135, 180, 14); g.fillStyle = '#ff5d8f'; g.fillRect(boss.x - 90, boss.y - 135, 180 * boss.hp / boss.max, 14); }
    for (const d of darts) { drawDisc(g, '#ffe45c', d.x, d.y, 9); drawDisc(g, '#ffe45c66', d.x, d.y + 18, 7); }
    for (const b of ink) { drawDisc(g, '#ff8fd0', b.x, b.y, 18); drawDisc(g, '#3b1a4f', b.x, b.y, 14); }
    for (const p of pearls) drawEmoji(g, '🦪', p.x, p.y, 62);
    if (safe && clock % 0.2 < 0.08) return;
    g.drawImage(sub(), x - 60, Y - 62, 120, 110);
  }
  dive();
}
