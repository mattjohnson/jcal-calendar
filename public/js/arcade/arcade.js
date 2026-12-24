// The arcade: the lobby, the sheet that starts a game, results and leaderboards. Each game is a module in this folder.
import { $, api, esc, toast, setHTML, ICONS } from '../util.js';
import { setupKeyboard } from '../keyboard.js';
import { startTimers } from '../timer.js';
import { sfx, isMuted, setMuted, celebrate, stopFx, raiseFx, pick } from './fx.js';
import { setupLock, lockArcade, syncLock, raiseLock } from './lock.js';
import { GAMES } from './games.js';
import { FAMILY, avatar, inFamily, remember } from './family.js';
import { bust } from './people.js';
import { CHOICES, isFace, randomFace, withChoice } from './looks.js';

const bar = $('#bar'), play = $('#play'), sheet = $('#sheet');
const AVATARS = ['🦖', '🦄', '🐙', '🚀', '🐱', '🐶', '🤖', '👻', '🐸', '🦊', '🐼', '🦁', '🐵', '🌈', '⚽', '🎸', '👑', '🐝', '🦋', '🐢', '🍕', '🍩', '⚡', '🌻'];
let boards = {}, ctx = null, touched = Date.now();

const reported = new Set(); // as in app.js: the kiosk has no developer tools
const report = (m) => reported.has(String(m)) || (reported.add(String(m)), api('/api/log', { method: 'POST', body: { message: `Arcade: ${m}` } }).catch(() => {}));
addEventListener('error', (e) => report(`${e.message} (${e.filename}:${e.lineno})`));
addEventListener('unhandledrejection', (e) => report(e.reason?.stack || e.reason));

// It's a calendar first: back to it ten minutes after the last touch.
addEventListener('pointerdown', () => { touched = Date.now(); }, true);
setInterval(() => { if (Date.now() - touched > 10 * 60_000) location.href = '/'; }, 15_000);

const boardOf = (game, mode) => boards[`${game.id}-${mode}`] || [];
const people = () => {
  const latest = new Map();
  for (const row of Object.values(boards).flat()) if (!(latest.get(row.name)?.at > row.at)) latest.set(row.name, row);
  return [...latest.values()].sort((a, b) => b.at - a.at);
};
const faceOf = (row, mood = 'smile') => (inFamily(row.name) ? avatar(row.name, mood) : isFace(row.emoji) ? bust(row.emoji, mood) : esc(row.emoji));
const countsWins = (game, mode) => game.wins || game.winsIn?.includes(mode);
const amount = (game, mode, n) => (countsWins(game, mode) ? `${n} ${n === 1 ? 'win' : 'wins'}` : n.toLocaleString());

/* ---------- top bar and lobby ---------- */
const muteButton = () => `<button class="chip" data-do="mute" aria-label="${isMuted() ? 'Turn sound on' : 'Turn sound off'}">${isMuted() ? '🔇' : '🔊'}</button>`;
const LOCK_BUTTON = '<button class="chip" data-do="lock" aria-label="Lock the games and videos">🔒</button>';

// A game's champion: the most wins over all its levels, or else the best score.
function champion(game) {
  const rows = game.modes.filter(([id]) => game.wins || !countsWins(game, id)).flatMap(([id]) => boardOf(game, id));
  if (!game.wins) return rows.sort((a, b) => b.score - a.score)[0];
  const sums = new Map();
  for (const row of rows) sums.set(row.name, { ...row, score: row.score + (sums.get(row.name)?.score ?? 0) });
  return [...sums.values()].sort((a, b) => b.score - a.score)[0];
}
const crown = (game) => { const top = champion(game); return top ? `<span class="crown"><i>👑</i>${faceOf(top)}<b>${esc(top.name)}</b></span>` : ''; };

