export const MAX_STEP_HEIGHT = 0.6;

export type TileData = { walkable: boolean; surfaceZ: number };

/** Grid interface for decoupled pathfinding */
export interface TileGrid {
  width: number;
  height: number;
  getTile: (tx: number, ty: number) => TileData | null;
}

export function gridFromMap(map: TileData[][]): TileGrid {
  return {
    width: map.length,
    height: map[0]?.length ?? 0,
    getTile: (tx: number, ty: number) => {
      if (tx < 0 || tx >= map.length || ty < 0 || ty >= map[0].length) return null;
      return map[tx][ty];
    }
  };
}

function inBounds(grid: TileGrid, tx: number, ty: number): boolean {
  return tx >= 0 && tx < grid.width && ty >= 0 && ty < grid.height;
}

function getTile(grid: TileGrid, tx: number, ty: number): TileData | null {
  if (!inBounds(grid, tx, ty)) return null;
  return grid.getTile(tx, ty);
}

export function hasLineOfSight(grid: TileGrid, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const ax = a.x, ay = a.y;
  const bx = b.x, by = b.y;
  const dx = bx - ax;
  const dy = by - ay;
  const steps = Math.max(Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 0.15), 2);
  const stepX = dx / steps;
  const stepY = dy / steps;

  let prevTx = Math.floor(ax);
  let prevTy = Math.floor(ay);
  let prevZ = getTile(grid, prevTx, prevTy)?.surfaceZ ?? 0;
  if (prevZ === undefined) return false;

  for (let i = 1; i < steps; i++) {
    const sx = ax + stepX * i;
    const sy = ay + stepY * i;
    const tx = Math.floor(sx);
    const ty = Math.floor(sy);

    if (!inBounds(grid, tx, ty)) return false;
    const tile = getTile(grid, tx, ty);
    if (!tile || !tile.walkable) return false;

    const currZ = tile.surfaceZ;
    if (Math.abs(currZ - prevZ) > MAX_STEP_HEIGHT) return false;

    // Si cambiaron ambas coordenadas a la vez, verificar tiles ortogonales
    if (tx !== prevTx && ty !== prevTy) {
      const ox1 = getTile(grid, prevTx, ty);
      const ox2 = getTile(grid, tx, prevTy);
      if (!ox1 || !ox2 || !ox1.walkable || !ox2.walkable) return false;
      if (Math.abs(ox1.surfaceZ - prevZ) > MAX_STEP_HEIGHT) return false;
      if (Math.abs(ox2.surfaceZ - prevZ) > MAX_STEP_HEIGHT) return false;
    }

    prevTx = tx;
    prevTy = ty;
    prevZ = currZ;
  }

  // Verificar tile final
  const finalTile = getTile(grid, Math.floor(bx), Math.floor(by));
  if (!finalTile || !finalTile.walkable) return false;
  if (Math.abs(finalTile.surfaceZ - prevZ) > MAX_STEP_HEIGHT) return false;

  return true;
}

/** A* octilinear heuristic: admissible for 8-dir movement (cost=1 cardinal, sqrt(2) diagonal) */
function heuristic(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(bx - ax);
  const dy = Math.abs(by - ay);
  return Math.max(dx, dy) + (1.4142135623730951 - 1) * Math.min(dx, dy);
}

const SQRT2 = Math.sqrt(2);

const d8: Array<{ dx: number; dy: number; cost: number }> = [
  { dx: -1, dy: 0, cost: 1 }, { dx: 1, dy: 0, cost: 1 },
  { dx: 0, dy: -1, cost: 1 }, { dx: 0, dy: 1, cost: 1 },
  { dx: -1, dy: -1, cost: SQRT2 }, { dx: -1, dy: 1, cost: SQRT2 },
  { dx: 1, dy: -1, cost: SQRT2 }, { dx: 1, dy: 1, cost: SQRT2 }
];

/** Greedy string pulling: collapse A* path using LOS checks */
function stringPull(grid: TileGrid, path: { x: number; y: number }[], goal: { x: number; y: number }): { x: number; y: number }[] {
  if (!path || path.length === 0) return [];
  const pts: { x: number; y: number }[] = [{ x: path[0].x, y: path[0].y }, ...path];
  const gx = goal.x, gy = goal.y;
  // Ensure goal center is last
  if (Math.floor(pts[pts.length - 1].x) !== gx || Math.floor(pts[pts.length - 1].y) !== gy) {
    pts.push({ x: gx + 0.5, y: gy + 0.5 });
  }
  const out: { x: number; y: number }[] = [];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !hasLineOfSight(grid, pts[i], pts[j])) j--;
    out.push(pts[j]);
    i = j;
  }
  return out;
}

