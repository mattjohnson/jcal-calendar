// Google OAuth + Calendar + Drive over plain REST (no SDK: keeps the Pi install tiny).
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CAL = 'https://www.googleapis.com/calendar/v3';
const DRIVE = 'https://www.googleapis.com/drive/v3';

export const SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/drive.readonly',
];

export const calendarKey = (account, id) => `${account}::${id}`;
export function splitCalendarKey(key) {
  const i = key.indexOf('::');
  if (i < 0) throw new HttpError(400, 'Bad calendar key');
  return [key.slice(0, i), key.slice(i + 2)];
}

// Accepts a bare folder id or any Drive folder URL.
export function parseFolderId(input = '') {
  const s = input.trim();
  const m = s.match(/\/folders\/([\w-]+)/) || s.match(/[?&]id=([\w-]+)/) || s.match(/^([\w-]{10,})$/);
  return m ? m[1] : null;
}

// A photo's caption is its Drive file name, so renaming it "Sam at homecoming" is all it takes. Names a phone or
// camera made up (IMG_1234, PXL_2023…, 20231004_…, Screenshot …, WhatsApp Image …) have no real word left: no caption.
const MADE_UP = new Set(['img', 'pxl', 'dsc', 'dscn', 'mvimg', 'pano', 'gopr', 'dji', 'vid', 'image', 'photo', 'screenshot', 'screen', 'shot', 'whatsapp', 'copy']);
export function photoCaption(name = '') {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/\s*\(\d+\)$/, '').trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(base)) return ''; // an iPhone share-sheet id
  if (!/\s/.test(base) && /[-_]\d+$/.test(base)) return ''; // a photographer's export: JohnsonFamily-120, Smith_Wedding_0042
  return base.split(/[^\p{L}]+/u).some((w) => w.length >= 3 && !MADE_UP.has(w.toLowerCase())) ? base : '';
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function authUrl({ clientId, redirectUri, state }) {
  const p = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent', // always returns a refresh token
    include_granted_scopes: 'true',
    state,
  });
  return `${AUTH_URL}?${p}`;
}

const decodeJwt = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());

// Google event -> the flat shape the UI uses.
export function normalizeEvent(e, cal) {
  const allDay = !!e.start?.date;
  return {
    id: e.id,
    calendarKey: cal.key,
    calendarName: cal.name,
    color: cal.color,
    title: e.summary || '(No title)',
    start: e.start?.dateTime || e.start?.date,
    end: e.end?.dateTime || e.end?.date,
    allDay,
    location: e.location || '',
    description: e.description || '',
    htmlLink: e.htmlLink,
    recurring: !!e.recurringEventId,
    seriesId: e.recurringEventId, // deleting this id deletes every repeat
    attendees: (e.attendees || []).filter((a) => !a.resource).map((a) => a.displayName || a.email),
    canEdit: cal.canEdit,
  };
}

