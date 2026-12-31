import type { PlayerAnimState, PlayerSyncPacket } from '../shared/types';
import {
  type LevelDefinition,
  type PatrolHazard,
  type Platform,
} from './levels';

export const WORLD_SCALE_3D = 1 / 40; // 40px physics = 1 meter in 3D

export const PLAYER3D_RADIUS = 0.42;
export const PLAYER3D_HEIGHT = 1.78;
export const MOVE_SPEED_3D = 7.4;
export const MOMENTUM_BONUS_3D = 2.1;
export const GROUND_ACCEL_3D = 42;
export const AIR_ACCEL_3D = 24;
export const GRAVITY_3D = 24.5;
export const JUMP_VEL_3D = 10.6;
export const DOUBLE_JUMP_VEL_3D = 9.8;
export const DASH_SPEED_3D = 15.8;
export const DASH_DURATION_3D = 0.17;
export const DASH_COOLDOWN_3D = 0.65;
export const COYOTE_TIME_3D = 0.12;
export const JUMP_BUFFER_TIME_3D = 0.14;
export const MAX_FALL_SPEED_3D = 28;

// Push / Knockdown constants (Free Fire-style close-range shove)
export const PUSH_RANGE_3D = 2.85;
export const PUSH_CLOSE_RADIUS_3D = 1.35; // 360° shove if shoulder-to-shoulder
export const PUSH_MIN_DOT = -0.25; // generous forward cone (~104° each side)
export const PUSH_COOLDOWN_3D = 0.62;
export const PUSH_ANIM_DURATION_3D = 0.28;
export const PUSH_LUNGE_SPEED_3D = 4.2;
export const PUSH_IMPULSE_SPEED_3D = 9.2;
export const PUSH_LIFT_VEL_3D = 4.8;
export const KNOCKDOWN_DURATION_3D = 1.45;
export const GETUP_DURATION_3D = 0.46;
export const KNOCK_IMMUNITY_3D = 0.6;

export interface Platform3D {
  id: string;
  /** Center X in meters */
  x: number;
  /** Center Y in meters */
  y: number;
  /** Center Z in meters */
  z: number;
  /** Full width X in meters */
  w: number;
  /** Full height Y in meters */
  h: number;
  /** Full depth Z in meters */
  d: number;
  style: Platform['style'];
  color: string;
  hasLaundry?: boolean;
  hasDish?: boolean;
  hasPlant?: boolean;
  hasNeonSign?: 'cyan' | 'pink' | 'amber';
  bounceVel?: number;
  solidWall?: boolean;
  motion?: {
    axis: 'x' | 'y' | 'z';
    amp: number;
    speed: number;
    phase: number;
  };
  vanish?: {
    period: number;
    duty: number;
    phase: number;
  };
  originX: number;
  originY: number;
  originZ: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface Echo3D {
  id: string;
  x: number;
  y: number;
  z: number;
  district: 1 | 2 | 3;
  collected: boolean;
}

export interface Checkpoint3D {
  id: string;
  x: number;
  y: number;
  z: number;
  label: string;
  activated: boolean;
}

export interface HazardZone3D {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: 'static' | 'spikes';
}

export interface PatrolHazard3D {
  id: string;
  kind: PatrolHazard['kind'];
  originX: number;
  originY: number;
  originZ: number;
  x: number;
  y: number;
  z: number;
  r: number;
  range: number;
  speed: number;
  phase: number;
  angle: number;
}

export interface Arena3D {
  worldMinX: number;
  worldMaxX: number;
  worldHalfZ: number;
  voidY: number;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  spawnYaw: number;
  platforms: Platform3D[];
  echoes: Echo3D[];
  checkpoints: Checkpoint3D[];
  hazards: PatrolHazard3D[];
  hazardZones: HazardZone3D[];
}

export interface Player3DState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number; // radians; 0 = +Z, Math.PI/2 = +X
  onGround: boolean;
  jumpsRemaining: number;
  coyoteTimer: number;
  jumpBufferTimer: number;
  dashTimer: number;
  dashCooldown: number;
  pushTimer: number;
  pushCooldown: number;
  pushSeq: number;
  knockdownTimer: number;
  getupTimer: number;
  knockImmunityTimer: number;
  knockdownDirX: number;
  knockdownDirZ: number;
  invulnTimer: number;
  hp: number;
  maxHp: number;
  safeX: number;
  safeY: number;
  safeZ: number;
  scaleX: number;
  scaleY: number;
  runCycle: number;
  comboCount: number;
  comboTimer: number;
  score: number;
  momentum: number;
  standingPlatformId: string | null;
  animState: PlayerAnimState;
}

export interface Input3DSnapshot {
  /** -1..1 camera-relative right/left strafe */
  moveRight: number;
  /** -1..1 camera-relative forward/back */
  moveForward: number;
  /** Current camera yaw in radians (0 looks toward +Z, Math.PI/2 looks toward +X) */
  camYaw: number;
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  jumpJustReleased: boolean;
  dashJustPressed: boolean;
}

export interface Step3DResult {
  jumped: boolean;
  doubleJumped: boolean;
  landed: boolean;
  bounced: boolean;
  dashed: boolean;
  collectedEchoIds: string[];
  activatedCheckpointIds: string[];
  damaged: boolean;
  fellInVoid: boolean;
  recoveredFromKnockdown: boolean;
  gameStateChange: null | 'victory' | 'defeat';
}

