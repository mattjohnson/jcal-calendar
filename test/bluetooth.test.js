import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { parseInfo, createBluetooth } from '../server/bluetooth.js';

const MAC = 'AA:BB:CC:DD:EE:FF';
const info = (d) => `Device ${MAC} (public)\n\tName: Keys: K380\n\tAlias: Keys: K380\n\tIcon: input-keyboard\n\tPaired: ${d.paired ? 'yes' : 'no'}\n\tConnected: ${d.connected ? 'yes' : 'no'}\n`;

// A fake BlueZ with one keyboard, which is found only once a scan is on.
function fakeBluez({ pair = 'ok' } = {}) {
  const d = { seen: false, paired: false, connected: false }, typed = [];
  const exec = async (cmd, args) => ({ stdout: args[0] === 'devices' ? `Device ${MAC} Keys\n` : args[0] === 'info' ? info(d) : '' });
  const spawn = () => {
    const p = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), kill: () => { p.killed = true; } });
    const say = (s) => p.stdout.write(`\x1b[0;94m[bluetoothctl]> \x1b[0m${s}\n`);
    p.stdin.setEncoding('utf8').on('data', (lines) => lines.trim().split('\n').forEach((line) => {
      typed.push(line);
      const [cmd, arg] = line.split(' ');
      if (cmd === 'info') p.stdout.write(d.seen ? info(d) : `Device ${arg} not available\n`);
      if (cmd === 'scan') { d.seen = true; say(arg === 'on' ? 'Discovery started' : 'Discovery stopped'); }
      if (cmd === 'pair' && pair === 'fail') say('Failed to pair: org.bluez.Error.AuthenticationFailed');
      if (cmd === 'pair' && pair === 'ok') { p.stdout.write('[agent]\x1b[0m Passkey: \x1b[1;30m12\x1b[0m3456\n'); setTimeout(() => { d.paired = true; say('Pairing successful'); }, 50); }
      if (cmd === 'pair' && pair === 'phone') p.stdout.write('[agent] Confirm passkey 654321 (yes/no): ');
      if (cmd === 'yes') { d.paired = true; say('Pairing successful'); }
      if (cmd === 'trust') say(`Changing ${arg} trust succeeded`);
      if (cmd === 'connect') { d.connected = true; say('Connection successful'); }
    }));
    return p;
  };
  return { d, typed, bt: createBluetooth({ exec, spawn }) };
}

test('bluetoothctl info: reads a device, and leaves out one with no name unless it is paired', () => {
  assert.deepEqual(parseInfo(info({ paired: true })), { mac: MAC, name: 'Keys: K380', icon: 'input-keyboard', paired: true, connected: false });
  assert.equal(parseInfo(`Device ${MAC} (random)\n\tAlias: AA-BB\n\tPaired: no\n`), null);
  assert.equal(parseInfo(`Device ${MAC} (random)\n\tPaired: yes\n`).name, MAC);
});

test('pairing a keyboard finds it, shows the code to type, then trusts and connects it', async () => {
  const { bt, typed } = fakeBluez();
  const adding = bt.add(MAC);
  await assert.rejects(bt.add(MAC), /Still connecting/);
  while (!bt.code().code) await new Promise((r) => setTimeout(r, 5));
  assert.equal(bt.code().code, '123456');
  assert.deepEqual((await adding).devices.map((v) => [v.paired, v.connected]), [[true, true]]);
  assert.equal(bt.code().code, '');
  assert.deepEqual(typed.filter((l) => !l.startsWith('info')), ['scan on', 'scan off', `pair ${MAC}`, `trust ${MAC}`, `connect ${MAC}`]);
});

test('a phone’s code is confirmed; a failed pairing says so and leaves room to try again', async () => {
  const phone = fakeBluez({ pair: 'phone' });
  await phone.bt.add(MAC);
  assert.ok(phone.d.connected);
  const { bt, typed } = fakeBluez({ pair: 'fail' });
  await assert.rejects(bt.add(MAC), /didn’t pair/);
  await assert.rejects(bt.add(MAC), /didn’t pair/);
  assert.ok(!typed.some((l) => l.startsWith('connect')));
});

test('an address that could smuggle in another command is refused', async () => {
  const { bt, typed } = fakeBluez();
  for (const mac of [`${MAC}\npower off`, '--help', '', undefined]) {
    await assert.rejects(bt.add(mac), /Pick a device/);
    await assert.rejects(bt.remove(mac), /Pick a device/);
  }
  assert.deepEqual(typed, []);
});

test('without bluetoothctl (a dev computer) Bluetooth says it is unavailable', async () => {
  const exec = async () => { throw Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }); };
  assert.deepEqual(await createBluetooth({ exec }).scan(), { available: false, devices: [] });
});
