// Pickleball: the ball's flight, the rules and the computer player. No page code, so the tests can play whole matches.
// x runs along the court with the net at 0, z across it (0 is the far sideline), h is height. Player 0 is on the left.
export const HALF = 540, WIDE = 400, KITCHEN = 172, NET = 80, TO = 7, G = 1500, ARM = 50;
const SPRING = 0.68, DRAG = 0.62;
// pace: how long shots hang. reach: how forgiving a swing is. run: how fast people move. The rest is the computer.
export const LEVELS = {
  easy: { pace: 1.35, reach: 165, run: 680, fault: 0.1, bot: { run: 380, miss: 0.28, sloppy: 0.85 } },
  medium: { pace: 1.12, reach: 130, run: 620, fault: 0.35, bot: { run: 520, miss: 0.09, sloppy: 0.65 } },
  hard: { pace: 0.94, reach: 105, run: 620, fault: 0.5, bot: { run: 630, miss: 0.05, sloppy: 0.4 } },
  '2p': { pace: 1.18, reach: 140, run: 620, fault: 0.3 },
};
export const face = (p) => (p ? -1 : 1); // which way each player hits
export const won = ([a, b]) => Math.max(a, b) >= TO && Math.abs(a - b) >= 2;

// Send the ball to land at `to` after about T seconds, hanging longer if it would otherwise clip the net.
export function launch(b, to, T) {
  for (; ; T *= 1.05) {
    b.vx = (to.x - b.x) / T;
    b.vz = (to.z - b.z) / T;
    b.vh = G * T / 2 - b.h / T;
    const t = -b.x / b.vx;
    if (T > 3 || t <= 0 || t >= T || b.h + b.vh * t - G * t * t / 2 > NET + 18) return;
  }
}
const lands = (b) => { const t = (b.vh + Math.sqrt(b.vh * b.vh + 2 * G * b.h)) / G; return { t, x: b.x + b.vx * t, z: b.z + b.vz * t, v: G * t - b.vh }; };
const inside = (x, z) => Math.abs(x) <= HALF + 8 && z >= -8 && z <= WIDE + 8;

