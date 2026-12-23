import { stage, sfx, rand, pick, drawEmoji, picture, shape, sprite } from './fx.js';

const FRUIT = { '🍉': '#ff4d5e', '🍊': '#ff9d2e', '🍎': '#ffe9a8', '🍓': '#ff3355', '🥝': '#9bdc4a', '🍍': '#ffd83d', '🥭': '#ffb02e', '🍋': '#fff04d', '🍑': '#ffb08a', '🍇': '#a05cff' };
const LEVELS = { easy: { every: 1.25, bombs: 0, lives: 0, time: 60 }, medium: { every: 1.15, bombs: 0.12, lives: 3 }, hard: { every: 0.85, bombs: 0.2, lives: 3 } };

export function start(root, ctx) {
  const L = LEVELS[ctx.mode], fingers = new Map();
  let things = [], halves = [], stains = [], score = 0, lives = L.lives, time = L.time, next = 0.6, clock = 0, frenzy = 0, flash = 0;
  const s = stage(root, ctx, { update, draw, down: (x, y, id) => fingers.set(id, { trail: [{ x, y, t: clock }], combo: 0, at: 0 }), move: cut, up: (x, y, id) => { const f = fingers.get(id); if (f) cheer(f); fingers.delete(id); } });
  const hud = () => ctx.hud(`Score <b>${score}</b> ${L.time ? `Time <b>${Math.ceil(Math.max(0, time))}</b>` : `<span class="lives">${'❤️'.repeat(lives)}${'🖤'.repeat(L.lives - lives)}</span>`}`);

  function toss(kind) {
    const x = rand(260, s.w - 260), up = rand(1010, 1230);
    things.push({ kind, x, y: s.h + 80, vx: (s.w / 2 - x) * rand(0.1, 0.4) + rand(-70, 70), vy: -up, r: kind === '🍉' ? 74 : 62, a: rand(0, 6), va: rand(-3, 3) });
  }
  function lose() {
    if (!L.lives || !lives) return;
    lives--;
    sfx.bad();
    if (!lives) end();
  }
  function end() { ctx.finish({ title: L.time ? 'Time’s up!' : 'What a slicer!', emoji: '🍉', score }); }
  function cheer(f) {
    if (f.combo >= 3) {
      score += f.combo * 2;
      s.text(Math.min(s.w - 220, Math.max(220, f.x)), f.y - 60, `${f.combo} combo! +${f.combo * 2}`, '#ffe45c', 64);
      sfx.coin();
    }
    f.combo = 0;
  }
  // Drawn once each, as they're cut: clipping and curves every frame are slow on a Pi.
  const half = (o, side, cut) => { const m = o.r * 1.3; return picture(m * 2, m * 2, (g) => {
    g.translate(m, m);
    g.rotate(cut);
    g.beginPath();
    g.rect(-m * 2, side < 0 ? -m * 2 : 0, m * 4, m * 2);
    g.clip();
    g.rotate(-cut);
    drawEmoji(g, o.kind, 0, 0, o.r * 2);
  }); };
  const splat = (color, n = Math.floor(rand(0, 3))) => shape(`splat ${color} ${n}`, 260, 220, (g) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(130, 110, 58, 0, 7);
    for (let i = 0; i < 7; i++) { const x = 130 + rand(-90, 90), y = 110 + rand(-70, 70), r = rand(8, 36); g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); }
    g.fill();
  });
  for (const [kind, color] of Object.entries(FRUIT)) { sprite(kind, kind === '🍉' ? 148 : 124); [0, 1, 2].forEach((n) => splat(color, n)); } // ready before the first toss
  for (const kind of ['💣', '🌟']) sprite(kind, 124);
  function update(dt) {
    clock += dt;
    if (L.time && (time -= dt) <= 0) end();
    next -= dt;
    frenzy = Math.max(0, frenzy - dt);
    flash = Math.max(0, flash - dt * 2);
    if (next <= 0) {
      const pace = Math.max(0.55, 1 - clock / 180); // a little quicker as it goes on
      if (frenzy) { toss(pick(Object.keys(FRUIT))); next = 0.13; } else {
        for (let n = 1 + Math.floor(rand(0, 2 + clock / 30)); n > 0; n--) toss(Math.random() < L.bombs ? '💣' : pick(Object.keys(FRUIT)));
        if (Math.random() < 0.07) toss('🌟');
        next = L.every * pace * rand(0.8, 1.3);
      }
    }
    for (const list of [things, halves]) for (const o of list) { o.vy += 1300 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.va * dt; }
    for (const o of things) if (o.y > s.h + 90 && o.vy > 0) { o.gone = true; if (FRUIT[o.kind] && !frenzy) lose(); }
    things = things.filter((o) => !o.gone);
    halves = halves.filter((o) => o.y < s.h + 120);
    stains.forEach((o) => { o.t -= dt; });
    stains = stains.filter((o) => o.t > 0);
    for (const f of fingers.values()) {
      f.trail = f.trail.filter((p) => clock - p.t < 0.12);
      if (f.combo && clock - f.at > 0.3) cheer(f);
    }
    hud();
  }
  function cut(x, y, id) {
    const f = fingers.get(id);
    if (!f) return;
    const a = f.trail.at(-1) || { x, y };
    f.trail.push({ x, y, t: clock });
    const dx = x - a.x, dy = y - a.y, len = Math.hypot(dx, dy);
    if (len < 6) return;
    for (const o of things) {
      const k = Math.max(0, Math.min(1, ((o.x - a.x) * dx + (o.y - a.y) * dy) / (len * len)));
      if (o.gone || Math.hypot(a.x + dx * k - o.x, a.y + dy * k - o.y) > o.r) continue;
      o.gone = true;
      if (o.kind === '💣') {
        sfx.boom();
        s.shake(26);
        flash = 1;
        s.parts.burst(o.x, o.y, { n: 50, emoji: ['💥', '🔥', '💨'], size: 60, speed: 1100 });
        lose();
        continue;
      }
      if (o.kind === '🌟') { frenzy = 3; next = 0; sfx.power(); s.text(s.w / 2, s.h / 2, 'Fruit frenzy!', '#ffe45c', 110); s.parts.burst(o.x, o.y, { n: 30, emoji: ['⭐'], size: 40 }); continue; }
      const angle = Math.atan2(dy, dx), nx = -Math.sin(angle), ny = Math.cos(angle), color = FRUIT[o.kind];
      for (const side of [-1, 1]) halves.push({ ...o, img: half(o, side, angle - o.a), vx: o.vx + nx * side * 190, vy: o.vy * 0.5 + ny * side * 190 - 120, va: side * rand(2, 5) });
      s.parts.burst(o.x, o.y, { n: 16, colors: [color, '#fff'], size: 17, speed: 520, life: 0.7 });
      stains.push({ x: o.x, y: o.y, t: 3.5, img: splat(color) });
      if (stains.length > 14) stains.shift();
      score++;
      f.combo++;
      f.at = clock;
      f.x = o.x;
      f.y = o.y;
      sfx.slice();
      sfx.pop(f.combo + 2);
    }
    things = things.filter((o) => !o.gone);
  }
  function draw(g) {
    for (const o of stains) {
      g.globalAlpha = Math.min(0.4, o.t * 0.2);
      g.drawImage(o.img, o.x - 130, o.y - 110, 260, 220);
    }
    g.globalAlpha = 1;
    for (const o of things) drawEmoji(g, o.kind, o.x, o.y, o.r * 2, o.a);
    for (const o of halves) {
      const size = o.r * 2.6;
      g.save();
      g.translate(o.x, o.y);
      g.rotate(o.a);
      g.drawImage(o.img, -size / 2, -size / 2, size, size);
      g.restore();
    }
    g.lineCap = 'round';
    g.strokeStyle = frenzy ? '#ffe45c' : '#fff';
    for (const { trail } of fingers.values()) for (let i = 1; i < trail.length; i++) {
      g.lineWidth = 16 * i / trail.length;
      g.beginPath();
      g.moveTo(trail[i - 1].x, trail[i - 1].y);
      g.lineTo(trail[i].x, trail[i].y);
      g.stroke();
    }
    if (flash) { g.fillStyle = `rgba(255,255,255,${flash * 0.7})`; g.fillRect(0, 0, s.w, s.h); }
  }
}
