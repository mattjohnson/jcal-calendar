import { stage, sfx, pick, drawEmoji, steering, DIRS } from './fx.js';
import { makeMaze, distances } from './maze-rules.js';

// A mouse eats the cheese crumbs while cats prowl. A bone turns it into a dog for a while, and then the cats run.
const W = 29, H = 15, C = 55, SETUP = { easy: { cats: 2, speed: 3.6, smart: 0.45, lives: 5 }, medium: { cats: 3, speed: 4.6, smart: 0.7, lives: 3 }, hard: { cats: 4, speed: 5.6, smart: 0.88, lives: 3 } };
const WALLS = ['#5a7bff', '#ff7a59', '#2fbf8f', '#b86bff', '#e0a100'], CATS = ['🐱', '😼', '😾', '🙀'];

export function start(root, ctx) {
  const L = SETUP[ctx.mode];
  let level = 1, score = 0, lives = L.lives, wall, crumbs, bones, me, cats, dog = 0, chain = 0, wait = 0, clock = 0, treat = null, far, crumbSound = 0;
  const s = stage(root, ctx, { w: W * C, h: H * C, update, draw, back, ...steering(ctx, { turn: (d) => { me.want = DIRS[d]; me.fresh = true; me.halt = false; }, stop: () => { me.halt = true; } }) });
  const hud = () => ctx.hud(`Level <b>${level}</b> Score <b>${score.toLocaleString()}</b> <span class="lives">${'🐭'.repeat(lives)}</span>`);
  const mid = (W - 1) / 2;

  function setup() {
    wall = makeMaze(W, H);
    crumbs = wall.map((r) => r.map((w) => !w));
    bones = [[1, 1], [W - 2, 1], [1, H - 2], [W - 2, H - 2]];
    bones.forEach(([x, y]) => { crumbs[y][x] = false; });
    s.repaint();
    place();
    s.text(s.w / 2, 330, level === 1 ? 'Slide and hold to run!' : `Level ${level}`, '#ffe45c', 90);
  }
  function place() {
    const y = H - 2; // the row where the halves join is always open at the middle's neighbors
    me = { x: 0, y: 0, dir: [0, 0], want: [0, 0], at: 0 };
    const spots = [];
    wall.forEach((r, b) => r.forEach((w, a) => { if (!w) spots.push([a, b]); }));
    const nearest = (x, yy) => spots.reduce((best, p) => (Math.hypot(p[0] - x, p[1] - yy) < Math.hypot(best[0] - x, best[1] - yy) ? p : best));
    [me.x, me.y] = nearest(mid, y);
    crumbs[me.y][me.x] = false;
    far = distances(wall, me.x, me.y);
    cats = Array.from({ length: Math.min(6, L.cats + Math.floor((level - 1) / 2)) }, (_, i) => {
      const [x, yy] = nearest([mid, 3, W - 4, mid - 4, mid + 4, mid][i], 1);
      return { x, y: yy, home: [x, yy], dir: [0, 0], at: 0, face: CATS[i % 4], nap: i * 1.2 };
    });
    dog = 0;
    treat = null;
    wait = 1.2;
  }
  function back(lg) {
    const color = WALLS[(level - 1) % WALLS.length];
    for (const [off, style, wide] of [[5, 'rgba(0,0,0,.35)', 30], [0, color, 30], [-5, 'rgba(255,255,255,.28)', 8]]) { // rounded hedges, joined where walls touch
      lg.strokeStyle = style;
      lg.lineWidth = wide;
      lg.lineCap = 'round';
      lg.beginPath();
      wall.forEach((r, y) => r.forEach((w, x) => {
        if (!w) return;
        const px = x * C + C / 2, py = y * C + C / 2 + off;
        lg.moveTo(px, py);
        lg.lineTo(px, py);
        if (r[x + 1]) { lg.moveTo(px, py); lg.lineTo(px + C, py); }
        if (wall[y + 1]?.[x]) { lg.moveTo(px, py); lg.lineTo(px, py + C); }
      }));
      lg.stroke();
    }
    lg.fillStyle = '#ffd95c';
    crumbs.forEach((r, y) => r.forEach((c, x) => { if (c) lg.fillRect(x * C + C / 2 - 5, y * C + C / 2 - 5, 10, 10); }));
  }
  const free = (o, [dx, dy]) => (dx || dy) && !wall[o.y + dy]?.[o.x + dx];
  // Walks along the grid: o.at is how far it is from o.x, o.y toward the next square. choose() picks the way at each square.
  function walk(o, d, choose, arrive) {
    if (o.at === 0) choose(o);
    if (!free(o, o.dir)) { o.at = 0; return; }
    o.at += d;
    while (o.at >= 1) {
      o.x += o.dir[0];
      o.y += o.dir[1];
      o.at--;
      arrive?.(o);
      choose(o);
      if (!free(o, o.dir)) { o.at = 0; break; }
    }
  }
  const pos = (o) => [(o.x + o.dir[0] * o.at) * C + C / 2, (o.y + o.dir[1] * o.at) * C + C / 2];
  function hunt(cat) {
    const back = [-cat.dir[0], -cat.dir[1]], ways = Object.values(DIRS).filter((d) => free(cat, d));
    const onward = ways.filter((d) => d[0] !== back[0] || d[1] !== back[1]), list = onward.length ? onward : ways;
    const by = (d) => far[cat.y + d[1]][cat.x + d[0]] * (dog ? -1 : 1);
    cat.dir = Math.random() < (dog ? 0.8 : L.smart) ? list.reduce((a, b) => (by(b) < by(a) ? b : a)) : pick(list);
  }
  function eat() {
    far = distances(wall, me.x, me.y);
    if (crumbs[me.y][me.x]) {
      crumbs[me.y][me.x] = false;
      s.wipe(me.x * C + 12, me.y * C + 12, C - 24, C - 24);
      score += 10;
      sfx.pop((crumbSound = 1 - crumbSound) * 2 + 3);
    }
    const i = bones.findIndex(([x, y]) => x === me.x && y === me.y);
    if (i >= 0) {
      bones.splice(i, 1);
      dog = Math.max(4, 8 - level * 0.4);
      chain = 0;
      score += 50;
      sfx.power();
      s.text(...pos(me), 'Woof!', '#ffe45c', 70);
    }
    if (treat && treat.x === me.x && treat.y === me.y) { score += 200; s.text(...pos(me), '+200', '#ffe45c'); s.parts.burst(...pos(me), { n: 20, emoji: ['🧀'], size: 30 }); sfx.coin(); treat = null; }
    if (bones.length || crumbs.some((r) => r.includes(true))) return;
    score += 500;
    level++;
    sfx.win();
    s.parts.burst(s.w / 2, s.h / 2, { n: 90, emoji: ['🧀', '⭐'], size: 44, speed: 1200, life: 1.6 });
    setup();
  }
  function update(dt) {
    clock += dt;
    hud();
    if ((wait -= dt) > 0) return;
    dog = Math.max(0, dog - dt);
    if (treat && (treat.life -= dt) <= 0) treat = null;
    if (!treat && Math.random() < dt / 14) { const x = 1 + 2 * Math.floor(Math.random() * mid), y = 1 + 2 * Math.floor(Math.random() * ((H - 1) / 2)); if (!wall[y][x]) treat = { x, y, life: 8 }; }
    if (me.want[0] === -me.dir[0] && me.want[1] === -me.dir[1] && me.at > 0) { me.x += me.dir[0]; me.y += me.dir[1]; me.dir = me.want; me.at = 1 - me.at; } // turning back needn't wait for the next square
    const now = level;
    walk(me, 6.4 * dt, (o) => {
      if (o.halt && !o.fresh) o.dir = o.want = [0, 0]; else if (free(o, o.want)) o.dir = o.want; // let go: but a quick flick still goes one square
      o.fresh = false;
    }, () => { if (level === now) eat(); });
    if (level !== now) return;
    for (const cat of cats) {
      if ((cat.nap -= dt) > 0) continue;
      walk(cat, (dog ? 2.8 : L.speed * (1 + level * 0.03)) * dt, hunt);
      const [x, y] = pos(cat), [mx, my] = pos(me);
      if (Math.hypot(x - mx, y - my) > C * 0.7) continue;
      if (dog) {
        chain++;
        score += 200 * chain;
        s.text(x, y, `+${200 * chain}`, '#ffe45c', 56);
        s.parts.burst(x, y, { n: 20, emoji: ['💨', '🐾'], size: 34 });
        sfx.coin();
        Object.assign(cat, { x: cat.home[0], y: cat.home[1], dir: [0, 0], at: 0, nap: 3 });
        continue;
      }
      lives--;
      sfx.bad();
      s.shake(18);
      s.parts.burst(mx, my, { n: 26, emoji: ['💫', '⭐'], size: 34 });
      if (!lives) { hud(); return ctx.finish({ title: 'The cats got you!', emoji: '🐭', score, text: `You reached level ${level}` }); }
      return place();
    }
  }
  function draw(g) {
    for (const [x, y] of bones) drawEmoji(g, '🦴', x * C + C / 2, y * C + C / 2, 38 + Math.sin(clock * 5) * 4);
    if (treat) drawEmoji(g, '🧀', treat.x * C + C / 2, treat.y * C + C / 2, 42);
    const [mx, my] = pos(me), hop = me.at ? Math.abs(Math.sin(clock * 14)) * 5 : 0;
    for (const cat of cats) {
      const [x, y] = pos(cat);
      g.globalAlpha = cat.nap > 0 && wait <= 0 ? 0.5 : 1;
      drawEmoji(g, dog && (dog > 1.5 || clock * 6 % 1 < 0.5) ? '😿' : cat.face, x, y + (dog ? Math.sin(clock * 40) * 2 : 0), 48);
    }
    g.globalAlpha = 1;
    if (!ctx.over) drawEmoji(g, dog ? '🐶' : '🐭', mx, my - hop, 50);
    if (dog) { g.fillStyle = '#ffe45c'; g.fillRect(mx - 28, my - 46, 56 * dog / 8, 7); }
  }
  setup();
}
