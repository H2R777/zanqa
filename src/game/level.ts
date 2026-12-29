import {
  LEVELS,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  instantiateEchoes,
  instantiateHazards,
  instantiateCheckpoints,
  instantiatePlatforms,
  instantiateHazardZones,
  type Checkpoint,
  type EchoBeacon,
  type HazardZone,
  type PatrolHazard,
  type Platform,
} from './levels';

export type { Checkpoint, EchoBeacon, HazardZone, PatrolHazard, Platform };
export {
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  instantiateEchoes,
  instantiateHazards,
  instantiateCheckpoints,
  instantiatePlatforms,
  instantiateHazardZones,
};

const DEFAULT_LEVEL = LEVELS[0];

export const WORLD_WIDTH = DEFAULT_LEVEL.worldWidth;
export const WORLD_HEIGHT = DEFAULT_LEVEL.worldHeight;
export const VOID_Y = DEFAULT_LEVEL.voidY;
export const TOTAL_ECHOES = DEFAULT_LEVEL.echoes.length;
export const MISSION_DURATION = DEFAULT_LEVEL.duration;
export const INITIAL_PLATFORMS: Platform[] = DEFAULT_LEVEL.platforms;

export function createInitialEchoes(): EchoBeacon[] {
  return instantiateEchoes(DEFAULT_LEVEL);
}

export function createInitialHazards(): PatrolHazard[] {
  return instantiateHazards(DEFAULT_LEVEL);
}
