/**
 * Local bot opponents for the Verdant Ridge Bot Arena.
 *
 * Pure per-bot AI (no three.js): given the bot's ClashPlayerState and a small
 * world view (player position, terrain/water samplers, LOS oracle), produce a
 * ClashInput each tick. The view steps the bot through stepClashPlayer and
 * resolves shots when `wantFire` is set (burst bookkeeping: the view
 * decrements `burstLeft` per fired shot and stamps `burstGapT` between
 * bursts; this module re-arms the next burst).
 *
 * Behaviors: roam between POIs (with bridge routing across water), acquire
 * the player on LOS, hunt last-known position when sight is lost, strafe +
 * ADS + burst fire while engaged, react when damaged, unstuck via jumps.
 */
import type { ClashInput, ClashPlayerState } from './clashArena';
import { VERDANT_POIS } from './verdantData';

export interface BotAIState {
  mode: 'roam' | 'engage';
  rngState: number;
  targetX: number;
  targetZ: number;
  hasTarget: boolean;
  repathT: number;
  los: boolean;
  losT: number;
  /** Seconds since the player was last seen (drives engage -> roam decay). */
  seenT: number;
  memX: number;
  memZ: number;
  reactT: number;
  burstLeft: number;
  burstGapT: number;
  strafeDir: 1 | -1;
  strafeT: number;
  crouchT: number;
  crouchingPhase: boolean;
  stuckT: number;
  stuckX: number;
  stuckZ: number;
  jumpCd: number;
  aimYaw: number;
  aimPitch: number;
  aimErrYaw: number;
  aimErrPitch: number;
  aimErrT: number;
}

