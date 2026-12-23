import { $, $$ } from '../util.js';
import { sfx, burstAt, pick, note } from './fx.js';

const DECKS = [
  ['🐶', '🐱', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧', '🦄'],
  ['🍎', '🍌', '🍇', '🍓', '🍍', '🥝', '🍕', '🍔', '🌮', '🍩', '🍪', '🧁', '🍦', '🥕', '🌽'],
  ['🚀', '🛸', '🌍', '🌙', '⭐', '☀️', '🪐', '☄️', '👽', '🤖', '🔭', '🌈', '⚡', '❄️', '🔥'],
  ['🐙', '🐠', '🐳', '🦈', '🐬', '🦀', '🐢', '🦞', '🐚', '🦑', '🐡', '⚓', '⛵', '🏝️', '🤿'],
];
const SIZES = { easy: [4, 3], medium: [5, 4], hard: [6, 5] };

export function start(root, ctx) {
  const players = parseInt(ctx.mode, 10) || 1, [cols, rows] = SIZES[ctx.mode] || SIZES.medium, pairs = cols * rows / 2;
  const faces = [...pick(DECKS)].sort(() => Math.random() - 0.5).slice(0, pairs);
  const deck = [...faces, ...faces].sort(() => Math.random() - 0.5);
  const found = Array(players).fill(0), began = Date.now();
  let open = [], turn = 0, turns = 0, left = pairs, streak = 0;
  root.innerHTML = `<div class="memory" style="--cols:${cols};--rows:${rows}">${deck.map((f, i) => `<button class="mcard" data-i="${i}" style="--n:${i}" aria-label="Card ${i + 1}"><span class="in"><span class="back">❔</span><span class="face">${f}</span></span></button>`).join('')}</div>`;
  const cards = $$('.mcard', root);
  const hud = () => ctx.hud(players === 1 ? `Pairs <b>${pairs - left}/${pairs}</b> Turns <b>${turns}</b>`
    : found.map((n, p) => `<span class="pl p${p} ${p === turn ? 'on' : ''}">${ctx.tag(p, `Player ${p + 1}`)} <b>${n}</b></span>`).join(''));

  $('.memory', root).onclick = (e) => {
    const card = e.target.closest('.mcard'), i = +card?.dataset.i;
    if (!card || ctx.over || open.length === 2 || card.classList.contains('up')) return;
    card.classList.add('up');
    card.setAttribute('aria-label', deck[i]);
    sfx.flip();
    open.push(i);
    if (open.length < 2) return;
    turns++;
    const [a, b] = open.map((n) => cards[n]);
    if (deck[open[0]] === deck[open[1]]) {
      open = [];
      left--;
      found[turn]++;
      streak++;
      ctx.later(() => {
        note(4 + streak * 2);
        note(6 + streak * 2, { at: 0.09 });
        for (const c of [a, b]) { c.classList.add('found'); burstAt(c, { n: 14, emoji: [deck[i], '✨'], size: 34, life: 0.9 }); }
      }, 350);
      if (!left) ctx.later(end, 1100);
    } else {
      streak = 0;
      ctx.later(() => {
        for (const c of [a, b]) { c.classList.remove('up'); c.setAttribute('aria-label', 'Card'); }
        sfx.flip();
        open = [];
        turn = (turn + 1) % players;
        hud();
      }, 1000);
    }
    hud();
  };
  function end() {
    if (players === 1) {
      const seconds = Math.round((Date.now() - began) / 1000);
      return ctx.finish({ title: 'You found them all!', emoji: faces[0], score: Math.max(50, pairs * 200 - (turns - pairs) * 25 - seconds * 5), text: `${turns} turns in ${seconds} seconds` });
    }
    const top = Math.max(...found), tied = found.filter((n) => n === top).length > 1;
    ctx.finish(tied ? { title: 'It’s a tie!', emoji: '🤝', text: `${top} pairs each` } : { title: `Player ${found.indexOf(top) + 1} wins!`, emoji: faces[0], win: true, by: found.indexOf(top), text: `${top} pairs` });
  }
  hud();
}
