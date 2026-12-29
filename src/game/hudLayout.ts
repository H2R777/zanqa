export type HudButtonId =
  | 'left'
  | 'right'
  | 'jump'
  | 'dash'
  | 'push'
  | 'ping'
  | 'mic'
  | 'audio'
  | 'pause';

export interface HudButtonConfig {
  /** Center X position as percentage of viewport width (4..96) */
  xPct: number;
  /** Center Y position as percentage of viewport height (5..95) */
  yPct: number;
  /** Button scale multiplier (0.6..1.8) */
  scale: number;
  /** Button opacity (0.25..1.0) */
  opacity: number;
}

export interface HudLayoutState {
  locked: boolean;
  showTouchOnDesktop: boolean;
  buttons: Record<HudButtonId, HudButtonConfig>;
}

export const HUD_LAYOUT_STORAGE_KEY = 'zanqa_hud_layout_v1';

export const HUD_BUTTON_LABELS: Record<HudButtonId, string> = {
  left: 'Move Left',
  right: 'Move Right',
  jump: 'Jump',
  dash: 'Dash',
  push: 'Push',
  ping: 'Ping',
  mic: 'Mic',
  audio: 'Audio',
  pause: 'Pause',
};

export const HUD_BUTTON_IDS: HudButtonId[] = [
  'left',
  'right',
  'jump',
  'dash',
  'push',
  'ping',
  'mic',
  'audio',
  'pause',
];

export const TOUCH_BUTTON_IDS: HudButtonId[] = ['left', 'right', 'jump', 'dash', 'push'];

export function createDefaultHudLayout(): HudLayoutState {
  return {
    locked: true,
    showTouchOnDesktop: false,
    buttons: {
      left: { xPct: 11, yPct: 89, scale: 1, opacity: 0.92 },
      right: { xPct: 29, yPct: 89, scale: 1, opacity: 0.92 },
      dash: { xPct: 73, yPct: 90, scale: 0.95, opacity: 0.92 },
      jump: { xPct: 89, yPct: 88, scale: 1.05, opacity: 0.92 },
      push: { xPct: 83, yPct: 72, scale: 1.08, opacity: 0.95 },
      ping: { xPct: 80.5, yPct: 5.5, scale: 1, opacity: 0.95 },
      mic: { xPct: 85.5, yPct: 5.5, scale: 1, opacity: 0.95 },
      audio: { xPct: 90.5, yPct: 5.5, scale: 1, opacity: 0.95 },
      pause: { xPct: 95.5, yPct: 5.5, scale: 1, opacity: 0.95 },
    },
  };
}

export function clampButtonConfig(cfg: Partial<HudButtonConfig>, fallback: HudButtonConfig): HudButtonConfig {
  const clamp = (val: unknown, min: number, max: number, fb: number) =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : fb;
  return {
    xPct: Math.round(clamp(cfg.xPct, 4, 96, fallback.xPct) * 10) / 10,
    yPct: Math.round(clamp(cfg.yPct, 5, 95, fallback.yPct) * 10) / 10,
    scale: Math.round(clamp(cfg.scale, 0.6, 1.8, fallback.scale) * 100) / 100,
    opacity: Math.round(clamp(cfg.opacity, 0.25, 1, fallback.opacity) * 100) / 100,
  };
}

export function sanitizeHudLayout(raw: unknown): HudLayoutState {
  const defaults = createDefaultHudLayout();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<HudLayoutState> & { buttons?: Record<string, Partial<HudButtonConfig>> };
  const buttons = { ...defaults.buttons };
  if (obj.buttons && typeof obj.buttons === 'object') {
    for (const id of HUD_BUTTON_IDS) {
      if (obj.buttons[id]) {
        buttons[id] = clampButtonConfig(obj.buttons[id], defaults.buttons[id]);
      }
    }
  }
  return {
    locked: typeof obj.locked === 'boolean' ? obj.locked : defaults.locked,
    showTouchOnDesktop:
      typeof obj.showTouchOnDesktop === 'boolean'
        ? obj.showTouchOnDesktop
        : defaults.showTouchOnDesktop,
    buttons,
  };
}

export function loadHudLayout(): HudLayoutState {
  if (typeof window === 'undefined') return createDefaultHudLayout();
  try {
    const raw = localStorage.getItem(HUD_LAYOUT_STORAGE_KEY);
    if (!raw) return createDefaultHudLayout();
    return sanitizeHudLayout(JSON.parse(raw));
  } catch {
    return createDefaultHudLayout();
  }
}

export function saveHudLayout(layout: HudLayoutState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(HUD_LAYOUT_STORAGE_KEY, JSON.stringify(sanitizeHudLayout(layout)));
  } catch {
    // ignore storage quota errors
  }
}
