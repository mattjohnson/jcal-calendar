import { $ } from '../util.js';
import { sfx, burstAt, swipes, DIRS, pick, note } from './fx.js';
import { slide, stuck } from './merge-rules.js';

export function start(root, ctx) {
  const n = { easy: 5, medium: 4, hard: 3 }[ctx.mode], goal = { easy: 4096, medium: 2048, hard: 256 }[ctx.mode];
  let tiles = [], score = 0, id = 0, cheered = false;
  root.innerHTML = `<div class="merge" style="--n:${n}">${'<i></i>'.repeat(n * n)}<div class="tiles"></div></div>`;
  const layer = $('.tiles', root), els = new Map();

  const add = () => {
    const free = [];
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) if (!tiles.some((t) => t.x === x && t.y === y)) free.push({ x, y });
    tiles.push({ id: ++id, v: Math.random() < 0.9 ? 2 : 4, ...pick(free) });
  };
  const place = (t) => {
    let el = els.get(t.id);
    if (!el) {
      el = document.createElement('div');
      el.innerHTML = '<b></b>';
      els.set(t.id, el);
      layer.append(el);
    }
    el.style.transform = `translate(${t.x * 100}%, ${t.y * 100}%)`;
    return el;
  };
  const paint = () => {
    for (const t of tiles) {
      const el = place(t);
      el.className = `mt ${t.merged ? 'pop' : ''}`;
      el.dataset.v = Math.min(t.v, 8192);
      el.firstChild.textContent = t.v;
      el.style.setProperty('--len', String(t.v).length);
    }
    ctx.hud(`Score <b>${score.toLocaleString()}</b> Goal <b>${goal}</b>`);
  };
  function turn(dir) {
    if (ctx.over) return;
    const r = slide(tiles, n, DIRS[dir]);
    if (!r.moved) return;
    tiles = r.tiles;
    score += r.gained;
    for (const t of r.gone) { const el = place(t); els.delete(t.id); ctx.later(() => el.remove(), 130); }
    paint();
    const big = Math.max(0, ...tiles.filter((t) => t.merged).map((t) => t.v));
    if (big) note(Math.log2(big)); else sfx.flip();
    for (const t of tiles) if (t.merged && t.v >= 64) ctx.later(() => burstAt(els.get(t.id), { n: Math.log2(t.v) * 3, size: 16, life: 0.8 }), 120);
    if (big >= goal && !cheered) { cheered = true; sfx.win(); burstAt(root, { n: 80, emoji: ['🎉', '⭐'], size: 60, speed: 1300, life: 2 }); }
    ctx.later(() => {
      add();
      paint();
      if (stuck(tiles, n)) ctx.finish({ title: cheered ? `You made ${goal}!` : 'No more moves', emoji: cheered ? '🏆' : '🧩', score, text: `Biggest tile: ${Math.max(...tiles.map((t) => t.v))}` });
    }, 130);
  }
  const s = swipes((dir) => { if (!moved) { moved = true; turn(dir); } }); // one move per swipe
  let moved = false;
  root.onpointerdown = (e) => { moved = false; root.setPointerCapture(e.pointerId); s.down(e.clientX, e.clientY, e.pointerId); };
  root.onpointermove = (e) => s.move(e.clientX, e.clientY, e.pointerId);
  root.onpointerup = root.onpointercancel = (e) => s.up(0, 0, e.pointerId);
  const keys = (e) => { const d = e.key.startsWith('Arrow') && e.key.slice(5).toLowerCase(); if (DIRS[d]) turn(d); };
  addEventListener('keydown', keys);
  ctx.onStop(() => removeEventListener('keydown', keys));
  add();
  add();
  paint();
}
