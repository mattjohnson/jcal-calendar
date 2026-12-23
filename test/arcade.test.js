import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as ttt from '../public/js/arcade/tictactoe-rules.js';
import * as sol from '../public/js/arcade/solitaire-rules.js';
import * as chess from '../public/js/arcade/chess-rules.js';
import * as pickle from '../public/js/arcade/pickleball-rules.js';
import * as robots from '../public/js/arcade/robots-rules.js';
import { question } from '../public/js/arcade/flash-rules.js';
import { WORDS } from '../public/js/arcade/words.js';
import * as doodle from '../public/js/arcade/doodle-rules.js';
import { PIECES, BEACHES, layout } from '../public/js/arcade/otter-beaches.js';
import { GAMES } from '../public/js/arcade/games.js';
import * as states from '../public/js/arcade/states-data.js';
import * as world from '../public/js/arcade/world-data.js';
import { FAMILY, avatar, remember } from '../public/js/arcade/family.js';
import { GUESTS } from '../public/js/arcade/cast.js';
import { bust, look, portrait, torso } from '../public/js/arcade/people.js';
import { CHOICES, isFace, randomFace, withChoice } from '../public/js/arcade/looks.js';

const seeded = (s) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };

test('tic-tac-toe: vanishing drops the oldest piece, and Hard at its best never loses', () => {
  let g = ttt.newGame();
  for (const i of [0, 3, 1, 4, 5, 8, 6]) g = ttt.play(g, i, true);
  assert.deepEqual(g.q[0], [1, 5, 6]);
  assert.ok(ttt.free(g).includes(0));
  const r = seeded(7), best = () => r() * 0.9; // under Hard's 0.92: no slips
  for (let n = 0; n < 15; n++) {
    let g = ttt.newGame(n % 2);
    while (ttt.free(g).length && !g.q.some(ttt.winLine)) {
      const moves = ttt.free(g);
      g = ttt.play(g, g.turn ? ttt.computerMove(g, 'hard', false, best) : moves[Math.floor(r() * moves.length)]);
    }
    assert.ok(!ttt.winLine(g.q[0]));
  }
});

test('solitaire: the rules, and every Easy deal can be won', () => {
  const g = { s: [], w: [0], f0: [], f1: [], f2: [], f3: [], t0: [30, 12], t1: [24], t2: [], t3: [10], t4: [], t5: [], t6: [], up: { t0: 1, t1: 1, t2: 0, t3: 1, t4: 0, t5: 0, t6: 0 } };
  assert.ok(sol.legal(g, 'w', 1, 'f0')); // an ace
  assert.ok(sol.legal(g, 't1', 1, 't0')); // red queen on black king
  assert.ok(!sol.legal(g, 't3', 1, 't0')); // black jack on black king
  assert.ok(sol.legal(g, 't0', 1, 't2') && !sol.legal(g, 't1', 1, 't2')); // only kings on an empty column
  assert.ok(!sol.legal(g, 't0', 2, 't2')); // a face-down card stays
  const next = sol.move(g, 't0', 1, 't2');
  assert.deepEqual([next.t0, next.up.t0, next.t2, next.up.t2], [[30], 1, [12], 1]);
  assert.deepEqual(g.t0, [30, 12]); // undo relies on the old game being untouched
  const r = seeded(3);
  for (let i = 0; i < 5; i++) {
    const e = sol.easyDeal(r);
    assert.ok(sol.hintsWin(e));
    assert.equal(new Set(Object.values(e).filter(Array.isArray).flat()).size, 52);
  }
  let d = sol.deal(r);
  const stock = [...d.s];
  while (d.s.length) d = sol.draw(d, 3);
  assert.deepEqual(sol.draw(d, 3).s, stock); // going round keeps the order
});