export interface BotWorldView {
  px: number;
  py: number;
  pz: number;
  pAlive: boolean;
  pCrouching: boolean;
  pProne: boolean;
  groundY: (x: number, z: number) => number;
  waterY: (x: number, z: number) => number;
  hasLOS: (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => boolean;
  halfW: number;
  halfD: number;
  dt: number;
}

export interface BotStepOutput extends ClashInput {
  wantFire: boolean;
}

/** Bridge midpoints (start/end averages from map_metadata.json) for routing. */
const BRIDGE_MIDS: ReadonlyArray<{ x: number; z: number }> = [
  { x: -235, z: -230 },
  { x: -10, z: 5 },
  { x: 227.5, z: 270 },
  { x: -450, z: 482.5 },
  { x: 617.5, z: -467.5 },
];

function nextRand(ai: BotAIState): number {
  ai.rngState = (ai.rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(ai.rngState ^ (ai.rngState >>> 15), 1 | ai.rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function wrapPi(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function dampAngle(cur: number, target: number, lambda: number, dt: number): number {
  return cur + wrapPi(target - cur) * (1 - Math.exp(-lambda * dt));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function createBotAI(seed = 0): BotAIState {
  return {
    mode: 'roam',
    rngState: (seed | 0) || 1,
    targetX: 0,
    targetZ: 0,
    hasTarget: false,
    repathT: 0,
    los: false,
    losT: 0,
    seenT: 99,
    memX: 0,
    memZ: 0,
    reactT: 0,
    burstLeft: 0,
    burstGapT: 0,
    strafeDir: 1,
    strafeT: 1,
    crouchT: 2,
    crouchingPhase: false,
    stuckT: 0,
    stuckX: 0,
    stuckZ: 0,
    jumpCd: 0,
    aimYaw: 0,
    aimPitch: 0,
    aimErrYaw: 0,
    aimErrPitch: 0,
    aimErrT: 0,
  };
}

/** The bot was hit: turn toward the shooter and engage its last-known spot. */
export function botReactToDamage(ai: BotAIState, fromX: number, fromZ: number): void {
  ai.memX = fromX;
  ai.memZ = fromZ;
  ai.seenT = 0;
  if (ai.mode === 'roam') {
    ai.mode = 'engage';
    ai.reactT = 0.45;
    ai.burstLeft = 0;
    ai.burstGapT = 0;
    ai.los = false;
  }
}

function neutralInput(bot: ClashPlayerState): BotStepOutput {
  return {
    moveForward: 0,
    moveRight: 0,
    camYaw: bot.yaw,
    camPitch: 0.03,
    jumpHeld: false,
    jumpJustPressed: false,
    jumpJustReleased: false,
    dashJustPressed: false,
    crouchHeld: false,
    adsHeld: false,
    fireHeld: false,
    wantFire: false,
  };
}

function segmentCrossesWater(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  view: BotWorldView,
): boolean {
  for (let i = 1; i < 12; i++) {
    const t = i / 12;
    const x = x1 + (x2 - x1) * t;
    const z = z1 + (z2 - z1) * t;
    if (view.groundY(x, z) < view.waterY(x, z) - 0.2) return true;
  }
  return false;
}

function pickRoamTarget(ai: BotAIState, bot: ClashPlayerState, view: BotWorldView): void {
  let tx = bot.x;
  let tz = bot.z;
  let ok = false;
  for (let attempt = 0; attempt < 10 && !ok; attempt++) {
    if (attempt === 0 && nextRand(ai) < 0.65) {
      const poi = VERDANT_POIS[Math.floor(nextRand(ai) * VERDANT_POIS.length)];
      tx = poi.x + (nextRand(ai) - 0.5) * 70;
      tz = poi.z + (nextRand(ai) - 0.5) * 70;
    } else {
      const a = nextRand(ai) * Math.PI * 2;
      const r = 40 + nextRand(ai) * 140;
      tx = bot.x + Math.cos(a) * r;
      tz = bot.z + Math.sin(a) * r;
    }
    tx = clamp(tx, -view.halfW + 40, view.halfW - 40);
    tz = clamp(tz, -view.halfD + 40, view.halfD - 40);
    const g = view.groundY(tx, tz);
    ok = g > view.waterY(tx, tz) + 0.8 && g > 0.8;
  }
  // Route via the nearest bridge when the straight line crosses water.
  if (ok && segmentCrossesWater(bot.x, bot.z, tx, tz, view)) {
    let best: { x: number; z: number } | null = null;
    let bd = 380;
    for (const b of BRIDGE_MIDS) {
      const d = Math.hypot(b.x - bot.x, b.z - bot.z);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    if (best) {
      tx = best.x;
      tz = best.z;
    }
  }
  ai.targetX = tx;
  ai.targetZ = tz;
  ai.hasTarget = ok;
  ai.repathT = 2.5 + nextRand(ai) * 2.5;
}

export function stepBotAI(ai: BotAIState, bot: ClashPlayerState, view: BotWorldView): BotStepOutput {
  const dt = Math.max(0, view.dt);
  const out = neutralInput(bot);
  if (!bot.alive) return out;

  ai.jumpCd = Math.max(0, ai.jumpCd - dt);
  ai.burstGapT = Math.max(0, ai.burstGapT - dt);
  ai.reactT = Math.max(0, ai.reactT - dt);

  const distToPlayer = Math.hypot(view.px - bot.x, view.pz - bot.z);

  // LOS refresh (staggered; the view's oracle is the expensive part).
  ai.losT -= dt;
  if (ai.losT <= 0) {
    ai.losT = 0.12;
    if (view.pAlive) {
      const eyeY = bot.y + (bot.prone ? 0.9 : bot.crouching ? 1.1 : 1.5);
      const chestY = view.py + (view.pProne ? 0.42 : view.pCrouching ? 0.68 : 1.02);
      ai.los = view.hasLOS(bot.x, eyeY, bot.z, view.px, chestY, view.pz);
    } else {
      ai.los = false;
    }
  }
  if (ai.los) {
    ai.memX = view.px;
    ai.memZ = view.pz;
    ai.seenT = 0;
  } else {
    ai.seenT += dt;
  }
  const canSee = ai.los && view.pAlive;

  if (ai.mode === 'roam' && canSee && distToPlayer < 95) {
    ai.mode = 'engage';
    ai.reactT = 0.35 + nextRand(ai) * 0.4;
    ai.burstLeft = 0;
    ai.burstGapT = 0;
  }
  if (ai.mode === 'engage' && (!view.pAlive || ai.seenT > 4 || distToPlayer > 170)) {
    ai.mode = 'roam';
    ai.repathT = 0;
    ai.hasTarget = false;
  }

  // Stuck detection: barely moved over ~1.1s while active.
  let stuck = false;
  ai.stuckT += dt;
  if (ai.stuckT >= 1.1) {
    stuck = Math.hypot(bot.x - ai.stuckX, bot.z - ai.stuckZ) < 1.0;
    ai.stuckX = bot.x;
    ai.stuckZ = bot.z;
    ai.stuckT = 0;
  }

  if (ai.mode === 'roam') {
    ai.repathT -= dt;
    const distT = ai.hasTarget ? Math.hypot(ai.targetX - bot.x, ai.targetZ - bot.z) : 0;
    if (!ai.hasTarget || ai.repathT <= 0 || distT < 4) {
      pickRoamTarget(ai, bot, view);
    }
    const dx = ai.targetX - bot.x;
    const dz = ai.targetZ - bot.z;
    const d = Math.hypot(dx, dz);
    const desiredYaw = d > 0.5 ? Math.atan2(dx, dz) : bot.yaw;
    ai.aimYaw = desiredYaw;
    ai.aimPitch = 0.03;
    out.camYaw = desiredYaw;
    out.camPitch = 0.03;
    out.moveForward = d > 2 ? 1 : 0;
    out.moveRight = 0;
    const wantSprint = d > 55;
    if (wantSprint !== bot.sprintLatched) out.sprintTogglePressed = true;
    if (stuck && ai.jumpCd <= 0) {
      out.jumpJustPressed = true;
      ai.jumpCd = 1.5;
      ai.repathT = 0;
    }
    return out;
  }

  // Engage: fight the visible player, or hunt the last-known position.
  const txP = ai.los ? view.px : ai.memX;
  const tzP = ai.los ? view.pz : ai.memZ;
  const dx = txP - bot.x;
  const dz = tzP - bot.z;
  const dist = Math.hypot(dx, dz);
  ai.aimYaw = dampAngle(ai.aimYaw, Math.atan2(dx, dz), 6.5, dt);
  const chestY = (ai.los ? view.py : bot.y) + (view.pProne ? 0.42 : view.pCrouching ? 0.68 : 1.02);
  const eyeY = bot.y + (bot.prone ? 0.9 : bot.crouching ? 1.1 : 1.5);
  const pitchTo = Math.atan2(-(chestY - eyeY), Math.max(1, dist));
  ai.aimPitch = dampAngle(ai.aimPitch, pitchTo, 5, dt);
  // Weapons are laser-accurate now, so bots get a small human aim error
  // (re-rolled a few times per second) instead of weapon spread.
  ai.aimErrT -= dt;
  if (ai.aimErrT <= 0) {
    ai.aimErrT = 0.3 + nextRand(ai) * 0.25;
    ai.aimErrYaw = (nextRand(ai) * 2 - 1) * 0.014;
    ai.aimErrPitch = (nextRand(ai) * 2 - 1) * 0.009;
  }
  out.camYaw = ai.aimYaw + ai.aimErrYaw;
  out.camPitch = ai.aimPitch + ai.aimErrPitch;

  ai.strafeT -= dt;
  if (ai.strafeT <= 0) {
    ai.strafeDir = ai.strafeDir === 1 ? -1 : 1;
    ai.strafeT = 0.7 + nextRand(ai) * 1.2;
  }
  if (ai.los) {
    out.adsHeld = true;
    let radial = 0;
    if (dist > 42) radial = 1;
    else if (dist < 13) radial = -0.8;
    out.moveForward = radial;
    out.moveRight = ai.strafeDir * (dist > 6 ? 1 : 0.3);
  } else {
    // No sight: advance on the remembered position, weapon lowered.
    out.adsHeld = false;
    out.moveForward = 1;
    out.moveRight = 0;
  }

  ai.crouchT -= dt;
  if (ai.crouchT <= 0) {
    ai.crouchingPhase = !ai.crouchingPhase;
    ai.crouchT = ai.crouchingPhase ? 0.8 + nextRand(ai) * 0.9 : 1.6 + nextRand(ai) * 2.2;
  }
  out.crouchHeld = ai.crouchingPhase && ai.los && dist < 32;

  if (bot.sprintLatched) out.sprintTogglePressed = true;

  if (ai.burstLeft <= 0 && ai.burstGapT <= 0 && ai.reactT <= 0) {
    ai.burstLeft = 3 + Math.floor(nextRand(ai) * 4);
  }
  out.wantFire = ai.los && ai.reactT <= 0 && ai.burstLeft > 0 && ai.burstGapT <= 0 && dist < 110;

  if (stuck && ai.jumpCd <= 0 && dist > 20) {
    out.jumpJustPressed = true;
    ai.jumpCd = 1.5;
  }
  return out;
}
