import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  Lock,
  Play,
  Plus,
  Send,
  Unlock,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { type RondaMatchMode } from '../game/rondaEngine';
import {
  PUBLIC_RONDA_ROOMS,
  type RondaRoom,
  addBotToRondaRoom,
  createLocalRondaRoom,
  fillRondaRoomWithBots,
  getMaxPlayersForRondaMode,
} from '../game/rondaRoomStore';
import {
  rondaSync,
  type RondaLaunchPayload,
  type RondaSyncPeer,
  type RondaSyncSeat,
} from '../game/rondaSync';
import { randomSeed } from '../lib/supabase';

interface RondaRoomHubProps {
  open: boolean;
  playerName: string;
  playerLevel: number;
  coins: number;
  initialRoom?: RondaRoom | null;
  onStartMatch: (room: RondaRoom) => void;
  onRoomChange: (room: RondaRoom | null) => void;
  onClose: () => void;
}

const MATCH_MODES: Array<{ id: RondaMatchMode; label: string; desc: string }> = [
  { id: '1v1', label: '1v1', desc: 'Duel' },
  { id: '2v2', label: '2v2', desc: '4 Players' },
  { id: '4v4', label: '4v4', desc: '8 Players' },
  { id: 'quick', label: 'Quick', desc: 'Fast 15 pts' },
];

const SCORE_OPTIONS = [15, 21, 31, 41];