// Known move counts (chessprogramming.org/Perft_Results): castling, en passant, promotion and pins all have to be right.
const perft = (g, d) => (d ? chess.legalMoves(g).reduce((n, m) => n + perft(chess.play(g, m), d - 1), 0) : 1);
test('chess: move counts match the published ones', () => {
  assert.equal(perft(chess.newGame(), 3), 8902);
  assert.equal(perft(chess.fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'), 3), 97862);
  assert.equal(perft(chess.fromFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'), 4), 43238);
  assert.equal(perft(chess.fromFen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1'), 3), 9467);
});
test('chess: endings, and the computer finds mates and free pieces', () => {
  assert.equal(chess.result(chess.fromFen('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')), 'checkmate');
  assert.equal(chess.result(chess.fromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')), 'stalemate');
  assert.equal(chess.result(chess.fromFen('7k/8/6K1/8/8/8/8/6N1 b - - 0 1')), 'material');
  const g = chess.newGame(), key = chess.positionKey(g);
  assert.equal(chess.result(g, [key, key]), null);
  assert.equal(chess.result(g, [key, key, key]), 'repeat');
  const backRank = chess.fromFen('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
  assert.equal(chess.result(chess.play(backRank, chess.computerMove(backRank, 'hard', { ms: 300 }))), 'checkmate');
  const hanging = chess.computerMove(chess.fromFen('4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1'), 'hard', { ms: 300 });
  assert.deepEqual([hanging.from, hanging.to], [36, 27]);
});

test('pickleball: whole matches end on a fair score, serves land in the right box, and the serve and return must bounce', () => {
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const mode of ['easy', 'medium', 'hard']) for (let n = 0; n < 15; n++) {
    let hits = 0, serve = null, unbounced = 0;
    const m = pickle.match(mode, { bots: [true, true], first: n % 2, random, say: (e, p, d) => {
      if (e === 'hit') { hits = d.serving ? 1 : hits + 1; if (d.serving) serve = p; if (hits <= 3 && hits > 1 && !landed) unbounced++; landed = false; }
      if (e === 'bounce') {
        if (serve !== null && hits === 1 && !landed) { // over the kitchen, and diagonally across
          const { x, z } = m.ball, right = m.score[serve] % 2 === 0;
          assert.ok(x * pickle.face(serve) > pickle.KITCHEN && x * pickle.face(serve) <= pickle.HALF + 8, `serve landed at ${x}`);
          assert.equal(z < 200, right === (serve === 0));
        }
        landed = true;
      }
    } });
    let landed = false, t = 0;
    while (m.phase !== 'over' && t++ < 100_000) m.update(1 / 60);
    assert.ok(pickle.won(m.score), `${mode} ended ${m.score}`);
    assert.equal(unbounced, 0);
  }
});
test('pickleball: an early swing is only a reminder, and a missed serve loses the point', () => {
  const heard = [], m = pickle.match('2p', { bots: [false, false], first: 0, random: () => 0.5, say: (e, p, d) => heard.push([e, p, d]) });
  while (!m.serving(0)) m.update(1 / 60);
  m.swing(1);
  assert.equal(m.phase, 'serve'); // only the server can start
  m.swing(0);
  while (!m.bounced) { m.update(1 / 60); m.swing(1); if (m.shots > 1) break; }
  assert.equal(m.shots, 1);
  while (m.phase === 'rally') m.update(1 / 60);
  assert.deepEqual([m.score, heard.find(([e]) => e === 'point')], [[1, 0], ['point', 0, 'ace']]);
});
test('pickleball and the robots survive a frame that takes no time, or less', () => {
  for (const m of [pickle.match('easy'), robots.fight('easy')]) for (const dt of [0, -0.01, -1]) m.update(dt); // this once never came back
});
test('robots: a block stops a jab, an uppercut goes through it, and a jab interrupts an uppercut', () => {
  const ready = () => { const m = robots.fight('2p'); while (m.phase !== 'fight') m.update(1 / 60); return m; };
  const run = (m, s) => { for (let t = 0; t < s; t += 1 / 60) m.update(1 / 60); };
  let m = ready();
  m.guard(1, true); m.update(1 / 60); m.press(0, 'jab'); run(m, 0.2);
  assert.equal(m.bots[1].neck, 0);
  m = ready();
  m.guard(1, true); m.update(1 / 60); m.press(0, 'upper'); run(m, 0.5);
  assert.ok(m.bots[1].neck > 0);
  m = ready();
  m.press(0, 'upper'); run(m, 0.1); m.press(1, 'jab'); run(m, 0.6);
  assert.deepEqual([m.bots[1].neck, m.bots[0].neck > 0], [0, true]);
});
test('robots: computer matches always finish', () => {
  for (const mode of ['easy', 'medium', 'hard']) for (let n = 0; n < 10; n++) {
    const m = robots.fight(mode, { bots: [true, true], random: seeded(n + 1) });
    for (let t = 0; m.phase !== 'over' && t < 60_000; t++) m.update(1 / 60);
    assert.equal(Math.max(...m.score), robots.TO);
  }
});
test('family: everyone has a face and a name the leaderboard accepts', () => {
  for (const { name } of FAMILY) assert.ok(name.length <= 12 && avatar(name.toUpperCase()).startsWith('<svg'));
  assert.equal(avatar('Someone else'), '');
});
test('every arcade file finds what it imports', async () => {
  const dir = new URL('../public/js/arcade/', import.meta.url);
  for (const file of readdirSync(dir)) {
    const code = readFileSync(new URL(file, dir), 'utf8');
    for (const [, names, from] of code.matchAll(/^import \{([^}]+)\} from '(\.[^']+)';/gm)) {
      const there = readFileSync(new URL(from, new URL(file, dir)), 'utf8');
      const exported = new Set([...there.matchAll(/^export (?:async )?(?:const|let|function\*?|class) ([\w$]+)/gm)].map((m) => m[1]));
      for (const [, list] of there.matchAll(/^export (?:const|let) (.+)/gm)) for (const m of list.matchAll(/(?:^|, )([\w$]+) = /g)) exported.add(m[1]);
      for (const [, list] of there.matchAll(/^export \{([^}]+)\}/gm)) list.split(',').forEach((n) => exported.add(n.trim()));
      for (const name of names.split(',').map((n) => n.trim().split(' as ')[0])) assert.ok(exported.has(name), `${file}: ${name} from ${from}`);
    }
  }
});
test('faces people make: every choice draws, and nothing else counts as one', () => {
  Object.values(CHOICES).forEach((list, i) => list.forEach((_, n) => { const code = withChoice('f:00000', i, n); assert.ok(isFace(code) && !/undefined|NaN/.test(bust(code, 'smile') + torso(code) + JSON.stringify(look(code)))); }));
  for (let i = 0; i < 50; i++) assert.ok(isFace(randomFace()));
  for (const bad of ['🦄', 'f:9', 'f:90000', 'f:000000', undefined]) assert.ok(!isFace(bad), String(bad));
  for (const g of GUESTS) assert.ok(portrait(g, 'grit').startsWith('<svg'));
  remember([{ name: 'Zed', emoji: 'f:12345' }, null]);
  assert.equal(avatar('zed'), bust('f:12345', 'smile'));
  remember([{ name: 'Zed', emoji: '🦄' }]);
  assert.equal(avatar('Zed'), '');
});

test('flash cards: the answer is right and is one of four different choices', () => {
  const r = seeded(5), sums = { '+': (a, b) => a + b, '−': (a, b) => a - b, '×': (a, b) => a * b, '÷': (a, b) => a / b };
  for (const [mode] of GAMES.find((g) => g.id === 'flash').modes) for (let i = 0; i < 300; i++) {
    const { ask, answer, choices, clock } = question(mode, r);
    assert.equal(new Set(choices).size, 4);
    assert.ok(choices.includes(answer) && choices.every((c) => !c.startsWith('-')));
    if (clock) { assert.equal(answer, `${clock[0]}:${String(clock[1]).padStart(2, '0')}`); continue; }
    const [a, op, b] = ask.split(' ');
    assert.equal(String(sums[op](+a, +b)), answer);
  }
});
test('words: plain letters, a picture and a clue, enough for a game, none twice', () => {
  const all = Object.values(WORDS).flat();
  for (const [word, emoji, clue] of all) assert.ok(/^[A-Z]{3,10}$/.test(word) && emoji && clue, word);
  assert.equal(new Set(all.map(([w]) => w)).size, all.length);
  for (const list of Object.values(WORDS)) assert.ok(list.length >= 8);
});
test('maps: all 50 states, and every place has a shape', () => {
  assert.equal(states.PLACES.filter(([, capital]) => capital).length, 50);
  assert.deepEqual(states.PLACES.find(([n]) => n === 'Ohio')[1], 'Columbus');
  for (const [name, , d] of [...states.PLACES, ...world.PLACES]) assert.match(d, /^M[-\d. LMZ]+Z$/, name);
});
test('otter: every piece of beach is whole, and every beach ends', () => {
  for (const [name, rows] of Object.entries(PIECES)) assert.ok(rows.length === 8 && rows.every((r) => /^[#=~so*Ocgbujmf.]{16}$/.test(r)), name);
  for (const b of BEACHES) assert.equal(layout(b).join('').split('f').length, 2);
});
test('arcade: the server takes every game and level as a board name', () => {
  assert.equal(new Set(GAMES.map((g) => g.id)).size, GAMES.length);
  for (const g of GAMES) for (const [mode] of g.modes) assert.match(`${g.id}-${mode}`, /^[a-z0-9]{1,20}-[a-z0-9]{1,20}$/);
});
test('doodle duel: every word comes up once before any comes back', () => {
  for (const level of Object.values(doodle.DOODLES)) for (const kind of Object.keys(doodle.KINDS)) {
    const words = level[kind], deal = doodle.dealer(words);
    for (let round = 0; round < 2; round++) assert.equal(new Set(words.map(deal)).size, words.length, kind);
  }
});
test('doodle duel: a guess moves you and you go again, a miss passes the turn, and nobody runs off the end', () => {
  const g = doodle.next(doodle.newGame(), 4);
  assert.deepEqual(g, { at: [4, 0], turn: 0 });
  assert.deepEqual(doodle.next(g), { at: [4, 0], turn: 1 });
  assert.deepEqual(doodle.next({ at: [4, 22], turn: 1 }, 6), { at: [4, doodle.FINISH], turn: 1 });
});
test('steering: it goes while a finger or key is held and stops when let go, and another finger can tap', async () => {
  const keys = {}, said = [];
  Object.assign(globalThis, { localStorage: { getItem: () => null }, matchMedia: () => ({}), removeEventListener() {}, addEventListener: (type, f) => { keys[type] = f; } });
  const { steering } = await import('../public/js/arcade/fx.js');
  const s = steering({ onStop() {} }, { turn: (d) => said.push(d), stop: () => said.push('stop'), tap: () => said.push('tap') });
  s.down(100, 100, 1); s.move(180, 100, 1);
  s.down(900, 500, 2); s.up(900, 500, 2);
  assert.deepEqual(said.splice(0), ['right', 'tap']); // still going
  s.up(180, 100, 1);
  assert.deepEqual(said.splice(0), ['stop']);
  const key = (type, k) => keys[type]({ type, key: k, preventDefault() {} });
  key('keydown', 'ArrowRight'); key('keydown', 'ArrowUp'); key('keyup', 'ArrowUp'); key('keyup', 'ArrowRight');
  assert.deepEqual(said, ['right', 'up', 'right', 'stop']);
});
// The canvas games on a stand-in page. Each level is left alone, and must end by itself, and then played with random fingers.
const CANVAS = ['maze', 'picnic', 'comet', 'snail', 'sky', 'otter', 'treehouse', 'reef', 'train', 'pancake', 'penguin', 'yarn', 'muffin', 'cookies', 'roller', 'parade', 'owls', 'badger'];
for (const id of CANVAS) test(`${id}: every level ends when nobody plays, and random play never breaks it`, async () => {
  const anything = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : anything), set: () => true, apply: () => anything });
  let frame, now = 0;
  const seen = {
    localStorage: { getItem: () => null }, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false }), devicePixelRatio: 1,
    document: { createElement: () => ({ style: {}, getContext: () => anything, getBoundingClientRect: () => ({ left: 0, top: 0 }) }) },
    getComputedStyle: () => ({ paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0 }), requestAnimationFrame: (f) => { frame = f; return 1; },
    ResizeObserver: class { constructor(f) { this.f = f; } observe() { this.f(); } },
  };
  Object.assign(globalThis, seen);
  const { now: clock } = performance, { random } = Math;
  performance.now = () => now;
  Math.random = seeded(11);
  try {
    const { start } = await import(`../public/js/arcade/${id}.js`);
    for (const [mode] of GAMES.find((g) => g.id === id).modes) for (const played of [false, true]) {
      if (!played && (['roller', 'otter'].includes(id) || mode === '2p')) continue; // these wait for people, however long
      let result = null, timers = [];
      const ctx = { mode, hud() {}, onStop() {}, name: (p, other) => other, tag: (p, other) => other, later: (f, ms) => timers.push({ f, at: now + ms }), finish(r) { this.over = true; result = r; } };
      const root = { append() {}, insertAdjacentHTML() {}, querySelector: () => ({ dataset: {} }), clientWidth: 1600, clientHeight: 860, setPointerCapture() {} };
      const finger = (type, x, y) => root[`onpointer${type}`]({ clientX: x, clientY: y, pointerId: 1, target: { closest: () => null } });
      start(root, ctx);
      let x = 800, y = 700, down = false;
      for (let n = 0; !result && n < (played && id !== 'roller' ? 60 * 60 : 60 * 900); n++) {
        if (played && n % 3 === 0) {
          if (!down) { x = Math.random() * 1600; y = Math.random() * 860; finger('down', x, y); down = true; } else if (Math.random() < 0.3) { finger('up', x, y); down = false; } else { x += Math.random() * 300 - 150; y += Math.random() * 300 - 190; finger('move', x, y); }
        }
        frame(now += 1000 / 60);
        const due = timers.filter((t) => t.at <= now);
        timers = timers.filter((t) => t.at > now);
        due.forEach((t) => t.f());
      }
      if (played && !result && id !== 'roller') continue; // still going after a minute
      assert.ok(result, `${mode} never ended`);
      assert.ok(result.win || result.lost || result.text || Number.isInteger(result.score), mode);
      if ('score' in result) assert.ok(Number.isInteger(result.score) && result.score >= 0, `${mode} scored ${result.score}`);
    }
  } finally { performance.now = clock; Math.random = random; }
});
