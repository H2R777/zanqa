import { useState } from 'react';
import { Maximize2, Minimize2, Volume2, VolumeX, X } from 'lucide-react';
import {
  RONDA_RANKS,
  RONDA_SUITS,
  RONDA_SUIT_META,
  createRondaDeck,
} from '../game/rondaEngine';
import { type GraphicsSettings } from '../game3d/graphicsSettings';
import { GraphicsControls } from './GraphicsPopover';
import { RondaCard } from './RondaCard';
import { zanqaAudio } from '../game/audio';

export type HubModalKind = null | 'deck' | 'settings';

interface HubSideModalsProps {
  active: HubModalKind;
  graphics: GraphicsSettings;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onUpdateGraphics: (next: GraphicsSettings) => void;
  onClose: () => void;
}

const TITLES: Record<Exclude<HubModalKind, null>, string> = {
  deck: 'Ronda Deck (40 Cards)',
  settings: 'Settings',
};

const ALL_CARDS = createRondaDeck();

export function HubSideModals({
  active,
  graphics,
  isFullscreen,
  onToggleFullscreen,
  onUpdateGraphics,
  onClose,
}: HubSideModalsProps) {
  const [muted, setMuted] = useState(zanqaAudio.muted);

  if (!active) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={TITLES[active]}
      data-testid={`hub-modal-${active}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060913]/82 backdrop-blur-sm p-2 @container"
    >
      <div className="w-[min(94%,620px)] max-h-[92%] flex flex-col rounded-2xl bg-[#10182b] border border-white/15 shadow-2xl overflow-hidden text-[var(--color-sand-cream)]">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#0a1020] border-b border-white/10">
          <h2 className="font-display text-2xl font-black tracking-wide text-[var(--color-sunset-gold)]">
            {TITLES[active]}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {active === 'deck' && (
            <div className="space-y-4">
              {RONDA_SUITS.map((suit) => {
                const suitCards = ALL_CARDS.filter((c) => c.suit === suit);
                return (
                  <div key={suit} className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--color-sand-muted)]">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: RONDA_SUIT_META[suit].color }}
                      />
                      <span>{RONDA_SUIT_META[suit].name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{RONDA_SUIT_META[suit].darija}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{RONDA_RANKS.length} cards</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {suitCards.map((c) => (
                        <RondaCard key={c.id} card={c} size="sm" />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {active === 'settings' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setMuted((m) => {
                      zanqaAudio.muted = !m;
                      return !m;
                    });
                  }}
                  className="p-3 rounded-xl bg-[#0a1020] border border-white/12 flex items-center justify-between text-sm font-semibold"
                >
                  <span>Sound Effects</span>
                  {muted ? (
                    <VolumeX className="w-4 h-4 text-[#fb7185]" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#22c55e]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className="p-3 rounded-xl bg-[#0a1020] border border-white/12 flex items-center justify-between text-sm font-semibold"
                >
                  <span>{isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}</span>
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4 text-[#fde047]" />
                  ) : (
                    <Maximize2 className="w-4 h-4 text-[#38bdf8]" />
                  )}
                </button>
              </div>

              <div className="rounded-xl bg-[#0a1020] border border-white/12 p-3.5">
                <GraphicsControls settings={graphics} onChange={onUpdateGraphics} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
