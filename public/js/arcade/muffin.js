import { stage, sfx, rand, pick, drawEmoji, roundRect, shape } from './fx.js';

const LEVELS = { easy: { speed: 210, lives: 6, orders: 0.45, busy: 0.5 }, medium: { speed: 280, lives: 4, orders: 0.55, busy: 0.8 }, hard: { speed: 350, lives: 3, orders: 0.65, busy: 1.1 } };
const ME = 690, LEFT = 500, RIGHT = 1100, HOUSE = [235, 1365], MAT = [405, 1195], WALLS = ['#e88f6a', '#86b9d9', '#e6c15c', '#a6c97e', '#c79ad0'];

export function start(root, ctx) {
  const L = LEVELS[ctx.mode];
  let z = 0, x = 800, aim = 800, lives = L.lives, score = 0, row = 0, streak = 0, safe = 0, laidHouse = 500, laidRoad = 900, clock = 0, houses = [], road = [], muffins = [];
  const s = stage(root, ctx, { update, draw, back, down: (fx, fy) => { if (fx > LEFT && fx < RIGHT) aim = fx; else toss(fx, fy); }, move: (fx) => { if (fx > LEFT && fx < RIGHT) aim = fx; } });
  const up = (at) => ME - (at - z); // where a spot on the street shows
  const speed = () => L.speed * (1 + Math.min(1, z / 30000));

  function toss(tx, ty) {
    if (muffins.length > 4) return;
    muffins.push({ x0: x, at0: z + 30, x: Math.max(60, Math.min(1540, tx)), at: z + ME - ty + speed() * 0.4, t: 0 }); // lands where the tapped spot will be
    sfx.slice();
  }
  function lay() {
    for (; laidHouse < z + 1300; laidHouse += 340) for (const side of [0, 1]) houses.push({ side, at: laidHouse + side * 170, wants: Math.random() < L.orders, color: pick(WALLS), roof: pick(['#8c3b3b', '#4b5a80', '#6b4a33']) });
    for (; laidRoad < z + 1300; laidRoad += rand(260, 520) / L.busy) {
      const kind = pick(['🐕', '🚧', '🪨', '⛲', '🛴']);
      road.push({ kind, at: laidRoad, x: rand(LEFT + 60, RIGHT - 60), vx: kind === '🐕' ? pick([-1, 1]) * 130 : 0, va: kind === '🛴' ? -120 : 0 });
    }
  }
  function lose(text) {
    lives--;
    streak = 0;
    sfx.bad();
    if (!lives) ctx.finish({ title: 'Shop’s closed!', emoji: '🧁', score, text });
  }
  function land(m) {
    const h = houses.find((o) => Math.abs(up(o.at) - up(m.at)) < 115 && (m.x < 800 ? 0 : 1) === o.side), y = up(m.at);
    if (!h || Math.abs(m.x - 800) > 750) return;
    if (!h.wants || h.done) { sfx.hit(); s.text(m.x, y, h.done ? 'One’s enough!' : 'I didn’t order that!', '#fff', 34); streak = 0; return; }
    h.done = true;
    streak++;
    row++;
    const neat = Math.abs(m.x - MAT[h.side]) < 62 && Math.abs(up(h.at) - y) < 62, gain = (neat ? 50 : 25) + Math.min(10, streak) * 5; // right on the mat pays double
    score += gain;
    s.text(HOUSE[h.side], y - 40, `${neat ? 'On the mat! ' : 'Yum! '}+${gain}`, neat ? '#ffe45c' : '#fff', 46);
    s.parts.burst(m.x, y, { n: 14, emoji: ['😋', '💛'], size: 36, speed: 450 });
    sfx.coin();
  }
  function update(dt) {
    clock += dt;
    safe = Math.max(0, safe - dt);
    z += speed() * (safe > 1 ? 0.4 : 1) * dt;
    x += (Math.max(LEFT + 45, Math.min(RIGHT - 45, aim)) - x) * Math.min(1, dt * 11);
    lay();
    for (const m of muffins) if ((m.t += dt / 0.4) >= 1) land(m);
    muffins = muffins.filter((m) => m.t < 1);
    for (const o of road) {
      o.x += o.vx * dt;
      o.at += o.va * dt;
      if (o.x < LEFT + 40 || o.x > RIGHT - 40) { o.vx *= -1; o.x = Math.max(LEFT + 40, Math.min(RIGHT - 40, o.x)); }
      if (safe || Math.hypot(o.x - x, o.at - z) > 66) continue;
      safe = 2;
      s.shake(16);
      s.parts.burst(x, ME, { n: 16, emoji: ['🧁', '💫'], size: 40 });
      lose('A bumpy ride!');
    }
    for (const h of houses) if (h.wants && !h.done && !h.cross && up(h.at) > 850) { h.cross = true; s.text(HOUSE[h.side] + (h.side ? -60 : 60), 780, 'Where’s my muffin?', '#ffb3a6', 40); lose(`${row} muffins delivered`); }
    houses = houses.filter((h) => up(h.at) < 1100);
    road = road.filter((o) => up(o.at) < 950);
    ctx.hud(`Score <b>${score.toLocaleString()}</b> Delivered <b>${row}</b> <span class="lives">${'❤️'.repeat(Math.max(0, lives))}</span>`);
  }
  function back(g) {
    g.fillStyle = '#7cba5b'; g.fillRect(0, 0, 1600, 860);
    g.fillStyle = '#d9d3c5'; g.fillRect(LEFT - 40, 0, RIGHT - LEFT + 80, 860);
    g.fillStyle = '#5b6070'; g.fillRect(LEFT, 0, RIGHT - LEFT, 860);
  }
  const house = (h) => shape(`house ${h.color} ${h.roof}`, 300, 250, (g) => { // from above, a little tipped
    g.fillStyle = '#0003'; roundRect(g, 14, 18, 280, 226, 14);
    g.fillStyle = h.color; roundRect(g, 10, 60, 280, 176, 10);
    g.fillStyle = h.roof; g.beginPath(); g.moveTo(0, 90); g.lineTo(50, 8); g.lineTo(250, 8); g.lineTo(300, 90); g.fill();
    g.fillStyle = '#fff3b8'; roundRect(g, 38, 122, 62, 52, 6); roundRect(g, 200, 122, 62, 52, 6);
    g.fillStyle = '#5a3a26'; roundRect(g, 124, 132, 52, 104, 8);
  });
  function draw(g) {
    g.fillStyle = '#ffe9a8';
    for (let y = z % 120 - 120; y < 860; y += 120) g.fillRect(794, y, 12, 60);
    for (const h of houses) {
      const y = up(h.at);
      if (y < -160 || y > 1000) continue;
      g.drawImage(house(h), HOUSE[h.side] - 150, y - 125, 300, 250);
      g.fillStyle = h.wants ? '#e0483e' : '#a98d62';
      roundRect(g, MAT[h.side] - 34, y - 26, 68, 52, 8);
      if (!h.wants) continue;
      const bob = Math.sin(clock * 5 + h.at) * 6;
      g.fillStyle = '#fff'; roundRect(g, HOUSE[h.side] - 44, y - 168 + bob, 88, 78, 22);
      drawEmoji(g, h.done ? '😋' : h.cross ? '😠' : '🧁', HOUSE[h.side], y - 129 + bob, 54);
    }
    for (const o of road) drawEmoji(g, o.kind, o.x, up(o.at), 82);
    for (const m of muffins) { const mx = m.x0 + (m.x - m.x0) * m.t, y = up(m.at0) + (up(m.at) - up(m.at0)) * m.t; drawEmoji(g, '🧁', mx, y - Math.sin(m.t * Math.PI) * 90, 50, m.t * 6); }
    if (safe && clock % 0.2 < 0.08) return;
    g.fillStyle = '#e0483e'; roundRect(g, x - 13, ME - 58, 26, 118, 12); // the scooter
    g.fillStyle = '#d5dae6'; roundRect(g, x - 42, ME - 48, 84, 12, 6);
    drawEmoji(g, '🦔', x, ME, 88, Math.max(-0.3, Math.min(0.3, (aim - x) / 300)));
  }
  lay();
  s.text(800, 330, 'Tap a hungry house!', '#ffe45c', 80);
}
