export type CharacterId = 'youssef' | 'mehdi' | 'amine' | 'salma';

export interface SquadCharacter {
  id: CharacterId;
  name: string;
  city: string;
  role: string;
  deviceLabel: string;
  deviceType: 'phone' | 'controller';
  gadget: string;
  bio: string;
  accentColor: string;
  hoodieColor: string;
  hoodieSecondary: string;
  shoeColor: string;
  skinColor: string;
  hairStyle: 'curly' | 'short-curly' | 'cap' | 'long';
  posterCrop: string;
  posterHotspot: { x: number; y: number };
}

export const COVER_ART_URL =
  '/assets/aistudio/E3148048-53FB-4577-B61D-1D7496F194DF_7d9d49dc.jpeg';

export const SQUAD_CHARACTERS: SquadCharacter[] = [
  {
    id: 'youssef',
    name: 'Youssef',
    city: 'Casablanca',
    role: 'Route Caller',
    deviceLabel: 'Mobile Touch',
    deviceType: 'phone',
    gadget: 'Pulse Beacon',
    bio: 'Spots high-line vault shortcuts across Medina terraces and coordinates jump timing on open mic.',
    accentColor: '#38BDF8',
    hoodieColor: '#2563EB',
    hoodieSecondary: '#F8FAFC',
    shoeColor: '#E2E8F0',
    skinColor: '#C88D63',
    hairStyle: 'curly',
    posterCrop: '23% 65%',
    posterHotspot: { x: 27, y: 63 },
  },
  {
    id: 'mehdi',
    name: 'Mehdi',
    city: 'Marrakech',
    role: 'Wall Runner',
    deviceLabel: 'Gamepad',
    deviceType: 'controller',
    gadget: 'Zip Anchor',
    bio: 'Links distant stah parapets with neon tension lines and clears tight balcony corners first.',
    accentColor: '#A78BFA',
    hoodieColor: '#7C3AED',
    hoodieSecondary: '#312E81',
    shoeColor: '#15803D',
    skinColor: '#C28258',
    hairStyle: 'short-curly',
    posterCrop: '43% 63%',
    posterHotspot: { x: 43, y: 60 },
  },
  {
    id: 'amine',
    name: 'Amine',
    city: 'Tangier',
    role: 'Signal Scout',
    deviceLabel: 'Mobile Touch',
    deviceType: 'phone',
    gadget: 'Echo Radar',
    bio: 'Keeps squad spirits loud from the rooftop terrace while sweeping hidden alleys for Golden Echoes.',
    accentColor: '#F59E0B',
    hoodieColor: '#F59E0B',
    hoodieSecondary: '#B45309',
    shoeColor: '#DC2626',
    skinColor: '#BF7E55',
    hairStyle: 'cap',
    posterCrop: '59% 63%',
    posterHotspot: { x: 58, y: 59 },
  },
  {
    id: 'salma',
    name: 'Salma',
    city: 'Rabat',
    role: 'Drone Jammer',
    deviceLabel: 'Gamepad',
    deviceType: 'controller',
    gadget: 'Static Burst',
    bio: 'Times decoy pings to pull spotlight drones off the squad so every runner reaches the spire clean.',
    accentColor: '#F43F5E',
    hoodieColor: '#E11D48',
    hoodieSecondary: '#F8FAFC',
    shoeColor: '#F1F5F9',
    skinColor: '#DFAC89',
    hairStyle: 'long',
    posterCrop: '75% 63%',
    posterHotspot: { x: 74, y: 60 },
  },
];

export interface DistrictInfo {
  id: string;
  index: string;
  name: string;
  cityRef: string;
  elevation: string;
  echoCount: number;
  summary: string;
  accent: string;
}

export const MEDINA_DISTRICTS: DistrictInfo[] = [
  {
    id: 'sunset-stah',
    index: '01',
    name: 'Sunset Stah Terraces',
    cityRef: 'Casablanca & Rabat Inspiration',
    elevation: 'High Rooftops',
    echoCount: 4,
    summary:
      'Open sandstone roofs strung with laundry lines, satellite dishes, and terracotta ledges bathed in golden-hour haze.',
    accent: '#F59E0B',
  },
  {
    id: 'neon-zanqa',
    index: '02',
    name: 'Neon Zanqa Alleyways',
    cityRef: 'Marrakech Medina Energy',
    elevation: 'Mid-Level Streets',
    echoCount: 4,
    summary:
      'Narrow mural-painted passages where street art glows under cyan and magenta signage while patrol drones sweep below.',
    accent: '#38BDF8',
  },
  {
    id: 'harbor-spire',
    index: '03',
    name: 'Kasbah Signal Spire',
    cityRef: 'Tangier Overlook',
    elevation: 'Upper Skyline',
    echoCount: 4,
    summary:
      'High-wire rooftop climbs linking old brick parapets to the twilight beacon tower where the final squad echoes converge.',
    accent: '#F43F5E',
  },
];

