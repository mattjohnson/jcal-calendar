import { $, $$ } from '../util.js';
import { sfx, burst, burstAt, rand } from './fx.js';
import { versus } from './versus.js';
import { newGame, play, winLine, free, computerMove } from './tictactoe-rules.js';

export function start(root, ctx) {
  const solo = ctx.mode !== '2p';
  let g, first = 0, vanish = false, busy = false, round = 0;
  const vs = versus(root, { ctx, solo, to: 3, onFace: () => paint(), board: `<div class="ttt">${'<button class="cell"></button>'.repeat(9)}<svg viewBox="0 0 300 300" class="strike"><line/></svg></div>
    <button class="chip vanish" aria-pressed="false">💨 Vanishing mode: off</button>` });
  const cells = $$('.cell', root), line = $('.strike line', root), board = $('.ttt', root);

  function paint() {
    cells.forEach((c, i) => {
      const p = g.q[0].includes(i) ? 0 : g.q[1].includes(i) ? 1 : -1;
      c.setAttribute('aria-label', `Square ${i + 1}: ${p < 0 ? 'empty' : vs.names[p]}`);
      if (p < 0) { if (c.firstChild) c.replaceChildren(); return; }
      if (!c.firstChild) c.innerHTML = '<span></span>';
      c.firstChild.textContent = vs.faces[p];
      c.className = `cell p${p}`;
      c.firstChild.classList.toggle('fading', vanish && !busy && g.turn === p && g.q[p].length === 3 && g.q[p][0] === i); // the next to go
    });
    vs.turn(g.turn);
  }
  function deal() {
    round++;
    busy = false;
    g = newGame(first);
    first = 1 - first;
    cells.forEach((c) => { c.className = 'cell'; c.replaceChildren(); });
    line.parentNode.classList.remove('on');
    paint();
    think();
  }
  function think() {
    if (!solo || g.turn === 0 || busy) return;
    const now = round;
    ctx.later(() => { if (now === round && !busy) put(computerMove(g, ctx.mode, vanish)); }, rand(500, 900));
  }
  function put(i) {
    const p = g.turn;
    if (vanish && g.q[p].length === 3) burstAt(cells[g.q[p][0]], { n: 8, emoji: ['💨'], size: 34, speed: 250, gravity: -200, life: 0.7 });
    g = play(g, i, vanish);
    sfx.place();
    const win = winLine(g.q[p]);
    if (win || !free(g).length) busy = true;
    paint();
    burstAt(cells[i], { n: 8, size: 10, speed: 300, life: 0.5 });
    if (win) return explode(p, win);
    if (busy) return draw();
    think();
  }
  function explode(p, win) {
    vs.turn(-1);
    const xy = (i) => [50 + (i % 3) * 100, 50 + Math.floor(i / 3) * 100];
    const [[x1, y1], [x2, y2]] = [xy(win[0]), xy(win[2])];
    Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) => line.setAttribute(k, v));
    line.parentNode.classList.add('on');
    win.forEach((i, n) => { cells[i].classList.add('won'); sfx.pop(n * 2 + 5); });
    const matchOver = vs.win(p);
    ctx.later(() => {
      sfx.boom();
      board.animate([{ translate: '0' }, { translate: '-14px 8px' }, { translate: '12px -10px' }, { translate: '-8px 4px' }, { translate: '0' }], 350);
      const r = board.getBoundingClientRect();
      burst(r.x + r.width / 2, r.y + r.height / 2, { n: 60, emoji: [vs.faces[p]], size: 64, speed: 1300, life: 1.8 });
      line.parentNode.classList.remove('on');
      cells.forEach((c, i) => c.firstChild?.animate([{ transform: 'none' },
        { transform: `translate(${(i % 3 - 1) * 900 + rand(-200, 200)}px, ${(Math.floor(i / 3) - 1) * 600 + rand(-300, 300)}px) rotate(${rand(-900, 900)}deg) scale(1.8)`, opacity: 0 }],
      { duration: 900, easing: 'cubic-bezier(.1,.7,.4,1)', fill: 'forwards' }));
    }, 750);
    if (matchOver) ctx.later(() => ctx.finish({ ...vs.outcome(p), text: `${vs.wins[p]} rounds to ${vs.wins[1 - p]}` }), 1400);
    else ctx.later(deal, 2100);
  }
  function draw() {
    vs.turn(-1);
    sfx.bad();
    board.animate([{ rotate: '0deg' }, { rotate: '-3deg' }, { rotate: '3deg' }, { rotate: '-2deg' }, { rotate: '0deg' }], 500);
    burstAt(board, { n: 26, emoji: ['🙀', '😹'], size: 56, speed: 900 });
    ctx.hud('<b>Cat’s game!</b>');
    ctx.later(() => { ctx.hud('First to 3 wins'); deal(); }, 1700);
  }

  cells.forEach((c, i) => c.onclick = () => { if (!busy && (!solo || g.turn === 0) && !c.firstChild) put(i); });
  $('.vanish', root).onclick = (e) => {
    if (busy) return;
    vanish = !vanish;
    e.currentTarget.textContent = `💨 Vanishing mode: ${vanish ? 'on (only 3 pieces each!)' : 'off'}`;
    e.currentTarget.setAttribute('aria-pressed', vanish);
    sfx.tap();
    first = 0;
    deal();
  };
  ctx.hud('First to 3 wins');
  deal();
}
