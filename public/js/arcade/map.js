import { $, $$ } from '../util.js';
import { sfx, burst, note } from './fx.js';

const ROUNDS = 10, SMALL = 34, NEAR = 16; // in map units: a place under SMALL across counts from NEAR away, or no finger could hit Rhode Island

// data: 'states' or 'world' (made by scripts/build-maps.js). Easy lights up four to choose from; Hard names the capital.
export async function start(root, ctx, data) {
  const { PLACES, BOX } = await import(`./${data}-data.js`);
  if (ctx.gone) return;
  const mix = (list) => [...list].sort(() => Math.random() - 0.5), askable = PLACES.filter(([, capital]) => capital);
  const asked = mix(askable).slice(0, ROUNDS);
  let round = 0, score = 0, right = 0, misses, busy, shown;
  root.innerHTML = `<div class="atlas"><p class="ask"></p><svg class="map ${data}" viewBox="${BOX}">${PLACES.map(([, , d], i) => `<path d="${d}" data-i="${i}"/>`).join('')}</svg></div>`;
  const svg = $('.map', root), ask = $('.ask', root), paths = $$('path', svg);
  const pathOf = (place) => paths[PLACES.indexOf(place)];
  const hud = () => ctx.hud(`${data === 'states' ? 'State' : 'Country'} <b>${round + 1}/${ROUNDS}</b> Score <b>${score}</b>`);
  function next() {
    const place = asked[round];
    misses = 0;
    busy = false;
    shown = Date.now();
    paths.forEach((p) => p.removeAttribute('class'));
    if (ctx.mode === 'easy') for (const p of [place, ...mix(askable.filter((x) => x !== place)).slice(0, 3)]) pathOf(p).setAttribute('class', 'maybe');
    ask.innerHTML = ctx.mode === 'hard' ? `Which ${data === 'states' ? 'state' : 'country'}’s capital is <b>${place[1]}</b>?` : `Find <b>${place[0]}</b>`;
    hud();
  }
  function hits(place, x, y) {
    const b = pathOf(place).getBBox();
    return Math.max(b.width, b.height) < SMALL && x > b.x - NEAR && x < b.x + b.width + NEAR && y > b.y - NEAR && y < b.y + b.height + NEAR;
  }
  svg.onpointerdown = (e) => {
    if (busy) return;
    const place = asked[round], at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const tapped = PLACES[e.target.dataset.i];
    if (tapped === place || hits(place, at.x, at.y)) {
      right++;
      score += (misses ? 50 : 100) + (misses ? 0 : Math.max(0, 50 - Math.floor((Date.now() - shown) / 200)));
      note(right + 3);
      burst(e.clientX, e.clientY, { n: 24, emoji: ['⭐', '🎉'], size: 34 });
      return reveal('yes', 1500);
    }
    if (!tapped || (ctx.mode === 'easy' && !e.target.matches('.maybe'))) return; // the sea, or a place that isn't one of the four
    if (e.target.matches('.no')) return;
    e.target.setAttribute('class', 'no');
    sfx.bad();
    if (++misses === 2) return reveal('here', 2600);
    ask.innerHTML = `That’s ${tapped[0]}. Try again: <b>${place[ctx.mode === 'hard' ? 1 : 0]}</b>`;
  };
  function reveal(kind, ms) {
    const place = asked[round];
    busy = true;
    pathOf(place).setAttribute('class', kind);
    ask.innerHTML = `${kind === 'yes' ? 'Yes!' : 'Here it is:'} <b>${place[0]}</b>. The capital is ${place[1]}.`;
    hud();
    ctx.later(() => { if (++round < ROUNDS) next(); else ctx.finish({ title: right === ROUNDS ? 'You know your way around!' : `You found ${right} of ${ROUNDS}`, emoji: data === 'states' ? '🗽' : '🌍', score, lost: !right }); }, ms);
  }
  next();
}
