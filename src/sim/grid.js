// Spatial grids, so "who is near here" does not mean "look at everyone".
//
// The unit grid is rebuilt at the end of every step with a counting sort into flat typed arrays,
// so it makes no garbage. It holds indices into game.units as they stood when it was built. Units
// spawned since then sit past `size` in game.units, and a query looks at those one by one.
//
// The building grid is coarse, holds the buildings themselves, and is rebuilt only when a
// building goes up or comes down.

export function createUnitGrid(width, height, cell = 64) {
  const cols = Math.max(1, Math.ceil(width / cell) + 1);
  const rows = Math.max(1, Math.ceil(height / cell) + 1);
  const cells = cols * rows;
  return {
    cell, inv: 1 / cell, cols, rows, cells,
    start: new Int32Array(cells + 1), // items for cell c are items[start[c]] .. items[start[c + 1] - 1]
    fill: new Int32Array(cells),
    items: new Int32Array(512),
    cellOf: new Int32Array(512),
    size: 0, // how many units were in game.units when it was built
  };
}

export function rebuildUnitGrid(grid, units) {
  const n = units.length;
  if (grid.items.length < n) {
    grid.items = new Int32Array(n * 2);
    grid.cellOf = new Int32Array(n * 2);
  }
  const { start, fill, items, cellOf, inv, cols, rows, cells } = grid;
  start.fill(0);
  for (let i = 0; i < n; i++) {
    const u = units[i];
    if (u.dead) { cellOf[i] = -1; continue; }
    let cx = Math.floor(u.x * inv), cy = Math.floor(u.y * inv);
    if (cx < 0) cx = 0; else if (cx >= cols) cx = cols - 1;
    if (cy < 0) cy = 0; else if (cy >= rows) cy = rows - 1;
    const c = cy * cols + cx;
    cellOf[i] = c;
    start[c + 1]++;
  }
  for (let c = 0; c < cells; c++) start[c + 1] += start[c];
  fill.set(start.subarray(0, cells));
  for (let i = 0; i < n; i++) {
    const c = cellOf[i];
    if (c >= 0) items[fill[c]++] = i;
  }
  grid.size = n;
}

// The cell rectangle a circle covers: [c0, c1, r0, r1], written into `out` (to make no garbage).
export function cellSpan(grid, x, y, r, out) {
  const { inv, cols, rows } = grid;
  let c0 = Math.floor((x - r) * inv), c1 = Math.floor((x + r) * inv);
  let r0 = Math.floor((y - r) * inv), r1 = Math.floor((y + r) * inv);
  if (c0 < 0) c0 = 0;
  if (r0 < 0) r0 = 0;
  if (c1 >= cols) c1 = cols - 1;
  if (r1 >= rows) r1 = rows - 1;
  out[0] = c0; out[1] = c1; out[2] = r0; out[3] = r1;
  return out;
}

// Calls fn(unit) for every living unit whose middle is within r of (x, y). Slow-ish but simple:
// for helpers. The hot loops in units.js walk the grid by hand.
const SPAN = new Int32Array(4);
export function forUnitsNear(game, x, y, r, fn) {
  const grid = game.grid, units = game.units;
  const { start, items, cols } = grid;
  const pad = 24; // units may have moved a little since the grid was built
  cellSpan(grid, x, y, r + pad, SPAN);
  const c0 = SPAN[0], c1 = SPAN[1], r0 = SPAN[2], r1 = SPAN[3];
  const r2 = r * r;
  for (let cy = r0; cy <= r1; cy++) {
    for (let cx = c0; cx <= c1; cx++) {
      const c = cy * cols + cx;
      for (let k = start[c], end = start[c + 1]; k < end; k++) {
        const u = units[items[k]];
        if (u.dead) continue;
        const dx = u.x - x, dy = u.y - y;
        if (dx * dx + dy * dy <= r2) fn(u);
      }
    }
  }
  for (let i = grid.size; i < units.length; i++) {
    const u = units[i];
    if (u.dead) continue;
    const dx = u.x - x, dy = u.y - y;
    if (dx * dx + dy * dy <= r2) fn(u);
  }
}

// The building grid: big cells, each with a list of the buildings that might touch it.
export function createBuildingGrid(width, height, cell = 200) {
  const cols = Math.max(1, Math.ceil(width / cell) + 1);
  const rows = Math.max(1, Math.ceil(height / cell) + 1);
  return { cell, inv: 1 / cell, cols, rows, lists: Array.from({ length: cols * rows }, () => []) };
}

// Each living building goes in every cell that its circle, padded by `pad`, touches.
export function rebuildBuildingGrid(grid, buildings, pad = 40) {
  for (const list of grid.lists) list.length = 0;
  for (const b of buildings) {
    if (b.dead) continue;
    const r = b.radius + pad;
    const c0 = Math.max(0, Math.floor((b.x - r) * grid.inv)), c1 = Math.min(grid.cols - 1, Math.floor((b.x + r) * grid.inv));
    const r0 = Math.max(0, Math.floor((b.y - r) * grid.inv)), r1 = Math.min(grid.rows - 1, Math.floor((b.y + r) * grid.inv));
    for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) grid.lists[cy * grid.cols + cx].push(b);
  }
}

// The buildings that might touch the point (x, y).
export function buildingsAt(grid, x, y) {
  let cx = Math.floor(x * grid.inv), cy = Math.floor(y * grid.inv);
  if (cx < 0) cx = 0; else if (cx >= grid.cols) cx = grid.cols - 1;
  if (cy < 0) cy = 0; else if (cy >= grid.rows) cy = grid.rows - 1;
  return grid.lists[cy * grid.cols + cx];
}
