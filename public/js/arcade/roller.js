import { stage, sfx, rand, drawDisc, roundRect, shape } from './fx.js';

const HELP = { easy: 1.5, medium: 1.12, hard: 0.85 }; // how far each hole reaches for the ball
const HOLES = [[100, 600, 92, 34], [100, 1000, 92, 34], [50, 800, 118, 40], [40, 800, 208, 46], [30, 800, 304, 56], [20, 800, 408, 66]]; // points, x, y, size
const SEATS = ['#ff5d5d', '#3fb8ff', '#3ddc97', '#b07cff'], LIP = 560, REST = 780;

export function start(root, ctx) {
  const seats = parseInt(ctx.mode, 10) || 1, balls = seats > 1 ? 6 : 9, help = HELP[ctx.mode] ?? 1.12;
  const score = Array(seats).fill(0), left = Array(seats).fill(balls);
  let turn = 0, ball = null, x = 800, path = [], lit = null, glow = 0, wait = 0, streak = 0;
  const s = stage(root, ctx, { update, draw, back, down: hold, move: drag, up: flick });
  const ready = () => !ball && wait <= 0;

  function hold(px, py) { if (ready()) { x = Math.max(620, Math.min(980, px)); path = [{ x: px, y: py, t: performance.now() }]; } }
  function drag(px, py) { if (path.length) path.push({ x: px, y: py, t: performance.now() }); }
  function flick(px, py) {
    if (!path.length || !ready()) return;
    const now = performance.now(), from = path.find((p) => now - p.t < 130) || path.at(-1), dt = Math.max(0.016, (now - from.t) / 1000);
    path = [];
    const up = (from.y - py) / dt, side = (px - from.x) / dt;
    if (up < 350) return s.text(800, 660, 'Flick it up the ramp!', '#fff', 46);
    const power = Math.min(1, (up - 350) / 3000), slope = Math.max(-0.7, Math.min(0.7, side / up));
    // Where it comes down: the faster the flick, the farther up the board.
    let tx = x + slope * 480, ty = 455 - power ** 0.8 * 400, prize = 10;
    tx = Math.max(530, Math.min(1070, tx));
    const hole = HOLES.map((h) => ({ h, d: Math.hypot(h[1] - tx, h[2] - ty) / h[3] })).sort((a, b) => a.d - b.d)[0];
    if (hole.d < help) [prize, tx, ty] = hole.h;
    ball = { x0: x, x, y: REST, tx, ty, prize, t: 0, r: 34 };
    sfx.flip();
  }
  function scored() {
    const { prize, tx, ty } = ball;
    streak = prize >= 40 ? streak + 1 : 0;
    score[turn] += prize;
    left[turn]--;
    lit = prize > 10 ? HOLES.findIndex((h) => h[0] === prize && h[1] === tx) : null;
    glow = 0.9;
    s.text(tx, Math.max(90, ty - 60), `+${prize}`, prize >= 50 ? '#ffe45c' : '#fff', 50 + prize / 2);
    if (prize >= 50) { sfx.power(); s.parts.burst(tx, ty, { n: 40, speed: 900, size: 20 }); s.shake(8); } else if (prize > 10) sfx.coin(); else sfx.place();
    if (streak === 3) s.text(800, 520, 'On a roll!', '#ffe45c', 80);
    ball = null;
    wait = 0.7;
  }
  function next() {
    if (seats > 1) turn = (turn + 1) % seats;
    x = 800;
    if (left.some(Boolean)) return;
    const best = Math.max(...score), top = score.flatMap((n, p) => (n === best ? [p] : []));
    if (seats === 1) ctx.finish({ title: 'Nice rolling!', emoji: '🎳', score: score[0] });
    else ctx.finish(top.length > 1 ? { title: 'It’s a tie!', emoji: '🤝', text: `${best} points each` } : { title: `${ctx.name(top[0], `Player ${top[0] + 1}`)} wins!`, emoji: '🎳', win: true, by: top[0], text: `${best} points` });
  }
  function update(dt) {
    glow = Math.max(0, glow - dt);
    if (wait > 0 && (wait -= dt) <= 0) next();
    if (ball) {
      ball.t += dt;
      const b = ball, roll = Math.min(1, b.t / 0.45), fly = Math.max(0, Math.min(1, (b.t - 0.45) / 0.5));
      const lipX = b.x0 + (b.tx - b.x0) * 0.4;
      b.x = fly ? lipX + (b.tx - lipX) * fly : b.x0 + (lipX - b.x0) * roll;
      b.y = fly ? LIP + (b.ty - LIP) * fly - Math.sin(fly * Math.PI) * 90 : REST + (LIP - REST) * roll;
      b.r = 34 - roll * 6 - fly * 6;
      if (b.t - dt < 0.45 && b.t >= 0.45) sfx.pop(6);
      if (b.t > 0.95) b.r = 22 * Math.max(0, 1 - (b.t - 0.95) / 0.2);
      if (b.t > 1.15) scored();
    }
    ctx.hud(seats === 1 ? `Score <b>${score[0]}</b> Balls <b>${left[0]}</b>` : score.map((n, p) => `<span class="pl p${p} ${p === turn ? 'on' : ''}">${ctx.tag(p, `P${p + 1}`)} <b>${n}</b> · ${left[p]}</span>`).join(''));
  }
  function back(g) {
    g.fillStyle = '#2a1740'; g.fillRect(0, 0, 1600, 860);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#c9354b' : '#f4e3c3'; g.fillRect(i * 100, 0, 100, 860); }
    g.fillStyle = '#1d1030e0'; g.fillRect(0, 0, 1600, 860);
    g.fillStyle = '#6b3f22'; roundRect(g, 470, 14, 660, 540, 40);
    g.fillStyle = '#1f7a78'; roundRect(g, 490, 34, 620, 500, 30);
    g.fillStyle = '#e0ac68'; g.beginPath(); g.moveTo(520, 540); g.lineTo(1080, 540); g.lineTo(1150, 860); g.lineTo(450, 860); g.fill(); // the ramp
    g.strokeStyle = '#c48c4b'; g.lineWidth = 3;
    for (let i = 1; i < 7; i++) { g.beginPath(); g.moveTo(520 + i * 80, 560); g.lineTo(450 + i * 100, 860); g.stroke(); }
    g.fillStyle = '#8a5430'; roundRect(g, 505, 532, 590, 26, 13);
    g.strokeStyle = '#f4e3c3'; g.lineWidth = 12;
    g.beginPath(); g.ellipse(800, 270, 215, 222, 0, 0, 7); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [points, hx, hy, r] of HOLES) {
      g.strokeStyle = points === 100 ? '#ffce3a' : '#f4e3c3'; g.lineWidth = 11;
      g.fillStyle = '#0c1524';
      g.beginPath(); g.arc(hx, hy, r, 0, 7); g.fill(); g.stroke();
      g.fillStyle = points === 100 ? '#ffce3a' : '#fff';
      g.font = `${r * 0.8}px "Lilita One", Outfit, sans-serif`;
      g.fillText(points, hx, hy + 2);
    }
    g.fillStyle = '#f4e3c3'; g.font = '30px "Lilita One", Outfit, sans-serif'; g.fillText('10', 535, 500); g.fillText('10', 1065, 500);
  }
  const wood = (color) => shape(`roller ${color}`, 80, 80, (g) => { g.fillStyle = '#5f3216'; g.beginPath(); g.arc(40, 40, 40, 0, 7); g.fill(); g.fillStyle = '#a9622f'; g.beginPath(); g.arc(38, 36, 35, 0, 7); g.fill(); g.strokeStyle = color; g.lineWidth = 8; g.beginPath(); g.arc(40, 40, 24, 0, 7); g.stroke(); g.fillStyle = '#fff7'; g.beginPath(); g.arc(27, 24, 8, 0, 7); g.fill(); });
  const put = (g, bx, by, r, p) => g.drawImage(wood(seats > 1 ? SEATS[p] : '#ffce3a'), bx - r, by - r, r * 2, r * 2);
  function draw(g) {
    if (glow && lit !== null) { const [, hx, hy, r] = HOLES[lit]; drawDisc(g, `rgba(255,228,92,.45)`, hx, hy, r + 12); }
    for (let i = 0; i < left[turn] - 1; i++) put(g, 90 + (i % 4) * 84, 760 - Math.floor(i / 4) * 84, 34, turn); // the balls still to come
    if (ball) put(g, ball.x, ball.y, Math.max(0.1, ball.r), turn); else if (left[turn] && wait <= 0) put(g, x, REST, 40, turn);
  }
  s.text(800, 660, 'Flick the ball up!', '#ffe45c', 64 + rand(0, 1));
}
