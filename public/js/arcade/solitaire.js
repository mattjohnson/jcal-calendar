import { $ } from '../util.js';
import { sfx, burstAt, note, rand } from './fx.js';
import { deal, easyDeal, legal, move, draw, target, hint, won, autoFinish, suit, rank, isRed } from './solitaire-rules.js';

const SUITS = ['♠', '♥', '♦', '♣'].map((s) => `${s}\uFE0E`), RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'], COURT = { 10: '🦊', 11: '🦄', 12: '🦁' };
const face = (c) => `<i>${RANKS[rank(c)]}<br>${SUITS[suit(c)]}</i><b>${COURT[rank(c)] || SUITS[suit(c)]}</b>`;

export function start(root, ctx) {
  const turnOver = ctx.mode === 'hard' ? 3 : 1, began = Date.now();
  let g = ctx.mode === 'easy' ? easyDeal() : deal(), past = [], moves = 0, drag = null, busy = false;
  root.innerHTML = `<div class="felt"><div class="slots"></div><div class="cards"></div></div>
    <div class="tools"><button class="chip" data-t="undo">↩️ Undo</button><button class="chip" data-t="hint">💡 Hint</button><button class="chip finish" data-t="auto" hidden>✨ Finish it!</button></div>`;
  const felt = $('.felt', root), els = Array.from({ length: 52 }, (_, c) => {
    const el = document.createElement('div');
    el.className = `pc ${isRed(c) ? 'red' : ''}`;
    el.dataset.c = c;
    el.innerHTML = `<div class="front">${face(c)}</div><div class="rear"></div>`;
    $('.cards', root).append(el);
    return el;
  });
  const PILES = ['s', 'w', 'f0', 'f1', 'f2', 'f3', 't0', 't1', 't2', 't3', 't4', 't5', 't6'];
  $('.slots', root).innerHTML = PILES.map((p) => `<div class="slot" data-p="${p}">${p === 's' ? '↻' : p[0] === 'f' ? 'A' : ''}</div>`).join('');
  let W, H, gap, cw, ch;
  const colX = (n) => gap + n * (cw + gap);
  const base = (p) => (p === 's' ? [colX(0), 12] : p === 'w' ? [colX(1), 12] : p[0] === 'f' ? [colX(3 + +p[1]), 12] : [colX(+p[1]), ch + 40]);

  // Where the i-th card of a pile lies. A long column squeezes together to stay on the screen.
  function spot(p, i) {
    const [x, y] = base(p);
    if (p === 'w') return [x + Math.max(0, i - Math.max(0, g.w.length - 3)) * cw * 0.28, y];
    if (p[0] !== 't') return [x, y];
    const down = g[p].length - g.up[p], steps = (n) => Math.min(n, down) * 0.13 + Math.max(0, n - down) * 0.27;
    const squeeze = Math.min(1, (H - y - ch - 10) / (steps(g[p].length - 1) * ch || 1));
    return [x, y + steps(i) * ch * squeeze];
  }
  function paint() {
    for (const p of PILES) g[p].forEach((c, i) => {
      const [x, y] = spot(p, i), el = els[c], up = p[0] === 't' ? i >= g[p].length - g.up[p] : p !== 's';
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.style.zIndex = i + (el.dataset.p && el.dataset.p !== p ? 200 : 0); // a card on its way passes over the others
      el.dataset.p = p;
      el.dataset.n = g[p].length - i;
      el.classList.toggle('up', up);
    });
    ctx.later(() => { if (!drag) for (const p of PILES) g[p].forEach((c, i) => { els[c].style.zIndex = i; }); }, 260);
    $('[data-t="auto"]', root).hidden = !autoFinish(g) || busy;
    ctx.hud(`Moves <b>${moves}</b> Cards home <b>${[0, 1, 2, 3].reduce((n, f) => n + g[`f${f}`].length, 0)}/52</b>`);
  }
  function commit(next) { past.push(g); g = next; moves++; paint(); }
  function go(from, n, to) {
    const card = g[from].at(-n);
    commit(move(g, from, n, to));
    if (to[0] === 'f') { note(rank(card)); ctx.later(() => burstAt(els[card], { n: 10, emoji: ['✨'], size: 28, life: 0.7 }), 200); } else sfx.place();
    if (won(g)) finale();
  }
  function flipStock() {
    if (!g.s.length && !g.w.length) return;
    commit(draw(g, turnOver));
    sfx.flip();
  }

  felt.onpointerdown = (e) => {
    if (busy || drag) return;
    const el = e.target.closest('.pc');
    if (!el) { if (e.target.dataset.p === 's') flipStock(); return; }
    const p = el.dataset.p, n = +el.dataset.n;
    if (p === 's') return flipStock();
    if (!el.classList.contains('up') || (p[0] !== 't' && n > 1)) return;
    felt.setPointerCapture(e.pointerId);
    drag = { p, n, id: e.pointerId, x: e.clientX, y: e.clientY, far: false, cards: g[p].slice(-n).map((c, i) => ({ el: els[c], at: spot(p, g[p].length - n + i) })) };
  };
  felt.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.far && Math.hypot(dx, dy) < 12) return;
    drag.far = true;
    drag.dx = dx;
    drag.dy = dy;
    drag.cards.forEach(({ el, at }, i) => { el.classList.add('held'); el.style.zIndex = 300 + i; el.style.transform = `translate(${at[0] + dx}px, ${at[1] + dy}px) rotate(1.5deg)`; });
  };
  felt.onpointerup = felt.onpointercancel = (e) => {
    if (drag?.id !== e.pointerId) return;
    const { p, n, far, cards, dx, dy } = drag;
    drag = null;
    cards.forEach(({ el }) => el.classList.remove('held'));
    if (e.type === 'pointercancel') return paint();
    let to;
    if (far) { // the nearest pile that takes it
      const x = cards[0].at[0] + dx, y = cards[0].at[1] + dy;
      const near = PILES.filter((q) => legal(g, p, n, q)).map((q) => { const [qx, qy] = spot(q, Math.max(0, g[q].length - 1)); return [Math.hypot(qx - x, (qy - y) * 0.6), q]; }).sort((a, b) => a[0] - b[0])[0];
      to = near?.[0] < cw * 1.1 ? near[1] : null;
    } else to = target(g, p, n);
    if (to) return go(p, n, to);
    paint();
    sfx.bad();
    if (!far) cards.forEach(({ el }) => el.firstChild.animate([{ translate: '0' }, { translate: '-8px' }, { translate: '8px' }, { translate: '0' }], 220));
  };
  $('.tools', root).onclick = (e) => {
    const t = e.target.dataset.t;
    if (busy || !t) return;
    if (t === 'undo' && past.length) { g = past.pop(); moves++; sfx.flip(); paint(); }
    if (t === 'hint') {
      const h = hint(g);
      const glow = h ? [...g[h.from].slice(-h.n).map((c) => els[c]), g[h.to].length ? els[g[h.to].at(-1)] : $(`.slot[data-p="${h.to}"]`, root)]
        : g.s.length ? [els[g.s.at(-1)]] : [$('.slot[data-p="s"]', root)];
      glow.forEach((el) => { el.classList.add('glow'); ctx.later(() => el.classList.remove('glow'), 1500); });
      sfx.pop(7);
    }
    if (t === 'auto') {
      busy = true;
      const step = () => { const h = hint(g); if (h) { go(h.from, h.n, h.to); if (!won(g)) ctx.later(step, 110); } };
      step();
    }
  };

  // The classic: every card leaps off its pile and bounces away, leaving a trail.
  function finale() {
    busy = true;
    paint();
    sfx.win();
    const c = document.createElement('canvas'), k = c.getContext('2d');
    c.className = 'cascade';
    c.width = W;
    c.height = H;
    ctx.later(() => {
      felt.append(c);
      const list = [];
      for (let r = 12; r >= 0; r--) for (let f = 0; f < 4; f++) list.push({ card: g[`f${f}`][r], x: colX(3 + f), y: 12, vx: (Math.random() < 0.65 ? -1 : 1) * rand(180, 620), vy: rand(-420, 0), wait: list.length * 0.13 });
      let last = performance.now(), raf;
      const frame = (now) => {
        const dt = Math.min((now - last) / 1000, 0.034);
        last = now;
        let live = false;
        for (const o of list) {
          if ((o.wait -= dt) > 0) { live = true; continue; }
          if (!o.off) { o.off = true; els[o.card].style.visibility = 'hidden'; note(rank(o.card)); }
          if (o.x < -cw || o.x > W) continue;
          live = true;
          o.vy += 1900 * dt;
          o.x += o.vx * dt;
          o.y += o.vy * dt;
          if (o.y > H - ch) { o.y = H - ch; o.vy *= -0.8; }
          k.fillStyle = '#fffdf6';
          k.strokeStyle = '#9aa3b5';
          k.beginPath();
          k.roundRect(o.x, o.y, cw, ch, cw * 0.09);
          k.fill();
          k.stroke();
          k.fillStyle = isRed(o.card) ? '#d92b3a' : '#1b2236';
          k.textAlign = 'center';
          k.font = `600 ${cw * 0.26}px Outfit, sans-serif`;
          k.fillText(RANKS[rank(o.card)], o.x + cw * 0.17, o.y + cw * 0.28);
          k.font = `${cw * 0.55}px sans-serif`;
          k.fillText(COURT[rank(o.card)] || SUITS[suit(o.card)], o.x + cw / 2, o.y + ch * 0.66);
        }
        if (live) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      ctx.onStop(() => cancelAnimationFrame(raf));
    }, 400);
    const seconds = Math.round((Date.now() - began) / 1000);
    ctx.later(() => ctx.finish({ title: 'You won!', emoji: '🃏', score: Math.max(500, 10000 - moves * 20 - seconds * 5), text: `${moves} moves in ${Math.floor(seconds / 60)} min ${seconds % 60} s` }), 8500);
  }

  const watch = new ResizeObserver(() => {
    W = felt.clientWidth;
    H = felt.clientHeight;
    cw = Math.min((W - 8 * 14) / 7, H / 4.6);
    ch = cw * 1.38;
    gap = Math.min((W - 7 * cw) / 8, cw * 0.4);
    felt.style.setProperty('--cw', `${cw}px`);
    const left = (W - 7 * cw - 8 * gap) / 2;
    for (const layer of ['.slots', '.cards']) $(layer, root).style.left = `${left}px`;
    for (const s of $('.slots', root).children) { const [x, y] = base(s.dataset.p); s.style.transform = `translate(${x}px, ${y}px)`; }
    paint();
  });
  watch.observe(felt);
  ctx.onStop(() => watch.disconnect());
}
