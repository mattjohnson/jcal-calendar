import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { HttpError } from './google.js';

// Pictures from the Draw app: data/drawings/<id>.jpg, listed in data/drawings.json as { id, at, shown }, newest first.
// shown: it comes up with the family photos.
const MOST = 300; // ~100 MB of the SD card
export function createDrawings(store) {
  const file = (id) => path.join(store.dir, 'drawings', `${id}.jpg`);
  const list = () => store.read('drawings', []);
  let last = Promise.resolve(); // one change at a time: two that read the list together would each lose the other's
  const change = (f) => {
    const done = last.then(async () => f(await list()));
    last = done.catch(() => {});
    return done;
  };
  const find = (all, id) => all.find((d) => d.id === id) ?? (() => { throw new HttpError(404, 'That picture is gone'); })();

  return {
    list,
    image: async (id) => {
      find(await list(), id);
      return readFile(file(id));
    },
    // Without an id, or with one deleted meanwhile, it's a new picture.
    save: ({ id, image }) => change(async (all) => {
      const jpeg = typeof image === 'string' && image.startsWith('data:image/jpeg;base64,') ? Buffer.from(image.slice(23), 'base64') : null;
      if (jpeg?.subarray(0, 3).toString('hex') !== 'ffd8ff') throw new HttpError(400, 'That picture didn’t look right');
      const old = all.find((d) => d.id === id);
      if (!old && all.length >= MOST) throw new HttpError(409, 'The gallery is full. Delete a few pictures to make room');
      if (store.erased) throw new Error('Not saved: everything was just erased');
      const row = { id: old?.id ?? randomBytes(8).toString('hex'), at: Date.now(), shown: old?.shown ?? false };
      await mkdir(path.dirname(file(row.id)), { recursive: true, mode: 0o700 });
      await writeFile(`${file(row.id)}.tmp`, jpeg, { mode: 0o600, flush: true }); // as store.js: whole on the card before it replaces the old one
      await rename(`${file(row.id)}.tmp`, file(row.id));
      await store.write('drawings', [row, ...all.filter((d) => d !== old)]);
      return row;
    }),
    show: ({ id, shown }) => change(async (all) => {
      const row = find(all, id);
      row.shown = shown === true;
      await store.write('drawings', all);
      return row;
    }),
    remove: (id) => change(async (all) => {
      const row = find(all, id);
      await store.write('drawings', all.filter((d) => d !== row));
      await rm(file(id), { force: true });
    }),
  };
}
