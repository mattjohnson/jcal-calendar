import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findEmoji, frequent, isEmoji } from '../public/js/emoji.js';

test('search finds emoji by the start of words in their names and keywords, name matches first', () => {
  assert.equal(findEmoji('birthday cake')[0], '🎂');
  assert.equal(findEmoji('bir ca')[0], '🎂');
  assert.ok(findEmoji('birthday').includes('🎁'), 'a keyword match');
  assert.ok(findEmoji('ITALY').includes('🇮🇹'));
  assert.ok(!findEmoji('ake').includes('🎂'), 'only word starts');
  assert.deepEqual(findEmoji('zzzz'), []);
  assert.equal(findEmoji('a', 5).length, 5);
});

test('frequently used: the most-used stickers first, then the starters, 24 in all', () => {
  const f = frequent({ '2026-01-01': '🦕', '2026-01-02': '🦕', '2026-01-03': '🎂', '2026-01-04': '<b>' });
  assert.deepEqual(f.slice(0, 3), ['🦕', '🎂', '🎁']);
  assert.equal(f.length, 24);
  assert.equal(new Set(f).size, 24);
  assert.ok(f.every(isEmoji));
});
