// Pure date helpers (shared by the UI and the tests). All "days" are local-time midnights.
export const DAY_MS = 86400000;

export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// weekStartsOn: 0 = Sunday, 1 = Monday, -1 = rolling (the week starts on `d` itself).
export function startOfWeek(d, weekStartsOn = 0) {
  const s = startOfDay(d);
  if (weekStartsOn < 0) return s;
  return addDays(s, -((s.getDay() - weekStartsOn + 7) % 7));
}

// 6 weeks x 7 days covering the month of `d`.
export function monthGrid(d, weekStartsOn = 0) {
  const first = startOfWeek(new Date(d.getFullYear(), d.getMonth(), 1), Math.max(0, weekStartsOn));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

// "2026-12-19" is a local calendar date, not UTC midnight.
export function parseEventDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
}

// Events overlapping [day, day+1). Google all-day end dates are exclusive.
export function eventsOnDay(events, day) {
  const start = startOfDay(day), end = addDays(start, 1);
  return events
    .filter((e) => {
      const s = parseEventDate(e.start), en = parseEventDate(e.end);
      return s < end && (en > start || (+en === +s && s >= start));
    })
    .sort((a, b) => (b.allDay - a.allDay) || parseEventDate(a.start) - parseEventDate(b.start));
}

export function formatTime(d, clock24 = false) {
  if (clock24) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const h = d.getHours() % 12 || 12;
  const m = d.getMinutes() ? `:${pad(d.getMinutes())}` : '';
  return `${h}${m}${d.getHours() < 12 ? 'am' : 'pm'}`;
}

export function formatRange(e, clock24 = false) {
  const s = parseEventDate(e.start), en = parseEventDate(e.end);
  const dateFmt = { weekday: 'long', month: 'long', day: 'numeric' };
  if (e.allDay) {
    const last = addDays(en, -1);
    return sameDay(s, last) ? `${s.toLocaleDateString(undefined, dateFmt)} · All day`
      : `${s.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${last.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · All day`;
  }
  if (sameDay(s, en)) return `${s.toLocaleDateString(undefined, dateFmt)} · ${formatTime(s, clock24)} – ${formatTime(en, clock24)}`;
  return `${s.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${formatTime(s, clock24)} – ${en.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${formatTime(en, clock24)}`;
}

// Local time with its UTC offset, e.g. 2026-12-19T15:30:00-05:00, so Google keeps the wall-clock time.
export function toLocalISO(d) {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${sign}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
}

// "HH:MM" window that may wrap past midnight.
export function isNight(now, start, end) {
  const mins = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = start.split(':').map(Number), [eh, em] = end.split(':').map(Number);
  const s = sh * 60 + sm, e = eh * 60 + em;
  return s <= e ? mins >= s && mins < e : mins >= s || mins < e;
}

// How long ago, for the bell's list: "just now", "5 min ago", "3 hrs ago", "2 days ago".
export function ago(then, now = new Date()) {
  const mins = Math.round((now - then) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs > 1 ? 's' : ''} ago`;
  const days = Math.round(hrs / 24);
  return `${days} day${days > 1 ? 's' : ''} ago`;
}

export function relative(from, to) {
  const mins = Math.round((to - from) / 60000);
  if (mins <= 0) return 'now';
  if (mins < 60) return `in ${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `in ${hrs} hr${hrs > 1 ? 's' : ''}`;
  const days = Math.round(hrs / 24);
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}
