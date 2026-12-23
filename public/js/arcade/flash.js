import { $ } from '../util.js';
import { sfx, burstAt, note } from './fx.js';
import { question } from './flash-rules.js';

const CARDS = 12;
const hand = (turn, length, width, color) => `<line x1="100" y1="100" x2="100" y2="${100 - length}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" transform="rotate(${turn} 100 100)"/>`;
const face = ([h, m]) => `<svg class="clock" viewBox="0 0 200 200" role="img" aria-label="A clock"><circle cx="100" cy="100" r="94" fill="#fff" stroke="#131b33" stroke-width="8"/>
  ${Array.from({ length: 12 }, (_, i) => { const a = ((i + 1) * Math.PI) / 6; return `<text x="${100 + 74 * Math.sin(a)}" y="${100 - 74 * Math.cos(a)}" font-size="21" font-weight="700" fill="#131b33" text-anchor="middle" dominant-baseline="central">${i + 1}</text>`; }).join('')}
  ${hand(h * 30 + m / 2, 40, 9, '#d9384a')}${hand(m * 6, 62, 6, '#131b33')}<circle cx="100" cy="100" r="7" fill="#131b33"/></svg>`;

export function start(root, ctx) {
  const deck = [];
  while (deck.length < CARDS) { const q = question(ctx.mode); if (!deck.some((d) => d.ask === q.ask && d.answer === q.answer)) deck.push(q); }
  let score = 0, firstTry = 0, streak = 0, done = 0, shown, busy;
  const hud = () => ctx.hud(`Cards <b>${done}/${CARDS}</b> Score <b>${score}</b>${streak > 2 ? ` 🔥 <b>${streak}</b>` : ''}`);
  function deal() {
    const q = deck[0];
    busy = false;
    shown = Date.now();
    root.innerHTML = `<div class="flash"><div class="fcard ${q.clock ? 'timed' : ''}">${q.clock ? `${face(q.clock)}<span>${q.ask}</span>` : `<b>${q.ask}</b>`}${q.again ? '<small>One more try</small>' : ''}</div>
      <div class="answers">${q.choices.map((c) => `<button data-a="${c}">${c}</button>`).join('')}</div></div>`;
    hud();
  }
  root.onpointerdown = (e) => {
    const b = e.target.closest('[data-a]');
    if (!b || busy) return;
    busy = true;
    const q = deck.shift(), right = b.dataset.a === q.answer;
    $(`[data-a="${q.answer}"]`, root).classList.add('yes');
    if (right) {
      done++;
      streak++;
      if (!q.again) { firstTry++; score += 100 + Math.max(0, 50 - Math.floor((Date.now() - shown) / 200)); } // up to 50 more for a quick answer
      note(streak + 3);
      burstAt(b, { n: 18, size: 14, speed: 500, life: 0.7 });
    } else { // like a real deck: a missed card goes to the back, and comes round again
      streak = 0;
      b.classList.add('no');
      sfx.bad();
      deck.push({ ...q, again: true });
    }
    hud();
    ctx.later(() => { if (deck.length) deal(); else ctx.finish({ title: firstTry === CARDS ? 'A perfect deck!' : 'Deck done!', emoji: '🧠', score, text: `${firstTry} of ${CARDS} right the first time` }); }, right ? 700 : 2000);
  };
  deal();
}
