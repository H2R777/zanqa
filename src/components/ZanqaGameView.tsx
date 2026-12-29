import { PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { usePointerLockLook } from '../hooks/usePointerLockLook';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  ArrowUp,
  Camera,
  ChevronRight,
  Clock,
  Map as MapIcon,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  SlidersHorizontal,
  Star,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { CharacterId, PushEventPayload, RoomMember, RoomPing, getCharacterById, getMaxPlayersForFormat } from '../shared/types';
import { LEVELS, LevelDefinition, computeLevelStars } from '../game/levels';
import { computeBestScore, formatTimer } from '../game/physics';
import {
  Arena3D,
  Input3DSnapshot,
  PUSH_COOLDOWN_3D,
  Player3DState,
  RemotePlayerInterpolator,
  RemoteTargetCandidate,
  applyPushImpulse,
  applyRemotePacket,
  canPush,
  clampDt3D,
  ParkourCameraMode,
  computeSideViewCamera,
  computeThirdPersonCamera,
  convertLevelToArena3D,
  createInitialPlayer3D,
  createRemoteInterpolator,
  findPushTarget,
  getPlatform3DVanishState,
  isPulseHazard3DActive,
  stepPlayer3D,
  stepRemoteInterpolator,
  triggerPushAction,
  updateHazards3D,
  updatePlatforms3D,
} from '../game/physics3d';
import {
  HudButtonConfig,
  HudButtonId,
  HudLayoutState,
  createDefaultHudLayout,
  loadHudLayout,
  saveHudLayout,
} from '../game/hudLayout';
import { zanqaAudio } from '../game/audio';
import { SquadConnectionState } from '../hooks/useSquadConnection';
import { MicMonitorState } from '../hooks/useMicMonitor';
import { VoiceChatState } from '../hooks/useVoiceChat';
import { useFullscreen } from '../hooks/useFullscreen';
import { HudEditorPanel } from './HudEditorPanel';
import { GraphicsControls } from './GraphicsPopover';
import { LandscapeGuard, mapScreenDeltaToLandscape } from './LandscapeGuard';
import { FpsCap, GraphicsSettings, getQualityProfile } from '../game3d/graphicsSettings';
import { createFramePacer, detectSoftwareGl } from '../game3d/glUtils';
import { createGameTextures, createSkyDome } from '../game3d/textures';
import {
  RunnerRig,
  animateRunnerRig,
  buildArenaSkyline3D,
  buildEchoBeacon,
  buildHazardZoneMesh3D,
  buildPatrolHazardMesh3D,
  buildPlatformMesh3D,
  buildRunnerNameLabel,
  buildRunnerRig,
  setRunnerTargetLock,
} from '../game3d/models';

type GamePhase = 'playing' | 'paused' | 'victory' | 'defeat';

interface HudSnapshot {
  hp: number;
  maxHp: number;
  echoes: number;
  totalEchoes: number;
  checkpointsDone: number;
  totalCheckpoints: number;
  momentum: number;
  score: number;
  bestScore: number;
  timeRemaining: number;
  elapsed: number;
  clearTime: number;
  earnedStars: number;
  beatPar: boolean;
  bannerText: string | null;
  pushCooldown: number;
  inPushRange: boolean;
  pushTargetName: string | null;
  knockedDown: boolean;
  remoteCount: number;
  animState: string;
  px: number;
  py: number;
  pz: number;
  camYaw: number;
}

interface RemoteRigEntry {
  rig: RunnerRig;
  label: { sprite: THREE.Sprite; dispose: () => void };
  labelName: string;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface ZanqaGameViewProps {
  level: LevelDefinition;
  selectedCharacter: CharacterId;
  graphics: GraphicsSettings;
  onUpdateGraphics: (next: GraphicsSettings) => void;
  squad: SquadConnectionState;
  mic: MicMonitorState;
  voice: VoiceChatState;
  onLevelComplete: (
    levelId: string,
    score: number,
    stars: number,
    cleared: boolean,
    clearTime?: number
  ) => void;
  onNextLevel?: () => void;
  onOpenLevelSelect: () => void;
  onExit: () => void;
}

const BEST_SCORE_PREFIX = 'zanqa_best_score_';
const PARTICLE_COUNT = 42;
const JOYSTICK_MAX_PX = 42;

function readBestScore(levelId: string): number {
  try {
    const val = Number(localStorage.getItem(`${BEST_SCORE_PREFIX}${levelId}`) || '0');
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

function writeBestScore(levelId: string, score: number): void {
  try {
    localStorage.setItem(`${BEST_SCORE_PREFIX}${levelId}`, String(Math.round(score)));
  } catch {
    // ignore storage errors
  }
}

export function ZanqaGameView({
  level,
  selectedCharacter,
  graphics,
  onUpdateGraphics,
  squad,
  mic,
  voice,
  onLevelComplete,
  onNextLevel,
  onOpenLevelSelect,
  onExit,
}: ZanqaGameViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const [phase, setPhase] = useState<GamePhase>('playing');
  const [muted, setMuted] = useState(false);
  const [bestScore, setBestScore] = useState(() => readBestScore(level.id));
  const [hudLayout, setHudLayout] = useState<HudLayoutState>(() => loadHudLayout());
  const [editingHud, setEditingHud] = useState(false);
  const [selectedHudBtn, setSelectedHudBtn] = useState<HudButtonId>('push');
  const [vw, setVw] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1280));
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  useEffect(() => {
    const onResize = () => setVw(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const initialArena = useRef<Arena3D | null>(null);
  if (!initialArena.current) {
    initialArena.current = convertLevelToArena3D(level);
  }

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    hp: 3,
    maxHp: 3,
    echoes: 0,
    totalEchoes: level.echoes.length,
    checkpointsDone: 0,
    totalCheckpoints: level.checkpoints.length,
    momentum: 0,
    score: 0,
    bestScore: readBestScore(level.id),
    timeRemaining: level.duration,
    elapsed: 0,
    clearTime: 0,
    earnedStars: 0,
    beatPar: false,
    bannerText: null,
    pushCooldown: 0,
    inPushRange: false,
    pushTargetName: null,
    knockedDown: false,
    remoteCount: 0,
    animState: 'idle',
    px: initialArena.current?.spawnX ?? 0,
    py: initialArena.current?.spawnY ?? 0,
    pz: initialArena.current?.spawnZ ?? 0,
    camYaw: initialArena.current?.spawnYaw ?? Math.PI / 2,
  }));

  // Live simulation refs
  const phaseRef = useRef<GamePhase>('playing');
  const editingHudRef = useRef(false);
  const arenaRef = useRef<Arena3D>(initialArena.current);
  const playerRef = useRef<Player3DState>(createInitialPlayer3D(initialArena.current));
  const camYawRef = useRef(initialArena.current.spawnYaw);
  const [finePointer] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer:fine)').matches
  );
  const { locked: pointerLocked, requestLock, toggleLock } = usePointerLockLook((dx, dy) => {
    const mapped = mapScreenDeltaToLandscape(dx, dy);
    camYawRef.current -= mapped.dx * 0.0052;
    camPitchRef.current = Math.max(-0.34, Math.min(0.84, camPitchRef.current + mapped.dy * 0.0052 * 0.85));
  });
  const camPitchRef = useRef(0.22);
  const elapsedRef = useRef(0);
  const timeRemainingRef = useRef(level.duration);
  const hitstopRef = useRef(0);
  const shakeRef = useRef(0);
  const bannerRef = useRef<{ text: string; timer: number } | null>(null);
  const [cameraMode, setCameraMode] = useState<ParkourCameraMode>('chase');
  const cameraModeRef = useRef<ParkourCameraMode>('chase');
  cameraModeRef.current = cameraMode;
  const toggleCameraMode = useCallback(() => {
    setCameraMode((prev) => (prev === 'chase' ? 'side' : 'chase'));
  }, []);
  const lastHudSyncRef = useRef(0);
  const lastMoveSendRef = useRef(0);
  const lastSentAnimRef = useRef<string>('idle');
  const lastSentGroundRef = useRef<boolean>(true);
  const lastSentSpeedMagRef = useRef<number>(0);

  const remoteInterpRef = useRef<Map<string, RemotePlayerInterpolator>>(new Map());
  const seenPushIdsRef = useRef<Set<string>>(new Set());
  const dragRef = useRef<{
    id: HudButtonId;
    startX: number;
    startY: number;
    origXPct: number;
    origYPct: number;
  } | null>(null);

  // Camera look & mobile virtual joystick multi-touch pointer refs
  const lookPtrRef = useRef<{ id: number; lastX: number; lastY: number } | null>(null);
  const joyPtrRef = useRef<{ id: number; originX: number; originY: number } | null>(null);
  const joyVecRef = useRef<{ forward: number; right: number }>({ forward: 0, right: 0 });

  const selectedCharRef = useRef<CharacterId>(selectedCharacter);
  const squadRef = useRef(squad);
  const micRef = useRef(mic);
  const voiceRef = useRef(voice);
  const onLevelCompleteRef = useRef(onLevelComplete);
  const pacerRef = useRef<{ setFpsCap: (cap: FpsCap) => void } | null>(null);
  const fpsCapRef = useRef<FpsCap>(graphics.fpsCap);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    editingHudRef.current = editingHud;
  }, [editingHud]);
  useEffect(() => {
    selectedCharRef.current = selectedCharacter;
  }, [selectedCharacter]);
  useEffect(() => {
    squadRef.current = squad;
  }, [squad]);
  useEffect(() => {
    micRef.current = mic;
  }, [mic]);
  useEffect(() => {
    voiceRef.current = voice;
  }, [voice]);
  useEffect(() => {
    onLevelCompleteRef.current = onLevelComplete;
  }, [onLevelComplete]);
  useEffect(() => {
    fpsCapRef.current = graphics.fpsCap;
    pacerRef.current?.setFpsCap(graphics.fpsCap);
  }, [graphics.fpsCap]);

  // Input state
  const heldRef = useRef({
    forward: false,
    backward: false,
    left: false,
    right: false,
    jump: false,
  });
  const edgesRef = useRef({
    jumpPressed: false,
    jumpReleased: false,
    dashPressed: false,
    pushPressed: false,
  });

  // Pending particles to spawn inside the render loop (world meters)
  const pendingBurstsRef = useRef<
    Array<{ x: number; y: number; z: number; color: number; count: number }>
  >([]);
  const spawnBurst = useCallback((x: number, y: number, z: number, color: number, count = 10) => {
    pendingBurstsRef.current.push({ x, y, z, color, count });
  }, []);

  const showBanner = useCallback((text: string, duration = 1.4) => {
    bannerRef.current = { text, timer: duration };
  }, []);

  const sendImmediateMove3D = useCallback(() => {
    const sq = squadRef.current;
    if (!sq.roomCode) return;
    const p = playerRef.current;
    lastMoveSendRef.current = performance.now();
    lastSentAnimRef.current = p.animState;
    lastSentGroundRef.current = p.onGround;
    lastSentSpeedMagRef.current = Math.hypot(p.vx, p.vz);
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
      character: selectedCharRef.current,
    });
  }, []);

  const performPush = useCallback(() => {
    if (phaseRef.current !== 'playing' || editingHudRef.current) return;
    const p = playerRef.current;
    if (!canPush(p)) return;

    // Collect live remote target candidates from interpolated positions
    const candidates: RemoteTargetCandidate[] = [];
    for (const [id, interp] of remoteInterpRef.current.entries()) {
      if (!interp.initialized) continue;
      candidates.push({
        id,
        x: interp.x,
        y: interp.y,
        z: interp.z,
        knockedDown: interp.knockedDown,
        knockImmunityTimer: 0,
      });
    }

    const target = findPushTarget(p, candidates);
    if (target) {
      // Face the friend directly when executing a shove!
      p.yaw = Math.atan2(target.dirX, target.dirZ);
    }

    const shoveDir = triggerPushAction(p);
    zanqaAudio.push(Boolean(target));
    shakeRef.current = Math.max(shakeRef.current, target ? 0.34 : 0.14);
    spawnBurst(
      p.x + shoveDir.dirX * 0.9,
      p.y + 1.05,
      p.z + shoveDir.dirZ * 0.9,
      target ? 0xff5a3c : 0xfbbf24,
      target ? 14 : 7
    );

    if (target) {
      const memberMeta = squadRef.current.members.find((m) => m.id === target.id);
      const pktName = squadRef.current.remoteStatesRef.current.get(target.id)?.name;
      const tName = memberMeta?.name || pktName || 'RUNNER';
      showBanner(`PUSHED ${tName.toUpperCase()}!`, 1.15);
      // Instant local visual anticipation on target's interpolator
      const tInterp = remoteInterpRef.current.get(target.id);
      if (tInterp) {
        tInterp.knockedDown = true;
        tInterp.knockdownTimer = 1.45;
        tInterp.knockdownDirX = target.dirX;
        tInterp.knockdownDirZ = target.dirZ;
        tInterp.animState = 'knockdown';
      }
    }

    if (squadRef.current.roomCode) {
      squadRef.current.sendPush({
        targetId: target?.id ?? null,
        originX: p.x,
        originY: p.y,
        originZ: p.z,
        dirX: target ? target.dirX : shoveDir.dirX,
        dirZ: target ? target.dirZ : shoveDir.dirZ,
      });
      sendImmediateMove3D();
    }
  }, [sendImmediateMove3D, showBanner, spawnBurst]);

  // Register real-time incoming Push event listener (instant knockdown sync!)
  useEffect(() => {
    const handler = (evt: PushEventPayload) => {
      if (evt.eventId) {
        if (seenPushIdsRef.current.has(evt.eventId)) return;
        seenPushIdsRef.current.add(evt.eventId);
        if (seenPushIdsRef.current.size > 64) {
          const oldest = seenPushIdsRef.current.values().next().value;
          if (oldest) seenPushIdsRef.current.delete(oldest);
        }
      }

      const myId = squadRef.current.memberId;
      if (evt.targetId && evt.targetId === myId) {
        const applied = applyPushImpulse(
          playerRef.current,
          evt.dirX,
          evt.dirZ,
          evt.impulseSpeed,
          evt.liftVel,
          evt.knockdownDuration
        );
        if (applied) {
          zanqaAudio.knockdown();
          shakeRef.current = 0.56;
          hitstopRef.current = 0.045;
          spawnBurst(playerRef.current.x, playerRef.current.y + 0.9, playerRef.current.z, 0xf43f5e, 16);
          showBanner(`PUSHED BY ${evt.attackerName.toUpperCase()}!`, 1.45);
          sendImmediateMove3D();
        }
      } else if (evt.attackerId !== myId) {
        const atk = remoteInterpRef.current.get(evt.attackerId);
        if (atk) {
          atk.pushAnimTimer = 0.28;
          atk.animState = 'push';
        }
        if (evt.targetId) {
          const vic = remoteInterpRef.current.get(evt.targetId);
          if (vic) {
            vic.knockedDown = true;
            vic.knockdownTimer = evt.knockdownDuration;
            vic.knockdownDirX = evt.dirX;
            vic.knockdownDirZ = evt.dirZ;
            vic.animState = 'knockdown';
          }
          zanqaAudio.push(true);
        }
        spawnBurst(evt.originX + evt.dirX * 0.9, evt.originY + 1.0, evt.originZ + evt.dirZ * 0.9, 0xff5a3c, 10);
      }
    };

    squad.onRemotePushRef.current = handler;
    return () => {
      if (squad.onRemotePushRef.current === handler) {
        squad.onRemotePushRef.current = null;
      }
    };
  }, [squad.onRemotePushRef, sendImmediateMove3D, showBanner, spawnBurst]);

  // Sync shared collected echoes in co-op rooms
  useEffect(() => {
    if (!squad.roomCode || squad.collectedEchoIds.length === 0) return;
    const set = new Set(squad.collectedEchoIds);
    for (const e of arenaRef.current.echoes) {
      if (set.has(e.id)) e.collected = true;
    }
  }, [squad.roomCode, squad.collectedEchoIds]);

  const resetRun = useCallback(() => {
    const freshArena = convertLevelToArena3D(level);
    arenaRef.current = freshArena;
    playerRef.current = createInitialPlayer3D(freshArena);
    camYawRef.current = freshArena.spawnYaw;
    camPitchRef.current = 0.22;
    elapsedRef.current = 0;
    timeRemainingRef.current = level.duration;
    hitstopRef.current = 0;
    shakeRef.current = 0;
    bannerRef.current = null;
    pendingBurstsRef.current = [];
    heldRef.current = { forward: false, backward: false, left: false, right: false, jump: false };
    edgesRef.current = { jumpPressed: false, jumpReleased: false, dashPressed: false, pushPressed: false };
    joyVecRef.current = { forward: 0, right: 0 };
    setJoyKnob({ x: 0, y: 0, active: false });
    if (squadRef.current.roomCode) squadRef.current.sendMatchReset();
    setPhase('playing');
    setHud((prev) => ({
      ...prev,
      hp: 3,
      maxHp: 3,
      echoes: 0,
      totalEchoes: freshArena.echoes.length,
      checkpointsDone: 0,
      totalCheckpoints: freshArena.checkpoints.length,
      momentum: 0,
      score: 0,
      bestScore: readBestScore(level.id),
      timeRemaining: level.duration,
      elapsed: 0,
      clearTime: 0,
      earnedStars: 0,
      beatPar: false,
      bannerText: null,
      pushCooldown: 0,
      inPushRange: false,
      pushTargetName: null,
      knockedDown: false,
      animState: 'idle',
      px: freshArena.spawnX,
      py: freshArena.spawnY,
      pz: freshArena.spawnZ,
      camYaw: freshArena.spawnYaw,
    }));
  }, [level]);

  // Reset arena when switching levels
  useEffect(() => {
    resetRun();
  }, [level.id, resetRun]);

  const togglePause = useCallback(() => {
    if (editingHudRef.current) return;
    setPhase((prev) => (prev === 'playing' ? 'paused' : prev === 'paused' ? 'playing' : prev));
  }, []);

  const openHudEditor = useCallback(() => {
    setEditingHud(true);
    setPhase('paused');
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      zanqaAudio.muted = next;
      return next;
    });
  }, []);

  const triggerPing = useCallback(() => {
    const p = playerRef.current;
    zanqaAudio.ping();
    spawnBurst(p.x, p.y + 1.0, p.z, 0x38bdf8, 8);
    if (squadRef.current.roomCode) {
      squadRef.current.dropPing('Here!', Math.round(p.x * 40), Math.round(760 - p.y * 40));
    }
    showBanner('RADIO PING', 1.1);
  }, [showBanner, spawnBurst]);

  // Keyboard controls (WASD / Arrows move relative to 3D camera, Space jump, Shift dash, F push)
  useEffect(() => {
    const clearHeld = () => {
      heldRef.current = { forward: false, backward: false, left: false, right: false, jump: false };
      edgesRef.current = { jumpPressed: false, jumpReleased: false, dashPressed: false, pushPressed: false };
      joyVecRef.current = { forward: 0, right: 0 };
      setJoyKnob({ x: 0, y: 0, active: false });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (editingHudRef.current) return;
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') {
        e.preventDefault();
        heldRef.current.forward = true;
      } else if (code === 'KeyS' || code === 'ArrowDown') {
        e.preventDefault();
        heldRef.current.backward = true;
      } else if (code === 'KeyA' || code === 'ArrowLeft') {
        e.preventDefault();
        heldRef.current.left = true;
      } else if (code === 'KeyD' || code === 'ArrowRight') {
        e.preventDefault();
        heldRef.current.right = true;
      } else if (code === 'Space') {
        e.preventDefault();
        if (!heldRef.current.jump) edgesRef.current.jumpPressed = true;
        heldRef.current.jump = true;
      } else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyK') {
        edgesRef.current.dashPressed = true;
      } else if (code === 'KeyF') {
        e.preventDefault();
        edgesRef.current.pushPressed = true;
      } else if (code === 'KeyL') {
        toggleLock(mountRef.current);
      } else if (code === 'KeyP' || code === 'Escape') {
        togglePause();
      } else if (code === 'KeyM') {
        toggleMute();
      } else if (code === 'KeyE') {
        triggerPing();
      } else if (code === 'KeyC') {
        toggleCameraMode();
      } else if (code === 'KeyV') {
        try {
          voiceRef.current.unlockAudio();
          if (micRef.current.active) micRef.current.toggleMute();
          else void micRef.current.startMic().catch(() => {});
        } catch {
          // ignore voice errors
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') heldRef.current.forward = false;
      else if (code === 'KeyS' || code === 'ArrowDown') heldRef.current.backward = false;
      else if (code === 'KeyA' || code === 'ArrowLeft') heldRef.current.left = false;
      else if (code === 'KeyD' || code === 'ArrowRight') heldRef.current.right = false;
      else if (code === 'Space') {
        heldRef.current.jump = false;
        edgesRef.current.jumpReleased = true;
      }
    };

    const onVisibility = () => {
      if (document.hidden) clearHeld();
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeld);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeld);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [toggleCameraMode, toggleMute, togglePause, triggerPing]);

  // Body data-state attribute for clean styling & testing
  useEffect(() => {
    document.body.dataset.state =
      phase === 'victory' ? 'gameover' : phase === 'defeat' ? 'gameover' : phase;
  }, [phase]);

  // Camera orbit drag handlers on the WebGL canvas viewport (supports multi-touch on mobile!)
  const handleLookDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (editingHudRef.current || phaseRef.current !== 'playing') return;
    if (lookPtrRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    if (e.pointerType === 'mouse' && e.button === 0) requestLock(e.currentTarget);
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPtrRef.current = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY };
  };

  const handleLookMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (document.pointerLockElement) return;
    const lp = lookPtrRef.current;
    if (!lp || lp.id !== e.pointerId) return;
    const rawDx = e.clientX - lp.lastX;
    const rawDy = e.clientY - lp.lastY;
    lp.lastX = e.clientX;
    lp.lastY = e.clientY;
    const { dx, dy } = mapScreenDeltaToLandscape(rawDx, rawDy);
    const sens = e.pointerType === 'touch' ? 0.0068 : 0.0052;
    camYawRef.current -= dx * sens;
    camPitchRef.current = Math.max(-0.34, Math.min(0.84, camPitchRef.current + dy * sens * 0.85));
  };

  const handleLookEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (lookPtrRef.current && lookPtrRef.current.id === e.pointerId) {
      lookPtrRef.current = null;
    }
  };

  // Mobile virtual circular joystick handlers
  const handleJoyDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (editingHudRef.current) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const ox = rect.left + rect.width / 2;
    const oy = rect.top + rect.height / 2;
    joyPtrRef.current = { id: e.pointerId, originX: ox, originY: oy };
    const { dx, dy } = mapScreenDeltaToLandscape(e.clientX - ox, e.clientY - oy);
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, JOYSTICK_MAX_PX);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    joyVecRef.current = {
      forward: -ky / JOYSTICK_MAX_PX,
      right: kx / JOYSTICK_MAX_PX,
    };
    setJoyKnob({ x: kx, y: ky, active: true });
  };

  const handleJoyMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const jp = joyPtrRef.current;
    if (!jp || jp.id !== e.pointerId) return;
    e.stopPropagation();
    const { dx, dy } = mapScreenDeltaToLandscape(e.clientX - jp.originX, e.clientY - jp.originY);
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, JOYSTICK_MAX_PX);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    joyVecRef.current = {
      forward: -ky / JOYSTICK_MAX_PX,
      right: kx / JOYSTICK_MAX_PX,
    };
    setJoyKnob({ x: kx, y: ky, active: true });
  };

  const handleJoyEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joyPtrRef.current && joyPtrRef.current.id === e.pointerId) {
      joyPtrRef.current = null;
      joyVecRef.current = { forward: 0, right: 0 };
      setJoyKnob({ x: 0, y: 0, active: false });
    }
  };

  // Main 3D Three.js WebGL Engine & Free Fire Behind-Player Camera Loop
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSw = detectSoftwareGl();
    const profile = getQualityProfile(graphics.quality);
    const useShadows = profile.shadows && !isSw;
    const useBloom = profile.bloom && !isSw;

    const renderer = new THREE.WebGLRenderer({
      antialias: profile.antialias && !isSw,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setPixelRatio(
      isSw ? 1 : Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio)
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.shadowMap.enabled = useShadows;
    if (useShadows) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(new THREE.Color(level.palette.fogHex), 0.011);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const sunDir = new THREE.Vector3(0.45, 0.28, -0.85).normalize();
    const sky = createSkyDome(level.palette.skyStops, sunDir);
    scene.add(sky.mesh);

    const arena = arenaRef.current;
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.12, 320);

    // Initialize camera behind player facing forward down the rooftop (+X)
    const initCam = computeThirdPersonCamera(
      playerRef.current,
      camYawRef.current,
      camPitchRef.current,
      arena.platforms,
      0
    );
    camera.position.set(initCam.camX, initCam.camY, initCam.camZ);
    camera.lookAt(initCam.lookX, initCam.lookY, initCam.lookZ);

    // Golden-hour key light + cool dusk hemisphere + cyan rim accent
    const hemi = new THREE.HemisphereLight(
      new THREE.Color(level.palette.hemiSkyHex),
      new THREE.Color(level.palette.hemiGroundHex),
      0.92
    );
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(new THREE.Color(level.palette.keyHex), 2.4);
    keyLight.position.set(18, 28, 22);
    if (useShadows) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 96;
      keyLight.shadow.camera.left = -28;
      keyLight.shadow.camera.right = 28;
      keyLight.shadow.camera.top = 24;
      keyLight.shadow.camera.bottom = -20;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.03;
    }
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.0);
    rimLight.position.set(-16, 14, -18);
    scene.add(rimLight);

    const maxAniso = isSw ? 1 : Math.min(profile.anisotropy, renderer.capabilities.getMaxAnisotropy());
    const textures = createGameTextures(maxAniso, profile.textureSize, profile.normalMaps);
    const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
    const track = <T extends THREE.BufferGeometry | THREE.Material>(d: T): T => {
      disposables.push(d);
      return d;
    };

    // Full 360° Moroccan Medina skyline surrounding both ±Z sides and both ends
    const skyline = buildArenaSkyline3D(arena, level.palette, textures, profile.propDensity);
    disposables.push(...skyline.disposables);
    scene.add(skyline.group);

    // Build wide 3D Rooftop Platforms
    const platformVisuals = new Map<string, { group: THREE.Group; coreMat: THREE.MeshStandardMaterial }>();
    for (const p of arena.platforms) {
      const built = buildPlatformMesh3D(p, textures, profile.propDensity);
      disposables.push(...built.disposables);
      scene.add(built.group);
      platformVisuals.set(p.id, { group: built.group, coreMat: built.coreMat });
    }

    // Build 3D Hazard Zones
    for (const hz of arena.hazardZones) {
      const built = buildHazardZoneMesh3D(hz, textures);
      disposables.push(...built.disposables);
      scene.add(built.group);
    }

    // Build 3D Patrol Hazards & Spinners
    const hazardVisuals = new Map<string, { group: THREE.Group; mat: THREE.MeshStandardMaterial }>();
    for (const h of arena.hazards) {
      const built = buildPatrolHazardMesh3D(h, textures);
      disposables.push(...built.disposables);
      scene.add(built.group);
      hazardVisuals.set(h.id, { group: built.group, mat: built.mat });
    }

    // Build Sculpted Golden Brass Echo Beacons
    const echoVisuals = new Map<string, THREE.Group>();
    const echoDisposers: Array<() => void> = [];
    for (const e of arena.echoes) {
      const built = buildEchoBeacon();
      built.group.position.set(e.x, e.y, e.z);
      scene.add(built.group);
      echoVisuals.set(e.id, built.group);
      echoDisposers.push(built.dispose);
    }

    // Build Checkpoint Beacons
    const cpVisuals = new Map<string, { mat: THREE.MeshStandardMaterial; beam: THREE.Mesh }>();
    const cpPoleGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8));
    const cpPoleMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 }));
    const cpBeamGeo = track(new THREE.CylinderGeometry(0.09, 0.18, 5.4, 10));
    for (const cp of arena.checkpoints) {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(cpPoleGeo, cpPoleMat);
      pole.position.y = 1.2;
      const mat = track(
        new THREE.MeshStandardMaterial({
          color: 0x64748b,
          emissive: new THREE.Color(0x0ea5e9),
          emissiveIntensity: 0.2,
          transparent: true,
          opacity: 0.45,
        })
      );
      const beam = new THREE.Mesh(cpBeamGeo, mat);
      beam.position.y = 2.7;
      g.add(pole, beam);
      g.position.set(cp.x, cp.y, cp.z - 2.6);
      scene.add(g);
      cpVisuals.set(cp.id, { mat, beam });
    }

    // Build Local Runner Rig
    let localRig: RunnerRig = buildRunnerRig(selectedCharRef.current, true, textures);
    scene.add(localRig.group);

    // Remote Squadmate Rigs + Name Sprites
    const remoteRigs = new Map<string, RemoteRigEntry>();

    // World-space Radio Ping Beacons
    const pingVisuals = new Map<string, THREE.Mesh>();
    const pingGeo = track(new THREE.CylinderGeometry(0.2, 0.52, 5.6, 12, 1, true));
    const pingMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      })
    );

    // 3D Particle Pool (in world meters)
    const pGeo = track(new THREE.OctahedronGeometry(0.11, 0));
    const particles: BurstParticle[] = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const mat = track(new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
      const mesh = new THREE.Mesh(pGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      particles.push({ mesh, active: false, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5 });
    }

    const emitParticles = (wx: number, wy: number, wz: number, colorHex: number, count: number) => {
      let spawned = 0;
      for (const pt of particles) {
        if (pt.active) continue;
        pt.active = true;
        pt.mesh.visible = true;
        pt.mesh.position.set(wx, wy, wz);
        (pt.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.6 + Math.random() * 4.8;
        pt.vx = Math.cos(angle) * speed;
        pt.vy = 1.4 + Math.random() * 3.8;
        pt.vz = Math.sin(angle) * speed;
        pt.life = 0.28 + Math.random() * 0.28;
        pt.maxLife = pt.life;
        spawned++;
        if (spawned >= count) break;
      }
    };

    // Optional subtle bloom pass on High preset (real GPUs only)
    let composer: EffectComposer | null = null;
    if (useBloom) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight)),
        0.22,
        0.38,
        0.88
      );
      composer.addPass(bloomPass);
    }

    const resize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      if (composer) composer.setSize(w, h);
    };
    resize();
    window.addEventListener('resize', resize);

    let lost = false;
    const onLost = (e: Event) => {
      e.preventDefault();
      lost = true;
    };
    const onRestored = () => {
      lost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const pacer = createFramePacer(renderer.getContext(), isSw, fpsCapRef.current);
    pacerRef.current = pacer;
    let last = performance.now();
    let active = true;
    let camX = initCam.camX;
    let camY = initCam.camY;
    let camZ = initCam.camZ;
    let lookX = initCam.lookX;
    let lookY = initCam.lookY;
    let lookZ = initCam.lookZ;
    let camFov = 60;
    let prevOnGround = true;
    let prevVy = 0;
    let rollTimer = 0;

    const tick = () => {
      if (!active) return;
      const now = performance.now();
      const dt = clampDt3D((now - last) / 1000);
      last = now;
      const activeArena = arenaRef.current;

      // Rebuild local rig if user switched runner character
      if (localRig.characterId !== selectedCharRef.current) {
        scene.remove(localRig.group);
        localRig.dispose();
        localRig = buildRunnerRig(selectedCharRef.current, true, textures);
        scene.add(localRig.group);
      }

      let currentPushTargetId: string | null = null;
      let currentPushTargetName: string | null = null;

      if (phaseRef.current === 'playing') {
        if (edgesRef.current.pushPressed) {
          edgesRef.current.pushPressed = false;
          performPush();
        }

        if (hitstopRef.current > 0) {
          hitstopRef.current -= dt;
        } else {
          elapsedRef.current += dt;
          timeRemainingRef.current = Math.max(0, timeRemainingRef.current - dt);

          updatePlatforms3D(activeArena.platforms, elapsedRef.current);
          updateHazards3D(activeArena.hazards, elapsedRef.current);

          const keyFwd = (heldRef.current.forward ? 1 : 0) - (heldRef.current.backward ? 1 : 0);
          const keyRight = (heldRef.current.right ? 1 : 0) - (heldRef.current.left ? 1 : 0);
          const moveForward = Math.max(-1, Math.min(1, keyFwd + joyVecRef.current.forward));
          const moveRight = Math.max(-1, Math.min(1, keyRight + joyVecRef.current.right));

          const input: Input3DSnapshot = {
            moveForward,
            moveRight,
            camYaw: camYawRef.current,
            jumpHeld: heldRef.current.jump,
            jumpJustPressed: edgesRef.current.jumpPressed,
            jumpJustReleased: edgesRef.current.jumpReleased,
            dashJustPressed: edgesRef.current.dashPressed,
          };
          edgesRef.current.jumpPressed = false;
          edgesRef.current.jumpReleased = false;
          edgesRef.current.dashPressed = false;

          const p = playerRef.current;
          const res = stepPlayer3D(
            p,
            input,
            activeArena,
            dt,
            elapsedRef.current,
            timeRemainingRef.current
          );

          if (res.jumped) {
            zanqaAudio.jump(false);
            emitParticles(p.x, p.y + 0.1, p.z, 0xffe4c4, 6);
          }
          if (res.doubleJumped) {
            zanqaAudio.jump(true);
            emitParticles(p.x, p.y + 0.1, p.z, 0x38bdf8, 8);
          }
          if (res.bounced) {
            zanqaAudio.bounce();
            emitParticles(p.x, p.y + 0.1, p.z, 0xf43f5e, 10);
          }
          if (res.dashed) {
            zanqaAudio.dash();
            emitParticles(p.x, p.y + 0.9, p.z, 0x38bdf8, 9);
          }
          if (res.collectedEchoIds.length > 0) {
            zanqaAudio.echo(p.comboCount);
            for (const eid of res.collectedEchoIds) {
              if (squadRef.current.roomCode) squadRef.current.sendEchoCollected(eid);
            }
            emitParticles(p.x, p.y + 1.0, p.z, 0xfbbf24, 14);
          }
          if (res.activatedCheckpointIds.length > 0) {
            zanqaAudio.checkpoint();
            showBanner('CHECKPOINT', 1.4);
            emitParticles(p.x, p.y + 1.0, p.z, 0x38bdf8, 12);
          }
          if (res.damaged || res.fellInVoid) {
            zanqaAudio.hurt();
            shakeRef.current = 0.44;
            hitstopRef.current = 0.045;
            emitParticles(p.x, p.y + 1.0, p.z, 0xf43f5e, 12);
          }

          if (res.gameStateChange === 'victory' || res.gameStateChange === 'defeat') {
            const won = res.gameStateChange === 'victory';
            if (won) zanqaAudio.victory();
            else zanqaAudio.defeat();
            const collected = activeArena.echoes.filter((e) => e.collected).length;
            const stars = won ? computeLevelStars(collected, activeArena.echoes.length, p.hp) : 0;
            const nextBest = computeBestScore(readBestScore(level.id), p.score);
            writeBestScore(level.id, nextBest);
            setBestScore(nextBest);
            const clearTime = elapsedRef.current;
            const beatPar = won && clearTime <= level.parTime;
            onLevelCompleteRef.current(level.id, p.score, stars, won, clearTime);
            setHud((prev) => ({
              ...prev,
              hp: p.hp,
              maxHp: p.maxHp,
              echoes: collected,
              totalEchoes: activeArena.echoes.length,
              checkpointsDone: activeArena.checkpoints.filter((c) => c.activated).length,
              totalCheckpoints: activeArena.checkpoints.length,
              momentum: p.momentum,
              score: p.score,
              bestScore: nextBest,
              timeRemaining: timeRemainingRef.current,
              elapsed: clearTime,
              clearTime,
              earnedStars: stars,
              beatPar,
              bannerText: null,
            }));
            setPhase(res.gameStateChange);
          }

          // Stream real-time 3D movement immediately on state transitions OR at 30Hz active / 120ms idle
          if (squadRef.current.roomCode) {
            const speedMag = Math.hypot(p.vx, p.vz);
            const stateChanged =
              p.animState !== lastSentAnimRef.current ||
              p.onGround !== lastSentGroundRef.current ||
              res.jumped ||
              res.doubleJumped ||
              res.dashed ||
              res.landed ||
              res.bounced ||
              res.recoveredFromKnockdown ||
              (speedMag < 0.25 && lastSentSpeedMagRef.current >= 0.25);
            const intervalMs = speedMag > 0.2 || !p.onGround || p.knockdownTimer > 0 ? 33 : 120;
            if (stateChanged || now - lastMoveSendRef.current >= intervalMs) {
              sendImmediateMove3D();
            }
          }
        }

        // Banner timer
        if (bannerRef.current) {
          bannerRef.current.timer -= dt;
          if (bannerRef.current.timer <= 0) bannerRef.current = null;
        }

        // Drain queued external bursts
        if (pendingBurstsRef.current.length > 0) {
          for (const b of pendingBurstsRef.current) {
            emitParticles(b.x, b.y, b.z, b.color, b.count);
          }
          pendingBurstsRef.current.length = 0;
        }

        // Update particles
        for (const pt of particles) {
          if (!pt.active) continue;
          pt.life -= dt;
          if (pt.life <= 0) {
            pt.active = false;
            pt.mesh.visible = false;
            continue;
          }
          pt.vy -= 12 * dt;
          pt.mesh.position.x += pt.vx * dt;
          pt.mesh.position.y += pt.vy * dt;
          pt.mesh.position.z += pt.vz * dt;
          const s = Math.max(0.1, pt.life / pt.maxLife);
          pt.mesh.scale.setScalar(s);
        }
      }

      // Sync moving & vanishing 3D platforms
      for (const p of activeArena.platforms) {
        const vis = platformVisuals.get(p.id);
        if (!vis) continue;
        vis.group.position.set(p.x, p.y, p.z);
        if (p.vanish) {
          const vs = getPlatform3DVanishState(p, elapsedRef.current);
          if (vs === 0) {
            vis.group.visible = true;
            vis.coreMat.opacity = 1;
            vis.coreMat.emissiveIntensity = 0.25;
          } else if (vs === 1) {
            vis.group.visible = true;
            const blink = Math.sin(elapsedRef.current * 24) > 0 ? 0.92 : 0.35;
            vis.coreMat.opacity = blink;
            vis.coreMat.emissiveIntensity = 0.85;
          } else {
            vis.group.visible = false;
          }
        }
      }

      // Sync 3D hazards
      for (const h of activeArena.hazards) {
        const vis = hazardVisuals.get(h.id);
        if (!vis) continue;
        vis.group.position.set(h.x, h.y, h.z);
        if (h.kind === 'spinner') {
          vis.group.rotation.z = -(h.angle ?? 0);
        } else if (h.kind === 'pulse') {
          const activePulse = isPulseHazard3DActive(h, elapsedRef.current);
          vis.group.scale.setScalar(activePulse ? 1.15 : 0.55);
          vis.mat.emissiveIntensity = activePulse ? 1.6 : 0.25;
        } else {
          vis.group.rotation.y = elapsedRef.current * 2.2;
        }
      }

      // Sync echoes
      for (const e of activeArena.echoes) {
        const g = echoVisuals.get(e.id);
        if (!g) continue;
        g.visible = !e.collected;
        if (!e.collected) {
          g.rotation.y = elapsedRef.current * 2.0 + e.x * 0.1;
          g.position.set(e.x, e.y + Math.sin(elapsedRef.current * 3 + e.x * 0.2) * 0.22, e.z);
        }
      }

      // Sync checkpoints
      for (const cp of activeArena.checkpoints) {
        const vis = cpVisuals.get(cp.id);
        if (!vis) continue;
        vis.mat.color.setHex(cp.activated ? 0x38bdf8 : 0x64748b);
        vis.mat.emissiveIntensity = cp.activated ? 1.25 : 0.18;
        vis.mat.opacity = cp.activated ? 0.58 : 0.22;
      }

      // Sync local runner rig (full 360° yaw + push + knockdown + getup)
      const p = playerRef.current;
      if (!prevOnGround && p.onGround && prevVy < -11 && Math.hypot(p.vx, p.vz) > 2.5 && p.knockdownTimer <= 0) {
        rollTimer = 0.34;
        emitParticles(p.x, p.y + 0.1, p.z, 0xffe4c4, 6);
      }
      if (rollTimer > 0) rollTimer = Math.max(0, rollTimer - dt);
      prevOnGround = p.onGround;
      prevVy = p.vy;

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
          pushTimer: p.pushTimer,
          knockdownTimer: p.knockdownTimer,
          getupTimer: p.getupTimer,
          runCycle: p.runCycle,
          wallSlideSide: 0,
          vaultTimer: 0,
          dashTimer: p.dashTimer,
          rollTimer,
          scaleX: p.scaleX,
          scaleY: p.scaleY,
          speakingLevel: micRef.current.level,
          time: elapsedRef.current,
        },
        dt
      );

      // Sync remote squadmates directly from low-latency mutable ref (zero React rerenders!)
      const seenRemote = new Set<string>();
      const localUid = squadRef.current.memberId;
      const memberById = new Map<string, RoomMember>();
      for (const m of squadRef.current.members) {
        memberById.set(m.id, m);
      }
      const remoteStates = squadRef.current.remoteStatesRef.current;
      const pushCandidates: RemoteTargetCandidate[] = [];

      for (const [id, pkt] of remoteStates.entries()) {
        if (id === localUid) continue;
        seenRemote.add(id);
        let interp = remoteInterpRef.current.get(id);
        if (!interp) {
          interp = createRemoteInterpolator(id);
          remoteInterpRef.current.set(id, interp);
        }
        // Only apply packet when timestamp/seq changed
        if (pkt.ts !== interp.lastPacketAt || pkt.pushSeq > interp.pushSeq) {
          applyRemotePacket(interp, pkt, now);
        }
        stepRemoteInterpolator(interp, dt, now);

        const meta = memberById.get(id);
        const charId = (pkt.character ?? meta?.character ?? 'youssef') as CharacterId;
        const dispName = meta?.name || pkt.name || 'RUNNER';
        const chDef = getCharacterById(charId);

        let entry = remoteRigs.get(id);
        if (!entry || entry.rig.characterId !== charId) {
          if (entry) {
            scene.remove(entry.rig.group);
            entry.rig.dispose();
            entry.label.dispose();
          }
          const rig = buildRunnerRig(charId, false, textures);
          const label = buildRunnerNameLabel(dispName, chDef.accentColor);
          rig.group.add(label.sprite);
          scene.add(rig.group);
          entry = { rig, label, labelName: dispName };
          remoteRigs.set(id, entry);
        } else if (entry.labelName !== dispName) {
          entry.rig.group.remove(entry.label.sprite);
          entry.label.dispose();
          entry.label = buildRunnerNameLabel(dispName, chDef.accentColor);
          entry.labelName = dispName;
          entry.rig.group.add(entry.label.sprite);
        }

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
            animState:
              interp.knockedDown || interp.knockdownTimer > 0
                ? 'knockdown'
                : interp.getupTimer > 0
                  ? 'getup'
                  : interp.pushAnimTimer > 0
                    ? 'push'
                    : interp.animState,
            pushTimer: interp.pushAnimTimer,
            knockdownTimer: interp.knockdownTimer,
            getupTimer: interp.getupTimer,
            runCycle: interp.runCycle,
            wallSlideSide: 0,
            vaultTimer: 0,
            dashTimer: interp.animState === 'dash' ? 0.1 : 0,
            rollTimer: 0,
            scaleX: 1,
            scaleY: 1,
            speakingLevel: meta?.speakingLevel ?? 0,
            time: elapsedRef.current,
          },
          dt
        );

        pushCandidates.push({
          id,
          x: interp.x,
          y: interp.y,
          z: interp.z,
          knockedDown: interp.knockedDown,
        });
      }

      for (const [id, entry] of remoteRigs.entries()) {
        if (!seenRemote.has(id)) {
          scene.remove(entry.rig.group);
          entry.rig.dispose();
          entry.label.dispose();
          remoteRigs.delete(id);
          remoteInterpRef.current.delete(id);
        }
      }

      // Highlight nearest friend within Push range with coral target-lock ring!
      const lockMatch = findPushTarget(p, pushCandidates);
      if (lockMatch) {
        currentPushTargetId = lockMatch.id;
        currentPushTargetName =
          memberById.get(lockMatch.id)?.name || remoteStates.get(lockMatch.id)?.name || 'RUNNER';
      }
      for (const [id, entry] of remoteRigs.entries()) {
        setRunnerTargetLock(entry.rig, id === currentPushTargetId, elapsedRef.current);
      }

      // Sync world-space pings
      const activePings = squadRef.current.pings as RoomPing[];
      const seenPings = new Set<string>();
      for (const ping of activePings) {
        seenPings.add(ping.id);
        let m = pingVisuals.get(ping.id);
        if (!m) {
          m = new THREE.Mesh(pingGeo, pingMat);
          pingVisuals.set(ping.id, m);
          scene.add(m);
        }
        m.position.set(ping.x / 40, (760 - ping.y) / 40 + 2.4, ping.z ?? 0);
      }
      for (const [pid, m] of pingVisuals.entries()) {
        if (!seenPings.has(pid)) {
          scene.remove(m);
          pingVisuals.delete(pid);
        }
      }

      // Throttled HUD snapshot update (never 60Hz React spam!)
      if (now - lastHudSyncRef.current >= 85) {
        lastHudSyncRef.current = now;
        setHud((prev) => ({
          ...prev,
          hp: p.hp,
          echoes: activeArena.echoes.filter((e) => e.collected).length,
          checkpointsDone: activeArena.checkpoints.filter((c) => c.activated).length,
          momentum: p.momentum,
          score: p.score,
          timeRemaining: timeRemainingRef.current,
          elapsed: elapsedRef.current,
          bannerText: bannerRef.current?.text ?? null,
          pushCooldown: p.pushCooldown,
          inPushRange: Boolean(currentPushTargetId),
          pushTargetName: currentPushTargetName,
          knockedDown: p.knockdownTimer > 0,
          remoteCount: seenRemote.size,
          animState: p.animState,
          px: p.x,
          py: p.y,
          pz: p.z,
          camYaw: camYawRef.current,
        }));
      }

      // Switch seamlessly between Chase (behind player) and Side-view profile cameras
      const isPortrait = camera.aspect < 1;
      const desiredCam =
        cameraModeRef.current === 'side'
          ? computeSideViewCamera(
              p,
              camYawRef.current,
              activeArena.platforms,
              elapsedRef.current,
              isPortrait ? 9.2 : 7.6,
              1.9,
              1.4
            )
          : computeThirdPersonCamera(
              p,
              camYawRef.current,
              camPitchRef.current,
              activeArena.platforms,
              elapsedRef.current,
              isPortrait ? 6.4 : 5.3,
              isPortrait ? 0.55 : 0.85,
              1.52
            );
      const camDamp = 14;
      camX = THREE.MathUtils.damp(camX, desiredCam.camX, camDamp, dt || 0.016);
      camY = THREE.MathUtils.damp(camY, desiredCam.camY, camDamp, dt || 0.016);
      camZ = THREE.MathUtils.damp(camZ, desiredCam.camZ, camDamp, dt || 0.016);
      lookX = THREE.MathUtils.damp(lookX, desiredCam.lookX, 18, dt || 0.016);
      lookY = THREE.MathUtils.damp(lookY, desiredCam.lookY, 18, dt || 0.016);
      lookZ = THREE.MathUtils.damp(lookZ, desiredCam.lookZ, 18, dt || 0.016);

      const targetFov = p.dashTimer > 0 ? 68 : p.knockdownTimer > 0 ? 65 : 60 + p.momentum * 4;
      camFov = THREE.MathUtils.damp(camFov, targetFov, 8, dt || 0.016);
      if (Math.abs(camera.fov - camFov) > 0.05) {
        camera.fov = camFov;
        camera.updateProjectionMatrix();
      }

      let sx = 0;
      let sy = 0;
      if (shakeRef.current > 0) {
        shakeRef.current = Math.max(0, shakeRef.current - dt * 2.8);
        sx = (Math.random() - 0.5) * shakeRef.current;
        sy = (Math.random() - 0.5) * shakeRef.current;
      }

      camera.position.set(camX + sx, camY + sy, camZ);
      camera.lookAt(lookX, lookY, lookZ);

      keyLight.position.set(p.x + 14, p.y + 22, p.z + 18);
      keyLight.target.position.set(p.x, p.y, p.z);
      keyLight.target.updateMatrixWorld();
      sky.mesh.position.copy(camera.position);

      if (!lost) {
        if (composer) composer.render();
        else renderer.render(scene, camera);
      }

      if (phaseRef.current === 'playing' || !isSw) {
        pacer.scheduleNext(tick);
      } else {
        window.setTimeout(() => {
          if (active) pacer.scheduleNext(tick);
        }, 120);
      }
    };

    pacer.scheduleNext(tick);

    return () => {
      active = false;
      pacer.cancel();
      pacerRef.current = null;
      window.removeEventListener('resize', resize);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      localRig.dispose();
      for (const entry of remoteRigs.values()) {
        entry.rig.dispose();
        entry.label.dispose();
      }
      remoteRigs.clear();
      remoteInterpRef.current.clear();
      for (const disp of echoDisposers) disp();
      for (const d of disposables) d.dispose();
      sky.dispose();
      textures.dispose();
      envTarget.dispose();
      if (composer) composer.dispose();
      renderer.dispose();
    };
  }, [level, graphics.quality, performPush, sendImmediateMove3D, showBanner]);

  // HUD Layout editor helpers
  const updateSelectedButton = useCallback(
    (patch: Partial<HudButtonConfig>) => {
      setHudLayout((prev) => {
        const next: HudLayoutState = {
          ...prev,
          buttons: {
            ...prev.buttons,
            [selectedHudBtn]: { ...prev.buttons[selectedHudBtn], ...patch },
          },
        };
        saveHudLayout(next);
        return next;
      });
    },
    [selectedHudBtn]
  );

  const handleDragStart = (id: HudButtonId, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!editingHud || hudLayout.locked) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedHudBtn(id);
    const btn = hudLayout.buttons[id];
    dragRef.current = {
      id,
      startX: e.clientX,
      startY: e.clientY,
      origXPct: btn.xPct,
      origYPct: btn.yPct,
    };
  };

  const handleDragMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || !editingHud) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const nextX = Math.max(4, Math.min(96, drag.origXPct + ((e.clientX - drag.startX) / w) * 100));
    const nextY = Math.max(5, Math.min(95, drag.origYPct + ((e.clientY - drag.startY) / h) * 100));
    setHudLayout((prev) => ({
      ...prev,
      buttons: {
        ...prev.buttons,
        [drag.id]: { ...prev.buttons[drag.id], xPct: nextX, yPct: nextY },
      },
    }));
  };

  const handleDragEnd = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setHudLayout((prev) => {
      saveHudLayout(prev);
      return prev;
    });
  };

  const getCustomBtnStyle = (id: HudButtonId) => {
    const cfg = hudLayout.buttons[id];
    const utilOrder: Partial<Record<HudButtonId, number>> = {
      pause: 0,
      audio: 1,
      mic: 2,
      ping: 3,
    };
    const isDefaultTopUtil =
      vw < 640 && id in utilOrder && Math.abs(cfg.yPct - 5.5) < 0.6 && cfg.xPct >= 78;

    if (isDefaultTopUtil) {
      const idx = utilOrder[id] ?? 0;
      return {
        left: `calc(100vw - ${28 + idx * 42}px)`,
        top: '30px',
        opacity: cfg.opacity,
        transform: `translate(-50%, -50%) scale(${cfg.scale})`,
      };
    }

    return {
      left: `${cfg.xPct}%`,
      top: `${cfg.yPct}%`,
      opacity: cfg.opacity,
      transform: `translate(-50%, -50%) scale(${cfg.scale})`,
    };
  };

  const editRingClass = (id: HudButtonId) =>
    editingHud
      ? selectedHudBtn === id
        ? 'ring-2 ring-[var(--color-sunset-gold)] cursor-move'
        : 'ring-1 ring-white/40 cursor-move'
      : '';

  const showTouchControls = editingHud || hudLayout.showTouchOnDesktop;
  const pushOnCooldown = hud.pushCooldown > 0.02;
  const pushCdRatio = Math.min(1, hud.pushCooldown / PUSH_COOLDOWN_3D);
  const hasNextLevel = Boolean(onNextLevel && level.index < LEVELS.length - 1);

  return (
    <LandscapeGuard>
      <div
      className="fixed inset-0 z-50 bg-[#130f21] overflow-hidden select-none"
      data-testid="game-viewport"
      data-player-x={hud.px.toFixed(2)}
      data-player-y={hud.py.toFixed(2)}
      data-player-z={hud.pz.toFixed(2)}
      data-cam-yaw={hud.camYaw.toFixed(3)}
      data-anim-state={hud.animState}
      data-push-ready={!pushOnCooldown ? 'true' : 'false'}
      data-in-push-range={hud.inPushRange ? 'true' : 'false'}
      data-ws-connected={squad.wsConnected ? 'true' : 'false'}
      data-remote-count={String(hud.remoteCount)}
    >
      {/* Isolated 3D WebGL mount with Free Fire drag-to-look orbit */}
      <div
        ref={mountRef}
        data-testid="game-canvas"
        className="w-full h-full block touch-none cursor-grab active:cursor-grabbing"
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookEnd}
        onPointerCancel={handleLookEnd}
      />

      {/* Minimal Center TPS Aim Reticle Dot */}
      {phase === 'playing' && !editingHud && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-2 h-2 rounded-full border transition-transform duration-100 ${
            hud.inPushRange
              ? 'scale-150 border-[#ff5a3c] bg-[#ff5a3c]/60'
              : 'border-white/80 bg-white/30'
          }`}
        />
      )}

      {finePointer && phase === 'playing' && (
        <div className="pointer-events-none fixed bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/15 bg-black/55 px-3.5 py-1.5 text-[10px] font-bold tracking-wider text-white/85 backdrop-blur-sm whitespace-nowrap">
          {pointerLocked
            ? 'MOUSE AIM LOCKED · ESC TO RELEASE'
            : 'PC · CLICK VIEW OR PRESS L: MOUSE AIM · WASD / ARROWS MOVE · SPACE JUMP'}
        </div>
      )}

      {/* Top-Left Compact HUD */}
      <div className="pointer-events-none fixed top-3 left-3 sm:top-4 sm:left-4 md:top-5 md:left-5 flex items-center gap-1.5 sm:gap-2 z-20">
        <div className="hud-surface rounded-xl px-2.5 py-1.5 sm:px-4 sm:py-2 flex items-center gap-2.5 sm:gap-4">
          <div className="flex items-center gap-1" aria-label={`Vitality ${hud.hp} of ${hud.maxHp}`}>
            {Array.from({ length: hud.maxHp }, (_, idx) => (
              <span
                key={idx}
                className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-sm border border-[#120b1f]"
                style={{
                  backgroundColor: idx < hud.hp ? '#F43F5E' : 'rgba(255,255,255,0.14)',
                }}
              />
            ))}
          </div>

          <div className="h-5 w-px bg-[var(--color-dusk-line)]" aria-hidden="true" />

          <p
            data-testid="hud-echoes"
            className="font-mono-tabular text-sm sm:text-lg font-bold leading-none text-[var(--color-sunset-amber)]"
          >
            {hud.echoes}/{hud.totalEchoes}
          </p>

          <div className="h-5 w-px bg-[var(--color-dusk-line)] hidden sm:block" aria-hidden="true" />

          <p
            data-testid="hud-timer"
            className="hidden sm:block font-mono-tabular text-lg font-bold leading-none text-[var(--color-sand-cream)]"
          >
            {formatTimer(hud.timeRemaining)}
          </p>
        </div>

        <button
          type="button"
          tabIndex={-1}
          data-testid="open-hud-editor"
          onClick={(e) => {
            e.currentTarget.blur();
            openHudEditor();
          }}
          aria-label="Customize HUD and controls"
          title="Controls"
          className="pointer-events-auto hud-surface w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-[var(--color-sand-cream)] hover:bg-[#2a2247] transition-colors"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>

        <button
          type="button"
          tabIndex={-1}
          data-testid="parkour-fullscreen-toggle"
          onClick={(e) => {
            e.currentTarget.blur();
            toggleFullscreen();
          }}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          aria-pressed={isFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          className="pointer-events-auto hud-surface w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-[#38bdf8] hover:bg-[#2a2247] transition-colors"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Transient Parkour / Push Banner */}
      {hud.bannerText && phase === 'playing' && (
        <div
          className={`pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-20 hud-surface px-4 py-1.5 rounded-lg text-xs font-mono-tabular font-bold tracking-wider uppercase ${
            hud.knockedDown ? 'text-[#fb7185] border border-[#fb7185]/40' : 'text-[var(--color-neon-cyan)]'
          }`}
        >
          {hud.bannerText}
        </div>
      )}

      {/* Non-blocking voice error or autoplay unlock banner */}
      {!editingHud && (voice.autoplayBlocked || mic.error || voice.error) && (
        <div className="pointer-events-auto fixed top-20 left-1/2 -translate-x-1/2 z-30 max-w-md w-[min(92vw,420px)] hud-surface rounded-xl px-4 py-2.5 flex items-center gap-3 text-xs text-[var(--color-sand-cream)] border border-[#f43f5e]/40">
          <div className="min-w-0 flex-1">
            <p className="font-mono-tabular text-[10px] font-bold tracking-wider text-[#fb7185]">
              {voice.autoplayBlocked ? 'AUTOPLAY_BLOCKED' : mic.errorCode || voice.errorCode}
            </p>
            <p className="text-[11px] text-[var(--color-sand-muted)] leading-snug">
              {voice.autoplayBlocked ? 'Tap Enable Audio to hear squadmates.' : mic.error || voice.error}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              try {
                if (voice.autoplayBlocked) voice.unlockAudio();
                else if (voice.errorCode === 'ICE_FAILED') voice.reconnectPeers();
                else {
                  voice.unlockAudio();
                  void mic.startMic().catch(() => {});
                }
              } catch {
                // never crash gameplay
              }
            }}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-[var(--color-neon-cyan)] text-[#082032] font-semibold text-[11px]"
          >
            {voice.autoplayBlocked ? 'Enable' : voice.errorCode === 'ICE_FAILED' ? 'Retry' : 'Mic'}
          </button>
        </div>
      )}

      {/* Minimal Bottom-Left Course Info (Desktop) */}
      {!editingHud && (
        <div
          className={`pointer-events-none fixed left-4 md:left-5 z-10 hidden sm:flex items-center gap-2.5 hud-surface rounded-lg px-3 py-1.5 text-xs text-[var(--color-sand-cream)] ${
            hudLayout.showTouchOnDesktop ? 'bottom-28' : 'bottom-4 md:bottom-5'
          }`}
        >
          <span className="font-semibold text-[var(--color-sunset-amber)]">
            L{level.index + 1} · {level.name}
          </span>
          <span aria-hidden="true" className="text-[var(--color-sand-dim)]">·</span>
          <span className="font-mono-tabular text-[var(--color-neon-cyan)]">
            CP {hud.checkpointsDone}/{hud.totalCheckpoints}
          </span>
          <span aria-hidden="true" className="text-[var(--color-sand-dim)]">·</span>
          <span className="font-mono-tabular text-[var(--color-sand-dim)] inline-flex items-center gap-1">
            <Clock className="w-3 h-3" aria-hidden="true" />
            {formatTimer(level.parTime)}
          </span>
          {squad.roomCode && (
            <>
              <span aria-hidden="true" className="text-[var(--color-sand-dim)]">·</span>
              <span className="font-mono-tabular">
                {squad.roomCode} · {squad.roomShootFormat.toUpperCase()} ({squad.members.length}/{getMaxPlayersForFormat(squad.roomShootFormat)})
              </span>
            </>
          )}
          <span aria-hidden="true" className="text-[var(--color-sand-dim)] hidden lg:inline">·</span>
          <span className="font-mono-tabular text-[var(--color-sand-dim)] hidden lg:inline">
            WASD Move · Drag Look · F Push
          </span>
        </div>
      )}

      {/* Dedicated Parkour Camera View Switcher (Chase <-> Side Profile) */}
      {!editingHud && (
        <button
          type="button"
          tabIndex={-1}
          data-testid="parkour-camera-toggle"
          onClick={(e) => {
            e.stopPropagation();
            e.currentTarget.blur();
            toggleCameraMode();
          }}
          aria-label={cameraMode === 'chase' ? 'Switch to side camera (C)' : 'Switch to chase camera (C)'}
          title="Camera View (C)"
          className={`pointer-events-auto fixed top-14 left-3 sm:left-5 z-30 hud-surface h-9 px-3 rounded-lg inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase border transition-colors ${
            cameraMode === 'side'
              ? 'border-[#38bdf8] text-[#38bdf8] bg-[#0c2640]/90'
              : 'border-white/18 text-[var(--color-sand-cream)] hover:border-[#38bdf8]/60'
          }`}
        >
          <Camera className="w-3.5 h-3.5" />
          <span>{cameraMode === 'chase' ? 'Chase Cam' : 'Side Cam'}</span>
        </button>
      )}

      {/* Customizable Draggable Utility Controls */}
      <button
        type="button"
        tabIndex={-1}
        data-hud-btn="ping"
        style={getCustomBtnStyle('ping')}
        onPointerDown={(e) => handleDragStart('ping', e)}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onClick={(e) => {
          if (editingHud) return;
          e.currentTarget.blur();
          triggerPing();
        }}
        aria-label="Drop radio ping (E)"
        title="Ping (E)"
        className={`pointer-events-auto fixed z-30 hud-surface w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-[var(--color-neon-cyan)] hover:bg-[#2a2247] transition-colors touch-none ${editRingClass('ping')}`}
      >
        <Radio className="w-4 h-4" />
      </button>

      <button
        type="button"
        tabIndex={-1}
        data-hud-btn="mic"
        style={getCustomBtnStyle('mic')}
        onPointerDown={(e) => handleDragStart('mic', e)}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onClick={(e) => {
          e.stopPropagation();
          if (editingHud) return;
          e.currentTarget.blur();
          try {
            voice.unlockAudio();
            if (mic.active) mic.toggleMute();
            else void mic.startMic().catch(() => {});
          } catch {
            // Never allow voice errors to bounce player out of gameplay
          }
        }}
        aria-label="Toggle microphone (V)"
        title="Microphone (V)"
        className={`pointer-events-auto fixed z-30 hud-surface w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-[var(--color-sand-cream)] hover:bg-[#2a2247] transition-colors touch-none ${editRingClass('mic')}`}
      >
        {mic.active && !mic.muted && !mic.trackMuted ? (
          <Mic className="w-4 h-4 text-[var(--color-neon-cyan)]" />
        ) : (
          <MicOff
            className={`w-4 h-4 ${mic.errorCode || mic.trackMuted ? 'text-[#fb7185]' : 'text-[var(--color-sand-muted)]'}`}
          />
        )}
      </button>

      <button
        type="button"
        tabIndex={-1}
        data-hud-btn="audio"
        style={getCustomBtnStyle('audio')}
        onPointerDown={(e) => handleDragStart('audio', e)}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onClick={(e) => {
          if (editingHud) return;
          e.currentTarget.blur();
          toggleMute();
        }}
        aria-label={muted ? 'Unmute sound (M)' : 'Mute sound (M)'}
        title="Audio (M)"
        className={`pointer-events-auto fixed z-30 hud-surface w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-[var(--color-sand-cream)] hover:bg-[#2a2247] transition-colors touch-none ${editRingClass('audio')}`}
      >
        {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
      </button>

      <button
        type="button"
        tabIndex={-1}
        data-hud-btn="pause"
        style={getCustomBtnStyle('pause')}
        onPointerDown={(e) => handleDragStart('pause', e)}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onClick={(e) => {
          if (editingHud) return;
          e.currentTarget.blur();
          togglePause();
        }}
        aria-label="Pause game (P)"
        title="Pause (P)"
        className={`pointer-events-auto fixed z-30 hud-surface w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-[var(--color-sunset-amber)] hover:bg-[#2a2247] transition-colors touch-none ${editRingClass('pause')}`}
      >
        <Pause className="w-4 h-4" />
      </button>

      {/* PUSH ACTION BUTTON — ALWAYS visible on both desktop & mobile (Free Fire action slot) */}
      <button
        type="button"
        tabIndex={-1}
        data-testid="push-button"
        data-hud-btn="push"
        style={getCustomBtnStyle('push')}
        onPointerDown={(e) => {
          if (editingHud) {
            handleDragStart('push', e);
            return;
          }
          e.stopPropagation();
          edgesRef.current.pushPressed = true;
        }}
        onPointerMove={(e) => {
          if (editingHud) handleDragMove(e);
        }}
        onPointerUp={() => {
          if (editingHud) handleDragEnd();
        }}
        aria-label={hud.pushTargetName ? `Push ${hud.pushTargetName} (F)` : 'Push nearby player (F)'}
        title="Push (F)"
        className={`pointer-events-auto fixed z-30 w-16 h-16 sm:w-[76px] sm:h-[76px] rounded-2xl flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform touch-none overflow-hidden border-2 ${
          hud.inPushRange
            ? 'bg-[#e84a27] border-[#ffd166] text-white shadow-[0_0_24px_rgba(255,90,60,0.65)]'
            : 'bg-[#2a181f]/92 border-[#ff6b4a]/80 text-[#ffd2be] hover:bg-[#3a1f28] shadow-[0_8px_20px_rgba(0,0,0,0.4)]'
        } ${editRingClass('push')}`}
      >
        {/* Cooldown sweep curtain */}
        {pushOnCooldown && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/60"
            style={{ height: `${Math.round(pushCdRatio * 100)}%` }}
          />
        )}
        {/* Custom shove/impact SVG icon */}
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="relative z-10"
        >
          <path
            d="M4 12h9M10 7l5 5-5 5M18 5v14M20.5 8l-2 4 2 4"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="relative z-10 font-display text-[11px] font-bold leading-none tracking-wider uppercase">
          {pushOnCooldown
            ? `${hud.pushCooldown.toFixed(1)}s`
            : hud.inPushRange
              ? 'PUSH!'
              : 'PUSH'}
        </span>
        {!pushOnCooldown && (
          <span className="relative z-10 hidden sm:block font-mono-tabular text-[9px] leading-none opacity-80">
            [F]
          </span>
        )}
      </button>

      {/* Mobile / Touch Virtual Joystick + Jump + Dash Controls */}
      <div className={showTouchControls ? 'block' : 'sm:hidden'}>
        {/* Virtual 360° Thumbstick (bottom-left) */}
        <div
          data-testid="virtual-joystick"
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyEnd}
          onPointerCancel={handleJoyEnd}
          className="pointer-events-auto fixed bottom-6 left-6 z-30 w-28 h-28 rounded-full hud-surface border border-white/20 flex items-center justify-center touch-none"
        >
          <span
            aria-hidden="true"
            className={`w-12 h-12 rounded-full border-2 transition-colors ${
              joyKnob.active
                ? 'bg-[var(--color-sunset-gold)]/90 border-white'
                : 'bg-white/20 border-white/40'
            }`}
            style={{
              transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
            }}
          />
        </div>

        <button
          type="button"
          data-hud-btn="dash"
          aria-label="Dash"
          style={getCustomBtnStyle('dash')}
          onPointerDown={(e) => {
            if (editingHud) {
              handleDragStart('dash', e);
              return;
            }
            e.stopPropagation();
            edgesRef.current.dashPressed = true;
          }}
          onPointerMove={(e) => {
            if (editingHud) handleDragMove(e);
          }}
          onPointerUp={() => {
            if (editingHud) handleDragEnd();
          }}
          className={`pointer-events-auto fixed z-30 hud-surface w-14 h-14 rounded-2xl flex items-center justify-center text-[var(--color-neon-cyan)] active:scale-95 touch-none ${editRingClass('dash')}`}
        >
          <Zap className="w-6 h-6" />
        </button>

        <button
          type="button"
          data-hud-btn="jump"
          aria-label="Jump"
          style={getCustomBtnStyle('jump')}
          onPointerDown={(e) => {
            if (editingHud) {
              handleDragStart('jump', e);
              return;
            }
            e.stopPropagation();
            edgesRef.current.jumpPressed = true;
            heldRef.current.jump = true;
          }}
          onPointerMove={(e) => {
            if (editingHud) handleDragMove(e);
          }}
          onPointerUp={() => {
            if (editingHud) {
              handleDragEnd();
              return;
            }
            edgesRef.current.jumpReleased = true;
            heldRef.current.jump = false;
          }}
          onPointerCancel={() => {
            if (editingHud) handleDragEnd();
            else heldRef.current.jump = false;
          }}
          className={`pointer-events-auto fixed z-30 hud-surface w-16 h-14 rounded-2xl flex items-center justify-center text-[var(--color-sunset-amber)] active:scale-95 touch-none ${editRingClass('jump')}`}
        >
          <ArrowUp className="w-7 h-7" />
        </button>
      </div>

      {/* Interactive HUD Editor */}
      {editingHud && (
        <HudEditorPanel
          layout={hudLayout}
          selectedButton={selectedHudBtn}
          onSelectButton={setSelectedHudBtn}
          onUpdateSelected={updateSelectedButton}
          onToggleLock={() =>
            setHudLayout((prev) => {
              const next = { ...prev, locked: !prev.locked };
              saveHudLayout(next);
              return next;
            })
          }
          onToggleShowTouchDesktop={() =>
            setHudLayout((prev) => {
              const next = { ...prev, showTouchOnDesktop: !prev.showTouchOnDesktop };
              saveHudLayout(next);
              return next;
            })
          }
          onResetSelected={() => {
            const def = createDefaultHudLayout().buttons[selectedHudBtn];
            updateSelectedButton(def);
          }}
          onResetAll={() => {
            const def = createDefaultHudLayout();
            setHudLayout(def);
            saveHudLayout(def);
          }}
          onSaveAndClose={() => {
            saveHudLayout(hudLayout);
            setEditingHud(false);
            setPhase('playing');
          }}
        />
      )}

      {/* Pause Modal */}
      {phase === 'paused' && !editingHud && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Game paused"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[var(--color-dusk-surface)] border border-[var(--color-dusk-line-strong)] p-7 text-center shadow-2xl">
            <p className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--color-sunset-amber)]">
              L{level.index + 1} · {level.difficulty}
            </p>
            <h2 className="mt-1 font-display text-4xl font-extrabold text-[var(--color-sand-cream)]">
              {level.name}
            </h2>
            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                onClick={togglePause}
                className="w-full py-3 rounded-lg bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] text-[#160e05] font-display text-xl font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                Resume
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="w-full py-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-[#38bdf8] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="w-4 h-4" aria-hidden="true" />
                    Exit Fullscreen
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-4 h-4" aria-hidden="true" />
                    Fullscreen
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={openHudEditor}
                className="w-full py-2.5 rounded-lg bg-[var(--color-neon-cyan)]/15 border border-[var(--color-neon-cyan)]/40 hover:bg-[var(--color-neon-cyan)]/25 text-[var(--color-neon-cyan)] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                Controls & HUD
              </button>
              <button
                type="button"
                onClick={onOpenLevelSelect}
                className="w-full py-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-[var(--color-sand-cream)] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <MapIcon className="w-4 h-4" aria-hidden="true" />
                Courses ({LEVELS.length})
              </button>
              <button
                type="button"
                onClick={resetRun}
                className="w-full py-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-[var(--color-sand-cream)] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                Restart
              </button>
              <button
                type="button"
                onClick={onExit}
                className="w-full py-2.5 rounded-lg border border-[var(--color-dusk-line)] hover:bg-white/5 text-[var(--color-sand-muted)] text-sm font-medium transition-colors"
              >
                Home
              </button>
            </div>
            <div className="mt-5 pt-4 border-t border-[var(--color-dusk-line)]">
              <GraphicsControls settings={graphics} onChange={onUpdateGraphics} compact />
            </div>
          </div>
        </div>
      )}

      {/* Victory / Defeat Modal */}
      {(phase === 'victory' || phase === 'defeat') && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={phase === 'victory' ? 'Mission complete' : 'Run ended'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--color-dusk-surface)] border border-[var(--color-dusk-line-strong)] p-7 text-center shadow-2xl">
            <p className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--color-sunset-amber)]">
              L{level.index + 1} · {level.name}
            </p>
            <h2 className="mt-1 font-display text-5xl font-extrabold text-[var(--color-sand-cream)]">
              {phase === 'victory' ? 'Course Clear' : 'Dusk Fell'}
            </h2>

            {phase === 'victory' && (
              <div
                className="mt-3 flex items-center justify-center gap-2"
                aria-label={`${hud.earnedStars} of 3 stars`}
              >
                {[1, 2, 3].map((n) => (
                  <Star
                    key={n}
                    className={`w-7 h-7 ${
                      hud.earnedStars >= n
                        ? 'text-[var(--color-sunset-amber)] fill-[var(--color-sunset-amber)]'
                        : 'text-white/15'
                    }`}
                  />
                ))}
              </div>
            )}

            <div className="mt-6 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-[#120d21] border border-[var(--color-dusk-line)] p-3">
                <p className="text-[11px] text-[var(--color-sand-dim)]">Time</p>
                <p className="mt-1 font-mono-tabular text-xl font-bold text-[var(--color-neon-cyan)]">
                  {formatTimer(phase === 'victory' ? hud.clearTime : hud.elapsed)}
                </p>
                <p className="text-[10px] font-mono-tabular text-[var(--color-sand-dim)]">
                  Par {formatTimer(level.parTime)}
                </p>
              </div>
              <div className="rounded-xl bg-[#120d21] border border-[var(--color-dusk-line)] p-3">
                <p className="text-[11px] text-[var(--color-sand-dim)]">Echoes</p>
                <p className="mt-1 font-mono-tabular text-xl font-bold text-[var(--color-sunset-amber)]">
                  {hud.echoes}/{hud.totalEchoes}
                </p>
              </div>
              <div className="rounded-xl bg-[#120d21] border border-[var(--color-dusk-line)] p-3">
                <p className="text-[11px] text-[var(--color-sand-dim)]">Best</p>
                <p className="mt-1 font-mono-tabular text-xl font-bold text-[var(--color-sand-cream)]">
                  {Math.round(bestScore)}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              {phase === 'victory' && hasNextLevel && (
                <button
                  type="button"
                  onClick={onNextLevel}
                  className="w-full py-3 rounded-lg bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] text-[#160e05] font-display text-xl font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  Next Level
                  <ChevronRight className="w-5 h-5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                data-start="true"
                onClick={resetRun}
                className={`w-full py-3 rounded-lg font-display text-xl font-bold transition-colors ${
                  phase === 'victory' && hasNextLevel
                    ? 'bg-white/10 hover:bg-white/16 text-[var(--color-sand-cream)]'
                    : 'bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] text-[#160e05]'
                }`}
              >
                {phase === 'victory' ? 'Play Again' : 'Try Again'}
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onOpenLevelSelect}
                  className="py-2.5 rounded-lg border border-[var(--color-dusk-line)] hover:bg-white/5 text-[var(--color-sand-cream)] text-sm font-medium transition-colors"
                >
                  Courses
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="py-2.5 rounded-lg border border-[var(--color-dusk-line)] hover:bg-white/5 text-[var(--color-sand-muted)] text-sm font-medium transition-colors"
                >
                  Home
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
    </LandscapeGuard>
  );
}
