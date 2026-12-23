// Whose face is whose: the family's own (cast.js), and those the players made (looks.js). people.js draws them.
import { bust } from './people.js';
import { FAMILY } from './cast.js';
import { isFace } from './looks.js';

export { FAMILY };
const made = new Map(); // name -> the face they made
const key = (name) => name.toLowerCase();
export const inFamily = (name) => FAMILY.some((f) => key(f.name) === key(name));
// Called with the players of a game before it starts, so the game finds their faces by name.
export const remember = (players) => players.forEach((p) => p && (isFace(p.emoji) ? made.set(key(p.name), p.emoji) : made.delete(key(p.name))));
// What people.js calls them, or undefined for someone who plays as an emoji.
export const faceId = (name = '') => FAMILY.find((f) => key(f.name) === key(name))?.face ?? made.get(key(name));
// Their picture as SVG, or '' for someone without a face.
export function avatar(name, mood = 'smile') {
  const who = faceId(name);
  return who ? bust(who, mood) : '';
}
