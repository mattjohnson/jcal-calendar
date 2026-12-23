// The day sheet's sticker picker: every emoji by category, phone-style search, and the family's most used first.
import GROUPS from './emoji-data.js';

export { GROUPS };
const ALL = GROUPS.flatMap((g) => g.emoji); // [emoji, "name | keyword | …"]
export const emojiName = new Map(ALL.map(([e, text]) => [e, text.split(' | ')[0]]));
// The server takes only these, so a sticker is always safe to put into HTML.
export const isEmoji = (s) => emojiName.has(s);

// Filled in after the family's own favorites, so the first tab is never empty.
const STARTERS = ['🎂', '🎁', '🎈', '🎉', '❤️', '💍', '👶', '🎓', '⭐', '🏆', '⚽', '🏀', '⚾', '🎵', '🎭', '✈️', '🏖️', '⛺', '🚗', '🏥', '🦷', '🐶', '🍕', '🙏'];

// The stickers used on the most days first, then STARTERS: 24 in all. `stickers` is { day: emoji }.
export function frequent(stickers) {
  const n = {};
  for (const e of Object.values(stickers).filter(isEmoji)) n[e] = (n[e] || 0) + 1;
  return [...new Set([...Object.keys(n).sort((a, b) => n[b] - n[a]), ...STARTERS])].slice(0, 24);
}

// Like a phone: each typed word starts a word of the name or keywords ("bir ca" finds 🎂). Name matches come first.
export function findEmoji(query, max = 120) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).map((w) => ` ${w}`);
  const has = (text) => words.every((w) => ` ${text.toLowerCase()}`.includes(w));
  const hits = ALL.filter(([, text]) => has(text));
  const byName = hits.filter(([e]) => has(emojiName.get(e)));
  return [...new Set([...byName, ...hits])].slice(0, max).map(([e]) => e);
}
