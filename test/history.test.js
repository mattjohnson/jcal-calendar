import { test } from 'node:test';
import assert from 'node:assert/strict';
import HISTORY from '../public/js/history-data.js';
import { historyFor, historyHTML } from '../public/js/history.js';
import { qrMatrix } from '../public/js/qr.js';

// Grandchildren see this screen: a regenerated list must not bring these back.
const HEAVY = /\b(rap(e|ed|ist)|sexual\w*|terroris\w*|massacr\w*|murder\w*|suicid\w*|genocid\w*|lynch\w*|tortur\w*|behead\w*|hostage\w*|mass shooting)\b/i;

test('history entries are well formed and kid-friendly', () => {
  for (const [key, entries] of Object.entries(HISTORY)) {
    assert.match(key, /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
    for (const e of entries) {
      assert.ok(Number.isInteger(e.year) && e.text && e.title, key);
      assert.ok(!e.img || /^https:\/\/(upload|thumb)\.wikimedia\.org\/[^?]+$/.test(e.img), `${key}: ${e.img}`);
      assert.ok(!HEAVY.test(`${e.text} ${e.extract}`), `${key} ${e.year}: ${e.text}`);
      assert.ok(e.url?.startsWith('https://en.wikipedia.org/wiki/') && qrMatrix(e.url), `${key}: ${e.url}`);
    }
  }
});

test('history covers at least two days in nearly every week', () => {
  const thin = [];
  for (let d = new Date(2028, 0, 2); d.getFullYear() === 2028; d.setDate(d.getDate() + 7)) {
    const days = Array.from({ length: 7 }, (_, i) => new Date(2028, d.getMonth(), d.getDate() + i));
    if (days.filter((x) => historyFor(x).today).length < 2) thin.push(d.toDateString());
  }
  assert.ok(thin.length <= 2, `thin weeks: ${thin.join(', ')}`);
});

test('the widget shows today\'s pick, or else the latest one before it; the card escapes nothing it shouldn\'t', () => {
  assert.deepEqual(historyFor(new Date(2026, 11, 16, 9)), { key: '12-16', today: true, entry: HISTORY['12-16'][0] });
  assert.ok(!HISTORY['12-22']);
  assert.equal(historyFor(new Date(2026, 11, 22)).key, '12-21');
  assert.equal(historyFor(new Date(2026, 11, 22)).today, false);
  const html = historyHTML('12-16', new Date(2026, 11, 16));
  assert.ok(html.includes('1944') && html.includes('82 years ago') && html.includes('December 16'));
  assert.ok(historyHTML('04-21').includes('753 BC'));
});
