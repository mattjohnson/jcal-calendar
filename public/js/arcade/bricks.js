import { stage, sfx, rand, pick, drawEmoji, drawDisc, roundRect, shape } from './fx.js';

// 14 columns. 1-6: a brick of that color; #: takes two hits; *: explodes; B: the boss's spot; .: empty.
const LEVELS = [
  ['...11111111...', '..2222222222..', '333*333333*333', '..4444444444..', '...55555555...'],
  ['1.1.1.1.1.1.1.', '.2.2.2.2.2.2.2', '#3#3#3#3#3#3#3', '.4.4*4.4*4.4.4', '5.5.5.5.5.5.5.'],
  ['######..######', '1111........11', '22....B.....22', '33..........33', '*4..........4*'],
  ['......66......', '....665566....', '..6655*#5566..', '6655#4**4#5566', '..6655*#5566..', '....665566....'],
  ['#1111#..#1111#', '#2**2#..#2**2#', '#3333#..#3333#', '......66......', '444444**444444'],
  ['#*#*#*..*#*#*#', '1............1', '2.....B......2', '3............3', '#4#4#4..4#4#4#'],
];
const COLORS = { 1: '#ff5d5d', 2: '#ffa62e', 3: '#ffe04a', 4: '#3ddc97', 5: '#3fb8ff', 6: '#b07cff', '#': '#a9b6cc', '*': '#ff3d7f' };
const GIFTS = { '🎱': 'multi', '↔️': 'wide', '🔥': 'fire', '❤️': 'life', '🐌': 'slow' };
const SPEED = { easy: 470, medium: 620, hard: 780 };
const BW = 104, BH = 38, LEFT = (1600 - 14 * BW) / 2, TOP = 70, PY = 790;

