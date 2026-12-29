import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  EMPTY_ROOM_GRACE_MS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_TTL_MS,
  describeRoomError,
  isRoomExpired,
  normalizeRoomCode,
  validateNormalizedRoomCode,
} from './src/shared/roomCode.ts';
import type { RoomErrorCode } from './src/shared/roomCode.ts';
import {
  createClashCovers,
  validateServerShotLineOfSight,
} from './src/shared/clashCovers.ts';

const CLASH_COVERS = createClashCovers();
const CLASH_MAX_HP = 200;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const SERVER_ENV = isProduction ? 'prod' : 'dev';
const SERVER_REGION =
  process.env.GOOGLE_CLOUD_REGION ||
  process.env.REGION ||
  'europe-west2';

const DATA_DIR = path.resolve(__dirname, '.data');
const ROOMS_FILE = path.join(DATA_DIR, 'rooms.json');

type CharacterId = 'youssef' | 'mehdi' | 'amine' | 'salma';
const VALID_CHARACTERS = new Set<CharacterId>(['youssef', 'mehdi', 'amine', 'salma']);
const MAX_MEMBERS_PER_ROOM = 8;
const MAX_MESSAGES_PER_ROOM = 60;
const MAX_ROOMS = 300;

type GameMode = 'parkour' | 'shoot' | 'ronda';
type ShootFormat = '1v1' | '2v2' | '4v4' | 'ffa';
type TeamId = 'A' | 'B' | 'ffa';
type WeaponId = 'ak47' | 'ump45' | 'mp40';

const VALID_SHOOT_FORMATS = new Set<ShootFormat>(['1v1', '2v2', '4v4', 'ffa']);
const VALID_TEAMS = new Set<TeamId>(['A', 'B', 'ffa']);
const VALID_WEAPONS = new Set<WeaponId>(['ak47', 'ump45', 'mp40']);

const WEAPON_RULES: Record<WeaponId, { dmg: number; hsDmg: number; minIntervalMs: number }> = {
  ak47: { dmg: 34, hsDmg: 62, minIntervalMs: 110 },
  ump45: { dmg: 24, hsDmg: 44, minIntervalMs: 75 },
  mp40: { dmg: 19, hsDmg: 35, minIntervalMs: 52 },
};

const FORMAT_TARGETS: Record<ShootFormat, number> = {
  '1v1': 5,
  '2v2': 10,
  '4v4': 16,
  ffa: 10,
};

interface ServerMember {
  id: string;
  token: string;
  name: string;
  character: CharacterId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  onGround: boolean;
  speakingLevel: number;
  muted: boolean;
  echoes: number;
  ready: boolean;
  lastSeen: number;
  lastChatAt: number;
  ws: WebSocket | null;
}

interface RoomMessage {
  id: string;
  senderId: string;
  senderName: string;
  character: CharacterId;
  text: string;
  kind: 'chat' | 'ping' | 'system';
  timestamp: number;
}

interface RoomPing {
  id: string;
  senderName: string;
  character: CharacterId;
  label: string;
  x: number;
  y: number;
  createdAt: number;
}

interface SquadRoom {
  code: string;
  region: string;
  env: string;
  hostToken: string;
  members: Map<string, ServerMember>;
  messages: RoomMessage[];
  pings: RoomPing[];
  collectedEchoIds: Set<string>;
  matchStartedAt: number | null;
  createdAt: number;
  lastActiveAt: number;
  expiresAt: number;
}

interface PersistedMember {
  id: string;
  token: string;
  name: string;
  character: CharacterId;
  x: number;
  y: number;
  facing: 1 | -1;
  echoes: number;
  ready: boolean;
  lastSeen: number;
}

interface PersistedRoom {
  code: string;
  region: string;
  env: string;
  hostToken: string;
  members: PersistedMember[];
  messages: RoomMessage[];
  collectedEchoIds: string[];
  matchStartedAt: number | null;
  createdAt: number;
  lastActiveAt: number;
  expiresAt: number;
}

const VALID_ANIM_STATES = new Set([
  'idle',
  'run',
  'jump',
  'fall',
  'dash',
  'push',
  'knockdown',
  'getup',
  'shoot',
  'crouch',
]);

interface EphemeralRelayPlayer {
  memberId: string;
  name?: string;
  character?: CharacterId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  onGround: boolean;
  animState: string;
  knockedDown: boolean;
  knockdownTimer: number;
  knockdownDirX: number;
  knockdownDirZ: number;
  pushSeq: number;
  ts: number;
  lastPushAt: number;
  lastShotAt: number;
  team: TeamId;
  weapon: WeaponId;
  hp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  crouching: boolean;
}

interface RelayArenaRoom {
  gameMode: GameMode;
  format: ShootFormat;
  targetKills: number;
  teamAScore: number;
  teamBScore: number;
  matchOver: boolean;
  winnerTeam: TeamId | null;
  winnerPlayerId: string | null;
  winnerName: string | null;
  roundNumber: number;
  roundOver: boolean;
  roundWinnerTeam: TeamId | null;
  roundWinnerName: string | null;
  roundResetTimer: NodeJS.Timeout | null;
}

const rooms = new Map<string, SquadRoom>();
const socketMeta = new WeakMap<WebSocket, { memberId: string; roomCode: string }>();
// Isolated ephemeral relay buckets for real-time 3D movement, voice levels, push & shoot combat events
const relayBuckets = new Map<string, Map<string, WebSocket>>();
const relayStates = new Map<string, Map<string, EphemeralRelayPlayer>>();
const relayArenaRooms = new Map<string, RelayArenaRoom>();
const relayMeta = new WeakMap<WebSocket, { memberId: string; roomCode: string }>();
let persistTimer: NodeJS.Timeout | null = null;

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function getOrCreateArenaRoom(roomCode: string): RelayArenaRoom {
  let arena = relayArenaRooms.get(roomCode);
  if (!arena) {
    arena = {
      gameMode: 'parkour',
      format: '4v4',
      targetKills: FORMAT_TARGETS['4v4'],
      teamAScore: 0,
      teamBScore: 0,
      matchOver: false,
      winnerTeam: null,
      winnerPlayerId: null,
      winnerName: null,
      roundNumber: 1,
      roundOver: false,
      roundWinnerTeam: null,
      roundWinnerName: null,
      roundResetTimer: null,
    };
    relayArenaRooms.set(roomCode, arena);
  }
  return arena;
}

function isTeamEliminationFormat(format: ShootFormat): boolean {
  return format === '2v2' || format === '4v4';
}

