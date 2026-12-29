import { Lock, RotateCcw, Save, Unlock } from 'lucide-react';
import {
  HUD_BUTTON_LABELS,
  HudButtonConfig,
  HudButtonId,
  HudLayoutState,
} from '../game/hudLayout';

interface HudEditorPanelProps {
  layout: HudLayoutState;
  selectedButton: HudButtonId;
  onSelectButton: (id: HudButtonId) => void;
  onUpdateSelected: (patch: Partial<HudButtonConfig>) => void;
  onToggleLock: () => void;
  onToggleShowTouchDesktop: () => void;
  onResetSelected: () => void;
  onResetAll: () => void;
  onSaveAndClose: () => void;
}

export function HudEditorPanel({
  layout,
  selectedButton,
  onSelectButton,
  onUpdateSelected,
  onToggleLock,
  onToggleShowTouchDesktop,
  onResetSelected,
  onResetAll,
  onSaveAndClose,
}: HudEditorPanelProps) {
  const activeCfg = layout.buttons[selectedButton];

  return (
    <div
      role="dialog"
      aria-label="HUD and controls editor"
      data-testid="hud-editor-panel"
      className="pointer-events-auto fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[65] w-[min(92vw,390px)] rounded-2xl bg-[#161028]/95 border border-[var(--color-dusk-line-strong)] p-5 shadow-2xl space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-[var(--color-sand-cream)] leading-none">
            Customize Controls
          </h2>
          <p className="mt-1 text-xs text-[var(--color-sand-muted)]">
            {layout.locked
              ? 'Layout is locked. Unlock to drag buttons on screen.'
              : 'Drag any outlined button on screen, then adjust size or opacity below.'}
          </p>
        </div>
        <button
          type="button"
          data-testid="hud-lock-toggle"
          onClick={onToggleLock}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
            layout.locked
              ? 'border-[var(--color-sunset-gold)]/50 bg-[var(--color-sunset-gold)]/15 text-[var(--color-sunset-amber)]'
              : 'border-[var(--color-neon-cyan)]/50 bg-[var(--color-neon-cyan)]/15 text-[var(--color-neon-cyan)]'
          }`}
        >
          {layout.locked ? (
            <>
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Locked
            </>
          ) : (
            <>
              <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
              Unlocked
            </>
          )}
        </button>
      </div>

      {/* Selected button picker */}
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(HUD_BUTTON_LABELS) as HudButtonId[]).map((id) => {
          const selected = id === selectedButton;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectButton(id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                selected
                  ? 'bg-[var(--color-neon-cyan)] border-[var(--color-neon-cyan)] text-[#082032] font-semibold'
                  : 'bg-[#120d21] border-[var(--color-dusk-line)] text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)]'
              }`}
            >
              {HUD_BUTTON_LABELS[id]}
            </button>
          );
        })}
      </div>

      {/* Size & Opacity sliders */}
      <div className="space-y-3 rounded-xl bg-[#120d21] border border-[var(--color-dusk-line)] p-3.5">
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="hud-scale-slider" className="text-[var(--color-sand-cream)] font-medium">
              {HUD_BUTTON_LABELS[selectedButton]} Size
            </label>
            <span className="font-mono-tabular text-[var(--color-neon-cyan)]">
              {Math.round(activeCfg.scale * 100)}%
            </span>
          </div>
          <input
            id="hud-scale-slider"
            data-testid="hud-scale-slider"
            type="range"
            min={0.6}
            max={1.8}
            step={0.05}
            value={activeCfg.scale}
            disabled={layout.locked}
            onChange={(e) => onUpdateSelected({ scale: Number(e.target.value) })}
            className="w-full accent-[#38bdf8] disabled:opacity-40"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="hud-opacity-slider" className="text-[var(--color-sand-cream)] font-medium">
              Opacity
            </label>
            <span className="font-mono-tabular text-[var(--color-sunset-amber)]">
              {Math.round(activeCfg.opacity * 100)}%
            </span>
          </div>
          <input
            id="hud-opacity-slider"
            data-testid="hud-opacity-slider"
            type="range"
            min={0.25}
            max={1}
            step={0.05}
            value={activeCfg.opacity}
            disabled={layout.locked}
            onChange={(e) => onUpdateSelected({ opacity: Number(e.target.value) })}
            className="w-full accent-[#f59e0b] disabled:opacity-40"
          />
        </div>

        <label className="flex items-center justify-between gap-2 text-xs text-[var(--color-sand-muted)] pt-1 cursor-pointer">
          <span>Show touch pad on desktop</span>
          <input
            type="checkbox"
            checked={layout.showTouchOnDesktop}
            onChange={onToggleShowTouchDesktop}
            className="accent-[#38bdf8] w-4 h-4"
          />
        </label>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onResetSelected}
          disabled={layout.locked}
          className="px-3 py-2 rounded-lg border border-[var(--color-dusk-line)] hover:bg-white/5 disabled:opacity-40 text-xs text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)] transition-colors whitespace-nowrap"
        >
          Reset Button
        </button>
        <button
          type="button"
          onClick={onResetAll}
          className="px-3 py-2 rounded-lg border border-[var(--color-dusk-line)] hover:bg-white/5 text-xs text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset All
        </button>
        <button
          type="button"
          data-testid="hud-save-done"
          onClick={onSaveAndClose}
          className="flex-1 py-2 px-3 rounded-lg bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] text-[#160e05] font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5" aria-hidden="true" />
          Save & Done
        </button>
      </div>
    </div>
  );
}
