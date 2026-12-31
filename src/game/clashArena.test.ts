import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLASH_CROUCH_SPEED,
  CLASH_MOVE_SPEED,
  CLASH_RESPAWN_DELAY_SEC,
  assignBalancedTeam,
  checkShootMatchWinner,
  computeSpectateCamera,
  createClashArenaMap,
  createClashPlayer,
  computeAimAssist,
  computeClashCamera,
  cycleSpectateTargetId,
  isSquadEliminationFormat,
  pickRespawnPoint,
  pickSpectateTargetId,
  rayIntersectAABB,
  resolveClashShot,
  segmentIntersectsIceWall,
  stepClashPlayer,
  ICE_WALL_HEIGHT,
  type IceWallBlock,
} from './clashArena';
import {
  createClashCovers,
  validateServerShotLineOfSight,
} from '../shared/clashCovers';

describe('Clash Shoot Arena', () => {
  it('builds symmetrical map with crates, cars, trees, walls, and clear spawns', () => {
    const map = createClashArenaMap();
    const crates = map.covers.filter((c) => c.kind === 'crate');
    const cars = map.covers.filter((c) => c.kind === 'car');
    const trees = map.covers.filter((c) => c.kind === 'tree');
    const walls = map.covers.filter((c) => c.kind === 'wall');

    assert.ok(crates.length >= 10, 'Expected tactical crates on map');
    assert.ok(cars.length >= 4, 'Expected cars/taxis/vans on map');
    assert.ok(trees.length >= 6, 'Expected palm/olive trees on map');
    assert.equal(walls.length, 4, 'Expected 4 perimeter walls');
    assert.equal(map.spawns.length, 8, 'Expected 8 spawns for 4v4 / FFA');

    // No spawn overlaps any solid cover box
    for (const sp of map.spawns) {
      for (const c of map.covers) {
        const overlapX = Math.abs(sp.x - c.x) < c.w / 2 + 0.5;
        const overlapZ = Math.abs(sp.z - c.z) < c.d / 2 + 0.5;
        assert.equal(
          overlapX && overlapZ,
          false,
          `Spawn ${sp.id} overlaps cover ${c.id}`
        );
      }
    }
  });

  it('balances teams for 1v1, 2v2, 4v4 and assigns ffa in solo-all mode', () => {
    assert.equal(assignBalancedTeam('ffa', ['A', 'A']), 'ffa');
    assert.equal(assignBalancedTeam('1v1', []), 'A');
    assert.equal(assignBalancedTeam('1v1', ['A']), 'B');
    assert.equal(assignBalancedTeam('4v4', ['A', 'A', 'B']), 'B');
    assert.equal(assignBalancedTeam('4v4', ['A', 'B', 'B']), 'A');
  });

  it('ray-AABB accurately detects hits and stops bullets behind cover', () => {
    const box = { x: 10, y: 1, z: 0, w: 2, h: 2, d: 2 };
    const hit = rayIntersectAABB(0, 1, 0, 1, 0, 0, box, 50);
    assert.ok(hit);
    assert.ok(Math.abs(hit.x - 9) < 0.01);

    const miss = rayIntersectAABB(0, 1, 5, 1, 0, 0, box, 50);
    assert.equal(miss, null);
  });

  it('blocks shots when a solid crate or car stands between shooter and enemy', () => {
    const map = createClashArenaMap();
    const shooter = createClashPlayer(
      { id: 's', team: 'A', x: -6, y: 0, z: 0, yaw: Math.PI / 2 },
      'A',
      'ak47'
    );
    // Center tall crate sits at (0, 1.15, 0) w=2.3 h=2.3 d=2.3
    const enemyBehindCrate = {
      id: 'enemy-1',
      x: 6,
      y: 0,
      z: 0,
      alive: true,
      team: 'B' as const,
    };
    const shot = resolveClashShot(
      shooter,
      map,
      [enemyBehindCrate],
      Math.PI / 2,
      0,
      0.0001
    );
    assert.equal(shot.hitPlayerId, null);
    assert.equal(shot.hitCoverId, 'crate-mid-tall');
    assert.equal(shot.damage, 0);
  });

  it('detects headshot vs bodyshot damage and prevents friendly fire', () => {
    const emptyMap = { halfW: 30, halfD: 30, wallHeight: 5, covers: [], spawns: [] };
    const shooter = createClashPlayer(
      { id: 's', team: 'A', x: 0, y: 0, z: 0, yaw: Math.PI / 2 },
      'A',
      'ak47'
    );
    const enemy = {
      id: 'e',
      x: 8,
      y: 0,
      z: 0,
      alive: true,
      team: 'B' as const,
    };
    // Eye height is 1.46m -> >= 1.78 * 0.72 (1.2816m) = HEADSHOT!
    const hsShot = resolveClashShot(shooter, emptyMap, [enemy], Math.PI / 2, 0, 1e-9);
    assert.equal(hsShot.hitPlayerId, 'e');
    assert.equal(hsShot.headshot, true);
    assert.equal(hsShot.damage, 62);

    // Friendly fire ignored
    const ally = { ...enemy, id: 'ally', team: 'A' as const };
    const ffShot = resolveClashShot(shooter, emptyMap, [ally], Math.PI / 2, 0, 1e-9);
    assert.equal(ffShot.hitPlayerId, null);
  });

  it('handles crouching and prevents walking through solid crates', () => {
    const map = createClashArenaMap();
    const p = createClashPlayer(
      { id: 's', team: 'A', x: -3.2, y: 0, z: 0, yaw: Math.PI / 2 },
      'A',
      'ump45'
    );
    for (let i = 0; i < 40; i++) {
      stepClashPlayer(
        p,
        {
          moveForward: 1,
          moveRight: 0,
          camYaw: Math.PI / 2,
          camPitch: 0,
          jumpHeld: false,
          jumpJustPressed: false,
          jumpJustReleased: false,
          dashJustPressed: false,
          crouchHeld: true,
          adsHeld: false,
          fireHeld: false,
        },
        map,
        0.04
      );
    }
    assert.equal(p.crouching, true);
    // Should be stopped outside center crate (-1.15 - 0.42 = -1.57)
    assert.ok(p.x <= -1.5, `Expected player blocked by crate, got x=${p.x}`);
  });

  it('picks safest respawn farthest from live enemies and checks match winner', () => {
    const map = createClashArenaMap();
    const sp = pickRespawnPoint(map, 'ffa', [{ x: -22, z: -2, alive: true }]);
    assert.ok(sp.x > 0, 'Expected respawn farthest from enemy on -X side');

    assert.equal(checkShootMatchWinner('1v1', 5, 2, []).winnerTeam, 'A');
    assert.equal(checkShootMatchWinner('1v1', 3, 5, []).winnerTeam, 'B');
    assert.equal(
      checkShootMatchWinner('ffa', 0, 0, [{ id: 'p1', name: 'Amine', kills: 10 }]).winnerPlayerId,
      'p1'
    );
  });

  it('authoritative server LOS blocks shots through crates/cars and respects crouch ducking', () => {
    const covers = createClashCovers();

    // Standing behind center tall crate (0, 1.15, 0) w=2.3 h=2.3 d=2.3 -> MUST be blocked
    const blockedByCrate = validateServerShotLineOfSight(
      covers,
      { x: -10, y: 0, z: 0 },
      { x: -10, y: 1.46, z: 0 },
      { x: 10, y: 1.46, z: 0 },
      { x: 10, y: 0, z: 0, crouching: false }
    );
    assert.equal(blockedByCrate.allowed, false);
    assert.equal(blockedByCrate.reason, 'cover');
    assert.equal(blockedByCrate.coverId, 'crate-mid-tall');

    // Crouching (height 1.2m) when ray flies at standing chest height (1.46m) -> MUST miss cleanly
    const duckedBelowShot = validateServerShotLineOfSight(
      covers,
      { x: -20, y: 0, z: -18 },
      { x: -20, y: 1.46, z: -18 },
      { x: -12, y: 1.46, z: -18 },
      { x: -12, y: 0, z: -18, crouching: true }
    );
    assert.equal(duckedBelowShot.allowed, false);
    assert.equal(duckedBelowShot.reason, 'missed_hitbox');

    // Exposed clear sightline (open south lane z=-19) -> MUST be allowed
    const clearShot = validateServerShotLineOfSight(
      covers,
      { x: -20, y: 0, z: -19 },
      { x: -20, y: 1.46, z: -19 },
      { x: -10, y: 1.46, z: -19 },
      { x: -10, y: 0, z: -19, crouching: false }
    );
    assert.equal(clearShot.allowed, true);

    // Spoofed/drifted origin far from known server pos -> MUST be rejected
    const drifted = validateServerShotLineOfSight(
      covers,
      { x: -20, y: 0, z: -19 },
      { x: -14, y: 1.46, z: -19 },
      { x: -10, y: 1.46, z: -19 },
      { x: -10, y: 0, z: -19, crouching: false }
    );
    assert.equal(drifted.allowed, false);
    assert.equal(drifted.reason, 'origin_desync');
  });

  it('uses 3s respawn, selects killer/teammate for spectating, and keeps spectate cam in bounds', () => {
    assert.equal(CLASH_RESPAWN_DELAY_SEC, 3);
    assert.equal(isSquadEliminationFormat('2v2'), true);
    assert.equal(isSquadEliminationFormat('4v4'), true);
    assert.equal(isSquadEliminationFormat('1v1'), false);
    assert.equal(isSquadEliminationFormat('ffa'), false);

    const candidates = [
      { id: 'mate1', team: 'A' as const, alive: true, x: 0, y: 0, z: 0 },
      { id: 'killer', team: 'B' as const, alive: true, x: 10, y: 0, z: 0 },
      { id: 'deadEnemy', team: 'B' as const, alive: false, x: -5, y: 0, z: 0 },
    ];
    // Prefers alive killer first
    assert.equal(pickSpectateTargetId('killer', candidates, 'A'), 'killer');
    // If killer died, falls back to alive teammate
    assert.equal(pickSpectateTargetId('deadEnemy', candidates, 'A'), 'mate1');
    // Cycles forward and backward across alive players
    assert.equal(cycleSpectateTargetId('mate1', ['mate1', 'killer'], 1), 'killer');
    assert.equal(cycleSpectateTargetId('mate1', ['mate1', 'killer'], -1), 'killer');
    assert.equal(cycleSpectateTargetId(null, [], 1), null);

    // Spectate camera stays inside outer walls even near corner
    const map = createClashArenaMap();
    const cam = computeSpectateCamera({ x: map.halfW - 0.5, y: 0, z: map.halfD - 0.5 }, 0, 0.2, map);
    assert.ok(cam.camX <= map.halfW - 0.7 + 0.01);
    assert.ok(cam.camZ <= map.halfD - 0.7 + 0.01);
    assert.ok(cam.camY >= 0.95);
  });

  it('ice wall blocks shots like cover and segment LOS check catches shots through it', () => {
    const emptyMap = { halfW: 30, halfD: 30, wallHeight: 5, covers: [], spawns: [] };
    const shooter = createClashPlayer(
      { id: 's', team: 'A', x: -6, y: 0, z: 0, yaw: Math.PI / 2 },
      'A',
      'ak47'
    );
    const enemy = { id: 'e', x: 6, y: 0, z: 0, alive: true, team: 'B' as const };
    const wall: IceWallBlock = { id: 'ice-1', ownerId: 'e', x: 0, y: 0, z: 0, yaw: Math.PI / 2 };

    // Control: no wall -> enemy is hit
    const clearShot = resolveClashShot(shooter, emptyMap, [enemy], Math.PI / 2, 0, 0.0001);
    assert.equal(clearShot.hitPlayerId, 'e');

    // Ice wall between shooter and enemy -> blocked, no damage
    const blocked = resolveClashShot(shooter, emptyMap, [enemy], Math.PI / 2, 0, 0.0001, [wall]);
    assert.equal(blocked.hitPlayerId, null);
    assert.equal(blocked.hitCoverId, 'ice-1');
    assert.equal(blocked.damage, 0);

    // Host-side segment check: shot line through the wall is blocked,
    // a parallel line beside the wall (width spans z -1.6..1.6) is not,
    // and a shot that ends before the wall is not blocked.
    assert.equal(segmentIntersectsIceWall(-6, 1.5, 0, 6, 1.3, 0, wall), true);
    assert.equal(segmentIntersectsIceWall(-6, 1.5, 3, 6, 1.5, 3, wall), false);
    assert.equal(segmentIntersectsIceWall(-6, 1.5, 0, -2, 1.5, 0, wall), false);
  });

  it('players collide with ice walls and can stand on top of them', () => {
    const emptyMap = { halfW: 30, halfD: 30, wallHeight: 5, covers: [], spawns: [] };
    const wall: IceWallBlock = { id: 'ice-1', ownerId: 'e', x: 0, y: 0, z: 0, yaw: Math.PI / 2 };
    const walkInput = {
      moveForward: 1,
      moveRight: 0,
      camYaw: Math.PI / 2,
      camPitch: 0,
      jumpHeld: false,
      jumpJustPressed: false,
      jumpJustReleased: false,
      dashJustPressed: false,
      crouchHeld: false,
      adsHeld: false,
      fireHeld: false,
    };

    // Walking into the wall from -X is stopped at its face (~-0.6)
    const walker = createClashPlayer(
      { id: 'w', team: 'A', x: -1.2, y: 0, z: 0, yaw: Math.PI / 2 },
      'A',
      'ak47'
    );
    for (let i = 0; i < 40; i++) stepClashPlayer(walker, walkInput, emptyMap, 0.04, [wall]);
    assert.ok(walker.x <= -0.45, `Expected walker blocked by ice wall, got x=${walker.x}`);
    assert.equal(walker.y, 0);

    // Falling onto the wall lands on top and stays standing
    const stander = createClashPlayer(
      { id: 'st', team: 'A', x: 0, y: 3, z: 0, yaw: 0 },
      'A',
      'ak47'
    );
    const idleInput = { ...walkInput, moveForward: 0 };
    for (let i = 0; i < 40; i++) stepClashPlayer(stander, idleInput, emptyMap, 0.04, [wall]);
    assert.ok(Math.abs(stander.y - ICE_WALL_HEIGHT) < 0.05, `Expected standing on ice wall, got y=${stander.y}`);
    assert.equal(stander.standingPlatformId, 'ice-1');
  });

  it('aim assist bends shots toward enemy chest within the cone (Free Fire style)', () => {
    const eye = { x: 0, y: 1.46, z: 0 };
    const enemy = { id: 'e', x: 1.1, y: 0, z: 10, alive: true, crouching: false, team: 'B' as const };
    // Crosshair aimed straight +Z (yaw 0); enemy sits ~6.3deg off-axis.
    const cone = (3.8 * Math.PI) / 180;
    const noHelp = computeAimAssist(eye, 0, 0, [enemy], cone * 0.1, 0.55, 100);
    assert.equal(noHelp.targetId, null);
    assert.equal(noHelp.yaw, 0);

    const assisted = computeAimAssist(eye, 0, 0, [enemy], (8 * Math.PI) / 180, 0.55, 100);
    assert.equal(assisted.targetId, 'e');
    // Yaw bends toward the enemy but never fully snaps (gentle pull)
    const desiredYaw = Math.atan2(1.1, 10);
    assert.ok(assisted.yaw > 0 && assisted.yaw < desiredYaw, `yaw=${assisted.yaw}`);

    // Out-of-range enemies get no help
    const far = computeAimAssist(eye, 0, 0, [{ ...enemy, x: 500 }], (8 * Math.PI) / 180, 0.55, 60);
    assert.equal(far.targetId, null);

    // Dead enemies are ignored
    const dead = computeAimAssist(eye, 0, 0, [{ ...enemy, alive: false }], (8 * Math.PI) / 180, 0.55, 100);
    assert.equal(dead.targetId, null);
  });

  it('aim assist riseT climbs from chest to head while firing', () => {
    const eye = { x: 0, y: 1.46, z: 0 };
    const enemy = { id: 'e', x: 0, y: 0, z: 10, alive: true, crouching: false, team: 'B' as const };
    const cone = (10 * Math.PI) / 180;
    const chest = computeAimAssist(eye, 0, 0, [enemy], cone, 1, 100, 0);
    const head = computeAimAssist(eye, 0, 0, [enemy], cone, 1, 100, 1);
    assert.equal(chest.targetId, 'e');
    assert.equal(head.targetId, 'e');
    // Positive pitch = looking down; chest (below eye) > head (above chest)
    assert.ok(chest.pitch > 0.02, `chest pitch=${chest.pitch}`);
    assert.ok(head.pitch < chest.pitch, `head pitch=${head.pitch} should aim higher than chest=${chest.pitch}`);
  });

  it('analog stick walks only (never auto-sprints); sprint is a toggle latch with clean cancels', () => {
    const emptyMap = { halfW: 30, halfD: 30, wallHeight: 5, covers: [], spawns: [] };
    const baseInput = {
      moveForward: 1,
      moveRight: 0,
      camYaw: Math.PI / 2,
      camPitch: 0,
      jumpHeld: false,
      jumpJustPressed: false,
      jumpJustReleased: false,
      dashJustPressed: false,
      crouchHeld: false,
      adsHeld: false,
      fireHeld: false,
    };
    type Extra = Partial<typeof baseInput> & { fromAnalog?: boolean; analogMag?: number; sprintTogglePressed?: boolean };
    const drive = (steps: Array<{ n: number; input: Extra }>) => {
      const p = createClashPlayer({ id: 's', team: 'A', x: 0, y: 0, z: 0, yaw: Math.PI / 2 }, 'A', 'ak47');
      for (const seg of steps) {
        const inp = { ...baseInput, ...seg.input };
        for (let i = 0; i < seg.n; i++) {
          stepClashPlayer(p, { ...inp, sprintTogglePressed: i === 0 ? seg.input.sprintTogglePressed : undefined }, emptyMap, 0.04);
        }
      }
      return p;
    };
    const speedOf = (p: ReturnType<typeof createClashPlayer>) => Math.hypot(p.vx, p.vz);

    const keyboard = speedOf(drive([{ n: 40, input: {} }]));
    assert.ok(keyboard > CLASH_MOVE_SPEED * 0.8 && keyboard < CLASH_MOVE_SPEED * 1.05, `keyboard=${keyboard}`);

    // Analog partial tilt walks slow; FULL tilt is still plain walk speed.
    const analogWalk = speedOf(drive([{ n: 40, input: { fromAnalog: true, analogMag: 0.4, moveForward: 0.4 } }]));
    assert.ok(analogWalk > 0.5 && analogWalk < keyboard * 0.6, `analogWalk=${analogWalk}`);
    const analogFull = speedOf(drive([{ n: 40, input: { fromAnalog: true, analogMag: 1 } }]));
    assert.ok(analogFull < keyboard * 1.05, `analogFull=${analogFull} (must not auto-sprint)`);

    // One toggle edge latches sprint while running forward.
    const sprinted = drive([{ n: 40, input: { sprintTogglePressed: true } }]);
    assert.ok(speedOf(sprinted) > keyboard * 1.15, `sprint=${speedOf(sprinted)}`);
    assert.equal(sprinted.sprintLatched, true);

    // Sustained sideways steering cancels the latch; steering back does NOT re-engage.
    const cancelled = drive([
      { n: 30, input: { sprintTogglePressed: true } },
      { n: 20, input: { moveForward: 0, moveRight: 1 } },
      { n: 40, input: {} },
    ]);
    assert.equal(cancelled.sprintLatched, false);
    assert.ok(speedOf(cancelled) < keyboard * 1.05, `after cancel=${speedOf(cancelled)}`);

    // ADS cancels the latch immediately.
    const adsCancel = drive([
      { n: 30, input: { sprintTogglePressed: true } },
      { n: 5, input: { adsHeld: true } },
    ]);
    assert.equal(adsCancel.sprintLatched, false);

    // Crouch cancels the latch too.
    const crouchCancel = drive([
      { n: 30, input: { sprintTogglePressed: true } },
      { n: 5, input: { crouchHeld: true } },
    ]);
    assert.equal(crouchCancel.sprintLatched, false);

    // A second toggle press turns sprint off.
    const toggledOff = drive([
      { n: 20, input: { sprintTogglePressed: true } },
      { n: 20, input: { sprintTogglePressed: true } },
    ]);
    assert.equal(toggledOff.sprintLatched, false);
  });

  it('facing: idle camera orbit never rotates the body; movement heading and ADS do', () => {
    const emptyMap = { halfW: 30, halfD: 30, wallHeight: 5, covers: [], spawns: [] };
    const baseInput = {
      moveForward: 0,
      moveRight: 0,
      camYaw: 0,
      camPitch: 0,
      jumpHeld: false,
      jumpJustPressed: false,
      jumpJustReleased: false,
      dashJustPressed: false,
      crouchHeld: false,
      adsHeld: false,
      fireHeld: false,
    };
    const p = createClashPlayer({ id: 's', team: 'A', x: 0, y: 0, z: 0, yaw: Math.PI }, 'A', 'ak47');

    // Idle: camera orbits a full turn — body facing must not move.
    for (let i = 0; i < 40; i++) stepClashPlayer(p, { ...baseInput, camYaw: (i / 40) * Math.PI * 2 }, emptyMap, 0.04);
    assert.ok(Math.abs(p.yaw - Math.PI) < 0.01, `idle yaw=${p.yaw}`);

    // Moving forward with camYaw=0 (+Z): body turns to the movement heading.
    for (let i = 0; i < 60; i++) stepClashPlayer(p, { ...baseInput, camYaw: 0, moveForward: 1 }, emptyMap, 0.04);
    assert.ok(Math.abs(p.yaw) < 0.05 || Math.abs(Math.abs(p.yaw) - Math.PI * 2) < 0.05, `move yaw=${p.yaw}`);

    // ADS with no movement input: body aligns to the camera aim line.
    for (let i = 0; i < 40; i++) stepClashPlayer(p, { ...baseInput, camYaw: Math.PI / 2, adsHeld: true }, emptyMap, 0.04);
    assert.ok(Math.abs(p.yaw - Math.PI / 2) < 0.05, `ads yaw=${p.yaw}`);
  });

  it('prone: distinct animState, slowest crawl, cancels crouch and sprint', () => {
    const emptyMap = { halfW: 30, halfD: 30, wallHeight: 5, covers: [], spawns: [] };
    const baseInput = {
      moveForward: 1,
      moveRight: 0,
      camYaw: Math.PI / 2,
      camPitch: 0,
      jumpHeld: false,
      jumpJustPressed: false,
      jumpJustReleased: false,
      dashJustPressed: false,
      crouchHeld: false,
      adsHeld: false,
      fireHeld: false,
    };
    const mk = () => createClashPlayer({ id: 's', team: 'A', x: 0, y: 0, z: 0, yaw: Math.PI / 2 }, 'A', 'ak47');

    const p = mk();
    for (let i = 0; i < 40; i++) stepClashPlayer(p, { ...baseInput, proneHeld: true }, emptyMap, 0.04);
    assert.equal(p.prone, true);
    assert.equal(p.crouching, false);
    assert.equal(p.animState, 'prone');
    const proneSpeed = Math.hypot(p.vx, p.vz);
    assert.ok(proneSpeed > 0.5 && proneSpeed < CLASH_CROUCH_SPEED * 0.8, `proneSpeed=${proneSpeed}`);

    const p2 = mk();
    for (let i = 0; i < 40; i++) stepClashPlayer(p2, { ...baseInput, proneHeld: true, sprintTogglePressed: i === 0 }, emptyMap, 0.04);
    assert.equal(p2.animState, 'prone');
    assert.ok(Math.hypot(p2.vx, p2.vz) < CLASH_CROUCH_SPEED * 0.8, `prone+sprint=${Math.hypot(p2.vx, p2.vz)}`);

    const p3 = mk();
    for (let i = 0; i < 5; i++) stepClashPlayer(p3, { ...baseInput, crouchHeld: true }, emptyMap, 0.04);
    assert.equal(p3.animState, 'crouch');
    assert.equal(p3.prone, false);
  });

  it('camera pull-in keeps a sane minimum distance (never inside the character)', () => {
    const map = createClashArenaMap();
    map.covers = [{ ...map.covers[0], x: 0, y: 0.9, z: -2.2, w: 2, h: 1.8, d: 0.8 }]; // y = box center
    const mk = (ads: boolean) => {
      const p = createClashPlayer({ id: 's', team: 'A', x: 0, y: 0, z: 0, yaw: 0 }, 'A', 'ak47');
      p.ads = ads;
      return p;
    };
    const camDist = (ads: boolean) => {
      const cam = computeClashCamera(mk(ads), 0, 0, map);
      assert.equal(cam.clipped, true);
      const px = -(ads ? 0.8 : 0.86) * 0.6; // pivot x (camYaw 0 -> right = -X), pivot y = 1.5
      return Math.hypot(cam.camX - px, cam.camY - 1.5, cam.camZ);
    };
    assert.ok(camDist(false) >= 2.2, `normal pull-in dist=${camDist(false)}`);
    assert.ok(camDist(true) >= 1.9, `ads pull-in dist=${camDist(true)}`);

    const open = createClashArenaMap();
    open.covers = [];
    const cam = computeClashCamera(mk(false), 0, 0, open);
    assert.equal(cam.clipped, false);
    assert.ok(Math.hypot(cam.camX + 0.86 * 0.6, cam.camY - 1.5, cam.camZ) > 4.3);
  });
});