export interface PosterHotspot {
  id: string;
  label: string;
  detail: string;
  x: number;
  y: number;
  color: string;
}

export const POSTER_HOTSPOTS: PosterHotspot[] = [
  {
    id: 'title',
    label: 'Zanqa Graphic Lockup',
    detail: 'Bold urban street-art lettering pairing warm golden gradients with electric cyan outlines.',
    x: 75,
    y: 19,
    color: '#F59E0B',
  },
  {
    id: 'parkour-left',
    label: 'In-Game Co-Op Runners',
    detail: 'Squad avatars sprint across sloped Medina lanes with live radio waveform icons hovering above.',
    x: 22,
    y: 39,
    color: '#38BDF8',
  },
  {
    id: 'parkour-right',
    label: 'Neon Rooftop Parkour',
    detail: 'Sunset stah walls lit with glowing blue and magenta street art as teammates flank obstacles.',
    x: 79,
    y: 33,
    color: '#F43F5E',
  },
  {
    id: 'squad-couch',
    label: 'Connected Across Cities',
    detail: 'Youssef, Mehdi, Amine, and Salma linking mobile touch and gamepads with boom-mic headsets.',
    x: 50,
    y: 52,
    color: '#A78BFA',
  },
  {
    id: 'badge-voice',
    label: 'Real-Time Voice & Mic',
    detail: 'Built-in squad audio waveforms and low-latency cross-play callouts from anywhere.',
    x: 24,
    y: 84,
    color: '#38BDF8',
  },
  {
    id: 'badge-players',
    label: '1–4 Player Cross-Play',
    detail: 'Drop into the same Medina rooftop mission from phones, laptops, or controllers.',
    x: 84,
    y: 84,
    color: '#F59E0B',
  },
];

export type PlayerAnimState =
  | 'idle'
  | 'run'
  | 'jump'
  | 'fall'
  | 'dash'
  | 'push'
  | 'knockdown'
  | 'getup'
  | 'shoot'
  | 'crouch'
  | 'prone';

export type GameMode = 'parkour' | 'shoot' | 'ronda' | 'bots';
export type ShootFormat = '1v1' | '2v2' | '4v4' | 'ffa';
export type TeamId = 'A' | 'B' | 'ffa';
export type WeaponId = 'ak47' | 'ump45' | 'mp40';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  category: 'Rifle' | 'SMG';
  damage: number;
  headshotDamage: number;
  fireIntervalSec: number;
  magSize: number;
  reloadTimeSec: number;
  range: number;
  spreadRad: number;
  adsSpreadRad: number;
  recoilKick: number;
  moveSpeedMult: number;
  tracerColor: number;
  accentHex: string;
}

// Tuning: laser-accurate infantry weapons — zero spread and zero recoil kick
// (shots go exactly where the crosshair/aimbot points), with ranges long
// enough for the big Verdant map. Bot fairness is handled in botAi aim error.
export const WEAPON_LIST: WeaponDef[] = [
  {
    id: 'ak47',
    name: 'AK-47',
    shortName: 'AK-47',
    category: 'Rifle',
    damage: 34,
    headshotDamage: 62,
    fireIntervalSec: 0.135,
    magSize: 30,
    reloadTimeSec: 1.6,
    range: 240,
    spreadRad: 0,
    adsSpreadRad: 0,
    recoilKick: 0,
    moveSpeedMult: 0.94,
    tracerColor: 0xfbbf24,
    accentHex: '#f59e0b',
  },
  {
    id: 'ump45',
    name: 'UMP-45',
    shortName: 'UMP',
    category: 'SMG',
    damage: 24,
    headshotDamage: 44,
    fireIntervalSec: 0.095,
    magSize: 36,
    reloadTimeSec: 1.4,
    range: 180,
    spreadRad: 0,
    adsSpreadRad: 0,
    recoilKick: 0,
    moveSpeedMult: 1.04,
    tracerColor: 0x38bdf8,
    accentHex: '#38bdf8',
  },
  {
    id: 'mp40',
    name: 'MP40',
    shortName: 'MP40',
    category: 'SMG',
    damage: 19,
    headshotDamage: 35,
    fireIntervalSec: 0.068,
    magSize: 32,
    reloadTimeSec: 1.2,
    range: 140,
    spreadRad: 0,
    adsSpreadRad: 0,
    recoilKick: 0,
    moveSpeedMult: 1.08,
    tracerColor: 0xfb7185,
    accentHex: '#f43f5e',
  },
];

