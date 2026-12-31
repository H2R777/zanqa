import {
  getShootFormatMeta,
  getWeaponById,
  type ShootFormat,
  type TeamId,
  type WeaponId,
} from '../shared/types';
import {
  CLASH_CROUCH_HEIGHT,
  CLASH_HALF_D,
  CLASH_HALF_W,
  CLASH_WALL_HEIGHT,
  type CoverBox,
  type CoverKind,
  type RayAABBHit,
  createClashCovers,
  rayIntersectAABB,
} from '../shared/clashCovers';
export {
  CLASH_CROUCH_HEIGHT,
  CLASH_HALF_D,
  CLASH_HALF_W,
  CLASH_WALL_HEIGHT,
  type CoverBox,
  type CoverKind,
  type RayAABBHit,
  createClashCovers,
  rayIntersectAABB,
};
import {
  COYOTE_TIME_3D,
  DASH_COOLDOWN_3D,
  DASH_DURATION_3D,
  DASH_SPEED_3D,
  GETUP_DURATION_3D,
  GRAVITY_3D,
  GROUND_ACCEL_3D,
  AIR_ACCEL_3D,
  JUMP_BUFFER_TIME_3D,
  JUMP_VEL_3D,
  KNOCK_IMMUNITY_3D,
  MAX_FALL_SPEED_3D,
  PLAYER3D_HEIGHT,
  PLAYER3D_RADIUS,
  clampDt3D,
  computeCameraRelativeMove,
  dampAngle,
  forwardFromYaw,
  type Camera3DResult,
  type Player3DState,
} from './physics3d';

export const CLASH_PLAYER_MAX_HP = 200;
export const CLASH_RESPAWN_DELAY_SEC = 3.0;
export const CLASH_MOVE_SPEED = 7.6;
export const CLASH_CROUCH_SPEED = 4.2;
export const CLASH_PRONE_SPEED = 2.1;
export const CLASH_PRONE_HEIGHT = 0.85;
export const CLASH_ADS_SPEED_MULT = 0.68;
/** Free Fire sprint multiplier when the run stick is pushed fully or RUN held. */
export const CLASH_SPRINT_MULT = 1.25;

