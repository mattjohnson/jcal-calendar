// The players as cartoons, always facing you. SVG text, so the lobby and the results can use them as they are.
import { p, line, oval, collar, eye, mouth, shades, MOODS } from './face.js';
import { KIDS, DRAWN } from './cast.js';
import { looksOf } from './looks.js';

const curls = (list, c, shine) => list.map(([x, y, r]) => oval(x, y, r, r, c)).join('') + list.map(([x, y, r]) => line(`M${x - r * 0.5} ${y - r * 0.1}Q${x - r * 0.2} ${y - r * 0.7} ${x + r * 0.4} ${y - r * 0.4}`, shine, 3.500)).join('');
// Each style: what hangs behind the face, and what lies over it. L and R are the sides of the face.
const HAIR = {
  bald: () => ['', ''],
  buzz: (L, R, c, s) => ['', p(`M${L - 3} 126Q${L - 12} 26 120 23Q${R + 12} 26 ${R + 3} 126L${R - 5} 112Q${R - 5} 76 ${R - 20} 70Q120 58 ${L + 20} 70Q${L + 5} 76 ${L + 5} 112Z`, c) + line(`M${L + 22} 48Q120 26 ${R - 22} 48`, s, 4)],
  tousled: (L, R, c, s) => ['', p(`M${L - 3} 124Q${L - 14} 44 74 26Q92 8 122 17Q156 6 176 28Q${R + 15} 48 ${R + 3} 124L${R - 6} 104L${R - 16} 82L${R - 34} 92L140 74L118 90L98 74L80 92L${L + 14} 82L${L + 6} 106Z`, c) + line('M82 42Q96 32 112 36M124 34Q146 28 162 42M64 66Q68 56 78 52M170 58Q178 66 180 76', s, 5)],
  bangs: (L, R, c, s) => ['', p(`M${L - 5} 132Q${L - 16} 20 120 16Q${R + 16} 20 ${R + 5} 132L${R - 6} 122L${R - 8} 100L160 108L142 103L122 109L102 103L82 108L${L + 8} 100L${L + 6} 122Z`, c) + line('M120 30Q92 52 84 94M124 30Q122 60 122 96M128 30Q152 52 160 94', s, 4)],
  back: (L, R, c, s) => [oval(120, 96, R - 120 + 9, 78, c), p(`M${L - 3} 134Q${L - 10} 24 120 21Q${R + 10} 24 ${R + 3} 134L${R - 4} 106Q178 66 120 47Q62 66 ${L + 4} 106Z`, c) + line('M120 24V46', s, 3) + line(`M108 32Q74 46 ${L + 8} 86M132 32Q166 46 ${R - 8} 86`, s, 4)],
  half: (L, R, c, s) => [p(`M120 21Q${L - 12} 24 ${L - 9} 110Q${L - 26} 150 ${L - 13} 184Q${L - 30} 224 ${L - 20} 270H${R + 20}Q${R + 30} 224 ${R + 13} 184Q${R + 26} 150 ${R + 9} 110Q${R + 12} 24 120 21Z`, c) + line(`M${L - 14} 172Q${L - 20} 214 ${L - 8} 262M${L + 4} 204Q${L - 6} 236 ${L + 6} 266M${R + 14} 172Q${R + 20} 214 ${R + 8} 262M${R - 4} 204Q${R + 6} 236 ${R - 6} 266`, s, 5),
    HAIR.back(L, R, c, s)[1] + line(`M${L - 5} 166v11M${R + 5} 166v11`, '#f0bf4c', 6)], // pulled back on top, long behind the ears, gold hoops
  ringlets: (L, R, c, s) => { const [back, front] = HAIR.back(L, R, c, s); return [back + curls([0, 1, 2, 3, 4].flatMap((i) => [[L - 4 - (i % 2) * 8, 142 + i * 24, 17], [R + 4 + (i % 2) * 8, 142 + i * 24, 17]]), c, s), front + curls([[78, 40, 15], [104, 29, 16], [134, 28, 16], [161, 39, 15]], c, s)]; },
  curly: (L, R, c, s) => [curls([[L - 6, 96, 20], [L - 8, 126, 17], [R + 8, 84, 24], [R + 15, 116, 24], [R + 17, 150, 23], [R + 13, 183, 21], [R + 5, 212, 18]], c, s),
    p(`M${L - 2} 124Q${L - 8} 30 116 22Q${R + 8} 24 ${R + 4} 128Q${R - 4} 86 92 56Q66 78 ${L + 3} 124Z`, c) + curls([[64, 58, 18], [84, 38, 18], [110, 29, 18], [138, 32, 19], [163, 46, 20], [183, 68, 20], [190, 96, 17]], c, s)],
  long: (L, R, c, s) => [p(`M120 14Q${L - 18} 14 ${L - 14} 110Q${L - 28} 144 ${L - 14} 172Q${L - 32} 210 ${L - 16} 270H${R + 16}Q${R + 32} 210 ${R + 14} 172Q${R + 28} 144 ${R + 14} 110Q${R + 18} 14 120 14Z`, c) + line(`M${L - 8} 126Q${L - 18} 150 ${L - 4} 176Q${L - 18} 214 ${L - 4} 262M${R + 8} 126Q${R + 18} 150 ${R + 4} 176Q${R + 18} 214 ${R + 4} 262`, s, 5),
    p(`M122 22Q${L - 10} 24 ${L - 6} 168Q${L + 14} 110 122 44Z`, c) + p(`M118 22Q${R + 10} 24 ${R + 6} 168Q${R - 14} 110 118 44Z`, c) + line(`M110 38Q72 58 ${L + 4} 118M130 38Q168 58 ${R - 4} 118`, s, 4)],
  wavy: (L, R, c, s) => [p(`M120 14Q${L - 20} 14 ${L - 14} 112Q${L - 28} 146 ${L - 16} 178Q${L - 28} 216 ${L + 6} 238H${R - 6}Q${R + 30} 216 ${R + 16} 178Q${R + 28} 146 ${R + 14} 112Q${R + 20} 14 120 14Z`, c) + line(`M${L - 9} 130Q${L - 17} 154 ${L - 5} 182Q${L - 12} 206 ${L + 6} 226M${R + 9} 130Q${R + 17} 154 ${R + 5} 182Q${R + 12} 206 ${R - 6} 226`, s, 5),
    p(`M92 26Q${L - 12} 40 ${L - 3} 150Q${L + 10} 92 100 54Z`, c) + p(`M84 26Q${R + 20} -2 ${R + 4} 152Q${R - 8} 88 84 56Z`, c) + line(`M104 36Q164 40 ${R - 6} 104M78 46Q56 66 ${L + 6} 104`, s, 5)],
};
function kid(k, [l, r, m, lift], bust) {
  const L = 120 - k.w, R = 120 + k.w, [behind, front] = HAIR[k.style](L, R, k.hair, k.shine), low = k.chin - 246;
  const shut = ['long', 'wavy'].includes(k.style); // hair over the ears
  return behind + (bust ? p('M96 210H144V252Q120 266 96 252Z', k.skin) + p('M96 226H144V240Q120 256 96 240Z', '#0000001c') + k.top() : '')
    + (shut ? '' : oval(L - 3, 148, 13, 20, k.skin) + oval(R + 3, 148, 13, 20, k.skin) + oval(L - 2, 149, 6, 11, '#0000001a') + oval(R + 2, 149, 6, 11, '#0000001a'))
    + p(`M${L} 110Q${L} 42 120 42Q${R} 42 ${R} 110L${R - 1} 162Q${R - 12} ${k.chin} 120 ${k.chin}Q${L + 12} ${k.chin} ${L + 1} 162Z`, k.skin)
    + front + oval(L + 20, 180, 15, 11, '#e8655a44') + oval(R - 20, 180, 15, 11, '#e8655a44')
    + line(`M${L + 22} ${117 + lift}Q${L + 38} ${108 + lift} ${L + 54} ${115 + lift}M${R - 54} ${115 + lift}Q${R - 38} ${108 + lift} ${R - 22} ${117 + lift}`, k.hair, k.brow || 6)
    + eye(l, 90, 142, -1, k.iris || '#6b4630') + eye(r, 150, 142, 1, k.iris || '#6b4630') + (l === 'none' ? `<g transform="translate(0 4)">${shades}</g>` : '')
    + line('M109 176Q120 184 131 176', '#00000038', 5)
    + `<g transform="translate(0 ${low - 2})">${mouth(m)}</g>`;
}
// who: a name in cast.js, or a face someone made (looks.js).
const partsOf = (who) => KIDS[who] ?? looksOf(who);
function head(who, mood, bust) {
  const d = DRAWN[who];
  if (!d) return kid(partsOf(who), mood, bust);
  // These faces fill the whole picture, so in an avatar they shrink a little to make room for shoulders.
  return bust ? collar(...d.collar) + `<g transform="translate(14 0) scale(0.885)">${d.head(mood)}</g>` : d.head(mood);
}
const BOX = 'viewBox="0 0 240 270"';
const picture = (who, mood, x, y, w, bust) => `<svg class="face" xmlns="http://www.w3.org/2000/svg" x="${x}" y="${y}" width="${w}" height="${w * 1.125}" ${BOX}>${head(who, MOODS[mood], bust)}</svg>`;
export const portrait = (who, mood, x = 0, y = 0, w = 240) => picture(who, mood, x, y, w, false); // the head alone
export const bust = (who, mood) => picture(who, mood, 0, 0, 240, true); // with shoulders

// From the shoulders to the hips.
export const torso = (who) => `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="130" viewBox="0 0 150 130">${DRAWN[who]?.torso() ?? p('M28 14Q75 -4 122 14Q138 24 138 60L132 126H18L12 60Q12 24 28 14Z', partsOf(who).wear) + partsOf(who).front()}</svg>`;
export function look(who) {
  if (DRAWN[who]) return DRAWN[who].look;
  const { wear, legs, paddle, skin, size = 1 } = partsOf(who);
  return { sleeve: wear, legs, paddle, skin, size };
}
