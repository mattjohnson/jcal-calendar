// Tic-tac-toe rules and computer player, no DOM. A game is { q: [p0's squares, p1's squares] oldest first, turn }.
export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export const newGame = (turn = 0) => ({ q: [[], []], turn });
export const winLine = (squares) => LINES.find((l) => l.every((i) => squares.includes(i)));
export const free = ({ q }) => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => !q[0].includes(i) && !q[1].includes(i));

// Vanishing mode: a fourth piece makes that player's oldest one disappear, so nobody can draw.
export function play({ q, turn }, i, vanish) {
  const mine = [...q[turn], i];
  if (vanish && mine.length > 3) mine.shift();
  return { q: turn ? [q[0], mine] : [mine, q[1]], turn: 1 - turn };
}

function value(g, vanish, depth) { // for the player to move; quicker wins score higher
  if (winLine(g.q[1 - g.turn])) return -(depth + 1);
  const moves = free(g);
  if (!depth || !moves.length) return 0;
  let best = -Infinity;
  for (const i of moves) best = Math.max(best, -value(play(g, i, vanish), vanish, depth - 1));
  return best;
}

// How often each level plays its best move. Hard slips now and then, because perfect play can't be beaten.
const SKILL = { easy: 0.25, medium: 0.7, hard: 0.92 };
const LOOK = { easy: 1, medium: 2, hard: 9 };
export function computerMove(g, level, vanish, random = Math.random) {
  const moves = free(g);
  if (random() > SKILL[level]) return moves[Math.floor(random() * moves.length)];
  const depth = vanish ? Math.min(LOOK[level], 5) : LOOK[level];
  if (moves.length === 9) return [0, 2, 4, 6, 8][Math.floor(random() * 5)];
  const scored = moves.map((i) => [i, -value(play(g, i, vanish), vanish, depth - 1)]);
  const top = Math.max(...scored.map(([, v]) => v));
  const best = scored.filter(([, v]) => v === top);
  return best[Math.floor(random() * best.length)][0];
}
