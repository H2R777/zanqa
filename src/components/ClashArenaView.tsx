import { PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { usePointerLockLook } from '../hooks/usePointerLockLook';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  Hand,
  Heart,
  Keyboard,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  type ArenaHitEvent,
  type ArenaRoundEvent,
  type ArenaShotEvent,
  type CharacterId,
  type PushEventPayload,
  type ShootFormat,
  type TeamId,
  WEAPON_LIST,
  type WeaponId,
  getMaxPlayersForFormat,
  getShootFormatMeta,
  getWeaponById,
} from '../shared/types';
import {
  CLASH_PLAYER_MAX_HP,
  CLASH_RESPAWN_DELAY_SEC,
  type ClashArenaMap,
  type ClashInput,
  type ClashPlayerState,
  type ClashTargetPlayer,
  assignBalancedTeam,
  computeClashCamera,
  computeSpectateCamera,
  createClashArenaMap,
  createClashPlayer,
  computeAimAssist,
  cycleSpectateTargetId,
  getEyePosition,
  ICE_WALL_HEIGHT,
  ICE_WALL_MAX_PER_PLAYER,
  ICE_WALL_THICKNESS,
  ICE_WALL_WIDTH,
  type IceWallBlock,
  isSquadEliminationFormat,
  pickRespawnPoint,
  pickSpectateTargetId,
  resolveClashShot,
  stepClashPlayer,
} from '../game/clashArena';
import {
  PUSH_COOLDOWN_3D,
  type RemotePlayerInterpolator,
  applyPushImpulse,
  applyRemotePacket,
  canPush,
  clampDt3D,
  createRemoteInterpolator,
  findPushTarget,
  shortestAngleDelta,
  stepRemoteInterpolator,
  triggerPushAction,
} from '../game/physics3d';
import { zanqaAudio } from '../game/audio';
import { SquadConnectionState } from '../hooks/useSquadConnection';
import { MicMonitorState } from '../hooks/useMicMonitor';
import { VoiceChatState } from '../hooks/useVoiceChat';
import { useFullscreen } from '../hooks/useFullscreen';
import { GraphicsSettings, getQualityProfile } from '../game3d/graphicsSettings';
import { createFramePacer, detectSoftwareGl } from '../game3d/glUtils';
import { createGameTextures, createSkyDome } from '../game3d/textures';
import {
  type RunnerRig,
  animateRunnerRig,
  buildRunnerNameLabel,
  buildRunnerRig,
  createExternalRig,
  ensureExternalCharacters,
  externalGenderForCharacter,
  getExternalTemplate,
  setRunnerTargetLock,
} from '../game3d/models';
import { type BuiltWeaponMesh, buildClashArenaScene, buildWeaponMesh } from '../game3d/arenaModels';
import { buildVerdantScene, type VerdantSceneHandle } from '../game3d/verdantScene';
import { createVerdantArenaMap, buildHeightSampler, VERDANT_HALF } from '../game/verdantMap';
import { createBotAI, stepBotAI, botReactToDamage, type BotAIState } from '../game/botAi';
import { rayIntersectAABB } from '../shared/clashCovers';
import {
  CLASH_HUD_LABELS,
  type ClashHudControlConfig,
  type ClashHudControlId,
  type ClashHudLayoutState,
  type ClashHudPresetId,
  applyHudDragDelta,
  createClashHudPreset,
  loadClashHudLayout,
  saveClashHudLayout,
} from '../game/clashHudLayout';
import { ClashHudEditorPanel } from './ClashHudEditorPanel';
import { ClashKeybindsPanel } from './ClashKeybindsPanel';
import {
  DEFAULT_CLASH_KEYBINDS,
  actionForEventCode,
  bindClashAction,
  formatKeyCode,
  loadClashKeybinds,
  saveClashKeybinds,
  type ClashKeybinds,
} from '../game/clashKeybinds';
import { LandscapeGuard, mapScreenDeltaToLandscape } from './LandscapeGuard';
import {
  getAimAssistParams,
  loadAimAssistLevel,
  saveAimAssistLevel,
  type AimAssistLevel,
} from '../game/aimAssistSettings';
import { CLOUD_SETTINGS_EVENT, queueCloudSettingsSave } from '../lib/settingsSync';

interface ClashArenaViewProps {
  format: ShootFormat;
  selectedCharacter: CharacterId;
  initialWeapon: WeaponId;
  graphics: GraphicsSettings;
  squad: SquadConnectionState;
  mic: MicMonitorState;
  voice: VoiceChatState;
  onExit: () => void;
  /** 'verdant' loads the Verdant Ridge BR island instead of the plaza. */
  mapId?: 'plaza' | 'verdant';
  /** Solo local bot opponents (Verdant Ridge Bot Arena). */
  botMode?: boolean;
}

interface RemoteCombatEntry {
  rig: RunnerRig;
  label: { sprite: THREE.Sprite; dispose: () => void };
  labelName: string;
  weaponMesh: BuiltWeaponMesh | null;
  weaponId: WeaponId;
  muzzleTimer: number;
}

interface BotEntry {
  id: string;
  name: string;
  character: CharacterId;
  state: ClashPlayerState;
  rig: RunnerRig;
  label: { sprite: THREE.Sprite; dispose: () => void };
  weaponMesh: BuiltWeaponMesh | null;
  weaponId: WeaponId;
  muzzleTimer: number;
  ai: BotAIState;
  deathAt: number;
  respawnT: number;
  lastShotElapsed: number;
}

