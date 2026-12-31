import { useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Save } from 'lucide-react';
import {
  CLASH_HUD_CONTROL_IDS,
  CLASH_HUD_LABELS,
  CLASH_HUD_PRESETS,
  type ClashHudControlConfig,
  type ClashHudControlId,
  type ClashHudLayoutState,
  type ClashHudPresetId,
} from '../game/clashHudLayout';

interface ClashHudEditorPanelProps {
  layout: ClashHudLayoutState;
  selectedControl: ClashHudControlId;
  onSelectControl: (id: ClashHudControlId) => void;
  onUpdateControl: (patch: Partial<ClashHudControlConfig>) => void;
  onUpdateSensitivity: (patch: { lookSens?: number; adsSens?: number }) => void;
  onJoyModeChange: (mode: 'fixed' | 'floating') => void;
  onApplyPreset: (preset: ClashHudPresetId) => void;
  onResetSelected: () => void;
  onResetAll: () => void;
  onSaveAndClose: () => void;
}

export function ClashHudEditorPanel({
  layout,
  selectedControl,
  onSelectControl,
  onUpdateControl,
  onUpdateSensitivity,
  onJoyModeChange,
  onApplyPreset,
  onResetSelected,
  onResetAll,
  onSaveAndClose,
}: ClashHudEditorPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const activeCfg = layout.controls[selectedControl];

  return (
    <div
      role="dialog"
      aria-label="Customize Shoot Room controls"
      data-testid="clash-hud-editor"
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute top-1.5 left-1/2 -translate-x-1/2 z-[60] w-[min(96%,500px)] rounded-xl bg-[#140e24]/92 backdrop-blur-md border border-[var(--color-neon-cyan)]/45 shadow-[0_12px_40px_rgba(0,0,0,0.65)] text-[var(--color-sand-cream)]"
    >
      {/* Compact Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 border-b border-white/10">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-display text-sm font-extrabold tracking-wide text-[var(--color-sunset-gold)] whitespace-nowrap">
            Custom HUD
          </span>
          <div className="flex items-center gap-1">
            {CLASH_HUD_PRESETS.map((p) => {
              const active = layout.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`hud-preset-${p.id}`}
                  onClick={() => onApplyPreset(p.id)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--color-neon-cyan)] border-[var(--color-neon-cyan)] text-[#062032]'
                      : 'bg-white/5 border-white/15 text-[var(--color-sand-muted)] hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand control settings' : 'Collapse control settings'}
            className="px-1.5 py-1 rounded-md border border-white/15 bg-white/5 text-[var(--color-sand-muted)] hover:text-white"
          >
            {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            data-testid="clash-hud-reset-all"
            onClick={onResetAll}
            className="px-2 py-1 rounded-md border border-white/15 bg-white/5 text-[10px] font-semibold text-[var(--color-sand-muted)] hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
          <button
            type="button"
            data-testid="clash-hud-save"
            onClick={onSaveAndClose}
            className="px-2.5 py-1 rounded-md bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] text-[#160e05] text-[10px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Save className="w-3 h-3" />
            Save
          </button>
        </div>
      </div>

      {/* Collapsible Controls Drawer (compact single-row layout so buttons stay open for dragging) */}
      {!collapsed && (
        <div className="px-2.5 py-1.5 space-y-1.5">
          {/* Control selector chips */}
          <div className="flex flex-wrap items-center gap-1">
            {CLASH_HUD_CONTROL_IDS.map((id) => {
              const selected = id === selectedControl;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`hud-select-${id}`}
                  onClick={() => onSelectControl(id)}
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold border transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-[var(--color-sunset-gold)] border-[var(--color-sunset-gold)] text-[#160e05]'
                      : 'bg-[#0f0a1c] border-white/12 text-[var(--color-sand-muted)] hover:text-white'
                  }`}
                >
                  {CLASH_HUD_LABELS[id]}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onResetSelected}
              className="ml-auto text-[10px] text-[var(--color-neon-cyan)] hover:underline whitespace-nowrap"
            >
              Reset {CLASH_HUD_LABELS[selectedControl]}
            </button>
          </div>

          {/* Sliders grid: always compact 4-column row in landscape */}
          <div className="grid grid-cols-4 gap-x-2.5 text-[9.5px]">
            <label className="block">
              <span className="flex items-center justify-between text-[var(--color-sand-muted)] mb-0.5">
                <span>{CLASH_HUD_LABELS[selectedControl]} Size</span>
                <span className="font-mono-tabular text-[var(--color-neon-cyan)]">
                  {Math.round(activeCfg.scale * 100)}%
                </span>
              </span>
              <input
                type="range"
                data-testid="clash-hud-scale"
                min={0.6}
                max={1.65}
                step={0.05}
                value={activeCfg.scale}
                onChange={(e) => onUpdateControl({ scale: Number(e.target.value) })}
                className="w-full h-1.5 accent-[#38bdf8]"
              />
            </label>

            <label className="block">
              <span className="flex items-center justify-between text-[var(--color-sand-muted)] mb-0.5">
                <span>Opacity</span>
                <span className="font-mono-tabular text-[var(--color-sunset-amber)]">
                  {Math.round(activeCfg.opacity * 100)}%
                </span>
              </span>
              <input
                type="range"
                data-testid="clash-hud-opacity"
                min={0.25}
                max={1}
                step={0.05}
                value={activeCfg.opacity}
                onChange={(e) => onUpdateControl({ opacity: Number(e.target.value) })}
                className="w-full h-1.5 accent-[#f59e0b]"
              />
            </label>

            <label className="block">
              <span className="flex items-center justify-between text-[var(--color-sand-muted)] mb-0.5">
                <span>Aim Sens</span>
                <span className="font-mono-tabular text-white">
                  {Math.round(layout.lookSens * 100)}%
                </span>
              </span>
              <input
                type="range"
                data-testid="clash-hud-look-sens"
                min={0.4}
                max={2}
                step={0.05}
                value={layout.lookSens}
                onChange={(e) => onUpdateSensitivity({ lookSens: Number(e.target.value) })}
                className="w-full h-1.5 accent-[#22c55e]"
              />
            </label>

            <label className="block">
              <span className="flex items-center justify-between text-[var(--color-sand-muted)] mb-0.5">
                <span>ADS Sens</span>
                <span className="font-mono-tabular text-white">
                  {Math.round(layout.adsSens * 100)}%
                </span>
              </span>
              <input
                type="range"
                data-testid="clash-hud-ads-sens"
                min={0.3}
                max={1.8}
                step={0.05}
                value={layout.adsSens}
                onChange={(e) => onUpdateSensitivity({ adsSens: Number(e.target.value) })}
                className="w-full h-1.5 accent-[#a78bfa]"
              />
            </label>
          </div>

          {/* Joystick mode: fixed HUD stick vs floating touch-anywhere stick */}
          <div className="flex items-center justify-center gap-1.5">
            <span className="text-[9.5px] text-[var(--color-sand-muted)]">Move stick</span>
            {(['fixed', 'floating'] as const).map((m) => (
              <button
                key={m}
                type="button"
                data-testid={`hud-joymode-${m}`}
                onClick={() => onJoyModeChange(m)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors whitespace-nowrap ${
                  layout.joyMode === m
                    ? 'bg-[var(--color-sunset-gold)] border-[var(--color-sunset-gold)] text-[#160e05]'
                    : 'bg-[#0f0a1c] border-white/12 text-[var(--color-sand-muted)] hover:text-white'
                }`}
              >
                {m === 'fixed' ? 'Fixed' : 'Floating'}
              </button>
            ))}
          </div>

          <p className="text-[10px] text-center text-[var(--color-sand-dim)]">
            Drag any button on screen to move it where you want
          </p>
        </div>
      )}
    </div>
  );
}
