import { readdir, readFile, writeFile, mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';

// Tiny JSON-file store. Files are written atomically and readable only by the owner (they hold OAuth tokens).
export function createStore(dir) {
  const file = (name) => path.join(dir, `${name}.json`);
  const queues = new Map(); // writes to one file run one after another: two at once shared the .tmp file, and the older could land last
  let erased = false;
  return {
    dir,
    get erased() { return erased; },
    async read(name, fallback) {
      try {
        return JSON.parse(await readFile(file(name), 'utf8'));
      } catch (e) {
        if (e.code === 'ENOENT') return structuredClone(fallback);
        throw e;
      }
    },
    async write(name, value) {
      if (erased) throw new Error('Not saved: everything was just erased'); // e.g. a Google sign-in refresh that was under way would bring the account back
      const json = JSON.stringify(value, null, 2), tmp = `${file(name)}.tmp`;
      const done = (queues.get(name) ?? Promise.resolve()).catch(() => {}).then(async () => {
        await mkdir(dir, { recursive: true, mode: 0o700 });
        // flush: on the SD card before the rename, or pulling the plug leaves an empty file
        await writeFile(tmp, json, { mode: 0o600, flush: true });
        await rename(tmp, file(name));
      });
      queues.set(name, done);
      return done;
    },
    // Deletes everything, for good: this store won't write again.
    async erase() {
      erased = true;
      try {
        await Promise.allSettled(queues.values());
        // What's in it, not the folder: the service may write inside data/ but not replace it (jcal.service)
        for (const f of await readdir(dir).catch((e) => { if (e.code !== 'ENOENT') throw e; return []; })) await rm(path.join(dir, f), { recursive: true, force: true });
      } catch (e) {
        erased = false;
        throw e;
      }
    },
  };
}