function checkRoundElimination(roomCode: string): void {
  const arena = relayArenaRooms.get(roomCode);
  const stateMap = relayStates.get(roomCode);
  if (!arena || !stateMap || !isTeamEliminationFormat(arena.format)) return;
  if (arena.matchOver || arena.roundOver) return;

  let teamATotal = 0;
  let teamAAlive = 0;
  let teamBTotal = 0;
  let teamBAlive = 0;
  for (const p of stateMap.values()) {
    if (p.team === 'A') {
      teamATotal += 1;
      if (p.alive) teamAAlive += 1;
    } else if (p.team === 'B') {
      teamBTotal += 1;
      if (p.alive) teamBAlive += 1;
    }
  }

  // Only end the round when both sides are present and one entire team is eliminated
  if (teamATotal === 0 || teamBTotal === 0) return;
  if (teamAAlive > 0 && teamBAlive > 0) return;

  const winnerTeam: TeamId = teamAAlive === 0 ? 'B' : 'A';
  const winnerName = winnerTeam === 'A' ? 'Team A' : 'Team B';
  arena.roundOver = true;
  arena.roundWinnerTeam = winnerTeam;
  arena.roundWinnerName = winnerName;

  broadcastRelay(roomCode, {
    type: 'arena:round',
    kind: 'roundOver',
    roundNumber: arena.roundNumber,
    winnerTeam,
    winnerName,
  });
  broadcastRelay(roomCode, buildArenaScoreboardPayload(roomCode));

  if (arena.roundResetTimer) clearTimeout(arena.roundResetTimer);
  arena.roundResetTimer = setTimeout(() => {
    const liveArena = relayArenaRooms.get(roomCode);
    const liveStates = relayStates.get(roomCode);
    if (!liveArena || !liveStates || liveArena.matchOver) return;
    liveArena.roundResetTimer = null;
    liveArena.roundOver = false;
    liveArena.roundWinnerTeam = null;
    liveArena.roundWinnerName = null;
    liveArena.roundNumber += 1;
    for (const p of liveStates.values()) {
      p.hp = CLASH_MAX_HP;
      p.alive = true;
    }
    broadcastRelay(roomCode, {
      type: 'arena:round',
      kind: 'roundStart',
      roundNumber: liveArena.roundNumber,
      winnerTeam: null,
      winnerName: null,
    });
    broadcastRelay(roomCode, buildArenaScoreboardPayload(roomCode));
  }, 2600);
}

function assignTeamForRelay(roomCode: string, format: ShootFormat): TeamId {
  if (format === 'ffa') return 'ffa';
  const stateMap = relayStates.get(roomCode);
  let a = 0;
  let b = 0;
  if (stateMap) {
    for (const p of stateMap.values()) {
      if (p.team === 'A') a += 1;
      else if (p.team === 'B') b += 1;
    }
  }
  return a <= b ? 'A' : 'B';
}

function buildArenaScoreboardPayload(roomCode: string) {
  const arena = getOrCreateArenaRoom(roomCode);
  const stateMap = relayStates.get(roomCode);
  const players = stateMap
    ? [...stateMap.values()].map((p) => ({
        memberId: p.memberId,
        name: p.name || 'Runner',
        team: p.team,
        weapon: p.weapon,
        hp: p.hp,
        alive: p.alive,
        kills: p.kills,
        deaths: p.deaths,
      }))
    : [];
  return {
    type: 'arena:score',
    gameMode: arena.gameMode,
    format: arena.format,
    targetKills: arena.targetKills,
    teamAScore: arena.teamAScore,
    teamBScore: arena.teamBScore,
    matchOver: arena.matchOver,
    winnerTeam: arena.winnerTeam,
    winnerPlayerId: arena.winnerPlayerId,
    winnerName: arena.winnerName,
    roundNumber: arena.roundNumber,
    roundOver: arena.roundOver,
    roundWinnerTeam: arena.roundWinnerTeam,
    roundWinnerName: arena.roundWinnerName,
    players,
  };
}

function detachRelaySocket(ws: WebSocket): void {
  const meta = relayMeta.get(ws);
  if (!meta) return;
  relayMeta.delete(ws);
  const bucket = relayBuckets.get(meta.roomCode);
  if (!bucket) return;
  if (bucket.get(meta.memberId) === ws) {
    bucket.delete(meta.memberId);
    relayStates.get(meta.roomCode)?.delete(meta.memberId);
    broadcastRelay(meta.roomCode, { type: 'relay:member:left', memberId: meta.memberId });
    checkRoundElimination(meta.roomCode);
    broadcastRelay(meta.roomCode, buildArenaScoreboardPayload(meta.roomCode));
  }
  if (bucket.size === 0) {
    const emptyArena = relayArenaRooms.get(meta.roomCode);
    if (emptyArena?.roundResetTimer) clearTimeout(emptyArena.roundResetTimer);
    relayBuckets.delete(meta.roomCode);
    relayStates.delete(meta.roomCode);
    relayArenaRooms.delete(meta.roomCode);
  }
}

function broadcastRelay(roomCode: string, payload: unknown, exceptMemberId?: string): void {
  const bucket = relayBuckets.get(roomCode);
  if (!bucket) return;
  const raw = JSON.stringify(payload);
  for (const [id, client] of bucket.entries()) {
    if (exceptMemberId && id === exceptMemberId) continue;
    if (client.readyState === WebSocket.OPEN) {
      client.send(raw);
    }
  }
}

