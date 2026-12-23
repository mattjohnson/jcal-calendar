// The bell: events someone other than the screen's own accounts added to a family calendar. See docs/notifications.html.
import { normalizeEvent } from './google.js';

// An event made in the last minute waits for the next check, so a Pi clock running ahead of Google's can't skip it.
const LAG = 60_000;
const KEEP = 100; // newest first; a bulk import of a school year shouldn't grow the file without end

// Who added it, by first name: Google rarely sends the creator's name, but a guest entry for the same address often has it.
// Failing both, the address: "jane.doe927@gmail.com" -> "Jane".
export function addedBy(e) {
  const email = e.creator?.email || '';
  const name = e.creator?.displayName || e.attendees?.find((a) => a.email === email)?.displayName || email.split('@')[0].replace(/[\d._+-]+/g, ' ');
  const first = name.trim().split(/\s+/)[0] || 'Someone';
  return first[0].toUpperCase() + first.slice(1);
}

export function createNotifications({ store, google, getSettings, now = Date.now }) {
  let loading, running;
  const load = () => (loading ??= store.read('notifications', { since: {}, items: [] })); // one shared object, so Clear and a check see each other
  // A new repeating event is one entry that opens as a repeating event (normalizeEvent marks only its single days).
  const entry = (e, cal) => ({ ...normalizeEvent(e, cal), recurring: !!e.recurrence });

  async function run() {
    const s = await load();
    const to = new Date(now() - LAG).toISOString();
    const ours = new Set((await google.accounts()).map((a) => a.email.toLowerCase()));
    // Calendars the family adds to: shown, and editable. Read-only ones (sports, holidays, a team's feed) would flood the bell.
    const cals = (await google.listCalendars(await getSettings())).filter((c) => c.enabled && c.canEdit);
    const changes = await Promise.all(cals.map((cal) => s.since[cal.key] && google.listChanges(cal, s.since[cal.key]).catch((e) => {
      if (e.status === 410) return []; // Google won't go back that far: start over from now
      console.error(`Notifications: ${cal.name}: ${e.message}`);
      return null; // try the same window next time
    })));

    // Nothing below awaits until the write, so a Clear can't land in the middle and be undone.
    const since = {}; // only calendars still counted: one switched back on later starts fresh, not with weeks of old adds
    cals.forEach((cal, i) => {
      const from = s.since[cal.key];
      since[cal.key] = changes[i] === null ? from : to; // the first look (no `from`) only records the time
      for (const e of changes[i] || []) {
        const at = s.items.findIndex((n) => n.id === e.id && n.calendarKey === cal.key);
        if (e.status === 'cancelled') { if (at >= 0) s.items.splice(at, 1); continue; }
        if (at >= 0) { s.items[at] = { ...s.items[at], ...entry(e, cal) }; continue; } // edited since: show it as it is now
        const created = Date.parse(e.created);
        // Each check owns the adds made in [from, to), so nothing is counted twice or comes back after a Clear.
        // An edit to one day of an older repeating event carries recurringEventId; it's not a new event.
        if (e.recurringEventId || !(created >= Date.parse(from) && created < Date.parse(to)) || ours.has(e.creator?.email?.toLowerCase())) continue;
        s.items.push({ ...entry(e, cal), by: addedBy(e), created: e.created });
      }
    });
    s.since = since;
    s.items = s.items.sort((a, b) => Date.parse(b.created) - Date.parse(a.created)).slice(0, KEEP);
    await store.write('notifications', s);
  }

  return {
    // Checks Google, then answers with the list. Offline, the saved list.
    async check() {
      try {
        await (running ??= run().finally(() => (running = null)));
      } catch (e) {
        console.error(`Notifications: ${e.message}`);
      }
      return { items: (await load()).items };
    },
    async clear() {
      const s = await load();
      s.items = [];
      await store.write('notifications', s);
      return { items: [] };
    },
  };
}