export function createGoogle({ store, clientId, clientSecret, redirectUri, fetchImpl = fetch }) {
  const configured = !!(clientId && clientSecret);
  const cacheDir = path.join(store.dir, 'photo-cache');

  const accounts = () => store.read('accounts', []);
  const saveAccounts = (list) => store.write('accounts', list);

  async function tokenRequest(params) {
    const res = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }),
    });
    const body = await res.json();
    // invalid_grant: the sign-in was revoked or expired, so only reconnecting helps (not a network problem)
    if (!res.ok) throw new HttpError(body.error === 'invalid_grant' ? 401 : 502, `Google token error: ${body.error_description || body.error}`);
    return body;
  }

  async function connect(code) {
    const t = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri });
    const { email } = decodeJwt(t.id_token);
    const list = (await accounts()).filter((a) => a.email !== email);
    list.push({ email, refresh_token: t.refresh_token, access_token: t.access_token, expiry: Date.now() + t.expires_in * 1000 });
    await saveAccounts(list);
    return email;
  }

  async function disconnect(email) {
    await saveAccounts((await accounts()).filter((a) => a.email !== email));
  }

  async function accessToken(email, force = false) {
    const list = await accounts();
    const acct = list.find((a) => a.email === email);
    if (!acct) throw new HttpError(404, `Account ${email} is not connected`);
    if (!force && acct.access_token && acct.expiry > Date.now() + 60_000) return acct.access_token;
    const t = await tokenRequest({ refresh_token: acct.refresh_token, grant_type: 'refresh_token' })
      .catch((e) => { throw e.status === 401 ? new HttpError(401, `Google sign-in for ${email} has expired`) : e; });
    acct.access_token = t.access_token;
    acct.expiry = Date.now() + t.expires_in * 1000;
    await saveAccounts(list);
    return acct.access_token;
  }

  async function api(email, url, init = {}, raw = false) {
    let res;
    for (const force of [false, true]) {
      const token = await accessToken(email, force);
      res = await fetchImpl(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
      if (res.status !== 401) break;
    }
    if (raw) return res;
    if (res.status === 204) return null;
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new HttpError(res.status >= 500 ? 502 : res.status, body.error?.message || `Google API ${res.status}`);
    return body;
  }

  async function listCalendars(settings) {
    const out = [];
    for (const { email } of await accounts()) {
      const body = await api(email, `${CAL}/users/me/calendarList?maxResults=250`);
      for (const c of body.items || []) {
        const key = calendarKey(email, c.id);
        const pref = settings.calendar.calendars[key] || {};
        out.push({
          key,
          account: email,
          name: c.summaryOverride || c.summary,
          color: pref.color || c.backgroundColor || '#4f8cff',
          enabled: pref.enabled ?? !!c.selected,
          primary: !!c.primary,
          canEdit: ['owner', 'writer'].includes(c.accessRole),
        });
      }
    }
    return out;
  }

  // Every page of a calendar's events.list, as Google sends them.
  async function allEvents(cal, params) {
    const [email, id] = splitCalendarKey(cal.key);
    const items = [];
    let pageToken;
    do {
      const p = new URLSearchParams({ ...params, maxResults: '2500' });
      if (pageToken) p.set('pageToken', pageToken);
      const body = await api(email, `${CAL}/calendars/${encodeURIComponent(id)}/events?${p}`);
      items.push(...(body.items || []));
      pageToken = body.nextPageToken;
    } while (pageToken);
    return items;
  }

  async function listEvents(calendars, timeMin, timeMax) {
    const perCal = await Promise.all(
      calendars.map(async (cal) => {
        const items = await allEvents(cal, { timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime' });
        return items.filter((e) => e.status !== 'cancelled').map((e) => normalizeEvent(e, cal));
      }),
    );
    return perCal.flat().sort((a, b) => String(a.start).localeCompare(String(b.start)));
  }

  // Events added, changed or deleted (status "cancelled") since updatedMin. A repeating event is one entry.
  const listChanges = (cal, updatedMin) => allEvents(cal, { updatedMin });

  // Creates the event, or patches it when eventId is given.
  // shortcut: an edit can't move an event to another calendar (Google needs events.move); delete and re-add instead.
  async function saveEvent(key, event, eventId) {
    const [email, id] = splitCalendarKey(key);
    const url = `${CAL}/calendars/${encodeURIComponent(id)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ''}`;
    return api(email, url, {
      method: eventId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    });
  }

  async function deleteEvent(key, eventId) {
    const [email, id] = splitCalendarKey(key);
    return api(email, `${CAL}/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}`, { method: 'DELETE' });
  }

  // Lists images in a Drive folder using the first connected account that can read it. Those in its "collages" subfolder
  // are marked: too busy for the small photo widget, they only show full screen.
  async function listPhotos(folderInput) {
    const folderId = parseFolderId(folderInput);
    if (!folderId) return [];
    let lastErr;
    for (const { email } of await accounts()) {
      try {
        const list = async (id, what) => {
          const found = [];
          let pageToken;
          do {
            const p = new URLSearchParams({
              q: `'${id}' in parents and ${what} and trashed = false`,
              fields: 'nextPageToken, files(id, name, createdTime, imageMediaMetadata(time))',
              orderBy: 'createdTime desc',
              pageSize: '1000',
              supportsAllDrives: 'true',
              includeItemsFromAllDrives: 'true',
            });
            if (pageToken) p.set('pageToken', pageToken);
            const body = await api(email, `${DRIVE}/files?${p}`);
            found.push(...body.files);
            pageToken = body.nextPageToken;
          } while (pageToken);
          return found;
        };
        const IMAGE = "mimeType contains 'image/'";
        const files = await list(folderId, IMAGE);
        // Its own search: Drive drops the images when one query asks for "images or (a folder named collages)".
        for (const dir of await list(folderId, "mimeType = 'application/vnd.google-apps.folder' and name = 'collages'")) {
          files.push(...(await list(dir.id, IMAGE)).map((f) => ({ ...f, collage: true })));
        }
        photoOwner = new Map(files.map((f) => [f.id, email]));
        pruneCache(new Set(files.map((f) => f.id))).catch(() => {});
        return files.map((f) => ({ id: f.id, name: f.name, caption: photoCaption(f.name), taken: f.imageMediaMetadata?.time || f.createdTime, collage: f.collage }));
      } catch (e) {
        lastErr = e;
      }
    }
    if (lastErr) throw lastErr;
    return [];
  }
  let photoOwner = new Map();

  async function pruneCache(keep) {
    for (const f of await readdir(cacheDir).catch(() => [])) {
      if (!keep.has(f.replace(/\.jpg$/, ''))) await unlink(path.join(cacheDir, f));
    }
  }

  // Returns screen-sized JPEG bytes, cached on disk so slideshows survive outages and don't re-download.
  async function photo(fileId) {
    if (!/^[\w-]+$/.test(fileId)) throw new HttpError(400, 'Bad photo id');
    const file = path.join(cacheDir, `${fileId}.jpg`);
    try {
      return await readFile(file);
    } catch {}
    const email = photoOwner.get(fileId);
    if (!email) throw new HttpError(404, 'Unknown photo');
    // Drive's thumbnail service returns a resized JPEG (also converts iPhone HEIC, which Chromium can't show).
    const meta = await api(email, `${DRIVE}/files/${fileId}?fields=thumbnailLink&supportsAllDrives=true`);
    let res = meta.thumbnailLink && (await api(email, meta.thumbnailLink.replace(/=s\d+$/, '=s1920'), {}, true));
    if (!res?.ok) res = await api(email, `${DRIVE}/files/${fileId}?alt=media&supportsAllDrives=true`, {}, true);
    if (!res.ok) throw new HttpError(502, `Drive photo ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (store.erased) return buf;
    await mkdir(cacheDir, { recursive: true });
    await writeFile(file, buf);
    return buf;
  }

  return { configured, accounts, connect, disconnect, listCalendars, listEvents, listChanges, saveEvent, deleteEvent, listPhotos, photo };
}
