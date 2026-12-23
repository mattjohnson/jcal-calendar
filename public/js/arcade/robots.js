import { stage, sfx, tone, noise, pick, rand, roundRect, raster, shape, drawEmoji } from './fx.js';
import { fight, MOVES, TO } from './robots-rules.js';
import { avatar } from './family.js';

const LOOKS = [{ name: 'Rusty', main: '#ff9b3d', dark: '#c9641c', glove: '#e23d4d' }, { name: 'Bolt', main: '#2ec4b6', dark: '#16877d', glove: '#7a4be0' }];
const PADS = [['guard', '🛡️', 'Block'], ['jab', '👊', 'Jab'], ['upper', '💥', 'Uppercut']];
const FLOOR = 640, X = [610, 990];

export function start(root, ctx) {
  const solo = ctx.mode !== '2p', looks = [0, 1].map(() => ({ now: 'ok', t: 0, shake: 0, pop: 0, vx: 0, x: 0, y: 0, vy: 0, spin: 0 }));
  const faces = [null, null], cheer = [];
  let clock = 0;
  const m = fight(ctx.mode, { say });
  const s = stage(root, ctx, { update, draw, back, down: (x) => m.press(solo || x < 800 ? 0 : 1, 'jab') }); // a tap on the ring is a jab too
  const side = (p) => (p ? -1 : 1);
  const nameOf = (p) => ctx.name(p, solo ? (p ? 'Computer' : 'You') : LOOKS[p].name);

  // Block sits under one thumb and the punches under the other. With two players, each has all three on their own side.
  const pads = (list, p, f) => `<div class="fight f${f}">${list.map(([id, icon, label]) => `<button class="${id}" data-p="${p}" data-move="${id}"><span>${icon}</span>${label}</button>`).join('')}</div>`;
  root.insertAdjacentHTML('beforeend', (solo ? pads(PADS.slice(0, 1), 0, 0) + pads([PADS[2], PADS[1]].reverse(), 0, 1) : pads(PADS, 0, 0) + pads(PADS, 1, 1)));
  for (const b of root.querySelectorAll('.fight button')) {
    const p = +b.dataset.p, move = b.dataset.move, up = () => { b.classList.remove('down'); if (move === 'guard') m.guard(p, false); };
    b.onpointerdown = (e) => {
      if (ctx.paused || ctx.over) return;
      b.setPointerCapture(e.pointerId);
      b.classList.add('down');
      if (move === 'guard') m.guard(p, true); else m.press(p, move);
    };
    b.onpointerup = b.onpointercancel = up;
    b.onclick = (e) => { if (!e.detail && move !== 'guard') m.press(p, move); }; // a keyboard
  }
  [0, 1].forEach((p) => { const pic = avatar(ctx.name(p, '')); if (pic) raster(pic, 72, 81).then((c) => { faces[p] = c; }); }); // whoever drives looks out of the robot's chest

  const feel = (p, now, t) => Object.assign(looks[p], { now, t });
  const neckTop = (p) => FLOOR - 312 - m.bots[p].neck * 0.75;
  function say(event, p, d) {
    const q = 1 - p, f = side(p), x = X[q] - f * 40;
    if (event === 'bell') { [0, 0.16].forEach((at) => tone(1180, 0.5, { type: 'triangle', vol: 0.3, at })); s.text(800, 200, 'FIGHT!', '#ffe45c', 130); }
    if (event === 'round') s.text(800, 200, `Round ${m.score[0] + m.score[1] + 1}`, '#fff', 100);
    if (event === 'swing') { noise(0.09, { vol: 0.14, freq: 700, to: 2600, type: 'bandpass' }); if (d === 'upper') tone(140, 0.4, { type: 'sawtooth', to: 420, vol: 0.06 }); feel(p, 'grit', 0.3); }
    if (event === 'tired') { s.parts.burst(X[p], FLOOR - 330, { n: 5, emoji: ['💨'], size: 34, speed: 220, gravity: -300, life: 0.7 }); noise(0.25, { vol: 0.08, freq: 3000 }); }
    if (event === 'block') { tone(900, 0.16, { type: 'square', to: 520, vol: 0.12 }); s.parts.burst(X[p] + side(p) * 70, FLOOR - 250, { n: 9, colors: ['#fff', '#ffe45c', '#9be7ff'], size: 12, speed: 500, life: 0.35 }); s.text(X[p], FLOOR - 420, 'Blocked!', '#9be7ff', 44); }
    if (event === 'hit') {
      const big = d.move === 'upper';
      tone(big ? 130 : 230, 0.12, { type: 'square', to: 60, vol: 0.2 }); noise(big ? 0.2 : 0.08, { vol: big ? 0.45 : 0.25, freq: 1600, to: 200 });
      feel(q, big ? 'dizzy' : 'ouch', big ? 0.9 : 0.35);
      looks[q].shake = big ? 1 : 0.5;
      s.parts.burst(x, neckTop(q) - 40, { n: big ? 14 : 5, emoji: big ? ['💥', '⭐', '🔩'] : ['⭐'], size: big ? 44 : 28, speed: big ? 800 : 480, life: 0.6 });
      if (big) s.shake(12);
      if (d.caught) s.text(X[q], neckTop(q) - 130, pick(['Gotcha!', 'Too slow!', 'Counter!']), '#ffe45c', 50);
    }
    if (event === 'pop') {
      const L = looks[q], over = m.phase === 'over';
      Object.assign(L, { pop: 1, x: X[q], y: neckTop(q) - 60, vx: f * rand(130, 260), vy: -1050, spin: 0, now: 'dizzy', t: 9 });
      feel(p, 'happy', 9);
      sfx.boom();
      tone(180, 0.7, { type: 'triangle', to: 900, vol: 0.3 }); // boing
      s.shake(26);
      s.text(800, 220, pick(['KNOCKOUT!', 'KA-BOING!', 'HEADS UP!']), '#ff8a5c', 130);
      s.parts.burst(X[q], neckTop(q), { n: 40, emoji: ['🔩', '⚙️', '💥', '⭐'], size: 46, speed: 1200, life: 1.3 });
      if (!over) return;
      const text = `${m.score[p]} rounds to ${m.score[q]}`;
      ctx.finish(solo && p ? { title: 'The computer wins', emoji: '🤖', lost: true, text } : { title: solo ? 'You win!' : `${LOOKS[p].name} wins!`, emoji: '🤖', win: true, by: p, text });
    }
  }
  function update(dt) {
    const was = m.phase;
    m.update(dt);
    if (was === 'down' && m.phase === 'ready') looks.forEach((l) => Object.assign(l, { pop: 0, now: 'ok', t: 0 }));
    step(dt);
    ctx.hud([0, 1].map((p) => `<span class="pl p${p} on">${ctx.tag(p, nameOf(p))} <b>${m.score[p]}</b></span>`).join('') + ` First to ${TO}`);
  }
  function step(dt) {
    clock += dt;
    for (const l of looks) {
      l.shake = Math.max(0, l.shake - dt * 3);
      if ((l.t -= dt) <= 0) l.now = 'ok';
      if (!l.pop) continue;
      l.vy += 1900 * dt; l.x += l.vx * dt; l.y += l.vy * dt; l.spin += l.vx * dt / 45;
      if (l.y > FLOOR + 30 && l.vy > 0) { l.y = FLOOR + 30; if (l.vy > 200) tone(300, 0.08, { type: 'triangle', to: 150, vol: 0.2 }); l.vy *= -0.5; l.vx *= 0.7; }
    }
  }

  function back(g) {
    const sky = g.createLinearGradient(0, 0, 0, FLOOR);
    sky.addColorStop(0, '#1d1440'); sky.addColorStop(1, '#4a2c82');
    g.fillStyle = sky; g.fillRect(0, 0, s.w, s.h);
    for (const x of [330, 800, 1270]) { const beam = g.createLinearGradient(0, 0, 0, FLOOR); beam.addColorStop(0, 'rgba(255,240,180,.34)'); beam.addColorStop(1, 'rgba(255,240,180,0)'); g.fillStyle = beam; g.beginPath(); g.moveTo(x - 30, 0); g.lineTo(x + 30, 0); g.lineTo(x + 230, FLOOR); g.lineTo(x - 230, FLOOR); g.fill(); }
    if (!cheer.length) for (let r = 0; r < 2; r++) for (let i = 0; i < 17; i++) cheer.push([i * 100 + (r ? 50 : 0) - 10, 330 + r * 74 + rand(-8, 8), pick(['🐸', '🦊', '🐼', '🐵', '🦁', '🐷', '🐰', '🐨', '🐯', '🐙', '👻', '🐶'])]);
    g.globalAlpha = 0.6; for (const [x, y, who] of cheer) drawEmoji(g, who, x, y, 66); g.globalAlpha = 1;
    g.fillStyle = '#e9e2f5'; g.beginPath(); g.moveTo(230, FLOOR - 70); g.lineTo(1370, FLOOR - 70); g.lineTo(1540, FLOOR + 80); g.lineTo(60, FLOOR + 80); g.fill();
    g.fillStyle = '#c94f7c'; g.fillRect(60, FLOOR + 80, 1480, 140);
    g.fillStyle = 'rgba(255,255,255,.9)'; g.font = '56px "Lilita One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ROBOT RUMBLE', 800, FLOOR + 150);
    g.lineCap = 'round'; g.lineWidth = 9;
    [['#ff5d5d', 0], ['#fff', 58], ['#3fc1ff', 116]].forEach(([c, y]) => { g.strokeStyle = c; g.beginPath(); g.moveTo(60, FLOOR - 160 + y); g.lineTo(230, FLOOR - 250 + y); g.lineTo(1370, FLOOR - 250 + y); g.lineTo(1540, FLOOR - 160 + y); g.stroke(); });
    g.fillStyle = '#ffce3a'; for (const [x, y, h] of [[230, 280, 215], [1370, 280, 215], [60, 190, 275], [1540, 190, 275]]) roundRect(g, x - 13, FLOOR - y, 26, h, 10);
  }
  const at = (g, x, y, turn, paint) => { g.save(); g.translate(x, y); g.rotate(turn); paint(); g.restore(); };
  const head = (g, p, mood) => g.drawImage(shape(`robot head ${p} ${mood}`, 170, 150, (q) => {
    const L = LOOKS[p], f = side(p), eyes = (paint) => [58 + f * 8, 112 + f * 8].forEach(paint);
    q.fillStyle = '#aab3c5'; roundRect(q, 80, 0, 10, 26, 4); q.fillStyle = '#ffe45c'; q.beginPath(); q.arc(85, 9, 9, 0, 7); q.fill();
    q.fillStyle = L.dark; roundRect(q, 6, 58, 158, 40, 12); q.fillStyle = L.main; roundRect(q, 18, 22, 134, 124, 30);
    q.fillStyle = 'rgba(255,255,255,.25)'; roundRect(q, 30, 28, 110, 12, 6);
    q.fillStyle = '#1b2236'; roundRect(q, 30, 46, 110, 46, 18);
    q.strokeStyle = q.fillStyle = mood === 'ouch' || mood === 'dizzy' ? '#ff7f8e' : '#8ff6ff'; q.lineWidth = 6; q.lineCap = 'round';
    q.beginPath();
    if (mood === 'ok' || mood === 'grit') eyes((x) => { q.moveTo(x, 69); q.arc(x, 69, mood === 'grit' ? 8 : 12, 0, 7); });
    q.fill();
    q.beginPath();
    if (mood === 'grit') { q.moveTo(48, f > 0 ? 54 : 60); q.lineTo(122, f > 0 ? 60 : 54); }
    if (mood === 'happy') eyes((x) => { q.moveTo(x - 13, 75); q.quadraticCurveTo(x, 54, x + 13, 75); });
    if (mood === 'ouch') eyes((x, i) => { const d = i ? -1 : 1; q.moveTo(x - d * 10, 58); q.lineTo(x + d * 8, 69); q.lineTo(x - d * 10, 80); });
    if (mood === 'dizzy') eyes((x) => { q.moveTo(x - 9, 60); q.lineTo(x + 9, 78); q.moveTo(x + 9, 60); q.lineTo(x - 9, 78); });
    q.stroke();
    q.fillStyle = '#1b2236'; if (mood === 'ouch' || mood === 'dizzy') { q.beginPath(); q.ellipse(85, 118, 15, 15, 0, 0, 7); q.fill(); } else roundRect(q, 50, 106, 70, 24, 9);
    q.fillStyle = '#fff'; if (mood !== 'ouch' && mood !== 'dizzy') for (let i = 0; i < 4; i++) q.fillRect(55 + i * 16, 110, 12, 16);
  }), -85, -136, 170, 150);
  function robot(g, p) {
    const B = m.bots[p], L = LOOKS[p], l = looks[p], f = side(p), M = B.act && MOVES[B.act];
    const out = !M ? 0 : B.t < M.hit ? B.t / M.hit : 1 - (B.t - M.hit) / (M.end - M.hit); // how far the fist is out
    const upper = B.act === 'upper', wind = upper && B.t < M.hit, reach = upper ? Math.max(0, (B.t - M.hit * 0.75) / (M.hit * 0.25)) : out, go = Math.max(0, Math.min(1, B.t > (M?.hit ?? 0) ? out : reach));
    const lean = f * (go * 44 - (B.block ? 26 : 0) - (wind ? (1 - go) * 26 : 0)) + Math.sin(clock * 90) * l.shake * 14, bob = Math.sin(clock * 5 + p * 2) * 5, x = X[p] + lean, y = FLOOR;
    g.globalAlpha = 0.3; g.drawImage(shape('robot shadow', 260, 60, (q) => { q.beginPath(); q.ellipse(130, 30, 128, 28, 0, 0, 7); q.fill(); }), X[p] - 130, y - 22, 260, 60); g.globalAlpha = 1;
    for (const e of [-1, 1]) at(g, X[p] + e * 44, y - 100, 0, () => g.drawImage(shape(`robot leg ${p}`, 70, 120, (q) => { q.fillStyle = '#8c95a8'; roundRect(q, 22, 0, 26, 90, 10); q.fillStyle = L.dark; roundRect(q, 2, 82, 66, 34, 14); }), -35, 0, 70, 120));
    const fist = (arm) => { // shoulder, then where the glove is
      const front = arm === B.arm, sx = x + f * (front || B.block ? 72 : 40), sy = y - 246 + bob; // both on the near side, clear of the pilot's window
      let gx = x + f * (front ? 108 : 78), gy = y - (front ? 236 : 206) + bob;
      if (B.block) { gx = x + f * (arm ? 78 : 62); gy = y - (arm ? 330 : 270); } else if (front && upper) { gx = x + f * (104 + go * 106); gy = y - 130 - go * 230 + (wind ? (1 - go) * 40 : 0); } else if (front) { gx += f * go * 118; gy -= go * 80; }
      const dx = gx - sx, dy = gy - sy, long = Math.hypot(dx, dy);
      at(g, sx, sy, Math.atan2(dy, dx), () => g.drawImage(shape('robot arm', 100, 30, (q) => { q.fillStyle = '#d5dae6'; roundRect(q, 0, 3, 100, 24, 12); q.fillStyle = '#8c95a8'; for (let i = 18; i < 90; i += 18) q.fillRect(i, 3, 5, 24); }), 0, -15, long, 30));
      at(g, gx, gy, 0, () => g.drawImage(shape(`robot glove ${p}`, 100, 100, (q) => { q.fillStyle = L.glove; q.beginPath(); q.arc(50, 48, 42, 0, 7); q.fill(); q.beginPath(); q.arc(50 - f * 14, 74, 18, 0, 7); q.fill(); q.fillStyle = 'rgba(255,255,255,.35)'; q.beginPath(); q.ellipse(50 + f * 10, 30, 17, 9, 0, 0, 7); q.fill(); }), -50 - (upper && front ? 8 : 0), -50, 100, 100));
    };
    if (!B.block) fist(1 - B.arm);
    // the neck is a spring, longer with every hit
    const top = neckTop(p) + bob + (l.pop ? Math.sin(clock * 30) * 14 - 40 : 0), sway = l.pop ? Math.sin(clock * 17) * 30 : Math.sin(clock * 40) * l.shake * 16;
    const base = y - 296 + bob, long = base - top + 14;
    at(g, x, base, Math.atan2(sway, long), () => g.drawImage(shape('robot neck', 60, 120, (q) => { q.strokeStyle = '#d5dae6'; q.lineWidth = 9; q.lineJoin = 'round'; q.beginPath(); q.moveTo(30, 0); for (let i = 0; i < 7; i++) q.lineTo(i % 2 ? 8 : 52, 8 + i * 17); q.lineTo(30, 120); q.stroke(); }), -30, -long, 60, long + 8));
    at(g, x, y - 200 + bob, lean / 900, () => {
      g.drawImage(shape(`robot body ${p}`, 180, 210, (q) => { q.fillStyle = L.dark; roundRect(q, 0, 26, 180, 60, 26); q.fillStyle = L.main; roundRect(q, 16, 6, 148, 196, 34); q.fillStyle = '#1b2236'; roundRect(q, 44, 50, 92, 98, 24); q.strokeStyle = '#d5dae6'; q.lineWidth = 6; q.beginPath(); q.roundRect(44, 50, 92, 98, 24); q.stroke(); q.fillStyle = L.dark; for (const bx of [36, 144]) for (const by of [30, 180]) { q.beginPath(); q.arc(bx, by, 6, 0, 7); q.fill(); } }), -90, -100, 180, 210);
      if (faces[p]) g.drawImage(faces[p], -36, -42, 72, 81); else drawEmoji(g, solo && p ? '🤖' : '❔', 0, -1, 58);
    });
    if (!l.pop) at(g, x + sway, top, sway / 160 + f * -0.04 * (l.shake > 0.3 ? 5 : 0), () => head(g, p, l.now));
    if (B.block) { fist(0); fist(1); } else fist(B.arm);
  }
  function meter(g, p) { // the neck, and the energy for punches
    const B = m.bots[p], x = p ? 860 : 340, w = 400, bar = (y, h, part, c) => { g.fillStyle = 'rgba(10,14,34,.6)'; g.fillRect(x, y, w, h); g.fillStyle = c; g.fillRect(p ? x + w * (1 - part) : x, y, w * part, h); };
    bar(28, 26, 1 - B.neck / 100, B.neck > 70 ? '#ff5d5d' : B.neck > 40 ? '#ffb52e' : '#3ddc97');
    bar(60, 12, B.energy / 100, B.energy < MOVES.jab.cost ? '#8c95a8' : '#3fc1ff');
  }
  function draw(g) {
    [0, 1].forEach((p) => robot(g, p));
    looks.forEach((l, p) => { if (l.pop) at(g, l.x, l.y - 60, l.spin, () => { g.translate(0, 62); head(g, p, 'dizzy'); }); });
    [0, 1].forEach((p) => meter(g, p));
  }
}
