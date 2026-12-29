import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVELS,
  computeLevelStars,
  instantiateCheckpoints,
  instantiateEchoes,
  instantiateHazardZones,
  instantiateHazards,
  instantiatePlatforms,
  type Platform,
} from './levels';
import {
  WALL_SLIDE_MAX_SPEED,
  createInitialPlayer,
  getPlatformVanishState,
  stepPlayer,
  updateHazards,
  updatePlatforms,
  type InputSnapshot,
} from './physics';
import { clampButtonConfig, createDefaultHudLayout, sanitizeHudLayout } from './hudLayout';

const idleInput: InputSnapshot = {
  left: false,
  right: false,
  jumpHeld: false,
  jumpJustPressed: false,
  jumpJustReleased: false,
  dashJustPressed: false,
};

test('all 8 levels have valid unique ids, echoes, checkpoints, parTime, and escalating length', () => {
  assert.equal(LEVELS.length, 8);
  const seenLevelIds = new Set<string>();
  const seenEchoIds = new Set<string>();

  for (let i = 0; i < LEVELS.length; i++) {
    const level = LEVELS[i];
    assert.equal(seenLevelIds.has(level.id), false, `Duplicate level id: ${level.id}`);
    seenLevelIds.add(level.id);
    assert.ok(level.worldWidth >= 4400, `${level.id} should be longer than original course`);
    assert.ok(level.parTime > 0 && level.parTime < level.duration, `${level.id} parTime should be tight`);
    if (i > 0) {
      assert.ok(level.worldWidth >= LEVELS[i - 1].worldWidth, 'Level width should escalate');
    }
    assert.ok(level.checkpoints.length >= 2, `${level.id} needs at least 2 checkpoints`);
    assert.ok(level.echoes.length >= 12 && level.echoes.length <= 24, `${level.id} echoes within rules cap`);

    for (const e of level.echoes) {
      assert.equal(seenEchoIds.has(e.id), false, `Duplicate echo id: ${e.id}`);
      seenEchoIds.add(e.id);
      assert.ok(e.x > 0 && e.x < level.worldWidth, `Echo ${e.id} out of world width`);
    }

    // Player starts safely on Level N's opening rooftop with zero input
    const player = createInitialPlayer(level.spawnX, level.spawnY);
    const platforms = instantiatePlatforms(level);
    const echoes = instantiateEchoes(level);
    const hazards = instantiateHazards(level);
    const hazardZones = instantiateHazardZones(level);
    const cps = instantiateCheckpoints(level);
    for (let f = 0; f < 45; f++) {
      updatePlatforms(platforms, f / 60);
      const res = stepPlayer(
        player,
        idleInput,
        platforms,
        echoes,
        hazards,
        1 / 60,
        f / 60,
        level.duration,
        cps,
        level.worldWidth,
        level.voidY,
        hazardZones
      );
      assert.equal(res.fellInVoid, false, `Player fell at spawn on ${level.id}`);
    }
  }
});

test('moving platforms oscillate and carry players; vanish bridges cycle solid/warn/gone', () => {
  const mp: Platform = {
    id: 'm1',
    x: 200,
    y: 400,
    originX: 200,
    originY: 400,
    w: 160,
    h: 24,
    style: 'bridge' as const,
    color: '#334155',
    motion: { axis: 'x' as const, amp: 80, speed: Math.PI },
  };
  updatePlatforms([mp], 0.5);
  assert.ok(Math.abs(mp.x - 280) < 0.01);
  assert.ok((mp.dx ?? 0) > 0);

  const vp = {
    id: 'v1',
    x: 200,
    y: 400,
    w: 120,
    h: 24,
    style: 'bridge' as const,
    color: '#334155',
    vanish: { period: 4, duty: 0.5, phase: 0 },
  };
  assert.equal(getPlatformVanishState(vp, 0.2), 0); // solid
  assert.equal(getPlatformVanishState(vp, 1.8), 1); // warning
  assert.equal(getPlatformVanishState(vp, 2.5), 2); // vanished
});

test('spinner bars rotate and hazard zones damage players on contact', () => {
  const spinner = {
    id: 'sp1',
    kind: 'spinner' as const,
    originX: 400,
    originY: 380,
    x: 400,
    y: 380,
    r: 14,
    range: 90,
    speed: 2,
    phase: 0,
    angle: 0,
  };
  updateHazards([spinner], 0.5);
  assert.ok(Math.abs((spinner.angle ?? 0) - 1) < 0.01);

  const floor = { id: 'f1', x: 0, y: 400, w: 1200, h: 200, style: 'stah' as const, color: '#a64' };
  const hz = { id: 'hz1', x: 300, y: 384, w: 80, h: 16, kind: 'static' as const };
  const player = createInitialPlayer(320, 352);
  const res = stepPlayer(player, idleInput, [floor], [], [], 1 / 60, 0, 120, [], 2000, 900, [hz]);
  assert.equal(res.damaged, true);
  assert.equal(player.hp, 2);
});

