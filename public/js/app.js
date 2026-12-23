import { $, $$, api, toast, debounce, esc, safeColor, setHTML } from './util.js';
import { addDays, startOfDay, startOfWeek, monthGrid, isNight, parseEventDate, formatTime } from './dates.js';
import { renderWeek, renderMonth, renderAgenda, eventCard } from './views.js';
import { renderSidebar, updateClock, updateWeather, updateUpNext, updateList, updateHistory, updateScores, showPhoto, photoAt, fetchWeather, clockParts } from './widgets.js';
import { showEvent, showAdd, showDay, showWeather, showList, showNews, showHistory, showTimers, showScores } from './dialogs.js';
import { openSettings } from './settings-ui.js';
import { setupKeyboard } from './keyboard.js';
import { draw as drawTimers, addTimer, startTimers, timersRunning } from './timer.js';
import { DEMO_CALENDARS, demoEvents } from './demo.js';

const MIN = 60000;
// The kiosk has no developer tools, so the screen's own errors go to the server's log.
const reported = new Set(); // each message once per page load, so an error in a timer can't flood the log
const report = (message) => reported.has(String(message)) || (reported.add(String(message)), api('/api/log', { method: 'POST', body: { message: String(message) } }).catch(() => {}));
addEventListener('error', (e) => report(`${e.message} (${e.filename}:${e.lineno})`));
addEventListener('unhandledrejection', (e) => report(e.reason?.stack || e.reason));

