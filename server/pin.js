// An optional PIN in front of account changes (connect, disconnect), to keep curious kids out. It isn't real security:
// whoever stands at the screen can unplug it. Kept salted and hashed in data/pin.json, so a PIN that's reused elsewhere
// isn't sitting in plain text. Forgot it? Delete data/pin.json over SSH.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { HttpError } from './google.js';

const UNLOCKED_MS = 5 * 60_000; // one PIN entry covers the next few minutes of changes
const MAX_TRIES = 5; // then a minute's wait, so trying every PIN would take days
const hash = (pin, salt) => scryptSync(pin, salt, 32);

export function createPin(store) {
  let unlockedUntil = 0, wrong = 0, waitUntil = 0;
  const saved = () => store.read('pin', null);

  async function status() {
    return { set: !!(await saved()), unlocked: Date.now() < unlockedUntil };
  }

  async function unlock(pin) {
    const p = await saved();
    if (!p) return;
    if (Date.now() < waitUntil) throw new HttpError(429, 'Too many tries. Wait a minute.');
    if (typeof pin !== 'string' || !timingSafeEqual(hash(pin, p.salt), Buffer.from(p.hash, 'hex'))) {
      if (++wrong >= MAX_TRIES) [wrong, waitUntil] = [0, Date.now() + 60_000];
      throw new HttpError(403, 'Wrong PIN');
    }
    wrong = 0;
    unlockedUntil = Date.now() + UNLOCKED_MS;
  }

  // Throws unless there's no PIN or it was entered in the last few minutes.
  async function require() {
    if ((await saved()) && Date.now() >= unlockedUntil) throw new HttpError(403, 'Enter the PIN first');
  }

  // Sets a new PIN, or removes it with ''. Changing or removing one needs it entered first.
  async function set(pin) {
    await require();
    if (pin === '') return store.write('pin', null);
    if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) throw new HttpError(400, 'Use 4 to 8 digits');
    const salt = randomBytes(16).toString('hex');
    await store.write('pin', { salt, hash: hash(pin, salt).toString('hex') });
    unlockedUntil = Date.now() + UNLOCKED_MS;
  }

  return { status, unlock, require, set };
}
