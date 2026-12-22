/**
 * Minimal types for the isometric framework.
 */
import { WORLD_W, WORLD_H, SPAWN_X, SPAWN_Y } from './worldGen.js';

export type ZoneId = string | 'RefugeScene' | 'WorldScene';

export type RoomId = string;

export type FacingDir = 'SE' | 'NE';

export type PlayerState = {
  id: string;
  name: string;
  color: number;
  zone: ZoneId;
  x: number;
  y: number;
  z: number;
  dir: FacingDir;
  flipX: boolean;
};

export type ChatMessage = {
  id: string;
  playerId: string;
  name: string;
  color: number;
  text: string;
  ts: number;
};

export type ClientToServerEvents = {
  'player:join': (payload: { token: string; name: string }) => void;
  'player:move': (payload: {
    zone: ZoneId;
    x: number;
    y: number;
    z: number;
    dir: FacingDir;
    flipX: boolean;
  }) => void;
  'player:zone': (payload: { zone: ZoneId; x?: number; y?: number; z?: number }) => void;
  'chat:send': (payload: { text: string }) => void;
};

export type ServerToClientEvents = {
  'world:snapshot': (payload: {
    selfId: string;
    self: PlayerState;
    players: PlayerState[];
  }) => void;
  'player:joined': (player: PlayerState) => void;
  'player:moved': (player: PlayerState) => void;
  'player:left': (payload: { id: string }) => void;
  'chat:message': (msg: ChatMessage) => void;
};

export interface FurniDef {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  baseZ: number;
  height: number;
  walkable: boolean;
  color: number;
  kind: 'pillar' | 'block' | 'platform' | 'rug';
};

export interface PortalDef {
  targetZone: ZoneId;
  position: { x: number; y: number };
  size?: { w: number; h: number };
}

export type Vec2 = { x: number; y: number };

export const MAX_NAME_LEN = 20;
export const MAX_CHAT_LEN = 140;

export function getDefaultSpawn(zone: ZoneId): { x: number; y: number; z: number } {
  if (zone === 'RefugeScene') {
    return { x: 5.5, y: 5.5, z: 0 };
  }
  return { x: SPAWN_X + 0.5, y: SPAWN_Y + 0.5, z: 0 };
}

export function isValidZone(z: unknown): z is ZoneId {
  return typeof z === 'string' && (z === 'RefugeScene' || z === 'WorldScene');
}

export function isValidCoordsForZone(
  zone: ZoneId,
  x: number,
  y: number,
  z: number
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return false;
  }
  if (zone === 'RefugeScene') {
    return x >= 0 && x <= 16 && y >= 0 && y <= 16 && z >= 0 && z <= 5;
  }
  // WorldScene
  return (
    x >= 0 &&
    x <= WORLD_W &&
    y >= 0 &&
    y <= WORLD_H &&
    z >= 0 &&
    z <= 5
  );
}

export function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Aventurero';
  const trimmed = raw.trim();
  if (trimmed.length === 0) return 'Aventurero';
  const cleaned = trimmed.replace(/[\x00-\x1f\x7f]/g, '');
  if (cleaned.length === 0) return 'Aventurero';
  if (cleaned.length > MAX_NAME_LEN) {
    return cleaned.slice(0, MAX_NAME_LEN);
  }
  return cleaned;
}