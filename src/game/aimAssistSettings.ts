/**
 * Free-Fire-style aim assist level for the Shoot Room.
 * The assist bends the shot direction toward the chest of the enemy nearest
 * the crosshair (small cone + partial blend), never yanking the aim to the
 * head/sky. Default: Standard (level 2), like Free Fire's default ON state.
 */

export type AimAssistLevel = 0 | 1 | 2 | 3; // Off | Low | Standard | Strong

export const AIM_ASSIST_STORAGE_KEY = 'zanqa_aim_assist_v1';

export const AIM_ASSIST_LABELS: Record<AimAssistLevel, string> = {
  0: 'Off',
  1: 'Low',
  2: 'Standard',
  3: 'Strong',
};

export interface AimAssistParams {
  /** Max angular distance (radians) from crosshair to enemy chest that still gets help. */
  coneRad: number;
  /** Fraction of the angular error corrected per shot (0..1). */
  blend: number;
}

const DEG = Math.PI / 180;

const LEVEL_PARAMS: Record<Exclude<AimAssistLevel, 0>, AimAssistParams> = {
  1: { coneRad: 2.2 * DEG, blend: 0.35 },
  2: { coneRad: 3.8 * DEG, blend: 0.55 },
  3: { coneRad: 5.5 * DEG, blend: 0.75 },
};

/** Null when the level is Off. ADS narrows the cone (you're already precise). */
export function getAimAssistParams(level: AimAssistLevel, ads: boolean): AimAssistParams | null {
  if (level === 0) return null;
  const base = LEVEL_PARAMS[level];
  if (!ads) return { ...base };
  return { coneRad: base.coneRad * 0.55, blend: base.blend * 0.85 };
}

export function sanitizeAimAssistLevel(raw: unknown): AimAssistLevel {
  if (raw === 0 || raw === 1 || raw === 2 || raw === 3) return raw;
  if (raw === '0' || raw === '1' || raw === '2' || raw === '3') return Number(raw) as AimAssistLevel;
  return 2;
}

export function loadAimAssistLevel(): AimAssistLevel {
  if (typeof window === 'undefined') return 2;
  try {
    const raw = localStorage.getItem(AIM_ASSIST_STORAGE_KEY);
    if (!raw) return 2;
    return sanitizeAimAssistLevel(JSON.parse(raw));
  } catch {
    return 2;
  }
}

export function saveAimAssistLevel(level: AimAssistLevel): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AIM_ASSIST_STORAGE_KEY, JSON.stringify(level));
  } catch {
    // ignore storage quota errors
  }
}
