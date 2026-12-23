// Wi-Fi for Settings: NetworkManager's nmcli, run directly (never through a shell, so a network name can't inject
// commands). Where it isn't installed (a dev computer) it says so.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { HttpError } from './google.js';

const execFileAsync = promisify(execFile);

// One line of `nmcli -t` output: fields split on ':', where '\' escapes a ':' or '\' inside a value.
export function splitTerse(line) {
  const out = [];
  let cur = '';
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\' && i + 1 < line.length) cur += line[++i];
    else if (line[i] === ':') { out.push(cur); cur = ''; }
    else cur += line[i];
  }
  out.push(cur);
  return out;
}

// One row per network name (the one in use, else the strongest), hidden networks left out, in use first.
export function parseNetworks(stdout) {
  const best = new Map();
  for (const line of stdout.split('\n').filter(Boolean)) {
    const [active, ssid, signal, security] = splitTerse(line);
    if (!ssid) continue;
    const n = { ssid, signal: Number(signal) || 0, secure: !!security && security !== '--', active: active === 'yes' };
    const prev = best.get(ssid);
    if (!prev || n.active || (!prev.active && n.signal > prev.signal)) best.set(ssid, n);
  }
  return [...best.values()].sort((a, b) => b.active - a.active || b.signal - a.signal);
}

export function createWifi({ exec = execFileAsync } = {}) {
  const tool = async (cmd, args, timeout) => (await exec(cmd, args, { timeout })).stdout;
  const why = (e) => String(e.stderr || e.message).replace(/^Error: /, '').trim();


  async function status() {
    let out;
    const more = {};
    try {
      out = await tool('nmcli', ['-t', '-f', 'ACTIVE,SSID,SIGNAL,SECURITY', 'device', 'wifi', 'list'], 20000);
    } catch (e) {
      if (e.code === 'ENOENT') return { available: false, networks: [], ...more };
      throw new HttpError(502, `Wi-Fi: ${why(e)}`);
    }
    return { available: true, networks: parseNetworks(out), ...more };
  }

  const rows = async (args) => (await tool('nmcli', ['-t', ...args], 10000)).split('\n').filter(Boolean).map(splitTerse);

  // A saved or open network needs no password. A typed password goes into a new profile, never over a saved one:
  // nmcli would save a typo over a working password before trying it. If joining fails, the profile is deleted and
  // the Wi-Fi in use before is brought back. Takes up to ~45 s while it connects (twice that when it has to go back).
  async function join(ssid, password) {
    if (typeof ssid !== 'string' || !ssid) throw new HttpError(400, 'Pick a network first');
    const before = (await rows(['-f', 'UUID,TYPE', 'connection', 'show', '--active']).catch(() => []))
      .find(([, type]) => type === '802-11-wireless')?.[0];
    const trial = password ? `jcal-try-${Date.now()}` : null;
    try {
      await tool('nmcli', ['device', 'wifi', 'connect', ssid, ...(trial ? ['password', String(password), 'name', trial] : [])], 45000);
    } catch (e) {
      if (trial) await tool('nmcli', ['connection', 'delete', 'id', trial], 10000).catch(() => {});
      if (before) await tool('nmcli', ['connection', 'up', 'uuid', before], 45000).catch(() => {});
      const msg = why(e);
      if (/secrets were required|802-1x|psk|password/i.test(msg)) throw new HttpError(400, 'That password didn’t work. Check it and try again.');
      throw new HttpError(502, `Couldn’t join: ${msg}`);
    }
    // It worked: drop the network's older profiles (a join with no password might pick a stale one) and name it after the network.
    if (trial) await tidy(trial, ssid).catch((e) => console.error(`Wi-Fi: joined, but tidying saved networks failed: ${why(e)}`));
  }

  async function tidy(trial, ssid) {
    for (const [name, uuid, type] of await rows(['-f', 'NAME,UUID,TYPE', 'connection', 'show'])) {
      if (type !== '802-11-wireless' || name === trial) continue;
      const [saved] = await rows(['-g', '802-11-wireless.ssid', 'connection', 'show', 'uuid', uuid]);
      if (saved?.[0] === ssid) await tool('nmcli', ['connection', 'delete', 'uuid', uuid], 10000);
    }
    await tool('nmcli', ['connection', 'modify', 'id', trial, 'connection.id', ssid], 10000);
  }

  return { status, join };
}
