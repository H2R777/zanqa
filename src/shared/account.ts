import type { CharacterId } from './types';

export type PlayerGender = 'male' | 'female';

export const ACCOUNT_ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ACCOUNT_ID_PREFIX = 'ZQ';
export const ACCOUNT_ID_RANDOM_LEN = 4;
export const ACCOUNT_ID_PATTERN = /^ZQ[A-Z0-9]{4}$/;
export const PARTY_ID_PATTERN = /^[A-Z0-9]{4,8}$/;
export const MAX_PARTY_SIZE = 4;

/**
 * Generates a deterministic, human-friendly Account ID (`ZQXXXX`) from a UID
 * using FNV-1a mixing so the same Firebase account always keeps the same ID.
 */
export function deriveAccountId(seed: string): string {
  const input = (seed || 'guest').trim();
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((h2 << 5) >>> 0) + (h2 >>> 2);
    h2 = h2 >>> 0;
  }
  const alphaLen = ACCOUNT_ID_ALPHABET.length;
  let suffix = '';
  let state = (h1 ^ h2) >>> 0;
  for (let i = 0; i < ACCOUNT_ID_RANDOM_LEN; i++) {
    suffix += ACCOUNT_ID_ALPHABET[state % alphaLen];
    state = Math.imul(state ^ (i + 17) ^ (h1 >>> (i * 5)), 0x45d9f3b) >>> 0;
  }
  return `${ACCOUNT_ID_PREFIX}${suffix}`;
}

/** Normalizes user-entered Account IDs (trims spaces, strips dashes/prefix quirks, uppercases). */
export function normalizeAccountId(raw: string): string {
  const cleaned = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith(ACCOUNT_ID_PREFIX) && cleaned.length === 6) {
    return cleaned;
  }
  if (cleaned.length === 4) {
    return `${ACCOUNT_ID_PREFIX}${cleaned}`;
  }
  return cleaned.slice(0, 6);
}

export function isValidAccountId(id: string): boolean {
  return ACCOUNT_ID_PATTERN.test(id);
}

export function normalizePartyId(raw: string): string {
  return (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function isValidPartyId(id: string): boolean {
  return PARTY_ID_PATTERN.test(id);
}

export function generatePartyId(): string {
  let out = 'P';
  for (let i = 0; i < 5; i++) {
    out += ACCOUNT_ID_ALPHABET[Math.floor(Math.random() * ACCOUNT_ID_ALPHABET.length)];
  }
  return out;
}

/** Sanitizes a player display name to fit Firestore blueprint bounds (1..24 chars). */
export function sanitizeDisplayName(raw: string, fallback = 'Player'): string {
  const trimmed = (raw || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return trimmed.length > 0 ? trimmed : fallback;
}

/** Maps account gender directly to the default 3D lobby/gameplay character. */
export function defaultCharacterForGender(gender: PlayerGender): CharacterId {
  return gender === 'female' ? 'salma' : 'youssef';
}

/** Maps account gender safely if user selects a different outfit while preserving identity. */
export function resolveCharacterForGender(
  current: CharacterId,
  gender: PlayerGender
): CharacterId {
  if (gender === 'female') return 'salma';
  return current === 'salma' ? 'youssef' : current;
}
