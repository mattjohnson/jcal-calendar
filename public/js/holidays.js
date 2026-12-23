// Holiday dates, shared by the browser (a sticker on the day) and the server (seasonal backgrounds).
import { isEmoji } from './emoji.js';

// Anonymous Gregorian algorithm; returns [month (1-12), day].
export function easter(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return [month, ((h + l - 7 * m + 114) % 31) + 1];
}

// US Thanksgiving: 4th Thursday of November.
export function thanksgiving(year) {
  const first = new Date(year, 10, 1).getDay();
  return 1 + ((4 - first + 7) % 7) + 21;
}

const FIXED = { 101: ['🎉', "New Year's Day"], 214: ['❤️', "Valentine's Day"], 317: ['☘️', "St. Patrick's Day"], 704: ['🎆', 'Independence Day'],
  1031: ['🎃', 'Halloween'], 1224: ['🎄', 'Christmas Eve'], 1225: ['🎄', 'Christmas'], 1231: ['🎉', "New Year's Eve"] };

// This day's holiday as [emoji, name], or [].
function holiday(date) {
  const y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
  const [em, ed] = easter(y);
  return FIXED[m * 100 + d] || (m === em && d === ed ? ['🐣', 'Easter'] : m === 11 && d === thanksgiving(y) ? ['🦃', 'Thanksgiving'] : []);
}

// A day has one sticker: the family's pick from the day sheet (`own`; '' when they removed it), else its holiday's, else ''.
export function dayEmoji(date, own) {
  return own === '' || isEmoji(own) ? own : holiday(date)[0] || ''; // anything else (a hand-edited stickers.json) counts as no pick
}

export function daySticker(date, own) {
  const emoji = dayEmoji(date, own), [h, name] = holiday(date);
  return emoji ? `<span class="holiday" role="img" aria-label="${emoji === h ? name : emoji}">${emoji}</span>` : '';
}
