import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, mergeSettings, addNewWidgets } from '../server/settings.js';

test('stored values win and new default keys are filled in', () => {
  const merged = mergeSettings(DEFAULT_SETTINGS, { appearance: { blur: 4 }, calendar: { calendars: { 'a::b': { enabled: false } } } });
  assert.equal(merged.appearance.blur, 4);
  assert.equal(merged.appearance.panelOpacity, DEFAULT_SETTINGS.appearance.panelOpacity);
  assert.deepEqual(merged.calendar.calendars, { 'a::b': { enabled: false } });
  assert.equal(merged.display.keyboard, true);
});

test('stored values of the wrong type are dropped, so no HTML where a number belongs', () => {
  const merged = mergeSettings(DEFAULT_SETTINGS, { appearance: { blur: '<img src=x onerror=alert(1)>', panelOpacity: 0.5 }, layout: { widgets: 'x' } });
  assert.equal(merged.appearance.blur, DEFAULT_SETTINGS.appearance.blur);
  assert.equal(merged.appearance.panelOpacity, 0.5);
  assert.deepEqual(merged.layout.widgets, DEFAULT_SETTINGS.layout.widgets);
});

test('arrays are replaced, not merged', () => {
  const merged = mergeSettings(DEFAULT_SETTINGS, { layout: { widgets: [{ id: 'clock', on: true }] } });
  assert.equal(merged.layout.widgets.length, 1);
});

test('merging never mutates the defaults', () => {
  const before = JSON.stringify(DEFAULT_SETTINGS);
  mergeSettings(DEFAULT_SETTINGS, { appearance: { blur: 99 } }).layout.widgets.push({ id: 'x' });
  assert.equal(JSON.stringify(DEFAULT_SETTINGS), before);
});

test('a widget added later shows up at the end of a saved widget order', () => {
  const s = addNewWidgets(mergeSettings(DEFAULT_SETTINGS, { layout: { widgets: [{ id: 'upnext', on: false }, { id: 'clock', on: true }] } }));
  assert.deepEqual(s.layout.widgets.map((w) => w.id), ['upnext', 'clock', 'weather', 'photos', 'history', 'list', 'timer', 'scores']);
  assert.equal(s.layout.widgets[0].on, false);
});

test('null and arrays don’t pass as objects, and broken widgets or an unknown layout are repaired', () => {
  const merged = mergeSettings(DEFAULT_SETTINGS, { appearance: null, display: [], calendar: { calendars: null } });
  assert.deepEqual(merged.appearance, DEFAULT_SETTINGS.appearance);
  assert.deepEqual(merged.display, DEFAULT_SETTINGS.display);
  assert.deepEqual(merged.calendar.calendars, {});
  const s = addNewWidgets(mergeSettings(DEFAULT_SETTINGS, { layout: { preset: '', widgets: [null, { id: 'clock', on: '"><img>' }, { id: 'list', on: false }, { id: 'list', on: true }] } }));
  assert.equal(s.layout.preset, 'widgets-left');
  assert.deepEqual(s.layout.widgets.map((w) => w.id), ['list', 'clock', 'weather', 'photos', 'history', 'upnext', 'timer', 'scores']);
  assert.equal(s.layout.widgets[0].on, false);
  assert.equal(s.layout.widgets[1].on, true);
});