export interface RemoteTargetCandidate {
  id: string;
  x: number;
  y: number;
  z: number;
  knockedDown?: boolean;
  knockImmunityTimer?: number;
}

export interface PushTargetMatch {
  id: string;
  distance: number;
  dirX: number;
  dirZ: number;
}

export interface Camera3DResult {
  camX: number;
  camY: number;
  camZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  clipped: boolean;
}

export interface RemotePlayerInterpolator {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetVx: number;
  targetVy: number;
  targetVz: number;
  targetYaw: number;
  onGround: boolean;
  animState: PlayerAnimState;
  ads: boolean;
  prone: boolean;
  knockedDown: boolean;
  knockdownTimer: number;
  knockdownDirX: number;
  knockdownDirZ: number;
  pushSeq: number;
  pushAnimTimer: number;
  getupTimer: number;
  runCycle: number;
  lastPacketAt: number;
  initialized: boolean;
}

export function clampDt3D(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt < 0) return 0;
  return Math.min(rawDt, 0.05);
}

/** Wraps angle delta to [-PI, PI] for smooth shortest-arc rotation. */
export function shortestAngleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const alpha = 1 - Math.exp(-lambda * Math.max(0, dt));
  return current + shortestAngleDelta(current, target) * alpha;
}

/** Forward unit vector in XZ plane for a given yaw (0 -> +Z, PI/2 -> +X). */
export function forwardFromYaw(yaw: number): { x: number; z: number } {
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}

/** Right unit vector in XZ plane perpendicular to forwardFromYaw(yaw). */
export function rightFromYaw(yaw: number): { x: number; z: number } {
  return { x: -Math.cos(yaw), z: Math.sin(yaw) };
}

/** Converts camera-relative input into normalized world XZ movement direction. */
export function computeCameraRelativeMove(
  moveForward: number,
  moveRight: number,
  camYaw: number
): { x: number; z: number; mag: number } {
  const fwd = forwardFromYaw(camYaw);
  const right = rightFromYaw(camYaw);
  const wx = fwd.x * moveForward + right.x * moveRight;
  const wz = fwd.z * moveForward + right.z * moveRight;
  const len = Math.hypot(wx, wz);
  if (len < 0.0001) return { x: 0, z: 0, mag: 0 };
  const clamped = Math.min(1, len);
  return { x: (wx / len) * clamped, z: (wz / len) * clamped, mag: clamped };
}

/** Converts an existing 2D LevelDefinition into a spacious 3D rooftop arena. */
export function convertLevelToArena3D(level: LevelDefinition): Arena3D {
  const S = WORLD_SCALE_3D;
  const toY = (py: number) => (level.worldHeight - py) * S;

  const platforms: Platform3D[] = level.platforms.map((p, idx) => {
    const w = p.w * S;
    const h = Math.max(0.55, p.h * S);
    // Give rooftops generous 3D depth so players can circle, strafe & push each other freely
    const isSpawn = idx === 0;
    const d = p.solidWall
      ? 10.5
      : p.style === 'awning'
        ? 7.2
        : p.style === 'bridge' || p.style === 'balcony'
          ? 6.6
          : isSpawn
            ? 14.5
            : 12.2;
    const cx = (p.x + p.w / 2) * S;
    const cy = toY(p.y + p.h / 2);
    return {
      id: p.id,
      x: cx,
      y: cy,
      z: 0,
      w,
      h,
      d,
      style: p.style,
      color: p.color,
      hasLaundry: p.hasLaundry,
      hasDish: p.hasDish,
      hasPlant: p.hasPlant,
      hasNeonSign: p.hasNeonSign,
      bounceVel: p.bounceVel ? Math.abs(p.bounceVel) * S * 0.88 : undefined,
      solidWall: Boolean(p.solidWall),
      motion: p.motion
        ? {
            axis: p.motion.axis,
            amp: p.motion.amp * S,
            speed: p.motion.speed,
            phase: p.motion.phase ?? 0,
          }
        : undefined,
      vanish: p.vanish
        ? {
            period: p.vanish.period,
            duty: p.vanish.duty,
            phase: p.vanish.phase ?? 0,
          }
        : undefined,
      originX: cx,
      originY: cy,
      originZ: 0,
      dx: 0,
      dy: 0,
      dz: 0,
    };
  });

  const echoes: Echo3D[] = level.echoes.map((e, idx) => ({
    id: e.id,
    x: e.x * S,
    y: toY(e.y),
    z: idx % 3 === 0 ? 0 : idx % 3 === 1 ? 1.8 : -1.8,
    district: e.district,
    collected: false,
  }));

  const checkpoints: Checkpoint3D[] = level.checkpoints.map((cp) => ({
    id: cp.id,
    x: cp.x * S,
    y: toY(cp.y),
    z: 0,
    label: cp.label,
    activated: false,
  }));

  const hazards: PatrolHazard3D[] = level.hazards.map((hz) => ({
    id: hz.id,
    kind: hz.kind,
    originX: hz.originX * S,
    originY: toY(hz.originY),
    originZ: 0,
    x: hz.originX * S,
    y: toY(hz.originY),
    z: 0,
    r: Math.max(0.42, hz.r * S),
    range: hz.range * S,
    speed: hz.speed,
    phase: hz.phase,
    angle: 0,
  }));

  const hazardZones: HazardZone3D[] = level.hazardZones.map((hz) => ({
    id: hz.id,
    x: (hz.x + hz.w / 2) * S,
    y: toY(hz.y + hz.h / 2),
    z: 0,
    w: hz.w * S,
    h: Math.max(0.32, hz.h * S),
    d: 5.4,
    kind: hz.kind,
  }));

  const firstPlat = platforms[0];
  const spawnX = firstPlat ? firstPlat.x - firstPlat.w * 0.22 : level.spawnX * S;
  const spawnY = firstPlat ? firstPlat.y + firstPlat.h / 2 : toY(level.spawnY);

  return {
    worldMinX: -4,
    worldMaxX: level.worldWidth * S + 4,
    worldHalfZ: 12,
    voidY: toY(level.voidY),
    spawnX,
    spawnY,
    spawnZ: 0,
    spawnYaw: Math.PI / 2, // Face +X toward the course skyline & first echo
    platforms,
    echoes,
    checkpoints,
    hazards,
    hazardZones,
  };
}

