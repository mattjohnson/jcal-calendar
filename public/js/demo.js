// Sample data shown until a Google account is connected, so the display looks alive out of the box.
import { addDays, startOfWeek, dayKey, toLocalISO } from './dates.js';

export const DEMO_CALENDARS = [
  { key: 'demo::mom', name: 'Mom', color: '#f7768e', enabled: true, canEdit: true, account: 'demo' },
  { key: 'demo::family', name: 'Family', color: '#7aa2f7', enabled: true, canEdit: true, account: 'demo' },
  { key: 'demo::dad', name: 'Dad', color: '#9ece6a', enabled: true, canEdit: true, account: 'demo' },
];

export function demoEvents(now = new Date()) {
  const wk = startOfWeek(now);
  const cal = Object.fromEntries(DEMO_CALENDARS.map((c) => [c.key.split('::')[1], c]));
  let n = 0;
  const at = (day, h, m, mins, title, c, extra = {}) => {
    const s = addDays(wk, day); s.setHours(h, m);
    const e = new Date(+s + mins * 60000);
    return { id: `demo${n++}`, calendarKey: cal[c].key, calendarName: cal[c].name, color: cal[c].color, title, start: toLocalISO(s), end: toLocalISO(e), allDay: false, location: '', description: '', attendees: [], canEdit: true, ...extra };
  };
  const allDay = (day, days, title, c) => ({ id: `demo${n++}`, calendarKey: cal[c].key, calendarName: cal[c].name, color: cal[c].color, title, start: dayKey(addDays(wk, day)), end: dayKey(addDays(wk, day + days)), allDay: true, location: '', description: '', attendees: [], canEdit: true });
  const events = [];
  for (const w of [-7, 0, 7, 14, 21, 28]) {
    events.push(
      at(w + 0, 10, 0, 75, 'Church', 'family', { location: 'St. Mark’s', recurring: true }),
      at(w + 1, 7, 0, 30, 'Trash & recycling out', 'dad', { recurring: true }),
      at(w + 2, 18, 30, 90, 'Book club', 'mom', { location: 'Library, Room B', description: 'This month: "The Lincoln Highway". Bring cookies!', recurring: true }),
      at(w + 3, 9, 0, 60, 'Water aerobics', 'mom', { recurring: true }),
      at(w + 4, 17, 0, 60, 'Grandkids soccer', 'family', { location: 'Riverside Park field 3', recurring: true }),
      at(w + 5, 12, 0, 60, 'Lunch with Linda', 'mom', { location: 'Panera' }),
      at(w + 6, 8, 30, 120, 'Farmers market', 'dad'),
    );
  }
  events.push(
    allDay(3, 1, 'Sarah’s birthday', 'family'),
    allDay(9, 3, 'Family trip to the lake', 'family'),
    at(1, 14, 15, 45, 'Dentist', 'dad', { location: 'Dr. Patel · 123 Main St', description: 'Cleaning + check-up' }),
    at(4, 19, 0, 120, 'Family dinner at Mike’s', 'family', { attendees: ['Mike', 'Sarah', 'Emily', 'Mom', 'Dad'] }),
    at(5, 15, 0, 60, 'Haircut', 'mom'),
    at(10, 11, 0, 60, 'Doctor appointment', 'dad', { location: 'Mercy Clinic' }),
  );
  return events;
}