export const SHOOT_FORMATS: Array<{
  id: ShootFormat;
  label: string;
  maxPlayers: number;
  targetKills: number;
  subtitle: string;
}> = [
  { id: '1v1', label: '1v1', maxPlayers: 2, targetKills: 5, subtitle: 'Duel' },
  { id: '2v2', label: '2v2', maxPlayers: 4, targetKills: 10, subtitle: 'Duo Clash' },
  { id: '4v4', label: '4v4', maxPlayers: 8, targetKills: 16, subtitle: 'Squad War' },
  { id: 'ffa', label: 'FFA', maxPlayers: 8, targetKills: 10, subtitle: 'Solo All' },
];

export function getWeaponById(id: WeaponId): WeaponDef {
  return WEAPON_LIST.find((w) => w.id === id) ?? WEAPON_LIST[0];
}

export function getShootFormatMeta(format: ShootFormat) {
  return SHOOT_FORMATS.find((f) => f.id === format) ?? SHOOT_FORMATS[0];
}

export function getMaxPlayersForFormat(format: ShootFormat): number {
  return getShootFormatMeta(format).maxPlayers;
}

export interface ArenaShotEvent {
  eventId: string;
  shooterId: string;
  shooterName: string;
  weapon: WeaponId;
  originX: number;
  originY: number;
  originZ: number;
  hitX: number;
  hitY: number;
  hitZ: number;
  hitPlayerId: string | null;
  damage: number;
  headshot: boolean;
  ts: number;
}

/** Player-placed ice wall (Gloo Wall) replication event. */
export interface ArenaIceEvent {
  iceId: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface ArenaHitEvent {
  eventId: string;
  attackerId: string;
  attackerName: string;
  targetId: string;
  targetName: string;
  weapon: WeaponId;
  damage: number;
  headshot: boolean;
  remainingHp: number;
  killed: boolean;
  ts: number;
}

export interface ArenaRoundEvent {
  roundNumber: number;
  winnerTeam: TeamId | null;
  winnerName: string | null;
  kind: 'roundOver' | 'roundStart';
}

export interface ArenaScoreboardState {
  gameMode: GameMode;
  format: ShootFormat;
  targetKills: number;
  teamAScore: number;
  teamBScore: number;
  matchOver: boolean;
  winnerTeam: TeamId | null;
  winnerPlayerId: string | null;
  winnerName: string | null;
  roundNumber?: number;
  roundOver?: boolean;
  roundWinnerTeam?: TeamId | null;
  roundWinnerName?: string | null;
  players: Array<{
    memberId: string;
    name: string;
    team: TeamId;
    weapon: WeaponId;
    hp: number;
    alive: boolean;
    kills: number;
    deaths: number;
  }>;
}

export interface PlayerSyncPacket {
  memberId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  onGround: boolean;
  animState: PlayerAnimState;
  knockedDown: boolean;
  knockdownTimer: number;
  knockdownDirX: number;
  knockdownDirZ: number;
  pushSeq: number;
  ts: number;
  character?: CharacterId;
  name?: string;
  team?: TeamId;
  weapon?: WeaponId;
  hp?: number;
  alive?: boolean;
  kills?: number;
  deaths?: number;
  crouching?: boolean;
  prone?: boolean;
  ads?: boolean;
}

export interface PushEventPayload {
  eventId: string;
  attackerId: string;
  attackerName: string;
  targetId: string | null;
  originX: number;
  originY: number;
  originZ: number;
  dirX: number;
  dirZ: number;
  impulseSpeed: number;
  liftVel: number;
  knockdownDuration: number;
  ts: number;
}

export interface RoomMember {
  id: string;
  name: string;
  character: CharacterId;
  x: number;
  y: number;
  z?: number;
  vx: number;
  vy: number;
  vz?: number;
  yaw?: number;
  facing: 1 | -1;
  onGround: boolean;
  animState?: PlayerAnimState;
  knockedDown?: boolean;
  speakingLevel: number;
  muted: boolean;
  echoes: number;
  ready: boolean;
  team?: TeamId;
  weapon?: WeaponId;
}

export interface RoomMessage {
  id: string;
  senderId: string;
  senderName: string;
  character: CharacterId;
  text: string;
  kind: 'chat' | 'ping' | 'system';
  timestamp: number;
}

export interface RoomPing {
  id: string;
  senderName: string;
  character: CharacterId;
  label: string;
  x: number;
  y: number;
  z?: number;
  createdAt: number;
}

export interface RoomSnapshot {
  code: string;
  members: RoomMember[];
  messages: RoomMessage[];
  pings: RoomPing[];
  collectedEchoIds: string[];
  matchStartedAt: number | null;
}

export function getCharacterById(id: CharacterId): SquadCharacter {
  return SQUAD_CHARACTERS.find((c) => c.id === id) ?? SQUAD_CHARACTERS[0];
}
