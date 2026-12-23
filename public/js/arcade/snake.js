import { stage, sfx, pick, drawEmoji, drawDisc, swipes, DIRS } from './fx.js';

const C = 50, W = 32, H = 17, PACE = { easy: 0.17, medium: 0.125, hard: 0.095, '2p': 0.14 };
const COLORS = [['#7ee04f', '#58b832'], ['#ffb52e', '#e08c0a']], FOOD = ['🍎', '🍓', '🍒', '🍇', '🍌', '🍉'];

export function start(root, ctx) {
  const two = ctx.mode === '2p', wrap = ctx.mode === 'easy' || two;
  let clock = 0, tick = 0, things = [], rocks = [], slow = 0, moving = false;
  const born = (y, x, d) => ({ body: [0, 1, 2, 3].map((i) => ({ x: x - i * d, y })), dir: [d, 0], queue: [], grow: 0, score: 0, dead: false });
  const snakes = two ? [born(5, 8, 1), born(11, 23, -1)] : [born(8, 8, 1)];
  const turn = (name, x0) => {
    moving = true; // nothing happens until the first swipe
    const sn = snakes[two && x0 > 800 ? 1 : 0], d = DIRS[name], was = sn.queue.at(-1) || sn.dir;
    if (sn.queue.length < 3 && (d[0] !== -was[0] || d[1] !== -was[1]) && (d[0] !== was[0] || d[1] !== was[1])) sn.queue.push(d); // a few turns ahead, so quick swipes count
  };
  const s = stage(root, ctx, { w: W * C, h: H * C, update, draw, back, ...swipes(turn) });
  const keys = (e) => { if (!e.key.startsWith('Arrow')) return; const k = e.key.slice(5).toLowerCase(); if (DIRS[k]) turn(k, 0); };
  addEventListener('keydown', keys);
  ctx.onStop(() => removeEventListener('keydown', keys));

  const taken = (x, y) => rocks.some((r) => r.x === x && r.y === y) || things.some((t) => t.x === x && t.y === y) || snakes.some((sn) => sn.body.some((b) => b.x === x && b.y === y));
  function spawn(kind, life = Infinity) {
    for (let i = 0; i < 300; i++) {
      const x = Math.floor(Math.random() * W), y = Math.floor(Math.random() * H);
      if (!taken(x, y) && !(kind === '🪨' && snakes.some((sn) => Math.abs(sn.body[0].y - y) < 2))) return void (kind === '🪨' ? rocks : things).push({ kind, x, y, life });
    }
  }
  if (ctx.mode === 'hard') for (let i = 0; i < 12; i++) spawn('🪨');
  for (let i = 0; i < (two ? 3 : 2); i++) spawn(pick(FOOD));
  const hud = () => ctx.hud(two ? snakes.map((sn, p) => `<span class="pl s${p} on">${ctx.tag(p, p ? 'Right' : 'Left')} <b>${sn.score}</b></span>`).join('') : `Score <b>${snakes[0].score}</b> Length <b>${snakes[0].body.length}</b>`);

  function step() {
    for (const sn of snakes) {
      sn.dir = sn.queue.shift() || sn.dir;
      const x = sn.body[0].x + sn.dir[0], y = sn.body[0].y + sn.dir[1];
      sn.head = wrap ? { x: (x + W) % W, y: (y + H) % H } : { x, y };
    }
    for (const sn of snakes) {
      const { x, y } = sn.head;
      sn.dead = x < 0 || y < 0 || x >= W || y >= H || rocks.some((r) => r.x === x && r.y === y)
        || snakes.some((o) => o.body.some((b, i) => (i < o.body.length - 1 || o.grow) && b.x === x && b.y === y) || (o !== sn && o.head.x === x && o.head.y === y));
    }
    if (snakes.some((sn) => sn.dead)) return crash();
    for (const sn of snakes) {
      sn.tail = sn.body.at(-1);
      sn.body.unshift(sn.head);
      const i = things.findIndex((t) => t.x === sn.head.x && t.y === sn.head.y);
      if (i >= 0) eat(sn, things.splice(i, 1)[0]);
      if (sn.grow) { sn.grow--; sn.tail = sn.body.at(-1); } else sn.body.pop();
    }
  }
  function eat(sn, { kind, x, y }) {
    const px = x * C + C / 2, py = y * C + C / 2;
    if (FOOD.includes(kind)) {
      sn.score += 10;
      sn.grow += 2;
      sfx.pop(3 + sn.score / 10 % 10);
      s.parts.burst(px, py, { n: 12, emoji: [kind], size: 24, speed: 350, life: 0.6 });
      spawn(pick(FOOD));
      if (Math.random() < 0.22) spawn(pick(['🌟', '🌟', '❄️', '✂️']), 7);
      return;
    }
    sfx.power();
    s.parts.burst(px, py, { n: 24, emoji: [kind], size: 28, speed: 500, life: 0.8 });
    if (kind === '🌟') { sn.score += 50; s.text(px, py, '+50', '#ffe45c'); }
    if (kind === '❄️') { slow = 6; s.text(px, py, 'Slow!', '#9be7ff'); }
    if (kind === '✂️') { sn.body.length = Math.max(3, Math.ceil(sn.body.length / 2)); sn.score += 10; s.text(px, py, 'Snip!', '#fff'); }
  }
  function crash() {
    sfx.boom();
    s.shake(20);
    snakes.forEach((sn, p) => { if (sn.dead) sn.body.forEach((b) => s.parts.burst(b.x * C + 25, b.y * C + 25, { n: 5, colors: COLORS[p], size: 24, speed: 500 })); });
    const [a, b] = snakes;
    if (!two) return ctx.finish({ title: 'Bonk!', emoji: '🐍', score: a.score, text: `Your snake was ${a.body.length} long` });
    const text = `${a.score} to ${b.score}`;
    ctx.finish(a.dead && b.dead ? { title: 'Double bonk! A tie', emoji: '🤝', text } : { title: `${a.dead ? 'Right' : 'Left'} snake wins!`, emoji: '🐍', win: true, by: a.dead ? 1 : 0, text });
  }
  const pace = () => Math.max(0.07, PACE[ctx.mode] - Math.max(...snakes.map((sn) => sn.body.length)) * 0.0008) * (slow ? 1.6 : 1);
  function update(dt) {
    clock += dt;
    slow = Math.max(0, slow - dt);
    things.forEach((t) => { if (moving) t.life -= dt; });
    things = things.filter((t) => t.life > 0);
    if (moving && (tick += dt / pace()) >= 1) { tick %= 1; step(); }
    hud();
  }
  function back(g) {
    g.fillStyle = 'rgba(255,255,255,.05)';
    g.beginPath();
    for (let y = 0; y < H; y++) for (let x = y % 2; x < W; x += 2) g.rect(x * C, y * C, C, C);
    g.fill();
    if (!wrap) { g.strokeStyle = '#ff5d5d'; g.lineWidth = 8; g.strokeRect(4, 4, W * C - 8, H * C - 8); }
    for (const r of rocks) drawEmoji(g, '🪨', r.x * C + 25, r.y * C + 25, 46);
  }
  function draw(g) {
    for (const t of things) if (t.life > 2 || clock * 6 % 1 < 0.6) drawEmoji(g, t.kind, t.x * C + 25, t.y * C + 25, 42 + Math.sin(clock * 5 + t.x) * 3);
    snakes.forEach((sn, p) => {
      if (sn.dead) return;
      // The head and tail slide between squares; the rest of the body lies still.
      const glide = (a, b) => (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1 ? b : { x: a.x + (b.x - a.x) * tick, y: a.y + (b.y - a.y) * tick });
      const pts = sn.body.map((b) => ({ ...b }));
      if (sn.tail) { pts[0] = glide(sn.body[1], sn.body[0]); pts.push(glide(sn.tail, sn.body.at(-1))); }
      for (const [color, wide] of [[COLORS[p][1], 21], [COLORS[p][0], 15]]) { // discs joined by boxes: much cheaper than a thick rounded line
        g.fillStyle = color;
        pts.forEach((b, i) => {
          const a = pts[i - 1], x = b.x * C + 25, y = b.y * C + 25;
          drawDisc(g, color, x, y, wide);
          if (!a || Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1.5) return;
          const ax = a.x * C + 25, ay = a.y * C + 25;
          if (ay === y) g.fillRect(Math.min(ax, x), y - wide, Math.abs(ax - x), wide * 2); else g.fillRect(x - wide, Math.min(ay, y), wide * 2, Math.abs(ay - y));
        });
      }
      const x = pts[0].x * C + 25, y = pts[0].y * C + 25, [dx, dy] = sn.dir;
      drawDisc(g, COLORS[p][0], x, y, 27);
      for (const side of [-1, 1]) {
        const ex = x + dx * 8 - dy * side * 12, ey = y + dy * 8 + dx * side * 12;
        drawDisc(g, '#fff', ex, ey, 9);
        drawDisc(g, '#16203a', ex + dx * 3, ey + dy * 3, 4.5);
      }
    });
    if (!moving) { g.fillStyle = '#ffe45c'; g.font = '80px "Lilita One", Outfit, sans-serif'; g.textAlign = 'center'; g.fillText(two ? 'Swipe on your own half to go!' : 'Swipe to go!', 800, 260); }
    if (slow) { g.fillStyle = 'rgba(155,231,255,.9)'; g.fillRect(600, 14, 400 * slow / 6, 10); }
  }
}