export interface SpawnPoint {
  id: string;
  team: 'A' | 'B';
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface ClashArenaMap {
  halfW: number;
  halfD: number;
  wallHeight: number;
  covers: CoverBox[];
  spawns: SpawnPoint[];
  /** Optional terrain height sampler (Verdant Ridge); undefined = flat y=0 plaza. */
  groundY?: (x: number, z: number) => number;
  /** Optional water surface height sampler; grounded movement cannot enter deep water. */
  waterY?: (x: number, z: number) => number;
}

/** Free-Fire-style ice wall (Gloo Wall): player-placed cover block. */
export interface IceWallBlock {
  id: string;
  ownerId: string;
  /** Center footprint position (y = base/feet level where it was placed) */
  x: number;
  y: number;
  z: number;
  /** rotation.y convention: local +Z (thickness axis) aligns with the
   *  placement facing direction (sin yaw, 0, cos yaw). */
  yaw: number;
}

export const ICE_WALL_WIDTH = 3.2;
export const ICE_WALL_HEIGHT = 2.4;
export const ICE_WALL_THICKNESS = 0.35;
export const ICE_WALL_MAX_PER_PLAYER = 3;

function raySlabEntryT(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  minX: number, minY: number, minZ: number,
  maxX: number, maxY: number, maxZ: number,
  maxT: number
): number | null {
  let tmin = 0;
  let tmax = maxT;
  const axes: Array<[number, number, number, number]> = [
    [ox, dx, minX, maxX],
    [oy, dy, minY, maxY],
    [oz, dz, minZ, maxZ],
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < lo || o > hi) return null;
    } else {
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}

function rayIntersectIceWall(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  wall: IceWallBlock,
  maxT: number
): number | null {
  const cos = Math.cos(wall.yaw);
  const sin = Math.sin(wall.yaw);
  const rx = ox - wall.x;
  const rz = oz - wall.z;
  const lox = rx * cos - rz * sin;
  const loz = rx * sin + rz * cos;
  const ldx = dx * cos - dz * sin;
  const ldz = dx * sin + dz * cos;
  const t = raySlabEntryT(
    lox, oy, loz, ldx, dy, ldz,
    -ICE_WALL_WIDTH / 2, wall.y, -ICE_WALL_THICKNESS / 2,
    ICE_WALL_WIDTH / 2, wall.y + ICE_WALL_HEIGHT, ICE_WALL_THICKNESS / 2,
    maxT
  );
  return t !== null && t > 0.05 ? t : null;
}

/** True when the shot segment origin->hit is blocked by an ice wall before reaching the hit point. */
export function segmentIntersectsIceWall(
  ox: number, oy: number, oz: number,
  hx: number, hy: number, hz: number,
  wall: IceWallBlock
): boolean {
  const t = rayIntersectIceWall(ox, oy, oz, hx - ox, hy - oy, hz - oz, wall, 1);
  return t !== null && t < 0.98;
}

export interface ClashPlayerState extends Player3DState {
  team: TeamId;
  weapon: WeaponId;
  alive: boolean;
  respawnTimer: number;
  fireCooldown: number;
  crouching: boolean;
  prone: boolean;
  ads: boolean;
  /** Sprint toggle latch (FF-style): flipped by RUN button/key edge, cancels on steer/aim. */
  sprintLatched: boolean;
  sprintSteerTimer: number;
  kills: number;
  deaths: number;
  shotsFired: number;
  shootAnimTimer: number;
  hitFlashTimer: number;
  damageFlashTimer: number;
}

export interface ClashInput {
  moveForward: number;
  moveRight: number;
  camYaw: number;
  camPitch: number;
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  jumpJustReleased: boolean;
  dashJustPressed: boolean;
  crouchHeld: boolean;
  adsHeld: boolean;
  fireHeld: boolean;
  /** True when movement comes from the analog run stick (tilt scales walk speed only). */
  fromAnalog?: boolean;
  /** Joystick tilt magnitude 0..1 (only meaningful when fromAnalog). */
  analogMag?: number;
  /** Sprint toggle edge (RUN button tap / sprint key press) — flips the sprint latch. */
  sprintTogglePressed?: boolean;
  /** Prone (lying flat) held/toggled. */
  proneHeld?: boolean;
}

export interface ClashTargetPlayer {
  id: string;
  x: number;
  y: number;
  z: number;
  alive: boolean;
  crouching?: boolean;
  prone?: boolean;
  team?: TeamId;
}

export interface HitScanResult {
  originX: number;
  originY: number;
  originZ: number;
  hitX: number;
  hitY: number;
  hitZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  distance: number;
  hitCoverId: string | null;
  hitCoverKind: CoverKind | null;
  hitPlayerId: string | null;
  headshot: boolean;
  damage: number;
}

export function createClashArenaMap(): ClashArenaMap {
  const halfW = CLASH_HALF_W;
  const halfD = CLASH_HALF_D;
  const wallH = CLASH_WALL_HEIGHT;
  const covers = createClashCovers();

  // 8 clear spawn positions (4 per side) with clean sightlines & no cover overlap
  const spawns: SpawnPoint[] = [
    { id: 'spawn-a-1', team: 'A', x: -22.5, y: 0, z: -2.2, yaw: Math.PI / 2 },
    { id: 'spawn-a-2', team: 'A', x: -22.5, y: 0, z: 2.2, yaw: Math.PI / 2 },
    { id: 'spawn-a-3', team: 'A', x: -22.5, y: 0, z: -10.8, yaw: Math.PI / 2 },
    { id: 'spawn-a-4', team: 'A', x: -22.5, y: 0, z: 10.8, yaw: Math.PI / 2 },
    { id: 'spawn-b-1', team: 'B', x: 22.5, y: 0, z: 2.2, yaw: -Math.PI / 2 },
    { id: 'spawn-b-2', team: 'B', x: 22.5, y: 0, z: -2.2, yaw: -Math.PI / 2 },
    { id: 'spawn-b-3', team: 'B', x: 22.5, y: 0, z: 10.8, yaw: -Math.PI / 2 },
    { id: 'spawn-b-4', team: 'B', x: 22.5, y: 0, z: -10.8, yaw: -Math.PI / 2 },
  ];

  return { halfW, halfD, wallHeight: wallH, covers, spawns };
}

export function assignBalancedTeam(
  format: ShootFormat,
  existingTeams: TeamId[]
): TeamId {
  if (format === 'ffa') return 'ffa';
  let countA = 0;
  let countB = 0;
  for (const t of existingTeams) {
    if (t === 'A') countA += 1;
    else if (t === 'B') countB += 1;
  }
  return countA <= countB ? 'A' : 'B';
}

export function pickRespawnPoint(
  map: ClashArenaMap,
  team: TeamId,
  enemies: Array<{ x: number; z: number; alive?: boolean }> = [],
  seedIndex = 0
): SpawnPoint {
  const pool =
    team === 'ffa'
      ? map.spawns
      : map.spawns.filter((s) => s.team === team);
  const candidates = pool.length > 0 ? pool : map.spawns;
  const activeEnemies = enemies.filter((e) => e.alive !== false);
  if (activeEnemies.length === 0) {
    return candidates[Math.abs(seedIndex) % candidates.length];
  }

  // Pick spawn maximizing distance to nearest live enemy
  let best = candidates[0];
  let bestMinDist = -1;
  for (const sp of candidates) {
    let minDist = Infinity;
    for (const en of activeEnemies) {
      const d = Math.hypot(sp.x - en.x, sp.z - en.z);
      if (d < minDist) minDist = d;
    }
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      best = sp;
    }
  }
  return best;
}

