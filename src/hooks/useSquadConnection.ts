import { useCallback, useEffect, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  Timestamp,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { MutableRefObject } from 'react';
import {
  ArenaIceEvent,
  ArenaHitEvent,
  ArenaRoundEvent,
  ArenaScoreboardState,
  ArenaShotEvent,
  CharacterId,
  GameMode,
  PlayerAnimState,
  PlayerSyncPacket,
  PushEventPayload,
  RoomMember,
  RoomMessage,
  RoomPing,
  ShootFormat,
  TeamId,
  WeaponId,
  getMaxPlayersForFormat,
  getShootFormatMeta,
  getWeaponById,
} from '../shared/types';
import {
  ICE_WALL_MAX_PER_PLAYER,
  segmentIntersectsIceWall,
  type IceWallBlock,
} from '../game/clashArena';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_TTL_MS,
  RoomErrorCode,
  describeRoomError,
  normalizeRoomCode,
  validateNormalizedRoomCode,
} from '../shared/roomCode';
import {
  APP_REGION,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
  signOutUser,
} from '../lib/firebase';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export interface SquadConnectionState {
  authReady: boolean;
  user: User | null;
  connected: boolean;
  wsConnected: boolean;
  memberId: string | null;
  roomCode: string | null;
  roomHostId: string | null;
  isRoomHost: boolean;
  isPublicRoom: boolean;
  roomLevelId: string | null;
  roomMatchStartedAtMs: number;
  roomGameMode: GameMode;
  roomShootFormat: ShootFormat;
  roomTargetKills: number;
  arenaScoreboard: ArenaScoreboardState | null;
  region: string;
  members: RoomMember[];
  messages: RoomMessage[];
  pings: RoomPing[];
  collectedEchoIds: string[];
  remoteStatesRef: MutableRefObject<Map<string, PlayerSyncPacket>>;
  onRemotePushRef: MutableRefObject<((evt: PushEventPayload) => void) | null>;
  onArenaShotRef: MutableRefObject<((evt: ArenaShotEvent) => void) | null>;
  onArenaIceRef: MutableRefObject<((evt: ArenaIceEvent) => void) | null>;
  onArenaIceClearRef: MutableRefObject<(() => void) | null>;
  onArenaHitRef: MutableRefObject<((evt: ArenaHitEvent) => void) | null>;
  onArenaRoundRef: MutableRefObject<((evt: ArenaRoundEvent) => void) | null>;
  onRondaEventRef: MutableRefObject<((evt: Record<string, unknown>) => void) | null>;
  joining: boolean;
  joinStatus: string | null;
  error: string | null;
  errorCode: RoomErrorCode | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  createRoom: (
    name: string,
    character: CharacterId,
    opts?: { isPublic?: boolean; levelId?: string; gameMode?: GameMode; shootFormat?: ShootFormat }
  ) => Promise<string | null>;
  joinRoom: (code: string, name: string, character: CharacterId) => Promise<boolean>;
  findOrCreateOnlineMatch: (
    name: string,
    character: CharacterId,
    levelId: string,
    opts?: { gameMode?: GameMode; shootFormat?: ShootFormat }
  ) => Promise<string | null>;
  setRoomLevel: (levelId: string) => void;
  launchRoomMatch: (payload: { levelId: string; gameMode: GameMode; shootFormat: ShootFormat }) => void;
  setRoomModeAndFormat: (gameMode: GameMode, shootFormat: ShootFormat) => void;
  leaveRoom: () => Promise<void>;
  sendChat: (text: string, kind?: 'chat' | 'ping') => void;
  sendMove: (payload: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    facing: 1 | -1;
    onGround: boolean;
  }) => void;
  sendMove3D: (payload: {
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
    character: CharacterId;
    team?: TeamId;
    weapon?: WeaponId;
    hp?: number;
    alive?: boolean;
    kills?: number;
    deaths?: number;
    crouching?: boolean;
    prone?: boolean;
    ads?: boolean;
  }) => void;
  sendPush: (payload: {
    targetId: string | null;
    originX: number;
    originY: number;
    originZ: number;
    dirX: number;
    dirZ: number;
  }) => void;
  sendArenaConfig: (gameMode: GameMode, format: ShootFormat) => void;
  sendArenaShoot: (payload: {
    weapon: WeaponId;
    originX: number;
    originY: number;
    originZ: number;
    hitX: number;
    hitY: number;
    hitZ: number;
    hitPlayerId: string | null;
    headshot: boolean;
  }) => void;
  sendArenaWeapon: (weapon: WeaponId) => void;
  sendArenaRespawn: (x: number, y: number, z: number) => void;
  sendArenaReset: () => void;
  sendArenaIce: (wall: ArenaIceEvent) => void;
  sendVoiceState: (speakingLevel: number, muted: boolean, character: CharacterId) => void;
  sendEchoCollected: (echoId: string) => void;
  sendMatchReset: () => void;
  sendRondaEvent: (payload: Record<string, unknown>) => void;
  dropPing: (label: string, x: number, y: number) => void;
  clearError: () => void;
}

const SESSION_ROOM_KEY = 'zanqa_active_room_v2';

