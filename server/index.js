import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';
import { DEFAULT_SETTINGS, mergeSettings, addNewWidgets } from './settings.js';
import { createGoogle, authUrl, HttpError } from './google.js';
import { themeFor } from './season.js';
import { seasonalImages } from './backgrounds.js';
import { createWifi } from './wifi.js';
import { createBluetooth } from './bluetooth.js';
import { createVolume } from './volume.js';
import { createPin } from './pin.js';
import { createNotifications } from './notifications.js';
import { createScores } from './scores.js';
import { createDrawings } from './drawings.js';
import { isEmoji } from '../public/js/emoji.js';

// The Add sheet's repeat choices, as Google Calendar recurrence rules (repeating from the event's own day)
const REPEATS = { weekly: 'RRULE:FREQ=WEEKLY', biweekly: 'RRULE:FREQ=WEEKLY;INTERVAL=2', monthly: 'RRULE:FREQ=MONTHLY', yearly: 'RRULE:FREQ=YEARLY' };

// A bad %-escape (?%zz) stays as typed: decodeURIComponent throws, and thrown from the error log it crashed the server.
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PUBLIC = path.join(ROOT, 'public');
// Pages run only this server's own scripts, and no other site can frame them.
const CSP = "script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

export function createApp({
  dataDir = path.join(ROOT, 'data'),
  clientId = process.env.GOOGLE_CLIENT_ID,
  clientSecret = process.env.GOOGLE_CLIENT_SECRET,
  publicUrl = process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 8080}`,
  placesKey = process.env.GOOGLE_MAPS_API_KEY,
  fetchImpl = fetch,
  wifi = createWifi(),
  bluetooth = createBluetooth(),
  volume = createVolume(),
} = {}) {
  const store = createStore(dataDir);
  const pin = createPin(store);
  const redirectUri = `${publicUrl}/auth/google/callback`;
  const ourHosts = new Set(['localhost', '127.0.0.1', new URL(publicUrl).hostname]);
  const google = createGoogle({ store, clientId, clientSecret, redirectUri, fetchImpl });
  const oauthStates = new Set();
  let fresh = null; // after Start over: a new app with nothing in memory, which answers from then on
  let arcadeSaves = Promise.resolve(); // likewise
  let stickerSaves = Promise.resolve(); // one sticker save at a time: two that read the file together would each write back without the other's day

  const getSettings = async () => addNewWidgets(mergeSettings(DEFAULT_SETTINGS, await store.read('settings', {})));

  // The last good calendars and events, shown when Google is unreachable. On disk too, for a restart with the internet out.
  const nothing = () => ({ calendars: [], ranges: [] }); // ranges: [["start|end", events], …], newest last
  let loading, onDisk;
  const saved = () => (loading ??= store.read('events', nothing()).catch(nothing));
  async function save() {
    const json = JSON.stringify(await saved());
    if (json === onDisk) return; // spares the SD card: most checks find nothing new
    onDisk = json;
    await store.write('events', await saved()).catch((e) => { onDisk = null; console.error(`Events: ${e.message}`); });
  }
  const unreachable = (e) => !(e.status >= 400 && e.status < 500);
  // The same dates, or else the newest copy with some of them: a week that starts today asks for new dates every day.
  function savedEvents(ranges, start, end) {
    const overlaps = ([key]) => { const [s, e] = key.split('|').map(Date.parse); return s < Date.parse(end) && e > Date.parse(start); };
    return (ranges.find(([key]) => key === `${start}|${end}`) ?? ranges.findLast(overlaps))?.[1];
  }
  const calendars = async () => {
    const list = await google.listCalendars(await getSettings());
    (await saved()).calendars = list;
    return list;
  };
  const notifications = createNotifications({ store, google, getSettings });
  const scores = createScores(fetchImpl);
  const drawings = createDrawings(store);

  async function body(req, most = 1e6) {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > most) throw new HttpError(413, 'Body too large');
    }
    try {
      const v = JSON.parse(raw || '{}');
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object'); // every route reads fields off it
      return (req.parsed = v); // kept for the log line
    } catch {
      throw new HttpError(400, 'Invalid JSON');
    }
  }

  const routes = {
    'GET /api/status': async () => ({
      configured: google.configured,
      accounts: (await google.accounts()).map((a) => a.email),
      redirectUri,
    }),

    'GET /api/settings': getSettings,
    'PUT /api/settings': async (req) => {
      const next = addNewWidgets(mergeSettings(DEFAULT_SETTINGS, await body(req)));
      await store.write('settings', next);
      return next;
    },

    // The to-do & grocery list widget. shortcut: the screen sends the whole list, so two screens editing at once lose one edit; fine for one kitchen screen.
    'GET /api/list': () => store.read('list', { items: [] }),
    'PUT /api/list': async (req) => {
      const { items } = await body(req);
      const ok = (i) => i && typeof i.text === 'string' && i.text.trim() && i.text.length <= 200 && typeof i.done === 'boolean';
      if (!Array.isArray(items) || items.length > 200 || !items.every(ok)) throw new HttpError(400, 'That list didn’t look right');
      const list = { items: items.map((i) => ({ text: i.text.trim(), done: i.done })) };
      await store.write('list', list);
      return list;
    },

    // Stickers picked in the day sheet: { "2026-12-25": "🎁" }, replacing the holiday's; "" is removed, holiday included.
    // One day per save, so two screens can't undo each other.
    'GET /api/stickers': () => store.read('stickers', {}),
    'PUT /api/stickers': async (req) => {
      const { day, emoji } = await body(req);
      if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !(emoji === '' || isEmoji(emoji))) throw new HttpError(400, 'That sticker didn’t look right');
      const saved = stickerSaves.then(async () => {
        const stickers = await store.read('stickers', {});
        stickers[day] = emoji;
        await store.write('stickers', stickers);
        return stickers;
      });
      stickerSaves = saved.catch(() => {});
      return saved;
    },

    // The arcade's leaderboards: { "snake-easy": [{ name, emoji, score, at }] }, best first, one row per player.
    // add: count it on top (wins); otherwise a player's best score stays.
    'GET /api/arcade': () => store.read('arcade', {}),
    'POST /api/arcade': async (req) => {
      const { board, name, emoji, score, add } = await body(req);
      const who = typeof name === 'string' ? name.trim() : '';
      if (typeof board !== 'string' || !/^[a-z0-9]{1,20}-[a-z0-9]{1,20}$/.test(board) || !who || who.length > 12 || !(isEmoji(emoji) || /^f:\d{5}$/.test(emoji)) // or a face they made (looks.js)
       
        || !Number.isInteger(score) || score < 1 || score > 1e9) throw new HttpError(400, 'That score didn’t look right');
      const saved = arcadeSaves.then(async () => {
        const boards = await store.read('arcade', {}), rows = boards[board] ?? [];
        const old = rows.find((r) => r.name.toLowerCase() === who.toLowerCase());
        const row = { name: old?.name ?? who, emoji, score: add ? (old?.score ?? 0) + score : Math.max(old?.score ?? 0, score), at: Date.now() };
        boards[board] = [...rows.filter((r) => r !== old), row].sort((a, b) => b.score - a.score).slice(0, 50);
        await store.write('arcade', boards);
        return boards;
      });
      arcadeSaves = saved.catch(() => {});
      return saved;
    },

    // Clears one game's leaderboards (?game=snake), or all of them. The names go too.
    'DELETE /api/arcade': (req, url) => {
      const game = url.searchParams.get('game');
      const saved = arcadeSaves.then(async () => {
        const boards = game === null ? {} : Object.fromEntries(Object.entries(await store.read('arcade', {})).filter(([board]) => board.split('-')[0] !== game));
        await store.write('arcade', boards);
        return boards;
      });
      arcadeSaves = saved.catch(() => {});
      return saved;
    },

    // The Arcade's lock (pin.js). Its page and the video sites ask every 15 seconds, which is also how a time limit ends.
    'GET /api/arcade/lock': () => pin.arcade.status(),
    'PUT /api/arcade/lock': async () => { await pin.arcade.lock(); return pin.arcade.status(); },
    'POST /api/arcade/unlock': async (req) => { const b = await body(req); await pin.arcade.unlock(b.pin, b.minutes); return pin.arcade.status(); },

    // The Draw app's saved pictures (drawings.js).
    'GET /api/drawings': () => drawings.list(),
    'POST /api/drawings': async (req) => drawings.save(await body(req, 6e6)),
    'PATCH /api/drawings': async (req) => drawings.show(await body(req)),
    'DELETE /api/drawings': async (req, url) => {
      const id = url.searchParams.get('id'), s = await getSettings();
      await drawings.remove(id);
      if (s.appearance.customUrl === `/api/drawings/${id}`) { // it was the background
        Object.assign(s.appearance, { customUrl: '', ...(s.appearance.background === 'custom' && { background: 'seasonal' }) });
        await store.write('settings', s);
      }
      return { ok: true };
    },

    // The bell. The screen asks every 15 minutes, and each ask checks Google for what's been added since the last one.
    'GET /api/notifications': () => notifications.check(),
    'DELETE /api/notifications': () => notifications.clear(),

    // The screen asks every minute; scores.js decides when to ask ESPN.
    'GET /api/scores': scores,

    'DELETE /api/accounts': async (req, url) => {
      await pin.require();
      await google.disconnect(url.searchParams.get('email'));
      Object.assign(await saved(), nothing());
      await save();
      return { ok: true };
    },

    // Start over: accounts, settings, lists, stickers, drawings, saved photos and the PIN itself. Wi-Fi, Bluetooth devices and .env stay.
    'DELETE /api/data': async () => {
      await pin.require();
      await store.erase();
      fresh = createApp({ dataDir, clientId, clientSecret, publicUrl, placesKey, fetchImpl, wifi, bluetooth, volume });
      return { ok: true };
    },

    // The PIN never reaches the log: only a body's title is logged.
    'GET /api/pin': () => pin.status(),
    'POST /api/pin/unlock': async (req) => { await pin.unlock((await body(req)).pin); return pin.status(); },
    'PUT /api/pin': async (req) => { await pin.set((await body(req)).pin); return pin.status(); },

    'GET /api/wifi': () => wifi.status(),
    'POST /api/wifi': async (req) => {
      await pin.require();
      const b = await body(req);
      console.log(`Wi-Fi: joining "${b.ssid}"`); // never the password
      await wifi.join(b.ssid, b.password);
      return wifi.status();
    },

    // GET looks for devices, which takes ~10 s. POST pairs or connects one; /code is what to type on a keyboard meanwhile.
    'GET /api/bluetooth': () => bluetooth.scan(),
    'GET /api/bluetooth/code': () => bluetooth.code(),
    'POST /api/bluetooth': async (req) => { await pin.require(); return bluetooth.add((await body(req)).mac); },
    'DELETE /api/bluetooth': async (req, url) => { await pin.require(); return bluetooth.remove(url.searchParams.get('mac')); },

    'GET /api/volume': () => volume.status(),
    'PUT /api/volume': async (req) => volume.set(await body(req)),

    'GET /api/calendars': async () => {
      try {
        const list = await calendars();
        await save();
        return list;
      } catch (e) {
        const { calendars: list } = await saved();
        if (!list.length || !unreachable(e)) throw e;
        const prefs = (await getSettings()).calendar.calendars; // one switched off since stays off
        return list.map((c) => ({ ...c, ...prefs[c.key] }));
      }
    },

    // Address type-ahead for the add sheet (Places API (New) Autocomplete), biased toward the weather location.
    // The key stays on the Pi. Without one this returns nothing and the field is plain text.
    // shortcut: no session tokens, so each lookup counts against Google's 10,000 free a month; add them if a family ever gets close.
    'GET /api/places': async (req, url) => {
      const input = url.searchParams.get('q')?.trim();
      if (!placesKey || !input || input.length < 3) return [];
      const { weather } = await getSettings();
      const res = await fetchImpl('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': placesKey },
        body: JSON.stringify({ input, locationBias: { circle: { center: { latitude: weather.lat, longitude: weather.lon }, radius: 50000 } } }),
      });
      if (!res.ok) throw new HttpError(502, `Address lookup failed (${res.status})`);
      const { suggestions = [] } = await res.json();
      return suggestions.map((s) => s.placePrediction).filter((p) => p?.text?.text).slice(0, 5).map((p) => ({
        text: p.text.text,
        main: p.structuredFormat?.mainText?.text || p.text.text,
        secondary: p.structuredFormat?.secondaryText?.text || '',
      }));
    },

    'GET /api/events': async (req, url) => {
      const start = url.searchParams.get('start'), end = url.searchParams.get('end');
      if (!start || !end || isNaN(Date.parse(start)) || isNaN(Date.parse(end))) throw new HttpError(400, 'start and end are required ISO dates');
      try {
        const cals = (await calendars()).filter((c) => c.enabled);
        const events = await google.listEvents(cals, start, end);
        const s = await saved(), key = `${start}|${end}`;
        s.ranges = [...s.ranges.filter(([k]) => k !== key), [key, events]].slice(-20);
        await save();
        return { events, stale: false };
      } catch (e) {
        const events = unreachable(e) && savedEvents((await saved()).ranges, start, end);
        if (events) {
          console.error(`Events: showing saved copy, Google failed: ${e.message}`);
          return { events, stale: true };
        }
        throw e;
      }
    },

    'POST /api/events': async (req) => {
      const b = await body(req);
      const created = await google.saveEvent(b.calendarKey, eventFields(b));
      (await saved()).ranges = [];
      return { id: created.id };
    },

    'PATCH /api/events': async (req) => {
      const b = await body(req);
      if (!b.id) throw new HttpError(400, 'id is required');
      await google.saveEvent(b.calendarKey, eventFields(b, true), b.id);
      (await saved()).ranges = [];
      return { id: b.id };
    },

    'DELETE /api/events': async (req, url) => {
      // 410: already deleted (a second tap, or deleted on a phone meanwhile), which is what was wanted
      await google.deleteEvent(url.searchParams.get('calendar'), url.searchParams.get('id')).catch((e) => { if (e.status !== 410) throw e; });
      (await saved()).ranges = [];
      return { ok: true };
    },

    // Errors in the screen's own code, so they show up in this log too.
    'POST /api/log': async (req) => {
      console.error(`Screen: ${String((await body(req)).message).slice(0, 4000)}`);
      return { ok: true };
    },

    'GET /api/photos': async () => ({ photos: await google.listPhotos((await getSettings()).photos.folder) }),

    'GET /api/backgrounds': async (req, url) => {
      const theme = themeFor(new Date());
      const images = await seasonalImages(theme, fetchImpl).catch(() => []);
      return { theme: { key: theme.key, label: theme.label, gradient: theme.gradient }, images };
    },
  };

  // Form input -> Google event fields. A patch clears the other kind of start/end (all-day <-> timed)
  // and an emptied location; fields the form doesn't show (notes, guests, reminders) are left alone.
  function eventFields(b, patch = false) {
    if (!b.calendarKey || !b.title?.trim() || !b.start || !b.end) throw new HttpError(400, 'calendarKey, title, start and end are required');
    if (Date.parse(b.end) < Date.parse(b.start)) throw new HttpError(400, 'End must be after start'); // as times: in November's 1 am hour the text order is wrong
    const tz = b.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const when = (v) => (b.allDay ? { date: v, ...(patch && { dateTime: null }) } : { dateTime: v, timeZone: tz, ...(patch && { date: null }) });
    if (b.repeat && !REPEATS[b.repeat]) throw new HttpError(400, 'Unknown repeat');
    return {
      summary: b.title.trim(), location: b.location || (patch ? '' : undefined), start: when(b.start), end: when(b.end),
      ...(typeof b.description === 'string' && { description: b.description }), // absent: an edit leaves Google's notes alone
      ...(b.repeat && !patch && { recurrence: [REPEATS[b.repeat]] }), // new events only: an edit changes just that day
    };
  }

  // One line per change and per failure (journalctl -u jcal). Only /api/ queries are shown: the OAuth callback's holds a code.
  function log(req, url, status, t0, err = '') {
    const query = url.pathname.startsWith('/api/') ? decode(url.search) : '';
    const title = req.parsed?.title ? ` "${req.parsed.title}"` : '';
    console[err ? 'error' : 'log'](`${req.method} ${url.pathname}${query}${title} -> ${status} in ${Date.now() - t0} ms${err && `: ${err}`}`);
  }

  async function handle(req, res) {
    if (fresh) return fresh.server.emit('request', req, res);
    const t0 = Date.now();
    const url = new URL(req.url, 'http://localhost');
    const send = (status, data, headers = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
      res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
    };

    try {
      // DNS rebinding: a web page can point its own name at 127.0.0.1, and then it's "same-origin" with us
      if (!ourHosts.has(String(req.headers.host).replace(/:\d+$/, ''))) throw new HttpError(421, 'Unknown host name');
      // Browsers can't send cross-site JSON without a CORS preflight we never answer, so this blocks CSRF.
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        const origin = req.headers.origin;
        // The app drawer is a browser extension, and works over other sites. A website can't send this origin.
        const drawer = url.pathname === '/api/volume' && String(origin).startsWith('chrome-extension://');
        if (origin && !drawer && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) throw new HttpError(403, 'Cross-origin request refused'); // "null" from sandboxed pages
        if (req.method !== 'DELETE' && !String(req.headers['content-type']).startsWith('application/json')) throw new HttpError(415, 'JSON only');
      }

      if (url.pathname === '/auth/google') {
        if (!google.configured) throw new HttpError(400, 'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first (see README)');
        await pin.require();
        const state = randomBytes(16).toString('hex');
        oauthStates.add(state);
        return send(302, '', { Location: authUrl({ clientId, redirectUri, state }) });
      }
      if (url.pathname === '/auth/google/callback') {
        const state = url.searchParams.get('state');
        if (!oauthStates.delete(state)) throw new HttpError(400, 'OAuth state mismatch; please try connecting again');
        if (url.searchParams.get('error')) return send(302, '', { Location: '/?settings=accounts&error=' + encodeURIComponent(url.searchParams.get('error')) });
        console.log(`Connected Google account ${await google.connect(url.searchParams.get('code'))}`);
        return send(302, '', { Location: '/?settings=accounts' });
      }

      const photo = url.pathname.match(/^\/api\/photos\/([\w-]+)$/);
      if (photo && req.method === 'GET') return send(200, await google.photo(photo[1]), { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=86400' });

      const drawing = url.pathname.match(/^\/api\/drawings\/([0-9a-f]{16})$/);
      if (drawing && req.method === 'GET') return send(200, await drawings.image(drawing[1]), { 'Content-Type': 'image/jpeg' });

      const route = routes[`${req.method} ${url.pathname}`];
      if (route) {
        const data = await route(req, url);
        if (req.method !== 'GET' && url.pathname !== '/api/log') log(req, url, 200, t0);
        return send(200, data);
      }
      if (url.pathname.startsWith('/api/')) throw new HttpError(404, 'Not found');

      if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
      const rel = url.pathname === '/' ? 'index.html' : decode(url.pathname).slice(1);
      const file = path.join(PUBLIC, rel);
      if (!file.startsWith(PUBLIC + path.sep)) throw new HttpError(403, 'Forbidden');
      const data = await readFile(file).catch(() => null);
      if (!data) throw new HttpError(404, 'Not found');
      return send(200, data, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP });
    } catch (e) {
      const status = e.status || 500;
      log(req, url, status, t0, e.message);
      if (status >= 500) console.error(e.stack);
      send(status, { error: e.message });
    }
  }

  return { server: http.createServer(handle), store, google };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 8080);
  const { server, google } = createApp();
  server.listen(port, host, () => {
    console.log(`jcal running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
    if (!google.configured) console.log('Google is not configured yet: the app runs in demo mode. See README "Google setup".');
  });
}
