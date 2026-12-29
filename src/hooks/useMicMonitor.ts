import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { zanqaAudio } from '../game/audio';
import {
  VoiceErrorCode,
  classifyMicError,
  describeVoiceError,
  inspectAudioTracks,
} from '../shared/voice';

export interface MicMonitorState {
  active: boolean;
  muted: boolean;
  trackMuted: boolean;
  trackState: 'idle' | 'live' | 'muted' | 'ended';
  trackLabel: string | null;
  level: number;
  levelRef: MutableRefObject<number>;
  error: string | null;
  errorCode: VoiceErrorCode | null;
  bars: number[];
  stream: MediaStream | null;
  inputDevices: MediaDeviceInfo[];
  selectedDeviceId: string | null;
  lastLog: string | null;
  startMic: (deviceIdOverride?: string) => Promise<MediaStream | null>;
  stopMic: () => void;
  toggleMute: () => void;
  selectDevice: (deviceId: string) => Promise<void>;
  refreshDevices: () => Promise<void>;
}

const BAR_COUNT = 20;

function logMic(event: string, meta?: Record<string, unknown>): void {
  console.log('[VOICE_MIC]', event, meta ? JSON.stringify(meta) : '');
}

export function useMicMonitor(
  onLevelChange?: (level: number, muted: boolean) => void
): MicMonitorState {
  const [active, setActive] = useState(false);
  const [muted, setMuted] = useState(false);
  const [trackMuted, setTrackMuted] = useState(false);
  const [trackState, setTrackState] = useState<'idle' | 'live' | 'muted' | 'ended'>('idle');
  const [trackLabel, setTrackLabel] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<VoiceErrorCode | null>(null);
  const [bars, setBars] = useState<number[]>(() => Array(BAR_COUNT).fill(0.08));
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [inputDevices, setInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [lastLog, setLastLog] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const mutedRef = useRef(false);
  const levelRef = useRef(0);
  const lastUiRef = useRef(0);
  const lastLevelStateRef = useRef(0);
  const lastReportRef = useRef(0);
  const sessionIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const onLevelRef = useRef(onLevelChange);
  onLevelRef.current = onLevelChange;

  const setDiagnostic = useCallback((code: VoiceErrorCode | null, detail?: string) => {
    if (!isMountedRef.current) return;
    setErrorCode(code);
    if (!code) {
      setError(null);
      return;
    }
    const msg = describeVoiceError(code, detail);
    setError(msg);
    setLastLog(`${code}: ${detail || msg}`);
    console.warn('[VOICE_ERROR]', code, detail || msg);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (!isMountedRef.current) return;
      const inputs = devices.filter((d) => d.kind === 'audioinput');
      setInputDevices(inputs);
    } catch {
      // Ignore device enumeration restrictions prior to permission grant
    }
  }, []);

  const stopMic = useCallback(() => {
    sessionIdRef.current += 1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      const oldStream = streamRef.current;
      streamRef.current = null;
      try {
        oldStream.getTracks().forEach((t) => {
          try {
            t.onmute = null;
            t.onunmute = null;
            t.onended = null;
            t.stop();
          } catch {
            // ignore track stop error
          }
        });
      } catch {
        // ignore stream stop error
      }
    }
    if (sourceNodeRef.current) {
      const oldSource = sourceNodeRef.current;
      sourceNodeRef.current = null;
      try {
        oldSource.disconnect();
      } catch {
        // ignore disconnect error
      }
    }
    if (analyserRef.current) {
      try {
        analyserRef.current.disconnect();
      } catch {
        // ignore disconnect error
      }
      analyserRef.current = null;
    }
    // Never close the shared zanqaAudio context here so WebGL/SFX/iOS audio route stay stable
    audioCtxRef.current = null;
    levelRef.current = 0;
    lastLevelStateRef.current = 0;
    if (isMountedRef.current) {
      setStream(null);
      setActive(false);
      setTrackMuted(false);
      setTrackState('idle');
      setTrackLabel(null);
      setLevel(0);
      setBars(Array(BAR_COUNT).fill(0.08));
      setLastLog('MIC_STOPPED');
    }
    logMic('stopped');
    try {
      onLevelRef.current?.(0, true);
    } catch {
      // never throw from voice callback
    }
  }, []);

  const stopMicRef = useRef(stopMic);
  stopMicRef.current = stopMic;

  const startMic = useCallback(
    async (deviceIdOverride?: string): Promise<MediaStream | null> => {
      setDiagnostic(null);
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setDiagnostic('WEBRTC_UNSUPPORTED', 'getUserMedia unavailable');
        return null;
      }

      // Clean up any previous stream before opening a new one
      if (streamRef.current) {
        stopMic();
      }
      const mySession = ++sessionIdRef.current;

      const targetDevice = deviceIdOverride ?? selectedDeviceId ?? undefined;
      const baseAudioConstraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(targetDevice ? { deviceId: { exact: targetDevice } } : {}),
      };

      let mediaStream: MediaStream;
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          audio: baseAudioConstraints,
          video: false,
        });
      } catch (err) {
        // Fallback once without strict constraints (some Android/iOS mics throw OverconstrainedError)
        const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
        if (name === 'OverconstrainedError' || name === 'NotFoundError') {
          try {
            mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          } catch (fallbackErr) {
            const code = classifyMicError(fallbackErr);
            setDiagnostic(code, fallbackErr instanceof Error ? fallbackErr.message : name);
            return null;
          }
        } else {
          const code = classifyMicError(err);
          setDiagnostic(code, err instanceof Error ? err.message : name);
          return null;
        }
      }

      // Abort safely if stopMic() or another startMic() ran while waiting for permission
      if (!isMountedRef.current || mySession !== sessionIdRef.current) {
        try {
          mediaStream.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore
        }
        return null;
      }

      let tracks: MediaStreamTrack[] = [];
      try {
        tracks = mediaStream.getAudioTracks();
      } catch {
        setDiagnostic('NO_AUDIO_TRACK', 'could not read audio tracks');
        return null;
      }
      const summary = inspectAudioTracks(tracks);
      if (!summary.hasLiveTrack) {
        try {
          mediaStream.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore
        }
        if (isMountedRef.current) setTrackState('ended');
        setDiagnostic('NO_AUDIO_TRACK', 'stream returned 0 live audio tracks');
        return null;
      }

      // Ensure app-level enabled is true on fresh capture
      tracks.forEach((t) => {
        try {
          t.enabled = true;
        } catch {
          // ignore
        }
      });

      const primary = tracks[0];
      let settings: MediaTrackSettings = {};
      try {
        settings = primary.getSettings?.() || {};
      } catch {
        settings = {};
      }
      if (settings.deviceId && isMountedRef.current) {
        setSelectedDeviceId(settings.deviceId);
      }

      const handleTrackMute = () => {
        if (!isMountedRef.current || mySession !== sessionIdRef.current) return;
        setTrackMuted(true);
        setTrackState('muted');
        setDiagnostic('TRACK_MUTED', primary.label || 'hardware mute');
        logMic('track_muted_by_system', { label: primary.label });
      };
      const handleTrackUnmute = () => {
        if (!isMountedRef.current || mySession !== sessionIdRef.current) return;
        setTrackMuted(false);
        setTrackState('live');
        setDiagnostic(null);
        setLastLog(`LIVE: ${primary.label || 'Microphone'}`);
        logMic('track_unmuted', { label: primary.label });
      };
      const handleTrackEnded = () => {
        if (mySession !== sessionIdRef.current) return;
        setTrackState('ended');
        setDiagnostic('NO_AUDIO_TRACK', 'microphone track ended');
        logMic('track_ended', { label: primary.label });
        stopMicRef.current();
      };

      try {
        primary.onmute = handleTrackMute;
        primary.onunmute = handleTrackUnmute;
        primary.onended = handleTrackEnded;
      } catch {
        // ignore event binding error
      }

      streamRef.current = mediaStream;
      setStream(mediaStream);
      setTrackLabel(summary.label || 'Default Microphone');
      setTrackMuted(summary.mutedBySystem);
      setTrackState(summary.mutedBySystem ? 'muted' : 'live');
      setActive(true);
      setMuted(false);
      mutedRef.current = false;

      if (summary.mutedBySystem) {
        setDiagnostic('TRACK_MUTED', summary.label || 'OS muted');
      } else {
        setLastLog(`LIVE: ${summary.label || 'Microphone'}`);
      }

      logMic('started', {
        label: summary.label,
        tracks: tracks.length,
        muted: summary.mutedBySystem,
        sampleRate: settings.sampleRate,
        echoCancellation: settings.echoCancellation,
      });

      void refreshDevices();

      try {
        const ctx = zanqaAudio.getSharedContext();
        if (!ctx || ctx.state === 'closed') {
          return mediaStream;
        }
        if (mySession !== sessionIdRef.current) {
          return mediaStream;
        }
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(mediaStream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        sourceNodeRef.current = source;
        analyserRef.current = analyser;

        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const timeData = new Uint8Array(analyser.fftSize);

        const tick = (now: number) => {
          if (!isMountedRef.current || mySession !== sessionIdRef.current || !analyserRef.current) {
            return;
          }
          try {
            // Update levelRef at ~8Hz and only trigger React re-renders on meaningful change (~4Hz max)
            if (now - lastUiRef.current >= 140) {
              lastUiRef.current = now;
              if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
                void audioCtxRef.current.resume().catch(() => {});
              }
              analyserRef.current.getByteFrequencyData(freqData);
              analyserRef.current.getByteTimeDomainData(timeData);

              let sumSq = 0;
              for (let i = 0; i < timeData.length; i++) {
                const norm = (timeData[i] - 128) / 128;
                sumSq += norm * norm;
              }
              const rms = Math.sqrt(sumSq / timeData.length);
              const avg = mutedRef.current ? 0 : Math.min(1, rms * 3.4);
              levelRef.current = avg;

              const delta = Math.abs(avg - lastLevelStateRef.current);
              if (delta > 0.045 || (now - lastReportRef.current > 320 && (avg > 0.02 || lastLevelStateRef.current > 0.02))) {
                lastLevelStateRef.current = avg;
                const nextBars: number[] = [];
                for (let i = 0; i < BAR_COUNT; i++) {
                  const val = freqData[i % freqData.length] / 255;
                  nextBars.push(mutedRef.current ? 0.06 : Math.max(0.08, val));
                }
                setLevel(avg);
                setBars(nextBars);
              }

              if (now - lastReportRef.current > 280) {
                lastReportRef.current = now;
                try {
                  onLevelRef.current?.(avg, mutedRef.current);
                } catch {
                  // never throw out of rAF
                }
              }
            }
          } catch (err) {
            logMic('analyser_tick_failed', { error: err instanceof Error ? err.message : String(err) });
            return;
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        logMic('analyser_failed', { error: err instanceof Error ? err.message : String(err) });
      }

      return mediaStream;
    },
    [refreshDevices, selectedDeviceId, setDiagnostic, stopMic]
  );

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (streamRef.current) {
      try {
        streamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = !next;
        });
      } catch {
        // ignore track toggle error
      }
    }
    setLastLog(next ? 'MIC_MUTED (local)' : `LIVE: ${trackLabel || 'Microphone'}`);
    logMic(next ? 'muted_local' : 'unmuted_local');
    try {
      onLevelRef.current?.(next ? 0 : levelRef.current, next);
    } catch {
      // never throw from callback
    }
  }, [trackLabel]);

  const selectDevice = useCallback(
    async (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      if (active) {
        await startMic(deviceId);
      }
    },
    [active, startMic]
  );

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices) return;
    const onDeviceChange = () => {
      void refreshDevices();
    };
    navigator.mediaDevices.addEventListener?.('devicechange', onDeviceChange);
    return () => {
      navigator.mediaDevices.removeEventListener?.('devicechange', onDeviceChange);
    };
  }, [refreshDevices]);

  // Only stop the microphone on actual unmount (never on callback identity churn)
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopMicRef.current();
    };
  }, []);

  return {
    active,
    muted,
    trackMuted,
    trackState,
    trackLabel,
    level,
    levelRef,
    error,
    errorCode,
    bars,
    stream,
    inputDevices,
    selectedDeviceId,
    lastLog,
    startMic,
    stopMic,
    toggleMute,
    selectDevice,
    refreshDevices,
  };
}
