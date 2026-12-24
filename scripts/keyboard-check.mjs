// Checks the touch keyboard on other sites (deploy/drawer/keyboard.js) in an invisible Chromium, on Debian or the Pi:
// taps text boxes and keys, and checks what was typed. Submits nothing. Also the drawer's volume, which it puts back.
// Usage: node scripts/keyboard-check.mjs [https://a-site ...]   → a screenshot of each site in /tmp/jcal-keyboard-check
import { spawn } from 'node:child_process';
import http from 'node:http';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = '/tmp/jcal-keyboard-check', PORT = 9556, WEB = 8096;
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const at = (y) => `style="position:absolute;left:100px;top:${y}px;width:400px;height:40px"`;
const PAGE = `<body style="margin:0;height:700px"><form onsubmit="event.preventDefault();window.sent=(window.sent||0)+1">
  <input id=text ${at(50)} oninput="window.inputs=(window.inputs||0)+1"><input id=pw type=password ${at(120)}><input id=short maxlength=2 ${at(190)}></form>
  <div id=rich contenteditable ${at(260)}></div><iframe src="http://127.0.0.2:${WEB}/frame" ${at(330)}></iframe><input id=pin maxlength=1 value="" onkeydown="if(/^[0-9]$/.test(event.key)){event.preventDefault();window.pinned=(window.pinned||'')+event.key+event.keyCode+event.code}else if(event.key==='Backspace')window.pinned=''" ${at(400)}><input id=low style="position:fixed;left:100px;bottom:20px;width:400px;height:40px">
  <button id=other ${at(500)}>other</button>`;
const web = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end(q.url === '/frame'
  ? '<body style="margin:0"><input id=f style="width:300px;height:30px" oninput="parent.postMessage(this.value,\'*\')">' : `${PAGE}<script>onmessage=e=>window.framed=e.data</script>`); }).listen(WEB, '0.0.0.0');
// The binary itself: Debian's launcher script would also load the installed copy of the extension.
const chrome = spawn('/usr/lib/chromium/chromium', ['--headless=new', '--disable-gpu', '--window-size=1920,1080', `--user-data-dir=${dir}/profile`,
  `--load-extension=${fileURLToPath(new URL('../deploy/drawer', import.meta.url))}`, `--remote-debugging-port=${PORT}`, '--remote-allow-origins=*',
  '--no-first-run', '--password-store=basic', '--user-agent=Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36',
  'about:blank'], { detached: true, stdio: 'ignore' });
let failed = 0;
try {
  let t;
  for (let i = 0; i < 50 && !t; i++) { await sleep(300); try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page'); } catch {} }
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); };
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.result?.value;
  const tap = async ([x, y], wait = 120) => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(wait);
  };
  const shot = async (name) => writeFileSync(`${dir}/${name}.jpg`, Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 60 })).result.data, 'base64'));
  const up = () => js(`!!document.querySelector('[data-jcal-keyboard]')?.matches(':popover-open')`);
  const middle = (find) => js(`(() => { const e = ${find}; if (!e) return null; const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
  const press = async (...keys) => { for (const k of keys) await tap(await middle(`[...document.querySelector('[data-jcal-keyboard]').shadowRoot.querySelectorAll('button')].find((b) => b.dataset.k === ${JSON.stringify(k)})`)); };
  const box = async (name) => tap(await middle(`document.getElementById('${name}')`), 500);
  const check = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '-', e.message.split('\n').slice(0, 4).join(' ')); } };

  await sleep(1000);
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB}/` });
  await sleep(1500);
  await check('hidden until a box is tapped', async () => assert.equal(await up(), false));
  await check('types with shift, symbols, backspace, and the site hears it', async () => {
    await box('text'); assert.equal(await up(), true);
    await press('shift', 'H', 'i', 'x', 'back', 'layout', '!', 'layout', '@', '.com');
    assert.equal(await js('text.value'), 'Hi!@.com'); assert.equal(await js('inputs'), 10);
    await shot('keys');
  });
  await check('Enter submits the form once', async () => { await press('enter'); assert.equal(await js('sent'), 1); });
  await check('password box', async () => { await box('pw'); await press('a', '1'); assert.equal(await js('pw.value'), 'a1'); });
  await check('maxlength holds', async () => { await box('short'); await press('a', 'b', 'c'); assert.equal(await js('short.value'), 'ab'); });
  await check('a PIN box that only listens for keydown, like Disney+', async () => {
    await box('pin'); await press('2', '4'); assert.equal(await js('pinned'), '250Digit2452Digit4'); assert.equal(await js('pin.value'), '');
    await press('back'); assert.equal(await js('pinned'), '');
  });
  await check('rich text box', async () => { await box('rich'); await press('o', 'k'); assert.equal(await js('rich.textContent'), 'ok'); });
  await check('a box in another site’s frame', async () => { await tap([200, 345], 600); assert.equal(await up(), true); await press('y', 'o'); assert.equal(await js('framed'), 'yo'); });
  await check('a page can’t press the keys itself', async () => {
    await js(`[...document.querySelector('[data-jcal-keyboard]').shadowRoot.querySelectorAll('button')].find((b) => b.dataset.k === 'q').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))`);
    await sleep(300); assert.equal(await js('framed'), 'yo');
  });
  await check('a box at the bottom moves the keys to the top', async () => { await press('done'); await box('low'); assert.equal(await up(), true); assert.ok((await middle(`document.querySelector('[data-jcal-keyboard]').shadowRoot.querySelector('.kb')`))[1] < 540); await press('z'); assert.equal(await js('low.value'), 'z'); });
  await check('Done hides it, tapping the box again brings it back', async () => { await press('done'); await sleep(300); assert.equal(await up(), false); await box('text'); assert.equal(await up(), true); });
  await check('tapping something else hides it', async () => { await box('other'); assert.equal(await up(), false); });

  await check('the drawer mutes and changes the volume', async () => {
    const API = 'http://localhost:8080/api/volume';
    const now = async () => (await fetch(API)).json();
    const { level, muted } = await now();
    const inDrawer = (s) => middle(`document.querySelector('[data-jcal-drawer]').shadowRoot.querySelector('${s}')`);
    try {
      await tap(await inDrawer('.arrow'), 700);
      await tap(await inDrawer('.volume button'), 500); assert.equal((await now()).muted, !muted);
      await tap(await inDrawer('.volume button'), 500); assert.equal((await now()).muted, muted);
      await tap(await inDrawer('.volume input'), 500); assert.deepEqual(await now(), { available: true, level: 50, muted: false });
    } finally {
      await fetch(API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level, muted }) });
    }
  });

  for (const site of process.argv.slice(2)) await check(site, async () => {
    await send('Page.navigate', { url: site });
    await sleep(4000);
    const name = new URL(site).hostname, find = `[...document.querySelectorAll('input')].find((i) => /text|email|search|tel|password/.test(i.type) && i.getClientRects().length && i.getBoundingClientRect().width > 100)`;
    let where;
    for (let i = 0; i < 25 && !(where = await middle(find)); i++) await sleep(1000); // Disney+ is slow on the Pi
    await sleep(1000); where &&= await middle(find);
    await shot(`${name}-before`);
    assert.ok(where, `no text box in the top page at ${await js('location.href')}`);
    await tap(where, 700); assert.equal(await up(), true, 'keyboard did not show');
    await press('t', 'e', 's', 't'); await shot(name);
    assert.equal(await js(`${find}.value`), 'test');
  });
} finally {
  process.kill(-chrome.pid);
  web.close();
}
process.exit(failed ? 1 : 0);
