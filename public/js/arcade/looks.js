// Faces people make for themselves: "f:" and one digit per choice, saved where a player's emoji would be.
import { p, collar, oval } from './face.js';

export const CHOICES = {
  Skin: ['#fbdcc6', '#f3c6a8', '#e2ad86', '#c98e66', '#a86f4a', '#7d5138', '#553524'],
  Hair: ['buzz', 'tousled', 'bangs', 'back', 'half', 'ringlets', 'curly', 'long', 'wavy', 'bald'], // drawn in people.js
  'Hair color': [['#1f1714', '#43322b'], ['#4a3224', '#6d4c38'], ['#8f5f3e', '#bb8a5f'], ['#dcae62', '#f0cf8c'], ['#c4522a', '#ea8654'], ['#dfe2e4', '#ffffff'], ['#d14f8f', '#f58cbf'], ['#3f6fd0', '#7fa5f5']],
  Eyes: ['#6b4630', '#2f2019', '#4f83b5', '#4c8a5a', '#8a7a3a', '#77808c'],
  Clothes: [['#dc1f33', '#23252d'], ['#ff8a3d', '#34506b'], ['#e9a51c', '#4a3b2f'], ['#2fa35f', '#2b3040'], ['#19a5b9', '#33415f'], ['#3f7de0', '#23252d'], ['#7a4bd0', '#2c3350'], ['#e8639b', '#6d8fb0'], ['#f4f5f8', '#39466b'], ['#23252d', '#5b6270']], // shirt, trousers
};
const LISTS = Object.values(CHOICES), PADDLES = ['#ffce3a', '#3f8efc', '#2fb673', '#ff6fae'];

export const isFace = (s) => /^f:\d{5}$/.test(s) && LISTS.every((list, i) => +s[2 + i] < list.length);
export const randomFace = () => `f:${LISTS.map((list) => Math.floor(Math.random() * list.length)).join('')}`;
export const withChoice = (code, i, n) => code.slice(0, 2 + i) + n + code.slice(3 + i);

// The parts people.js draws, as in cast.js's KIDS.
export function looksOf(code) {
  const [skin, style, [hair, shine], iris, [wear, legs]] = LISTS.map((list, i) => list[code[2 + i]]);
  return { skin, style, hair, shine, iris, wear, legs, paddle: PADDLES[code[6] % PADDLES.length], w: 75, chin: 245, top: () => collar(wear),
    front: () => p('M50 5Q75 34 100 5L104 10Q75 46 46 10Z', '#00000026') + oval(75, 72, 3, 3, '#0003') + oval(75, 96, 3, 3, '#0003') };
}
