import { useEffect } from 'react';
import { Check, Crosshair, Map, Spade, X } from 'lucide-react';

export type HubGameMode = 'ronda' | 'shoot' | 'parkour';

export interface HubModeOption {
  id: HubGameMode;
  title: string;
  badge: string;
  subtitle: string;
  meta: string;
  accentBorder: string;
  accentBg: string;
  accentText: string;
  icon: typeof Spade;
}

export const HUB_MODE_OPTIONS: HubModeOption[] = [
  {
    id: 'ronda',
    title: 'RONDA',
    badge: 'Cards',
    subtitle: 'Authentic 40-card Moroccan classic with Ronda, Tringa, Missa & Este.',
    meta: '1v1 / 2v2 / 4v4 · Friend Rooms',
    accentBorder: 'border-[#fbbf24]',
    accentBg: 'from-[#451a03]/90 via-[#78350f]/80 to-[#b45309]/70',
    accentText: 'text-[#fde68a]',
    icon: Spade,
  },
  {
    id: 'shoot',
    title: 'Roomshot',
    badge: '3D Arena',
    subtitle: 'Fast rooftop tactical shooter with custom controls, ADS & respawn/spectate.',
    meta: '1v1 / 2v2 / 4v4 / FFA · Rooms',
    accentBorder: 'border-[#fb923c]',
    accentBg: 'from-[#450a0a]/90 via-[#7c2d12]/80 to-[#c2410c]/70',
    accentText: 'text-[#fed7aa]',
    icon: Crosshair,
  },
  {
    id: 'parkour',
    title: 'Parkour',
    badge: '8 Courses',
    subtitle: 'Race across Medina stah rooftops solo or with your squad over live voice.',
    meta: '1v1 / 2v2 / 4v4 · Friend Rooms',
    accentBorder: 'border-[#38bdf8]',
    accentBg: 'from-[#082f49]/90 via-[#0c4a6e]/80 to-[#0369a1]/70',
    accentText: 'text-[#bae6fd]',
    icon: Map,
  },
];

interface GameModeSelectorModalProps {
  open: boolean;
  selectedMode: HubGameMode;
  onSelectMode: (mode: HubGameMode) => void;
  onClose: () => void;
}

export function GameModeSelectorModal({
  open,
  selectedMode,
  onSelectMode,
  onClose,
}: GameModeSelectorModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Select game mode"
      data-testid="game-mode-selector-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[#0e1526]/96 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.75)] p-4 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-black tracking-wide text-white leading-none">
              SELECT GAME MODE
            </h2>
            <p className="mt-1 text-xs text-[var(--color-sand-muted)]">
              Choose a mode for your ZANQA lobby session.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mode selector"
            className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/16 border border-white/12 flex items-center justify-center text-white/85 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {HUB_MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = selectedMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`mode-tile-${opt.id}`}
                aria-pressed={active}
                onClick={() => {
                  onSelectMode(opt.id);
                  onClose();
                }}
                className={`group relative text-left rounded-2xl p-4 border-2 transition-all duration-150 flex flex-col justify-between gap-3 bg-gradient-to-b ${opt.accentBg} ${
                  active
                    ? `${opt.accentBorder} shadow-[0_0_24px_rgba(251,191,36,0.35)] scale-[1.01]`
                    : 'border-white/15 hover:border-white/45 hover:-translate-y-0.5'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-black/30 border border-white/15 flex items-center justify-center">
                    <Icon className={`w-5 h-5 ${opt.accentText}`} />
                  </div>
                  {active ? (
                    <span className="w-6 h-6 rounded-full bg-[#fbbf24] text-[#160e05] flex items-center justify-center shadow-md">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-white/75">
                      {opt.badge}
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <h3 className="font-display text-2xl font-black tracking-wide text-white leading-none">
                    {opt.title}
                  </h3>
                  <p className="text-[11px] leading-snug text-white/85">
                    {opt.subtitle}
                  </p>
                </div>

                <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2 text-[10px] font-bold">
                  <span className={`${opt.accentText} min-w-0 truncate`}>{opt.meta}</span>
                  <span className="text-white/90 uppercase tracking-wider whitespace-nowrap shrink-0">
                    {active ? 'Selected' : 'Pick →'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
