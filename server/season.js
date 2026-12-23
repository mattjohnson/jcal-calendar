// Picks a seasonal/holiday theme for a date. Pure, so it is easy to test.

import { easter, thanksgiving } from '../public/js/holidays.js'; // shared with the browser's holiday stickers

export { easter, thanksgiving };

export const THEMES = {
  christmas: { label: 'Christmas', queries: ['christmas market', 'snowy village', 'winter night lights', 'snowy forest', 'winter landscape'], gradient: ['#0f2a1f', '#173d2c', '#5a1a1a'] },
  newyear: { label: 'New Year', queries: ['fireworks', 'winter sunrise'], gradient: ['#0b1030', '#2a1f5c', '#a2783a'] },
  valentine: { label: "Valentine's Day", queries: ['roses', 'pink flowers'], gradient: ['#3b0d1f', '#7a1f3d', '#d46a8c'] },
  stpatrick: { label: "St. Patrick's Day", queries: ['ireland landscape', 'green hills'], gradient: ['#0d2b18', '#1f5c34', '#7fae5a'] },
  easter: { label: 'Easter', queries: ['spring blossom', 'tulips'], gradient: ['#2a2346', '#6b5ca5', '#f2c6d8'] },
  independence: { label: 'Independence Day', queries: ['fireworks', 'summer lake'], gradient: ['#0c1a3d', '#1f3a7a', '#a52a2a'] },
  halloween: { label: 'Halloween', queries: ['pumpkins', 'autumn fog forest'], gradient: ['#1a0f05', '#4a2508', '#c2570c'] },
  thanksgiving: { label: 'Thanksgiving', queries: ['autumn harvest', 'autumn leaves'], gradient: ['#2a1608', '#6b3a12', '#c98a3a'] },
  winter: { label: 'Winter', queries: ['snowy forest', 'winter landscape', 'frozen lake'], gradient: ['#0e1a2b', '#1f3550', '#6f8fb0'] },
  spring: { label: 'Spring', queries: ['spring meadow', 'cherry blossom', 'spring flowers'], gradient: ['#13261c', '#2f5a3e', '#9cc58a'] },
  summer: { label: 'Summer', queries: ['beach', 'summer mountains lake', 'sunflowers'], gradient: ['#06263a', '#0f5a7a', '#e0a95a'] },
  autumn: { label: 'Autumn', queries: ['autumn forest', 'fall foliage', 'autumn mountains'], gradient: ['#241008', '#6b2e12', '#d0843a'] },
};

// Northern-hemisphere seasons.
const SEASONS = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];

export function themeFor(date = new Date()) {
  const y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
  const md = m * 100 + d;
  const [em, ed] = easter(y);
  const easterDay = new Date(y, em - 1, ed);
  const daysToEaster = Math.round((easterDay - new Date(y, m - 1, d)) / 86400000);
  const tg = thanksgiving(y);

  let key;
  if (md >= 1201 && md <= 1226) key = 'christmas';
  else if (md >= 1230 || md <= 102) key = 'newyear';
  else if (md >= 207 && md <= 214) key = 'valentine';
  else if (md >= 314 && md <= 317) key = 'stpatrick';
  else if (daysToEaster >= 0 && daysToEaster <= 7) key = 'easter';
  else if (md >= 701 && md <= 704) key = 'independence';
  else if (md >= 1020 && md <= 1031) key = 'halloween';
  else if (m === 11 && d >= tg - 6 && d <= tg + 1) key = 'thanksgiving';
  else key = SEASONS[m - 1];
  return { key, ...THEMES[key] };
}