export function createInitialPlayer3D(arena: Arena3D, zOffset = 0): Player3DState {
  return {
    x: arena.spawnX,
    y: arena.spawnY,
    z: arena.spawnZ + zOffset,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: arena.spawnYaw,
    onGround: true,
    jumpsRemaining: 2,
    coyoteTimer: COYOTE_TIME_3D,
    jumpBufferTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    pushTimer: 0,
    pushCooldown: 0,
    pushSeq: 0,
    knockdownTimer: 0,
    getupTimer: 0,
    knockImmunityTimer: 0,
    knockdownDirX: 0,
    knockdownDirZ: 1,
    invulnTimer: 0,
    hp: 3,
    maxHp: 3,
    safeX: arena.spawnX,
    safeY: arena.spawnY,
    safeZ: arena.spawnZ,
    scaleX: 1,
    scaleY: 1,
    runCycle: 0,
    comboCount: 0,
    comboTimer: 0,
    score: 0,
    momentum: 0,
    standingPlatformId: arena.platforms[0]?.id ?? null,
    animState: 'idle',
  };
}

/** 0 = solid, 1 = warning flicker (still solid), 2 = vanished */
export function getPlatform3DVanishState(p: Platform3D, elapsed: number): 0 | 1 | 2 {
  if (!p.vanish) return 0;
  const { period, duty, phase } = p.vanish;
  const t = (((elapsed + phase) % period) + period) % period;
  const solidEnd = period * duty;
  const warnStart = Math.max(0, solidEnd - 0.55);
  if (t >= solidEnd) return 2;
  if (t >= warnStart) return 1;
  return 0;
}

export function isPlatform3DSolid(p: Platform3D, elapsed: number): boolean {
  return getPlatform3DVanishState(p, elapsed) !== 2;
}

export function updatePlatforms3D(platforms: Platform3D[], elapsed: number): void {
  for (const p of platforms) {
    if (!p.motion) {
      p.dx = 0;
      p.dy = 0;
      p.dz = 0;
      continue;
    }
    const offset = Math.sin(elapsed * p.motion.speed + p.motion.phase) * p.motion.amp;
    const nextX = p.motion.axis === 'x' ? p.originX + offset : p.originX;
    const nextY = p.motion.axis === 'y' ? p.originY + offset : p.originY;
    const nextZ = p.motion.axis === 'z' ? p.originZ + offset : p.originZ;
    p.dx = nextX - p.x;
    p.dy = nextY - p.y;
    p.dz = nextZ - p.z;
    p.x = nextX;
    p.y = nextY;
    p.z = nextZ;
  }
}

export function updateHazards3D(hazards: PatrolHazard3D[], elapsed: number): void {
  for (const h of hazards) {
    if (h.kind === 'sweeper') {
      h.x = h.originX + Math.sin(elapsed * h.speed + h.phase) * h.range;
      h.y = h.originY + Math.sin(elapsed * h.speed * 2 + h.phase) * 0.22;
      h.z = h.originZ + Math.cos(elapsed * h.speed * 0.7 + h.phase) * 2.2;
    } else if (h.kind === 'bobber') {
      h.y = h.originY + Math.sin(elapsed * h.speed + h.phase) * h.range;
      h.z = h.originZ + Math.sin(elapsed * h.speed * 0.6 + h.phase) * 1.4;
    } else if (h.kind === 'spinner') {
      const ang = elapsed * h.speed + h.phase;
      h.angle = ang;
      h.x = h.originX + Math.cos(ang) * h.range;
      h.y = h.originY + Math.sin(ang) * h.range;
    } else {
      h.x = h.originX;
      h.y = h.originY;
      h.z = h.originZ;
    }
  }
}

export function isPulseHazard3DActive(h: PatrolHazard3D, elapsed: number): boolean {
  if (h.kind !== 'pulse') return true;
  return Math.sin(elapsed * h.speed + h.phase) > 0.2;
}

/** Finds the closest pushable friend within range & forward cone. */
export function findPushTarget(
  attacker: Pick<Player3DState, 'x' | 'y' | 'z' | 'yaw'>,
  candidates: RemoteTargetCandidate[],
  range = PUSH_RANGE_3D
): PushTargetMatch | null {
  const fwd = forwardFromYaw(attacker.yaw);
  let best: PushTargetMatch | null = null;

  for (const c of candidates) {
    if (c.knockedDown || (c.knockImmunityTimer ?? 0) > 0) continue;
    const dx = c.x - attacker.x;
    const dy = c.y - attacker.y;
    const dz = c.z - attacker.z;
    if (Math.abs(dy) > 1.85) continue;
    const dist = Math.hypot(dx, dz);
    if (dist > range || dist < 0.001) continue;

    const dirX = dx / dist;
    const dirZ = dz / dist;
    const dot = dirX * fwd.x + dirZ * fwd.z;
    if (dist > PUSH_CLOSE_RADIUS_3D && dot < PUSH_MIN_DOT) continue;

    if (!best || dist < best.distance) {
      best = { id: c.id, distance: dist, dirX, dirZ };
    }
  }
  return best;
}

