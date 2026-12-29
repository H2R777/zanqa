export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;
export const ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
export const EMPTY_ROOM_GRACE_MS = 30 * 60 * 1000; // 30 minutes after last player disconnects

export type RoomErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_EXPIRED'
  | 'ROOM_FULL'
  | 'REGION_MISMATCH'
  | 'AUTH_FAILED'
  | 'INVALID_CODE'
  | 'SERVER_ERROR';

export interface StructuredRoomError {
  errorCode: RoomErrorCode;
  error: string;
  roomCode?: string;
  region?: string;
  expectedRegion?: string;
}

/**
 * Normalizes user-entered room codes:
 * - trims whitespace
 * - removes spaces, dashes, underscores, and dots
 * - uppercases consistently
 */
export function normalizeRoomCode(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .trim()
    .replace(/[\s\-_.]+/g, '')
    .toUpperCase()
    .slice(0, 8);
}

/**
 * Checks whether a normalized room code uses a valid length (4-6) and
 * alphanumeric characters without spaces or symbols.
 */
export function validateNormalizedRoomCode(code: string): boolean {
  return /^[A-Z0-9]{4,6}$/.test(code);
}

/**
 * Checks whether a raw code is valid after normalization.
 */
export function isValidRoomCode(input: string): boolean {
  return validateNormalizedRoomCode(normalizeRoomCode(input));
}

/**
 * Returns true if the room passed its absolute TTL or empty grace period.
 */
export function isRoomExpired(
  room: { createdAt: number; lastActiveAt: number; expiresAt: number; activeMemberCount: number },
  now = Date.now()
): boolean {
  if (now >= room.expiresAt) return true;
  if (room.activeMemberCount === 0 && now - room.lastActiveAt >= EMPTY_ROOM_GRACE_MS) {
    return true;
  }
  return false;
}

/**
 * Formats user-facing copy for structured room errors.
 */
export function describeRoomError(
  errorCode: RoomErrorCode,
  options?: { roomCode?: string; region?: string; expectedRegion?: string }
): string {
  const code = options?.roomCode ? ` ${options.roomCode}` : '';
  switch (errorCode) {
    case 'ROOM_NOT_FOUND':
      return `Room${code} was not found. Double-check the code and make sure both players opened the exact same app link.`;
    case 'ROOM_EXPIRED':
      return `Room${code} expired. Create a fresh squad room and share the new link.`;
    case 'ROOM_FULL':
      return `Room${code} is full (4/4 squad members).`;
    case 'REGION_MISMATCH':
      return `Region mismatch (${options?.region || 'unknown'} vs ${options?.expectedRegion || 'server'}). Open the shared invite link so both players join the same server.`;
    case 'AUTH_FAILED':
      return 'Sign in with Google so your squad session can be verified, then try again.';
    case 'INVALID_CODE':
      return 'Room codes must be 4–6 letters or numbers (spaces and dashes are ignored).';
    default:
      return 'Unable to reach the squad room right now. Please try again.';
  }
}