function lobby() {
  leave();
  bar.innerHTML = `<h1>Arcade</h1><span class="grow"></span><button class="chip gold" data-do="hall">🏆 High scores</button><button class="chip" data-do="calendar">📅 Calendar</button>${muteButton()}${LOCK_BUTTON}`;
  play.className = 'lobby';
  play.innerHTML = GAMES.map((game, i) => `
    <button class="tile" data-i="${i}" style="--c:${game.color}">
      <span class="art">${game.art}</span>${crown(game)}
      <span class="label"><b>${game.name}</b><span class="who">${game.players}</span></span>
    </button>`).join('') + `<button class="tile surprise" data-i="any" style="--c:#fff3d6"><span class="art"><span class="dice">🎲</span></span><span class="label"><b>Surprise me</b></span></button>`;
}
play.addEventListener('click', (e) => {
  if (play.className === 'hall') return hallClick(e);
  const tile = e.target.closest('.tile');
  if (!tile) return;
  sfx.tap();
  openGame(tile.dataset.i === 'any' ? pick(GAMES) : GAMES[tile.dataset.i]);
});

const table = (game, mode, me) => {
  const rows = boardOf(game, mode).slice(0, 8);
  return rows.length ? `<ol class="scores">${rows.map((r, i) => `<li class="${r.name === me ? 'me' : ''}"><i>${['🥇', '🥈', '🥉'][i] || i + 1}</i><span>${faceOf(r)}</span><b>${esc(r.name)}</b><em>${amount(game, mode, r.score)}</em></li>`).join('')}</ol>`
    : '<p class="empty">No names here yet. Yours could be first!</p>';
};

const SCORED = GAMES.filter((g) => !g.party);
function openGame(game) {
  let shown = game.modes[0][0];
  const draw = () => {
    sheet.innerHTML = `<div class="start ${game.party ? 'party' : ''}" style="--c:${game.color}">
      <section><button class="x" data-do="close" aria-label="Close">${ICONS.close}</button><h2>${game.name}</h2><p>${game.how}</p>
        <div class="modes">${game.modes.map(([id, label, note]) => `<button data-mode="${id}"><b>${label}</b><small>${note}</small></button>`).join('')}</div></section>
      ${game.party ? '' : `<section class="lead"><h3>🏆 Leaderboard</h3>
        <div class="tabs">${game.modes.map(([id, label]) => `<button data-tab="${id}" class="${id === shown ? 'on' : ''}">${label}</button>`).join('')}</div>${table(game, shown)}</section>`}</div>`;
  };
  draw();
  sheet.onclick = (e) => {
    const b = e.target.closest('button');
    if (e.target === sheet || b?.dataset.do === 'close') return sheet.close();
    if (b?.dataset.tab) { shown = b.dataset.tab; draw(); }
    if (b?.dataset.mode) { sfx.power(); if (game.party) { sheet.close(); start(game, b.dataset.mode); } else choosePlayers(game, b.dataset.mode); }
  };
  sheet.oncancel = null;
  sheet.showModal();
}

/* ---------- who's playing ---------- */
const newcomers = []; // typed in since the page opened, and not on a leaderboard yet
const known = () => { // the family keep their places, so everyone finds themselves
  const others = [...newcomers, ...people()].filter((p, i, all) => !inFamily(p.name) && all.findIndex((q) => q.name.toLowerCase() === p.name.toLowerCase()) === i);
  return [...FAMILY.map(({ name }) => ({ name, emoji: '⭐' })), ...others.slice(0, FAMILY.length ? 5 : 17)];
};
const same = (a, b) => a && b && a.name.toLowerCase() === b.name.toLowerCase();

