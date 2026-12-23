export const DEFAULT_SETTINGS = {
  appearance: {
    background: 'seasonal', // seasonal | photos | gradient | custom
    customUrl: '',
    gradientFrom: '', // the 'gradient' background's two colors, as #rrggbb; empty = the season's
    gradientTo: '',
    panelOpacity: 0.25,
    blur: 14,
    dim: 0.2,
    bgZoom: true,
    clock24: false,
    fontScale: 1,
    boldHeadings: true,
  },
  layout: {
    preset: 'widgets-left', // widgets-left | widgets-right | calendar-only | photo-frame
    split: 0.3,
    clockWeather: 'side', // side | stacked: clock and weather share a row when next to each other in the list
    upnextList: 'stacked', // side | stacked: the same for Up next and the to-do list
    widgets: [
      { id: 'clock', on: true },
      { id: 'weather', on: true },
      { id: 'photos', on: true },
      { id: 'history', on: true },
      { id: 'upnext', on: true },
      { id: 'list', on: true },
      { id: 'timer', on: true },
      { id: 'scores', on: true },
    ],
  },
  calendar: {
    view: 'week', // week | month | agenda
    weekStartsOn: -1, // -1 = rolling week starting today, 0 = Sunday, 1 = Monday
    calendars: {}, // "<account>::<calendarId>": { enabled, color }
  },
  photos: { folder: '', interval: 20 },
  weather: { name: 'Columbus, OH', lat: 39.9612, lon: -82.9988, units: 'fahrenheit' },
  display: {
    nightStart: '22:00',
    nightEnd: '06:30',
    nightDim: 0.75,
    screensaverMinutes: 0, // 0 = off; otherwise switch to photo frame after N idle minutes
    keyboard: true,
  },
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const PRESETS = ['widgets-left', 'widgets-right', 'calendar-only', 'photo-frame'];

// A widget added in a later version shows up, at the end, on screens that saved their widget order before it existed.
// It also drops broken entries and fixes an unknown layout, which would stop the screen loading.
export function addNewWidgets(s) {
  if (!Array.isArray(s.layout.widgets)) s.layout.widgets = [];
  s.layout.widgets = s.layout.widgets.filter((w, i, all) => isObj(w) && typeof w.id === 'string' && typeof w.on === 'boolean' && all.findIndex((x) => x?.id === w.id) === i);
  if (!PRESETS.includes(s.layout.preset)) s.layout.preset = DEFAULT_SETTINGS.layout.preset;
  const have = new Set(s.layout.widgets.map((w) => w.id));
  s.layout.widgets.push(...DEFAULT_SETTINGS.layout.widgets.filter((w) => !have.has(w.id)).map((w) => ({ ...w })));
  return s;
}

// Stored values win, but keys added to the defaults later still show up.
export function mergeSettings(defaults, stored) {
  if (!isObj(defaults) || !isObj(stored)) return stored === undefined ? structuredClone(defaults) : stored;
  const out = { ...structuredClone(defaults) };
  for (const [k, v] of Object.entries(stored)) {
    // the page puts these values into HTML; null and arrays are typeof 'object' too
    if (k in defaults && (typeof v !== typeof defaults[k] || v === null || Array.isArray(v) !== Array.isArray(defaults[k]))) continue;
    out[k] = isObj(defaults[k]) && isObj(v) ? mergeSettings(defaults[k], v) : v;
  }
  return out;
}
