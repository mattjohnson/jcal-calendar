import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScores, summary, TEAMS } from '../server/scores.js';
import { teamScore, updateScores } from '../public/js/widgets.js';
import { timeLeft } from '../public/js/timer.js';

const NOW = Date.parse('2026-12-22T17:00:00Z'), browns = TEAMS.find((t) => t.name === 'Browns');
const game = (id, at, state, us, them, extra = {}) => ({ id, date: at, timeValid: true, competitions: [{
  competitors: [{ homeAway: 'home', team: { id: '5' }, score: { displayValue: us }, winner: +us > +them }, { homeAway: 'away', team: { id: '9', shortDisplayName: '<Bears>' }, score: { displayValue: them }, winner: +them > +us }],
  status: { type: { state, completed: state === 'post', shortDetail: 'Q3 5:21', ...extra } } }] });
const past = game('1', '2026-12-20T18:00Z', 'post', '21', '13'), soon = game('2', '2026-12-27T18:00Z', 'pre', '0', '0');

test('scores: last result, next game, and the fresher copy of a game wins', () => {
  const s = summary(browns, {}, [soon, past], NOW);
  assert.deepEqual([s.last.us, s.last.them, s.last.result, s.next.at, s.live], ['21', '13', 'W', '2026-12-27T18:00Z', null]);
  const live = summary(browns, { nextEvent: [game('2', '2026-12-27T18:00Z', 'in', '7', '3')] }, [soon, past], NOW);
  assert.deepEqual([live.live.us, live.next], ['7', null]);
  const postponed = game('3', '2026-12-21T18:00Z', 'post', '0', '0', { completed: false });
  assert.equal(summary(browns, {}, [past, postponed], NOW).last.us, '21');
  assert.deepEqual([summary(browns, {}, [{ id: 'x' }], NOW).last, summary(browns, {}, [], NOW).next], [null, null]);
});

test('scores widget: the live game or a result from the last 7 days, dated, then the next game', () => {
  const DAY = 86400000, show = (events, now = NOW) => teamScore(summary(browns, {}, events, now), new Date(now), false);
  assert.match(show([past, soon]), /W 21–13.*vs &lt;Bears&gt; · Dec 20.*Next: Sun .*vs &lt;Bears&gt;/);
  assert.match(show([past]), /W 21–13/);
  assert.doesNotMatch(show([past]), /Next/);
  assert.match(show([past, soon], NOW + 5 * DAY - 3600000), /21–13/); // 7 days on
  assert.equal(show([past, soon], NOW + 6 * DAY), ''); // 8 days on
  assert.equal(show([soon]), '');
  assert.match(show([game('2', '2026-12-22T16:00Z', 'in', '7', '3')]), /7–3.*Q3 5:21/);
});

test('scores widget: says so when nobody played lately, and differently when ESPN is unreachable', () => {
  const el = {}, root = { querySelector: () => el };
  updateScores(root, [summary(browns, {}, [soon], NOW)], new Date(NOW), false);
  assert.match(el.innerHTML, /No games this past week/);
  updateScores(root, [], new Date(NOW), false);
  assert.match(el.innerHTML, /Can’t reach/);
});

test('scores: ESPN is asked again only when due, and its last good answer outlives an outage', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  let asked = 0, down = false;
  const scores = createScores(async (url) => {
    asked++;
    if (down) throw new Error('offline');
    return Response.json(url.includes('/schedule') ? { events: [past, soon] } : { team: { record: { items: [{ summary: '8-6' }] } } });
  });
  assert.equal((await scores()).find((s) => s.name === 'Browns').record, '8-6');
  assert.equal((await scores()).length, TEAMS.length);
  const first = asked;
  assert.equal(first, TEAMS.length * 2); // both Buckeyes teams are asked for, not one twice
  await scores();
  assert.equal(asked, first);
  t.mock.timers.tick(31 * 60_000);
  down = true;
  assert.equal((await scores()).find((s) => s.name === 'Browns').last.us, '21');
  assert.ok(asked > first);
});

test('timer: counts down to 0:00, with hours only when needed', () => {
  assert.deepEqual([600_000, 59_001, 3_661_000, 0, -5000].map(timeLeft), ['10:00', '1:00', '1:01:01', '0:00', '0:00']);
});
