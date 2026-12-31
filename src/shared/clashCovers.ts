/**
 * Zero-dependency shared cover geometry & ray-AABB line-of-sight validation
 * imported by BOTH client physics/rendering (`src/game/clashArena.ts`) and
 * authoritative server combat validation (`server.ts`, including native `node server.ts`).
 */

export const CLASH_HALF_W = 26; // 52m wide plaza (-26..+26)
export const CLASH_HALF_D = 22; // 44m deep plaza (-22..+22)
export const CLASH_WALL_HEIGHT = 4.8;
export const CLASH_CROUCH_HEIGHT = 1.2;
export const CLASH_STAND_HEIGHT = 1.78;
export const CLASH_PLAYER_RADIUS = 0.42;

export type CoverKind = 'wall' | 'crate' | 'car' | 'tree' | 'planter';

export interface CoverBox {
  id: string;
  kind: CoverKind;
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
  /** Visual variant: crate style, car type (taxi/sedan/van), or tree type (palm/olive) */
  variant?: 'low' | 'tall' | 'taxi' | 'sedan' | 'van' | 'palm' | 'olive';
  /** Orientation hint for cars in radians (0 = along Z, PI/2 = along X) */
  rotY?: number;
  /** Optional accent color hex for vehicles/crates */
  accent?: string;
}