export function RondaRoomHub({
  open,
  playerName,
  playerLevel,
  coins,
  initialRoom = null,
  onStartMatch,
  onRoomChange,
  onClose,
}: RondaRoomHubProps) {
  const [tab, setTab] = useState<'browse' | 'create' | 'lobby'>(initialRoom ? 'lobby' : 'browse');
  const [publicRooms, setPublicRooms] = useState<RondaRoom[]>(PUBLIC_RONDA_ROOMS);
  const [activeRoom, setActiveRoom] = useState<RondaRoom | null>(initialRoom);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Create form state
  const [roomName, setRoomName] = useState('');
  const [mode, setMode] = useState<RondaMatchMode>('1v1');
  const [isPublic, setIsPublic] = useState(true);
  const [targetScore, setTargetScore] = useState(21);
  const [chatText, setChatText] = useState('');

  useEffect(() => {
    if (open && initialRoom) {
      setActiveRoom(initialRoom);
      setTab('lobby');
    } else if (open && !initialRoom) {
      setActiveRoom(null);
      setTab('browse');
    }
  }, [open, initialRoom]);

  // --- Supabase Presence sync: real friends in the same room replace fake seats ---
  const [syncPeers, setSyncPeers] = useState<RondaSyncPeer[]>([]);
  // Deterministic host election: smallest peerId wins on EVERY client (same
  // presence set -> same host), immune to phone clock skew that made both
  // players think they were host and launch two different games.
  const syncHostId = [...syncPeers.map((p) => p.id), rondaSync.peerId].reduce(
    (best, id) => (id < best ? id : best),
    rondaSync.peerId
  );
  const acceptedLaunchAtRef = useRef<number>(0);
  const activeRoomRef = useRef<RondaRoom | null>(null);
  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  function startSyncedRoom(room: RondaRoom, launch: RondaLaunchPayload) {
    // Ignore re-delivered copies of the same launch (launch-request resends).
    if (launch.launchedAt && launch.launchedAt === acceptedLaunchAtRef.current) return;
    // If we are not seated in this launch, entering would put us in the
    // wrong seat (seat 0) and split the game — stay in the lobby instead.
    if (!launch.seats.some((seat) => seat.id === rondaSync.peerId)) return;
    acceptedLaunchAtRef.current = launch.launchedAt ?? 0;
    const mode = (
      ['1v1', '2v2', '4v4', 'quick'].includes(launch.mode) ? launch.mode : room.mode
    ) as RondaMatchMode;
    const players = launch.seats.map((seat, i) => ({
      id: seat.id,
      name: seat.name,
      isHost: i === 0,
      isBot: seat.isBot,
      ready: true,
      team: (i % 2 === 0 ? 0 : 1) as 0 | 1,
      level: 80,
    }));
    const synced: RondaRoom = {
      ...room,
      mode,
      targetScore: launch.targetScore || room.targetScore,
      players,
      syncSeed: launch.seed,
      syncSeats: launch.seats,
    };
    setActiveRoom(synced);
    onRoomChange(synced);
    onStartMatch(synced);
  }

  function buildSyncSeats(room: RondaRoom, peers: RondaSyncPeer[]): RondaSyncSeat[] {
    const seats: RondaSyncSeat[] = peers.map((p) => ({
      id: p.id,
      name: p.id === rondaSync.peerId ? playerName : p.name,
      isBot: false,
    }));
    if (!seats.some((seat) => seat.id === rondaSync.peerId)) {
      seats.unshift({ id: rondaSync.peerId, name: playerName, isBot: false });
    }
    const botNames = ['Amine', 'Salma', 'Mehdi', 'Kenza', 'Hamza', 'Lina', 'Yassine', 'Nadia'];
    let bi = 0;
    while (seats.length < room.maxPlayers && bi < botNames.length) {
      const name = botNames[bi];
      bi += 1;
      if (!seats.some((s) => s.name === name)) seats.push({ id: `bot-${name}`, name, isBot: true });
    }
    return seats.slice(0, room.maxPlayers);
  }

  const activeRoomCode = activeRoom?.code ?? null;
  useEffect(() => {
    if (!open || !activeRoomCode) return;
    void rondaSync.connect(activeRoomCode, playerName);
    const unsubPeers = rondaSync.onPeers(setSyncPeers);
    const unsubLaunch = rondaSync.onLaunch((launch) => {
      const room = activeRoomRef.current;
      if (room) startSyncedRoom(room, launch);
    });
    const launchReqTimer = setTimeout(() => rondaSync.send('launch-request', {}), 700);
    const unsubMsg = rondaSync.onMessage((msg) => {
      if (msg.type !== 'chat' || !msg.message || typeof msg.message !== 'object') return;
      const m = msg.message as RondaRoom['messages'][number];
      setActiveRoom((prev) => {
        if (!prev) return prev;
        const next = { ...prev, messages: [...prev.messages, m].slice(-30) };
        onRoomChange(next);
        return next;
      });
    });
    return () => {
      clearTimeout(launchReqTimer);
      unsubPeers();
      unsubLaunch();
      unsubMsg();
    };
  }, [open, activeRoomCode, playerName, onRoomChange]);

  if (!open) return null;

  const commitRoom = (next: RondaRoom | null) => {
    setActiveRoom(next);
    onRoomChange(next);
  };

  const handleCreate = () => {
    const created = createLocalRondaRoom({
      hostName: playerName,
      hostLevel: playerLevel,
      mode,
      isPublic,
      entryCoins: 0,
      targetScore,
      roomName,
    });
    commitRoom(created);
    if (isPublic) setPublicRooms((prev) => [created, ...prev]);
    setTab('lobby');
  };

  const handleJoinRoom = (room: RondaRoom) => {
    setJoinError(null);
    const alreadyIn = room.players.some((p) => p.id === 'local-host');
    const joined: RondaRoom = alreadyIn
      ? room
      : {
          ...room,
          players: [
            ...room.players.slice(0, room.maxPlayers - 1),
            {
              id: 'local-host',
              name: playerName,
              isHost: false,
              isBot: false,
              ready: true,
              team: room.players.filter((p) => p.team === 0).length <= room.players.filter((p) => p.team === 1).length ? 0 : 1,
              level: playerLevel,
            },
          ],
          messages: [
            ...room.messages,
            { id: `join-${Date.now()}`, sender: 'RONDA', text: `${playerName} joined the room.`, ts: Date.now() },
          ].slice(-30),
        };
    commitRoom(joined);
    setTab('lobby');
  };

  const handleJoinByCode = () => {
    const normalized = joinCode.trim().toUpperCase();
    if (normalized.length < 4) {
      setJoinError('Enter a valid 4–6 character room code.');
      return;
    }
    const found = publicRooms.find((r) => r.code.toUpperCase() === normalized);
    if (found) {
      handleJoinRoom(found);
      return;
    }
    // Smart fallback: spin up a live simulated private RONDA room matching that code
    const fallback: RondaRoom = {
      ...createLocalRondaRoom({
        hostName: playerName,
        hostLevel: playerLevel,
        mode: '1v1',
        isPublic: false,
        entryCoins: 0,
        targetScore: 21,
        roomName: `RONDA · ${normalized}`,
      }),
      code: normalized,
    };
    // No bot yet: Supabase Presence shows the real friends who join this code.
    // Bots only fill empty seats when the host launches the match.
    commitRoom(fallback);
    setJoinError(null);
    setTab('lobby');
  };

  const handleCopyCode = () => {
    if (!activeRoom) return;
    navigator.clipboard?.writeText(activeRoom.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleSendChat = () => {
    if (!activeRoom || !chatText.trim()) return;
    const message = {
      id: `c-${Date.now()}`,
      sender: playerName,
      text: chatText.trim().slice(0, 120),
      ts: Date.now(),
    };
    const updated: RondaRoom = {
      ...activeRoom,
      messages: [...activeRoom.messages, message].slice(-30),
    };
    commitRoom(updated);
    rondaSync.send('chat', { message });
    setChatText('');
  };

  const handleToggleReady = () => {
    if (!activeRoom) return;
    commitRoom({
      ...activeRoom,
      players: activeRoom.players.map((p) =>
        p.id === 'local-host' ? { ...p, ready: !p.ready } : p
      ),
    });
  };

  const handleAddBot = () => {
    if (!activeRoom) return;
    commitRoom(addBotToRondaRoom(activeRoom));
  };

  const handleKick = (id: string) => {
    if (!activeRoom) return;
    commitRoom({
      ...activeRoom,
      players: activeRoom.players.filter((p) => p.id !== id),
    });
  };

  const handleLaunchFromLobby = () => {
    if (!activeRoom) return;
    // Synced multiplayer: only the host (earliest presence) launches, and the
    // launch carries a shared seed + seat list so every client deals the
    // same deck and sees the same game at the same moment. Whenever we are
    // connected to the room channel we ALWAYS launch synced — even if our
    // presence list has not caught up yet (friends actually in the channel
    // still receive the broadcast and join the same game).
    if (rondaSync.isConnected) {
      if (syncPeers.length > 1 && syncHostId !== rondaSync.peerId) {
        setJoinError('Only the room host can start — waiting for host to start…');
        return;
      }
      const launch: RondaLaunchPayload = {
        seed: randomSeed(),
        seats: buildSyncSeats(activeRoom, syncPeers),
        mode: activeRoom.mode,
        targetScore: activeRoom.targetScore,
        launchedAt: Date.now(),
      };
      rondaSync.send('launch', { ...launch });
      rondaSync.lastLaunch = { ...launch, from: rondaSync.peerId };
      startSyncedRoom(activeRoom, launch);
      return;
    }
    const filled = fillRondaRoomWithBots(activeRoom);
    commitRoom(filled);
    onStartMatch(filled);
  };

  const displayPlayers = !activeRoom
    ? []
    : syncPeers.length > 0
      ? [
          ...syncPeers.map((p, i) => ({
            id: p.id,
            name: p.id === rondaSync.peerId ? playerName : p.name,
            isHost: p.id === syncHostId,
            isBot: false,
            ready: true,
            team: (i % 2 === 0 ? 0 : 1) as 0 | 1,
            level: playerLevel,
          })),
          ...activeRoom.players.filter((p) => p.isBot),
        ].slice(0, activeRoom.maxPlayers)
      : activeRoom.players;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="RONDA Multiplayer Room"
      data-testid="ronda-room-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060913]/82 backdrop-blur-sm p-2 @container"
    >
      <div className="w-[min(94%,700px)] max-h-[92%] flex flex-col rounded-2xl bg-[#10182b] border border-[#f97316]/40 shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden text-[var(--color-sand-cream)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-[#0a1020] border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-2xl sm:text-3xl font-black tracking-wide bg-gradient-to-r from-[#fbbf24] to-[#f97316] bg-clip-text text-transparent">
              RONDA
            </span>
            <span className="text-xs text-[var(--color-sand-muted)] hidden sm:inline">
              Multiplayer Card Room
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {(['browse', 'create'] as const).map((t) => (
              <button
                key={t}
                type="button"
                data-testid={`ronda-tab-${t}`}
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  tab === t
                    ? 'bg-gradient-to-r from-[#f59e0b] to-[#f97316] text-[#160e05]'
                    : 'bg-white/8 text-[var(--color-sand-muted)] hover:text-white'
                }`}
              >
                {t === 'browse' ? 'Browse Rooms' : 'Create Room'}
              </button>
            ))}
            {activeRoom && (
              <button
                type="button"
                onClick={() => setTab('lobby')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  tab === 'lobby'
                    ? 'bg-[#38bdf8] text-[#062032]'
                    : 'bg-[#38bdf8]/15 text-[#38bdf8] border border-[#38bdf8]/35'
                }`}
              >
                Room {activeRoom.code}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close RONDA room"
              className="ml-1 w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {tab === 'browse' && (
            <>
              {/* Join by Room Code */}
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-xl bg-[#0a1020]/90 border border-white/12 p-3">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase().slice(0, 6));
                    setJoinError(null);
                  }}
                  placeholder="Enter RONDA room code (e.g. RND77K)"
                  className="flex-1 min-w-[180px] bg-transparent px-3 py-2 text-sm font-mono-tabular text-white placeholder:text-[var(--color-sand-dim)] focus:outline-none"
                />
                <button
                  type="button"
                  data-testid="ronda-join-code-btn"
                  onClick={handleJoinByCode}
                  className="px-4 py-2 rounded-lg bg-[#38bdf8] hover:bg-[#7dd3fc] text-[#062032] text-xs font-extrabold whitespace-nowrap"
                >
                  Join Code
                </button>
                <button
                  type="button"
                  data-testid="ronda-quick-play-btn"
                  onClick={() => {
                    const quick = fillRondaRoomWithBots(
                      createLocalRondaRoom({
                        hostName: playerName,
                        hostLevel: playerLevel,
                        mode: 'quick',
                        isPublic: false,
                        entryCoins: 0,
                        targetScore: 15,
                        roomName: 'RONDA Quick Match',
                      })
                    );
                    onStartMatch(quick);
                  }}
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#f97316] to-[#dc2626] text-white text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Quick Start
                </button>
              </div>
              {joinError && <p className="text-xs text-[#fb7185]">{joinError}</p>}

              {/* Public Rooms List */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-sand-muted)]">
                  Active Public RONDA Rooms ({publicRooms.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {publicRooms.map((rm) => (
                    <div
                      key={rm.code}
                      className="rounded-xl bg-[#0c1426] border border-white/12 hover:border-[#f59e0b]/45 p-3.5 flex flex-col justify-between gap-3 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-display text-lg font-extrabold text-white leading-tight">
                            {rm.name}
                          </h3>
                          <p className="text-[11px] text-[var(--color-sand-muted)] font-mono-tabular">
                            {rm.mode.toUpperCase()} · {rm.targetScore} pts · {rm.code}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-mono-tabular font-bold text-[#fde047]">
                          {rm.mode.toUpperCase()}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-neon-cyan)] font-mono-tabular">
                          <Users className="w-3.5 h-3.5" />
                          {rm.players.length}/{rm.maxPlayers} players
                        </span>
                        <button
                          type="button"
                          onClick={() => handleJoinRoom(rm)}
                          className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#f59e0b] to-[#f97316] text-[#160e05] text-xs font-extrabold whitespace-nowrap"
                        >
                          Join RONDA
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'create' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--color-sand-muted)] mb-1">
                  Room Title
                </label>
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value.slice(0, 32))}
                  placeholder="RONDA Rooftop Table"
                  className="w-full rounded-xl bg-[#0a1020] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-[var(--color-sand-dim)] focus:outline-none focus:border-[#f59e0b]"
                />
              </div>

              <div>
                <p className="text-xs font-semibold text-[var(--color-sand-muted)] mb-1.5">
                  Match Type
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MATCH_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setMode(m.id);
                        if (m.id === 'quick') setTargetScore(15);
                      }}
                      className={`p-2.5 rounded-xl border text-center transition-colors ${
                        mode === m.id
                          ? 'bg-[#f59e0b]/20 border-[#fbbf24] text-white'
                          : 'bg-[#0a1020] border-white/12 text-[var(--color-sand-muted)] hover:text-white'
                      }`}
                    >
                      <span className="block font-display text-lg font-extrabold leading-tight">
                        {m.label}
                      </span>
                      <span className="block text-[10px] opacity-80">
                        {m.desc} · {getMaxPlayersForRondaMode(m.id)}p
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#0a1020] border border-white/12 p-3">
                  <p className="text-[11px] font-semibold text-[var(--color-sand-muted)] mb-2">
                    Privacy
                  </p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsPublic(true)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 ${
                        isPublic ? 'bg-[#38bdf8] text-[#062032]' : 'bg-white/8 text-[var(--color-sand-muted)]'
                      }`}
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      Public
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPublic(false)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 ${
                        !isPublic ? 'bg-[#f59e0b] text-[#160e05]' : 'bg-white/8 text-[var(--color-sand-muted)]'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Private
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-[#0a1020] border border-white/12 p-3">
                  <p className="text-[11px] font-semibold text-[var(--color-sand-muted)] mb-2">
                    Score Limit
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {SCORE_OPTIONS.map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setTargetScore(sc)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono-tabular font-bold ${
                          targetScore === sc
                            ? 'bg-[#38bdf8] text-[#062032]'
                            : 'bg-white/8 text-[var(--color-sand-muted)]'
                        }`}
                      >
                        {sc}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                data-testid="ronda-create-submit"
                onClick={handleCreate}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#dc2626] hover:from-[#fb923c] hover:to-[#ef4444] text-white font-display text-2xl font-black tracking-wide shadow-lg border border-[#fde68a]/40"
              >
                Create RONDA Room
              </button>
            </div>
          )}

          {tab === 'lobby' && activeRoom && (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              {/* Seated Players */}
              <div className="md:col-span-3 space-y-3">
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0a1020] border border-white/12 px-3.5 py-2.5">
                  <div>
                    <h3 className="font-display text-xl font-black text-white leading-none">
                      {activeRoom.name}
                    </h3>
                    <p className="text-[11px] text-[var(--color-sand-muted)] font-mono-tabular mt-0.5">
                      {activeRoom.mode.toUpperCase()} · {activeRoom.targetScore} pts ·{' '}
                      {activeRoom.isPublic ? 'Public' : 'Private'}
                      {syncPeers.length > 1
                        ? ` · ${syncPeers.length} players connected`
                        : ' · Share the code — waiting for friends…'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="px-3 py-1.5 rounded-lg bg-[#38bdf8]/15 border border-[#38bdf8]/40 text-[#38bdf8] text-xs font-mono-tabular font-bold inline-flex items-center gap-1.5"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {activeRoom.code}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {Array.from({ length: activeRoom.maxPlayers }, (_, idx) => {
                    const seat = displayPlayers[idx];
                    if (!seat) {
                      return (
                        <button
                          key={`empty-${idx}`}
                          type="button"
                          onClick={handleAddBot}
                          className="rounded-xl border border-dashed border-white/20 hover:border-[#fbbf24]/60 bg-black/20 p-4 flex flex-col items-center justify-center gap-1 text-[var(--color-sand-muted)] hover:text-[#fde047] transition-colors min-h-[86px]"
                        >
                          <Plus className="w-5 h-5" />
                          <span className="text-xs font-semibold">Add AI Bot</span>
                        </button>
                      );
                    }
                    return (
                      <div
                        key={seat.id}
                        className="rounded-xl bg-[#0c1426] border border-white/15 p-3 flex items-center justify-between gap-2 min-h-[86px]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {seat.isHost && <Crown className="w-3.5 h-3.5 text-[#fbbf24] shrink-0" />}
                            {seat.isBot && <Bot className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />}
                            <span className="font-bold text-sm text-white truncate">{seat.name}</span>
                          </div>
                          <p className="text-[11px] font-mono-tabular text-[var(--color-sand-muted)]">
                            {seat.team === 0 ? 'Team A' : 'Team B'}
                          </p>
                          <span
                            className={`text-[10px] font-bold uppercase ${
                              seat.ready ? 'text-[#22c55e]' : 'text-[var(--color-sunset-amber)]'
                            }`}
                          >
                            {seat.ready ? 'Ready' : 'Not Ready'}
                          </span>
                        </div>

                        {!seat.isHost && (
                          <button
                            type="button"
                            onClick={() => handleKick(seat.id)}
                            aria-label={`Kick ${seat.name}`}
                            className="p-1.5 rounded-lg bg-white/8 hover:bg-[#f43f5e]/25 text-[var(--color-sand-muted)] hover:text-[#fb7185]"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleReady}
                    className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-bold whitespace-nowrap"
                  >
                    Toggle Ready
                  </button>
                  <button
                    type="button"
                    data-testid="ronda-start-game-btn"
                    disabled={syncPeers.length > 1 && syncHostId !== rondaSync.peerId}
                    onClick={handleLaunchFromLobby}
                    className="flex-1 py-2.5 px-5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#dc2626] hover:from-[#fb923c] hover:to-[#ef4444] text-white font-display text-xl font-black tracking-wide inline-flex items-center justify-center gap-2 shadow-lg border border-[#fde68a]/40 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    {syncPeers.length > 1 && syncHostId !== rondaSync.peerId
                      ? 'Waiting for host…'
                      : 'Start RONDA Game'}
                  </button>
                </div>
              </div>

              {/* Room Chat */}
              <div className="md:col-span-2 flex flex-col rounded-xl bg-[#0a1020] border border-white/12 overflow-hidden min-h-[210px]">
                <div className="px-3 py-2 border-b border-white/10 text-xs font-bold text-[var(--color-sand-muted)]">
                  Room Chat
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-1.5 max-h-[180px]">
                  {activeRoom.messages.map((m) => (
                    <p key={m.id} className="text-xs leading-snug">
                      <span className="font-bold text-[#fbbf24]">{m.sender}: </span>
                      <span className="text-[var(--color-sand-cream)]/90">{m.text}</span>
                    </p>
                  ))}
                </div>
                <div className="flex items-center gap-1.5 p-2 border-t border-white/10">
                  <input
                    type="text"
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSendChat();
                    }}
                    placeholder="Say salam…"
                    className="flex-1 min-w-0 bg-white/8 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-[var(--color-sand-dim)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSendChat}
                    aria-label="Send message"
                    className="p-1.5 rounded-lg bg-[#f59e0b] text-[#160e05]"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
