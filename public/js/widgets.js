// Sidebar widgets: clock, weather, photos, this day in history, up next, scores. The kitchen timer fills its own (timer.js).
import { $, esc, safeColor, ICONS, setHTML } from './util.js';
import { formatTime, parseEventDate, relative, sameDay, addDays, startOfDay } from './dates.js';
import { historyFor, dayLabel, yearLabel } from './history.js';

const W = {
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  partly: '<svg viewBox="0 0 24 24"><path d="M8 3.5v1.5M3.5 8H5M4.8 4.8l1 1M12.2 4.8l-1 1"/><path d="M5.5 10.5a3.5 3.5 0 0 1 6.5-1.8"/><path d="M8 20h9.5a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.4 1.5A3.3 3.3 0 0 0 8 20z"/></svg>',
  cloud: '<svg viewBox="0 0 24 24"><path d="M7 19h10.5a4.5 4.5 0 0 0 .3-9A6.5 6.5 0 0 0 5.4 11.5 3.8 3.8 0 0 0 7 19z"/></svg>',
  fog: '<svg viewBox="0 0 24 24"><path d="M6 14a4 4 0 0 1 1-7.9A6 6 0 0 1 18 8a3.5 3.5 0 0 1 1 6M4 18h16M7 21h10"/></svg>',
  rain: '<svg viewBox="0 0 24 24"><path d="M7 15h10.5a4 4 0 0 0 .3-8A6 6 0 0 0 6.2 8.5 3.3 3.3 0 0 0 7 15zM8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>',
  snow: '<svg viewBox="0 0 24 24"><path d="M7 14h10.5a4 4 0 0 0 .3-8A6 6 0 0 0 6.2 7.5 3.3 3.3 0 0 0 7 14z"/><circle cx="8" cy="18" r=".6"/><circle cx="12" cy="20" r=".6"/><circle cx="16" cy="18" r=".6"/><circle cx="10" cy="22" r=".6"/><circle cx="14" cy="22" r=".6"/></svg>',
  storm: '<svg viewBox="0 0 24 24"><path d="M7 15h10.5a4 4 0 0 0 .3-8A6 6 0 0 0 6.2 8.5 3.3 3.3 0 0 0 7 15zM13 14l-3 4h4l-3 4"/></svg>',
};

// WMO weather codes (Open-Meteo) -> [icon, description]
export function wmo(code, isDay = true) {
  if (code === 0) return [isDay ? 'sun' : 'moon', 'Clear'];
  if (code <= 2) return [isDay ? 'partly' : 'moon', code === 1 ? 'Mostly clear' : 'Partly cloudy'];
  if (code === 3) return ['cloud', 'Cloudy'];
  if (code <= 48) return ['fog', 'Foggy'];
  if (code <= 57) return ['rain', 'Drizzle'];
  if (code <= 67) return ['rain', 'Rain'];
  if (code <= 77) return ['snow', 'Snow'];
  if (code <= 82) return ['rain', 'Showers'];
  if (code <= 86) return ['snow', 'Snow showers'];
  return ['storm', 'Thunderstorms'];
}