// Shows everyone in the sheet and calls onPick with one of them. `taken` can't be picked; `extra` is more buttons.
function pickPerson({ color, title, taken = [], extra = '', onPick, onExtra = () => {} }) {
  const body = (inner) => { sheet.innerHTML = `<div class="result" style="--c:${color}">${inner}</div>`; };
  const list = known();
  let face = randomFace(), emojis = false;
  const shownFace = () => (isFace(face) ? bust(face, 'smile') : face);
  // How do you look? Pick what's closest, or an emoji.
  const looks = () => {
    const from = $('.looks', sheet)?.scrollTop;
    body(`<h2>Make your face</h2><div class="maker"><div><span class="face">${shownFace()}</span><button class="chip" data-do="surprise">🎲 Surprise me</button><button class="chip" data-do="${emojis ? 'faces' : 'emojis'}">${emojis ? '🙂 Make a face' : '🦄 Use an emoji'}</button></div>
      ${emojis ? `<div class="faces">${AVATARS.map((a) => `<button data-face="${a}" aria-pressed="${a === face}">${a}</button>`).join('')}</div>`
    : `<div class="looks">${Object.entries(CHOICES).map(([what, list], i) => `<h3>${what}</h3><div>${list.map((c, n) => `<button data-choice="${i}" data-n="${n}" aria-label="${what} ${n + 1}" aria-pressed="${+face[2 + i] === n}" ${what === 'Hair' ? `>${bust(withChoice(face, i, n), 'smile')}` : `style="--s:${Array.isArray(c) ? c[0] : c}">`}</button>`).join('')}</div>`).join('')}</div>`}</div>
      <div class="row after"><button class="big quiet" data-do="people">Back</button><button class="big save" data-do="name">That’s me!</button></div>`);
    if (from) $('.looks', sheet).scrollTop = from;
  };
  const everyone = () => body(`${title}<div class="people">${list.map((p, i) => {
    const seat = taken.findIndex((t) => same(t, p));
    return `<button data-who="${i}" ${seat < 0 ? '' : `disabled class="seat p${seat}" data-seat="P${seat + 1}"`}><span>${faceOf(p)}</span><b>${esc(p.name)}</b></button>`;
  }).join('')}<button data-do="new"><span>➕</span><b>Someone new</b></button></div>${extra ? `<div class="row after">${extra}</div>` : ''}`);
  everyone();
  sheet.onclick = (e) => {
    const b = e.target.closest('button'), act = b?.dataset.do;
    if (!b) return;
    if (b.dataset.who) { sfx.coin(); return onPick(list[b.dataset.who]); }
    if (b.dataset.face) { face = b.dataset.face; looks(); return sfx.pop(6); }
    if (b.dataset.choice) { face = withChoice(face, +b.dataset.choice, b.dataset.n); looks(); return sfx.pop(6); }
    if (act === 'surprise') { face = emojis ? pick(AVATARS) : randomFace(); looks(); return sfx.pop(4); }
    if (act === 'emojis' || act === 'faces') { emojis = act === 'emojis'; face = emojis ? pick(AVATARS) : randomFace(); looks(); return sfx.tap(); }
    if (act === 'new') { sfx.tap(); return looks(); }
    if (act === 'name') {
      body(`<h2>What’s your name?</h2><div class="naming"><span class="face">${shownFace()}</span><input type="text" maxlength="12" autocomplete="off" aria-label="Your name" placeholder="Name"><button class="big" data-do="named">OK</button></div><div class="row after"><button class="big quiet" data-do="new">Back</button></div>`);
      return $('input', sheet).focus();
    }
    if (act === 'people') return everyone();
    if (act === 'named') {
      const name = $('input', sheet).value.trim(), who = { name, emoji: face };
      if (!name || taken.some((t) => same(t, who))) return $('input', sheet).focus();
      document.activeElement?.blur?.();
      newcomers.unshift(who);
      sfx.coin();
      return onPick(who);
    }
    onExtra(act);
  };
  sheet.oncancel = (e) => e.preventDefault();
}

