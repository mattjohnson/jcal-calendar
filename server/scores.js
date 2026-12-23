// The scores widget: the family's teams, from ESPN's public feed. It's undocumented, so anything missing is left out rather than trusted.
const API = 'https://site.api.espn.com/apis/site/v2/sports';
const MIN = 60_000;
export const TEAMS = [
  { id: '194', path: 'football/college-football', name: 'Buckeyes', emoji: '🏈', color: '#d8404f' },
  { id: '194', path: 'basketball/mens-college-basketball', name: 'Buckeyes', emoji: '🏀', color: '#d8404f' },
  { id: '5', path: 'football/nfl', name: 'Browns', emoji: '🏈', color: '#ff6a2b' },
  { id: '5', path: 'basketball/nba', name: 'Cavaliers', emoji: '🏀', color: '#e0b03c' },
  { id: '5', path: 'baseball/mlb', name: 'Guardians', emoji: '⚾', color: '#5b8fd6' },
];

function game(e, id) {
  const c = e.competitions?.[0], us = c?.competitors?.find((t) => t.team?.id === id), them = c?.competitors?.find((t) => t.team?.id !== id);
  if (!us || !them || isNaN(Date.parse(e.date))) return null;
  const score = (t) => String(t.score?.displayValue ?? t.score ?? '');
  const { state, completed, shortDetail = '' } = c.status?.type ?? {};
  return {
    at: e.date, timeSet: e.timeValid !== false, state, completed: !!completed, detail: shortDetail, home: us.homeAway === 'home',
    opponent: them.team.shortDisplayName || them.team.displayName || 'TBD', us: score(us), them: score(them),
    result: us.winner ? 'W' : them.winner ? 'L' : 'T', tv: c.broadcasts?.[0]?.media?.shortName || '',
  };
}

// One team's latest result, game on now, and next game. `info` has the freshest copy of one game, so it wins over the schedule's.
export function summary({ id, name, emoji, color }, info, events, now = Date.now()) {
  const games = new Map();
  for (const e of [...events, ...(info.nextEvent ?? [])]) {
    const g = game(e, id), old = games.get(e.id);
    if (g) games.set(e.id, { ...g, opponent: old?.opponent ?? g.opponent });
  }
  const list = [...games.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return {
    name, emoji, color, standing: info.standingSummary || '',
    record: info.record?.items?.[0]?.summary || '',
    live: list.find((g) => g.state === 'in') ?? null,
    last: list.findLast((g) => g.state === 'post' && g.completed) ?? null, // postponed is "post" too, but not completed
    next: list.find((g) => g.state === 'pre' && Date.parse(g.at) > now - 12 * 60 * MIN) ?? null, // 12 hours: rain delays
  };
}

export function createScores(fetchImpl = fetch) {
  const cache = new Map(); // team path -> { until, data }
  async function get(path) {
    const res = await fetchImpl(`${API}/${path}`, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`ESPN answered ${res.status}`);
    return res.json();
  }
  async function load(team) {
    const base = `${team.path}/teams/${team.id}`;
    const [{ team: info }, { events = [] }] = await Promise.all([get(base), get(`${base}/schedule`)]);
    // After the regular season the schedule starts over with the playoffs or next year, without the last result.
    if (!events.some((e) => e.competitions?.[0]?.status?.type?.completed)) events.unshift(...(await get(`${base}/schedule?seasontype=2`)).events ?? []);
    return summary(team, info ?? {}, events);
  }
  // Every minute during a game, else every half hour, and again when the next game starts.
  const until = ({ live, next }, now) => (live ? now + MIN : Math.max(now + MIN, Math.min(now + 30 * MIN, next ? Date.parse(next.at) : Infinity)));

  return async () => {
    const teams = await Promise.all(TEAMS.map(async (team) => {
      const hit = cache.get(team.path), now = Date.now();
      if (hit && now < hit.until) return hit.data;
      try {
        const data = await load(team);
        cache.set(team.path, { until: until(data, now), data });
        return data;
      } catch (e) {
        console.error(`Scores: ${team.path}: ${e.message}`);
        cache.set(team.path, { until: now + 5 * MIN, data: hit?.data ?? null }); // the last good copy meanwhile
        return hit?.data ?? null;
      }
    }));
    return teams.filter(Boolean);
  };
}