function sanitizeRelayPlayer(
  roomCode: string,
  memberId: string,
  msg: Record<string, unknown>,
  prev?: EphemeralRelayPlayer
): EphemeralRelayPlayer {
  const animRaw = typeof msg.animState === 'string' ? msg.animState : prev?.animState || 'idle';
  const characterRaw = typeof msg.character === 'string' ? msg.character : undefined;
  const character =
    characterRaw && VALID_CHARACTERS.has(characterRaw as CharacterId)
      ? (characterRaw as CharacterId)
      : prev?.character;
  const name = typeof msg.name === 'string' ? sanitizeText(msg.name, 24) : prev?.name;
  const weaponRaw = typeof msg.weapon === 'string' ? msg.weapon : '';
  const weapon: WeaponId = VALID_WEAPONS.has(weaponRaw as WeaponId)
    ? (weaponRaw as WeaponId)
    : prev?.weapon ?? 'ak47';
  const arena = relayArenaRooms.get(roomCode);
  const teamRaw = typeof msg.team === 'string' ? msg.team : '';
  const team: TeamId =
    prev?.team ??
    (VALID_TEAMS.has(teamRaw as TeamId)
      ? (teamRaw as TeamId)
      : assignTeamForRelay(roomCode, arena?.format ?? '4v4'));
  return {
    memberId,
    name,
    character,
    x: clampNum(msg.x, -50, 500, prev?.x ?? 0),
    y: clampNum(msg.y, -40, 120, prev?.y ?? 0),
    z: clampNum(msg.z, -50, 50, prev?.z ?? 0),
    vx: clampNum(msg.vx, -60, 60, 0),
    vy: clampNum(msg.vy, -60, 60, 0),
    vz: clampNum(msg.vz, -60, 60, 0),
    yaw: clampNum(msg.yaw, -Math.PI * 4, Math.PI * 4, prev?.yaw ?? Math.PI / 2),
    onGround: msg.onGround !== undefined ? Boolean(msg.onGround) : (prev?.onGround ?? true),
    animState: VALID_ANIM_STATES.has(animRaw) ? animRaw : 'idle',
    knockedDown: Boolean(msg.knockedDown),
    knockdownTimer: clampNum(msg.knockdownTimer, 0, 4, 0),
    knockdownDirX: clampNum(msg.knockdownDirX, -1, 1, 0),
    knockdownDirZ: clampNum(msg.knockdownDirZ, -1, 1, 1),
    pushSeq: Math.max(prev?.pushSeq ?? 0, Math.floor(clampNum(msg.pushSeq, 0, 1_000_000, 0))),
    ts: Date.now(),
    lastPushAt: prev?.lastPushAt ?? 0,
    lastShotAt: prev?.lastShotAt ?? 0,
    team,
    weapon,
    hp: prev?.hp ?? CLASH_MAX_HP,
    alive: prev?.alive ?? true,
    kills: prev?.kills ?? 0,
    deaths: prev?.deaths ?? 0,
    crouching: Boolean(msg.crouching),
  };
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function logRoomInfo(event: string, meta: Record<string, unknown>): void {
  console.log(`[ROOM] ${event}`, JSON.stringify({ env: SERVER_ENV, region: SERVER_REGION, ...meta }));
}

function logRoomError(errorCode: RoomErrorCode, meta: Record<string, unknown>): void {
  console.warn(
    `[ROOM_ERROR] ${errorCode}`,
    JSON.stringify({ env: SERVER_ENV, region: SERVER_REGION, ...meta })
  );
}

function ensureDataDir(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch (err) {
    console.warn('[ROOM_ERROR] Failed to create data dir:', err);
  }
}

function persistRoomsSync(): void {
  try {
    ensureDataDir();
    const now = Date.now();
    const snapshot: PersistedRoom[] = [];
    for (const room of rooms.values()) {
      // Keep expired rooms briefly so lookups can return ROOM_EXPIRED instead of ROOM_NOT_FOUND
      if (now - room.expiresAt > 1000 * 60 * 60) continue;
      snapshot.push({
        code: room.code,
        region: room.region,
        env: room.env,
        hostToken: room.hostToken,
        members: [...room.members.values()].map((m) => ({
          id: m.id,
          token: m.token,
          name: m.name,
          character: m.character,
          x: m.x,
          y: m.y,
          facing: m.facing,
          echoes: m.echoes,
          ready: m.ready,
          lastSeen: m.lastSeen,
        })),
        messages: room.messages.slice(-MAX_MESSAGES_PER_ROOM),
        collectedEchoIds: [...room.collectedEchoIds],
        matchStartedAt: room.matchStartedAt,
        createdAt: room.createdAt,
        lastActiveAt: room.lastActiveAt,
        expiresAt: room.expiresAt,
      });
    }
    const tmpFile = `${ROOMS_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify({ updatedAt: now, rooms: snapshot }), 'utf8');
    fs.renameSync(tmpFile, ROOMS_FILE);
  } catch (err) {
    console.warn('[ROOM_ERROR] Failed to persist rooms snapshot:', err);
  }
}

function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistRoomsSync();
  }, 500);
}

function loadRoomsFromDisk(): void {
  try {
    if (!fs.existsSync(ROOMS_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(ROOMS_FILE, 'utf8')) as {
      rooms?: PersistedRoom[];
    };
    if (!Array.isArray(raw.rooms)) return;
    const now = Date.now();
    for (const item of raw.rooms) {
      if (!item || !validateNormalizedRoomCode(item.code)) continue;
      if (now - item.expiresAt > 1000 * 60 * 60) continue;
      const room: SquadRoom = {
        code: normalizeRoomCode(item.code),
        region: item.region || SERVER_REGION,
        env: item.env || SERVER_ENV,
        hostToken: item.hostToken || crypto.randomBytes(16).toString('hex'),
        members: new Map(),
        messages: Array.isArray(item.messages) ? item.messages.slice(-MAX_MESSAGES_PER_ROOM) : [],
        pings: [],
        collectedEchoIds: new Set(Array.isArray(item.collectedEchoIds) ? item.collectedEchoIds : []),
        matchStartedAt: item.matchStartedAt ?? null,
        createdAt: item.createdAt || now,
        lastActiveAt: item.lastActiveAt || now,
        expiresAt: item.expiresAt || now + ROOM_TTL_MS,
      };
      // Restore members as disconnected so reconnects can reclaim their seat
      for (const pm of item.members || []) {
        room.members.set(pm.id, {
          id: pm.id,
          token: pm.token,
          name: pm.name,
          character: VALID_CHARACTERS.has(pm.character) ? pm.character : 'youssef',
          x: pm.x ?? 160,
          y: pm.y ?? 420,
          vx: 0,
          vy: 0,
          facing: pm.facing === -1 ? -1 : 1,
          onGround: true,
          speakingLevel: 0,
          muted: false,
          echoes: pm.echoes ?? 0,
          ready: Boolean(pm.ready),
          lastSeen: pm.lastSeen || now,
          lastChatAt: 0,
          ws: null,
        });
      }
      rooms.set(room.code, room);
    }
    logRoomInfo('loaded_from_disk', { count: rooms.size });
  } catch (err) {
    console.warn('[ROOM_ERROR] Failed to load persisted rooms:', err);
  }
}

function activeMemberCount(room: SquadRoom): number {
  let count = 0;
  for (const m of room.members.values()) {
    if (m.ws && m.ws.readyState === WebSocket.OPEN) count += 1;
  }
  return count;
}

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[crypto.randomInt(0, ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

function allocateUniqueCode(): string {
  for (let i = 0; i < 30; i++) {
    const candidate = generateRoomCode();
    if (!rooms.has(candidate)) return candidate;
  }
  return normalizeRoomCode(crypto.randomBytes(3).toString('hex')).slice(0, 6);
}

function pruneStaleRooms(): void {
  const now = Date.now();
  // Remove rooms past 1 hour after expiration (so recently expired rooms return ROOM_EXPIRED!)
  for (const [code, room] of rooms.entries()) {
    if (now - room.expiresAt > 1000 * 60 * 60) {
      rooms.delete(code);
    } else if (
      activeMemberCount(room) === 0 &&
      now - room.lastActiveAt > EMPTY_ROOM_GRACE_MS + 1000 * 60 * 60
    ) {
      rooms.delete(code);
    }
  }
  if (rooms.size > MAX_ROOMS) {
    const sorted = [...rooms.entries()].sort((a, b) => a[1].lastActiveAt - b[1].lastActiveAt);
    for (const [code, room] of sorted) {
      if (rooms.size <= MAX_ROOMS) break;
      if (activeMemberCount(room) === 0) rooms.delete(code);
    }
  }
}

function serializeMember(m: ServerMember) {
  return {
    id: m.id,
    name: m.name,
    character: m.character,
    x: m.x,
    y: m.y,
    vx: m.vx,
    vy: m.vy,
    facing: m.facing,
    onGround: m.onGround,
    speakingLevel: m.speakingLevel,
    muted: m.muted,
    echoes: m.echoes,
    ready: m.ready,
  };
}

function serializeRoom(room: SquadRoom) {
  const now = Date.now();
  room.pings = room.pings.filter((p) => now - p.createdAt < 8000);
  return {
    code: room.code,
    region: room.region,
    env: room.env,
    expiresAt: room.expiresAt,
    members: [...room.members.values()]
      .filter((m) => m.ws && m.ws.readyState === WebSocket.OPEN)
      .map(serializeMember),
    messages: room.messages.slice(-MAX_MESSAGES_PER_ROOM),
    pings: room.pings,
    collectedEchoIds: [...room.collectedEchoIds],
    matchStartedAt: room.matchStartedAt,
  };
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function sendRoomError(
  ws: WebSocket,
  errorCode: RoomErrorCode,
  opts?: { roomCode?: string; region?: string; expectedRegion?: string }
): void {
  const error = describeRoomError(errorCode, opts);
  logRoomError(errorCode, { roomCode: opts?.roomCode, clientRegion: opts?.region });
  sendJson(ws, {
    type: 'error',
    errorCode,
    error,
    roomCode: opts?.roomCode,
    region: SERVER_REGION,
    env: SERVER_ENV,
  });
}

function broadcast(room: SquadRoom, payload: unknown, exceptMemberId?: string): void {
  const raw = JSON.stringify(payload);
  for (const member of room.members.values()) {
    if (exceptMemberId && member.id === exceptMemberId) continue;
    if (member.ws && member.ws.readyState === WebSocket.OPEN) {
      member.ws.send(raw);
    }
  }
}

function pushSystemMessage(room: SquadRoom, text: string, character: CharacterId = 'youssef'): void {
  const msg: RoomMessage = {
    id: crypto.randomUUID(),
    senderId: 'system',
    senderName: 'Squad Radio',
    character,
    text,
    kind: 'system',
    timestamp: Date.now(),
  };
  room.messages.push(msg);
  if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
    room.messages = room.messages.slice(-MAX_MESSAGES_PER_ROOM);
  }
  broadcast(room, { type: 'chat:message', message: msg });
}

function lookupRoomStatus(
  rawCode: unknown,
  clientRegion?: string,
  clientEnv?: string
):
  | { ok: true; room: SquadRoom }
  | { ok: false; errorCode: RoomErrorCode; httpStatus: number; roomCode?: string } {
  const code = normalizeRoomCode(rawCode);
  if (!validateNormalizedRoomCode(code)) {
    return { ok: false, errorCode: 'INVALID_CODE', httpStatus: 400, roomCode: code };
  }
  if (clientRegion && clientRegion !== SERVER_REGION) {
    return { ok: false, errorCode: 'REGION_MISMATCH', httpStatus: 409, roomCode: code };
  }
  if (clientEnv && clientEnv !== SERVER_ENV) {
    return { ok: false, errorCode: 'REGION_MISMATCH', httpStatus: 409, roomCode: code };
  }

  let room = rooms.get(code);
  if (!room) {
    // Re-read disk once in case another local worker committed a room
    loadRoomsFromDisk();
    room = rooms.get(code);
  }
  if (!room) {
    return { ok: false, errorCode: 'ROOM_NOT_FOUND', httpStatus: 404, roomCode: code };
  }
  if (
    isRoomExpired({
      createdAt: room.createdAt,
      lastActiveAt: room.lastActiveAt,
      expiresAt: room.expiresAt,
      activeMemberCount: activeMemberCount(room),
    })
  ) {
    return { ok: false, errorCode: 'ROOM_EXPIRED', httpStatus: 410, roomCode: code };
  }
  return { ok: true, room };
}

function detachSocketFromRoom(ws: WebSocket, explicitLeave: boolean): void {
  const meta = socketMeta.get(ws);
  if (!meta) return;
  socketMeta.delete(ws);

  const room = rooms.get(meta.roomCode);
  if (!room) return;
  const member = room.members.get(meta.memberId);
  if (!member) return;

  if (member.ws === ws) {
    member.ws = null;
  }
  member.lastSeen = Date.now();
  room.lastActiveAt = Date.now();

  if (explicitLeave) {
    room.members.delete(meta.memberId);
    broadcast(room, { type: 'member:left', memberId: meta.memberId });
    pushSystemMessage(room, `${member.name} left the squad channel.`, member.character);
    logRoomInfo('member_left_explicit', { roomCode: room.code, name: member.name });
  } else {
    // Keep member seat & room intact during mobile app-switch / transient disconnect!
    broadcast(room, { type: 'member:left', memberId: meta.memberId });
    logRoomInfo('socket_disconnected_grace', {
      roomCode: room.code,
      name: member.name,
      graceMinutes: Math.round(EMPTY_ROOM_GRACE_MS / 60000),
    });
  }

  // IMPORTANT: Never delete the room immediately when empty.
  // Rooms stay alive until TTL or EMPTY_ROOM_GRACE_MS elapses.
  schedulePersist();
}

function createRoomRecord(hostName: string, character: CharacterId): SquadRoom {
  pruneStaleRooms();
  const now = Date.now();
  const code = allocateUniqueCode();
  const room: SquadRoom = {
    code,
    region: SERVER_REGION,
    env: SERVER_ENV,
    hostToken: crypto.randomBytes(16).toString('hex'),
    members: new Map(),
    messages: [],
    pings: [],
    collectedEchoIds: new Set(),
    matchStartedAt: null,
    createdAt: now,
    lastActiveAt: now,
    expiresAt: now + ROOM_TTL_MS,
  };
  rooms.set(code, room);
  // Commit synchronously BEFORE returning code to host!
  persistRoomsSync();
  logRoomInfo('created', { roomCode: code, hostName, character });
  return room;
}

async function startServer(): Promise<void> {
  loadRoomsFromDisk();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    let activePlayers = 0;
    let activeRooms = 0;
    const now = Date.now();
    for (const room of rooms.values()) {
      const activeCount = activeMemberCount(room);
      if (
        !isRoomExpired(
          {
            createdAt: room.createdAt,
            lastActiveAt: room.lastActiveAt,
            expiresAt: room.expiresAt,
            activeMemberCount: activeCount,
          },
          now
        )
      ) {
        activeRooms += 1;
        activePlayers += activeCount;
      }
    }
    res.json({
      ok: true,
      env: SERVER_ENV,
      region: SERVER_REGION,
      activeRooms,
      activePlayers,
    });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const clientRegion = typeof req.query.region === 'string' ? req.query.region : undefined;
    const clientEnv = typeof req.query.env === 'string' ? req.query.env : undefined;
    const lookup = lookupRoomStatus(req.params.code, clientRegion, clientEnv);

    if (!lookup.ok) {
      logRoomError(lookup.errorCode, {
        via: 'http',
        roomCode: lookup.roomCode,
        clientRegion,
        clientEnv,
      });
      res.status(lookup.httpStatus).json({
        ok: false,
        errorCode: lookup.errorCode,
        error: describeRoomError(lookup.errorCode, {
          roomCode: lookup.roomCode,
          region: clientRegion || clientEnv,
          expectedRegion: SERVER_REGION,
        }),
        region: SERVER_REGION,
        env: SERVER_ENV,
      });
      return;
    }

    const activeCount = activeMemberCount(lookup.room);
    if (activeCount >= MAX_MEMBERS_PER_ROOM) {
      logRoomError('ROOM_FULL', { via: 'http', roomCode: lookup.room.code });
      res.status(409).json({
        ok: false,
        errorCode: 'ROOM_FULL',
        error: describeRoomError('ROOM_FULL', { roomCode: lookup.room.code }),
        region: SERVER_REGION,
        env: SERVER_ENV,
      });
      return;
    }

    res.json({
      ok: true,
      code: lookup.room.code,
      playerCount: activeCount,
      maxPlayers: MAX_MEMBERS_PER_ROOM,
      expiresAt: lookup.room.expiresAt,
      region: lookup.room.region,
      env: lookup.room.env,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname !== '/ws') {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    const initialMemberId = crypto.randomUUID();
    sendJson(ws, {
      type: 'connected',
      memberId: initialMemberId,
      region: SERVER_REGION,
      env: SERVER_ENV,
    });

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        sendRoomError(ws, 'SERVER_ERROR');
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'relay:join') {
        const code = normalizeRoomCode(msg.code);
        const relayId = sanitizeText(msg.memberId, 128) || initialMemberId;
        if (!validateNormalizedRoomCode(code)) return;
        detachRelaySocket(ws);
        let bucket = relayBuckets.get(code);
        if (!bucket) {
          bucket = new Map();
          relayBuckets.set(code, bucket);
        }
        let stateMap = relayStates.get(code);
        if (!stateMap) {
          stateMap = new Map();
          relayStates.set(code, stateMap);
        }
        bucket.set(relayId, ws);
        relayMeta.set(ws, { memberId: relayId, roomCode: code });
        const arena = getOrCreateArenaRoom(code);
        if (msg.gameMode === 'shoot' || msg.gameMode === 'parkour' || msg.gameMode === 'ronda') {
          arena.gameMode = msg.gameMode;
        }
        if (typeof msg.format === 'string' && VALID_SHOOT_FORMATS.has(msg.format as ShootFormat)) {
          arena.format = msg.format as ShootFormat;
          arena.targetKills = FORMAT_TARGETS[arena.format];
        }
        // Immediately send existing players' latest 3D states + current arena scoreboard to newcomer
        sendJson(ws, {
          type: 'relay:snapshot',
          roomCode: code,
          memberId: relayId,
          players: [...stateMap.values()].filter((p) => p.memberId !== relayId),
          arena: buildArenaScoreboardPayload(code),
        });
        return;
      }

      if (type === 'relay:leave') {
        detachRelaySocket(ws);
        return;
      }

      if (type === 'room:create' || type === 'room:join' || type === 'room:rejoin') {
        const name = sanitizeText(msg.name, 20);
        const rawChar = typeof msg.character === 'string' ? msg.character : 'youssef';
        const character: CharacterId = VALID_CHARACTERS.has(rawChar as CharacterId)
          ? (rawChar as CharacterId)
          : 'youssef';
        const clientRegion = typeof msg.region === 'string' ? msg.region : undefined;
        const clientEnv = typeof msg.env === 'string' ? msg.env : undefined;

        if (!name && type !== 'room:rejoin') {
          sendRoomError(ws, 'AUTH_FAILED');
          return;
        }

        let room: SquadRoom;
        let member: ServerMember;

        if (type === 'room:create') {
          room = createRoomRecord(name, character);
          const token = crypto.randomBytes(16).toString('hex');
          member = {
            id: initialMemberId,
            token,
            name,
            character,
            x: 160,
            y: 420,
            vx: 0,
            vy: 0,
            facing: 1,
            onGround: true,
            speakingLevel: 0,
            muted: false,
            echoes: 0,
            ready: true,
            lastSeen: Date.now(),
            lastChatAt: 0,
            ws,
          };
          room.members.set(member.id, member);
          room.lastActiveAt = Date.now();
          persistRoomsSync();
        } else {
          const lookup = lookupRoomStatus(msg.code, clientRegion, clientEnv);
          if (!lookup.ok) {
            sendRoomError(ws, lookup.errorCode, {
              roomCode: lookup.roomCode,
              region: clientRegion || clientEnv,
              expectedRegion: SERVER_REGION,
            });
            return;
          }
          room = lookup.room;

          const providedToken = typeof msg.memberToken === 'string' ? msg.memberToken : '';
          const existingByToken = providedToken
            ? [...room.members.values()].find((m) => m.token === providedToken)
            : undefined;

          if (type === 'room:rejoin' && !existingByToken) {
            sendRoomError(ws, 'AUTH_FAILED', { roomCode: room.code });
            return;
          }

          if (existingByToken) {
            member = existingByToken;
            member.ws = ws;
            member.lastSeen = Date.now();
            if (name) member.name = name;
            member.character = character;
          } else {
            if (activeMemberCount(room) >= MAX_MEMBERS_PER_ROOM) {
              sendRoomError(ws, 'ROOM_FULL', { roomCode: room.code });
              return;
            }
            const token = crypto.randomBytes(16).toString('hex');
            member = {
              id: initialMemberId,
              token,
              name: name || 'Runner',
              character,
              x: 160,
              y: 420,
              vx: 0,
              vy: 0,
              facing: 1,
              onGround: true,
              speakingLevel: 0,
              muted: false,
              echoes: 0,
              ready: true,
              lastSeen: Date.now(),
              lastChatAt: 0,
              ws,
            };
            room.members.set(member.id, member);
          }
          room.lastActiveAt = Date.now();
          room.expiresAt = Math.max(room.expiresAt, Date.now() + ROOM_TTL_MS);
          persistRoomsSync();
        }

        detachSocketFromRoom(ws, false);
        socketMeta.set(ws, { memberId: member.id, roomCode: room.code });

        sendJson(ws, {
          type: 'room:joined',
          memberId: member.id,
          memberToken: member.token,
          room: serializeRoom(room),
        });
        broadcast(
          room,
          { type: 'member:joined', member: serializeMember(member) },
          member.id
        );
        if (type !== 'room:rejoin') {
          pushSystemMessage(
            room,
            `${member.name} tuned in (${character.toUpperCase()}).`,
            character
          );
        }
        logRoomInfo(type === 'room:rejoin' ? 'member_rejoined' : 'member_joined', {
          roomCode: room.code,
          name: member.name,
          activeMembers: activeMemberCount(room),
        });
        return;
      }

      if (type === 'room:leave') {
        detachSocketFromRoom(ws, true);
        sendJson(ws, { type: 'room:left' });
        return;
      }

      const rMeta = relayMeta.get(ws);
      if (rMeta) {
        if (type === 'member:update') {
          const character =
            typeof msg.character === 'string' && VALID_CHARACTERS.has(msg.character as CharacterId)
              ? (msg.character as CharacterId)
              : undefined;
          const muted = typeof msg.muted === 'boolean' ? msg.muted : undefined;
          const speakingLevel =
            typeof msg.speakingLevel === 'number' && Number.isFinite(msg.speakingLevel)
              ? Math.max(0, Math.min(1, msg.speakingLevel))
              : undefined;
          broadcastRelay(
            rMeta.roomCode,
            {
              type: 'member:state',
              memberId: rMeta.memberId,
              ...(character ? { character } : {}),
              ...(muted !== undefined ? { muted } : {}),
              ...(speakingLevel !== undefined ? { speakingLevel } : {}),
            },
            rMeta.memberId
          );
          return;
        }
        if (type === 'player:move') {
          let stateMap = relayStates.get(rMeta.roomCode);
          if (!stateMap) {
            stateMap = new Map();
            relayStates.set(rMeta.roomCode, stateMap);
          }
          const prev = stateMap.get(rMeta.memberId);
          const next = sanitizeRelayPlayer(rMeta.roomCode, rMeta.memberId, msg, prev);
          stateMap.set(rMeta.memberId, next);
          broadcastRelay(
            rMeta.roomCode,
            {
              type: 'player:moved',
              memberId: next.memberId,
              name: next.name,
              character: next.character,
              x: next.x,
              y: next.y,
              z: next.z,
              vx: next.vx,
              vy: next.vy,
              vz: next.vz,
              yaw: next.yaw,
              onGround: next.onGround,
              animState: next.animState,
              knockedDown: next.knockedDown,
              knockdownTimer: next.knockdownTimer,
              knockdownDirX: next.knockdownDirX,
              knockdownDirZ: next.knockdownDirZ,
              pushSeq: next.pushSeq,
              ts: next.ts,
              team: next.team,
              weapon: next.weapon,
              hp: next.hp,
              alive: next.alive,
              kills: next.kills,
              deaths: next.deaths,
              crouching: next.crouching,
              // Legacy 2D facing compatibility
              facing: msg.facing === -1 ? -1 : 1,
            },
            rMeta.memberId
          );
          if (!prev) {
            broadcastRelay(rMeta.roomCode, buildArenaScoreboardPayload(rMeta.roomCode));
          }
          return;
        }
        if (type === 'ronda:event') {
          const action = sanitizeText(msg.action, 24);
          if (!action) return;
          broadcastRelay(
            rMeta.roomCode,
            {
              type: 'ronda:event',
              action,
              senderId: rMeta.memberId,
              senderName: sanitizeText(msg.senderName, 24) || 'Player',
              cardId: typeof msg.cardId === 'string' ? sanitizeText(msg.cardId, 48) : undefined,
              roundNumber: typeof msg.roundNumber === 'number' ? msg.roundNumber : undefined,
              mode: typeof msg.mode === 'string' ? sanitizeText(msg.mode, 16) : undefined,
              targetScore: typeof msg.targetScore === 'number' ? Math.max(11, Math.min(81, msg.targetScore)) : undefined,
              state: msg.state && typeof msg.state === 'object' ? msg.state : undefined,
              ts: Date.now(),
            },
            rMeta.memberId
          );
          return;
        }
        if (type === 'arena:config') {
          const arena = getOrCreateArenaRoom(rMeta.roomCode);
          if (msg.gameMode === 'shoot' || msg.gameMode === 'parkour' || msg.gameMode === 'ronda') {
            arena.gameMode = msg.gameMode;
          }
          if (typeof msg.format === 'string' && VALID_SHOOT_FORMATS.has(msg.format as ShootFormat)) {
            arena.format = msg.format as ShootFormat;
            arena.targetKills = FORMAT_TARGETS[arena.format];
            // Re-balance teams for connected players when format changes
            const stateMap = relayStates.get(rMeta.roomCode);
            if (stateMap) {
              let idx = 0;
              for (const p of stateMap.values()) {
                p.team = arena.format === 'ffa' ? 'ffa' : idx % 2 === 0 ? 'A' : 'B';
                idx += 1;
              }
            }
          }
          broadcastRelay(rMeta.roomCode, buildArenaScoreboardPayload(rMeta.roomCode));
          return;
        }
        if (type === 'arena:weapon') {
          const weaponRaw = typeof msg.weapon === 'string' ? msg.weapon : '';
          if (!VALID_WEAPONS.has(weaponRaw as WeaponId)) return;
          const stateMap = relayStates.get(rMeta.roomCode);
          const p = stateMap?.get(rMeta.memberId);
          if (p) {
            p.weapon = weaponRaw as WeaponId;
          }
          broadcastRelay(
            rMeta.roomCode,
            { type: 'arena:weapon', memberId: rMeta.memberId, weapon: weaponRaw },
            rMeta.memberId
          );
          return;
        }
        if (type === 'arena:respawn') {
          const arena = getOrCreateArenaRoom(rMeta.roomCode);
          const stateMap = relayStates.get(rMeta.roomCode);
          const p = stateMap?.get(rMeta.memberId);
          if (p) {
            // In squad elimination (2v2 / 4v4), keep dead players spectating until the round resets
            if (isTeamEliminationFormat(arena.format) && stateMap) {
              const teammatesAlive = [...stateMap.values()].some(
                (other) => other.memberId !== p.memberId && other.team === p.team && other.alive
              );
              if (teammatesAlive || arena.roundOver) {
                return;
              }
            }
            p.hp = CLASH_MAX_HP;
            p.alive = true;
            p.x = clampNum(msg.x, -40, 40, p.x);
            p.y = clampNum(msg.y, -2, 10, 0);
            p.z = clampNum(msg.z, -40, 40, p.z);
          }
          broadcastRelay(rMeta.roomCode, buildArenaScoreboardPayload(rMeta.roomCode));
          return;
        }
        if (type === 'arena:reset') {
          const arena = getOrCreateArenaRoom(rMeta.roomCode);
          if (arena.roundResetTimer) {
            clearTimeout(arena.roundResetTimer);
            arena.roundResetTimer = null;
          }
          arena.teamAScore = 0;
          arena.teamBScore = 0;
          arena.matchOver = false;
          arena.winnerTeam = null;
          arena.winnerPlayerId = null;
          arena.winnerName = null;
          arena.roundNumber = 1;
          arena.roundOver = false;
          arena.roundWinnerTeam = null;
          arena.roundWinnerName = null;
          const stateMap = relayStates.get(rMeta.roomCode);
          if (stateMap) {
            for (const p of stateMap.values()) {
              p.hp = CLASH_MAX_HP;
              p.alive = true;
              p.kills = 0;
              p.deaths = 0;
            }
          }
          broadcastRelay(rMeta.roomCode, buildArenaScoreboardPayload(rMeta.roomCode));
          return;
        }
        if (type === 'arena:shoot') {
          const stateMap = relayStates.get(rMeta.roomCode);
          const arena = getOrCreateArenaRoom(rMeta.roomCode);
          const shooter = stateMap?.get(rMeta.memberId);
          const weaponRaw = typeof msg.weapon === 'string' ? msg.weapon : shooter?.weapon || 'ak47';
          const weapon: WeaponId = VALID_WEAPONS.has(weaponRaw as WeaponId) ? (weaponRaw as WeaponId) : 'ak47';
          const rule = WEAPON_RULES[weapon];
          const now = Date.now();
          if (shooter) {
            if (!shooter.alive || arena.matchOver) return;
            if (now - shooter.lastShotAt < rule.minIntervalMs) return;
            shooter.lastShotAt = now;
            shooter.weapon = weapon;
          }
          const originX = clampNum(msg.originX, -40, 40, shooter?.x ?? 0);
          const originY = clampNum(msg.originY, 0, 12, (shooter?.y ?? 0) + 1.45);
          const originZ = clampNum(msg.originZ, -40, 40, shooter?.z ?? 0);
          let hitX = clampNum(msg.hitX, -80, 80, originX);
          let hitY = clampNum(msg.hitY, -2, 30, originY);
          let hitZ = clampNum(msg.hitZ, -80, 80, originZ);
          const headshot = Boolean(msg.headshot);
          let hitPlayerId: string | null =
            typeof msg.hitPlayerId === 'string' && msg.hitPlayerId !== rMeta.memberId
              ? sanitizeText(msg.hitPlayerId, 128)
              : null;
          let appliedDmg = 0;
          let hitEvent: Record<string, unknown> | null = null;
          let scoreboardChanged = false;

          if (hitPlayerId && stateMap) {
            const target = stateMap.get(hitPlayerId);
            const friendly =
              arena.format !== 'ffa' &&
              shooter &&
              target &&
              shooter.team !== 'ffa' &&
              shooter.team === target.team;
            if (target && target.alive && !friendly) {
              const dist = Math.hypot(target.x - originX, target.z - originZ);
              const los = validateServerShotLineOfSight(
                CLASH_COVERS,
                shooter ? { x: shooter.x, y: shooter.y, z: shooter.z } : null,
                { x: originX, y: originY, z: originZ },
                { x: hitX, y: hitY, z: hitZ },
                { x: target.x, y: target.y, z: target.z, crouching: target.crouching }
              );
              if (!los.allowed) {
                // Blocked by solid cover or target already crouched/moved out of ray!
                // Stop bullet tracer at the cover point and deal ZERO damage.
                hitPlayerId = null;
                hitX = los.blockX;
                hitY = los.blockY;
                hitZ = los.blockZ;
              } else if (dist <= 75) {
                appliedDmg = headshot ? rule.hsDmg : rule.dmg;
                target.hp = Math.max(0, target.hp - appliedDmg);
                const killed = target.hp <= 0;
                if (killed) {
                  target.alive = false;
                  target.deaths += 1;
                  if (shooter) shooter.kills += 1;
                  if (arena.format !== 'ffa') {
                    if (shooter?.team === 'A') arena.teamAScore += 1;
                    else if (shooter?.team === 'B') arena.teamBScore += 1;
                    if (arena.teamAScore >= arena.targetKills) {
                      arena.matchOver = true;
                      arena.winnerTeam = 'A';
                      arena.winnerName = 'Team A';
                    } else if (arena.teamBScore >= arena.targetKills) {
                      arena.matchOver = true;
                      arena.winnerTeam = 'B';
                      arena.winnerName = 'Team B';
                    }
                  } else if (shooter && shooter.kills >= arena.targetKills) {
                    arena.matchOver = true;
                    arena.winnerTeam = 'ffa';
                    arena.winnerPlayerId = shooter.memberId;
                    arena.winnerName = shooter.name || 'Winner';
                  }
                  scoreboardChanged = true;
                }
                hitEvent = {
                  type: 'arena:hit',
                  eventId: crypto.randomUUID(),
                  attackerId: rMeta.memberId,
                  attackerName: shooter?.name || sanitizeText(msg.shooterName, 24) || 'Runner',
                  targetId: target.memberId,
                  targetName: target.name || 'Runner',
                  weapon,
                  damage: appliedDmg,
                  headshot,
                  remainingHp: target.hp,
                  killed,
                  ts: now,
                };
              } else {
                hitPlayerId = null;
              }
            } else {
              hitPlayerId = null;
            }
          }

          broadcastRelay(rMeta.roomCode, {
            type: 'arena:shot',
            eventId: crypto.randomUUID(),
            shooterId: rMeta.memberId,
            shooterName: shooter?.name || sanitizeText(msg.shooterName, 24) || 'Runner',
            weapon,
            originX,
            originY,
            originZ,
            hitX,
            hitY,
            hitZ,
            hitPlayerId,
            damage: appliedDmg,
            headshot,
            ts: now,
          });
          if (hitEvent) {
            broadcastRelay(rMeta.roomCode, hitEvent);
          }
          if (scoreboardChanged) {
            broadcastRelay(rMeta.roomCode, buildArenaScoreboardPayload(rMeta.roomCode));
            checkRoundElimination(rMeta.roomCode);
          }
          return;
        }
        if (type === 'player:push') {
          const stateMap = relayStates.get(rMeta.roomCode);
          const attacker = stateMap?.get(rMeta.memberId);
          const now = Date.now();
          if (attacker && now - attacker.lastPushAt < 380) {
            return;
          }
          if (attacker) {
            attacker.lastPushAt = now;
          }
          const originX = clampNum(msg.originX, -50, 500, attacker?.x ?? 0);
          const originY = clampNum(msg.originY, -40, 120, attacker?.y ?? 0);
          const originZ = clampNum(msg.originZ, -50, 50, attacker?.z ?? 0);
          const rawDx = clampNum(msg.dirX, -1, 1, 0);
          const rawDz = clampNum(msg.dirZ, -1, 1, 1);
          const dLen = Math.hypot(rawDx, rawDz) || 1;
          let dirX = rawDx / dLen;
          let dirZ = rawDz / dLen;

          // Validate optional targetId against last known server position so pushes stay fair
          let targetId: string | null =
            typeof msg.targetId === 'string' && msg.targetId !== rMeta.memberId
              ? sanitizeText(msg.targetId, 128)
              : null;
          if (targetId && stateMap) {
            const targetState = stateMap.get(targetId);
            if (targetState) {
              const distXZ = Math.hypot(targetState.x - originX, targetState.z - originZ);
              const distY = Math.abs(targetState.y - originY);
              if (distXZ > 4.2 || distY > 2.8) {
                targetId = null;
              } else if (distXZ > 0.05) {
                dirX = (targetState.x - originX) / distXZ;
                dirZ = (targetState.z - originZ) / distXZ;
              }
            }
          }

          const payload = {
            type: 'player:pushed',
            eventId: crypto.randomUUID(),
            attackerId: rMeta.memberId,
            attackerName: sanitizeText(msg.attackerName, 24) || attacker?.name || 'Runner',
            targetId,
            originX,
            originY,
            originZ,
            dirX,
            dirZ,
            impulseSpeed: 9.2,
            liftVel: 4.8,
            knockdownDuration: 1.45,
            ts: now,
          };
          broadcastRelay(rMeta.roomCode, payload);
          return;
        }
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const member = room.members.get(meta.memberId);
      if (!member) return;
      member.lastSeen = Date.now();
      room.lastActiveAt = Date.now();

      if (type === 'member:update') {
        if (typeof msg.character === 'string' && VALID_CHARACTERS.has(msg.character as CharacterId)) {
          member.character = msg.character as CharacterId;
        }
        if (typeof msg.muted === 'boolean') {
          member.muted = msg.muted;
        }
        if (typeof msg.speakingLevel === 'number' && Number.isFinite(msg.speakingLevel)) {
          member.speakingLevel = Math.max(0, Math.min(1, msg.speakingLevel));
        }
        broadcast(
          room,
          {
            type: 'member:state',
            memberId: member.id,
            character: member.character,
            muted: member.muted,
            speakingLevel: member.speakingLevel,
          },
          member.id
        );
        return;
      }

      if (type === 'player:move') {
        if (typeof msg.x === 'number' && Number.isFinite(msg.x)) {
          member.x = Math.max(-200, Math.min(5000, msg.x));
        }
        if (typeof msg.y === 'number' && Number.isFinite(msg.y)) {
          member.y = Math.max(-400, Math.min(1600, msg.y));
        }
        if (typeof msg.vx === 'number' && Number.isFinite(msg.vx)) {
          member.vx = Math.max(-1500, Math.min(1500, msg.vx));
        }
        if (typeof msg.vy === 'number' && Number.isFinite(msg.vy)) {
          member.vy = Math.max(-1500, Math.min(1500, msg.vy));
        }
        member.facing = msg.facing === -1 ? -1 : 1;
        member.onGround = Boolean(msg.onGround);

        broadcast(
          room,
          {
            type: 'player:moved',
            memberId: member.id,
            x: member.x,
            y: member.y,
            vx: member.vx,
            vy: member.vy,
            facing: member.facing,
            onGround: member.onGround,
          },
          member.id
        );
        return;
      }

      if (type === 'echo:collect') {
        const echoId = sanitizeText(msg.echoId, 24);
        if (!echoId || room.collectedEchoIds.has(echoId)) return;
        room.collectedEchoIds.add(echoId);
        member.echoes += 1;
        schedulePersist();
        broadcast(room, {
          type: 'echo:collected',
          echoId,
          byMemberId: member.id,
          byName: member.name,
          memberEchoes: member.echoes,
        });
        return;
      }

      if (type === 'match:reset') {
        room.collectedEchoIds.clear();
        room.matchStartedAt = Date.now();
        for (const m of room.members.values()) {
          m.echoes = 0;
        }
        schedulePersist();
        broadcast(room, {
          type: 'match:started',
          startedAt: room.matchStartedAt,
        });
        return;
      }

      if (type === 'ping:drop') {
        const label = sanitizeText(msg.label, 32) || 'Echo Here';
        const x =
          typeof msg.x === 'number' && Number.isFinite(msg.x)
            ? Math.max(0, Math.min(5000, msg.x))
            : member.x;
        const y =
          typeof msg.y === 'number' && Number.isFinite(msg.y)
            ? Math.max(0, Math.min(1400, msg.y))
            : member.y;
        const ping: RoomPing = {
          id: crypto.randomUUID(),
          senderName: member.name,
          character: member.character,
          label,
          x,
          y,
          createdAt: Date.now(),
        };
        room.pings.push(ping);
        if (room.pings.length > 8) room.pings = room.pings.slice(-8);
        broadcast(room, { type: 'ping:created', ping });
        return;
      }

      if (type === 'chat:send') {
        const now = Date.now();
        if (now - member.lastChatAt < 350) return;
        const text = sanitizeText(msg.text, 160);
        if (!text) return;
        member.lastChatAt = now;

        const chatMsg: RoomMessage = {
          id: crypto.randomUUID(),
          senderId: member.id,
          senderName: member.name,
          character: member.character,
          text,
          kind: msg.kind === 'ping' ? 'ping' : 'chat',
          timestamp: now,
        };
        room.messages.push(chatMsg);
        if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
          room.messages = room.messages.slice(-MAX_MESSAGES_PER_ROOM);
        }
        schedulePersist();
        broadcast(room, { type: 'chat:message', message: chatMsg });
        return;
      }

      if (type === 'rtc:signal') {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.members.get(targetId);
        if (!target || target.id === member.id || !target.ws) return;
        sendJson(target.ws, {
          type: 'rtc:signal',
          fromId: member.id,
          signal: msg.signal,
        });
      }
    });

    ws.on('close', () => {
      detachRelaySocket(ws);
      detachSocketFromRoom(ws, false);
    });

    ws.on('error', () => {
      detachRelaySocket(ws);
      detachSocketFromRoom(ws, false);
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: {
          server,
          path: '/__vite_hmr',
        },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    logRoomInfo('server_started', { port: PORT, loadedRooms: rooms.size });
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
