import { FormEvent, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Headphones,
  Link2,
  Loader2,
  LogIn,
  LogOut,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CharacterId,
  SQUAD_CHARACTERS,
  getCharacterById,
} from '../shared/types';
import {
  RoomErrorCode,
  isValidRoomCode,
  normalizeRoomCode,
} from '../shared/roomCode';
import { SquadConnectionState } from '../hooks/useSquadConnection';
import { MicMonitorState } from '../hooks/useMicMonitor';
import { VoiceChatState } from '../hooks/useVoiceChat';

interface LobbySectionProps {
  selectedCharacter: CharacterId;
  squad: SquadConnectionState;
  mic: MicMonitorState;
  voice: VoiceChatState;
  onPlay: () => void;
}

const QUICK_CALLOUTS = ['Rally at Stah!', 'Echo spotted!', 'Watch the drone!'];

export function LobbySection({
  selectedCharacter,
  squad,
  mic,
  voice,
  onPlay,
}: LobbySectionProps) {
  const [callsign, setCallsign] = useState(
    () => getCharacterById(selectedCharacter).name
  );
  const [joinCode, setJoinCode] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [showVoiceDiag, setShowVoiceDiag] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrorCode, setFormErrorCode] = useState<RoomErrorCode | null>(null);
  const [errorSource, setErrorSource] = useState<'create' | 'join'>('join');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Pre-fill normalized room code from ?room= invite link
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rawRoom = params.get('room');
    if (!rawRoom) return;
    const normalized = normalizeRoomCode(rawRoom);
    if (normalized) {
      setJoinCode(normalized);
      const section = document.getElementById('lobby');
      if (section) {
        section.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, []);

  const clearLocalError = () => {
    setFormError(null);
    setFormErrorCode(null);
    if (squad.error) squad.clearError();
  };

  const handleCreate = () => {
    setErrorSource('create');
    const clean = callsign.trim();
    if (!clean) {
      setFormErrorCode('AUTH_FAILED');
      setFormError('Enter your callsign to create a squad room.');
      return;
    }
    clearLocalError();
    void squad.createRoom(clean, selectedCharacter);
  };

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    setErrorSource('join');
    const clean = callsign.trim();
    const normalized = normalizeRoomCode(joinCode);
    setJoinCode(normalized);
    if (!isValidRoomCode(normalized)) {
      setFormErrorCode('INVALID_CODE');
      setFormError('Enter a valid 4–6 character room code (spaces and dashes are ignored).');
      return;
    }
    if (!clean) {
      setFormErrorCode('AUTH_FAILED');
      setFormError('Enter your callsign before joining.');
      return;
    }
    clearLocalError();
    void squad.joinRoom(normalized, clean, selectedCharacter);
  };

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean) return;
    squad.sendChat(clean, 'chat');
    setChatInput('');
  };

  const copyRoomCode = () => {
    if (!squad.roomCode) return;
    void navigator.clipboard?.writeText(squad.roomCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const copyInviteLink = () => {
    if (!squad.roomCode || typeof window === 'undefined') return;
    const url = `${window.location.origin}/?room=${encodeURIComponent(squad.roomCode)}`;
    void navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const displayedError = formError || squad.error;
  const displayedErrorCode = formError ? formErrorCode : squad.errorCode;
  const normalizedPreview = normalizeRoomCode(joinCode);
  const showNormalizedHint =
    joinCode.length > 0 && normalizedPreview !== joinCode && normalizedPreview.length > 0;

  return (
    <section
      id="lobby"
      className="scroll-mt-20 py-20 md:py-24 border-t border-[var(--color-dusk-line)]"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="font-display text-4xl md:text-5xl font-extrabold tracking-tight text-[var(--color-sand-cream)] [text-wrap:balance]">
              Online Squad Lobby
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[var(--color-sand-muted)]">
              Create a shared 1–4 player co-op room and send the invite link or code to friends on any device. Positions, pings, echoes, and callouts sync live across sessions.
            </p>
          </div>
          <p className="text-xs font-mono-tabular text-[var(--color-sand-dim)] shrink-0">
            Region: <span className="text-[var(--color-sand-muted)]">{squad.region}</span>
          </p>
        </div>

        {/* Account bar */}
        <div className="mt-6 rounded-xl bg-[var(--color-dusk-surface)] border border-[var(--color-dusk-line)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          {!squad.authReady ? (
            <p className="text-xs text-[var(--color-sand-muted)] inline-flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              Checking squad account…
            </p>
          ) : squad.user ? (
            <>
              <div className="text-sm text-[var(--color-sand-muted)] min-w-0">
                <span>Signed in as </span>
                <span className="font-semibold text-[var(--color-sand-cream)] break-all">
                  {squad.user.displayName || squad.user.email || 'Squad Runner'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void squad.signOut()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)] px-3 py-1.5 rounded-lg border border-[var(--color-dusk-line)] hover:bg-white/5 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign Out
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-[var(--color-sand-muted)]">
                Sign in with Google to create or join shared online rooms. Solo Run works immediately without an account.
              </p>
              <button
                type="button"
                onClick={() => {
                  clearLocalError();
                  void squad.signIn();
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--color-sand-cream)] hover:bg-white text-[#130f21] font-semibold text-xs transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                Sign in with Google
              </button>
            </>
          )}
        </div>

        <div className="mt-5 rounded-xl bg-[var(--color-dusk-surface)] border border-[var(--color-dusk-line)] p-6 md:p-8">
          {!squad.roomCode ? (
            <div className="grid md:grid-cols-2 gap-10 items-start">
              {/* Create room */}
              <div className="space-y-5">
                <div>
                  <label
                    htmlFor="squad-callsign"
                    className="block text-sm font-medium text-[var(--color-sand-cream)]"
                  >
                    Callsign
                  </label>
                  <input
                    id="squad-callsign"
                    type="text"
                    maxLength={24}
                    value={callsign}
                    onChange={(e) => {
                      setCallsign(e.target.value);
                      if (formError) clearLocalError();
                    }}
                    placeholder="Enter your name"
                    className="mt-2 w-full rounded-lg bg-[#120d21] border border-[var(--color-dusk-line-strong)] px-4 py-2.5 text-sm text-[var(--color-sand-cream)] placeholder:text-[var(--color-sand-dim)] focus:border-[var(--color-sunset-gold)] focus:outline-none"
                  />
                </div>

                <div className="text-xs text-[var(--color-sand-muted)] flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-2 gap-y-1">
                  <span>
                    Active runner:{' '}
                    <span className="font-semibold text-[var(--color-sand-cream)]">
                      {getCharacterById(selectedCharacter).name}
                    </span>
                  </span>
                  <span className="hidden sm:inline" aria-hidden="true">·</span>
                  <span>
                    {squad.user
                      ? 'Shared rooms ready'
                      : squad.authReady
                        ? 'Google sign-in required for rooms'
                        : 'Connecting…'}
                  </span>
                </div>

                {errorSource === 'create' && squad.joining && squad.joinStatus && (
                  <p
                    data-testid="room-join-status"
                    className="text-xs text-[var(--color-neon-cyan)] bg-[var(--color-neon-cyan)]/10 border border-[var(--color-neon-cyan)]/30 rounded-lg px-3 py-2.5 inline-flex items-center gap-2 w-full"
                  >
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                    <span>{squad.joinStatus}</span>
                  </p>
                )}

                {errorSource === 'create' && displayedError && (
                  <div
                    role="alert"
                    className="text-xs text-[#fda4af] bg-[#f43f5e]/10 border border-[#f43f5e]/30 rounded-lg px-3 py-2.5 space-y-1"
                  >
                    {displayedErrorCode && (
                      <p
                        data-testid="room-error-code"
                        className="font-mono-tabular text-[11px] font-bold tracking-wider text-[#fb7185]"
                      >
                        {displayedErrorCode}
                      </p>
                    )}
                    <p>{displayedError}</p>
                  </div>
                )}

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={squad.joining || !squad.authReady}
                    onClick={handleCreate}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] disabled:opacity-50 text-[#160e05] font-semibold text-sm transition-colors whitespace-nowrap"
                  >
                    {squad.joining && (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    )}
                    Create Squad Room
                  </button>
                  <button
                    type="button"
                    onClick={onPlay}
                    className="px-5 py-2.5 rounded-lg border border-[var(--color-dusk-line-strong)] hover:bg-white/5 text-[var(--color-sand-cream)] text-sm font-medium transition-colors whitespace-nowrap"
                  >
                    Play Solo Run
                  </button>
                </div>
              </div>

              {/* Join existing room */}
              <form
                onSubmit={handleJoin}
                className="space-y-4 md:border-l md:border-[var(--color-dusk-line)] md:pl-10"
              >
                <h3 className="font-display text-2xl font-bold text-[var(--color-sand-cream)]">
                  Join With Room Code
                </h3>
                <p className="text-sm text-[var(--color-sand-muted)]">
                  Enter a 4–6 character code from a friend, or open their shared invite link to fill it automatically.
                </p>
                <div>
                  <label
                    htmlFor="squad-join-code"
                    className="block text-sm font-medium text-[var(--color-sand-cream)]"
                  >
                    Room Code
                  </label>
                  <input
                    id="squad-join-code"
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(e.target.value);
                      if (formError) clearLocalError();
                    }}
                    placeholder="e.g. ZNQ4"
                    className="mt-2 w-full rounded-lg bg-[#120d21] border border-[var(--color-dusk-line-strong)] px-4 py-2.5 text-sm font-mono-tabular uppercase tracking-widest text-[var(--color-sand-cream)] placeholder:text-[var(--color-sand-dim)] focus:border-[var(--color-neon-cyan)] focus:outline-none"
                  />
                  {showNormalizedHint && (
                    <p className="mt-1.5 text-[11px] font-mono-tabular text-[var(--color-sand-dim)]">
                      Normalized code: <span className="text-[var(--color-sand-muted)]">{normalizedPreview}</span>
                    </p>
                  )}
                </div>
                {errorSource === 'join' && squad.joining && squad.joinStatus && (
                  <p
                    data-testid="room-join-status"
                    className="text-xs text-[var(--color-neon-cyan)] bg-[var(--color-neon-cyan)]/10 border border-[var(--color-neon-cyan)]/30 rounded-lg px-3 py-2.5 inline-flex items-center gap-2 w-full"
                  >
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                    <span>{squad.joinStatus}</span>
                  </p>
                )}
                {errorSource === 'join' && displayedError && (
                  <div
                    role="alert"
                    className="text-xs text-[#fda4af] bg-[#f43f5e]/10 border border-[#f43f5e]/30 rounded-lg px-3 py-2.5 space-y-1"
                  >
                    {displayedErrorCode && (
                      <p
                        data-testid="room-error-code"
                        className="font-mono-tabular text-[11px] font-bold tracking-wider text-[#fb7185]"
                      >
                        {displayedErrorCode}
                      </p>
                    )}
                    <p>{displayedError}</p>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={squad.joining || !squad.authReady}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--color-neon-cyan)] hover:bg-[#7dd3fc] disabled:opacity-50 text-[#082032] font-semibold text-sm transition-colors whitespace-nowrap"
                >
                  {squad.joining && (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  )}
                  Join Squad
                </button>
              </form>
            </div>
          ) : (
            <div className="grid lg:grid-cols-[0.9fr_1.1fr] gap-8">
              {/* Connected Squad Roster */}
              <div>
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div>
                    <p className="text-xs text-[var(--color-sand-dim)]">
                      Active Squad Room · {squad.region}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2.5">
                      <span
                        data-testid="room-code"
                        className="font-mono-tabular text-3xl font-bold tracking-widest text-[var(--color-sunset-amber)]"
                      >
                        {squad.roomCode}
                      </span>
                      <button
                        type="button"
                        onClick={copyRoomCode}
                        aria-label="Copy room code"
                        title="Copy room code"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--color-dusk-line)] hover:bg-white/5 text-xs text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)] transition-colors whitespace-nowrap"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[var(--color-sunset-amber)]" aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            Code
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={copyInviteLink}
                        aria-label="Copy invite link"
                        title="Copy shareable invite link"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--color-dusk-line)] hover:bg-white/5 text-xs text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)] transition-colors whitespace-nowrap"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[var(--color-neon-cyan)]" aria-hidden="true" />
                            Link Copied
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Invite Link
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void squad.leaveRoom()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)] px-3 py-2 rounded-lg border border-[var(--color-dusk-line)] hover:bg-white/5 transition-colors whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    Leave
                  </button>
                </div>

                {displayedError && (
                  <div
                    role="alert"
                    className="mt-4 text-xs text-[#fda4af] bg-[#f43f5e]/10 border border-[#f43f5e]/30 rounded-lg px-3 py-2.5 space-y-1"
                  >
                    {displayedErrorCode && (
                      <p
                        data-testid="room-error-code"
                        className="font-mono-tabular text-[11px] font-bold tracking-wider text-[#fb7185]"
                      >
                        {displayedErrorCode}
                      </p>
                    )}
                    <p>{displayedError}</p>
                  </div>
                )}

                <div className="mt-6 flex items-center justify-between text-xs text-[var(--color-sand-dim)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    Connected Players ({squad.members.length}/4)
                  </span>
                </div>

                <ul className="mt-3 space-y-2.5">
                  {squad.members.map((m) => {
                    const char = getCharacterById(m.character);
                    const isSelf = m.id === squad.memberId;
                    const peerState = isSelf ? null : voice.peerStatuses[m.id];
                    const statusLabel = isSelf
                      ? mic.active
                        ? mic.trackMuted
                          ? 'HW Muted'
                          : mic.muted
                            ? 'Muted'
                            : mic.level > 0.14
                              ? 'Speaking'
                              : 'Mic Live'
                        : 'Mic Off'
                      : peerState === 'failed'
                        ? 'ICE Failed'
                        : peerState === 'connecting' || peerState === 'new'
                          ? 'Linking…'
                          : m.muted
                            ? 'Muted'
                            : m.speakingLevel > 0.14
                              ? 'Speaking'
                              : peerState === 'connected'
                                ? 'Voice Live'
                                : 'Ready';
                    const statusClass =
                      peerState === 'failed' || (isSelf && mic.trackMuted)
                        ? 'text-[#fb7185]'
                        : statusLabel === 'Speaking' || statusLabel === 'Voice Live' || statusLabel === 'Mic Live'
                          ? 'text-[var(--color-neon-cyan)]'
                          : 'text-[var(--color-sand-muted)]';
                    return (
                      <li
                        key={m.id}
                        className="flex items-center justify-between gap-3 rounded-lg bg-[#120d21] border border-[var(--color-dusk-line)] px-4 py-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: char.accentColor }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[var(--color-sand-cream)] truncate">
                              {m.name} {isSelf ? '(You)' : ''}
                            </p>
                            <p className="text-xs text-[var(--color-sand-dim)]">
                              {char.name} · {char.city}
                            </p>
                          </div>
                        </div>
                        <span className={`text-xs font-mono-tabular shrink-0 ${statusClass}`}>
                          {statusLabel}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                {/* Voice controls & diagnostics */}
                <div className="mt-4 rounded-lg bg-[#120d21] border border-[var(--color-dusk-line)] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[var(--color-sand-cream)] font-medium">
                      <Headphones className="w-3.5 h-3.5 text-[var(--color-neon-cyan)]" aria-hidden="true" />
                      Voice Channel
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowVoiceDiag((v) => !v)}
                      className="text-[11px] font-mono-tabular text-[var(--color-sand-dim)] hover:text-[var(--color-sand-cream)] transition-colors"
                    >
                      {showVoiceDiag ? 'Hide Diagnostics' : 'Diagnostics'}
                    </button>
                  </div>

                  {/* Quick inline mic level bar */}
                  <div className="flex items-center gap-2.5">
                    <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden" aria-label="Microphone input level">
                      <div
                        className="h-full rounded-full transition-[width] duration-75"
                        style={{
                          width: `${mic.active && !mic.muted ? Math.min(100, Math.round(mic.level * 100)) : 0}%`,
                          backgroundColor: mic.trackMuted ? '#f43f5e' : mic.level > 0.6 ? '#f59e0b' : '#38bdf8',
                        }}
                      />
                    </div>
                    <span className="text-[11px] font-mono-tabular text-[var(--color-sand-dim)] w-10 text-right">
                      {mic.active && !mic.muted ? `${Math.round(mic.level * 100)}%` : 'OFF'}
                    </span>
                  </div>

                  {voice.autoplayBlocked && (
                    <button
                      type="button"
                      onClick={voice.unlockAudio}
                      className="w-full py-2 px-3 rounded-lg bg-[var(--color-neon-cyan)] hover:bg-[#7dd3fc] text-[#082032] font-semibold text-xs transition-colors"
                    >
                      Enable Voice Audio (Unblock Browser Autoplay)
                    </button>
                  )}

                  {(mic.error || voice.error) && (
                    <div
                      role="alert"
                      className="text-xs text-[#fda4af] bg-[#f43f5e]/10 border border-[#f43f5e]/30 rounded-lg px-3 py-2 space-y-1"
                    >
                      <p
                        data-testid="voice-error-code"
                        className="font-mono-tabular text-[11px] font-bold tracking-wider text-[#fb7185]"
                      >
                        {mic.errorCode || voice.errorCode}
                      </p>
                      <p>{mic.error || voice.error}</p>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        voice.unlockAudio();
                        if (mic.active) mic.toggleMute();
                        else void mic.startMic();
                      }}
                      className="flex-1 px-3 py-2 rounded-lg border border-[var(--color-dusk-line-strong)] hover:bg-white/5 text-[var(--color-sand-cream)] text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {mic.active && !mic.muted ? (
                        <>
                          <Mic className="w-3.5 h-3.5 text-[var(--color-neon-cyan)]" aria-hidden="true" />
                          Mic Live
                        </>
                      ) : (
                        <>
                          <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                          {mic.active ? 'Unmute Mic' : 'Enable Mic'}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        voice.unlockAudio();
                        voice.toggleDeafen();
                      }}
                      className="px-3 py-2 rounded-lg border border-[var(--color-dusk-line)] hover:bg-white/5 text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {voice.deafened ? (
                        <>
                          <VolumeX className="w-3.5 h-3.5 text-[#fb7185]" aria-hidden="true" />
                          Deafened
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5 text-[var(--color-sunset-amber)]" aria-hidden="true" />
                          Audio On
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={voice.reconnectPeers}
                      aria-label="Reconnect voice peers"
                      title="Reconnect voice"
                      className="p-2 rounded-lg border border-[var(--color-dusk-line)] hover:bg-white/5 text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)] transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {showVoiceDiag && (
                    <div className="pt-2 border-t border-[var(--color-dusk-line)] space-y-2.5 text-[11px] font-mono-tabular text-[var(--color-sand-dim)]">
                      <div className="flex items-center justify-between gap-2">
                        <span>Track: {mic.trackState}</span>
                        <span>Peers linked: {voice.connectedPeers}/{Math.max(0, squad.members.length - 1)}</span>
                      </div>
                      {mic.inputDevices.length > 1 && (
                        <select
                          aria-label="Select microphone input"
                          value={mic.selectedDeviceId || ''}
                          onChange={(e) => void mic.selectDevice(e.target.value)}
                          className="w-full rounded bg-[#1b1530] border border-[var(--color-dusk-line)] px-2 py-1 text-[11px] text-[var(--color-sand-cream)]"
                        >
                          {mic.inputDevices.map((d, i) => (
                            <option key={d.deviceId || i} value={d.deviceId}>
                              Mic: {d.label || `Input ${i + 1}`}
                            </option>
                          ))}
                        </select>
                      )}
                      {voice.outputDevices.length > 1 && (
                        <select
                          aria-label="Select speaker output"
                          value={voice.selectedOutputId || ''}
                          onChange={(e) => voice.selectOutputDevice(e.target.value)}
                          className="w-full rounded bg-[#1b1530] border border-[var(--color-dusk-line)] px-2 py-1 text-[11px] text-[var(--color-sand-cream)]"
                        >
                          {voice.outputDevices.map((d, i) => (
                            <option key={d.deviceId || i} value={d.deviceId}>
                              Output: {d.label || `Speaker ${i + 1}`}
                            </option>
                          ))}
                        </select>
                      )}
                      {voice.logs.length > 0 && (
                        <div className="max-h-24 overflow-y-auto space-y-0.5 text-[10px] bg-black/25 rounded p-2">
                          {voice.logs.slice(-6).map((entry, idx) => (
                            <p key={`${entry.at}-${idx}`} className="truncate">
                              <span className="text-[var(--color-neon-cyan)]">{entry.code}</span>{' '}
                              <span>{entry.detail}</span>
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={onPlay}
                    className="flex-1 px-5 py-2.5 rounded-lg bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] text-[#160e05] font-display text-lg font-bold tracking-wide transition-colors whitespace-nowrap"
                  >
                    Launch Squad Run
                  </button>
                </div>
              </div>

              {/* Real-time chat & callout feed */}
              <div className="flex flex-col rounded-lg bg-[#120d21] border border-[var(--color-dusk-line)] p-4 min-h-[320px]">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--color-dusk-line)]">
                  <h3 className="text-sm font-semibold text-[var(--color-sand-cream)]">
                    Squad Radio Channel
                  </h3>
                  <span className="text-xs font-mono-tabular text-[var(--color-sand-dim)]">
                    {squad.messages.length} msgs
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto max-h-56 py-3 space-y-2.5">
                  {squad.messages.map((msg) => {
                    const char = getCharacterById(msg.character);
                    return (
                      <div key={msg.id} className="text-sm leading-snug">
                        {msg.kind === 'system' ? (
                          <p className="text-xs text-[var(--color-sand-dim)]">
                            {msg.text}
                          </p>
                        ) : (
                          <p>
                            <span
                              className="font-semibold"
                              style={{ color: char.accentColor }}
                            >
                              {msg.senderName}
                            </span>{' '}
                            <span className="text-[var(--color-sand-cream)]">
                              {msg.text}
                            </span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-[var(--color-dusk-line)] space-y-2.5">
                  <div className="flex flex-wrap gap-2">
                    {QUICK_CALLOUTS.map((callout) => (
                      <button
                        key={callout}
                        type="button"
                        onClick={() => squad.sendChat(callout, 'ping')}
                        className="px-2.5 py-1 rounded-md bg-white/6 hover:bg-white/12 text-xs text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)] transition-colors whitespace-nowrap"
                      >
                        {callout}
                      </button>
                    ))}
                  </div>
                  <form onSubmit={handleChatSubmit} className="flex gap-2">
                    <label htmlFor="squad-chat-input" className="sr-only">
                      Send squad callout
                    </label>
                    <input
                      id="squad-chat-input"
                      type="text"
                      maxLength={160}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Send a callout to the squad…"
                      className="flex-1 rounded-lg bg-[var(--color-dusk-surface)] border border-[var(--color-dusk-line)] px-3.5 py-2 text-sm text-[var(--color-sand-cream)] placeholder:text-[var(--color-sand-dim)] focus:border-[var(--color-sunset-gold)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Send message"
                      className="px-3.5 py-2 rounded-lg bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] text-[#160e05] transition-colors shrink-0"
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// Keep SQUAD_CHARACTERS referenced cleanly for future quick avatar swaps
export { SQUAD_CHARACTERS };
