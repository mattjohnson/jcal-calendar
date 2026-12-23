// Makes mazes, no DOM: rows of true (wall) and false (path), mirrored left to right, with no dead ends.
export function makeMaze(W, H, random = Math.random) {
  const wall = Array.from({ length: H }, () => Array(W).fill(true)), mid = (W - 1) / 2;
  const open = (x, y) => { wall[y][x] = wall[y][W - 1 - x] = false; };
  const inside = (x, y) => x > 0 && x <= mid && y > 0 && y < H - 1;
  const ways = (x, y) => [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([dx, dy]) => inside(x + dx, y + dy)).sort(() => random() - 0.5);
  const stack = [[1, 1]];
  open(1, 1);
  while (stack.length) {
    const [x, y] = stack.at(-1), way = ways(x, y).find(([dx, dy]) => wall[y + dy][x + dx]);
    if (!way) { stack.pop(); continue; }
    open(x + way[0] / 2, y + way[1] / 2);
    open(x + way[0], y + way[1]);
    stack.push([x + way[0], y + way[1]]);
  }
  // Join the two halves in a few places, then open every dead end so there's always a way out.
  for (let y = 1; y < H - 1; y += 4) { open(mid, y); open(mid - 1, y); }
  for (let y = 1; y < H - 1; y += 2) for (let x = 1; x <= mid; x += 2) {
    const exits = () => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => !wall[y + dy][x + dx]).length;
    for (const [dx, dy] of ways(x, y)) { if (exits() > 1) break; if (!wall[y + dy][x + dx]) open(x + dx / 2, y + dy / 2); }
  }
  return wall;
}
// Steps from (x, y) to every open square.
export function distances(wall, x, y) {
  const d = wall.map((r) => r.map(() => Infinity)), queue = [[x, y]];
  d[y][x] = 0;
  for (const [a, b] of queue) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (!wall[b + dy]?.[a + dx] && d[b + dy]?.[a + dx] === Infinity) { d[b + dy][a + dx] = d[b][a] + 1; queue.push([a + dx, b + dy]); }
  }
  return d;
}
