// The app drawer: Chromium runs this in every page, so a small arrow sits on the right edge of the calendar,
// Netflix, YouTube… Tap it for the list of apps and the volume; tap an app and the same tab goes there.
const APPS = [
  { name: 'Calendar', url: 'http://localhost:8080/', icon: 'calendar.svg' },
  { name: 'Arcade', url: 'http://localhost:8080/arcade.html', icon: 'arcade.svg' },
  { name: 'Draw', url: 'http://localhost:8080/draw.html', icon: 'draw.svg' },
  { name: 'YouTube', url: 'https://www.youtube.com/', icon: 'youtube.png' },
  { name: 'YouTube Kids', url: 'https://www.youtubekids.com/', icon: 'youtube-kids.png' },
  { name: 'Netflix', url: 'https://www.netflix.com/', icon: 'netflix.png' },
  { name: 'Disney+', url: 'https://www.disneyplus.com/', icon: 'disney.png' },
  { name: 'Apple Music', url: 'https://music.apple.com/', icon: 'apple-music.png' },
];

const CSS = `
  button { font: 500 22px system-ui, sans-serif; color: #fff; border: 0; margin: 0; cursor: pointer;
    pointer-events: auto; -webkit-tap-highlight-color: transparent; }
  .arrow { position: fixed; right: 0; top: 50%; width: 32px; height: 88px; margin-top: -44px; padding: 0;
    border-radius: 16px 0 0 16px; background: rgba(20, 24, 32, .6); backdrop-filter: blur(8px);
    display: grid; place-items: center; }
  .arrow::before { content: ''; width: 11px; height: 11px; margin-left: 7px;
    border-left: 3px solid #fff; border-bottom: 3px solid #fff; transform: rotate(45deg); }
  .scrim { position: fixed; inset: 0; background: rgba(0, 0, 0, .35); opacity: 0; transition: opacity .2s; }
  .drawer { position: fixed; top: 0; right: 0; bottom: 0; width: 320px; padding: 24px 16px; box-sizing: border-box;
    background: rgba(22, 27, 37, .94); backdrop-filter: blur(16px); display: flex; flex-direction: column;
    gap: 8px; overflow-y: auto; transform: translateX(100%); transition: transform .2s; }
  .open .scrim { opacity: 1; pointer-events: auto; }
  .open .drawer { transform: none; pointer-events: auto; }
  .open .arrow { display: none; }
  .app { display: flex; align-items: center; gap: 16px; min-height: 64px; padding: 0 16px; border-radius: 14px;
    background: transparent; text-align: left; }
  .app.current { background: rgba(255, 255, 255, .14); }
  img { width: 48px; height: 48px; border-radius: 11px; flex: none; }
  .browser { display: flex; gap: 8px; margin-bottom: 8px; }
  .browser button { flex: 1; height: 56px; border-radius: 14px; background: rgba(255, 255, 255, .08);
    display: grid; place-items: center; }
  .volume { display: flex; align-items: center; gap: 12px; margin-top: auto; padding-right: 16px; }
  .volume[hidden] { display: none; }
  .volume button { width: 60px; height: 64px; flex: none; border-radius: 14px; background: transparent; display: grid; place-items: center; }
  .volume input { flex: 1; min-width: 0; height: 64px; margin: 0; accent-color: #7aa7ff; cursor: pointer; }
  .volume + .settings { margin-top: 0; }
  .volume[hidden] + .settings { margin-top: auto; }
  svg { width: 26px; height: 26px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round;
    stroke-linejoin: round; flex: none; }
`;

// Built with createElement, not innerHTML: YouTube enforces Trusted Types, which rejects innerHTML.
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
// The calendar's own icons (public/index.html), drawn the same way.
const ICONS = {
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  reload: 'M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  muted: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  gear: 'M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
};
const icon = (d) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
};

const host = el('div');
host.dataset.jcalDrawer = '';
// A popover lives in the browser's top layer, the only place a full-screen video player can't cover.
host.setAttribute('popover', 'manual');
host.style.cssText = 'position: fixed; inset: 0; width: 100vw; height: 100vh; max-width: none; max-height: none;'
  + 'margin: 0; padding: 0; border: 0; background: transparent; overflow: visible; pointer-events: none;';

