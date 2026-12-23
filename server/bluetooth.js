// Bluetooth keyboards, mice, speakers and the like for Settings, through BlueZ's bluetoothctl (never through a shell).
// Where it isn't installed (a dev computer) it says so. Sound is PipeWire's job: a connected speaker becomes its output.
import { execFile, spawn as spawnChild } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { HttpError } from './google.js';

const plain = (s) => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');

// `bluetoothctl info`, or null for a device that sends no name (mostly trackers and neighbors' gadgets).
export function parseInfo(stdout) {
  const field = (k) => plain(stdout).match(new RegExp(`^\\t${k}: (.*)$`, 'm'))?.[1].trim();
  const name = field('Name'), mac = plain(stdout).match(/^Device (\S+)/m)?.[1];
  const paired = field('Paired') === 'yes';
  if (!mac || !(name || paired)) return null;
  return { mac, name: name || mac, icon: field('Icon') || '', paired, connected: field('Connected') === 'yes' };
}

export function createBluetooth({ exec = promisify(execFile), spawn = spawnChild } = {}) {
  let busy = false, code = '';
  const ctl = async (args, timeout = 10_000) => (await exec('bluetoothctl', args, { timeout })).stdout;
  // It goes to bluetoothctl as typed text, where a line break would start another command.
  const check = (mac) => { if (typeof mac !== 'string' || !/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) throw new HttpError(400, 'Pick a device first'); };

  // Raspberry Pi OS ships with the radio blocked; it takes a second or so to come up after unblocking.
  async function powerOn() {
    await exec('rfkill', ['unblock', 'bluetooth'], { timeout: 5000 }).catch(() => {});
    for (let tries = 5; ; await sleep(1000)) {
      try { return await ctl(['power', 'on'], 3000); } catch (e) {
        if (e.code === 'ENOENT') throw e;
        if (!--tries) throw new HttpError(502, 'Bluetooth didn’t turn on. Restart the calendar and try again.');
      }
    }
  }

  async function list() {
    const macs = [...plain(await ctl(['devices'])).matchAll(/^Device (\S+)/gm)].map((m) => m[1]);
    // A device can vanish between the two commands
    const found = (await Promise.all(macs.map((m) => ctl(['info', m]).then(parseInfo, () => null)))).filter(Boolean);
    return { available: true, devices: found.sort((a, b) => b.paired - a.paired || !!b.icon - !!a.icon || a.name.localeCompare(b.name)) };
  }

  async function scan() {
    try {
      await powerOn();
    } catch (e) {
      if (e.code === 'ENOENT') return { available: false, devices: [] };
      throw e;
    }
    await ctl(['--timeout', '10', 'scan', 'on'], 15_000);
    return list();
  }

  // One bluetoothctl kept open, since pairing ends if the program that asked for it exits. send() types a line and
  // waits for the answer. A keyboard's code to type lands in `code`, for the screen to show.
  function session() {
    // DisplayOnly: we can show a code but not ask for one, so a keyboard gets a code and a mouse or speaker just pairs
    const p = spawn('bluetoothctl', ['--agent', 'DisplayOnly']);
    let out = '', wake = () => {}, ended = false;
    const end = () => { ended = true; wake(); };
    p.on('error', end);
    p.on('close', end);
    p.stdin.on('error', () => {}); // it exited; 'close' handles it
    p.stdout.setEncoding('utf8').on('data', (d) => {
      out += d;
      code = plain(out).match(/(?:Passkey|PIN code): *(\d{4,})/)?.[1] ?? code;
      // Phones show the same code and ask their owner to compare it, so that check is made there
      out = out.replace(/Confirm passkey (\d+) \(yes\/no\):/, (_, c) => { code = c; p.stdin.write('yes\n'); return ''; });
      wake();
    });
    async function send(line, answer, ms) {
      out = '';
      p.stdin.write(`${line}\n`);
      const until = Date.now() + ms;
      for (;;) {
        const m = plain(out).match(answer);
        if (m) return m[0];
        if (ended || Date.now() >= until) return '';
        let timer;
        await new Promise((r) => { wake = r; timer = setTimeout(r, until - Date.now()); });
        clearTimeout(timer);
      }
    }
    return { send, close: () => p.kill() };
  }

  // Pairs a new device, or connects one that's already paired. Up to ~2 minutes, most of it time to type the code.
  async function add(mac) {
    check(mac);
    if (busy) throw new HttpError(409, 'Still connecting the last device. Try again in a minute.');
    busy = true;
    let bt;
    try {
      await powerOn();
      bt = session();
      // The tab: only info's own lines have one, not notices about other devices
      const info = async (field) => (await bt.send(`info ${mac}`, new RegExp(`\\t${field}: (yes|no)|not available`), 3000)).trim();
      let state = await info('Paired');
      if (state !== 'Paired: yes') {
        // BlueZ forgets a device 30 s after a scan, so find it again
        await bt.send('scan on', /Discovery started|Failed/, 5000);
        for (let tries = 15; !state.startsWith('Paired') && tries--; state = await info('Paired')) await sleep(1000);
        await bt.send('scan off', /Discovery stopped|Failed/, 5000);
        if (!state.startsWith('Paired')) throw new HttpError(502, 'Couldn’t find it any more. Put it in pairing mode and try again.');
        const paired = await bt.send(`pair ${mac}`, /Pairing successful|Failed to pair.*\n/, 60_000);
        if (!/successful|AlreadyExists/.test(paired)) {
          console.error(`Bluetooth: ${paired.trim() || 'pairing timed out'}`);
          throw new HttpError(502, 'It didn’t pair. Put it in pairing mode and try again.');
        }
      }
      await bt.send(`trust ${mac}`, /trust succeeded|Failed/, 5000); // lets it reconnect by itself from now on
      await bt.send(`connect ${mac}`, /Connection successful|Failed to connect.*\n/, 30_000);
      if (await info('Connected') !== 'Connected: yes') {
        throw new HttpError(502, 'It’s paired but didn’t connect. Make sure it’s on and nearby, then tap Connect.');
      }
    } finally {
      bt?.close();
      [busy, code] = [false, ''];
    }
    return list();
  }

  async function remove(mac) {
    check(mac);
    await ctl(['remove', mac]);
    return list();
  }

  return { scan, add, remove, code: () => ({ code }) };
}