export function findPath(
  mapOrGrid: TileData[][] | TileGrid,
  start: { x: number; y: number },
  goal: { x: number; y: number }
): { x: number; y: number }[] {
  const grid = typeof mapOrGrid === 'object' && !(mapOrGrid instanceof Array)
    ? mapOrGrid as TileGrid
    : gridFromMap(mapOrGrid as TileData[][]);

  const width = grid.width;
  const height = grid.height;

  const sx = Math.floor(start.x);
  const sy = Math.floor(start.y);
  const gx = Math.floor(goal.x);
  const gy = Math.floor(goal.y);

  // Validación
  if (sx < 0 || sx >= width || sy < 0 || sy >= height) return [];
  if (gx < 0 || gx >= width || gy < 0 || gy >= height) return [];
  const startTile = grid.getTile(sx, sy);
  const goalTile = grid.getTile(gx, gy);
  if (!startTile || !goalTile) return [];
  if (!startTile.walkable || !goalTile.walkable) return [];
  if (sx === gx && sy === gy) return [];

  // Atajo directo: línea de visión al goalCenter
  const goalCenter = { x: gx + 0.5, y: gy + 0.5 };
  if (hasLineOfSight(grid, start, goalCenter)) {
    return [goalCenter];
  }

  // A* octilinear con mapa de parent (sin clonar arrays en cada nodo)
  const openSet: { x: number; y: number; g: number; parentX: number; parentY: number }[] = [
    { x: sx, y: sy, g: 0, parentX: sx, parentY: sy }
  ];
  const closed = new Set<string>(`${sx},${sy}`);
  const parent: Map<string, { x: number; y: number }> = new Map();
  parent.set(`${sx},${sy}`, { x: sx, y: sy });

  let expansions = 0;
  const MAX_EXPANDED = 2500;

  while (openSet.length > 0 && expansions < MAX_EXPANDED) {
    // Seleccionar el de menor f = g + h
    let bestIdx = 0;
    let bestF = Infinity;
    for (let i = 0; i < openSet.length; i++) {
      const f = openSet[i].g + heuristic(openSet[i].x, openSet[i].y, gx, gy);
      if (f < bestF) { bestF = f; bestIdx = i; }
    }
    const current = openSet.splice(bestIdx, 1)[0];
    expansions++;

    if (current.x === gx && current.y === gy) {
      // Reconstruir ruta
      const path: { x: number; y: number }[] = [];
      let nx = current.x, ny = current.y;
      while (nx !== sx || ny !== sy) {
        const p = parent.get(`${nx},${ny}`);
        if (!p) break;
        path.unshift({ x: p.x + 0.5, y: p.y + 0.5 });
        nx = p.x;
        ny = p.y;
      }
      // String pulling para acortar la ruta
      return stringPull(grid, path, goal);
    }

    for (const dir of d8) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      if (closed.has(`${nx},${ny}`)) continue;

      const tileN = grid.getTile(nx, ny);
      if (!tileN || !tileN.walkable) continue;

      // Verificar escalón
      const currZ = grid.getTile(current.x, current.y)?.surfaceZ ?? 0;
      if (Math.abs((tileN.surfaceZ ?? currZ) - currZ) > MAX_STEP_HEIGHT) continue;

      // Verificar corte de esquina para diagonales
      if (dir.dx !== 0 && dir.dy !== 0) {
        const t1 = grid.getTile(current.x + dir.dx, current.y);
        const t2 = grid.getTile(current.x, current.y + dir.dy);
        const b1 = !t1 || !t1.walkable ||
          Math.abs((t1.surfaceZ ?? 0) - currZ) > MAX_STEP_HEIGHT;
        const b2 = !t2 || !t2.walkable ||
          Math.abs((t2.surfaceZ ?? 0) - currZ) > MAX_STEP_HEIGHT;
        if (b1 || b2) continue;
      }

      const g = current.g + dir.cost;
      closed.add(`${nx},${ny}`);
      parent.set(`${nx},${ny}`, { x: current.x, y: current.y });
      openSet.push({ x: nx, y: ny, g, parentX: current.x, parentY: current.y });
    }
  }

  // Fallback: ruta vacía si A* alcanzó el tope
  return [];
}

