import { stage, sfx, tone, noise, pick, rand, roundRect, raster, shape, drawDisc } from './fx.js';
import { match, HALF, WIDE, KITCHEN, NET, TO, face } from './pickleball-rules.js';
import { portrait, torso, look as lookOf } from './people.js';
import { MOOD_NAMES } from './face.js';
import { FAMILY, GUESTS } from './cast.js';
import { faceId } from './family.js';

const HEAD = 176, art = {}, loading = {};
const loadHead = async (who, mood) => { art[`${who} ${mood}`] ??= await raster(portrait(who, mood), HEAD, HEAD * 1.125); };
const loadPerson = (who) => loading[who] ??= Promise.all([loadHead(who, 'smile'), raster(torso(who), 124, 107).then((c) => { art[`${who} body`] = c; })]);
// The other faces follow one at a time: all at once is a lot for a Pi 4. Until then, a smile.
const loadMoods = async (people) => { for (const mood of MOOD_NAMES) for (const who of people) if (!art[`${who} ${mood}`]) { await loadHead(who, mood); await new Promise((r) => setTimeout(r, 30)); } };
const nameOf = (who) => FAMILY.find((f) => f.face === who)?.name;
let guests = GUESTS; // who is where when nobody said who they are; kept for the next match

const WHY = { out: 'Out!', net: 'Into the net!', ace: 'Ace!' };
const CHEER = ['Oh yeah!', 'Too easy!', 'Woo-hoo!', 'Still got it!', 'Kind of a big dill!'], GROAN = ['Oh, pickles!', 'My shoe was untied!', 'The sun was in my eyes!', 'Whoopsie!', 'Best of 100?'];
const zoom = (z) => 0.86 + 0.14 * z / WIDE;
const at = (x, z, h = 0) => [800 + x * zoom(z) - (z - 200) * 0.28, 452 + z * 0.76 - h * zoom(z)]; // from the court to the screen

