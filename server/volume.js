// The speaker's volume, for the app drawer: PipeWire's wpctl, run directly like nmcli in wifi.js.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { HttpError } from './google.js';

const SINK = '@DEFAULT_AUDIO_SINK@';
// The server is a system service, so it has to be told where the desktop user's PipeWire is.
const env = { XDG_RUNTIME_DIR: `/run/user/${process.getuid?.()}`, ...process.env };

export function createVolume({ exec = promisify(execFile) } = {}) {
  const wpctl = async (...args) => (await exec('wpctl', args, { timeout: 5000, env })).stdout;

  // "Volume: 0.40 [MUTED]". No wpctl (a dev computer) or no speaker: the drawer leaves the control out.
  async function status() {
    const out = await wpctl('get-volume', SINK).catch(() => '');
    const level = out.match(/^Volume: ([\d.]+)/)?.[1];
    return level ? { available: true, level: Math.min(100, Math.round(level * 100)), muted: out.includes('[MUTED]') } : { available: false };
  }

  async function set({ level, muted }) {
    if (!Number.isInteger(level) || level < 0 || level > 100 || typeof muted !== 'boolean') throw new HttpError(400, 'That volume didn’t look right');
    try {
      await wpctl('set-volume', SINK, `${level}%`);
      await wpctl('set-mute', SINK, muted ? '1' : '0');
    } catch (e) {
      throw new HttpError(502, `Volume: ${String(e.stderr || e.message).trim()}`);
    }
    return status();
  }

  return { status, set };
}
