import { $, $$, esc, safeColor, ICONS, backdropTap, api, debounce, toast } from './util.js';
import { formatRange, monthGrid, sameDay, addDays, dayKey, startOfDay, toLocalISO, parseEventDate, eventsOnDay, ago } from './dates.js';
import { eventCard } from './views.js';
import { weatherDetail, scoresDetail, listItem } from './widgets.js';
import { draw as drawTimers, addTimer, moreTime, stopTimer } from './timer.js';
import { historyHTML } from './history.js';
import { qrSvg } from './qr.js';
import { GROUPS, emojiName, findEmoji, frequent } from './emoji.js';
import { dayEmoji } from './holidays.js';

// Google descriptions are HTML; show them as plain text. A "<" that doesn't start a tag Google writes is text ("Bring <cookies>").
export function descriptionText(html) {
  const text = String(html).replace(/<(?!\/?(a|b|i|u|p|br|div|span|ul|ol|li|strong|em|html-blob)\b)/gi, '&lt;');
  const doc = new DOMParser().parseFromString(text.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n'), 'text/html');
  return doc.body.textContent.trim();
}

function open(dlg, html, onTap) {
  dlg.innerHTML = html;
  if (!dlg.open) dlg.showModal();
  const onBackdrop = backdropTap(dlg);
  dlg.onclick = (ev) => {
    if (onBackdrop(ev) || ev.target.closest('[data-close]')) dlg.close();
    else onTap?.(ev);
  };
}

export function showEvent(e, { clock24, onEdit, onDelete }) {
  const dlg = $('#event-dialog');
  const rows = [
    e.location && `<div class="detail">${ICONS.pin}<div class="txt">${esc(e.location)}</div></div>`,
    e.recurring && `<div class="detail">${ICONS.repeat}<div class="txt">Repeating event</div></div>`,
    e.attendees?.length && `<div class="detail">${ICONS.people}<div class="txt">${e.attendees.map(esc).join(', ')}</div></div>`,
    e.description && `<div class="detail">${ICONS.text}<div class="txt">${esc(descriptionText(e.description))}</div></div>`,
  ].filter(Boolean).join('');
  open(dlg, `
    <div class="ev-hero" style="--c:${safeColor(e.color)}">
      <span class="cal">${esc(e.calendarName)}</span>
      <h2>${esc(e.title)}</h2>
      <div class="when">${esc(formatRange(e, clock24))}</div>
    </div>
    ${rows}
    <div class="sheet-foot" style="padding-top:22px">
      ${e.canEdit && onDelete ? '<button class="pill-btn" data-del>Delete</button>' : ''}
      ${e.canEdit && onEdit ? '<button class="pill-btn" data-edit>Edit</button>' : ''}
      <button class="pill-btn primary" data-close>Done</button>
    </div>`);
  const edit = $('[data-edit]', dlg);
  if (edit) edit.onclick = () => { dlg.close(); onEdit(e); };
  const del = $('[data-del]', dlg);
  const run = async (btn, all) => {
    btn.disabled = true;
    if (await onDelete(e, all)) dlg.close();
    else btn.disabled = false;
  };
  // First tap asks; a repeating event asks which: this day only, or every repeat.
  if (del) del.onclick = () => {
    if (del.classList.contains('danger')) return run(del, false);
    del.classList.add('danger');
    del.textContent = e.recurring ? 'Delete this one' : 'Tap again to delete';
    if (e.recurring) {
      del.insertAdjacentHTML('afterend', '<button class="pill-btn danger" data-del-all>Delete all</button>');
      $('[data-del-all]', dlg).onclick = (ev) => run(ev.currentTarget, true);
      $('[data-edit]', dlg)?.remove(); // room for both choices
    }
  };
}

// The day's events, with its sticker in the corner. Tapping that turns the sheet into the sticker picker (not a second
// sheet on top). `stickers` is every day's ({ "2026-12-25": "🎁" }); onSticker saves one and says whether it worked.
export function showDay(day, events, { clock24, onEvent, onAdd, stickers = {}, onSticker }) {
  const dlg = $('#day-dialog');
  const list = eventsOnDay(events, day);
  const date = day.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  let sticker = dayEmoji(day, stickers[dayKey(day)]), tab = -1; // the holiday's until one is picked; tab -1: Frequently used

  const showEvents = () => open(dlg, `
    <div class="sheet-body">
      <div class="day-top"><h2>${date}</h2><button class="pill-btn st-open${sticker ? ' set' : ''}" data-pick aria-label="${sticker ? 'Change sticker' : 'Add a sticker'}">${sticker || '+ Sticker'}</button></div>
      <div class="ag-events">${list.map((e) => eventCard(e, { clock24 })).join('') || '<div class="muted">Nothing planned.</div>'}</div>
    </div>
    <div class="sheet-foot"><button class="pill-btn" data-close>Close</button><button class="pill-btn primary" data-add-day>Add event</button></div>`, (ev) => {
    const b = ev.target.closest('[data-ev]');
    if (b) { dlg.close(); onEvent(b.dataset.ev, b.dataset.cal); } // left open, its list went stale after an edit or delete, and it sat over the Edit sheet's keyboard
    if (ev.target.closest('[data-add-day]')) { dlg.close(); onAdd(day); }
    if (ev.target.closest('[data-pick]')) showPicker();
  });

  const chip = (s) => `<button class="chipbtn sticker${s === sticker ? ' on' : ''}" data-sticker="${s}" aria-label="${esc(emojiName.get(s))}">${s}</button>`;
  const tabBtn = (icon, i, name) => `<button data-tab="${i}" aria-label="${name}">${icon}</button>`;
  async function choose(s) {
    if (!(await onSticker(s))) return;
    sticker = s;
    stickers = { ...stickers, [dayKey(day)]: s };
    showEvents();
  }
  function showPicker() {
    tab = -1;
    open(dlg, `
      <div class="sheet-body">
        <div class="day-top"><h2>Sticker for ${date}</h2></div>
        <input id="st-q" class="input" type="text" placeholder="Search emoji: cake, dog, beach…" autocomplete="off" data-kb="lower">
        <div class="st-tabs">${tabBtn('🕘', -1, 'Frequently used')}${GROUPS.map((g, i) => tabBtn(g.icon, i, esc(g.name))).join('')}</div>
        <div class="st-grid"></div>
      </div>
      <div class="sheet-foot">${sticker ? '<button class="pill-btn" data-st-remove>Remove sticker</button>' : ''}<button class="pill-btn" data-back>Back</button></div>`, (ev) => {
      const s = ev.target.closest('[data-sticker]');
      if (s) choose(s.dataset.sticker);
      if (ev.target.closest('[data-st-remove]')) choose('');
      if (ev.target.closest('[data-back]')) showEvents();
      const t = ev.target.closest('[data-tab]');
      if (t) { tab = +t.dataset.tab; q.value = ''; fill(); }
    });
    const q = $('#st-q', dlg), grid = $('.st-grid', dlg);
    const fill = () => {
      const query = q.value.trim();
      const found = query ? findEmoji(query) : tab < 0 ? frequent(stickers) : GROUPS[tab].emoji.map(([e]) => e);
      $$('[data-tab]', dlg).forEach((x) => x.classList.toggle('on', !query && +x.dataset.tab === tab));
      grid.innerHTML = found.map(chip).join('') || '<span class="muted">No emoji match that.</span>';
      grid.scrollTop = 0;
    };
    q.oninput = fill;
    // A tap on an emoji or a tab keeps focus (and the on-screen keyboard) in the search field.
    grid.onpointerdown = $('.st-tabs', dlg).onpointerdown = (e) => e.preventDefault();
    fill();
  }

  showEvents();
}

export function showWeather(data, place, clock24) {
  open($('#weather-dialog'), `<div class="sheet-body">${weatherDetail(data, place, clock24)}</div>
    <div class="sheet-foot"><button class="pill-btn" data-close>Close</button></div>`);
}

export function showScores(teams, clock24) {
  open($('#scores-dialog'), `<div class="sheet-body">${scoresDetail(teams, new Date(), clock24)}</div>
    <div class="sheet-foot"><button class="pill-btn" data-close>Close</button></div>`);
}

// The timers that are running, and a number pad (in minutes) for a new one.
export function showTimers() {
  const dlg = $('#timer-dialog');
  let digits = '';
  const show = () => {
    $('.typed', dlg).textContent = `${digits || 0} min`;
    $('[data-key=go]', dlg).disabled = !+digits;
  };
  open(dlg, `<div class="sheet-body"><h2 style="margin:0 0 8px;font-size:2rem">Kitchen timer</h2><div class="timer-rows"></div>
      <div class="timer-new"><div><p class="typed"></p><div class="row">${[1, 3, 15, 30, 45, 60].map((m) => `<button class="chipbtn" data-minutes="${m}">${m} min</button>`).join('')}</div></div>
        <div class="pinpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-key="${n}">${n}</button>`).join('')}<button data-key="back" aria-label="Delete a digit">⌫</button><button data-key="0">0</button><button class="primary" data-key="go">Start</button></div></div></div>
    <div class="sheet-foot"><button class="pill-btn" data-close autofocus>Close</button></div>`, (ev) => {
    const d = ev.target.closest('button')?.dataset;
    if (!d) return;
    if (d.timerMore) return moreTime(d.timerMore);
    if (d.timerStop) return stopTimer(d.timerStop);
    if (d.minutes || d.key === 'go') { addTimer(+(d.minutes || digits)); return dlg.close(); }
    if (d.key) digits = d.key === 'back' ? digits.slice(0, -1) : String(+(digits + d.key)).slice(0, 3);
    show();
  });
  show();
  drawTimers();
}

// The whole list: add (the keyboard's Done or Enter adds what's typed), tap to check off, × to delete. `save` stores `list`.
export function showList(list, save) {
  const dlg = $('#list-dialog');
  const rows = () => {
    $('.list-rows', dlg).innerHTML = list.items.map((it, i) => `<div class="list-row">
      ${listItem(it, i)}
      <button class="icon-btn" data-li-del="${i}" aria-label="Delete ${esc(it.text)}">${ICONS.close}</button></div>`).join('')
      || '<div class="muted">Nothing on the list yet.</div>';
    $('[data-list-clear]', dlg).hidden = !list.items.some((it) => it.done);
  };
  const change = () => { rows(); save(); };
  open(dlg, `<div class="sheet-body">
      <h2 style="margin:0 0 18px;font-size:2rem">To-do &amp; groceries</h2>
      <div class="list-add"><input id="list-new" class="input" maxlength="200" autocomplete="off" placeholder="Add milk, call the plumber…"></div>
      <div class="list-rows"></div></div>
    <div class="sheet-foot"><button class="pill-btn" data-list-clear>Clear checked</button><button class="pill-btn primary" data-close autofocus>Done</button></div>`, (ev) => { // autofocus: opening shows the list; tap the field for the keyboard
    const t = ev.target.closest('[data-li], [data-li-del], [data-list-clear]');
    if (!t) return;
    if (t.matches('[data-list-clear]')) list.items = list.items.filter((x) => !x.done);
    else if (t.dataset.liDel !== undefined) list.items.splice(+t.dataset.liDel, 1);
    else list.items[+t.dataset.li].done = !list.items[+t.dataset.li].done;
    change();
  });
  rows();
  const inp = $('#list-new', dlg);
  inp.onchange = () => {
    const text = inp.value.trim();
    inp.value = '';
    if (text && list.items.length >= 200) return toast('The list is full. Clear some items first.'); // the server refuses a longer list, so nothing after would save
    if (text) { list.items.push({ text, done: false }); change(); }
  };
}

// The bell's sheet, newest first. A tap shows that event's card. Clear empties the list on the Pi.
export function showNews(items, { clock24, onClear }) {
  const dlg = $('#news-dialog');
  open(dlg, `<div class="sheet-body">
      <h2 style="margin:0 0 18px;font-size:2rem">New on the calendar</h2>
      ${items.map((n, i) => `<button class="upnext-item" data-news="${i}" style="--c:${safeColor(n.color)}"><span class="bar"></span><span>
        <div class="t">${esc(n.title)}</div>
        <div class="s">${esc(formatRange(n, clock24))}${n.recurring ? ' · repeats' : ''}</div>
        <div class="s">${esc(n.by)} added it ${ago(new Date(n.created))} · ${esc(n.calendarName)}</div></span></button>`).join('')
        || '<div class="muted">Nothing new. When someone else adds an event to the family’s calendars, it shows up here.</div>'}
    </div>
    <div class="sheet-foot">${items.length ? '<button class="pill-btn" data-news-clear>Clear</button>' : ''}<button class="pill-btn primary" data-close autofocus>Done</button></div>`, (ev) => {
    const row = ev.target.closest('[data-news]');
    if (row) showEvent(items[+row.dataset.news], { clock24 });
    if (ev.target.closest('[data-news-clear]')) { dlg.close(); onClear(); }
  });
}

export function showHistory(key) {
  open($('#history-dialog'), `<div class="sheet-body">${historyHTML(key)}</div>
    <div class="sheet-foot"><button class="pill-btn primary" data-close>Done</button></div>`, (ev) => {
    const b = ev.target.closest('[data-qr]');
    if (!b) return;
    b.insertAdjacentHTML('afterend', `<div class="qr-box">${qrSvg(b.dataset.qr, 'QR code for the Wikipedia article')}<span>Point your phone's camera at this to read the whole article.</span></div>`);
    b.nextElementSibling.scrollIntoView({ block: 'center', behavior: 'smooth' });
    b.remove();
  });
}

