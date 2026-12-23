import { stage, sfx, rand, pick, drawEmoji, drawDisc, roundRect, shape } from './fx.js';

const LUNCH = ['🥪', '🍉', '🧁', '🍎', '🥧', '🍇'], BALLOONS = ['#ff5d5d', '#3fb8ff', '#b07cff', '#3ddc97'];
const LEVELS = { easy: { drop: 6.5, gap: 1.7 }, medium: { drop: 5, gap: 1.25 }, hard: { drop: 3.8, gap: 0.9 } }; // seconds to float down, and between raccoons
const FROG_Y = 670, FOOD_Y = 785;

export function start(root, ctx) {
  const L = LEVELS[ctx.mode];
  const food = LUNCH.map((kind, i) => ({ kind, home: 300 + i * 200, x: 300 + i * 200, y: FOOD_Y, at: 'home' })); // at: home, taken, falling or gone
  let x = 800, aim = 800, score = 0, wave = 0, toCome = 0, next = 0, reload = 0, triple = 0, clock = 0;
  let thieves = [], bubbles = [], fallen = [];
  const s = stage(root, ctx, { update, draw, back, down: (fx) => { aim = fx; }, move: (fx) => { aim = fx; } });
  const pace = () => Math.max(0.45, 0.93 ** (wave - 1));
  const home = () => food.filter((f) => f.at === 'home');

  function nextWave() {
    if (wave) {
      const bonus = home().length * 25;
      score += bonus;
      sfx.win();
      s.text(800, 400, `Lunch bonus +${bonus}`, '#fff', 60);
      const lost = food.find((f) => f.at === 'gone');
      if (lost && wave % 2 === 0) Object.assign(lost, { at: 'falling', x: lost.home, y: -50 }); // a second helping
    }
    wave++;
    toCome = 4 + wave * 2;
    next = 1.5;
    s.text(800, 280, `Raid ${wave}`, '#ffe45c', 100);
  }
  function raccoon() {
    const golden = Math.random() < 0.1, tough = !golden && wave > 2 && Math.random() < 0.25;
    thieves.push({ from: rand(120, 1480), to: pick(home().length ? home() : food), p: 0, sway: rand(-190, 190), turns: pick([2, 3, 4]), hp: tough ? 2 : 1, tough, golden, color: golden ? '#ffd23d' : pick(BALLOONS), x: 0, y: -90, loot: null, leaving: false });
  }
  function pop(t) {
    t.dead = true;
    const gain = (t.loot ? 30 : 10) * (t.tough ? 2 : 1);
    score += gain;
    s.text(t.x, t.y - 80, `+${gain}`, '#fff', 40);
    s.parts.burst(t.x, t.y - 60, { n: 14, colors: [t.color, '#fff'], size: 18, speed: 480, life: 0.7 });
    sfx.pop(8);
    fallen.push({ x: t.x, y: t.y, vx: rand(-160, 160), vy: -260, a: 0 });
    if (t.loot) t.loot.at = 'falling';
    if (t.golden) { triple = 8; sfx.power(); s.text(x, FROG_Y - 110, 'Triple bubbles!', '#ffe45c', 54); }
  }
  function fly(t, dt) {
    if (t.leaving) {
      t.y -= 190 / pace() * dt;
      t.x += Math.sin(clock * 3 + t.sway) * 60 * dt;
      if (t.loot) { t.loot.x = t.x; t.loot.y = t.y + 62; }
      if (t.y > -120) return;
      t.dead = true;
      if (t.loot) { t.loot.at = 'gone'; sfx.bad(); s.shake(10); }
      return;
    }
    t.p = Math.min(1, t.p + dt / (L.drop * pace()));
    t.x = Math.max(60, Math.min(1540, t.from + (t.to.home - t.from) * t.p + Math.sin(t.p * Math.PI * t.turns) * t.sway));
    t.y = -90 + (FOOD_Y - 50 + 90) * t.p;
    if (t.p < 1) return;
    t.leaving = true; // with its lunch, or with nothing if someone was quicker
    if (t.to.at === 'home') { t.loot = t.to; t.to.at = 'taken'; sfx.flip(); }
  }
  function update(dt) {
    clock += dt;
    triple = Math.max(0, triple - dt);
    x += (Math.max(70, Math.min(1530, aim)) - x) * Math.min(1, dt * 16);
    if ((reload -= dt) <= 0) {
      reload = 0.3;
      for (const vx of triple ? [-170, 0, 170] : [0]) bubbles.push({ x, y: FROG_Y - 60, vx });
      sfx.tap();
    }
    if (toCome && (next -= dt) <= 0) { raccoon(); toCome--; next = L.gap * pace() * rand(0.7, 1.3); }
    for (const t of thieves) fly(t, dt);
    for (const b of bubbles) {
      b.x += b.vx * dt;
      b.y -= 900 * dt;
      const t = thieves.find((o) => !o.dead && Math.abs(o.x - b.x) < 62 && b.y > o.y - 120 && b.y < o.y + 50);
      if (!t) continue;
      b.y = -999;
      if (--t.hp <= 0) pop(t); else { t.color = '#ff9d2e'; sfx.hit(); }
    }
    for (const f of food) if (f.at === 'falling') {
      f.y += 420 * dt;
      f.x += (f.home - f.x) * Math.min(1, dt * 4);
      if (f.y >= FOOD_Y) { Object.assign(f, { at: 'home', x: f.home, y: FOOD_Y }); sfx.place(); }
    }
    for (const r of fallen) { r.vy += 1300 * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.a += 7 * dt; }
    thieves = thieves.filter((t) => !t.dead);
    bubbles = bubbles.filter((b) => b.y > -30);
    fallen = fallen.filter((r) => r.y < 960);
    if (food.every((f) => f.at === 'gone')) ctx.finish({ title: 'Lunch is over!', emoji: '🦝', score, text: `You held out until raid ${wave}` });
    else if (!toCome && !thieves.length) nextWave();
    ctx.hud(`Raid <b>${wave}</b> Score <b>${score.toLocaleString()}</b> <span class="lives">${food.filter((f) => f.at !== 'gone').map((f) => f.kind).join('')}</span>`);
  }
  function back(g) {
    g.fillStyle = '#8fd3f4';
    g.fillRect(0, 0, 1600, 860);
    g.fillStyle = '#fff8';
    for (const [cx, cy] of [[250, 150], [820, 90], [1330, 210]]) for (const [dx, r] of [[-60, 36], [0, 54], [62, 40]]) { g.beginPath(); g.arc(cx + dx, cy, r, 0, 7); g.fill(); }
    g.fillStyle = '#5da83a';
    g.beginPath(); g.ellipse(800, 900, 1200, 260, 0, 0, 7); g.fill();
    for (let i = 0; i < 26; i++) for (let j = 0; j < 3; j++) { g.fillStyle = (i + j) % 2 ? '#f6f0ff' : '#7a5bd0'; g.fillRect(176 + i * 48, 730 + j * 40, 48, 40); }
  }
  const balloon = (color) => shape(`balloon ${color}`, 90, 130, (g) => {
    g.strokeStyle = '#fff'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(45, 92); g.lineTo(45, 130); g.stroke();
    g.fillStyle = color;
    g.beginPath(); g.ellipse(45, 47, 38, 45, 0, 0, 7); g.fill();
    g.fillStyle = '#fff9';
    g.beginPath(); g.ellipse(31, 30, 8, 13, 0.5, 0, 7); g.fill();
  });
  function draw(g) {
    for (const f of food) if (f.at === 'home' || f.at === 'falling') drawEmoji(g, f.kind, f.x, f.y, 76);
    for (const t of thieves) {
      for (const dx of t.hp > 1 ? [-26, 26] : [0]) g.drawImage(balloon(t.color), t.x - 45 + dx, t.y - 142, 90, 130);
      drawEmoji(g, '🦝', t.x, t.y, 78, Math.sin(clock * 3 + t.sway) * 0.14);
      if (t.loot) drawEmoji(g, t.loot.kind, t.x, t.y + 62, 58);
    }
    for (const r of fallen) drawEmoji(g, '🦝', r.x, r.y, 78, r.a);
    for (const b of bubbles) { drawDisc(g, '#ffffffcc', b.x, b.y, 15); drawDisc(g, '#4fb4e8', b.x, b.y, 10); }
    g.fillStyle = '#7a4a2b';
    roundRect(g, x - 58, FROG_Y + 34, 116, 14, 7); // the frog's skateboard
    drawDisc(g, '#1b2236', x - 36, FROG_Y + 52, 10);
    drawDisc(g, '#1b2236', x + 36, FROG_Y + 52, 10);
    drawEmoji(g, '🐸', x, FROG_Y - 8 - (reload > 0.2 ? 6 : 0), 92);
  }
  nextWave();
}