export function createClashPlayer(
  spawn: SpawnPoint,
  team: TeamId,
  weapon: WeaponId = 'ak47'
): ClashPlayerState {
  return {
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw,
    onGround: true,
    jumpsRemaining: 1,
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
    invulnTimer: 0.8,
    hp: CLASH_PLAYER_MAX_HP,
    maxHp: CLASH_PLAYER_MAX_HP,
    safeX: spawn.x,
    safeY: spawn.y,
    safeZ: spawn.z,
    scaleX: 1,
    scaleY: 1,
    runCycle: 0,
    comboCount: 0,
    comboTimer: 0,
    score: 0,
    momentum: 0,
    standingPlatformId: 'floor',
    animState: 'idle',
    team,
    weapon,
    alive: true,
    respawnTimer: 0,
    fireCooldown: 0,
    crouching: false,
    prone: false,
    ads: false,
    sprintLatched: false,
    sprintSteerTimer: 0,
    kills: 0,
    deaths: 0,
    shotsFired: 0,
    shootAnimTimer: 0,
    hitFlashTimer: 0,
    damageFlashTimer: 0,
  };
}

/** Slab-method ray vs axis-aligned box intersection. Returns nearest positive hit. */


/** Tests a ray against a player's vertical capsule/box with headshot zone detection. */
export function rayIntersectPlayer(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  target: ClashTargetPlayer,
  maxDist: number
): { t: number; x: number; y: number; z: number; headshot: boolean } | null {
  if (!target.alive) return null;
  const h = target.prone ? CLASH_PRONE_HEIGHT : target.crouching ? CLASH_CROUCH_HEIGHT : PLAYER3D_HEIGHT;
  const hit = rayIntersectAABB(
    ox,
    oy,
    oz,
    dx,
    dy,
    dz,
    {
      x: target.x,
      y: target.y + h / 2,
      z: target.z,
      w: PLAYER3D_RADIUS * 2.15,
      h,
      d: PLAYER3D_RADIUS * 2.15,
    },
    maxDist
  );
  if (!hit) return null;
  const headThresholdY = target.y + h * 0.72;
  return {
    t: hit.t,
    x: hit.x,
    y: hit.y,
    z: hit.z,
    headshot: hit.y >= headThresholdY,
  };
}

export function getEyePosition(player: Pick<ClashPlayerState, 'x' | 'y' | 'z' | 'crouching' | 'prone'>) {
  return {
    x: player.x,
    y: player.y + (player.prone ? 0.92 : player.crouching ? 1.02 : 1.46),
    z: player.z,
  };
}