export function start(root, ctx) {
  let level = 0, lives = ctx.mode === 'easy' ? 5 : 3, score = 0, streak = 0;
  let bricks, boss, balls, drops = [], px = 800, aim = 800, wide = 0, fire = 0, slow = 0, small = 0, intro = 0, waiting = true, clock = 0;
  const layer = document.createElement('canvas'), lg = layer.getContext('2d'); // the bricks, redrawn only when one changes
  layer.width = 1600;
  layer.height = 420;
  const s = stage(root, ctx, { update, draw, down: (x) => { aim = x; launch(); }, move: (x) => { aim = x; } });
  const half = () => (ctx.mode === 'easy' ? 125 : 95) * (wide ? 1.5 : 1) * (small ? 0.6 : 1);
  const speed = () => SPEED[ctx.mode] * (1 + level * 0.05) * (slow ? 0.65 : 1);
  const hud = () => ctx.hud(`Level <b>${level + 1}</b> Score <b>${score.toLocaleString()}</b> <span class="lives">${'❤️'.repeat(Math.min(lives, 8))}</span>`);

  function setup() {
    bricks = [];
    boss = null;
    LEVELS[level % LEVELS.length].forEach((row, r) => [...row].forEach((c, i) => {
      const x = LEFT + i * BW, y = TOP + r * (BH + 6);
      if (c === 'B') boss = { x: 800, y: 200, r: 82, hp: 12 + level * 3, max: 12 + level * 3, hurt: 0, next: 3 };
      else if (c !== '.') bricks.push({ x, y, c, hp: c === '#' ? 2 : 1 });
    }));
    drops = [];
    wide = fire = slow = small = 0;
    intro = 0.7;
    paintLayer();
    serve();
    s.text(800, 520, boss ? 'Boss level!' : `Level ${level + 1}`, '#ffe45c', 100);
  }
  function serve() { balls = [{ x: px, y: PY - 20, vx: 0, vy: 0 }]; waiting = true; streak = 0; }
  function launch() {
    if (!waiting) return;
    waiting = false;
    const a = rand(-0.5, 0.5);
    balls[0].vx = Math.sin(a);
    balls[0].vy = -Math.cos(a);
    sfx.pop(6);
  }
  function paintLayer() {
    lg.clearRect(0, 0, 1600, 420);
    for (const b of bricks) {
      lg.fillStyle = 'rgba(0,0,0,.3)';
      roundRect(lg, b.x + 3, b.y + 6, BW - 6, BH, 9);
      lg.fillStyle = COLORS[b.c];
      roundRect(lg, b.x + 3, b.y, BW - 6, BH, 9);
      lg.fillStyle = 'rgba(255,255,255,.35)';
      roundRect(lg, b.x + 10, b.y + 5, BW - 20, 7, 4);
      if (b.c === '*') drawEmoji(lg, '💥', b.x + BW / 2, b.y + BH / 2, 28);
      if (b.c === '#' && b.hp === 1) {
        lg.strokeStyle = '#46526b';
        lg.lineWidth = 3;
        lg.beginPath();
        lg.moveTo(b.x + 30, b.y + 2);
        lg.lineTo(b.x + 45, b.y + 18);
        lg.lineTo(b.x + 38, b.y + 24);
        lg.lineTo(b.x + 60, b.y + BH - 2);
        lg.stroke();
      }
    }
  }
  function add(n, x, y) { score += n; if (x) s.text(x, y, `+${n}`, '#fff', 30); }
  function smash(b, chained) {
    if (b.dead) return;
    b.hp -= chained || fire ? 9 : 1;
    if (b.hp > 0) { sfx.hit(); return paintLayer(); }
    b.dead = true;
    bricks = bricks.filter((o) => o !== b);
    streak++;
    add(10 * Math.min(10, 1 + Math.floor(streak / 4)), streak % 4 ? 0 : b.x + BW / 2, b.y);
    sfx.pop(Math.min(14, 3 + streak % 12));
    s.parts.burst(b.x + BW / 2, b.y + BH / 2, { n: 9, colors: [COLORS[b.c], '#fff'], size: 18, speed: 380, life: 0.7 });
    if (Math.random() < 0.16) drops.push({ kind: pick(Object.keys(GIFTS)), x: b.x + BW / 2, y: b.y });
    if (b.c === '*') {
      sfx.boom();
      s.shake(16);
      s.parts.burst(b.x + BW / 2, b.y + BH / 2, { n: 16, emoji: ['🔥', '💥'], size: 40, speed: 600, life: 0.6 });
      for (const o of [...bricks]) if (Math.abs(o.x - b.x) <= BW + 1 && Math.abs(o.y - b.y) <= BH + 8) smash(o, true);
    }
    paintLayer();
  }
  function hitBoss() {
    boss.hp -= fire ? 2 : 1;
    boss.hurt = 0.18;
    streak++;
    sfx.hit();
    s.shake(5);
    if (boss.hp > 0) return;
    s.parts.burst(boss.x, boss.y, { n: 90, emoji: ['💥', '⭐', '👾'], size: 56, speed: 1300, life: 1.6 });
    s.shake(34);
    sfx.boom();
    add(1000, boss.x, boss.y);
    boss = null;
    for (const b of [...bricks]) smash(b, true); // the boss takes the whole wall with it
  }
  function gift(kind) {
    sfx.power();
    const what = GIFTS[kind] || 'slime';
    if (what === 'multi') balls = balls.flatMap((b) => [-0.4, 0, 0.4].map((a) => ({ ...b, vx: b.vx * Math.cos(a) - b.vy * Math.sin(a), vy: b.vx * Math.sin(a) + b.vy * Math.cos(a) }))).slice(0, 15);
    if (what === 'wide') wide = 14;
    if (what === 'fire') fire = 7;
    if (what === 'slow') slow = 9;
    if (what === 'life') lives++;
    if (what === 'slime') { small = 6; sfx.bad(); }
    s.text(px, PY - 70, { multi: 'Multiball!', wide: 'Wide!', fire: 'Fireball!', slow: 'Slow…', life: 'Extra life!', slime: 'Eww, slime!' }[what], '#ffe45c', 50);
  }
  // Which way a ball turns when it touches a box, or null.
  function bounce(b, x, y, w, h, r) {
    const dx = b.x - Math.max(x, Math.min(b.x, x + w)), dy = b.y - Math.max(y, Math.min(b.y, y + h));
    if (dx * dx + dy * dy > r * r) return null;
    const overX = Math.min(b.x + r - x, x + w - b.x + r), overY = Math.min(b.y + r - y, y + h - b.y + r);
    return overX < overY ? 'x' : 'y';
  }
  const R = 13;
  function fly(b, d) { // one short step, so a fast ball can't pass through a brick
    b.x += b.vx * d;
    b.y += b.vy * d;
    if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx); sfx.hit(); }
    if (b.x > s.w - R) { b.x = s.w - R; b.vx = -Math.abs(b.vx); sfx.hit(); }
    if (b.y < R) { b.y = R; b.vy = Math.abs(b.vy); sfx.hit(); }
    if (b.vy > 0 && b.y > PY - R && b.y < PY + 20 && Math.abs(b.x - px) < half() + R) {
      const a = Math.max(-1, Math.min(1, (b.x - px) / half())) * 1.1; // where it lands on the paddle steers it
      b.vx = Math.sin(a);
      b.vy = -Math.cos(a);
      b.y = PY - R;
      streak = 0;
      sfx.pop(3);
    }
    if (boss) {
      const dx = b.x - boss.x, dy = b.y - boss.y, far = Math.hypot(dx, dy);
      if (far < boss.r + R) {
        const nx = dx / far, ny = dy / far, dot = b.vx * nx + b.vy * ny;
        b.x = boss.x + nx * (boss.r + R + 1);
        b.y = boss.y + ny * (boss.r + R + 1);
        if (dot < 0) { b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; hitBoss(); }
      }
    }
    if (b.y < TOP + 6 * (BH + 6) + R) for (const o of bricks) {
      const side = bounce(b, o.x + 3, o.y, BW - 6, BH, R);
      if (!side) continue;
      if (!fire) {
        if (side === 'x') b.vx = Math.abs(b.vx) * (b.x < o.x + BW / 2 ? -1 : 1); else b.vy = Math.abs(b.vy) * (b.y < o.y + BH / 2 ? -1 : 1);
      }
      smash(o);
      break;
    }
    if (Math.abs(b.vy) < 0.22) { b.vy = 0.22 * (b.vy < 0 ? -1 : 1); b.vx = Math.sign(b.vx) * Math.sqrt(1 - b.vy ** 2); } // never stuck going sideways
  }
  function update(dt) {
    clock += dt;
    intro = Math.max(0, intro - dt);
    [wide, fire, slow, small] = [wide, fire, slow, small].map((t) => Math.max(0, t - dt));
    px += (Math.max(half(), Math.min(s.w - half(), aim)) - px) * Math.min(1, dt * 22);
    if (waiting) { balls[0].x = px; balls[0].y = PY - R; } else {
      const steps = Math.ceil(speed() * dt / 9);
      for (let n = 0; n < steps; n++) for (const b of balls) fly(b, speed() * dt / steps);
      balls = balls.filter((b) => b.y < s.h + 30);
    }
    if (boss) {
      boss.x = 800 + Math.sin(clock * 0.9) * 420;
      boss.hurt = Math.max(0, boss.hurt - dt);
      if (!waiting && (boss.next -= dt) < 0) { boss.next = rand(2.5, 4.5); drops.push({ kind: '🤢', x: boss.x, y: boss.y + 60 }); }
    }
    for (const d of drops) {
      d.y += 230 * dt;
      if (d.y > PY - 24 && d.y < PY + 34 && Math.abs(d.x - px) < half() + 26) { d.y = 9999; gift(d.kind); }
    }
    drops = drops.filter((d) => d.y < s.h + 40);
    if (!balls.length) {
      lives--;
      sfx.bad();
      s.shake(14);
      if (!lives) { ctx.finish({ title: 'Good game!', emoji: '🧱', score, text: `You reached level ${level + 1}` }); } else serve();
    }
    if (!bricks.length && !boss) {
      add(500);
      level++;
      sfx.win();
      s.parts.burst(800, 400, { n: 80, speed: 1300, size: 22, life: 1.6 });
      setup();
    }
    hud();
  }
  function draw(g) {
    const drop = intro ? -430 * (intro / 0.7) ** 2 : 0;
    g.drawImage(layer, 0, drop);
    if (boss) {
      const y = boss.y + drop + Math.sin(clock * 3) * 8;
      drawEmoji(g, '👾', boss.x, y, boss.r * (boss.hurt ? 2.3 : 2), Math.sin(clock * 2) * 0.12);
      g.fillStyle = 'rgba(0,0,0,.45)';
      roundRect(g, boss.x - 80, y - boss.r - 26, 160, 14, 7);
      g.fillStyle = '#ff5d5d';
      roundRect(g, boss.x - 80, y - boss.r - 26, 160 * boss.hp / boss.max, 14, 7);
    }
    for (const d of drops) {
      drawDisc(g, 'rgba(255,255,255,.18)', d.x, d.y, 31);
      drawEmoji(g, d.kind, d.x, d.y, 40);
    }
    const w = half();
    const color = small ? '#7ec850' : wide ? '#3ddc97' : '#fff3d6';
    g.drawImage(shape(`paddle ${w} ${color}`, w * 2, 26, (p) => { p.fillStyle = color; roundRect(p, 0, 0, w * 2, 26, 13); p.fillStyle = '#ff5d5d'; roundRect(p, 0, 0, 28, 26, 13); roundRect(p, w * 2 - 28, 0, 28, 26, 13); }), px - w, PY, w * 2, 26);
    for (const b of balls) {
      if (fire) for (let i = 3; i > 0; i--) drawDisc(g, 'rgba(255,140,40,.35)', b.x - b.vx * i * 15, b.y - b.vy * i * 15, R + 5 - i * 3);
      drawDisc(g, fire ? '#ff8c28' : '#fff', b.x, b.y, R);
    }
    if (waiting) { g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '34px Outfit, sans-serif'; g.textAlign = 'center'; g.fillText('Slide to move, tap to launch', 800, 640); }
  }
  setup();
}
