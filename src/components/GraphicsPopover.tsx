import { FpsCap, GraphicsQuality, GraphicsSettings } from '../game3d/graphicsSettings';

interface GraphicsControlsProps {
  settings: GraphicsSettings;
  onChange: (next: GraphicsSettings) => void;
  compact?: boolean;
}

const QUALITY_OPTIONS: Array<{ id: GraphicsQuality; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'MAX' },
];

const FPS_OPTIONS: Array<{ id: FpsCap; label: string }> = [
  { id: 30, label: '30' },
  { id: 60, label: '60' },
  { id: 0, label: 'Max' },
];

export function GraphicsControls({ settings, onChange, compact = false }: GraphicsControlsProps) {
  return (
    <div className={compact ? 'space-y-2.5 text-left' : 'space-y-3 text-left'}>
      <div>
        <p className="text-[10px] font-mono-tabular uppercase tracking-wider text-[var(--color-sand-dim)] mb-1.5">
          Graphics Quality
        </p>
        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Graphics quality">
          {QUALITY_OPTIONS.map((opt) => {
            const active = settings.quality === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`gfx-quality-${opt.id}`}
                aria-pressed={active}
                onClick={() => onChange({ ...settings, quality: opt.id })}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--color-sunset-gold)] text-[#160e05]'
                    : 'bg-white/8 text-[var(--color-sand-cream)] hover:bg-white/14'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-[10px] font-mono-tabular uppercase tracking-wider text-[var(--color-sand-dim)] mb-1.5">
          FPS Cap
        </p>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="FPS cap">
          {FPS_OPTIONS.map((opt) => {
            const active = settings.fpsCap === opt.id;
            return (
              <button
                key={String(opt.id)}
                type="button"
                data-testid={`gfx-fps-${opt.id === 0 ? 'max' : opt.id}`}
                aria-pressed={active}
                onClick={() => onChange({ ...settings, fpsCap: opt.id })}
                className={`py-1.5 px-2 rounded-lg text-xs font-mono-tabular font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--color-neon-cyan)] text-[#082032]'
                    : 'bg-white/8 text-[var(--color-sand-cream)] hover:bg-white/14'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
