import { $, $$ } from '../util.js';
import { sfx, burstAt, burst } from './fx.js';
import { newGame, legalMoves, play, result, positionKey, inCheck, VALUE } from './chess-rules.js';

// Our own piece drawings (45 x 45), so they look the same whatever fonts the Pi has.
const BASE = '<path d="M10 40h25v-3.5q0-2-2.500-2h-20q-2.500 0-2.500 2z"/>';
const SHAPES = [null,
  `<path d="M15.500 34.500q1-9 4.500-13h5q3.500 4 4.500 13z"/><path d="M16 21.500h13" /><circle cx="22.500" cy="14.500" r="6.500"/>${BASE}`,
  `<path d="M13 34.500c0-9 7-10.500 7.500-16.500l-6.500 4.500-4-1.500c-1-4 5-10 8.500-13l.5-4 4.500 3c9 1.500 12 9 11.500 27.500z"/><circle class="dot" cx="19.500" cy="13" r="1.400"/>${BASE}`,
  `<path d="M14.500 34.500q3-3 3-7.500h10q0 4.500 3 7.500z"/><path d="M22.500 8.500c-6 4.500-9 9-7 14.500l3 4h8l3-4c2-5.500-1-10-7-14.500z"/><circle cx="22.500" cy="6.500" r="2.600"/><path d="M22.500 14v8M19 18h7"/>${BASE}`,
  `<path d="M14 34.500l2-17h13l2 17z"/><path d="M11.500 17.500v-10h5v3.500h3.500V7.500h5V11h3.500V7.500h5v10z"/>${BASE}`,
  `<path d="M13 34.500L8 14.500l7.500 8 1.500-12 5.500 11 5.500-11 1.500 12 7.500-8-5 20z"/><circle cx="8" cy="12.500" r="2.400"/><circle cx="17" cy="8.500" r="2.400"/><circle cx="28" cy="8.500" r="2.400"/><circle cx="37" cy="12.500" r="2.400"/>${BASE}`,
  `<path d="M13.500 34.500C5 26 9 16.500 16 16.500c4 0 6.500 3.500 6.500 7 0-3.500 2.500-7 6.500-7 7 0 11 9.500 2.500 18z"/><path d="M22.500 21c-3-4-3-7 0-9 3 2 3 5 0 9z"/><path d="M22.500 12V3.500M19 7h7"/>${BASE}`];
const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const svg = (p) => `<svg viewBox="0 0 45 45" class="${p > 0 ? 'white' : 'black'}">${SHAPES[Math.abs(p)]}</svg>`;
const ENDS = { stalemate: 'Stalemate: no moves left, but no check', fifty: 'Fifty moves without a capture', repeat: 'The same position three times', material: 'Not enough pieces left to win' };