export interface RayAABBHit {
  t: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

export function createClashCovers(): CoverBox[] {
  const halfW = CLASH_HALF_W;
  const halfD = CLASH_HALF_D;
  const wallH = CLASH_WALL_HEIGHT;
  const wallT = 1.4;

  return [
    // Perimeter Medina kasbah walls
    {
      id: 'wall-north',
      kind: 'wall',
      x: 0,
      y: wallH / 2,
      z: -halfD - wallT / 2,
      w: halfW * 2 + wallT * 2,
      h: wallH,
      d: wallT,
    },
    {
      id: 'wall-south',
      kind: 'wall',
      x: 0,
      y: wallH / 2,
      z: halfD + wallT / 2,
      w: halfW * 2 + wallT * 2,
      h: wallH,
      d: wallT,
    },
    {
      id: 'wall-west',
      kind: 'wall',
      x: -halfW - wallT / 2,
      y: wallH / 2,
      z: 0,
      w: wallT,
      h: wallH,
      d: halfD * 2,
    },
    {
      id: 'wall-east',
      kind: 'wall',
      x: halfW + wallT / 2,
      y: wallH / 2,
      z: 0,
      w: wallT,
      h: wallH,
      d: halfD * 2,
    },

    // --- Center street vehicles (Otomobilat) — symmetrical tactical lane ---
    {
      id: 'car-taxi-center-a',
      kind: 'car',
      x: -5.2,
      y: 0.78,
      z: -2.8,
      w: 2.0,
      h: 1.56,
      d: 4.3,
      variant: 'taxi',
      rotY: 0,
      accent: '#dc2626',
    },
    {
      id: 'car-taxi-center-b',
      kind: 'car',
      x: 5.2,
      y: 0.78,
      z: 2.8,
      w: 2.0,
      h: 1.56,
      d: 4.3,
      variant: 'taxi',
      rotY: Math.PI,
      accent: '#dc2626',
    },
    {
      id: 'car-van-north',
      kind: 'car',
      x: 0,
      y: 1.05,
      z: -12.8,
      w: 4.9,
      h: 2.1,
      d: 2.2,
      variant: 'van',
      rotY: Math.PI / 2,
      accent: '#f8fafc',
    },
    {
      id: 'car-sedan-south',
      kind: 'car',
      x: 0,
      y: 0.8,
      z: 12.8,
      w: 4.5,
      h: 1.6,
      d: 2.0,
      variant: 'sedan',
      rotY: -Math.PI / 2,
      accent: '#2563eb',
    },

    // --- Tactical crate clusters (Snda9) — mix of crouchable low & full-height stacks ---
    {
      id: 'crate-mid-tall',
      kind: 'crate',
      x: 0,
      y: 1.15,
      z: 0,
      w: 2.3,
      h: 2.3,
      d: 2.3,
      variant: 'tall',
    },
    {
      id: 'crate-mid-low-a',
      kind: 'crate',
      x: -2.1,
      y: 0.58,
      z: 1.8,
      w: 1.55,
      h: 1.16,
      d: 1.35,
      variant: 'low',
    },
    {
      id: 'crate-mid-low-b',
      kind: 'crate',
      x: 2.1,
      y: 0.58,
      z: -1.8,
      w: 1.55,
      h: 1.16,
      d: 1.35,
      variant: 'low',
    },

    // Team A (-X) forward cover & flank boxes
    {
      id: 'crate-a-front',
      kind: 'crate',
      x: -14.2,
      y: 0.58,
      z: 0,
      w: 1.6,
      h: 1.16,
      d: 3.4,
      variant: 'low',
    },
    {
      id: 'crate-a-north-tall',
      kind: 'crate',
      x: -12.6,
      y: 1.1,
      z: -8.6,
      w: 2.2,
      h: 2.2,
      d: 2.2,
      variant: 'tall',
    },
    {
      id: 'crate-a-south-tall',
      kind: 'crate',
      x: -12.6,
      y: 1.1,
      z: 8.6,
      w: 2.2,
      h: 2.2,
      d: 2.2,
      variant: 'tall',
    },
    {
      id: 'crate-a-back-low-n',
      kind: 'crate',
      x: -19.2,
      y: 0.58,
      z: -6.2,
      w: 1.4,
      h: 1.16,
      d: 2.8,
      variant: 'low',
    },
    {
      id: 'crate-a-back-low-s',
      kind: 'crate',
      x: -19.2,
      y: 0.58,
      z: 6.2,
      w: 1.4,
      h: 1.16,
      d: 2.8,
      variant: 'low',
    },

    // Team B (+X) mirrored forward cover & flank boxes
    {
      id: 'crate-b-front',
      kind: 'crate',
      x: 14.2,
      y: 0.58,
      z: 0,
      w: 1.6,
      h: 1.16,
      d: 3.4,
      variant: 'low',
    },
    {
      id: 'crate-b-north-tall',
      kind: 'crate',
      x: 12.6,
      y: 1.1,
      z: -8.6,
      w: 2.2,
      h: 2.2,
      d: 2.2,
      variant: 'tall',
    },
    {
      id: 'crate-b-south-tall',
      kind: 'crate',
      x: 12.6,
      y: 1.1,
      z: 8.6,
      w: 2.2,
      h: 2.2,
      d: 2.2,
      variant: 'tall',
    },
    {
      id: 'crate-b-back-low-n',
      kind: 'crate',
      x: 19.2,
      y: 0.58,
      z: -6.2,
      w: 1.4,
      h: 1.16,
      d: 2.8,
      variant: 'low',
    },
    {
      id: 'crate-b-back-low-s',
      kind: 'crate',
      x: 19.2,
      y: 0.58,
      z: 6.2,
      w: 1.4,
      h: 1.16,
      d: 2.8,
      variant: 'low',
    },

    // --- Date palms & olive trees (Chajar) — solid trunks for peek cover ---
    { id: 'tree-nw', kind: 'tree', x: -17.5, y: 2.3, z: -15.5, w: 0.85, h: 4.6, d: 0.85, variant: 'palm' },
    { id: 'tree-ne', kind: 'tree', x: 17.5, y: 2.3, z: -15.5, w: 0.85, h: 4.6, d: 0.85, variant: 'palm' },
    { id: 'tree-sw', kind: 'tree', x: -17.5, y: 2.3, z: 15.5, w: 0.85, h: 4.6, d: 0.85, variant: 'palm' },
    { id: 'tree-se', kind: 'tree', x: 17.5, y: 2.3, z: 15.5, w: 0.85, h: 4.6, d: 0.85, variant: 'palm' },
    { id: 'tree-mid-nw', kind: 'tree', x: -7.5, y: 2.1, z: -14.2, w: 0.9, h: 4.2, d: 0.9, variant: 'olive' },
    { id: 'tree-mid-ne', kind: 'tree', x: 7.5, y: 2.1, z: -14.2, w: 0.9, h: 4.2, d: 0.9, variant: 'olive' },
    { id: 'tree-mid-sw', kind: 'tree', x: -7.5, y: 2.1, z: 14.2, w: 0.9, h: 4.2, d: 0.9, variant: 'olive' },
    { id: 'tree-mid-se', kind: 'tree', x: 7.5, y: 2.1, z: 14.2, w: 0.9, h: 4.2, d: 0.9, variant: 'olive' },

    // Tree planter bases (terracotta curb drawn by buildTreeMesh) — stand-on
    // colliders so feet rest on the planter instead of sinking through it.
    { id: 'planter-nw', kind: 'planter', x: -17.5, y: 0.18, z: -15.5, w: 1.55, h: 0.36, d: 1.55 },
    { id: 'planter-ne', kind: 'planter', x: 17.5, y: 0.18, z: -15.5, w: 1.55, h: 0.36, d: 1.55 },
    { id: 'planter-sw', kind: 'planter', x: -17.5, y: 0.18, z: 15.5, w: 1.55, h: 0.36, d: 1.55 },
    { id: 'planter-se', kind: 'planter', x: 17.5, y: 0.18, z: 15.5, w: 1.55, h: 0.36, d: 1.55 },
    { id: 'planter-mid-nw', kind: 'planter', x: -7.5, y: 0.18, z: -14.2, w: 1.55, h: 0.36, d: 1.55 },
    { id: 'planter-mid-ne', kind: 'planter', x: 7.5, y: 0.18, z: -14.2, w: 1.55, h: 0.36, d: 1.55 },
    { id: 'planter-mid-sw', kind: 'planter', x: -7.5, y: 0.18, z: 14.2, w: 1.55, h: 0.36, d: 1.55 },
    { id: 'planter-mid-se', kind: 'planter', x: 7.5, y: 0.18, z: 14.2, w: 1.55, h: 0.36, d: 1.55 },
  ];
}

export function rayIntersectAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: { x: number; y: number; z: number; w: number; h: number; d: number },
  maxDist: number
): RayAABBHit | null {
  const minX = box.x - box.w / 2;
  const maxX = box.x + box.w / 2;
  const minY = box.y - box.h / 2;
  const maxY = box.y + box.h / 2;
  const minZ = box.z - box.d / 2;
  const maxZ = box.z + box.d / 2;

  let tMin = 0;
  let tMax = maxDist;
  let nx = 0;
  let ny = 0;
  let nz = 0;

  const checkAxis = (
    o: number,
    d: number,
    bMin: number,
    bMax: number,
    axisNx: number,
    axisNy: number,
    axisNz: number
  ): boolean => {
    if (Math.abs(d) < 1e-7) {
      return o >= bMin && o <= bMax;
    }
    const invD = 1 / d;
    let t1 = (bMin - o) * invD;
    let t2 = (bMax - o) * invD;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      nx = axisNx * sign;
      ny = axisNy * sign;
      nz = axisNz * sign;
    }
    tMax = Math.min(tMax, t2);
    return tMin <= tMax;
  };

  if (!checkAxis(ox, dx, minX, maxX, 1, 0, 0)) return null;
  if (!checkAxis(oy, dy, minY, maxY, 0, 1, 0)) return null;
  if (!checkAxis(oz, dz, minZ, maxZ, 0, 0, 1)) return null;
  if (tMin < 0 || tMin > maxDist) return null;

  return {
    t: tMin,
    x: ox + dx * tMin,
    y: oy + dy * tMin,
    z: oz + dz * tMin,
    nx,
    ny,
    nz,
  };
}

