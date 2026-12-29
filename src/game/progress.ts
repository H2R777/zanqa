export interface LevelProgressEntry {
  cleared: boolean;
  bestScore: number;
  stars: number;
  bestTime?: number;
  parBeaten?: boolean;
}

export interface GameProgress {
  lastLevelId: string;
  levels: Record<string, LevelProgressEntry>;
}

const PROGRESS_STORAGE_KEY = 'zanqa_progress_v1';

export function createEmptyProgress(): GameProgress {
  return {
    lastLevelId: 'sunset-stah',
    levels: {},
  };
}

export function loadProgress(): GameProgress {
  if (typeof window === 'undefined') return createEmptyProgress();
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return createEmptyProgress();
    const parsed = JSON.parse(raw) as Partial<GameProgress>;
    return {
      lastLevelId: typeof parsed.lastLevelId === 'string' ? parsed.lastLevelId : 'sunset-stah',
      levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
    };
  } catch {
    return createEmptyProgress();
  }
}

export function saveProgress(progress: GameProgress): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // ignore storage quota errors
  }
}

export function recordLevelResult(
  progress: GameProgress,
  levelId: string,
  score: number,
  stars: number,
  cleared: boolean,
  clearTime?: number,
  parTime?: number
): GameProgress {
  const prev = progress.levels[levelId] || { cleared: false, bestScore: 0, stars: 0 };
  const nextBestTime =
    cleared && typeof clearTime === 'number' && clearTime > 0
      ? prev.bestTime
        ? Math.min(prev.bestTime, clearTime)
        : clearTime
      : prev.bestTime;
  const parBeaten =
    prev.parBeaten ||
    Boolean(
      cleared &&
        typeof clearTime === 'number' &&
        typeof parTime === 'number' &&
        clearTime > 0 &&
        clearTime <= parTime
    );

  const next: GameProgress = {
    lastLevelId: levelId,
    levels: {
      ...progress.levels,
      [levelId]: {
        cleared: prev.cleared || cleared,
        bestScore: Math.max(prev.bestScore, Math.round(score)),
        stars: Math.max(prev.stars, stars),
        ...(nextBestTime !== undefined ? { bestTime: nextBestTime } : {}),
        ...(parBeaten ? { parBeaten: true } : {}),
      },
    },
  };
  saveProgress(next);
  return next;
}
