import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../server/index.js';
import { addedBy } from '../server/notifications.js';

// A fake Google: records calls, answers like the real REST APIs.
const calls = [];
let googleDown = false, revoked = false, changes = [];
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const idToken = (email) => `x.${Buffer.from(JSON.stringify({ email })).toString('base64url')}.y`;

async function fakeFetch(url, init = {}) {
  const u = new URL(url);
  const method = init.method || 'GET';
  calls.push({ method, url: u, init });
  if (u.host === 'oauth2.googleapis.com') {
    const p = new URLSearchParams(init.body);
    if (revoked) return json({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, 400);
    if (p.get('grant_type') === 'authorization_code') return json({ access_token: 'new', refresh_token: 'r2', expires_in: 3600, id_token: idToken('dad@example.com') });
    return json({ access_token: 'refreshed', expires_in: 3600 });
  }
  if (init.headers?.Authorization === 'Bearer stale') return json({ error: { message: 'expired' } }, 401);
  if (googleDown && u.host === 'www.googleapis.com') throw new Error('ENOTFOUND');
  if (u.pathname.endsWith('/users/me/calendarList')) {
    return json({ items: [
      { id: 'mom@example.com', summary: 'Mom', backgroundColor: '#ff0000', selected: true, primary: true, accessRole: 'owner' },
      { id: 'fam#group@group.calendar.google.com', summary: 'Family', selected: true, accessRole: 'writer' },
      { id: 'holidays', summary: 'Holidays', selected: false, accessRole: 'reader' },
    ] });
  }
  const ev = u.pathname.match(/\/calendars\/([^/]+)\/events(?:\/(.+))?$/);
  if (ev && method === 'GET' && u.searchParams.has('updatedMin')) { // the bell's "changed since" query
    return decodeURIComponent(ev[1]) === 'mom@example.com' ? json({ error: { message: 'updatedMinTooLongAgo' } }, 410) : json({ items: changes });
  }
  if (ev && method === 'GET') {
    const id = decodeURIComponent(ev[1]);
    return json({ items: id === 'mom@example.com'
      ? [{ id: 'b', summary: 'Lunch', start: { dateTime: '2026-12-19T12:00:00-05:00' }, end: { dateTime: '2026-12-19T13:00:00-05:00' } },
        { id: 'gone', status: 'cancelled', start: { date: '2026-12-19' }, end: { date: '2026-12-20' } }]
      : [{ id: 'a', summary: 'Christmas', start: { date: '2026-12-19' }, end: { date: '2026-12-20' } }] });
  }
  if (ev && method === 'POST') return json({ id: 'created1' });
  if (ev && method === 'PATCH') return json({ id: decodeURIComponent(ev[2]) });
  if (ev && method === 'DELETE' && ev[2] === 'gone') return json({ error: { message: 'Resource has been deleted' } }, 410);
  if (ev && method === 'DELETE' && ev[2] === 'missing') return json({ error: { message: 'Not Found' } }, 404);
  if (ev && method === 'DELETE') return new Response(null, { status: 204 });
  if (u.pathname === '/drive/v3/files' && u.searchParams.get('q').includes("'dir1' in parents")) return json({ files: [{ id: 'c1', name: 'Cousins.jpg', createdTime: '2026-01-01T00:00:00Z' }] });
  // Like the real Drive: a query that mentions the collages folder returns only that folder
  if (u.pathname === '/drive/v3/files' && u.searchParams.get('q').includes("name = 'collages'")) return json({ files: [{ id: 'dir1', name: 'collages' }] });
  if (u.pathname === '/drive/v3/files') return json({ files: [{ id: 'p1', name: 'a.jpg', createdTime: '2026-01-01T00:00:00Z' }] });
  if (u.pathname === '/drive/v3/files/p1') return json({ thumbnailLink: 'https://lh3.googleusercontent.com/thumb=s220' });
  if (u.host === 'lh3.googleusercontent.com') return new Response(Buffer.from('JPEGDATA'));
  if (u.host === 'places.googleapis.com') return json({ suggestions: [
    { placePrediction: { text: { text: 'Baldwin Wallace Fieldhouse, Berea, OH, USA' }, structuredFormat: { mainText: { text: 'Baldwin Wallace Fieldhouse' }, secondaryText: { text: 'Berea, OH, USA' } } } },
    { queryPrediction: { text: { text: 'baldwin pizza' } } },
  ] });
  if (u.host === 'commons.wikimedia.org') return json({ query: { pages: { 1: { imageinfo: [{ thumburl: 'https://img/1.jpg', width: 3000, height: 2000, descriptionurl: 'https://c/1', extmetadata: { Artist: { value: '<a>Jane</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] } } } });
  return json({ error: { message: `unmocked ${url}` } }, 404);
}

let server, base, dataDir;
before(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'jcal-test-'));
  await writeFile(path.join(dataDir, 'accounts.json'), JSON.stringify([{ email: 'mom@example.com', refresh_token: 'r', access_token: 'stale', expiry: Date.now() + 3600e3 }]));
  ({ server } = createApp({ dataDir, clientId: 'cid', clientSecret: 'secret', publicUrl: 'http://localhost:9', placesKey: 'pk', fetchImpl: fakeFetch }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  await rm(dataDir, { recursive: true, force: true });
});

const req = (p, { method = 'GET', body, headers = {} } = {}) => fetch(base + p, {
  method, redirect: 'manual',
  headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
  body: body ? JSON.stringify(body) : undefined,
});

test('requests addressed to another host name are refused (DNS rebinding)', async () => {
  const status = await new Promise((resolve, reject) => http.get(`${base}/api/status`, { headers: { Host: 'evil.example:8080' } }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject));
  assert.equal(status, 421);
});

test('status reports configuration and accounts', async () => {
  const s = await (await req('/api/status')).json();
  assert.equal(s.configured, true);
  assert.deepEqual(s.accounts, ['mom@example.com']);
  assert.equal(s.redirectUri, 'http://localhost:9/auth/google/callback');
});

test('an expired access token is refreshed and retried once', async () => {
  const cals = await (await req('/api/calendars')).json();
  assert.equal(cals.length, 3);
  assert.ok(calls.some((c) => c.url.host === 'oauth2.googleapis.com'));
});

test('calendars default to Google’s "selected" flag; settings override it', async () => {
  let cals = await (await req('/api/calendars')).json();
  assert.deepEqual(cals.filter((c) => c.enabled).map((c) => c.name), ['Mom', 'Family']);
  assert.equal(cals.find((c) => c.name === 'Holidays').canEdit, false);
  const key = cals.find((c) => c.name === 'Holidays').key;
  await req('/api/settings', { method: 'PUT', body: { calendar: { calendars: { [key]: { enabled: true, color: '#00ff00' } } } } });
  cals = await (await req('/api/calendars')).json();
  const h = cals.find((c) => c.name === 'Holidays');
  assert.equal(h.enabled, true);
  assert.equal(h.color, '#00ff00');
  await req('/api/settings', { method: 'PUT', body: { calendar: { calendars: {} } } });
});

test('events merge enabled calendars, drop cancelled ones, and sort', async () => {
  calls.length = 0;
  const r = await (await req('/api/events?start=2026-12-19T00:00:00Z&end=2026-12-20T00:00:00Z')).json();
  assert.equal(r.stale, false);
  assert.deepEqual(r.events.map((e) => e.title), ['Christmas', 'Lunch']);
  assert.equal(r.events[1].color, '#ff0000');
  assert.ok(!calls.some((c) => c.url.pathname.includes('holidays')), 'disabled calendar not fetched');
});

test('a revoked sign-in is a 401 naming the account, not a stale-cache "Google is down"', async () => {
  await writeFile(path.join(dataDir, 'accounts.json'), JSON.stringify([{ email: 'mom@example.com', refresh_token: 'r', access_token: 'stale', expiry: Date.now() + 3600e3 }]));
  revoked = true;
  try {
    const r = await req('/api/events?start=2026-12-19T00:00:00Z&end=2026-12-20T00:00:00Z');
    assert.equal(r.status, 401);
    assert.match((await r.json()).error, /mom@example\.com/);
  } finally {
    revoked = false;
  }
});

test('events fall back to the last good copy when Google is unreachable', async () => {
  googleDown = true;
  try {
    const r = await (await req('/api/events?start=2026-12-19T00:00:00Z&end=2026-12-20T00:00:00Z')).json();
    assert.equal(r.stale, true);
    assert.equal(r.events.length, 2);
    const miss = await req('/api/events?start=2027-01-01T00:00:00Z&end=2027-01-02T00:00:00Z');
    assert.equal(miss.status, 500);
  } finally {
    googleDown = false;
  }
});

test('events need a valid range', async () => {
  assert.equal((await req('/api/events?start=nope&end=2026-12-20')).status, 400);
});

test('creating events validates input and sends Google the right shape', async () => {
  const key = 'mom@example.com::fam#group@group.calendar.google.com';
  assert.equal((await req('/api/events', { method: 'POST', body: { calendarKey: key, title: ' ', start: 'a', end: 'b' } })).status, 400);
  assert.equal((await req('/api/events', { method: 'POST', body: { calendarKey: key, title: 'X', start: '2026-12-20', end: '2026-12-19', allDay: true } })).status, 400);

  calls.length = 0;
  const r = await req('/api/events', { method: 'POST', body: { calendarKey: key, title: ' Dinner ', start: '2026-12-20T18:00:00-05:00', end: '2026-12-20T19:00:00-05:00', timeZone: 'America/Chicago', location: 'Mike’s' } });
  assert.equal(r.status, 200);
  const post = calls.find((c) => c.method === 'POST');
  assert.equal(decodeURIComponent(post.url.pathname.split('/')[4]), 'fam#group@group.calendar.google.com');
  assert.deepEqual(JSON.parse(post.init.body), { summary: 'Dinner', location: 'Mike’s', start: { dateTime: '2026-12-20T18:00:00-05:00', timeZone: 'America/Chicago' }, end: { dateTime: '2026-12-20T19:00:00-05:00', timeZone: 'America/Chicago' } });

  calls.length = 0;
  await req('/api/events', { method: 'POST', body: { calendarKey: key, title: 'Trip', start: '2026-12-22', end: '2026-12-25', allDay: true } });
  const body = JSON.parse(calls.find((c) => c.method === 'POST').init.body);
  assert.deepEqual([body.start, body.end], [{ date: '2026-12-22' }, { date: '2026-12-25' }]);

  calls.length = 0;
  await req('/api/events', { method: 'POST', body: { calendarKey: key, title: 'Recycling', start: '2026-12-22', end: '2026-12-23', allDay: true, repeat: 'biweekly' } });
  assert.deepEqual(JSON.parse(calls.find((c) => c.method === 'POST').init.body).recurrence, ['RRULE:FREQ=WEEKLY;INTERVAL=2']);
  assert.equal((await req('/api/events', { method: 'POST', body: { calendarKey: key, title: 'X', start: '2026-12-22', end: '2026-12-23', allDay: true, repeat: 'RRULE:FREQ=SECONDLY' } })).status, 400);
});

test('editing an event patches only the form fields and clears the other start/end kind', async () => {
  const key = 'mom@example.com::mom@example.com';
  assert.equal((await req('/api/events', { method: 'PATCH', body: { calendarKey: key, title: 'X', start: 'a', end: 'b' } })).status, 400, 'id required');
  assert.equal((await req('/api/events', { method: 'PATCH', body: { calendarKey: key, id: 'b', title: '', start: 'a', end: 'b' } })).status, 400, 'same validation as create');

  calls.length = 0;
  const r = await req('/api/events', { method: 'PATCH', body: { calendarKey: key, id: 'b', title: 'Lunch moved', start: '2026-12-20T13:00:00-05:00', end: '2026-12-20T14:00:00-05:00', timeZone: 'America/New_York', location: '', description: 'Bring cleats' } });
  assert.equal(r.status, 200);
  const patch = calls.find((c) => c.method === 'PATCH');
  assert.ok(patch.url.pathname.endsWith('/calendars/mom%40example.com/events/b'));
  assert.deepEqual(JSON.parse(patch.init.body), {
    summary: 'Lunch moved', location: '', description: 'Bring cleats',
    start: { dateTime: '2026-12-20T13:00:00-05:00', timeZone: 'America/New_York', date: null },
    end: { dateTime: '2026-12-20T14:00:00-05:00', timeZone: 'America/New_York', date: null },
  });

  calls.length = 0;
  await req('/api/events', { method: 'PATCH', body: { calendarKey: key, id: 'b', title: 'All day now', start: '2026-12-20', end: '2026-12-21', allDay: true } });
  const body = JSON.parse(calls.find((c) => c.method === 'PATCH').init.body);
  assert.deepEqual(body.start, { date: '2026-12-20', dateTime: null });
  assert.equal(body.description, undefined, 'notes are left alone');
});

test('PATCH is CSRF-checked like other writes', async () => {
  const r = await req('/api/events', { method: 'PATCH', body: {}, headers: { Origin: 'https://evil.example' } });
  assert.equal(r.status, 403);
});

test('deleting an event calls Google', async () => {
  calls.length = 0;
  const r = await req(`/api/events?calendar=${encodeURIComponent('mom@example.com::mom@example.com')}&id=b`, { method: 'DELETE' });
  assert.equal(r.status, 200);
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.url.pathname.endsWith('/events/b')));
});

test('deleting an event that is already gone counts as done, but a wrong id is still an error', async () => {
  const del = (id) => req(`/api/events?calendar=${encodeURIComponent('mom@example.com::mom@example.com')}&id=${id}`, { method: 'DELETE' });
  assert.equal((await del('gone')).status, 200);
  assert.equal((await del('missing')).status, 404);
});

test('the screen can write its errors to the log', async () => {
  assert.equal((await req('/api/log', { method: 'POST', body: { message: 'boom' } })).status, 200);
});

test('cross-site and non-JSON writes are refused', async () => {
  assert.equal((await req('/api/settings', { method: 'PUT', body: {}, headers: { Origin: 'https://evil.example' } })).status, 403);
  const r = await fetch(`${base}/api/settings`, { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(r.status, 415);
});

test('OAuth: state is required, then the account is saved', async () => {
  assert.equal((await req('/auth/google/callback?state=forged&code=x')).status, 400);
  const start = await req('/auth/google');
  assert.equal(start.status, 302);
  const google = new URL(start.headers.get('location'));
  assert.equal(google.host, 'accounts.google.com');
  const done = await req(`/auth/google/callback?state=${google.searchParams.get('state')}&code=abc`);
  assert.equal(done.status, 302);
  const s = await (await req('/api/status')).json();
  assert.deepEqual(s.accounts, ['mom@example.com', 'dad@example.com']);
  await req('/api/accounts?email=dad%40example.com', { method: 'DELETE' });
  assert.deepEqual((await (await req('/api/status')).json()).accounts, ['mom@example.com']);
});

test('photos list from the Drive folder and are cached on disk', async () => {
  await req('/api/settings', { method: 'PUT', body: { photos: { folder: 'https://drive.google.com/drive/folders/folder_123456' } } });
  const list = await (await req('/api/photos')).json();
  assert.deepEqual(list.photos.map((p) => [p.id, p.collage]), [['p1', undefined], ['c1', true]], 'the collages subfolder is listed too, and marked');
  const q = calls.find((c) => c.url.pathname === '/drive/v3/files').url.searchParams.get('q');
  assert.match(q, /'folder_123456' in parents/);

  const img = await req('/api/photos/p1');
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  assert.equal(await img.text(), 'JPEGDATA');
  assert.ok(calls.some((c) => c.url.href.endsWith('=s1920')), 'requests a screen-sized thumbnail');
  calls.length = 0;
  assert.equal(await (await req('/api/photos/p1')).text(), 'JPEGDATA');
  assert.equal(calls.length, 0, 'second read comes from disk');
  assert.equal((await req('/api/photos/unknown1')).status, 404);
});

test('drawings: saved, drawn over, shown with the photos and deleted; a deleted background goes back to seasonal', async () => {
  const image = (text) => `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(text)]).toString('base64')}`;
  const send = async (method, body) => (await req('/api/drawings', { method, body })).json();
  const list = async () => (await req('/api/drawings')).json();
  for (const bad of [undefined, 'data:image/jpeg;base64,', 'data:image/jpeg;base64,PHN2Zz4=', 'data:text/html;base64,/9j/']) assert.equal((await req('/api/drawings', { method: 'POST', body: { image: bad } })).status, 400);
  const [a, b] = await Promise.all([send('POST', { image: image('a') }), send('POST', { image: image('b'.repeat(2e6)) })]);
  assert.equal((await list()).length, 2, 'two at once are both kept');
  assert.equal((await send('PATCH', { id: a.id, shown: true })).shown, true);
  const again = await send('POST', { id: a.id, image: image('a2') });
  assert.deepEqual([again.id, again.shown], [a.id, true]);
  const img = await req(`/api/drawings/${a.id}`);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  assert.ok((await img.text()).endsWith('a2'));

  const settings = await (await req('/api/settings')).json();
  Object.assign(settings.appearance, { background: 'custom', customUrl: `/api/drawings/${a.id}` });
  await req('/api/settings', { method: 'PUT', body: settings });
  assert.equal((await req(`/api/drawings?id=${a.id}`, { method: 'DELETE' })).status, 200);
  const { appearance } = await (await req('/api/settings')).json();
  assert.deepEqual([appearance.background, appearance.customUrl], ['seasonal', '']);
  assert.deepEqual((await list()).map((d) => d.id), [b.id]);
  assert.equal((await req(`/api/drawings/${a.id}`)).status, 404);
  assert.equal((await req('/api/drawings?id=../settings', { method: 'DELETE' })).status, 404);
});

test('address suggestions come from Places, biased toward the weather location', async () => {
  calls.length = 0;
  assert.deepEqual(await (await req('/api/places?q=ba')).json(), []);
  assert.equal(calls.length, 0, 'too-short input never reaches Google');
  const r = await (await req('/api/places?q=baldwin')).json();
  assert.deepEqual(r, [{ text: 'Baldwin Wallace Fieldhouse, Berea, OH, USA', main: 'Baldwin Wallace Fieldhouse', secondary: 'Berea, OH, USA' }]);
  const sent = calls.find((c) => c.url.host === 'places.googleapis.com');
  assert.equal(sent.init.headers['X-Goog-Api-Key'], 'pk');
  assert.deepEqual(JSON.parse(sent.init.body).locationBias.circle.center, { latitude: 39.9612, longitude: -82.9988 });
});

test('seasonal backgrounds come with a theme and credits', async () => {
  const r = await (await req('/api/backgrounds')).json();
  assert.ok(r.theme.key && r.theme.gradient.length === 3);
  assert.equal(r.images[0].credit, 'Jane · CC BY-SA 4.0');
});

test('static files are served and path traversal is blocked', async () => {
  const home = await req('/');
  assert.match(home.headers.get('content-type'), /text\/html/);
  assert.match(home.headers.get('content-security-policy'), /script-src 'self';/);
  for (const page of ['index', 'arcade', 'draw']) assert.doesNotMatch(await (await req(`/${page}.html`)).text(), /<script(?![^>]*\bsrc="js\/)|\son\w+=/, `${page}.html has a script the policy blocks`);
  assert.match(await home.text(), /Family Calendar/);
  // Encoded slashes survive URL parsing, so this reaches the guard as "../server/index.js".
  const raw = (p) => new Promise((resolve) => http.get(`${base}${p}`, (res) => resolve(res.statusCode)));
  assert.equal(await raw('/..%2fserver%2findex.js'), 403);
  assert.equal(await raw('/%2e%2e/server/index.js'), 404); // normalized to /server/index.js inside public/
  assert.equal((await req('/api/nope')).status, 404);
  assert.equal(await raw('/%E0%A4%A'), 404); // a bad %-escape in a file path is a 404, not a 500
});

test('a JSON body that isn’t an object, and an Origin of "null", are refused without a 500', async () => {
  for (const body of ['null', '[]', '3']) {
    assert.equal((await fetch(`${base}/api/settings`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body })).status, 400);
  }
  assert.equal((await req('/api/settings', { method: 'PUT', body: {}, headers: { Origin: 'null' } })).status, 403);
});

test('an event in November’s repeated 1 am hour is allowed: start and end compare as times', async () => {
  const key = 'mom@example.com::fam#group@group.calendar.google.com';
  const r = await req('/api/events', { method: 'POST', body: { calendarKey: key, title: 'Late', start: '2027-11-07T01:30:00-04:00', end: '2027-11-07T01:00:00-05:00' } });
  assert.equal(r.status, 200);
});

test('a malformed %-escape is an ordinary error, not a crash', { timeout: 5000 }, async () => {
  const raw = (p) => new Promise((resolve) => http.get(`${base}${p}`, (res) => { res.resume(); resolve(res.statusCode); }));
  assert.equal(await raw('/api/nope?%zz'), 404); // logging this error used to throw and take the server down
  assert.equal(await raw('/api/events?start=%E0%A4%A'), 400);
  assert.equal((await req('/api/status')).status, 200);
});

test('the to-do list starts empty, saves trimmed items, and refuses junk', async () => {
  assert.deepEqual(await (await req('/api/list')).json(), { items: [] });
  const saved = await (await req('/api/list', { method: 'PUT', body: { items: [{ text: ' Milk ', done: false, extra: '<b>' }, { text: 'Call plumber', done: true }] } })).json();
  assert.deepEqual(saved, { items: [{ text: 'Milk', done: false }, { text: 'Call plumber', done: true }] });
  assert.deepEqual(await (await req('/api/list')).json(), saved);
  for (const items of ['x', [{ text: '', done: false }], [{ text: 'a', done: 'yes' }], [{ text: 'a'.repeat(201), done: false }]]) {
    assert.equal((await req('/api/list', { method: 'PUT', body: { items } })).status, 400);
  }
});

test('day stickers save one day at a time, keep a removal (so a holiday stays blank), and refuse anything off the list', async () => {
  assert.deepEqual(await (await req('/api/stickers')).json(), {});
  await req('/api/stickers', { method: 'PUT', body: { day: '2026-12-25', emoji: '🎁' } });
  assert.deepEqual(await (await req('/api/stickers', { method: 'PUT', body: { day: '2027-03-04', emoji: '🦕' } })).json(), { '2026-12-25': '🎁', '2027-03-04': '🦕' });
  assert.deepEqual(await (await req('/api/stickers', { method: 'PUT', body: { day: '2026-12-25', emoji: '' } })).json(), { '2026-12-25': '', '2027-03-04': '🦕' });
  assert.deepEqual(await (await req('/api/stickers')).json(), { '2026-12-25': '', '2027-03-04': '🦕' });
  for (const body of [{ day: '2026-12-25', emoji: '<b>' }, { day: 'soon', emoji: '🎂' }, { day: ['2026-12-25'], emoji: '🎂' }, { day: '2026-12-25' }]) {
    assert.equal((await req('/api/stickers', { method: 'PUT', body })).status, 400);
  }
  // Two screens saving at once both stick.
  await Promise.all(['2027-01-01', '2027-01-02', '2027-01-03'].map((day) => req('/api/stickers', { method: 'PUT', body: { day, emoji: '🎂' } })));
  assert.deepEqual(Object.keys(await (await req('/api/stickers')).json()).sort(), ['2026-12-25', '2027-01-01', '2027-01-02', '2027-01-03', '2027-03-04']);
});

test('arcade: a best score or a count of wins per player, best first, and nothing odd gets in', async () => {
  const post = (body) => req('/api/arcade', { method: 'POST', body });
  const row = { board: 'snake-easy', name: 'Ava', emoji: '🦄', score: 50 };
  await Promise.all([post(row), post({ ...row, name: 'Ben', score: 70 }), post({ ...row, name: ' ava ', score: 20 })]);
  await post({ ...row, board: 'chess-easy', score: 1, add: true });
  const boards = await (await post({ ...row, board: 'chess-easy', score: 1, add: true })).json();
  assert.deepEqual(boards['snake-easy'].map((r) => [r.name, r.score]), [['Ben', 70], ['Ava', 50]]);
  assert.equal(boards['chess-easy'][0].score, 2);
  assert.deepEqual(await (await req('/api/arcade')).json(), boards);
  for (const bad of [{ board: '__proto__' }, { name: ' ' }, { name: 'x'.repeat(13) }, { emoji: '<b>' }, { emoji: 'f:1234' }, { emoji: 'f:1234<' }, { score: 1.5 }, { score: '9' }, { score: 0 }]) {
    assert.equal((await post({ ...row, ...bad })).status, 400);
  }
  assert.equal((await (await post({ ...row, board: 'maze-easy', emoji: 'f:12345' })).json())['maze-easy'][0].emoji, 'f:12345'); // a face they made
  await req('/api/arcade?game=maze', { method: 'DELETE' });
  const clear = async (q = '') => (await req(`/api/arcade${q}`, { method: 'DELETE' })).json();
  assert.deepEqual(Object.keys(await clear('?game=snake')), ['chess-easy']);
  assert.deepEqual(Object.keys(await clear('?game=')), ['chess-easy']); // an odd request clears nothing
  assert.deepEqual(await clear(), {});
  assert.deepEqual(await (await req('/api/arcade')).json(), {});
});

test('the bell lists events someone else added since the last check, and a Clear stays cleared', async () => {
  const fam = 'mom@example.com::fam#group@group.calendar.google.com', mom = 'mom@example.com::mom@example.com', from = '2026-12-01T00:00:00.000Z';
  await writeFile(path.join(dataDir, 'notifications.json'), JSON.stringify({ since: { [fam]: from, [mom]: from }, items: [{ id: 'old', calendarKey: fam, title: 'Old', created: '2026-11-30T00:00:00.000Z' }] }));
  const when = { start: { dateTime: '2027-01-05T17:00:00-05:00' }, end: { dateTime: '2027-01-05T18:00:00-05:00' } };
  changes = [
    { id: 'n1', summary: 'Soccer practice', created: '2026-12-10T00:00:00.000Z', creator: { email: 'jane.doe927@example.com' }, recurrence: ['RRULE:FREQ=WEEKLY'], ...when },
    { id: 'n2', summary: 'Book club', created: '2026-12-11T00:00:00.000Z', creator: { email: 'mike@example.com' }, attendees: [{ email: 'mike@example.com', displayName: 'Mike Smith' }], ...when },
    { id: 'mine', summary: 'Added on the screen', created: '2026-12-12T00:00:00.000Z', creator: { email: 'Mom@example.com' }, ...when },
    { id: 'edited', summary: 'An older event, edited', created: '2026-11-01T00:00:00.000Z', creator: { email: 'jane@example.com' }, ...when },
    { id: 'n9_20270112', recurringEventId: 'n9', summary: 'One day of an older series, moved', created: '2026-12-12T00:00:00.000Z', creator: { email: 'jane@example.com' }, ...when },
    { id: 'just-now', summary: 'Made a moment ago', created: new Date().toISOString(), creator: { email: 'jane@example.com' }, ...when },
    { id: 'old', status: 'cancelled' },
  ];
  const titles = async () => (await (await req('/api/notifications')).json()).items.map((n) => [n.title, n.by, n.calendarName, n.recurring]);
  calls.length = 0;
  assert.deepEqual(await titles(), [['Book club', 'Mike', 'Family', false], ['Soccer practice', 'Jane', 'Family', true]]);
  const asked = calls.filter((c) => c.url.searchParams.has('updatedMin'));
  assert.deepEqual(asked.map((c) => c.url.searchParams.get('updatedMin')), [from, from], 'Mom and Family; not the read-only Holidays');
  assert.ok(!asked.some((c) => c.url.searchParams.has('singleEvents')), 'a repeating event comes back once');

  assert.equal((await titles()).length, 2, 'the next check sees the same events again and does not count them twice');
  assert.deepEqual(await (await req('/api/notifications', { method: 'DELETE' })).json(), { items: [] });
  assert.deepEqual(await titles(), []);
  changes = [];
});

test('who added it: Google’s name, else a guest entry’s name, else the address', () => {
  assert.equal(addedBy({ creator: { email: 'a@x.com', displayName: 'Emily Smith' } }), 'Emily');
  assert.equal(addedBy({ creator: { email: 'a@x.com' }, attendees: [{ email: 'b@x.com', displayName: 'Bob' }, { email: 'a@x.com', displayName: 'Ann Lee' }] }), 'Ann');
  assert.equal(addedBy({ creator: { email: 'jane.doe927@gmail.com' } }), 'Jane');
  assert.equal(addedBy({}), 'Someone');
});

test('restarted with the internet out: the last calendars and events still show, until the account is disconnected', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'jcal-offline-'));
  await writeFile(path.join(dir, 'accounts.json'), JSON.stringify([{ email: 'mom@example.com', refresh_token: 'r', access_token: 'ok', expiry: Date.now() + 3600e3 }]));
  const start = async () => {
    const app = createApp({ dataDir: dir, clientId: 'cid', clientSecret: 'secret', publicUrl: 'http://localhost:9', fetchImpl: fakeFetch });
    await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
    return { close: () => app.server.close(), get: async (p, method) => { const r = await fetch(`http://127.0.0.1:${app.server.address().port}${p}`, { method }); return { status: r.status, body: await r.json() }; } };
  };
  const range = (a, b) => `/api/events?start=2026-12-${a}T05:00:00.000Z&end=2026-12-${b}T05:00:00.000Z`;
  let app = await start();
  try {
    assert.equal((await app.get(range(19, 26))).body.events.length, 2);
    app.close();
    googleDown = true;
    app = await start();
    assert.deepEqual((await app.get('/api/calendars')).body.map((c) => c.name), ['Mom', 'Family', 'Holidays']);
    const nextDay = (await app.get(range(20, 27))).body; // the rolling week moved on overnight
    assert.equal(nextDay.stale, true);
    assert.equal(nextDay.events.length, 2);
    assert.equal((await app.get('/api/events?start=2027-03-01T05:00:00.000Z&end=2027-03-08T05:00:00.000Z')).status, 500); // nothing saved for then
    await app.get('/api/accounts?email=mom@example.com', 'DELETE');
    assert.deepEqual(JSON.parse(await readFile(path.join(dir, 'events.json'), 'utf8')), { calendars: [], ranges: [] });
    app.close();
    await writeFile(path.join(dir, 'events.json'), ''); // a damaged copy is ignored
    googleDown = false;
    app = await start();
    assert.equal((await app.get('/api/calendars')).status, 200);
  } finally {
    googleDown = false;
    app.close();
    await rm(dir, { recursive: true, force: true });
  }
});