/** Checks if player is allowed to initiate a Push right now. */
export function canPush(player: Player3DState): boolean {
  return (
    player.pushCooldown <= 0 &&
    player.knockdownTimer <= 0 &&
    player.getupTimer <= 0
  );
}

/** Begins the attacker's shove animation & subtle forward lunge. */
export function triggerPushAction(player: Player3DState): { dirX: number; dirZ: number } {
  const fwd = forwardFromYaw(player.yaw);
  player.pushTimer = PUSH_ANIM_DURATION_3D;
  player.pushCooldown = PUSH_COOLDOWN_3D;
  player.pushSeq += 1;
  player.vx += fwd.x * PUSH_LUNGE_SPEED_3D;
  player.vz += fwd.z * PUSH_LUNGE_SPEED_3D;
  player.scaleX = 1.12;
  player.scaleY = 0.9;
  player.animState = 'push';
  return { dirX: fwd.x, dirZ: fwd.z };
}

/** Applies a real-time push knockdown impulse to the victim player. */
export function applyPushImpulse(
  victim: Player3DState,
  dirX: number,
  dirZ: number,
  impulseSpeed = PUSH_IMPULSE_SPEED_3D,
  liftVel = PUSH_LIFT_VEL_3D,
  knockdownDuration = KNOCKDOWN_DURATION_3D
): boolean {
  if (victim.knockdownTimer > 0 || victim.knockImmunityTimer > 0) return false;
  const len = Math.hypot(dirX, dirZ) || 1;
  const nx = dirX / len;
  const nz = dirZ / len;
  victim.vx = nx * impulseSpeed;
  victim.vz = nz * impulseSpeed;
  victim.vy = Math.max(victim.vy, liftVel);
  victim.onGround = false;
  victim.standingPlatformId = null;
  victim.dashTimer = 0;
  victim.pushTimer = 0;
  victim.knockdownTimer = knockdownDuration;
  victim.getupTimer = 0;
  victim.knockdownDirX = nx;
  victim.knockdownDirZ = nz;
  // Face the attacker (opposite push direction) so they fall backwards dramatically
  victim.yaw = Math.atan2(-nx, -nz);
  victim.animState = 'knockdown';
  victim.scaleX = 1.18;
  victim.scaleY = 0.82;
  return true;
}

/**
 * Computes Free Fire-style behind-player over-the-shoulder camera transform
 * with wall collision pull-in so walls never block sightlines.
 */
export function computeThirdPersonCamera(
  player: Pick<Player3DState, 'x' | 'y' | 'z'>,
  camYaw: number,
  camPitch: number,
  platforms: Platform3D[],
  elapsed: number,
  distance = 5.4,
  shoulderOffset = 0.82,
  targetHeight = 1.52
): Camera3DResult {
  const safePitch = Math.max(-0.42, Math.min(0.88, camPitch));
  const fwdX = Math.sin(camYaw);
  const fwdZ = Math.cos(camYaw);
  // Camera right vector relative to camera look direction (looking toward +fwd)
  const rightX = -fwdZ;
  const rightZ = fwdX;

  const pivotX = player.x + rightX * shoulderOffset * 0.65;
  const pivotY = player.y + targetHeight;
  const pivotZ = player.z + rightZ * shoulderOffset * 0.65;

  const horizDist = Math.cos(safePitch) * distance;
  const vertOffset = Math.sin(safePitch) * distance;

  const desiredX = pivotX - fwdX * horizDist + rightX * (shoulderOffset * 0.35);
  const desiredY = pivotY + vertOffset + 0.35;
  const desiredZ = pivotZ - fwdZ * horizDist + rightZ * (shoulderOffset * 0.35);

  // Pull camera forward if any solid wall/building intersects the line from pivot to desired
  let bestT = 1.0;
  let clipped = false;
  const steps = 6;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const sx = pivotX + (desiredX - pivotX) * t;
    const sy = pivotY + (desiredY - pivotY) * t;
    const sz = pivotZ + (desiredZ - pivotZ) * t;
    let blocked = false;
    for (const p of platforms) {
      if (!isPlatform3DSolid(p, elapsed)) continue;
      if (p.style === 'awning') continue;
      const hx = p.w / 2 + 0.35;
      const hy = p.h / 2 + 0.25;
      const hz = p.d / 2 + 0.35;
      if (
        sx >= p.x - hx && sx <= p.x + hx &&
        sy >= p.y - hy && sy <= p.y + hy &&
        sz >= p.z - hz && sz <= p.z + hz
      ) {
        blocked = true;
        break;
      }
    }
    if (blocked) {
      bestT = Math.max(0.28, (s - 1) / steps);
      clipped = true;
      break;
    }
  }

  const camX = pivotX + (desiredX - pivotX) * bestT;
  const camY = Math.max(player.y + 0.65, pivotY + (desiredY - pivotY) * bestT);
  const camZ = pivotZ + (desiredZ - pivotZ) * bestT;

  // Look past the player downrange along camera forward
  const lookDist = 11;
  const lookX = pivotX + fwdX * lookDist;
  const lookY = pivotY - Math.sin(safePitch) * 3.8 + 0.1;
  const lookZ = pivotZ + fwdZ * lookDist;

  return { camX, camY, camZ, lookX, lookY, lookZ, clipped };
}