// With ?fps in the address: once a minute, log how smoothly the browser drew, worded like the Flutter app's log,
// to compare the two on the same screen. A gap over 33 ms between frames is a visible stutter at 60 Hz.
if (new URLSearchParams(location.search).has('fps')) {
  let frames = 0, slow = 0, slowest = 0, last = performance.now();
  const frame = (t) => {
    frames++;
    if (t - last > 33) slow++;
    slowest = Math.max(slowest, t - last);
    last = t;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  setInterval(() => {
    api('/api/log', { method: 'POST', body: { message: `Frames: ${frames} in the last minute, ${slow} slow (over 33 ms), slowest ${Math.round(slowest)} ms` } }).catch(() => {});
    frames = slow = slowest = 0;
  }, MIN);
}

const state = {
  settings: null, status: { configured: false, accounts: [] }, calendars: [], events: [], stale: false,
  view: 'week', anchor: new Date(), photos: null, photoIdx: 0, theme: null, bgImages: [], bgIdx: 0, weather: null, scores: null,
  wakeUntil: 0, peekUntil: 0, lastTouch: Date.now(), screensaver: false, syncedAt: null, stickers: {},
};
// Events of calendars that are switched on (filtered here too, so a chip tap shows instantly).
const visible = () => state.events
  .filter((e) => state.calendars.some((c) => c.enabled && c.key === e.calendarKey))
  .sort((a, b) => parseEventDate(a.start) - parseEventDate(b.start));
const demo = () => state.status.accounts.length === 0;
const S = () => state.settings;

/* ---------------- settings ---------------- */
const saveSettings = debounce(() => api('/api/settings', { method: 'PUT', body: S() }).catch((e) => toast(`Couldn’t save: ${e.message}`)), 600);

async function update(mutate, refresh = {}) {
  mutate(S());
  applySettings();
  if (Object.keys(refresh).length) {
    await api('/api/settings', { method: 'PUT', body: S() });
    if (refresh.calendars) await loadCalendars();
    if (refresh.calendars) await loadEvents();
    if (refresh.photos) await loadPhotos();
    if (refresh.weather) await loadWeather();
  } else saveSettings();
}

let lastWidgets = '';
function applySettings() {
  const a = S().appearance, root = document.documentElement.style;
  root.setProperty('--panel-opacity', a.panelOpacity);
  root.setProperty('--blur', `${a.blur}px`);
  root.setProperty('--dim', a.dim);
  root.setProperty('--font-scale', a.fontScale);
  root.setProperty('--split', `${S().layout.split * 100}%`);
  root.setProperty('--night-dim', S().display.nightDim);
  document.body.classList.toggle('still-bg', !a.bgZoom);
  document.body.classList.toggle('bold-headings', !!a.boldHeadings);
  const l = S().layout, widgets = JSON.stringify([l.widgets, l.clockWeather, l.upnextList]);
  if (widgets !== lastWidgets) {
    lastWidgets = widgets;
    renderSidebar($('#sidebar'), l.widgets, [l.clockWeather === 'side' && ['clock', 'weather'], l.upnextList === 'side' && ['upnext', 'list'], ['timer', 'scores']].filter(Boolean));
    drawTimers();
    updateWeather(document, state.weather, S().weather.name);
    updateList(document, list.items);
    nextPhoto(false);
  }
  applyMode();
  tick();
  renderAll(); // not just the calendar: a redrawn sidebar's Up next was blank until the next minute
  renderBackground();
}

/* ---------------- layout mode (preset / photo frame / peek) ---------------- */
function applyMode() {
  const preset = S().layout.preset;
  const frame = (preset === 'photo-frame' || state.screensaver) && Date.now() > state.peekUntil;
  // The photo frame takes over: close whatever was left open (settings, an event, a half-typed add).
  if (frame && !document.body.classList.contains('photo-frame')) $$('dialog[open]').forEach((d) => d.close());
  document.body.classList.remove('widgets-left', 'widgets-right', 'calendar-only', 'photo-frame');
  document.body.classList.add(frame ? 'photo-frame' : preset === 'photo-frame' ? 'widgets-left' : preset);
}

/* ---------------- data ---------------- */
function range() {
  const today = startOfDay(new Date());
  const ws = S().calendar.weekStartsOn;
  let start, end;
  if (state.view === 'month') { start = monthGrid(state.anchor, ws)[0]; end = addDays(start, 42); }
  else if (state.view === 'agenda') { start = startOfDay(state.anchor); end = addDays(start, 14); }
  else { start = startOfWeek(state.anchor, ws); end = addDays(start, 7); }
  return [start < today ? start : today, end > addDays(today, 2) ? end : addDays(today, 2)];
}

async function loadCalendars() {
  state.calendars = demo()
    ? DEMO_CALENDARS.map((c) => ({ ...c, ...S().calendar.calendars[c.key] }))
    : await api('/api/calendars').catch(() => state.calendars);
}

let eventsReq = 0;
async function loadEvents() {
  // Sample events are made once, so adds, edits and deletes on them last until a reload.
  if (demo()) { if (!state.events.some((e) => e.calendarKey.startsWith('demo::'))) state.events = demoEvents(); state.stale = false; state.syncedAt = new Date(); return renderAll(); }
  const [start, end] = range();
  const req = ++eventsReq;
  try {
    const r = await api(`/api/events?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`);
    if (req !== eventsReq) return; // a newer navigation won
    state.events = r.events;
    state.stale = r.stale;
    state.signedOut = '';
    if (!r.stale) state.syncedAt = new Date();
  } catch (e) {
    state.stale = true;
    state.signedOut = e.status === 401 ? e.message : '';
  }
  renderAll();
}

// Day stickers, set from the day sheet. Kept on the Pi, so every screen shows them.
let stickerEdits = 0; // bumped as a save starts and ends: a poll that overlapped one may bring back the stickers from before it
async function loadStickers() {
  const seen = stickerEdits, stickers = await api('/api/stickers').catch(() => null);
  if (stickers && seen === stickerEdits) state.stickers = stickers;
  renderAll();
}
async function setSticker(day, emoji) {
  stickerEdits++;
  try {
    state.stickers = await api('/api/stickers', { method: 'PUT', body: { day, emoji } });
    renderAll();
    return true;
  } catch (e) {
    toast(`Sticker: ${e.message}`);
    return false;
  } finally {
    stickerEdits++;
  }
}

let list = { items: [] };
async function loadList() {
  list = await api('/api/list').catch(() => list);
  updateList(document, list.items);
}
async function saveList() {
  updateList(document, list.items);
  await api('/api/list', { method: 'PUT', body: list }).catch((e) => toast(`List: ${e.message}`)); // the screen keeps its copy: two quick taps can't undo each other
}

// The bell: events someone else added. Each load also has the Pi check Google, so it runs every 15 minutes, not 5.
let news = [];
function showBadge() {
  $('#open-news .badge').textContent = news.length > 9 ? '9+' : news.length || '';
  $('#open-news').setAttribute('aria-label', news.length ? `${news.length} new on the calendar` : 'New on the calendar');
}
async function loadNews() {
  news = (await api('/api/notifications').catch(() => ({ items: news }))).items;
  showBadge();
}
async function clearNews() {
  try {
    await api('/api/notifications', { method: 'DELETE' });
    news = [];
    showBadge();
  } catch (e) { toast(e.message); }
}

async function loadPhotos() {
  const drawn = (await api('/api/drawings').catch(() => [])).filter((d) => d.shown).map((d) => ({ url: `/api/drawings/${d.id}` })); // from the Draw app
  let photos = [];
  if (S().photos.folder && !demo()) {
    state.photos = null;
    try { ({ photos } = await api('/api/photos')); } catch (e) { toast(`Photos: ${e.message}`); }
  }
  state.photos = [...photos, ...drawn].sort(() => Math.random() - 0.5);
  nextPhoto(false);
}

async function loadBackgrounds() {
  try {
    const r = await api('/api/backgrounds');
    state.theme = r.theme;
    state.bgImages = r.images.sort(() => Math.random() - 0.5);
  } catch {}
  renderBackground();
}

async function loadWeather() {
  const w = S().weather;
  if (w.lat == null) return;
  try {
    state.weather = await fetchWeather(w);
    updateWeather(document, state.weather, w.name);
  } catch {}
}

async function loadScores() {
  if (!S().layout.widgets.some((w) => w.id === 'scores' && w.on)) return;
  state.scores = await api('/api/scores').catch(() => state.scores);
  drawScores();
}
const drawScores = () => updateScores(document, state.scores, new Date(), S().appearance.clock24);

/* ---------------- rendering ---------------- */
function renderCalendar() {
  if (!S()) return;
  const opts = { clock24: S().appearance.clock24, weekStartsOn: S().calendar.weekStartsOn, stickers: state.stickers };
  const a = state.anchor;
  let title, short, sub = '', html;
  if (state.view === 'agenda') {
    title = short = 'Coming up';
    sub = `from ${a.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    html = renderAgenda(visible(), a, opts);
  } else {
    const m = state.view === 'month' ? a : startOfWeek(a, opts.weekStartsOn);
    title = m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    short = m.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
    html = state.view === 'month'
      ? renderMonth(visible(), a, { ...opts, maxChips: Math.max(1, Math.floor(innerHeight / (260 * S().appearance.fontScale))) })
      : renderWeek(visible(), a, opts);
  }
  // This runs every minute: only what changed is written (see setHTML), so an idle screen isn't redrawn and a scrolled agenda stays put.
  const h = $('#cal-title');
  if (h.dataset.long !== title || h.dataset.short !== short || $('#cal-sub').textContent !== sub) {
    Object.assign(h.dataset, { long: title, short });
    $('#cal-sub').textContent = sub;
    fitTitle();
  }
  setHTML($('#cal-body'), html);
  $$('#view-switch button').forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));

  // Display-only: which calendars are showing. The Calendars button turns them on and off.
  setHTML($('#filters'), state.calendars.filter((c) => c.enabled).map((c) =>
    `<span class="fchip" style="--c:${safeColor(c.color)}">${esc(c.name)}</span>`).join(''));
  const c24 = S().appearance.clock24;
  setHTML($('#sync'), state.syncedAt ? `Updated ${formatTime(state.syncedAt, c24)}` : '');

  const banner = $('#banner');
  banner.hidden = !(demo() || state.stale);
  setHTML(banner, demo()
    ? 'Showing sample events. <button data-open-settings>Connect Google Calendar</button> to see your own.'
    : state.signedOut ? `${esc(state.signedOut)}. <button data-open-settings>Reconnect</button>`
    : 'Can’t reach Google right now — showing the last events we saved.');
}

// The header never wraps: a month name too long for the space left by the buttons becomes "Dec 2026".
function fitTitle() {
  const h = $('#cal-title'), box = h.parentElement;
  if (!h.dataset.long) return;
  h.textContent = h.dataset.long;
  if (box.scrollWidth > box.clientWidth) h.textContent = h.dataset.short;
}

function renderFrame() {
  const now = new Date(), c24 = S().appearance.clock24;
  const { time, ampm } = clockParts(now, c24);
  setHTML($('#frame-time'), `${time}<span style="font-size:.3em;margin-left:12px">${ampm}</span>`);
  setHTML($('#frame-date'), esc(now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })));
  const next = visible().filter((e) => parseEventDate(e.end) > now && parseEventDate(e.start) < addDays(startOfDay(now), 2)).slice(0, 3);
  setHTML($('#frame-next'), next.map((e) => eventCard(e, { clock24: c24, now, showDay: true })).join(''));
}

function renderAll() {
  renderCalendar();
  updateUpNext(document, visible(), new Date(), S().appearance.clock24);
  drawScores();
  renderFrame();
}

/* ---------------- backgrounds & photos ---------------- */
const photoUrl = (p) => p.url ?? `/api/photos/${encodeURIComponent(p.id)}`;

function setBg(url, credit) {
  const layers = $$('#bg .bg-layer');
  const [on, off] = layers[0].classList.contains('on') ? layers : [layers[1], layers[0]];
  const cr = $('#credit');
  if (!url) { layers.forEach((l) => { l.classList.remove('on'); delete l.dataset.url; }); cr.textContent = ''; return; } // else the same picture, chosen again, counts as already showing
  if (on.dataset.url === url) return;
  const img = new Image();
  img.onload = () => {
    off.style.backgroundImage = `url(${JSON.stringify(url)})`;
    off.dataset.url = url;
    off.classList.add('on');
    on.classList.remove('on');
    cr.textContent = credit?.caption || (credit?.credit ? `Photo: ${credit.credit}` : '');
  };
  img.src = url;
}

function renderBackground() {
  const a = S().appearance, own = a.background === 'gradient' && a.gradientFrom && a.gradientTo;
  const colors = own ? [a.gradientFrom, `color-mix(in oklab, ${a.gradientFrom}, ${a.gradientTo})`, a.gradientTo] : state.theme?.gradient;
  colors?.forEach((c, i) => document.documentElement.style.setProperty(`--g${i + 1}`, c));
  const photos = state.photos || [];
  const framing = document.body.classList.contains('photo-frame');
  const p = (a.background === 'photos' || framing) && photoAt(photos, framing ? state.photoIdx : (state.photoIdx + 1) % photos.length, framing);
  if (p) {
    return setBg(photoUrl(p), { caption: p.caption });
  }
  if (a.background === 'custom' && a.customUrl) return setBg(a.customUrl);
  if (a.background === 'gradient') return setBg(null);
  const img = state.bgImages[state.bgIdx % (state.bgImages.length || 1)];
  setBg(img?.url, img);
}

function nextPhoto(advance = true) {
  const photos = state.photos || [];
  if (advance && photos.length) state.photoIdx = (state.photoIdx + 1) % photos.length;
  const p = photoAt(photos, state.photoIdx, false);
  showPhoto(document, p ? photoUrl(p) : null, p?.caption);
  if (document.body.classList.contains('photo-frame') || S().appearance.background === 'photos') renderBackground();
}

/* ---------------- clock, night mode, idle ---------------- */
function tick() {
  const now = new Date(), d = S().display;
  updateClock(document, now, S().appearance.clock24);
  updateHistory(document, now);
  const night = isNight(now, d.nightStart, d.nightEnd) && Date.now() > state.wakeUntil && d.nightDim > 0;
  document.body.classList.toggle('night', night);
  const idle = d.screensaverMinutes > 0 && !timersRunning() && Date.now() - state.lastTouch > d.screensaverMinutes * MIN;
  if (idle && !state.screensaver) { state.screensaver = true; applyMode(); renderBackground(); } // a touch ends it
  if (state.peekUntil && Date.now() > state.peekUntil) { state.peekUntil = 0; applyMode(); renderBackground(); }
}

let lastMinute = -1;
function minuteTick() {
  const now = new Date();
  if (now.getMinutes() === lastMinute) return;
  lastMinute = now.getMinutes();
  // Daily refresh keeps a long-running kiosk browser fresh (and picks up app updates).
  if (now.getHours() === 3 && now.getMinutes() === 30) location.reload();
  // 10 minutes after the last touch, go back to the default view of today; this also rolls the week over at midnight.
  if (Date.now() - state.lastTouch > 10 * MIN && (state.view !== S().calendar.view || state.anchor.toDateString() !== now.toDateString())) {
    state.view = S().calendar.view;
    state.anchor = now;
    loadEvents();
  }
  renderAll();
}

/* ---------------- events: taps & gestures ---------------- */
function findEvent(id, cal) {
  return state.events.find((e) => e.id === id && e.calendarKey === cal);
}

function openEvent(id, cal) {
  const e = findEvent(id, cal);
  if (!e) return;
  showEvent(e, {
    clock24: S().appearance.clock24,
    onEdit: (ev) => openAdd(undefined, ev),
    onDelete: async (ev, all) => {
      if (demo()) { state.events = state.events.filter((x) => (all ? x.title !== ev.title : x !== ev)); renderAll(); toast('Deleted (sample event)'); return true; }
      try {
        // title is only for the server's log line
        await api(`/api/events?calendar=${encodeURIComponent(ev.calendarKey)}&id=${encodeURIComponent(all ? ev.seriesId : ev.id)}&title=${encodeURIComponent(ev.title)}`, { method: 'DELETE' });
        toast(all ? 'Deleted every repeat' : 'Event deleted');
        await loadEvents();
        return true;
      } catch (err) { toast(err.message); return false; }
    },
  });
}

function openAdd(day, event) {
  // Default to today, or the first visible day when looking at a future week/month (range() can't say: it always includes today).
  const a = state.anchor, view = state.view;
  const first = view === 'month' ? new Date(a.getFullYear(), a.getMonth(), 1) : view === 'agenda' ? startOfDay(a) : startOfWeek(a, S().calendar.weekStartsOn);
  day ??= first > startOfDay(new Date()) ? first : new Date();
  const ok = showAdd(state.calendars, {
    day,
    event,
    clock24: S().appearance.clock24,
    onSave: async (body) => {
      if (demo()) {
        const cal = state.calendars.find((c) => c.key === body.calendarKey);
        const local = { ...event, ...body, id: body.id || `local${Date.now()}`, calendarName: cal.name, color: cal.color, canEdit: true, attendees: event?.attendees || [] };
        state.events = state.events.filter((e) => e.id !== local.id).concat(local);
        renderAll();
        toast('Saved (sample calendar — connect Google to save for real)');
        return;
      }
      await api('/api/events', { method: body.id ? 'PATCH' : 'POST', body });
      toast(body.id ? 'Event updated' : 'Event added');
      await loadEvents();
    },
  });
  if (!ok) toast('No calendar you can add to is turned on. Check Settings → Calendars.');
}

function navigate(dir) {
  const a = state.anchor;
  state.anchor = dir === 0 ? new Date()
    : state.view === 'month' ? new Date(a.getFullYear(), a.getMonth() + dir, 1)
      : addDays(a, dir * (state.view === 'agenda' ? 14 : 7));
  renderCalendar();
  loadEvents();
}

const settingsCtx = {
  settings: S, status: () => state.status, calendars: () => state.calendars, theme: () => state.theme,
  photoCount: () => state.photos?.filter((p) => !p.url).length ?? null, update,
  reloadAll: async () => { await loadStatus(); await loadCalendars(); await Promise.all([loadEvents(), loadPhotos()]); },
};

function wire() {
  $('#prev').onclick = () => navigate(-1);
  $('#next').onclick = () => navigate(1);
  $('#today').onclick = () => navigate(0);
  $('#add').onclick = () => openAdd();
  $('#open-settings').onclick = () => openSettings(settingsCtx);
  $('#open-news').onclick = () => showNews(news, { clock24: S().appearance.clock24, onClear: clearNews });
  $('#view-switch').onclick = (ev) => {
    const v = ev.target.closest('[data-view]')?.dataset.view;
    if (!v) return;
    state.view = v;
    state.anchor = new Date();
    renderCalendar();
    loadEvents();
  };
  // Re-fit when the window or text size changes, and once Outfit replaces the fallback font.
  new ResizeObserver(fitTitle).observe($('.cal-title'));
  document.fonts.ready.then(fitTitle);
  $('#manage-cals').onclick = () => openSettings(settingsCtx, 'calendars');
  $('#banner').onclick = (ev) => ev.target.closest('[data-open-settings]') && openSettings(settingsCtx);

  // Taps anywhere on the main screen (calendar + widgets).
  $('#layout').addEventListener('click', (ev) => {
    if (swiped) return;
    const evBtn = ev.target.closest('[data-ev]');
    if (evBtn) return openEvent(evBtn.dataset.ev, evBtn.dataset.cal);
    const hist = ev.target.closest('[data-history]');
    if (hist) return showHistory(hist.dataset.history);
    const day = ev.target.closest('[data-day]');
    if (day) {
      const key = day.dataset.day;
      return showDay(parseEventDate(key), visible(), { clock24: S().appearance.clock24, onEvent: openEvent, onAdd: openAdd, stickers: state.stickers, onSticker: (emoji) => setSticker(key, emoji) });
    }
    const li = ev.target.closest('.w-list [data-li]');
    if (li) { list.items[+li.dataset.li].done = !list.items[+li.dataset.li].done; return saveList(); }
    const timer = ev.target.closest('[data-timer]');
    if (timer) return addTimer(+timer.dataset.timer);
    if (ev.target.closest('[data-timer-open]')) return showTimers();
    if (ev.target.closest('[data-scores-open]') && state.scores?.length) return showScores(state.scores, S().appearance.clock24);
    if (ev.target.closest('[data-list-open]')) return showList(list, saveList);
    if (ev.target.closest('.w-photos')) { state.screensaver = true; state.peekUntil = 0; applyMode(); renderBackground(); }
    if (ev.target.closest('.w-weather') && state.weather) showWeather(state.weather, S().weather.name, S().appearance.clock24);
  });

  // Swipe left/right on the calendar to change week/month.
  let sx = 0, sy = 0, swiped = false, down = false;
  const body = $('#cal-body');
  body.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) { down = false; return; } // a second finger: a two-finger tap isn't a swipe
    sx = e.clientX; sy = e.clientY; swiped = false; down = true;
  });
  body.addEventListener('pointerup', (e) => {
    // The tap that wakes the photo frame goes down on the photo, then the calendar appears under it: not a swipe
    if (!down || !e.isPrimary) return;
    down = false;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped = true;
      navigate(dx < 0 ? 1 : -1);
      setTimeout(() => (swiped = false), 300);
    }
  });

  // Any touch: wakes night mode, exits the idle photo frame, peeks the calendar from photo-frame mode.
  document.addEventListener('pointerdown', (ev) => {
    state.lastTouch = Date.now();
    const swallow = document.body.classList.contains('night') || document.body.classList.contains('photo-frame');
    if (document.body.classList.contains('night')) state.wakeUntil = Date.now() + 2 * MIN;
    if (document.body.classList.contains('photo-frame')) {
      state.screensaver = false;
      state.peekUntil = Date.now() + 2 * MIN;
      applyMode();
      renderBackground();
    } else if (state.peekUntil) state.peekUntil = Date.now() + 2 * MIN; // still peeking: any touch keeps the calendar up
    if (swallow) { ev.preventDefault(); tick(); document.addEventListener('click', (e) => e.stopPropagation(), { capture: true, once: true }); }
  }, { capture: true });
}

// A timer went off: out of the photo frame and the night dim, and the tap that stops it isn't spent on waking the screen.
function wakeUp() {
  state.lastTouch = Date.now();
  state.wakeUntil = state.lastTouch + 2 * MIN;
  if (document.body.classList.contains('night')) tick();
  if (document.body.classList.contains('photo-frame') || state.peekUntil) state.peekUntil = state.lastTouch + 2 * MIN;
  if (document.body.classList.contains('photo-frame')) { state.screensaver = false; applyMode(); renderBackground(); }
}

async function loadStatus() {
  state.status = await api('/api/status').catch(() => state.status);
}

async function init() {
  wire();
  [state.settings] = await Promise.all([api('/api/settings'), loadStatus()]);
  state.view = S().calendar.view;
  setupKeyboard(() => S().display.keyboard);
  applySettings();
  startTimers(wakeUp);
  loadScores(); // not waited for: ESPN can be slow
  await loadCalendars();
  await Promise.all([loadEvents(), loadBackgrounds(), loadWeather(), loadPhotos(), loadList(), loadNews(), loadStickers()]);

  const params = new URLSearchParams(location.search);
  if (params.has('settings')) {
    history.replaceState(null, '', '/');
    if (params.get('error')) toast(`Google sign-in failed: ${params.get('error')}`);
    else if (!demo()) toast('Google account connected');
    openSettings(settingsCtx, params.get('settings'));
  }

  setInterval(tick, 1000);
  setInterval(minuteTick, 5000);
  setInterval(() => { loadEvents(); loadStickers(); }, 5 * MIN); // stickers: one set on a phone shows here too
  setInterval(() => loadCalendars(), 30 * MIN);
  // An account connected from another computer (SSH tunnel, copied accounts.json) shows up within a minute
  setInterval(async () => {
    const before = state.status.accounts.join();
    await loadStatus();
    if (state.status.accounts.join() !== before) settingsCtx.reloadAll();
  }, MIN);
  setInterval(loadPhotos, 15 * MIN);
  setInterval(loadNews, 15 * MIN);
  setInterval(loadWeather, 30 * MIN);
  setInterval(loadScores, MIN);
  setInterval(loadBackgrounds, 6 * 60 * MIN);
  setInterval(() => { state.bgIdx++; renderBackground(); }, 10 * MIN);
  let photoTimer;
  const schedulePhotos = () => { clearTimeout(photoTimer); photoTimer = setTimeout(() => { nextPhoto(); schedulePhotos(); }, S().photos.interval * 1000); };
  schedulePhotos();
}

init().catch((e) => {
  report(`Couldn't start: ${e.stack || e}`);
  document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;inset:auto 20px 20px;padding:16px;background:#400;border-radius:12px">Couldn’t start: ${esc(e.message)}. Retrying in 30s…</div>`);
  setTimeout(() => location.reload(), 30000);
});

