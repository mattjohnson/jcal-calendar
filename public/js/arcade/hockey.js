import { stage, sfx, rand, roundRect, shape, drawDisc } from './fx.js';

// Goals on the left and right, so two people can stand side by side at a screen on the wall.
const SKILL = { easy: { speed: 420, miss: 90 }, medium: { speed: 720, miss: 45 }, hard: { speed: 1150, miss: 12 } };
const R = 34, M = 58, GOAL = 150, MAX = 1750, TO = 7, COLORS = ['#ff5d5d', '#3fc1ff'];

export function start(root, ctx) {
  const solo = ctx.mode !== '2p', score = [0, 0], hands = new Map();
  let puck, trail = [], pause = 0, wobble = 0, idle = 0;
  const s = stage(root, ctx, {
    update, draw, back,
    down: (x, y, id) => { const side = solo || x < 800 ? 0 : 1; if (![...hands.values()].some((h) => h.side === side)) hands.set(id, { side, x, y }); },
    move: (x, y, id) => { const h = hands.get(id); if (h) Object.assign(h, { x, y }); },
    up: (x, y, id) => hands.delete(id),
  });
  const mallets = [{ x: 220, y: 430, vx: 0, vy: 0 }, { x: 1380, y: 430, vx: 0, vy: 0 }];
  const hud = () => ctx.hud(`<span class="pl p0 on">${ctx.tag(0, solo ? 'You' : 'Left')} <b>${score[0]}</b></span><span class="pl p1 on">${ctx.tag(1, solo ? 'Computer' : 'Right')} <b>${score[1]}</b></span> First to ${TO}`);
  const drop = (to) => { puck = { x: 800 + (to ? 160 : -160), y: 430, vx: 0, vy: 0 }; trail = []; pause = 0.7; idle = 0; };

  function steer(m, side, tx, ty, dt, top) {
    tx = side ? Math.max(800 + M, Math.min(s.w - M, tx)) : Math.max(M, Math.min(800 - M, tx));
    ty = Math.max(M, Math.min(s.h - M, ty));
    const dx = tx - m.x, dy = ty - m.y, far = Math.hypot(dx, dy) || 1, go = Math.min(far, top * dt);
    m.vx = dx / far * go / dt;
    m.vy = dy / far * go / dt;
    m.x += dx / far * go;
    m.y += dy / far * go;
  }
  function robot(dt) {
    const k = SKILL[ctx.mode], m = mallets[1];
    wobble += dt;
    const off = Math.sin(wobble * 1.7) * k.miss;
    if (puck.x > 780 && puck.x < m.x + 20) steer(m, 1, puck.x + 20, puck.y + off, dt, k.speed); // go and hit it
    else if (puck.x >= m.x) steer(m, 1, s.w - M, puck.y + (puck.y > 430 ? -140 : 140), dt, k.speed); // it's behind: get round it, never knock it in
    else steer(m, 1, 1400, 430 + (puck.y - 430) * 0.5 + off, dt, k.speed * 0.7);
  }
  function update(dt) {
    for (const h of hands.values()) steer(mallets[h.side], h.side, h.x, h.y, dt, 5000);
    [0, 1].forEach((side) => { if (![...hands.values()].some((h) => h.side === side)) mallets[side].vx = mallets[side].vy = 0; });
    if (solo) robot(dt);
    hud();
    if ((pause -= dt) > 0) return;
    const steps = Math.ceil(Math.hypot(puck.vx, puck.vy) * dt / 12) || 1;
    for (let n = 0; n < steps; n++) if (glide(dt / steps)) return;
    puck.vx *= 1 - 0.22 * dt;
    puck.vy *= 1 - 0.22 * dt;
    trail.push({ x: puck.x, y: puck.y });
    if (trail.length > 14) trail.shift();
    idle = Math.hypot(puck.vx, puck.vy) < 25 ? idle + dt : 0;
    if (idle > 6) drop(puck.x < 800 ? 0 : 1); // stuck where nobody reaches
  }
  function glide(dt) {
    puck.x += puck.vx * dt;
    puck.y += puck.vy * dt;
    const inGoal = Math.abs(puck.y - 430) < GOAL - R * 0.4;
    if (puck.y < R || puck.y > s.h - R) { puck.y = puck.y < R ? R : s.h - R; puck.vy *= -0.92; knock(); }
    if (!inGoal && (puck.x < R || puck.x > s.w - R)) { puck.x = puck.x < R ? R : s.w - R; puck.vx *= -0.92; knock(); }
    if (puck.x < -R || puck.x > s.w + R) { goal(puck.x < 0 ? 1 : 0); return true; }
    for (const m of mallets) {
      const dx = puck.x - m.x, dy = puck.y - m.y, far = Math.hypot(dx, dy) || 1;
      if (far > R + M) continue;
      const nx = dx / far, ny = dy / far, dot = (puck.vx - m.vx) * nx + (puck.vy - m.vy) * ny;
      puck.x = m.x + nx * (R + M + 0.5);
      puck.y = Math.max(R, Math.min(s.h - R, m.y + ny * (R + M + 0.5)));
      if (dot < 0) {
        puck.vx -= 1.85 * dot * nx;
        puck.vy -= 1.85 * dot * ny;
        const v = Math.hypot(puck.vx, puck.vy);
        if (v > MAX) { puck.vx *= MAX / v; puck.vy *= MAX / v; }
        sfx.place();
        s.parts.burst(m.x + nx * M, m.y + ny * M, { n: Math.min(14, v / 90), size: 12, speed: 420, life: 0.4, gravity: 0 });
        if (v > 1300) s.shake(6);
      }
    }
    return false;
  }
  const knock = () => { if (Math.hypot(puck.vx, puck.vy) > 120) sfx.hit(); };
  function goal(p) {
    score[p]++;
    sfx.boom();
    sfx.coin();
    s.shake(26);
    s.text(800, 330, 'GOAL!', COLORS[p], 170);
    s.parts.burst(p ? 0 : s.w, 430, { n: 80, speed: 1500, angle: p ? 0 : Math.PI, spread: 2, size: 22, life: 1.4, gravity: 300 });
    hud();
    if (score[p] < TO) return drop(1 - p);
    ctx.finish(solo && p ? { title: 'The computer wins', emoji: '🤖', lost: true, text: `${score[1]} to ${score[0]}` }
      : { title: solo ? 'You win!' : `${p ? 'Right' : 'Left'} side wins!`, emoji: '🏒', win: true, by: p, text: `${score[p]} to ${score[1 - p]}` });
  }
  const disc = (g, x, y, r, c, inner) => {
    const size = r * 2 + 20, m = size / 2;
    g.drawImage(shape(`mallet ${c}`, size, size, (p) => [[4, 8, r, 'rgba(0,0,0,.25)'], [0, 0, r, c], [0, 0, r * 0.55, inner]].forEach(([dx, dy, rr, fill]) => {
      p.fillStyle = fill;
      p.beginPath(); p.arc(m + dx, m + dy, rr, 0, 7); p.fill();
    })), x - m, y - m, size, size);
  };
  function back(g) {
    g.lineWidth = 8;
    g.strokeStyle = 'rgba(255,255,255,.28)';
    g.beginPath(); g.moveTo(800, 0); g.lineTo(800, s.h); g.moveTo(930, 430); g.arc(800, 430, 130, 0, 7); g.stroke();
    COLORS.forEach((c, p) => {
      g.strokeStyle = c;
      g.beginPath(); g.arc(p ? s.w : 0, 430, GOAL + 40, p ? Math.PI / 2 : -Math.PI / 2, p ? Math.PI * 1.5 : Math.PI / 2); g.stroke();
      g.fillStyle = c;
      roundRect(g, p ? s.w - 12 : 0, 430 - GOAL, 12, GOAL * 2, 6);
    });
  }
  function draw(g) {
    trail.forEach((t, i) => { g.globalAlpha = i / trail.length * 0.3; drawDisc(g, '#fff078', t.x, t.y, R * i / trail.length); });
    g.globalAlpha = 1;
    disc(g, puck.x, puck.y, R, '#ffe45c', '#ffb52e');
    mallets.forEach((m, p) => disc(g, m.x, m.y, M, COLORS[p], '#fff'));
  }
  drop(solo || rand(0, 1) < 0.5 ? 0 : 1);
}
