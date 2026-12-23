import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qrMatrix, qrSvg } from '../public/js/qr.js';

// Rows (as hex) of a code that a real scanner (macOS CIDetector) read back as this URL.
const D_DAY = ['1fc8337f', '105b0d41', '174e575d', '175a0a5d', '1745e75d', '1054f841', '1fd5557f', '1a300', '1f7d5eaa', 'eb81ef1',
  '8cb39e0', 'd9e603a', 'bea282c', '198dd3f1', '544e9cc', '158db062', '1ed6a0c', '1d883fd5', '134734c4', '15ae7122', '12e609f7',
  '11cd1f', '1fd8ef5c', '1049b311', '175569f6', '17503e0f', '175f367e', '105a51ba', '1fd20eb4'];

test('QR matrix matches a scanner-verified code', () => {
  const m = qrMatrix('https://en.wikipedia.org/wiki/D-Day');
  assert.deepEqual(m.map((r) => BigInt(`0b${r.map(Number).join('')}`).toString(16)), D_DAY);
});

test('QR picks the smallest version that fits and refuses text over its limit', () => {
  assert.equal(qrMatrix('hi').length, 21);
  assert.equal(qrMatrix('x'.repeat(106)).length, 37);
  assert.throws(() => qrMatrix('x'.repeat(107)), /too long/);
  assert.ok(!qrSvg('a', '"><script>').includes('<script>'));
});
