import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_ROOM_GRACE_MS,
  ROOM_CODE_ALPHABET,
  ROOM_TTL_MS,
  describeRoomError,
  isRoomExpired,
  isValidRoomCode,
  normalizeRoomCode,
  validateNormalizedRoomCode,
} from './roomCode';

test('normalizeRoomCode strips spaces, dashes, and uppercases', () => {
  assert.equal(normalizeRoomCode('  phxx  '), 'PHXX');
  assert.equal(normalizeRoomCode('ph-xx'), 'PHXX');
  assert.equal(normalizeRoomCode('p h _ x.x'), 'PHXX');
  assert.equal(normalizeRoomCode(''), '');
  assert.equal(normalizeRoomCode(null), '');
});

test('room code alphabet avoids ambiguous 0/O/1/I/L characters', () => {
  for (const ch of ['0', 'O', '1', 'I', 'L']) {
    assert.equal(ROOM_CODE_ALPHABET.includes(ch), false, `Alphabet should not contain ${ch}`);
  }
});

test('validateNormalizedRoomCode and isValidRoomCode work cleanly', () => {
  assert.equal(validateNormalizedRoomCode('PHXX'), true);
  assert.equal(validateNormalizedRoomCode('ZNQ4'), true);
  assert.equal(validateNormalizedRoomCode('AB'), false);
  assert.equal(validateNormalizedRoomCode('PH!X'), false);
  assert.equal(isValidRoomCode(' ph-xx '), true);
  assert.equal(isValidRoomCode('x!'), false);
});

test('isRoomExpired keeps empty rooms alive during grace period', () => {
  const now = 1_000_000_000;
  const freshEmpty = {
    createdAt: now - 60_000,
    lastActiveAt: now - 60_000,
    expiresAt: now + ROOM_TTL_MS,
    activeMemberCount: 0,
  };
  assert.equal(isRoomExpired(freshEmpty, now), false);

  const staleEmpty = {
    ...freshEmpty,
    lastActiveAt: now - EMPTY_ROOM_GRACE_MS - 1000,
  };
  assert.equal(isRoomExpired(staleEmpty, now), true);

  const expiredTtl = {
    createdAt: now - ROOM_TTL_MS - 1000,
    lastActiveAt: now - 1000,
    expiresAt: now - 1,
    activeMemberCount: 2,
  };
  assert.equal(isRoomExpired(expiredTtl, now), true);
});

test('describeRoomError returns distinct messages per error code', () => {
  assert.match(describeRoomError('ROOM_NOT_FOUND', { roomCode: 'PHXX' }), /PHXX/);
  assert.match(describeRoomError('ROOM_EXPIRED', { roomCode: 'PHXX' }), /expired/i);
  assert.match(
    describeRoomError('REGION_MISMATCH', { region: 'dev', expectedRegion: 'prod' }),
    /dev/
  );
  assert.match(describeRoomError('AUTH_FAILED'), /verified/i);
});
