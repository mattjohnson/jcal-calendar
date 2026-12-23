// Calendar views: return HTML strings; app.js wires taps via data-* attributes.
import { addDays, startOfDay, startOfWeek, monthGrid, sameDay, eventsOnDay, parseEventDate, formatTime, dayKey } from './dates.js';
import { esc, safeColor } from './util.js';
import { daySticker } from './holidays.js';

const evAttrs = (e) => `data-ev="${esc(e.id)}" data-cal="${esc(e.calendarKey)}" style="--c:${safeColor(e.color)}"`;

export function eventCard(e, { clock24, now = new Date(), showDay = false } = {}) {
  const s = parseEventDate(e.start), en = parseEventDate(e.end);
  if (e.allDay) return `<button class="ev allday" ${evAttrs(e)}><div class="t">${esc(e.title)}</div></button>`;
  const day = showDay ? `${s.toLocaleDateString(undefined, { weekday: 'short' })} ` : '';
  // Two no-wrap halves, so a narrow card breaks the time after the dash, not inside "10:45am".
  const time = `<span class="nw">${esc(`${day}${formatTime(s, clock24)} –`)}</span> <span class="nw">${esc(formatTime(en, clock24))}</span>`;
  const sub = e.location ? `${time} · ${esc(e.location)}` : time;
  return `<button class="ev${en < now ? ' done' : ''}" ${evAttrs(e)}><div class="t">${esc(e.title)}</div><div class="s">${sub}</div></button>`;
}

export function renderWeek(events, anchor, opts) {
  const now = opts.now || new Date();
  const start = startOfWeek(anchor, opts.weekStartsOn);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return `<div class="week">${days.map((d) => {
    const list = eventsOnDay(events, d);
    const today = sameDay(d, now);
    let cards = '', lineDone = !today;
    for (const e of list) {
      // Place a "now" marker between past and upcoming timed events today.
      if (!lineDone && !e.allDay && parseEventDate(e.start) > now) { cards += '<div class="now-line"></div>'; lineDone = true; }
      cards += eventCard(e, { ...opts, now });
    }
    if (!lineDone) cards += '<div class="now-line"></div>';
    const cls = ['day', today && 'today', d < startOfDay(now) && 'past'].filter(Boolean).join(' ');
    return `<div class="${cls}" data-day="${dayKey(d)}">
      <div class="day-head"><span class="dow">${d.toLocaleDateString(undefined, { weekday: 'short' })}</span><span class="num">${d.getDate()}</span>${daySticker(d, opts.stickers?.[dayKey(d)])}</div>
      <div class="day-events">${cards}<button class="day-add" aria-label="Events on ${d.toDateString()}"></button></div>
    </div>`;
  }).join('')}</div>`;
}

export function renderMonth(events, anchor, opts) {
  const now = opts.now || new Date();
  const cells = monthGrid(anchor, opts.weekStartsOn);
  const maxChips = opts.maxChips || 3;
  const dows = cells.slice(0, 7).map((d) => `<div>${d.toLocaleDateString(undefined, { weekday: 'short' })}</div>`).join('');
  const rows = [];
  for (let r = 0; r < 6; r++) {
    rows.push(`<div class="month-row">${cells.slice(r * 7, r * 7 + 7).map((d) => {
      const list = eventsOnDay(events, d);
      const cls = ['mcell', d.getMonth() !== anchor.getMonth() && 'other', sameDay(d, now) && 'today'].filter(Boolean).join(' ');
      const chips = list.slice(0, maxChips).map((e) =>
        `<div class="chip${e.allDay ? ' allday' : ''}" style="--c:${safeColor(e.color)}">${e.allDay ? '' : `<b>${formatTime(parseEventDate(e.start), opts.clock24)}</b>`} ${esc(e.title)}</div>`).join('');
      const more = list.length > maxChips ? `<div class="more">+${list.length - maxChips} more</div>` : '';
      return `<button class="${cls}" data-day="${dayKey(d)}"><span class="num">${d.getDate()}</span>${daySticker(d, opts.stickers?.[dayKey(d)])}${chips}${more}</button>`;
    }).join('')}</div>`);
  }
  return `<div class="month"><div class="month-dows">${dows}</div>${rows.join('')}</div>`;
}

export function renderAgenda(events, anchor, opts) {
  const now = opts.now || new Date();
  const start = startOfDay(anchor);
  const out = [];
  for (let i = 0; i < (opts.days || 14); i++) {
    const d = addDays(start, i);
    const list = eventsOnDay(events, d);
    if (!list.length) continue;
    out.push(`<div class="ag-day${sameDay(d, now) ? ' today' : ''}">
      <div class="ag-date"><div class="dow">${d.toLocaleDateString(undefined, { weekday: 'short' })}</div><div class="num">${d.getDate()}</div>${daySticker(d, opts.stickers?.[dayKey(d)])}<div class="muted">${d.toLocaleDateString(undefined, { month: 'short' })}</div></div>
      <div class="ag-events">${list.map((e) => eventCard(e, { ...opts, now })).join('')}</div>
    </div>`);
  }
  return `<div class="agenda">${out.join('') || '<div class="ag-empty">Nothing scheduled in the next two weeks.</div>'}</div>`;
}
