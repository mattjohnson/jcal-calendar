import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weatherDetail, updateClock, photoAt } from '../public/js/widgets.js';
import { setHTML, hexToHsv, hsvToHex } from '../public/js/util.js';

const hours = Array.from({ length: 48 }, (_, i) => `2026-12-20T${String(i % 24).padStart(2, '0')}:00`.replace('20T', i < 24 ? '20T' : '21T'));
const data = {
  current: { time: '2026-12-20T11:15', temperature_2m: 39, weather_code: 3, is_day: 1, apparent_temperature: 31, relative_humidity_2m: 79, wind_speed_10m: 9.3 },
  current_units: { wind_speed_10m: 'mp/h' },
  hourly: { time: hours, temperature_2m: hours.map((_, i) => i), weather_code: hours.map(() => 3), precipitation_probability: hours.map(() => 0), is_day: hours.map(() => 1) },
  daily: { time: ['2026-12-20'], weather_code: [3], temperature_2m_max: [45], temperature_2m_min: [32], precipitation_probability_max: [40], sunrise: ['2026-12-20T07:49'], sunset: ['2026-12-20T17:09'] },
};

test('weather detail: 12 hours starting at the current hour, place escaped', () => {
  const html = weatherDetail(data, '<b>Home</b>', false);
  const temps = [...html.matchAll(/<span>(\d+)°<\/span><span class="rain">/g)].map((m) => +m[1]);
  assert.deepEqual(temps, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]);
  assert.match(html, /Now/);
  assert.match(html, /9 mph/);
  assert.match(html, /&lt;b&gt;Home/);
  assert.doesNotMatch(html, /<b>Home/);
});

// A stand-in element: counts writes; its text is the HTML minus tags, as a browser's would be.
const fakeEl = () => ({ writes: 0, textContent: '', set innerHTML(h) { this.writes++; this.textContent = h.replace(/<[^>]*>/g, ''); } });

test('clock: the 1 s tick writes only when the minute changes', () => {
  const parts = { '.time': fakeEl(), '.date': fakeEl(), '.greet': fakeEl() };
  const root = { querySelectorAll: () => [{ querySelector: (s) => parts[s] }] };
  for (let s = 0; s < 120; s++) updateClock(root, new Date(2026, 11, 21, 9, 59, 30 + s), false);
  assert.equal(parts['.time'].writes, 3); // 9:59, 10:00, 10:01
  assert.equal(parts['.time'].textContent, '10:01AM');
  updateClock(root, new Date(2026, 11, 21, 10, 1, 40), true); // switching to 24-hour shows at once
  assert.equal(parts['.time'].textContent, '10:01');
});

test('setHTML skips a write of the same HTML', () => {
  const el = fakeEl();
  setHTML(el, '<b>a</b>');
  setHTML(el, '<b>a</b>');
  assert.equal(el.writes, 1);
  setHTML(el, '<b>b</b>');
  assert.equal(el.writes, 2);
});

test('color wheel: every color comes back as it went in', () => {
  for (const c of ['#ff0000', '#00ff00', '#0000ff', '#ffffff', '#000000', '#0e1a2b', '#7a1f3d', '#ffd27a']) assert.equal(hsvToHex(...hexToHsv(c)), c);
});

test('a collage shows full screen, never in the small photo widget', () => {
  const photos = [{ id: 'a' }, { id: 'c', collage: true }, { id: 'b' }];
  assert.equal(photoAt(photos, 1, true).id, 'c');
  assert.equal(photoAt(photos, 1, false).id, 'b');
  assert.equal(photoAt([photos[0], photos[1]], 1, false).id, 'a', 'wraps around');
  assert.equal(photoAt([photos[1]], 0, false), undefined);
  assert.equal(photoAt([], 0, true), undefined);
});
