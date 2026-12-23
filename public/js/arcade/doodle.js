import { $, $$ } from '../util.js';
import { easel } from '../easel.js';
import { sfx, burstAt } from './fx.js';
import { DOODLES, FINISH, KINDS, dealer, kindAt, newGame, next } from './doodle-rules.js';

const SECONDS = 60, TEAMS = ['Red', 'Blue'];
const decks = {}; // kept between games, so words don't come back soon

// The classic: draw for your team, no letters or talking; guess it in a minute, roll, move and go again.
export function start(root, ctx) {
  const paper = easel(root);
  let game = newGame(), left = SECONDS, kind, word, drawing = false, hide;
  root.insertAdjacentHTML('beforeend', '<div class="dcard"></div>');
  paper.side.insertAdjacentHTML('beforeend', '<div class="verdict"></div>');
  const card = $('.dcard', root), verdict = $('.verdict', root);
  const deal = () => { word = (decks[`${ctx.mode} ${kind}`] ??= dealer(DOODLES[ctx.mode][kind]))(); };
  const hud = () => ctx.hud(`${TEAMS.map((t, i) => `<span class="pl p${i} ${game.turn === i ? 'on' : ''}">${t}<b>${game.at[i]}/${FINISH}</b></span>`).join('')}<span>${KINDS[kind][0]}</span><span>⏱️ <b class="${drawing && left <= 10 ? 'hurry' : ''}">${left}</b></span>`);
  const board = () => `<div class="track">${Array.from({ length: FINISH + 1 }, (_, n) => `<i style="--c:${KINDS[kindAt(n)][1]}">${n === FINISH ? '🏁' : ''}${TEAMS.map((t, i) => (game.at[i] === n ? `<b class="p${i}"></b>` : '')).join('')}</i>`).join('')}</div>
    <div class="key">${Object.values(KINDS).map(([name, c]) => `<span><i style="--c:${c}"></i>${name}</span>`).join('')}</div>`;
  function show(html) {
    drawing = false;
    paper.lock(true);
    verdict.innerHTML = '';
    card.hidden = false;
    card.className = `dcard p${game.turn}`;
    card.innerHTML = html;
    hud();
  }
  function ready(news = '') {
    kind = kindAt(game.at[game.turn]);
    left = SECONDS;
    deal();
    show(`${news && `<p>${news}</p>`}<h2>${TEAMS[game.turn]} team, send up an artist</h2><p>Everybody else, close your eyes.</p>${board()}
      <div class="word"><span>${KINDS[kind][0]}</span></div><div class="row"><button class="big" data-d="peek">👀 Show the word</button><button class="big quiet" data-d="swap" hidden>Different word</button><button class="big save" data-d="go" hidden>Start drawing</button></div>`);
  }
  function peek() {
    const box = $('.word', card);
    box.innerHTML = `<b>${word}</b><span>${KINDS[kind][0]}</span>`;
    $$('[hidden]', card).forEach((b) => { b.hidden = false; });
    clearTimeout(hide);
    hide = ctx.later(() => { box.textContent = ''; }, 5000); // gone before anyone opens their eyes
  }
  function got() {
    sfx.power();
    burstAt($('.paper', root), { n: 40, emoji: ['⭐', '🎨'], size: 44 });
    show(`<p>It was <b>${word}</b></p><h2>${TEAMS[game.turn]} team got it!</h2>${board()}<div class="row"><button class="big save" data-d="roll">🎲 Roll the die</button></div>`);
  }
  function roll() {
    const n = 1 + Math.floor(Math.random() * 6), team = TEAMS[game.turn], news = `🎲 ${team} rolled a <b>${n}</b>`;
    game = next(game, n);
    if (game.at[game.turn] < FINISH) return ready(news);
    show(`<p>${news}</p><h2>${team} team made it!</h2>${board()}`);
    ctx.finish({ title: `${team} team wins!`, emoji: '🎨', text: `${TEAMS[1 - game.turn]} got to square ${game.at[1 - game.turn]} of ${FINISH}.` });
  }
  root.onclick = (e) => {
    const what = e.target.closest('[data-d]')?.dataset.d;
    if (!what || ctx.over) return;
    sfx.tap();
    if (what === 'swap') deal();
    if (what === 'peek' || what === 'swap') peek();
    if (what === 'go') {
      card.hidden = drawing = true;
      card.innerHTML = '';
      paper.wipe();
      paper.lock(false);
      verdict.innerHTML = `<button class="big p${game.turn}" data-d="got">They got it!</button>`;
      hud();
    }
    if (what === 'got') got();
    if (what === 'roll') roll();
  };
  ctx.onStop(() => { root.onclick = null; });
  ctx.every(() => {
    if (!drawing) return;
    if (--left <= 0) {
      sfx.bad();
      game = next(game);
      return ready(`Time’s up! It was <b>${word}</b>`);
    }
    if (left <= 10) sfx.hit();
    hud();
  }, 1000);
  ready();
}
