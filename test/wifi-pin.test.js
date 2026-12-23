import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { splitTerse, parseNetworks, createWifi } from '../server/wifi.js';
import { createPin } from '../server/pin.js';
import { createStore } from '../server/store.js';
import { createApp } from '../server/index.js';

test('nmcli lines: an escaped colon stays in the name; one row per network, the one in use first', () => {
  assert.deepEqual(splitTerse('no:Cafe\\: Guest:40:'), ['no', 'Cafe: Guest', '40', '']);
  assert.deepEqual(parseNetworks('no:Home:60:WPA2\nyes:Home:55:WPA2\nno:Cafe\\: Guest:80:\nno::90:WPA2\n'), [
    { ssid: 'Home', signal: 55, secure: true, active: true },
    { ssid: 'Cafe: Guest', signal: 80, secure: false, active: false },
  ]);
});

test('joining hands nmcli the name and password as separate arguments, and explains a wrong password', async () => {
  const calls = [];
  const wifi = createWifi({
    exec: async (cmd, args) => {
      calls.push([cmd, ...args]);
      if (args.includes('wrong')) throw Object.assign(new Error('failed'), { stderr: 'Error: Connection activation failed: Secrets were required, but not provided.' });
      return { stdout: '' };
    },
  });
  await wifi.join('Home; reboot', 'pa ss');
  const connect = calls.find((c) => c[2] === 'wifi');
  assert.deepEqual(connect.slice(0, 7), ['nmcli', 'device', 'wifi', 'connect', 'Home; reboot', 'password', 'pa ss']);
  await assert.rejects(wifi.join('Home', 'wrong'), /password didn’t work/);
  await assert.rejects(wifi.join(''), /Pick a network/);
});

// A fake NetworkManager: saved profiles by id, one of them in use; a join works only with the network's real password.
function fakeNm(profiles, real) {
  const calls = [];
  const exec = async (cmd, a) => {
    calls.push(a.join(' '));
    const at = (k) => a[a.indexOf(k) + 1];
    if (a.includes('--active')) return { stdout: profiles.filter((p) => p.active).map((p) => `${p.uuid}:802-11-wireless\n`).join('') };
    if (a.includes('-g')) return { stdout: `${profiles.find((p) => p.uuid === at('uuid')).ssid}\n` };
    if (a[1] === '-f') return { stdout: profiles.map((p) => `${p.id}:${p.uuid}:802-11-wireless\n`).join('') };
    if (a[1] === 'wifi') {
      const ssid = at('connect'), pw = a.includes('password') ? at('password') : profiles.find((p) => p.ssid === ssid)?.psk;
      const saved = a.includes('name') ? profiles.find((p) => p.id === at('name')) : profiles.find((p) => p.ssid === ssid);
      if (saved) saved.psk = pw; // as nmcli 1.52 does: a typed password is saved into the matching profile before it's tried
      else profiles.push({ id: a.includes('name') ? at('name') : ssid, uuid: `u${profiles.length}`, ssid, psk: pw });
      profiles.forEach((p) => { p.active = false; }); // one radio: whatever was in use drops while it tries
      if (pw !== real[ssid]) throw Object.assign(new Error('failed'), { stderr: 'Error: Connection activation failed: Secrets were required, but not provided.' });
      profiles.find((p) => p.ssid === ssid && p.psk === pw).active = true;
      return { stdout: '' };
    }
    if (a[1] === 'delete') profiles.splice(profiles.findIndex((p) => p.id === at('id') || p.uuid === at('uuid')), 1);
    if (a[1] === 'up') profiles.find((p) => p.uuid === at('uuid')).active = true;
    if (a[1] === 'modify') profiles.find((p) => p.id === at('id')).id = a.at(-1);
    return { stdout: '' };
  };
  return { calls, wifi: createWifi({ exec }) };
}

test('a mistyped password never replaces a saved one, and the Wi-Fi in use comes back', async () => {
  const profiles = [{ id: 'Home', uuid: 'h', ssid: 'Home', psk: 'right', active: true }];
  const { wifi } = fakeNm(profiles, { Home: 'right', Cafe: 'latte' });
  await assert.rejects(wifi.join('Home', 'typo'), /password didn’t work/);
  await assert.rejects(wifi.join('Cafe', 'mocha'), /password didn’t work/);
  assert.deepEqual(profiles, [{ id: 'Home', uuid: 'h', ssid: 'Home', psk: 'right', active: true }]);
});

test('a new password that works replaces the network’s old profile; other networks are kept', async () => {
  const profiles = [
    { id: 'Home', uuid: 'h', ssid: 'Home', psk: 'old', active: true },
    { id: 'Cafe', uuid: 'c', ssid: 'Cafe', psk: 'latte', active: false },
  ];
  const { wifi } = fakeNm(profiles, { Home: 'new', Cafe: 'latte' });
  await wifi.join('Home', 'new');
  assert.deepEqual(profiles.map((p) => [p.id, p.ssid, p.psk, p.active]), [['Cafe', 'Cafe', 'latte', false], ['Home', 'Home', 'new', true]]);
});