export interface ServerShotValidationResult {
  allowed: boolean;
  reason?: 'cover' | 'missed_hitbox' | 'range' | 'origin_desync';
  blockX: number;
  blockY: number;
  blockZ: number;
  coverId?: string;
}

/**
 * Authoritative server-side line-of-sight validator preventing behind-cover kills.
 * Checks:
 *  1) Shooter origin matches their latest known server position within tolerance.
 *  2) Bullet ray actually hits the target's LIVE server hitbox (including crouch height!).
 *  3) No solid crate, car, tree trunk, or perimeter wall blocks the ray before the target.
 */
export function validateServerShotLineOfSight(
  covers: CoverBox[],
  shooterServerPos: { x: number; y: number; z: number } | null,
  origin: { x: number; y: number; z: number },
  reportedHit: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number; crouching: boolean }
): ServerShotValidationResult {
  // 1) Guard against peeking around corners from a stale/spoofed origin
  if (shooterServerPos) {
    const originDrift = Math.hypot(origin.x - shooterServerPos.x, origin.z - shooterServerPos.z);
    if (originDrift > 2.4) {
      return {
        allowed: false,
        reason: 'origin_desync',
        blockX: origin.x,
        blockY: origin.y,
        blockZ: origin.z,
      };
    }
  }

  const rdx = reportedHit.x - origin.x;
  const rdy = reportedHit.y - origin.y;
  const rdz = reportedHit.z - origin.z;
  const rayLen = Math.hypot(rdx, rdy, rdz);
  if (rayLen < 0.05 || rayLen > 75) {
    return {
      allowed: false,
      reason: 'range',
      blockX: reportedHit.x,
      blockY: reportedHit.y,
      blockZ: reportedHit.z,
    };
  }
  const dx = rdx / rayLen;
  const dy = rdy / rayLen;
  const dz = rdz / rayLen;

  // 2) Test against target's ACTUAL current server position & crouch posture
  //    (modest horizontal latency margin of 0.14m prevents false misses on fast strafes
  //     without ever letting a player standing behind cover be shot!)
  const h = target.crouching ? CLASH_CROUCH_HEIGHT : CLASH_STAND_HEIGHT;
  const halfW = CLASH_PLAYER_RADIUS * 1.15;
  const targetHit = rayIntersectAABB(
    origin.x,
    origin.y,
    origin.z,
    dx,
    dy,
    dz,
    {
      x: target.x,
      y: target.y + h / 2,
      z: target.z,
      w: halfW * 2,
      h,
      d: halfW * 2,
    },
    75
  );

  if (!targetHit) {
    // Player already ducked below ray or stepped behind cover!
    // Still check if a cover stops the ray cleanly for spark feedback.
    let bestT = rayLen;
    let bx = reportedHit.x;
    let by = reportedHit.y;
    let bz = reportedHit.z;
    let coverId: string | undefined;
    for (const c of covers) {
      const ch = rayIntersectAABB(origin.x, origin.y, origin.z, dx, dy, dz, c, bestT);
      if (ch && ch.t < bestT) {
        bestT = ch.t;
        bx = ch.x;
        by = ch.y;
        bz = ch.z;
        coverId = c.id;
      }
    }
    return {
      allowed: false,
      reason: 'missed_hitbox',
      blockX: bx,
      blockY: by,
      blockZ: bz,
      coverId,
    };
  }

  // 3) Test EVERY crate, car, tree trunk, and perimeter wall strictly closer than targetHit!
  let closestCover: RayAABBHit | null = null;
  let closestCoverId: string | undefined;
  for (const c of covers) {
    const ch = rayIntersectAABB(origin.x, origin.y, origin.z, dx, dy, dz, c, targetHit.t - 0.02);
    if (ch && (!closestCover || ch.t < closestCover.t)) {
      closestCover = ch;
      closestCoverId = c.id;
    }
  }

  if (closestCover) {
    return {
      allowed: false,
      reason: 'cover',
      blockX: closestCover.x,
      blockY: closestCover.y,
      blockZ: closestCover.z,
      coverId: closestCoverId,
    };
  }

  return {
    allowed: true,
    blockX: targetHit.x,
    blockY: targetHit.y,
    blockZ: targetHit.z,
  };
}
