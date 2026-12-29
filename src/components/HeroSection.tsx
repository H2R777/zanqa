import { useState } from 'react';
import { Map, Maximize2, Play } from 'lucide-react';
import {
  COVER_ART_URL,
  CharacterId,
  getCharacterById,
} from '../shared/types';

interface HeroSectionProps {
  selectedCharacter: CharacterId;
  activeRoomCode: string | null;
  onPlay: () => void;
  onOpenLevels: () => void;
  onInspectPoster: () => void;
}

const FEATURE_HIGHLIGHTS = [
  'Online Co-Op Multiplayer',
  'Play With Friends Anywhere',
  'Real-Time Voice & Mic Chat',
  '1–4 Players Squad',
];

export function HeroSection({
  selectedCharacter,
  activeRoomCode,
  onPlay,
  onOpenLevels,
  onInspectPoster,
}: HeroSectionProps) {
  const [posterError, setPosterError] = useState(false);
  const runner = getCharacterById(selectedCharacter);

  return (
    <section
      id="cover"
      className="relative overflow-hidden py-14 md:py-20 lg:py-24"
      style={{
        background:
          'radial-gradient(circle at 72% 28%, rgba(245, 158, 11, 0.16), transparent 44%), radial-gradient(circle at 18% 80%, rgba(56, 189, 248, 0.12), transparent 42%), #130f21',
      }}
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="grid lg:grid-cols-[1.02fr_0.98fr] gap-10 lg:gap-14 items-center">
          {/* Editorial Copy & Primary CTA */}
          <div>
            <p className="text-sm font-medium text-[var(--color-sunset-amber)]">
              {activeRoomCode
                ? `Squad Room ${activeRoomCode} Ready`
                : 'Moroccan Rooftop Co-Op Action'}
            </p>

            <h1 className="mt-3 font-display text-5xl sm:text-6xl lg:text-7xl font-extrabold leading-[0.94] tracking-tight text-[var(--color-sand-cream)] [text-wrap:balance]">
              ZANQA: Echoes of the Neighborhood
            </h1>

            <p className="mt-5 max-w-xl text-base sm:text-lg leading-relaxed text-[var(--color-sand-muted)]">
              Four friends across Casablanca, Marrakech, Tangier, and Rabat link up on open mic to run sunlit Medina rooftops, dodge patrol drones, and recover every Golden Echo before dusk falls.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={onPlay}
                data-start="true"
                className="px-7 py-3.5 rounded-lg bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] text-[#160e05] font-display text-xl font-extrabold tracking-wide inline-flex items-center gap-2.5 transition-colors whitespace-nowrap"
              >
                <Play className="w-5 h-5 fill-current" aria-hidden="true" />
                Launch Co-Op Run
              </button>

              <button
                type="button"
                data-testid="open-level-select"
                onClick={onOpenLevels}
                className="px-5 py-3.5 rounded-lg border border-[var(--color-neon-cyan)]/45 hover:bg-[var(--color-neon-cyan)]/10 text-[var(--color-neon-cyan)] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Map className="w-4 h-4" aria-hidden="true" />
                6 Levels
              </button>

              <button
                type="button"
                onClick={onInspectPoster}
                className="px-5 py-3.5 rounded-lg border border-[var(--color-dusk-line-strong)] hover:bg-white/6 text-[var(--color-sand-cream)] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Maximize2 className="w-4 h-4" aria-hidden="true" />
                Inspect Poster
              </button>
            </div>

            <p className="mt-5 text-sm text-[var(--color-sand-dim)]">
              Selected runner:{' '}
              <span className="font-semibold text-[var(--color-sand-cream)]">
                {runner.name}
              </span>{' '}
              ({runner.city})
              <span aria-hidden="true"> · </span>
              Cross-play servers & mic check below
            </p>
          </div>

          {/* Focal Anchor: Full Attached Cover Art Poster */}
          <div className="relative mx-auto w-full max-w-[540px]">
            <button
              type="button"
              onClick={onInspectPoster}
              aria-label="Open full-resolution cover art inspector"
              className="group block w-full rounded-2xl overflow-hidden poster-frame bg-[#18112b] text-left transition-transform duration-200 hover:scale-[1.01]"
            >
              {posterError ? (
                <div className="aspect-square flex flex-col items-center justify-center p-10 text-center bg-gradient-to-br from-[#3b2059] via-[#7c3048] to-[#c26a32]">
                  <span className="font-display text-5xl font-extrabold text-[var(--color-sand-cream)]">
                    ZANQA
                  </span>
                  <span className="mt-2 text-sm text-[var(--color-sand-cream)]/85">
                    Echoes of the Neighborhood
                  </span>
                </div>
              ) : (
                <img
                  src={COVER_ART_URL}
                  alt="ZANQA: Echoes of the Neighborhood promotional cover art showing four Moroccan friends gaming together with headsets in front of golden-hour Medina rooftops"
                  referrerPolicy="no-referrer"
                  onError={() => setPosterError(true)}
                  className="w-full aspect-square object-cover block"
                />
              )}
            </button>
          </div>
        </div>

        {/* Clean 4-column feature strip matching the four poster stamps */}
        <div className="mt-14 pt-6 border-t border-[var(--color-dusk-line)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {FEATURE_HIGHLIGHTS.map((label, idx) => (
            <div key={label} className="flex items-baseline gap-3">
              <span className="font-mono-tabular text-xs text-[var(--color-sunset-amber)] shrink-0">
                0{idx + 1}
              </span>
              <span className="text-sm font-semibold text-[var(--color-sand-cream)]">
                {label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