// say(event, player, detail) tells the page what happened. bots: which players the computer plays.
export function match(mode, { bots = [false, mode !== '2p'], first = 0, random = Math.random, say = () => {} } = {}) {
  const L = LEVELS[mode], between = (a, b) => a + random() * (b - a);
  const m = { score: [0, 0], server: first, phase: 'serve', shots: 0, hitter: first, bounced: false, wait: 0, players: [0, 1].map((p) => ({ x: -face(p) * HALF, z: 200, vx: 0, vz: 0, cool: 0, plan: null })), ball: { x: 0, z: 0, h: 60, vx: 0, vz: 0, vh: 0 } };
  let meet = null;

  // An even score serves from the server's right, an odd one from the left, and the receiver waits diagonally across.
  const serveZ = () => ((m.score[m.server] % 2 === 0) === (m.server === 0) ? 300 : 100);
  const spot = (p) => (p === m.server ? { x: -face(p) * (HALF + 45), z: serveZ() } : { x: -face(p) * (HALF - 20), z: WIDE - serveZ() });
  const settled = () => m.players.every((P, p) => Math.hypot(P.x - spot(p).x, P.z - spot(p).z) < 25);
  function newServe() { m.phase = 'serve'; m.shots = 0; m.hitter = m.server; m.bounced = false; m.wait = 1; }

  function point(p, why) {
    m.score[p]++;
    m.server = p;
    m.phase = won(m.score) ? 'over' : 'point';
    m.wait = 2;
    say('point', p, why);
  }
  // Where the receiver should stand: at the top of the bounce, or where it is dropping once that has passed.
  function aimRunner() {
    const b = m.ball;
    if (!m.bounced) { const l = lands(b), t = l.v * SPRING / G; meet = { x: l.x + b.vx * DRAG * t, z: l.z + b.vz * DRAG * t }; return; }
    const t = b.vh > 0 ? b.vh / G : Math.max(0, lands(b).t - 0.12);
    meet = { x: b.x + b.vx * t, z: b.z + b.vz * t };
  }
  function shoot(p, kind, q) {
    const f = face(p), b = m.ball, other = m.players[1 - p], serving = m.phase === 'serve';
    if (kind === 'drive' && !serving && b.h > 135) kind = 'smash';
    const away = other.z > 200 ? between(40, 140) : between(260, 360);
    const to = { x: f * between(...{ drive: [320, 500], smash: [300, 510], lob: [430, 515], dink: [70, 150] }[kind]), z: away * q + between(140, 260) * (1 - q) };
    let T = { drive: 0.82, smash: 0.5, lob: 1.45, dink: 0.85 }[kind];
    if (serving) { to.x = f * between(kind === 'dink' ? 220 : 300, kind === 'dink' ? 280 : 510); to.z = WIDE - serveZ() + between(-70, 70); T = kind === 'lob' ? 1.5 : 1.05; }
    T *= L.pace * (1.22 - 0.27 * q) * Math.max(0.68, 1 - m.shots * 0.015); // long rallies speed up
    T = Math.min(T, 1.5); // any longer and it leaves the top of the screen
    const bad = !serving && q < 0.25 && random() < L.fault;
    if (bad && kind !== 'dink') to.x = f * (HALF + between(50, 130));
    launch(b, to, T);
    if (bad && kind === 'dink') { const t = -b.x / b.vx; b.vh = (NET * 0.4 - b.h + G * t * t / 2) / t; }
    m.phase = 'rally';
    m.shots++;
    m.hitter = p;
    m.bounced = false;
    m.players[p].plan = null;
    if (bots[1 - p]) other.plan = plan(bad && kind !== 'dink');
    aimRunner();
    say('hit', p, { kind, q, serving });
  }
  const plan = (out) => ({ miss: random() < L.bot.miss, leave: out && random() < 1 - L.bot.miss * 3, volley: random() < 0.45, at: between(-1, 1) * L.bot.sloppy * L.reach });
  const offset = (p) => (m.ball.x - m.players[p].x - face(p) * ARM) * face(p); // how far in front of the paddle the ball is
  // The serve and the return must each bounce, and nobody volleys from the kitchen.
  const mayHit = (p) => m.bounced || (m.shots >= 3 && Math.abs(m.players[p].x) >= KITCHEN);

  m.swing = (p, kind = 'drive') => {
    const P = m.players[p], b = m.ball;
    if (P.cool > 0) return;
    if (m.phase === 'serve') { if (p === m.server && settled()) { P.cool = 0.3; shoot(p, kind, 0.8); } return; }
    if (m.phase !== 'rally' || m.hitter === p) return;
    const far = Math.abs(offset(p));
    P.cool = 0.32;
    if (far > L.reach || Math.abs(b.z - P.z) > 100 || b.h > 260) return void say('miss', p);
    if (!mayHit(p)) { P.cool = 0.12; return void say('wait', p, m.shots < 3 ? 'bounce' : 'kitchen'); } // a reminder, not a fault
    shoot(p, kind, 1 - far / L.reach);
  };
  m.ready = (p) => m.phase === 'rally' && m.hitter !== p && mayHit(p) && Math.abs(offset(p)) < L.reach && Math.abs(m.ball.z - m.players[p].z) <= 100 && m.ball.h <= 260;

  function think(p) {
    const P = m.players[p], b = m.ball, d = P.plan;
    if (m.phase === 'serve') { if (p === m.server && m.wait <= 0) m.swing(p, random() < 0.2 ? 'lob' : 'drive'); return; }
    if (!d || d.leave || m.hitter === p || !m.ready(p) || !(m.bounced || d.volley)) return;
    if (offset(p) > d.at && !(m.bounced && b.vh < 0 && b.h < 45)) return;
    if (d.miss) { P.plan = null; P.cool = 0.4; return void say('miss', p); }
    const you = Math.abs(m.players[1 - p].x), r = random();
    m.swing(p, b.h > 135 ? 'drive' : you > 470 && r < 0.4 ? 'dink' : you < 380 && r < 0.3 ? 'lob' : 'drive');
  }
  function walk(p, dt) {
    const P = m.players[p], f = face(p);
    let to = { x: -f * 340, z: 200 };
    if (m.phase === 'serve' || (m.phase === 'point' && m.wait < 0.9)) to = spot(p);
    else if (m.phase !== 'rally') to = P;
    else if (m.hitter !== p) to = { x: meet.x - f * ARM, z: meet.z };
    const x = -f * Math.max(40, Math.min(HALF + 110, -f * to.x)), z = Math.max(-10, Math.min(WIDE + 10, to.z));
    const dx = x - P.x, dz = z - P.z, far = Math.hypot(dx, dz), go = Math.min(far, (m.phase === 'rally' && bots[p] ? L.bot.run : L.run) * dt);
    P.vx = far ? dx / far * go / dt : 0;
    P.vz = far ? dz / far * go / dt : 0;
    P.x += P.vx * dt;
    P.z += P.vz * dt;
    P.cool -= dt;
  }
  function fly(dt) {
    const b = m.ball, was = b.x;
    b.vh -= G * dt;
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.h += b.vh * dt;
    if (was * b.x <= 0 && was !== b.x && b.h < NET && b.z > -20 && b.z < WIDE + 20) {
      b.x = was;
      b.vx *= -0.08;
      if (m.phase === 'rally') point(1 - m.hitter, 'net');
    }
    if (b.h > 0) return;
    b.h = 0;
    const live = m.phase === 'rally';
    if (live && m.bounced) point(m.hitter, m.shots === 1 ? 'ace' : 'twice');
    else if (live && !inside(b.x, b.z)) point(1 - m.hitter, 'out');
    b.vh *= -SPRING;
    b.vx *= DRAG;
    b.vz *= DRAG;
    if (Math.abs(b.vh) > 60) say('bounce', b.x < 0 ? 0 : 1);
    if (live) { m.bounced = true; aimRunner(); }
  }
  m.update = (dt) => {
    const n = Math.ceil(dt * 120), step = dt / n;
    for (let i = 0; i < n; i++) {
      m.wait -= step;
      [0, 1].forEach((p) => walk(p, step));
      if (m.phase === 'serve') { const P = m.players[m.server]; Object.assign(m.ball, { x: P.x + face(m.server) * ARM, z: P.z, h: 75, vx: 0, vz: 0, vh: 0 }); } else {
        const up = m.ball.vh > 0;
        fly(step);
        if (m.phase === 'rally' && m.bounced && up && m.ball.vh <= 0) aimRunner();
      }
      bots.forEach((bot, p) => { if (bot) think(p); });
      if (m.phase === 'point' && m.wait <= 0) newServe();
    }
  };
  m.serving = (p) => m.phase === 'serve' && p === m.server && settled();
  m.wait = 1;
  return m;
}
