// Robot Rumble: punches, blocks and the computer's robot. No page code, for the tests.
// Hits stretch a robot's neck; at 100 its head pops off and the other one wins the round.
export const TO = 3;
export const MOVES = { jab: { hit: 0.11, end: 0.28, dmg: 9, cost: 17 }, upper: { hit: 0.44, end: 0.76, dmg: 25, cost: 30 } };
// think: seconds between ideas. guard: how often it covers up. counter: how often it answers an uppercut or a blocked jab with a jab.
const SKILL = { easy: { think: 0.8, guard: 0.15, counter: 0.1 }, medium: { think: 0.4, guard: 0.45, counter: 0.5 }, hard: { think: 0.22, guard: 0.6, counter: 0.9 } };

export function fight(mode, { bots = [false, mode !== '2p'], random = Math.random, say = () => {} } = {}) {
  const K = SKILL[mode] || SKILL.medium;
  const fresh = () => ({ neck: 0, energy: 100, act: null, t: 0, done: false, arm: 0, stun: 0, want: false, block: false, next: null, calm: 0, idea: 0.6, cover: 0, counter: null });
  const m = { score: [0, 0], phase: 'ready', wait: 1.6, round: 0, bots: [fresh(), fresh()] };

  m.press = (p, move) => {
    const B = m.bots[p];
    if (m.phase !== 'fight') return;
    if (B.act || B.stun > 0) { B.next = { move, t: 0.16 }; return; } // a touch early still counts
    if (B.energy < MOVES[move].cost) return void say('tired', p);
    B.energy -= MOVES[move].cost;
    B.block = false;
    Object.assign(B, { act: move, t: 0, done: false, arm: 1 - B.arm, next: null });
    say('swing', p, move);
    const O = m.bots[1 - p];
    if (bots[1 - p] && move === 'upper' && random() < K.counter) O.counter = 0.12 + random() * 0.12;
  };
  m.guard = (p, on) => { m.bots[p].want = on; };

  function land(p) {
    const B = m.bots[p], O = m.bots[1 - p], jab = B.act === 'jab';
    B.done = true;
    if (O.block && jab) { B.act = null; B.stun = 0.42; if (bots[1 - p] && random() < K.counter) O.counter = 0.04; return void say('block', 1 - p); }
    const caught = !!O.act && !O.done; // hit in the middle of a punch: it hurts more, and the punch is lost
    const dmg = MOVES[B.act].dmg * (O.block ? 0.6 : caught ? 1.5 : 1) * Math.max(1, m.round / 25); // a long round gets rougher, so it ends
    O.neck = Math.min(100, O.neck + dmg);
    O.calm = 1.8;
    if (caught || !jab) { O.act = null; O.next = null; }
    O.stun = jab ? 0.08 : 0.38;
    O.block = false;
    if (O.neck < 100) return void say('hit', p, { move: B.act, caught });
    m.score[p]++;
    m.phase = m.score[p] >= TO ? 'over' : 'down';
    m.wait = 2.6;
    m.loser = 1 - p;
    say('pop', p);
  }
  function think(p, dt) {
    const B = m.bots[p], O = m.bots[1 - p];
    if (B.counter !== null && (B.counter -= dt) <= 0) { B.counter = null; m.guard(p, false); m.press(p, 'jab'); }
    if (B.cover > 0 && (B.cover -= dt) <= 0) m.guard(p, false);
    if ((B.idea -= dt) > 0 || B.act || B.stun > 0) return;
    B.idea = K.think * (0.6 + random() * 0.8);
    if (B.cover > 0) return;
    if (random() < K.guard + (B.neck > 65 ? 0.12 : 0)) { B.cover = 0.35 + random() * 0.5; return m.guard(p, true); }
    if (B.energy < 30) return;
    m.press(p, random() < (O.block || O.energy < 17 || O.stun > 0.2 ? 0.7 : 0.15) ? 'upper' : 'jab');
  }
  function step(dt) {
    m.wait -= dt;
    m.round = m.phase === 'fight' ? m.round + dt : 0;
    if (m.phase === 'ready' && m.wait <= 0) { m.phase = 'fight'; say('bell'); }
    if (m.phase === 'down' && m.wait <= 0) { const want = m.bots.map((b) => b.want); m.bots = [fresh(), fresh()]; m.bots.forEach((b, p) => { b.want = !bots[p] && want[p]; }); m.phase = 'ready'; m.wait = 1; say('round'); }
    [0, 1].forEach((p) => {
      const B = m.bots[p];
      B.stun = Math.max(0, B.stun - dt);
      if (B.act) {
        B.t += dt;
        if (!B.done && B.t >= MOVES[B.act].hit && m.phase === 'fight') land(p);
        if (B.act && B.t >= MOVES[B.act].end) B.act = null;
      }
      if (m.phase !== 'fight') { B.block = false; return; }
      B.block = B.want && !B.act && !B.stun && B.energy > 0;
      B.energy = Math.max(0, Math.min(100, B.energy + (B.block ? -5 : B.act ? 0 : 26) * dt));
      if ((B.calm -= dt) < 0) B.neck = Math.max(0, B.neck - 5 * dt); // the neck settles when nobody hits it
      if (B.next && (B.next.t -= dt) <= 0) B.next = null;
      if (B.next && !B.act && !B.stun) m.press(p, B.next.move);
      if (bots[p]) think(p, dt);
    });
  }
  m.update = (dt) => { const n = Math.ceil(dt * 120); for (let i = 0; i < n; i++) step(dt / n); };
  return m;
}
