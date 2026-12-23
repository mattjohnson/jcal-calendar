import { stage, sfx, rand, pick, drawEmoji, drawFacing, roundRect, steering } from './fx.js';

const LEVELS = { easy: { lives: 5, roll: 190, every: 3.2 }, medium: { lives: 3, roll: 250, every: 2.4 }, hard: { lives: 3, roll: 320, every: 1.8 } };
const TOP = 5, LEFT = 60, RIGHT = 1540, RUN = 330, FALL = 1700, floor = (row) => 800 - row * 136;

export function start(root, ctx) {
  const L = LEVELS[ctx.mode], hero = {};
  let tree = 0, lives = L.lives, score = 0, holes, vines, fruit, nuts, bird, next, safe = 0, clock = 0, want = null;
  const s = stage(root, ctx, { update, draw, back, ...steering(ctx, { turn, tap: jump, stop: () => { hero.moving = false; want = null; } }) });
  const solid = (row, x) => x >= LEFT && x <= RIGHT && !(holes[row] && Math.abs(x - holes[row]) < 62);

  function grow() {
    holes = [0, rand(300, 1300), rand(300, 1300), rand(300, 1300), rand(300, 1300), 0];
    vines = [];
    for (let row = 0; row < TOP; row++) for (const [a, b] of [[110, 760], [840, 1490]]) {
      let x;
      do x = rand(a, b); while ([row, row + 1].some((r) => holes[r] && Math.abs(x - holes[r]) < 130));
      vines.push({ row, x });
    }
    fruit = [1, 2, 3, 4].map((row) => { let x; do x = rand(120, 1480); while (!solid(row, x)); return { row, x, kind: pick(['🍎', '🍐', '🍒']) }; });
    nuts = [];
    bird = { x: 800, dir: 1 };
    next = 1;
    want = null;
    Object.assign(hero, { x: 120, y: floor(0), vy: 0, dir: 1, moving: false, how: 'run', row: 0 });
    s.repaint();
    s.text(800, 420, `Tree ${tree + 1}`, '#ffe45c', 100);
  }
  function turn(dir) {
    if (dir === 'left' || dir === 'right') { hero.dir = dir === 'left' ? -1 : 1; hero.moving = true; want = null; return; }
    if (hero.how === 'climb') { hero.to = dir === 'up' ? Math.ceil((800 - hero.y) / 136) : Math.floor((800 - hero.y) / 136); return; } // up or down again, halfway
    want = dir; // kept until it reaches a vine, or you let go
    if (hero.how === 'run') climb(50);
  }
  function jump() {
    if (hero.how !== 'run') return;
    hero.how = 'air';
    hero.vy = -560;
    sfx.pop(6);
  }
  function climb(reach = 16) {
    const v = vines.find((o) => o.row === (want === 'up' ? hero.row : hero.row - 1) && Math.abs(o.x - hero.x) < reach);
    if (!v) return;
    Object.assign(hero, { how: 'climb', x: v.x, to: want === 'up' ? hero.row + 1 : hero.row - 1 });
    want = null;
  }
  function land(o, was) { // the branch it came down on, if any
    for (let row = 0; row <= TOP; row++) if (was <= floor(row) + 1 && o.y >= floor(row) && solid(row, o.x)) { o.y = floor(row); o.vy = 0; o.row = row; return true; }
    return false;
  }
  function moveHero(dt) {
    if (hero.how === 'climb') {
      const to = floor(hero.to), step = 230 * dt;
      if (Math.abs(to - hero.y) > step) { hero.y += Math.sign(to - hero.y) * step; return; }
      Object.assign(hero, { y: to, row: hero.to, how: 'run' });
      return;
    }
    if (hero.moving) hero.x = Math.max(LEFT + 10, Math.min(RIGHT - 10, hero.x + hero.dir * RUN * dt));
    if (hero.how === 'run') {
      if (want) climb();
      if (hero.how === 'run' && !solid(hero.row, hero.x)) { hero.how = 'air'; hero.vy = 0; hero.y += 3; }
      return;
    }
    const was = hero.y;
    hero.vy += FALL * dt;
    hero.y += hero.vy * dt;
    if (hero.vy > 0 && land(hero, was)) hero.how = 'run';
  }
  function moveNut(n, dt) {
    if (n.falling) {
      const was = n.y;
      n.vy += FALL * dt;
      n.y += n.vy * dt;
      if (land(n, was)) { n.falling = false; n.dir = pick([-1, 1]); n.x += n.dir; }
      return;
    }
    const was = n.x;
    n.x += n.dir * L.roll * (1 + tree * 0.08) * dt;
    const vine = vines.find((v) => v.row === n.row - 1 && (v.x - was) * (v.x - n.x) <= 0);
    if (n.row && (!solid(n.row, n.x) || vine && Math.random() < 0.3)) { n.x = Math.max(LEFT + 6, Math.min(RIGHT - 6, n.x)); n.falling = true; n.y += 3; n.vy = 0; }
  }
  function update(dt) {
    clock += dt;
    safe = Math.max(0, safe - dt);
    bird.x += bird.dir * 210 * dt;
    if (bird.x > 1450 || bird.x < 150) { bird.dir *= -1; bird.x = Math.max(150, Math.min(1450, bird.x)); }
    if ((next -= dt) <= 0) { nuts.push({ x: bird.x, y: floor(TOP) + 3, vy: 0, row: TOP, falling: true }); sfx.flip(); next = L.every * 0.94 ** tree * rand(0.7, 1.3); }
    moveHero(dt);
    for (const n of nuts) {
      moveNut(n, dt);
      const dx = Math.abs(n.x - hero.x), dy = hero.y - n.y;
      if (dx < 40 && Math.abs(dy) < 44 && !safe) {
        n.dead = true;
        lives--;
        safe = 2;
        sfx.bad();
        s.shake(14);
        s.parts.burst(n.x, n.y - 20, { n: 14, emoji: ['💥', '🍂'], size: 34 });
        if (!lives) ctx.finish({ title: 'Nutty stuff!', emoji: '🐿️', score, text: `You reached tree ${tree + 1}` });
      } else if (hero.how === 'air' && dx < 14 && dy < -44 && dy > -130 && !n.hopped) { n.hopped = true; score += 20; sfx.coin(); s.text(hero.x, hero.y - 90, '+20', '#fff', 38); }
      if (n.x < -40 || n.x > 1640 || n.y > 950) n.dead = true;
    }
    nuts = nuts.filter((n) => !n.dead);
    for (const f of fruit) if (!f.gone && Math.abs(f.x - hero.x) < 44 && Math.abs(floor(f.row) - hero.y) < 60) { f.gone = true; score += 25; sfx.pop(9); s.text(f.x, hero.y - 80, '+25', '#ffe45c', 38); }
    if (hero.row === TOP && hero.how === 'run' && Math.abs(hero.x - 800) < 50) {
      score += 250;
      sfx.win();
      s.parts.burst(800, 90, { n: 60, speed: 1000 });
      s.text(800, 330, 'Ding dong! +250', '#fff', 64);
      tree++;
      grow();
    }
    ctx.hud(`Tree <b>${tree + 1}</b> Score <b>${score.toLocaleString()}</b> <span class="lives">${'❤️'.repeat(lives)}</span>`);
  }
  function back(g) {
    g.fillStyle = '#bfe3c0'; g.fillRect(0, 0, 1600, 860);
    g.fillStyle = '#8fc79a'; for (let i = 0; i < 16; i++) { g.beginPath(); g.arc(i * 107, 80 + (i * 173) % 640, 130, 0, 7); g.fill(); }
    g.fillStyle = '#7d5232'; g.fillRect(690, 0, 220, 860);
    g.lineCap = 'round';
    for (const v of vines) { g.strokeStyle = '#2f7d3b'; g.lineWidth = 13; g.beginPath(); g.moveTo(v.x, floor(v.row)); g.lineTo(v.x, floor(v.row + 1)); g.stroke(); g.fillStyle = '#4fae52'; for (let i = 1; i < 6; i++) { g.beginPath(); g.ellipse(v.x + (i % 2 ? 14 : -14), floor(v.row) - i * 22, 14, 7, i % 2 ? -0.5 : 0.5, 0, 7); g.fill(); } }
    for (let row = 0; row <= TOP; row++) {
      const parts = holes[row] ? [[LEFT, holes[row] - 62], [holes[row] + 62, RIGHT]] : [[LEFT, RIGHT]];
      for (const [a, b] of parts) { g.fillStyle = '#5f3b22'; roundRect(g, a, floor(row), b - a, 24, 12); g.fillStyle = '#5aa845'; roundRect(g, a, floor(row) - 3, b - a, 10, 5); }
    }
  }
  function draw(g) {
    drawEmoji(g, '🔔', 800, floor(TOP) - 48, 84, Math.sin(clock * 4) * 0.2);
    for (const f of fruit) if (!f.gone) drawEmoji(g, f.kind, f.x, floor(f.row) - 28, 46);
    for (const n of nuts) drawEmoji(g, '🌰', n.x, n.y - 24, 50, n.x / 26);
    drawFacing(g, '🦜', bird.x, 42 + Math.sin(clock * 6) * 8, 76, bird.dir);
    if (safe && clock % 0.2 < 0.08) return;
    drawFacing(g, '🐿️', hero.x, hero.y - 38, 82, hero.dir, hero.how === 'climb' ? Math.sin(clock * 14) * 0.2 : 0);
  }
  grow();
}
