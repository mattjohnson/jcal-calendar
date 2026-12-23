// Players who are always on the list, for a family that wants to add its own: names, and faces drawn in code. Nobody, to
// start with: players make their own face in the Arcade (looks.js).
export const FAMILY = []; // { name: 'Sam', face: 'sam' }, with sam in KIDS or DRAWN
// Who plays when nobody said who they are: two faces as looks.js makes them.
export const GUESTS = ['f:21720', 'f:46045'];
export const KIDS = {}; // a face made of people.js's parts: as looksOf() in looks.js returns
export const DRAWN = {}; // one drawn by hand: { head(mood), collar: [color, shirt], torso(), look: { sleeve, legs, paddle, skin, size } }
