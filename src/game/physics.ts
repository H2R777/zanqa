import {
  Checkpoint,
  EchoBeacon,
  HazardZone,
  MISSION_DURATION,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  PatrolHazard,
  Platform,
  VOID_Y,
  WORLD_WIDTH,
} from './level';

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  onGround: boolean;
  jumpsRemaining: number;
  coyoteTimer: number;
  jumpBufferTimer: number;
  dashTimer: number;
  dashCooldown: number;
  invulnTimer: number;
  flashTimer: number;
  hp: number;
  maxHp: number;
  safeX: number;
  safeY: number;
  scaleX: number;
  scaleY: number;
  runCycle: number;
  comboCount: number;
  comboTimer: number;
  score: number;
  // Enhanced parkour mechanics
  wallSlideSide: -1 | 0 | 1; // -1 wall on left, 1 wall on right
  wallJumpLockTimer: number;
  vaultTimer: number;
  momentum: number; // 0..1 flow momentum builds with sprinting, dashes, bounces, wall-jumps
  standingPlatformId: string | null;
}

export interface InputSnapshot {
  left: boolean;
  right: boolean;
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  jumpJustReleased: boolean;
  dashJustPressed: boolean;
}

export interface StepResult {
  jumped: boolean;
  doubleJumped: boolean;
  wallJumped: boolean;
  wallSliding: boolean;
  vaulted: boolean;
  landed: boolean;
  bounced: boolean;
  dashed: boolean;
  collectedEchoIds: string[];
  activatedCheckpointIds: string[];
  damaged: boolean;
  fellInVoid: boolean;
  gameStateChange: null | 'victory' | 'defeat';
}

export const MOVE_SPEED = 325;
export const MOMENTUM_BONUS_SPEED = 90;
export const GROUND_ACCEL = 2300;
export const AIR_ACCEL = 1750;
export const GRAVITY = 1520;
export const JUMP_VEL = -575;
export const DOUBLE_JUMP_VEL = -530;
export const WALL_JUMP_VY = -565;
export const WALL_JUMP_VX = 390;
export const WALL_SLIDE_MAX_SPEED = 145;
export const DASH_SPEED = 690;
export const DASH_DURATION = 0.16;
export const DASH_COOLDOWN = 0.68;
export const COYOTE_TIME = 0.12;
export const JUMP_BUFFER_TIME = 0.13;
export const MAX_FALL_SPEED = 920;

export function createInitialPlayer(spawnX = 160, spawnY = 440): PlayerState {
  return {
    x: spawnX,
    y: spawnY,
    vx: 0,
    vy: 0,
    facing: 1,
    onGround: true,
    jumpsRemaining: 2,
    coyoteTimer: COYOTE_TIME,
    jumpBufferTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    invulnTimer: 0,
    flashTimer: 0,
    hp: 3,
    maxHp: 3,
    safeX: spawnX,
    safeY: spawnY,
    scaleX: 1,
    scaleY: 1,
    runCycle: 0,
    comboCount: 0,
    comboTimer: 0,
    score: 0,
    wallSlideSide: 0,
    wallJumpLockTimer: 0,
    vaultTimer: 0,
    momentum: 0,
    standingPlatformId: null,
  };
}

export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt < 0) return 0;
  return Math.min(rawDt, 0.05);
}

/** Updates oscillating moving platforms and stores per-frame delta for player carry. */
export function updatePlatforms(platforms: Platform[], elapsed: number): void {
  for (const p of platforms) {
    if (!p.motion) {
      p.dx = 0;
      p.dy = 0;
      continue;
    }
    const ox = p.originX ?? p.x;
    const oy = p.originY ?? p.y;
    const phase = p.motion.phase ?? 0;
    const offset = Math.sin(elapsed * p.motion.speed + phase) * p.motion.amp;
    const nextX = p.motion.axis === 'x' ? ox + offset : ox;
    const nextY = p.motion.axis === 'y' ? oy + offset : oy;
    p.dx = nextX - p.x;
    p.dy = nextY - p.y;
    p.x = nextX;
    p.y = nextY;
  }
}