const wrap = el('div');
const close = () => wrap.classList.remove('open');
// The kiosk has no browser buttons, so the drawer carries the ones people need.
const button = (name, label, onclick) => el('button', { className: name, ariaLabel: label, onclick: () => { close(); onclick(); } }, icon(ICONS[name]));
// The speaker's volume, read each time the drawer opens. Hidden where there's no speaker to control.
let muted = false;
const slider = el('input', { type: 'range', min: 0, max: 100, step: 5, ariaLabel: 'Volume', onchange: () => setVolume(false) });
const mute = el('button', { onclick: () => setVolume(!muted) });
const volume = el('div', { className: 'volume', hidden: true }, mute, slider);
const showVolume = (v) => {
  volume.hidden = !v?.available;
  if (volume.hidden) return;
  muted = v.muted;
  slider.value = v.level;
  mute.ariaLabel = muted ? 'Unmute' : 'Mute';
  mute.replaceChildren(icon(muted ? ICONS.muted : ICONS.sound));
};
const askVolume = (v) => chrome.runtime.sendMessage({ volume: v }).then(showVolume);
const setVolume = (mutedNow) => askVolume({ level: Number(slider.value), muted: mutedNow });
const open = () => { wrap.classList.add('open'); askVolume({}); };
const here = location.hostname;
// The calendar, the arcade and Draw share an address, so for those the page counts too.
const isCurrent = (app) => { const u = new URL(app.url); return u.hostname === here && (u.origin !== new URL(APPS[0].url).origin || u.pathname === location.pathname); };
const arrow = el('button', { className: 'arrow', ariaLabel: 'Apps', onclick: open });
const settings = el('button', { className: 'app settings', onclick: () => { close(); chrome.runtime.sendMessage({ settings: true }); } },
  icon(ICONS.gear), 'Browser settings');
wrap.append(
  arrow,
  el('div', { className: 'scrim', onclick: close }),
  el('nav', { className: 'drawer', ariaLabel: 'Apps' },
    // The calendar, the arcade and Draw have their own navigation and never need them.
    ...(here === new URL(APPS[0].url).hostname ? [] : [el('div', { className: 'browser' }, button('back', 'Back', () => history.back()),
      button('forward', 'Forward', () => history.forward()), button('reload', 'Reload', () => location.reload()))]),
    ...APPS.map((app) => {
    const current = isCurrent(app);
    return el('button', {
      className: current ? 'app current' : 'app',
      onclick: () => { close(); if (!current) chrome.runtime.sendMessage({ open: app.url }); },
    }, el('img', { src: chrome.runtime.getURL(`icons/${app.icon}`), alt: '' }), app.name);
  }),
    volume, settings),
);
host.attachShadow({ mode: 'open' }).append(el('style', { textContent: CSS }), wrap);
const attach = () => {
  if (!document.documentElement) return; // too early: the next check adds it
  if (!host.isConnected) document.documentElement.append(host);
  if (host.matches(':popover-open')) host.hidePopover(); // showing again puts us back on top of the top layer
  host.showPopover();
};
attach();
// Settings → Display → Start over. Only the calendar's own page may ask.
if (location.origin === new URL(APPS[0].url).origin) window.addEventListener('jcal-erase', () => chrome.runtime.sendMessage({ erase: true }));
// The Arcade's lock (public/js/arcade/lock.js) covers video too, not music. Its PIN pad brings people back here.
// Asked again every 15 seconds, for when the time runs out in the middle of a video.
if (/(^|\.)(youtube|youtubekids|netflix|disneyplus|tv\.apple)\.com$/.test(here)) {
  const checkLock = async () => {
    const s = await chrome.runtime.sendMessage({ lock: true });
    if (s?.locked) location.replace(`${APPS[0].url}arcade.html?next=${encodeURIComponent(location.href)}`);
  };
  checkLock();
  setInterval(checkLock, 15_000);
}
// Entering full screen puts the player above us in the top layer.
document.addEventListener('fullscreenchange', attach);
// Runs as the page starts loading, so the arrow is there before a slow site finishes. Disney+ rebuilds the
// whole page after loading, which throws the arrow away; this puts it back.
setInterval(() => host.isConnected || attach(), 1000);
// While one element (a video, a player) is full screen, everything outside it is inert: the arrow still shows but
// taps go through it. So catch taps on its spot first, leave full screen and open the drawer.
window.addEventListener('click', (e) => {
  const fs = document.fullscreenElement;
  if (!fs || fs.contains(host)) return;
  const r = arrow.getBoundingClientRect();
  if (e.clientX < r.left || e.clientY < r.top || e.clientY > r.bottom) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  document.exitFullscreen();
  open();
}, true);
