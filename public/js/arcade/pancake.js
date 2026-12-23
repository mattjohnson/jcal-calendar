import { stage, sfx, rand, pick, drawEmoji, drawDisc, shape } from './fx.js';

const TO = 7, X = [100, 1500], R = 34;
const LEVELS = { easy: { ball: 560, chase: 300, slip: 90 }, medium: { ball: 680, chase: 470, slip: 55 }, hard: { ball: 800, chase: 680, slip: 25 }, '2p': { ball: 680 } };
const TOPPINGS = { '🧈': 'Big pan!', '🍓': 'Three pancakes!', '🍯': 'Sticky!', '🌶️': 'Hot hot hot!' };

export function start(root, ctx) {
  const L = LEVELS[ctx.mode], two = ctx.mode === '2p', score = [0, 0];
  const pans = [0, 1].map(() => ({ y: 430, to: 430, big: 0, stuck: 0 }));
  let cakes = [], topping = null, next = 4, wait = 1, toward = pick([-1, 1]), slip = 0, clock = 0;
  const s = stage(root, ctx, { update, draw, back, down: hold, move: hold });
  const half = (p) => (pans[p].big ? 145 : 95);
  function hold(x, y) { pans[two && x > 800 ? 1 : 0].to = y; }
  const cake = (dir, y = 430, a = rand(-0.5, 0.5)) => ({ x: 800, y, dx: Math.cos(a) * dir, dy: Math.sin(a), v: L.ball, by: null, spin: 0 });

  function add(p, kind) {
    sfx.power();
    s.text(p ? 1250 : 350, 200, TOPPINGS[kind], '#ffe45c', 56);
    if (kind === '🧈') pans[p].big = 10;
    if (kind === '🍯') pans[1 - p].stuck = 3.5;
    if (kind === '🍓') cakes.push(...[-0.4, 0.4].map((a) => ({ ...cake(p ? -1 : 1, topping.y, a), x: topping.x, by: p })));
    if (kind === '🌶️') for (const c of cakes) if (c.by === p) c.v *= 1.45;
  }
  function flip(c, p) {
    const a = Math.max(-1, Math.min(1, (c.y - pans[p].y) / half(p))) * 1; // where it lands on the pan steers it
    c.dx = Math.cos(a) * (p ? -1 : 1);
    c.dy = Math.sin(a);
    c.x = X[p] + (p ? -1 : 1) * (R + 14);
    c.v = Math.min(1500, c.v * 1.05);
    c.by = p;
    slip = rand(-1, 1) * L.slip;
    sfx.pop(p ? 8 : 5);
    s.parts.burst(c.x, c.y, { n: 6, colors: ['#ffd98a', '#fff'], size: 14, speed: 300, life: 0.5 });
  }
  function update(dt) {
    clock += dt;
    if (!two) { // the computer goes after the pancake that will reach it first
      const c = cakes.filter((o) => o.dx > 0).sort((a, b) => b.x - a.x)[0];
      const to = c ? c.y + slip : 430, gap = to - pans[1].to;
      pans[1].to += Math.sign(gap) * Math.min(Math.abs(gap), L.chase * dt);
    }
    pans.forEach((pan, p) => {
      pan.big = Math.max(0, pan.big - dt);
      pan.stuck = Math.max(0, pan.stuck - dt);
      const to = Math.max(half(p), Math.min(860 - half(p), pan.to));
      pan.y += (to - pan.y) * Math.min(1, dt * (pan.stuck ? 2.2 : 20));
    });
    if (!cakes.length && (wait -= dt) <= 0) { cakes = [cake(toward)]; sfx.flip(); }
    for (const c of cakes) {
      c.x += c.dx * c.v * dt;
      c.y += c.dy * c.v * dt;
      c.spin += dt * 7;
      if (c.y < R) { c.y = R; c.dy = Math.abs(c.dy); sfx.hit(); }
      if (c.y > 860 - R) { c.y = 860 - R; c.dy = -Math.abs(c.dy); sfx.hit(); }
      const p = c.dx > 0 ? 1 : 0, past = p ? c.x - X[1] : X[0] - c.x;
      if (past > -R - 12 && past < 34 && Math.abs(c.y - pans[p].y) < half(p) + R * 0.7) flip(c, p);
      if (topping && c.by !== null && Math.hypot(topping.x - c.x, topping.y - c.y) < 82) { const { kind } = topping; add(c.by, kind); topping = null; next = rand(5, 8); break; }
      if (c.x > -60 && c.x < 1660) continue;
      c.gone = true;
      const w = c.x < 0 ? 1 : 0;
      score[w]++;
      toward = w ? -1 : 1;
      wait = 1;
      sfx.coin();
      s.shake(10);
      s.parts.burst(w ? 30 : 1570, c.y, { n: 24, emoji: ['🥞', '🧇'], size: 44 });
    }
    cakes = cakes.filter((c) => !c.gone);
    if (!topping && (next -= dt) <= 0) topping = { kind: pick(Object.keys(TOPPINGS)), x: rand(600, 1000), y: rand(160, 700) };
    ctx.hud(`<span class="pl p0 on">${ctx.tag(0, two ? 'Left' : 'You')} <b>${score[0]}</b></span><span class="pl p1 on">${two ? ctx.tag(1, 'Right') : 'Computer'} <b>${score[1]}</b></span>`);
    const p = score.findIndex((n) => n >= TO);
    if (p < 0) return;
    const text = `${Math.max(...score)} to ${Math.min(...score)}`;
    ctx.finish(!two && p ? { title: 'The computer wins', emoji: '🍳', lost: true, text } : { title: two ? `${p ? 'Right' : 'Left'} side wins!` : 'You win!', emoji: '🥞', win: true, by: p, text });
  }
  function back(g) {
    for (let c = 0; c < 16; c++) for (let r = 0; r < 9; r++) { g.fillStyle = (c + r) % 2 ? '#f7ead2' : '#f2c9b4'; g.fillRect(c * 100, r * 100, 100, 100); }
    g.fillStyle = '#c9604a55'; g.fillRect(794, 0, 12, 860);
  }
  const pan = (p) => shape(`pan ${p} ${half(p)}`, 60, half(p) * 2, (g) => { g.fillStyle = '#2b2f3a'; g.beginPath(); g.roundRect(10, 0, 40, half(p) * 2, 20); g.fill(); g.fillStyle = p ? '#2f8fd0' : '#e0483e'; g.beginPath(); g.roundRect(p ? 34 : 10, 12, 16, half(p) * 2 - 24, 8); g.fill(); });
  function draw(g) {
    if (topping) { drawDisc(g, '#ffffffcc', topping.x, topping.y, 52 + Math.sin(clock * 4) * 4); drawEmoji(g, topping.kind, topping.x, topping.y, 62); }
    pans.forEach((o, p) => { g.drawImage(pan(p), X[p] - 30, o.y - half(p), 60, half(p) * 2); if (o.stuck) drawEmoji(g, '🍯', X[p], o.y, 60); });
    for (const c of cakes) {
      drawDisc(g, '#a5692e', c.x, c.y + 5, R);
      drawDisc(g, '#f0b45c', c.x, c.y, R);
      drawDisc(g, '#fff3b0', c.x + Math.cos(c.spin) * 9, c.y + Math.sin(c.spin) * 9, 9); // butter, sliding about
    }
  }
}
