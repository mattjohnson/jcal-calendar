// An optional PIN in front of account changes (connect, disconnect) and the Arcade's lock, to keep curious kids out. It isn't real security:
// whoever stands at the screen can unplug it. Kept salted and hashed in data/pin.json, so a PIN that's reused elsewhere
// isn't sitting in plain text. Forgot it? Delete data/pin.json over SSH.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { HttpError } from './google.js';

const UNLOCKED_MS = 5 * 60_000; // one PIN entry covers the next few minutes of changes
const MAX_TRIES = 5; // then a minute's wait, so trying every PIN would take days
const ARCADE_TRIES = 10, ARCADE_WAIT_MS = 10 * 60_000;
const ARCADE_MINUTES = [0, 15, 30, 45, 60]; // 0: until someone locks it again
const hash = (pin, salt) => scryptSync(pin, salt, 32);

export function createPin(store) {
  let unlockedUntil = 0;
  // Counted apart, so guessing at the Arcade doesn't hold up Settings. shortcut: in memory, so a restart forgets them; save them if kids find that out.
  const settingsTries = { wrong: 0, waitUntil: 0 }, arcadeTries = { wrong: 0, waitUntil: 0 };
  const saved = () => store.read('pin', null);

  async function status() {
    return { set: !!(await saved()), unlocked: Date.now() < unlockedUntil };
  }

  async function check(pin, tries, most, waitMs, wait) {
    const p = await saved();
    if (!p) return;
    if (Date.now() < tries.waitUntil) throw new HttpError(429, `Too many tries. Wait ${wait}.`);
    if (typeof pin !== 'string' || !timingSafeEqual(hash(pin, p.salt), Buffer.from(p.hash, 'hex'))) {
      if (++tries.wrong >= most) Object.assign(tries, { wrong: 0, waitUntil: Date.now() + waitMs });
      throw new HttpError(403, 'Wrong PIN');
    }
    tries.wrong = 0;
  }

  async function unlock(pin) {
    await check(pin, settingsTries, MAX_TRIES, 60_000, 'a minute');
    unlockedUntil = Date.now() + UNLOCKED_MS;
  }

  // The lock on the Arcade and the video sites, in data/arcade-lock.json: openUntil is null (no limit), or the time it locks (0: locked by hand).
  const arcade = {
    async status() {
      const { openUntil } = await store.read('arcade-lock', { openUntil: null });
      return { locked: !!(await saved()) && openUntil !== null && Date.now() >= openUntil, waitMs: Math.max(0, arcadeTries.waitUntil - Date.now()) };
    },
    async lock() {
      if (!(await saved())) throw new HttpError(400, 'To lock the games and videos, first set a PIN in the calendar’s Settings → Calendars');
      await store.write('arcade-lock', { openUntil: 0 });
    },
    // Without minutes it only checks the PIN. It never opens Settings: the kids are about to have the screen.
    async unlock(pin, minutes) {
      if (minutes !== undefined && !ARCADE_MINUTES.includes(minutes)) throw new HttpError(400, 'Pick 15, 30, 45 or 60 minutes, or no limit');
      await check(pin, arcadeTries, ARCADE_TRIES, ARCADE_WAIT_MS, 'ten minutes');
      if (minutes !== undefined) await store.write('arcade-lock', { openUntil: minutes ? Date.now() + minutes * 60_000 : null });
    },
  };

  // Throws unless there's no PIN or it was entered in the last few minutes.
  async function require() {
    if ((await saved()) && Date.now() >= unlockedUntil) throw new HttpError(403, 'Enter the PIN first');
  }

  // Sets a new PIN, or removes it with ''. Changing or removing one needs it entered first.
  async function set(pin) {
    await require();
    if (pin === '') {
      await store.write('arcade-lock', { openUntil: null }); // or a PIN set later would find the Arcade locked
      return store.write('pin', null);
    }
    if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) throw new HttpError(400, 'Use 4 to 8 digits');
    const salt = randomBytes(16).toString('hex');
    await store.write('pin', { salt, hash: hash(pin, salt).toString('hex') });
    unlockedUntil = Date.now() + UNLOCKED_MS;
  }

  return { status, unlock, require, set, arcade };
}