function generateNormalizedCode(): string {
  const arr = new Uint8Array(ROOM_CODE_LENGTH);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[arr[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

function logClientRoomError(code: RoomErrorCode, meta: Record<string, unknown>): void {
  console.warn('[ROOM_ERROR]', code, JSON.stringify({ region: APP_REGION, ...meta }));
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function saveSessionRoom(code: string | null): void {
  try {
    if (code) sessionStorage.setItem(SESSION_ROOM_KEY, code);
    else sessionStorage.removeItem(SESSION_ROOM_KEY);
  } catch {
    // ignore storage errors
  }
}

function readSessionRoom(): string | null {
  try {
    const val = sessionStorage.getItem(SESSION_ROOM_KEY);
    return val ? normalizeRoomCode(val) : null;
  } catch {
    return null;
  }
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

interface HostArenaPlayer {
  memberId: string;
  name: string;
  team: TeamId;
  weapon: WeaponId;
  hp: number;
  alive: boolean;
  kills: number;
  deaths: number;
}

interface HostArenaState {
  format: ShootFormat;
  matchOver: boolean;
  winnerTeam: TeamId | null;
  winnerPlayerId: string | null;
  winnerName: string | null;
  teamAScore: number;
  teamBScore: number;
  players: Map<string, HostArenaPlayer>;
}

function createHostArenaState(format: ShootFormat): HostArenaState {
  return {
    format,
    matchOver: false,
    winnerTeam: null,
    winnerPlayerId: null,
    winnerName: null,
    teamAScore: 0,
    teamBScore: 0,
    players: new Map(),
  };
}

export function useSquadConnection(): SquadConnectionState {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [isPublicRoom, setIsPublicRoom] = useState(false);
  const [roomLevelId, setRoomLevelId] = useState<string | null>(null);
  const [roomMatchStartedAtMs, setRoomMatchStartedAtMs] = useState<number>(0);
  const [roomGameMode, setRoomGameMode] = useState<GameMode>('parkour');
  const [roomShootFormat, setRoomShootFormat] = useState<ShootFormat>('4v4');
  const [roomTargetKills, setRoomTargetKills] = useState<number>(16);
  const [roomHostId, setRoomHostId] = useState<string | null>(null);
  const roomHostIdRef = useRef<string | null>(null);
  const roomTargetKillsRef = useRef<number>(16);
  const [arenaScoreboard, setArenaScoreboard] = useState<ArenaScoreboardState | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [pings, setPings] = useState<RoomPing[]>([]);
  const [collectedEchoIds, setCollectedEchoIds] = useState<string[]>([]);
  const [joining, setJoining] = useState(false);
  const [joinStatus, setJoinStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<RoomErrorCode | null>(null);

  // Ephemeral low-latency WebSocket refs (zero React re-renders during 30Hz movement!)
  const wsRef = useRef<WebSocket | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const wsPositionsRef = useRef<Map<string, Partial<RoomMember>>>(new Map());
  const remoteStatesRef = useRef<Map<string, PlayerSyncPacket>>(new Map());
  const onRemotePushRef = useRef<((evt: PushEventPayload) => void) | null>(null);
  const onArenaShotRef = useRef<((evt: ArenaShotEvent) => void) | null>(null);
  const onArenaHitRef = useRef<((evt: ArenaHitEvent) => void) | null>(null);
  const onArenaIceRef = useRef<((evt: ArenaIceEvent) => void) | null>(null);
  const onArenaIceClearRef = useRef<(() => void) | null>(null);
  const hostIceWallsRef = useRef(new Map<string, IceWallBlock>());
  const onArenaRoundRef = useRef<((evt: ArenaRoundEvent) => void) | null>(null);
  const onRondaEventRef = useRef<((evt: Record<string, unknown>) => void) | null>(null);
  const realtimeChannelRef = useRef<RealtimeChannel | null>(null);
  const relayJoinedRef = useRef(false);
  const relayHandlerRef = useRef<((data: Record<string, unknown>) => void) | null>(null);
  const lastSentPacketRef = useRef<Record<string, unknown> | null>(null);
  const lastScoreboardRef = useRef<ArenaScoreboardState | null>(null);
  const presenceOnlyIdsRef = useRef<Set<string>>(new Set());
  const hostArenaRef = useRef<HostArenaState>(createHostArenaState('4v4'));
  const membersRef = useRef<RoomMember[]>([]);
  const hostScoreboardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const broadcastHostScoreboardRef = useRef<(() => void) | null>(null);
  const safeWsSend = useCallback((ws: WebSocket | null, payload: Record<string, unknown>) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch (err) {
      console.warn('[WS_SEND_IGNORED]', err instanceof Error ? err.message : String(err));
    }
  }, []);
  const lastDbPosWriteRef = useRef<number>(0);
  const currentCharRef = useRef<CharacterId>('youssef');
  const currentNameRef = useRef<string>('Runner');
  const roomGameModeRef = useRef<GameMode>('parkour');
  const roomShootFormatRef = useRef<ShootFormat>('4v4');
  roomGameModeRef.current = roomGameMode;
  roomShootFormatRef.current = roomShootFormat;
  roomTargetKillsRef.current = roomTargetKills;

  const setStructuredError = useCallback(
    (code: RoomErrorCode, opts?: { roomCode?: string; region?: string; expectedRegion?: string }) => {
      const msg = describeRoomError(code, opts);
      logClientRoomError(code, { ...opts });
      setErrorCode(code);
      setError(msg);
    },
    []
  );

  const clearError = useCallback(() => {
    setError(null);
    setErrorCode(null);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Auto-restore active room after page reload / mobile app switch
  useEffect(() => {
    if (!authReady || !user || roomCode) return;
    const saved = readSessionRoom();
    if (!saved || !validateNormalizedRoomCode(saved)) return;
    void (async () => {
      try {
        const snap = await getDoc(doc(db, 'rooms', saved));
        if (!snap.exists()) {
          saveSessionRoom(null);
          return;
        }
        const data = snap.data();
        if (
          Array.isArray(data.memberIds) &&
          data.memberIds.includes(user.uid) &&
          data.status !== 'expired' &&
          Number(data.expiresAtMs || 0) > Date.now()
        ) {
          setRoomCode(saved);
        } else {
          saveSessionRoom(null);
        }
      } catch {
        // leave silently on startup restore
      }
    })();
  }, [authReady, user, roomCode]);

  // Firestore real-time subscriptions (gated on authReady + user + roomCode)
  useEffect(() => {
    if (!authReady || !user || !roomCode) return;

    const roomRef = doc(db, 'rooms', roomCode);
    const unsubRoom = onSnapshot(
      roomRef,
      (snap) => {
        if (!snap.exists()) {
          saveSessionRoom(null);
          setRoomCode(null);
          setMembers([]);
          setMessages([]);
          setPings([]);
          setCollectedEchoIds([]);
          setStructuredError('ROOM_NOT_FOUND', { roomCode });
          return;
        }
        const data = snap.data();
        if (data.status === 'expired' || Number(data.expiresAtMs || 0) <= Date.now()) {
          setStructuredError('ROOM_EXPIRED', { roomCode });
        }
        if (typeof data.hostId === 'string' && data.hostId.length > 0) {
          setRoomHostId(data.hostId);
          roomHostIdRef.current = data.hostId;
        }
        setIsPublicRoom(Boolean(data.isPublic));
        if (typeof data.levelId === 'string' && data.levelId.length > 0) {
          setRoomLevelId(data.levelId);
        }
        if (data.gameMode === 'shoot' || data.gameMode === 'parkour' || data.gameMode === 'ronda') {
          setRoomGameMode(data.gameMode);
        }
        if (
          data.shootFormat === '1v1' ||
          data.shootFormat === '2v2' ||
          data.shootFormat === '4v4' ||
          data.shootFormat === 'ffa'
        ) {
          setRoomShootFormat(data.shootFormat);
        }
        if (typeof data.targetKills === 'number' && data.targetKills > 0) {
          setRoomTargetKills(data.targetKills);
        }
        if (typeof data.matchStartedAtMs === 'number') {
          setRoomMatchStartedAtMs(data.matchStartedAtMs);
        }
        setCollectedEchoIds(Array.isArray(data.collectedEchoIds) ? data.collectedEchoIds : []);
      },
      (err) => {
        console.warn('[ROOM_SUB_WARN]', `rooms/${roomCode}`, err instanceof Error ? err.message : String(err));
      }
    );

    const membersQuery = query(collection(db, 'rooms', roomCode, 'members'), limit(8));
    const unsubMembers = onSnapshot(
      membersQuery,
      (snap) => {
        const list: RoomMember[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const wsOverlay = wsPositionsRef.current.get(docSnap.id);
          list.push({
            id: docSnap.id,
            name: String(d.name || 'Runner'),
            character: (d.character as CharacterId) || 'youssef',
            x: wsOverlay?.x ?? Number(d.x ?? 160),
            y: wsOverlay?.y ?? Number(d.y ?? 420),
            vx: wsOverlay?.vx ?? 0,
            vy: wsOverlay?.vy ?? 0,
            facing: (wsOverlay?.facing ?? d.facing) === -1 ? -1 : 1,
            onGround: wsOverlay?.onGround ?? true,
            speakingLevel: wsOverlay?.speakingLevel ?? 0,
            muted: wsOverlay?.muted ?? Boolean(d.muted),
            echoes: Number(d.echoes ?? 0),
            ready: Boolean(d.ready),
            team: (wsOverlay?.team ?? d.team) as TeamId | undefined,
            weapon: (wsOverlay?.weapon ?? d.weapon) as WeaponId | undefined,
          });
        });
        setMembers(list);
      },
      (err) => {
        console.warn('[ROOM_SUB_WARN]', `rooms/${roomCode}/members`, err instanceof Error ? err.message : String(err));
      }
    );

    const messagesQuery = query(
      collection(db, 'rooms', roomCode, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const unsubMessages = onSnapshot(
      messagesQuery,
      (snap) => {
        const list: RoomMessage[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            id: docSnap.id,
            senderId: String(d.senderId || ''),
            senderName: String(d.senderName || 'Squad'),
            character: (d.character as CharacterId) || 'youssef',
            text: String(d.text || ''),
            kind: d.kind === 'ping' ? 'ping' : d.kind === 'system' ? 'system' : 'chat',
            timestamp: toMs(d.createdAt),
          });
        });
        list.reverse();
        setMessages(list);
      },
      (err) => {
        console.warn('[ROOM_SUB_WARN]', `rooms/${roomCode}/messages`, err instanceof Error ? err.message : String(err));
      }
    );

    const pingsQuery = query(
      collection(db, 'rooms', roomCode, 'pings'),
      orderBy('createdAt', 'desc'),
      limit(8)
    );
    const unsubPings = onSnapshot(
      pingsQuery,
      (snap) => {
        const now = Date.now();
        const list: RoomPing[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const createdAt = toMs(d.createdAt);
          if (now - createdAt < 12000) {
            list.push({
              id: docSnap.id,
              senderName: String(d.senderName || 'Squad'),
              character: (d.character as CharacterId) || 'youssef',
              label: String(d.label || 'Echo Here'),
              x: Number(d.x ?? 160),
              y: Number(d.y ?? 420),
              createdAt,
            });
          }
        });
        setPings(list);
      },
      (err) => {
        console.warn('[ROOM_SUB_WARN]', `rooms/${roomCode}/pings`, err instanceof Error ? err.message : String(err));
      }
    );

    return () => {
      unsubRoom();
      unsubMembers();
      unsubMessages();
      unsubPings();
    };
  }, [authReady, user, roomCode, setStructuredError]);


  const broadcastMesh = useCallback((payload: Record<string, unknown>) => {
    const ch = realtimeChannelRef.current;
    if (!ch) return;
    void ch
      .send({ type: 'broadcast', event: 'relay', payload })
      .catch(() => {});
  }, []);

  // Replicates the server.ts relay enrichments on the client mesh so the
  // existing message handlers keep working unchanged over Supabase Broadcast.
  const toMeshPayload = useCallback((payload: Record<string, unknown>): Record<string, unknown> => {
    const uid = auth.currentUser?.uid ?? '';
    const type = typeof payload.type === 'string' ? payload.type : '';
    if (type === 'player:move') {
      return {
        ...payload,
        type: 'player:moved',
        memberId: uid,
        name: typeof payload.name === 'string' ? payload.name : currentNameRef.current,
        character:
          typeof payload.character === 'string' ? payload.character : currentCharRef.current,
        ts: typeof payload.ts === 'number' ? payload.ts : Date.now(),
        _from: uid,
      };
    }
    if (type === 'player:push') {
      const rawDx = Number(payload.dirX ?? 0) || 0;
      const rawDz = Number(payload.dirZ ?? 1) || 1;
      const len = Math.hypot(rawDx, rawDz) || 1;
      return {
        type: 'player:pushed',
        eventId: crypto.randomUUID(),
        attackerId: uid,
        attackerName: currentNameRef.current,
        targetId: typeof payload.targetId === 'string' ? payload.targetId : null,
        originX: Number(payload.originX ?? 0),
        originY: Number(payload.originY ?? 0),
        originZ: Number(payload.originZ ?? 0),
        dirX: rawDx / len,
        dirZ: rawDz / len,
        impulseSpeed: 9.2,
        liftVel: 4.8,
        knockdownDuration: 1.45,
        ts: Date.now(),
        _from: uid,
      };
    }
    if (type === 'arena:shoot') {
      return {
        ...payload,
        eventId: crypto.randomUUID(),
        shooterId: uid,
        shooterName: currentNameRef.current,
        ts: Date.now(),
        _from: uid,
      };
    }
    if (type === 'arena:weapon') {
      return { type: 'arena:weapon', memberId: uid, weapon: payload.weapon, _from: uid };
    }
    if (type === 'arena:respawn') {
      return {
        type: 'arena:respawn',
        memberId: uid,
        x: payload.x,
        y: payload.y,
        z: payload.z,
        _from: uid,
      };
    }
    if (type === 'ronda:event') {
      return {
        ...payload,
        senderId: uid,
        senderName:
          typeof payload.senderName === 'string' ? payload.senderName : currentNameRef.current,
        ts: Date.now(),
        _from: uid,
      };
    }
    if (type === 'member:update') {
      return { ...payload, memberId: uid, _from: uid };
    }
    return { ...payload, _from: uid };
  }, []);

  const ensureHostPlayer = useCallback(
    (memberId: string, patch: Partial<HostArenaPlayer> = {}): HostArenaPlayer => {
      const st = hostArenaRef.current;
      let player = st.players.get(memberId);
      if (!player) {
        const team: TeamId =
          st.format === 'ffa' ? 'ffa' : st.players.size % 2 === 0 ? 'A' : 'B';
        player = {
          memberId,
          name: patch.name || 'Runner',
          team: patch.team || team,
          weapon: patch.weapon || 'ak47',
          hp: 100,
          alive: true,
          kills: 0,
          deaths: 0,
        };
        st.players.set(memberId, player);
        // New arena player at the host: push a fresh scoreboard shortly so
        // everyone learns the balanced teams (previously teams only synced
        // on config/kill, leaving everyone on the default team and making
        // every shot look like friendly fire).
        if (roomHostIdRef.current && roomHostIdRef.current === (auth.currentUser?.uid ?? '')) {
          if (hostScoreboardTimerRef.current) clearTimeout(hostScoreboardTimerRef.current);
          hostScoreboardTimerRef.current = setTimeout(() => {
            broadcastHostScoreboardRef.current?.();
          }, 300);
        }
      }
      if (patch.name) player.name = patch.name;
      if (patch.weapon) player.weapon = patch.weapon;
      if (patch.team) player.team = patch.team;
      return player;
    },
    []
  );

  // Host registers itself FIRST (team A), then every room member in order —
  // deterministic balanced teams regardless of who shoots/moves first.
  const hostEnsureAllPlayers = useCallback(() => {
    const myId = auth.currentUser?.uid ?? '';
    if (!myId || roomHostIdRef.current !== myId) return;
    ensureHostPlayer(myId, { name: currentNameRef.current });
    for (const m of membersRef.current) {
      if (m.id !== myId) ensureHostPlayer(m.id, { name: m.name });
    }
  }, [ensureHostPlayer]);

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || roomHostId !== uid) return;
    hostEnsureAllPlayers();
  }, [roomHostId, user?.uid, members, hostEnsureAllPlayers]);

  const buildHostScoreboard = useCallback((): ArenaScoreboardState => {
    const st = hostArenaRef.current;
    return {
      gameMode: 'shoot',
      format: st.format,
      targetKills: roomTargetKillsRef.current,
      teamAScore: st.teamAScore,
      teamBScore: st.teamBScore,
      matchOver: st.matchOver,
      winnerTeam: st.winnerTeam,
      winnerPlayerId: st.winnerPlayerId,
      winnerName: st.winnerName,
      roundNumber: 1,
      roundOver: false,
      roundWinnerTeam: null,
      roundWinnerName: null,
      players: [...st.players.values()].map((pl) => ({
        memberId: pl.memberId,
        name: pl.name,
        team: pl.team,
        weapon: pl.weapon,
        hp: pl.hp,
        alive: pl.alive,
        kills: pl.kills,
        deaths: pl.deaths,
      })),
    };
  }, []);

  const broadcastHostScoreboard = useCallback(() => {
    const scoreboard = buildHostScoreboard();
    lastScoreboardRef.current = scoreboard;
    setArenaScoreboard(scoreboard);
    broadcastMesh({
      type: 'arena:score',
      ...scoreboard,
      _from: auth.currentUser?.uid ?? '',
    });
  }, [buildHostScoreboard, broadcastMesh]);

  useEffect(() => {
    broadcastHostScoreboardRef.current = broadcastHostScoreboard;
  }, [broadcastHostScoreboard]);

  // Host-authoritative arena hit resolution (replaces server.ts on Vercel):
  // the shooter already raycast the shot, the host validates team/aliveness/
  // range, applies weapon damage, then broadcasts shot + hit + scoreboard.
  /** Revives a player in the host's authoritative table (after respawn). */
  const hostRevivePlayer = useCallback((memberId: string) => {
    if (!memberId) return;
    const entry = hostArenaRef.current.players.get(memberId);
    if (entry) {
      entry.hp = 100;
      entry.alive = true;
    }
  }, []);

  const hostProcessShoot = useCallback(
    (msg: Record<string, unknown>) => {
      const myId = auth.currentUser?.uid ?? '';
      const shooterId =
        typeof msg.shooterId === 'string' ? msg.shooterId : typeof msg.memberId === 'string' ? msg.memberId : '';
      if (!shooterId) return;
      hostEnsureAllPlayers();
      const st = hostArenaRef.current;
      st.format = roomShootFormatRef.current;
      const weapon = getWeaponById(
        (typeof msg.weapon === 'string' ? msg.weapon : 'ak47') as WeaponId
      );
      const shooterPkt = shooterId === myId ? undefined : remoteStatesRef.current.get(shooterId);
      const shooter = ensureHostPlayer(shooterId, {
        name:
          shooterPkt?.name ||
          (typeof msg.shooterName === 'string' ? msg.shooterName : undefined),
        weapon: weapon.id,
      });
      const originX = Number(msg.originX ?? shooterPkt?.x ?? 0);
      const originY = Number(msg.originY ?? 0);
      const originZ = Number(msg.originZ ?? shooterPkt?.z ?? 0);
      const headshot = Boolean(msg.headshot);
      let hitPlayerId =
        typeof msg.hitPlayerId === 'string' && msg.hitPlayerId !== shooterId ? msg.hitPlayerId : null;
      let damage = 0;
      let hitEvent: Record<string, unknown> | null = null;
      let scoreboardChanged = false;

      if (hitPlayerId) {
        const targetPkt =
          hitPlayerId === myId ? undefined : remoteStatesRef.current.get(hitPlayerId);
        const target = ensureHostPlayer(hitPlayerId, {
          name: targetPkt?.name,
          weapon: targetPkt?.weapon,
        });
        // Safety net: if the victim's live packets say alive but our table
        // still has them dead (missed respawn relay), revive them so damage
        // keeps flowing instead of being rejected forever.
        if (!target.alive && targetPkt?.alive === true) {
          target.hp = 100;
          target.alive = true;
        }
        const friendly =
          st.format !== 'ffa' && shooter.team !== 'ffa' && shooter.team === target.team;
        const hitDist = Math.hypot(
          Number(msg.hitX ?? originX) - originX,
          Number(msg.hitZ ?? originZ) - originZ
        );
        const dist = targetPkt
          ? Math.min(Math.hypot(targetPkt.x - originX, targetPkt.z - originZ), hitDist)
          : hitDist;
        const blockedByIce = [...hostIceWallsRef.current.values()].some((w) =>
          segmentIntersectsIceWall(
            originX,
            originY,
            originZ,
            Number(msg.hitX ?? originX),
            Number(msg.hitY ?? originY),
            Number(msg.hitZ ?? originZ),
            w
          )
        );
        if (!target.alive || friendly || dist > weapon.range || blockedByIce) {
          hitPlayerId = null;
        } else {
          damage = headshot ? weapon.headshotDamage : weapon.damage;
          target.hp = Math.max(0, target.hp - damage);
          const killed = target.hp <= 0;
          if (killed) {
            target.alive = false;
            target.deaths += 1;
            shooter.kills += 1;
            if (st.format === 'ffa') {
              if (shooter.kills >= roomTargetKillsRef.current) {
                st.matchOver = true;
                st.winnerTeam = 'ffa';
                st.winnerPlayerId = shooter.memberId;
                st.winnerName = shooter.name;
              }
            } else if (shooter.team === 'A') {
              st.teamAScore += 1;
              if (st.teamAScore >= roomTargetKillsRef.current) {
                st.matchOver = true;
                st.winnerTeam = 'A';
                st.winnerName = 'Team A';
              }
            } else if (shooter.team === 'B') {
              st.teamBScore += 1;
              if (st.teamBScore >= roomTargetKillsRef.current) {
                st.matchOver = true;
                st.winnerTeam = 'B';
                st.winnerName = 'Team B';
              }
            }
            scoreboardChanged = true;
          }
          hitEvent = {
            type: 'arena:hit',
            eventId: crypto.randomUUID(),
            attackerId: shooterId,
            attackerName: shooter.name,
            targetId: target.memberId,
            targetName: target.name,
            weapon: weapon.id,
            damage,
            headshot,
            remainingHp: target.hp,
            killed,
            ts: Date.now(),
            _from: myId,
          };
        }
      }

      const shotEvent = {
        ...msg,
        type: 'arena:shot',
        eventId: typeof msg.eventId === 'string' ? msg.eventId : crypto.randomUUID(),
        shooterId,
        shooterName: shooter.name,
        weapon: weapon.id,
        originX,
        originY,
        originZ,
        hitPlayerId,
        damage,
        headshot,
        ts: Date.now(),
        _from: myId,
      };
      broadcastMesh(shotEvent);
      // The host processes shots locally too (broadcasts use self:false), so
      // deliver the shot/hit to our own client when we are involved —
      // otherwise the host never sees damage popups, hitmarkers or tracers.
      if (shooterId !== myId) {
        onArenaShotRef.current?.(shotEvent as unknown as ArenaShotEvent);
      }
      if (hitEvent) {
        broadcastMesh(hitEvent);
        if (shooterId === myId || hitEvent.targetId === myId) {
          onArenaHitRef.current?.(hitEvent as unknown as ArenaHitEvent);
        }
        broadcastHostScoreboard();
      } else if (scoreboardChanged) {
        broadcastHostScoreboard();
      }
    },
    [broadcastHostScoreboard, broadcastMesh, ensureHostPlayer, hostEnsureAllPlayers]
  );

  const hostPlaceIce = useCallback(
    (msg: Record<string, unknown>) => {
      const iceId = typeof msg.iceId === 'string' ? msg.iceId : '';
      const ownerId = typeof msg.ownerId === 'string' ? msg.ownerId : '';
      const x = Number(msg.x);
      const y = Number(msg.y ?? 0);
      const z = Number(msg.z);
      const yaw = Number(msg.yaw ?? 0);
      if (!iceId || !ownerId || !Number.isFinite(x) || !Number.isFinite(z)) return;
      const walls = hostIceWallsRef.current;
      if (!walls.has(iceId)) {
        walls.set(iceId, { id: iceId, ownerId, x, y, z, yaw });
        const mine = [...walls.entries()].filter(([, w]) => w.ownerId === ownerId);
        while (mine.length > ICE_WALL_MAX_PER_PLAYER) {
          const [oldId] = mine.shift()!;
          walls.delete(oldId);
        }
      }
      const myId = auth.currentUser?.uid ?? '';
      const ev = { type: 'arena:ice', iceId, ownerId, x, y, z, yaw, _from: myId };
      broadcastMesh(ev);
      onArenaIceRef.current?.(ev as unknown as ArenaIceEvent);
    },
    [broadcastMesh]
  );

  const hostResetArena = useCallback(() => {
    const st = hostArenaRef.current;
    st.format = roomShootFormatRef.current;
    st.teamAScore = 0;
    st.teamBScore = 0;
    st.matchOver = false;
    st.winnerTeam = null;
    st.winnerPlayerId = null;
    st.winnerName = null;
    for (const pl of st.players.values()) {
      pl.hp = 100;
      pl.alive = true;
      pl.kills = 0;
      pl.deaths = 0;
    }
    hostIceWallsRef.current.clear();
    broadcastMesh({ type: 'arena:ice-clear', _from: auth.currentUser?.uid ?? '' });
    broadcastHostScoreboard();
  }, [broadcastHostScoreboard, broadcastMesh]);

  const hostApplyConfig = useCallback(
    (msg: Record<string, unknown>) => {
      // New match setup: stale ice walls from a previous match must not
      // block shots here.
      if (hostIceWallsRef.current.size > 0) {
        hostIceWallsRef.current.clear();
        broadcastMesh({ type: 'arena:ice-clear', _from: auth.currentUser?.uid ?? '' });
      }
      hostEnsureAllPlayers();
      const st = hostArenaRef.current;
      const fmt = msg.format;
      if (fmt === '1v1' || fmt === '2v2' || fmt === '4v4' || fmt === 'ffa') {
        st.format = fmt;
      }
      let idx = 0;
      for (const pl of st.players.values()) {
        pl.team = st.format === 'ffa' ? 'ffa' : idx % 2 === 0 ? 'A' : 'B';
        idx += 1;
      }
      broadcastHostScoreboard();
    },
    [broadcastHostScoreboard, hostEnsureAllPlayers]
  );

  const handleRelayMessage = useCallback(
    (data: Record<string, unknown>) => {
      const myId = auth.currentUser?.uid ?? '';

      if (data.type === 'relay:snapshot' && Array.isArray(data.players)) {
        for (const rawP of data.players) {
          const p = rawP as PlayerSyncPacket;
          if (!p || !p.memberId || p.memberId === myId) continue;
          remoteStatesRef.current.set(p.memberId, p);
        }
        if (data.arena && typeof data.arena === 'object') {
          setArenaScoreboard(data.arena as ArenaScoreboardState);
        }
        return;
      }

      if (data.type === 'relay:snapshot-request') {
        const last = lastSentPacketRef.current;
        if (last) broadcastMesh({ ...last, _from: myId });
        if (roomHostIdRef.current && roomHostIdRef.current === myId) {
          hostEnsureAllPlayers();
          broadcastHostScoreboard();
        }
        return;
      }

      if (data.type === 'arena:score') {
        lastScoreboardRef.current = data as unknown as ArenaScoreboardState;
        setArenaScoreboard(data as unknown as ArenaScoreboardState);
        return;
      }

      if (data.type === 'arena:shot') {
        onArenaShotRef.current?.(data as unknown as ArenaShotEvent);
        return;
      }

      if (data.type === 'arena:shoot') {
        if (roomHostIdRef.current === myId && String(data.shooterId || '') !== myId) {
          hostProcessShoot(data);
        }
        return;
      }

      if (data.type === 'arena:config') {
        if (roomHostIdRef.current === myId && String(data._from || '') !== myId) {
          hostApplyConfig(data);
        }
        return;
      }

      if (data.type === 'arena:reset') {
        if (roomHostIdRef.current === myId && String(data._from || '') !== myId) {
          hostResetArena();
        }
        return;
      }

      if (data.type === 'arena:respawn') {
        const rid = String(data.memberId || '');
        if (rid && rid !== myId) {
          const prev = remoteStatesRef.current.get(rid);
          if (prev) {
            remoteStatesRef.current.set(rid, {
              ...prev,
              x: Number(data.x ?? prev.x),
              y: Number(data.y ?? prev.y),
              z: Number(data.z ?? prev.z),
              hp: 100,
              alive: true,
              ts: Date.now(),
            });
          }
        }
        // Host table revive includes OURSELVES (host respawning must clear
        // its own dead entry, or every later shot at the host is rejected).
        if (rid) hostRevivePlayer(rid);
        return;
      }

      if (data.type === 'arena:hit') {
        onArenaHitRef.current?.(data as unknown as ArenaHitEvent);
        return;
      }

      if (data.type === 'arena:ice') {
        if (roomHostIdRef.current === myId && String(data._from || '') !== myId && String(data.ownerId || '') !== myId) {
          hostPlaceIce(data);
        }
        onArenaIceRef.current?.(data as unknown as ArenaIceEvent);
        return;
      }

      if (data.type === 'arena:ice-clear') {
        onArenaIceClearRef.current?.();
        return;
      }

      if (data.type === 'arena:round') {
        onArenaRoundRef.current?.(data as unknown as ArenaRoundEvent);
        return;
      }

      if (data.type === 'ronda:event') {
        onRondaEventRef.current?.(data);
        return;
      }

      if (data.type === 'arena:weapon') {
        const wId = String(data.memberId || '');
        const wVal = data.weapon as WeaponId;
        const prev = remoteStatesRef.current.get(wId);
        if (prev) prev.weapon = wVal;
        return;
      }

      if (data.type === 'relay:member:left') {
        const leftId = String(data.memberId || '');
        if (leftId) remoteStatesRef.current.delete(leftId);
        return;
      }

      if (data.type === 'player:pushed') {
        const evt: PushEventPayload = {
          eventId: String(data.eventId || ''),
          attackerId: String(data.attackerId || ''),
          attackerName: String(data.attackerName || 'Runner'),
          targetId: typeof data.targetId === 'string' ? data.targetId : null,
          originX: Number(data.originX ?? 0),
          originY: Number(data.originY ?? 0),
          originZ: Number(data.originZ ?? 0),
          dirX: Number(data.dirX ?? 0),
          dirZ: Number(data.dirZ ?? 1),
          impulseSpeed: Number(data.impulseSpeed ?? 9.2),
          liftVel: Number(data.liftVel ?? 4.8),
          knockdownDuration: Number(data.knockdownDuration ?? 1.45),
          ts: Number(data.ts ?? Date.now()),
        };
        onRemotePushRef.current?.(evt);
        return;
      }

      if (data.type === 'player:moved') {
        const id = String(data.memberId || '');
        if (!id || id === myId) return;
        const pkt: PlayerSyncPacket = {
          memberId: id,
          x: Number(data.x ?? 0),
          y: Number(data.y ?? 0),
          z: Number(data.z ?? 0),
          vx: Number(data.vx ?? 0),
          vy: Number(data.vy ?? 0),
          vz: Number(data.vz ?? 0),
          yaw: Number(data.yaw ?? Math.PI / 2),
          onGround: Boolean(data.onGround),
          animState: (typeof data.animState === 'string' ? data.animState : 'idle') as PlayerAnimState,
          knockedDown: Boolean(data.knockedDown),
          knockdownTimer: Number(data.knockdownTimer ?? 0),
          knockdownDirX: Number(data.knockdownDirX ?? 0),
          knockdownDirZ: Number(data.knockdownDirZ ?? 1),
          pushSeq: Number(data.pushSeq ?? 0),
          ts: Number(data.ts ?? Date.now()),
          character: typeof data.character === 'string' ? (data.character as CharacterId) : undefined,
          name: typeof data.name === 'string' ? data.name : undefined,
          team: typeof data.team === 'string' ? (data.team as TeamId) : undefined,
          weapon: typeof data.weapon === 'string' ? (data.weapon as WeaponId) : undefined,
          hp: typeof data.hp === 'number' ? data.hp : undefined,
          alive: typeof data.alive === 'boolean' ? data.alive : undefined,
          kills: typeof data.kills === 'number' ? data.kills : undefined,
          deaths: typeof data.deaths === 'number' ? data.deaths : undefined,
          crouching: typeof data.crouching === 'boolean' ? data.crouching : undefined,
          prone: typeof data.prone === 'boolean' ? data.prone : undefined,
        };
        // Store directly into mutable ref for 60Hz rendering with zero React rerender lag!
        remoteStatesRef.current.set(id, pkt);
        if (roomHostIdRef.current === myId) {
          ensureHostPlayer(id, { name: pkt.name, weapon: pkt.weapon });
        }
        wsPositionsRef.current.set(id, {
          x: pkt.x,
          y: pkt.y,
          z: pkt.z,
          vx: pkt.vx,
          vy: pkt.vy,
          vz: pkt.vz,
          yaw: pkt.yaw,
          onGround: pkt.onGround,
          animState: pkt.animState,
          knockedDown: pkt.knockedDown,
          team: pkt.team,
          weapon: pkt.weapon,
        });
        return;
      }

      if (data.type === 'member:state') {
        const id = String(data.memberId || '');
        if (!id) return;
        const prev = wsPositionsRef.current.get(id) || {};
        const patch: Partial<RoomMember> = {
          speakingLevel: Number(data.speakingLevel ?? prev.speakingLevel ?? 0),
          muted: Boolean(data.muted),
          ...(typeof data.character === 'string'
            ? { character: data.character as CharacterId }
            : {}),
        };
        wsPositionsRef.current.set(id, { ...prev, ...patch });
        setMembers((current) => {
          const idx = current.findIndex((m) => m.id === id);
          if (idx === -1) return current;
          const next = current.slice();
          next[idx] = { ...next[idx], ...patch };
          return next;
        });
      }
    },
    [broadcastMesh, broadcastHostScoreboard, ensureHostPlayer, hostApplyConfig, hostEnsureAllPlayers, hostPlaceIce, hostProcessShoot, hostResetArena, hostRevivePlayer]
  );

  useEffect(() => {
    relayHandlerRef.current = handleRelayMessage;
  }, [handleRelayMessage]);

  const sendRelay = useCallback(
    (payload: Record<string, unknown>) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(payload));
          if (payload.type === 'player:move') {
            lastSentPacketRef.current = toMeshPayload(payload);
          }
          return;
        } catch {
          // fall through to Supabase relay
        }
      }
      if (!realtimeChannelRef.current || !relayJoinedRef.current) return;
      const mesh = toMeshPayload(payload);
      if (payload.type === 'player:move') lastSentPacketRef.current = mesh;
      broadcastMesh(mesh);
      const myId = auth.currentUser?.uid ?? '';
      if (roomHostIdRef.current && roomHostIdRef.current === myId) {
        if (payload.type === 'arena:shoot') hostProcessShoot(mesh);
        else if (payload.type === 'arena:ice') hostPlaceIce(mesh);
        else if (payload.type === 'arena:reset') hostResetArena();
        else if (payload.type === 'arena:config') hostApplyConfig(mesh);
        else if (payload.type === 'arena:respawn') hostRevivePlayer(myId);
      }
    },
    [broadcastMesh, hostApplyConfig, hostPlaceIce, hostProcessShoot, hostResetArena, hostRevivePlayer, toMeshPayload]
  );


  // Supabase Realtime relay: works on Vercel where the server.ts WebSocket
  // cannot run. Same room code -> same channel -> same live game.
  useEffect(() => {
    const uid = user?.uid;
    if (!supabase || !roomCode || !uid) return;
    const channel = supabase.channel(`zanqa-room-${roomCode}`, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: uid },
      },
    });
    realtimeChannelRef.current = channel;
    channel.on('broadcast', { event: 'relay' }, ({ payload }: { payload: Record<string, unknown> }) => {
      if (!payload || typeof payload !== 'object') return;
      if (payload._from === uid) return;
      relayHandlerRef.current?.(payload);
    });
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState() as Record<string, unknown>;
      const present = new Map<string, { name: string; character: CharacterId }>();
      for (const entries of Object.values(state)) {
        if (!Array.isArray(entries)) continue;
        for (const raw of entries) {
          const p = raw as { memberId?: unknown; name?: unknown; character?: unknown };
          const id = typeof p.memberId === 'string' ? p.memberId : '';
          if (!id || id === uid) continue;
          present.set(id, {
            name: typeof p.name === 'string' && p.name.trim() ? p.name : 'Runner',
            character:
              typeof p.character === 'string'
                ? (p.character as CharacterId)
                : currentCharRef.current,
          });
        }
      }
      setMembers((prev) => {
        const byId = new Map(prev.map((m) => [m.id, m]));
        let changed = false;
        for (const [id, info] of present) {
          if (!byId.has(id)) {
            byId.set(id, {
              id,
              name: info.name,
              character: info.character,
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
              team: roomShootFormatRef.current === 'ffa' ? 'ffa' : undefined,
              weapon: 'ak47',
            });
            presenceOnlyIdsRef.current.add(id);
            changed = true;
          }
        }
        for (const id of [...presenceOnlyIdsRef.current]) {
          if (!present.has(id)) {
            presenceOnlyIdsRef.current.delete(id);
            if (byId.delete(id)) changed = true;
          }
        }
        return changed ? [...byId.values()] : prev;
      });
    });
    void channel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        relayJoinedRef.current = true;
        setWsConnected(true);
        await channel.track({
          memberId: uid,
          name: currentNameRef.current,
          character: currentCharRef.current,
          joinedAt: Date.now(),
        });
        broadcastMesh({ type: 'relay:snapshot-request', memberId: uid, _from: uid });
      }
    });
    return () => {
      relayJoinedRef.current = false;
      realtimeChannelRef.current = null;
      if (supabase) void supabase.removeChannel(channel);
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        setWsConnected(false);
      }
    };
  }, [roomCode, user?.uid, broadcastMesh]);

  // High-frequency WebSocket relay for instant 3D movement, push events & voice waves (auto-reconnects)
  useEffect(() => {
    if (!roomCode || !user) {
      setWsConnected(false);
      remoteStatesRef.current.clear();
      return;
    }
    let active = true;
    let reconnectTimer: number | null = null;
    let retryMs = 600;
    let currentWs: WebSocket | null = null;

    const connect = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      currentWs = ws;
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) {
          ws.close();
          return;
        }
        retryMs = 600;
        setWsConnected(true);
        safeWsSend(ws, {
          type: 'relay:join',
          code: roomCode,
          memberId: user.uid,
          character: currentCharRef.current,
          gameMode: roomGameModeRef.current,
          format: roomShootFormatRef.current,
        });
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data)) as Record<string, unknown>;
          relayHandlerRef.current?.(data);
        } catch {
          return;
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setWsConnected(false);
        if (wsRef.current === ws) wsRef.current = null;
        reconnectTimer = window.setTimeout(connect, retryMs);
        retryMs = Math.min(4000, retryMs * 1.6);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      active = false;
      setWsConnected(false);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsPositionsRef.current.clear();
      remoteStatesRef.current.clear();
      if (currentWs) currentWs.close();
      wsRef.current = null;
    };
  }, [roomCode, user]);

  const signIn = useCallback(async () => {
    clearError();
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Google Sign-In failed:', err);
      setStructuredError('AUTH_FAILED');
    }
  }, [clearError, setStructuredError]);

  const signOut = useCallback(async () => {
    try {
      saveSessionRoom(null);
      setRoomCode(null);
      setMembers([]);
      setMessages([]);
      setPings([]);
      setCollectedEchoIds([]);
      await signOutUser();
    } catch (err) {
      console.error('Sign-Out failed:', err);
    }
  }, []);

  const createRoom = useCallback(
    async (
      rawName: string,
      character: CharacterId,
      opts?: { isPublic?: boolean; levelId?: string; gameMode?: GameMode; shootFormat?: ShootFormat }
    ): Promise<string | null> => {
      clearError();
      const name = rawName.trim().slice(0, 24);
      if (!name) {
        setErrorCode('AUTH_FAILED');
        setError('Enter a callsign before creating a squad room.');
        return null;
      }
      if (!auth.currentUser || !auth.currentUser.emailVerified) {
        setStructuredError('AUTH_FAILED');
        return null;
      }
      const uid = auth.currentUser.uid;
      currentCharRef.current = character;
      currentNameRef.current = name;
      setJoining(true);
      const mode: GameMode =
        opts?.gameMode === 'shoot' || opts?.gameMode === 'ronda' ? opts.gameMode : 'parkour';
      setJoinStatus(
        mode === 'shoot'
          ? 'Creating shoot room…'
          : mode === 'ronda'
            ? 'Creating RONDA room…'
            : 'Creating parkour room…'
      );
      const fmt: ShootFormat = opts?.shootFormat ?? (mode === 'ronda' ? '2v2' : '4v4');
      const targetKills = getShootFormatMeta(fmt).targetKills;

      try {
        // Pick an unused normalized code
        let chosenCode = '';
        for (let attempt = 0; attempt < 8; attempt++) {
          const candidate = generateNormalizedCode();
          const check = await getDoc(doc(db, 'rooms', candidate));
          if (!check.exists()) {
            chosenCode = candidate;
            break;
          }
        }
        if (!chosenCode) {
          chosenCode = generateNormalizedCode();
        }

        // Atomic commit: room + host member BEFORE showing code to host
        const batch = writeBatch(db);
        const roomRef = doc(db, 'rooms', chosenCode);
        const memberRef = doc(db, 'rooms', chosenCode, 'members', uid);

        batch.set(roomRef, {
          code: chosenCode,
          hostId: uid,
          region: APP_REGION,
          status: 'open',
          memberIds: [uid],
          collectedEchoIds: [],
          matchStartedAtMs: 0,
          expiresAtMs: Date.now() + ROOM_TTL_MS,
          isPublic: Boolean(opts?.isPublic),
          levelId: opts?.levelId || 'sunset-stah',
          gameMode: mode,
          shootFormat: fmt,
          targetKills,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(memberRef, {
          uid,
          name,
          character,
          echoes: 0,
          muted: false,
          ready: true,
          x: 160,
          y: 420,
          facing: 1,
          team: fmt === 'ffa' ? 'ffa' : 'A',
          weapon: 'ak47',
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await batch.commit();

        // Write welcome system message after membership is committed so firestore.rules isRoomMember passes
        const sysMsgRef = doc(collection(db, 'rooms', chosenCode, 'messages'));
        void setDoc(sysMsgRef, {
          senderId: uid,
          senderName: name,
          character,
          text:
            mode === 'shoot'
              ? `${name} created ${fmt.toUpperCase()} Roomshot room ${chosenCode}.`
              : mode === 'ronda'
                ? `${name} created ${fmt.toUpperCase()} RONDA room ${chosenCode}.`
                : opts?.isPublic
                  ? `${name} opened a public ${fmt.toUpperCase()} Parkour room (${chosenCode}).`
                  : `${name} created ${fmt.toUpperCase()} Parkour room ${chosenCode}.`,
          kind: 'system',
          createdAt: serverTimestamp(),
        }).catch(() => {});

        saveSessionRoom(chosenCode);
        setIsPublicRoom(Boolean(opts?.isPublic));
        setRoomLevelId(opts?.levelId || 'sunset-stah');
        setRoomGameMode(mode);
        setRoomShootFormat(fmt);
        setRoomTargetKills(targetKills);
        setRoomCode(chosenCode);
        console.log('[ROOM] created_firestore', JSON.stringify({ roomCode: chosenCode, region: APP_REGION, mode, fmt }));
        return chosenCode;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
          setStructuredError('AUTH_FAILED');
        } else {
          handleFirestoreError(err, OperationType.WRITE, 'rooms');
        }
        return null;
      } finally {
        setJoining(false);
        setJoinStatus(null);
      }
    },
    [clearError, setStructuredError]
  );

  const joinRoom = useCallback(
    async (rawCode: string, rawName: string, character: CharacterId): Promise<boolean> => {
      clearError();
      const code = normalizeRoomCode(rawCode);
      if (!validateNormalizedRoomCode(code)) {
        setStructuredError('INVALID_CODE', { roomCode: code });
        return false;
      }
      const name = rawName.trim().slice(0, 24);
      if (!name) {
        setErrorCode('AUTH_FAILED');
        setError('Enter your callsign before joining.');
        return false;
      }
      if (!auth.currentUser || !auth.currentUser.emailVerified) {
        setStructuredError('AUTH_FAILED', { roomCode: code });
        return false;
      }

      const uid = auth.currentUser.uid;
      currentCharRef.current = character;
      currentNameRef.current = name;
      setJoining(true);

      try {
        // Retry lookup up to 3 times with short backoff to absorb creation/network races
        let snap = null;
        const backoffs = [0, 300, 650];
        for (let i = 0; i < backoffs.length; i++) {
          setJoinStatus(
            i === 0 ? `Checking room ${code}…` : `Retrying lookup (${i + 1}/${backoffs.length})…`
          );
          if (backoffs[i] > 0) await delay(backoffs[i]);
          const attempt = await getDoc(doc(db, 'rooms', code));
          if (attempt.exists()) {
            snap = attempt;
            break;
          }
        }

        if (!snap || !snap.exists()) {
          setStructuredError('ROOM_NOT_FOUND', { roomCode: code });
          return false;
        }

        const data = snap.data();
        if (data.status === 'expired' || Number(data.expiresAtMs || 0) <= Date.now()) {
          setStructuredError('ROOM_EXPIRED', { roomCode: code });
          return false;
        }
        if (typeof data.region === 'string' && data.region !== APP_REGION) {
          setStructuredError('REGION_MISMATCH', {
            roomCode: code,
            region: APP_REGION,
            expectedRegion: data.region,
          });
          return false;
        }

        const existingMemberIds = Array.isArray(data.memberIds) ? data.memberIds : [];
        const roomMode: GameMode =
          data.gameMode === 'shoot' || data.gameMode === 'ronda' ? data.gameMode : 'parkour';
        const roomFmt: ShootFormat =
          data.shootFormat === '1v1' ||
          data.shootFormat === '2v2' ||
          data.shootFormat === '4v4' ||
          data.shootFormat === 'ffa'
            ? data.shootFormat
            : '4v4';
        const maxPlayers = getMaxPlayersForFormat(roomFmt);
        const alreadyMember = existingMemberIds.includes(uid);
        if (!alreadyMember && existingMemberIds.length >= maxPlayers) {
          setStructuredError('ROOM_FULL', { roomCode: code });
          return false;
        }

        setJoinStatus(`Joining room ${code}…`);
        const roomRef = doc(db, 'rooms', code);
        const memberRef = doc(db, 'rooms', code, 'members', uid);

        const batch = writeBatch(db);
        if (!alreadyMember) {
          batch.update(roomRef, {
            memberIds: arrayUnion(uid),
            expiresAtMs: Date.now() + ROOM_TTL_MS,
            updatedAt: serverTimestamp(),
          });
          batch.set(memberRef, {
            uid,
            name,
            character,
            echoes: 0,
            muted: false,
            ready: true,
            x: 160,
            y: 420,
            facing: 1,
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          // Safe reconnect / rejoin without duplicating member record
          batch.set(
            memberRef,
            {
              uid,
              name,
              character,
              ready: true,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }

        await batch.commit();

        if (!alreadyMember) {
          // Write join system message after membership commit so isRoomMember() sees updated memberIds
          const sysMsgRef = doc(collection(db, 'rooms', code, 'messages'));
          void setDoc(sysMsgRef, {
            senderId: uid,
            senderName: name,
            character,
            text: `${name} joined the squad.`,
            kind: 'system',
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }

        saveSessionRoom(code);
        setIsPublicRoom(Boolean(data.isPublic));
        if (typeof data.levelId === 'string') setRoomLevelId(data.levelId);
        if (data.gameMode === 'shoot' || data.gameMode === 'parkour' || data.gameMode === 'ronda') {
          setRoomGameMode(data.gameMode);
        }
        if (
          data.shootFormat === '1v1' ||
          data.shootFormat === '2v2' ||
          data.shootFormat === '4v4' ||
          data.shootFormat === 'ffa'
        ) {
          setRoomShootFormat(data.shootFormat);
          setRoomTargetKills(getShootFormatMeta(data.shootFormat).targetKills);
        }
        setRoomCode(code);
        console.log('[ROOM] joined_firestore', JSON.stringify({ roomCode: code, region: APP_REGION, rejoined: alreadyMember }));
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
          setStructuredError('AUTH_FAILED', { roomCode: code });
        } else {
          handleFirestoreError(err, OperationType.WRITE, `rooms/${code}`);
        }
        return false;
      } finally {
        setJoining(false);
        setJoinStatus(null);
      }
    },
    [clearError, setStructuredError]
  );

  const findOrCreateOnlineMatch = useCallback(
    async (
      rawName: string,
      character: CharacterId,
      levelId: string,
      opts?: { gameMode?: GameMode; shootFormat?: ShootFormat }
    ): Promise<string | null> => {
      clearError();
      const name = rawName.trim().slice(0, 24);
      if (!name) {
        setErrorCode('AUTH_FAILED');
        setError('Enter a callsign before matchmaking.');
        return null;
      }
      if (!auth.currentUser || !auth.currentUser.emailVerified) {
        setStructuredError('AUTH_FAILED');
        return null;
      }
      const wantedMode: GameMode =
        opts?.gameMode === 'shoot' || opts?.gameMode === 'ronda' ? opts.gameMode : 'parkour';
      const wantedFmt: ShootFormat = opts?.shootFormat ?? (wantedMode === 'ronda' ? '2v2' : '4v4');
      setJoining(true);
      setJoinStatus(
        `Searching for open ${wantedFmt.toUpperCase()} ${wantedMode === 'ronda' ? 'RONDA' : wantedMode === 'shoot' ? 'Roomshot' : 'Parkour'} rooms…`
      );
      try {
        const q = query(
          collection(db, 'rooms'),
          where('isPublic', '==', true),
          where('status', '==', 'open'),
          limit(16)
        );
        const snap = await getDocs(q);
        const now = Date.now();
        const uid = auth.currentUser.uid;
        let candidateCode: string | null = null;

        for (const docSnap of snap.docs) {
          const d = docSnap.data();
          const mems = Array.isArray(d.memberIds) ? d.memberIds : [];
          const dMode: GameMode =
            d.gameMode === 'shoot' || d.gameMode === 'ronda' ? d.gameMode : 'parkour';
          const dFmt: ShootFormat =
            d.shootFormat === '1v1' ||
            d.shootFormat === '2v2' ||
            d.shootFormat === '4v4' ||
            d.shootFormat === 'ffa'
              ? d.shootFormat
              : '4v4';
          const maxCap = getMaxPlayersForFormat(dFmt);
          if (
            d.region === APP_REGION &&
            Number(d.expiresAtMs || 0) > now &&
            dMode === wantedMode &&
            dFmt === wantedFmt &&
            mems.length < maxCap &&
            !mems.includes(uid)
          ) {
            candidateCode = docSnap.id;
            break;
          }
        }

        if (candidateCode) {
          const ok = await joinRoom(candidateCode, name, character);
          if (ok) return candidateCode;
        }

        return await createRoom(name, character, {
          isPublic: true,
          levelId,
          gameMode: wantedMode,
          shootFormat: wantedFmt,
        });
      } catch (err) {
        console.warn('[MATCHMAKE] Fallback to new public room:', err);
        return await createRoom(name, character, {
          isPublic: true,
          levelId,
          gameMode: wantedMode,
          shootFormat: wantedFmt,
        });
      } finally {
        setJoining(false);
        setJoinStatus(null);
      }
    },
    [clearError, createRoom, joinRoom, setStructuredError]
  );

  const setRoomLevel = useCallback(
    (levelId: string) => {
      if (!roomCode || !auth.currentUser) return;
      setRoomLevelId(levelId);
      void updateDoc(doc(db, 'rooms', roomCode), {
        levelId,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    },
    [roomCode]
  );

  const setRoomModeAndFormat = useCallback(
    (gameMode: GameMode, shootFormat: ShootFormat) => {
      const targetKills = getShootFormatMeta(shootFormat).targetKills;
      setRoomGameMode(gameMode);
      setRoomShootFormat(shootFormat);
      setRoomTargetKills(targetKills);
      sendRelay({ type: 'arena:config', gameMode, format: shootFormat });
      if (!roomCode || !auth.currentUser) return;
      void updateDoc(doc(db, 'rooms', roomCode), {
        gameMode,
        shootFormat,
        targetKills,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    },
    [roomCode]
  );

  // Host-only simultaneous start: bump matchStartedAtMs (an allowed room-doc
  // field) together with the chosen level/mode/format. Every member's client
  // sees the change and enters the game at the same moment — the room
  // creator is the one who brings everyone in, not each player entering solo.
  const launchRoomMatch = useCallback(
    (payload: { levelId: string; gameMode: GameMode; shootFormat: ShootFormat }) => {
      if (!roomCode || !auth.currentUser) return;
      const targetKills = getShootFormatMeta(payload.shootFormat).targetKills;
      setRoomMatchStartedAtMs(Date.now());
      void updateDoc(doc(db, 'rooms', roomCode), {
        matchStartedAtMs: Date.now(),
        levelId: payload.levelId,
        gameMode: payload.gameMode,
        shootFormat: payload.shootFormat,
        targetKills,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    },
    [roomCode]
  );

  const leaveRoom = useCallback(async () => {
    const activeCode = roomCode;
    const uid = auth.currentUser?.uid;
    saveSessionRoom(null);
    setRoomCode(null);
    setIsPublicRoom(false);
    setRoomLevelId(null);
    setRoomMatchStartedAtMs(0);
    setMembers([]);
    setMessages([]);
    setPings([]);
    setCollectedEchoIds([]);

    if (activeCode && uid) {
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'rooms', activeCode), {
          memberIds: arrayRemove(uid),
          updatedAt: serverTimestamp(),
        });
        batch.delete(doc(db, 'rooms', activeCode, 'members', uid));
        await batch.commit();
      } catch {
        // room may already have expired or been removed
      }
    }
  }, [roomCode]);

  const sendChat = useCallback(
    (rawText: string, kind: 'chat' | 'ping' = 'chat') => {
      const uid = auth.currentUser?.uid;
      if (!roomCode || !uid) return;
      const text = rawText.trim().slice(0, 160);
      if (!text) return;
      const msgRef = doc(collection(db, 'rooms', roomCode, 'messages'));
      void setDoc(msgRef, {
        senderId: uid,
        senderName: currentNameRef.current || 'Runner',
        character: currentCharRef.current,
        text,
        kind,
        createdAt: serverTimestamp(),
      }).catch((err) => {
        console.warn('[ROOM_ERROR] Failed to send chat:', err);
      });
    },
    [roomCode]
  );

  const sendMove = useCallback(
    (payload: {
      x: number;
      y: number;
      vx: number;
      vy: number;
      facing: 1 | -1;
      onGround: boolean;
    }) => {
      sendRelay({ type: 'player:move', ...payload });
      const now = Date.now();
      const uid = auth.currentUser?.uid;
      if (roomCode && uid && now - lastDbPosWriteRef.current >= 1500) {
        lastDbPosWriteRef.current = now;
        void updateDoc(doc(db, 'rooms', roomCode, 'members', uid), {
          x: Math.max(-200, Math.min(8500, Math.round(payload.x))),
          y: Math.max(-400, Math.min(1600, Math.round(payload.y))),
          facing: payload.facing === -1 ? -1 : 1,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [roomCode]
  );

  const sendMove3D = useCallback(
    (payload: {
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
      character: CharacterId;
      team?: TeamId;
      weapon?: WeaponId;
      hp?: number;
      alive?: boolean;
      kills?: number;
      deaths?: number;
      crouching?: boolean;
    ads?: boolean;
    }) => {
      sendRelay({
        type: 'player:move',
        ...payload,
        name: currentNameRef.current,
        facing: Math.sin(payload.yaw) >= 0 ? 1 : -1,
      });
      // Coarse Firestore fallback heartbeat (matching firestore.rules constraints)
      const now = Date.now();
      const uid = auth.currentUser?.uid;
      if (roomCode && uid && now - lastDbPosWriteRef.current >= 2200) {
        lastDbPosWriteRef.current = now;
        const px = Math.max(-200, Math.min(8500, Math.round(payload.x * 40)));
        const py = Math.max(-400, Math.min(1600, Math.round(760 - payload.y * 40)));
        void updateDoc(doc(db, 'rooms', roomCode, 'members', uid), {
          x: px,
          y: py,
          facing: Math.sin(payload.yaw) >= 0 ? 1 : -1,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [roomCode]
  );

  const sendPush = useCallback(
    (payload: {
      targetId: string | null;
      originX: number;
      originY: number;
      originZ: number;
      dirX: number;
      dirZ: number;
    }) => {
      sendRelay({
        type: 'player:push',
        ...payload,
        attackerName: currentNameRef.current,
      });
    },
    [sendRelay]
  );

  const sendArenaConfig = useCallback((gameMode: GameMode, format: ShootFormat) => {
    sendRelay({ type: 'arena:config', gameMode, format });
  }, [sendRelay]);

  const sendArenaShoot = useCallback(
    (payload: {
      weapon: WeaponId;
      originX: number;
      originY: number;
      originZ: number;
      hitX: number;
      hitY: number;
      hitZ: number;
      hitPlayerId: string | null;
      headshot: boolean;
    }) => {
      sendRelay({
        type: 'arena:shoot',
        ...payload,
        shooterName: currentNameRef.current,
      });
    },
    [sendRelay]
  );

  const sendArenaWeapon = useCallback((weapon: WeaponId) => {
    sendRelay({ type: 'arena:weapon', weapon });
  }, [sendRelay]);

  const sendArenaRespawn = useCallback((x: number, y: number, z: number) => {
    sendRelay({ type: 'arena:respawn', x, y, z });
  }, [sendRelay]);

  const sendArenaReset = useCallback(() => {
    sendRelay({ type: 'arena:reset' });
  }, [sendRelay]);

  const sendArenaIce = useCallback(
    (wall: ArenaIceEvent) => {
      sendRelay({ type: 'arena:ice', ...wall });
    },
    [sendRelay]
  );

  const sendRondaEvent = useCallback((payload: Record<string, unknown>) => {
    sendRelay({
      type: 'ronda:event',
      ...payload,
      senderName: currentNameRef.current,
    });
  }, [sendRelay]);

  const sendVoiceState = useCallback(
    (speakingLevel: number, muted: boolean, character: CharacterId) => {
      currentCharRef.current = character;
      sendRelay({ type: 'member:update', speakingLevel, muted, character });
    },
    [sendRelay]
  );

  const sendEchoCollected = useCallback(
    (echoId: string) => {
      const uid = auth.currentUser?.uid;
      if (!roomCode || !uid) return;
      void updateDoc(doc(db, 'rooms', roomCode), {
        collectedEchoIds: arrayUnion(echoId),
        expiresAtMs: Date.now() + ROOM_TTL_MS,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    },
    [roomCode]
  );

  const sendMatchReset = useCallback(() => {
    const uid = auth.currentUser?.uid;
    if (!roomCode || !uid) return;
    void updateDoc(doc(db, 'rooms', roomCode), {
      collectedEchoIds: [],
      matchStartedAtMs: Date.now(),
      status: 'playing',
      expiresAtMs: Date.now() + ROOM_TTL_MS,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }, [roomCode]);

  const dropPing = useCallback(
    (label: string, x: number, y: number) => {
      const uid = auth.currentUser?.uid;
      if (!roomCode || !uid) return;
      const pingRef = doc(collection(db, 'rooms', roomCode, 'pings'));
      void setDoc(pingRef, {
        senderId: uid,
        senderName: currentNameRef.current || 'Runner',
        character: currentCharRef.current,
        label: label.trim().slice(0, 32) || 'Echo Here',
        x: Math.max(-200, Math.min(8500, Math.round(x))),
        y: Math.max(-400, Math.min(1600, Math.round(y))),
        createdAt: serverTimestamp(),
      }).catch(() => {});
    },
    [roomCode]
  );

  return {
    authReady,
    user,
    connected: authReady,
    wsConnected,
    memberId: user?.uid ?? null,
    roomCode,
    roomHostId,
    isRoomHost: Boolean(roomHostId && user?.uid && roomHostId === user.uid),
    isPublicRoom,
    roomLevelId,
    roomMatchStartedAtMs,
    roomGameMode,
    roomShootFormat,
    roomTargetKills,
    arenaScoreboard,
    region: APP_REGION,
    members,
    messages,
    pings,
    collectedEchoIds,
    remoteStatesRef,
    onRemotePushRef,
    onArenaShotRef,
    onArenaHitRef,
    onArenaIceRef,
    onArenaIceClearRef,
    onArenaRoundRef,
    onRondaEventRef,
    joining,
    joinStatus,
    error,
    errorCode,
    signIn,
    signOut,
    createRoom,
    joinRoom,
    findOrCreateOnlineMatch,
    setRoomLevel,
    launchRoomMatch,
    setRoomModeAndFormat,
    leaveRoom,
    sendChat,
    sendMove,
    sendMove3D,
    sendPush,
    sendArenaConfig,
    sendArenaShoot,
    sendArenaWeapon,
    sendArenaRespawn,
    sendArenaReset,
    sendArenaIce,
    sendVoiceState,
    sendEchoCollected,
    sendMatchReset,
    sendRondaEvent,
    dropPing,
    clearError,
  };
}
