import { test } from 'node:test';
import assert from 'node:assert/strict';
import { easter, thanksgiving, themeFor } from '../server/season.js';

test('easter dates', () => {
  assert.deepEqual(easter(2024), [3, 31]);
  assert.deepEqual(easter(2025), [4, 20]);
  assert.deepEqual(easter(2026), [4, 5]);
  assert.deepEqual(easter(2027), [3, 28]);
});

test('thanksgiving is the 4th Thursday of November', () => {
  assert.equal(thanksgiving(2025), 27);
  assert.equal(thanksgiving(2026), 26);
  assert.equal(thanksgiving(2027), 25);
});

test('themes by date', () => {
  const k = (y, m, d, o) => themeFor(new Date(y, m - 1, d), o).key;
  assert.equal(k(2026, 12, 19), 'christmas');
  assert.equal(k(2026, 12, 31), 'newyear');
  assert.equal(k(2027, 1, 15), 'winter');
  assert.equal(k(2026, 2, 14), 'valentine');
  assert.equal(k(2026, 4, 1), 'easter');
  assert.equal(k(2026, 4, 20), 'spring');
  assert.equal(k(2026, 7, 4), 'independence');
  assert.equal(k(2026, 8, 10), 'summer');
  assert.equal(k(2026, 10, 31), 'halloween');
  assert.equal(k(2026, 11, 24), 'thanksgiving');
  assert.equal(k(2026, 11, 5), 'autumn');
});

test('every theme has search queries and a 3-stop gradient', () => {
  for (let m = 0; m < 12; m++) {
    const t = themeFor(new Date(2026, m, 15));
    assert.ok(t.queries.length > 0 && t.gradient.length === 3, t.key);
  }
});
