import { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, X } from 'lucide-react';
import {
  CLASH_ACTION_IDS,
  CLASH_ACTION_LABELS,
  CLASH_RESERVED_CODES,
  formatKeyCode,
  type ClashActionId,
  type ClashKeybinds,
} from '../game/clashKeybinds';
import {
  AIM_ASSIST_LABELS,
  type AimAssistLevel,
} from '../game/aimAssistSettings';

interface ClashKeybindsPanelProps {
  binds: ClashKeybinds;
  onBind: (action: ClashActionId, code: string) => void;
  onResetAll: () => void;
  aimLevel: AimAssistLevel;
  onAimLevelChange: (level: AimAssistLevel) => void;
  onClose: () => void;
}

export function ClashKeybindsPanel({ binds, onBind, onResetAll, aimLevel, onAimLevelChange, onClose }: ClashKeybindsPanelProps) {
  const [capturing, setCapturing] = useState<ClashActionId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!capturing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturing(null);
        return;
      }
      if (CLASH_RESERVED_CODES.has(e.code)) {
        setNotice('WASD / Arrows / Esc are reserved for movement');
        return;
      }
      onBind(capturing, e.code);
      setCapturing(null);
      setNotice(`${CLASH_ACTION_LABELS[capturing]} → ${formatKeyCode(e.code)}`);
    };
    // Capture phase on window so the game keydown handler never sees the key.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturing, onBind]);

  return (
    <div
      role="dialog"
      aria-label="Keyboard settings"
      data-testid="clash-keybinds-panel"
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3"
    >
      <div className="w-[min(96%,460px)] max-h-[92%] overflow-y-auto rounded-2xl bg-[#140e24]/95 backdrop-blur-md border border-[var(--color-neon-cyan)]/45 shadow-[0_12px_40px_rgba(0,0,0,0.65)] text-[var(--color-sand-cream)]">
        <div className="flex items-center justify-between px-4 pt-3.5 pb-2">
          <h3 className="font-display text-lg font-extrabold uppercase inline-flex items-center gap-2">
            <Keyboard className="w-5 h-5 text-[var(--color-neon-cyan)]" />
            Keyboard Keys
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard settings"
            className="w-8 h-8 rounded-lg flex items-center justify-center border border-white/15 hover:border-white/40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="px-4 text-[11px] text-[var(--color-sand-dim)] leading-snug">
          Click a key, then press any keyboard button to change it. Movement stays{' '}
          <span className="text-[var(--color-sand-cream)] font-semibold">WASD / Arrows</span> · Mouse:{' '}
          <span className="text-[var(--color-sand-cream)] font-semibold">LMB fire · RMB aim</span>
        </p>

        {notice && (
          <p className="mx-4 mt-2 rounded-lg border border-[var(--color-sunset-gold)]/50 bg-[var(--color-sunset-gold)]/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--color-sunset-gold)]">
            {notice}
          </p>
        )}

        <div className="px-4 pt-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-[var(--color-sand-cream)]">Aim Assist</span>
            <div className="flex gap-1" role="group" aria-label="Aim assist level">
              {([0, 1, 2, 3] as AimAssistLevel[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  data-testid={`aim-assist-${level}`}
                  onClick={() => onAimLevelChange(level)}
                  className={`px-2.5 py-1.5 rounded-lg border font-mono-tabular text-xs font-bold transition-colors ${
                    aimLevel === level
                      ? 'bg-[var(--color-sunset-gold)] border-white text-[#160e05]'
                      : 'bg-[#120d21] border-white/20 text-[var(--color-sand-cream)] hover:border-white/50'
                  }`}
                >
                  {AIM_ASSIST_LABELS[level]}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-1 text-[10px] text-[var(--color-sand-dim)] leading-snug">
            Like Free Fire: shots bend gently toward nearby enemies (chest) when the crosshair is close.
          </p>
        </div>

        <div className="px-4 py-3 space-y-1.5">
          {CLASH_ACTION_IDS.map((id) => {
            const isCapturing = capturing === id;
            return (
              <div key={id} className="flex items-center justify-between gap-3">
                <span className="text-sm text-[var(--color-sand-cream)]">{CLASH_ACTION_LABELS[id]}</span>
                <button
                  type="button"
                  data-testid={`keybind-${id}`}
                  onClick={() => {
                    setNotice(null);
                    setCapturing(isCapturing ? null : id);
                  }}
                  className={`min-w-[104px] px-3 py-1.5 rounded-lg border font-mono-tabular text-sm font-bold transition-colors ${
                    isCapturing
                      ? 'bg-[var(--color-sunset-gold)] border-white text-[#160e05] animate-pulse'
                      : 'bg-[#120d21] border-white/20 text-[var(--color-neon-cyan)] hover:border-[var(--color-neon-cyan)]/70'
                  }`}
                >
                  {isCapturing ? 'Press a key…' : formatKeyCode(binds[id])}
                </button>
              </div>
            );
          })}
        </div>

        <div className="px-4 pb-4 flex items-center justify-between gap-2">
          <span className="text-[10px] text-[var(--color-sand-dim)]">Esc cancels · saved automatically</span>
          <button
            type="button"
            onClick={onResetAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold hover:border-white/40"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset All
          </button>
        </div>
      </div>
    </div>
  );
}