export type ParkourCameraMode = 'chase' | 'side';

/**
 * Computes a side-view profile camera tracking the Parkour run from perpendicular to `camYaw`
 * (with wall pull-in collision safety so nearby walls never occlude the runner).
 */
export function computeSideViewCamera(
  player: Pick<Player3DState, 'x' | 'y' | 'z'>,
  camYaw: number,
  platforms: Platform3D[],
  elapsed: number,
  distance = 7.6,
  heightOffset = 1.9,
  leadAhead = 1.4
): Camera3DResult {
  const fwdX = Math.sin(camYaw);
  const fwdZ = Math.cos(camYaw);
  // Perpendicular right vector relative to forward course direction
  const rightX = -fwdZ;
  const rightZ = fwdX;

  const pivotX = player.x + fwdX * leadAhead;
  const pivotY = player.y + 1.35;
  const pivotZ = player.z + fwdZ * leadAhead;

  const desiredX = pivotX + rightX * distance;
  const desiredY = player.y + heightOffset;
  const desiredZ = pivotZ + rightZ * distance;

  let bestT = 1.0;
  let clipped = false;
  const steps = 6;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const sx = pivotX + (desiredX - pivotX) * t;
    const sy = pivotY + (desiredY - pivotY) * t;
    const sz = pivotZ + (desiredZ - pivotZ) * t;
    let blocked = false;
    for (const p of platforms) {
      if (!isPlatform3DSolid(p, elapsed)) continue;
      if (p.style === 'awning') continue;
      const hx = p.w / 2 + 0.35;
      const hy = p.h / 2 + 0.25;
      const hz = p.d / 2 + 0.35;
      if (
        sx >= p.x - hx && sx <= p.x + hx &&
        sy >= p.y - hy && sy <= p.y + hy &&
        sz >= p.z - hz && sz <= p.z + hz
      ) {
        blocked = true;
        break;
      }
    }
    if (blocked) {
      bestT = Math.max(0.32, (s - 1) / steps);
      clipped = true;
      break;
    }
  }

  return {
    camX: pivotX + (desiredX - pivotX) * bestT,
    camY: Math.max(player.y + 0.85, pivotY + (desiredY - pivotY) * bestT),
    camZ: pivotZ + (desiredZ - pivotZ) * bestT,
    lookX: pivotX,
    lookY: pivotY,
    lookZ: pivotZ,
    clipped,
  };
}

function computeEchoScore3D(comboCount: number): number {
  const c = Math.max(1, Math.min(comboCount, 6));
  return 100 + (c - 1) * 50;
}

