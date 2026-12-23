// Kitchen timers. Saved as end times in localStorage, so they survive a reload and ring in the Arcade (another page) too.
import { $$, setHTML } from './util.js';

const MIN = 60_000;
const read = () => { try { return JSON.parse(localStorage.getItem('timers')).filter((t) => t.end > 0); } catch { return []; } };
let timers = typeof localStorage === 'undefined' ? [] : read(); // no localStorage in the tests
const save = (list) => {
  timers = list.sort((a, b) => a.end - b.end);
  localStorage.setItem('timers', JSON.stringify(timers));
  draw();
};
export const timersRunning = () => timers.length > 0;
export const addTimer = (minutes) => { audio(); save([...timers, { id: `t${Date.now()}`, minutes, end: Date.now() + minutes * MIN }]); };
// One that's already ringing gets a minute from now, not from when it went off.
export const moreTime = (id) => save(timers.map((t) => (t.id === id ? { ...t, end: Math.max(t.end, Date.now()) + MIN } : t)));
export const stopTimer = (id) => save(timers.filter((t) => t.id !== id));

export function timeLeft(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), two = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/* ---------- what's on screen ---------- */
const QUICK = [5, 10, 20];
// The rows are only rebuilt when a timer comes or goes; the ticking digits are written on their own, so a tap never lands on a row being replaced.
export function draw() {
  const now = Date.now();
  for (const el of $$('.w-timer')) {
    setHTML(el, timers.length
      ? `<button class="t-open" data-timer-open>${timers.slice(0, 3).map((t) => `<span><b data-left="${t.id}"></b><small>${t.minutes} min</small></span>`).join('')}${timers.length > 3 ? `<small>+${timers.length - 3} more</small>` : ''}</button>`
      : `<div class="t-quick">${QUICK.map((m) => `<button data-timer="${m}" aria-label="Start a ${m} minute timer"><b>${m}</b> min</button>`).join('')}<button data-timer-open aria-label="Set a kitchen timer">⏲️ Timer</button></div>`);
  }
  for (const el of $$('.timer-rows')) {
    setHTML(el, timers.map((t) => `<div class="set-row"><div class="lbl"><b data-left="${t.id}"></b><small>${t.minutes} minute timer</small></div>
      <button class="pill-btn" data-timer-more="${t.id}">+1 min</button><button class="pill-btn danger" data-timer-stop="${t.id}">Stop</button></div>`).join(''));
  }
  for (const el of $$('[data-left]')) {
    const t = timers.find((x) => x.id === el.dataset.left), text = t && timeLeft(t.end - now);
    if (t && el.textContent !== text) el.textContent = text;
  }
}

/* ---------- ringing ---------- */
let ac;
// Browsers allow sound only after a tap. Starting a timer is one; kiosk.sh lifts the rule for a timer that outlives a reload.
function audio() {
  ac ??= new AudioContext();
  if (ac.state === 'suspended') ac.resume().catch(() => {});
}
function chime() {
  audio();
  if (ac.state !== 'running') return;
  for (const [i, freq] of [1047, 1319, 1047, 1319].entries()) {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.18;
    o.type = 'square';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + 0.18);
  }
}

// onRing: called twice a second while one is ringing, to wake the screen or pause a game.
export function startTimers(onRing) {
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet alarm';
  document.body.append(dlg);
  dlg.oncancel = (e) => e.preventDefault();
  let due = [], beat = 0;
  dlg.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('more' in b.dataset) due.forEach((t) => moreTime(t.id)); else due.forEach((t) => stopTimer(t.id));
    dlg.close();
  };
  const tick = () => {
    timers = read(); // another tab may have stopped one
    draw();
    due = timers.filter((t) => t.end <= Date.now());
    if (!due.length) return;
    onRing();
    setHTML(dlg, `<div class="bell">⏰</div><h2>Time’s up!</h2><p>${due.map((t) => `${t.minutes} minute timer`).join(' · ')}</p>
      <div class="row"><button class="pill-btn" data-more>+1 min</button><button class="pill-btn primary" data-stop autofocus>Stop</button></div>`);
    if (!dlg.open) dlg.showModal(); // again if the photo frame closed it
    if (beat++ % 4 === 0 && Date.now() - due.at(-1).end < 5 * MIN) chime(); // nobody home: quiet after 5 minutes, still on screen
  };
  tick();
  setInterval(tick, 500);
}
