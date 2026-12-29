import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  Globe,
  Link2,
  Loader2,
  LogIn,
  LogOut,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  Send,
  Spade,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CharacterId,
  GameMode,
  SHOOT_FORMATS,
  ShootFormat,
  WEAPON_LIST,
  WeaponId,
  getCharacterById,
  getMaxPlayersForFormat,
} from '../shared/types';
import { normalizeRoomCode } from '../shared/roomCode';
import { CharacterAvatar } from './CharacterAvatar';
import { SquadConnectionState } from '../hooks/useSquadConnection';
import { MicMonitorState } from '../hooks/useMicMonitor';
import { VoiceChatState } from '../hooks/useVoiceChat';

export type RoomModalTab = 'friends' | 'online';

interface RoomModalProps {
  open: boolean;
  initialTab: RoomModalTab;
  selectedCharacter: CharacterId;
  currentLevelId: string;
  gameMode: GameMode;
  shootFormat: ShootFormat;
  selectedWeapon: WeaponId;
  onChangeMode: (mode: GameMode) => void;
  onChangeFormat: (fmt: ShootFormat) => void;
  onChangeWeapon: (weapon: WeaponId) => void;
  squad: SquadConnectionState;
  mic: MicMonitorState;
  voice: VoiceChatState;
  onPlay: (mode?: GameMode, fmt?: ShootFormat) => void;
  onClose: () => void;
}

