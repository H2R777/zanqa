import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defaultCharacterForGender,
  deriveAccountId,
  generatePartyId,
  isValidAccountId,
  isValidPartyId,
  normalizeAccountId,
  normalizePartyId,
  resolveCharacterForGender,
  sanitizeDisplayName,
} from './account.ts';

test('deriveAccountId is deterministic and matches ZQXXXX format', () => {
  const a = deriveAccountId('firebase-uid-alpha-123');
  const b = deriveAccountId('firebase-uid-alpha-123');
  const c = deriveAccountId('firebase-uid-beta-456');
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(isValidAccountId(a), true);
  assert.equal(isValidAccountId(c), true);
});

test('normalizeAccountId handles spaces, lowercase, and optional ZQ prefix', () => {
  assert.equal(normalizeAccountId('zq-48k2'), 'ZQ48K2');
  assert.equal(normalizeAccountId(' 48k2 '), 'ZQ48K2');
  assert.equal(normalizeAccountId('ZQ9P3M'), 'ZQ9P3M');
  assert.equal(isValidAccountId('ZQ9P3M'), true);
  assert.equal(isValidAccountId('BAD'), false);
});

test('generatePartyId and normalizePartyId produce valid party codes', () => {
  const pid = generatePartyId();
  assert.equal(isValidPartyId(pid), true);
  assert.equal(normalizePartyId('  p-4k9m2 '), 'P4K9M2');
});

test('sanitizeDisplayName trims and caps length to 24 chars', () => {
  assert.equal(sanitizeDisplayName('   '), 'Player');
  assert.equal(sanitizeDisplayName('  Salma   Z  '), 'Salma Z');
  assert.equal(sanitizeDisplayName('A'.repeat(40)).length, 24);
});

test('gender-to-character helpers map female to salma and male to non-salma', () => {
  assert.equal(defaultCharacterForGender('female'), 'salma');
  assert.equal(defaultCharacterForGender('male'), 'youssef');
  assert.equal(resolveCharacterForGender('youssef', 'female'), 'salma');
  assert.equal(resolveCharacterForGender('salma', 'male'), 'youssef');
  assert.equal(resolveCharacterForGender('amine', 'male'), 'amine');
});