export function directionFromYawPitch(yaw: number, pitch: number) {
  const cosP = Math.cos(pitch);
  return {
    x: Math.sin(yaw) * cosP,
    y: -Math.sin(pitch),
    z: Math.cos(yaw) * cosP,
  };
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Free-Fire-style aim assist: bends the shot direction toward the chest of
 * the enemy closest to the crosshair, within a small cone. Partial blend
 * keeps it gentle (no yank-to-head), and the aim point is the torso.
 * Returns the adjusted yaw/pitch to pass to resolveClashShot.
 */
export function computeAimAssist(
  eye: { x: number; y: number; z: number },
  camYaw: number,
  camPitch: number,
  enemies: ClashTargetPlayer[],
  coneRad: number,
  blend: number,
  maxDist: number,
  /** 0 = chest lock; 1 = climbed to head height (Free Fire drag-up while firing). */
  riseT = 0
): { yaw: number; pitch: number; targetId: string | null } {
  const fwd = directionFromYawPitch(camYaw, camPitch);
  let best: { id: string; angle: number; yaw: number; pitch: number } | null = null;
  for (const t of enemies) {
    if (!t.alive) continue;
    const chestY = t.y + (t.prone ? 0.42 : t.crouching ? 0.68 : 1.02);
    const headY = t.y + (t.prone ? 0.7 : t.crouching ? 1.12 : 1.5);
    const rr = Math.max(0, Math.min(1, riseT));
    const aimY = chestY + (headY - chestY) * rr;
    const dx = t.x - eye.x;
    const dy = aimY - eye.y;
    const dz = t.z - eye.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.5 || dist > maxDist) continue;
    const dot = Math.max(-1, Math.min(1, (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist));
    const angle = Math.acos(dot);
    if (angle > coneRad) continue;
    if (!best || angle < best.angle) {
      best = {
        id: t.id,
        angle,
        yaw: Math.atan2(dx, dz),
        pitch: Math.atan2(-dy, Math.hypot(dx, dz)),
      };
    }
  }
  if (!best) return { yaw: camYaw, pitch: camPitch, targetId: null };
  const dyaw = wrapAngle(best.yaw - camYaw);
  const clampedBlend = Math.max(0, Math.min(1, blend));
  return {
    yaw: camYaw + dyaw * clampedBlend,
    pitch: camPitch + (best.pitch - camPitch) * clampedBlend,
    targetId: best.id,
  };
}

/** Performs an infinite-ammo hitscan shot with cover blocking and headshot detection. */
export function resolveClashShot(
  shooter: ClashPlayerState,
  map: ClashArenaMap,
  targets: ClashTargetPlayer[],
  camYaw: number,
  camPitch: number,
  spreadSeed = 0,
  iceWalls: IceWallBlock[] = []
): HitScanResult {
  const def = getWeaponById(shooter.weapon);
  const eye = getEyePosition(shooter);
  const spread = shooter.ads ? def.adsSpreadRad : def.spreadRad;
  // Deterministic optional spread when seed provided (unit tests), otherwise natural jitter
  const s1 = spreadSeed === 0 ? (Math.random() - 0.5) * 2 : Math.sin(spreadSeed * 12.9898);
  const s2 = spreadSeed === 0 ? (Math.random() - 0.5) * 2 : Math.cos(spreadSeed * 78.233);
  const dir = directionFromYawPitch(
    camYaw + s1 * spread,
    camPitch + s2 * spread * 0.65
  );

  // Ground intersection: terrain raymarch on heightfield maps, plain y=0
  // plane on the flat plaza.
  let bestT = def.range;
  let hitCoverId: string | null = null;
  let hitCoverKind: CoverKind | null = null;
  if (map.groundY) {
    const above = eye.y - (map.groundY(eye.x, eye.z) + 0.02);
    if (above > 0) {
      let prevT = 0.5;
      for (let t = 2.5; t <= Math.min(bestT, 500); t += 2.5) {
        const px = eye.x + dir.x * t;
        const py = eye.y + dir.y * t;
        const pz = eye.z + dir.z * t;
        if (py <= map.groundY(px, pz) + 0.02) {
          let lo = prevT;
          let hi = t;
          for (let k = 0; k < 5; k++) {
            const mid = (lo + hi) / 2;
            const mx = eye.x + dir.x * mid;
            const my = eye.y + dir.y * mid;
            const mz = eye.z + dir.z * mid;
            if (my <= map.groundY(mx, mz) + 0.02) hi = mid;
            else lo = mid;
          }
          if (hi < bestT) {
            bestT = hi;
            hitCoverId = 'ground';
            hitCoverKind = 'wall';
          }
          break;
        }
        prevT = t;
      }
    }
  } else if (dir.y < -0.001) {
    const tGround = -eye.y / dir.y;
    if (tGround > 0.05 && tGround < bestT) {
      bestT = tGround;
      hitCoverId = 'ground';
      hitCoverKind = 'wall';
    }
  }

  // Check all solid cover AABBs (crates, cars, trees, perimeter walls)
  for (const c of map.covers) {
    const hit = rayIntersectAABB(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, c, bestT);
    if (hit && hit.t < bestT) {
      bestT = hit.t;
      hitCoverId = c.id;
      hitCoverKind = c.kind;
    }
  }

  // Check player-placed ice walls (oriented boxes) blocking the shot
  for (const w of iceWalls) {
    const hit = rayIntersectIceWall(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, w, bestT);
    if (hit !== null && hit < bestT) {
      bestT = hit;
      hitCoverId = w.id;
      hitCoverKind = 'wall';
    }
  }

  // Check enemy players closer than the nearest cover hit
  let hitPlayerId: string | null = null;
  let headshot = false;
  for (const t of targets) {
    if (!t.alive) continue;
    // Prevent friendly fire in team modes
    if (shooter.team !== 'ffa' && t.team && t.team === shooter.team) continue;
    const pHit = rayIntersectPlayer(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, t, bestT);
    if (pHit && pHit.t < bestT) {
      bestT = pHit.t;
      hitPlayerId = t.id;
      headshot = pHit.headshot;
      hitCoverId = null;
      hitCoverKind = null;
    }
  }

  const damage = hitPlayerId
    ? headshot
      ? def.headshotDamage
      : def.damage
    : 0;

  return {
    originX: eye.x,
    originY: eye.y,
    originZ: eye.z,
    hitX: eye.x + dir.x * bestT,
    hitY: eye.y + dir.y * bestT,
    hitZ: eye.z + dir.z * bestT,
    dirX: dir.x,
    dirY: dir.y,
    dirZ: dir.z,
    distance: bestT,
    hitCoverId,
    hitCoverKind,
    hitPlayerId,
    headshot,
    damage,
  };
}

/** Over-the-shoulder TPS camera with ADS zoom & cover-box pull-in. */
export function computeClashCamera(
  player: Pick<ClashPlayerState, 'x' | 'y' | 'z' | 'crouching' | 'prone' | 'ads'>,
  camYaw: number,
  camPitch: number,
  map: ClashArenaMap
): Camera3DResult {
  const safePitch = Math.max(-0.55, Math.min(0.68, camPitch));
  const fwdX = Math.sin(camYaw);
  const fwdZ = Math.cos(camYaw);
  const rightX = -fwdZ;
  const rightZ = fwdX;

  const dist = player.ads ? 2.85 : 4.55;
  const shoulder = player.ads ? 0.8 : 0.86;
  const targetHeight = player.prone ? 0.85 : player.crouching ? 1.12 : 1.5;

  const pivotX = player.x + rightX * shoulder * 0.6;
  const pivotY = player.y + targetHeight;
  const pivotZ = player.z + rightZ * shoulder * 0.6;

  const horizDist = Math.cos(safePitch) * dist;
  const vertOffset = Math.sin(safePitch) * dist;

  const desiredX = pivotX - fwdX * horizDist + rightX * (shoulder * 0.4);
  const desiredZ = pivotZ - fwdZ * horizDist + rightZ * (shoulder * 0.4);
  const floorY = map.groundY ? map.groundY(desiredX, desiredZ) + 0.45 : 0.55;
  const desiredY = Math.max(floorY, pivotY + vertOffset + 0.25);

  const rx = desiredX - pivotX;
  const ry = desiredY - pivotY;
  const rz = desiredZ - pivotZ;
  const rayLen = Math.hypot(rx, ry, rz) || 1;

  let bestDist = rayLen;
  let clipped = false;
  for (const c of map.covers) {
    const hit = rayIntersectAABB(
      pivotX,
      pivotY,
      pivotZ,
      rx / rayLen,
      ry / rayLen,
      rz / rayLen,
      // Spherecast-equivalent: ray vs cover expanded by the camera radius
      { x: c.x, y: c.y, z: c.z, w: c.w + 0.7, h: c.h + 0.5, d: c.d + 0.7 },
      bestDist
    );
    if (hit && hit.t < bestDist) {
      // Floor keeps the camera out of the character's head when hugging cover
      bestDist = Math.max(player.ads ? 1.95 : 2.25, hit.t - 0.18);
      clipped = true;
    }
  }

  const ratio = bestDist / rayLen;
  const camX = pivotX + rx * ratio;
  const camY = Math.max(player.y + 0.52, pivotY + ry * ratio);
  const camZ = pivotZ + rz * ratio;

  const lookDist = 24;
  const dir = directionFromYawPitch(camYaw, safePitch);
  return {
    camX,
    camY,
    camZ,
    lookX: pivotX + dir.x * lookDist,
    lookY: pivotY + dir.y * lookDist,
    lookZ: pivotZ + dir.z * lookDist,
    clipped,
  };
}

export interface StepClashResult {
  jumped: boolean;
  landed: boolean;
  dashed: boolean;
  recoveredFromKnockdown: boolean;
}

/** Steps player movement, crouch, jump, dash, push/knockdown & cover AABB collision. */
export function stepClashPlayer(
  player: ClashPlayerState,
  input: ClashInput,
  map: ClashArenaMap,
  rawDt: number,
  iceWalls: IceWallBlock[] = []
): StepClashResult {
  const dt = clampDt3D(rawDt);
  const out: StepClashResult = {
    jumped: false,
    landed: false,
    dashed: false,
    recoveredFromKnockdown: false,
  };

  if (player.fireCooldown > 0) player.fireCooldown = Math.max(0, player.fireCooldown - dt);
  if (player.shootAnimTimer > 0) player.shootAnimTimer = Math.max(0, player.shootAnimTimer - dt);
  if (player.hitFlashTimer > 0) player.hitFlashTimer = Math.max(0, player.hitFlashTimer - dt);
  if (player.damageFlashTimer > 0) player.damageFlashTimer = Math.max(0, player.damageFlashTimer - dt);
  if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  if (player.pushCooldown > 0) player.pushCooldown = Math.max(0, player.pushCooldown - dt);
  if (player.pushTimer > 0) player.pushTimer = Math.max(0, player.pushTimer - dt);
  if (player.knockImmunityTimer > 0) {
    player.knockImmunityTimer = Math.max(0, player.knockImmunityTimer - dt);
  }

  const sd = 1 - Math.exp(-15 * dt);
  player.scaleX += (1 - player.scaleX) * sd;
  player.scaleY += (1 - player.scaleY) * sd;

  if (!player.alive) {
    player.respawnTimer = Math.max(0, player.respawnTimer - dt);
    player.animState = 'knockdown';
    return out;
  }

  // Knockdown -> Getup lifecycle (from Push button)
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
      out.recoveredFromKnockdown = true;
    }
  }

  const stunned = player.knockdownTimer > 0 || player.getupTimer > 0 || wasKnocked;
  player.prone = !stunned && input.proneHeld === true && player.onGround && !input.crouchHeld;
  player.crouching = !stunned && input.crouchHeld && player.onGround && !player.prone;
  player.ads = !stunned && input.adsHeld;

  if (!stunned && input.jumpJustPressed) {
    player.jumpBufferTimer = JUMP_BUFFER_TIME_3D;
  } else if (player.jumpBufferTimer > 0) {
    player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
  }

  if (player.onGround) {
    player.coyoteTimer = COYOTE_TIME_3D;
    player.jumpsRemaining = 1;
  } else if (player.coyoteTimer > 0) {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }

  const move = stunned
    ? { x: 0, z: 0, mag: 0 }
    : computeCameraRelativeMove(input.moveForward, input.moveRight, input.camYaw);

  // Free Fire facing: the body follows the movement heading while moving (the
  // camera orbits freely and never drags the character around); it aligns to
  // the aim line only while ADS/firing. Idle keeps the last facing.
  if (!stunned) {
    if (input.adsHeld || input.fireHeld || player.shootAnimTimer > 0) {
      player.yaw = dampAngle(player.yaw, input.camYaw, 22, dt);
    } else if (move.mag > 0.18) {
      player.yaw = dampAngle(player.yaw, Math.atan2(move.x, move.z), 12, dt);
    }
  }

  const weapon = getWeaponById(player.weapon);
  if (!stunned && input.dashJustPressed && player.dashCooldown <= 0 && player.dashTimer <= 0) {
    const dashDir = move.mag > 0.1 ? move : forwardFromYaw(input.camYaw);
    player.vx = dashDir.x * DASH_SPEED_3D;
    player.vz = dashDir.z * DASH_SPEED_3D;
    player.dashTimer = DASH_DURATION_3D;
    player.dashCooldown = DASH_COOLDOWN_3D;
    player.scaleX = 1.18;
    player.scaleY = 0.84;
    out.dashed = true;
  }

  // Free Fire sprint latch: RUN button/key edge toggles it; WASD/analog alone
  // never sprint. Cancels cleanly on ADS/crouch/prone/death or sustained
  // off-axis steering (>55° from camera-forward) and never auto re-engages.
  if (input.sprintTogglePressed) player.sprintLatched = !player.sprintLatched;
  if (!player.alive || stunned || player.ads || player.crouching || player.prone) player.sprintLatched = false;
  const camFwdX = Math.sin(input.camYaw);
  const camFwdZ = Math.cos(input.camYaw);
  const fwdDot = move.mag > 0.05 ? (move.x * camFwdX + move.z * camFwdZ) / move.mag : 1;
  if (player.sprintLatched && move.mag > 0.25 && fwdDot < 0.5) {
    player.sprintSteerTimer += dt;
    if (player.sprintSteerTimer > 0.12) {
      player.sprintLatched = false;
      player.sprintSteerTimer = 0;
    }
  } else {
    player.sprintSteerTimer = 0;
  }
  const sprinting =
    player.sprintLatched && !player.prone && !player.crouching && !player.ads && player.onGround && fwdDot > 0.5;
  const sprintMult = sprinting ? CLASH_SPRINT_MULT : 1;

  const baseSpeed = player.prone ? CLASH_PRONE_SPEED : player.crouching ? CLASH_CROUCH_SPEED : CLASH_MOVE_SPEED;
  const maxSpd = baseSpeed * weapon.moveSpeedMult * sprintMult * (player.ads ? CLASH_ADS_SPEED_MULT : 1);

  if (player.dashTimer > 0) {
    player.dashTimer = Math.max(0, player.dashTimer - dt);
  } else if (stunned) {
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

  if (!stunned && player.jumpBufferTimer > 0 && player.coyoteTimer > 0) {
    player.vy = JUMP_VEL_3D * 0.9;
    player.onGround = false;
    player.coyoteTimer = 0;
    player.jumpBufferTimer = 0;
    player.crouching = false;
    player.prone = false;
    player.scaleX = 0.86;
    player.scaleY = 1.16;
    out.jumped = true;
  }
  if (input.jumpJustReleased && player.vy > 3.2) {
    player.vy *= 0.52;
  }

  if (player.dashTimer <= 0) {
    player.vy = Math.max(-MAX_FALL_SPEED_3D, player.vy - GRAVITY_3D * dt);
  }

  const prevX = player.x;
  const prevY = player.y;
  const prevZ = player.z;
  const wasOnGround = player.onGround;

  // Heightfield maps (Verdant Ridge): while grounded on terrain, block walking
  // up impassable slopes or into deep water. Cover tops (bridge decks, roofs)
  // stay walkable via the cover pass below. Skipped on the flat plaza.
  if (map.groundY && wasOnGround) {
    const nx = Math.max(-map.halfW + PLAYER3D_RADIUS, Math.min(map.halfW - PLAYER3D_RADIUS, player.x + player.vx * dt));
    const nz = Math.max(-map.halfD + PLAYER3D_RADIUS, Math.min(map.halfD - PLAYER3D_RADIUS, player.z + player.vz * dt));
    let blocked = false;
    if (player.standingPlatformId === 'floor' && map.groundY(nx, nz) - player.y > 1.15) {
      blocked = true;
    }
    if (!blocked && map.waterY && player.y >= map.waterY(player.x, player.z) - 0.45) {
      let support = map.groundY(nx, nz);
      for (const c of map.covers) {
        if (c.kind === 'tree') continue;
        const topY = c.y + c.h / 2;
        if (
          topY > support &&
          topY <= player.y + 0.6 &&
          Math.abs(nx - c.x) < c.w / 2 + PLAYER3D_RADIUS &&
          Math.abs(nz - c.z) < c.d / 2 + PLAYER3D_RADIUS
        ) {
          support = topY;
        }
      }
      if (support < map.waterY(nx, nz) - 0.45) blocked = true;
    }
    if (blocked) {
      player.vx = 0;
      player.vz = 0;
    }
  }

  player.x = Math.max(-map.halfW + PLAYER3D_RADIUS, Math.min(map.halfW - PLAYER3D_RADIUS, player.x + player.vx * dt));
  player.z = Math.max(-map.halfD + PLAYER3D_RADIUS, Math.min(map.halfD - PLAYER3D_RADIUS, player.z + player.vz * dt));
  player.y += player.vy * dt;

  player.onGround = false;
  const terrainGround = map.groundY ? map.groundY(player.x, player.z) : 0;
  if (player.y <= terrainGround) {
    player.y = terrainGround;
    player.vy = 0;
    player.onGround = true;
    player.standingPlatformId = 'floor';
    if (!wasOnGround) {
      player.scaleX = 1.16;
      player.scaleY = 0.84;
      out.landed = true;
    }
  }

  const bodyH = player.prone ? CLASH_PRONE_HEIGHT : player.crouching ? CLASH_CROUCH_HEIGHT : PLAYER3D_HEIGHT;

  // Collide player with cover boxes (landing on top of low crates/cars OR horizontal push-out)
  for (const c of map.covers) {
    if (c.kind === 'wall') {
      const hx = c.w / 2 + PLAYER3D_RADIUS;
      const hz = c.d / 2 + PLAYER3D_RADIUS;
      if (Math.abs(player.x - c.x) < hx && Math.abs(player.z - c.z) < hz) {
        const penX = hx - Math.abs(player.x - c.x);
        const penZ = hz - Math.abs(player.z - c.z);
        if (penX < penZ) {
          player.x = prevX >= c.x ? c.x + hx : c.x - hx;
          player.vx = 0;
        } else {
          player.z = prevZ >= c.z ? c.z + hz : c.z - hz;
          player.vz = 0;
        }
      }
      continue;
    }

    const topY = c.y + c.h / 2;
    const botY = c.y - c.h / 2;
    const hx = c.w / 2 + PLAYER3D_RADIUS;
    const hz = c.d / 2 + PLAYER3D_RADIUS;
    const overlapX = Math.abs(player.x - c.x) < hx;
    const overlapZ = Math.abs(player.z - c.z) < hz;
    if (!overlapX || !overlapZ) continue;

    // Stand on top of crates or car hoods/roofs
    if (c.kind !== 'tree' && player.vy <= 0 && prevY >= topY - 0.38 && player.y <= topY) {
      player.y = topY;
      player.vy = 0;
      player.onGround = true;
      player.standingPlatformId = c.id;
      if (!wasOnGround) out.landed = true;
      continue;
    }

    if (player.y >= topY - 0.1 || player.y + bodyH <= botY + 0.08) continue;

    const penX = hx - Math.abs(player.x - c.x);
    const penZ = hz - Math.abs(player.z - c.z);
    if (penX < penZ) {
      player.x = prevX >= c.x ? c.x + hx : c.x - hx;
      player.vx = 0;
    } else {
      player.z = prevZ >= c.z ? c.z + hz : c.z - hz;
      player.vz = 0;
    }
  }

  // Collide with ice walls (oriented boxes): stand on top, else push out horizontally
  for (const w of iceWalls) {
    const topY = w.y + ICE_WALL_HEIGHT;
    if (player.vy <= 0 && prevY >= topY - 0.38 && player.y <= topY) {
      const cos0 = Math.cos(w.yaw);
      const sin0 = Math.sin(w.yaw);
      const ddx = player.x - w.x;
      const ddz = player.z - w.z;
      const llx = ddx * cos0 - ddz * sin0;
      const llz = ddx * sin0 + ddz * cos0;
      if (Math.abs(llx) < ICE_WALL_WIDTH / 2 + PLAYER3D_RADIUS && Math.abs(llz) < ICE_WALL_THICKNESS / 2 + PLAYER3D_RADIUS) {
        player.y = topY;
        player.vy = 0;
        player.onGround = true;
        player.standingPlatformId = w.id;
        if (!wasOnGround) out.landed = true;
        continue;
      }
    }
    if (player.y >= topY - 0.1 || player.y + bodyH <= w.y + 0.08) continue;
    const cos = Math.cos(w.yaw);
    const sin = Math.sin(w.yaw);
    const dx = player.x - w.x;
    const dz = player.z - w.z;
    let lx = dx * cos - dz * sin;
    let lz = dx * sin + dz * cos;
    const hx = ICE_WALL_WIDTH / 2 + PLAYER3D_RADIUS;
    const hz = ICE_WALL_THICKNESS / 2 + PLAYER3D_RADIUS;
    if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue;
    const penX = hx - Math.abs(lx);
    const penZ = hz - Math.abs(lz);
    let lvx = player.vx * cos - player.vz * sin;
    let lvz = player.vx * sin + player.vz * cos;
    if (penX < penZ) {
      const pdx = prevX - w.x;
      const pdz = prevZ - w.z;
      const plx = pdx * cos - pdz * sin;
      lx = plx >= 0 ? hx : -hx;
      lvx = 0;
    } else {
      const pdx = prevX - w.x;
      const pdz = prevZ - w.z;
      const plz = pdx * sin + pdz * cos;
      lz = plz >= 0 ? hz : -hz;
      lvz = 0;
    }
    player.x = w.x + lx * cos + lz * sin;
    player.z = w.z - lx * sin + lz * cos;
    player.vx = lvx * cos + lvz * sin;
    player.vz = -lvx * sin + lvz * cos;
  }

  const finalSpeed = Math.hypot(player.vx, player.vz);
  if (player.onGround && finalSpeed > 0.4 && !stunned) {
    player.runCycle += finalSpeed * dt * 2.0;
  }

  if (player.knockdownTimer > 0) player.animState = 'knockdown';
  else if (player.getupTimer > 0) player.animState = 'getup';
  else if (player.pushTimer > 0) player.animState = 'push';
  else if (player.dashTimer > 0) player.animState = 'dash';
  else if (player.shootAnimTimer > 0) player.animState = 'shoot';
  else if (!player.onGround) player.animState = player.vy >= 0 ? 'jump' : 'fall';
  else if (player.prone) player.animState = 'prone';
  else if (player.crouching) player.animState = 'crouch';
  else if (finalSpeed > 0.5) player.animState = 'run';
  else player.animState = 'idle';

  return out;
}

