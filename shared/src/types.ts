/**
 * Minimal types for the isometric framework.
 */
export type ZoneId = string;

export type FurniDef = { 
  id: string; 
  x: number; 
  y: number; 
  w: number; 
  h: number; 
  baseZ: number; 
  height: number; 
  walkable: boolean; 
  color: number; 
  kind: 'pillar' | 'block' | 'platform' | 'rug' 
};

export type PortalDef = {
  /** ID of the zone this portal connects to */
  targetZone: ZoneId;
  /** Position in world coordinates (flat 2D) */
  position: { x: number; y: number };
  /** Size in world coordinates */
  size?: { w: number; h: number };
};

export type Vec2 = { x: number; y: number };
