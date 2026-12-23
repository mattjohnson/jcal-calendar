import { $, $$ } from '../util.js';
import { sfx, burstAt, pick } from './fx.js';
import { WORDS } from './words.js';

const ROUNDS = 8, EXTRA = { easy: 0, medium: 2, hard: 3 }; // letters that don't belong

export function start(root, ctx) {
  const words = [...WORDS[ctx.mode]].sort(() => Math.random() - 0.5).slice(0, ROUNDS);
  let round = 0, score = 0, at = 0, slips = 0;
  const hud = () => ctx.hud(`Word <b>${round + 1}/${ROUNDS}</b> Score <b>${score}</b>`);
  function deal() {
    const [word, emoji] = words[round], tiles = [...word];
    for (let i = 0; i < EXTRA[ctx.mode]; i++) tiles.push(pick([...'ABCDEFGHIKLMNOPRSTUWY']));
    at = slips = 0;
    root.innerHTML = `<div class="spell"><div class="pic">${emoji}</div><div class="blanks" style="--len:${word.length}">${'<b></b>'.repeat(word.length)}</div>
      <div class="letters">${tiles.sort(() => Math.random() - 0.5).map((c) => `<button data-c="${c}">${c}</button>`).join('')}</div></div>`;
    hud();
  }
  root.onpointerdown = (e) => {
    const tile = e.target.closest('[data-c]'), [word, emoji] = words[round] ?? [];
    if (!tile || tile.disabled || at === word.length) return;
    if (tile.dataset.c !== word[at]) {
      slips++;
      sfx.bad();
      return tile.animate([{ translate: '0' }, { translate: '-12px' }, { translate: '12px' }, { translate: '0' }], 250);
    }
    tile.disabled = true;
    $$('.blanks b', root)[at++].textContent = tile.dataset.c;
    sfx.pop(at + 3);
    if (at < word.length) return;
    score += Math.max(20, 100 - slips * 20);
    sfx.power();
    burstAt($('.pic', root), { n: 30, emoji: [emoji, '⭐'], size: 44 });
    hud();
    ctx.later(() => { if (++round < ROUNDS) deal(); else ctx.finish({ title: 'Super speller!', emoji: '🐝', score, text: `${ROUNDS} words spelled` }); }, 1300);
  };
  deal();
}