const seatsOf = (mode) => parseInt(mode, 10) || 1;
let lastTime = []; // who played last, for one tap
function choosePlayers(game, mode) {
  const seats = seatsOf(mode), picks = [];
  const go = () => { lastTime = picks; sheet.close(); start(game, mode, picks); };
  const next = () => {
    if (picks.length === seats) return go();
    const n = picks.length, again = !n && lastTime.length === seats && lastTime.every(Boolean);
    pickPerson({
      color: game.color, taken: picks,
      title: seats === 1 ? '<h2>Who’s playing?</h2>' : `<h2><span class="seat p${n}">Player ${n + 1}</span> Who are you?</h2>`,
      extra: `<button class="big quiet" data-do="back">Back</button>${again ? `<button class="big save" data-do="same">${lastTime.map((p) => faceOf(p)).join('')} Same again</button>` : ''}<button class="big quiet" data-do="guest">${seats === 1 ? 'Just play' : 'Skip'}</button>`,
      onPick: (who) => { picks.push(who); next(); },
      onExtra: (act) => {
        sfx.tap();
        if (act === 'same') { picks.push(...lastTime); go(); }
        if (act === 'guest') { picks.push(null); next(); }
        if (act === 'back') { if (n) { picks.pop(); next(); } else { sheet.close(); lobby(); openGame(game); } }
      },
    });
  };
  if (!sheet.open) sheet.showModal();
  next();
}

/* ---------- the high scores ---------- */
let hallGame = SCORED[0], hallMode = null, clearing = null;
function hall() {
  leave();
  clearing = null;
  bar.innerHTML = `<button class="chip" data-do="lobby">${ICONS.left} Games</button><h1>High scores</h1><span class="grow"></span>${muteButton()}${LOCK_BUTTON}`;
  play.className = 'hall';
  drawHall();
}
function drawHall() {
  const game = hallGame, played = (g) => g.modes.some(([id]) => boardOf(g, id).length);
  const mode = hallMode ?? (game.modes.find(([id]) => boardOf(game, id).length) || game.modes[0])[0];
  const rows = boardOf(game, mode).slice(0, 10), nth = (i) => `${i + 1}${['ST', 'ND', 'RD'][i] || 'TH'}`;
  setHTML(play, `<nav>${SCORED.map((g, i) => `<button data-game="${i}" class="${g === game ? 'on' : ''}" style="--c:${g.color}"><b>${g.name}</b>${played(g) ? faceOf(champion(g) || boardOf(g, g.modes.find(([id]) => boardOf(g, id).length)[0])[0]) : ''}</button>`).join('')}</nav>
    <section class="screen" style="--c:${game.color}"><h2>${game.name}</h2>
      <div class="tabs">${game.modes.map(([id, label]) => `<button data-mode-tab="${id}" class="${id === mode ? 'on' : ''}">${label}</button>`).join('')}</div>
      ${rows.length ? `<ol>${rows.map((r, i) => `<li style="--n:${i}"><i>${nth(i)}</i><span>${faceOf(r)}</span><b>${esc(r.name)}</b><em>${amount(game, mode, r.score)}</em></li>`).join('')}</ol>` : '<p class="insert">No scores yet.<br>Step right up!</p>'}
      <footer>${clearing ? `<b>Erase ${clearing === 'all' ? 'every score in the arcade' : `all ${game.name} scores`}?</b><button class="big danger" data-clear="yes">Yes, erase</button><button class="big quiet" data-clear="no">Keep them</button>`
    : `<button class="big save" data-clear="play">Play ${game.name}</button><span class="grow"></span>${Object.values(boards).some((b) => b.length) ? `${played(game) ? '<button class="chip" data-clear="game">Clear this game</button>' : ''}<button class="chip" data-clear="all">Clear everything</button>` : ''}`}</footer></section>`);
}
async function hallClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  const { game, modeTab, clear } = b.dataset;
  sfx.tap();
  if (clear === 'play') { const chosen = hallGame; lobby(); return openGame(chosen); }
  if (game) { hallGame = SCORED[game]; hallMode = null; }
  if (modeTab) hallMode = modeTab;
  if (clear === 'yes') {
    try { boards = await api(`/api/arcade${clearing === 'all' ? '' : `?game=${hallGame.id}`}`, { method: 'DELETE' }); toast('Scores cleared'); sfx.boom(); } catch (err) { toast(err.message); }
  }
  clearing = clear === 'game' || clear === 'all' ? clear : null;
  if (play.className === 'hall') drawHall();
}

