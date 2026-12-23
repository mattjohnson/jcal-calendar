// Checks the app drawer extension (deploy/drawer) on the Pi: drives Chromium through the calendar, Netflix, YouTube and
// Disney+ with mouse taps, and checks the arrow is what a finger would hit, including over full-screen video.
// Usage, on the Pi: node scripts/drawer-check.mjs headless|screen   → screenshots and results.json in /tmp/jcal-drawer-check
// "screen" opens a second, kiosk-style Chromium on the Pi's display (its own profile) and closes it at the end.
// Its first run downloads Widevine into the new profile, which Chromium only turns on at the next start: run it twice.
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [mode = 'headless'] = process.argv.slice(2);
const ext = fileURLToPath(new URL('../deploy/drawer', import.meta.url));
const dir = '/tmp/jcal-drawer-check';
const out = `${dir}/out-${mode}`;
mkdirSync(out, { recursive: true });
const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SCREEN_ENV = { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0', XDG_RUNTIME_DIR: '/run/user/1000',
  DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus' };

const flags = [`--user-data-dir=${dir}/profile-${mode}`, `--load-extension=${ext}`, `--remote-debugging-port=${PORT}`,
  '--remote-allow-origins=*', '--no-first-run', '--password-store=basic', '--autoplay-policy=no-user-gesture-required'];
if (mode === 'headless') flags.push('--headless=new', '--disable-gpu', '--window-size=1920,1080',
  '--user-agent=Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36');
else flags.push('--kiosk', '--noerrdialogs', '--disable-session-crashed-bubble');
// Start on the calendar like the kiosk does: that page loads before the extension, which must catch up.
// Its own process group: the Pi's chromium is a launcher script, and killing only it would leave the browser running.
const chrome = spawn('chromium', [...flags, 'http://localhost:8080/'], { detached: true, stdio: 'ignore', env: { ...process.env, ...(mode === 'screen' ? SCREEN_ENV : {}) } });

const list = async () => (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
let pageTarget;
// Wait for the calendar's tab: a busy Pi can list a blank tab first.
for (let i = 0; i < 60 && !pageTarget; i++) {
  try { pageTarget = (await list()).find((t) => t.type === 'page' && t.url.startsWith('http://localhost:8080')); } catch {}
  if (!pageTarget) await sleep(500);
}
const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = (e) => j(new Error('websocket: ' + e.message)); });
let id = 0;
const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); };
const send = (method, params = {}) => new Promise((r, j) => {
  const n = ++id;
  pending.set(n, r);
  ws.send(JSON.stringify({ id: n, method, params }));
  setTimeout(() => j(new Error(`${method} timed out`)), 30000);
});
const js = async (expression) => (await send('Runtime.evaluate',
  { expression, awaitPromise: true, returnByValue: true, userGesture: true })).result?.result?.value;
