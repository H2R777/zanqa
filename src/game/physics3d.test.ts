import assert from 'node:assert/strict';
import test from 'node:test';
import { LEVELS } from './levels';
import {
  GETUP_DURATION_3D,
  KNOCKDOWN_DURATION_3D,
  KNOCK_IMMUNITY_3D,
  PUSH_ANIM_DURATION_3D,
  PUSH_COOLDOWN_3D,
  PUSH_RANGE_3D,
  applyPushImpulse,
  applyRemotePacket,
  canPush,
  computeCameraRelativeMove,
  computeSideViewCamera,
  computeThirdPersonCamera,
  convertLevelToArena3D,
  createInitialPlayer3D,
  createRemoteInterpolator,
  findPushTarget,
  forwardFromYaw,
  shortestAngleDelta,
  stepPlayer3D,
  stepRemoteInterpolator,
  triggerPushAction,
} from './physics3d';

test('convertLevelToArena3D builds stable wide 3D arenas for all 8 levels', () => {
  for (const level of LEVELS) {
    const arena = convertLevelToArena3D(level);
    assert.ok(arena.platforms.length >= level.platforms.length, `platforms missing for ${level.id}`);
    assert.equal(arena.echoes.length, level.echoes.length, `echo count mismatch for ${level.id}`);
    assert.ok(arena.platforms[0].d >= 12, `spawn platform too narrow in Z for ${level.id}`);

    const p = createInitialPlayer3D(arena);
    const startY = p.y;
    for (let i = 0; i < 60; i++) {
      stepPlayer3D(
        p,
        {
          moveForward: 0,
          moveRight: 0,
          camYaw: arena.spawnYaw,
          jumpHeld: false,
          jumpJustPressed: false,
          jumpJustReleased: false,
          dashJustPressed: false,
        },
        arena,
        1 / 60,
        i / 60,
        level.duration
      );
    }
    assert.equal(p.onGround, true, `spawn player must stand firmly on ground for ${level.id}`);
    assert.ok(Math.abs(p.y - startY) < 0.15, `spawn player drifted vertically on ${level.id}`);
  }
});