/* ---------- playing ---------- */
function leave() {
  if (ctx) ctx.gone = true; // its module may still be loading
  ctx?.stops.forEach((f) => f());
  ctx = null;
  stopFx();
  play.onpointerdown = play.onpointermove = play.onpointerup = play.onpointercancel = null;
  play.replaceChildren();
  $('.ready')?.remove();
}

function start(game, mode, players = []) {
  leave();
  const label = game.modes.find(([id]) => id === mode)[1], hi = !countsWins(game, mode) && boardOf(game, mode)[0]; // the score to beat
  bar.innerHTML = `<button class="chip" data-do="lobby">${ICONS.left} Games</button><h1>${game.name}<small>${label}</small></h1>${hi ? `<span class="hi">HI <b>${hi.score.toLocaleString()}</b> ${faceOf(hi)}</span>` : ''}<div id="hud"></div>
    ${game.action ? '<button class="chip" data-do="pause" aria-label="Pause">⏸️</button>' : ''}<button class="chip" data-do="again" aria-label="Start again">🔄</button>${muteButton()}${LOCK_BUTTON}`;
  play.className = `game g-${game.id}`;
  play.style.setProperty('--c', game.color);
  const mine = ctx = {
    mode, players, stops: [], over: false, paused: false,
    name: (p, otherwise) => players[p]?.name || otherwise,
    tag: (p, otherwise) => esc(mine.name(p, otherwise)), // the same, for HTML
    onStop: (f) => mine.stops.push(f),
    // Timers that die with the game, so nothing fires into the next one.
    later: (f, ms) => { const t = setTimeout(f, ms); mine.stops.push(() => clearTimeout(t)); return t; },
    every: (f, ms) => { const t = setInterval(() => mine.paused || mine.over || f(), ms); mine.stops.push(() => clearInterval(t)); return t; },
    hud: (html) => setHTML($('#hud'), html), // asked every frame, written only when it changes
    // { title, emoji, hero? (a picture instead of the emoji), text?, score? (points), win? (one win), by? (which player won, 0 first), lost? }
    finish(result) {
      if (mine.over) return;
      mine.over = true;
      mine.later(() => showResult(game, mode, result), 700);
    },
  };
  remember(players);
  game.start(play, ctx);
  if (!players.some(Boolean)) return;
  document.body.insertAdjacentHTML('beforeend', `<div class="ready" aria-hidden="true">${players.map((p, i) => `<span class="p${i}">${p ? `${faceOf(p)}<b>${esc(p.name)}</b>` : `<b>Player ${i + 1}</b>`}</span>`).join('<i>VS</i>')}${players.length === 1 ? '<i>Ready?</i>' : ''}</div>`);
  const ready = $('.ready');
  setTimeout(() => ready.remove(), 1500);
}

function pause(on) {
  if (!ctx || ctx.over || ctx.paused === on) return;
  ctx.paused = on;
  $('.paused')?.remove();
  if (!on) return ctx.onResume?.();
  play.insertAdjacentHTML('beforeend', '<button class="paused"><b>Paused</b>Tap to keep playing</button>');
  $('.paused').onclick = () => pause(false);
}

bar.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (!b) return;
  if (b.dataset.do === 'calendar') location.href = '/';
  if (b.dataset.do === 'mute') { setMuted(!isMuted()); b.outerHTML = muteButton(); }
  if (b.dataset.do === 'lock') lockArcade();
  if (b.dataset.do === 'lobby') lobby();
  if (b.dataset.do === 'hall') hall();
  if (b.dataset.do === 'pause') pause(!ctx.paused);
  if (b.dataset.do === 'again') again();
  sfx.tap();
});
let current = null;
const again = () => start(current.game, current.mode, current.players);

