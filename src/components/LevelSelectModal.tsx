import { Clock, Flag, Play, Star, X } from 'lucide-react';
import { LEVELS, LevelDefinition } from '../game/levels';
import { GameProgress } from '../game/progress';
import { formatTimer } from '../game/physics';

interface LevelSelectModalProps {
  open: boolean;
  currentLevelId: string;
  progress: GameProgress;
  onSelect: (level: LevelDefinition) => void;
  onClose: () => void;
}

const DIFFICULTY_COLOR: Record<LevelDefinition['difficulty'], string> = {
  Easy: 'text-emerald-300',
  Medium: 'text-[var(--color-neon-cyan)]',
  Hard: 'text-[var(--color-sunset-amber)]',
  Expert: 'text-[#fb7185]',
  Master: 'text-[#c084fc]',
};

export function LevelSelectModal({
  open,
  currentLevelId,
  progress,
  onSelect,
  onClose,
}: LevelSelectModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Select parkour level"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/82 p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl max-h-[88dvh] overflow-y-auto rounded-2xl bg-[var(--color-dusk-surface)] border border-[var(--color-dusk-line-strong)] p-4 sm:p-5 shadow-2xl my-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-extrabold text-[var(--color-sand-cream)]">
              Courses ({LEVELS.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close level selector"
            className="p-2 rounded-lg border border-[var(--color-dusk-line)] hover:bg-white/5 text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {LEVELS.map((level) => {
            const entry = progress.levels[level.id];
            const isCurrent = level.id === currentLevelId;
            return (
              <button
                key={level.id}
                type="button"
                data-testid={`level-card-${level.id}`}
                onClick={() => onSelect(level)}
                className={`text-left rounded-xl p-3.5 border transition-colors flex flex-col justify-between gap-3 ${
                  isCurrent
                    ? 'bg-[#261d40] border-[var(--color-sunset-gold)]'
                    : 'bg-[#120d21] border-[var(--color-dusk-line)] hover:border-[var(--color-dusk-line-strong)] hover:bg-[#1a1330]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular">
                    <span className="text-[var(--color-sand-dim)]">
                      {String(level.index + 1).padStart(2, '0')} · {level.city}
                    </span>
                    <span className={DIFFICULTY_COLOR[level.difficulty]}>
                      {level.difficulty}
                    </span>
                  </div>
                  <h3 className="mt-1 font-display text-xl font-bold text-[var(--color-sand-cream)] leading-tight">
                    {level.name}
                  </h3>
                </div>

                <div className="space-y-2 pt-2 border-t border-[var(--color-dusk-line)]">
                  <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[var(--color-sand-dim)]">
                    <span>{level.echoes.length} echoes</span>
                    <span className="inline-flex items-center gap-0.5">
                      <Flag className="w-2.5 h-2.5" aria-hidden="true" />
                      {level.checkpoints.length}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[var(--color-neon-cyan)]">
                      <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                      {formatTimer(level.parTime)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-0.5" aria-label={`${entry?.stars || 0} of 3 stars`}>
                      {[1, 2, 3].map((n) => (
                        <Star
                          key={n}
                          className={`w-3 h-3 ${
                            (entry?.stars || 0) >= n
                              ? 'text-[var(--color-sunset-amber)] fill-[var(--color-sunset-amber)]'
                              : 'text-white/15'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-[11px] font-semibold text-[var(--color-sunset-amber)] inline-flex items-center gap-1">
                      <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                      {entry?.bestTime
                        ? `${formatTimer(entry.bestTime)}`
                        : entry?.cleared
                          ? `${entry.bestScore}`
                          : 'Play'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