const go = async (url, wait = 7000) => { await send('Page.navigate', { url }); await sleep(wait); };
const tap = async ([x, y], wait = 900) => {
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  await sleep(wait);
};
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 55 });
  writeFileSync(`${out}/${name}.jpg`, Buffer.from(r.result.data, 'base64'));
};
// Center of something inside the extension's shadow root, or null.
const where = (selector) => js(`(() => { const h = document.querySelector('[data-jcal-drawer]');
  const e = h && [...h.shadowRoot.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.getClientRects().length);
  if (!e) return null; const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
const appAt = (name) => js(`(() => { const b = [...document.querySelector('[data-jcal-drawer]').shadowRoot.querySelectorAll('.app')]
  .find((b) => b.textContent === ${JSON.stringify(name)}).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
const results = [];
const check = async (name) => {
  const arrow = await where('.arrow');
  const s = await js(`(() => { const h = document.querySelector('[data-jcal-drawer]');
    return { url: location.href.slice(0, 50), load: performance.getEntriesByType('navigation')[0]?.type, arrow: !!h,
      onTop: ${arrow ? `document.elementFromPoint(${arrow[0]}, ${arrow[1]}) === h` : 'false'},
      drawerOpen: !!h?.shadowRoot.querySelector('.open'), viewport: innerWidth + 'x' + innerHeight,
      fullscreen: document.fullscreenElement?.tagName ?? null }; })()`);
  results.push({ name, arrowAt: arrow, ...s });
  console.log(name, JSON.stringify({ arrowAt: arrow?.map(Math.round), ...s }));
  await shot(name);
  return s;
};
// At night and in photo-frame mode the calendar swallows the first tap to wake up (public/js/app.js), so wake it first.
const openDrawer = async () => {
  if (await js(`['night', 'photo-frame'].some((c) => document.body?.classList.contains(c))`)) await tap([200, 900]);
  await tap(await where('.arrow'));
};
const openApp = async (name) => { await openDrawer(); await tap(await appAt(name), 200); };
const pages = async () => (await list()).filter((t) => t.type === 'page').length;
const grim = (name) => { // what is really on the display, not just the page
  try { execFileSync('grim', ['-s', '0.5', `${out}/${name}-display.png`], { env: { ...process.env, ...SCREEN_ENV } }); } catch (e) { console.log('grim:', e.message); }
};

try {
  await send('Page.enable');
  await sleep(9000);
  await check('1-calendar');
  await openDrawer();
  await check('2-calendar-drawer-open');
  console.log('browser buttons on the calendar:', (await where('.back')) ? 'shown (wrong)' : 'hidden');
  await tap(await appAt('Netflix'), 9000);
  await check('3-netflix');
  // The drawer's browser buttons (only on sites; the calendar doesn't get them): Netflix home → sign-in page,
  // then Back to the home page and Forward to sign-in again.
  await go('https://www.netflix.com/login', 8000);
  await openDrawer();
  await tap(await where('.back'), 7000);
  await check('3b-back'); // netflix.com/
  await openDrawer();
  await tap(await where('.forward'), 8000);
  await check('3c-forward'); // netflix.com/login
  await openDrawer();
  await tap(await where('.reload'), 8000);
  await check('3d-reload'); // load: "reload"
  await openDrawer();
  await check('4-netflix-drawer-open');
  await tap(await appAt('Calendar'), 8000);
  await check('5-back-to-calendar');

  await go('https://www.youtube.com/watch?v=aqz-KE-bpKQ', 12000);
  await check('6-youtube-video');
  console.log('fullscreen:', await js(`(() => { const b = document.querySelector('.ytp-fullscreen-button'); if (!b) return 'no button'; b.click(); return 'clicked'; })()`));
  await sleep(3000);
  await check('7-youtube-fullscreen');
  if (mode === 'screen') grim('7-youtube-fullscreen');
  await openDrawer();
  await check('8-youtube-fullscreen-drawer-open');
  if (mode === 'screen') grim('8-youtube-fullscreen-drawer-open');
  await tap(await appAt('Disney+'), 10000);
  await check('9-disney');

  await js(`window.open('https://example.com/'); 'ok'`);
  await sleep(3000);
  // On screen the new tab hides ours, and a hidden tab gets no taps.
  await send('Page.bringToFront');
  await sleep(1000);
  const before = await pages();
  await openApp('Calendar');
  await sleep(6000);
  const after = await pages();
  console.log(`extra tab: ${before} pages before switching, ${after} after`);
  results.push({ name: 'extra-tab', before, after });

  // Browser settings open in a pop-up window over the kiosk (it has its own close button), not in the kiosk's tab.
  await openDrawer();
  await tap(await where('.settings'), 4000);
  const settings = (await list()).find((t) => t.url.startsWith('chrome://settings'));
  console.log('settings window:', settings ? 'open' : 'missing', '| kiosk tab still on', (await js('location.href')));
  results.push({ name: 'settings', open: !!settings });
  if (mode === 'screen') { await sleep(8000); grim('13-settings-window'); } // Settings takes a few seconds to draw on the Pi.
  if (settings) await fetch(`http://127.0.0.1:${PORT}/json/close/${settings.id}`);

  // Full screen for one element, on a plain page that won't undo it: a bare <video>, then a player <div> (Netflix-style).
  for (const [n, make] of [['video', `document.createElement('video')`], ['div', `document.createElement('div')`]]) {
    await go('https://example.com/', 5000);
    console.log(`${n} fullscreen:`, await js(`(() => { const e = ${make}; e.style.background = '#246'; document.body.append(e);
      return e.requestFullscreen().then(() => 'ok', (x) => x.message); })()`));
    await sleep(2500);
    await check(`11-${n}-fullscreen`);
    await openDrawer();
    await check(`12-${n}-fullscreen-after-tap`);
    if (mode === 'screen') grim(`12-${n}-fullscreen-after-tap`);
  }

  // Widevine end to end: Shaka Player's demo plays a Widevine-encrypted clip through Google's test license server.
  await go('https://shaka-player-demo.appspot.com/demo/#asset=https://storage.googleapis.com/shaka-demo-assets/angel-one-widevine/dash.mpd;license=https://cwip-shaka-proxy.appspot.com/no_auth;panel=HOME', 25000);
  const drm = await js(`(async () => {
    const access = await navigator.requestMediaKeySystemAccess('com.widevine.alpha', [{ initDataTypes: ['cenc'],
      videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }] }]).then(() => 'CDM present', (e) => 'no CDM: ' + e.message);
    const v = document.querySelector('video');
    return { access, playing: v ? { time: +v.currentTime.toFixed(1), paused: v.paused, error: v.error?.message ?? null } : 'no video',
      shakaError: document.querySelector('.shaka-error, #errorDisplay')?.textContent?.trim().slice(0, 120) || null };
  })()`);
  console.log('widevine:', JSON.stringify(drm));
  results.push({ name: 'widevine', ...drm });
  await shot('10-widevine');
} catch (e) {
  console.log('stopped:', e.message);
} finally {
  writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2));
  ws.close();
  process.kill(-chrome.pid);
}
