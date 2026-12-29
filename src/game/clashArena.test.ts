import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLASH_RESPAWN_DELAY_SEC,
  assignBalancedTeam,
  checkShootMatchWinner,
  computeSpectateCamera,
  createClashArenaMap,
  createClashPlayer,
  cycleSpectateTargetId,
  isSquadEliminationFormat,
  pickRespawnPoint,
  pickSpectateTargetId,
  rayIntersectAABB,
  resolveClashShot,
  stepClashPlayer,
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
});
