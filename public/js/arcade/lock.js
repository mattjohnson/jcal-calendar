// The Arcade's lock: a PIN pad over everything, the game underneath included, so nobody loses a game to it.
// The app drawer sends locked video sites here too, as arcade.html?next=<the site> (deploy/drawer/drawer.js).
// The server keeps the lock and counts the wrong guesses (server/pin.js).
import { $, api, toast, setHTML } from '../util.js';
import { sfx } from './fx.js';

const TEASES = [
  ['🕵️', 'Nice try, secret agent. Your cover is blown!'],
  ['🥔', 'A potato guessed that one too. It was also wrong.'],
  ['🐔', 'Bawk bawk! Even the chickens know that’s not it.'],
  ['🧦', 'Nope! That’s the number of socks lost in the dryer.'],
  ['🦥', 'A sloth is guessing too. So far it’s a tie.'],
  ['🍕', 'Wrong PIN, but it might work for ordering a pizza.'],
  ['🤖', 'Beep boop. Sneaky kid detected. Beep boop.'],
  ['🦄', 'So close! Just kidding. Not even a little bit.'],
  ['🧀', 'That guess was a bit cheesy.'],
  ['🐸', 'Ribbit! That’s frog for “nope”.'],
  ['🧙', 'You forgot to say abracadabra. It wouldn’t have helped.'],
  ['🐢', 'Take your time. The lock isn’t going anywhere.'],
  ['🎺', 'Wah wah waaaaah.'],
  ['🥦', 'Hint: eat a whole plate of broccoli, then ask a grown-up.'],
  ['👃', 'I smell a guess! Pee-yew, it’s a wrong one.'],
  ['🐧', 'The penguins held a meeting. They voted no.'],
  ['🦖', 'Dinosaurs couldn’t guess it either, and look what happened to them.'],
  ['🛋️', 'Have you tried looking for the PIN under the couch?'],
  ['🍌', 'That guess slipped on a banana peel.'],
  ['👑', 'Bravo! You are now the champion of wrong numbers.'],
];
const TIMES = [[15, '15 minutes'], [30, '30 minutes'], [45, '45 minutes'], [60, '1 hour'], [0, 'No limit']];

const dlg = $('#lock');
let video = new URLSearchParams(location.search).get('next'); // where to go once it's unlocked
if (!video?.startsWith('https://')) video = null; // never a javascript: address
const what = video ? 'Videos are' : 'The Arcade is';
let onLock, digits = '', pin = '', tease = null, waitUntil = 0; // pin: the right one, while picking for how long
let next = Math.floor(Math.random() * TEASES.length); // in turn from here, so none comes twice in a row

function draw() {
  const wait = Math.ceil((waitUntil - Date.now()) / 60_000);
  const [face, title, text] = pin ? ['🎉', 'Unlocked!', 'How long can the games and videos stay open?']
    : wait > 0 ? ['😴', 'The lock is taking a nap', `Ten wrong guesses wore it out! Try again in ${wait} ${wait === 1 ? 'minute' : 'minutes'}.`]
      : [tease?.[0] ?? '🔒', `${what} locked`, tease?.[1] ?? 'Ask a grown-up to type the PIN.'];
  const keys = pin ? `<div class="times">${TIMES.map(([m, label]) => `<button class="big" data-minutes="${m}">${label}</button>`).join('')}<button class="big quiet" data-key="keep">Keep it locked</button></div>`
    : wait > 0 ? ''
      : `<div><p class="pin-dots" aria-label="${digits.length} digits typed">${'●'.repeat(digits.length) || '&nbsp;'}</p>
        <div class="pinpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-key="${n}">${n}</button>`).join('')}<button data-key="back" aria-label="Delete a digit">⌫</button><button data-key="0">0</button><button class="primary" data-key="ok">OK</button></div></div>`;
  setHTML(dlg, `<div class="says"><div class="face">${face}</div><h2>${title}</h2><p role="status">${text}</p><button class="chip" data-key="calendar">📅 Calendar</button></div>${keys}`);
}

export async function syncLock() {
  const s = await api('/api/arcade/lock');
  waitUntil = Date.now() + s.waitMs;
  if (!s.locked && video) { // the lock stays up while the site loads; if it never does, the next check shows the games
    location.replace(video);
    video = null;
    return;
  }
  if (!s.locked) return dlg.close();
  if (!dlg.open) {
    if ($('.alarm[open]')) return; // a kitchen timer is ringing: its Stop button comes first
    digits = pin = '';
    tease = null;
    onLock();
    dlg.showModal();
  }
  draw();
}

export async function lockArcade() {
  try {
    await api('/api/arcade/lock', { method: 'PUT', body: {} });
    await syncLock();
  } catch (e) { toast(e.message); }
}

// Back on top of a dialog that opened after it.
export function raiseLock() {
  if (!dlg.open) return;
  dlg.close();
  dlg.showModal();
}

const unlock = (body) => api('/api/arcade/unlock', { method: 'POST', body });

async function guess() {
  const typed = digits;
  digits = '';
  try {
    await unlock({ pin: typed });
    pin = typed;
    tease = null;
    sfx.power();
    draw();
  } catch (e) {
    if (e.status !== 403) toast(e.message);
    else {
      tease = TEASES[next++ % TEASES.length];
      sfx.bad();
    }
    await syncLock(); // the tenth starts the wait
    $('.face', dlg)?.animate([0, -24, 24, -16, 16, 0].map((x) => ({ transform: `translateX(${x}px)` })), 400);
  }
}

async function open(minutes) {
  const typed = pin;
  pin = '';
  await unlock({ pin: typed, minutes });
  sfx.coin();
  await syncLock();
}

export function setupLock(f) {
  onLock = f;
  dlg.oncancel = (e) => e.preventDefault();
  dlg.onclick = async (e) => {
    const { key, minutes } = e.target.closest('button')?.dataset ?? {};
    try {
      if (minutes) return pin && await open(+minutes); // not twice for a double tap
      if (!key) return;
      if (key === 'calendar') { location.href = '/'; return; }
      if (key === 'ok') return digits && await guess();
      sfx.tap();
      if (key === 'keep') pin = '';
      else digits = key === 'back' ? digits.slice(0, -1) : (digits + key).slice(0, 8);
      draw();
    } catch (err) { draw(); toast(err.message); }
  };
  setInterval(() => syncLock().catch(() => {}), 15_000); // the next one will do
}