export function RoomModal({
  open,
  initialTab,
  selectedCharacter,
  currentLevelId,
  gameMode,
  shootFormat,
  selectedWeapon,
  onChangeMode,
  onChangeFormat,
  onChangeWeapon,
  squad,
  mic,
  voice,
  onPlay,
  onClose,
}: RoomModalProps) {
  const [tab, setTab] = useState<RoomModalTab>(initialTab);
  const [callsign, setCallsign] = useState('Youssef');
  const [joinCode, setJoinCode] = useState('');
  const [chatText, setChatText] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showVoiceDiag, setShowVoiceDiag] = useState(false);
  const autoMatchFiredRef = useRef(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    if (!open) {
      autoMatchFiredRef.current = false;
    }
  }, [open]);

  // Pre-fill callsign from signed-in Google profile or character
  useEffect(() => {
    if (squad.user?.displayName) {
      setCallsign(squad.user.displayName.split(' ')[0].slice(0, 16));
    } else {
      const ch = getCharacterById(selectedCharacter);
      setCallsign(ch.name);
    }
  }, [selectedCharacter, squad.user]);

  // Pre-fill room code from URL invite link
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const invited = params.get('room');
    if (invited) setJoinCode(normalizeRoomCode(invited));
  }, []);

  // Auto-trigger Online Matchmaking when switching to online tab while signed in & not in a room
  useEffect(() => {
    if (!open || tab !== 'online' || squad.roomCode || !squad.user || squad.joining) return;
    if (autoMatchFiredRef.current) return;
    autoMatchFiredRef.current = true;
    void squad.findOrCreateOnlineMatch(callsign, selectedCharacter, currentLevelId, {
      gameMode,
      shootFormat,
    });
  }, [open, tab, squad, callsign, selectedCharacter, currentLevelId, gameMode, shootFormat]);

  if (!open) return null;

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    voice.unlockAudio();
    void squad.createRoom(callsign, selectedCharacter, {
      isPublic: false,
      levelId: currentLevelId,
      gameMode,
      shootFormat,
    });
  };

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    voice.unlockAudio();
    void squad.joinRoom(joinCode, callsign, selectedCharacter);
  };

  const handleStartOnlineMatch = () => {
    voice.unlockAudio();
    autoMatchFiredRef.current = true;
    void squad.findOrCreateOnlineMatch(callsign, selectedCharacter, currentLevelId, {
      gameMode,
      shootFormat,
    });
  };

  const activeMode: GameMode = squad.roomCode ? squad.roomGameMode : gameMode;
  const activeFormat: ShootFormat = squad.roomCode ? squad.roomShootFormat : shootFormat;
  const formatOptions =
    activeMode === 'shoot'
      ? SHOOT_FORMATS
      : SHOOT_FORMATS.filter((f) => f.id === '1v1' || f.id === '2v2' || f.id === '4v4');
  const maxRoomPlayers = getMaxPlayersForFormat(activeFormat);

  const handleCopyCode = async () => {
    if (!squad.roomCode) return;
    try {
      await navigator.clipboard.writeText(squad.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleCopyInviteLink = async () => {
    if (!squad.roomCode || typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', squad.roomCode);
      await navigator.clipboard.writeText(url.toString());
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSendChat = (e: FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    squad.sendChat(chatText);
    setChatText('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tab === 'online' ? 'Online Matchmaking' : 'Room with Friends'}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/78 p-4 overflow-y-auto"
    >
      <div className="w-[min(94vw,540px)] max-h-[84dvh] overflow-y-auto rounded-2xl bg-[#161029] border border-white/15 p-3.5 sm:p-4 shadow-2xl my-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 rounded-lg bg-black/30 p-1">
            <button
              type="button"
              onClick={() => setTab('friends')}
              data-testid="tab-room-friends"
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                tab === 'friends'
                  ? 'bg-[var(--color-sunset-gold)] text-[#160e05]'
                  : 'text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)]'
              }`}
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Friends
            </button>
            <button
              type="button"
              onClick={() => {
                autoMatchFiredRef.current = false;
                setTab('online');
              }}
              data-testid="tab-online-match"
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                tab === 'online'
                  ? 'bg-[var(--color-neon-cyan)] text-[#062032]'
                  : 'text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              Online
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg border border-white/10 hover:bg-white/5 text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Auth Gate */}
        {!squad.user ? (
          <div className="mt-6 text-center space-y-4">
            <h2 className="font-display text-3xl font-bold text-[var(--color-sand-cream)]">
              {tab === 'online' ? 'Online Match' : 'Room with Friends'}
            </h2>
            <p className="text-sm text-[var(--color-sand-muted)]">
              Sign in with Google to join rooms and use squad voice chat.
            </p>
            {squad.error && (
              <p className="text-xs text-[#fb7185] bg-[#f43f5e]/10 border border-[#f43f5e]/30 rounded-lg px-3 py-2">
                {squad.error}
              </p>
            )}
            <button
              type="button"
              onClick={() => void squad.signIn()}
              data-testid="modal-google-signin"
              className="w-full py-3 rounded-xl bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] text-[#160e05] font-display text-xl font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              Sign in with Google
            </button>
          </div>
        ) : squad.roomCode ? (
          /* Active Room View */
          <div className="mt-5 space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-black/30 border border-white/10 p-3.5">
              <div>
                <p className="text-[10px] font-mono-tabular uppercase tracking-wider text-[var(--color-sand-dim)]">
                  {squad.isPublicRoom ? 'Online Match Room' : 'Private Room Code'}
                </p>
                <p
                  data-testid="active-room-code"
                  className="font-mono-tabular text-3xl font-extrabold tracking-[0.18em] text-[var(--color-sunset-gold)]"
                >
                  {squad.roomCode}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  title="Copy code"
                  className="p-2 rounded-lg border border-white/10 hover:bg-white/10 text-[var(--color-sand-cream)]"
                >
                  {copiedCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyInviteLink()}
                  title="Copy invite link"
                  className="p-2 rounded-lg border border-white/10 hover:bg-white/10 text-[var(--color-sand-cream)]"
                >
                  {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <Link2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => void squad.leaveRoom()}
                  title="Leave room"
                  className="px-2.5 py-2 rounded-lg border border-[#f43f5e]/40 text-xs font-semibold text-[#fb7185] hover:bg-[#f43f5e]/10"
                >
                  Leave
                </button>
              </div>
            </div>

            {/* Mode & Format Selector inside active room */}
            <div className="space-y-2 rounded-xl bg-black/25 border border-white/10 p-3">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const nextFmt = activeFormat === 'ffa' ? '2v2' : activeFormat;
                    onChangeMode('ronda');
                    if (activeFormat === 'ffa') onChangeFormat('2v2');
                    squad.setRoomModeAndFormat('ronda', nextFmt);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                    activeMode === 'ronda'
                      ? 'bg-[#f59e0b] text-[#160e05]'
                      : 'bg-white/5 text-[var(--color-sand-muted)] hover:text-white'
                  }`}
                >
                  <Spade className="w-3.5 h-3.5" />
                  RONDA
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeMode('shoot');
                    squad.setRoomModeAndFormat('shoot', activeFormat);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                    activeMode === 'shoot'
                      ? 'bg-[#ef4444] text-white'
                      : 'bg-white/5 text-[var(--color-sand-muted)] hover:text-white'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  Roomshot
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextFmt = activeFormat === 'ffa' ? '2v2' : activeFormat;
                    onChangeMode('parkour');
                    if (activeFormat === 'ffa') onChangeFormat('2v2');
                    squad.setRoomModeAndFormat('parkour', nextFmt);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    activeMode === 'parkour'
                      ? 'bg-[#0ea5e9] text-[#041421]'
                      : 'bg-white/5 text-[var(--color-sand-muted)] hover:text-white'
                  }`}
                >
                  Parkour
                </button>
              </div>
              <div className={`grid ${activeMode === 'shoot' ? 'grid-cols-4' : 'grid-cols-3'} gap-1.5 pt-1`}>
                {formatOptions.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`room-active-format-${f.id}`}
                    onClick={() => {
                      onChangeFormat(f.id);
                      squad.setRoomModeAndFormat(activeMode, f.id);
                    }}
                    className={`py-1.5 rounded-lg border text-[11px] font-mono-tabular font-bold transition-colors ${
                      activeFormat === f.id
                        ? 'bg-[var(--color-neon-cyan)]/20 border-[var(--color-neon-cyan)] text-[var(--color-neon-cyan)]'
                        : 'bg-black/25 border-white/10 text-[var(--color-sand-muted)] hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Roster */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[var(--color-sand-dim)]">
                <span>
                  {activeMode === 'shoot'
                    ? `Fighters (${squad.members.length}/${maxRoomPlayers})`
                    : `Squad (${squad.members.length}/${maxRoomPlayers})`}
                </span>
                {squad.isPublicRoom && squad.members.length < 2 && (
                  <span className="text-[var(--color-neon-cyan)] inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Waiting for players…
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {squad.members.map((m) => {
                  const ch = getCharacterById(m.character);
                  return (
                    <div
                      key={m.id}
                      className="rounded-lg bg-black/25 border border-white/10 px-3 py-2 flex items-center gap-2"
                    >
                      <CharacterAvatar character={m.character} size={34} />
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block text-xs font-semibold text-[var(--color-sand-cream)] truncate">
                          {m.name}
                        </span>
                        <span className="block text-[9px] font-bold uppercase tracking-wide" style={{ color: ch.accentColor }}>
                          {ch.name}
                        </span>
                      </span>
                      {activeMode === 'shoot' && m.team && (
                        <span
                          className={`text-[9px] font-mono-tabular font-bold px-1.5 py-0.5 rounded ${
                            m.team === 'A'
                              ? 'bg-[#38bdf8]/20 text-[#38bdf8]'
                              : m.team === 'B'
                                ? 'bg-[#f43f5e]/20 text-[#fb7185]'
                                : 'bg-[#f59e0b]/20 text-[#fbbf24]'
                          }`}
                        >
                          {m.team === 'ffa' ? 'FFA' : m.team}
                        </span>
                      )}
                      {m.muted ? (
                        <MicOff className="w-3 h-3 text-[var(--color-sand-dim)] shrink-0" />
                      ) : (
                        <Mic
                          className={`w-3 h-3 shrink-0 ${
                            m.speakingLevel > 0.14 ? 'text-[var(--color-neon-cyan)]' : 'text-emerald-400'
                          }`}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Voice Controls */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  try {
                    voice.unlockAudio();
                    if (mic.active) mic.toggleMute();
                    else void mic.startMic().catch(() => {});
                  } catch {
                    // never throw from voice click handler
                  }
                }}
                className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                  mic.active && !mic.muted
                    ? 'bg-[var(--color-neon-cyan)]/15 border-[var(--color-neon-cyan)]/50 text-[var(--color-neon-cyan)]'
                    : 'bg-white/5 border-white/10 text-[var(--color-sand-cream)]'
                }`}
              >
                {mic.active && !mic.muted ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                {mic.active ? (mic.muted ? 'Mic Muted' : 'Mic Live') : 'Enable Mic'}
              </button>
              <button
                type="button"
                onClick={() => {
                  voice.unlockAudio();
                  voice.toggleDeafen();
                }}
                className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                  voice.deafened
                    ? 'bg-[#f43f5e]/15 border-[#f43f5e]/40 text-[#fb7185]'
                    : 'bg-white/5 border-white/10 text-[var(--color-sand-cream)]'
                }`}
              >
                {voice.deafened ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                {voice.deafened ? 'Deafened' : 'Audio On'}
              </button>
              <button
                type="button"
                onClick={() => setShowVoiceDiag((v) => !v)}
                className="px-2.5 py-2 rounded-lg text-[11px] font-mono-tabular text-[var(--color-sand-dim)] hover:text-[var(--color-sand-cream)] border border-white/10"
              >
                Mic Check
              </button>
              {voice.errorCode === 'ICE_FAILED' && (
                <button
                  type="button"
                  onClick={() => voice.reconnectPeers()}
                  className="px-2.5 py-2 rounded-lg text-xs font-semibold bg-[#f43f5e]/20 text-[#fb7185] inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry
                </button>
              )}
            </div>

            {showVoiceDiag && (
              <div className="rounded-lg bg-black/35 border border-white/10 p-3 space-y-2 text-[11px] font-mono-tabular">
                <div className="flex items-center justify-between text-[var(--color-sand-muted)]">
                  <span>Level</span>
                  <span className="text-[var(--color-neon-cyan)]">{Math.round(mic.level * 100)}%</span>
                </div>
                <div className="h-1.5 w-full rounded bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[var(--color-neon-cyan)] transition-all duration-75"
                    style={{ width: `${Math.min(100, Math.round(mic.level * 100))}%` }}
                  />
                </div>
                {(mic.errorCode || voice.errorCode) && (
                  <p className="text-[#fb7185]">
                    {mic.errorCode || voice.errorCode}: {mic.error || voice.error}
                  </p>
                )}
              </div>
            )}

            {/* Compact Chat */}
            <div className="rounded-xl bg-black/25 border border-white/10 p-2.5 space-y-2">
              <div className="max-h-24 overflow-y-auto space-y-1 text-xs pr-1">
                {squad.messages.slice(-6).map((msg) => (
                  <p key={msg.id} className={msg.kind === 'system' ? 'text-[var(--color-sand-dim)] italic' : 'text-[var(--color-sand-cream)]'}>
                    {msg.kind !== 'system' && (
                      <span className="font-semibold text-[var(--color-sunset-amber)] mr-1.5">{msg.senderName}:</span>
                    )}
                    {msg.text}
                  </p>
                ))}
              </div>
              <form onSubmit={handleSendChat} className="flex gap-1.5">
                <input
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Say something..."
                  maxLength={120}
                  className="flex-1 rounded-lg bg-black/40 border border-white/10 px-2.5 py-1.5 text-xs text-[var(--color-sand-cream)] focus:outline-none focus:border-[var(--color-neon-cyan)]"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[var(--color-sand-cream)]"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onPlay(activeMode, activeFormat);
              }}
              className="w-full py-3 rounded-xl bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] text-[#160e05] font-display text-xl font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              {activeMode === 'ronda'
                ? `Start ${activeFormat.toUpperCase()} RONDA`
                : activeMode === 'shoot'
                  ? `Enter ${activeFormat.toUpperCase()} Arena`
                  : `Start ${activeFormat.toUpperCase()} Parkour`}
            </button>
          </div>
        ) : tab === 'online' ? (
          /* Online Match Searching State */
          <div className="mt-6 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-full bg-[var(--color-neon-cyan)]/15 border border-[var(--color-neon-cyan)]/40 flex items-center justify-center">
              <Loader2 className={`w-6 h-6 text-[var(--color-neon-cyan)] ${squad.joining ? 'animate-spin' : ''}`} />
            </div>
            <div>
              <h2 className="font-display text-3xl font-bold text-[var(--color-sand-cream)]">
                Online Match
              </h2>
              <p className="mt-1 text-sm text-[var(--color-sand-muted)]">
                {squad.joinStatus || 'Find open players automatically and drop in together.'}
              </p>
            </div>
            {squad.error && (
              <p className="text-xs text-[#fb7185] bg-[#f43f5e]/10 border border-[#f43f5e]/30 rounded-lg px-3 py-2">
                {squad.error}
              </p>
            )}
            <button
              type="button"
              onClick={handleStartOnlineMatch}
              disabled={squad.joining}
              className="w-full py-3 rounded-xl bg-[var(--color-neon-cyan)] text-[#062032] font-display text-xl font-bold disabled:opacity-60"
            >
              {squad.joining ? 'Matching…' : 'Find Match'}
            </button>
          </div>
        ) : (
          /* Private Friends Create / Join Form */
          <div className="mt-5 space-y-5">
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-sand-dim)]">
              <span className="truncate">{squad.user.email}</span>
              <button
                type="button"
                onClick={() => void squad.signOut()}
                className="inline-flex items-center gap-1 text-[var(--color-sand-muted)] hover:text-[var(--color-sand-cream)] shrink-0"
              >
                <LogOut className="w-3 h-3" />
                Sign out
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--color-sand-dim)]">
                Callsign
              </label>
              <input
                value={callsign}
                onChange={(e) => setCallsign(e.target.value)}
                maxLength={24}
                className="mt-1 w-full rounded-lg bg-black/35 border border-white/15 px-3 py-2 text-sm text-[var(--color-sand-cream)] focus:outline-none focus:border-[var(--color-sunset-gold)]"
              />
            </div>

            {/* Mode & Format picker before creating room */}
            <div className="space-y-2.5 rounded-xl bg-black/25 border border-white/10 p-3">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  data-testid="room-mode-ronda"
                  onClick={() => {
                    onChangeMode('ronda');
                    if (shootFormat === 'ffa') onChangeFormat('2v2');
                  }}
                  className={`py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                    gameMode === 'ronda'
                      ? 'bg-[#f59e0b] text-[#160e05]'
                      : 'bg-white/5 text-[var(--color-sand-muted)] hover:text-white'
                  }`}
                >
                  <Spade className="w-3.5 h-3.5" />
                  RONDA
                </button>
                <button
                  type="button"
                  data-testid="room-mode-shoot"
                  onClick={() => onChangeMode('shoot')}
                  className={`py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                    gameMode === 'shoot'
                      ? 'bg-[#ef4444] text-white'
                      : 'bg-white/5 text-[var(--color-sand-muted)] hover:text-white'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  Roomshot
                </button>
                <button
                  type="button"
                  data-testid="room-mode-parkour"
                  onClick={() => {
                    onChangeMode('parkour');
                    if (shootFormat === 'ffa') onChangeFormat('2v2');
                  }}
                  className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                    gameMode === 'parkour'
                      ? 'bg-[#0ea5e9] text-[#041421]'
                      : 'bg-white/5 text-[var(--color-sand-muted)] hover:text-white'
                  }`}
                >
                  Parkour
                </button>
              </div>
              <div className={`grid ${gameMode === 'shoot' ? 'grid-cols-4' : 'grid-cols-3'} gap-1.5`}>
                {(gameMode === 'shoot'
                  ? SHOOT_FORMATS
                  : SHOOT_FORMATS.filter((f) => f.id === '1v1' || f.id === '2v2' || f.id === '4v4')
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`room-format-${f.id}`}
                    onClick={() => onChangeFormat(f.id)}
                    className={`py-1.5 rounded-lg border text-center transition-colors ${
                      shootFormat === f.id
                        ? 'bg-[var(--color-neon-cyan)]/20 border-[var(--color-neon-cyan)] text-[var(--color-neon-cyan)]'
                        : 'bg-black/25 border-white/10 text-[var(--color-sand-muted)]'
                    }`}
                  >
                    <span className="block font-mono-tabular text-xs font-bold">{f.label}</span>
                    <span className="block text-[9px] opacity-75">{f.subtitle}</span>
                  </button>
                ))}
              </div>
              {gameMode === 'shoot' && (
                <div className="grid grid-cols-3 gap-1.5">
                  {WEAPON_LIST.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onChangeWeapon(w.id)}
                      className={`py-1.5 rounded-lg border text-[11px] font-display font-bold transition-colors ${
                        selectedWeapon === w.id
                          ? 'bg-white/15 border-[var(--color-sunset-gold)] text-white'
                          : 'bg-black/25 border-white/10 text-[var(--color-sand-muted)]'
                      }`}
                    >
                      {w.shortName}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {squad.error && (
              <p className="text-xs text-[#fb7185] bg-[#f43f5e]/10 border border-[#f43f5e]/30 rounded-lg px-3 py-2">
                {squad.error}
              </p>
            )}

            <form onSubmit={handleCreate}>
              <button
                type="submit"
                disabled={squad.joining}
                data-testid="create-private-room"
                className="w-full py-3 rounded-xl bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] text-[#160e05] font-display text-xl font-bold disabled:opacity-60 transition-colors"
              >
                {squad.joining
                  ? squad.joinStatus || 'Creating…'
                  : `Create ${shootFormat.toUpperCase()} ${
                      gameMode === 'ronda' ? 'RONDA' : gameMode === 'shoot' ? 'Roomshot' : 'Parkour'
                    } Room`}
              </button>
            </form>

            <div className="border-t border-white/10 pt-4">
              <form onSubmit={handleJoin} className="flex gap-2">
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                  placeholder="Room code (e.g. K7M2)"
                  maxLength={6}
                  data-testid="join-room-code-input"
                  className="flex-1 rounded-xl bg-black/35 border border-white/15 px-3 py-2.5 font-mono-tabular text-sm tracking-widest uppercase text-[var(--color-sand-cream)] focus:outline-none focus:border-[var(--color-neon-cyan)]"
                />
                <button
                  type="submit"
                  disabled={squad.joining || !joinCode.trim()}
                  data-testid="join-room-submit"
                  className="px-5 py-2.5 rounded-xl bg-[var(--color-neon-cyan)] text-[#062032] font-bold text-sm disabled:opacity-50"
                >
                  Join
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
