// "This day in history": hand-picked events (scripts/history-picks.txt) and the card a tap on the widget opens.
import HISTORY from './history-data.js';
import { dayKey, addDays } from './dates.js';
import { esc } from './util.js';

export const dayLabel = (key) => new Date(2000, key.slice(0, 2) - 1, +key.slice(3)).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
export const yearLabel = (y) => (y < 0 ? `${-y} BC` : `${y}`);

// Today's pick, or the latest one before it: about half the days have one, and every week has some.
export function historyFor(now) {
  for (let i = 0; i < 14; i++) {
    const key = dayKey(addDays(now, -i)).slice(5);
    if (HISTORY[key]) return { key, today: i === 0, entry: HISTORY[key][0] };
  }
  return null;
}

export function historyHTML(key, now = new Date()) {
  return `<h2 class="hist-title">On this day: ${esc(dayLabel(key))}</h2>${(HISTORY[key] || []).map((e) => `<article class="hist">
    ${e.img ? `<img src="${esc(e.img)}" alt="">` : ''}
    <div><div class="year">${yearLabel(e.year)} <span class="muted">· ${now.getFullYear() - e.year} years ago</span></div>
    <p class="text">${esc(e.text)}</p><p class="more">${esc(e.extract)}</p>
    ${e.url ? `<button class="pill-btn" data-qr="${esc(e.url)}">Read more on your phone</button>` : ''}
    <div class="credit muted">Text: Wikipedia, “${esc(e.title)}” (CC BY-SA 4.0)${e.credit ? `<br>Photo: ${esc(e.credit)}` : ''}</div></div></article>`).join('')}`;
}
