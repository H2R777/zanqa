import { type RondaMatchMode } from './rondaEngine';
import type { RondaSyncSeat } from './rondaSync';

export interface RondaSeatPlayer {
  id: string;
  name: string;
  isHost: boolean;
  isBot: boolean;
  ready: boolean;
  team: 0 | 1;
  level: number;
}

export interface RondaRoomMessage {
  id: string;
  sender: string;
  text: string;
  ts: number;
}

export interface RondaRoom {
  code: string;
  name: string;
  mode: RondaMatchMode;
  isPublic: boolean;
  entryCoins: number;
  targetScore: number;
  maxPlayers: number;
  players: RondaSeatPlayer[];
  messages: RondaRoomMessage[];
  /** Shared deck seed when launched from a synced (Supabase Presence) room. */
  syncSeed?: number;
  /** Absolute seats (real peers + filled bots) shared by every client. */
  syncSeats?: RondaSyncSeat[];
}

export const PUBLIC_RONDA_ROOMS: RondaRoom[] = [
  {
    code: 'RND77K',
    name: 'RONDA Casa Sunset',
    mode: '1v1',
    isPublic: true,
    entryCoins: 100,
    targetScore: 21,
    maxPlayers: 2,
    players: [
      { id: 'host-1', name: 'Amine_Casa', isHost: true, isBot: false, ready: true, team: 0, level: 94 },
    ],
    messages: [{ id: 'm1', sender: 'Amine_Casa', text: 'Salam! Ready for 1v1 Ronda?', ts: Date.now() - 20000 }],
  },
  {
    code: 'MAR42Q',
    name: 'RONDA Marrakech 2v2',
    mode: '2v2',
    isPublic: true,
    entryCoins: 250,
    targetScore: 31,
    maxPlayers: 4,
    players: [
      { id: 'host-2', name: 'Salma_Rabat', isHost: true, isBot: false, ready: true, team: 0, level: 99 },
      { id: 'bot-2a', name: 'Hamza', isHost: false, isBot: true, ready: true, team: 1, level: 88 },
      { id: 'bot-2b', name: 'Kenza', isHost: false, isBot: true, ready: true, team: 0, level: 85 },
    ],
    messages: [{ id: 'm2', sender: 'Salma_Rabat', text: 'Need 1 more player for 2v2!', ts: Date.now() - 45000 }],
  },
  {
    code: 'FEZ18M',
    name: 'RONDA Quick Match',
    mode: 'quick',
    isPublic: true,
    entryCoins: 0,
    targetScore: 15,
    maxPlayers: 2,
    players: [
      { id: 'host-3', name: 'Redouane_Fes', isHost: true, isBot: false, ready: true, team: 0, level: 82 },
    ],
    messages: [{ id: 'm3', sender: 'Redouane_Fes', text: 'Fast game, free entry!', ts: Date.now() - 60000 }],
  },
];

const BOT_POOL = ['Amine', 'Salma', 'Mehdi', 'Kenza', 'Hamza', 'Lina', 'Yassine', 'Nadia'];

export function generateRondaRoomCode(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function getMaxPlayersForRondaMode(mode: RondaMatchMode): number {
  if (mode === '4v4') return 8;
  if (mode === '2v2') return 4;
  return 2;
}

export function createLocalRondaRoom(opts: {
  hostName: string;
  hostLevel: number;
  mode: RondaMatchMode;
  isPublic: boolean;
  entryCoins: number;
  targetScore: number;
  roomName?: string;
}): RondaRoom {
  const maxPlayers = getMaxPlayersForRondaMode(opts.mode);
  const code = generateRondaRoomCode();
  return {
    code,
    name: opts.roomName?.trim() || `RONDA · ${opts.mode.toUpperCase()}`,
    mode: opts.mode,
    isPublic: opts.isPublic,
    entryCoins: opts.entryCoins,
    targetScore: opts.targetScore,
    maxPlayers,
    players: [
      {
        id: 'local-host',
        name: opts.hostName || 'ZANQA',
        isHost: true,
        isBot: false,
        ready: true,
        team: 0,
        level: opts.hostLevel,
      },
    ],
    messages: [
      {
        id: `sys-${Date.now()}`,
        sender: 'RONDA',
        text: `Room ${code} created. Invite friends or fill with AI bots to start.`,
        ts: Date.now(),
      },
    ],
  };
}

export function addBotToRondaRoom(room: RondaRoom): RondaRoom {
  if (room.players.length >= room.maxPlayers) return room;
  const used = new Set(room.players.map((p) => p.name));
  const pick = BOT_POOL.find((n) => !used.has(n)) || `Bot ${room.players.length + 1}`;
  const team0 = room.players.filter((p) => p.team === 0).length;
  const team1 = room.players.filter((p) => p.team === 1).length;
  const team: 0 | 1 = team1 <= team0 ? 1 : 0;
  return {
    ...room,
    players: [
      ...room.players,
      {
        id: `bot-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        name: pick,
        isHost: false,
        isBot: true,
        ready: true,
        team,
        level: 75 + Math.floor(Math.random() * 20),
      },
    ],
    messages: [
      ...room.messages,
      { id: `bot-join-${Date.now()}`, sender: pick, text: 'Ready to play Ronda!', ts: Date.now() },
    ].slice(-30),
  };
}

export function fillRondaRoomWithBots(room: RondaRoom): RondaRoom {
  let next = room;
  while (next.players.length < next.maxPlayers) {
    next = addBotToRondaRoom(next);
  }
  return next;
}