/** Returns 0 = solid, 1 = warning flicker (still solid), 2 = vanished (pass-through). */
export function getPlatformVanishState(p: Platform, elapsed: number): 0 | 1 | 2 {
  if (!p.vanish) return 0;
  const { period, duty, phase = 0 } = p.vanish;
  const t = ((elapsed + phase) % period + period) % period;
  const solidEnd = period * duty;
  const warnStart = Math.max(0, solidEnd - 0.55);
  if (t >= solidEnd) return 2;
  if (t >= warnStart) return 1;
  return 0;
}

export function isPlatformSolid(p: Platform, elapsed: number): boolean {
  return getPlatformVanishState(p, elapsed) !== 2;
}

export function updateHazards(hazards: PatrolHazard[], elapsed: number): void {
  for (const h of hazards) {
    if (h.kind === 'sweeper') {
      h.x = h.originX + Math.sin(elapsed * h.speed + h.phase) * h.range;
      h.y = h.originY + Math.sin(elapsed * h.speed * 2 + h.phase) * 8;
    } else if (h.kind === 'bobber') {
      h.y = h.originY + Math.sin(elapsed * h.speed + h.phase) * h.range;
    } else if (h.kind === 'spinner') {
      const ang = elapsed * h.speed + h.phase;
      h.angle = ang;
      h.x = h.originX + Math.cos(ang) * h.range;
      h.y = h.originY + Math.sin(ang) * h.range;
    } else {
      h.x = h.originX;
      h.y = h.originY;
    }
  }
}

export function isPulseHazardActive(hazard: PatrolHazard, elapsed: number): boolean {
  if (hazard.kind !== 'pulse') return true;
  return Math.sin(elapsed * hazard.speed + hazard.phase) > 0.2;
}

export function computeEchoScore(comboCount: number): number {
  const clampedCombo = Math.max(1, Math.min(comboCount, 6));
  return 100 + (clampedCombo - 1) * 50;
}

function isSolidWallPlatform(p: Platform): boolean {
  return Boolean(p.solidWall || p.style === 'wall' || p.style === 'stah' || p.style === 'neon');
}

function distToSegmentSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 0.0001) return (px - ax) ** 2 + (py - ay) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return (px - cx) ** 2 + (py - cy) ** 2;
}

