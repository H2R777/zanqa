import { useEffect, useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { COVER_ART_URL, POSTER_HOTSPOTS, PosterHotspot } from '../shared/types';

interface PosterInspectorModalProps {
  open: boolean;
  onClose: () => void;
}

export function PosterInspectorModal({ open, onClose }: PosterInspectorModalProps) {
  const [showHotspots, setShowHotspots] = useState(true);
  const [selected, setSelected] = useState<PosterHotspot>(POSTER_HOTSPOTS[0]);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cover art inspector"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[88dvh] overflow-y-auto bg-[var(--color-dusk-surface)] border border-[var(--color-dusk-line-strong)] rounded-xl shadow-2xl grid lg:grid-cols-[1fr_280px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative bg-[#0e0a1a] flex items-center justify-center min-h-[340px]">
          {imageError ? (
            <div className="p-10 text-center text-[var(--color-sand-muted)]">
              <p className="font-display text-2xl font-bold text-[var(--color-sand-cream)]">
                ZANQA: Echoes of the Neighborhood
              </p>
              <p className="mt-2 text-sm">Cover art asset could not be loaded.</p>
            </div>
          ) : (
            <div className="relative w-full max-w-[700px] aspect-square mx-auto">
              <img
                src={COVER_ART_URL}
                alt="ZANQA: Echoes of the Neighborhood promotional cover art poster"
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="w-full h-full object-contain block select-none"
              />

              {showHotspots &&
                POSTER_HOTSPOTS.map((spot, idx) => {
                  const isActive = selected.id === spot.id;
                  return (
                    <button
                      key={spot.id}
                      type="button"
                      onClick={() => setSelected(spot)}
                      aria-label={`Inspect ${spot.label}`}
                      style={{
                        left: `${spot.x}%`,
                        top: `${spot.y}%`,
                        borderColor: spot.color,
                        backgroundColor: isActive ? spot.color : 'rgba(19, 15, 33, 0.9)',
                        color: isActive ? '#120b1f' : '#faf4eb',
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border-2 font-mono-tabular text-xs font-bold flex items-center justify-center shadow-lg transition-transform hover:scale-110"
                    >
                      {idx + 1}
                    </button>
                  );
                })}
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between p-6 border-t lg:border-t-0 lg:border-l border-[var(--color-dusk-line)]">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[var(--color-sand-dim)]">
                  Cover Art Breakdown
                </p>
                <h2 className="mt-1 font-display text-3xl font-bold leading-tight text-[var(--color-sand-cream)]">
                  Promotional Poster
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close poster inspector"
                className="p-2 rounded-lg text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)] hover:bg-white/5 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowHotspots((v) => !v)}
              className="mt-5 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[var(--color-dusk-line-strong)] text-sm font-medium text-[var(--color-sand-cream)] hover:bg-white/5 transition-colors whitespace-nowrap"
            >
              {showHotspots ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              {showHotspots ? 'Hide Callout Pins' : 'Show Callout Pins'}
            </button>

            <div className="mt-6 pt-5 border-t border-[var(--color-dusk-line)]">
              <p className="text-xs font-mono-tabular text-[var(--color-sunset-amber)]">
                0{POSTER_HOTSPOTS.findIndex((p) => p.id === selected.id) + 1} / 0{POSTER_HOTSPOTS.length}
              </p>
              <h3 className="mt-1 font-display text-2xl font-bold text-[var(--color-sand-cream)]">
                {selected.label}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--color-sand-muted)]">
                {selected.detail}
              </p>
            </div>

            <div className="mt-5 space-y-1.5">
              {POSTER_HOTSPOTS.map((spot, idx) => {
                const isActive = selected.id === spot.id;
                return (
                  <button
                    key={spot.id}
                    type="button"
                    onClick={() => {
                      setShowHotspots(true);
                      setSelected(spot);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex items-center gap-3 ${
                      isActive
                        ? 'bg-white/10 text-[var(--color-sand-cream)] font-medium'
                        : 'text-[var(--color-sand-muted)] hover:bg-white/5 hover:text-[var(--color-sand-cream)]'
                    }`}
                  >
                    <span className="font-mono-tabular text-xs text-[var(--color-sand-dim)]">
                      0{idx + 1}
                    </span>
                    <span className="truncate">{spot.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="mt-6 text-xs text-[var(--color-sand-dim)]">
            Press Esc to close · Artwork supplied in full resolution
          </p>
        </div>
      </div>
    </div>
  );
}