export function checkShootMatchWinner(
  format: ShootFormat,
  teamAScore: number,
  teamBScore: number,
  players: Array<{ id: string; name: string; kills: number }>
): { matchOver: boolean; winnerTeam: TeamId | null; winnerPlayerId: string | null; winnerName: string | null } {
  const target = getShootFormatMeta(format).targetKills;
  if (format === 'ffa') {
    const top = players.find((p) => p.kills >= target);
    if (top) {
      return { matchOver: true, winnerTeam: 'ffa', winnerPlayerId: top.id, winnerName: top.name };
    }
    return { matchOver: false, winnerTeam: null, winnerPlayerId: null, winnerName: null };
  }
  if (teamAScore >= target) {
    return { matchOver: true, winnerTeam: 'A', winnerPlayerId: null, winnerName: 'Team A' };
  }
  if (teamBScore >= target) {
    return { matchOver: true, winnerTeam: 'B', winnerPlayerId: null, winnerName: 'Team B' };
  }
  return { matchOver: false, winnerTeam: null, winnerPlayerId: null, winnerName: null };
}

export function isSquadEliminationFormat(format: ShootFormat): boolean {
  return format === '2v2' || format === '4v4';
}

export interface SpectateCandidate {
  id: string;
  team: TeamId;
  alive: boolean;
  x: number;
  y: number;
  z: number;
  yaw?: number;
}

