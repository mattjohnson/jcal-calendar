import { $, $$ } from '../util.js';
import { sfx, burstAt, rand } from './fx.js';
import { versus } from './versus.js';
import { COLS, ROWS, emptyBoard, landing, winLine, computerMove } from './four-rules.js';

export function start(root, ctx) {
  const solo = ctx.mode !== '2p';
  let b, turn, first = 0, busy = false;
  const vs = versus(root, { ctx, solo, to: 2, onFace: () => $$('.disc', root).forEach((d) => { d.textContent = vs.faces[d.dataset.p]; }),
    board: `<div class="four"><div class="discs"></div><div class="front"></div><div class="cols">${Array.from({ length: COLS }, (_, c) => `<button aria-label="Column ${c + 1}" data-c="${c}"></button>`).join('')}</div></div>` });
  const discs = $('.discs', root);

  const next = () => {
    vs.turn(turn);
    if (solo && turn === 1) { busy = true; ctx.later(() => { busy = false; drop(computerMove(b, 1, ctx.mode)); }, rand(450, 800)); }
  };
  function deal() {
    b = emptyBoard();
    turn = first;
    first = 1 - first;
    busy = false;
    discs.replaceChildren();
    next();
  }
  function drop(c) {
    const i = landing(b, c);
    if (busy || i < 0) return;
    busy = true;
    b[i] = turn;
    const row = Math.floor(i / COLS), d = document.createElement('div');
    d.className = `disc p${turn}`;
    d.dataset.p = turn;
    d.dataset.i = i;
    d.textContent = vs.faces[turn];
    d.style.left = `${c * 100 / COLS}%`;
    d.style.top = `${row * 100 / ROWS}%`;
    discs.append(d);
    const high = -(row + 1.2) * 100, ms = 180 + row * 75;
    d.animate([{ transform: `translateY(${high}%)`, easing: 'cubic-bezier(.5,0,1,.6)' }, { transform: 'none', offset: 0.6, easing: 'ease-out' },
      { transform: `translateY(${high * 0.12}%)`, offset: 0.78, easing: 'ease-in' }, { transform: 'none' }], ms / 0.6);
    ctx.later(() => sfx.place(), ms);
    ctx.later(() => settle(turn), ms / 0.6);
  }
  function settle(p) {
    busy = false;
    const line = winLine(b);
    if (!line && b.includes(-1)) { turn = 1 - p; return next(); }
    busy = true;
    vs.turn(-1);
    if (line) line.forEach((i, n) => ctx.later(() => {
      const d = $(`[data-i="${i}"]`, discs);
      d.classList.add('won');
      sfx.pop(5 + n * 2);
      burstAt(d, { n: 12, emoji: ['⭐'], size: 30, life: 0.8 });
    }, n * 160));
    else sfx.bad();
    const over = line && vs.win(p);
    ctx.later(() => { // the bottom opens and everything falls out
      sfx.boom();
      $$('.disc', discs).forEach((d) => d.animate([{ transform: 'none' }, { transform: `translate(${rand(-60, 60)}%, 900%) rotate(${rand(-400, 400)}deg)` }],
        { duration: 700, delay: rand(0, 250), easing: 'cubic-bezier(.5,0,1,.6)', fill: 'forwards' }));
    }, 1500);
    if (over) ctx.later(() => ctx.finish({ ...vs.outcome(p), text: `${vs.wins[p]} rounds to ${vs.wins[1 - p]}` }), 2100);
    else ctx.later(deal, 2600);
  }
  $('.cols', root).onclick = (e) => { const c = e.target.dataset.c; if (c && !(solo && turn === 1)) drop(+c); };
  ctx.hud('First to 2 wins');
  deal();
}