export async function fetchWeather({ lat, lon, units }) {
  const p = new URLSearchParams({
    latitude: lat, longitude: lon, timezone: 'auto', forecast_days: '7',
    current: 'temperature_2m,weather_code,is_day,apparent_temperature,relative_humidity_2m,wind_speed_10m',
    hourly: 'temperature_2m,weather_code,precipitation_probability,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
    temperature_unit: units === 'celsius' ? 'celsius' : 'fahrenheit',
    wind_speed_unit: units === 'celsius' ? 'kmh' : 'mph',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${p}`);
  if (!res.ok) throw new Error('Weather unavailable');
  return res.json();
}

export async function searchPlaces(name) {
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&name=${encodeURIComponent(name)}`);
  return (await res.json()).results || [];
}

const greeting = (h) => (h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');

export function clockParts(now, clock24) {
  if (clock24) return { time: formatTime(now, true), ampm: '' };
  return { time: `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}`, ampm: now.getHours() < 12 ? 'AM' : 'PM' };
}

const renderers = {
  clock: () => `<div class="glass widget w-clock"><div class="time"></div><div class="date"></div><div class="greet"></div></div>`,
  weather: () => `<div class="glass widget w-weather"><div class="wbody muted">Set your location in Settings → Weather.</div></div>`,
  photos: () => `<div class="glass widget w-photos"><div class="ph"></div><div class="ph"></div><div class="empty">Add a Google Drive photo folder in Settings → Photos.</div></div>`,
  history: () => '<button class="glass widget w-history" hidden></button>',
  upnext: () => `<div class="glass widget w-upnext"><h3>Up next</h3><div class="ulist"></div></div>`,
  // Items check off right in the widget; only the heading opens the whole list (to add, delete or clear).
  list: () => `<div class="glass widget w-list"><button class="list-open" data-list-open><span>To-do &amp; groceries</span>${ICONS.right}</button><div class="items"></div></div>`,
  timer: () => '<div class="glass widget w-timer"></div>',
  scores: () => '<button class="glass widget w-scores" data-scores-open><span class="muted">Checking the scores…</span></button>',
};

// One row of the to-do list, in the widget and in its sheet.
export const listItem = (it, i) => `<button class="list-item${it.done ? ' done' : ''}" data-li="${i}"><span class="box">${it.done ? '✓' : ''}</span>${esc(it.text)}</button>`;

export function updateList(root, items) {
  const el = $('.w-list .items', root);
  if (!el) return;
  el.innerHTML = items.map(listItem).join('') || '<button class="muted" data-list-open>Nothing on the list. Tap to add groceries or to-dos.</button>';
}

// pairs: e.g. [['clock', 'weather']], from Settings → Layout. Next to each other in the list, a pair shares a row (styles.css, .pair).
export function renderSidebar(el, widgets, pairs) {
  const on = widgets.filter((w) => w.on && renderers[w.id]).map((w) => w.id);
  let html = '';
  for (let i = 0; i < on.length; i++) {
    html += pairs.some((p) => p.includes(on[i]) && p.includes(on[i + 1])) ? `<div class="pair">${renderers[on[i]]()}${renderers[on[++i]]()}</div>` : renderers[on[i]]();
  }
  el.innerHTML = html;
}

export function updateClock(root, now, clock24) {
  const { time, ampm } = clockParts(now, clock24);
  for (const w of root.querySelectorAll('.w-clock')) {
    const el = w.querySelector('.time');
    // Called every second, changes once a minute (the date and greeting with it): a write redraws the frosted panel.
    if (el.textContent === time + ampm) continue;
    el.innerHTML = `${time}<small>${ampm}</small>`;
    w.querySelector('.date').textContent = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    w.querySelector('.greet').textContent = greeting(now.getHours());
  }
}

export function updateWeather(root, data, place) {
  const el = $('.w-weather .wbody', root);
  if (!el || !data) return;
  const c = data.current, d = data.daily;
  const [icon, desc] = wmo(c.weather_code, !!c.is_day);
  const days = d.time.slice(0, 5).map((t, i) => {
    const [ic] = wmo(d.weather_code[i]);
    const label = i === 0 ? 'Today' : parseEventDate(t).toLocaleDateString(undefined, { weekday: 'short' });
    return `<div><span class="muted">${label}</span>${W[ic]}<span>${Math.round(d.temperature_2m_max[i])}°</span><span class="lo">${Math.round(d.temperature_2m_min[i])}°</span></div>`;
  }).join('');
  el.classList.remove('muted');
  el.innerHTML = `<div class="now">${W[icon]}<div><div class="temp">${Math.round(c.temperature_2m)}°</div>
    <div class="desc">${desc} · Feels ${Math.round(c.apparent_temperature)}°${place ? ` · ${esc(place)}` : ''}</div></div></div><div class="days">${days}</div>`;
}

// The bigger view a tap on the weather widget opens.
export function weatherDetail(data, place, clock24) {
  const c = data.current, h = data.hourly, d = data.daily;
  const [icon, desc] = wmo(c.weather_code, !!c.is_day);
  const t = (iso) => formatTime(new Date(iso), clock24);
  const from = h.time.findIndex((x) => x >= c.time.slice(0, 13)); // current.time is mid-hour, e.g. 11:15
  const hours = h.time.slice(from, from + 12).map((x, i) => {
    const j = from + i, p = h.precipitation_probability[j];
    return `<div><span class="muted">${i ? t(x) : 'Now'}</span>${W[wmo(h.weather_code[j], !!h.is_day[j])[0]]}<span>${Math.round(h.temperature_2m[j])}°</span><span class="rain">${p >= 10 ? `${p}%` : ''}</span></div>`;
  }).join('');
  const days = d.time.map((x, i) => {
    const [ic, ds] = wmo(d.weather_code[i]);
    return `<div class="wd"><span>${i ? parseEventDate(x).toLocaleDateString(undefined, { weekday: 'long' }) : 'Today'}</span>${W[ic]}<span class="muted">${ds}</span>
      <span class="rain">${d.precipitation_probability_max[i] >= 10 ? `${d.precipitation_probability_max[i]}%` : ''}</span><span>${Math.round(d.temperature_2m_max[i])}° <span class="lo">${Math.round(d.temperature_2m_min[i])}°</span></span></div>`;
  }).join('');
  return `<div class="wx-detail"><div class="now">${W[icon]}<div><div class="temp">${Math.round(c.temperature_2m)}°</div><div>${desc}${place ? ` · ${esc(place)}` : ''}</div></div></div>
    <p class="muted">Feels ${Math.round(c.apparent_temperature)}° · Wind ${Math.round(c.wind_speed_10m)} ${esc(data.current_units.wind_speed_10m.replace('mp/h', 'mph'))} · Humidity ${Math.round(c.relative_humidity_2m)}% · Sunrise ${t(d.sunrise[0])} · Sunset ${t(d.sunset[0])}</p>
    <div class="hours">${hours}</div><div class="wdays">${days}</div></div>`;
}

export function updateUpNext(root, events, now, clock24) {
  const el = $('.w-upnext .ulist', root);
  if (!el) return;
  const horizon = addDays(startOfDay(now), 2);
  const next = events
    .filter((e) => !e.allDay && parseEventDate(e.end) > now && parseEventDate(e.start) < horizon)
    .slice(0, 8);
  setHTML(el, next.length
    ? next.map((e) => {
      const s = parseEventDate(e.start);
      const when = s <= now ? 'Happening now' : sameDay(s, now) ? `${formatTime(s, clock24)} · ${relative(now, s)}` : `Tomorrow ${formatTime(s, clock24)}`;
      return `<button class="upnext-item" data-ev="${esc(e.id)}" data-cal="${esc(e.calendarKey)}" style="--c:${safeColor(e.color)}"><span class="bar"></span><span><div class="t">${esc(e.title)}</div><div class="s">${when}</div></span></button>`;
    }).join('')
    : '<div class="muted">Nothing else today. Enjoy!</div>');
}

/* ---------- scores ---------- */
const daysTo = (g, now) => Math.round((startOfDay(new Date(g.at)) - startOfDay(now)) / 86400000);
const gameDay = (g, now, clock24) => {
  const d = new Date(g.at), days = daysTo(g, now);
  const day = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days === -1 ? 'Yesterday' : days > 0 && days < 7 ? d.toLocaleDateString(undefined, { weekday: 'short' }) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return g.state === 'pre' && g.timeSet ? `${day} ${formatTime(d, clock24)}` : day;
};
const versus = (g) => `${g.home ? 'vs' : 'at'} ${esc(g.opponent)}`;
const tally = (g) => `<b class="r${g.result}">${g.result} ${esc(g.us)}–${esc(g.them)}</b>`;
const liveNow = (g) => `<b class="live">${esc(g.us)}–${esc(g.them)}</b>`;

// A result counts for 7 days; after that the team is off the widget until it plays again (off season, or a bye week).
const recent = (g, now) => !!g && daysTo(g, now) >= -7;
const nextGame = (g, now, clock24) => `${gameDay(g, now, clock24)} ${versus(g)}${g.tv ? ` · ${esc(g.tv)}` : ''}`;

// One team on the widget: the game on now or the last result, and what's next where it fits (styles.css). Nothing without a recent game.
export function teamScore({ name, emoji, color, record, live, last, next }, now, clock24) {
  if (!live && !recent(last, now)) return '';
  const score = live ? `${liveNow(live)} ${versus(live)} · ${esc(live.detail)}` : `${tally(last)} ${versus(last)} · ${gameDay(last, now, clock24)}`;
  return `<span class="team" style="--c:${safeColor(color)}"><strong>${emoji} ${esc(name)} <small>${esc(record)}</small></strong><span>${score}</span>${next ? `<span class="next">Next: ${nextGame(next, now, clock24)}</span>` : ''}</span>`;
}
export function updateScores(root, teams, now, clock24) {
  const el = $('.w-scores', root);
  if (el && teams) setHTML(el, teams.map((t) => teamScore(t, now, clock24)).join('') || `<span class="muted">${teams.length ? 'No games this past week.' : 'Can’t reach the scores right now.'}</span>`);
}
// The bigger view a tap opens.
export const scoresDetail = (teams, now, clock24) => teams.map((t) => `<div class="team-card" style="--c:${safeColor(t.color)}">
  <h3>${t.emoji} ${esc(t.name)} <span>${esc([t.record, t.standing].filter(Boolean).join(' · '))}</span></h3>
  ${t.live ? `<p><i>Now</i><span>${liveNow(t.live)} ${versus(t.live)} · ${esc(t.live.detail)}${t.live.tv ? ` · ${esc(t.live.tv)}` : ''}</span></p>` : ''}
  ${recent(t.last, now) ? `<p><i>Last</i><span>${tally(t.last)} ${versus(t.last)} · ${gameDay(t.last, now, clock24)}</span></p>` : ''}
  <p><i>Next</i><span>${t.next ? nextGame(t.next, now, clock24) : 'Nothing scheduled'}</span></p></div>`).join('');

// Today's history pick (or the latest one before it); on each clock tick it changes only when the day does.
export function updateHistory(root, now) {
  const w = $('.w-history', root);
  const pick = w && historyFor(now);
  if (!w || w.dataset.history === pick?.key) return;
  w.hidden = !pick;
  if (!pick) return;
  const { key, today, entry: e } = pick;
  w.dataset.history = key; // a tap opens the full card (app.js)
  w.innerHTML = `<h3>${today ? 'On this day' : `${esc(dayLabel(key))} in history`}</h3>
    <div class="hrow">${e.img ? `<img src="${esc(e.img)}" alt="">` : ''}<div><div class="yr">${yearLabel(e.year)}</div><div class="t">${esc(e.text)}</div></div></div>`;
}

// The photo to show from position idx on: a collage only when it fills the screen.
export const photoAt = (photos, idx, full) => [...photos.slice(idx), ...photos.slice(0, idx)].find((p) => full || !p.collage);

// Crossfading slideshow between two layers.
export function showPhoto(root, url, caption = '') {
  const w = $('.w-photos', root);
  if (!w) return;
  $('.empty', w).hidden = !!url;
  if (!url) return;
  const [a, b] = w.querySelectorAll('.ph');
  const [on, off] = a.classList.contains('on') ? [a, b] : [b, a];
  const img = new Image();
  img.onload = () => {
    off.style.backgroundImage = `url(${JSON.stringify(url)})`;
    off.dataset.caption = caption; // shown by CSS, fading with its photo
    off.classList.add('on');
    on.classList.remove('on');
  };
  img.src = url;
}
