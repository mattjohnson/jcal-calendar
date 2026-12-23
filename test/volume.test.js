import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createVolume } from '../server/volume.js';
import { createApp } from '../server/index.js';

// A fake wpctl that prints what the real one does
function fakeSpeaker() {
  let level = 0.4, muted = false;
  return createVolume({ exec: async (cmd, [verb, , value]) => {
    if (verb === 'set-volume') level = parseFloat(value) / 100;
    if (verb === 'set-mute') muted = value === '1';
    return { stdout: verb === 'get-volume' ? `Volume: ${level.toFixed(2)}${muted ? ' [MUTED]' : ''}\n` : '' };
  } });
}

test('volume reads, sets and mutes the speaker, and turns down anything out of range', async () => {
  const v = fakeSpeaker();
  assert.deepEqual(await v.status(), { available: true, level: 40, muted: false });
  assert.deepEqual(await v.set({ level: 75, muted: true }), { available: true, level: 75, muted: true });
  for (const bad of [{ level: 101, muted: false }, { level: -1, muted: false }, { level: '50', muted: false }, { level: 50 }]) await assert.rejects(v.set(bad), { status: 400 });
});

test('with no speaker or no wpctl, volume is unavailable rather than an error', async () => {
  const v = createVolume({ exec: async () => { throw Object.assign(new Error('spawn wpctl ENOENT'), { code: 'ENOENT' }); } });
  assert.deepEqual(await v.status(), { available: false });
});

test('the drawer extension may change the volume and nothing else; websites may not', async () => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'jcal-'));
  const { server } = createApp({ dataDir, volume: fakeSpeaker() });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const put = (route, origin, body) => fetch(`http://127.0.0.1:${server.address().port}${route}`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body) });
  try {
    const drawer = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop', loud = { level: 60, muted: false };
    const ok = await put('/api/volume', drawer, loud);
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).level, 60);
    assert.equal((await put('/api/volume', 'https://evil.example', loud)).status, 403);
    assert.equal((await put('/api/list', drawer, { items: [] })).status, 403);
  } finally {
    server.close();
    await rm(dataDir, { recursive: true });
  }
});
