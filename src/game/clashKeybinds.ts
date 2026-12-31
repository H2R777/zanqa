/**
 * Rebindable PC keyboard controls for the Shoot Room (RoomShot).
 * Each action maps to a KeyboardEvent.code (e.g. 'KeyG', 'Space').
 * Movement (WASD / arrows) and mouse buttons stay fixed by design.
 */

export type ClashActionId =
  | 'jump'
  | 'run'
  | 'dash'
  | 'crouch'
  | 'prone'
  | 'ads'
  | 'push'
  | 'ice'
  | 'reload'
  | 'weapon1'
  | 'weapon2'
  | 'weapon3'
  | 'pause'
  | 'mouseLock'
  | 'mute';

export type ClashKeybinds = Record<ClashActionId, string>;

export const CLASH_ACTION_IDS: ClashActionId[] = [
  'jump',
  'run',
  'dash',
  'crouch',
  'prone',
  'ads',
  'push',
  'ice',
  'reload',
  'weapon1',
  'weapon2',
  'weapon3',
  'pause',
  'mouseLock',
  'mute',
];

export const CLASH_ACTION_LABELS: Record<ClashActionId, string> = {
  jump: 'Jump',
  run: 'Run (Sprint)',
  dash: 'Dash',
  crouch: 'Crouch',
  prone: 'Prone',
  ads: 'ADS (Aim)',
  push: 'Push',
  ice: 'Ice Wall',
  reload: 'Reload',
  weapon1: 'Weapon 1 · AK-47',
  weapon2: 'Weapon 2 · UMP-45',
  weapon3: 'Weapon 3 · MP40',
  pause: 'Pause Menu',
  mouseLock: 'Mouse Lock',
  mute: 'Mute',
};

export const DEFAULT_CLASH_KEYBINDS: ClashKeybinds = {
  jump: 'Space',
  run: 'ShiftRight',
  dash: 'ShiftLeft',
  crouch: 'KeyC',
  prone: 'KeyX',
  ads: 'KeyQ',
  push: 'KeyF',
  ice: 'KeyG',
  reload: 'KeyR',
  weapon1: 'Digit1',
  weapon2: 'Digit2',
  weapon3: 'Digit3',
  pause: 'KeyP',
  mouseLock: 'KeyL',
  mute: 'KeyM',
};

export const CLASH_KEYBINDS_STORAGE_KEY = 'zanqa_clash_keys_v1';

/** Codes that must stay reserved for movement / system use. */
export const CLASH_RESERVED_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Escape',
]);

/** Human-friendly label for a KeyboardEvent.code. */
export function formatKeyCode(code: string): string {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  switch (code) {
    case 'Space':
      return 'Space';
    case 'ShiftLeft':
      return 'L Shift';
    case 'ShiftRight':
      return 'R Shift';
    case 'ControlLeft':
      return 'L Ctrl';
    case 'ControlRight':
      return 'R Ctrl';
    case 'AltLeft':
      return 'L Alt';
    case 'AltRight':
      return 'R Alt';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'Escape':
      return 'Esc';
    case 'Enter':
      return 'Enter';
    case 'Tab':
      return 'Tab';
    case 'Backspace':
      return '⌫';
    case 'CapsLock':
      return 'Caps';
    default:
      return code;
  }
}

/**
 * True when an event code matches a bound code. A ShiftLeft binding matches
 * either Shift key (default dash ergonomics), while ShiftRight (the default
 * sprint binding) matches only the right Shift so both actions can coexist.
 */
export function codeMatches(bound: string, eventCode: string): boolean {
  if (bound === eventCode) return true;
  if (bound === 'ShiftLeft' && eventCode.startsWith('Shift')) return true;
  return false;
}

/** Which action (if any) an event code triggers under the given bindings. */
export function actionForEventCode(binds: ClashKeybinds, eventCode: string): ClashActionId | null {
  for (const id of CLASH_ACTION_IDS) {
    if (codeMatches(binds[id], eventCode)) return id;
  }
  return null;
}

/**
 * Returns new bindings with `action` set to `code`. If another action was
 * using that code, the two actions swap keys, so a code never drives two
 * actions at once and no binding is ever lost.
 */
export function bindClashAction(binds: ClashKeybinds, action: ClashActionId, code: string): ClashKeybinds {
  const next: ClashKeybinds = { ...binds };
  const prev = next[action];
  for (const id of CLASH_ACTION_IDS) {
    if (id !== action && codeMatches(next[id], code)) {
      next[id] = prev;
    }
  }
  next[action] = code;
  return next;
}

export function sanitizeClashKeybinds(raw: unknown): ClashKeybinds {
  const out: ClashKeybinds = { ...DEFAULT_CLASH_KEYBINDS };
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Partial<Record<string, unknown>>;
  for (const id of CLASH_ACTION_IDS) {
    const v = obj[id];
    if (typeof v !== 'string' || v.length === 0 || v.length > 32 || CLASH_RESERVED_CODES.has(v)) continue;
    // Same swap rule as bindClashAction: a code never drives two actions.
    const prev = out[id];
    for (const other of CLASH_ACTION_IDS) {
      if (other !== id && codeMatches(out[other], v)) out[other] = prev;
    }
    out[id] = v;
  }
  return out;
}

export function loadClashKeybinds(): ClashKeybinds {
  if (typeof window === 'undefined') return { ...DEFAULT_CLASH_KEYBINDS };
  try {
    const raw = localStorage.getItem(CLASH_KEYBINDS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CLASH_KEYBINDS };
    return sanitizeClashKeybinds(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CLASH_KEYBINDS };
  }
}

export function saveClashKeybinds(binds: ClashKeybinds): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CLASH_KEYBINDS_STORAGE_KEY, JSON.stringify(sanitizeClashKeybinds(binds)));
  } catch {
    // ignore storage quota errors
  }
}