// Everyone plays as themselves. Anyone else, and the computer, gets one of the GUESTS.
function cast(ctx) {
  const chosen = [0, 1].map((p) => faceId(ctx.name(p)));
  if (!chosen.some(Boolean)) return [...guests];
  return chosen.map((who, p) => who || pick(GUESTS.filter((g) => g !== chosen[1 - p])));
}
export async function start(root, ctx) {
  let sides = cast(ctx);
  await Promise.all(sides.map(loadPerson));
  if (ctx.gone) return;
  loadMoods(sides);
  const solo = ctx.mode !== '2p', touches = new Map();
  const moods = [0, 1].map(() => ({ now: 'smile', t: 0, blink: rand(1, 4), swing: 0, step: 0, hop: 0 }));
  const called = (p) => nameOf(sides[p]) ?? (!solo ? `Player ${p + 1}` : p ? 'Computer' : 'You');
  let trail = [], hint = 0;
  const feel = (p, now, t = 1) => Object.assign(moods[p], { now, t });
  const m = match(ctx.mode, { first: solo || rand(0, 1) < 0.5 ? 0 : 1, say });
  const sideOf = (x) => (solo || x < 800 ? 0 : 1);
  const s = stage(root, ctx, {
    update, draw, back,
    down: (x, y, id) => touches.set(id, { x, y, p: sideOf(x) }),
    move: (x, y, id) => { // a flick swings as soon as it is one, without waiting for the finger to lift
      const t = touches.get(id);
      if (!t || Math.hypot(x - t.x, y - t.y) < 45) return;
      touches.delete(id);
      const dy = y - t.y;
      swing(t.p, Math.abs(dy) < Math.abs(x - t.x) ? 'drive' : dy < 0 ? 'lob' : 'dink');
    },
    up: (x, y, id) => { const t = touches.get(id); if (t && touches.delete(id)) swing(t.p, 'drive'); },
  });
  const swap = document.createElement('button');
  swap.className = 'chip swap';
  const label = () => { swap.textContent = !solo ? '🔁 Swap sides' : nameOf(sides[1]) ? `🔁 Play as ${nameOf(sides[1])}` : '🔁 Play as the other one'; };
  label();
  swap.onclick = () => { guests = sides = [sides[1], sides[0]]; label(); sfx.pop(6); [0, 1].forEach((p) => feel(p, 'wink')); };
  if (![0, 1].some((p) => ctx.name(p))) root.append(swap);

  const head = (p) => { const P = m.players[p]; return at(P.x, P.z, 270); };
  function swing(p, kind) {
    if (m.players[p].cool <= 0 && m.phase !== 'point') moods[p].swing = 1;
    m.swing(p, kind);
  }
  function say(event, p, d) {
    const [x, y] = at(m.ball.x, m.ball.z, m.ball.h);
    if (event === 'hit') {
      const perfect = d.q > 0.75 && !d.serving;
      swap.remove();
      moods[p].swing = 1;
      trail = [];
      tone(d.kind === 'smash' ? 1250 : 980, 0.05, { type: 'square', to: 420, vol: 0.13 }); // the pop pickleball is known for
      noise(0.05, { vol: 0.25, freq: 3200 });
      feel(p, d.kind === 'smash' ? 'grit' : perfect ? 'cool' : d.kind === 'dink' ? 'wink' : 'grit', 0.7);
      if (d.kind === 'lob' || d.kind === 'smash') feel(1 - p, 'wow', 0.9);
      if (d.kind === 'smash') { s.text(x, y - 60, 'SMASH!', '#ff8a5c', 72); s.parts.burst(x, y, { n: 14, emoji: ['💥', '⭐'], size: 34, speed: 700, life: 0.6 }); s.shake(10); sfx.hit(); } else if (perfect) { s.text(x, y - 60, 'Perfect!', '#ffe45c', 46); s.parts.burst(x, y, { n: 10, emoji: ['⭐', '✨'], size: 26, speed: 420, life: 0.6 }); } else s.parts.burst(x, y, { n: 6, size: 11, speed: 320, life: 0.35 });
    }
    if (event === 'bounce') { tone(420, 0.05, { type: 'triangle', to: 260, vol: 0.16 }); s.parts.burst(x, y, { n: 4, colors: ['#fff'], size: 9, speed: 160, life: 0.3 }); }
    if (event === 'miss') { moods[p].swing = 1; sfx.slice(); feel(p, 'silly', 0.8); }
    if (event === 'wait' && hint <= 0) { hint = 1.2; s.text(...head(p), d === 'bounce' ? 'Let it bounce first!' : 'No volleys in the kitchen!', '#9be7ff', 42); }
    if (event === 'point') {
      const q = 1 - p, over = m.phase === 'over';
      feel(p, pick(['laugh', 'cool', 'laugh', 'silly']), 2.4);
      feel(q, pick(['sad', 'dizzy', 'wow', 'silly']), 2.4);
      moods[p].hop = over ? 9 : 1.6;
      s.text(800, 190, WHY[d] || 'Point!', '#fff', 96);
      const [px, py] = head(p), [qx, qy] = head(q);
      s.text(Math.max(230, Math.min(1370, px)), py - 90, pick(CHEER), '#ffe45c', 40);
      s.text(Math.max(270, Math.min(1330, qx)), qy - 90, pick(GROAN), '#d5dcff', 36);
      s.parts.burst(px, py, { n: over ? 60 : 22, emoji: ['🥒', '⭐', '🎉'], size: 42, speed: 900, life: 1.3 });
      if (d === 'net') sfx.bad(); else sfx.coin();
      if (!over) return;
      const who = called(p), score = `${m.score[p]} to ${m.score[q]}`;
      ctx.finish({ title: who === 'You' ? 'You win!' : `${who} wins!`, emoji: '🥒', hero: portrait(sides[p], solo && p ? 'silly' : 'laugh'), ...(solo && p ? { lost: true, text: `${score}. Rematch?` } : { win: true, by: p, text: score }) });
    }
  }
  function update(dt) {
    m.update(dt);
    hint -= dt;
    moods.forEach((f, p) => {
      const P = m.players[p], v = Math.hypot(P.vx, P.vz);
      f.swing = Math.max(0, f.swing - dt * 3.6);
      f.hop = Math.max(0, f.hop - dt);
      f.step = v > 40 ? f.step + dt * v / 38 : 0;
      if ((f.t -= dt) > 0) return;
      f.blink -= dt;
      if (f.blink < -0.13) f.blink = rand(1.5, 4.5);
      f.now = f.blink < 0 ? 'blink' : v > 480 ? 'wow' : 'smile';
    });
    if (m.phase === 'rally') { trail.push([m.ball.x, m.ball.z, m.ball.h]); if (trail.length > 10) trail.shift(); } else trail = [];
    ctx.hud([0, 1].map((p) => `<span class="pl p${p} ${m.server === p ? 'on' : ''}">${ctx.tag(p, `${called(p)}${!solo ? '' : p ? ' 🤖' : nameOf(sides[0]) ? ' (you)' : ''}`)} <b>${m.score[p]}</b></span>`).join('') + ` First to ${TO}`);
  }

  function back(g) {
    const quad = (x0, z0, x1, z1, c) => { g.fillStyle = c; g.beginPath(); [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].forEach(([x, z]) => g.lineTo(...at(x, z))); g.fill(); };
    const rule = (x0, z0, x1, z1) => { g.beginPath(); g.moveTo(...at(x0, z0)); g.lineTo(...at(x1, z1)); g.stroke(); };
    const sky = g.createLinearGradient(0, 0, 0, 330);
    sky.addColorStop(0, '#7cc8f2'); sky.addColorStop(1, '#d9f1fb');
    g.fillStyle = sky; g.fillRect(0, 0, s.w, 340);
    g.fillStyle = '#ffe27a'; g.beginPath(); g.arc(1430, 90, 48, 0, 7); g.fill();
    for (let i = 0; i < 17; i++) { g.fillStyle = ['#4f9a55', '#5fae5f', '#438a4c'][i % 3]; g.beginPath(); g.arc(i * 102 - 10, 292 - (i * 37 % 50), 84, 0, 7); g.fill(); }
    g.fillStyle = '#3f8f5b'; g.fillRect(0, 290, s.w, s.h - 290);
    g.strokeStyle = 'rgba(30,50,60,.35)'; g.lineWidth = 2;
    g.beginPath();
    for (let x = -120; x < s.w; x += 26) { g.moveTo(x, 372); g.lineTo(x + 120, 252); g.moveTo(x + 120, 372); g.lineTo(x, 252); }
    g.stroke();
    g.fillStyle = '#2c4150'; g.fillRect(0, 246, s.w, 9);
    for (let x = 60; x < s.w; x += 296) g.fillRect(x, 246, 9, 130);
    quad(-HALF, 0, HALF, WIDE, '#2f6fc4');
    quad(-KITCHEN, 0, KITCHEN, WIDE, '#e08a4a');
    g.strokeStyle = '#fff'; g.lineWidth = 7; g.lineCap = 'round';
    for (const x of [-HALF, -KITCHEN, KITCHEN, HALF]) rule(x, 0, x, WIDE);
    rule(-HALF, 0, HALF, 0); rule(-HALF, WIDE, HALF, WIDE); rule(-HALF, 200, -KITCHEN, 200); rule(KITCHEN, 200, HALF, 200);
    g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '26px "Lilita One", sans-serif'; g.textAlign = 'center';
    for (const x of [-100, 100]) g.fillText('Kitchen', ...at(x, 372));
    // the net runs away from you
    const net = (h, z) => at(0, z, h);
    g.fillStyle = 'rgba(20,28,44,.45)'; g.beginPath(); [net(0, -15), net(NET, -15), net(NET, WIDE + 15), net(0, WIDE + 15)].forEach((q) => g.lineTo(...q)); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5;
    g.beginPath(); for (let z = -15; z < WIDE + 15; z += 16) { g.moveTo(...net(0, z)); g.lineTo(...net(NET, z)); } for (let h = 16; h < NET; h += 16) { g.moveTo(...net(h, -15)); g.lineTo(...net(h, WIDE + 15)); } g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); g.moveTo(...net(NET, -15)); g.lineTo(...net(NET, WIDE + 15)); g.stroke();
    g.strokeStyle = '#26324a'; g.lineWidth = 10; for (const z of [-15, WIDE + 15]) { g.beginPath(); g.moveTo(...net(0, z)); g.lineTo(...net(NET + 6, z)); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '28px Outfit, sans-serif'; g.fillText('Tap to swing     ⬆️ Flick up: lob     ⬇️ Flick down: dink', 800, 832);
  }
  const shadow = (g, x, z, r, a) => { const [sx, sy] = at(x, z); g.globalAlpha = a; g.drawImage(shape('court shadow', 80, 80, (q) => { q.beginPath(); q.arc(40, 40, 40, 0, 7); q.fill(); }), sx - r, sy - r * 0.3, r * 2, r * 0.6); g.globalAlpha = 1; };
  const limb = (g, key, w, h, x, y, turn, paint) => { // hangs down from x, y
    g.save(); g.translate(x, y); g.rotate(turn); g.drawImage(shape(key, w, h, paint), -w / 2, -w / 4, w, h); g.restore();
  };
  function person(g, p) {
    const P = m.players[p], f = moods[p], who = sides[p], look = lookOf(who), k = zoom(P.z), dir = face(p);
    const hop = f.hop > 0 ? Math.abs(Math.sin(f.hop * 9)) * 34 : f.step ? Math.abs(Math.sin(f.step)) * 7 : 0;
    const [x, y] = at(P.x, P.z);
    shadow(g, P.x, P.z, 66 * k, 0.28);
    g.save();
    g.translate(x, y - hop * k);
    g.scale(k * look.size, k * look.size);
    const stride = f.step ? Math.sin(f.step) * 0.65 : 0;
    for (const e of [-1, 1]) limb(g, `leg ${who}`, 44, 78, e * 23, -66, e * stride - e * 0.04, (q) => { q.fillStyle = look.legs; roundRect(q, 9, 0, 26, 64, 12); q.fillStyle = '#fff'; roundRect(q, 5, 58, 34, 18, 9); });
    const arm = (key, side, turn, paddle) => limb(g, `${key} ${who}`, 70, 170, side * 50, -146, turn, (q) => {
      if (paddle) { q.fillStyle = '#2b3040'; roundRect(q, 30, 78, 10, 36, 4); q.fillStyle = look.paddle; roundRect(q, 8, 104, 54, 62, 20); q.strokeStyle = '#fff'; q.lineWidth = 4; q.stroke(); }
      q.fillStyle = look.sleeve; roundRect(q, 22, 6, 26, 66, 13);
      q.fillStyle = look.skin; q.beginPath(); q.arc(35, 76, 13, 0, 7); q.fill();
    });
    arm('free arm', -dir, dir * (0.35 + stride * 0.5 + (f.hop > 0 ? 2.2 : 0)));
    g.rotate(Math.max(-0.1, Math.min(0.1, P.vx / 6000)));
    g.drawImage(art[`${who} body`], -62, -162, 124, 107);
    // The paddle comes from low behind to high in front: pickleball is hit underhand.
    const turn = f.swing > 0 ? 0.9 - 3.1 * Math.sin((1 - f.swing) * Math.PI * 0.62) : -0.75 + (f.hop > 0 ? -1.6 : 0);
    arm('arm', dir, dir * turn, true);
    const bob = Math.sin(performance.now() / 260 + p * 2) * 2.5, squash = 1 + f.swing * 0.06;
    g.translate(0, -146 + bob);
    g.rotate(Math.sin(f.step) * 0.05 + (f.now === 'dizzy' ? Math.sin(performance.now() / 110) * 0.16 : 0));
    g.drawImage(art[`${who} ${f.now}`] || art[`${who} smile`], -HEAD * squash / 2, -HEAD * 1.125 / squash, HEAD * squash, HEAD * 1.125 / squash);
    g.restore();
  }
  function ball(g) {
    const b = m.ball, k = zoom(b.z), [x, y] = at(b.x, b.z, b.h + 12);
    shadow(g, b.x, b.z, 17, 0.4);
    trail.forEach(([tx, tz, th], i) => { const [qx, qy] = at(tx, tz, th + 12); g.globalAlpha = i / trail.length * 0.35; drawDisc(g, '#f6ff8a', qx, qy, 15 * i / trail.length); });
    g.globalAlpha = 1;
    if ((!solo && (m.ready(0) || m.ready(1))) || m.ready(0)) { g.globalAlpha = 0.8; g.drawImage(shape('now ring', 90, 90, (q) => { q.strokeStyle = '#fff'; q.lineWidth = 7; q.beginPath(); q.arc(45, 45, 38, 0, 7); q.stroke(); }), x - 40, y - 40, 80, 80); g.globalAlpha = 1; }
    const r = 17 * k;
    g.drawImage(shape('pickleball', 40, 40, (q) => { q.fillStyle = '#e6f23c'; q.beginPath(); q.arc(20, 20, 19, 0, 7); q.fill(); q.fillStyle = '#8a9416'; for (const [dx, dy] of [[13, 13], [25, 11], [20, 21], [30, 22], [11, 25], [22, 31]]) { q.beginPath(); q.arc(dx, dy, 2.6, 0, 7); q.fill(); } }), x - r, y - r, r * 2, r * 2);
  }
  function draw(g) {
    const order = [0, 1].map((p) => [m.players[p].z, () => person(g, p)]);
    order.push([m.ball.z + 1, () => ball(g)]);
    order.sort((a, b) => a[0] - b[0]).forEach(([, paint]) => paint());
    const server = [0, 1].find((p) => m.serving(p) && !(solo && p));
    if (server !== undefined) {
      const [x, y] = head(server), w = 230, img = shape('tap to serve', w, 60, (q) => { q.fillStyle = '#ffe45c'; roundRect(q, 0, 0, w, 60, 30); q.fillStyle = '#26324a'; q.font = '32px "Lilita One", Outfit, sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('Tap to serve!', w / 2, 31); });
      g.drawImage(img, Math.max(10, Math.min(s.w - w - 10, x - w / 2)), Math.max(6, y - 150 + Math.sin(performance.now() / 200) * 6), w, 60);
    }
  }
}
