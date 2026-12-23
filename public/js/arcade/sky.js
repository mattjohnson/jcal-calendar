import { stage, sfx, rand, pick, drawEmoji, drawDisc } from './fx.js';

const HOUSES = ['🏡', '🏫', '⛪', '🏰', '🏥', '🏠'], ZAPS = ['#ff5d8f', '#7df9ff', '#c6ff5d', '#ffb347'];
const LEVELS = { easy: { fall: 75, every: 1.7, rockets: 6 }, medium: { fall: 105, every: 1.25, rockets: 5 }, hard: { fall: 140, every: 0.95, rockets: 4 } };
const GROUND = 780, BLOOM = 1.3, WIDE = 100;

export function start(root, ctx) {
  const L = LEVELS[ctx.mode], town = HOUSES.map((kind, i) => ({ kind, x: 190 + i * 244, ok: true }));
  let zaps = [], rockets = [], blooms = [], saucer = null, night = 0, toCome = 0, next = 0, score = 0;
  const s = stage(root, ctx, { update, draw, back, down: launch });

  function launch(x, y) {
    if (rockets.length >= L.rockets) return sfx.hit();
    y = Math.min(y, 660);
    rockets.push({ x, y, p: 0, far: Math.hypot(x - 800, y - GROUND) });
    sfx.slice();
  }
  function zap(x = rand(60, 1540), y = -10) {
    const to = pick(town.filter((h) => h.ok)) || town[0], v = L.fall * (1 + night * 0.09) * rand(0.8, 1.25), far = Math.hypot(to.x - x, GROUND - y);
    zaps.push({ x0: x, y0: y, x, y, vx: (to.x - x) / far * v, vy: (GROUND - y) / far * v, color: pick(ZAPS), split: night > 2 && Math.random() < 0.2 ? rand(180, 380) : 0 });
  }
  function bloom(x, y, chain) {
    blooms.push({ x, y, t: 0, chain, color: pick(['255,209,61', '255,93,143', '125,249,255', '179,136,255']) });
    sfx.pop(4 + chain * 2);
    s.parts.burst(x, y, { n: 12, size: 12, speed: 380, gravity: 300, life: 0.8 });
  }
  function dusk() {
    if (night) {
      const bonus = town.filter((h) => h.ok).length * 20, lost = town.find((h) => !h.ok);
      score += bonus;
      sfx.win();
      s.text(800, 440, `The town is safe! +${bonus}`, '#fff', 56);
      if (lost && night % 3 === 0) { lost.ok = true; s.text(lost.x, 640, 'Rebuilt!', '#c6ff5d', 40); }
    }
    night++;
    toCome = 6 + night * 2;
    next = 1.6;
    s.text(800, 300, `Night ${night}`, '#ffe45c', 100);
  }
  function update(dt) {
    if (toCome && (next -= dt) <= 0) {
      zap();
      toCome--;
      next = L.every * Math.max(0.4, 0.93 ** night) * rand(0.6, 1.4);
      if (!saucer && night > 1 && Math.random() < 0.12) { const d = pick([-1, 1]); saucer = { x: 800 - d * 880, y: rand(80, 170), v: d * 170, next: 1.5 }; }
    }
    for (const r of rockets) if ((r.p += 1500 * dt / r.far) >= 1) bloom(r.x, r.y, 0);
    rockets = rockets.filter((r) => r.p < 1);
    for (const z of [...zaps]) {
      z.x += z.vx * dt;
      z.y += z.vy * dt;
      if (z.split && z.y > z.split) { z.split = 0; zap(z.x, z.y); }
      if (z.y < GROUND) continue;
      z.dead = true;
      sfx.boom();
      s.shake(16);
      s.parts.burst(z.x, GROUND, { n: 16, emoji: ['💥', '💨'], size: 40, speed: 500, life: 0.7 });
      const hit = town.find((h) => h.ok && Math.abs(h.x - z.x) < 70);
      if (hit) hit.ok = false;
    }
    if (saucer) {
      saucer.x += saucer.v * dt;
      if ((saucer.next -= dt) <= 0) { zap(saucer.x, saucer.y); saucer.next = 1.8; }
      if (Math.abs(saucer.x - 800) > 900) saucer = null;
    }
    for (const b of [...blooms]) {
      b.t += dt;
      const r = WIDE * Math.sin(Math.PI * Math.min(1, b.t / BLOOM));
      for (const z of zaps) if (!z.dead && Math.hypot(z.x - b.x, z.y - b.y) < r + 8) {
        z.dead = true;
        const gain = 10 * (b.chain + 1);
        score += gain;
        s.text(z.x, z.y, b.chain ? `Chain! +${gain}` : `+${gain}`, b.chain ? '#ffe45c' : '#fff', 34 + Math.min(4, b.chain) * 6);
        bloom(z.x, z.y, b.chain + 1); // whatever bursts sets off its neighbors
      }
      if (saucer && Math.hypot(saucer.x - b.x, saucer.y - b.y) < r + 50) {
        score += 100;
        s.text(saucer.x, saucer.y, '+100', '#ffe45c', 60);
        s.parts.burst(saucer.x, saucer.y, { n: 24, emoji: ['🔩', '⭐', '💥'], size: 40 });
        sfx.boom();
        saucer = null;
      }
    }
    blooms = blooms.filter((b) => b.t < BLOOM);
    zaps = zaps.filter((z) => !z.dead);
    if (!town.some((h) => h.ok)) ctx.finish({ title: 'Lights out!', emoji: '🎆', score, text: `The town made it to night ${night}` });
    else if (!toCome && !zaps.length) dusk();
    ctx.hud(`Night <b>${night}</b> Score <b>${score.toLocaleString()}</b> Rockets <b>${L.rockets - rockets.length}</b>`);
  }
  function back(g) {
    const sky = g.createLinearGradient(0, 0, 0, 860);
    sky.addColorStop(0, '#0b1035');
    sky.addColorStop(1, '#4a2c6d');
    g.fillStyle = sky; g.fillRect(0, 0, 1600, 860);
    g.fillStyle = '#ffffff88';
    for (let i = 0; i < 90; i++) { g.beginPath(); g.arc(rand(0, 1600), rand(0, 600), rand(1, 2.5), 0, 7); g.fill(); }
    g.fillStyle = '#244a3a'; g.fillRect(0, GROUND, 1600, 80);
    g.fillStyle = '#c98b52'; g.fillRect(776, GROUND - 70, 48, 72); // the rocket tower
    g.fillStyle = '#ff5d5d'; g.beginPath(); g.moveTo(764, GROUND - 70); g.lineTo(800, GROUND - 112); g.lineTo(836, GROUND - 70); g.fill();
  }
  function draw(g) {
    for (const h of town) drawEmoji(g, h.ok ? h.kind : '🪵', h.x, GROUND - (h.ok ? 34 : 10), h.ok ? 104 : 56);
    g.lineCap = 'round';
    for (const z of zaps) {
      g.strokeStyle = z.color; g.lineWidth = 5;
      g.beginPath(); g.moveTo(z.x0, z.y0); g.lineTo(z.x, z.y); g.stroke();
      drawDisc(g, '#fff', z.x, z.y, z.split ? 13 : 9);
    }
    for (const r of rockets) {
      const x = 800 + (r.x - 800) * r.p, y = GROUND - 100 + (r.y - GROUND + 100) * r.p;
      drawEmoji(g, '✨', x, y, 34);
      drawDisc(g, '#ffffff55', r.x, r.y, 9);
    }
    for (const b of blooms) {
      const r = WIDE * Math.sin(Math.PI * Math.min(1, b.t / BLOOM));
      drawDisc(g, `rgba(${b.color},.45)`, b.x, b.y, r);
      drawDisc(g, 'rgba(255,255,255,.6)', b.x, b.y, r * 0.5);
    }
    if (saucer) drawEmoji(g, '🛸', saucer.x, saucer.y, 110);
  }
  dusk();
}
