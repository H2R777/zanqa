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

export interface EchoBeacon {
  id: string;
  x: number;
  y: number;
  district: 1 | 2 | 3;
  collected: boolean;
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

export interface Checkpoint {
  id: string;
  x: number;
  y: number;
  label: string;
  activated: boolean;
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

export type LevelDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Expert' | 'Master';

export interface LevelDefinition {
  id: string;
  index: number;
  name: string;
  city: string;
  difficulty: LevelDifficulty;
  description: string;
  worldWidth: number;
  worldHeight: number;
  voidY: number;
  duration: number;
  /** Tight speedrun target time in seconds */
  parTime: number;
  districtNames: [string, string, string];
  palette: LevelPalette;
  platforms: Platform[];
  echoes: Omit<EchoBeacon, 'collected'>[];
  hazards: Omit<PatrolHazard, 'x' | 'y' | 'angle'>[];
  hazardZones: HazardZone[];
  checkpoints: Omit<Checkpoint, 'activated'>[];
  spawnX: number;
  spawnY: number;
}

export const PLAYER_WIDTH = 30;
export const PLAYER_HEIGHT = 48;

const PALETTES: Record<string, LevelPalette> = {
  sunset: {
    skyStops: ['#181234', '#532a5e', '#c85b4c', '#f5a13d'],
    farBuilding: '#47254a',
    midBuilding: '#331d3c',
    windowGlow: 'rgba(251, 191, 36, 0.55)',
    sunInner: 'rgba(255, 243, 186, 0.92)',
    sunMid: 'rgba(251, 191, 36, 0.48)',
    sunOuter: 'rgba(251, 191, 36, 0)',
    fogHex: '#4f2c4e',
    keyHex: '#ffd18a',
    hemiSkyHex: '#8d72b8',
    hemiGroundHex: '#6c382e',
  },
  crimson: {
    skyStops: ['#1e1028', '#6b2345', '#d9483b', '#f9954c'],
    farBuilding: '#4d1e36',
    midBuilding: '#361529',
    windowGlow: 'rgba(253, 186, 116, 0.58)',
    sunInner: 'rgba(255, 228, 196, 0.92)',
    sunMid: 'rgba(249, 115, 22, 0.46)',
    sunOuter: 'rgba(249, 115, 22, 0)',
    fogHex: '#59233c',
    keyHex: '#ffc085',
    hemiSkyHex: '#a1638f',
    hemiGroundHex: '#612729',
  },
  indigo: {
    skyStops: ['#0d1836', '#1e3a6d', '#3b82b6', '#8ecae6'],
    farBuilding: '#1b2e52',
    midBuilding: '#14223e',
    windowGlow: 'rgba(125, 211, 252, 0.6)',
    sunInner: 'rgba(224, 242, 254, 0.9)',
    sunMid: 'rgba(56, 189, 248, 0.4)',
    sunOuter: 'rgba(56, 189, 248, 0)',
    fogHex: '#1f3b68',
    keyHex: '#d8efff',
    hemiSkyHex: '#7cb5e0',
    hemiGroundHex: '#182b4d',
  },
  neon: {
    skyStops: ['#120c2c', '#351b5e', '#7e2269', '#e11d74'],
    farBuilding: '#271447',
    midBuilding: '#1d1036',
    windowGlow: 'rgba(56, 189, 248, 0.68)',
    sunInner: 'rgba(251, 207, 232, 0.88)',
    sunMid: 'rgba(236, 72, 153, 0.42)',
    sunOuter: 'rgba(236, 72, 153, 0)',
    fogHex: '#311a54',
    keyHex: '#ffb5dc',
    hemiSkyHex: '#8d7ae6',
    hemiGroundHex: '#2f143b',
  },
  harbor: {
    skyStops: ['#111c2d', '#284560', '#9a6448', '#f0b65c'],
    farBuilding: '#21354a',
    midBuilding: '#182838',
    windowGlow: 'rgba(251, 191, 36, 0.6)',
    sunInner: 'rgba(254, 243, 199, 0.92)',
    sunMid: 'rgba(245, 158, 11, 0.44)',
    sunOuter: 'rgba(245, 158, 11, 0)',
    fogHex: '#2d4257',
    keyHex: '#ffdca0',
    hemiSkyHex: '#7ea2c2',
    hemiGroundHex: '#4f3a2e',
  },
  summit: {
    skyStops: ['#120b24', '#471a54', '#b8326a', '#f59e0b'],
    farBuilding: '#351742',
    midBuilding: '#261032',
    windowGlow: 'rgba(251, 191, 36, 0.68)',
    sunInner: 'rgba(255, 247, 210, 0.95)',
    sunMid: 'rgba(244, 63, 94, 0.44)',
    sunOuter: 'rgba(244, 63, 94, 0)',
    fogHex: '#42194f',
    keyHex: '#ffcf91',
    hemiSkyHex: '#a56cc2',
    hemiGroundHex: '#421931',
  },
  gauntlet: {
    skyStops: ['#0d0a1a', '#2e1135', '#7f1d1d', '#f59e0b'],
    farBuilding: '#291224',
    midBuilding: '#1a0c19',
    windowGlow: 'rgba(244, 63, 94, 0.65)',
    sunInner: 'rgba(254, 240, 138, 0.9)',
    sunMid: 'rgba(239, 68, 68, 0.46)',
    sunOuter: 'rgba(239, 68, 68, 0)',
    fogHex: '#2d1323',
    keyHex: '#ffbf80',
    hemiSkyHex: '#a86475',
    hemiGroundHex: '#2b0f18',
  },
};

export const LEVELS: LevelDefinition[] = [
  // ================= LEVEL 1: Sunset Stah =================
  {
    id: 'sunset-stah',
    index: 0,
    name: 'Sunset Stah',
    city: 'Casablanca',
    difficulty: 'Easy',
    description: 'Golden-hour warm-up with awnings, first moving sky-bridge, and ledge vaults.',
    worldWidth: 4400,
    worldHeight: 760,
    voidY: 910,
    duration: 115,
    parTime: 52,
    districtNames: ['Old Stah Terraces', 'Awning Run', 'Beacon Overlook'],
    palette: PALETTES.sunset,
    spawnX: 160,
    spawnY: 440,
    platforms: [
      { id: 'l1-p1', x: 40, y: 490, w: 460, h: 270, style: 'stah', color: '#C77A4A', hasDish: true, hasPlant: true, hasLaundry: true },
      { id: 'l1-a1', x: 550, y: 475, w: 110, h: 22, style: 'awning', color: '#E11D48', bounceVel: -725 },
      { id: 'l1-p2', x: 715, y: 390, w: 280, h: 370, style: 'stah', color: '#B86A3D', hasPlant: true },
      { id: 'l1-b1', x: 1065, y: 435, w: 140, h: 24, style: 'balcony', color: '#38BDF8', motion: { axis: 'y', amp: 45, speed: 1.7, phase: 0 } },
      { id: 'l1-p3', x: 1270, y: 365, w: 310, h: 395, style: 'stah', color: '#CC8152', hasDish: true, hasLaundry: true },
      { id: 'l1-p4', x: 1645, y: 485, w: 295, h: 275, style: 'neon', color: '#3D2E5E', hasNeonSign: 'cyan' },
      { id: 'l1-br1', x: 1715, y: 315, w: 155, h: 22, style: 'bridge', color: '#38BDF8' },
      { id: 'l1-a2', x: 2000, y: 470, w: 108, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -755 },
      { id: 'l1-p5', x: 2170, y: 370, w: 320, h: 390, style: 'neon', color: '#462B54', hasNeonSign: 'pink', hasPlant: true },
      { id: 'l1-w1', x: 2560, y: 230, w: 58, h: 530, style: 'wall', color: '#8C4E3C', solidWall: true },
      { id: 'l1-p6', x: 2700, y: 420, w: 330, h: 340, style: 'stah', color: '#BA6D43', hasDish: true, hasLaundry: true },
      { id: 'l1-b2', x: 3095, y: 360, w: 135, h: 22, style: 'balcony', color: '#F59E0B', motion: { axis: 'x', amp: 45, speed: 1.8, phase: 0.4 } },
      { id: 'l1-a3', x: 3305, y: 445, w: 105, h: 22, style: 'awning', color: '#E11D48', bounceVel: -765 },
      { id: 'l1-p7', x: 3475, y: 330, w: 280, h: 430, style: 'neon', color: '#3B2856', hasNeonSign: 'amber', hasPlant: true },
      { id: 'l1-b3', x: 3820, y: 285, w: 135, h: 22, style: 'bridge', color: '#38BDF8', vanish: { period: 3.4, duty: 0.72, phase: 0.2 } },
      { id: 'l1-p8', x: 4020, y: 250, w: 320, h: 510, style: 'neon', color: '#2F264F', hasNeonSign: 'amber', hasDish: true, hasPlant: true },
    ],
    checkpoints: [
      { id: 'l1-cp1', x: 1410, y: 365, label: 'Mid Stah' },
      { id: 'l1-cp2', x: 2850, y: 420, label: 'East Wall' },
    ],
    echoes: [
      { id: 'l1-e01', x: 320, y: 435, district: 1 },
      { id: 'l1-e02', x: 605, y: 320, district: 1 },
      { id: 'l1-e03', x: 855, y: 335, district: 1 },
      { id: 'l1-e04', x: 1135, y: 345, district: 1 },
      { id: 'l1-e05', x: 1500, y: 310, district: 2 },
      { id: 'l1-e06', x: 1792, y: 260, district: 2 },
      { id: 'l1-e07', x: 2054, y: 310, district: 2 },
      { id: 'l1-e08', x: 2330, y: 315, district: 2 },
      { id: 'l1-e09', x: 2589, y: 175, district: 3 },
      { id: 'l1-e10', x: 3162, y: 305, district: 3 },
      { id: 'l1-e11', x: 3615, y: 275, district: 3 },
      { id: 'l1-e12', x: 4180, y: 195, district: 3 },
    ],
    hazards: [
      { id: 'l1-d1', kind: 'sweeper', originX: 855, originY: 280, r: 19, range: 105, speed: 1.55, phase: 0 },
      { id: 'l1-d2', kind: 'bobber', originX: 1610, originY: 365, r: 18, range: 85, speed: 2.0, phase: 1.1 },
      { id: 'l1-p1', kind: 'pulse', originX: 1860, originY: 455, r: 17, range: 0, speed: 2.6, phase: 0.4 },
      { id: 'l1-d3', kind: 'sweeper', originX: 2330, originY: 255, r: 20, range: 115, speed: 1.9, phase: 2.0 },
      { id: 'l1-d4', kind: 'spinner', originX: 3615, originY: 260, r: 15, range: 64, speed: 1.65, phase: 0.2 },
    ],
    hazardZones: [
      { id: 'l1-hz1', x: 2300, y: 356, w: 68, h: 14, kind: 'static' },
    ],
  },

  // ================= LEVEL 2: Medina Market Vaults =================
  {
    id: 'medina-vaults',
    index: 1,
    name: 'Medina Market Vaults',
    city: 'Marrakech',
    difficulty: 'Easy',
    description: 'Chained market awnings, moving lifts, static rooftop strips, and fast mantles.',
    worldWidth: 4900,
    worldHeight: 760,
    voidY: 910,
    duration: 120,
    parTime: 58,
    districtNames: ['Spice Souk Roofs', 'Awning Express', 'Koutoubia Line'],
    palette: PALETTES.crimson,
    spawnX: 140,
    spawnY: 440,
    platforms: [
      { id: 'l2-p1', x: 30, y: 490, w: 380, h: 270, style: 'stah', color: '#B55242', hasDish: true, hasPlant: true },
      { id: 'l2-a1', x: 465, y: 485, w: 102, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -745 },
      { id: 'l2-a2', x: 640, y: 430, w: 102, h: 22, style: 'awning', color: '#E11D48', bounceVel: -765 },
      { id: 'l2-p2', x: 810, y: 315, w: 280, h: 445, style: 'stah', color: '#A3483A', hasLaundry: true },
      { id: 'l2-b1', x: 1155, y: 385, w: 125, h: 22, style: 'balcony', color: '#F59E0B', motion: { axis: 'y', amp: 52, speed: 2.0, phase: 0 } },
      { id: 'l2-b2', x: 1355, y: 345, w: 125, h: 22, style: 'bridge', color: '#F43F5E', vanish: { period: 3.1, duty: 0.68, phase: 0.5 } },
      { id: 'l2-p3', x: 1545, y: 375, w: 340, h: 385, style: 'stah', color: '#C25F46', hasDish: true, hasPlant: true },
      { id: 'l2-a3', x: 1945, y: 455, w: 100, h: 22, style: 'awning', color: '#38BDF8', bounceVel: -775 },
      { id: 'l2-p4', x: 2110, y: 295, w: 260, h: 465, style: 'neon', color: '#4E223D', hasNeonSign: 'pink' },
      { id: 'l2-a4', x: 2435, y: 465, w: 100, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -795 },
      { id: 'l2-p5', x: 2600, y: 365, w: 330, h: 395, style: 'stah', color: '#A84A3A', hasLaundry: true },
      { id: 'l2-w1', x: 2995, y: 230, w: 56, h: 530, style: 'wall', color: '#7A302E', solidWall: true },
      { id: 'l2-b3', x: 3125, y: 325, w: 130, h: 22, style: 'balcony', color: '#F59E0B', motion: { axis: 'x', amp: 52, speed: 2.1, phase: 1.0 } },
      { id: 'l2-p6', x: 3325, y: 385, w: 320, h: 375, style: 'neon', color: '#4B2340', hasNeonSign: 'amber', hasDish: true },
      { id: 'l2-a5', x: 3710, y: 460, w: 100, h: 22, style: 'awning', color: '#E11D48', bounceVel: -765 },
      { id: 'l2-b4', x: 3880, y: 300, w: 145, h: 22, style: 'bridge', color: '#38BDF8', vanish: { period: 2.9, duty: 0.65, phase: 1.1 } },
      { id: 'l2-a6', x: 4105, y: 430, w: 100, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -785 },
      { id: 'l2-p7', x: 4270, y: 280, w: 230, h: 480, style: 'stah', color: '#B55242', hasPlant: true },
      { id: 'l2-p8', x: 4555, y: 235, w: 290, h: 525, style: 'neon', color: '#3A1935', hasNeonSign: 'amber', hasDish: true },
    ],
    checkpoints: [
      { id: 'l2-cp1', x: 1710, y: 375, label: 'Mid Souk' },
      { id: 'l2-cp2', x: 3480, y: 385, label: 'Arch Terrace' },
    ],
    echoes: [
      { id: 'l2-e01', x: 300, y: 435, district: 1 },
      { id: 'l2-e02', x: 516, y: 315, district: 1 },
      { id: 'l2-e03', x: 691, y: 260, district: 1 },
      { id: 'l2-e04', x: 950, y: 260, district: 1 },
      { id: 'l2-e05', x: 1218, y: 315, district: 1 },
      { id: 'l2-e06', x: 1418, y: 290, district: 2 },
      { id: 'l2-e07', x: 1995, y: 290, district: 2 },
      { id: 'l2-e08', x: 2240, y: 240, district: 2 },
      { id: 'l2-e09', x: 2485, y: 280, district: 2 },
      { id: 'l2-e10', x: 3023, y: 175, district: 2 },
      { id: 'l2-e11', x: 3760, y: 290, district: 3 },
      { id: 'l2-e12', x: 3952, y: 245, district: 3 },
      { id: 'l2-e13', x: 4385, y: 225, district: 3 },
      { id: 'l2-e14', x: 4700, y: 180, district: 3 },
    ],
    hazards: [
      { id: 'l2-d1', kind: 'sweeper', originX: 950, originY: 205, r: 19, range: 110, speed: 1.85, phase: 0.2 },
      { id: 'l2-d2', kind: 'bobber', originX: 1300, originY: 295, r: 18, range: 85, speed: 2.25, phase: 1.0 },
      { id: 'l2-p1', kind: 'pulse', originX: 1790, originY: 342, r: 17, range: 0, speed: 2.8, phase: 0 },
      { id: 'l2-d3', kind: 'spinner', originX: 2240, originY: 230, r: 15, range: 68, speed: 1.9, phase: 0.5 },
      { id: 'l2-d4', kind: 'bobber', originX: 2930, originY: 280, r: 18, range: 95, speed: 2.35, phase: 0.6 },
      { id: 'l2-p2', kind: 'pulse', originX: 3560, originY: 352, r: 18, range: 0, speed: 3.1, phase: 1.5 },
      { id: 'l2-d5', kind: 'spinner', originX: 4385, originY: 200, r: 15, range: 70, speed: 2.1, phase: 0.7 },
    ],
    hazardZones: [
      { id: 'l2-hz1', x: 920, y: 301, w: 66, h: 14, kind: 'static' },
      { id: 'l2-hz2', x: 2740, y: 351, w: 72, h: 14, kind: 'spikes' },
    ],
  },

  // ================= LEVEL 3: Blue Alley Chimneys =================
  {
    id: 'blue-chimneys',
    index: 2,
    name: 'Blue Alley Chimneys',
    city: 'Chefchaouen',
    difficulty: 'Medium',
    description: 'Precision wall-jump chimneys, oscillating shafts, and narrow indigo sky bridges.',
    worldWidth: 5200,
    worldHeight: 760,
    voidY: 920,
    duration: 125,
    parTime: 64,
    districtNames: ['Indigo Steps', 'Twin Chimneys', 'Cloud Kasbah'],
    palette: PALETTES.indigo,
    spawnX: 140,
    spawnY: 450,
    platforms: [
      { id: 'l3-p1', x: 30, y: 500, w: 360, h: 260, style: 'neon', color: '#2B5B9E', hasPlant: true, hasLaundry: true },
      { id: 'l3-w1', x: 465, y: 240, w: 54, h: 520, style: 'wall', color: '#1F487E', solidWall: true },
      { id: 'l3-w2', x: 660, y: 170, w: 54, h: 500, style: 'wall', color: '#2B62A8', solidWall: true },
      { id: 'l3-p2', x: 790, y: 310, w: 290, h: 450, style: 'neon', color: '#244F8C', hasDish: true },
      { id: 'l3-b1', x: 1150, y: 375, w: 120, h: 22, style: 'bridge', color: '#7DD3FC', motion: { axis: 'y', amp: 58, speed: 2.2, phase: 0.4 } },
      { id: 'l3-p3', x: 1350, y: 425, w: 320, h: 335, style: 'neon', color: '#1F487E', hasNeonSign: 'cyan' },
      { id: 'l3-w3', x: 1750, y: 185, w: 54, h: 575, style: 'wall', color: '#2563EB', solidWall: true },
      { id: 'l3-w4', x: 1965, y: 140, w: 54, h: 540, style: 'wall', color: '#1D4ED8', solidWall: true },
      { id: 'l3-p4', x: 2110, y: 295, w: 290, h: 465, style: 'neon', color: '#22497F', hasPlant: true, hasLaundry: true },
      { id: 'l3-a1', x: 2470, y: 475, w: 98, h: 22, style: 'awning', color: '#38BDF8', bounceVel: -770 },
      { id: 'l3-b2', x: 2635, y: 320, w: 125, h: 22, style: 'balcony', color: '#F59E0B', vanish: { period: 2.8, duty: 0.62, phase: 0 } },
      { id: 'l3-p5', x: 2850, y: 365, w: 340, h: 395, style: 'neon', color: '#2B5B9E', hasDish: true },
      { id: 'l3-w5', x: 3265, y: 225, w: 54, h: 535, style: 'wall', color: '#1E3A8A', solidWall: true },
      { id: 'l3-w6', x: 3465, y: 155, w: 54, h: 505, style: 'wall', color: '#3B82F6', solidWall: true },
      { id: 'l3-p6', x: 3605, y: 290, w: 260, h: 470, style: 'neon', color: '#22497F', hasNeonSign: 'cyan' },
      { id: 'l3-b3', x: 3935, y: 345, w: 120, h: 22, style: 'bridge', color: '#38BDF8', motion: { axis: 'x', amp: 58, speed: 2.35, phase: 0.8 } },
      { id: 'l3-p7', x: 4145, y: 380, w: 310, h: 380, style: 'neon', color: '#1F487E', hasPlant: true },
      { id: 'l3-a2', x: 4520, y: 455, w: 98, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -810 },
      { id: 'l3-p8', x: 4695, y: 245, w: 430, h: 515, style: 'neon', color: '#1E3A8A', hasNeonSign: 'amber', hasDish: true },
    ],
    checkpoints: [
      { id: 'l3-cp1', x: 1510, y: 425, label: 'Alley Gate' },
      { id: 'l3-cp2', x: 3020, y: 365, label: 'Mid Chimney' },
      { id: 'l3-cp3', x: 4300, y: 380, label: 'Summit Base' },
    ],
    echoes: [
      { id: 'l3-e01', x: 280, y: 445, district: 1 },
      { id: 'l3-e02', x: 585, y: 330, district: 1 },
      { id: 'l3-e03', x: 687, y: 120, district: 1 },
      { id: 'l3-e04', x: 935, y: 255, district: 1 },
      { id: 'l3-e05', x: 1210, y: 305, district: 1 },
      { id: 'l3-e06', x: 1885, y: 280, district: 2 },
      { id: 'l3-e07', x: 1992, y: 90, district: 2 },
      { id: 'l3-e08', x: 2255, y: 240, district: 2 },
      { id: 'l3-e09', x: 2698, y: 265, district: 2 },
      { id: 'l3-e10', x: 3390, y: 270, district: 2 },
      { id: 'l3-e11', x: 3735, y: 235, district: 3 },
      { id: 'l3-e12', x: 3995, y: 290, district: 3 },
      { id: 'l3-e13', x: 4569, y: 270, district: 3 },
      { id: 'l3-e14', x: 4920, y: 190, district: 3 },
    ],
    hazards: [
      { id: 'l3-d1', kind: 'bobber', originX: 590, originY: 270, r: 17, range: 75, speed: 2.2, phase: 0 },
      { id: 'l3-d2', kind: 'sweeper', originX: 935, originY: 205, r: 19, range: 110, speed: 1.95, phase: 1.0 },
      { id: 'l3-d3', kind: 'spinner', originX: 1620, originY: 365, r: 15, range: 70, speed: 2.1, phase: 0.4 },
      { id: 'l3-p1', kind: 'pulse', originX: 2255, originY: 262, r: 18, range: 0, speed: 2.9, phase: 1.3 },
      { id: 'l3-d4', kind: 'sweeper', originX: 3020, originY: 260, r: 20, range: 115, speed: 2.2, phase: 2.1 },
      { id: 'l3-d5', kind: 'bobber', originX: 3390, originY: 220, r: 17, range: 80, speed: 2.5, phase: 0.9 },
      { id: 'l3-d6', kind: 'spinner', originX: 4300, originY: 315, r: 16, range: 74, speed: 2.25, phase: 1.7 },
      { id: 'l3-p2', kind: 'pulse', originX: 4820, originY: 212, r: 18, range: 0, speed: 3.1, phase: 0.3 },
    ],
    hazardZones: [
      { id: 'l3-hz1', x: 960, y: 296, w: 68, h: 14, kind: 'static' },
      { id: 'l3-hz2', x: 2210, y: 281, w: 74, h: 14, kind: 'spikes' },
      { id: 'l3-hz3', x: 3720, y: 276, w: 72, h: 14, kind: 'static' },
    ],
  },

  // ================= LEVEL 4: Neon Zanqa Drift =================
  {
    id: 'neon-zanqa',
    index: 3,
    name: 'Neon Zanqa Drift',
    city: 'Rabat',
    difficulty: 'Medium',
    description: 'High-speed night-dusk gauntlet with timed neon bridges, spinners, and static strips.',
    worldWidth: 5600,
    worldHeight: 760,
    voidY: 920,
    duration: 132,
    parTime: 68,
    districtNames: ['Arcade Strip', 'Static Alley', 'Magenta Tower'],
    palette: PALETTES.neon,
    spawnX: 140,
    spawnY: 450,
    platforms: [
      { id: 'l4-p1', x: 30, y: 500, w: 360, h: 260, style: 'neon', color: '#331D54', hasNeonSign: 'cyan' },
      { id: 'l4-b1', x: 460, y: 450, w: 120, h: 22, style: 'bridge', color: '#38BDF8', vanish: { period: 2.7, duty: 0.62, phase: 0 } },
      { id: 'l4-p2', x: 655, y: 395, w: 290, h: 365, style: 'neon', color: '#46215E', hasNeonSign: 'pink' },
      { id: 'l4-a1', x: 1015, y: 475, w: 94, h: 22, style: 'awning', color: '#F43F5E', bounceVel: -765 },
      { id: 'l4-b2', x: 1180, y: 315, w: 125, h: 22, style: 'bridge', color: '#F59E0B', motion: { axis: 'x', amp: 52, speed: 2.35, phase: 0.2 } },
      { id: 'l4-p3', x: 1385, y: 380, w: 330, h: 380, style: 'neon', color: '#381B52', hasNeonSign: 'amber', hasDish: true },
      { id: 'l4-w1', x: 1790, y: 205, w: 52, h: 555, style: 'wall', color: '#581C87', solidWall: true },
      { id: 'l4-b3', x: 1920, y: 350, w: 115, h: 22, style: 'balcony', color: '#F43F5E', motion: { axis: 'y', amp: 60, speed: 2.4, phase: 0.8 } },
      { id: 'l4-p4', x: 2115, y: 410, w: 300, h: 350, style: 'neon', color: '#2F1948', hasNeonSign: 'cyan', hasPlant: true },
      { id: 'l4-a2', x: 2485, y: 475, w: 94, h: 22, style: 'awning', color: '#38BDF8', bounceVel: -785 },
      { id: 'l4-p5', x: 2645, y: 325, w: 340, h: 435, style: 'neon', color: '#4A1D56', hasNeonSign: 'pink' },
      { id: 'l4-b4', x: 3060, y: 390, w: 115, h: 22, style: 'bridge', color: '#F43F5E', vanish: { period: 2.5, duty: 0.6, phase: 0.7 } },
      { id: 'l4-w2', x: 3260, y: 210, w: 52, h: 550, style: 'wall', color: '#6D28D9', solidWall: true },
      { id: 'l4-w3', x: 3465, y: 160, w: 52, h: 510, style: 'wall', color: '#A21CAF', solidWall: true },
      { id: 'l4-p6', x: 3595, y: 315, w: 330, h: 445, style: 'neon', color: '#331D54', hasNeonSign: 'amber', hasDish: true },
      { id: 'l4-b5', x: 4000, y: 365, w: 110, h: 22, style: 'balcony', color: '#38BDF8', motion: { axis: 'y', amp: 65, speed: 2.6, phase: 0.2 } },
      { id: 'l4-a3', x: 4200, y: 460, w: 94, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -795 },
      { id: 'l4-p7', x: 4360, y: 310, w: 310, h: 450, style: 'neon', color: '#46215E', hasNeonSign: 'pink' },
      { id: 'l4-b6', x: 4745, y: 270, w: 120, h: 22, style: 'bridge', color: '#38BDF8', vanish: { period: 2.4, duty: 0.58, phase: 1.0 } },
      { id: 'l4-p8', x: 4960, y: 235, w: 520, h: 525, style: 'neon', color: '#2B1345', hasNeonSign: 'cyan', hasDish: true, hasPlant: true },
    ],
    checkpoints: [
      { id: 'l4-cp1', x: 1550, y: 380, label: 'Arcade Hub' },
      { id: 'l4-cp2', x: 2815, y: 325, label: 'Static Gate' },
      { id: 'l4-cp3', x: 4510, y: 310, label: 'Magenta Deck' },
    ],
    echoes: [
      { id: 'l4-e01', x: 260, y: 445, district: 1 },
      { id: 'l4-e02', x: 520, y: 395, district: 1 },
      { id: 'l4-e03', x: 800, y: 340, district: 1 },
      { id: 'l4-e04', x: 1062, y: 300, district: 1 },
      { id: 'l4-e05', x: 1242, y: 260, district: 1 },
      { id: 'l4-e06', x: 1816, y: 155, district: 2 },
      { id: 'l4-e07', x: 1978, y: 295, district: 2 },
      { id: 'l4-e08', x: 2265, y: 355, district: 2 },
      { id: 'l4-e09', x: 2532, y: 290, district: 2 },
      { id: 'l4-e10', x: 2900, y: 270, district: 2 },
      { id: 'l4-e11', x: 3118, y: 335, district: 2 },
      { id: 'l4-e12', x: 3390, y: 255, district: 3 },
      { id: 'l4-e13', x: 3760, y: 260, district: 3 },
      { id: 'l4-e14', x: 4055, y: 310, district: 3 },
      { id: 'l4-e15', x: 4805, y: 215, district: 3 },
      { id: 'l4-e16', x: 5260, y: 180, district: 3 },
    ],
    hazards: [
      { id: 'l4-d1', kind: 'sweeper', originX: 800, originY: 285, r: 20, range: 115, speed: 2.1, phase: 0 },
      { id: 'l4-p1', kind: 'pulse', originX: 1480, originY: 348, r: 18, range: 0, speed: 3.1, phase: 0.4 },
      { id: 'l4-d2', kind: 'spinner', originX: 1715, originY: 290, r: 16, range: 72, speed: 2.3, phase: 1.1 },
      { id: 'l4-p2', kind: 'pulse', originX: 2265, originY: 378, r: 18, range: 0, speed: 3.2, phase: 1.8 },
      { id: 'l4-d3', kind: 'sweeper', originX: 2765, originY: 220, r: 21, range: 125, speed: 2.3, phase: 0.7 },
      { id: 'l4-d4', kind: 'bobber', originX: 3385, originY: 225, r: 18, range: 88, speed: 2.6, phase: 2.0 },
      { id: 'l4-d5', kind: 'spinner', originX: 3760, originY: 248, r: 16, range: 78, speed: 2.45, phase: 0.9 },
      { id: 'l4-d6', kind: 'sweeper', originX: 4515, originY: 205, r: 21, range: 120, speed: 2.4, phase: 1.4 },
      { id: 'l4-d7', kind: 'spinner', originX: 5150, originY: 168, r: 16, range: 80, speed: 2.5, phase: 0.2 },
    ],
    hazardZones: [
      { id: 'l4-hz1', x: 760, y: 381, w: 72, h: 14, kind: 'static' },
      { id: 'l4-hz2', x: 2230, y: 396, w: 78, h: 14, kind: 'spikes' },
      { id: 'l4-hz3', x: 3730, y: 301, w: 76, h: 14, kind: 'static' },
      { id: 'l4-hz4', x: 5080, y: 221, w: 80, h: 14, kind: 'static' },
    ],
  },

  // ================= LEVEL 5: Harbor Crane Crossing =================
  {
    id: 'harbor-crossing',
    index: 4,
    name: 'Harbor Crane Crossing',
    city: 'Tangier',
    difficulty: 'Hard',
    description: 'High-altitude sky bridges, long dash gaps, swinging gantries, and rotating crane bars.',
    worldWidth: 6100,
    worldHeight: 760,
    voidY: 930,
    duration: 140,
    parTime: 74,
    districtNames: ['Port Warehouses', 'Crane Gantry', 'Lighthouse Spire'],
    palette: PALETTES.harbor,
    spawnX: 130,
    spawnY: 450,
    platforms: [
      { id: 'l5-p1', x: 30, y: 500, w: 340, h: 260, style: 'stah', color: '#8C6D56', hasDish: true },
      { id: 'l5-b1', x: 465, y: 455, w: 105, h: 22, style: 'bridge', color: '#F59E0B', motion: { axis: 'y', amp: 60, speed: 2.4, phase: 0 } },
      { id: 'l5-b2', x: 675, y: 395, w: 105, h: 22, style: 'bridge', color: '#38BDF8', vanish: { period: 2.4, duty: 0.58, phase: 0.4 } },
      { id: 'l5-p2', x: 870, y: 350, w: 280, h: 410, style: 'neon', color: '#2F465E', hasNeonSign: 'amber' },
      { id: 'l5-a1', x: 1230, y: 470, w: 88, h: 22, style: 'awning', color: '#E11D48', bounceVel: -795 },
      { id: 'l5-w1', x: 1405, y: 195, w: 50, h: 565, style: 'wall', color: '#334E68', solidWall: true },
      { id: 'l5-b3', x: 1545, y: 295, w: 118, h: 22, style: 'bridge', color: '#F59E0B', motion: { axis: 'x', amp: 56, speed: 2.5, phase: 1.0 } },
      { id: 'l5-p3', x: 1755, y: 370, w: 330, h: 390, style: 'stah', color: '#7D604C', hasLaundry: true },
      { id: 'l5-b4', x: 2185, y: 340, w: 102, h: 22, style: 'bridge', color: '#38BDF8', vanish: { period: 2.3, duty: 0.56, phase: 0.2 } },
      { id: 'l5-a2', x: 2390, y: 465, w: 88, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -815 },
      { id: 'l5-b5', x: 2575, y: 285, w: 112, h: 22, style: 'bridge', color: '#F43F5E', motion: { axis: 'y', amp: 65, speed: 2.6, phase: 0.5 } },
      { id: 'l5-p4', x: 2780, y: 345, w: 330, h: 415, style: 'neon', color: '#243B53', hasNeonSign: 'cyan', hasDish: true },
      { id: 'l5-w2', x: 3195, y: 190, w: 52, h: 570, style: 'wall', color: '#1E3A5F', solidWall: true },
      { id: 'l5-w3', x: 3410, y: 150, w: 52, h: 520, style: 'wall', color: '#3B5978', solidWall: true },
      { id: 'l5-p5', x: 3550, y: 300, w: 280, h: 460, style: 'stah', color: '#8C6D56', hasPlant: true },
      { id: 'l5-b6', x: 3930, y: 370, w: 102, h: 22, style: 'bridge', color: '#F59E0B', vanish: { period: 2.2, duty: 0.55, phase: 0.9 } },
      { id: 'l5-a3', x: 4130, y: 470, w: 88, h: 22, style: 'awning', color: '#E11D48', bounceVel: -805 },
      { id: 'l5-p6', x: 4305, y: 330, w: 320, h: 430, style: 'neon', color: '#2F465E', hasNeonSign: 'amber', hasDish: true },
      { id: 'l5-b7', x: 4725, y: 295, w: 100, h: 22, style: 'bridge', color: '#38BDF8', motion: { axis: 'x', amp: 58, speed: 2.65, phase: 0.3 } },
      { id: 'l5-b8', x: 4935, y: 255, w: 100, h: 22, style: 'bridge', color: '#F43F5E', vanish: { period: 2.1, duty: 0.54, phase: 1.0 } },
      { id: 'l5-w4', x: 5135, y: 165, w: 52, h: 595, style: 'wall', color: '#334E68', solidWall: true },
      { id: 'l5-p7', x: 5275, y: 235, w: 720, h: 525, style: 'neon', color: '#1E3A5F', hasNeonSign: 'amber', hasDish: true, hasPlant: true },
    ],
    checkpoints: [
      { id: 'l5-cp1', x: 1920, y: 370, label: 'Pier Mid' },
      { id: 'l5-cp2', x: 2945, y: 345, label: 'Crane Deck' },
      { id: 'l5-cp3', x: 4465, y: 330, label: 'Breakwater' },
    ],
    echoes: [
      { id: 'l5-e01', x: 250, y: 445, district: 1 },
      { id: 'l5-e02', x: 517, y: 390, district: 1 },
      { id: 'l5-e03', x: 727, y: 340, district: 1 },
      { id: 'l5-e04', x: 1010, y: 295, district: 1 },
      { id: 'l5-e05', x: 1274, y: 280, district: 1 },
      { id: 'l5-e06', x: 1604, y: 240, district: 2 },
      { id: 'l5-e07', x: 2236, y: 285, district: 2 },
      { id: 'l5-e08', x: 2631, y: 230, district: 2 },
      { id: 'l5-e09', x: 3000, y: 290, district: 2 },
      { id: 'l5-e10', x: 3325, y: 245, district: 2 },
      { id: 'l5-e11', x: 3690, y: 245, district: 3 },
      { id: 'l5-e12', x: 3981, y: 315, district: 3 },
      { id: 'l5-e13', x: 4174, y: 280, district: 3 },
      { id: 'l5-e14', x: 4775, y: 240, district: 3 },
      { id: 'l5-e15', x: 5161, y: 115, district: 3 },
      { id: 'l5-e16', x: 5760, y: 180, district: 3 },
    ],
    hazards: [
      { id: 'l5-d1', kind: 'sweeper', originX: 725, originY: 280, r: 19, range: 115, speed: 2.25, phase: 0 },
      { id: 'l5-d2', kind: 'bobber', originX: 1185, originY: 310, r: 18, range: 95, speed: 2.5, phase: 1.0 },
      { id: 'l5-p1', kind: 'pulse', originX: 1860, originY: 338, r: 18, range: 0, speed: 3.3, phase: 0.4 },
      { id: 'l5-d3', kind: 'spinner', originX: 2560, originY: 215, r: 16, range: 82, speed: 2.55, phase: 2.1 },
      { id: 'l5-p2', kind: 'pulse', originX: 2960, originY: 312, r: 18, range: 0, speed: 3.2, phase: 1.5 },
      { id: 'l5-d4', kind: 'bobber', originX: 3330, originY: 230, r: 18, range: 90, speed: 2.7, phase: 0.6 },
      { id: 'l5-d5', kind: 'spinner', originX: 4465, originY: 265, r: 17, range: 82, speed: 2.65, phase: 1.2 },
      { id: 'l5-d6', kind: 'bobber', originX: 4865, originY: 210, r: 18, range: 85, speed: 2.6, phase: 0.3 },
      { id: 'l5-d7', kind: 'sweeper', originX: 5580, originY: 140, r: 22, range: 145, speed: 2.55, phase: 1.8 },
    ],
    hazardZones: [
      { id: 'l5-hz1', x: 960, y: 336, w: 80, h: 14, kind: 'static' },
      { id: 'l5-hz2', x: 1825, y: 356, w: 72, h: 14, kind: 'spikes' },
      { id: 'l5-hz3', x: 3630, y: 286, w: 78, h: 14, kind: 'static' },
      { id: 'l5-hz4', x: 5400, y: 221, w: 92, h: 14, kind: 'spikes' },
    ],
  },

  // ================= LEVEL 6: Kasbah Signal Summit =================
  {
    id: 'kasbah-summit',
    index: 5,
    name: 'Kasbah Signal Summit',
    city: 'Atlas Dusk',
    difficulty: 'Expert',
    description: 'Steep wall-jump shafts, blinking bridges, twin spinners, and tight awning chains.',
    worldWidth: 6600,
    worldHeight: 760,
    voidY: 940,
    duration: 150,
    parTime: 82,
    districtNames: ['Lower Ramparts', 'Signal Shafts', 'Crown Spire'],
    palette: PALETTES.summit,
    spawnX: 130,
    spawnY: 450,
    platforms: [
      { id: 'l6-p1', x: 30, y: 500, w: 340, h: 260, style: 'neon', color: '#3B1B4A', hasNeonSign: 'amber', hasPlant: true },
      { id: 'l6-a1', x: 450, y: 485, w: 88, h: 22, style: 'awning', color: '#F43F5E', bounceVel: -785 },
      { id: 'l6-w1', x: 625, y: 205, w: 50, h: 555, style: 'wall', color: '#6B21A8', solidWall: true },
      { id: 'l6-w2', x: 830, y: 155, w: 50, h: 515, style: 'wall', color: '#9D174D', solidWall: true },
      { id: 'l6-p2', x: 965, y: 315, w: 280, h: 445, style: 'neon', color: '#2F1948', hasNeonSign: 'cyan' },
      { id: 'l6-b1', x: 1340, y: 370, w: 98, h: 22, style: 'bridge', color: '#F59E0B', motion: { axis: 'y', amp: 68, speed: 2.6, phase: 0 } },
      { id: 'l6-a2', x: 1545, y: 465, w: 86, h: 22, style: 'awning', color: '#38BDF8', bounceVel: -815 },
      { id: 'l6-p3', x: 1720, y: 300, w: 310, h: 460, style: 'stah', color: '#9D4E3B', hasDish: true, hasLaundry: true },
      { id: 'l6-b2', x: 2130, y: 365, w: 98, h: 22, style: 'balcony', color: '#F43F5E', vanish: { period: 2.2, duty: 0.54, phase: 0.2 } },
      { id: 'l6-b3', x: 2335, y: 310, w: 98, h: 22, style: 'bridge', color: '#38BDF8', motion: { axis: 'x', amp: 60, speed: 2.7, phase: 0.9 } },
      { id: 'l6-p4', x: 2525, y: 345, w: 320, h: 415, style: 'neon', color: '#4A1D56', hasNeonSign: 'pink' },
      { id: 'l6-w3', x: 2930, y: 190, w: 50, h: 570, style: 'wall', color: '#701A75', solidWall: true },
      { id: 'l6-w4', x: 3140, y: 140, w: 50, h: 510, style: 'wall', color: '#B45309', solidWall: true },
      { id: 'l6-a3', x: 3280, y: 455, w: 88, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -825 },
      { id: 'l6-p5', x: 3460, y: 290, w: 310, h: 470, style: 'neon', color: '#351742', hasNeonSign: 'amber', hasDish: true },
      { id: 'l6-b4', x: 3870, y: 350, w: 98, h: 22, style: 'bridge', color: '#38BDF8', vanish: { period: 2.0, duty: 0.52, phase: 0.4 } },
      { id: 'l6-b5', x: 4080, y: 295, w: 98, h: 22, style: 'bridge', color: '#F43F5E', motion: { axis: 'y', amp: 70, speed: 2.8, phase: 1.2 } },
      { id: 'l6-p6', x: 4270, y: 335, w: 330, h: 425, style: 'stah', color: '#8C4332', hasLaundry: true, hasPlant: true },
      { id: 'l6-w5', x: 4685, y: 185, w: 50, h: 575, style: 'wall', color: '#6B21A8', solidWall: true },
      { id: 'l6-w6', x: 4895, y: 140, w: 50, h: 520, style: 'wall', color: '#9D174D', solidWall: true },
      { id: 'l6-a4', x: 5035, y: 440, w: 88, h: 22, style: 'awning', color: '#E11D48', bounceVel: -830 },
      { id: 'l6-b6', x: 5235, y: 265, w: 105, h: 22, style: 'bridge', color: '#F59E0B', vanish: { period: 2.0, duty: 0.52, phase: 0.8 } },
      { id: 'l6-p7', x: 5440, y: 295, w: 280, h: 465, style: 'neon', color: '#2F1948', hasNeonSign: 'cyan' },
      { id: 'l6-a5', x: 5805, y: 410, w: 88, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -825 },
      { id: 'l6-p8', x: 5985, y: 220, w: 540, h: 540, style: 'neon', color: '#261032', hasNeonSign: 'amber', hasDish: true, hasPlant: true },
    ],
    checkpoints: [
      { id: 'l6-cp1', x: 1875, y: 300, label: 'West Bastion' },
      { id: 'l6-cp2', x: 3615, y: 290, label: 'Shaft Crown' },
      { id: 'l6-cp3', x: 4435, y: 335, label: 'Final Ascent' },
    ],
    echoes: [
      { id: 'l6-e01', x: 240, y: 445, district: 1 },
      { id: 'l6-e02', x: 494, y: 285, district: 1 },
      { id: 'l6-e03', x: 745, y: 240, district: 1 },
      { id: 'l6-e04', x: 1105, y: 260, district: 1 },
      { id: 'l6-e05', x: 1389, y: 315, district: 1 },
      { id: 'l6-e06', x: 1588, y: 260, district: 1 },
      { id: 'l6-e07', x: 1930, y: 245, district: 2 },
      { id: 'l6-e08', x: 2179, y: 310, district: 2 },
      { id: 'l6-e09', x: 2384, y: 255, district: 2 },
      { id: 'l6-e10', x: 2685, y: 290, district: 2 },
      { id: 'l6-e11', x: 3055, y: 230, district: 2 },
      { id: 'l6-e12', x: 3324, y: 245, district: 2 },
      { id: 'l6-e13', x: 3919, y: 295, district: 3 },
      { id: 'l6-e14', x: 4129, y: 240, district: 3 },
      { id: 'l6-e15', x: 4805, y: 215, district: 3 },
      { id: 'l6-e16', x: 5287, y: 210, district: 3 },
      { id: 'l6-e17', x: 5580, y: 240, district: 3 },
      { id: 'l6-e18', x: 6320, y: 165, district: 3 },
    ],
    hazards: [
      { id: 'l6-d1', kind: 'bobber', originX: 750, originY: 225, r: 18, range: 85, speed: 2.55, phase: 0 },
      { id: 'l6-d2', kind: 'spinner', originX: 1105, originY: 255, r: 16, range: 82, speed: 2.5, phase: 1.0 },
      { id: 'l6-p1', kind: 'pulse', originX: 1830, originY: 268, r: 18, range: 0, speed: 3.4, phase: 0.4 },
      { id: 'l6-d3', kind: 'bobber', originX: 2275, originY: 245, r: 18, range: 88, speed: 2.7, phase: 1.6 },
      { id: 'l6-d4', kind: 'spinner', originX: 2685, originY: 280, r: 17, range: 84, speed: 2.7, phase: 0.8 },
      { id: 'l6-d5', kind: 'sweeper', originX: 3060, originY: 200, r: 20, range: 110, speed: 2.45, phase: 2.0 },
      { id: 'l6-d6', kind: 'spinner', originX: 3615, originY: 225, r: 17, range: 85, speed: 2.8, phase: 0.3 },
      { id: 'l6-p3', kind: 'pulse', originX: 4435, originY: 302, r: 18, range: 0, speed: 3.5, phase: 1.2 },
      { id: 'l6-d7', kind: 'bobber', originX: 4815, originY: 220, r: 18, range: 90, speed: 2.75, phase: 0.7 },
      { id: 'l6-d8', kind: 'sweeper', originX: 5580, originY: 185, r: 21, range: 130, speed: 2.55, phase: 1.9 },
      { id: 'l6-d9', kind: 'spinner', originX: 6250, originY: 155, r: 18, range: 90, speed: 2.85, phase: 0.5 },
    ],
    hazardZones: [
      { id: 'l6-hz1', x: 1050, y: 301, w: 80, h: 14, kind: 'static' },
      { id: 'l6-hz2', x: 1930, y: 286, w: 72, h: 14, kind: 'spikes' },
      { id: 'l6-hz3', x: 2645, y: 331, w: 82, h: 14, kind: 'static' },
      { id: 'l6-hz4', x: 4355, y: 321, w: 82, h: 14, kind: 'spikes' },
      { id: 'l6-hz5', x: 6100, y: 206, w: 94, h: 14, kind: 'static' },
    ],
  },

  // ================= LEVEL 7: Static Gauntlet (Hardcore) =================
  {
    id: 'static-gauntlet',
    index: 6,
    name: 'Static Gauntlet',
    city: 'Fes Skyline',
    difficulty: 'Expert',
    description: 'Unforgiving speedrun gauntlet: tiny timed ledges, fast oscillating decks, and dense spinner gates.',
    worldWidth: 7000,
    worldHeight: 760,
    voidY: 940,
    duration: 145,
    parTime: 86,
    districtNames: ['Razor Roofs', 'Flicker Span', 'Storm Bastion'],
    palette: PALETTES.gauntlet,
    spawnX: 120,
    spawnY: 450,
    platforms: [
      { id: 'l7-p1', x: 30, y: 500, w: 300, h: 260, style: 'neon', color: '#38162C', hasNeonSign: 'pink' },
      { id: 'l7-b1', x: 420, y: 450, w: 92, h: 22, style: 'bridge', color: '#F43F5E', vanish: { period: 2.0, duty: 0.52, phase: 0 } },
      { id: 'l7-b2', x: 610, y: 390, w: 92, h: 22, style: 'bridge', color: '#38BDF8', motion: { axis: 'y', amp: 70, speed: 2.8, phase: 0.5 } },
      { id: 'l7-w1', x: 805, y: 175, w: 48, h: 585, style: 'wall', color: '#7F1D1D', solidWall: true },
      { id: 'l7-w2', x: 1005, y: 140, w: 48, h: 530, style: 'wall', color: '#991B1B', solidWall: true },
      { id: 'l7-p2', x: 1145, y: 315, w: 260, h: 445, style: 'neon', color: '#301428', hasNeonSign: 'amber' },
      { id: 'l7-b3', x: 1500, y: 375, w: 88, h: 22, style: 'bridge', color: '#F59E0B', vanish: { period: 1.9, duty: 0.5, phase: 0.3 } },
      { id: 'l7-b4', x: 1690, y: 320, w: 96, h: 22, style: 'bridge', color: '#38BDF8', motion: { axis: 'x', amp: 65, speed: 2.85, phase: 0.9 } },
      { id: 'l7-a1', x: 1900, y: 455, w: 82, h: 22, style: 'awning', color: '#E11D48', bounceVel: -820 },
      { id: 'l7-p3', x: 2075, y: 290, w: 300, h: 470, style: 'stah', color: '#7C2D12', hasDish: true },
      { id: 'l7-b5', x: 2475, y: 345, w: 90, h: 22, style: 'balcony', color: '#F43F5E', motion: { axis: 'y', amp: 74, speed: 2.95, phase: 0.2 } },
      { id: 'l7-b6', x: 2675, y: 295, w: 90, h: 22, style: 'bridge', color: '#38BDF8', vanish: { period: 1.9, duty: 0.5, phase: 1.1 } },
      { id: 'l7-w3', x: 2870, y: 170, w: 48, h: 590, style: 'wall', color: '#6B21A8', solidWall: true },
      { id: 'l7-w4', x: 3075, y: 135, w: 48, h: 525, style: 'wall', color: '#86198F', solidWall: true },
      { id: 'l7-p4', x: 3220, y: 320, w: 290, h: 440, style: 'neon', color: '#38162C', hasNeonSign: 'pink' },
      { id: 'l7-a2', x: 3600, y: 450, w: 82, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -835 },
      { id: 'l7-b7', x: 3780, y: 270, w: 94, h: 22, style: 'bridge', color: '#38BDF8', vanish: { period: 1.85, duty: 0.5, phase: 0.5 } },
      { id: 'l7-b8', x: 3985, y: 320, w: 96, h: 22, style: 'bridge', color: '#F43F5E', motion: { axis: 'x', amp: 66, speed: 3.0, phase: 1.3 } },
      { id: 'l7-p5', x: 4185, y: 335, w: 300, h: 425, style: 'neon', color: '#301428', hasNeonSign: 'amber' },
      { id: 'l7-w5', x: 4585, y: 170, w: 48, h: 590, style: 'wall', color: '#991B1B', solidWall: true },
      { id: 'l7-w6', x: 4795, y: 135, w: 48, h: 520, style: 'wall', color: '#7F1D1D', solidWall: true },
      { id: 'l7-a3', x: 4935, y: 445, w: 82, h: 22, style: 'awning', color: '#E11D48', bounceVel: -840 },
      { id: 'l7-b9', x: 5120, y: 265, w: 92, h: 22, style: 'bridge', color: '#38BDF8', motion: { axis: 'y', amp: 76, speed: 3.1, phase: 0.6 } },
      { id: 'l7-b10', x: 5325, y: 315, w: 90, h: 22, style: 'bridge', color: '#F59E0B', vanish: { period: 1.85, duty: 0.5, phase: 1.2 } },
      { id: 'l7-p6', x: 5525, y: 295, w: 280, h: 465, style: 'neon', color: '#38162C', hasNeonSign: 'cyan' },
      { id: 'l7-b11', x: 5905, y: 330, w: 92, h: 22, style: 'bridge', color: '#F43F5E', motion: { axis: 'x', amp: 65, speed: 3.05, phase: 0.4 } },
      { id: 'l7-a4', x: 6110, y: 425, w: 82, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -840 },
      { id: 'l7-p7', x: 6300, y: 225, w: 620, h: 535, style: 'neon', color: '#260E1F', hasNeonSign: 'amber', hasDish: true },
    ],
    checkpoints: [
      { id: 'l7-cp1', x: 2225, y: 290, label: 'Mid Gauntlet' },
      { id: 'l7-cp2', x: 4335, y: 335, label: 'Storm Gate' },
    ],
    echoes: [
      { id: 'l7-e01', x: 220, y: 445, district: 1 },
      { id: 'l7-e02', x: 466, y: 395, district: 1 },
      { id: 'l7-e03', x: 656, y: 315, district: 1 },
      { id: 'l7-e04', x: 925, y: 230, district: 1 },
      { id: 'l7-e05', x: 1275, y: 260, district: 1 },
      { id: 'l7-e06', x: 1544, y: 320, district: 1 },
      { id: 'l7-e07', x: 1941, y: 255, district: 2 },
      { id: 'l7-e08', x: 2225, y: 235, district: 2 },
      { id: 'l7-e09', x: 2520, y: 270, district: 2 },
      { id: 'l7-e10', x: 2720, y: 240, district: 2 },
      { id: 'l7-e11', x: 2995, y: 220, district: 2 },
      { id: 'l7-e12', x: 3641, y: 240, district: 2 },
      { id: 'l7-e13', x: 4033, y: 265, district: 3 },
      { id: 'l7-e14', x: 4710, y: 215, district: 3 },
      { id: 'l7-e15', x: 5166, y: 195, district: 3 },
      { id: 'l7-e16', x: 5665, y: 240, district: 3 },
      { id: 'l7-e17', x: 6151, y: 220, district: 3 },
      { id: 'l7-e18', x: 6720, y: 170, district: 3 },
    ],
    hazards: [
      { id: 'l7-d1', kind: 'spinner', originX: 930, originY: 220, r: 16, range: 78, speed: 2.75, phase: 0 },
      { id: 'l7-d2', kind: 'sweeper', originX: 1275, originY: 215, r: 20, range: 115, speed: 2.5, phase: 0.9 },
      { id: 'l7-p1', kind: 'pulse', originX: 2170, originY: 258, r: 18, range: 0, speed: 3.6, phase: 0.4 },
      { id: 'l7-d3', kind: 'spinner', originX: 2300, originY: 225, r: 17, range: 85, speed: 2.9, phase: 1.4 },
      { id: 'l7-d4', kind: 'bobber', originX: 3000, originY: 210, r: 18, range: 92, speed: 2.85, phase: 0.5 },
      { id: 'l7-d5', kind: 'spinner', originX: 3365, originY: 255, r: 17, range: 88, speed: 2.95, phase: 1.8 },
      { id: 'l7-p2', kind: 'pulse', originX: 4335, originY: 302, r: 18, range: 0, speed: 3.8, phase: 1.0 },
      { id: 'l7-d6', kind: 'bobber', originX: 4710, originY: 205, r: 18, range: 95, speed: 2.95, phase: 0.6 },
      { id: 'l7-d7', kind: 'spinner', originX: 5665, originY: 225, r: 18, range: 88, speed: 3.1, phase: 1.1 },
      { id: 'l7-d8', kind: 'spinner', originX: 6540, originY: 165, r: 19, range: 95, speed: 3.2, phase: 0.2 },
    ],
    hazardZones: [
      { id: 'l7-hz1', x: 1210, y: 301, w: 82, h: 14, kind: 'static' },
      { id: 'l7-hz2', x: 2120, y: 276, w: 80, h: 14, kind: 'spikes' },
      { id: 'l7-hz3', x: 3290, y: 306, w: 84, h: 14, kind: 'static' },
      { id: 'l7-hz4', x: 4255, y: 321, w: 82, h: 14, kind: 'spikes' },
      { id: 'l7-hz5', x: 5595, y: 281, w: 86, h: 14, kind: 'static' },
      { id: 'l7-hz6', x: 6410, y: 211, w: 96, h: 14, kind: 'static' },
    ],
  },

  // ================= LEVEL 8: Apex Spire Run (Master Speedrun) =================
  {
    id: 'apex-speedrun',
    index: 7,
    name: 'Apex Spire Run',
    city: 'Summit Zero',
    difficulty: 'Master',
    description: 'Master speedrun trial: unforgiving sparse checkpoints, narrow gaps, triple shafts, and 20 echoes.',
    worldWidth: 7400,
    worldHeight: 760,
    voidY: 940,
    duration: 135,
    parTime: 78,
    districtNames: ['Trial Start', 'Iron Corridor', 'Apex Crown'],
    palette: PALETTES.summit,
    spawnX: 120,
    spawnY: 450,
    platforms: [
      { id: 'l8-p1', x: 30, y: 500, w: 280, h: 260, style: 'neon', color: '#2B1345', hasNeonSign: 'amber' },
      { id: 'l8-b1', x: 405, y: 445, w: 86, h: 22, style: 'bridge', color: '#F59E0B', vanish: { period: 1.8, duty: 0.48, phase: 0 } },
      { id: 'l8-a1', x: 590, y: 470, w: 80, h: 22, style: 'awning', color: '#F43F5E', bounceVel: -820 },
      { id: 'l8-w1', x: 775, y: 170, w: 46, h: 590, style: 'wall', color: '#581C87', solidWall: true },
      { id: 'l8-w2', x: 970, y: 135, w: 46, h: 525, style: 'wall', color: '#831843', solidWall: true },
      { id: 'l8-b2', x: 1120, y: 315, w: 92, h: 22, style: 'bridge', color: '#38BDF8', motion: { axis: 'x', amp: 66, speed: 3.1, phase: 0.4 } },
      { id: 'l8-p2', x: 1320, y: 345, w: 260, h: 415, style: 'neon', color: '#351742', hasNeonSign: 'pink' },
      { id: 'l8-b3', x: 1680, y: 380, w: 84, h: 22, style: 'bridge', color: '#F43F5E', vanish: { period: 1.75, duty: 0.48, phase: 0.6 } },
      { id: 'l8-b4', x: 1870, y: 310, w: 86, h: 22, style: 'bridge', color: '#38BDF8', motion: { axis: 'y', amp: 76, speed: 3.15, phase: 1.0 } },
      { id: 'l8-w3', x: 2065, y: 165, w: 46, h: 595, style: 'wall', color: '#6D28D9', solidWall: true },
      { id: 'l8-w4', x: 2265, y: 125, w: 46, h: 530, style: 'wall', color: '#BE123C', solidWall: true },
      { id: 'l8-a2', x: 2415, y: 455, w: 80, h: 22, style: 'awning', color: '#38BDF8', bounceVel: -840 },
      { id: 'l8-p3', x: 2605, y: 290, w: 280, h: 470, style: 'neon', color: '#2F1948', hasNeonSign: 'amber', hasDish: true },
      { id: 'l8-b5', x: 2990, y: 345, w: 86, h: 22, style: 'bridge', color: '#F59E0B', vanish: { period: 1.75, duty: 0.47, phase: 0.2 } },
      { id: 'l8-b6', x: 3185, y: 290, w: 88, h: 22, style: 'bridge', color: '#38BDF8', motion: { axis: 'x', amp: 70, speed: 3.2, phase: 0.7 } },
      { id: 'l8-b7', x: 3395, y: 350, w: 86, h: 22, style: 'bridge', color: '#F43F5E', motion: { axis: 'y', amp: 72, speed: 3.25, phase: 1.4 } },
      { id: 'l8-p4', x: 3595, y: 310, w: 290, h: 450, style: 'stah', color: '#8C4332', hasLaundry: true },
      { id: 'l8-w5', x: 3985, y: 170, w: 46, h: 590, style: 'wall', color: '#581C87', solidWall: true },
      { id: 'l8-w6', x: 4185, y: 130, w: 46, h: 525, style: 'wall', color: '#9D174D', solidWall: true },
      { id: 'l8-a3', x: 4330, y: 445, w: 80, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -845 },
      { id: 'l8-b8', x: 4520, y: 265, w: 88, h: 22, style: 'bridge', color: '#38BDF8', vanish: { period: 1.7, duty: 0.46, phase: 0.5 } },
      { id: 'l8-b9', x: 4725, y: 320, w: 88, h: 22, style: 'bridge', color: '#F43F5E', motion: { axis: 'y', amp: 78, speed: 3.3, phase: 0.9 } },
      { id: 'l8-p5', x: 4930, y: 295, w: 280, h: 465, style: 'neon', color: '#3B1B4A', hasNeonSign: 'cyan' },
      { id: 'l8-w7', x: 5310, y: 165, w: 46, h: 595, style: 'wall', color: '#7E22CE', solidWall: true },
      { id: 'l8-w8', x: 5510, y: 125, w: 46, h: 530, style: 'wall', color: '#B45309', solidWall: true },
      { id: 'l8-a4', x: 5655, y: 440, w: 80, h: 22, style: 'awning', color: '#E11D48', bounceVel: -850 },
      { id: 'l8-b10', x: 5845, y: 265, w: 88, h: 22, style: 'bridge', color: '#F59E0B', motion: { axis: 'x', amp: 72, speed: 3.35, phase: 0.3 } },
      { id: 'l8-b11', x: 6055, y: 305, w: 86, h: 22, style: 'bridge', color: '#38BDF8', vanish: { period: 1.7, duty: 0.46, phase: 1.1 } },
      { id: 'l8-p6', x: 6260, y: 260, w: 260, h: 500, style: 'neon', color: '#2F1948', hasNeonSign: 'pink' },
      { id: 'l8-a5', x: 6615, y: 410, w: 80, h: 22, style: 'awning', color: '#F59E0B', bounceVel: -850 },
      { id: 'l8-p7', x: 6800, y: 215, w: 520, h: 545, style: 'neon', color: '#261032', hasNeonSign: 'amber', hasDish: true },
    ],
    checkpoints: [
      { id: 'l8-cp1', x: 2745, y: 290, label: 'Halfway Mark' },
      { id: 'l8-cp2', x: 5070, y: 295, label: 'Final Push' },
    ],
    echoes: [
      { id: 'l8-e01', x: 210, y: 445, district: 1 },
      { id: 'l8-e02', x: 448, y: 390, district: 1 },
      { id: 'l8-e03', x: 630, y: 265, district: 1 },
      { id: 'l8-e04', x: 895, y: 220, district: 1 },
      { id: 'l8-e05', x: 1166, y: 260, district: 1 },
      { id: 'l8-e06', x: 1450, y: 290, district: 1 },
      { id: 'l8-e07', x: 1722, y: 325, district: 1 },
      { id: 'l8-e08', x: 1913, y: 235, district: 2 },
      { id: 'l8-e09', x: 2185, y: 215, district: 2 },
      { id: 'l8-e10', x: 2455, y: 245, district: 2 },
      { id: 'l8-e11', x: 2745, y: 235, district: 2 },
      { id: 'l8-e12', x: 3033, y: 290, district: 2 },
      { id: 'l8-e13', x: 3229, y: 235, district: 2 },
      { id: 'l8-e14', x: 3740, y: 255, district: 2 },
      { id: 'l8-e15', x: 4105, y: 215, district: 3 },
      { id: 'l8-e16', x: 4564, y: 210, district: 3 },
      { id: 'l8-e17', x: 5070, y: 240, district: 3 },
      { id: 'l8-e18', x: 5430, y: 215, district: 3 },
      { id: 'l8-e19', x: 6098, y: 250, district: 3 },
      { id: 'l8-e20', x: 7120, y: 160, district: 3 },
    ],
    hazards: [
      { id: 'l8-d1', kind: 'spinner', originX: 895, originY: 225, r: 17, range: 82, speed: 3.1, phase: 0 },
      { id: 'l8-d2', kind: 'sweeper', originX: 1450, originY: 245, r: 20, range: 115, speed: 2.8, phase: 0.7 },
      { id: 'l8-d3', kind: 'spinner', originX: 2185, originY: 215, r: 17, range: 82, speed: 3.2, phase: 1.2 },
      { id: 'l8-p1', kind: 'pulse', originX: 2675, originY: 258, r: 18, range: 0, speed: 3.9, phase: 0.4 },
      { id: 'l8-d4', kind: 'spinner', originX: 3740, originY: 245, r: 18, range: 88, speed: 3.25, phase: 0.9 },
      { id: 'l8-d5', kind: 'bobber', originX: 4105, originY: 205, r: 18, range: 95, speed: 3.1, phase: 1.5 },
      { id: 'l8-p2', kind: 'pulse', originX: 5015, originY: 262, r: 18, range: 0, speed: 4.0, phase: 0.6 },
      { id: 'l8-d6', kind: 'spinner', originX: 5430, originY: 210, r: 18, range: 88, speed: 3.35, phase: 0.3 },
      { id: 'l8-d7', kind: 'sweeper', originX: 6390, originY: 160, r: 21, range: 120, speed: 2.9, phase: 1.0 },
      { id: 'l8-d8', kind: 'spinner', originX: 6990, originY: 150, r: 19, range: 96, speed: 3.4, phase: 0.1 },
    ],
    hazardZones: [
      { id: 'l8-hz1', x: 1380, y: 331, w: 80, h: 14, kind: 'static' },
      { id: 'l8-hz2', x: 2680, y: 276, w: 82, h: 14, kind: 'spikes' },
      { id: 'l8-hz3', x: 3670, y: 296, w: 88, h: 14, kind: 'static' },
      { id: 'l8-hz4', x: 5020, y: 281, w: 84, h: 14, kind: 'spikes' },
      { id: 'l8-hz5', x: 6320, y: 246, w: 88, h: 14, kind: 'static' },
      { id: 'l8-hz6', x: 6910, y: 201, w: 100, h: 14, kind: 'static' },
    ],
  },
];

export function getLevelById(id: string): LevelDefinition {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}

export function getLevelByIndex(index: number): LevelDefinition {
  const clamped = Math.max(0, Math.min(LEVELS.length - 1, Math.floor(index)));
  return LEVELS[clamped];
}

export function instantiatePlatforms(level: LevelDefinition): Platform[] {
  return level.platforms.map((p) => ({
    ...p,
    originX: p.x,
    originY: p.y,
    dx: 0,
    dy: 0,
  }));
}

export function instantiateEchoes(level: LevelDefinition): EchoBeacon[] {
  return level.echoes.map((e) => ({ ...e, collected: false }));
}

export function instantiateHazards(level: LevelDefinition): PatrolHazard[] {
  return level.hazards.map((h) => ({ ...h, x: h.originX, y: h.originY, angle: h.phase }));
}

export function instantiateCheckpoints(level: LevelDefinition): Checkpoint[] {
  return level.checkpoints.map((cp) => ({ ...cp, activated: false }));
}

export function instantiateHazardZones(level: LevelDefinition): HazardZone[] {
  return level.hazardZones.map((hz) => ({ ...hz }));
}

export function computeLevelStars(echoesCollected: number, totalEchoes: number, hp: number): number {
  if (echoesCollected < totalEchoes) return 0;
  if (hp >= 3) return 3;
  if (hp === 2) return 2;
  return 1;
}
