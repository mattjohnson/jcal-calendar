import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startOfWeek, monthGrid, parseEventDate, eventsOnDay, formatTime, toLocalISO, isNight, relative, ago, dayKey, addDays } from '../public/js/dates.js';

test('startOfWeek handles Sunday, Monday and rolling weeks', () => {
  const sat = new Date(2026, 11, 19, 15, 30); // Saturday
  assert.equal(dayKey(startOfWeek(sat, 0)), '2026-12-13');
  assert.equal(dayKey(startOfWeek(sat, 1)), '2026-12-14');
  assert.equal(dayKey(startOfWeek(sat, -1)), '2026-12-19');
  assert.equal(startOfWeek(sat, -1).getHours(), 0);
});

test('monthGrid is 42 days starting on the week start, ignoring rolling', () => {
  const g = monthGrid(new Date(2026, 1, 10), -1);
  assert.equal(g.length, 42);
  assert.equal(g[0].getDay(), 0);
  assert.ok(g.some((d) => dayKey(d) === '2026-02-01'));
});

test('parseEventDate treats date-only strings as local days', () => {
  const d = parseEventDate('2026-03-08');
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()], [2026, 2, 8, 0]);
});

test('eventsOnDay respects exclusive all-day ends, multi-day spans and sorting', () => {
  const day = new Date(2026, 11, 19);
  const at = (h) => toLocalISO(new Date(2026, 11, 19, h));
  const events = [
    { id: 'late', allDay: false, start: at(18), end: at(19) },
    { id: 'early', allDay: false, start: at(8), end: at(9) },
    { id: 'allday-today', allDay: true, start: '2026-12-19', end: '2026-12-20' },
    { id: 'allday-yesterday', allDay: true, start: '2026-12-18', end: '2026-12-19' },
    { id: 'trip', allDay: true, start: '2026-12-17', end: '2026-12-21' },
    { id: 'overnight', allDay: false, start: toLocalISO(new Date(2026, 11, 18, 22)), end: toLocalISO(new Date(2026, 11, 19, 2)) },
  ];
  assert.deepEqual(eventsOnDay(events, day).map((e) => e.id), ['trip', 'allday-today', 'overnight', 'early', 'late']);
  assert.deepEqual(eventsOnDay(events, addDays(day, 2)).map((e) => e.id), []);
});

test('formatTime in 12h and 24h', () => {
  assert.equal(formatTime(new Date(2026, 0, 1, 0, 0)), '12am');
  assert.equal(formatTime(new Date(2026, 0, 1, 13, 5)), '1:05pm');
  assert.equal(formatTime(new Date(2026, 0, 1, 9, 30), true), '09:30');
});

test('toLocalISO round-trips to the same instant', () => {
  const d = new Date(2026, 6, 4, 15, 45);
  assert.equal(new Date(toLocalISO(d)).getTime(), d.getTime());
  assert.match(toLocalISO(d), /^2026-07-04T15:45:00[+-]\d\d:\d\d$/);
});

test('isNight handles windows that wrap past midnight', () => {
  const t = (h, m = 0) => new Date(2026, 0, 1, h, m);
  assert.equal(isNight(t(23), '22:00', '06:30'), true);
  assert.equal(isNight(t(3), '22:00', '06:30'), true);
  assert.equal(isNight(t(6, 30), '22:00', '06:30'), false);
  assert.equal(isNight(t(12), '22:00', '06:30'), false);
  assert.equal(isNight(t(13), '12:00', '14:00'), true);
});

test('relative times', () => {
  const now = new Date(2026, 0, 1, 12);
  assert.equal(relative(now, new Date(2026, 0, 1, 11)), 'now');
  assert.equal(relative(now, new Date(2026, 0, 1, 12, 25)), 'in 25 min');
  assert.equal(relative(now, new Date(2026, 0, 1, 15)), 'in 3 hrs');
});

test('how long ago, for the bell', () => {
  const now = new Date(2026, 0, 10, 12);
  assert.equal(ago(new Date(2026, 0, 10, 11, 59, 50), now), 'just now');
  assert.equal(ago(new Date(2026, 0, 10, 11, 35), now), '25 min ago');
  assert.equal(ago(new Date(2026, 0, 10, 9), now), '3 hrs ago');
  assert.equal(ago(new Date(2026, 0, 8, 12), now), '2 days ago');
});
