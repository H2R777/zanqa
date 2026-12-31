export type ClashHudControlId =
  | 'joystick'
  | 'run'
  | 'fire'
  | 'dash'
  | 'jump'
  | 'crouch'
  | 'prone'
  | 'ads'
  | 'push'
  | 'ice'
  | 'weapons';

export type ClashHudPresetId = 'classic' | 'claw3' | 'leftHand';

export interface ClashHudControlConfig {
  /** Center X position as percentage of the game container width (4..96) */
  xPct: number;
  /** Center Y position as percentage of the game container height (8..94) */
  yPct: number;
  /** Scale multiplier (0.6..1.65) */
  scale: number;
  /** Opacity (0.25..1.0) */
  opacity: number;
}

export interface ClashHudLayoutState {
  /** Active preset label when last selected */
  preset: ClashHudPresetId | 'custom';
  /** Base camera/aim look sensitivity multiplier (0.4..2.0) */
  lookSens: number;
  /** Scoped ADS sensitivity multiplier (0.3..1.8) */
  adsSens: number;
  /** Per-control position, size, and opacity */
  controls: Record<ClashHudControlId, ClashHudControlConfig>;
  /** Movement stick mode: fixed HUD position or floating (appears at touch point). */
  joyMode: 'fixed' | 'floating';
}

export const CLASH_HUD_STORAGE_KEY = 'zanqa_clash_hud_v1';

export const CLASH_HUD_CONTROL_IDS: ClashHudControlId[] = [
  'joystick',
  'run',
  'fire',
  'dash',
  'jump',
  'crouch',
  'prone',
  'ads',
  'push',
  'ice',
  'weapons',
];

export const CLASH_HUD_LABELS: Record<ClashHudControlId, string> = {
  joystick: 'Move',
  run: 'Run',
  fire: 'Fire',
  dash: 'Dash',
  jump: 'Jump',
  crouch: 'Crouch',
  prone: 'Prone',
  ads: 'ADS',
  push: 'Push',
  ice: 'Ice',
  weapons: 'Guns',
};

export const CLASH_HUD_PRESETS: Array<{ id: ClashHudPresetId; label: string }> = [
  { id: 'classic', label: 'Classic' },
  { id: 'claw3', label: '3-Finger' },
  { id: 'leftHand', label: 'Left-Hand' },
];

export function createClashHudPreset(preset: ClashHudPresetId): ClashHudLayoutState {
  if (preset === 'claw3') {
    return {
      preset: 'claw3',
      lookSens: 1,
      adsSens: 0.9,
      joyMode: 'floating',
      controls: {
        joystick: { xPct: 11, yPct: 79, scale: 1, opacity: 0.92 },
        run: { xPct: 21, yPct: 63, scale: 1, opacity: 0.94 },
        fire: { xPct: 10.5, yPct: 33, scale: 1.05, opacity: 0.94 },
        dash: { xPct: 26, yPct: 74, scale: 0.96, opacity: 0.92 },
        jump: { xPct: 92, yPct: 60, scale: 1.08, opacity: 0.95 },
        crouch: { xPct: 92, yPct: 82, scale: 1.05, opacity: 0.95 },
        prone: { xPct: 84, yPct: 90, scale: 1.02, opacity: 0.95 },
        ads: { xPct: 80, yPct: 60, scale: 1.04, opacity: 0.95 },
        push: { xPct: 78, yPct: 82, scale: 1, opacity: 0.94 },
        ice: { xPct: 86, yPct: 70, scale: 1, opacity: 0.96 },
        weapons: { xPct: 48, yPct: 90, scale: 0.96, opacity: 0.96 },
      },
    };
  }

  if (preset === 'leftHand') {
    return {
      preset: 'leftHand',
      lookSens: 1,
      adsSens: 0.9,
      joyMode: 'floating',
      controls: {
        joystick: { xPct: 90, yPct: 80, scale: 1, opacity: 0.92 },
        run: { xPct: 79, yPct: 63, scale: 1, opacity: 0.94 },
        fire: { xPct: 14.5, yPct: 82, scale: 1, opacity: 0.96 },
        dash: { xPct: 13.5, yPct: 55, scale: 1, opacity: 0.94 },
        jump: { xPct: 5.5, yPct: 63, scale: 1, opacity: 0.94 },
        crouch: { xPct: 5.5, yPct: 84, scale: 1, opacity: 0.94 },
        prone: { xPct: 14, yPct: 90, scale: 1, opacity: 0.94 },
        ads: { xPct: 23.5, yPct: 62, scale: 1, opacity: 0.94 },
        push: { xPct: 26, yPct: 84, scale: 1, opacity: 0.94 },
        ice: { xPct: 16, yPct: 70, scale: 1, opacity: 0.96 },
        weapons: { xPct: 54, yPct: 90, scale: 0.96, opacity: 0.96 },
      },
    };
  }

  // Classic Free Fire circular radial right-thumb arc
  return {
    preset: 'classic',
    lookSens: 1,
    adsSens: 0.9,
    joyMode: 'floating',
    controls: {
      joystick: { xPct: 10, yPct: 81, scale: 1, opacity: 0.92 },
      run: { xPct: 19, yPct: 66, scale: 1, opacity: 0.94 },
      fire: { xPct: 85.5, yPct: 82, scale: 1, opacity: 0.96 },
      dash: { xPct: 86.5, yPct: 55, scale: 1, opacity: 0.94 },
      jump: { xPct: 94.5, yPct: 63, scale: 1, opacity: 0.94 },
      crouch: { xPct: 94.5, yPct: 84, scale: 1, opacity: 0.94 },
      prone: { xPct: 84, yPct: 89, scale: 1, opacity: 0.94 },
      ads: { xPct: 76.5, yPct: 62, scale: 1, opacity: 0.94 },
      push: { xPct: 74, yPct: 84, scale: 1, opacity: 0.94 },
        ice: { xPct: 90, yPct: 72, scale: 1, opacity: 0.96 },
      weapons: { xPct: 47, yPct: 90, scale: 0.96, opacity: 0.96 },
    },
  };
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(min, Math.min(max, val))
    : fallback;
}

