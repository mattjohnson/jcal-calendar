// A tiny Chrome DevTools Protocol client for the perf scripts: no npm packages, Node's own WebSocket.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// Headless Chrome on a free debugging port with a throwaway profile. Returns the browser-level connection.
export async function launch(extra = []) {
  const dir = mkdtempSync(path.join(process.env.TMPDIR || tmpdir(), 'jcal-perf-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--remote-allow-origins=*', `--user-data-dir=${dir}`,
    '--window-size=1920,1080', '--no-first-run', '--no-default-browser-check', ...extra, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((resolve, reject) => {
    let log = '';
    proc.stderr.on('data', (d) => { log += d; const m = /DevTools listening on (ws:\S+)/.exec(log); if (m) resolve(m[1]); });
    proc.on('exit', (code) => reject(new Error(`Chrome exited (${code}): ${log}`)));
  });
  const cdp = await connect(url);
  const exited = new Promise((resolve) => proc.on('exit', resolve));
  process.on('exit', () => proc.kill()); // a crash or Ctrl-C still takes Chrome down (its profile stays behind)
  const quit = async () => {
    proc.kill();
    await exited;
    rmSync(dir, { recursive: true, force: true });
  };
  return { ...cdp, quit };
}

// A browser started elsewhere (e.g. on the Pi, its port forwarded here): http://127.0.0.1:<port>
export async function attach(http) {
  const v = await (await fetch(`${http}/json/version`)).json();
  // Never drive a kiosk or someone's on-screen browser that happens to answer on the port: only a headless one.
  if (!/Headless/.test(v['User-Agent'])) throw new Error(`${http} is not a headless browser (${v['User-Agent']}); refusing`);
  const { webSocketDebuggerUrl } = v;
  return { ...(await connect(webSocketDebuggerUrl)), quit() {}, remote: true };
}

export async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0;
  const pending = new Map(), handlers = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      m.error ? p.reject(new Error(`${p.method}: ${m.error.message}`)) : p.resolve(m.result);
    } else for (const f of handlers.get(m.method) || []) f(m.params, m.sessionId);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject, method });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const on = (method, f) => { handlers.set(method, [...(handlers.get(method) || []), f]); return () => handlers.set(method, handlers.get(method).filter((g) => g !== f)); };
  return { send, on, close: () => ws.close() };
}

// A new tab, attached in flat mode: page(method, params) talks to it.
export async function openPage(b, { width = 1920, height = 1080 } = {}) {
  const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => b.send(method, params, sessionId);
  await page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  return { page, sessionId, targetId };
}

export const evaluate = async (page, expression) => {
  const r = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

// Per-process memory from Chrome's own accounting (memory-infra): footprint and the big allocators, in MB.
export async function memoryDump(b) {
  const events = [];
  const offData = b.on('Tracing.dataCollected', (p) => events.push(...p.value));
  const done = new Promise((resolve) => { const off = b.on('Tracing.tracingComplete', () => { off(); resolve(); }); });
  await b.send('Tracing.start', { traceConfig: { includedCategories: ['disabled-by-default-memory-infra', '__metadata'], excludedCategories: ['*'], memoryDumpConfig: { triggers: [] } }, transferMode: 'ReportEvents' });
  await b.send('Tracing.requestMemoryDump', { deterministic: true, levelOfDetail: 'detailed' });
  await b.send('Tracing.end');
  await done;
  offData();
  const names = {};
  for (const e of events) if (e.ph === 'M' && e.name === 'process_name') names[e.pid] = e.args?.name;
  const mb = (hex) => Math.round(parseInt(hex, 16) / 1048576 * 10) / 10;
  const out = {};
  for (const e of events) {
    const d = e.ph === 'v' && e.args?.dumps;
    if (!d?.allocators) continue;
    const a = d.allocators, size = (k) => (a[k]?.attrs?.size ? mb(a[k].attrs.size.value) : 0);
    const row = { footprint: d.process_totals?.private_footprint_bytes ? mb(d.process_totals.private_footprint_bytes) : undefined };
    for (const k of ['malloc', 'partition_alloc', 'blink_gc', 'v8', 'cc', 'gpu', 'skia', 'discardable', 'web_cache', 'shared_memory', 'font_caches']) if (size(k) >= 0.5) row[k] = size(k);
    for (const k of Object.keys(a)) if (/^(web_cache\/Image_resources|cc\/(image_memory|tile_memory)|gpu\/(gr_shader_cache|transfer_cache|shared_images)|skia\/sk_resource_cache|discardable\/child_0x)$/.test(k) && size(k) >= 0.5) row[k] = size(k);
    out[`${names[e.pid] || 'pid'}:${e.pid}`] = row;
  }
  return out;
}

// Counts of heap objects by "type:name", and how many are detached DOM (held by JS but not in the page).
export async function takeSnapshot(b, page, sessionId) {
  const chunks = [];
  const off = b.on('HeapProfiler.addHeapSnapshotChunk', (p, sid) => sid === sessionId && chunks.push(p.chunk));
  await page('HeapProfiler.collectGarbage');
  await page('HeapProfiler.takeHeapSnapshot', { reportProgress: false, captureNumericValue: false });
  off();
  const snap = JSON.parse(chunks.join(''));
  const f = snap.snapshot.meta.node_fields, types = snap.snapshot.meta.node_types[0], n = f.length;
  const iType = f.indexOf('type'), iName = f.indexOf('name'), iSize = f.indexOf('self_size'), iDet = f.indexOf('detachedness');
  const counts = new Map();
  let detached = 0;
  for (let i = 0; i < snap.nodes.length; i += n) {
    const type = types[snap.nodes[i + iType]];
    if (type === 'hidden' || type === 'array' && snap.strings[snap.nodes[i + iName]] === '') continue;
    const name = snap.strings[snap.nodes[i + iName]];
    const det = iDet >= 0 && snap.nodes[i + iDet] === 2;
    if (det) detached++;
    const key = `${det ? 'Detached ' : ''}${type}:${name.length > 60 ? `${name.slice(0, 60)}…` : name}`;
    const c = counts.get(key) || { count: 0, size: 0 };
    c.count++;
    c.size += snap.nodes[i + iSize];
    counts.set(key, c);
  }
  return { counts, detached, total: snap.nodes.length / n };
}

export function diffCounts(a, b, top = 15) {
  const rows = [];
  for (const [k, v] of b.counts) {
    const was = a.counts.get(k) || { count: 0, size: 0 };
    if (v.count - was.count > 0) rows.push([k, v.count - was.count, v.size - was.size]);
  }
  return rows.sort((x, y) => y[1] - x[1]).slice(0, top);
}