/**
 * Picks who to watch after elimination:
 * 1) Prefers your killer (if still alive)
 * 2) Otherwise any alive teammate (in team modes)
 * 3) Otherwise any alive opponent
 */
export function pickSpectateTargetId(
  preferredId: string | null,
  candidates: SpectateCandidate[],
  myTeam: TeamId
): string | null {
  const alive = candidates.filter((c) => c.alive);
  if (alive.length === 0) return null;
  if (preferredId) {
    const match = alive.find((c) => c.id === preferredId);
    if (match) return match.id;
  }
  if (myTeam !== 'ffa') {
    const mate = alive.find((c) => c.team === myTeam);
    if (mate) return mate.id;
  }
  return alive[0].id;
}

export function cycleSpectateTargetId(
  currentId: string | null,
  aliveIds: string[],
  dir: 1 | -1
): string | null {
  if (aliveIds.length === 0) return null;
  const idx = currentId ? aliveIds.indexOf(currentId) : -1;
  if (idx === -1) return aliveIds[0];
  const next = (idx + dir + aliveIds.length) % aliveIds.length;
  return aliveIds[next];
}

/**
 * Computes a smooth over-the-shoulder spectator camera orbiting a live target
 * without clipping through arena crates or boundary walls.
 */
export function computeSpectateCamera(
  target: { x: number; y: number; z: number },
  camYaw: number,
  camPitch: number,
  map: ClashArenaMap
): Camera3DResult {
  const clampedPitch = Math.max(-0.45, Math.min(0.65, camPitch));
  const pivotX = target.x;
  const pivotY = target.y + 1.55;
  const pivotZ = target.z;
  const dist = 4.6;
  const cosP = Math.cos(clampedPitch);
  const sinP = Math.sin(clampedPitch);
  const offX = -Math.sin(camYaw) * cosP * dist;
  const offY = sinP * dist + 0.9;
  const offZ = -Math.cos(camYaw) * cosP * dist;
  let camX = pivotX + offX;
  let camY = Math.max(0.95, pivotY + offY);
  let camZ = pivotZ + offZ;

  // Pull camera inside outer walls
  camX = Math.max(-map.halfW + 0.7, Math.min(map.halfW - 0.7, camX));
  camZ = Math.max(-map.halfD + 0.7, Math.min(map.halfD - 0.7, camZ));

  // Raycast pivot -> desired camera so cover blocks camera cleanly
  const dirX = camX - pivotX;
  const dirY = camY - pivotY;
  const dirZ = camZ - pivotZ;
  const len = Math.hypot(dirX, dirY, dirZ);
  let clipped = false;
  if (len > 0.2) {
    const ndx = dirX / len;
    const ndy = dirY / len;
    const ndz = dirZ / len;
    let bestT = len;
    for (const c of map.covers) {
      const hit = rayIntersectAABB(pivotX, pivotY, pivotZ, ndx, ndy, ndz, { x: c.x, y: c.y, z: c.z, w: c.w + 0.7, h: c.h + 0.5, d: c.d + 0.7 }, len);
      if (hit && hit.t < bestT) {
        bestT = Math.max(2.0, hit.t - 0.35);
        clipped = true;
      }
    }
    if (bestT < len) {
      camX = pivotX + ndx * bestT;
      camY = Math.max(0.95, pivotY + ndy * bestT);
      camZ = pivotZ + ndz * bestT;
    }
  }

  return {
    camX,
    camY,
    camZ,
    lookX: pivotX,
    lookY: pivotY,
    lookZ: pivotZ,
    clipped,
  };
}

