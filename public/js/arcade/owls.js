import { stage, sfx, rand, pick, drawFacing, drawDisc, drawEmoji } from './fx.js';

const TO = 5, W = 1600, FLOOR = 800, PULL = 950, FLAP = 400, R = 44;
const LEVELS = { easy: { think: 0.42, dare: 0.4 }, medium: { think: 0.29, dare: 0.7 }, hard: { think: 0.21, dare: 1 }, '2p': {} };
const CLOUDS = [[330, 560, 300], [1270, 560, 300], [800, 360, 340], [220, 260, 200], [1380, 260, 200]]; // middle, top, width
const COLORS = ['#e0483e', '#2f8fd0'];

export function start(root, ctx) {
  const L = LEVELS[ctx.mode], two = ctx.mode === '2p', score = [0, 0];
  const owls = [0, 1].map((p) => ({ p, x: p ? 1200 : 400, y: 300, vx: 0, vy: 0, dir: p ? -1 : 1, flap: 0, away: 0, safe: 1.5, think: 1 }));
  let clock = 0;
  const s = stage(root, ctx, { update, draw, back, down: (x) => {
    const p = two && x > 800 ? 1 : 0; // two players: each half of the screen has its own left and right
    flap(owls[p], two ? (x % 800 < 400 ? -1 : 1) : x < owls[0].x ? -1 : 1);
  } });

  function flap(o, dir) {
    if (o.away) return;
    o.dir = dir;
    o.vx = Math.max(-430, Math.min(430, o.vx + dir * 190));
    o.vy = Math.max(-560, Math.min(0, o.vy) - FLAP);
    o.flap = 0.18;
    sfx.flip();
  }
  const across = (a, b) => ((b - a + W * 1.5) % W) - W / 2; // the short way round, as the edges join up
  function think(o, dt) {
    if (o.away || (o.think -= dt) > 0) return;
    o.think = L.think * rand(0.7, 1.4);
    const foe = owls[1 - o.p], dx = across(o.x, foe.x), above = o.y < foe.y - 70;
    if (foe.away) { if (o.y > 420) flap(o, pick([-1, 1])); return; }
    const roof = CLOUDS.find(([cx, top, w]) => Math.abs(foe.x - cx) < w / 2 + 30 && top > o.y && top < foe.y);
    if (roof) { // they're under a cloud: go round its nearer edge, and drop down beside it
      const [cx, , w] = roof, off = across(o.x, cx + Math.sign(foe.x - cx || 1) * (w / 2 + 130));
      if (Math.abs(off) > 50 || o.rests) flap(o, Math.sign(off || 1));
      return;
    }
    const lined = Math.abs(dx - o.vx * 0.4) < 90;
    if (above && !o.rests && lined && Math.random() < L.dare) return; // drop onto them
    if (o.y > Math.max(110, foe.y - 150) || !lined || o.rests) flap(o, (above ? 1 : Math.abs(dx) < 220 ? -1 : 1) * Math.sign(dx || 1));
  }
  function bop(top, low) {
    score[top.p]++;
    low.away = 1.3;
    top.vy = -430;
    sfx.boom();
    s.shake(12);
    s.text(low.x, low.y - 70, 'Bonk!', '#ffe45c', 64);
    s.parts.burst(low.x, low.y, { n: 30, emoji: ['🪶', '⭐'], size: 40, speed: 650, gravity: 400 });
    if (score[top.p] < TO) return;
    const text = `${Math.max(...score)} to ${Math.min(...score)}`;
    ctx.finish(!two && top.p ? { title: 'The computer wins', emoji: '🦉', lost: true, text } : { title: two ? `${top.p ? 'Right' : 'Left'} side wins!` : 'You win!', emoji: '🦉', win: true, by: top.p, text });
  }
  function update(dt) {
    clock += dt;
    if (!two) think(owls[1], dt);
    for (const o of owls) {
      if (o.away) { if ((o.away -= dt) <= 0) Object.assign(o, { away: 0, safe: 1.6, x: o.p ? 1380 : 220, y: 200, vx: 0, vy: 0 }); continue; }
      o.safe = Math.max(0, o.safe - dt);
      o.flap = Math.max(0, o.flap - dt);
      const was = o.y;
      o.vy = Math.min(700, o.vy + PULL * dt);
      o.vx *= 1 - 0.45 * dt;
      o.x = (o.x + o.vx * dt + W) % W;
      o.y += o.vy * dt;
      if (o.y < R) { o.y = R; o.vy = Math.abs(o.vy) * 0.4; }
      o.rests = false;
      for (const [cx, top, w] of [...CLOUDS, [800, FLOOR, 1700]]) if (o.vy >= 0 && was + R <= top + 2 && o.y + R >= top && Math.abs(o.x - cx) < w / 2 + 10) { o.y = top - R; o.vy = 0; o.vx *= 1 - 3 * dt; o.rests = true; }
    }
    const [a, b] = owls, dx = across(a.x, b.x), dy = b.y - a.y;
    if (!a.away && !b.away && Math.hypot(dx, dy) < R * 1.9) {
      if (Math.abs(dy) > 16 && !(dy > 0 ? b : a).safe) bop(dy > 0 ? a : b, dy > 0 ? b : a); else { // level: both bounce off
        const d = Math.sign(dx) || 1;
        a.vx = -d * 380; b.vx = d * 380;
        a.x = (a.x - d * 8 + W) % W; b.x = (b.x + d * 8 + W) % W;
        sfx.hit();
      }
    }
    ctx.hud(`<span class="pl p0 on">${ctx.tag(0, two ? 'Left' : 'You')} <b>${score[0]}</b></span><span class="pl p1 on">${two ? ctx.tag(1, 'Right') : 'Computer'} <b>${score[1]}</b></span>`);
  }
  function back(g) {
    const sky = g.createLinearGradient(0, 0, 0, 860);
    sky.addColorStop(0, '#2a3a7c');
    sky.addColorStop(1, '#e58f8a');
    g.fillStyle = sky; g.fillRect(0, 0, W, 860);
    g.fillStyle = '#fff3c4'; g.beginPath(); g.arc(1130, 130, 58, 0, 7); g.fill();
    g.fillStyle = '#ffffffaa'; for (let i = 0; i < 50; i++) { g.beginPath(); g.arc((i * 331) % 1600, (i * 97) % 380, 1.8, 0, 7); g.fill(); }
    g.fillStyle = '#38593f'; g.fillRect(0, FLOOR, W, 60);
    for (const [cx, top, w] of CLOUDS) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(cx - w / 2, top, w, 34, 17); g.fill(); for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(cx - w / 2 + (i + 0.5) * w / 4, top + 30, w / 9, 0, 7); g.fill(); } }
  }
  function draw(g) {
    for (const o of owls) {
      if (o.away || (o.safe && clock % 0.2 < 0.07)) continue;
      drawDisc(g, COLORS[o.p], o.x, o.y, R + 5);
      for (const side of [-1, 1]) drawEmoji(g, '🪶', o.x + side * 54, o.y + (o.flap ? 22 : -8), 50, side * (o.flap ? 0.9 : -0.3));
      drawFacing(g, '🦉', o.x, o.y, 84, o.dir);
    }
  }
  s.text(800, 200, 'Bonk from above!', '#ffe45c', 80);
}
