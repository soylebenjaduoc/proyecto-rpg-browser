/**
 * Isometric grid specifications (single source of truth).
 */
export const TILE_W = 64;
export const TILE_H = 32;
export const HEIGHT_PX = 32;
export const CHAR_W = 48;
export const CHAR_H = 64;

/**
 * Convert world (flat 2D) coordinates to isometric screen coordinates.
 */
export function worldToIso(worldX: number, worldY: number, worldZ: number = 0): { x: number; y: number } {
  return {
    x: (worldX - worldY) * (TILE_W / 2),
    y: (worldX + worldY) * (TILE_H / 2) - worldZ * HEIGHT_PX
  };
}

/**
 * Convert isometric screen coordinates to world (flat 2D) coordinates.
 */
export function isoToWorld(isoX: number, isoY: number): { x: number; y: number } {
  return {
    x: (isoX / (TILE_W / 2) + isoY / (TILE_H / 2)) / 2,
    y: (isoY / (TILE_H / 2) - isoX / (TILE_W / 2)) / 2
  };
}

/**
 * Depth key for Z-sorting: lower values render first (behind), higher on top.
 * Uses world Y as primary sort (higher Y = deeper in isometric view).
 */
export function depthKey(worldX: number, worldY: number): number {
  return (worldX + worldY) * 1000 + worldY;
}

export function depthKeyTile(tx: number, ty: number, z: number = 0): number {
  return (tx + ty) * 1000 + ty + z * 10;
}

export function depthKeyEntity(wx: number, wy: number, wz: number = 0): number {
  const tx = Math.floor(wx), ty = Math.floor(wy);
  const frac = (wx - tx) + (wy - ty);
  return (tx + ty) * 1000 + ty + 100 + wz * 10 + frac * 10;
}

/**
 * Get facing direction from iso screen velocity.
 * Returns { dir: 'SE' | 'NE', flipX: boolean }
 * - flipX = vxIso < 0 (moving left on screen)
 * - dir = vyIso < 0 ? 'NE' : 'SE'
 */
export function getFacing(vxIso: number, vyIso: number): { dir: 'SE' | 'NE'; flipX: boolean } {
  const flipX = vxIso < 0;
  const dir = vyIso < 0 ? 'NE' : 'SE';
  return { dir, flipX };
}

// --- Small test / self-check (ponytail: one assert) ---
// Verify round-trip world <-> iso
const p = worldToIso(10, 20);
const { x: wx, y: wy } = isoToWorld(p.x, p.y);
if (wx !== 10 || wy !== 20) throw new Error('iso round-trip failed');

// All 4 quadrants of getFacing
const q1 = getFacing(1, 0);   // vy >= 0 -> SE, vx >= 0 -> no flip
if (q1.dir !== 'SE' || q1.flipX !== false) throw new Error('quadrant 1 failed');
const q2 = getFacing(-1, 0);  // vy >= 0 -> SE, vx < 0 -> flipX
if (q2.dir !== 'SE' || q2.flipX !== true) throw new Error('quadrant 2 failed');
const q3 = getFacing(1, -1);  // vy < 0 -> NE, vx >= 0 -> no flip
if (q3.dir !== 'NE' || q3.flipX !== false) throw new Error('quadrant 3 failed');
const q4 = getFacing(-1, -1); // vy < 0 -> NE, vx < 0 -> flipX
if (q4.dir !== 'NE' || q4.flipX !== true) throw new Error('quadrant 4 failed');

export {};