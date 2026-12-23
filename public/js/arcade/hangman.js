import { $, $$ } from '../util.js';
import { sfx, burstAt } from './fx.js';
import { avatar } from './family.js';
import { WORDS } from './words.js';

const ROUNDS = 5, TRIES = { easy: 12, medium: 9, hard: 7 };

// Nobody gets hanged: each wrong letter pops a balloon, and with none left it's a soft landing in the pillows.
export function start(root, ctx) {
  const BALLOONS = TRIES[ctx.mode];
  const words = [...WORDS[ctx.mode]].sort(() => Math.random() - 0.5).slice(0, ROUNDS), who = ctx.name(0, '');
  let round = 0, score = 0, saved = 0, left, word, busy;
  const hero = (mood) => avatar(who, mood) || (mood === 'laugh' ? '😺' : '🐱');

  function deal() {
    const [w, , clue] = words[round];
    word = w;
    left = BALLOONS;
    busy = false;
    root.innerHTML = `<div class="hangman"><div class="air"><div class="flyer"><div class="balloons" style="--per:${Math.ceil(BALLOONS / 2)}">${'<i>🎈</i>'.repeat(BALLOONS)}</div><div class="rider">${hero('smile')}</div></div><div class="pillows">${'<i></i>'.repeat(4)}</div></div>
      <div class="guess"><p>${clue}</p><div class="blanks" style="--len:${word.length}">${'<b></b>'.repeat(word.length)}</div>
        <div class="letters">${[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => `<button data-c="${c}">${c}</button>`).join('')}</div></div></div>`;
    hud();
  }
  const hud = () => ctx.hud(`Word <b>${round + 1}/${ROUNDS}</b> Score <b>${score}</b>`);

  function guess(c) {
    const key = $(`[data-c="${c}"]`, root);
    if (busy || !key || key.disabled) return;
    key.disabled = true;
    const blanks = $$('.blanks b', root);
    if (word.includes(c)) {
      key.classList.add('yes');
      [...word].forEach((l, i) => { if (l === c) blanks[i].textContent = c; });
      sfx.pop(blanks.filter((b) => b.textContent).length + 3);
      if (blanks.every((b) => b.textContent)) end(true);
      return;
    }
    key.classList.add('no');
    const balloon = $$('.balloons i:not(.popped)', root)[0];
    burstAt(balloon, { n: 16, colors: ['#ff4d5e', '#ff9aa4'], size: 12, speed: 500, life: 0.6 });
    balloon.classList.add('popped');
    $('.flyer', root).style.setProperty('--drop', (BALLOONS - --left) / BALLOONS);
    if (left) sfx.hit(); else end(false);
  }
  function end(won) {
    busy = true;
    $('.rider', root).innerHTML = hero('laugh');
    $$('.blanks b', root).forEach((b, i) => { if (!b.textContent) { b.textContent = word[i]; b.className = 'missed'; } });
    $('.guess p', root).textContent = `${words[round][1]} ${won ? 'You got it!' : `Flomp! The word was ${word.toLowerCase()}.`}`;
    if (won) {
      saved++;
      score += 100 + Math.round(left / BALLOONS * 120); // more tries aren't worth more points
      sfx.power();
      burstAt($('.rider', root), { n: 30, emoji: [words[round][1], '⭐'], size: 40 });
    } else {
      $('.flyer', root).classList.add('flomp');
      sfx.place();
      ctx.later(() => burstAt($('.pillows', root), { n: 30, emoji: ['🪶'], size: 44, speed: 900, gravity: 500, angle: -Math.PI / 2, spread: 1.6 }), 250);
    }
    hud();
    ctx.later(() => {
      if (++round < ROUNDS) return deal();
      ctx.finish({ title: saved ? `You got ${saved} of ${ROUNDS}!` : 'Soft landings all round!', emoji: '🎈', score, lost: !saved });
    }, won ? 1700 : 2600);
  }
  root.onpointerdown = (e) => { const c = e.target.closest('[data-c]')?.dataset.c; if (c) guess(c); };
  const keys = (e) => { if (/^[a-z]$/i.test(e.key)) guess(e.key.toUpperCase()); };
  addEventListener('keydown', keys);
  ctx.onStop(() => removeEventListener('keydown', keys));
  deal();
}
