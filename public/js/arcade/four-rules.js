// Four in a row: 7 columns, 6 rows, no DOM. A board is 42 squares from the top left; -1 is empty.
export const COLS = 7, ROWS = 6;
export const emptyBoard = () => Array(COLS * ROWS).fill(-1);
export const landing = (b, col) => { for (let r = ROWS - 1; r >= 0; r--) if (b[r * COLS + col] < 0) return r * COLS + col; return -1; };
const LINES = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
  const endC = c + dc * 3, endR = r + dr * 3;
  if (endC >= 0 && endC < COLS && endR < ROWS) LINES.push([0, 1, 2, 3].map((n) => (r + dr * n) * COLS + c + dc * n));
}
export const winLine = (b) => LINES.find((l) => b[l[0]] >= 0 && l.every((i) => b[i] === b[l[0]]));

function rate(b, me) { // open lines, worth more the fuller they are
  let score = 0;
  for (const l of LINES) {
    let mine = 0, theirs = 0;
    for (const i of l) if (b[i] === me) mine++; else if (b[i] >= 0) theirs++;
    if (!theirs) score += mine * mine * mine; else if (!mine) score -= theirs * theirs * theirs;
  }
  return score;
}
const ORDER = [3, 2, 4, 1, 5, 0, 6]; // middle first: stronger moves early let the search skip more
function value(b, me, depth, alpha, beta) {
  if (winLine(b)) return -10000 - depth; // whoever just moved won
  if (!depth) return rate(b, me);
  let any = false;
  for (const c of ORDER) {
    const i = landing(b, c);
    if (i < 0) continue;
    any = true;
    b[i] = me;
    const v = -value(b, 1 - me, depth - 1, -beta, -alpha);
    b[i] = -1;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return any ? alpha : 0;
}
const LEVELS = { easy: [1, 0.35], medium: [3, 0.1], hard: [6, 0] }; // how far ahead it looks, how often it just drops one anywhere
export function computerMove(board, me, level, random = Math.random) {
  const b = [...board], [depth, silly] = LEVELS[level], open = ORDER.filter((c) => landing(b, c) >= 0);
  if (random() < silly) return open[Math.floor(random() * open.length)];
  const scored = open.map((c) => {
    const i = landing(b, c);
    b[i] = me;
    const v = -value(b, 1 - me, depth - 1, -Infinity, Infinity) + random();
    b[i] = -1;
    return [c, v];
  });
  return scored.sort((x, y) => y[1] - x[1])[0][0];
}
