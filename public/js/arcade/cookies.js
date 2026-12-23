import { stage, sfx, rand, pick, drawEmoji, drawDisc, roundRect, shape } from './fx.js';

const LEVELS = { easy: { copters: 0, tall: 4 }, medium: { copters: 6, tall: 5 }, hard: { copters: 3.6, tall: 6 }, '2p': { copters: 6, tall: 5 } }; // copters: seconds between them
const W = 72, H = 88, GROUND = 810, SECONDS = 75, GIANTS = ['🐹', '🐼'], ICING = ['#c9824a', '#b86f3c', '#d69558'];

export function start(root, ctx) {
  const L = LEVELS[ctx.mode], two = ctx.mode === '2p', score = [0, 0];
  let time = SECONDS, blocks = [], copters = [], beans = [], next = L.copters, clock = 0;
  const giants = (two ? [0, 1] : [0]).map((p) => ({ p, x: two ? 100 + p * 1400 : 800, y: GROUND - 70, goal: null, dizzy: 0, chomp: 0, full: 0 }));
  const s = stage(root, ctx, { update, draw, back, down: point, move: point });
  const mine = (p, x) => !two || (x > 800 ? 1 : 0) === p;

  function bake(p) { // a new street of gingerbread
    for (let i = 0; i < 6; i++) {
      const x = 145 + i * 262;
      if (!mine(p, x)) continue;
      const floors = Math.floor(rand(L.tall - 2, L.tall + 2)), b = { p, x, floors, color: pick(ICING), rise: 0, cells: [] };
      for (let r = 0; r < floors; r++) for (let c = 0; c < 3; c++) b.cells.push({ x: x + (c - 1) * W, y: GROUND - (r + 0.5) * H, candy: Math.random() < 0.14 ? pick(['🍬', '🍭', '🍫']) : null, left: true });
      blocks.push(b);
    }
  }
  function point(x, y) {
    const g = giants[two && x > 800 ? 1 : 0];
    if (g.dizzy) return;
    const copter = copters.find((c) => Math.hypot(c.x - x, c.y - y) < 95);
    if (copter) { g.goal = { copter }; return; }
    let best = null, near = 120;
    for (const b of blocks) if (b.p === (two ? g.p : 0) && b.rise >= 1) for (const cell of b.cells) { const d = Math.hypot(cell.x - x, cell.y - y); if (cell.left && d < near) { near = d; best = { b, cell }; } }
    if (best) g.goal = best;
  }
  function add(p, n, x, y, size = 34) { score[p] = Math.max(0, score[p] + n); s.text(x, y, `${n > 0 ? '+' : '−'}${Math.abs(n)}`, n < 0 ? '#ffb3a6' : n > 40 ? '#ffe45c' : '#fff', size); }
  function bite(g, { b, cell }) {
    if (!cell.left) return;
    cell.left = false;
    g.chomp = 0.18;
    add(g.p, cell.candy ? 50 : 10, cell.x, cell.y - 30);
    if (cell.candy) sfx.coin(); else sfx.place();
    s.parts.burst(cell.x, cell.y, { n: 8, colors: [b.color, '#fff', '#ffd98a'], size: 18, speed: 380, life: 0.7 });
    if (b.cells.filter((c) => c.left).length > b.cells.length * 0.4) return;
    b.gone = true; // too many holes to stand
    add(g.p, 100, b.x, GROUND - b.floors * H / 2, 70);
    sfx.boom();
    s.shake(22);
    for (const c of b.cells) if (c.left) s.parts.burst(c.x, c.y, { n: 7, emoji: ['🍪', '🍬', '💨'], size: 40, speed: 420 });
  }
  function moveGiant(g, dt) {
    g.chomp = Math.max(0, g.chomp - dt);
    if (g.dizzy) { g.dizzy = Math.max(0, g.dizzy - dt); g.goal = null; }
    if (g.goal?.b?.gone || g.goal?.copter?.gone) g.goal = null;
    const to = g.goal ? g.goal.cell || g.goal.copter : { x: g.x, y: GROUND - 70 };
    const dx = to.x - g.x, dy = to.y - g.y, far = Math.hypot(dx, dy), step = 950 * dt;
    if (far > step) { g.x += dx / far * step; g.y += dy / far * step; return; }
    g.x = to.x;
    g.y = to.y;
    if (!g.goal) return;
    if (g.goal.cell) { bite(g, g.goal); if (!g.goal.b.gone) return; } else {
      g.goal.copter.gone = true;
      add(g.p, 75, g.x, g.y - 50, 54);
      sfx.boom();
      s.parts.burst(g.x, g.y, { n: 18, emoji: ['💥', '🔩'], size: 38 });
    }
    g.goal = null;
  }
  function update(dt) {
    clock += dt;
    const was = Math.ceil(time);
    time -= dt;
    if (time < 5 && Math.ceil(time) !== was) sfx.tap();
    for (const b of blocks) b.rise = Math.min(1, b.rise + dt * 1.8);
    for (const g of giants) moveGiant(g, dt);
    blocks = blocks.filter((b) => !b.gone);
    for (const g of giants) if (!blocks.some((b) => b.p === g.p)) { bake(g.p); sfx.win(); add(g.p, 200, two ? 400 + g.p * 800 : 800, 260, 80); }
    if (L.copters && (next -= dt) <= 0) { const d = pick([-1, 1]); copters.push({ x: 800 - d * 900, y: rand(90, 330), v: d * rand(120, 190), shoot: rand(1, 2) }); next = L.copters * rand(0.7, 1.3); }
    for (const c of copters) {
      c.x += c.v * dt;
      if ((c.shoot -= dt) <= 0) {
        const g = giants.reduce((a, b) => (Math.abs(a.x - c.x) < Math.abs(b.x - c.x) ? a : b)), far = Math.hypot(g.x - c.x, g.y - c.y) || 1;
        beans.push({ x: c.x, y: c.y, vx: (g.x - c.x) / far * 330, vy: (g.y - c.y) / far * 330, color: pick(['#ff5d8f', '#7ee04f', '#ffd23d']) });
        c.shoot = 2.2;
      }
      if (Math.abs(c.x - 800) > 950) c.gone = true;
    }
    for (const b of beans) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const g = giants.find((o) => !o.dizzy && Math.hypot(o.x - b.x, o.y - b.y) < 62);
      if (g) { b.gone = true; g.dizzy = 1.1; add(g.p, -20, g.x, g.y - 80, 44); sfx.bad(); }
      if (b.y > 900 || b.y < -50 || b.x < -50 || b.x > 1650) b.gone = true;
    }
    copters = copters.filter((c) => !c.gone);
    beans = beans.filter((b) => !b.gone);
    const clockText = `Time <b class="${time < 10 ? 'hurry' : ''}">${Math.ceil(Math.max(0, time))}</b>`;
    ctx.hud(two ? `<span class="pl p0 on">${ctx.tag(0, 'Left')} <b>${score[0]}</b></span><span class="pl p1 on">${ctx.tag(1, 'Right')} <b>${score[1]}</b></span> ${clockText}` : `Score <b>${score[0].toLocaleString()}</b> ${clockText}`);
    if (time > 0) return;
    const [a, b] = score, text = `${Math.max(a, b)} to ${Math.min(a, b)}`;
    ctx.finish(!two ? { title: 'So full!', emoji: '🍪', score: a } : a === b ? { title: 'It’s a tie!', emoji: '🤝', text } : { title: `${a > b ? 'Left' : 'Right'} side wins!`, emoji: '🍪', win: true, by: a > b ? 0 : 1, text });
  }
  function back(g) {
    const sky = g.createLinearGradient(0, 0, 0, 860);
    sky.addColorStop(0, '#f7b7d2');
    sky.addColorStop(1, '#ffe9cf');
    g.fillStyle = sky; g.fillRect(0, 0, 1600, 860);
    g.fillStyle = '#ffffff70'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(i * 210, 810, 130 + (i * 57) % 70, 0, 7); g.fill(); }
    g.fillStyle = '#8a5230'; g.fillRect(0, GROUND, 1600, 60);
    g.fillStyle = '#fff'; g.fillRect(0, GROUND, 1600, 12);
    if (two) { g.fillStyle = '#ffffff90'; g.fillRect(796, 0, 8, 860); }
  }
  const wall = (color) => shape(`cookie ${color}`, W, H, (g) => { g.fillStyle = color; g.fillRect(0, 0, W, H); g.fillStyle = '#ffffffb0'; g.fillRect(0, 0, W, 6); g.fillStyle = '#fff3b8'; roundRect(g, 18, 24, 36, 42, 8); g.fillStyle = '#ffffffd0'; g.fillRect(34, 24, 4, 42); });
  function draw(g) {
    for (const b of blocks) {
      const sink = (1 - b.rise) * b.floors * H;
      if (sink) { g.save(); g.beginPath(); g.rect(0, 0, 1600, GROUND); g.clip(); }
      for (const c of b.cells) if (c.left) { g.drawImage(wall(b.color), c.x - W / 2, c.y - H / 2 + sink, W, H); if (c.candy) drawEmoji(g, c.candy, c.x, c.y + sink, 46); }
      if (sink) g.restore();
    }
    for (const c of copters) drawEmoji(g, '🚁', c.x, c.y + Math.sin(clock * 6) * 6, 96);
    for (const b of beans) drawDisc(g, b.color, b.x, b.y, 13);
    for (const o of giants) { drawEmoji(g, GIANTS[o.p], o.x, o.y, 140 * (o.chomp ? 1.14 : 1), o.dizzy ? Math.sin(clock * 20) * 0.3 : Math.sin(clock * 5) * 0.05); if (o.dizzy) drawEmoji(g, '💫', o.x, o.y - 84, 56); }
  }
  for (const g of giants) bake(g.p);
  s.text(800, 200, 'Tap to munch!', '#fff', 90);
}
