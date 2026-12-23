// The two player cards beside a turn-based board: emoji, whose turn it is, rounds won. Tap a card for another emoji.
import { $, $$, esc } from '../util.js';
import { avatar } from './family.js';
import { pick, sfx, burstAt } from './fx.js';

const FACES = ['🦖', '🦄', '🐙', '🚀', '🐱', '🐶', '🤖', '👻', '🍕', '⚽', '🐸', '🦊', '🐼', '🦁', '🐵', '🌈'];

export function versus(root, { ctx, solo, to, board, onFace = () => {} }) {
  const faces = [pick(FACES)];
  faces[1] = pick(FACES.filter((f) => f !== faces[0]));
  const wins = [0, 0], names = (solo ? ['You', 'Computer'] : ['Player 1', 'Player 2']).map((n, p) => ctx.name(p, n));
  root.innerHTML = `<div class="versus">${[0, 1].map((p) => `
    <button class="vs-card p${p}" data-p="${p}" aria-label="${esc(names[p])}: change emoji" style="order:${p * 2}">
      <span class="vs-face">${faces[p]}</span><b>${avatar(names[p])} ${esc(names[p])}</b>
      <span class="vs-pips">${'<i></i>'.repeat(to)}</span><small>tap to change</small>
    </button>`).join('')}<div class="vs-board" style="order:1">${board}</div></div>`;
  const cards = $$('.vs-card', root);
  cards.forEach((c, p) => c.onclick = () => {
    faces[p] = FACES[(FACES.indexOf(faces[p]) + 1) % FACES.length];
    if (faces[p] === faces[1 - p]) faces[p] = FACES[(FACES.indexOf(faces[p]) + 1) % FACES.length];
    $('.vs-face', c).textContent = faces[p];
    sfx.pop(p + 4);
    onFace();
  });
  return {
    faces, names, wins,
    turn: (p) => cards.forEach((c, i) => c.classList.toggle('on', i === p)),
    // True once that player has won the match.
    win(p) {
      $$('.vs-pips i', cards[p])[wins[p]++].classList.add('on');
      burstAt(cards[p], { n: 30, emoji: [faces[p], '⭐'], size: 40 });
      return wins[p] >= to;
    },
    // What to pass to ctx.finish. Only a person's win goes on the leaderboard.
    outcome: (p) => (solo && p === 1 ? { title: 'The computer wins', emoji: faces[1], lost: true } : { title: solo ? 'You win!' : `${names[p]} wins!`, emoji: faces[p], win: true, by: p }),
  };
}
