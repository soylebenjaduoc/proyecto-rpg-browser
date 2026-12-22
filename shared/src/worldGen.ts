import { TileData, TileGrid, buildTileMap, MAX_STEP_HEIGHT } from './grid.js';

export const WORLD_W = 1024;
export const WORLD_H = 1024;
export const CHUNK_SIZE = 16; // 16x16 tiles por chunk = 64x64 chunks totales

export const SPAWN_X = 512;
export const SPAWN_Y = 512;

// Coordenadas de puertas de jefes en las esquinas (margen de 48 tiles), datos solo
export const BOSS_GATES = [
  { id: 'gate_NW', tx: 48, ty: 48 },
  { id: 'gate_NE', tx: WORLD_W - 48, ty: 48 },
  { id: 'gate_SW', tx: 48, ty: WORLD_H - 48 },
  { id: 'gate_SE', tx: WORLD_W - 48, ty: WORLD_H - 48 }
];

// Hash determinista simple: usa todos los bits de tx/ty
function hashTile(tx: number, ty: number): number {
  const h = tx * 73856093 ^ ty * 19349643;
  return (h & 0x7fffffff) % 1000; // 0..999
}

// Determinar tier basado en distancia Chebyshev desde el spawn
function getTier(tx: number, ty: number): number {
  const dFromSpawn = Math.max(Math.abs(tx - SPAWN_X), Math.abs(ty - SPAWN_Y));
  if (dFromSpawn < 18) return 0;
  if (dFromSpawn < 55) return 1;
  if (dFromSpawn < 95) return 2;
  if (dFromSpawn < 125) return 3;
  return 4;
}

// Determinar color de suelo suave y natural por tier (paleta damera sutil)
// Centro: verdes pradera 0x4b6b47 / 0x436040; transicionando a oliva, tierra, pizarra lejana
function tierColor(tier: number): number {
  // Los tiers cercanos al spawn tienen variación suave; los lejos son tones tierra/pizarra
  const base: number[] = [
    0x4b6b47, // tier 1: pradera verde suave
    0x556b2f, // tier 2: ocre oscuro / bosque
    0x6b8e23, // tier 2 alterno: oliva
    0x8b7355, // tier 3: tierra
    0x6b5c60  // tier 3 alterno: pizarra
  ];
  return base[tier - 1] || 0x436040;
}

// Color de spawn (center): verde muy suave sin variación ruidosa
const SPAWN_COLOR = 0x436040;

function tileProps(tx: number, ty: number): {
  walkable: boolean;
  surfaceZ: number;
  color: number;
  kind: string;
  tier: number;
  label?: string;
} {
  const tier = getTier(tx, ty);

  // Suelo limpio unificado con color base sutil (damero manejado por chunks)
  return {
    walkable: true,
    surfaceZ: 0.0,
    color: 0x4d6b47,
    kind: 'meadow',
    tier
  };
}

/** getWorldTile puro: NO crea matriz 256x256 en RAM, solo calcula por coordenadas */
export function getWorldTile(tx: number, ty: number): {
  walkable: boolean;
  surfaceZ: number;
  color: number;
  kind: string;
  tier: number;
  label?: string;
} {
  return tileProps(tx, ty);
}

// WORLD_TILE_GRID: wrapper que provee getWorldTile sin matrix en RAM
export const WORLD_TILE_GRID: TileGrid = {
  width: WORLD_W,
  height: WORLD_H,
  getTile: (tx: number, ty: number) => getWorldTile(tx, ty)
};

// WORLD_SURFACE_HEIGHTS: solo 0 (plano). Se agregarán capas después con texturas.
export const WORLD_SURFACE_HEIGHTS: number[] = [0];

export {};