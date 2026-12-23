// Runs jcal in headless Chrome with its clock sped up, to see what hours on the kiosk do to memory and CPU.
//
//   node scripts/perf/soak.mjs --url http://127.0.0.1:48132 --hours 20 --speed 60 --interact --snapshot --memdump
//   node scripts/perf/soak.mjs --idle 60 --start 2026-12-21T14:00      real time: CPU and frames over 60 s
//
// --settings <file.json> is PUT to the server first, replacing its settings: only point it at a scratch server, never a
// kiosk's. --photos <dir of JPEGs> pretends a Google account is connected
// (calendars, events and the photo folder are answered here, from demo.js and those files) so the photo paths run.
// Time: Date, setTimeout and setInterval run --speed times fast from --start (keep a run short of 3:30 am, when the
// page reloads itself). CSS animations and transitions stay real-time.
import { parseArgs } from 'node:util';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { launch, attach, openPage, evaluate, memoryDump, takeSnapshot, diffCounts } from './cdp.mjs';
import { DEMO_CALENDARS, demoEvents } from '../../public/js/demo.js';

const { values: o } = parseArgs({ options: {
  url: { type: 'string', default: 'http://127.0.0.1:48132' },
  speed: { type: 'string', default: '60' },
  hours: { type: 'string', default: '20' },
  every: { type: 'string', default: '60' }, // simulated minutes between checkpoints
  start: { type: 'string', default: '2026-12-21T03:31' },
  settings: { type: 'string' },
  photos: { type: 'string' },
  interact: { type: 'boolean' },
  snapshot: { type: 'boolean' },
  memdump: { type: 'boolean' },
  idle: { type: 'string' },
  trace: { type: 'string' }, // idle mode: also save the raw trace here
  shot: { type: 'string' }, // idle mode: save a PNG screenshot here at the end
  css: { type: 'string' }, // extra CSS added to the page, for what-if runs (e.g. '.glass { backdrop-filter: none }')
  cdp: { type: 'string' }, // drive a browser already running elsewhere, e.g. http://127.0.0.1:9471 forwarded from the Pi (headless only: see attach)
} });
const SPEED = o.idle ? 1 : +o.speed, START = new Date(o.start).getTime();
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

const warp = `(() => {
  const SPEED = ${SPEED}, START = ${START}, R = Date, t0 = R.now();
  const now = () => START + (R.now() - t0) * SPEED;
  globalThis.Date = class extends R { constructor(...a) { super(...(a.length ? a : [now()])); } static now() { return Math.floor(now()); } };
  const si = setInterval, st = setTimeout;
  globalThis.__real = { setTimeout: st.bind(globalThis) };
  if (SPEED !== 1) {
    globalThis.setInterval = (f, ms = 0, ...a) => si(f, ms / SPEED, ...a);
    globalThis.setTimeout = (f, ms = 0, ...a) => st(f, ms / SPEED, ...a);
  }
})();`;

// Taps through every view and sheet, like a curious child. Clicks are synthetic; pointerdown first, as a finger does.
const INTERACT = `(async () => {
  const wait = (ms) => new Promise((r) => __real.setTimeout(r, ms));
  const tap = async (el) => {
    if (typeof el === 'string') el = document.querySelector(el);
    if (!el) return;
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    el.click();
    await wait(40);
  };
  const closeAll = () => document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  await tap(document.body); await tap(document.body); // wakes night mode and the photo frame
  for (const v of ['month', 'agenda', 'week']) await tap('[data-view=' + v + ']');
  await tap('#next'); await tap('#next'); await tap('#prev'); await tap('#today');
  await tap('[data-ev]'); closeAll();
  await tap('[data-day]'); await tap('#day-dialog [data-ev]'); closeAll();
  await tap('.w-weather'); closeAll();
  await tap('[data-list-open]'); closeAll();
  await tap('#open-news'); closeAll();
  await tap('.w-history'); await tap('#history-dialog [data-qr]'); closeAll();
  await tap('#add'); await tap('#add-dialog [data-m="1"]'); await tap('#add-dialog [data-allday="1"]'); closeAll();
  await tap('#open-settings');
  for (const t of document.querySelectorAll('#settings-dialog .tabs button')) await tap(t);
  closeAll();
})()`;

