// Chess rules and computer player, no DOM. Squares are 0 (a8) to 63 (h1). Pieces: 1-6 = pawn, knight, bishop, rook,
// queen, king; white positive, black negative. castle bits: 1 white king side, 2 white queen side, 4 and 8 black's.
const [P, N, B, R, Q, K] = [1, 2, 3, 4, 5, 6];
const LETTERS = '.pnbrqk';

export function fromFen(fen) {
  const [rows, turn, castle, ep, half] = fen.split(' ');
  const b = [];
  for (const c of rows.replaceAll('/', '')) {
    if (c >= '1' && c <= '8') for (let i = 0; i < +c; i++) b.push(0);
    else b.push(LETTERS.indexOf(c.toLowerCase()) * (c < 'a' ? 1 : -1));
  }
  return { b, turn: turn === 'w' ? 1 : -1, castle: ['K', 'Q', 'k', 'q'].reduce((n, c, i) => n | (castle.includes(c) ? 1 << i : 0), 0),
    ep: ep === '-' ? -1 : (8 - ep[1]) * 8 + ep.charCodeAt(0) - 97, half: +half || 0 };
}
export const newGame = () => fromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');

const STEPS = { [N]: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]], [B]: [[1, 1], [1, -1], [-1, 1], [-1, -1]], [R]: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
STEPS[Q] = STEPS[K] = [...STEPS[B], ...STEPS[R]];
// RAYS[piece][square]: a list of paths, each the squares passed in order.
const RAYS = {};
for (const p of [N, B, R, Q, K]) {
  RAYS[p] = Array.from({ length: 64 }, (_, sq) => STEPS[p].map(([dx, dy]) => {
    const path = [];
    for (let x = sq % 8 + dx, y = (sq >> 3) + dy; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx, y += dy) {
      path.push(y * 8 + x);
      if (p === N || p === K) break;
    }
    return path;
  }).filter((path) => path.length));
}

export function attacked(b, sq, by) {
  const x = sq % 8, row = sq + 8 * by; // a white pawn attacks upward, so it stands one row below
  if (row >= 0 && row < 64 && ((x > 0 && b[row - 1] === P * by) || (x < 7 && b[row + 1] === P * by))) return true;
  for (const [sq2] of RAYS[N][sq]) if (b[sq2] === N * by) return true;
  for (const [sq2] of RAYS[K][sq]) if (b[sq2] === K * by) return true;
  for (const slider of [B, R]) {
    for (const path of RAYS[slider][sq]) for (const s of path) {
      if (!b[s]) continue;
      if (b[s] === slider * by || b[s] === Q * by) return true;
      break;
    }
  }
  return false;
}
export const inCheck = (g, side = g.turn) => attacked(g.b, g.b.indexOf(K * side), -side);

// Every move, including ones that leave the king in check.
function pseudo({ b, turn, castle, ep }, capturesOnly) {
  const out = [];
  const pawn = (from, to) => {
    if (to < 8 || to > 55) for (const promo of [Q, N, R, B]) out.push({ from, to, promo });
    else out.push({ from, to });
  };
  for (let from = 0; from < 64; from++) {
    const p = b[from] * turn;
    if (p <= 0) continue;
    if (p === P) {
      const x = from % 8, one = from - 8 * turn;
      if (!b[one] && (!capturesOnly || one < 8 || one > 55)) {
        pawn(from, one);
        if (!capturesOnly && (from >> 3) === (turn > 0 ? 6 : 1) && !b[one - 8 * turn]) out.push({ from, to: one - 8 * turn });
      }
      if (x > 0 && (b[one - 1] * turn < 0 || one - 1 === ep)) pawn(from, one - 1);
      if (x < 7 && (b[one + 1] * turn < 0 || one + 1 === ep)) pawn(from, one + 1);
      continue;
    }
    for (const path of RAYS[p][from]) for (const to of path) {
      if (b[to] * turn > 0) break;
      if (b[to] || !capturesOnly) out.push({ from, to });
      if (b[to]) break;
    }
    if (p === K && !capturesOnly) {
      const rights = turn > 0 ? castle : castle >> 2;
      if (rights && !attacked(b, from, -turn)) {
        if (rights & 1 && !b[from + 1] && !b[from + 2] && !attacked(b, from + 1, -turn)) out.push({ from, to: from + 2 });
        if (rights & 2 && !b[from - 1] && !b[from - 2] && !b[from - 3] && !attacked(b, from - 1, -turn)) out.push({ from, to: from - 2 });
      }
    }
  }
  return out;
}

const RIGHTS = { 63: 1, 56: 2, 60: 3, 7: 4, 0: 8, 4: 12 }; // moving from or to these squares ends those castling rights
export function play(g, { from, to, promo }) {
  const b = g.b.slice(), p = Math.abs(b[from]);
  let ep = -1;
  const half = p === P || b[to] ? 0 : g.half + 1;
  if (p === P) {
    if (to === g.ep) b[to + 8 * g.turn] = 0;
    if (Math.abs(to - from) === 16) ep = (from + to) / 2;
  }
  if (p === K && Math.abs(to - from) === 2) {
    const [rookFrom, rookTo] = to > from ? [to + 1, to - 1] : [to - 2, to + 1];
    b[rookTo] = b[rookFrom];
    b[rookFrom] = 0;
  }
  b[to] = promo ? promo * g.turn : b[from];
  b[from] = 0;
  return { b, turn: -g.turn, castle: g.castle & ~(RIGHTS[from] | RIGHTS[to]), ep, half };
}