/** Steps 3D player physics, camera-relative movement, push/knockdown timers, collisions & pickups. */
export function stepPlayer3D(
  player: Player3DState,
  input: Input3DSnapshot,
  arena: Arena3D,
  rawDt: number,
  elapsed: number,
  timeRemaining: number
): Step3DResult {
  const dt = clampDt3D(rawDt);
  const result: Step3DResult = {
    jumped: false,
    doubleJumped: false,
    landed: false,
    bounced: false,
    dashed: false,
    collectedEchoIds: [],
    activatedCheckpointIds: [],
    damaged: false,
    fellInVoid: false,
    recoveredFromKnockdown: false,
    gameStateChange: null,
  };

  if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  if (player.pushCooldown > 0) player.pushCooldown = Math.max(0, player.pushCooldown - dt);
  if (player.pushTimer > 0) player.pushTimer = Math.max(0, player.pushTimer - dt);
  if (player.knockImmunityTimer > 0) {
    player.knockImmunityTimer = Math.max(0, player.knockImmunityTimer - dt);
  }
  if (player.comboTimer > 0) {
    player.comboTimer = Math.max(0, player.comboTimer - dt);
    if (player.comboTimer === 0) player.comboCount = 0;
  }

  // Smooth squash & stretch recovery
  const sd = 1 - Math.exp(-14 * dt);
  player.scaleX += (1 - player.scaleX) * sd;
  player.scaleY += (1 - player.scaleY) * sd;

  // Carry with moving platform
  if (player.onGround && player.standingPlatformId) {
    const plat = arena.platforms.find((p) => p.id === player.standingPlatformId);
    if (plat && isPlatform3DSolid(plat, elapsed)) {
      player.x += plat.dx;
      player.y += plat.dy;
      player.z += plat.dz;
    } else {
      player.onGround = false;
      player.standingPlatformId = null;
    }
  }

  // Knockdown -> Getup lifecycle
  const wasKnocked = player.knockdownTimer > 0;
  if (player.knockdownTimer > 0) {
    player.knockdownTimer = Math.max(0, player.knockdownTimer - dt);
    if (player.knockdownTimer === 0) {
      player.getupTimer = GETUP_DURATION_3D;
    }
  } else if (player.getupTimer > 0) {
    player.getupTimer = Math.max(0, player.getupTimer - dt);
    if (player.getupTimer === 0) {
      player.knockImmunityTimer = KNOCK_IMMUNITY_3D;
      result.recoveredFromKnockdown = true;
    }
  }

  const stunned = player.knockdownTimer > 0 || player.getupTimer > 0 || wasKnocked;

  // Jump buffer & coyote time
  if (!stunned && input.jumpJustPressed) {
    player.jumpBufferTimer = JUMP_BUFFER_TIME_3D;
  } else if (player.jumpBufferTimer > 0) {
    player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
  }

  if (player.onGround) {
    player.coyoteTimer = COYOTE_TIME_3D;
    player.jumpsRemaining = 2;
  } else if (player.coyoteTimer > 0) {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }

  // Camera-relative movement direction
  const move = stunned
    ? { x: 0, z: 0, mag: 0 }
    : computeCameraRelativeMove(input.moveForward, input.moveRight, input.camYaw);

  const horizSpeed = Math.hypot(player.vx, player.vz);
  if (move.mag > 0.05 && (horizSpeed > 4.5 || player.dashTimer > 0)) {
    player.momentum = Math.min(1, player.momentum + dt * 0.5);
  } else if (player.onGround && move.mag <= 0.05) {
    player.momentum = Math.max(0, player.momentum - dt * 1.4);
  } else {
    player.momentum = Math.max(0, player.momentum - dt * 0.25);
  }

  // Smoothly turn character toward movement direction
  if (!stunned && move.mag > 0.08 && player.dashTimer <= 0 && player.pushTimer <= 0) {
    const targetYaw = Math.atan2(move.x, move.z);
    player.yaw = dampAngle(player.yaw, targetYaw, 13, dt);
  }

  // Dash forward along move dir or facing yaw
  if (!stunned && input.dashJustPressed && player.dashCooldown <= 0 && player.dashTimer <= 0) {
    const dashDir = move.mag > 0.1 ? move : forwardFromYaw(player.yaw);
    player.yaw = Math.atan2(dashDir.x, dashDir.z);
    player.vx = dashDir.x * DASH_SPEED_3D;
    player.vz = dashDir.z * DASH_SPEED_3D;
    player.vy = Math.max(0, player.vy * 0.2);
    player.dashTimer = DASH_DURATION_3D;
    player.dashCooldown = DASH_COOLDOWN_3D;
    player.momentum = Math.min(1, player.momentum + 0.35);
    player.scaleX = 1.2;
    player.scaleY = 0.82;
    result.dashed = true;
  }

  const maxSpd = MOVE_SPEED_3D + player.momentum * MOMENTUM_BONUS_3D;
  if (player.dashTimer > 0) {
    player.dashTimer = Math.max(0, player.dashTimer - dt);
  } else if (stunned) {
    // Friction slows sliding knocked-down body smoothly
    const drag = Math.exp(-(player.onGround ? 5.2 : 0.8) * dt);
    player.vx *= drag;
    player.vz *= drag;
  } else {
    const accel = player.onGround ? GROUND_ACCEL_3D : AIR_ACCEL_3D;
    const targetVx = move.x * maxSpd;
    const targetVz = move.z * maxSpd;
    const dvx = targetVx - player.vx;
    const dvz = targetVz - player.vz;
    const dvLen = Math.hypot(dvx, dvz);
    const maxStep = accel * dt;
    if (dvLen <= maxStep) {
      player.vx = targetVx;
      player.vz = targetVz;
    } else if (dvLen > 0.0001) {
      player.vx += (dvx / dvLen) * maxStep;
      player.vz += (dvz / dvLen) * maxStep;
    }
  }

  // Jump consumption
  if (!stunned && player.jumpBufferTimer > 0) {
    if (player.coyoteTimer > 0) {
      player.vy = JUMP_VEL_3D;
      player.onGround = false;
      player.standingPlatformId = null;
      player.coyoteTimer = 0;
      player.jumpBufferTimer = 0;
      player.jumpsRemaining = 1;
      player.scaleX = 0.85;
      player.scaleY = 1.18;
      result.jumped = true;
    } else if (player.jumpsRemaining > 0) {
      player.vy = DOUBLE_JUMP_VEL_3D;
      player.standingPlatformId = null;
      player.jumpBufferTimer = 0;
      player.jumpsRemaining -= 1;
      player.scaleX = 0.88;
      player.scaleY = 1.15;
      result.doubleJumped = true;
    }
  }

  if (input.jumpJustReleased && player.vy > 3.2) {
    player.vy *= 0.5;
  }

  // Gravity
  if (player.dashTimer <= 0) {
    player.vy = Math.max(-MAX_FALL_SPEED_3D, player.vy - GRAVITY_3D * dt);
  }

  const prevY = player.y;
  const prevX = player.x;
  const prevZ = player.z;

  player.x = Math.max(arena.worldMinX, Math.min(arena.worldMaxX, player.x + player.vx * dt));
  player.z = Math.max(-arena.worldHalfZ, Math.min(arena.worldHalfZ, player.z + player.vz * dt));
  player.y += player.vy * dt;

  const wasOnGround = player.onGround;
  player.onGround = false;
  player.standingPlatformId = null;

  // 1. Floor landing & awning bounce
  for (const p of arena.platforms) {
    if (!isPlatform3DSolid(p, elapsed)) continue;
    const topY = p.y + p.h / 2;
    const overlapX = Math.abs(player.x - p.x) <= p.w / 2 + PLAYER3D_RADIUS * 0.72;
    const overlapZ = Math.abs(player.z - p.z) <= p.d / 2 + PLAYER3D_RADIUS * 0.72;
    if (!overlapX || !overlapZ) continue;

    if (player.vy <= 0 && prevY >= topY - 0.55 && player.y <= topY) {
      player.y = topY;
      if (p.bounceVel) {
        player.vy = p.bounceVel;
        player.onGround = false;
        player.standingPlatformId = null;
        player.jumpsRemaining = 1;
        player.momentum = Math.min(1, player.momentum + 0.25);
        player.scaleX = 0.8;
        player.scaleY = 1.24;
        result.bounced = true;
      } else {
        player.vy = 0;
        player.onGround = true;
        player.standingPlatformId = p.id;
        if (!wasOnGround) {
          player.scaleX = 1.2;
          player.scaleY = 0.8;
          result.landed = true;
        }
        if (p.w >= 3.8 && !p.motion && !p.vanish && arena.checkpoints.length === 0) {
          player.safeX = p.x;
          player.safeY = topY + 0.05;
          player.safeZ = 0;
        }
      }
      break;
    }
  }

  // 2. Side wall push-out for solid blocks/walls
  for (const p of arena.platforms) {
    if (!isPlatform3DSolid(p, elapsed)) continue;
    if (p.style === 'awning') continue;
    const topY = p.y + p.h / 2;
    const botY = p.y - p.h / 2;
    if (player.y >= topY - 0.12 || player.y + PLAYER3D_HEIGHT <= botY + 0.1) continue;

    const hx = p.w / 2 + PLAYER3D_RADIUS;
    const hz = p.d / 2 + PLAYER3D_RADIUS;
    const dx = player.x - p.x;
    const dz = player.z - p.z;
    if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
      // Allow easy step-up if very close to top lip while moving forward
      if (topY - player.y <= 0.45 && player.vy >= -2 && !p.solidWall) {
        player.y = topY;
        player.vy = Math.max(0, player.vy);
        player.onGround = true;
        player.standingPlatformId = p.id;
        continue;
      }
      const penX = hx - Math.abs(dx);
      const penZ = hz - Math.abs(dz);
      if (penX < penZ) {
        player.x = prevX >= p.x ? p.x + hx : p.x - hx;
        player.vx = 0;
      } else {
        player.z = prevZ >= p.z ? p.z + hz : p.z - hz;
        player.vz = 0;
      }
    }
  }

  const finalSpeed = Math.hypot(player.vx, player.vz);
  if (player.onGround && finalSpeed > 0.4 && !stunned) {
    player.runCycle += finalSpeed * dt * 1.9;
  }

  // Checkpoints
  for (const cp of arena.checkpoints) {
    if (cp.activated) continue;
    if (Math.hypot(player.x - cp.x, player.z - cp.z) <= 2.2 && Math.abs(player.y - cp.y) <= 2.2) {
      cp.activated = true;
      player.safeX = cp.x;
      player.safeY = cp.y + 0.05;
      player.safeZ = cp.z;
      player.score += 100;
      if (player.hp < player.maxHp) player.hp = Math.min(player.maxHp, player.hp + 1);
      result.activatedCheckpointIds.push(cp.id);
    }
  }

  // Collect Echo Beacons
  const pCenterY = player.y + PLAYER3D_HEIGHT * 0.5;
  for (const e of arena.echoes) {
    if (e.collected) continue;
    const dist = Math.hypot(player.x - e.x, pCenterY - e.y, player.z - e.z);
    if (dist <= 1.35) {
      e.collected = true;
      player.comboCount += 1;
      player.comboTimer = 4.8;
      player.momentum = Math.min(1, player.momentum + 0.12);
      player.score += computeEchoScore3D(player.comboCount);
      result.collectedEchoIds.push(e.id);
    }
  }

  // Hazards
  if (player.invulnTimer <= 0 && player.dashTimer <= 0) {
    let hit = false;
    let knockX = -1;
    let knockZ = 0;
    for (const h of arena.hazards) {
      if (!isPulseHazard3DActive(h, elapsed)) continue;
      const dist = Math.hypot(player.x - h.x, pCenterY - h.y, player.z - h.z);
      if (dist <= h.r + PLAYER3D_RADIUS * 0.85) {
        hit = true;
        const len = Math.hypot(player.x - h.x, player.z - h.z) || 1;
        knockX = (player.x - h.x) / len;
        knockZ = (player.z - h.z) / len;
        break;
      }
    }
    if (!hit) {
      for (const hz of arena.hazardZones) {
        if (
          Math.abs(player.x - hz.x) <= hz.w / 2 + PLAYER3D_RADIUS * 0.6 &&
          Math.abs(player.z - hz.z) <= hz.d / 2 + PLAYER3D_RADIUS * 0.6 &&
          player.y <= hz.y + hz.h / 2 + 0.15 &&
          player.y + PLAYER3D_HEIGHT >= hz.y - hz.h / 2
        ) {
          hit = true;
          knockX = player.x >= hz.x ? 1 : -1;
          knockZ = 0;
          break;
        }
      }
    }
    if (hit) {
      player.hp = Math.max(0, player.hp - 1);
      player.invulnTimer = 1.3;
      player.vx = knockX * 6.5;
      player.vz = knockZ * 6.5;
      player.vy = 6.2;
      player.onGround = false;
      player.standingPlatformId = null;
      player.comboCount = 0;
      player.momentum = 0;
      result.damaged = true;
    }
  }

  // Void fall respawn
  if (player.y < arena.voidY) {
    result.fellInVoid = true;
    player.hp = Math.max(0, player.hp - 1);
    player.x = player.safeX;
    player.y = player.safeY;
    player.z = player.safeZ;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.standingPlatformId = null;
    player.knockdownTimer = 0;
    player.getupTimer = 0;
    player.invulnTimer = 1.2;
    player.comboCount = 0;
    player.momentum = 0;
    result.damaged = true;
  }

  // Derive current animation state
  if (player.knockdownTimer > 0) player.animState = 'knockdown';
  else if (player.getupTimer > 0) player.animState = 'getup';
  else if (player.pushTimer > 0) player.animState = 'push';
  else if (player.dashTimer > 0) player.animState = 'dash';
  else if (!player.onGround) player.animState = player.vy >= 0 ? 'jump' : 'fall';
  else if (finalSpeed > 0.65) player.animState = 'run';
  else player.animState = 'idle';

  // Victory / Defeat
  const collectedCount = arena.echoes.filter((e) => e.collected).length;
  if (arena.echoes.length > 0 && collectedCount >= arena.echoes.length) {
    player.score += Math.max(0, Math.round(timeRemaining * 10));
    result.gameStateChange = 'victory';
  } else if (player.hp <= 0 || timeRemaining <= 0) {
    result.gameStateChange = 'defeat';
  }

  return result;
}