export function stepPlayer(
  player: PlayerState,
  input: InputSnapshot,
  platforms: Platform[],
  echoes: EchoBeacon[],
  hazards: PatrolHazard[],
  rawDt: number,
  elapsed: number,
  timeRemaining: number,
  checkpoints: Checkpoint[] = [],
  worldWidth: number = WORLD_WIDTH,
  voidY: number = VOID_Y,
  hazardZones: HazardZone[] = []
): StepResult {
  const dt = clampDt(rawDt);
  const result: StepResult = {
    jumped: false,
    doubleJumped: false,
    wallJumped: false,
    wallSliding: false,
    vaulted: false,
    landed: false,
    bounced: false,
    dashed: false,
    collectedEchoIds: [],
    activatedCheckpointIds: [],
    damaged: false,
    fellInVoid: false,
    gameStateChange: null,
  };

  if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  if (player.flashTimer > 0) player.flashTimer = Math.max(0, player.flashTimer - dt);
  if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  if (player.wallJumpLockTimer > 0) {
    player.wallJumpLockTimer = Math.max(0, player.wallJumpLockTimer - dt);
  }
  if (player.vaultTimer > 0) {
    player.vaultTimer = Math.max(0, player.vaultTimer - dt);
  }
  if (player.comboTimer > 0) {
    player.comboTimer = Math.max(0, player.comboTimer - dt);
    if (player.comboTimer === 0) player.comboCount = 0;
  }

  // Carry player with the moving platform they stood on last tick
  if (player.onGround && player.standingPlatformId) {
    const plat = platforms.find((p) => p.id === player.standingPlatformId);
    if (plat && isPlatformSolid(plat, elapsed)) {
      player.x += plat.dx ?? 0;
      player.y += plat.dy ?? 0;
    } else {
      player.onGround = false;
      player.standingPlatformId = null;
    }
  }

  // Smooth squash & stretch return toward (1, 1)
  const damp = 1 - Math.exp(-14 * dt);
  player.scaleX += (1 - player.scaleX) * damp;
  player.scaleY += (1 - player.scaleY) * damp;

  if (input.jumpJustPressed) {
    player.jumpBufferTimer = JUMP_BUFFER_TIME;
  } else if (player.jumpBufferTimer > 0) {
    player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
  }

  if (player.onGround) {
    player.coyoteTimer = COYOTE_TIME;
    player.jumpsRemaining = 2;
    player.wallSlideSide = 0;
  } else if (player.coyoteTimer > 0) {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }

  // Horizontal intent & flow momentum
  const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (moveDir !== 0 && player.dashTimer <= 0 && player.wallJumpLockTimer <= 0) {
    player.facing = moveDir > 0 ? 1 : -1;
  }

  if (moveDir !== 0 && (Math.abs(player.vx) > 210 || player.dashTimer > 0)) {
    player.momentum = Math.min(1, player.momentum + dt * 0.55);
  } else if (player.onGround && moveDir === 0) {
    player.momentum = Math.max(0, player.momentum - dt * 1.4);
  } else {
    player.momentum = Math.max(0, player.momentum - dt * 0.25);
  }

  const effectiveMaxSpeed = MOVE_SPEED + player.momentum * MOMENTUM_BONUS_SPEED;

  if (input.dashJustPressed && player.dashCooldown <= 0 && player.dashTimer <= 0) {
    player.dashTimer = DASH_DURATION;
    player.dashCooldown = DASH_COOLDOWN;
    player.vx = (moveDir !== 0 ? moveDir : player.facing) * DASH_SPEED;
    player.vy = 0;
    player.momentum = Math.min(1, player.momentum + 0.35);
    player.scaleX = 1.26;
    player.scaleY = 0.78;
    result.dashed = true;
  }

  if (player.dashTimer > 0) {
    player.dashTimer = Math.max(0, player.dashTimer - dt);
  } else if (player.wallJumpLockTimer <= 0) {
    const accel = player.onGround ? GROUND_ACCEL : AIR_ACCEL;
    const targetVx = moveDir * effectiveMaxSpeed;
    if (player.vx < targetVx) {
      player.vx = Math.min(targetVx, player.vx + accel * dt);
    } else if (player.vx > targetVx) {
      player.vx = Math.max(targetVx, player.vx - accel * dt);
    }
  }

  // Jump consumption: ground/coyote -> wall-jump -> double jump
  if (player.jumpBufferTimer > 0) {
    if (player.coyoteTimer > 0) {
      player.vy = JUMP_VEL;
      player.onGround = false;
      player.standingPlatformId = null;
      player.coyoteTimer = 0;
      player.jumpBufferTimer = 0;
      player.jumpsRemaining = 1;
      player.scaleX = 0.84;
      player.scaleY = 1.2;
      result.jumped = true;
    } else if (player.wallSlideSide !== 0) {
      const pushDir = -player.wallSlideSide as 1 | -1;
      player.vx = pushDir * WALL_JUMP_VX;
      player.vy = WALL_JUMP_VY;
      player.facing = pushDir;
      player.wallSlideSide = 0;
      player.standingPlatformId = null;
      player.wallJumpLockTimer = 0.13;
      player.jumpBufferTimer = 0;
      player.jumpsRemaining = 1;
      player.momentum = Math.min(1, player.momentum + 0.25);
      player.scaleX = 0.8;
      player.scaleY = 1.24;
      result.wallJumped = true;
    } else if (player.jumpsRemaining > 0) {
      player.vy = DOUBLE_JUMP_VEL;
      player.standingPlatformId = null;
      player.jumpBufferTimer = 0;
      player.jumpsRemaining -= 1;
      player.scaleX = 0.86;
      player.scaleY = 1.16;
      result.doubleJumped = true;
    }
  }

  // Variable jump height cut
  if (input.jumpJustReleased && player.vy < -160) {
    player.vy *= 0.5;
  }

  // Gravity
  if (player.dashTimer <= 0) {
    player.vy = Math.min(MAX_FALL_SPEED, player.vy + GRAVITY * dt);
  }

  const prevLeft = player.x;
  const prevRight = player.x + PLAYER_WIDTH;
  const prevBottom = player.y + PLAYER_HEIGHT;

  player.x += player.vx * dt;
  player.x = Math.max(20, Math.min(worldWidth - PLAYER_WIDTH - 20, player.x));

  const wasOnGround = player.onGround;
  player.onGround = false;
  player.standingPlatformId = null;
  player.wallSlideSide = 0;
  player.y += player.vy * dt;

  // 1. Landing & awning bounce pass
  for (const p of platforms) {
    if (!isPlatformSolid(p, elapsed)) continue;
    const overlapX = player.x + PLAYER_WIDTH - 4 > p.x && player.x + 4 < p.x + p.w;
    if (!overlapX) continue;

    if (player.vy >= 0 && prevBottom <= p.y + 22 && player.y + PLAYER_HEIGHT >= p.y) {
      player.y = p.y - PLAYER_HEIGHT;
      if (p.bounceVel) {
        player.vy = p.bounceVel;
        player.onGround = false;
        player.standingPlatformId = null;
        player.jumpsRemaining = 1;
        player.momentum = Math.min(1, player.momentum + 0.3);
        player.scaleX = 0.78;
        player.scaleY = 1.26;
        result.bounced = true;
      } else {
        player.vy = 0;
        player.onGround = true;
        player.standingPlatformId = p.id;
        if (!wasOnGround) {
          player.scaleX = 1.22;
          player.scaleY = 0.78;
          result.landed = true;
        }
        if (p.w >= 140 && !p.motion && !p.vanish && checkpoints.length === 0) {
          player.safeX = Math.max(p.x + 24, Math.min(p.x + p.w - PLAYER_WIDTH - 24, player.x));
          player.safeY = p.y - PLAYER_HEIGHT - 2;
        }
      }
      break;
    }
  }

  // 2. Solid wall collision, wall-slide, and auto ledge-grab / vault mantle
  if (!player.onGround) {
    for (const p of platforms) {
      if (!isSolidWallPlatform(p) || !isPlatformSolid(p, elapsed)) continue;

      const verticalOverlap = player.y + PLAYER_HEIGHT > p.y + 8 && player.y < p.y + p.h - 4;
      if (!verticalOverlap) continue;

      const hittingLeftFace =
        prevRight <= p.x + 10 && player.x + PLAYER_WIDTH >= p.x && player.vx >= -10;
      const hittingRightFace =
        prevLeft >= p.x + p.w - 10 && player.x <= p.x + p.w && player.vx <= 10;

      if (!hittingLeftFace && !hittingRightFace) continue;

      const nearTopLip = player.y >= p.y - 16 && player.y <= p.y + 28 && player.vy >= -220;
      if (nearTopLip && ((hittingLeftFace && input.right) || (hittingRightFace && input.left) || input.jumpHeld)) {
        player.y = p.y - PLAYER_HEIGHT;
        player.x = hittingLeftFace ? p.x + 6 : p.x + p.w - PLAYER_WIDTH - 6;
        player.vy = -170;
        player.vx = hittingLeftFace ? Math.max(180, player.vx) : Math.min(-180, player.vx);
        player.jumpsRemaining = 1;
        player.vaultTimer = 0.2;
        player.momentum = Math.min(1, player.momentum + 0.2);
        player.scaleX = 1.18;
        player.scaleY = 0.84;
        result.vaulted = true;
        break;
      }

      if (hittingLeftFace) {
        player.x = p.x - PLAYER_WIDTH;
        player.vx = 0;
        player.wallSlideSide = 1;
      } else if (hittingRightFace) {
        player.x = p.x + p.w;
        player.vx = 0;
        player.wallSlideSide = -1;
      }

      if (player.vy > 0) {
        player.vy = Math.min(player.vy, WALL_SLIDE_MAX_SPEED);
        player.coyoteTimer = 0;
        result.wallSliding = true;
      }
      break;
    }
  }

  if (player.onGround && Math.abs(player.vx) > 20) {
    player.runCycle += Math.abs(player.vx) * dt * 0.045;
  }

  // Activate Checkpoints
  const pCx = player.x + PLAYER_WIDTH / 2;
  const pCy = player.y + PLAYER_HEIGHT / 2;
  for (const cp of checkpoints) {
    if (cp.activated) continue;
    if (Math.abs(pCx - cp.x) <= 38 && Math.abs(player.y + PLAYER_HEIGHT - cp.y) <= 72) {
      cp.activated = true;
      player.safeX = cp.x - PLAYER_WIDTH / 2;
      player.safeY = cp.y - PLAYER_HEIGHT - 2;
      player.score += 100;
      if (player.hp < player.maxHp) {
        player.hp = Math.min(player.maxHp, player.hp + 1);
      }
      result.activatedCheckpointIds.push(cp.id);
    }
  }

  // Collect Echo Beacons
  for (const echo of echoes) {
    if (echo.collected) continue;
    const dx = pCx - echo.x;
    const dy = pCy - echo.y;
    if (dx * dx + dy * dy <= 36 * 36) {
      echo.collected = true;
      player.comboCount += 1;
      player.comboTimer = 4.8;
      player.momentum = Math.min(1, player.momentum + 0.12);
      player.score += computeEchoScore(player.comboCount);
      result.collectedEchoIds.push(echo.id);
    }
  }

  // Hazard collision (dash & vault grant brief stylish invulnerability)
  if (player.invulnTimer <= 0 && player.dashTimer <= 0 && player.vaultTimer <= 0) {
    let hit = false;
    let knockDir = -1;

    for (const h of hazards) {
      if (!isPulseHazardActive(h, elapsed)) continue;
      if (h.kind === 'spinner') {
        const oppX = h.originX - (h.x - h.originX);
        const oppY = h.originY - (h.y - h.originY);
        const dSq = distToSegmentSq(pCx, pCy, oppX, oppY, h.x, h.y);
        const hitDist = h.r + 12;
        if (dSq <= hitDist * hitDist) {
          hit = true;
          knockDir = pCx >= h.originX ? 1 : -1;
          break;
        }
      } else {
        const dx = pCx - h.x;
        const dy = pCy - h.y;
        const hitDist = h.r + 14;
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          hit = true;
          knockDir = dx >= 0 ? 1 : -1;
          break;
        }
      }
    }

    if (!hit && hazardZones.length > 0) {
      for (const hz of hazardZones) {
        const overlap =
          player.x + PLAYER_WIDTH - 4 > hz.x &&
          player.x + 4 < hz.x + hz.w &&
          player.y + PLAYER_HEIGHT > hz.y + 2 &&
          player.y + 10 < hz.y + hz.h;
        if (overlap) {
          hit = true;
          knockDir = pCx >= hz.x + hz.w / 2 ? 1 : -1;
          break;
        }
      }
    }

    if (hit) {
      player.hp = Math.max(0, player.hp - 1);
      player.invulnTimer = 1.35;
      player.flashTimer = 0.14;
      player.vx = knockDir * 220;
      player.vy = -310;
      player.onGround = false;
      player.standingPlatformId = null;
      player.comboCount = 0;
      player.momentum = 0;
      result.damaged = true;
    }
  }

  // Void fall respawn back to latest checkpoint / safe rooftop
  if (player.y > voidY) {
    result.fellInVoid = true;
    player.hp = Math.max(0, player.hp - 1);
    player.x = player.safeX;
    player.y = player.safeY;
    player.vx = 0;
    player.vy = 0;
    player.standingPlatformId = null;
    player.wallSlideSide = 0;
    player.invulnTimer = 1.2;
    player.flashTimer = 0.16;
    player.comboCount = 0;
    player.momentum = 0;
    result.damaged = true;
  }

  // Check Victory / Defeat against active level echo count
  const collectedCount = echoes.filter((e) => e.collected).length;
  if (echoes.length > 0 && collectedCount >= echoes.length) {
    const timeBonus = Math.max(0, Math.round(timeRemaining * 10));
    player.score += timeBonus;
    result.gameStateChange = 'victory';
  } else if (player.hp <= 0 || timeRemaining <= 0) {
    result.gameStateChange = 'defeat';
  }

  return result;
}

export function formatTimer(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function computeBestScore(current: number, previousBest: number): number {
  return Math.max(Math.round(current), Math.round(previousBest));
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z0-9]{4,6}$/.test(code.trim().toUpperCase());
}

export { MISSION_DURATION };
