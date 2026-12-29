export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type FpsCap = 30 | 60 | 0; // 0 = uncapped (display refresh)

export interface GraphicsSettings {
  quality: GraphicsQuality;
  fpsCap: FpsCap;
}

export interface QualityProfile {
  maxPixelRatio: number;
  shadows: boolean;
  shadowMapSize: 512 | 1024 | 2048 | 4096;
  bloom: boolean;
  textureSize: 128 | 256 | 512;
  anisotropy: number;
  normalMaps: boolean;
  propDensity: 'low' | 'medium' | 'high';
  antialias: boolean;
}

export const GRAPHICS_STORAGE_KEY = 'zanqa_graphics_v1';
const STORAGE_KEY = GRAPHICS_STORAGE_KEY;

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = {
  quality: 'high',
  fpsCap: 60,
};

export function getQualityProfile(quality: GraphicsQuality): QualityProfile {
  switch (quality) {
    case 'low':
      return {
        maxPixelRatio: 1.0,
        shadows: false,
        shadowMapSize: 512,
        bloom: false,
        textureSize: 128,
        anisotropy: 1,
        normalMaps: false,
        propDensity: 'low',
        antialias: false,
      };
    case 'medium':
      return {
        maxPixelRatio: 1.5,
        shadows: true,
        shadowMapSize: 1024,
        bloom: false,
        textureSize: 256,
        anisotropy: 4,
        normalMaps: true,
        propDensity: 'medium',
        antialias: true,
      };
    case 'ultra':
      return {
        maxPixelRatio: 2.0,
        shadows: true,
        shadowMapSize: 4096,
        bloom: true,
        textureSize: 512,
        anisotropy: 16,
        normalMaps: true,
        propDensity: 'high',
        antialias: true,
      };
    case 'high':
    default:
      return {
        maxPixelRatio: 2.0,
        shadows: true,
        shadowMapSize: 2048,
        bloom: true,
        textureSize: 256,
        anisotropy: 8,
        normalMaps: true,
        propDensity: 'high',
        antialias: true,
      };
  }
}

export function loadGraphicsSettings(): GraphicsSettings {
  if (typeof window === 'undefined') return DEFAULT_GRAPHICS_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_GRAPHICS_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GraphicsSettings>;
    const quality: GraphicsQuality =
      parsed.quality === 'low' ||
      parsed.quality === 'medium' ||
      parsed.quality === 'high' ||
      parsed.quality === 'ultra'
        ? parsed.quality
        : 'high';
    const fpsCap: FpsCap =
      parsed.fpsCap === 30 || parsed.fpsCap === 60 || parsed.fpsCap === 0
        ? parsed.fpsCap
        : 60;
    return { quality, fpsCap };
  } catch {
    return DEFAULT_GRAPHICS_SETTINGS;
  }
}

export function saveGraphicsSettings(settings: GraphicsSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota issues
  }
}
