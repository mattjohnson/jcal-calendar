import { stage, shape, sprite, sfx, pick, rand } from './fx.js';

const PACE = { easy: [1.5, 0.75], medium: [1.05, 0.55], hard: [0.75, 0.38], '2p': [1.1, 0.42] }; // how long one stays up, and the gap between them
const CRITTERS = ['🐹', '🐰', '🐸', '🐷'], SECONDS = 45, W = 1600, H = 860, SIZE = 158, RY = 40;
const GRASS = ['#5d9410'], SIDES = ['#a8443c', '#2a739f'];

export function start(root, ctx) {
  const two = ctx.mode === '2p', [stay, gap] = PACE[ctx.mode], score = [0, 0], combo = [0, 0];
  const cols = two ? 3 : 4, yardW = two ? 788 : W, cw = yardW / cols, ch = H / 3, rx = two ? 104 : 150, ground = two ? SIDES : GRASS, dark = two ? '#0e1a2c' : '#1f3305';
  const yardX = (p) => p * (W - yardW);
  const holes = ground.flatMap((_, p) => Array.from({ length: cols * 3 }, (__, i) => ({
    p, x: yardX(p) + cw * (i % cols + 0.5), y: ch * (Math.floor(i / cols) + 1) - 62, up: 0, rest: 0, lift: 0, squash: 0, kind: '🐹' })));
  let time = SECONDS, next = 0.8;
  const s = stage(root, ctx, { w: W, h: H, update, draw, back, down });
  const hud = () => ctx.hud(two ? `<span class="pl p0 on">${ctx.tag(0, 'Left')} <b>${score[0]}</b></span><span class="pl p1 on">${ctx.tag(1, 'Right')} <b>${score[1]}</b></span> Time <b>${Math.ceil(time)}</b>` : `Score <b>${score[0]}</b> Time <b class="${time < 10 ? 'hurry' : ''}">${Math.ceil(time)}</b>`);

  function back(g) {
    ground.forEach((color, p) => { g.fillStyle = color; g.beginPath(); g.roundRect(yardX(p), 0, yardW, H, 30); g.fill(); });
    for (const { x, y } of holes) {
      g.fillStyle = dark;
      g.beginPath(); g.ellipse(x, y, rx, RY, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255, 255, 255, .25)';
      g.lineWidth = 9;
      g.beginPath(); g.ellipse(x, y + 8, rx + 8, RY + 4, 0, 0.25, Math.PI - 0.25); g.stroke();
    }
  }
  // The dirt in front of a hole, drawn over a critter so it comes up out of the ground.
  const front = (p) => shape(`dirt ${ground[p]} ${rx}`, rx * 2, RY + 2, (g) => {
    g.fillStyle = ground[p];
    g.fillRect(0, 0, rx * 2, RY + 2);
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.ellipse(rx, 0, rx, RY, 0, 0, 7); g.fill();
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgba(255, 255, 255, .25)';
    g.lineWidth = 9;
    g.beginPath(); g.ellipse(rx, 8, rx + 8, RY + 4, 0, 0.25, Math.PI - 0.25); g.stroke();
  });
  function draw(g) {
    for (const h of holes) {
      if (h.lift <= 0.01) continue;
      const img = sprite(h.kind, SIZE), full = SIZE * 1.3, tall = full * (h.squash > 0 ? 0.78 : 1), floor = h.y + RY;
      const top = floor + 14 - tall * h.lift, seen = Math.min(1, (floor - top) / tall); // the part below the floor is not drawn
      if (seen <= 0) continue;
      g.drawImage(img, 0, 0, img.width, img.height * seen, h.x - full / 2, top, full, tall * seen);
      g.drawImage(front(h.p), h.x - rx, h.y, rx * 2, RY + 2);
    }
  }

  const popUp = (p) => {
    const h = pick(holes.filter((o) => o.p === p && !o.up && !o.rest));
    if (!h) return;
    const luck = Math.random();
    h.kind = luck < 0.07 ? '🌟' : luck < 0.22 && ctx.mode !== 'easy' ? '🐱' : pick(CRITTERS);
    h.up = stay * (time < 10 ? 0.75 : 1) * (h.kind === '🌟' ? 0.65 : 1);
    h.age = 0;
  };
  const hide = (h, rest = 0.25) => { h.up = 0; h.rest = rest; };
  function down(x, y) {
    const h = holes.find((o) => Math.abs(x - o.x) < cw / 2 && y > o.y + 62 - ch && y <= o.y + 62);
    if (!h?.up) return;
    const { p, kind } = h, ty = h.y - 150;
    h.squash = 0.24;
    hide(h, 0.4);
    if (kind === '🐱') {
      combo[p] = 0;
      score[p] = Math.max(0, score[p] - 20);
      sfx.bad();
      s.text(Math.min(W - 190, Math.max(190, h.x)), ty, 'Not the kitty! −20', '#ffd2c9', 40);
      return hud();
    }
    const gain = kind === '🌟' ? 50 : 10 + Math.min(10, Math.floor(combo[p] / 5) * 2);
    combo[p]++;
    score[p] += gain;
    s.text(h.x, ty, `+${gain}`, '#fff', 56);
    sfx.place();
    sfx.pop(4 + combo[p] % 10);
    if (kind === '🌟') sfx.coin();
    s.parts.burst(h.x, h.y - 70, { n: 14, emoji: kind === '🌟' ? ['🌟', '⭐'] : ['💫', '⭐'], size: 34, speed: 500, life: 0.7 });
    hud();
  }
  function update(dt) {
    const was = Math.ceil(time);
    time -= dt;
    if (Math.ceil(time) !== was && time < 6) sfx.tap();
    for (const h of holes) {
      h.rest = Math.max(0, h.rest - dt);
      h.squash = Math.max(0, h.squash - dt);
      if (h.up) {
        const k = Math.min(1, (h.age += dt) / 0.2) - 1;
        h.lift = 1 + 2.7 * k ** 3 + 1.7 * k ** 2; // a little too high, then settles
        if ((h.up -= dt) <= 0) { if (h.kind !== '🐱' && h.kind !== '🌟') combo[h.p] = 0; hide(h); }
      } else h.lift = Math.max(0, h.lift - dt / 0.14);
    }
    if ((next -= dt) <= 0) { ground.forEach((_, p) => popUp(p)); next = gap * (time < 10 ? 0.6 : 1) * rand(0.7, 1.3); }
    hud();
    if (time > 0) return;
    for (const h of holes) h.lift = 0;
    const [a, b] = score, bopper = { emoji: '🐹' };
    ctx.finish(!two ? { ...bopper, title: 'Time’s up!', score: a } : a === b ? { emoji: '🤝', title: 'It’s a tie!', text: `${a} each` } : { ...bopper, title: `${a > b ? 'Left' : 'Right'} side wins!`, win: true, by: a > b ? 0 : 1, text: `${Math.max(a, b)} to ${Math.min(a, b)}` });
  }
  hud();
}
