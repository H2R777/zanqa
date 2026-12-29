import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_PLATFORMS,
  createInitialEchoes,
  createInitialHazards,
  VOID_Y,
} from './level';
import {
  createInitialPlayer,
  stepPlayer,
  computeEchoScore,
  formatTimer,
  isValidRoomCode,
  clampDt,
  type InputSnapshot,
} from './physics';

const idleInput: InputSnapshot = {
  left: false,
  right: false,
  jumpHeld: false,
  jumpJustPressed: false,
  jumpJustReleased: false,
  dashJustPressed: false,
};

test('clampDt prevents tunneling spikes on tab resume', () => {
  assert.equal(clampDt(0.5), 0.05);
  assert.equal(clampDt(-1), 0);
  assert.equal(clampDt(0.016), 0.016);
});

test('player stays safe on starting stah rooftop with zero input', () => {
  const player = createInitialPlayer();
  const echoes = createInitialEchoes();
  const hazards = createInitialHazards();
  for (let i = 0; i < 60; i++) {
    const res = stepPlayer(player, idleInput, INITIAL_PLATFORMS, echoes, hazards, 1 / 60, i / 60, 90);
    assert.equal(res.damaged, false);
    assert.equal(res.fellInVoid, false);
    assert.equal(res.gameStateChange, null);
  }
  assert.equal(player.onGround, true);
  assert.equal(player.hp, 3);
});

test('jumping applies upward velocity and supports coyote time', () => {
  const player = createInitialPlayer();
  player.onGround = false;
  player.coyoteTimer = 0.08;
  const res = stepPlayer(
    player,
    { ...idleInput, jumpHeld: true, jumpJustPressed: true },
    INITIAL_PLATFORMS,
    createInitialEchoes(),
    [],
    1 / 60,
    0,
    90
  );
  assert.equal(res.jumped, true);
  assert.ok(player.vy < -400);
});

test('echo pickup increments score with combo scaling', () => {
  assert.equal(computeEchoScore(1), 100);
  assert.equal(computeEchoScore(3), 200);
  assert.equal(computeEchoScore(10), 350);

  const player = createInitialPlayer();
  const echoes = createInitialEchoes();
  // Move player onto first echo beacon
  player.x = echoes[0].x - 15;
  player.y = echoes[0].y - 24;
  const res = stepPlayer(player, idleInput, INITIAL_PLATFORMS, echoes, [], 1 / 60, 0, 90);
  assert.deepEqual(res.collectedEchoIds, [echoes[0].id]);
  assert.equal(echoes[0].collected, true);
  assert.equal(player.score, 100);
});

test('collecting all 12 echoes triggers victory with time bonus', () => {
  const player = createInitialPlayer();
  const echoes = createInitialEchoes();
  for (let i = 0; i < echoes.length - 1; i++) {
    echoes[i].collected = true;
  }
  const last = echoes[echoes.length - 1];
  player.x = last.x - 15;
  player.y = last.y - 24;
  const res = stepPlayer(player, idleInput, INITIAL_PLATFORMS, echoes, [], 1 / 60, 0, 40);
  assert.equal(res.gameStateChange, 'victory');
  assert.ok(player.score >= 500);
});

test('void fall deducts hp and triggers defeat at 0 hp', () => {
  const player = createInitialPlayer();
  player.hp = 1;
  player.y = VOID_Y + 40;
  const res = stepPlayer(
    player,
    idleInput,
    INITIAL_PLATFORMS,
    createInitialEchoes(),
    [],
    1 / 60,
    0,
    60
  );
  assert.equal(res.fellInVoid, true);
  assert.equal(player.hp, 0);
  assert.equal(res.gameStateChange, 'defeat');
});

test('formatTimer and isValidRoomCode validate cleanly', () => {
  assert.equal(formatTimer(95), '1:35');
  assert.equal(formatTimer(5.1), '0:06');
  assert.equal(formatTimer(-3), '0:00');
  assert.equal(isValidRoomCode('ZNQ4'), true);
  assert.equal(isValidRoomCode('ab'), false);
  assert.equal(isValidRoomCode('bad!'), false);
});