export const legalMoves = (g) => pseudo(g).filter((m) => !inCheck(play(g, m), g.turn));

// The same position for threefold repetition.
export const positionKey = (g) => `${g.b}|${g.turn}|${g.castle}|${g.ep}`;

// null while the game goes on; seen: the positionKeys so far, this one included.
export function result(g, seen = []) {
  if (!legalMoves(g).length) return inCheck(g) ? 'checkmate' : 'stalemate';
  if (g.half >= 100) return 'fifty';
  const key = positionKey(g);
  if (seen.filter((k) => k === key).length >= 3) return 'repeat';
  const left = g.b.filter((p) => p && Math.abs(p) !== K).map(Math.abs);
  return !left.length || (left.length === 1 && (left[0] === N || left[0] === B)) ? 'material' : null;
}

/* ---------- computer player ---------- */
export const VALUE = [0, 100, 320, 330, 500, 900, 0];
const center = (sq) => 3.5 - Math.max(Math.abs(sq % 8 - 3.5), Math.abs((sq >> 3) - 3.5)); // 0 at the edge, 3 in the middle
const PLACE = Array.from({ length: 7 }, (_, p) => Array.from({ length: 64 }, (_, sq) => { // white's view; row 0 is the far side
  const row = sq >> 3, x = sq % 8, c = center(sq);
  if (p === P) return (6 - row) * (x > 1 && x < 6 ? 8 : 4) + (row === 1 ? 40 : 0) - (row === 6 && (x === 3 || x === 4) ? 12 : 0);
  if (p === N) return c * 14 - 25;
  if (p === B) return c * 7 - (row === 7 ? 10 : 0);
  if (p === R) return (row === 1 ? 18 : 0) + (row === 7 && (x === 3 || x === 4) ? 6 : 0);
  if (p === Q) return c * 3;
  return 0;
}));
const KING_EARLY = Array.from({ length: 64 }, (_, sq) => (sq >> 3 === 7 ? (sq % 8 === 6 || sq % 8 === 2 ? 30 : sq % 8 === 4 ? 5 : 0) : -25 * (7 - (sq >> 3))));

function evaluate({ b, turn }) {
  let score = 0, big = 0, kings = [0, 0];
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (!p) continue;
    const kind = Math.abs(p), view = p > 0 ? sq : sq ^ 56;
    if (kind === K) { kings[p > 0 ? 0 : 1] = view; continue; }
    if (kind > P) big += VALUE[kind];
    score += (p > 0 ? 1 : -1) * (VALUE[kind] + PLACE[kind][view]);
  }
  const king = big > 2600 ? (sq) => KING_EARLY[sq] : (sq) => center(sq) * 12;
  return turn * (score + king(kings[0]) - king(kings[1]));
}

const MATE = 100000;
const byGain = (b) => {
  const gain = (m) => (b[m.to] ? 10 * VALUE[Math.abs(b[m.to])] - VALUE[Math.abs(b[m.from])] / 10 : 0) + (m.promo ? VALUE[m.promo] : 0);
  return (x, y) => gain(y) - gain(x);
};

function search(g, depth, alpha, beta, ply, clock) {
  if ((++clock.nodes & 1023) === 0 && performance.now() > clock.end) throw clock;
  const check = inCheck(g);
  if (check && ply < 20) depth = Math.max(depth, 1); // never stop looking in the middle of a check
  let best = -MATE + ply;
  if (depth <= 0) {
    best = evaluate(g); // "stand pat": nobody has to capture
    if (best >= beta) return best;
    alpha = Math.max(alpha, best);
  }
  let any = false;
  for (const m of pseudo(g, depth <= 0).sort(byGain(g.b))) {
    const next = play(g, m);
    if (inCheck(next, g.turn)) continue;
    any = true;
    const v = -search(next, depth - 1, -beta, -alpha, ply + 1, clock);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return !any && depth > 0 && !check ? 0 : best; // stalemate
}

// noise: how far off (in hundredths of a pawn) its judgment is; blunder: how often it just plays anything.
const LEVELS = { easy: { depth: 1, noise: 120, blunder: 0.3 }, medium: { depth: 2, noise: 40, blunder: 0.04 }, hard: { depth: 12, noise: 0, blunder: 0, ms: 1500 } };
export function computerMove(g, level, { random = Math.random, ms } = {}) {
  const L = LEVELS[level], moves = legalMoves(g);
  if (random() < L.blunder) return moves[Math.floor(random() * moves.length)];
  let order = moves.map((m) => ({ m, v: random() })).sort((x, y) => x.v - y.v); // shuffled, so games differ
  order.sort((x, y) => byGain(g.b)(x.m, y.m));
  const clock = { nodes: 0, end: performance.now() + (ms ?? L.ms ?? 4000) };
  try {
    for (let depth = 1; depth <= L.depth; depth++) {
      const scored = [];
      let alpha = -Infinity;
      for (const { m } of order) {
        // With noise every score has to be exact; without it, moves worse than the best so far can be cut short.
        const v = -search(play(g, m), depth - 1, -Infinity, L.noise ? Infinity : -alpha, 1, clock);
        scored.push({ m, v: v + (random() - 0.5) * 2 * L.noise });
        alpha = Math.max(alpha, v);
      }
      order = scored.sort((x, y) => y.v - x.v);
      if (Math.abs(order[0].v) > MATE - 100) break;
    }
  } catch (e) {
    if (e !== clock) throw e; // out of time: the last finished depth stands
  }
  return order[0].m;
}