test('joining a saved network with no password uses it as saved, unchanged', async () => {
  const profiles = [{ id: 'Home', uuid: 'h', ssid: 'Home', psk: 'right', active: false }];
  const { calls, wifi } = fakeNm(profiles, { Home: 'right' });
  await wifi.join('Home', '');
  assert.ok(calls.includes('device wifi connect Home'));
  assert.deepEqual(profiles, [{ id: 'Home', uuid: 'h', ssid: 'Home', psk: 'right', active: true }]);
});

test('without nmcli (a dev computer) Wi-Fi says it is unavailable', async () => {
  const missing = async () => { throw Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }); };
  const s = await createWifi({ exec: missing }).status();
  assert.deepEqual([s.available, s.networks], [false, []]);
});

test('PIN: open until one is set, then needed after a restart; stored hashed; wrong guesses are slowed down', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'jcal-pin-'));
  const pin = createPin(createStore(dir));
  await pin.require(); // no PIN yet
  await assert.rejects(pin.set('12'), /4 to 8 digits/);
  await pin.set('1234');
  assert.deepEqual(Object.keys(JSON.parse(await readFile(path.join(dir, 'pin.json'), 'utf8'))).sort(), ['hash', 'salt']);

  const afterRestart = createPin(createStore(dir));
  await assert.rejects(afterRestart.require(), /Enter the PIN/);
  for (let i = 0; i < 5; i++) await assert.rejects(afterRestart.unlock('0000'), /Wrong PIN/);
  await assert.rejects(afterRestart.unlock('1234'), /Wait a minute/);

  const another = createPin(createStore(dir));
  await another.unlock('1234');
  await another.require();
  await another.set(''); // removed
  await createPin(createStore(dir)).require();
});

test('with a PIN set, account, Wi-Fi and Bluetooth changes are refused until it is entered', async () => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'jcal-pin-http-'));
  const setup = createPin(createStore(dataDir));
  await setup.set('2468');
  const joined = [];
  const { server } = createApp({ dataDir, clientId: 'cid', clientSecret: 'secret', publicUrl: 'http://localhost:9', fetchImpl: async () => { throw new Error('offline'); }, wifi: { status: async () => ({}), join: async (ssid) => joined.push(ssid) }, bluetooth: { add: async (mac) => joined.push(mac), remove: async () => ({}) } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (p, method = 'GET', body) => fetch(base + p, { method, redirect: 'manual', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  try {
    assert.deepEqual(await (await call('/api/pin')).json(), { set: true, unlocked: false });
    assert.equal((await call('/api/accounts?email=a%40b.c', 'DELETE')).status, 403);
    assert.equal((await call('/auth/google')).status, 403);
    assert.equal((await call('/api/wifi', 'POST', { ssid: 'Cafe', password: 'x' })).status, 403);
    assert.equal((await call('/api/bluetooth', 'POST', { mac: 'x' })).status, 403);
    assert.equal((await call('/api/bluetooth?mac=x', 'DELETE')).status, 403);
    assert.equal((await call('/api/pin/unlock', 'POST', { pin: '1111' })).status, 403);
    assert.equal((await call('/api/pin/unlock', 'POST', { pin: '2468' })).status, 200);
    assert.equal((await call('/api/accounts?email=a%40b.c', 'DELETE')).status, 200);
    assert.equal((await call('/auth/google')).status, 302);
    assert.equal((await call('/api/wifi', 'POST', { ssid: 'Cafe', password: 'x' })).status, 200);
    assert.deepEqual(joined, ['Cafe']); // only the join after the PIN
  } finally {
    server.close();
  }
});

test('writes to one file at the same moment all succeed, and the last one asked for is kept', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'jcal-store-'));
  const store = createStore(dir);
  await Promise.all([1, 2, 3, 4, 5].map((n) => store.write('list', { n })));
  assert.deepEqual(await store.read('list'), { n: 5 });
  await rm(dir, { recursive: true, force: true });
});

test('Start over needs the PIN, then erases everything, on disk and in memory, and can be used again', async () => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'jcal-erase-'));
  const { server, store } = createApp({ dataDir, clientId: 'cid', clientSecret: 'secret', publicUrl: 'http://localhost:9', fetchImpl: async () => { throw new Error('offline'); } });
  await store.write('accounts', [{ email: 'a@b.c', refresh_token: 'r' }]);
  await store.write('notifications', { since: {}, items: [{ id: 'old' }] });
  await store.write('list', { items: [{ text: 'Milk', done: false }] });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = async (p) => (await fetch(base + p)).json();
  const erase = async () => (await fetch(`${base}/api/data`, { method: 'DELETE' })).status;
  try {
    assert.equal((await json('/api/notifications')).items.length, 1); // now in memory too
    await createPin(createStore(dataDir)).set('2468');
    assert.equal(await erase(), 403);
    assert.deepEqual((await json('/api/status')).accounts, ['a@b.c']);
    await fetch(`${base}/api/pin/unlock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"pin":"2468"}' });
    assert.equal(await erase(), 200);
    await assert.rejects(store.write('accounts', [{ email: 'a@b.c' }]), /erased/); // a refresh that was under way
    assert.deepEqual((await json('/api/status')).accounts, []);
    assert.deepEqual(await json('/api/notifications'), { items: [] });
    assert.deepEqual(await json('/api/list'), { items: [] });
    assert.deepEqual(await json('/api/pin'), { set: false, unlocked: false });
    assert.equal(await erase(), 200);
  } finally {
    server.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});
