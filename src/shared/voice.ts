export type VoiceErrorCode =
  | 'PERMISSION_DENIED'
  | 'NO_AUDIO_TRACK'
  | 'ICE_FAILED'
  | 'TRACK_MUTED'
  | 'ROOM_MISMATCH'
  | 'AUTOPLAY_BLOCKED'
  | 'WEBRTC_UNSUPPORTED';

export type VoicePeerStatus =
  | 'new'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'failed'
  | 'closed';

export type VoiceSignalKind = 'offer' | 'answer' | 'ice' | 'hangup';

export interface VoiceSignalDoc {
  roomId: string;
  fromUid: string;
  toUid: string;
  kind: VoiceSignalKind;
  payload: string;
  createdAtMs: number;
}

export interface AudioTrackSummary {
  hasLiveTrack: boolean;
  allEnded: boolean;
  mutedBySystem: boolean;
  disabledByApp: boolean;
  label: string | null;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export const SIGNAL_TTL_MS = 60 * 1000;

export const DEFAULT_STUN_SERVERS: IceServerConfig[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: ['stun:stun2.l.google.com:19302', 'stun:stun3.l.google.com:19302'] },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

/**
 * Builds ICE server list with optional TURN relay configured via Vite env vars
 * (for friends behind strict symmetric NAT / cellular firewalls).
 */
export function buildIceServers(env?: {
  turnUrl?: string;
  turnUsername?: string;
  turnCredential?: string;
}): IceServerConfig[] {
  const servers: IceServerConfig[] = [...DEFAULT_STUN_SERVERS];
  const turnUrl = env?.turnUrl?.trim();
  if (turnUrl) {
    servers.push({
      urls: turnUrl.includes(',') ? turnUrl.split(',').map((u) => u.trim()).filter(Boolean) : turnUrl,
      ...(env?.turnUsername ? { username: env.turnUsername.trim() } : {}),
      ...(env?.turnCredential ? { credential: env.turnCredential.trim() } : {}),
    });
  }
  return servers;
}

/**
 * Deterministic offer initiation tie-breaker so two peers joining at the same
 * time never create colliding SDP offers.
 */
export function shouldInitiateOffer(localUid: string, remoteUid: string): boolean {
  if (!localUid || !remoteUid || localUid === remoteUid) return false;
  return localUid.localeCompare(remoteUid) < 0;
}

/**
 * Maps browser getUserMedia errors to structured voice diagnostic codes.
 */
export function classifyMicError(err: unknown): VoiceErrorCode {
  if (!err || typeof err !== 'object') return 'NO_AUDIO_TRACK';
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  const message = 'message' in err ? String((err as { message?: unknown }).message).toLowerCase() : '';

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError' ||
    message.includes('permission') ||
    message.includes('denied')
  ) {
    return 'PERMISSION_DENIED';
  }
  return 'NO_AUDIO_TRACK';
}

/**
 * Inspects MediaStreamTrack-like objects to detect missing, ended,
 * software-disabled, or OS/hardware-muted audio tracks.
 */
export function inspectAudioTracks(
  tracks: ReadonlyArray<{
    readyState: string;
    muted: boolean;
    enabled: boolean;
    label?: string;
  }>
): AudioTrackSummary {
  if (!tracks || tracks.length === 0) {
    return {
      hasLiveTrack: false,
      allEnded: true,
      mutedBySystem: false,
      disabledByApp: false,
      label: null,
    };
  }

  const liveTracks = tracks.filter((t) => t.readyState === 'live');
  if (liveTracks.length === 0) {
    return {
      hasLiveTrack: false,
      allEnded: true,
      mutedBySystem: false,
      disabledByApp: false,
      label: tracks[0]?.label || null,
    };
  }

  const primary = liveTracks[0];
  return {
    hasLiveTrack: true,
    allEnded: false,
    mutedBySystem: liveTracks.every((t) => t.muted),
    disabledByApp: liveTracks.every((t) => !t.enabled),
    label: primary.label || null,
  };
}

/**
 * Returns true if a signaling doc belongs to the active room and is fresh.
 */
export function isUsableSignal(
  signalRoomId: string,
  activeRoomCode: string,
  createdAtMs: number,
  nowMs = Date.now()
): { ok: true } | { ok: false; reason: 'ROOM_MISMATCH' | 'STALE' } {
  if (!activeRoomCode || signalRoomId.toUpperCase() !== activeRoomCode.toUpperCase()) {
    return { ok: false, reason: 'ROOM_MISMATCH' };
  }
  if (createdAtMs > 0 && nowMs - createdAtMs > SIGNAL_TTL_MS) {
    return { ok: false, reason: 'STALE' };
  }
  return { ok: true };
}

/**
 * Human-readable guidance for each structured voice diagnostic code.
 */
export function describeVoiceError(code: VoiceErrorCode, detail?: string): string {
  switch (code) {
    case 'PERMISSION_DENIED':
      return 'Microphone permission was blocked. Allow microphone access in your browser/site settings, then tap Enable Mic again.';
    case 'NO_AUDIO_TRACK':
      return detail
        ? `No live microphone track found (${detail}). Check that a mic/headset is connected and not held by another app.`
        : 'No live microphone track was returned. Check that your headset or microphone is plugged in and available.';
    case 'TRACK_MUTED':
      return 'Your microphone track is muted by your headset, phone switch, or system settings. Unmute it in your OS/device controls.';
    case 'ICE_FAILED':
      return 'Peer-to-peer voice connection failed (strict firewall or mobile NAT). Retrying connection — or try switching Wi-Fi/cellular.';
    case 'ROOM_MISMATCH':
      return 'Voice signaling received a message for a different room code. Leave and rejoin using the shared invite link.';
    case 'AUTOPLAY_BLOCKED':
      return 'Browser blocked remote voice playback until you interact. Tap Enable Voice Audio to hear your squad.';
    case 'WEBRTC_UNSUPPORTED':
      return 'This browser does not support real-time WebRTC voice chat. Try an updated Chrome, Safari, or Firefox browser.';
    default:
      return 'Voice chat encountered an error. Check your microphone and try reconnecting.';
  }
}
