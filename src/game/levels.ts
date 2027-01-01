export type PlatformStyle = 'stah' | 'awning' | 'balcony' | 'neon' | 'bridge' | 'wall';

export interface PlatformMotion {
  axis: 'x' | 'y';
  amp: number;
  speed: number;
  phase?: number;
}

export interface PlatformVanish {
  period: number; // full cycle seconds
  duty: number;   // fraction solid (0..1)
  phase?: number;
}

export interface Platform {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  style: PlatformStyle;
  color: string;
  hasLaundry?: boolean;
  hasDish?: boolean;
  hasPlant?: boolean;
  hasNeonSign?: 'cyan' | 'pink' | 'amber';
  bounceVel?: number;
  /** True for solid vertical walls that allow wall-slide, wall-jump, and ledge grab */
  solidWall?: boolean;
  /** Moving platform oscillation */
  motion?: PlatformMotion;
  /** Timed vanishing bridge cycle */
  vanish?: PlatformVanish;
  /** Runtime fields populated by instantiatePlatforms */
  originX?: number;
  originY?: number;
  dx?: number;
  dy?: number;
  /** Subtle visual tilt oscillation in 3D */
  tiltSpeed?: number;
}

export interface HazardZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'static' | 'spikes';
}

export interface PatrolHazard {
  id: string;
  kind: 'sweeper' | 'bobber' | 'pulse' | 'spinner';
  originX: number;
  originY: number;
  x: number;
  y: number;
  r: number;
  range: number;
  speed: number;
  phase: number;
  angle?: number;
}

export interface LevelPalette {
  skyStops: [string, string, string, string];
  farBuilding: string;
  midBuilding: string;
  windowGlow: string;
  sunInner: string;
  sunMid: string;
  sunOuter: string;
  fogHex: string;
  keyHex: string;
  hemiSkyHex: string;
  hemiGroundHex: string;
}
