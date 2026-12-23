import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFolderId, authUrl, normalizeEvent, splitCalendarKey, calendarKey, SCOPES, photoCaption } from '../server/google.js';

test('a photo caption is its file name, unless a phone or camera made the name up', () => {
  for (const [name, caption] of [
    ['Sam at homecoming.jpg', 'Sam at homecoming'], ['2023 Christmas morning (1).HEIC', '2023 Christmas morning'], ['Homecoming.png', 'Homecoming'],
    ['IMG_1234.HEIC', ''], ['PXL_20231004_123456789.jpg', ''], ['20231004_123456.jpg', ''], ['DSC01234.JPG', ''], ['_MG_1234.jpg', ''],
    ['WhatsApp Image 2023-10-04 at 12.34.56.jpeg', ''], ['Screenshot 2023-10-04 at 12.34.56 PM.png', ''], ['image (1).jpg', ''],
    ['8F2A3C1D-ABCD-4E5F-9A0B-123456789ABC.jpeg', ''], ['JohnsonFamily-120.jpg', ''], ['Smith_Wedding_0042.jpg', ''], ['Christmas 2023.jpg', 'Christmas 2023'],
  ]) assert.equal(photoCaption(name), caption, name);
});

test('parseFolderId accepts links and bare ids', () => {
  assert.equal(parseFolderId('https://drive.google.com/drive/folders/1AbC_def-GHIjkl?usp=sharing'), '1AbC_def-GHIjkl');
  assert.equal(parseFolderId('https://drive.google.com/drive/u/1/folders/1AbC_def-GHIjkl'), '1AbC_def-GHIjkl');
  assert.equal(parseFolderId('https://drive.google.com/open?id=1AbC_def-GHIjkl'), '1AbC_def-GHIjkl');
  assert.equal(parseFolderId('  1AbC_def-GHIjkl  '), '1AbC_def-GHIjkl');
  assert.equal(parseFolderId("x' or '1'='1"), null);
  assert.equal(parseFolderId(''), null);
});

test('authUrl asks for offline access with all scopes and the state', () => {
  const u = new URL(authUrl({ clientId: 'cid', redirectUri: 'http://localhost:8080/auth/google/callback', state: 'xyz' }));
  assert.equal(u.searchParams.get('access_type'), 'offline');
  assert.equal(u.searchParams.get('prompt'), 'consent');
  assert.equal(u.searchParams.get('state'), 'xyz');
  assert.deepEqual(u.searchParams.get('scope').split(' '), SCOPES);
});

test('calendar keys survive ids that contain separators', () => {
  const key = calendarKey('mom@gmail.com', 'family123#group@group.calendar.google.com');
  assert.deepEqual(splitCalendarKey(key), ['mom@gmail.com', 'family123#group@group.calendar.google.com']);
  assert.throws(() => splitCalendarKey('nope'));
});

test('normalizeEvent flattens timed and all-day events', () => {
  const cal = { key: 'k', name: 'Mom', color: '#f00', canEdit: true };
  const timed = normalizeEvent({ id: '1', summary: 'Lunch', start: { dateTime: '2026-12-19T12:00:00-05:00' }, end: { dateTime: '2026-12-19T13:00:00-05:00' }, attendees: [{ email: 'a@x.com', displayName: 'Ann' }, { email: 'room@x.com', resource: true }], recurringEventId: 'r' }, cal);
  assert.equal(timed.allDay, false);
  assert.equal(timed.recurring, true);
  assert.equal(timed.seriesId, 'r');
  assert.deepEqual(timed.attendees, ['Ann']);
  const allDay = normalizeEvent({ id: '2', start: { date: '2026-12-25' }, end: { date: '2026-12-26' } }, cal);
  assert.equal(allDay.allDay, true);
  assert.equal(allDay.title, '(No title)');
  assert.equal(allDay.start, '2026-12-25');
});