interface TracerBeam {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  life: number;
  maxLife: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface KillFeedEntry {
  id: string;
  attacker: string;
  target: string;
  weapon: string;
  headshot: boolean;
}

interface FloatingDamage {
  id: string;
  amount: number;
  headshot: boolean;
}

interface ArenaHudSnapshot {
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  weapon: WeaponId;
  team: TeamId;
  kills: number;
  deaths: number;
  shotsFired: number;
  crouching: boolean;
  ads: boolean;
  ammoInMag: number;
  magSize: number;
  reloading: boolean;
  reloadPct: number;
  sprinting: boolean;
  sprintLatched: boolean;
  prone: boolean;
  pushCooldown: number;
  inPushRange: boolean;
  remoteCount: number;
  teamAScore: number;
  teamBScore: number;
  targetKills: number;
  matchOver: boolean;
  winnerText: string | null;
  hitMarker: null | 'body' | 'head';
  damageFlash: boolean;
  px: number;
  py: number;
  pz: number;
  camYaw: number;
  camPitch: number;
  format: ShootFormat;
  spectatingName: string | null;
  spectatingHp: number;
  spectatingTeam: TeamId | null;
  killedByName: string | null;
  killedByWeapon: string | null;
  waitingRoundReset: boolean;
  teammatesAlive: number;
  aliveSpectateCount: number;
  roundNumber: number;
  roundOver: boolean;
  roundWinnerName: string | null;
}

const JOYSTICK_MAX_PX = 58;

/** Simple side-profile gun silhouettes for the FF-style weapon panel. */
function WeaponSilhouette({ id, className }: { id: WeaponId; className?: string }) {
  const d =
    id === 'ak47'
      ? 'M1 8h9l3-3h11l2 3h20l17 1v3H46l-1 2h-7l-2 6h-5l2-6h-9l-3 5h-4l2-5H8l1 4H5L4 11H1Z M57 4h2v5h-2Z'
      : id === 'ump45'
        ? 'M5 7h25l4-2h6l2 2h11l7 1v3h-8l-2 5h-5l2-5H35l-1 6h-5l1-6H15l-3 4H7l2-4H5Z'
        : 'M3 10h11l3-4h17l2 2h18l8 1v3h-8l-2 2h-8l-1 5h-5l1-5H27l-2 4h-4l1-4H9l1 3H6L5 12H3Z';
  return (
    <svg viewBox="0 0 64 20" className={className} fill="currentColor" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const SPARK_COUNT = 36;

const BOT_DEFS: ReadonlyArray<{ name: string; character: CharacterId; weapon: WeaponId }> = [
  { name: 'Yassine', character: 'youssef', weapon: 'ak47' },
  { name: 'Salma', character: 'salma', weapon: 'ump45' },
  { name: 'Mehdi', character: 'mehdi', weapon: 'mp40' },
  { name: 'Kenza', character: 'salma', weapon: 'ak47' },
  { name: 'Omar', character: 'amine', weapon: 'ump45' },
];

const MOD_PIN_KEY = 'zanqa-mod-pin-v1';
const MOD_UNLOCK_KEY = 'zanqa-mod-unlocked-v1';

function readModUnlocked(): boolean {
  try {
    return window.localStorage.getItem(MOD_UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

async function modPinHash(salt: string, pin: string): Promise<string> {
  const raw = `${salt}:${pin}`;
  try {
    const subtle = globalThis.crypto?.subtle;
    if (subtle) {
      const buf = await subtle.digest('SHA-256', new TextEncoder().encode(raw));
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fall through to the lightweight local hash
  }
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `fnv${(h >>> 0).toString(16)}`;
}

export function ClashArenaView({
  format,
  selectedCharacter,
  initialWeapon,
  graphics,
  squad,
  mic,
  voice,
  onExit,
  mapId,
  botMode,
}: ClashArenaViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const [paused, setPaused] = useState(false);
  const [editingHud, setEditingHud] = useState(false);
  const [selectedHudCtrl, setSelectedHudCtrl] = useState<ClashHudControlId>('fire');
  const [hudLayout, setHudLayout] = useState<ClashHudLayoutState>(() => loadClashHudLayout());
  const [keybinds, setKeybinds] = useState<ClashKeybinds>(() => loadClashKeybinds());
  const keybindsRef = useRef(keybinds);
  keybindsRef.current = keybinds;
  const [showKeybinds, setShowKeybinds] = useState(false);
  const [aimLevel, setAimLevel] = useState<AimAssistLevel>(() => loadAimAssistLevel());
  const aimLevelRef = useRef(aimLevel);
  aimLevelRef.current = aimLevel;

  // Hidden local mod menu (admin/test tools): double four-finger tap near the
  // screen centre opens it. The PIN is created on this device the first time
  // and only its salted hash is stored — never put a real secret (such as a
  // GitHub token) in client code; anything shipped in the bundle is public.
  const [modMenuOpen, setModMenuOpen] = useState(false);
  const [modUnlocked, setModUnlocked] = useState<boolean>(() =>
    typeof window !== 'undefined' ? readModUnlocked() : false,
  );
  const [aimbotEnabled, setAimbotEnabled] = useState(false);
  const [espEnabled, setEspEnabled] = useState(false);
  const [modPinInput, setModPinInput] = useState('');
  const [modPinError, setModPinError] = useState<string | null>(null);
  const modAimbotRef = useRef(false);
  modAimbotRef.current = modUnlocked && aimbotEnabled;
  const modAimbotLockRef = useRef(false);
  const modReleasePointersRef = useRef<(() => void) | null>(null);
  const modEspRef = useRef(false);
  modEspRef.current = modUnlocked && espEnabled;

  useEffect(() => {
    const pointers = new Map<number, { x: number; y: number }>();
    let lastCenterTapAt = 0;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size < 4) return;
      const pts = [...pointers.values()];
      const cx = pts.reduce((sum, p) => sum + p.x, 0) / pts.length;
      const cy = pts.reduce((sum, p) => sum + p.y, 0) / pts.length;
      const inCenter =
        cx > window.innerWidth * 0.32 &&
        cx < window.innerWidth * 0.68 &&
        cy > window.innerHeight * 0.32 &&
        cy < window.innerHeight * 0.68;
      if (!inCenter) return;
      const now = performance.now();
      if (now - lastCenterTapAt < 550) {
        lastCenterTapAt = 0;
        // The gesture fingers themselves may be tracked as joystick/camera
        // pointers — release them so nothing stays stuck when the menu flips.
        modReleasePointersRef.current?.();
        setModMenuOpen((prev) => !prev);
      } else {
        lastCenterTapAt = now;
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerUp, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerUp, true);
    };
  }, []);

  const submitModPin = async () => {
    const pin = modPinInput.trim();
    if (pin.length < 4) {
      setModPinError('دير PIN بـ 4 أرقام/حروف على الأقل');
      return;
    }
    try {
      const storedRaw = window.localStorage.getItem(MOD_PIN_KEY);
      if (!storedRaw) {
        const salt = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        const hash = await modPinHash(salt, pin);
        window.localStorage.setItem(MOD_PIN_KEY, JSON.stringify({ salt, hash }));
      } else {
        const stored = JSON.parse(storedRaw) as { salt: string; hash: string };
        const hash = await modPinHash(stored.salt, pin);
        if (hash !== stored.hash) {
          setModPinError('PIN غلط');
          return;
        }
      }
      window.localStorage.setItem(MOD_UNLOCK_KEY, '1');
      setModUnlocked(true);
      setModPinInput('');
      setModPinError(null);
    } catch {
      setModPinError('تعذر الحفظ في هذا الجهاز');
    }
  };

  const lockModMenu = () => {
    try {
      window.localStorage.removeItem(MOD_UNLOCK_KEY);
    } catch {
      // storage unavailable: just close locally
    }
    setModUnlocked(false);
    setAimbotEnabled(false);
    setEspEnabled(false);
    modReleasePointersRef.current?.();
    setModMenuOpen(false);
  };

  // Persist PC setup to the account (cloud) whenever it changes; held until
  // the initial cloud load for this account finished (settingsSync gating).
  useEffect(() => {
    queueCloudSettingsSave(squad.memberId, { keybinds });
  }, [keybinds, squad.memberId]);
  useEffect(() => {
    queueCloudSettingsSave(squad.memberId, { hud: hudLayout });
  }, [hudLayout, squad.memberId]);
  useEffect(() => {
    queueCloudSettingsSave(squad.memberId, { aimAssist: aimLevel });
  }, [aimLevel, squad.memberId]);

  // Cloud settings arrived (sign-in / another device): reload local state.
  useEffect(() => {
    const onCloudSettings = () => {
      setKeybinds(loadClashKeybinds());
      setHudLayout(loadClashHudLayout());
      setAimLevel(loadAimAssistLevel());
    };
    window.addEventListener(CLOUD_SETTINGS_EVENT, onCloudSettings);
    return () => window.removeEventListener(CLOUD_SETTINGS_EVENT, onCloudSettings);
  }, []);
  const [muted, setMuted] = useState(false);
  const [killFeed, setKillFeed] = useState<KillFeedEntry[]>([]);
  const [killBanner, setKillBanner] = useState<{ text: string; id: number } | null>(null);
  const [damagePopup, setDamagePopup] = useState<FloatingDamage | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0, active: false });
  const [joyBase, setJoyBase] = useState<{ x: number; y: number; active: boolean }>({ x: 0, y: 0, active: false });

  const isVerdant = (mapId ?? 'plaza') === 'verdant';
  const mapRef = useRef<ClashArenaMap | null>(null);
  if (!mapRef.current) mapRef.current = isVerdant ? createVerdantArenaMap() : createClashArenaMap();

  const effectiveFormat: ShootFormat = squad.roomCode ? squad.roomShootFormat : format;
  const formatMeta = getShootFormatMeta(effectiveFormat);

  const initialTeam = assignBalancedTeam(effectiveFormat, []);
  const initialSpawn = pickRespawnPoint(mapRef.current, initialTeam, [], isVerdant ? 4 : 0);

  const playerRef = useRef<ClashPlayerState | null>(null);
  if (!playerRef.current) {
    playerRef.current = createClashPlayer(initialSpawn, initialTeam, initialWeapon);
  }

  const [hud, setHud] = useState<ArenaHudSnapshot>(() => ({
    hp: CLASH_PLAYER_MAX_HP,
    maxHp: CLASH_PLAYER_MAX_HP,
    alive: true,
    respawnTimer: 0,
    weapon: initialWeapon,
    team: initialTeam,
    kills: 0,
    deaths: 0,
    shotsFired: 0,
    crouching: false,
    ads: false,
    ammoInMag: 30,
    magSize: 30,
    reloading: false,
    reloadPct: 0,
    sprinting: false,
    sprintLatched: false,
    prone: false,
    pushCooldown: 0,
    inPushRange: false,
    remoteCount: 0,
    teamAScore: 0,
    teamBScore: 0,
    targetKills: formatMeta.targetKills,
    matchOver: false,
    winnerText: null,
    hitMarker: null,
    damageFlash: false,
    px: initialSpawn.x,
    py: initialSpawn.y,
    pz: initialSpawn.z,
    camYaw: initialSpawn.yaw,
    camPitch: 0.06,
    format: effectiveFormat,
    spectatingName: null,
    spectatingHp: CLASH_PLAYER_MAX_HP,
    spectatingTeam: null,
    killedByName: null,
    killedByWeapon: null,
    waitingRoundReset: false,
    teammatesAlive: 0,
    aliveSpectateCount: 0,
    roundNumber: 1,
    roundOver: false,
    roundWinnerName: null,
  }));

  // Live refs for 60Hz render/physics loop
  const pausedRef = useRef(false);
  const camYawRef = useRef(initialSpawn.yaw);
  const [finePointer] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer:fine)').matches
  );
  // PC mouse-look via Pointer Lock (click the view to capture the mouse).
  const { locked: pointerLocked, requestLock, toggleLock } = usePointerLockLook((dx, dy) => {
    const mapped = mapScreenDeltaToLandscape(dx, dy);
    const hl = hudLayoutRef.current;
    const sens = playerRef.current?.ads ? 0.0042 * hl.adsSens : 0.0062 * hl.lookSens;
    camYawRef.current -= mapped.dx * sens;
    camPitchRef.current = Math.max(-0.55, Math.min(0.65, camPitchRef.current + mapped.dy * sens));
  });
  const camPitchRef = useRef(0.06);
  const hitMarkerRef = useRef<{ kind: 'body' | 'head'; timer: number } | null>(null);
  const spectateTargetIdRef = useRef<string | null>(null);
  const killedByRef = useRef<{ name: string; weapon: string } | null>(null);
  const waitingRoundResetRef = useRef(false);
  const [roundBanner, setRoundBanner] = useState<string | null>(null);
  const remoteInterpRef = useRef<Map<string, RemotePlayerInterpolator>>(new Map());
  const botsRef = useRef<Map<string, BotEntry>>(new Map());
  const verdantReadyRef = useRef(false);
  const lastAppliedPktRef = useRef<Map<string, unknown>>(new Map());
  const prevSyncStateRef = useRef({
    crouching: false,
    alive: true,
    onGround: true,
    moving: false,
    weapon: initialWeapon,
    ads: false,
  });
  const seenShotIdsRef = useRef<Set<string>>(new Set());
  const seenPushIdsRef = useRef<Set<string>>(new Set());
  const lastHudSyncRef = useRef(0);
  const lastMoveSendRef = useRef(0);
  const localWeaponSwapRef = useRef<((w: WeaponId) => void) | null>(null);
  const spawnTracerRef = useRef<((ox: number, oy: number, oz: number, hx: number, hy: number, hz: number, color: number) => void) | null>(null);
  const spawnSparksRef = useRef<((x: number, y: number, z: number, color: number, count?: number) => void) | null>(null);
  const iceWallsRef = useRef<IceWallBlock[]>([]);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const iceMeshesRef = useRef(new Map<string, THREE.Mesh>());
  const remoteShootUntilRef = useRef(new Map<string, number>());
  const remoteDeathAtRef = useRef(new Map<string, number>());
  const remoteLastShotRef = useRef(new Map<string, number>());
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const espCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const camSmoothRef = useRef<THREE.Vector3 | null>(null);
  const assistLockIdRef = useRef<string | null>(null);
  const assistRiseRef = useRef(0);
  const placeIceWallRef = useRef<((id: string, ownerId: string, x: number, y: number, z: number, yaw: number) => void) | null>(null);
  const squadRef = useRef(squad);
  squadRef.current = squad;
  const micLevelRef = useRef(0);
  micLevelRef.current = mic.muted ? 0 : mic.level;

  const heldRef = useRef({
    up: false,
    down: false,
    left: false,
    right: false,
    jump: false,
    crouch: false,
    ads: false,
    fire: false,
    prone: false,
  });
  const edgesRef = useRef({
    jumpPressed: false,
    jumpReleased: false,
    dashPressed: false,
    pushPressed: false,
    icePressed: false,
    firePressed: false,
    reloadPressed: false,
    sprintToggle: false,
  });
  const joyVecRef = useRef({ x: 0, y: 0 });
  const ammoRef = useRef<Record<WeaponId, number>>(
    Object.fromEntries(WEAPON_LIST.map((w) => [w.id, w.magSize])) as Record<WeaponId, number>
  );
  const reloadUntilRef = useRef(0);
  const reloadForRef = useRef<WeaponId>('ak47');
  const platesWrapRef = useRef<HTMLDivElement | null>(null);
  const killBannerTimerRef = useRef<number | null>(null);
  const joyPointerIdRef = useRef<number | null>(null);
  const joyOriginRef = useRef({ x: 0, y: 0 });
  const lookPointerIdRef = useRef<number | null>(null);
  const lookLastRef = useRef({ x: 0, y: 0 });
  const firePointerIdRef = useRef<number | null>(null);
  const fireOriginRef = useRef({ x: 0, y: 0 });
  const fireLastRef = useRef({ x: 0, y: 0 });
  const fireKnobRef = useRef<HTMLDivElement | null>(null);
  const hudLayoutRef = useRef<ClashHudLayoutState>(hudLayout);
  hudLayoutRef.current = hudLayout;
  const hudDragRef = useRef<{
    id: ClashHudControlId;
    pointerId: number;
    startX: number;
    startY: number;
    originCfg: ClashHudControlConfig;
  } | null>(null);

  // Release every tracked touch pointer (movement stick, camera drag, fire
  // stick). The four-finger mod gesture starts real touches on the canvas
  // and the menu panel can mount/unmount over them mid-gesture, so a
  // pointerup may land on the panel/buttons and never reach the canvas
  // handlers — without this, the tracked IDs stay set forever and the
  // analog stick / camera look stay dead after the menu closes.
  const releaseAllTrackedPointers = useCallback(() => {
    joyPointerIdRef.current = null;
    lookPointerIdRef.current = null;
    firePointerIdRef.current = null;
    joyVecRef.current = { x: 0, y: 0 };
    heldRef.current.fire = false;
    setJoyKnob({ x: 0, y: 0, active: false });
    setJoyBase((b) => ({ ...b, active: false }));
    if (fireKnobRef.current) {
      fireKnobRef.current.style.transform = 'translate(0px, 0px)';
    }
  }, []);
  modReleasePointersRef.current = releaseAllTrackedPointers;

  useEffect(() => {
    const releaseOne = (pointerId: number) => {
      if (joyPointerIdRef.current === pointerId) {
        joyPointerIdRef.current = null;
        joyVecRef.current = { x: 0, y: 0 };
        setJoyKnob({ x: 0, y: 0, active: false });
        setJoyBase((b) => ({ ...b, active: false }));
      }
      if (lookPointerIdRef.current === pointerId) {
        lookPointerIdRef.current = null;
      }
      if (firePointerIdRef.current === pointerId) {
        firePointerIdRef.current = null;
        heldRef.current.fire = false;
        if (fireKnobRef.current) {
          fireKnobRef.current.style.transform = 'translate(0px, 0px)';
        }
      }
    };
    const onUp = (e: PointerEvent) => releaseOne(e.pointerId);
    const onBlur = () => releaseAllTrackedPointers();
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [releaseAllTrackedPointers]);

  useEffect(() => {
    pausedRef.current = paused || editingHud;
  }, [paused, editingHud]);

  // Sync server-assigned team/mode when room scoreboard updates
  useEffect(() => {
    if (!squad.arenaScoreboard) return;
    const p = playerRef.current;
    if (!p) return;
    const myEntry = squad.arenaScoreboard.players.find((pl) => pl.memberId === squad.memberId);
    if (myEntry) {
      if (myEntry.team !== p.team) {
        p.team = myEntry.team;
      }
      // Damage reconciliation: the host table is authoritative. If a hit
      // relay was lost, catch our hp down to the host value (both alive),
      // and if the host recorded a death we missed, apply it here.
      if (p.alive && myEntry.alive && myEntry.hp < p.hp) {
        p.hp = myEntry.hp;
      }
      if (p.alive && !myEntry.alive && myEntry.deaths > p.deaths) {
        p.hp = 0;
        p.alive = false;
        p.deaths = myEntry.deaths;
        p.respawnTimer = CLASH_RESPAWN_DELAY_SEC;
        heldRef.current.fire = false;
        heldRef.current.ads = false;
        zanqaAudio.knockdown();
      }
      if (myEntry.kills > p.kills) {
        p.kills = myEntry.kills;
      }
    }
  }, [squad.arenaScoreboard, squad.memberId]);

  const startReload = useCallback((w: WeaponId) => {
    if (reloadUntilRef.current > 0) return;
    const def = getWeaponById(w);
    if (ammoRef.current[w] >= def.magSize) return;
    reloadForRef.current = w;
    reloadUntilRef.current = performance.now() + def.reloadTimeSec * 1000;
    zanqaAudio.reloadStart();
  }, []);

  const switchWeapon = useCallback((w: WeaponId) => {
    const p = playerRef.current;
    if (!p || p.weapon === w) return;
    p.weapon = w;
    reloadUntilRef.current = 0;
    localWeaponSwapRef.current?.(w);
    squadRef.current.sendArenaWeapon(w);
    zanqaAudio.weaponSwitch();
    setHud((prev) => ({ ...prev, weapon: w }));
  }, []);

  const respawnLocalPlayer = useCallback(() => {
    const p = playerRef.current;
    const map = mapRef.current;
    if (!p || !map) return;
    for (const wd of WEAPON_LIST) ammoRef.current[wd.id] = wd.magSize;
    reloadUntilRef.current = 0;
    const enemies: Array<{ x: number; z: number; alive?: boolean }> = [];
    for (const pkt of squadRef.current.remoteStatesRef.current.values()) {
      if (p.team === 'ffa' || pkt.team !== p.team) {
        enemies.push({ x: pkt.x, z: pkt.z, alive: pkt.alive });
      }
    }
    if (botMode) {
      for (const bot of botsRef.current.values()) {
        enemies.push({ x: bot.state.x, z: bot.state.z, alive: bot.state.alive });
      }
    }
    const sp = pickRespawnPoint(map, p.team, enemies, p.deaths + p.kills);
    p.x = sp.x;
    p.y = sp.y;
    p.z = sp.z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.yaw = sp.yaw;
    p.sprintLatched = false;
    p.sprintSteerTimer = 0;
    camYawRef.current = sp.yaw;
    camPitchRef.current = 0.05;
    p.hp = CLASH_PLAYER_MAX_HP;
    p.alive = true;
    p.respawnTimer = 0;
    p.invulnTimer = 1.2;
    p.knockdownTimer = 0;
    p.getupTimer = 0;
    spectateTargetIdRef.current = null;
    killedByRef.current = null;
    waitingRoundResetRef.current = false;
    squadRef.current.sendArenaRespawn(sp.x, sp.y, sp.z);
    zanqaAudio.respawn();
  }, []);

  const handleRematch = useCallback(() => {
    const p = playerRef.current;
    if (p) {
      p.kills = 0;
      p.deaths = 0;
      p.shotsFired = 0;
    }
    squadRef.current.sendArenaReset();
    respawnLocalPlayer();
    setKillFeed([]);
    setPaused(false);
  }, [respawnLocalPlayer]);

  // Register real-time WebSocket event callbacks (shots, hits, eliminations, pushes)
  useEffect(() => {
    squad.onArenaShotRef.current = (evt: ArenaShotEvent) => {
      if (!evt || !evt.eventId || seenShotIdsRef.current.has(evt.eventId)) return;
      seenShotIdsRef.current.add(evt.eventId);
      if (seenShotIdsRef.current.size > 120) {
        const first = seenShotIdsRef.current.values().next().value;
        if (first) seenShotIdsRef.current.delete(first);
      }
      if (evt.shooterId === squadRef.current.memberId) return;
      remoteShootUntilRef.current.set(evt.shooterId, performance.now() + 140);
      const wDef = getWeaponById(evt.weapon);
      spawnTracerRef.current?.(
        evt.originX,
        evt.originY,
        evt.originZ,
        evt.hitX,
        evt.hitY,
        evt.hitZ,
        wDef.tracerColor
      );
      spawnSparksRef.current?.(
        evt.hitX,
        evt.hitY,
        evt.hitZ,
        evt.hitPlayerId ? 0xf43f5e : 0xfde68a,
        evt.hitPlayerId ? 8 : 5
      );
      zanqaAudio.gunshot(evt.weapon);
    };

    squad.onArenaHitRef.current = (evt: ArenaHitEvent) => {
      const p = playerRef.current;
      const myId = squadRef.current.memberId;
      if (!p) return;

      if (evt.attackerId === myId) {
        hitMarkerRef.current = { kind: evt.headshot ? 'head' : 'body', timer: 0.2 };
        zanqaAudio.hitMarker(evt.headshot);
        setDamagePopup({
          id: evt.eventId,
          amount: evt.damage,
          headshot: evt.headshot,
        });
        setTimeout(() => {
          setDamagePopup((cur) => (cur?.id === evt.eventId ? null : cur));
        }, 700);
        if (evt.killed) {
          p.kills += 1;
        }
      }

      if (evt.targetId === myId) {
        p.hp = evt.remainingHp;
        p.damageFlashTimer = 0.26;
        zanqaAudio.hurt();
        if (evt.killed && p.alive) {
          p.alive = false;
          p.deaths += 1;
          heldRef.current.fire = false;
          heldRef.current.ads = false;
          // Immediately lock camera onto our killer!
          spectateTargetIdRef.current = evt.attackerId;
          killedByRef.current = {
            name: evt.attackerName || 'Opponent',
            weapon: getWeaponById(evt.weapon).shortName,
          };
          // Decide squad-elimination wait vs 3-second kill-cam respawn
          const curSb = squadRef.current.arenaScoreboard;
          const isSquadElim = isSquadEliminationFormat(effectiveFormat);
          const otherTeammatesAlive =
            isSquadElim && p.team !== 'ffa'
              ? [...squadRef.current.remoteStatesRef.current.values()].some(
                  (rp) => rp.team === p.team && rp.alive !== false
                ) || Boolean(curSb?.roundOver)
              : false;
          if (otherTeammatesAlive) {
            waitingRoundResetRef.current = true;
            p.respawnTimer = 999;
          } else {
            waitingRoundResetRef.current = false;
            p.respawnTimer = CLASH_RESPAWN_DELAY_SEC;
          }
          zanqaAudio.knockdown();
        }
      }

      if (evt.killed) {
        // The custom kill sound plays for EVERYONE in the room on any kill
        // (killer, victim, and anyone watching) — not just the killer.
        zanqaAudio.killSound();
        const wName = getWeaponById(evt.weapon).shortName;
        setKillFeed((prev) =>
          [
            {
              id: evt.eventId,
              attacker: evt.attackerName,
              target: evt.targetName,
              weapon: wName,
              headshot: evt.headshot,
            },
            ...prev,
          ].slice(0, 3)
        );
        if (evt.attackerId === (squadRef.current.memberId ?? '')) {
          if (killBannerTimerRef.current) window.clearTimeout(killBannerTimerRef.current);
          setKillBanner({ text: evt.headshot ? 'HEADSHOT KILL!' : 'KILL!', id: Date.now() });
          killBannerTimerRef.current = window.setTimeout(() => setKillBanner(null), 1500);
        }
      }
    };

    squad.onArenaIceRef.current = (evt) => {
      placeIceWallRef.current?.(evt.iceId, evt.ownerId, evt.x, evt.y, evt.z, evt.yaw);
    };
    squad.onArenaIceClearRef.current = () => {
      iceWallsRef.current = [];
      iceMeshesRef.current.forEach((m) => { sceneRef.current?.remove(m); });
      iceMeshesRef.current.clear();
    };

    squad.onArenaRoundRef.current = (evt: ArenaRoundEvent) => {
      if (evt.kind === 'roundOver') {
        waitingRoundResetRef.current = true;
        const p = playerRef.current;
        if (p) p.respawnTimer = 999;
        setRoundBanner(`Round ${evt.roundNumber} · ${evt.winnerName || 'Team'} Wins`);
        return;
      }
      if (evt.kind === 'roundStart') {
        setRoundBanner(`Round ${evt.roundNumber}`);
        respawnLocalPlayer();
        setTimeout(() => {
          setRoundBanner((cur) => (cur === `Round ${evt.roundNumber}` ? null : cur));
        }, 1600);
      }
    };

    squad.onRemotePushRef.current = (evt: PushEventPayload) => {
      if (!evt.eventId || seenPushIdsRef.current.has(evt.eventId)) return;
      seenPushIdsRef.current.add(evt.eventId);
      const p = playerRef.current;
      const myId = squadRef.current.memberId;
      if (p && p.alive && evt.targetId && evt.targetId === myId) {
        if (applyPushImpulse(p, evt.dirX, evt.dirZ, evt.impulseSpeed, evt.liftVel, evt.knockdownDuration)) {
          zanqaAudio.knockdown();
        }
      }
    };

    return () => {
      squad.onArenaShotRef.current = null;
      squad.onArenaHitRef.current = null;
      squad.onArenaRoundRef.current = null;
      squad.onRemotePushRef.current = null;
      squad.onArenaIceRef.current = null;
      squad.onArenaIceClearRef.current = null;
    };
  }, [squad.onArenaShotRef, squad.onArenaHitRef, squad.onArenaRoundRef, squad.onRemotePushRef, effectiveFormat, respawnLocalPlayer]);

  // Keyboard controls (desktop play)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyW' || e.code === 'ArrowUp') heldRef.current.up = true;
      else if (e.code === 'KeyS' || e.code === 'ArrowDown') heldRef.current.down = true;
      else if (e.code === 'KeyA' || e.code === 'ArrowLeft') heldRef.current.left = true;
      else if (e.code === 'KeyD' || e.code === 'ArrowRight') heldRef.current.right = true;
      else if (e.code === 'Escape') setPaused((prev) => !prev);
      else {
        const action = actionForEventCode(keybindsRef.current, e.code);
        if (action === 'jump') {
          e.preventDefault();
          if (!heldRef.current.jump) edgesRef.current.jumpPressed = true;
          heldRef.current.jump = true;
        } else if (action === 'crouch') heldRef.current.crouch = true;
        else if (action === 'ads') heldRef.current.ads = !heldRef.current.ads;
        else if (action === 'run' && !e.repeat) edgesRef.current.sprintToggle = true;
        else if (action === 'prone' && !e.repeat) heldRef.current.prone = !heldRef.current.prone;
        else if (action === 'dash') edgesRef.current.dashPressed = true;
        else if (action === 'reload') edgesRef.current.reloadPressed = true;
        else if (action === 'push') edgesRef.current.pushPressed = true;
        else if (action === 'ice') edgesRef.current.icePressed = true;
        else if (action === 'weapon1') switchWeapon('ak47');
        else if (action === 'weapon2') switchWeapon('ump45');
        else if (action === 'weapon3') switchWeapon('mp40');
        else if (action === 'pause') setPaused((prev) => !prev);
        else if (action === 'mouseLock') toggleLock(viewportRef.current);
        else if (action === 'mute') {
          setMuted((prev) => {
            zanqaAudio.muted = !prev;
            return !prev;
          });
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp') heldRef.current.up = false;
      else if (e.code === 'KeyS' || e.code === 'ArrowDown') heldRef.current.down = false;
      else if (e.code === 'KeyA' || e.code === 'ArrowLeft') heldRef.current.left = false;
      else if (e.code === 'KeyD' || e.code === 'ArrowRight') heldRef.current.right = false;
      else {
        const action = actionForEventCode(keybindsRef.current, e.code);
        if (action === 'jump') {
          heldRef.current.jump = false;
          edgesRef.current.jumpReleased = true;
        } else if (action === 'crouch') heldRef.current.crouch = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [switchWeapon]);

  // Set up Three.js 3D Shoot Arena
  useEffect(() => {
    const mount = mountRef.current;
    const map = mapRef.current;
    if (!mount || !map) return;

    const isSwGl = detectSoftwareGl();
    const profile = getQualityProfile(graphics.quality);

    const renderer = new THREE.WebGLRenderer({
      antialias: profile.antialias,
      powerPreference: 'high-performance',
    });
    const framePacer = createFramePacer(renderer.getContext(), isSwGl, graphics.fpsCap);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio));
    renderer.setSize(mount.clientWidth || window.innerWidth, mount.clientHeight || window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.shadowMap.enabled = profile.shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.appendChild(renderer.domElement);

    let contextLost = false;
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const handleContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const createIceMesh = (wall: IceWallBlock): THREE.Mesh => {
      const geo = new THREE.BoxGeometry(ICE_WALL_WIDTH, ICE_WALL_HEIGHT, ICE_WALL_THICKNESS);
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0x9fd8f0,
        emissive: 0x1a5a80,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.72,
        roughness: 0.15,
        metalness: 0,
        clearcoat: 0.6,
        clearcoatRoughness: 0.4,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(wall.x, wall.y + ICE_WALL_HEIGHT / 2, wall.z);
      mesh.rotation.y = wall.yaw;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };
    placeIceWallRef.current = (id: string, ownerId: string, x: number, y: number, z: number, yaw: number) => {
      const scn = sceneRef.current;
      if (!scn) return;
      const base = { id, ownerId, x, y, z, yaw };
      if (!iceWallsRef.current.some((w) => w.id === id)) {
        iceWallsRef.current.push(base);
      }
      const existing = iceMeshesRef.current.get(id);
      if (existing) {
        existing.position.set(x, y + ICE_WALL_HEIGHT / 2, z);
        existing.rotation.y = yaw;
      } else {
        const m = createIceMesh(base);
        iceMeshesRef.current.set(id, m);
        scn.add(m);
      }
      const mine = iceWallsRef.current.filter((w) => w.ownerId === ownerId);
      while (mine.length > ICE_WALL_MAX_PER_PLAYER) {
        const oldest = mine.shift()!;
        iceWallsRef.current = iceWallsRef.current.filter((w) => w.id !== oldest.id);
        const om = iceMeshesRef.current.get(oldest.id);
        if (om) { scn.remove(om); iceMeshesRef.current.delete(oldest.id); }
      }
    };
    scene.fog = new THREE.FogExp2(isVerdant ? 0x9fc3d9 : 0x523146, isVerdant ? 0.00055 : 0.0082);

    const camera = new THREE.PerspectiveCamera(
      62,
      (mount.clientWidth || window.innerWidth) / Math.max(1, mount.clientHeight || window.innerHeight),
      isVerdant ? 0.5 : 0.2,
      isVerdant ? 6000 : 280
    );

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.65;

    const sunDir = new THREE.Vector3(-0.62, 0.44, -0.5).normalize();
    const skyStops: [string, string, string, string] = isVerdant
      ? ['#2b6cb0', '#79a6d8', '#cfe3ee', '#f2e3b3']
      : ['#0f1635', '#4a2450', '#c95c3f', '#fbbf24'];
    const skyDome = createSkyDome(skyStops, sunDir);
    scene.add(skyDome.mesh);

    const hemi = new THREE.HemisphereLight(0xffe0b5, 0x362852, 1.05);
    scene.add(hemi);

    // Key golden-hour directional sun
    const sun = new THREE.DirectionalLight(0xffe2ab, 2.35);
    sun.position.copy(sunDir).multiplyScalar(55);
    if (profile.shadows) {
      sun.castShadow = true;
      const sm =
        graphics.quality === 'ultra' && !isSwGl
          ? 4096
          : graphics.quality === 'high' && !isSwGl
            ? 2048
            : 1024;
      sun.shadow.mapSize.set(sm, sm);
      sun.shadow.camera.near = 5;
      sun.shadow.camera.far = 140;
      const sc = 36;
      sun.shadow.camera.left = -sc;
      sun.shadow.camera.right = sc;
      sun.shadow.camera.top = sc;
      sun.shadow.camera.bottom = -sc;
      sun.shadow.bias = -0.0006;
    }
    scene.add(sun);
    scene.add(sun.target);

    // Cool twilight sky rim light so characters & vehicles pop crisply off warm stone
    const rim = new THREE.DirectionalLight(0x7dd3fc, 0.65);
    rim.position.set(28, 22, 30);
    scene.add(rim);

    // Mod-menu ESP overlay temps (2D canvas lines drawn in the animate loop).
    const espV1 = new THREE.Vector3();
    const espV2 = new THREE.Vector3();

    const textures = createGameTextures(
      renderer.capabilities.getMaxAnisotropy(),
      profile.textureSize,
      profile.normalMaps
    );

    const arenaScene = isVerdant ? null : buildClashArenaScene(map, textures);
    if (arenaScene) scene.add(arenaScene.group);
    let verdantSceneHandle: VerdantSceneHandle | null = null;
    if (isVerdant) {
      buildVerdantScene()
        .then((handle) => {
          if (disposed) {
            handle.dispose();
            return;
          }
          verdantSceneHandle = handle;
          scene.add(handle.group);
          if (handle.terrainPositions && handle.terrainIndices) {
            map.groundY = buildHeightSampler(handle.terrainPositions, handle.terrainIndices, VERDANT_HALF);
          }
          verdantReadyRef.current = true;
        })
        .catch((err) => {
          console.error('Verdant Ridge map failed to load', err);
        });
    }

    // Optional external FBX/GLB characters (character-male/female.glb) —
    // loaded once per session (the lobby usually warms the cache first);
    // rigs created after they arrive use them, else procedural.
    ensureExternalCharacters();
    const makeRig = (chId: CharacterId, withWeapon: boolean) => {
      const g = externalGenderForCharacter(chId);
      const t = getExternalTemplate(g);
      return t ? createExternalRig(t, chId, g) : buildRunnerRig(chId, withWeapon, textures);
    };

    // Local player rig + held weapon mesh
    const localRig = makeRig(selectedCharacter, true);
    let localWeapon: BuiltWeaponMesh | null = null;
    let localMuzzleTimer = 0;

    const equipLocalWeapon = (w: WeaponId) => {
      if (localWeapon) {
        localRig.weaponPivot.remove(localWeapon.group);
        localWeapon.dispose();
      }
      localWeapon = buildWeaponMesh(w);
      localRig.weaponPivot.add(localWeapon.group);
      localRig.hasWeapon = true;
    };
    equipLocalWeapon(playerRef.current?.weapon ?? initialWeapon);
    localWeaponSwapRef.current = equipLocalWeapon;
    scene.add(localRig.group);

    // Remote players map
    const remoteRigs = new Map<string, RemoteCombatEntry>();

    // Bot Arena: local AI opponents (Verdant Ridge). Rigs/weapons mirror the
    // remote-player pattern; simulation lives in the animate loop below.
    // Bot spawn picker: rank spawns farthest from the local player and let
    // the seed choose inside that shortlist, so the 5 bots never stack on a
    // single "safest" POI (pickRespawnPoint alone ignores the seed when an
    // enemy is present).
    const pickBotSpawn = (seed: number) => {
      const pl = playerRef.current;
      const spawns = map.spawns;
      if (!pl || spawns.length === 0) return pickRespawnPoint(map, 'ffa', [], seed);
      const ranked = [...spawns].sort((a, b) => {
        const db = Math.hypot(b.x - pl.x, b.z - pl.z);
        const da = Math.hypot(a.x - pl.x, a.z - pl.z);
        return db - da;
      });
      const shortlist = ranked.slice(0, Math.min(5, ranked.length));
      return shortlist[Math.abs(seed) % shortlist.length];
    };

    if (botMode) {
      BOT_DEFS.forEach((def, i) => {
        const sp = pickBotSpawn(i);
        const st = createClashPlayer(sp, 'ffa', def.weapon);
        const rig = makeRig(def.character, false);
        const label = buildRunnerNameLabel(def.name, '#f43f5e');
        label.sprite.visible = false; // DOM nameplate (name + HP) replaces the 3D sprite
        const wm = buildWeaponMesh(def.weapon);
        rig.weaponPivot.add(wm.group);
        rig.hasWeapon = true;
        scene.add(rig.group);
        const id = `bot:${def.name.toLowerCase()}`;
        botsRef.current.set(id, {
          id,
          name: def.name,
          character: def.character,
          state: st,
          rig,
          label,
          weaponMesh: wm,
          weaponId: def.weapon,
          muzzleTimer: 0,
          ai: createBotAI(1234 + i * 7919),
          deathAt: -1,
          respawnT: 0,
          lastShotElapsed: -99,
        });
      });
    }

    // Rotating FF-style minimap: player centered facing up, mates in cyan,
    // enemies revealed when they fire (or when very close).
    const verdantMinimapImg: HTMLImageElement | null = isVerdant
      ? (() => {
          const i = new Image();
          i.src = '/assets/maps/verdant-minimap.jpg';
          return i;
        })()
      : null;
    const drawMinimap = (nowSec: number) => {
      const cv = minimapRef.current;
      const pl = playerRef.current;
      const arenaMapMm = mapRef.current;
      if (!cv || !pl || !arenaMapMm) return;
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      const W = cv.width;
      const H = cv.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(10, 18, 32, 0.9)';
      ctx.fillRect(0, 0, W, H);
      if (isVerdant) {
        // Static north-up tactical map (generator mapping: u=(x+1024)/2048, v=(z+1024)/2048).
        if (verdantMinimapImg && verdantMinimapImg.complete && verdantMinimapImg.naturalWidth > 0) {
          ctx.drawImage(verdantMinimapImg, 0, 0, W, H);
          const mmX = (wx: number) => ((wx + VERDANT_HALF) / (VERDANT_HALF * 2)) * W;
          const mmY = (wz: number) => ((wz + VERDANT_HALF) / (VERDANT_HALF * 2)) * H;
          if (botMode) {
            for (const bot of botsRef.current.values()) {
              const st = bot.state;
              if (!st.alive) continue;
              const bd = Math.hypot(st.x - pl.x, st.z - pl.z);
              if (bd < 60 || nowSec - bot.lastShotElapsed < 2.5) {
                ctx.fillStyle = '#f43f5e';
                ctx.beginPath();
                ctx.arc(mmX(st.x), mmY(st.z), 2.5, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
          ctx.save();
          ctx.translate(mmX(pl.x), mmY(pl.z));
          ctx.rotate(-camYawRef.current);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.moveTo(0, 6);
          ctx.lineTo(-4, -5);
          ctx.lineTo(4, -5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        return;
      }
      const R = 46;
      const scale = W / 2 / R;
      const fx = Math.sin(camYawRef.current);
      const fz = Math.cos(camYawRef.current);
      const rx = Math.cos(camYawRef.current);
      const rz = -Math.sin(camYawRef.current);
      const toMap = (wx: number, wz: number): [number, number] => {
        const dx = wx - pl.x;
        const dz = wz - pl.z;
        return [W / 2 + (dx * rx + dz * rz) * scale, H / 2 - (dx * fx + dz * fz) * scale];
      };
      ctx.strokeStyle = 'rgba(56,189,248,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const bounds: Array<[number, number]> = [
        [-arenaMapMm.halfW, -arenaMapMm.halfD],
        [arenaMapMm.halfW, -arenaMapMm.halfD],
        [arenaMapMm.halfW, arenaMapMm.halfD],
        [-arenaMapMm.halfW, arenaMapMm.halfD],
      ];
      bounds.forEach(([wx, wz], i) => {
        const [mx, my] = toMap(wx, wz);
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      for (const c of arenaMapMm.covers) {
        if (Math.hypot(c.x - pl.x, c.z - pl.z) > R + 6) continue;
        ctx.beginPath();
        const pts: Array<[number, number]> = [
          [c.x - c.w / 2, c.z - c.d / 2],
          [c.x + c.w / 2, c.z - c.d / 2],
          [c.x + c.w / 2, c.z + c.d / 2],
          [c.x - c.w / 2, c.z + c.d / 2],
        ];
        pts.forEach(([wx, wz], i) => {
          const [mx, my] = toMap(wx, wz);
          if (i === 0) ctx.moveTo(mx, my);
          else ctx.lineTo(mx, my);
        });
        ctx.closePath();
        ctx.fill();
      }
      for (const [id, pkt] of squadRef.current.remoteStatesRef.current) {
        if (pkt.alive === false) continue;
        const st = remoteInterpRef.current.get(id);
        const wx = st?.x ?? pkt.x;
        const wz = st?.z ?? pkt.z;
        const dist = Math.hypot(wx - pl.x, wz - pl.z);
        if (dist > R) continue;
        const isMate = pl.team !== 'ffa' && pkt.team === pl.team;
        const freshShot = nowSec - (remoteLastShotRef.current.get(id) ?? -99) < 4;
        if (!isMate && !freshShot && dist > 11) continue;
        const [mx, my] = toMap(wx, wz);
        ctx.fillStyle = isMate ? '#38bdf8' : '#fb7185';
        ctx.beginPath();
        ctx.arc(mx, my, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(W / 2, H / 2 - 8);
      ctx.lineTo(W / 2 - 6, H / 2 + 6);
      ctx.lineTo(W / 2 + 6, H / 2 + 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.stroke();
    };

    // DOM nameplates (name + HP bar) projected over remote players each frame.
    const plateEls = new Map<
      string,
      { root: HTMLDivElement; nameEl: HTMLSpanElement; barEl: HTMLDivElement; lastName: string; lastHp: number; lastColor: string }
    >();
    const _plateV = new THREE.Vector3();
    const updateNameplates = () => {
      const wrapEl = platesWrapRef.current;
      const pl = playerRef.current;
      if (!wrapEl || !pl || wrapEl.style.display === 'none') return;
      const sb = squadRef.current.arenaScoreboard;
      const sbById = new Map<string, { name: string; hp: number; alive: boolean; team: string }>();
      sb?.players.forEach((p) => sbById.set(p.memberId, p));
      const shellW = Math.max(1, mount.clientWidth);
      const shellH = Math.max(1, mount.clientHeight);
      const seen = new Set<string>();
      for (const [id, st] of remoteInterpRef.current) {
        const pkt = squadRef.current.remoteStatesRef.current.get(id);
        if (!pkt) continue;
        seen.add(id);
        const sbp = sbById.get(id);
        const name = sbp?.name || pkt.name || 'Player';
        const hp = Math.max(0, Math.min(CLASH_PLAYER_MAX_HP, sbp?.hp ?? CLASH_PLAYER_MAX_HP));
        const alive = pkt.alive !== false && sbp?.alive !== false;
        const enemy = pl.team === 'ffa' || pkt.team === 'ffa' || pkt.team !== pl.team;
        const color = st.knockedDown ? '#f59e0b' : enemy ? '#f43f5e' : '#38bdf8';
        let rec = plateEls.get(id);
        if (!rec) {
          const root = document.createElement('div');
          root.className = 'absolute left-0 top-0 flex-col items-center gap-[2px] pointer-events-none will-change-transform';
          root.style.display = 'none';
          const nameEl = document.createElement('span');
          nameEl.className = 'text-[10px] font-bold leading-tight text-white whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]';
          const barWrap = document.createElement('div');
          barWrap.className = 'w-14 h-[6px] rounded-full bg-black/55 border border-white/30 overflow-hidden';
          const barEl = document.createElement('div');
          barEl.className = 'h-full transition-[width] duration-150';
          barWrap.appendChild(barEl);
          root.appendChild(nameEl);
          root.appendChild(barWrap);
          wrapEl.appendChild(root);
          rec = { root, nameEl, barEl, lastName: '', lastHp: -1, lastColor: '' };
          plateEls.set(id, rec);
        }
        if (name !== rec.lastName) {
          rec.nameEl.textContent = name.slice(0, 16);
          rec.lastName = name;
        }
        const hpInt = Math.round(hp);
        if (hpInt !== rec.lastHp) {
          rec.barEl.style.width = `${(hp / CLASH_PLAYER_MAX_HP) * 100}%`;
          rec.lastHp = hpInt;
        }
        if (color !== rec.lastColor) {
          rec.barEl.style.backgroundColor = color;
          rec.lastColor = color;
        }
        const dx = st.x - pl.x;
        const dz = st.z - pl.z;
        if (!alive || dx * dx + dz * dz > 3600) {
          rec.root.style.display = 'none';
          continue;
        }
        _plateV.set(st.x, st.y + (pkt.prone ? 1.15 : pkt.crouching ? 1.5 : 2.12), st.z).project(camera);
        if (_plateV.z > 1 || _plateV.z < -1 || _plateV.x < -1.08 || _plateV.x > 1.08 || _plateV.y < -1.08 || _plateV.y > 1.08) {
          rec.root.style.display = 'none';
          continue;
        }
        rec.root.style.display = 'flex';
        const px = ((_plateV.x + 1) / 2) * shellW;
        const py = ((1 - _plateV.y) / 2) * shellH;
        rec.root.style.transform = `translate(-50%, -100%) translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
      }
      if (botMode) {
        for (const bot of botsRef.current.values()) {
          const st = bot.state;
          seen.add(bot.id);
          let rec = plateEls.get(bot.id);
          if (!rec) {
            const root = document.createElement('div');
            root.className = 'absolute left-0 top-0 flex-col items-center gap-[2px] pointer-events-none will-change-transform';
            root.style.display = 'none';
            const nameEl = document.createElement('span');
            nameEl.className = 'text-[10px] font-bold leading-tight text-white whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]';
            const barWrap = document.createElement('div');
            barWrap.className = 'w-14 h-[6px] rounded-full bg-black/55 border border-white/30 overflow-hidden';
            const barEl = document.createElement('div');
            barEl.className = 'h-full transition-[width] duration-150';
            barWrap.appendChild(barEl);
            root.appendChild(nameEl);
            root.appendChild(barWrap);
            wrapEl.appendChild(root);
            rec = { root, nameEl, barEl, lastName: '', lastHp: -1, lastColor: '' };
            plateEls.set(bot.id, rec);
          }
          if (bot.name !== rec.lastName) {
            rec.nameEl.textContent = bot.name.slice(0, 16);
            rec.lastName = bot.name;
          }
          const hpInt = Math.round(Math.max(0, Math.min(CLASH_PLAYER_MAX_HP, st.hp)));
          if (hpInt !== rec.lastHp) {
            rec.barEl.style.width = `${(st.hp / CLASH_PLAYER_MAX_HP) * 100}%`;
            rec.lastHp = hpInt;
          }
          if (rec.lastColor !== '#f43f5e') {
            rec.barEl.style.backgroundColor = '#f43f5e';
            rec.lastColor = '#f43f5e';
          }
          const dx = st.x - pl.x;
          const dz = st.z - pl.z;
          if (!st.alive || dx * dx + dz * dz > 3600) {
            rec.root.style.display = 'none';
            continue;
          }
          _plateV.set(st.x, st.y + (st.prone ? 1.15 : st.crouching ? 1.5 : 2.12), st.z).project(camera);
          if (_plateV.z > 1 || _plateV.z < -1 || _plateV.x < -1.08 || _plateV.x > 1.08 || _plateV.y < -1.08 || _plateV.y > 1.08) {
            rec.root.style.display = 'none';
            continue;
          }
          rec.root.style.display = 'flex';
          const px = ((_plateV.x + 1) / 2) * shellW;
          const py = ((1 - _plateV.y) / 2) * shellH;
          rec.root.style.transform = `translate(-50%, -100%) translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
        }
      }

      for (const [id, rec] of plateEls) {
        if (!seen.has(id)) {
          rec.root.remove();
          plateEls.delete(id);
        }
      }
    };

    // Dynamic tracer beam pool
    const tracers: TracerBeam[] = [];
    const spawnTracer = (
      ox: number,
      oy: number,
      oz: number,
      hx: number,
      hy: number,
      hz: number,
      color: number
    ) => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(ox, oy, oz),
        new THREE.Vector3(hx, hy, hz),
      ]);
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
      });
      const line = new THREE.Line(geo, mat);
      scene.add(line);
      tracers.push({ line, mat, life: 0.085, maxLife: 0.085 });
    };
    spawnTracerRef.current = spawnTracer;

    // Spark particle pool
    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const sparks: SparkParticle[] = [];
    for (let i = 0; i < SPARK_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(sparkGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      sparks.push({ mesh, active: false, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.25 });
    }
    const spawnSparks = (x: number, y: number, z: number, color: number, count = 6) => {
      let used = 0;
      for (const sp of sparks) {
        if (sp.active) continue;
        sp.active = true;
        sp.mesh.visible = true;
        sp.mesh.position.set(x, y, z);
        (sp.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = 1;
        sp.vx = (Math.random() - 0.5) * 8;
        sp.vy = 1.5 + Math.random() * 5.5;
        sp.vz = (Math.random() - 0.5) * 8;
        sp.life = 0.22 + Math.random() * 0.16;
        sp.maxLife = sp.life;
        used += 1;
        if (used >= count) break;
      }
    };
    spawnSparksRef.current = spawnSparks;

    const handleResize = () => {
      const w = mount.clientWidth || window.innerWidth;
      const h = Math.max(1, mount.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Join room shoot mode config on WS connect
    const activeSq = squadRef.current;
    if (activeSq.roomCode) {
      activeSq.sendArenaConfig('shoot', effectiveFormat);
    }

    let disposed = false;
    let lastTs = performance.now();
    let elapsed = 0;

    // Bot Arena helpers: LOS oracle (covers + terrain), local damage/death for
    // bots, bot rig animation + respawn. All resolution is local (solo mode).
    const botHasLOS = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dz = z2 - z1;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 0.001) return true;
      const ux = dx / dist;
      const uy = dy / dist;
      const uz = dz / dist;
      for (const c of map.covers) {
        if (rayIntersectAABB(x1, y1, z1, ux, uy, uz, c, dist)) return false;
      }
      if (map.groundY) {
        const steps = Math.max(4, Math.floor(dist / 3));
        for (let i = 2; i < steps; i++) {
          const t = (dist * i) / steps;
          if (y1 + uy * t < map.groundY(x1 + ux * t, z1 + uz * t) + 0.15) return false;
        }
      }
      return true;
    };

    const damageBot = (bot: BotEntry, shot: ReturnType<typeof resolveClashShot>) => {
      const st = bot.state;
      if (!st.alive) return;
      st.hp = Math.max(0, st.hp - shot.damage);
      st.hitFlashTimer = 0.18;
      st.damageFlashTimer = 0.18;
      hitMarkerRef.current = { kind: shot.headshot ? 'head' : 'body', timer: 0.2 };
      zanqaAudio.hitMarker(shot.headshot);
      const popId = `bot-${bot.id}-${elapsed}`;
      setDamagePopup({ id: popId, amount: shot.damage, headshot: shot.headshot });
      setTimeout(() => {
        setDamagePopup((cur) => (cur?.id === popId ? null : cur));
      }, 700);
      const plNow = playerRef.current;
      if (plNow) botReactToDamage(bot.ai, plNow.x, plNow.z);
      if (st.hp <= 0) {
        st.alive = false;
        st.deaths += 1;
        bot.deathAt = elapsed;
        bot.respawnT = 3;
        if (plNow) plNow.kills += 1;
        zanqaAudio.killSound();
        setKillFeed((prev) =>
          [
            {
              id: `bot-kill-${bot.id}-${elapsed}`,
              attacker: 'You',
              target: bot.name,
              weapon: getWeaponById(st.weapon).shortName,
              headshot: shot.headshot,
            },
            ...prev,
          ].slice(0, 3),
        );
      }
    };

    const respawnBot = (bot: BotEntry, seed: number) => {
      const sp = pickBotSpawn(seed);
      bot.state = createClashPlayer(sp, 'ffa', bot.weaponId);
      bot.ai = createBotAI(9871 + seed * 131);
      bot.deathAt = -1;
      bot.respawnT = 0;
      bot.muzzleTimer = 0;
      bot.rig.group.visible = true;
    };

    const updateBotRig = (bot: BotEntry, nowSec: number, dtSec: number) => {
      const st = bot.state;
      const showCorpse = !st.alive && bot.deathAt >= 0 && nowSec - bot.deathAt < 1.2;
      bot.rig.group.visible = st.alive || showCorpse;
      if (!bot.rig.group.visible) return;
      bot.rig.group.position.set(st.x, st.y, st.z);
      animateRunnerRig(
        bot.rig,
        {
          vx: st.vx,
          vy: st.vy,
          vz: st.vz,
          onGround: st.onGround,
          facing: Math.sin(st.yaw) >= 0 ? 1 : -1,
          yaw: st.yaw,
          animState: !st.alive ? 'knockdown' : st.shootAnimTimer > 0 ? 'shoot' : st.prone ? 'prone' : st.crouching ? 'crouch' : st.animState,
          prone: st.prone,
          shootTimer: st.shootAnimTimer,
          ads: st.ads,
          pushTimer: st.pushTimer,
          knockdownTimer: st.knockdownTimer,
          getupTimer: st.getupTimer,
          runCycle: st.runCycle,
          wallSlideSide: 0,
          vaultTimer: 0,
          dashTimer: 0,
          rollTimer: 0,
          scaleX: st.scaleX,
          scaleY: st.scaleY,
          speakingLevel: 0,
          time: nowSec,
        },
        dtSec,
      );
    };

    const collectModEnemies = () => {
      const pl = playerRef.current;
      if (!pl) return [];
      const list: Array<{ id: string; x: number; y: number; z: number; headY: number }> = [];
      for (const [rid, rState] of remoteInterpRef.current.entries()) {
        const pkt = squadRef.current.remoteStatesRef.current.get(rid);
        if (pkt?.alive === false) continue;
        if (pl.team !== 'ffa' && pkt?.team && pkt.team === pl.team) continue;
        const h = pkt?.prone ? 0.75 : pkt?.crouching ? 1.25 : 1.72;
        list.push({ id: rid, x: rState.x, y: rState.y, z: rState.z, headY: rState.y + h });
      }
      for (const bot of botsRef.current.values()) {
        if (!bot.state.alive) continue;
        const st = bot.state;
        const h = st.prone ? 0.75 : st.crouching ? 1.25 : 1.72;
        list.push({ id: bot.id, x: st.x, y: st.y, z: st.z, headY: st.y + h });
      }
      return list;
    };

    const animate = () => {
      if (disposed) return;
      if (contextLost) {
        framePacer.scheduleNext(animate);
        return;
      }
      const now = performance.now();
      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      const dt = clampDt3D(rawDt);
      elapsed += dt;
      const simDt = isVerdant && !verdantReadyRef.current ? 0 : dt;

      const p = playerRef.current;
      const arenaMap = mapRef.current;
      if (!p || !arenaMap) return;

      const sq = squadRef.current;
      const matchOver = Boolean(sq.arenaScoreboard?.matchOver);

      // Mod menu: aimbot head-lock — sticks to the nearest enemy head ONLY
      // while the player is firing (not a permanent camera lock), 300m max.
      const modAimbotFiring =
        modAimbotRef.current && (heldRef.current.fire || edgesRef.current.firePressed);
      if (modAimbotFiring && p.alive && !pausedRef.current && !matchOver) {
        const eye = getEyePosition(p);
        let best: ReturnType<typeof collectModEnemies>[number] | null = null;
        let bestDist = 300;
        for (const e of collectModEnemies()) {
          const d = Math.hypot(e.x - p.x, e.z - p.z);
          if (d < bestDist) {
            bestDist = d;
            best = e;
          }
        }
        modAimbotLockRef.current = Boolean(best);
        if (best) {
          const dx = best.x - eye.x;
          const dz = best.z - eye.z;
          const horiz = Math.max(0.001, Math.hypot(dx, dz));
          const targetYaw = Math.atan2(dx, dz);
          camYawRef.current += shortestAngleDelta(camYawRef.current, targetYaw);
          camPitchRef.current = Math.max(-0.55, Math.min(0.65, Math.atan2(-(best.headY - eye.y), horiz)));
        }
      } else {
        modAimbotLockRef.current = false;
      }

      if (!pausedRef.current && !matchOver) {
        // Compute movement input from keyboard + mobile virtual joystick
        let moveF = (heldRef.current.up ? 1 : 0) - (heldRef.current.down ? 1 : 0);
        let moveR = (heldRef.current.right ? 1 : 0) - (heldRef.current.left ? 1 : 0);
        const joyMag = Math.hypot(joyVecRef.current.x, joyVecRef.current.y);
        const usingJoy = joyMag > 0.14;
        if (usingJoy) {
          moveF = -joyVecRef.current.y;
          moveR = joyVecRef.current.x;
        }

        const input: ClashInput = {
          moveForward: moveF,
          moveRight: moveR,
          camYaw: camYawRef.current,
          camPitch: camPitchRef.current,
          jumpHeld: heldRef.current.jump,
          jumpJustPressed: edgesRef.current.jumpPressed,
          jumpJustReleased: edgesRef.current.jumpReleased,
          dashJustPressed: edgesRef.current.dashPressed,
          crouchHeld: heldRef.current.crouch,
          adsHeld: heldRef.current.ads,
          fireHeld: heldRef.current.fire,
          fromAnalog: usingJoy,
          analogMag: usingJoy ? Math.min(1, joyMag) : undefined,
          sprintTogglePressed: edgesRef.current.sprintToggle,
          proneHeld: heldRef.current.prone,
        };
        edgesRef.current.jumpPressed = false;
        edgesRef.current.jumpReleased = false;
        edgesRef.current.dashPressed = false;
        edgesRef.current.sprintToggle = false;

        const stepRes = stepClashPlayer(p, input, arenaMap, simDt, iceWallsRef.current);
        if (stepRes.jumped) zanqaAudio.jump(false);
        if (stepRes.dashed) zanqaAudio.dash();

        // Auto-respawn after 3 seconds ONLY when not waiting for a squad elimination round reset
        if (!p.alive && !waitingRoundResetRef.current && !sq.arenaScoreboard?.roundOver && p.respawnTimer <= 0) {
          respawnLocalPlayer();
        }

        // Handle Push (F key / HUD button) — shove nearby opponent down!
        if (edgesRef.current.pushPressed) {
          edgesRef.current.pushPressed = false;
          if (p.alive && canPush(p)) {
            const candidates = [...remoteInterpRef.current.values()].map((r) => ({
              id: r.id,
              x: r.x,
              y: r.y,
              z: r.z,
              knockedDown: r.knockedDown,
            }));
            const match = findPushTarget(p, candidates);
            const pushDir = triggerPushAction(p);
            zanqaAudio.push(Boolean(match));
            sq.sendPush({
              targetId: match?.id ?? null,
              originX: p.x,
              originY: p.y,
              originZ: p.z,
              dirX: match?.dirX ?? pushDir.dirX,
              dirZ: match?.dirZ ?? pushDir.dirZ,
            });
          }
        }

        // Ice wall (G key / HUD button) — FREE FIRE GLOO WALL: unlimited
        // placements, but only 3 stay active; placing a 4th removes the oldest.
        if (edgesRef.current.icePressed) {
          edgesRef.current.icePressed = false;
          if (p.alive && p.knockdownTimer <= 0) {
            const myId = sq.memberId ?? 'local';
            // Place in front of where the camera looks, based on the terrain
            // surface there. (Previously Y was clamped to <=3, which buried
            // the wall underground on Verdant where elevations are 20-80m.)
            const yaw = camYawRef.current;
            const fx = Math.sin(yaw);
            const fz = Math.cos(yaw);
            const wx = p.x + fx * 1.7;
            const wz = p.z + fz * 1.7;
            const clampedX = Math.max(-arenaMap.halfW + ICE_WALL_WIDTH / 2, Math.min(arenaMap.halfW - ICE_WALL_WIDTH / 2, wx));
            const clampedZ = Math.max(-arenaMap.halfD + ICE_WALL_WIDTH / 2, Math.min(arenaMap.halfD - ICE_WALL_WIDTH / 2, wz));
            const wy = arenaMap.groundY ? arenaMap.groundY(clampedX, clampedZ) : p.y;
            const iceId = `ice-${myId}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
            iceWallsRef.current.push({ id: iceId, ownerId: myId, x: clampedX, y: wy, z: clampedZ, yaw });
            const mine = iceWallsRef.current.filter((w) => w.ownerId === myId);
            while (mine.length > ICE_WALL_MAX_PER_PLAYER) {
              const oldest = mine.shift()!;
              iceWallsRef.current = iceWallsRef.current.filter((w) => w.id !== oldest.id);
              const om = iceMeshesRef.current.get(oldest.id);
              if (om) { sceneRef.current?.remove(om); iceMeshesRef.current.delete(oldest.id); }
            }
            sq.sendArenaIce({ iceId, ownerId: myId, x: clampedX, y: wy, z: clampedZ, yaw });
            placeIceWallRef.current?.(iceId, myId, clampedX, wy, clampedZ, yaw);
            zanqaAudio.push(false);
          }
        }

        // Magazine reload: finish when the timer elapses; manual reload edge (R key / tap ammo)
        if (reloadUntilRef.current > 0 && performance.now() >= reloadUntilRef.current) {
          ammoRef.current[reloadForRef.current] = getWeaponById(reloadForRef.current).magSize;
          reloadUntilRef.current = 0;
          zanqaAudio.reloadDone();
        }
        if (edgesRef.current.reloadPressed) {
          edgesRef.current.reloadPressed = false;
          if (p.alive && p.knockdownTimer <= 0) startReload(p.weapon);
        }

        // Rapid fire (hold left-click / Fire button, or quick single tap)
        // Aim-assist climb (chest -> head) decays when not firing
        if (!heldRef.current.fire && !edgesRef.current.firePressed) {
          assistRiseRef.current = Math.max(0, assistRiseRef.current - dt * 2.2);
          assistLockIdRef.current = null;
        }

        const wantsFire = heldRef.current.fire || edgesRef.current.firePressed;
        if (p.alive && wantsFire && p.fireCooldown <= 0 && p.knockdownTimer <= 0) {
          edgesRef.current.firePressed = false;
          const wDef = getWeaponById(p.weapon);
          if (reloadUntilRef.current > 0) {
            // Reloading: swallow the trigger, firing resumes when the mag is in.
          } else if (ammoRef.current[p.weapon] <= 0) {
            zanqaAudio.emptyClick();
            startReload(p.weapon);
          } else {
          ammoRef.current[p.weapon] -= 1;
          p.fireCooldown = wDef.fireIntervalSec;
          p.shootAnimTimer = 0.14;
          p.shotsFired += 1;
          localMuzzleTimer = 0.06;

          // Gentle upward recoil kick
          camPitchRef.current = Math.max(-0.55, camPitchRef.current - wDef.recoilKick * (p.ads ? 0.45 : 1));

          const targets: ClashTargetPlayer[] = [];
          for (const [rid, rState] of remoteInterpRef.current.entries()) {
            const pkt = sq.remoteStatesRef.current.get(rid);
            targets.push({
              id: rid,
              x: rState.x,
              y: rState.y,
              z: rState.z,
              alive: pkt?.alive !== false,
              crouching: pkt?.crouching,
              prone: pkt?.prone,
              team: pkt?.team,
            });
          }
          if (botMode) {
            for (const bot of botsRef.current.values()) {
              if (!bot.state.alive) continue;
              targets.push({
                id: bot.id,
                x: bot.state.x,
                y: bot.state.y,
                z: bot.state.z,
                alive: true,
                crouching: bot.state.crouching,
                prone: bot.state.prone,
                team: 'ffa',
              });
            }
          }

          // Free-Fire-style aim assist: bend the shot toward the chest of the
          // enemy nearest the crosshair (gentle, within a small cone).
          let shotYaw = camYawRef.current;
          let shotPitch = camPitchRef.current;
          const assistParams = getAimAssistParams(aimLevelRef.current, p.ads);
          let assistAdj: ReturnType<typeof computeAimAssist> | null = null;
          // While the mod aimbot is locked on a head (firing), don't let the
          // built-in chest assist bend the shot away from it.
          if (assistParams && !modAimbotLockRef.current) {
            const enemies = targets.filter(
              (t) => t.id !== (sq.memberId ?? '') && (p.team === 'ffa' || t.team === 'ffa' || t.team !== p.team)
            );
            const eyePos = getEyePosition(p);
            const probe = computeAimAssist(
              eyePos,
              shotYaw,
              shotPitch,
              enemies,
              assistParams.coneRad,
              assistParams.blend,
              wDef.range,
              assistRiseRef.current
            );
            if (probe.targetId && probe.targetId !== assistLockIdRef.current) {
              // New lock: start at the chest and climb only while firing on them
              assistLockIdRef.current = probe.targetId;
              assistRiseRef.current = 0;
              assistAdj = computeAimAssist(
                eyePos,
                shotYaw,
                shotPitch,
                enemies,
                assistParams.coneRad,
                assistParams.blend,
                wDef.range,
                0
              );
            } else {
              assistLockIdRef.current = probe.targetId;
              assistAdj = probe;
            }
            shotYaw = assistAdj.yaw;
            shotPitch = assistAdj.pitch;
          }
          const shot = resolveClashShot(p, arenaMap, targets, shotYaw, shotPitch, 0, iceWallsRef.current);

          // Free Fire drag-up: holding fire on the locked enemy climbs the
          // aim chest -> head, and the camera follows the climb up.
          if (assistAdj?.targetId) {
            if (heldRef.current.fire) {
              assistRiseRef.current = Math.min(1, assistRiseRef.current + wDef.fireIntervalSec / 0.45);
              camPitchRef.current += (assistAdj.pitch - camPitchRef.current) * 0.3;
            }
          }

          // Bot Arena: resolve damage locally (no host validation in solo bot mode)
          if (botMode && shot.hitPlayerId && shot.hitPlayerId.startsWith('bot:')) {
            const botHit = botsRef.current.get(shot.hitPlayerId);
            if (botHit) damageBot(botHit, shot);
          }

          // Spawn visual tracer from gun muzzle world position to exact impact point
          const muzzleWorld = new THREE.Vector3(shot.originX, shot.originY, shot.originZ);
          if (localWeapon) {
            localWeapon.group.updateWorldMatrix(true, false);
            muzzleWorld.copy(localWeapon.muzzleLocal).applyMatrix4(localWeapon.group.matrixWorld);
          }
          spawnTracer(
            muzzleWorld.x,
            muzzleWorld.y,
            muzzleWorld.z,
            shot.hitX,
            shot.hitY,
            shot.hitZ,
            wDef.tracerColor
          );
          spawnSparks(
            shot.hitX,
            shot.hitY,
            shot.hitZ,
            shot.hitPlayerId ? 0xf43f5e : 0xfde68a,
            shot.hitPlayerId ? 8 : 5
          );
          zanqaAudio.gunshot(p.weapon);

          // Broadcast shot & let server validate HP/kills/match-over
          sq.sendArenaShoot({
            weapon: p.weapon,
            originX: shot.originX,
            originY: shot.originY,
            originZ: shot.originZ,
            hitX: shot.hitX,
            hitY: shot.hitY,
            hitZ: shot.hitZ,
            hitPlayerId: shot.hitPlayerId,
            headshot: shot.headshot,
          });
          }
        }
      }

      // Update muzzle flash visibility
      if (localMuzzleTimer > 0) localMuzzleTimer = Math.max(0, localMuzzleTimer - dt);
      if (localWeapon) localWeapon.muzzleFlash.visible = localMuzzleTimer > 0;

      // Update local 3D runner rig
      localRig.group.visible = p.alive;
      localRig.group.position.set(p.x, p.y, p.z);
      animateRunnerRig(
        localRig,
        {
          vx: p.vx,
          vy: p.vy,
          vz: p.vz,
          onGround: p.onGround,
          facing: Math.sin(p.yaw) >= 0 ? 1 : -1,
          yaw: p.yaw,
          animState: p.animState,
          prone: p.prone,
          shootTimer: p.shootAnimTimer,
          ads: p.ads,
          pushTimer: p.pushTimer,
          knockdownTimer: p.knockdownTimer,
          getupTimer: p.getupTimer,
          runCycle: p.runCycle,
          wallSlideSide: 0,
          vaultTimer: 0,
          dashTimer: p.dashTimer,
          rollTimer: 0,
          scaleX: p.scaleX,
          scaleY: p.scaleY,
          speakingLevel: micLevelRef.current,
          time: elapsed,
        },
        dt
      );

      // Update remote players from low-latency WS relay
      const liveRemoteIds = new Set<string>();
      const nowMs = Date.now();
      for (const [id, pkt] of sq.remoteStatesRef.current.entries()) {
        liveRemoteIds.add(id);
        let interp = remoteInterpRef.current.get(id);
        if (!interp) {
          interp = createRemoteInterpolator(id);
          remoteInterpRef.current.set(id, interp);
        }
        // Only apply when a genuinely new packet arrived (never re-stamp stale packets with nowMs!)
        if (lastAppliedPktRef.current.get(id) !== pkt) {
          lastAppliedPktRef.current.set(id, pkt);
          applyRemotePacket(interp, pkt, nowMs);
        }
        stepRemoteInterpolator(interp, dt, nowMs);

        let entry = remoteRigs.get(id);
        if (!entry) {
          const chId = pkt.character || 'mehdi';
          const rig = makeRig(chId, false);
          const teamHex = pkt.team === 'A' ? '#38bdf8' : pkt.team === 'B' ? '#f43f5e' : '#f59e0b';
          const nameLabel = pkt.name || 'Player';
          const label = buildRunnerNameLabel(nameLabel, teamHex);
          label.sprite.visible = false; // DOM nameplate (name + HP) replaces the 3D sprite
          const wId: WeaponId = pkt.weapon || 'ak47';
          const wm = buildWeaponMesh(wId);
          rig.weaponPivot.add(wm.group);
          rig.hasWeapon = true;
          scene.add(rig.group);
          entry = { rig, label, labelName: nameLabel, weaponMesh: wm, weaponId: wId, muzzleTimer: 0 };
          remoteRigs.set(id, entry);
        }

        // Swap remote player's held 3D gun if they switched weapons
        const wantedWeapon: WeaponId = pkt.weapon || 'ak47';
        if (entry.weaponId !== wantedWeapon) {
          if (entry.weaponMesh) {
            entry.rig.weaponPivot.remove(entry.weaponMesh.group);
            entry.weaponMesh.dispose();
          }
          const nextWm = buildWeaponMesh(wantedWeapon);
          entry.rig.weaponPivot.add(nextWm.group);
          entry.weaponMesh = nextWm;
          entry.weaponId = wantedWeapon;
        }

        const isAliveNow = pkt.alive !== false;
        if (!isAliveNow && !remoteDeathAtRef.current.has(id)) remoteDeathAtRef.current.set(id, elapsed);
        if (isAliveNow) remoteDeathAtRef.current.delete(id);
        const deathAt = remoteDeathAtRef.current.get(id);
        const showCorpse = !isAliveNow && deathAt !== undefined && elapsed - deathAt < 1.1;
        entry.rig.group.visible = isAliveNow || showCorpse;
        const shootLeft = Math.max(0, ((remoteShootUntilRef.current.get(id) ?? 0) - performance.now()) / 1000);
        if (shootLeft > 0) remoteLastShotRef.current.set(id, elapsed);
        entry.rig.group.position.set(interp.x, interp.y, interp.z);
        animateRunnerRig(
          entry.rig,
          {
            vx: interp.vx,
            vy: interp.vy,
            vz: interp.vz,
            onGround: interp.onGround,
            facing: Math.sin(interp.yaw) >= 0 ? 1 : -1,
            yaw: interp.yaw,
            animState: showCorpse ? 'knockdown' : shootLeft > 0 ? 'shoot' : interp.prone ? 'prone' : pkt.crouching ? 'crouch' : interp.animState,
            prone: interp.prone,
            shootTimer: shootLeft,
            ads: interp.ads,
            pushTimer: interp.pushAnimTimer,
            knockdownTimer: interp.knockdownTimer,
            getupTimer: interp.getupTimer,
            runCycle: interp.runCycle,
            wallSlideSide: 0,
            vaultTimer: 0,
            dashTimer: interp.animState === 'dash' ? 0.17 : 0,
            rollTimer: 0,
            scaleX: 1,
            scaleY: 1,
            speakingLevel: 0,
            time: elapsed,
          },
          dt
        );
      }

      // Clean up disconnected remote rigs
      for (const [id, entry] of remoteRigs.entries()) {
        if (!liveRemoteIds.has(id)) {
          scene.remove(entry.rig.group);
          entry.weaponMesh?.dispose();
          entry.label.dispose();
          entry.rig.dispose();
          remoteRigs.delete(id);
          remoteInterpRef.current.delete(id);
          lastAppliedPktRef.current.delete(id);
        }
      }

      // Highlight push target lock ring when opponent is in close shove range
      const pushCandidates = [...remoteInterpRef.current.values()].map((r) => ({
        id: r.id,
        x: r.x,
        y: r.y,
        z: r.z,
        knockedDown: r.knockedDown,
      }));
      const pushMatch = findPushTarget(p, pushCandidates);
      for (const [id, entry] of remoteRigs.entries()) {
        setRunnerTargetLock(entry.rig, Boolean(pushMatch && pushMatch.id === id), elapsed);
      }

      // Send local position + combat state at ~50Hz AND flush INSTANTLY on crouch,
      // jump/land, weapon switch, death/respawn, or sudden stop behind cover!
      const isMovingNow = Math.hypot(p.vx, p.vz) > 0.25;
      const prevSync = prevSyncStateRef.current;
      const criticalStateChanged =
        prevSync.crouching !== p.crouching ||
        prevSync.ads !== p.ads ||
        prevSync.alive !== p.alive ||
        prevSync.onGround !== p.onGround ||
        prevSync.weapon !== p.weapon ||
        (prevSync.moving && !isMovingNow);
      if (sq.roomCode && (criticalStateChanged || now - lastMoveSendRef.current >= 20)) {
        lastMoveSendRef.current = now;
        prevSyncStateRef.current = {
          crouching: p.crouching,
          alive: p.alive,
          onGround: p.onGround,
          moving: isMovingNow,
          weapon: p.weapon,
          ads: p.ads,
        };
        sq.sendMove3D({
          x: p.x,
          y: p.y,
          z: p.z,
          vx: p.vx,
          vy: p.vy,
          vz: p.vz,
          yaw: p.yaw,
          onGround: p.onGround,
          animState: p.animState,
          knockedDown: p.knockdownTimer > 0,
          knockdownTimer: p.knockdownTimer,
          knockdownDirX: p.knockdownDirX,
          knockdownDirZ: p.knockdownDirZ,
          pushSeq: p.pushSeq,
          character: selectedCharacter,
          team: p.team,
          weapon: p.weapon,
          hp: p.hp,
          alive: p.alive,
          kills: p.kills,
          deaths: p.deaths,
          crouching: p.crouching,
          prone: p.prone,
          ads: p.ads,
        });
      }

      // Step tracers & sparks
      for (let i = tracers.length - 1; i >= 0; i--) {
        const tr = tracers[i];
        tr.life -= dt;
        if (tr.life <= 0) {
          scene.remove(tr.line);
          tr.line.geometry.dispose();
          tr.mat.dispose();
          tracers.splice(i, 1);
        } else {
          tr.mat.opacity = tr.life / tr.maxLife;
        }
      }
      for (const sp of sparks) {
        if (!sp.active) continue;
        sp.life -= dt;
        if (sp.life <= 0) {
          sp.active = false;
          sp.mesh.visible = false;
          continue;
        }
        sp.vy -= 18 * dt;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = sp.life / sp.maxLife;
      }

      // Bot Arena: step AI opponents, resolve their shots, animate their rigs.
      if (botMode && simDt > 0) {
        for (const bot of botsRef.current.values()) {
          const st = bot.state;
          if (!st.alive) {
            bot.respawnT -= simDt;
            if (bot.respawnT <= 0) respawnBot(bot, Math.floor(elapsed) + st.deaths * 7 + 1);
            updateBotRig(bot, elapsed, simDt);
            continue;
          }
          const input = stepBotAI(bot.ai, st, {
            px: p.x,
            py: p.y,
            pz: p.z,
            pAlive: p.alive,
            pCrouching: p.crouching,
            pProne: p.prone,
            groundY: (x, z) => arenaMap.groundY?.(x, z) ?? 0,
            waterY: (x, z) => arenaMap.waterY?.(x, z) ?? 0,
            hasLOS: (a, b, c, d, e, f) => botHasLOS(a, b, c, d, e, f),
            halfW: arenaMap.halfW,
            halfD: arenaMap.halfD,
            dt: simDt,
          });
          stepClashPlayer(st, input, arenaMap, simDt, []);
          if (input.wantFire && st.fireCooldown <= 0 && p.alive) {
            const wDef = getWeaponById(st.weapon);
            st.fireCooldown = wDef.fireIntervalSec;
            st.shootAnimTimer = 0.14;
            st.shotsFired += 1;
            bot.muzzleTimer = 0.06;
            bot.lastShotElapsed = elapsed;
            const shot = resolveClashShot(
              st,
              arenaMap,
              [
                {
                  id: '__local__',
                  x: p.x,
                  y: p.y,
                  z: p.z,
                  alive: p.alive,
                  crouching: p.crouching,
                  prone: p.prone,
                  team: p.team,
                },
              ],
              input.camYaw,
              input.camPitch,
              0,
              [],
            );
            bot.rig.group.updateMatrixWorld(true);
            const mw = new THREE.Vector3()
              .copy(bot.weaponMesh!.muzzleLocal)
              .applyMatrix4(bot.weaponMesh!.group.matrixWorld);
            spawnTracer(mw.x, mw.y, mw.z, shot.hitX, shot.hitY, shot.hitZ, wDef.tracerColor);
            spawnSparks(shot.hitX, shot.hitY, shot.hitZ, shot.hitPlayerId ? 0xf43f5e : 0xfde68a, shot.hitPlayerId ? 8 : 5);
            if (Math.hypot(shot.originX - p.x, shot.originZ - p.z) < 60) zanqaAudio.gunshot(st.weapon);
            bot.ai.burstLeft -= 1;
            if (bot.ai.burstLeft <= 0) {
              bot.ai.burstLeft = 0;
              bot.ai.burstGapT = 0.9 + Math.random() * 1.3;
            }
            if (shot.hitPlayerId) {
              p.hp = Math.max(0, p.hp - shot.damage);
              p.damageFlashTimer = 0.26;
              zanqaAudio.hurt();
              if (p.hp <= 0 && p.alive) {
                p.alive = false;
                p.deaths += 1;
                heldRef.current.fire = false;
                heldRef.current.ads = false;
                spectateTargetIdRef.current = bot.id;
                killedByRef.current = { name: bot.name, weapon: wDef.shortName };
                waitingRoundResetRef.current = false;
                p.respawnTimer = CLASH_RESPAWN_DELAY_SEC;
                zanqaAudio.knockdown();
                zanqaAudio.killSound();
                setKillFeed((prev) =>
                  [
                    {
                      id: `bot-killp-${bot.id}-${elapsed}`,
                      attacker: bot.name,
                      target: 'You',
                      weapon: wDef.shortName,
                      headshot: shot.headshot,
                    },
                    ...prev,
                  ].slice(0, 3),
                );
              }
            }
          }
          if (bot.muzzleTimer > 0) bot.muzzleTimer -= simDt;
          updateBotRig(bot, elapsed, simDt);
        }
      }

      // Hitmarker decay
      if (hitMarkerRef.current) {
        hitMarkerRef.current.timer -= dt;
        if (hitMarkerRef.current.timer <= 0) hitMarkerRef.current = null;
      }

      if (isVerdant) {
        sun.target.position.set(p.x, p.y, p.z);
        sun.position.set(p.x + sunDir.x * 55, p.y + sunDir.y * 55, p.z + sunDir.z * 55);
        sun.target.updateMatrixWorld();
      }

      // Smooth camera: player over-the-shoulder when alive, KILLER/TEAMMATE SPECTATE CAM when dead!
      const targetFov = p.alive && p.ads ? 42 : 62;
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 14, dt);
        camera.updateProjectionMatrix();
      }
      let activeSpectateName: string | null = null;
      let activeSpectateHp = CLASH_PLAYER_MAX_HP;
      let activeSpectateTeam: TeamId | null = null;
      let teammatesAliveCount = 0;
      let aliveSpectateCount = 0;
      let desiredCam: { x: number; y: number; z: number; lx: number; ly: number; lz: number } | null = null;
      if (!p.alive) {
        const candidates = [...remoteInterpRef.current.entries()].map(([id, interp]) => {
          const pkt = sq.remoteStatesRef.current.get(id);
          return {
            id,
            team: (pkt?.team ?? 'ffa') as TeamId,
            alive: pkt?.alive !== false,
            x: interp.x,
            y: interp.y,
            z: interp.z,
            name: pkt?.name || 'Player',
            hp: pkt?.hp ?? CLASH_PLAYER_MAX_HP,
          };
        });
        if (botMode) {
          for (const bot of botsRef.current.values()) {
            candidates.push({
              id: bot.id,
              team: 'ffa' as TeamId,
              alive: bot.state.alive,
              x: bot.state.x,
              y: bot.state.y,
              z: bot.state.z,
              name: bot.name,
              hp: bot.state.hp,
            });
          }
        }
        const aliveCandidates = candidates.filter((c) => c.alive);
        aliveSpectateCount = aliveCandidates.length;
        teammatesAliveCount =
          p.team !== 'ffa' ? aliveCandidates.filter((c) => c.team === p.team).length : 0;

        // If waiting in squad mode and all teammates died while round is NOT over, fall back to 3s timer safely
        if (
          waitingRoundResetRef.current &&
          isSquadEliminationFormat(effectiveFormat) &&
          teammatesAliveCount === 0 &&
          !sq.arenaScoreboard?.roundOver &&
          p.respawnTimer > CLASH_RESPAWN_DELAY_SEC
        ) {
          p.respawnTimer = 2.6;
        }

        const pickedId = pickSpectateTargetId(spectateTargetIdRef.current, candidates, p.team);
        spectateTargetIdRef.current = pickedId;
        const specTarget = pickedId ? candidates.find((c) => c.id === pickedId) : null;
        if (specTarget) {
          activeSpectateName = specTarget.name;
          activeSpectateHp = specTarget.hp;
          activeSpectateTeam = specTarget.team;
          const specCam = computeSpectateCamera(specTarget, camYawRef.current, camPitchRef.current, arenaMap);
          desiredCam = { x: specCam.camX, y: specCam.camY, z: specCam.camZ, lx: specCam.lookX, ly: specCam.lookY, lz: specCam.lookZ };
        }
      }
      if (!desiredCam) {
        const camRes = computeClashCamera(p, camYawRef.current, camPitchRef.current, arenaMap);
        desiredCam = { x: camRes.camX, y: camRes.camY, z: camRes.camZ, lx: camRes.lookX, ly: camRes.lookY, lz: camRes.lookZ };
      }
      // Smooth camera dollies so ADS zoom / cover pull-in never slam into the
      // character's head; snap only on teleports (respawn / spectate switches).
      let camPos = camSmoothRef.current;
      const cdx = desiredCam.x - (camPos?.x ?? desiredCam.x);
      const cdy = desiredCam.y - (camPos?.y ?? desiredCam.y);
      const cdz = desiredCam.z - (camPos?.z ?? desiredCam.z);
      if (!camPos || cdx * cdx + cdy * cdy + cdz * cdz > 64) {
        camPos = new THREE.Vector3(desiredCam.x, desiredCam.y, desiredCam.z);
        camSmoothRef.current = camPos;
      } else {
        camPos.x = THREE.MathUtils.damp(camPos.x, desiredCam.x, 22, dt);
        camPos.y = THREE.MathUtils.damp(camPos.y, desiredCam.y, 22, dt);
        camPos.z = THREE.MathUtils.damp(camPos.z, desiredCam.z, 22, dt);
      }
      camera.position.copy(camPos);
      camera.lookAt(desiredCam.lx, desiredCam.ly, desiredCam.lz);
      if (isVerdant) skyDome.mesh.position.copy(camera.position);

      // Mod menu: ESP lines (2D overlay) from bottom-centre to every live
      // enemy's head, through walls and clamped to the screen edge.
      const espCanvas = espCanvasRef.current;
      if (espCanvas) {
        const ectx = espCanvas.getContext('2d');
        if (ectx) {
          const cw = espCanvas.clientWidth || window.innerWidth;
          const ch = espCanvas.clientHeight || window.innerHeight;
          if (espCanvas.width !== cw || espCanvas.height !== ch) {
            espCanvas.width = cw;
            espCanvas.height = ch;
          }
          ectx.clearRect(0, 0, cw, ch);
          if (modEspRef.current && p.alive) {
            camera.updateMatrixWorld();
            ectx.lineWidth = 2;
            ectx.strokeStyle = 'rgba(255,45,85,0.95)';
            ectx.fillStyle = 'rgba(255,45,85,0.95)';
            for (const e of collectModEnemies()) {
              espV1.set(e.x, e.headY, e.z);
              espV2.copy(espV1).applyMatrix4(camera.matrixWorldInverse);
              let sx: number;
              let sy: number;
              if (espV2.z > -0.5) {
                const ang = Math.atan2(-espV2.y, -espV2.x);
                sx = cw / 2 + Math.cos(ang) * cw * 0.55;
                sy = ch / 2 - Math.sin(ang) * ch * 0.55;
              } else {
                espV1.project(camera);
                sx = (espV1.x * 0.5 + 0.5) * cw;
                sy = (-espV1.y * 0.5 + 0.5) * ch;
              }
              sx = Math.max(6, Math.min(cw - 6, sx));
              sy = Math.max(6, Math.min(ch - 6, sy));
              ectx.beginPath();
              ectx.moveTo(cw / 2, ch);
              ectx.lineTo(sx, sy);
              ectx.stroke();
              ectx.beginPath();
              ectx.arc(sx, sy, 3, 0, Math.PI * 2);
              ectx.fill();
            }
          }
        }
      }

      updateNameplates();
      drawMinimap(elapsed);
      renderer.render(scene, camera);

      // Throttled HUD sync (~15Hz) so React stays silky smooth
      if (now - lastHudSyncRef.current >= 66) {
        lastHudSyncRef.current = now;
        const sb = sq.arenaScoreboard;
        let winnerText: string | null = null;
        if (sb?.matchOver) {
          winnerText =
            sb.format === 'ffa'
              ? `${sb.winnerName || 'Winner'} Won!`
              : sb.winnerTeam === p.team
                ? 'Victory!'
                : 'Defeat';
        }
        const botAliveCount = botMode
          ? [...botsRef.current.values()].reduce((n, b) => n + (b.state.alive ? 1 : 0), 0)
          : 0;
        setHud({
          hp: p.hp,
          maxHp: p.maxHp,
          alive: p.alive,
          respawnTimer: p.respawnTimer,
          weapon: p.weapon,
          team: p.team,
          kills: p.kills,
          deaths: p.deaths,
          shotsFired: p.shotsFired,
          crouching: p.crouching,
          ads: p.ads,
          ammoInMag: ammoRef.current[p.weapon],
          magSize: getWeaponById(p.weapon).magSize,
          reloading: reloadUntilRef.current > 0,
          reloadPct:
            reloadUntilRef.current > 0
              ? Math.max(0, Math.min(1, 1 - (reloadUntilRef.current - performance.now()) / (getWeaponById(reloadForRef.current).reloadTimeSec * 1000)))
              : 0,
          sprinting: Math.hypot(p.vx, p.vz) > 8.6 && p.onGround && !p.crouching,
          sprintLatched: p.sprintLatched,
          prone: p.prone,
          pushCooldown: p.pushCooldown,
          inPushRange: Boolean(pushMatch),
          remoteCount: liveRemoteIds.size + botAliveCount,
          teamAScore: sb?.teamAScore ?? 0,
          teamBScore: sb?.teamBScore ?? 0,
          targetKills: sb?.targetKills ?? getShootFormatMeta(effectiveFormat).targetKills,
          matchOver: Boolean(sb?.matchOver),
          winnerText,
          hitMarker: hitMarkerRef.current?.kind ?? null,
          damageFlash: p.damageFlashTimer > 0,
          px: p.x,
          py: p.y,
          pz: p.z,
          camYaw: camYawRef.current,
          camPitch: camPitchRef.current,
          format: effectiveFormat,
          spectatingName: activeSpectateName,
          spectatingHp: activeSpectateHp,
          spectatingTeam: activeSpectateTeam,
          killedByName: killedByRef.current?.name ?? null,
          killedByWeapon: killedByRef.current?.weapon ?? null,
          waitingRoundReset: waitingRoundResetRef.current || Boolean(sb?.roundOver),
          teammatesAlive: teammatesAliveCount,
          aliveSpectateCount,
          roundNumber: sb?.roundNumber ?? 1,
          roundOver: Boolean(sb?.roundOver),
          roundWinnerName: sb?.roundWinnerName ?? null,
        });
      }
      framePacer.scheduleNext(animate);
    };

    framePacer.scheduleNext(animate);

    return () => {
      disposed = true;
      framePacer.cancel();
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored, false);
      localWeaponSwapRef.current = null;
      spawnTracerRef.current = null;
      spawnSparksRef.current = null;
      for (const entry of remoteRigs.values()) {
        entry.weaponMesh?.dispose();
        entry.label.dispose();
        entry.rig.dispose();
      }
      for (const bot of botsRef.current.values()) {
        bot.weaponMesh?.dispose();
        bot.label.dispose();
        bot.rig.dispose();
      }
      botsRef.current.clear();
      localWeapon?.dispose();
      localRig.dispose();
      arenaScene?.dispose();
      verdantSceneHandle?.dispose();
      skyDome.dispose();
      textures.dispose();
      envTarget.dispose();
      pmrem.dispose();
      sparkGeo.dispose();
      for (const sp of sparks) (sp.mesh.material as THREE.Material).dispose();
      for (const tr of tracers) {
        tr.line.geometry.dispose();
        tr.mat.dispose();
      }
      plateEls.forEach((rec) => rec.root.remove());
      plateEls.clear();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, [selectedCharacter, graphics.quality, graphics.fpsCap, initialWeapon, effectiveFormat, respawnLocalPlayer]);

  // Map a screen point to landscape-shell pixel coords (about the center),
  // used to anchor the floating joystick where the thumb lands.
  const mapPointToShell = (cx: number, cy: number) => {
    const vp = viewportRef.current;
    const shellW = vp?.clientWidth || window.innerHeight;
    const shellH = vp?.clientHeight || window.innerWidth;
    const off = mapScreenDeltaToLandscape(cx - window.innerWidth / 2, cy - window.innerHeight / 2);
    return {
      x: Math.max(44, Math.min(shellW - 44, shellW / 2 + off.dx)),
      y: Math.max(44, Math.min(shellH - 44, shellH / 2 + off.dy)),
    };
  };

  // Camera drag-to-look (mouse or touch anywhere outside controls)
  const handleLookDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Floating joystick: a touch on the left part of the screen plants the
    // movement stick at the thumb instead of starting a look drag.
    const shellPoint = mapPointToShell(e.clientX, e.clientY);
    const shellW = viewportRef.current?.clientWidth || window.innerHeight;
    if (
      hudLayoutRef.current.joyMode === 'floating' &&
      !editingHud &&
      e.pointerType !== 'mouse' &&
      shellPoint.x < shellW * 0.46
    ) {
      if (joyPointerIdRef.current !== null) return;
      joyPointerIdRef.current = e.pointerId;
      joyOriginRef.current = { x: e.clientX, y: e.clientY };
      const base = shellPoint;
      setJoyBase({ x: base.x, y: base.y, active: true });
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if capture unsupported
      }
      updateJoy(e.clientX, e.clientY);
      return;
    }
    if (e.pointerType === 'mouse' && e.button === 0 && !editingHud) {
      requestLock(e.currentTarget);
    }
    if (e.button === 2) {
      heldRef.current.ads = true;
      return;
    }
    if (e.button === 0 && e.pointerType === 'mouse') {
      heldRef.current.fire = true;
      edgesRef.current.firePressed = true;
    }
    if (lookPointerIdRef.current !== null) return;
    lookPointerIdRef.current = e.pointerId;
    lookLastRef.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
  };

  const handleLookMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current === e.pointerId) {
      updateJoy(e.clientX, e.clientY);
      return;
    }
    if (document.pointerLockElement) return;
    if (lookPointerIdRef.current !== e.pointerId) return;
    if (editingHud) return;
    const rawDx = e.clientX - lookLastRef.current.x;
    const rawDy = e.clientY - lookLastRef.current.y;
    lookLastRef.current = { x: e.clientX, y: e.clientY };
    const { dx, dy } = mapScreenDeltaToLandscape(rawDx, rawDy);
    const hl = hudLayoutRef.current;
    const sens = playerRef.current?.ads ? 0.0042 * hl.adsSens : 0.0062 * hl.lookSens;
    camYawRef.current -= dx * sens;
    camPitchRef.current = Math.max(-0.55, Math.min(0.65, camPitchRef.current + dy * sens));
  };

  const handleLookEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current === e.pointerId) {
      joyPointerIdRef.current = null;
      joyVecRef.current = { x: 0, y: 0 };
      setJoyKnob({ x: 0, y: 0, active: false });
      setJoyBase((b) => ({ ...b, active: false }));
      return;
    }
    if (e.button === 2) {
      heldRef.current.ads = false;
      return;
    }
    if (e.button === 0 && e.pointerType === 'mouse') {
      heldRef.current.fire = false;
    }
    if (lookPointerIdRef.current === e.pointerId) {
      lookPointerIdRef.current = null;
    }
  };

  // Analog Fire + Aim stick handlers (hold & drag in any direction to fire and steer aim)
  const handleFireDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (editingHud) {
      handleHudDragStart('fire', e);
      return;
    }
    e.stopPropagation();
    if (firePointerIdRef.current !== null && firePointerIdRef.current !== e.pointerId) return;
    firePointerIdRef.current = e.pointerId;
    fireOriginRef.current = { x: e.clientX, y: e.clientY };
    fireLastRef.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
    heldRef.current.fire = true;
    edgesRef.current.firePressed = true;
  };

  const handleFireMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (editingHud) {
      handleHudDragMove(e);
      return;
    }
    if (firePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    const rawDx = e.clientX - fireLastRef.current.x;
    const rawDy = e.clientY - fireLastRef.current.y;
    fireLastRef.current = { x: e.clientX, y: e.clientY };
    const { dx, dy } = mapScreenDeltaToLandscape(rawDx, rawDy);
    const hl = hudLayoutRef.current;
    const sens = playerRef.current?.ads ? 0.0044 * hl.adsSens : 0.0068 * hl.lookSens;
    camYawRef.current -= dx * sens;
    camPitchRef.current = Math.max(-0.55, Math.min(0.65, camPitchRef.current + dy * sens));

    if (fireKnobRef.current) {
      const mappedOff = mapScreenDeltaToLandscape(
        e.clientX - fireOriginRef.current.x,
        e.clientY - fireOriginRef.current.y
      );
      const dist = Math.hypot(mappedOff.dx, mappedOff.dy);
      const maxR = 16;
      const scale = dist > maxR && dist > 0 ? maxR / dist : 1;
      fireKnobRef.current.style.transform = `translate(${mappedOff.dx * scale}px, ${mappedOff.dy * scale}px)`;
    }
  };

  const handleFireEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (editingHud) {
      handleHudDragEnd(e);
      return;
    }
    if (firePointerIdRef.current !== null && firePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    firePointerIdRef.current = null;
    heldRef.current.fire = false;
    if (fireKnobRef.current) {
      fireKnobRef.current.style.transform = 'translate(0px, 0px)';
    }
  };

  // Custom HUD drag handlers (correctly remapped under 90° CSS landscape rotation)
  const handleHudDragStart = (id: ClashHudControlId, e: ReactPointerEvent<HTMLElement>) => {
    if (!editingHud) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
    setSelectedHudCtrl(id);
    hudDragRef.current = {
      id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originCfg: { ...hudLayoutRef.current.controls[id] },
    };
  };

  const handleHudDragMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = hudDragRef.current;
    if (!drag || !editingHud || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const mapped = mapScreenDeltaToLandscape(e.clientX - drag.startX, e.clientY - drag.startY);
    const cw = viewportRef.current?.clientWidth || window.innerWidth;
    const ch = viewportRef.current?.clientHeight || window.innerHeight;
    const nextCfg = applyHudDragDelta(drag.originCfg, mapped.dx, mapped.dy, cw, ch);
    setHudLayout((prev) => ({
      ...prev,
      preset: 'custom',
      controls: {
        ...prev.controls,
        [drag.id]: nextCfg,
      },
    }));
  };

  const handleHudDragEnd = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = hudDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    hudDragRef.current = null;
    saveClashHudLayout(hudLayoutRef.current);
  };

  const getControlStyle = (id: ClashHudControlId) => {
    const cfg = hudLayout.controls[id];
    return {
      left: `${cfg.xPct}%`,
      top: `${cfg.yPct}%`,
      transform: `translate(-50%, -50%) scale(${cfg.scale * (finePointer ? 0.78 : 1.12)})`,
      opacity: editingHud ? Math.max(0.55, cfg.opacity) : cfg.opacity,
      zIndex: editingHud ? (selectedHudCtrl === id ? 55 : 50) : 30,
    };
  };

  const getEditRingClass = (id: ClashHudControlId) => {
    if (!editingHud) return '';
    return selectedHudCtrl === id
      ? 'ring-2 ring-[var(--color-sunset-gold)] ring-offset-2 ring-offset-[#120b22]/80 cursor-move'
      : 'ring-1 ring-dashed ring-[var(--color-neon-cyan)]/75 cursor-move';
  };

  // Virtual thumbstick handlers
  const handleJoyDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (editingHud) {
      handleHudDragStart('joystick', e);
      return;
    }
    e.stopPropagation();
    joyPointerIdRef.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOriginRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
    updateJoy(e.clientX, e.clientY);
  };
  const updateJoy = (cx: number, cy: number) => {
    const { dx, dy } = mapScreenDeltaToLandscape(
      cx - joyOriginRef.current.x,
      cy - joyOriginRef.current.y
    );
    const len = Math.hypot(dx, dy);
    const clamped = Math.min(JOYSTICK_MAX_PX, len);
    const nx = len > 1 ? (dx / len) * clamped : 0;
    const ny = len > 1 ? (dy / len) * clamped : 0;
    joyVecRef.current = { x: nx / JOYSTICK_MAX_PX, y: ny / JOYSTICK_MAX_PX };
    setJoyKnob({ x: nx, y: ny, active: true });
  };
  const handleJoyMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (editingHud) {
      handleHudDragMove(e);
      return;
    }
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoy(e.clientX, e.clientY);
  };
  const handleJoyEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (editingHud) {
      handleHudDragEnd(e);
      return;
    }
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerIdRef.current = null;
    joyVecRef.current = { x: 0, y: 0 };
    setJoyKnob({ x: 0, y: 0, active: false });
  };

  const openHudEditor = useCallback(() => {
    setPaused(false);
    setEditingHud(true);
    heldRef.current.fire = false;
    heldRef.current.jump = false;
    joyVecRef.current = { x: 0, y: 0 };
    joyPointerIdRef.current = null;
    setJoyKnob({ x: 0, y: 0, active: false });
    setJoyBase((b) => ({ ...b, active: false }));
  }, []);

  const sbPlayers = squad.arenaScoreboard?.players ?? [];
  const rosterPlayers =
    effectiveFormat === 'ffa'
      ? [...sbPlayers].sort((a, b) => b.kills - a.kills).slice(0, 5)
      : sbPlayers.filter((p) => p.memberId === squad.memberId || p.team === hud.team);
  const activeWeaponDef = getWeaponById(hud.weapon);
  const maxPlayers = getMaxPlayersForFormat(effectiveFormat);
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const pushReady = hud.pushCooldown <= 0.02;
  const joyFloating = hudLayout.joyMode === 'floating' && !editingHud;

  return (
    <LandscapeGuard>
      <div
        ref={viewportRef}
        className="fixed inset-0 z-50 bg-[#120b22] overflow-hidden select-none"
        data-testid="clash-viewport"
        data-weapon={hud.weapon}
        data-hp={String(Math.round(hud.hp))}
        data-ammo={String(hud.ammoInMag)}
        data-format={effectiveFormat}
        data-player-x={hud.px.toFixed(2)}
        data-player-y={hud.py.toFixed(2)}
        data-player-z={hud.pz.toFixed(2)}
        data-cam-yaw={hud.camYaw.toFixed(3)}
        data-cam-pitch={hud.camPitch.toFixed(3)}
        data-shots-fired={String(hud.shotsFired)}
        data-crouching={hud.crouching ? 'true' : 'false'}
        data-ads={hud.ads ? 'true' : 'false'}
        data-ws-connected={squad.wsConnected ? 'true' : 'false'}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* 3D WebGL Canvas */}
        <div
          ref={mountRef}
          data-testid="clash-canvas"
          className="w-full h-full block touch-none cursor-crosshair"
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookEnd}
          onPointerCancel={handleLookEnd}
          onLostPointerCapture={handleLookEnd}
        />
        <canvas
          ref={espCanvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
          style={{ zIndex: 25 }}
        />

        {/* DOM nameplates above remote players (name + HP), projected each frame */}
        <div
          ref={platesWrapRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden z-[15]"
          style={{ display: editingHud ? 'none' : 'block' }}
        />

        {/* Subtle damage vignette flash */}
        {hud.damageFlash && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-20"
            style={{
              boxShadow: 'inset 0 0 90px rgba(244,63,94,0.68)',
            }}
          />
        )}

        {/* Low-HP warning vignette (persistent while health is critical) */}
        {hud.alive && !paused && !editingHud && hpPct <= 35 && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-20 animate-pulse"
            style={{ boxShadow: `inset 0 0 120px rgba(220,38,38,${(0.35 + ((35 - hpPct) / 35) * 0.45).toFixed(2)})` }}
          />
        )}

        {/* Alignment Grid Overlay when customizing controls */}
        {editingHud && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-40"
            style={{
              backgroundColor: 'rgba(10, 6, 22, 0.42)',
              backgroundImage:
                'linear-gradient(to right, rgba(56,189,248,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.14) 1px, transparent 1px)',
              backgroundSize: '48px 48px',
            }}
          />
        )}

      {finePointer && !paused && (
        <div className="pointer-events-none fixed bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/15 bg-black/55 px-3.5 py-1.5 text-[10px] font-bold tracking-wider text-white/85 backdrop-blur-sm whitespace-nowrap">
          {pointerLocked
            ? 'MOUSE AIM LOCKED · ESC TO RELEASE'
            : `PC · CLICK VIEW OR PRESS ${formatKeyCode(keybinds.mouseLock)}: MOUSE AIM · WASD MOVE · CLICK FIRE · RIGHT-CLICK AIM · ${formatKeyCode(keybinds.jump)} JUMP · ${formatKeyCode(keybinds.dash)} DASH · ${formatKeyCode(keybinds.ice)} ICE WALL · ${formatKeyCode(keybinds.run)} RUN · ${formatKeyCode(keybinds.reload)} RELOAD · ${formatKeyCode(keybinds.pause)} MENU`}
        </div>
      )}

        {/* Center Crosshair + Hit Marker X + Floating Damage */}
        {hud.alive && !paused && !editingHud && !hud.matchOver && (
          <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
            <div className="relative flex items-center justify-center">
              {/* Crisp 4-tick Free Fire reticle */}
              <span
                className={`absolute w-1 h-1 rounded-full ${
                  hud.ads ? 'bg-[#fbbf24]' : 'bg-white'
                }`}
              />
              <span
                className={`absolute -top-3.5 h-2 w-[2px] ${
                  hud.ads ? 'bg-[#fbbf24]' : 'bg-white/90'
                }`}
              />
              <span
                className={`absolute -bottom-3.5 h-2 w-[2px] ${
                  hud.ads ? 'bg-[#fbbf24]' : 'bg-white/90'
                }`}
              />
              <span
                className={`absolute -left-3.5 w-2 h-[2px] ${
                  hud.ads ? 'bg-[#fbbf24]' : 'bg-white/90'
                }`}
              />
              <span
                className={`absolute -right-3.5 w-2 h-[2px] ${
                  hud.ads ? 'bg-[#fbbf24]' : 'bg-white/90'
                }`}
              />

              {/* Hit marker X on confirmed hit */}
              {hud.hitMarker && (
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 28 28"
                  className="absolute"
                  aria-hidden="true"
                >
                  <path
                    d="M5 5l6 6M23 5l-6 6M5 23l6-6M23 23l-6-6"
                    stroke={hud.hitMarker === 'head' ? '#f43f5e' : '#fef08a'}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                </svg>
              )}

              {/* Floating Damage Popup */}
              {damagePopup && (
                <span
                  className={`absolute -top-11 font-display text-2xl font-black tracking-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] ${
                    damagePopup.headshot ? 'text-[#fb7185]' : 'text-[#fde047]'
                  }`}
                >
                  {damagePopup.headshot ? `HS -${damagePopup.amount}` : `-${damagePopup.amount}`}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Minimap (rotating, FF-style) */}
        {!editingHud && (
          <div className="pointer-events-none fixed left-2.5 top-2.5 z-30 overflow-hidden rounded-xl border border-white/35 shadow-lg" aria-hidden="true">
            <canvas ref={minimapRef} width={264} height={264} className={`block ${finePointer ? 'h-[104px] w-[104px]' : 'h-[124px] w-[124px] sm:h-[132px] sm:w-[132px]'}`} />
          </div>
        )}

        {/* Top Bar: Scoreboard (center) + Utility Controls (right) + Kill Feed (left) */}
        {!editingHud && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-2.5 sm:p-3.5" style={{ paddingLeft: finePointer ? 124 : 142 }}>
          {/* Left: Mode badge + Room code waiting pill */}
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="hud-surface rounded-lg px-2.5 py-1 flex items-center gap-2 border border-white/15">
              <span className="font-display text-sm font-extrabold uppercase tracking-wider text-[var(--color-sunset-gold)]">
                {effectiveFormat.toUpperCase()}
              </span>
              <span className="text-[11px] font-mono-tabular text-[var(--color-sand-cream)]">
                {hud.kills}K / {hud.deaths}D
              </span>
              {squad.roomCode && (
                <span className="text-[10px] font-mono-tabular text-[var(--color-neon-cyan)]">
                  · {squad.roomCode}
                </span>
              )}
            </div>

            {(hud.remoteCount === 0 || botMode) && (
              <div className="hud-surface rounded-lg px-2.5 py-1 border border-[var(--color-neon-cyan)]/30 text-[10px] font-mono-tabular text-[var(--color-neon-cyan)] inline-flex items-center gap-1.5">
                <Users className="w-3 h-3" />
                {botMode
                  ? 'Verdant Ridge · Bot Arena'
                  : squad.roomCode
                    ? `Waiting (${hud.remoteCount + 1}/${maxPlayers}) · ${squad.roomCode}`
                    : 'Practice Arena · Shoot cover!'}
              </div>
            )}
          </div>

          {/* Center: Team / FFA Scoreboard */}
          <div className="hud-surface rounded-xl px-3.5 py-1.5 border border-white/15 flex items-center gap-3 shadow-lg">
            {effectiveFormat === 'ffa' ? (
              <div className="flex items-center gap-2 font-mono-tabular text-xs font-bold">
                <span className="text-[var(--color-sunset-gold)]">FFA</span>
                <span className="text-white">{hud.kills}</span>
                <span className="text-[var(--color-sand-dim)]">/ {hud.targetKills}</span>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#38bdf8]" />
                  <span className="font-display text-xl font-black text-[#38bdf8] leading-none">
                    {hud.teamAScore}
                  </span>
                </div>
                <span className="text-[10px] font-mono-tabular text-[var(--color-sand-dim)] uppercase">
                  First {hud.targetKills}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="font-display text-xl font-black text-[#f43f5e] leading-none">
                    {hud.teamBScore}
                  </span>
                  <span className="w-2 h-2 rounded-full bg-[#f43f5e]" />
                </div>
              </>
            )}
          </div>

          {/* Right: Mic / Audio / Pause */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                try {
                  voice.unlockAudio();
                  if (mic.active) mic.toggleMute();
                  else void mic.startMic().catch(() => {});
                } catch {
                  // Never allow voice errors to crash gameplay
                }
              }}
              aria-label="Toggle microphone"
              className="hud-surface w-9 h-9 rounded-lg flex items-center justify-center border border-white/15 text-[var(--color-sand-cream)]"
            >
              {mic.active && !mic.muted ? (
                <Mic className="w-4 h-4 text-[var(--color-neon-cyan)]" />
              ) : (
                <MicOff className="w-4 h-4 text-[var(--color-sand-muted)]" />
              )}
            </button>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                setMuted((prev) => {
                  zanqaAudio.muted = !prev;
                  return !prev;
                });
              }}
              aria-label="Toggle sound"
              className="hud-surface w-9 h-9 rounded-lg flex items-center justify-center border border-white/15 text-[var(--color-sand-cream)]"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              data-testid="clash-open-hud-editor"
              onClick={openHudEditor}
              aria-label="Customize controls"
              title="Customize controls"
              className="hud-surface w-9 h-9 rounded-lg flex items-center justify-center border border-white/15 text-[var(--color-neon-cyan)] hover:border-[var(--color-neon-cyan)]/60"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="clash-fullscreen-toggle"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="hud-surface w-9 h-9 rounded-lg flex items-center justify-center border border-white/15 text-[#38bdf8] hover:border-[#38bdf8]/60"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label="Pause"
              className="hud-surface w-9 h-9 rounded-lg flex items-center justify-center border border-white/15 text-[var(--color-sunset-amber)]"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        </div>
        )}

        {/* Left column under the minimap: squad roster + kill feed (FF-style) */}
        {!editingHud && (rosterPlayers.length > 0 || killFeed.length > 0) && (
          <div className="pointer-events-none fixed left-2.5 top-[148px] z-30 flex w-[142px] flex-col gap-1.5">
            {rosterPlayers.length > 0 && (
              <div className="flex flex-col gap-[3px]" aria-label="Squad status">
                {rosterPlayers.map((rp, i) => {
                  const pct = Math.max(0, Math.min(100, (rp.hp / CLASH_PLAYER_MAX_HP) * 100));
                  const isSelf = rp.memberId === squad.memberId;
                  return (
                    <div
                      key={rp.memberId}
                      className={`flex items-center gap-1.5 rounded-md border bg-black/40 px-1.5 py-[3px] backdrop-blur-sm ${isSelf ? 'border-[var(--color-sunset-gold)]/70' : 'border-white/15'} ${rp.alive ? '' : 'opacity-55'}`}
                    >
                      <span
                        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm text-[9px] font-black text-[#0b0614]"
                        style={{ backgroundColor: ['#38bdf8', '#fbbf24', '#fb7185', '#a78bfa', '#34d399', '#f472b6'][i % 6] }}
                      >
                        {rp.alive ? i + 1 : '✕'}
                      </span>
                      <span className={`min-w-0 flex-1 truncate text-[10px] font-bold ${isSelf ? 'text-white' : 'text-[var(--color-sand-cream)]'}`}>{rp.name}</span>
                      <span className="h-1.5 w-9 shrink-0 overflow-hidden rounded-full bg-white/15">
                        <span className="block h-full transition-all duration-150" style={{ width: `${pct}%`, backgroundColor: pct > 50 ? '#22c55e' : pct > 25 ? '#f59e0b' : '#f43f5e' }} />
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {killFeed.map((kf) => (
              <div
                key={kf.id}
                className="hud-surface rounded-md px-2 py-0.5 text-[10px] font-mono-tabular border border-white/10 text-[var(--color-sand-cream)]"
              >
                <span className="text-[var(--color-sunset-amber)] font-bold">{kf.attacker}</span>
                <span className="mx-1 text-[var(--color-sand-dim)]">
                  [{kf.weapon}
                  {kf.headshot ? ' HS' : ''}]
                </span>
                <span className="text-[#fb7185] font-bold">{kf.target}</span>
              </div>
            ))}
          </div>
        )}

        {/* FF-style ammo + weapon panel (top-right, fixed) */}
        {!editingHud && (
          <div className="pointer-events-none fixed right-2.5 top-[54px] z-30 w-[196px] sm:w-[228px]">
            <div className={`rounded-lg border bg-black/45 px-2.5 py-1.5 backdrop-blur-sm ${hud.ammoInMag === 0 ? 'border-[#f43f5e]/80' : 'border-white/25'}`}>
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className={`text-[9px] font-bold tracking-widest ${hud.reloading ? 'text-[#f59e0b]' : 'text-[var(--color-sand-muted)]'}`}>
                    {hud.reloading ? 'RELOADING…' : 'AUTO'}
                  </div>
                  <button
                    type="button"
                    aria-label="Reload weapon"
                    title={`Reload (${formatKeyCode(keybinds.reload)})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      edgesRef.current.reloadPressed = true;
                    }}
                    className="pointer-events-auto font-display text-[26px] font-black leading-none"
                    style={{ color: hud.reloading ? '#f59e0b' : hud.ammoInMag === 0 ? '#f43f5e' : hud.ammoInMag <= 6 ? '#fbbf24' : '#ffffff' }}
                  >
                    {hud.ammoInMag}
                    <span className="text-[12px] font-bold text-[var(--color-sand-muted)]"> / ∞</span>
                  </button>
                </div>
                <WeaponSilhouette id={hud.weapon} className="h-7 w-auto shrink-0 text-white/90" />
              </div>
              <div className="mt-1.5 h-[5px] overflow-hidden rounded-full bg-white/15" aria-hidden="true">
                <div
                  className="h-full transition-[width] duration-100"
                  style={{
                    width: `${hud.reloading ? hud.reloadPct * 100 : (hud.ammoInMag / hud.magSize) * 100}%`,
                    backgroundColor: hud.reloading ? '#f59e0b' : hud.ammoInMag === 0 ? '#f43f5e' : '#ffffff',
                  }}
                />
              </div>
            </div>
            <div className="pointer-events-auto mt-1.5 flex gap-1.5">
              {WEAPON_LIST.map((w) => {
                const active = hud.weapon === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    data-testid={`panel-weapon-${w.id}`}
                    onClick={() => switchWeapon(w.id)}
                    className={`relative flex-1 rounded-md border px-1 pb-1 pt-1.5 transition-colors ${active ? 'border-[#f5c518] bg-white/15' : 'border-white/25 bg-black/40 hover:border-white/50'}`}
                  >
                    <WeaponSilhouette id={w.id} className="mx-auto h-5 w-auto text-white/90" />
                    <span
                      className="absolute bottom-0.5 left-1 font-mono-tabular text-[10px] font-black"
                      style={{ color: active ? activeWeaponDef.accentHex : '#ffffff' }}
                    >
                      {active ? hud.ammoInMag : w.magSize}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Customizable HP Bar (weapons + ammo live in the fixed top-right panel) */}
        <div
          data-testid="clash-ctrl-weapons"
          style={getControlStyle('weapons')}
          onPointerDown={(e) => {
            if (editingHud) handleHudDragStart('weapons', e);
          }}
          onPointerMove={handleHudDragMove}
          onPointerUp={handleHudDragEnd}
          onPointerCancel={handleHudDragEnd}
          className={`pointer-events-auto absolute flex flex-col items-center gap-1.5 rounded-xl p-1 touch-none ${getEditRingClass('weapons')}`}
        >
          {editingHud && (
            <span className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#0f0a1c]/90 border border-white/20 text-[8px] font-mono-tabular uppercase tracking-wider text-[var(--color-neon-cyan)]">
              {CLASH_HUD_LABELS.weapons}
            </span>
          )}
          {/* HP Bar */}
          <div className={`rounded-md px-2 py-1 border border-white/30 bg-black/45 backdrop-blur-sm flex items-center gap-2 min-w-[190px] ${editingHud ? 'pointer-events-none' : ''}`}>
            <span className="font-mono-tabular text-[13px] font-black text-white w-9">
              {Math.round(hud.hp)}
            </span>
            <div className="h-[7px] flex-1 rounded-[3px] bg-white/20 overflow-hidden">
              <div
                className="h-full transition-all duration-100"
                style={{
                  width: `${hpPct}%`,
                  backgroundColor: hpPct > 50 ? '#22c55e' : hpPct > 25 ? '#f59e0b' : '#f43f5e',
                }}
              />
            </div>
            <span className="font-mono-tabular text-[10px] font-bold text-[var(--color-sand-muted)]">/ {hud.maxHp}</span>
          </div>

          {hud.reloading && (
            <div className="w-full min-w-[168px] h-1.5 rounded-full bg-white/15 overflow-hidden" aria-hidden="true">
              <div className="h-full bg-[#f59e0b] transition-[width] duration-75" style={{ width: `${hud.reloadPct * 100}%` }} />
            </div>
          )}

        </div>

        {/* Customizable Virtual 360° Movement Joystick */}
        <div
          data-testid="clash-joystick"
          style={joyFloating ? (joyBase.active ? { left: `${joyBase.x}px`, top: `${joyBase.y}px`, transform: 'translate(-50%, -50%)', opacity: hudLayout.controls.joystick.opacity, zIndex: 30 } : { display: 'none' }) : getControlStyle('joystick')}
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyEnd}
          onPointerCancel={handleJoyEnd}
          className={`${joyFloating ? 'pointer-events-none' : 'pointer-events-auto'} absolute w-28 h-28 sm:w-32 sm:h-32 rounded-full hud-surface border border-white/22 flex items-center justify-center touch-none ${getEditRingClass('joystick')}`}
        >
          {editingHud && (
            <span className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#0f0a1c]/90 border border-white/20 text-[8px] font-mono-tabular uppercase tracking-wider text-[var(--color-neon-cyan)]">
              {CLASH_HUD_LABELS.joystick}
            </span>
          )}
          <span
            aria-hidden="true"
            className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 transition-colors ${
              joyKnob.active
                ? Math.hypot(joyKnob.x, joyKnob.y) / JOYSTICK_MAX_PX > 0.92
                  ? 'bg-gradient-to-br from-[#f97316] to-[#dc2626] border-white shadow-[0_0_18px_rgba(249,115,22,0.85)]'
                  : 'bg-[var(--color-sunset-gold)]/90 border-white'
                : 'bg-white/22 border-white/45'
            }`}
            style={{
              transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
            }}
          />
        </div>

        {/* Customizable Combat Action Controls (Free Fire circular radial defaults) */}
        {/* RUN / DASH (جرا) */}
        <button
          type="button"
          data-testid="clash-dash"
          aria-label="Dash (Shift)"
          style={getControlStyle('dash')}
          onPointerDown={(e) => {
            if (editingHud) {
              handleHudDragStart('dash', e);
              return;
            }
            e.stopPropagation();
            edgesRef.current.dashPressed = true;
          }}
          onPointerMove={handleHudDragMove}
          onPointerUp={handleHudDragEnd}
          onPointerCancel={handleHudDragEnd}
          className={`pointer-events-auto absolute w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 backdrop-blur-sm border border-white/45 flex items-center justify-center text-white active:scale-95 shadow-lg touch-none ${getEditRingClass('dash')}`}
        >
          {editingHud && (
            <span className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 px-1 py-0.5 rounded bg-[#0f0a1c]/90 border border-white/20 text-[7px] font-mono-tabular uppercase text-[var(--color-neon-cyan)]">
              {CLASH_HUD_LABELS.dash}
            </span>
          )}
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M13 2 4.5 13.5H10L9 22l8.5-11.5H12L13 2Z" />
          </svg>
        </button>

        {/* RUN toggle (جرا) */}
        <button
          type="button"
          data-testid="clash-run"
          aria-label="Run toggle"
          style={getControlStyle('run')}
          onPointerDown={(e) => {
            if (editingHud) {
              handleHudDragStart('run', e);
              return;
            }
            e.stopPropagation();
            edgesRef.current.sprintToggle = true;
          }}
          onPointerMove={handleHudDragMove}
          onPointerUp={handleHudDragEnd}
          onPointerCancel={handleHudDragEnd}
          className={`pointer-events-auto absolute w-11 h-11 sm:w-12 sm:h-12 rounded-full border flex items-center justify-center active:scale-95 shadow-lg touch-none transition-colors ${
            (hud.sprinting || hud.sprintLatched) && !editingHud
              ? 'bg-[#f97316] border-white text-white shadow-[0_0_16px_rgba(249,115,22,0.8)]'
              : 'bg-black/45 backdrop-blur-sm border-white/45 text-white'
          } ${getEditRingClass('run')}`}
        >
          {editingHud && (
            <span className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 px-1 py-0.5 rounded bg-[#0f0a1c]/90 border border-white/20 text-[7px] font-mono-tabular uppercase text-[var(--color-neon-cyan)]">
              {CLASH_HUD_LABELS.run}
            </span>
          )}
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="15" cy="4.4" r="1.9" fill="currentColor" stroke="none" />
            <path d="M13.6 8.2 12 12.8" />
            <path d="M13.2 10 16.2 11.8 14.6 14.4" />
            <path d="M13.2 10 9.6 11.8" />
            <path d="M12 12.8 15.4 15 15 19.2" />
            <path d="M12 12.8 8.4 15.4 9 19.6" />
          </svg>
        </button>

        {/* JUMP (تنقاز) */}
        <button
          type="button"
          data-testid="clash-jump"
          aria-label="Jump (Space)"
          style={getControlStyle('jump')}
          onPointerDown={(e) => {
            if (editingHud) {
              handleHudDragStart('jump', e);
              return;
            }
            e.stopPropagation();
            edgesRef.current.jumpPressed = true;
            heldRef.current.jump = true;
          }}
          onPointerMove={handleHudDragMove}
          onPointerUp={(e) => {
            if (editingHud) {
              handleHudDragEnd(e);
              return;
            }
            e.stopPropagation();
            edgesRef.current.jumpReleased = true;
            heldRef.current.jump = false;
          }}
          onPointerCancel={(e) => {
            if (editingHud) {
              handleHudDragEnd(e);
              return;
            }
            heldRef.current.jump = false;
          }}
          className={`pointer-events-auto absolute w-12 h-12 sm:w-[54px] sm:h-[54px] rounded-full bg-black/45 backdrop-blur-sm border border-white/45 flex items-center justify-center text-white active:scale-95 shadow-lg touch-none ${getEditRingClass('jump')}`}
        >
          {editingHud && (
            <span className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 px-1 py-0.5 rounded bg-[#0f0a1c]/90 border border-white/20 text-[7px] font-mono-tabular uppercase text-[var(--color-neon-cyan)]">
              {CLASH_HUD_LABELS.jump}
            </span>
          )}
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="14.5" cy="4.6" r="1.9" fill="currentColor" stroke="none" />
            <path d="M13.2 8.6 11.2 12.6" />
            <path d="M12.6 10.2 8.6 8.2" />
            <path d="M12.6 10.2 16.4 11.6" />
            <path d="M11.2 12.6 8.4 16.6 6.6 20.4" />
            <path d="M11.2 12.6 14.6 15.8 17.8 16.2" />
          </svg>
        </button>

        {/* CROUCH (جلوس) */}
        <button
          type="button"
          data-testid="clash-crouch"
          aria-label="Crouch (C)"
          style={getControlStyle('crouch')}
          onPointerDown={(e) => {
            if (editingHud) {
              handleHudDragStart('crouch', e);
              return;
            }
            e.stopPropagation();
            heldRef.current.crouch = !heldRef.current.crouch;
            if (heldRef.current.crouch) heldRef.current.prone = false;
          }}
          onPointerMove={handleHudDragMove}
          onPointerUp={handleHudDragEnd}
          onPointerCancel={handleHudDragEnd}
          className={`pointer-events-auto absolute w-12 h-12 sm:w-[54px] sm:h-[54px] rounded-full border flex items-center justify-center active:scale-95 shadow-lg touch-none transition-colors ${
            hud.crouching && !editingHud
              ? 'bg-[#f5c518] border-white text-black'
              : 'bg-black/45 backdrop-blur-sm border-white/45 text-white'
          } ${getEditRingClass('crouch')}`}
        >
          {editingHud && (
            <span className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 px-1 py-0.5 rounded bg-[#0f0a1c]/90 border border-white/20 text-[7px] font-mono-tabular uppercase text-[var(--color-neon-cyan)]">
              {CLASH_HUD_LABELS.crouch}
            </span>
          )}
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="13" cy="4.8" r="1.9" fill="currentColor" stroke="none" />
            <path d="M12.6 8.8 12.2 13" />
            <path d="M12.4 10.4 15.4 14" />
            <path d="M12.2 13 8.2 16.8 8.4 20.6" />
            <path d="M12.2 13 14.2 16.4 17.6 20" />
          </svg>
        </button>

        {/* PRONE (انبطاح) */}
        <button
          type="button"
          data-testid="clash-prone"
          aria-label="Prone (X)"
          style={getControlStyle('prone')}
          onPointerDown={(e) => {
            if (editingHud) {
              handleHudDragStart('prone', e);
              return;
            }
            e.stopPropagation();
            heldRef.current.prone = !heldRef.current.prone;
            if (heldRef.current.prone) heldRef.current.crouch = false;
          }}
          onPointerMove={handleHudDragMove}
          onPointerUp={handleHudDragEnd}
          onPointerCancel={handleHudDragEnd}
          className={`pointer-events-auto absolute w-12 h-12 sm:w-[54px] sm:h-[54px] rounded-full border flex items-center justify-center active:scale-95 shadow-lg touch-none transition-colors ${
            hud.prone && !editingHud
              ? 'bg-[#f5c518] border-white text-black'
              : 'bg-black/45 backdrop-blur-sm border-white/45 text-white'
          } ${getEditRingClass('prone')}`}
        >
          {editingHud && (
            <span className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 px-1 py-0.5 rounded bg-[#0f0a1c]/90 border border-white/20 text-[7px] font-mono-tabular uppercase text-[var(--color-neon-cyan)]">
              {CLASH_HUD_LABELS.prone}
            </span>
          )}
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="4.6" cy="11.6" r="1.9" fill="currentColor" stroke="none" />
            <path d="M6.8 12.4 14.6 12.4" />
            <path d="M9 12.4 11.6 15 16 15" />
            <path d="M14.6 12.4 18.6 14.4" />
            <path d="M14.6 12.4 18 10.2" />
          </svg>
        </button>

        {/* ADS SCOPE */}
        <button
          type="button"
          data-testid="clash-ads"
          aria-label="Scope ADS (Q)"
          style={getControlStyle('ads')}
          onPointerDown={(e) => {
            if (editingHud) {
              handleHudDragStart('ads', e);
              return;
            }
            e.stopPropagation();
            heldRef.current.ads = !heldRef.current.ads;
          }}
          onPointerMove={handleHudDragMove}
          onPointerUp={handleHudDragEnd}
          onPointerCancel={handleHudDragEnd}
          className={`pointer-events-auto absolute w-11 h-11 sm:w-12 sm:h-12 rounded-full border flex items-center justify-center active:scale-95 shadow-lg touch-none transition-colors ${
            hud.ads && !editingHud
              ? 'bg-[var(--color-sunset-gold)] border-white text-[#160e05]'
              : 'bg-black/45 backdrop-blur-sm border-white/45 text-white'
          } ${getEditRingClass('ads')}`}
        >
          {editingHud && (
            <span className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 px-1 py-0.5 rounded bg-[#0f0a1c]/90 border border-white/20 text-[7px] font-mono-tabular uppercase text-[var(--color-neon-cyan)]">
              {CLASH_HUD_LABELS.ads}
            </span>
          )}
          <Crosshair className="w-6 h-6" />
        </button>

        {/* PUSH */}
        <button
          type="button"
          data-testid="clash-push"
          aria-label={`Push opponent (${formatKeyCode(keybinds.push)})`}
          style={getControlStyle('push')}
          onPointerDown={(e) => {
            if (editingHud) {
              handleHudDragStart('push', e);
              return;
            }
            e.stopPropagation();
            edgesRef.current.pushPressed = true;
          }}
          onPointerMove={handleHudDragMove}
          onPointerUp={handleHudDragEnd}
          onPointerCancel={handleHudDragEnd}
          className={`pointer-events-auto absolute w-11 h-11 sm:w-12 sm:h-12 rounded-full border flex flex-col items-center justify-center active:scale-95 shadow-lg touch-none transition-colors ${
            hud.inPushRange && pushReady && !editingHud
              ? 'bg-[#e84a27] border-[#ffd166] text-white'
              : 'bg-black/45 backdrop-blur-sm border-white/45 text-white'
          } ${getEditRingClass('push')}`}
        >
          {editingHud && (
            <span className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 px-1 py-0.5 rounded bg-[#0f0a1c]/90 border border-white/20 text-[7px] font-mono-tabular uppercase text-[var(--color-neon-cyan)]">
              {CLASH_HUD_LABELS.push}
            </span>
          )}
          <Hand className="w-6 h-6" />
          <span className="text-[7px] font-mono-tabular opacity-85 leading-none mt-0.5">
            {pushReady ? formatKeyCode(keybinds.push) : `${hud.pushCooldown.toFixed(0)}s`}
          </span>
        </button>

        {/* ICE WALL */}
        <button
          type="button"
          data-testid="clash-ice"
          aria-label={`Place ice wall (${formatKeyCode(keybinds.ice)})`}
          style={getControlStyle('ice')}
          onPointerDown={(e) => {
            if (editingHud) {
              handleHudDragStart('ice', e);
              return;
            }
            e.stopPropagation();
            edgesRef.current.icePressed = true;
          }}
          onPointerMove={handleHudDragMove}
          onPointerUp={handleHudDragEnd}
          onPointerCancel={handleHudDragEnd}
          className={`pointer-events-auto absolute w-11 h-11 sm:w-12 sm:h-12 rounded-full border flex items-center justify-center active:scale-95 shadow-lg touch-none transition-colors bg-black/45 backdrop-blur-sm border-white/45 text-white ${getEditRingClass('ice')}`}
        >
          {editingHud && (
            <span className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 px-1 py-0.5 rounded bg-[#0f0a1c]/90 border border-white/20 text-[7px] font-mono-tabular uppercase text-[var(--color-neon-cyan)]">
              {CLASH_HUD_LABELS.ice}
            </span>
          )}
          <Snowflake className="w-6 h-6" />
        </button>

        {/* ANALOG FIRE + AIM STICK */}
        <button
          type="button"
          data-testid="clash-fire"
          aria-label="Fire and drag to aim"
          style={getControlStyle('fire')}
          onPointerDown={handleFireDown}
          onPointerMove={handleFireMove}
          onPointerUp={handleFireEnd}
          onPointerCancel={handleFireEnd}
          onLostPointerCapture={handleFireEnd}
          className={`pointer-events-auto absolute w-[76px] h-[76px] sm:w-[86px] sm:h-[86px] rounded-full bg-black/40 backdrop-blur-sm border-2 border-white/55 flex items-center justify-center touch-none ${
            editingHud ? getEditRingClass('fire') : 'cursor-grab active:cursor-grabbing'
          }`}
        >
          {editingHud && (
            <span className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#0f0a1c]/90 border border-white/20 text-[8px] font-mono-tabular uppercase text-[var(--color-sunset-gold)]">
              {CLASH_HUD_LABELS.fire}
            </span>
          )}
          {/* Cardinal aim guide ticks */}
          <span className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#fde68a]/70" />
          <span className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#fde68a]/70" />
          <span className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-[#fde68a]/70" />
          <span className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-[#fde68a]/70" />

          {/* Movable analog fire knob */}
          <div
            ref={fireKnobRef}
            className="pointer-events-none w-[58px] h-[58px] sm:w-[66px] sm:h-[66px] rounded-full bg-black/50 border-2 border-white/70 text-white shadow-[0_0_20px_rgba(0,0,0,0.5)] flex items-center justify-center transition-transform duration-75 will-change-transform"
          >
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 2.6c1.6 2.8 2.1 5.2 2.1 7.9v5.9H9.9v-5.9c0-2.7.5-5.1 2.1-7.9Z" fill="currentColor" stroke="none" />
              <path d="M9.4 16.6h5.2v3H9.4z" fill="currentColor" stroke="none" />
              <path d="M4 8h2.4M4 12.5h2.4M17.6 8H20M17.6 12.5H20" />
            </svg>
          </div>
        </button>

        {/* Custom HUD Editor Panel */}
        {showKeybinds && (
          <ClashKeybindsPanel
            binds={keybinds}
            onBind={(action, code) => {
              setKeybinds((prev) => {
                const next = bindClashAction(prev, action, code);
                saveClashKeybinds(next);
                return next;
              });
            }}
            onResetAll={() => {
              setKeybinds({ ...DEFAULT_CLASH_KEYBINDS });
              saveClashKeybinds(DEFAULT_CLASH_KEYBINDS);
            }}
            aimLevel={aimLevel}
            onAimLevelChange={(level) => {
              setAimLevel(level);
              saveAimAssistLevel(level);
            }}
            onClose={() => {
              setShowKeybinds(false);
              heldRef.current.jump = false;
              heldRef.current.crouch = false;
            }}
          />
        )}

        {editingHud && (
          <ClashHudEditorPanel
            layout={hudLayout}
            onJoyModeChange={(mode) => {
              setHudLayout((prev) => {
                const next = { ...prev, joyMode: mode };
                saveClashHudLayout(next);
                return next;
              });
            }}
            selectedControl={selectedHudCtrl}
            onSelectControl={setSelectedHudCtrl}
            onUpdateControl={(patch) => {
              setHudLayout((prev) => {
                const cur = prev.controls[selectedHudCtrl];
                const next: ClashHudLayoutState = {
                  ...prev,
                  preset: 'custom',
                  controls: {
                    ...prev.controls,
                    [selectedHudCtrl]: {
                      xPct: patch.xPct ?? cur.xPct,
                      yPct: patch.yPct ?? cur.yPct,
                      scale: patch.scale ?? cur.scale,
                      opacity: patch.opacity ?? cur.opacity,
                    },
                  },
                };
                saveClashHudLayout(next);
                return next;
              });
            }}
            onUpdateSensitivity={(patch) => {
              setHudLayout((prev) => {
                const next: ClashHudLayoutState = {
                  ...prev,
                  lookSens: patch.lookSens ?? prev.lookSens,
                  adsSens: patch.adsSens ?? prev.adsSens,
                };
                saveClashHudLayout(next);
                return next;
              });
            }}
            onApplyPreset={(preset: ClashHudPresetId) => {
              const base = createClashHudPreset(preset);
              const next: ClashHudLayoutState = {
                ...base,
                lookSens: hudLayoutRef.current.lookSens,
                adsSens: hudLayoutRef.current.adsSens,
                joyMode: hudLayoutRef.current.joyMode,
              };
              setHudLayout(next);
              saveClashHudLayout(next);
            }}
            onResetSelected={() => {
              const base = createClashHudPreset('classic');
              setHudLayout((prev) => {
                const next: ClashHudLayoutState = {
                  ...prev,
                  controls: {
                    ...prev.controls,
                    [selectedHudCtrl]: base.controls[selectedHudCtrl],
                  },
                };
                saveClashHudLayout(next);
                return next;
              });
            }}
            onResetAll={() => {
              const def = createClashHudPreset('classic');
              const next: ClashHudLayoutState = { ...def, joyMode: hudLayoutRef.current.joyMode };
              setHudLayout(next);
              saveClashHudLayout(next);
            }}
            onSaveAndClose={() => {
              saveClashHudLayout(hudLayoutRef.current);
              setEditingHud(false);
            }}
          />
        )}

        {/* Brief Round Start / Round Over Banner */}
        {roundBanner && !hud.matchOver && (
          <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-40 rounded-xl bg-[#160f28]/90 border border-[var(--color-sunset-gold)]/60 px-4 py-1.5 shadow-xl text-center">
            <p className="font-display text-lg font-black tracking-wide text-[var(--color-sunset-gold)] uppercase">
              {roundBanner}
            </p>
          </div>
        )}

        {/* Kill banner (my eliminations) */}
        {killBanner && !editingHud && (
          <div
            key={killBanner.id}
            aria-hidden="true"
            className="pointer-events-none absolute top-[16%] left-1/2 z-40 text-center [animation:zanqa-kill-pop_0.35s_ease-out_both]"
          >
            <p className="font-display text-3xl sm:text-4xl font-black tracking-wide text-[var(--color-sunset-gold)] drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] uppercase whitespace-nowrap">
              {killBanner.text}
            </p>
          </div>
        )}

        {/* Kill-Cam & Squad Spectator Overlay */}
        {!hud.alive && !hud.matchOver && (
          <div
            data-testid="clash-spectate-overlay"
            className="pointer-events-none absolute inset-x-0 top-14 sm:top-16 z-40 flex flex-col items-center px-3"
          >
            <div className="pointer-events-auto rounded-2xl bg-[#130c22]/88 backdrop-blur-md border border-[#fb7185]/45 px-4 py-2.5 shadow-2xl flex items-center gap-3 min-w-[260px] max-w-[92%]">
              {hud.aliveSpectateCount > 1 && (
                <button
                  type="button"
                  data-testid="spectate-prev"
                  aria-label="Watch previous player"
                  onClick={() => {
                    const aliveIds = [...squadRef.current.remoteStatesRef.current.entries()]
                      .filter(([, pkt]) => pkt.alive !== false)
                      .map(([id]) => id);
                    spectateTargetIdRef.current = cycleSpectateTargetId(
                      spectateTargetIdRef.current,
                      aliveIds,
                      -1
                    );
                  }}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}

              <div className="flex-1 text-center min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[10px] font-mono-tabular uppercase tracking-wider text-[#fb7185] font-bold">
                  <Eye className="w-3.5 h-3.5" />
                  <span>
                    {hud.spectatingName ? `Watching ${hud.spectatingName}` : 'Eliminated'}
                  </span>
                </div>

                {hud.killedByName && (
                  <p className="text-[11px] text-[var(--color-sand-cream)] truncate">
                    Killed by <span className="font-bold text-[var(--color-sunset-amber)]">{hud.killedByName}</span>
                    {hud.killedByWeapon ? ` · ${hud.killedByWeapon}` : ''}
                  </p>
                )}

                {hud.spectatingName && (
                  <div className="mt-1 h-1.5 w-full max-w-[160px] mx-auto rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full transition-all duration-100"
                      style={{
                        width: `${Math.max(0, Math.min(100, (hud.spectatingHp / CLASH_PLAYER_MAX_HP) * 100))}%`,
                        backgroundColor: hud.spectatingTeam === 'A' ? '#38bdf8' : hud.spectatingTeam === 'B' ? '#f43f5e' : '#f59e0b',
                      }}
                    />
                  </div>
                )}

                <p className="mt-1 font-mono-tabular text-[11px] font-semibold text-white">
                  {hud.roundOver
                    ? `${hud.roundWinnerName || 'Team'} wins Round ${hud.roundNumber} · Resetting…`
                    : hud.waitingRoundReset
                      ? `Waiting for round end · Teammates alive: ${hud.teammatesAlive}`
                      : `Respawning in ${Math.max(0, hud.respawnTimer).toFixed(1)}s…`}
                </p>
              </div>

              {hud.aliveSpectateCount > 1 && (
                <button
                  type="button"
                  data-testid="spectate-next"
                  aria-label="Watch next player"
                  onClick={() => {
                    const aliveIds = [...squadRef.current.remoteStatesRef.current.entries()]
                      .filter(([, pkt]) => pkt.alive !== false)
                      .map(([id]) => id);
                    spectateTargetIdRef.current = cycleSpectateTargetId(
                      spectateTargetIdRef.current,
                      aliveIds,
                      1
                    );
                  }}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Match Over Victory / Defeat Overlay */}
        {hud.matchOver && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#161029] border border-white/18 p-6 text-center shadow-2xl">
              <p className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--color-sunset-amber)]">
                {effectiveFormat.toUpperCase()} · Shoot Room
              </p>
              <h2 className="mt-1 font-display text-5xl font-black text-[var(--color-sand-cream)]">
                {hud.winnerText || 'Match Over'}
              </h2>
              <div className="mt-5 flex justify-center gap-6 font-mono-tabular text-sm">
                <div>
                  <span className="block text-[10px] text-[var(--color-sand-dim)]">KILLS</span>
                  <span className="text-2xl font-bold text-[#38bdf8]">{hud.kills}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-[var(--color-sand-dim)]">DEATHS</span>
                  <span className="text-2xl font-bold text-[#fb7185]">{hud.deaths}</span>
                </div>
              </div>
              <div className="mt-6 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handleRematch}
                  className="w-full py-3 rounded-xl bg-[var(--color-sunset-gold)] text-[#160e05] font-display text-xl font-bold inline-flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="w-full py-2.5 rounded-xl border border-white/15 text-sm text-[var(--color-sand-muted)] hover:text-white"
                >
                  Home
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Hidden local mod menu (double four-finger tap near centre) */}
        {modMenuOpen && (
          <div
            data-testid="mod-menu-overlay"
            className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto w-full max-w-xs rounded-2xl bg-[#120d21]/95 border border-fuchsia-400/40 p-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-black tracking-wide text-fuchsia-200">MOD MENU</h2>
                <button
                  type="button"
                  aria-label="Close mod menu"
                  onClick={() => {
                    releaseAllTrackedPointers();
                    setModMenuOpen(false);
                  }}
                  className="w-8 h-8 rounded-lg bg-white/10 border border-white/15 text-white"
                >
                  ×
                </button>
              </div>
              {!modUnlocked ? (
                <div className="mt-3 space-y-2">
                  <p className="text-xs text-white/80 leading-relaxed">
                    هاد القائمة مخبية ومحلية في هاد الجهاز. أول مرة دير PIN (4+ أرقام/حروف) —
                    من بعد غادي يتفتح بلا ما يعاود يطلبو حتى تدير Lock.
                  </p>
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    value={modPinInput}
                    onChange={(e) => setModPinInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void submitModPin();
                    }}
                    placeholder="PIN"
                    className="w-full rounded-lg bg-black/50 border border-white/20 px-3 py-2 text-center text-lg tracking-[0.3em] text-white outline-none focus:border-fuchsia-300"
                  />
                  {modPinError && <p className="text-xs text-rose-300">{modPinError}</p>}
                  <button
                    type="button"
                    onClick={() => void submitModPin()}
                    className="w-full py-2 rounded-lg bg-fuchsia-500/90 text-white font-bold"
                  >
                    فتح
                  </button>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    data-testid="mod-aimbot-toggle"
                    aria-pressed={aimbotEnabled}
                    onClick={() => setAimbotEnabled((v) => !v)}
                    className={`w-full py-2.5 rounded-lg border font-bold ${
                      aimbotEnabled
                        ? 'bg-rose-500/90 border-rose-300 text-white'
                        : 'bg-white/8 border-white/20 text-white/85'
                    }`}
                  >
                    Aimbot Head Lock — {aimbotEnabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    data-testid="mod-esp-toggle"
                    aria-pressed={espEnabled}
                    onClick={() => setEspEnabled((v) => !v)}
                    className={`w-full py-2.5 rounded-lg border font-bold ${
                      espEnabled
                        ? 'bg-rose-500/90 border-rose-300 text-white'
                        : 'bg-white/8 border-white/20 text-white/85'
                    }`}
                  >
                    ESP Lines — {espEnabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={lockModMenu}
                    className="w-full py-2 rounded-lg bg-white/8 border border-white/15 text-sm text-white/75"
                  >
                    Lock (PIN المرة الجاية)
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Pause Modal */}
        {paused && !hud.matchOver && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          >
            <div className="w-full max-w-xs rounded-2xl bg-[#161029] border border-white/18 p-6 text-center shadow-2xl">
              <h2 className="font-display text-4xl font-extrabold text-[var(--color-sand-cream)]">
                Shoot Room
              </h2>
              <p className="mt-1 text-xs font-mono-tabular text-[var(--color-sunset-amber)]">
                {effectiveFormat.toUpperCase()} · Unlimited Ammo ∞
              </p>
              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setPaused(false)}
                  className="w-full py-3 rounded-lg bg-[var(--color-sunset-gold)] text-[#160e05] font-display text-xl font-bold inline-flex items-center justify-center gap-2"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Resume
                </button>
                <button
                  type="button"
                  onClick={openHudEditor}
                  className="w-full py-2.5 rounded-lg bg-[#120d21] border border-[var(--color-neon-cyan)]/45 text-[var(--color-neon-cyan)] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[var(--color-neon-cyan)]/10"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  Customize Controls
                </button>
                {finePointer && (
                  <button
                    type="button"
                    data-testid="clash-open-keybinds"
                    onClick={() => setShowKeybinds(true)}
                    className="w-full py-2.5 rounded-lg bg-[#120d21] border border-[var(--color-neon-cyan)]/45 text-[var(--color-neon-cyan)] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[var(--color-neon-cyan)]/10"
                  >
                    <Keyboard className="w-4 h-4" />
                    Keyboard Settings
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRematch}
                  className="w-full py-2.5 rounded-lg bg-white/10 text-[var(--color-sand-cream)] text-sm font-semibold inline-flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  Reset Match
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="w-full py-2.5 rounded-lg border border-white/15 text-[var(--color-sand-muted)] text-sm"
                >
                  Home
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </LandscapeGuard>
  );
}
