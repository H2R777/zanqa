import { Mic, MicOff, Volume2 } from 'lucide-react';
import { MEDINA_DISTRICTS } from '../shared/types';
import { MicMonitorState } from '../hooks/useMicMonitor';

interface WorldSectionProps {
  mic: MicMonitorState;
}

export function WorldSection({ mic }: WorldSectionProps) {
  return (
    <section
      id="world"
      className="py-20 md:py-24 border-t border-[var(--color-dusk-line)]"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="grid lg:grid-cols-[1.2fr_0.8fr] gap-12 items-start">
          {/* Districts */}
          <div>
            <h2 className="font-display text-4xl md:text-5xl font-extrabold tracking-tight text-[var(--color-sand-cream)] [text-wrap:balance]">
              Golden-Hour Medina Rooftops
            </h2>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-[var(--color-sand-muted)]">
              Sprint through three interconnected neighborhoods inspired by Moroccan alleyways, warm terracotta stah terraces, and glowing dusk signage.
            </p>

            <div className="mt-8 divide-y divide-[var(--color-dusk-line)] border-t border-b border-[var(--color-dusk-line)]">
              {MEDINA_DISTRICTS.map((district) => (
                <div
                  key={district.id}
                  className="py-6 grid sm:grid-cols-[56px_1fr_auto] gap-4 items-start"
                >
                  <span
                    className="font-display text-3xl font-extrabold leading-none tabular-nums"
                    style={{ color: district.accent }}
                  >
                    {district.index}
                  </span>
                  <div>
                    <h3 className="font-display text-2xl font-bold text-[var(--color-sand-cream)]">
                      {district.name}
                    </h3>
                    <div className="mt-1 text-xs text-[var(--color-sand-dim)]">
                      {district.cityRef}
                      <span aria-hidden="true"> · </span>
                      {district.elevation}
                    </div>
                    <p className="mt-2.5 text-sm leading-relaxed text-[var(--color-sand-muted)] max-w-lg">
                      {district.summary}
                    </p>
                  </div>
                  <div className="text-left sm:text-right font-mono-tabular text-xs text-[var(--color-sand-muted)] whitespace-nowrap pt-1">
                    {district.echoCount} Echoes
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Real-Time Voice / Mic Check Panel */}
          <div className="rounded-xl bg-[var(--color-dusk-surface)] border border-[var(--color-dusk-line)] p-6">
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-display text-2xl font-bold text-[var(--color-sand-cream)]">
                Real-Time Mic Check
              </h3>
              <Volume2
                className="w-5 h-5 text-[var(--color-neon-cyan)] shrink-0"
                aria-hidden="true"
              />
            </div>

            <p className="mt-2 text-sm leading-relaxed text-[var(--color-sand-muted)]">
              Preview your live microphone waveform before joining a squad channel. Speaking levels sync across connected teammates in real time.
            </p>

            {/* Live Frequency Waveform Bars */}
            <div
              className="mt-6 h-28 rounded-lg bg-[#120d21] border border-[var(--color-dusk-line)] px-4 flex items-center justify-between gap-1.5"
              aria-label="Live microphone waveform visualizer"
            >
              {mic.bars.map((val, idx) => {
                const heightPct = Math.round(Math.max(8, Math.min(92, val * 100)));
                const barColor = mic.active && !mic.muted
                  ? val > 0.55
                    ? '#F59E0B'
                    : '#38BDF8'
                  : 'rgba(200, 184, 164, 0.25)';
                return (
                  <div
                    key={idx}
                    className="flex-1 rounded-sm transition-transform duration-75"
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: barColor,
                    }}
                  />
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 text-xs font-mono-tabular text-[var(--color-sand-dim)]">
              <span>
                {mic.active
                  ? mic.trackMuted
                    ? 'OS / Hardware muted'
                    : mic.muted
                      ? 'Mic muted'
                      : `Input level ${Math.round(mic.level * 100)}%`
                  : 'Mic idle'}
              </span>
              <span className="truncate max-w-[160px]" title={mic.trackLabel || undefined}>
                {mic.trackLabel || 'WebRTC voice ready'}
              </span>
            </div>

            {mic.inputDevices.length > 1 && (
              <div className="mt-3">
                <label
                  htmlFor="world-mic-device"
                  className="block text-[11px] font-medium text-[var(--color-sand-dim)] mb-1"
                >
                  Microphone Input
                </label>
                <select
                  id="world-mic-device"
                  value={mic.selectedDeviceId || ''}
                  onChange={(e) => void mic.selectDevice(e.target.value)}
                  className="w-full rounded-lg bg-[#120d21] border border-[var(--color-dusk-line)] px-3 py-1.5 text-xs text-[var(--color-sand-cream)] focus:border-[var(--color-neon-cyan)] focus:outline-none"
                >
                  {mic.inputDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Microphone ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {mic.error && (
              <div
                role="alert"
                className="mt-4 text-xs leading-relaxed text-[#fda4af] bg-[#f43f5e]/10 border border-[#f43f5e]/30 rounded-lg p-3 space-y-1"
              >
                {mic.errorCode && (
                  <p
                    data-testid="mic-error-code"
                    className="font-mono-tabular text-[11px] font-bold tracking-wider text-[#fb7185]"
                  >
                    {mic.errorCode}
                  </p>
                )}
                <p>{mic.error}</p>
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-3">
              {!mic.active ? (
                <button
                  type="button"
                  onClick={() => void mic.startMic()}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-[var(--color-neon-cyan)] hover:bg-[#7dd3fc] text-[#082032] font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Mic className="w-4 h-4" aria-hidden="true" />
                  Test Microphone
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={mic.toggleMute}
                    className="flex-1 py-2.5 px-4 rounded-lg bg-white/10 hover:bg-white/15 text-[var(--color-sand-cream)] font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    {mic.muted ? (
                      <>
                        <Mic className="w-4 h-4" aria-hidden="true" />
                        Unmute
                      </>
                    ) : (
                      <>
                        <MicOff className="w-4 h-4" aria-hidden="true" />
                        Mute
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={mic.stopMic}
                    className="py-2.5 px-4 rounded-lg border border-[var(--color-dusk-line-strong)] hover:bg-white/5 text-[var(--color-sand-muted)] text-sm font-medium transition-colors whitespace-nowrap"
                  >
                    Stop
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