/* ---------- results ---------- */
function showResult(game, mode, { title, emoji, hero, text = '', score, win, lost, by = 0 }) {
  const { players } = ctx, value = win ? 1 : score, before = boardOf(game, mode);
  let who = players[by];
  const foot = `<div class="row"><button class="big" data-do="again">Play again</button>${game.party ? '' : '<button class="big quiet" data-do="players">👥 Change players</button>'}<button class="big quiet" data-do="lobby">All games</button></div>`;
  const onclick = (e) => { // no closing by a tap outside: a stray one would throw the score away
    const act = e.target.closest('button')?.dataset.do;
    if (act === 'again') { sheet.close(); again(); }
    if (act === 'players') { sfx.tap(); choosePlayers(game, mode); }
    if (act === 'lobby') { sheet.close(); lobby(); }
    if (act === 'save') {
      sfx.tap();
      if (who) save(); else pickPerson({ color: game.color, title: '<h2>Who played?</h2>', onPick: (p) => { who = p; save(); } });
    }
  };
  const show = (saved) => {
    const rows = boardOf(game, mode), rank = saved ? rows.findIndex((r) => same(r, who)) : -1, old = before.find((r) => same(r, who))?.score ?? 0;
    const record = !win && value > (before[0]?.score ?? 0), best = !win && old && value > old;
    const cry = !who || !(value > 0) ? '' : record ? 'New high score!' : best ? 'Your best yet!' : '';
    const picture = lost && hero ? hero : who ? faceOf(who, lost ? 'dizzy' : 'laugh') : hero || emoji;
    sheet.innerHTML = `<div class="result ${saved ? 'ranked' : ''}" style="--c:${game.color}"><div>${cry ? `<p class="cry">${cry}</p>` : ''}<div class="hero ${lost ? 'sad' : ''}">${picture}</div><h2>${win && who ? `${esc(who.name)} wins!` : title}</h2>
      ${win || score === undefined ? '' : `<p class="points">${score.toLocaleString()}</p>`}<p>${text}</p>${value > 0 && !saved ? '<button class="big save" data-do="save">🏆 Put my name on it</button>' : ''}</div>
      ${saved ? `<div class="lead"><h3>🏆 ${game.name}</h3>${table(game, mode, who.name)}${rank > 7 ? `<p>${esc(who.name)} is number ${rank + 1}</p>` : ''}</div>` : ''}${foot}</div>`;
    sheet.onclick = onclick;
    sheet.oncancel = (e) => e.preventDefault();
  };
  const save = async () => {
    try {
      boards = await api('/api/arcade', { method: 'POST', body: { board: `${game.id}-${mode}`, name: who.name, emoji: who.emoji, score: value, add: !!win } });
    } catch (e) { return toast(e.message); }
    if (sheet.open && sheet.onclick === onclick || $('.people', sheet) || $('.naming', sheet)) show(true);
  };
  show(false);
  if (who && value > 0) { $('[data-do=save]', sheet)?.remove(); save().then(() => { if (sheet.onclick === onclick && !$('.ranked', sheet) && boardOf(game, mode) === before) show(false); }); }
  sheet.showModal();
  raiseLock(); // it may have locked as the game ended
  raiseFx();
  if (lost) sfx.lose(); else celebrate([emoji, '⭐', '🎉']);
}

for (const game of GAMES) { // remembered here so "Play again" knows what to start
  const run = game.start;
  game.start = (root, c) => { current = { game, mode: c.mode, players: c.players }; run(root, c); };
}

document.addEventListener('visibilitychange', () => { if (document.hidden && current?.game.action) pause(true); });
const pauseAction = () => current?.game.action && pause(true);
startTimers(pauseAction); // the kitchen timer rings here too
setupLock(pauseAction);
const settings = await api('/api/settings').catch(() => null);
setupKeyboard(() => settings?.display.keyboard ?? true);
const load = (f) => f().catch(() => new Promise((r) => setTimeout(r, 1000)).then(f)).catch((e) => report(e.message)); // the first try can fail while the browser is starting
await load(async () => { boards = await api('/api/arcade'); });
await load(syncLock); // before the games show
lobby();
