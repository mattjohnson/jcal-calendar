// Pieces every cartoon face is drawn with (SVG text). cast.js says who there is, people.js puts them together.
export const p = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
export const line = (d, c, w = 5) => p(d, 'none', `stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`);
export const oval = (x, y, rx, ry, c, more = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}" ${more}/>`;

// Each mood: left eye, right eye, mouth, and how far the brows lift.
export const MOODS = {
  smile: ['open', 'open', 'grin', 0], blink: ['shut', 'shut', 'grin', 0], wink: ['open', 'shut', 'smirk', -4], grit: ['squint', 'squint', 'teeth', 2],
  wow: ['wide', 'wide', 'oh', -14], laugh: ['shut', 'shut', 'laugh', -8], silly: ['wide', 'squint', 'tongue', -8], sad: ['up', 'up', 'frown', -5], dizzy: ['spiral', 'spiral', 'wobble', -4], cool: ['none', 'none', 'smirk', -8],
};
export const MOOD_NAMES = Object.keys(MOODS);
export const eye = (kind, x, y, s, iris = '#6f93ad') => ({ // s is -1 for the left one, 1 for the right
  open: () => oval(x, y, 13, 12, '#fff') + oval(x, y, 8, 8.500, iris) + oval(x, y, 4.500, 5, '#1c2430') + oval(x + 3, y - 3.500, 2.500, 2.500, '#fff'),
  wide: () => oval(x, y, 17, 19, '#fff', 'stroke="#0002" stroke-width="2"') + oval(x, y, 8, 8.500, iris) + oval(x, y, 4, 4.500, '#1c2430') + oval(x + 3, y - 3.500, 2.500, 2.500, '#fff'),
  up: () => oval(x, y, 14, 14, '#fff') + oval(x, y - 3, 9, 9.500, iris) + oval(x, y - 3, 5.500, 6, '#1c2430') + oval(x + 3, y - 6, 3.500, 3.500, '#fff') + oval(x + s * 12, y + 19, 5, 8, '#7fd0ff'),
  shut: () => line(`M${x - 13} ${y + 5}Q${x} ${y - 11} ${x + 13} ${y + 5}`, '#4a2f25'),
  squint: () => line(`M${x + s * 12} ${y - 9}L${x - s * 9} ${y}L${x + s * 12} ${y + 9}`, '#4a2f25'),
  spiral: () => oval(x, y, 16, 16, '#fff') + line(`M${x} ${y}q4 -5 7 1q1 9 -8 9q-11 -2 -10 -12q4 -11 15 -9q9 4 9 13`, '#4a2f25', 3),
  none: () => '',
}[kind]());
export const mouth = (kind) => ({
  grin: () => p('M88 192Q120 202 152 192Q146 222 120 223Q94 222 88 192Z', '#7a2430') + p('M92 195Q120 204 148 195L145 206Q120 213 95 206Z', '#fff'),
  smirk: () => line('M92 200Q124 220 152 194', '#7a2430', 6) + line('M150 188Q158 192 157 200', '#0003', 3),
  laugh: () => p('M80 184Q120 196 160 184Q160 240 120 241Q80 240 80 184Z', '#7a2430') + p('M85 188Q120 199 155 188L153 200Q120 209 87 200Z', '#fff') + oval(120, 229, 22, 10, '#ff7f8e'),
  teeth: () => `<rect x="82" y="188" width="76" height="30" rx="12" fill="#fff" stroke="#7a2430" stroke-width="5"/>` + line('M84 203H156M101 190V216M120 190V216M139 190V216', '#7a243088', 3),
  oh: () => oval(120, 210, 19, 25, '#7a2430') + oval(120, 224, 12, 8, '#ff7f8e'),
  tongue: () => p('M86 190Q120 202 154 190Q148 218 120 218Q92 218 86 190Z', '#7a2430') + p('M108 206Q122 200 136 206V228Q134 244 122 244Q110 244 108 228Z', '#ff7f8e') + line('M122 210V230', '#d9566a', 3),
  frown: () => line('M92 216Q120 190 148 216', '#7a2430', 7) + line('M108 228Q120 224 132 228', '#0002', 4),
  wobble: () => line('M84 206q9 -12 18 0t18 0t18 0t18 0', '#7a2430', 6),
}[kind]());

export const shades = p('M46 112H194V122Q190 160 158 160Q130 158 126 128H114Q110 158 82 160Q50 160 46 122Z', '#15181f') + line('M66 124L82 146M140 124L156 146', '#ffffff66', 6);
export const collar = (c, shirt) => p('M22 270Q30 236 92 228H148Q210 236 218 270Z', c) + (shirt ? p('M88 228H152L128 270H112Z', shirt) : '');