// ---------- Low-Latency Remote Player Interpolation ----------

export function createRemoteInterpolator(id: string): RemotePlayerInterpolator {
  return {
    id,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.PI / 2,
    targetX: 0,
    targetY: 0,
    targetZ: 0,
    targetVx: 0,
    targetVy: 0,
    targetVz: 0,
    targetYaw: Math.PI / 2,
    onGround: true,
    animState: 'idle',
    ads: false,
    prone: false,
    knockedDown: false,
    knockdownTimer: 0,
    knockdownDirX: 0,
    knockdownDirZ: 1,
    pushSeq: 0,
    pushAnimTimer: 0,
    getupTimer: 0,
    runCycle: 0,
    lastPacketAt: 0,
    initialized: false,
  };
}

export function applyRemotePacket(
  state: RemotePlayerInterpolator,
  pkt: PlayerSyncPacket,
  nowMs: number
): void {
  state.targetX = pkt.x;
  state.targetY = pkt.y;
  state.targetZ = pkt.z;
  state.targetVx = pkt.vx;
  state.targetVy = pkt.vy;
  state.targetVz = pkt.vz;
  state.targetYaw = pkt.yaw;
  state.onGround = pkt.onGround;
  state.animState = pkt.animState;
  state.ads = pkt.ads ?? false;
  state.prone = pkt.prone === true;
  state.knockedDown = pkt.knockedDown;
  state.knockdownTimer = pkt.knockdownTimer;
  state.knockdownDirX = pkt.knockdownDirX;
  state.knockdownDirZ = pkt.knockdownDirZ;
  if (pkt.pushSeq > state.pushSeq) {
    state.pushSeq = pkt.pushSeq;
    state.pushAnimTimer = PUSH_ANIM_DURATION_3D;
  }
  state.lastPacketAt = nowMs;

  if (!state.initialized) {
    state.x = pkt.x;
    state.y = pkt.y;
    state.z = pkt.z;
    state.vx = pkt.vx;
    state.vy = pkt.vy;
    state.vz = pkt.vz;
    state.yaw = pkt.yaw;
    state.initialized = true;
  }
}