const REPEATS = [['', 'Never'], ['weekly', 'Every week'], ['biweekly', 'Every other week'], ['monthly', 'Every month'], ['yearly', 'Every year']];
const durLabel = (m) => (m < 60 ? `${m} min` : `${+(m / 60).toFixed(2)} hr`);

// New event, or edit `event` (its calendar is fixed: see saveEvent on the server).
export function showAdd(calendars, { day = new Date(), clock24, onSave, event }) {
  const dlg = $('#add-dialog');
  const writable = event
    ? [{ key: event.calendarKey, name: event.calendarName, color: event.color }]
    : calendars.filter((c) => c.canEdit && c.enabled);
  if (!writable.length) return false;
  const now = new Date();
  const es = event && parseEventDate(event.start), ee = event && parseEventDate(event.end);
  const st = event ? {
    title: event.title, location: event.location || '', notes: descriptionText(event.description || ''), allDay: event.allDay,
    duration: event.allDay ? 60 : Math.round((ee - es) / 60000),
    days: event.allDay ? Math.max(1, Math.round((ee - es) / 86400000)) : 1,
    cal: event.calendarKey, date: startOfDay(es), month: startOfDay(es),
    minutes: event.allDay ? 9 * 60 : es.getHours() * 60 + es.getMinutes(),
  } : {
    title: '', location: '', notes: '', allDay: false, duration: 60, days: 1, repeat: '',
    cal: (writable.find((c) => /family/i.test(c.name)) || writable[0]).key,
    date: startOfDay(day), month: startOfDay(day),
    // Default start: next whole hour if adding for today, otherwise 9am.
    minutes: sameDay(day, now) ? Math.min(23, now.getHours() + 1) * 60 : 9 * 60,
  };
  const durations = [...new Set([30, 60, 90, 120, 180, st.duration])].sort((a, b) => a - b);
  // Google descriptions often hold links and formatting; only send notes back if they were edited here.
  const notes0 = st.notes;

  // Hour and minute each get ▲/▼ (hours roll AM→PM like a clock; minutes step 5 within the hour), plus AM | PM.
  function timePicker() {
    const h = Math.floor(st.minutes / 60), mi = st.minutes % 60;
    const step = (attr, up, down, value) => `<div class="vstep"><button data-${attr}="${up}" aria-label="Later">${ICONS.up}</button><output>${value}</output><button data-${attr}="${down}" aria-label="Earlier">${ICONS.down}</button></div>`;
    return `<div class="tpick">
      ${step('h', 60, -60, clock24 ? String(h).padStart(2, '0') : h % 12 || 12)}<span class="colon">:</span>${step('mi', 5, -5, String(mi).padStart(2, '0'))}
      ${clock24 ? '' : `<div class="ampm"><button class="${h < 12 ? 'on' : ''}" data-ap="0">AM</button><button class="${h >= 12 ? 'on' : ''}" data-ap="720">PM</button></div>`}
    </div>`;
  }

  function render() {
    const grid = monthGrid(st.month, 0);
    open(dlg, `
      <div class="sheet-body">
        <h2 style="margin:0 0 22px;font-size:2rem">${event ? 'Edit event' : 'New event'}</h2>
        ${event?.recurring ? '<p class="help" style="margin-top:-12px">This repeats — changes apply to this day only.</p>' : ''}
        <div class="add-grid"><div>
        <div class="field"><label for="ev-title">What</label><input id="ev-title" class="input" type="text" placeholder="Event title" value="${esc(st.title)}" autocomplete="off"><div class="err" id="ev-err"></div></div>
        <div class="field"><label>Calendar</label><div class="row">${writable.map((c) =>
          `<button class="cal-pick${c.key === st.cal ? ' on' : ''}" data-cal="${esc(c.key)}" style="--c:${safeColor(c.color)}">${esc(c.name)}</button>`).join('')}</div></div>
        <div class="field"><label>When</label>
          <div class="row" style="margin-bottom:12px"><button class="chipbtn${st.allDay ? '' : ' on'}" data-allday="0">At a time</button><button class="chipbtn${st.allDay ? ' on' : ''}" data-allday="1">All day</button></div>
          ${st.allDay
            ? `<div class="row"><span class="muted">Lasts</span><div class="stepper"><button data-days="-1">−</button><output>${st.days} day${st.days > 1 ? 's' : ''}</output><button data-days="1">+</button></div></div>`
            : `${timePicker()}
               <div class="row">${durations.map((m) => `<button class="chipbtn${st.duration === m ? ' on' : ''}" data-dur="${m}">${durLabel(m)}</button>`).join('')}</div>`}
        </div>
        ${event ? '' : `<div class="field"><label>Repeats</label><div class="row">${REPEATS.map(([k, l]) => `<button class="chipbtn${st.repeat === k ? ' on' : ''}" data-repeat="${k}">${l}</button>`).join('')}</div></div>`}
        <div class="field"><label for="ev-loc">Where (optional)</label><input id="ev-loc" class="input" type="text" placeholder="Location" value="${esc(st.location)}" autocomplete="off"><div id="ev-loc-list" class="suggest"></div></div>
        </div><div>
        <div class="field"><label>Day</label>
          <div class="minical-head"><button class="icon-btn" data-m="-1">${ICONS.left}</button><b>${st.month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b><button class="icon-btn" data-m="1">${ICONS.right}</button></div>
          <div class="minical">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<div class="h">${d}</div>`).join('')}${grid.map((d) =>
            `<button data-d="${dayKey(d)}" class="${[d.getMonth() !== st.month.getMonth() && 'other', sameDay(d, now) && 'today', sameDay(d, st.date) && 'on'].filter(Boolean).join(' ')}">${d.getDate()}</button>`).join('')}</div>
        </div>
        <div class="field"><label for="ev-notes">Notes (optional)</label><textarea id="ev-notes" class="input notes" rows="3" placeholder="Details, what to bring…">${esc(st.notes)}</textarea></div>
        </div></div>
      </div>
      <div class="sheet-foot"><button class="pill-btn" data-close>Cancel</button><button class="pill-btn primary" data-save>${event ? 'Save changes' : 'Save event'}</button></div>`, tap);
  }

  dlg.oninput = (ev) => {
    if (ev.target.id === 'ev-title') st.title = ev.target.value;
    if (ev.target.id === 'ev-notes') st.notes = ev.target.value;
    if (ev.target.id === 'ev-loc') { st.location = ev.target.value; lookup(st.location); }
  };
  let seq = 0;
  const lookup = debounce(async (q) => {
    const mine = ++seq;
    const list = await api(`/api/places?q=${encodeURIComponent(q)}`).catch(() => []);
    const el = $('#ev-loc-list', dlg);
    if (mine !== seq || !el) return; // a newer keystroke won, or the sheet was redrawn
    el.innerHTML = list.map((p) => `<button data-place="${esc(p.text)}"><b>${esc(p.main)}</b><small>${esc(p.secondary)}</small></button>`).join('');
    el.onpointerdown = (e) => e.preventDefault(); // keep focus in the field so the keyboard doesn't drop mid-tap
    el.scrollIntoView({ block: 'nearest' });
  }, 300);
  function tap(ev) {
    const b = ev.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.cal) st.cal = d.cal;
    else if (d.m) st.month = new Date(st.month.getFullYear(), st.month.getMonth() + +d.m, 1);
    else if (d.d) { st.date = parseEventDate(d.d); if (st.date.getMonth() !== st.month.getMonth()) st.month = new Date(st.date.getFullYear(), st.date.getMonth(), 1); }
    else if (d.allday) st.allDay = d.allday === '1';
    else if (d.days) st.days = Math.max(1, Math.min(30, st.days + +d.days));
    else if (d.h) st.minutes = (st.minutes + +d.h + 1440) % 1440;
    else if (d.mi) st.minutes = st.minutes - (st.minutes % 60) + ((st.minutes % 60) + +d.mi + 60) % 60;
    else if (d.ap) st.minutes = (st.minutes % 720) + +d.ap;
    else if (d.dur) st.duration = +d.dur;
    else if ('repeat' in d) st.repeat = d.repeat;
    else if (d.place) { st.location = d.place; seq++; }
    else if ('save' in d) return save(b);
    else return;
    render();
  }

  let saving = false; // a tap on a chip mid-save redraws the sheet with Save enabled again
  async function save(btn) {
    if (saving) return;
    if (!st.title.trim()) { $('#ev-err', dlg).textContent = 'Please add a title.'; $('#ev-title', dlg).focus(); return; }
    const start = new Date(st.date); start.setMinutes(st.minutes);
    const body = st.allDay
      ? { start: dayKey(st.date), end: dayKey(addDays(st.date, st.days)), allDay: true }
      : { start: toLocalISO(start), end: toLocalISO(new Date(+start + st.duration * 60000)), allDay: false };
    btn.disabled = saving = true;
    try {
      await onSave({ ...body, id: event?.id, title: st.title, location: st.location, ...(st.notes !== notes0 && { description: st.notes }), ...(st.repeat && { repeat: st.repeat }), calendarKey: st.cal, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      dlg.close();
    } catch (e) {
      $('#ev-err', dlg).textContent = e.message;
      btn.disabled = saving = false;
    }
  }

  render();
  const t = $('#ev-title', dlg);
  t.setSelectionRange(t.value.length, t.value.length); // opening focuses the title with the caret at its start
  return true;
}