const b = o.cdp ? await attach(o.cdp) : await launch();
const { page, sessionId, targetId } = await openPage(b);
if (b.remote) b.quit = () => b.send('Target.closeTarget', { targetId });
if (!b.remote) for (const t of (await b.send('Target.getTargets')).targetInfos) if (t.type === 'page' && t.targetId !== targetId) await b.send('Target.closeTarget', { targetId: t.targetId }).catch(() => {});
await page('Performance.enable');
await page('Page.enable');
await page('Page.addScriptToEvaluateOnNewDocument', { source: warp });
if (o.css) await page('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', '<style>' + ${JSON.stringify(o.css)} + '</style>'));` });
const errors = [];
b.on('Runtime.exceptionThrown', (p, sid) => sid === sessionId && errors.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text));
await page('Runtime.enable');

if (o.settings) {
  const res = await fetch(`${o.url}/api/settings`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: readFileSync(o.settings) });
  if (!res.ok) throw new Error(`settings: ${res.status}`);
}

if (o.photos) {
  const files = readdirSync(o.photos).filter((f) => /\.jpe?g$/i.test(f));
  const json = (requestId, data) => page('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(data)).toString('base64') });
  b.on('Fetch.requestPaused', ({ requestId, request }, sid) => {
    if (sid !== sessionId) return;
    const u = new URL(request.url), p = u.pathname, photo = /^\/api\/photos\/(.+)$/.exec(p);
    if (photo && files.includes(photo[1])) {
      return page('Fetch.fulfillRequest', { requestId, responseCode: 200, body: readFileSync(path.join(o.photos, photo[1])).toString('base64'),
        responseHeaders: [{ name: 'Content-Type', value: 'image/jpeg' }, { name: 'Cache-Control', value: 'max-age=86400' }] });
    }
    if (p === '/api/status') return json(requestId, { configured: true, accounts: ['soak@example.test'], redirectUri: '' });
    if (p === '/api/calendars') return json(requestId, DEMO_CALENDARS);
    if (p === '/api/events') return json(requestId, { events: demoEvents(new Date(u.searchParams.get('start'))), stale: false });
    if (p === '/api/photos') return json(requestId, { photos: files.map((f, i) => ({ id: f, caption: i % 2 ? `Photo ${i}` : '' })) });
    if (p === '/api/notifications') return json(requestId, { items: [] });
    return page('Fetch.continueRequest', { requestId });
  });
  await page('Fetch.enable', { patterns: [{ urlPattern: '*/api/*' }] });
}

await page('Page.navigate', { url: o.url });
await realSleep(8000);

const metrics = async () => Object.fromEntries((await page('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
const procs = async () => (await b.send('SystemInfo.getProcessInfo')).processInfo;
const rss = (pid) => { if (b.remote) return 0; try { return Math.round(+execFileSync('ps', ['-o', 'rss=', '-p', String(pid)]) / 1024); } catch { return 0; } };
const simTime = () => evaluate(page, 'new Date().toString().slice(4, 21)');
const state = () => evaluate(page, `({ body: document.body.className, nodes: document.getElementsByTagName('*').length,
  bg: [...document.querySelectorAll('#bg .bg-layer, .w-photos .ph')].filter((l) => l.style.backgroundImage).length,
  clock: document.querySelector('.w-clock .time')?.textContent, frame: document.querySelector('#frame-time')?.textContent })`);

if (o.idle) {
  // Real time: let it settle, then measure how busy each process is while nobody touches the screen.
  await realSleep(5000);
  const cats = ['devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'blink.animations'];
  const events = [];
  b.on('Tracing.dataCollected', (p) => events.push(...p.value));
  const done = new Promise((r) => b.on('Tracing.tracingComplete', r));
  const [p0, m0] = [await procs(), await metrics()];
  await b.send('Tracing.start', { traceConfig: { includedCategories: cats, excludedCategories: ['*'] }, transferMode: 'ReportEvents' });
  await realSleep(+o.idle * 1000);
  await b.send('Tracing.end');
  const [p1, m1] = [await procs(), await metrics()];
  await done;
  const cpu = {};
  for (const p of p1) {
    const was = p0.find((q) => q.id === p.id && q.type === p.type);
    if (was) cpu[p.type] = Math.round(((cpu[p.type] || 0) + (p.cpuTime - was.cpuTime) / +o.idle * 100) * 10) / 10;
  }
  const counts = {};
  for (const e of events) if (e.ph === 'X' || e.ph === 'B' || e.ph === 'I' || e.ph === 'i' || e.ph === 'n') counts[e.name] = (counts[e.name] || 0) + 1;
  const pick = ['DrawFrame', 'BeginFrame', 'Commit', 'Layout', 'UpdateLayoutTree', 'Paint', 'PaintImage', 'Decode Image', 'Decode LazyPixelRef', 'RasterTask', 'UpdateLayer', 'Layerize', 'PrePaint', 'TimerFire', 'FunctionCall', 'ParseHTML', 'Animation'];
  console.log(JSON.stringify({ at: await simTime(), seconds: +o.idle, state: await state(), cpuPercent: cpu,
    taskSecondsPerMin: Math.round((m1.TaskDuration - m0.TaskDuration) / +o.idle * 60 * 1000) / 1000,
    layoutsPerMin: Math.round((m1.LayoutCount - m0.LayoutCount) / +o.idle * 60), styleRecalcsPerMin: Math.round((m1.RecalcStyleCount - m0.RecalcStyleCount) / +o.idle * 60),
    perMin: Object.fromEntries(pick.filter((k) => counts[k]).map((k) => [k, Math.round(counts[k] / +o.idle * 60)])) }, null, 1));
  if (o.trace) writeFileSync(o.trace, JSON.stringify({ traceEvents: events }));
  if (o.shot) writeFileSync(o.shot, Buffer.from((await page('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await b.quit();
  process.exit(0);
}

// Soak: a line per checkpoint, after a forced GC.
let last = await metrics(), snap0;
const checkpoints = Math.round(+o.hours * 60 / +o.every);
const t0 = Date.now();
console.log(`speed ${SPEED}x, ${o.hours} h from ${o.start}, checkpoint every ${o.every} min${o.photos ? ', connected with photos' : ', demo'}${o.interact ? ', interacting' : ''}`);
console.log('sim time         real s  heapMB  nodes  listeners docs layoutObj  rendMB gpuMB  layouts/h styles/h taskS/h  bg  body');
for (let i = 0; i <= checkpoints; i++) {
  if (i) {
    const until = t0 + i * +o.every * 60000 / SPEED;
    while (Date.now() < until) {
      if (o.interact) await evaluate(page, INTERACT).catch((e) => errors.push(`interact: ${e.message}`));
      await realSleep(Math.min(until - Date.now(), o.interact ? 15000 : 60000));
    }
  }
  await page('HeapProfiler.collectGarbage');
  const m = await metrics(), dom = await page('Memory.getDOMCounters'), s = await state();
  const ps = await procs();
  const rend = Math.max(...ps.filter((p) => p.type === 'renderer').map((p) => rss(p.id)));
  const gpu = ps.filter((p) => p.type === 'GPU').map((p) => rss(p.id))[0] || 0;
  const perH = (k, digits = 0) => ((m[k] - last[k]) * (i ? 60 / +o.every : 0)).toFixed(digits);
  console.log([(await simTime()).padEnd(17), String(Math.round((Date.now() - t0) / 1000)).padStart(6), (m.JSHeapUsedSize / 1048576).toFixed(1).padStart(7),
    String(dom.nodes).padStart(6), String(dom.jsEventListeners).padStart(10), String(dom.documents).padStart(4), String(m.LayoutObjects).padStart(9),
    String(rend).padStart(7), String(gpu).padStart(5), String(perH('LayoutCount')).padStart(10), String(perH('RecalcStyleCount')).padStart(8),
    perH('TaskDuration', 1).padStart(7), String(s.bg).padStart(3), ` ${s.body} (clock ${s.clock}, frame ${s.frame})`].join(' '));
  if (o.memdump && (i === 0 || i === checkpoints || i % 4 === 0)) console.log('  mem', JSON.stringify(await memoryDump(b)));
  if (o.snapshot && i === 1) snap0 = await takeSnapshot(b, page, sessionId);
  last = m;
}
if (o.snapshot && snap0) {
  const snap1 = await takeSnapshot(b, page, sessionId);
  console.log(`heap objects: ${snap0.total} -> ${snap1.total}; detached: ${snap0.detached} -> ${snap1.detached}. Biggest growth since the first checkpoint:`);
  for (const [k, n, size] of diffCounts(snap0, snap1, 20)) console.log(`  +${n}\t${Math.round(size / 1024)} KB\t${k}`);
}
console.log(errors.length ? `page errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 10).join('\n  ')}` : 'no page errors');
await b.quit();
process.exit(0);