export function stepRemoteInterpolator(
  state: RemotePlayerInterpolator,
  rawDt: number,
  nowMs: number
): void {
  const dt = clampDt3D(rawDt);
  if (!state.initialized) return;

  // Tight dead-reckoning prediction (capped at 40ms so hiding/stopping behind cover never overshoots!)
  const ageSec = Math.min(0.04, Math.max(0, (nowMs - state.lastPacketAt) / 1000));
  const predX = state.targetX + state.targetVx * ageSec;
  const predY = state.targetY + (state.onGround ? 0 : state.targetVy * ageSec * 0.5);
  const predZ = state.targetZ + state.targetVz * ageSec;

  const distSq = (predX - state.x) ** 2 + (predY - state.y) ** 2 + (predZ - state.z) ** 2;
  if (distSq > 25) {
    // Teleport on huge divergence (respawn)
    state.x = predX;
    state.y = predY;
    state.z = predZ;
    state.yaw = state.targetYaw;
  } else {
    const posAlpha = 1 - Math.exp(-32 * dt);
    state.x += (predX - state.x) * posAlpha;
    state.y += (predY - state.y) * posAlpha;
    state.z += (predZ - state.z) * posAlpha;
    state.yaw = dampAngle(state.yaw, state.targetYaw, 26, dt);
  }

  state.vx = state.targetVx;
  state.vy = state.targetVy;
  state.vz = state.targetVz;

  if (state.pushAnimTimer > 0) {
    state.pushAnimTimer = Math.max(0, state.pushAnimTimer - dt);
  }
  if (state.knockdownTimer > 0) {
    state.knockdownTimer = Math.max(0, state.knockdownTimer - dt);
    if (state.knockdownTimer === 0) {
      state.knockedDown = false;
      state.getupTimer = GETUP_DURATION_3D;
    }
  } else if (state.getupTimer > 0) {
    state.getupTimer = Math.max(0, state.getupTimer - dt);
  }

  const spd = Math.hypot(state.vx, state.vz);
  if (state.onGround && spd > 0.4 && !state.knockedDown) {
    state.runCycle += spd * dt * 1.9;
  }
}
