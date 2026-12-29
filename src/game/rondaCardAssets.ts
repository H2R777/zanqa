import {
  RONDA_RANKS,
  RONDA_SUITS,
  type RondaCardData,
  type RondaRank,
  type RondaSuit,
} from './rondaEngine';

/**
 * Combined Moroccan/Spanish deck sprite sheet used solely as a fallback
 * when an individual custom card PNG is missing (e.g. bastos_12) or fails to load.
 */
export const RONDA_SPRITE_SHEET_URL = '/assets/aistudio/IMG_1322_b7789a16.jpeg';

export type RondaCardAssetKey = `${RondaSuit}-${RondaRank}`;

/**
 * Dynamic asset manifest mapping each suit-rank key to its uploaded
 * high-resolution individual card PNG served from /public/assets/aistudio/.
 */
export const CARD_ASSET_MANIFEST: Partial<Record<RondaCardAssetKey, string>> = {
  // Bastos (Clubs / Zrawat) — 9/10 uploaded (bastos-12 falls back to calibrated sprite sheet)
  'bastos-1': '/assets/aistudio/bastos_01_78582de9.png',
  'bastos-2': '/assets/aistudio/bastos_02_8c42ff6d.png',
  'bastos-3': '/assets/aistudio/bastos_03_bb9d5b95.png',
  'bastos-4': '/assets/aistudio/bastos_04_ce1d414d.png',
  'bastos-5': '/assets/aistudio/bastos_05_1390d231.png',
  'bastos-6': '/assets/aistudio/bastos_06_a76be882.png',
  'bastos-7': '/assets/aistudio/bastos_07_8b6979a7.png',
  'bastos-10': '/assets/aistudio/bastos_10_sota_1a5943ce.png',
  'bastos-11': '/assets/aistudio/bastos_11_caballo_d02f9fa8.png',

  // Espadas (Swords / Syouf) — 10/10 uploaded
  'espadas-1': '/assets/aistudio/espadas_01_a30bce26.png',
  'espadas-2': '/assets/aistudio/espadas_02_e0d96e7b.png',
  'espadas-3': '/assets/aistudio/espadas_03_af2a47fc.png',
  'espadas-4': '/assets/aistudio/espadas_04_eef3b24f.png',
  'espadas-5': '/assets/aistudio/espadas_05_d32070fa.png',
  'espadas-6': '/assets/aistudio/espadas_06_e06a8a63.png',
  'espadas-7': '/assets/aistudio/espadas_07_6ff0bf4d.png',
  'espadas-10': '/assets/aistudio/espadas_10_sota_747b5d7f.png',
  'espadas-11': '/assets/aistudio/espadas_11_caballo_3f0472dc.png',
  'espadas-12': '/assets/aistudio/espadas_12_rey_6c1eb026.png',

  // Oros (Coins / Dhhab) — 10/10 uploaded
  'oros-1': '/assets/aistudio/oros_01_f96263e3.png',
  'oros-2': '/assets/aistudio/oros_02_49151a72.png',
  'oros-3': '/assets/aistudio/oros_03_6ca0738f.png',
  'oros-4': '/assets/aistudio/oros_04_2193a04a.png',
  'oros-5': '/assets/aistudio/oros_05_d5f2957e.png',
  'oros-6': '/assets/aistudio/oros_06_fe2fd738.png',
  'oros-7': '/assets/aistudio/oros_07_65cae799.png',
  'oros-10': '/assets/aistudio/oros_10_sota_b73d11a5.png',
  'oros-11': '/assets/aistudio/oros_11_caballo_f99e6aaf.png',
  'oros-12': '/assets/aistudio/oros_12_rey_7e85019b.png',

  // Copas (Cups / Koubb) — 10/10 uploaded
  'copas-1': '/assets/aistudio/copas_01_e0f037c8.png',
  'copas-2': '/assets/aistudio/copas_02_3d832c84.png',
  'copas-3': '/assets/aistudio/copas_03_d48e9af1.png',
  'copas-4': '/assets/aistudio/copas_04_d18b2f5f.png',
  'copas-5': '/assets/aistudio/copas_05_c92e085d.png',
  'copas-6': '/assets/aistudio/copas_06_0f704a8a.png',
  'copas-7': '/assets/aistudio/copas_07_673ff95a.png',
  'copas-10': '/assets/aistudio/copas_10_sota_4f080354.png',
  'copas-11': '/assets/aistudio/copas_11_caballo_ecdbc3e6.png',
  'copas-12': '/assets/aistudio/copas_12_rey_025c7676.png',
};

export interface CardPreloadProgress {
  loaded: number;
  failed: number;
  total: number;
  done: boolean;
}

export function getRondaCardAssetKey(suit: RondaSuit, rank: RondaRank): RondaCardAssetKey {
  return `${suit}-${rank}`;
}