export function start(root, ctx) {
  const solo = ctx.mode !== '2p', worker = new Worker(new URL('chess-worker.js', import.meta.url), { type: 'module' });
  ctx.onStop(() => worker.terminate());
  worker.onerror = (e) => { throw new Error(`Chess computer: ${e.message}`); };
  let g = newGame(), past = [], last = null, from = null, moves = [], asked = 0, thinking = false, drag = null, hinting = false;
  root.innerHTML = `<div class="chess"><div class="side"><h3>${ctx.tag(1, solo ? 'Computer' : 'Black')}</h3><div class="took" data-side="-1"></div><p class="say" role="status"></p><h3>${ctx.tag(0, solo ? 'You' : 'White')}</h3><div class="took" data-side="1"></div></div>
    <div class="cb">${Array.from({ length: 64 }, (_, i) => `<button class="sq ${(i + (i >> 3)) % 2 ? 'dark' : ''}" data-i="${i}"></button>`).join('')}<div class="pieces"></div><div class="promo" hidden></div></div>
    <div class="side tools"><button class="chip" data-t="undo">↩️ Take back</button><button class="chip" data-t="hint">💡 Hint</button><p>Tap a piece to see where it can go.</p></div></div>`;
  const squares = $$('.sq', root), layer = $('.pieces', root), promo = $('.promo', root), say = $('.say', root);
  let els = []; // els[square]: the piece's element, moved along with it so it glides

  const put = (el, i) => { el.style.transform = `translate(${i % 8 * 100}%, ${(i >> 3) * 100}%)`; };
  function rebuild() { // after a take-back, or a promotion
    layer.replaceChildren();
    els = g.b.map((p, i) => {
      if (!p) return null;
      const el = document.createElement('div');
      el.className = 'man';
      el.innerHTML = svg(p);
      put(el, i);
      layer.append(el);
      return el;
    });
  }
  function paint() {
    const check = inCheck(g) ? g.b.indexOf(6 * g.turn) : -1;
    squares.forEach((s, i) => {
      s.classList.toggle('last', i === last?.from || i === last?.to);
      s.classList.toggle('from', i === from);
      s.classList.toggle('can', moves.some((m) => m.to === i));
      s.classList.toggle('take', moves.some((m) => m.to === i) && !!els[i]);
      s.classList.toggle('check', i === check);
      const p = g.b[i];
      s.setAttribute('aria-label', `${'abcdefgh'[i % 8]}${8 - (i >> 3)}${p ? ` ${p > 0 ? 'white' : 'black'} ${NAMES[Math.abs(p)]}` : ''}`);
    });
    for (const side of [1, -1]) { // what each side has captured
      const left = {}, start = newGame().b;
      start.forEach((p) => { if (p * side < 0) left[p] = (left[p] || 0) + 1; });
      g.b.forEach((p) => { if (left[p]) left[p]--; });
      $(`.took[data-side="${side}"]`, root).innerHTML = Object.entries(left).sort((a, b) => VALUE[Math.abs(b[0])] - VALUE[Math.abs(a[0])]).map(([p, n]) => svg(+p).repeat(n)).join('');
    }
    say.textContent = ctx.over ? '' : `${check >= 0 ? 'Check! ' : ''}${thinking ? 'Thinking…' : solo ? 'Your turn' : `${ctx.name(g.turn > 0 ? 0 : 1, g.turn > 0 ? 'White' : 'Black')}’s turn`}`;
  }
  const deselect = () => { from = null; moves = []; };
  function select(i) {
    from = i;
    moves = legalMoves(g).filter((m) => m.from === i);
    sfx.tap();
    if (!moves.length) els[i].firstChild.animate([{ translate: '0' }, { translate: '-6px' }, { translate: '6px' }, { translate: '0' }], 220);
  }
  function go(m) {
    past.push({ g, last });
    const captured = m.to === g.ep && Math.abs(g.b[m.from]) === 1 ? m.to + 8 * g.turn : g.b[m.to] ? m.to : -1, mover = g.b[m.from];
    if (captured >= 0) {
      burstAt(squares[captured], { n: 22, colors: g.b[captured] > 0 ? ['#fff', '#e9dcc0', '#c9b88f'] : ['#2b2440', '#574a80', '#8573b8'], size: 16, speed: 500 });
      els[captured].remove();
      els[captured] = null;
      sfx.hit();
      sfx.boom();
    } else sfx.place();
    g = play(g, m);
    last = m;
    deselect();
    const shift = (a, b) => { els[b] = els[a]; els[a] = null; put(els[b], b); layer.append(els[b]); };
    shift(m.from, m.to);
    if (Math.abs(mover) === 6 && Math.abs(m.to - m.from) === 2) shift(...(m.to > m.from ? [m.to + 1, m.to - 1] : [m.to - 2, m.to + 1]));
    if (m.promo) { rebuild(); sfx.power(); burstAt(squares[m.to], { n: 30, emoji: ['⭐', '👑'], size: 34 }); }
    const end = result(g, [...past.map((p) => positionKey(p.g)), positionKey(g)]);
    if (end) return finish(end);
    if (inCheck(g)) sfx.bad();
    thinking = solo && g.turn < 0;
    paint();
    if (thinking) ask(ctx.mode);
  }
  function ask(level) { worker.postMessage({ id: ++asked, game: g, level }); }
  worker.onmessage = ({ data: { id, move } }) => {
    if (id !== asked) return; // taken back meanwhile
    if (hinting) {
      hinting = false;
      select(move.from);
      moves = [move];
      return paint();
    }
    ctx.later(() => { if (id === asked) { thinking = false; go(move); } }, 450); // never instant: a child has to see it happen
  };
  function finish(end) {
    thinking = false;
    ctx.hud(end === 'checkmate' ? '<b>Checkmate!</b>' : '<b>It’s a draw</b>');
    if (end !== 'checkmate') { paint(); say.textContent = ENDS[end]; return void ctx.later(() => ctx.finish({ title: 'It’s a draw', emoji: '🤝', text: ENDS[end] }), 1200); }
    const king = g.b.indexOf(6 * g.turn), winner = -g.turn, count = Math.ceil(past.length / 2);
    paint();
    say.textContent = 'Checkmate!';
    els[king].firstChild.animate([{ rotate: '0deg' }, { rotate: '-12deg' }, { rotate: '96deg', translate: '10% 20%' }], { duration: 900, easing: 'cubic-bezier(.4,0,1,.7)', fill: 'forwards' });
    ctx.later(() => { sfx.boom(); const r = squares[king].getBoundingClientRect(); burst(r.x + 40, r.y + 40, { n: 60, emoji: ['👑', '⭐', '💥'], size: 44, speed: 1100, life: 1.6 }); }, 800);
    ctx.later(() => ctx.finish(solo && winner < 0 ? { title: 'The computer wins', emoji: '🤖', lost: true, text: `Checkmate in ${count} moves. Try Take back or a hint next time!` }
      : { title: solo ? 'Checkmate! You win!' : `${winner > 0 ? 'White' : 'Black'} wins!`, emoji: '👑', win: true, by: winner > 0 ? 0 : 1, text: `Checkmate in ${count} moves` }), 1900);
  }

  // Tap a piece then a square, or drag it there.
  const mine = (i) => g.b[i] * g.turn > 0;
  function aim(to) {
    const options = moves.filter((m) => m.to === to);
    if (!options.length) return false;
    if (options.length === 1) { go(options[0]); return true; }
    promo.innerHTML = options.map((m, n) => `<button data-n="${n}" aria-label="${NAMES[m.promo]}">${svg(m.promo * g.turn)}</button>`).join('');
    promo.hidden = false;
    promo.onclick = (e) => { const b = e.target.closest('button'); if (b) { promo.hidden = true; go(options[b.dataset.n]); } };
    return true;
  }
  const cb = $('.cb', root);
  const squareAt = (e) => { const r = cb.getBoundingClientRect(), x = Math.floor((e.clientX - r.x) / r.width * 8), y = Math.floor((e.clientY - r.y) / r.height * 8); return x >= 0 && x < 8 && y >= 0 && y < 8 ? y * 8 + x : -1; };
  function tap(i) {
    if (i < 0 || ctx.over || thinking || hinting || !promo.hidden) return;
    if (from !== null && i !== from && aim(i)) return;
    if (mine(i)) { if (from === i) deselect(); else select(i); } else deselect();
    paint();
  }
  cb.onpointerdown = (e) => {
    if (e.target.closest('.promo') || drag) return;
    const i = squareAt(e), was = from;
    tap(i);
    if (from === null || from !== i || was === i) return;
    cb.setPointerCapture(e.pointerId);
    drag = { i, id: e.pointerId, x: e.clientX, y: e.clientY, el: els[i], far: false };
  };
  cb.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.far && Math.hypot(dx, dy) < 14) return;
    drag.far = true;
    drag.el.classList.add('held');
    drag.el.style.transform = `translate(calc(${drag.i % 8 * 100}% + ${dx}px), calc(${(drag.i >> 3) * 100}% + ${dy}px))`;
  };
  cb.onpointerup = cb.onpointercancel = (e) => {
    if (drag?.id !== e.pointerId) return;
    const { i, el, far } = drag, to = squareAt(e);
    drag = null;
    el.classList.remove('held');
    if (!far) return;
    if (e.type === 'pointerup' && to !== i && from === i && aim(to)) { if (!promo.hidden) put(el, i); return; }
    put(el, i);
  };
  cb.onclick = (e) => { if (e.detail === 0 && e.target.dataset.i) tap(+e.target.dataset.i); }; // a keyboard or screen reader
  $('.tools', root).onclick = (e) => {
    const t = e.target.dataset.t;
    if (!t || ctx.over || hinting || drag) return;
    if (t === 'undo' && past.length) {
      asked++; // whatever the computer is thinking about no longer matters
      const back = solo && !thinking ? 2 : 1;
      for (let n = 0; n < back && past.length; n++) ({ g, last } = past.pop());
      thinking = false;
      promo.hidden = true;
      deselect();
      rebuild();
      paint();
      sfx.flip();
    }
    if (t === 'hint' && !thinking) { hinting = true; deselect(); paint(); say.textContent = 'Let me think…'; ask('hard'); }
  };
  rebuild();
  paint();
}