export function clampClashControlConfig(
  cfg: Partial<ClashHudControlConfig>,
  fallback: ClashHudControlConfig
): ClashHudControlConfig {
  return {
    xPct: Math.round(clampNum(cfg.xPct, 4, 96, fallback.xPct) * 10) / 10,
    yPct: Math.round(clampNum(cfg.yPct, 8, 94, fallback.yPct) * 10) / 10,
    scale: Math.round(clampNum(cfg.scale, 0.6, 1.65, fallback.scale) * 100) / 100,
    opacity: Math.round(clampNum(cfg.opacity, 0.25, 1, fallback.opacity) * 100) / 100,
  };
}

export function applyHudDragDelta(
  origin: ClashHudControlConfig,
  mappedDx: number,
  mappedDy: number,
  containerW: number,
  containerH: number
): ClashHudControlConfig {
  const safeW = Math.max(1, containerW);
  const safeH = Math.max(1, containerH);
  return clampClashControlConfig(
    {
      ...origin,
      xPct: origin.xPct + (mappedDx / safeW) * 100,
      yPct: origin.yPct + (mappedDy / safeH) * 100,
    },
    origin
  );
}

export function sanitizeClashHudLayout(raw: unknown): ClashHudLayoutState {
  const defaults = createClashHudPreset('classic');
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<ClashHudLayoutState> & {
    controls?: Record<string, Partial<ClashHudControlConfig>>;
  };
  const controls = { ...defaults.controls };
  if (obj.controls && typeof obj.controls === 'object') {
    for (const id of CLASH_HUD_CONTROL_IDS) {
      if (obj.controls[id]) {
        controls[id] = clampClashControlConfig(obj.controls[id], defaults.controls[id]);
      }
    }
  }
  const preset =
    obj.preset === 'classic' ||
    obj.preset === 'claw3' ||
    obj.preset === 'leftHand' ||
    obj.preset === 'custom'
      ? obj.preset
      : defaults.preset;
  return {
    preset,
    lookSens: Math.round(clampNum(obj.lookSens, 0.4, 2.0, defaults.lookSens) * 100) / 100,
    adsSens: Math.round(clampNum(obj.adsSens, 0.3, 1.8, defaults.adsSens) * 100) / 100,
    joyMode: obj.joyMode === 'fixed' ? 'fixed' : 'floating',
    controls,
  };
}

export function loadClashHudLayout(): ClashHudLayoutState {
  if (typeof window === 'undefined') return createClashHudPreset('classic');
  try {
    const raw = localStorage.getItem(CLASH_HUD_STORAGE_KEY);
    if (!raw) return createClashHudPreset('classic');
    return sanitizeClashHudLayout(JSON.parse(raw));
  } catch {
    return createClashHudPreset('classic');
  }
}

export function saveClashHudLayout(layout: ClashHudLayoutState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CLASH_HUD_STORAGE_KEY, JSON.stringify(sanitizeClashHudLayout(layout)));
  } catch {
    // ignore storage quota errors
  }
}