export function getRondaCardAssetUrl(suit: RondaSuit, rank: RondaRank): string | null {
  return CARD_ASSET_MANIFEST[getRondaCardAssetKey(suit, rank)] ?? null;
}

export function getCardAssetSource(card: Pick<RondaCardData, 'suit' | 'rank'>): {
  mode: 'individual' | 'sprite';
  url: string;
} {
  const customUrl = getRondaCardAssetUrl(card.suit, card.rank);
  if (customUrl) {
    return { mode: 'individual', url: customUrl };
  }
  return { mode: 'sprite', url: RONDA_SPRITE_SHEET_URL };
}

export function getMissingCardKeys(): RondaCardAssetKey[] {
  const missing: RondaCardAssetKey[] = [];
  for (const suit of RONDA_SUITS) {
    for (const rank of RONDA_RANKS) {
      const key = getRondaCardAssetKey(suit, rank);
      if (!CARD_ASSET_MANIFEST[key]) missing.push(key);
    }
  }
  return missing;
}

export function getAllPreloadAssetUrls(): string[] {
  const urls = new Set<string>();
  for (const suit of RONDA_SUITS) {
    for (const rank of RONDA_RANKS) {
      const url = getRondaCardAssetUrl(suit, rank);
      if (url) urls.add(url);
    }
  }
  urls.add(RONDA_SPRITE_SHEET_URL);
  return Array.from(urls);
}

// In-memory preloader cache so images remain decoded across screens
const imageCache = new Map<string, HTMLImageElement>();
const statusCache = new Map<string, 'loaded' | 'failed'>();
let preloadPromise: Promise<CardPreloadProgress> | null = null;
let lastProgress: CardPreloadProgress = {
  loaded: 0,
  failed: 0,
  total: getAllPreloadAssetUrls().length,
  done: false,
};

const listeners = new Set<(progress: CardPreloadProgress) => void>();

function notifyListeners(progress: CardPreloadProgress) {
  lastProgress = progress;
  for (const cb of listeners) {
    cb(progress);
  }
}

export function getCardAssetStatus(url: string): 'pending' | 'loaded' | 'failed' {
  return statusCache.get(url) ?? 'pending';
}

export function getCardPreloadSnapshot(): CardPreloadProgress {
  return lastProgress;
}

export function subscribeCardPreload(cb: (progress: CardPreloadProgress) => void): () => void {
  listeners.add(cb);
  cb(lastProgress);
  return () => {
    listeners.delete(cb);
  };
}

/**
 * Preloads all 39 individual card PNGs plus the fallback sprite sheet into memory.
 * Resolves safely even if individual images fail or time out, so the game never hangs.
 */
export function preloadRondaCardAssets(
  onProgress?: (progress: CardPreloadProgress) => void,
  timeoutMs = 15000
): Promise<CardPreloadProgress> {
  if (onProgress) {
    onProgress(lastProgress);
  }

  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    const urls = getAllPreloadAssetUrls();
    const resolved: CardPreloadProgress = {
      loaded: urls.length,
      failed: 0,
      total: urls.length,
      done: true,
    };
    notifyListeners(resolved);
    onProgress?.(resolved);
    return Promise.resolve(resolved);
  }

  if (preloadPromise) {
    if (onProgress) {
      return preloadPromise.then((res) => {
        onProgress(res);
        return res;
      });
    }
    return preloadPromise;
  }

  const urls = getAllPreloadAssetUrls();
  const total = urls.length;
  let loaded = 0;
  let failed = 0;

  notifyListeners({ loaded: 0, failed: 0, total, done: false });

  const loadSingle = (url: string): Promise<void> =>
    new Promise((resolve) => {
      if (statusCache.get(url) === 'loaded') {
        loaded += 1;
        notifyListeners({ loaded, failed, total, done: loaded + failed >= total });
        onProgress?.(lastProgress);
        resolve();
        return;
      }

      const img = new Image();
      img.decoding = 'sync';
      img.referrerPolicy = 'no-referrer';
      imageCache.set(url, img);

      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        img.onload = null;
        img.onerror = null;
        if (ok) {
          loaded += 1;
          statusCache.set(url, 'loaded');
        } else {
          failed += 1;
          statusCache.set(url, 'failed');
        }
        notifyListeners({ loaded, failed, total, done: loaded + failed >= total });
        onProgress?.(lastProgress);
        resolve();
      };

      const timer = window.setTimeout(() => finish(false), timeoutMs);
      img.onload = () => {
        if (typeof img.decode === 'function') {
          img
            .decode()
            .then(() => finish(true))
            .catch(() => finish(true));
        } else {
          finish(true);
        }
      };
      img.onerror = () => finish(false);
      img.src = url;
    });

  preloadPromise = Promise.all(urls.map(loadSingle)).then(() => {
    const finalState: CardPreloadProgress = {
      loaded,
      failed,
      total,
      done: true,
    };
    notifyListeners(finalState);
    onProgress?.(finalState);
    return finalState;
  });

  return preloadPromise;
}
