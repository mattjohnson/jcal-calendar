import { stage, sfx, rand, pick, sprite, shape } from './fx.js';

const LEVELS = { easy: { top: 30, rocks: 0.25, time: 45, more: 22 }, medium: { top: 38, rocks: 0.42, time: 40, more: 17 }, hard: { top: 46, rocks: 0.55, time: 35, more: 14 } };
// Garden lengths: the path is 6 wide, and the snail rides ME ahead of the eye. A length `d` away is FOCUS / d units big on screen.
const HALF = 3, ME = 4, FAR = 66, BIT = 3, FOCUS = 800, HORIZON = 300, EYE = 2.3, LAP = 500;
const SIZE = { '🪨': 1.3, '🥬': 1, '🍓': 1.1, '🐞': 1.6, '🍄': 3.4, '🌻': 2.6, '🌷': 1.8, '🌵': 2.4 };

export function start(root, ctx) {
  const L = LEVELS[ctx.mode];
  let z = 0, x = 0, aim = 0, speed = 0, time = L.time, greens = 0, passed = 0, boost = 0, spin = 0, clock = 0, laid = 30, gate = LAP, things = [];
  const s = stage(root, ctx, { update, draw, back, down: steer, move: steer });
  function steer(fx) { aim = Math.max(-4.2, Math.min(4.2, (fx - 800) / (FOCUS / ME))); }
  const bend = (at) => 26 * Math.sin(at / 71) + 15 * Math.sin(at / 37 + 1), slope = (at) => 26 / 71 * Math.cos(at / 71) + 15 / 37 * Math.cos(at / 37 + 1);
  const curve = (at) => -26 / 71 ** 2 * Math.sin(at / 71) - 15 / 37 ** 2 * Math.sin(at / 37 + 1);
  const scoreNow = () => Math.floor(z) + greens * 20 + passed * 50;

  function lay() { // what's on the next stretch of path
    for (; laid < z + FAR + 10; laid += 5) {
      things.push({ kind: pick(['🌻', '🌷', '🌵']), at: laid, x: pick([-1, 1]) * rand(5, 9), scenery: true });
      const luck = Math.random(), lane = pick([-2, 0, 2]);
      if (luck < L.rocks * 0.6) things.push({ kind: '🪨', at: laid, x: lane });
      else if (luck < L.rocks) things.push({ kind: '🐞', at: laid, x: lane, v: rand(10, 16) });
      else if (luck < L.rocks + 0.25) things.push({ kind: '🥬', at: laid, x: lane });
      else if (luck < L.rocks + 0.3) things.push({ kind: '🍓', at: laid, x: lane });
      if (laid >= gate) { for (const side of [-4, 4]) things.push({ kind: '🍄', at: gate, x: side, scenery: true }); things.push({ gate: true, at: gate, x: 0 }); gate += LAP; }
    }
  }
  function meet(o) {
    if (o.gate) { const more = Math.round(L.more * 0.9 ** (o.at / LAP - 1)); time += more; sfx.win(); s.text(800, 240, `Mushroom gate! +${more} seconds`, '#ffe45c', 74); return; }
    if (Math.abs(o.x - x) > 1.05) { if (o.v) { passed++; sfx.coin(); s.text(800 + (o.x - x) * 200, 560, 'Passed! +50', '#fff', 40); } return; }
    if (o.kind === '🥬') { greens++; sfx.pop(5 + greens % 8); } else if (o.kind === '🍓') { boost = 2.5; sfx.power(); s.text(800, 420, 'Berry boost!', '#ffe45c', 80); } else if (boost) { // nothing stops a boosting snail
      sfx.boom();
      s.parts.burst(800, 640, { n: 16, emoji: ['💥', '⭐'], size: 40 });
    } else {
      speed *= 0.25;
      spin = 0.8;
      sfx.bad();
      s.shake(16);
    }
    o.gone = true;
  }
  function update(dt) {
    clock += dt;
    boost = Math.max(0, boost - dt);
    spin = Math.max(0, spin - dt);
    const grass = Math.abs(x) > HALF, top = L.top * (1 + Math.min(z / 8000, 0.4)) * (boost ? 1.6 : grass ? 0.45 : 1);
    speed += (top - speed) * Math.min(1, dt * (speed > top ? 2.5 : boost ? 3 : 0.9));
    x += (aim - curve(z) * speed * 3 - x) * Math.min(1, dt * 7); // a bend pushes the snail toward its outside
    const before = z + ME;
    z += speed * dt;
    for (const o of things) {
      const was = o.at;
      if (o.v) o.at += o.v * dt;
      if (!o.scenery && !o.gone && was >= before && o.at < z + ME) meet(o);
    }
    things = things.filter((o) => !o.gone && o.at > z + 1.5).sort((a, b) => b.at - a.at);
    lay();
    const last = Math.ceil(time);
    time -= dt;
    if (time < 5 && Math.ceil(time) !== last) sfx.tap();
    if (time <= 0) ctx.finish({ title: 'Time’s up!', emoji: '🐌', score: scoreNow(), text: `${Math.floor(z)} garden lengths, ${passed} ladybugs passed` });
    ctx.hud(`Score <b>${scoreNow().toLocaleString()}</b> Time <b class="${time < 8 ? 'hurry' : ''}">${Math.ceil(Math.max(0, time))}</b> 🥬 <b>${greens}</b>`);
  }
  // Where a spot `d` ahead shows. The path right here always points straight up the screen.
  const across = (at, side) => { const d = at - z; return 800 + (bend(at) - bend(z) - slope(z) * d + side - x) * FOCUS / d; };
  const down = (at) => HORIZON + EYE * FOCUS / (at - z);
  function back(g) {
    const sky = g.createLinearGradient(0, 0, 0, HORIZON);
    sky.addColorStop(0, '#ff9e7a');
    sky.addColorStop(1, '#ffe6b0');
    g.fillStyle = sky; g.fillRect(0, 0, 1600, HORIZON + 40);
    g.fillStyle = '#fff3d6'; g.beginPath(); g.arc(1180, 170, 62, 0, 7); g.fill();
    g.fillStyle = '#4b8b3b'; g.fillRect(0, HORIZON + 20, 1600, 860);
  }
  const hedge = () => shape('hedge', 2400, 110, (g) => { g.fillStyle = '#2f6b46'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(i * 62, 90, 36 + (i * 37) % 34, 0, 7); g.fill(); } });
  function band(g, a, b, half, color) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(across(a, -half), down(a)); g.lineTo(across(b, -half), down(b));
    g.lineTo(across(b, half), down(b)); g.lineTo(across(a, half), down(a));
    g.fill();
  }
  const racer = () => shape('snail racer', 240, 200, (g) => { // from behind
    g.strokeStyle = '#e8b27a'; g.lineWidth = 12; g.lineCap = 'round';
    g.beginPath(); g.moveTo(95, 70); g.lineTo(72, 18); g.moveTo(145, 70); g.lineTo(168, 18); g.stroke();
    g.fillStyle = '#fff'; for (const ex of [72, 168]) { g.beginPath(); g.arc(ex, 18, 15, 0, 7); g.fill(); }
    g.fillStyle = '#e8b27a'; g.beginPath(); g.ellipse(120, 172, 100, 24, 0, 0, 7); g.fill();
    g.fillStyle = '#3c5fd0'; g.beginPath(); g.arc(120, 110, 68, 0, 7); g.fill();
    g.strokeStyle = '#ffd23d'; g.lineWidth = 11;
    g.beginPath(); for (let a = 0; a < 13; a += 0.3) g.lineTo(120 + Math.cos(a) * a * 4, 110 + Math.sin(a) * a * 4); g.stroke();
    g.fillStyle = '#8a93a8'; for (const rx of [34, 178]) { g.beginPath(); g.roundRect(rx, 118, 28, 50, 8); g.fill(); }
  });
  function draw(g) {
    g.drawImage(hedge(), -400 - slope(z) * 500, HORIZON - 68, 2400, 110);
    const near = EYE * FOCUS / (860 - HORIZON); // the bottom edge of the screen
    for (let n = Math.floor((z + FAR) / BIT); (n + 1) * BIT > z + near; n--) {
      const a = Math.max(n * BIT, z + near), b = (n + 1) * BIT;
      band(g, a, b, HALF + 0.35, n % 2 ? '#fff3d6' : '#d9573f');
      band(g, a, b, HALF, n % 2 ? '#b98a5c' : '#b08254');
    }
    let shown = false;
    const me = () => {
      shown = true;
      const w = 250, h = 208, y = down(z + ME);
      g.save();
      g.translate(across(z + ME, x), y + Math.sin(clock * 18) * speed * 0.06);
      g.rotate(spin ? Math.sin(spin * 16) * 0.5 : (aim - x) * 0.06);
      if (boost) for (const dx of [-75, 75]) g.drawImage(sprite('🔥', 80), dx - 45, -42, 90, 90);
      g.drawImage(racer(), -w / 2, -h + 22, w, h);
      g.restore();
    };
    for (const o of things) { // far ones first
      const d = o.at - z;
      if (d < ME && !shown) me();
      if (o.gate || d > FAR) continue;
      const size = SIZE[o.kind] * FOCUS / d;
      g.drawImage(sprite(o.kind, 160), across(o.at, o.x) - size * 0.65, down(o.at) - size * 1.1, size * 1.3, size * 1.3);
    }
    if (!shown) me();
  }
  lay();
  s.text(800, 240, 'Slide to steer!', '#ffe45c', 90);
}
