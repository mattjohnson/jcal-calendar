// Klondike rules, no DOM. Cards are 0-51: suit = card / 13 (♠♥♦♣), rank = card % 13 (ace is 0).
// Piles: s (stock), w (waste), f0-f3 (foundations), t0-t6 (columns); each lists its cards bottom to top.
export const suit = (c) => Math.floor(c / 13);
export const rank = (c) => c % 13;
export const isRed = (c) => suit(c) === 1 || suit(c) === 2;
const COLS = [0, 1, 2, 3, 4, 5, 6].map((i) => `t${i}`), FOUNDS = [0, 1, 2, 3].map((i) => `f${i}`);

export function deal(random = Math.random) {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const g = { s: [], w: [], up: {} }; // up: how many of a column's cards are face up
  FOUNDS.forEach((f) => { g[f] = []; });
  COLS.forEach((t, i) => { g[t] = deck.splice(0, i + 1); g.up[t] = 1; });
  g.s = deck;
  return g;
}

export const won = (g) => FOUNDS.every((f) => g[f].length === 13);

// Can the top n cards of `from` go on `to`?
export function legal(g, from, n, to) {
  if (from === to || from === 's' || n < 1 || n > g[from].length || (from[0] === 't' ? n > g.up[from] : n > 1)) return false;
  const card = g[from].at(-n), top = g[to].at(-1);
  if (to[0] === 'f') return n === 1 && (top === undefined ? rank(card) === 0 : suit(top) === suit(card) && rank(card) === rank(top) + 1);
  if (to[0] === 't') return top === undefined ? rank(card) === 12 : isRed(top) !== isRed(card) && rank(card) === rank(top) - 1;
  return false;
}

export function move(g, from, n, to) {
  const next = structuredClone(g);
  next[to].push(...next[from].splice(-n));
  if (to[0] === 't') next.up[to] += n;
  if (from[0] === 't') next.up[from] = Math.max(next.up[from] - n, next[from].length ? 1 : 0); // turns the next card over
  return next;
}

// Turns over n cards, or puts the waste back when the stock is empty.
export function draw(g, n) {
  const next = structuredClone(g);
  if (next.s.length) next.w.push(...next.s.splice(-n).reverse());
  else { next.s = next.w.reverse(); next.w = []; }
  return next;
}

// Where a tapped card goes: a foundation first, then a column. null: nowhere.
export function target(g, from, n) {
  const spots = [...FOUNDS, ...COLS.filter((t) => g[t].length), ...COLS.filter((t) => !g[t].length)];
  return spots.find((to) => legal(g, from, n, to) && !(to[0] === 't' && !g[to].length && n === g[from].length)) ?? null; // a king alone in its column stays put
}

// A useful move, or null: { from, n, to }. Skips shuffling cards about for nothing.
export function hint(g) {
  for (const from of [...COLS, 'w']) for (const to of FOUNDS) if (legal(g, from, 1, to)) return { from, n: 1, to };
  for (const from of COLS) {
    const n = g.up[from], to = n && target(g, from, n);
    if (to?.[0] === 't') return { from, n, to };
  }
  const to = g.w.length && target(g, 'w', 1);
  return to ? { from: 'w', n: 1, to } : null;
}

export const autoFinish = (g) => !g.s.length && !g.w.length && COLS.every((t) => g.up[t] === g[t].length);

// Plays hints only; true if that wins. Used to find Easy deals that can certainly be won.
export function hintsWin(g) {
  for (let idle = 0; idle <= g.s.length + g.w.length + 1;) {
    const h = hint(g);
    if (h) { g = move(g, h.from, h.n, h.to); idle = 0; } else { g = draw(g, 1); idle++; }
    if (won(g)) return true;
  }
  return false;
}
export function easyDeal(random = Math.random) {
  for (let i = 0; i < 1000; i++) {
    const g = deal(random);
    if (hintsWin(g)) return g;
  }
  return deal(random);
}
