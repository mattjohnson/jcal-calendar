// Builds the Arcade's maps, public/js/arcade/states-data.js and world-data.js, from us-atlas (US Census Bureau) and
// world-atlas (Natural Earth), both public-domain data. Each place is [name, capital, SVG path]; no capital: drawn, never asked.
// Run: node scripts/build-maps.js
import { writeFileSync } from 'node:fs';

const CAPITALS = {
  states: 'Alabama:Montgomery,Alaska:Juneau,Arizona:Phoenix,Arkansas:Little Rock,California:Sacramento,Colorado:Denver,Connecticut:Hartford,Delaware:Dover,Florida:Tallahassee,Georgia:Atlanta,Hawaii:Honolulu,Idaho:Boise,Illinois:Springfield,Indiana:Indianapolis,Iowa:Des Moines,Kansas:Topeka,Kentucky:Frankfort,Louisiana:Baton Rouge,Maine:Augusta,Maryland:Annapolis,Massachusetts:Boston,Michigan:Lansing,Minnesota:Saint Paul,Mississippi:Jackson,Missouri:Jefferson City,Montana:Helena,Nebraska:Lincoln,Nevada:Carson City,New Hampshire:Concord,New Jersey:Trenton,New Mexico:Santa Fe,New York:Albany,North Carolina:Raleigh,North Dakota:Bismarck,Ohio:Columbus,Oklahoma:Oklahoma City,Oregon:Salem,Pennsylvania:Harrisburg,Rhode Island:Providence,South Carolina:Columbia,South Dakota:Pierre,Tennessee:Nashville,Texas:Austin,Utah:Salt Lake City,Vermont:Montpelier,Virginia:Richmond,Washington:Olympia,West Virginia:Charleston,Wisconsin:Madison,Wyoming:Cheyenne',
  // The ones worth knowing and big enough to tap
  world: 'Argentina:Buenos Aires,Australia:Canberra,Brazil:Brasília,Canada:Ottawa,Chile:Santiago,China:Beijing,Colombia:Bogotá,Cuba:Havana,Egypt:Cairo,Ethiopia:Addis Ababa,Finland:Helsinki,France:Paris,Germany:Berlin,Greece:Athens,Iceland:Reykjavik,India:New Delhi,Indonesia:Jakarta,Iran:Tehran,Iraq:Baghdad,Ireland:Dublin,Italy:Rome,Japan:Tokyo,Kenya:Nairobi,Madagascar:Antananarivo,Mexico:Mexico City,Mongolia:Ulaanbaatar,Morocco:Rabat,New Zealand:Wellington,Nigeria:Abuja,Norway:Oslo,Pakistan:Islamabad,Peru:Lima,Philippines:Manila,Poland:Warsaw,Portugal:Lisbon,Russia:Moscow,Saudi Arabia:Riyadh,South Africa:Pretoria,South Korea:Seoul,Spain:Madrid,Sweden:Stockholm,Thailand:Bangkok,Turkey:Ankara,Ukraine:Kyiv,United Kingdom:London,United States:Washington,Venezuela:Caracas,Vietnam:Hanoi',
};
// Miller's projection, 1000 units wide, from 84° north down to 57° south
const miller = (lat) => 1.25 * Math.log(Math.tan(Math.PI / 4 + (0.4 * lat * Math.PI) / 180)), WORLD = 1000 / (2 * Math.PI);
const MAPS = [
  { file: 'states', object: 'states', url: 'https://cdn.jsdelivr.net/npm/us-atlas@3/states-albers-10m.json', source: 'us-atlas (US Census Bureau)', gap: 1.2, project: (p) => p, box: '-58 12 1016 596' },
  { file: 'world', object: 'countries', url: 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json', source: 'world-atlas (Natural Earth)', gap: 0.6, skip: ['Antarctica', 'Fr. S. Antarctic Lands'],
    project: ([lon, lat]) => [((lon + 180) * 1000) / 360, (miller(84) - miller(lat)) * WORLD], box: `0 0 1000 ${Math.round((miller(84) - miller(-57)) * WORLD)}` },
];

for (const { file, object, url, source, gap, project, box, skip = [] } of MAPS) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const { arcs, transform: { scale, translate }, objects } = await res.json();
  // Each border is thinned once, here, so the two neighbors that share it still meet.
  const lines = arcs.map((arc) => {
    let x = 0, y = 0, last;
    const pts = arc.map(([dx, dy]) => project([(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]));
    return pts.filter((p, i) => { const keep = !i || i === pts.length - 1 || Math.hypot(p[0] - last[0], p[1] - last[1]) > gap; if (keep) last = p; return keep; });
  });
  const ring = (ids) => {
    const pts = ids.flatMap((i, n) => (i < 0 ? [...lines[~i]].reverse() : lines[i]).slice(n ? 1 : 0));
    if (pts.length < 4) return '';
    // Across the date line (Russia, Fiji) the longitude jumps a whole map: carry on past the edge, and draw a second copy for the other side.
    let shift = 0, crosses = false;
    const whole = pts.map(([x, y], i) => {
      const jump = i ? x - pts[i - 1][0] : 0;
      if (file === 'world' && Math.abs(jump) > 500) { shift -= Math.sign(jump) * 1000; crosses = true; }
      return [x + shift, y];
    });
    const draw = (dx) => `M${whole.map(([x, y]) => `${+(x + dx).toFixed(1)} ${+y.toFixed(1)}`).join('L')}Z`;
    return crosses ? draw(0) + draw(Math.min(...whole.map(([x]) => x)) < 0 ? 1000 : -1000) : draw(0);
  };
  const capitals = Object.fromEntries(CAPITALS[file].split(',').map((s) => s.split(':')));
  const places = objects[object].geometries.filter((g) => !skip.includes(g.properties.name)).map((g) => {
    const name = g.properties.name.replace(' of America', ''), capital = capitals[name] ?? '';
    delete capitals[name];
    return [name, capital, (g.type === 'Polygon' ? [g.arcs] : g.arcs).flat().map(ring).join('')];
  });
  if (Object.keys(capitals).length) throw new Error(`Not on the map: ${Object.keys(capitals)}`);
  writeFileSync(new URL(`../public/js/arcade/${file}-data.js`, import.meta.url), `// Generated by scripts/build-maps.js from ${source}. Each place is [name, capital, SVG path].
export const BOX = '${box}';
export const PLACES = [
${places.map((p) => `  ${JSON.stringify(p)},`).join('\n')}
];
`);
  console.log(file, places.length, 'places', places.reduce((n, p) => n + p[2].length, 0), 'bytes');
}