test('computeCameraRelativeMove maps forward/right across all 4 cardinal camera yaws', () => {
  const approx = (a: number, b: number, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

  // Facing +Z (yaw = 0)
  let v = computeCameraRelativeMove(1, 0, 0);
  approx(v.x, 0);
  approx(v.z, 1);

  // Facing +X (yaw = PI/2) — right should be +Z
  v = computeCameraRelativeMove(1, 0, Math.PI / 2);
  approx(v.x, 1);
  approx(v.z, 0);
  v = computeCameraRelativeMove(0, 1, Math.PI / 2);
  approx(v.x, 0);
  approx(v.z, 1);

  // Facing -Z (yaw = PI)
  v = computeCameraRelativeMove(1, 0, Math.PI);
  approx(v.x, 0);
  approx(v.z, -1);

  // Facing -X (yaw = -PI/2)
  v = computeCameraRelativeMove(1, 0, -Math.PI / 2);
  approx(v.x, -1);
  approx(v.z, 0);
});

test('computeThirdPersonCamera sits behind player facing forward and pulls in against walls', () => {
  const arena = convertLevelToArena3D(LEVELS[0]);
  const player = createInitialPlayer3D(arena);
  const openCam = computeThirdPersonCamera(player, Math.PI / 2, 0.22, [], 0, 5.4, 0.85, 1.52);

  assert.ok(openCam.camX < player.x - 3, 'camera must sit behind player when facing +X');
  assert.ok(openCam.lookX > player.x + 5, 'camera must look ahead down the rooftop');
  assert.ok(openCam.camY > player.y + 1.5, 'camera must sit slightly elevated above shoulder');
  assert.equal(openCam.clipped, false);

  // Add a blocking solid wall directly behind the player
  const blockingWall = {
    ...arena.platforms[0],
    id: 'wall-behind',
    x: player.x - 2.0,
    y: player.y + 2.0,
    z: player.z,
    w: 1.0,
    h: 5.0,
    d: 6.0,
    solidWall: true,
    originX: player.x - 2.0,
    originY: player.y + 2.0,
    originZ: player.z,
  };
  const clippedCam = computeThirdPersonCamera(
    player,
    Math.PI / 2,
    0.22,
    [blockingWall],
    0,
    5.4,
    0.85,
    1.52
  );
  assert.equal(clippedCam.clipped, true);
  assert.ok(clippedCam.camX > openCam.camX, 'camera must pull closer to player when blocked by wall');
});

test('findPushTarget detects front & shoulder-to-shoulder targets and ignores knocked/far targets', () => {
  const attacker = { x: 0, y: 0, z: 0, yaw: Math.PI / 2 }; // facing +X

  // Directly ahead within range
  const front = findPushTarget(attacker, [{ id: 'a', x: 2.0, y: 0, z: 0 }]);
  assert.equal(front?.id, 'a');

  // Very close beside / behind (360° close radius)
  const close = findPushTarget(attacker, [{ id: 'b', x: -0.9, y: 0, z: 0.4 }]);
  assert.equal(close?.id, 'b');

  // Too far away
  const far = findPushTarget(attacker, [{ id: 'c', x: PUSH_RANGE_3D + 0.8, y: 0, z: 0 }]);
  assert.equal(far, null);

  // Behind and beyond close radius
  const behind = findPushTarget(attacker, [{ id: 'd', x: -2.2, y: 0, z: 0 }]);
  assert.equal(behind, null);

  // Already knocked down or immune
  const downed = findPushTarget(attacker, [
    { id: 'e', x: 1.2, y: 0, z: 0, knockedDown: true },
    { id: 'f', x: 1.2, y: 0, z: 0, knockImmunityTimer: 0.3 },
  ]);
  assert.equal(downed, null);
});

test('push -> knockdown -> getup -> immunity lifecycle works cleanly', () => {
  const arena = convertLevelToArena3D(LEVELS[0]);
  const attacker = createInitialPlayer3D(arena);
  const victim = createInitialPlayer3D(arena, 0);
  victim.x = attacker.x + 1.8;

  assert.equal(canPush(attacker), true);
  const dir = triggerPushAction(attacker);
  const fwd = forwardFromYaw(attacker.yaw);
  assert.ok(Math.abs(dir.dirX - fwd.x) < 1e-4);
  assert.equal(attacker.animState, 'push');
  assert.ok(attacker.pushTimer >= PUSH_ANIM_DURATION_3D - 1e-4);
  assert.ok(attacker.pushCooldown >= PUSH_COOLDOWN_3D - 1e-4);
  assert.equal(canPush(attacker), false, 'push must enforce cooldown');

  const applied = applyPushImpulse(victim, dir.dirX, dir.dirZ);
  assert.equal(applied, true);
  assert.equal(victim.animState, 'knockdown');
  assert.ok(victim.vx > 5, 'victim must fly forward along push direction');
  assert.ok(victim.vy > 2, 'victim must pop slightly upward on impact');

  // Cannot stack knockdown while already down
  assert.equal(applyPushImpulse(victim, 1, 0), false);

  // Advance past knockdown into getup
  const idleInput = {
    moveForward: 1,
    moveRight: 0,
    camYaw: Math.PI / 2,
    jumpHeld: false,
    jumpJustPressed: false,
    jumpJustReleased: false,
    dashJustPressed: false,
  };
  let sawGetup = false;
  let recovered = false;
  const totalSteps = Math.ceil((KNOCKDOWN_DURATION_3D + GETUP_DURATION_3D + 0.5) / 0.04);
  for (let i = 0; i < totalSteps; i++) {
    const res = stepPlayer3D(victim, idleInput, arena, 0.04, i * 0.04, 120);
    if ((victim.animState as string) === 'getup') sawGetup = true;
    if (res.recoveredFromKnockdown) {
      recovered = true;
      break;
    }
  }
  assert.equal(sawGetup, true, 'victim must transition through getup animation');
  assert.equal(recovered, true, 'victim must recover back to standing');
  assert.ok(victim.knockImmunityTimer > 0 && victim.knockImmunityTimer <= KNOCK_IMMUNITY_3D);
});

test('remote interpolator dead-reckons smoothly, wraps angle across PI, and detects pushSeq', () => {
  const interp = createRemoteInterpolator('friend-1');
  const t0 = 1000;
  applyRemotePacket(
    interp,
    {
      memberId: 'friend-1',
      x: 10,
      y: 2,
      z: 0,
      vx: 5,
      vy: 0,
      vz: 0,
      yaw: 3.1,
      onGround: true,
      animState: 'run',
      knockedDown: false,
      knockdownTimer: 0,
      knockdownDirX: 0,
      knockdownDirZ: 1,
      pushSeq: 1,
      ts: t0,
    },
    t0
  );
  assert.equal(interp.initialized, true);
  assert.ok(interp.pushAnimTimer > 0, 'incrementing pushSeq must trigger shove animation');

  // Wrap yaw across ±PI boundary
  applyRemotePacket(
    interp,
    {
      memberId: 'friend-1',
      x: 10.2,
      y: 2,
      z: 0,
      vx: 5,
      vy: 0,
      vz: 0,
      yaw: -3.1,
      onGround: true,
      animState: 'run',
      knockedDown: false,
      knockdownTimer: 0,
      knockdownDirX: 0,
      knockdownDirZ: 1,
      pushSeq: 1,
      ts: t0 + 33,
    },
    t0 + 33
  );
  assert.ok(Math.abs(shortestAngleDelta(3.1, -3.1)) < 0.15, 'angle wrap must take shortest arc');

  stepRemoteInterpolator(interp, 0.05, t0 + 83);
  assert.ok(interp.x > 10.05 && interp.x < 10.8, 'dead-reckoning should glide smoothly forward');
  assert.ok(Math.abs(shortestAngleDelta(interp.yaw, -3.1)) < 0.15, 'interpolated yaw must stay near -PI/+PI');
});

test('computeSideViewCamera positions camera perpendicular to course forward axis', () => {
  const arena = convertLevelToArena3D(LEVELS[0]);
  const player = { x: 4, y: 2, z: 0 };
  const yaw = Math.PI / 2; // facing +X
  const chase = computeThirdPersonCamera(player, yaw, 0.1, arena.platforms, 0);
  const side = computeSideViewCamera(player, yaw, arena.platforms, 0, 7.6, 1.9, 1.4);

  // Chase camera is behind player along -X
  assert.ok(chase.camX < player.x, 'chase camera should sit behind player');
  // Side camera sits offset along +Z (perpendicular to +X run direction)
  assert.ok(Math.abs(side.camZ - player.z) > 2.0, 'side camera should offset perpendicular to run direction');
  assert.ok(side.lookX > player.x, 'side camera should lead slightly ahead of the runner');
});
