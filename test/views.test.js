import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderWeek, renderMonth, renderAgenda } from '../public/js/views.js';
import { demoEvents } from '../public/js/demo.js';

const evil = {
  id: 'x"><img src=x onerror=alert(1)>', calendarKey: 'k', calendarName: 'c', color: 'red;background:url(x)',
  title: '<script>alert(1)</script>', location: '<b>loc</b>', start: '2026-12-19', end: '2026-12-20', allDay: true,
};
const opts = { weekStartsOn: 0, now: new Date(2026, 11, 19, 12) };

test('event text and attributes from shared calendars are escaped', () => {
  for (const render of [renderWeek, renderMonth, renderAgenda]) {
    const html = render([evil, { ...evil, allDay: false, start: '2026-12-19T10:00:00Z', end: '2026-12-19T11:00:00Z' }], new Date(2026, 11, 19), opts);
    assert.ok(!html.includes('<script>'), render.name);
    assert.ok(!html.includes('<img'), render.name);
    assert.ok(!html.includes('<b>loc'), render.name);
    assert.ok(!html.includes('url(x)'), `${render.name}: unsafe color passed through`);
  }
});

test('a day has one sticker: the one picked, else its holiday’s; a removed one leaves even a holiday blank', () => {
  const stickers = { '2026-12-25': '🎁', '2026-12-24': '', '2026-12-03': '🎂', '2026-12-04': '<img src=x>' };
  const html = renderMonth([], new Date(2026, 11, 1), { ...opts, stickers });
  assert.ok(html.includes('aria-label="🎁">🎁</span>'));
  assert.ok(!html.includes('🎄'), 'Christmas replaced, Christmas Eve removed');
  assert.ok(html.includes('aria-label="New Year\'s Eve">🎉</span>'), 'no pick: the holiday’s');
  assert.ok(html.includes('aria-label="🎂">🎂</span>'));
  assert.ok(!html.includes('<img'), 'a junk pick counts as none');
});

test('week view renders 7 days with today marked and demo events placed', () => {
  const now = new Date(2026, 11, 19, 12);
  const html = renderWeek(demoEvents(now), now, { ...opts, now });
  assert.equal(html.match(/class="day[ "]/g).length, 7);
  assert.equal(html.match(/class="day today"/g).length, 1);
  assert.ok(html.includes('Farmers market'));
  assert.ok(html.includes('now-line'));
});

test('month view caps chips per day with a "+N more"', () => {
  const day = (i) => ({ id: `e${i}`, calendarKey: 'k', color: '#fff', title: `E${i}`, start: '2026-12-10', end: '2026-12-11', allDay: true });
  const html = renderMonth([0, 1, 2, 3, 4].map(day), new Date(2026, 11, 1), { ...opts, maxChips: 3 });
  assert.ok(html.includes('+2 more'));
});