test('wall-slide clamps fall speed and wall-jump kicks away cleanly', () => {
  const wall = { id: 'test-wall', x: 300, y: 120, w: 60, h: 420, style: 'wall' as const, color: '#333', solidWall: true };
  const player = createInitialPlayer(268, 280);
  player.onGround = false;
  player.vy = 400;
  player.vx = 180;

  // Slide against left face of wall
  const slideRes = stepPlayer(
    player,
    { ...idleInput, right: true },
    [wall],
    [],
    [],
    1 / 60,
    0,
    120,
    [],
    2000
  );
  assert.equal(slideRes.wallSliding, true);
  assert.ok(player.vy <= WALL_SLIDE_MAX_SPEED);
  assert.equal(player.wallSlideSide, 1);

  // Wall jump away to the left
  const jumpRes = stepPlayer(
    player,
    { ...idleInput, right: true, jumpJustPressed: true, jumpHeld: true },
    [wall],
    [],
    [],
    1 / 60,
    0.02,
    120,
    [],
    2000
  );
  assert.equal(jumpRes.wallJumped, true);
  assert.ok(player.vx < -300);
  assert.ok(player.vy < -400);
  assert.equal(player.facing, -1);
});

test('ledge grab vaults player up onto top lip of solid building', () => {
  const roof = { id: 'test-roof', x: 300, y: 300, w: 220, h: 300, style: 'stah' as const, color: '#a64' };
  const player = createInitialPlayer(268, 304);
  player.onGround = false;
  player.vx = 160;
  player.vy = 20;

  const res = stepPlayer(
    player,
    { ...idleInput, right: true },
    [roof],
    [],
    [],
    1 / 60,
    0,
    120,
    [],
    2000
  );
  assert.equal(res.vaulted, true);
  assert.ok(player.y <= roof.y - 40);
  assert.ok(player.x >= roof.x);
});

test('checkpoint activates, restores hp, and becomes void respawn anchor', () => {
  const floor = { id: 'f1', x: 0, y: 400, w: 1200, h: 200, style: 'stah' as const, color: '#a64' };
  const cp = { id: 'cp-1', x: 420, y: 400, label: 'Mid', activated: false };
  const player = createInitialPlayer(405, 352);
  player.hp = 2;

  const res = stepPlayer(player, idleInput, [floor], [], [], 1 / 60, 0, 120, [cp], 2000);
  assert.deepEqual(res.activatedCheckpointIds, ['cp-1']);
  assert.equal(cp.activated, true);
  assert.equal(player.hp, 3);
  assert.equal(player.safeX, cp.x - 15);

  // Fall in void -> returns to checkpoint anchor
  player.y = 1000;
  stepPlayer(player, idleInput, [floor], [], [], 1 / 60, 0.1, 120, [cp], 2000);
  assert.equal(player.x, cp.x - 15);
  assert.equal(player.hp, 2);
});

test('hudLayout sanitizes and clamps button bounds safely', () => {
  const defaults = createDefaultHudLayout();
  const clamped = clampButtonConfig({ xPct: 999, yPct: -50, scale: 9, opacity: 0.01 }, defaults.buttons.jump);
  assert.equal(clamped.xPct, 96);
  assert.equal(clamped.yPct, 5);
  assert.equal(clamped.scale, 1.8);
  assert.equal(clamped.opacity, 0.25);

  const sanitized = sanitizeHudLayout({
    locked: false,
    showTouchOnDesktop: true,
    buttons: { jump: { xPct: 50, yPct: 70, scale: 1.4, opacity: 0.7 } },
  });
  assert.equal(sanitized.locked, false);
  assert.equal(sanitized.showTouchOnDesktop, true);
  assert.equal(sanitized.buttons.jump.scale, 1.4);
  assert.equal(sanitized.buttons.left.xPct, defaults.buttons.left.xPct);
});

test('computeLevelStars scores 0..3 stars cleanly', () => {
  assert.equal(computeLevelStars(11, 12, 3), 0);
  assert.equal(computeLevelStars(12, 12, 1), 1);
  assert.equal(computeLevelStars(12, 12, 2), 2);
  assert.equal(computeLevelStars(12, 12, 3), 3);
});