// buildTileMap es reexportado para compatibilidad con clientes
export function buildTileMap(width: number, height: number, furnis: any[]): TileData[][] {
  const map: TileData[][] = Array.from({ length: width }, () =>
    Array.from({ length: height }, () => ({ walkable: true, surfaceZ: 0 }))
  );
  for (const f of furnis) {
    for (let x = f.x; x < f.x + f.w; x++) {
      for (let y = f.y; y < f.y + f.h; y++) {
        if (x >= 0 && x < width && y >= 0 && y < height) {
          if (!f.walkable) map[x][y].walkable = false;
          map[x][y].surfaceZ = Math.max(map[x][y].surfaceZ, f.baseZ + f.height);
        }
      }
    }
  }
  return map;
}

// Self-check: escalón 0→0.5→1.0 (LOS/string pulling devuelve 1 waypoint, no 2)
const testStairs = buildTileMap(3, 1, [
  { id: 's1', x: 1, y: 0, w: 1, h: 1, baseZ: 0, height: 0.5, walkable: true, color: 0, kind: 'platform' },
  { id: 's2', x: 2, y: 0, w: 1, h: 1, baseZ: 0, height: 1.0, walkable: true, color: 0, kind: 'platform' }
]);
const resStairs = findPath(testStairs, { x: 0.5, y: 0.5 }, { x: 2.5, y: 0.5 });
if (resStairs.length < 1 || Math.floor(resStairs[resStairs.length - 1].x) !== 2 || Math.floor(resStairs[resStairs.length - 1].y) !== 0) {
  throw new Error('FAIL: escalón 0→0.5→1.0: ' + JSON.stringify(resStairs));
}

// Self-check: salto directo 0→1.0 debe devolver []
const testCliff = buildTileMap(2, 1, [
  { id: 'c1', x: 1, y: 0, w: 1, h: 1, baseZ: 0, height: 1.0, walkable: true, color: 0, kind: 'platform' }
]);
if (findPath(testCliff, { x: 0.5, y: 0.5 }, { x: 1.5, y: 0.5 }).length !== 0) {
  throw new Error('FAIL: salto directo 0→1.0 debe devolver []');
}

// Self-check: debe rodear el pilar sin pisarlo
const testPillar = buildTileMap(3, 3, [
  { id: 'p1', x: 1, y: 1, w: 1, h: 1, baseZ: 0, height: 2.0, walkable: false, color: 0, kind: 'pillar' }
]);
const pathPillar = findPath(testPillar, { x: 0.5, y: 1.5 }, { x: 2.5, y: 1.5 });
if (pathPillar.length === 0 || pathPillar.some((p: any) => Math.floor(p.x) === 1 && Math.floor(p.y) === 1)) {
  throw new Error('FAIL: debe rodear el pilar sin pisarlo');
}

// Self-check: diagonal no debe cortar esquina junto a tile bloqueado
const testCorner = buildTileMap(2, 2, [
  { id: 'k1', x: 1, y: 0, w: 1, h: 1, baseZ: 0, height: 2.0, walkable: false, color: 0, kind: 'pillar' }
]);
const pathCorner = findPath(testCorner, { x: 0.5, y: 0.5 }, { x: 1.5, y: 1.5 });
if (pathCorner.length !== 2 || Math.floor(pathCorner[0].x) !== 0 || Math.floor(pathCorner[0].y) !== 1) {
  throw new Error('FAIL: diagonal no debe cortar esquina junto a tile bloqueado');
}

// Self-check: área abierta (0.5, 0.5) → (5.5, 2.5) devuelve exactamente 1 waypoint [{ x: 5.5, y: 2.5 }]
const testOpen = buildTileMap(6, 3, []);
const pathOpen = findPath(testOpen, { x: 0.5, y: 0.5 }, { x: 5.5, y: 2.5 });
if (pathOpen.length !== 1 || Math.floor(pathOpen[0].x) !== 5 || Math.floor(pathOpen[0].y) !== 2) {
  throw new Error('FAIL: área abierta debe devolver 1 waypoint directo');
}

// Self-check: atajo directo si línea de visión clara (beneficia del movimiento diagonal sin A* completo)
const testLOS = buildTileMap(3, 3, []);
const pathLOS = findPath(testLOS, { x: 0.5, y: 0.5 }, { x: 2.5, y: 2.5 });
if (pathLOS.length !== 1) {
  throw new Error('FAIL: atajo directo línea de visión clara debe devolver [goalCenter]');
}

if (typeof console !== 'undefined') console.log('grid self-check passed');
export {};