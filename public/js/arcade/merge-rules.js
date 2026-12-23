// Sliding number tiles (n x n), no DOM. Tiles are { id, x, y, v }.
export function slide(tiles, n, [dx, dy]) {
  const at = (x, y) => tiles.find((t) => t.x === x && t.y === y);
  const out = [], gone = [];
  let gained = 0, moved = false;
  for (let lane = 0; lane < n; lane++) {
    let spot = 0, last = null;
    for (let k = 0; k < n; k++) {
      const along = dx + dy > 0 ? n - 1 - k : k, t = dx ? at(along, lane) : at(lane, along);
      if (!t) continue;
      const place = (s) => { const a = dx + dy > 0 ? n - 1 - s : s; return dx ? { x: a, y: lane } : { x: lane, y: a }; };
      if (last && last.v === t.v && !last.merged) {
        last.v *= 2;
        last.merged = true;
        gained += last.v;
        gone.push({ ...t, x: last.x, y: last.y });
        moved = true;
      } else {
        const p = place(spot++);
        moved ||= p.x !== t.x || p.y !== t.y;
        last = { id: t.id, v: t.v, ...p };
        out.push(last);
      }
    }
  }
  return { tiles: out, gone, gained, moved };
}
export const stuck = (tiles, n) => tiles.length === n * n && [[1, 0], [0, 1]].every((d) => !slide(tiles, n, d).moved);
