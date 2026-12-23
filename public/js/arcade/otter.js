import { stage, sfx, rand, drawEmoji, drawFacing, drawDisc, roundRect, shape } from './fx.js';
import { BEACHES, layout } from './otter-beaches.js';

const LEVELS = { easy: { lives: 5, critters: 0.7 }, medium: { lives: 3, critters: 1 }, hard: { lives: 3, critters: 1.45 } };
const T = 86, W = 27, H = 62; // a square; half the otter's width, and its height
const RUN = 450, PUSH = 2800, FALL = 2700, LEAP = 1060; // a full jump clears two squares up and four across
const SKIES = [['#54c5e8', '#fdeccb'], ['#4aa8e0', '#d8f3f0'], ['#ff9a76', '#ffe3a8'], ['#7a8fe0', '#ffd0c2'], ['#141b4d', '#5a4a92']];

export function start(root, ctx) {
  const L = LEVELS[ctx.mode], held = { left: false, right: false }, me = {};
  let beach = 0, lives = L.lives, score = 0, pearls = 0, map, wide, things, rafts, view = 0, clock = 0, time = 0, combo = 0, done = 0;
  const s = stage(root, ctx, { update, draw, back, down: press, up: release });
  const at = (c, r) => (c < 0 || c >= wide ? '#' : map[Math.max(0, Math.min(9, r))][c]);
  const wet = (x, y) => '~ouOj'.includes(at(Math.floor(x / T), Math.floor((y - 22) / T))); // the surface is a little below the sand

  /* ---------- buttons and keys: a thumb can slide from one arrow to the other ---------- */
  root.insertAdjacentHTML('beforeend', '<div class="fight f0"><button class="steer" aria-label="Run left or right"><span>◀</span><span>▶</span></button></div><div class="fight f1"><button class="hop" aria-label="Jump or swim up"><span>⬆</span>Jump</button></div>');
  const steer = root.querySelector('.steer'), hop = root.querySelector('.hop');
  const point = (e) => { const b = steer.getBoundingClientRect(), right = e.clientX > b.x + b.width / 2; held.left = !right; held.right = right; steer.dataset.on = right ? 'right' : 'left'; };
  steer.onpointerdown = (e) => { steer.setPointerCapture(e.pointerId); point(e); };
  steer.onpointermove = (e) => { if (steer.hasPointerCapture(e.pointerId)) point(e); };
  steer.onpointerup = steer.onpointercancel = () => { held.left = held.right = false; delete steer.dataset.on; };
  hop.onpointerdown = () => { hop.classList.add('down'); press(); };
  hop.onpointerup = hop.onpointercancel = hop.onpointerleave = () => { hop.classList.remove('down'); release(); };
  const KEYS = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right' }, JUMPS = [' ', 'ArrowUp', 'w'];
  const key = (e) => {
    if (KEYS[e.key]) held[KEYS[e.key]] = e.type === 'keydown'; else if (!JUMPS.includes(e.key)) return;
    else if (e.type === 'keyup') release(); else if (!e.repeat) press();
    e.preventDefault();
  };
  addEventListener('keydown', key);
  addEventListener('keyup', key);
  ctx.onStop(() => { removeEventListener('keydown', key); removeEventListener('keyup', key); });
  function press() { me.asked = 0.13; } // a jump asked for just before landing still counts
  function release() { if (me.vy < -380 && me.leapt) me.vy = -380; me.leapt = false; } // let go early for a small hop

  function build() {
    const plan = BEACHES[beach % BEACHES.length];
    map = layout(plan);
    wide = map[0].length;
    things = [];
    rafts = [];
    map.forEach((row, r) => [...row].forEach((ch, c) => {
      const x = (c + 0.5) * T, y = (r + 0.5) * T, kind = { s: '🐚', o: '🐚', '*': '🦪', O: '🦪', c: '🦀', g: '🐦', b: '🐡', u: '🦔', j: '🪼', f: '⛱️' }[ch];
      if (ch === 'm') rafts.push({ x, x0: x + T * 1.6, y: (r + 1) * T + 14, w: 210, was: x }); else if (kind) things.push({ kind, x, y, x0: x, y0: y, dir: -1, t: rand(0, 6) });
    }));
    Object.assign(me, { x: 150, y: 6 * T, vx: 0, vy: 0, dir: 1, ground: true, late: 0, asked: 0, leapt: false, safe: 1, stride: 0, raft: null });
    view = time = done = 0;
    s.repaint();
    s.text(800, 250, `Beach ${beach + 1}: ${plan.name}`, '#ffe45c', 84);
  }
  const solid = (x, y) => at(Math.floor(x / T), Math.floor(y / T)) === '#';
  function moveMe(dt) {
    const want = done ? 1 : held.right - held.left;
    me.wet = wet(me.x, me.y - H / 2);
    const top = me.wet ? RUN * 0.72 : RUN, push = (me.ground || me.wet ? PUSH : PUSH * 0.75) * dt, aim = want * top;
    me.vx += Math.max(-push, Math.min(push, aim - me.vx));
    if (want) me.dir = want;
    me.late = me.ground ? 0.1 : Math.max(0, me.late - dt); // and one just after running off an edge
    if (me.asked > 0) {
      me.asked -= dt;
      const surface = me.wet && !wet(me.x, me.y - H - 14);
      if (me.wet && !surface) { me.vy = -430; me.asked = 0; me.leapt = false; sfx.flip(); } else if (me.late || surface) {
        me.vy = -LEAP; me.asked = me.late = 0; me.leapt = true; me.raft = null; sfx.pop(7);
        if (surface) splash();
      }
    }
    me.vy += (me.wet ? 760 : FALL) * dt;
    me.vy = Math.min(me.wet ? 210 : 1100, me.vy);
    if (me.wet && me.vy < -500 && !me.leapt) me.vy = -500;
    // Sideways, then up and down, so the otter slides along walls instead of catching on them.
    me.x += me.vx * dt + (me.raft ? me.raft.x - me.raft.was : 0);
    const side = Math.sign(me.vx) || 1;
    for (const edge of [side, -side]) for (const h of [6, H / 2, H - 4]) if (solid(me.x + edge * W, me.y - h)) {
      const c = Math.floor((me.x + edge * W) / T);
      me.x = edge > 0 ? c * T - W - 0.01 : (c + 1) * T + W + 0.01;
      if (me.vx * edge > 0) me.vx = 0;
    }
    const feet = me.y;
    me.y += me.vy * dt;
    me.ground = false;
    me.raft = null;
    if (me.vy >= 0) {
      const r = Math.floor(me.y / T), line = r * T;
      for (const dx of [-W + 5, W - 5]) { const ch = at(Math.floor((me.x + dx) / T), r); if (ch === '#' || ch === '=' && feet <= line + 1) { me.y = line; me.ground = true; } }
      for (const f of rafts) if (Math.abs(f.x - me.x) < f.w / 2 + 12 && feet <= f.y + 2 && me.y >= f.y) { me.y = f.y; me.ground = true; me.raft = f; }
      if (me.ground) { me.vy = 0; if (!me.wet) combo = 0; }
    } else for (const dx of [-W + 7, W - 7]) if (solid(me.x + dx, me.y - H)) { me.y = (Math.floor((me.y - H) / T) + 1) * T + H; me.vy = 0; }
    if (me.vy > 350 && !me.wet && wet(me.x, me.y - H / 2)) splash();
    me.stride += Math.abs(me.vx) * dt;
  }
  function splash() { sfx.slice(); s.parts.burst(me.x - view, 6 * T + 20, { n: 14, colors: ['#fff', '#9be4f7', '#4fbfe3'], size: 14, speed: 430, angle: -Math.PI / 2, spread: 1.8, life: 0.6 }); }
  function gain(n, x, y, big) { score += n; s.text(x - view, y - 40, `+${n}`, big ? '#ffe45c' : '#fff', big ? 54 : 34); }
  function ouch(o) {
    if (me.safe || done) return;
    lives--;
    me.safe = 1.7;
    me.vx = Math.sign(me.x - o.x || 1) * 520;
    me.vy = -420;
    me.leapt = false;
    sfx.bad();
    s.shake(12);
    s.parts.burst(me.x - view, me.y - 40, { n: 12, emoji: ['💫', '⭐'], size: 32 });
    if (!lives) ctx.finish({ title: 'What a day at the beach!', emoji: '🦦', score, text: `Beach ${beach + 1}, with ${pearls} ${pearls === 1 ? 'pearl' : 'pearls'}` });
  }
  function live(o, dt) {
    const v = L.critters * (1 + Math.floor(beach / BEACHES.length) * 0.2);
    o.t += dt * v;
    if (o.kind === '🦀') { // walks its patch, and turns round at walls, water and drops
      o.x += o.dir * 95 * v * dt;
      const c = Math.floor((o.x + o.dir * 40) / T), r = Math.floor(o.y / T);
      if (at(c, r) === '#' || at(c, r + 1) !== '#' || Math.abs(o.x - o.x0) > T * 3 && (o.x - o.x0) * o.dir > 0) o.dir *= -1;
    }
    if (o.kind === '🐦') { const was = o.x; o.x = o.x0 + Math.sin(o.t * 0.9) * T * 3; o.y = o.y0 + Math.sin(o.t * 2.3) * 34; o.dir = Math.sign(o.x - was) || 1; }
    if (o.kind === '🪼') o.y = o.y0 + 40 + Math.sin(o.t * 1.6) * 78;
    o.boing = Math.max(0, (o.boing || 0) - dt);
    const dx = Math.abs(o.x - me.x), dy = o.y - (me.y - H / 2);
    if (o.kind === '⛱️') { if (me.x > o.x && !done) cheer(); return; }
    if (o.kind === '🐚' || o.kind === '🦪') {
      if (dx > 56 || Math.abs(dy) > 64) return;
      o.gone = true;
      if (o.kind === '🐚') { gain(10, o.x, o.y); sfx.pop(5 + Math.floor(score / 10) % 8); return; }
      pearls++;
      gain(100, o.x, o.y, true);
      sfx.power();
      s.parts.burst(o.x - view, o.y, { n: 16, emoji: ['✨'], size: 34 });
      if (pearls % 3 === 0) { lives++; s.text(800, 330, 'Three pearls: an extra heart!', '#ff9ecb', 56); }
      return;
    }
    if (dx > 58 || Math.abs(dy) > 58) return;
    const above = me.vy > 0 && dy > 14 && !me.wet;
    if (o.kind === '🐡') { if (above) { me.vy = -1560; me.leapt = false; o.boing = 0.3; sfx.power(); s.text(o.x - view, o.y - 80, 'Boing!', '#ffe45c', 48); } return; }
    if (!above || o.kind === '🪼' || o.kind === '🦔') return ouch(o);
    o.gone = true;
    me.vy = -820;
    me.leapt = false;
    combo++; // bounce from one to the next without landing for more
    gain(20 * combo, o.x, o.y, combo > 1);
    sfx.place();
    sfx.pop(4 + combo * 2);
    s.parts.burst(o.x - view, o.y, { n: 12, emoji: ['💫', '⭐'], size: 30 });
  }
  function cheer() {
    done = 1.6;
    const quick = Math.max(0, 90 - Math.floor(time)) * 5;
    score += 200 + quick;
    sfx.win();
    s.text(800, 330, 'You made it! +200', '#fff', 72);
    if (quick) s.text(800, 430, `Speedy otter! +${quick}`, '#ffe45c', 52);
    s.parts.burst(800, 400, { n: 60, speed: 1100, size: 20 });
  }
  function update(dt) {
    clock += dt;
    if (!done) time += dt;
    me.safe = Math.max(0, me.safe - dt);
    for (const f of rafts) { f.was = f.x; f.x = f.x0 + Math.sin(clock * 0.8 - 1.6) * T * 2.6; }
    moveMe(dt);
    for (const o of things) if (Math.abs(o.x - me.x) < 1700) live(o, dt);
    things = things.filter((o) => !o.gone);
    const to = Math.max(0, Math.min(wide * T - 1600, me.x - 700 + me.dir * 130));
    view += (to - view) * Math.min(1, dt * 3.5);
    if (done && (done -= dt) <= 0) { beach++; build(); }
    ctx.hud(`Beach <b>${beach + 1}</b> Score <b>${score.toLocaleString()}</b> 🦪 <b>${pearls}</b> <span class="lives">${'❤️'.repeat(Math.min(lives, 8))}</span>`);
  }

  /* ---------- drawing ---------- */
  function back(g) {
    const [a, b] = SKIES[beach % SKIES.length], sky = g.createLinearGradient(0, 0, 0, 640);
    sky.addColorStop(0, a);
    sky.addColorStop(1, b);
    g.fillStyle = sky; g.fillRect(0, 0, 1600, 860);
    g.fillStyle = beach % 5 === 4 ? '#fdf6d8' : '#fff6c9'; g.beginPath(); g.arc(1260, 150, 64, 0, 7); g.fill();
    g.fillStyle = '#2a93bd'; g.fillRect(0, 440, 1600, 420);
    g.fillStyle = '#ffffff38'; for (let i = 0; i < 16; i++) g.fillRect((i * 283) % 1540, 452 + (i * 37) % 60, 90, 4);
  }
  // The otter, side on and looking right: legs in two strides, tucked up for a jump, or stretched out to swim.
  const otter = (pose) => shape(`otter ${pose}`, 130, 100, (g) => {
    const fur = '#8a5a3a', dark = '#6b4229', pale = '#ecd2b0', oval = (x, y, rx, ry, turn, color) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, turn, 0, 7); g.fill(); };
    const legs = { stand: [[46, 84, 0], [78, 84, 0]], a: [[36, 82, 0.7], [88, 82, -0.6]], b: [[56, 84, -0.5], [70, 84, 0.5]], jump: [[34, 76, 1], [92, 72, -1]], swim: [[26, 68, 1.3], [92, 72, 1.2]] }[pose];
    oval(20, pose === 'jump' ? 72 : 60, 25, 8, pose === 'jump' ? -0.5 : 0.35, dark); // tail
    for (const [x, y, turn] of legs) oval(x, y, 8, 15, turn, dark);
    oval(60, 62, 37, 21, -0.12, fur);
    oval(64, 70, 26, 11, -0.1, pale);
    oval(97, 40, 24, 22, 0, fur);
    oval(82, 21, 7, 7, 0, dark);
    oval(108, 46, 15, 11, 0, pale);
    oval(119, 40, 5, 4, 0, '#2a1a12');
    oval(103, 33, 4.5, 5.5, 0, '#2a1a12');
    oval(104.5, 31, 1.6, 1.8, 0, '#fff');
    g.strokeStyle = '#e0483e'; g.lineWidth = 9; g.lineCap = 'round'; // its scarf
    g.beginPath(); g.moveTo(78, 57); g.quadraticCurveTo(90, 66, 102, 62); g.moveTo(80, 58); g.lineTo(62, 50); g.stroke();
  });
  const urchin = () => shape('urchin', 80, 80, (g) => { g.strokeStyle = '#3b2358'; g.lineWidth = 5; g.lineCap = 'round'; for (let i = 0; i < 18; i++) { const a = i * Math.PI / 9; g.beginPath(); g.moveTo(40, 40); g.lineTo(40 + Math.cos(a) * 36, 40 + Math.sin(a) * 36); g.stroke(); } g.fillStyle = '#6d3f9c'; g.beginPath(); g.arc(40, 40, 22, 0, 7); g.fill(); });
  const jelly = () => shape('jelly', 80, 100, (g) => { g.strokeStyle = '#ff9ed8'; g.lineWidth = 5; g.lineCap = 'round'; for (const x of [22, 34, 46, 58]) { g.beginPath(); g.moveTo(x, 42); g.quadraticCurveTo(x + 9, 62, x - 2, 88); g.stroke(); } g.fillStyle = '#ff6fc2'; g.beginPath(); g.arc(40, 42, 32, Math.PI, 0); g.lineTo(72, 50); g.lineTo(8, 50); g.fill(); g.fillStyle = '#fff8'; g.beginPath(); g.ellipse(28, 26, 7, 10, 0.5, 0, 7); g.fill(); });
  function runs(r, test, paint) { // neighboring squares of a kind, drawn as one
    const last = Math.min(wide - 1, Math.floor((view + 1600) / T));
    for (let c = Math.max(0, Math.floor(view / T)); c <= last; c++) { if (!test(at(c, r), c)) continue; let n = 1; while (c + n <= last && test(at(c + n, r), c + n)) n++; paint(c * T - view, r * T, n * T); c += n; }
  }
  function draw(g) {
    for (let i = Math.floor((view * 0.5 - 200) / 520); i * 520 < view * 0.5 + 1800; i++) drawEmoji(g, i % 3 ? '🌴' : '⛵', i * 520 - view * 0.5 + 150, i % 3 ? 420 : 430, i % 3 ? 210 : 84); // half as fast: far away
    for (let r = 6; r < 10; r++) runs(r, (ch) => '~ouOj'.includes(ch), (x, y, w) => { g.fillStyle = '#176f9c'; g.fillRect(x, y, w + 1, T + 1); });
    for (const o of things) {
      const x = o.x - view;
      if (x < -120 || x > 1720) continue;
      if (o.kind === '🦔') g.drawImage(urchin(), x - 40, o.y - 40, 80, 80);
      else if (o.kind === '🪼') g.drawImage(jelly(), x - 40, o.y - 50, 80, 100);
      else if (o.kind === '⛱️') drawEmoji(g, '⛱️', x + 60, o.y - 46, 190);
      else if (o.kind === '🦪') { drawDisc(g, '#ffe45c55', x, o.y, 42 + Math.sin(clock * 5) * 4); drawDisc(g, '#fff', x, o.y, 21); drawDisc(g, '#ffd9ee', x + 4, o.y + 4, 14); } else if (o.kind === '🐚') drawEmoji(g, '🐚', x, o.y + Math.sin(clock * 4 + o.x) * 5, 44);
      else drawFacing(g, o.kind, x, o.y + (o.kind === '🦀' || o.kind === '🐡' ? 8 : 0), o.kind === '🐡' ? 88 + o.boing * 90 : 72, o.dir);
    }
    if (!me.safe || clock % 0.2 > 0.08 || done) {
      const pose = me.wet ? 'swim' : !me.ground ? 'jump' : Math.abs(me.vx) < 40 ? 'stand' : Math.floor(me.stride / 55) % 2 ? 'a' : 'b';
      g.save();
      g.translate(me.x - view, me.y - 42);
      if (me.dir < 0) g.scale(-1, 1);
      if (me.wet) g.rotate(Math.max(-0.6, Math.min(0.6, me.vy / 700)) + Math.sin(clock * 9) * 0.07);
      g.drawImage(otter(pose), -65, -50, 130, 100);
      g.restore();
    }
    for (let r = 6; r < 10; r++) runs(r, (ch) => '~ouOj'.includes(ch), (x, y, w) => { // over the otter, so it looks wet
      const top = r === 6 ? 22 : 0;
      g.fillStyle = 'rgba(80, 195, 230, .38)'; g.fillRect(x, y + top, w, T - top);
      if (top) { g.fillStyle = '#d6f6ff'; g.fillRect(x, y + top + Math.sin(clock * 3) * 2, w, 6); }
    });
    for (const f of rafts) { g.fillStyle = '#7a4e2c'; roundRect(g, f.x - view - f.w / 2, f.y, f.w, 30, 14); g.fillStyle = '#b98150'; roundRect(g, f.x - view - f.w / 2, f.y, f.w, 13, 7); }
    for (let r = 0; r < 10; r++) {
      runs(r, (ch) => ch === '#', (x, y, w) => { g.fillStyle = '#e3b56c'; g.fillRect(x, y, w + 1, T + 1); });
      runs(r, (ch, c) => ch === '#' && at(c, r - 1) !== '#', (x, y, w) => { g.fillStyle = '#fbe3ab'; g.fillRect(x, y, w + 1, 18); });
      runs(r, (ch) => ch === '=', (x, y, w) => { g.fillStyle = '#7a4e2c'; roundRect(g, x, y, w, 28, 9); g.fillStyle = '#c08a57'; roundRect(g, x, y, w, 13, 7); });
    }
  }
  build();
}
