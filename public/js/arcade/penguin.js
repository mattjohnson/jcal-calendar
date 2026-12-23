import { stage, sfx, rand, pick, drawEmoji, drawFacing, shape } from './fx.js';

const LEVELS = { easy: { lives: 5, seals: 1, rest: 1.35, coats: 1 }, medium: { lives: 3, seals: 2, rest: 1.05, coats: 1 }, hard: { lives: 3, seals: 2, rest: 0.85, coats: 2 } };
// Ice floes. Each row is centered, and is an odd number longer or shorter than the next, so the six-sided floes fit together.
const MAPS = [
  ['###', '####', '#####', '####', '###'],
  ['##.##', '######', '#####', '####', '###', '##'],
  ['####', '#####', '##..##', '#####', '####'],
  ['#####', '####', '###', '####', '#####'],
  ['#.##.#', '#####', '######', '#####', '#.##.#'],
];
const COATS = [['#dff3ff', '#9cc7e0'], ['#ffd23d', '#c78f12'], ['#ff7ab0', '#b83a74'], ['#7ee04f', '#3f9a22'], ['#b388ff', '#6d45c0'], ['#ff9d4d', '#c05f17']];
const HOP = 0.2;

export function start(root, ctx) {
  const L = LEVELS[ctx.mode];
  let lake = 0, lives = L.lives, score = 0, floes, me, others, fish = null, frozen = 0, safe = 0, next = 5, clock = 0;
  const s = stage(root, ctx, { update, draw, back, down: aim });
  const animal = (kind, on) => ({ kind, on, from: on, t: 1, rest: rand(0.8, 1.6), dir: 1 });
  const near = (f) => floes.filter((o) => o !== f && Math.hypot(o.x - f.x, o.y - f.y) < 170);
  const far = () => [...floes].sort((a, b) => Math.hypot(b.x - me.on.x, b.y - me.on.y) - Math.hypot(a.x - me.on.x, a.y - me.on.y));

  function freeze() {
    const map = MAPS[lake % MAPS.length], top = 430 - (map.length - 1) * 64;
    floes = map.flatMap((row, r) => [...row].map((ch, c) => (ch === '#' ? { x: 800 + (c - (row.length - 1) / 2) * 148, y: top + r * 128, coats: 0 } : null)).filter(Boolean));
    me = animal('🐧', floes[Math.floor(floes.length / 2)]);
    me.on.coats = 1;
    others = far().slice(0, Math.min(4, L.seals + Math.floor(lake / 2))).map((f, i) => animal(i % 3 === 2 ? '🦊' : '🦭', f)); // the fox rubs the paint off
    fish = null;
    safe = 1.5;
    s.repaint();
    s.text(800, 330, `Lake ${lake + 1}`, '#ffe45c', 100);
  }
  function hop(a, to) { a.dir = to.x > a.on.x ? 1 : -1; a.from = a.on; a.on = to; a.t = 0; }
  // To the floe that lies most nearly the way you tapped, however far off the tap was.
  function aim(x, y) {
    if (me.t < 1) return;
    const dx = x - me.on.x, dy = y - me.on.y, far = Math.hypot(dx, dy);
    if (far < 45) return;
    const match = (f) => ((f.x - me.on.x) * dx + (f.y - me.on.y) * dy) / far / Math.hypot(f.x - me.on.x, f.y - me.on.y);
    const to = near(me.on).sort((a, b) => match(b) - match(a))[0];
    if (match(to) < 0.75) return sfx.hit(); // only water that way
    hop(me, to);
    sfx.pop(5);
  }
  function landed() {
    const f = me.on;
    if (f.coats < L.coats) { f.coats++; score += 10; sfx.place(); s.repaint(); s.parts.burst(f.x, f.y, { n: 8, colors: COATS[(lake % 5 + f.coats) % 5 + 1], size: 16, speed: 320, life: 0.6 }); }
    if (fish === f) { fish = null; frozen = 4; score += 50; sfx.power(); s.text(f.x, f.y - 90, 'Snack time! +50', '#ffe45c', 50); }
    if (!floes.every((o) => o.coats >= L.coats)) return;
    score += 200;
    sfx.win();
    s.parts.burst(800, 430, { n: 70, speed: 1200, size: 22 });
    s.text(800, 520, 'All painted! +200', '#fff', 60);
    lake++;
    freeze();
  }
  const where = (a) => { const t = Math.min(1, a.t); return [a.from.x + (a.on.x - a.from.x) * t, a.from.y + (a.on.y - a.from.y) * t - Math.sin(t * Math.PI) * 60]; };
  function update(dt) {
    clock += dt;
    safe = Math.max(0, safe - dt);
    frozen = Math.max(0, frozen - dt);
    if (me.t < 1 && (me.t += dt / HOP) >= 1) landed();
    for (const a of others) {
      if (a.t < 1) { if ((a.t += dt / HOP / 1.4) >= 1 && a.kind === '🦊' && a.on.coats) { a.on.coats--; s.repaint(); sfx.flip(); } } else if (!frozen && (a.rest -= dt) <= 0) {
        const ways = near(a.on).filter((f) => !others.some((o) => o.on === f)), hunt = Math.random() < 0.65;
        if (ways.length) hop(a, hunt ? ways.sort((p, q) => Math.hypot(p.x - me.on.x, p.y - me.on.y) - Math.hypot(q.x - me.on.x, q.y - me.on.y))[0] : pick(ways));
        a.rest = L.rest * 0.94 ** lake * rand(0.8, 1.2);
      }
      const [x, y] = where(a), [mx, my] = where(me);
      if (safe || frozen || Math.hypot(x - mx, y - my) > 62) continue;
      lives--;
      safe = 2.2;
      sfx.bad();
      s.shake(16);
      s.parts.burst(mx, my, { n: 16, emoji: ['💦', '❄️'], size: 38 });
      const spots = far();
      others.forEach((o, i) => { o.from = o.on = spots[i]; o.t = 1; o.rest = 1.5; });
      if (!lives) ctx.finish({ title: 'Brrr, that’s all!', emoji: '🐧', score, text: `You painted ${lake} ${lake === 1 ? 'lake' : 'lakes'}` });
      break;
    }
    if (!fish && (next -= dt) <= 0) { fish = pick(floes.filter((f) => f !== me.on)); next = rand(7, 11); }
    ctx.hud(`Lake <b>${lake + 1}</b> Score <b>${score.toLocaleString()}</b> Left <b>${floes.filter((f) => f.coats < L.coats).length}</b> <span class="lives">${'❤️'.repeat(lives)}</span>`);
  }
  const floe = ([top, side]) => shape(`floe ${top}`, 150, 176, (g) => {
    for (const [dy, color] of [[96, side], [80, top]]) { g.fillStyle = color; g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(75 + Math.sin(i * Math.PI / 3) * 76, dy - Math.cos(i * Math.PI / 3) * 76); g.fill(); }
  });
  function back(g) {
    g.fillStyle = '#17618f'; g.fillRect(0, 0, 1600, 860);
    g.fillStyle = '#ffffff1c'; for (let i = 0; i < 40; i++) g.fillRect((i * 397) % 1560, (i * 211) % 850, 70, 5);
    for (const f of floes) g.drawImage(floe(COATS[f.coats ? (lake % 5 + f.coats) % 5 + 1 : 0]), f.x - 75, f.y - 80, 150, 176);
  }
  function draw(g) {
    if (fish) drawEmoji(g, '🐟', fish.x, fish.y - 10 + Math.sin(clock * 5) * 6, 66);
    for (const a of others) { const [x, y] = where(a); drawFacing(g, a.kind, x, y - 22, 94, a.dir); if (frozen) drawEmoji(g, '❄️', x, y - 80, 42); }
    if (safe && clock % 0.2 < 0.08) return;
    const [x, y] = where(me);
    drawEmoji(g, '🐧', x, y - 26, 98);
  }
  freeze();
}
