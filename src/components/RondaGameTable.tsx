import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  RotateCcw,
  Sparkles,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import rondaFeltImg from '../assets/images/ronda_table_felt_1798550207025.jpg';
import { type CardBackId, type TableFeltId } from '../game/hubState';
import {
  type RondaCallout,
  type RondaDifficulty,
  type RondaGameState,
  type RondaMatchMode,
  chooseBotCardId,
  createNewRondaGame,
  findCapturedCards,
  getTeamCardCount,
  playRondaCard,
  startRondaRound,
} from '../game/rondaEngine';
import {
  type CardPreloadProgress,
  getCardPreloadSnapshot,
  preloadRondaCardAssets,
} from '../game/rondaCardAssets';
import { zanqaAudio } from '../game/audio';
import { useFullscreen } from '../hooks/useFullscreen';
import { type MicMonitorState } from '../hooks/useMicMonitor';
import { type VoiceChatState } from '../hooks/useVoiceChat';
import { type SquadConnectionState } from '../hooks/useSquadConnection';
import { rondaSync, type RondaSyncSeat } from '../game/rondaSync';
import { mulberry32, randomSeed } from '../lib/supabase';
import { RondaCard } from './RondaCard';

/** Compact fingerprint of everything visible in a RONDA state (cards, turn, scores). */
function rondaFingerprint(st: RondaGameState): string {
  return JSON.stringify([
    st.roundNumber,
    st.dealNumber,
    st.phase,
    st.dealerIndex,
    st.currentTurnIndex,
    st.scores,
    st.table.map((c) => c.id),
    st.players.map((pl) => pl.hand.map((c) => c.id)),
    st.esteRank,
    st.esteOwnerPlayerId,
  ]);
}

interface RondaGameTableProps {
  mode: RondaMatchMode;
  targetScore: number;
  difficulty?: RondaDifficulty;
  playerName: string;
  opponents?: string[];
  entryCoins?: number;
  cardBack: CardBackId;
  tableFelt: TableFeltId;
  mic?: MicMonitorState;
  voice?: VoiceChatState;
  squad?: SquadConnectionState;
  /** Supabase-synced multiplayer: shared room code, deck seed and absolute seats. */
  syncSeed?: number | null;
  syncSeats?: RondaSyncSeat[] | null;
  syncCode?: string | null;
  onFinishMatch: (result: {
    won: boolean;
    entryFee: number;
    rondas: number;
    tringas: number;
    missas: number;
    estes: number;
  }) => void;
  onExit: () => void;
}

const FELT_TINTS: Record<TableFeltId, string> = {
  emerald_zellige: 'bg-[#083029]/45',
  royal_navy: 'bg-[#0b1b3a]/72',
  sunset_mahogany: 'bg-[#3d170b]/66',
};

const CALLOUT_STYLES: Record<RondaCallout['kind'], string> = {
  ronda: 'from-[#f59e0b] via-[#fbbf24] to-[#d97706] text-[#1a0f02] border-[#fef08a]',
  tringa: 'from-[#a855f7] via-[#f43f5e] to-[#f59e0b] text-white border-[#fde68a]',
  missa: 'from-[#0ea5e9] via-[#38bdf8] to-[#1d4ed8] text-white border-[#bae6fd]',
  este: 'from-[#ef4444] via-[#f97316] to-[#f59e0b] text-white border-[#fed7aa]',
  chain: 'from-[#10b981] via-[#34d399] to-[#059669] text-[#052e16] border-[#bbf7d0]',
  carta: 'from-[#eab308] via-[#fde047] to-[#f59e0b] text-[#1a1102] border-white',
};

export function RondaGameTable({
  mode,
  targetScore,
  difficulty = 'normal',
  playerName,
  opponents,
  entryCoins = 0,
  cardBack,
  tableFelt,
  mic,
  voice,
  squad,
  syncSeed = null,
  syncSeats = null,
  syncCode = null,
  onFinishMatch,
  onExit,
}: RondaGameTableProps) {
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const [muted, setMuted] = useState(zanqaAudio.muted);
  const matchSeedRef = useRef<number | null>(syncSeed);
  const syncActive = Boolean(syncCode && syncSeats && syncSeats.length >= 2 && syncSeed !== null);
  const localSeatIndex = syncSeats?.length
    ? Math.max(0, syncSeats.findIndex((s) => s.id === rondaSync.peerId))
    : 0;
  const [game, setGame] = useState<RondaGameState>(() =>
    createNewRondaGame({
      mode,
      targetScore,
      difficulty,
      localName: playerName,
      opponents,
      seats: syncSeats ?? undefined,
      rng: syncSeed !== null ? mulberry32(syncSeed) : undefined,
    })
  );
  const [activeBanner, setActiveBanner] = useState<RondaCallout | null>(null);
  const [captureGhost, setCaptureGhost] = useState<{
    key: string;
    cards: RondaGameState['table'];
    dirClass: string;
  } | null>(null);
  const [shaking, setShaking] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [preload, setPreload] = useState<CardPreloadProgress>(() => getCardPreloadSnapshot());
  const rewardedRef = useRef(false);
  const seenCalloutIdsRef = useRef<Set<string>>(new Set());
  const gameRef = useRef<RondaGameState>(game);
  const lastSyncFpRef = useRef<string | null>(null);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  // State snapshot sync (safety net): after every local state change, broadcast
  // the full visible state. Receivers whose fingerprint differs adopt it, so a
  // lost/duplicated 'play' message can never split the room into two games.
  useEffect(() => {
    if (!syncActive) return;
    const fp = rondaFingerprint(game);
    if (fp === lastSyncFpRef.current) return;
    lastSyncFpRef.current = fp;
    rondaSync.send('state', { state: game, seed: matchSeedRef.current });
  }, [game, syncActive]);

  // Preload all 40 card textures into memory before starting interactive game loop
  useEffect(() => {
    let active = true;
    void preloadRondaCardAssets((next) => {
      if (active) setPreload(next);
    });
    return () => {
      active = false;
    };
  }, []);

  const assetsReady = preload.done;
  const loadPct = preload.total > 0 ? Math.round(((preload.loaded + preload.failed) / preload.total) * 100) : 100;

  const isTeamTable = game.mode === '2v2' || game.mode === '4v4';
  const localPlayer = game.players[localSeatIndex] ?? game.players[0];
  const isMyTurn =
    assetsReady && game.phase === 'playing' && game.currentTurnIndex === localSeatIndex;
  // Seats relative to the local player (offset 1 = right, 2 = top, 3 = left in
  // the original layout when local seat is 0) — works for any local seat.
  const seatAtOffset = (offset: number) =>
    game.players[(localSeatIndex + offset) % game.players.length];
  const topBot = game.players.length <= 2 ? seatAtOffset(1) : seatAtOffset(2);
  const leftBot = game.players.length > 2 ? seatAtOffset(1) : null;
  const rightBot = game.players.length > 3 ? seatAtOffset(3) : null;
  // Newest played card: animate it flying in from the seat that played it so
  // everyone sees exactly which card was placed on the table.
  const lastPlayedCardId = game.lastPlay?.card.id ?? null;
  const lastPlaySeatIdx = game.lastPlay
    ? game.players.findIndex((pl) => pl.id === game.lastPlay!.playerId)
    : -1;
  const lastPlayOffset =
    lastPlaySeatIdx >= 0
      ? (lastPlaySeatIdx - localSeatIndex + game.players.length) % game.players.length
      : 0;
  const lastPlayEntryClass =
    lastPlayOffset === 0
      ? 'ronda-card-place-bottom'
      : game.players.length <= 2
        ? 'ronda-card-place-top'
        : lastPlayOffset === 1
          ? 'ronda-card-place-left'
          : lastPlayOffset === 2
            ? 'ronda-card-place-top'
            : 'ronda-card-place-right';

  // Trigger flashy callout banners, particle burst, screen shake & SFX on new events
  useEffect(() => {
    const newest = game.callouts[0];
    if (!newest || seenCalloutIdsRef.current.has(newest.id)) return;
    seenCalloutIdsRef.current.add(newest.id);
    setActiveBanner(newest);
    zanqaAudio.rondaCallout(newest.kind);
    if (newest.kind === 'este' || newest.kind === 'missa' || newest.kind === 'tringa' || newest.kind === 'ronda') {
      setShaking(true);
      setBurstKey((k) => k + 1);
      setTimeout(() => setShaking(false), 300);
    }
    const t = setTimeout(() => {
      setActiveBanner((cur) => (cur?.id === newest.id ? null : cur));
    }, 1680);
    return () => clearTimeout(t);
  }, [game.callouts]);

  // Deal sound at start of game / new deal
  useEffect(() => {
    zanqaAudio.cardDeal();
  }, [game.roundNumber, game.dealNumber]);

  // Automatic smart bot turn driver — the AI waits ~2s after the previous play
  // (once card assets finish preloading) so its move reads clearly, never instant.
  useEffect(() => {
    if (!assetsReady || game.phase !== 'playing') return;
    const active = game.players[game.currentTurnIndex];
    if (!active || !active.isBot) return;
    // In synced rooms only the host (seat 0) drives bots and broadcasts each
    // bot play, so every client applies the exact same move exactly once.
    if (syncActive && localSeatIndex !== 0) return;
    const t = setTimeout(() => {
      const cardId = chooseBotCardId(game);
      if (!cardId) return;
      if (syncActive) {
        rondaSync.send('play', { cardId, seatIndex: game.currentTurnIndex });
      }
      setGame((prev) => {
        if (prev.phase !== 'playing' || !prev.players[prev.currentTurnIndex]?.isBot) return prev;
        const next = playRondaCard(prev, cardId);
        if (next.lastPlay?.captured.length) zanqaAudio.cardCapture(next.lastPlay.captured.length);
        else zanqaAudio.cardSlap();
        return next;
      });
    }, 2000);
    return () => clearTimeout(t);
  }, [assetsReady, game.phase, game.currentTurnIndex, game.dealNumber, game.roundNumber, syncActive, localSeatIndex]);

  // 30-second turn timer: every player gets 30s to play; on expiry a card is
  // played automatically (bot logic picks it). Solo: this client drives.
  // Synced rooms: only the host (seat 0) enforces — the same authority that
  // drives bots — so a timeout can never double-play or split the table.
  const [secondsLeft, setSecondsLeft] = useState(30);
  useEffect(() => {
    if (!assetsReady || game.phase !== 'playing') {
      setSecondsLeft(30);
      return;
    }
    setSecondsLeft(30);
    const startedAt = Date.now();
    const iv = setInterval(() => {
      setSecondsLeft(Math.max(0, 30 - Math.floor((Date.now() - startedAt) / 1000)));
    }, 250);
    const to = setTimeout(() => {
      const g = gameRef.current;
      if (g.phase !== 'playing') return;
      if (syncActive && localSeatIndex !== 0) return;
      const idx = g.currentTurnIndex;
      const cardId = chooseBotCardId(g);
      if (!cardId) return;
      if (syncActive) {
        rondaSync.send('play', { cardId, seatIndex: idx });
      }
      setGame((prev) => {
        if (prev.phase !== 'playing' || prev.currentTurnIndex !== idx) return prev;
        const next = playRondaCard(prev, cardId);
        if (next.lastPlay?.captured.length) zanqaAudio.cardCapture(next.lastPlay.captured.length);
        else zanqaAudio.cardSlap();
        return next;
      });
    }, 30000);
    return () => {
      clearInterval(iv);
      clearTimeout(to);
    };
  }, [
    assetsReady,
    game.phase,
    game.currentTurnIndex,
    game.dealNumber,
    game.roundNumber,
    game.lastPlay?.card.id,
    syncActive,
    localSeatIndex,
  ]);

  // Captured cards ("تهزات"): show them flying toward the capturer's seat
  // for ~1s so everyone sees exactly WHICH cards were picked up.
  useEffect(() => {
    const lp = game.lastPlay;
    if (!lp || lp.captured.length === 0 || game.phase !== 'playing') return;
    const idx = game.players.findIndex((pl) => pl.id === lp.playerId);
    const off =
      idx >= 0 ? (idx - localSeatIndex + game.players.length) % game.players.length : 0;
    const dirClass =
      off === 0
        ? 'ronda-card-taken-bottom'
        : game.players.length <= 2
          ? 'ronda-card-taken-top'
          : off === 1
            ? 'ronda-card-taken-left'
            : off === 2
              ? 'ronda-card-taken-top'
              : 'ronda-card-taken-right';
    const key = `${lp.card.id}-${Date.now()}`;
    setCaptureGhost({ key, cards: lp.captured, dirClass });
    const t = setTimeout(() => {
      setCaptureGhost((cur) => (cur?.key === key ? null : cur));
    }, 1200);
    return () => clearTimeout(t);
  }, [game.lastPlay, game.phase, localSeatIndex]);

  // Report match completion rewards once
  useEffect(() => {
    if (game.phase !== 'matchOver' || rewardedRef.current) return;
    rewardedRef.current = true;
    const won = game.winnerTeam !== null && game.winnerTeam === localPlayer.team;
    zanqaAudio.rondaWin(won);
    onFinishMatch({
      won,
      entryFee: entryCoins,
      rondas: game.playerCalloutTotals.rondas,
      tringas: game.playerCalloutTotals.tringas,
      missas: game.playerCalloutTotals.missas,
      estes: game.playerCalloutTotals.estes,
    });
  }, [game.phase, game.winnerTeam, game.playerCalloutTotals, entryCoins, onFinishMatch]);

  // Sync live play / rematch events from room teammates via WS relay
  useEffect(() => {
    if (!squad) return;
    squad.onRondaEventRef.current = (evt) => {
      if (evt.action === 'rematch') {
        rewardedRef.current = false;
        seenCalloutIdsRef.current.clear();
        setActiveBanner(null);
        setGame(createNewRondaGame({ mode, targetScore, difficulty, localName: playerName, opponents }));
      } else if (evt.action === 'play' && typeof evt.cardId === 'string') {
        const remoteCardId = evt.cardId;
        const remoteSeat = typeof evt.seatIndex === 'number' ? evt.seatIndex : null;
        setGame((prev) => {
          if (prev.phase !== 'playing') return prev;
          if (remoteSeat !== null && prev.currentTurnIndex !== remoteSeat) return prev;
          const active = prev.players[prev.currentTurnIndex];
          if (!active || !active.hand.some((c) => c.id === remoteCardId)) return prev;
          const next = playRondaCard(prev, remoteCardId);
          if (next.lastPlay?.captured.length) zanqaAudio.cardCapture(next.lastPlay.captured.length);
          else zanqaAudio.cardSlap();
          return next;
        });
      }
    };
    return () => {
      squad.onRondaEventRef.current = null;
    };
  }, [squad, mode, targetScore, difficulty, playerName, opponents]);

  const startNextSharedRound = (prev: RondaGameState): RondaGameState => {
    const nextRound = prev.roundNumber + 1;
    const rng =
      matchSeedRef.current !== null
        ? mulberry32((matchSeedRef.current + nextRound * 1013904223) | 0)
        : undefined;
    return startRondaRound(
      {
        mode: prev.mode,
        targetScore: prev.targetScore,
        difficulty: prev.difficulty,
        players: prev.players,
        scores: prev.scores,
        dealerIndex: (prev.dealerIndex + 1) % prev.players.length,
        roundNumber: nextRound,
        playerCalloutTotals: prev.playerCalloutTotals,
      },
      rng
    );
  };

  // Supabase room sync: remote human plays, host-driven bot plays, rematch seeds.
  useEffect(() => {
    if (!syncActive) return;
    return rondaSync.onMessage((msg) => {
      if (msg.type === 'play' && typeof msg.cardId === 'string') {
        const remoteCardId = msg.cardId;
        const remoteSeat = typeof msg.seatIndex === 'number' ? msg.seatIndex : null;
        setGame((prev) => {
          if (prev.phase !== 'playing') return prev;
          if (remoteSeat !== null && prev.currentTurnIndex !== remoteSeat) return prev;
          const active = prev.players[prev.currentTurnIndex];
          if (!active || !active.hand.some((c) => c.id === remoteCardId)) return prev;
          const next = playRondaCard(prev, remoteCardId);
          if (next.lastPlay?.captured.length) zanqaAudio.cardCapture(next.lastPlay.captured.length);
          else zanqaAudio.cardSlap();
          return next;
        });
      } else if (
        msg.type === 'state' &&
        msg.state &&
        typeof msg.state === 'object' &&
        Array.isArray((msg.state as RondaGameState).players) &&
        Array.isArray((msg.state as RondaGameState).table)
      ) {
        const snap = msg.state as RondaGameState;
        const snapSeed = typeof msg.seed === 'number' ? msg.seed : null;
        // Ignore stale snapshots from a previous match (pre-rematch).
        if (
          snapSeed !== null &&
          matchSeedRef.current !== null &&
          snapSeed !== matchSeedRef.current
        ) {
          return;
        }
        const fp = rondaFingerprint(snap);
        if (fp !== rondaFingerprint(gameRef.current)) {
          lastSyncFpRef.current = fp;
          setGame({ ...gameRef.current, ...snap });
        }
      } else if (msg.type === 'rematch' && typeof msg.seed === 'number') {
        const seed = msg.seed;
        matchSeedRef.current = seed;
        rewardedRef.current = false;
        seenCalloutIdsRef.current.clear();
        setActiveBanner(null);
        setGame(
          createNewRondaGame({
            mode,
            targetScore,
            difficulty,
            localName: playerName,
            opponents,
            seats: syncSeats ?? undefined,
            rng: mulberry32(seed),
          })
        );
      } else if (msg.type === 'next-round' && typeof msg.roundNumber === 'number') {
        const expected = msg.roundNumber;
        setGame((prev) =>
          prev.phase === 'roundOver' && prev.roundNumber + 1 === expected
            ? startNextSharedRound(prev)
            : prev
        );
      }
    });
  }, [syncActive, mode, targetScore, difficulty, playerName, opponents, syncSeats]);

  const handlePlayMyCard = (cardId: string) => {
    if (!isMyTurn) return;
    if (syncActive) {
      rondaSync.send('play', { cardId, seatIndex: localSeatIndex });
    } else {
      squad?.sendRondaEvent({ action: 'play', cardId, seatIndex: localSeatIndex });
    }
    setGame((prev) => {
      if (prev.phase !== 'playing' || prev.currentTurnIndex !== localSeatIndex) return prev;
      const next = playRondaCard(prev, cardId);
      if (next.lastPlay?.captured.length) zanqaAudio.cardCapture(next.lastPlay.captured.length);
      else zanqaAudio.cardSlap();
      return next;
    });
  };

  const handleNextRound = () => {
    if (syncActive) {
      rondaSync.send('next-round', { roundNumber: game.roundNumber + 1 });
      setGame((prev) => (prev.phase === 'roundOver' ? startNextSharedRound(prev) : prev));
      return;
    }
    setGame((prev) => startNextSharedRound(prev));
  };

  const handleRematch = () => {
    rewardedRef.current = false;
    seenCalloutIdsRef.current.clear();
    setActiveBanner(null);
    if (syncActive) {
      const seed = randomSeed();
      matchSeedRef.current = seed;
      rondaSync.send('rematch', { seed });
      setGame(
        createNewRondaGame({
          mode,
          targetScore,
          difficulty,
          localName: playerName,
          opponents,
          seats: syncSeats ?? undefined,
          rng: mulberry32(seed),
        })
      );
      return;
    }
    squad?.sendRondaEvent({ action: 'rematch' });
    setGame(createNewRondaGame({ mode, targetScore, difficulty, localName: playerName, opponents }));
  };

  const burstParticles = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const angle = (i / 14) * Math.PI * 2;
        const dist = 68 + (i % 3) * 34;
        return {
          id: i,
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          color: i % 2 === 0 ? '#fde047' : '#fb7185',
        };
      }),
    []
  );

  const team0Cards = getTeamCardCount(game, 0);
  const team1Cards = getTeamCardCount(game, 1);

  return (
    <div
      data-testid="ronda-game-table"
      className={`fixed inset-0 z-50 overflow-hidden select-none bg-[#0a1a16] text-[var(--color-sand-cream)] flex flex-col ${
        shaking ? 'ronda-shake' : ''
      }`}
    >
      {/* Felt Table Surface Background */}
      <img
        src={rondaFeltImg}
        alt="Moroccan Ronda felt table"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover"
      />
      <div className={`pointer-events-none absolute inset-0 ${FELT_TINTS[tableFelt]}`} />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 48%, rgba(255,214,120,0.08) 0%, rgba(5,12,14,0.58) 100%)',
        }}
      />

      {/* Card Asset Preloader Overlay */}
      {!assetsReady && (
        <div
          data-testid="ronda-preload-overlay"
          className="absolute inset-0 z-50 flex items-center justify-center bg-[#0a1322]/88 backdrop-blur-md p-6"
        >
          <div className="w-full max-w-xs rounded-2xl bg-[#111b2e]/95 border border-[#fbbf24]/40 p-6 text-center shadow-2xl space-y-3">
            <p className="font-display text-3xl font-black tracking-wide text-[#fde68a]">
              RONDA
            </p>
            <p className="text-xs font-semibold text-[var(--color-sand-cream)]/85">
              Loading deck art {Math.min(preload.total, preload.loaded + preload.failed)}/{preload.total}…
            </p>
            <div className="h-2 w-full rounded-full bg-black/50 overflow-hidden border border-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#f59e0b] via-[#fbbf24] to-[#fef08a] transition-all duration-150"
                style={{ width: `${Math.max(6, loadPct)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Top HUD Bar */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 bg-[#0a1322]/78 backdrop-blur-md border-b border-[#fde68a]/20">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            data-testid="ronda-exit-btn"
            onClick={onExit}
            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Lobby
          </button>
          <div className="hidden sm:flex items-center gap-2 text-xs text-[var(--color-sand-muted)] whitespace-nowrap">
            <span className="font-display text-base font-black tracking-wide text-[var(--color-sunset-gold)]">
              RONDA
            </span>
            <span aria-hidden="true">·</span>
            <span>{mode.toUpperCase()}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">R{game.roundNumber}</span>
          </div>
        </div>

        {/* Central Scoreboard */}
        <div className="flex items-center gap-3 sm:gap-5 px-3.5 py-1 rounded-xl bg-[#070f1d]/82 border border-[#fde68a]/25">
          <div className="text-center">
            <span className="block text-[9px] uppercase tracking-wider text-[#38bdf8] font-bold">
              {isTeamTable ? 'Team A' : playerName}
            </span>
            <span
              data-testid="ronda-score-team0"
              className="font-display text-2xl font-black text-white leading-none font-mono-tabular"
            >
              {game.scores[0]}
            </span>
          </div>
          <div className="text-center px-2 border-x border-white/12">
            <span className="block text-[9px] uppercase tracking-wider text-[var(--color-sunset-amber)]">
              First to
            </span>
            <span className="font-mono-tabular text-sm font-extrabold text-[var(--color-sunset-gold)]">
              {game.targetScore}
            </span>
          </div>
          <div className="text-center">
            <span className="block text-[9px] uppercase tracking-wider text-[#fb7185] font-bold">
              {isTeamTable ? 'Team B' : topBot.name}
            </span>
            <span
              data-testid="ronda-score-team1"
              className="font-display text-2xl font-black text-white leading-none font-mono-tabular"
            >
              {game.scores[1]}
            </span>
          </div>
        </div>

        {/* Right Controls: Sound + Fullscreen */}
        <div className="flex items-center gap-1.5">
          <span className="hidden md:inline text-[11px] font-mono-tabular text-[var(--color-sand-muted)] mr-1 whitespace-nowrap">
            Deck {game.deck.length} · Cards {team0Cards}-{team1Cards}
          </span>
          {mic && (
            <button
              type="button"
              data-testid="ronda-mic-toggle"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                try {
                  voice?.unlockAudio();
                  if (mic.active) mic.toggleMute();
                  else void mic.startMic().catch(() => {});
                } catch {
                  // never allow mic errors to kick player out of Ronda
                }
              }}
              aria-label={mic.active && !mic.muted ? 'Mute microphone' : 'Enable microphone'}
              title={mic.active && !mic.muted ? 'Mic On' : 'Mic Off'}
              className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors ${
                mic.active && !mic.muted
                  ? 'bg-[#0ea5e9]/20 border-[#38bdf8] text-[#38bdf8]'
                  : 'bg-white/10 hover:bg-white/18 border-white/15 text-white/80'
              }`}
            >
              {mic.active && !mic.muted ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMuted((m) => {
                zanqaAudio.muted = !m;
                return !m;
              });
            }}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/18 border border-white/15 flex items-center justify-center"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            data-testid="ronda-fullscreen-toggle"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/18 border border-white/15 flex items-center justify-center text-[var(--color-sunset-amber)]"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Card Table Layout */}
      <main className="relative z-10 flex-1 flex flex-col justify-between p-2 sm:p-4 min-h-0">
        {/* Top Seat (Opponent in 1v1, Partner in 2v2) */}
        <div className="flex flex-col items-center gap-1.5 shrink-0">
          <div
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-semibold transition-all ${
              game.currentTurnIndex === (isTeamTable ? 2 : 1) && game.phase === 'playing'
                ? 'bg-[#f59e0b]/25 border-[#fde68a] text-white shadow-[0_0_16px_rgba(251,191,36,0.5)]'
                : 'bg-[#091220]/70 border-white/15 text-[var(--color-sand-muted)]'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>{topBot.name}</span>
            <span className="font-mono-tabular text-[10px] opacity-80">
              {topBot.captured.length} pts
            </span>
          </div>
          <div className="flex items-center justify-center -space-x-3">
            {topBot.hand.map((c) => (
              <RondaCard key={c.id} faceDown cardBack={cardBack} size="sm" />
            ))}
          </div>
        </div>

        {/* Middle Row: Optional 2v2 side seats + Center Table Cards + Draw Deck */}
        <div className="flex-1 flex items-center justify-between gap-2 sm:gap-6 min-h-0 px-1 sm:px-4">
          {/* Left Seat (2v2 only) */}
          {leftBot ? (
            <div className="hidden sm:flex flex-col items-center gap-1.5 w-24 shrink-0">
              <div
                className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${
                  game.currentTurnIndex === 1 && game.phase === 'playing'
                    ? 'bg-[#f43f5e]/30 border-[#fda4af] text-white'
                    : 'bg-[#091220]/70 border-white/15 text-[var(--color-sand-muted)]'
                }`}
              >
                {leftBot.name}
              </div>
              <div className="flex flex-col -space-y-8">
                {leftBot.hand.map((c) => (
                  <RondaCard key={c.id} faceDown cardBack={cardBack} size="xs" className="rotate-90" />
                ))}
              </div>
            </div>
          ) : (
            <div className="hidden sm:flex flex-col items-center justify-center w-24 shrink-0 gap-1.5">
              <RondaCard faceDown cardBack={cardBack} size="sm" />
              <span className="text-[10px] font-mono-tabular text-[var(--color-sand-cream)]/80">
                {game.deck.length} left
              </span>
            </div>
          )}

          {/* Center Table Cards */}
          <div className="flex-1 flex flex-col items-center justify-center gap-2 min-w-0">
            <div
              data-testid="ronda-table-zone"
              className="relative overflow-hidden flex flex-wrap items-center justify-center gap-2 sm:gap-3 min-h-[120px] sm:min-h-[140px] px-4 py-3 rounded-2xl border border-[#fde68a]/15 bg-black/18"
            >
              {captureGhost && (
                <div
                  key={captureGhost.key}
                  className="absolute inset-0 z-20 flex items-center justify-center gap-2 pointer-events-none"
                >
                  {captureGhost.cards.map((c, i) => (
                    <span
                      key={c.id}
                      className={captureGhost.dirClass}
                      style={{ animationDelay: `${i * 110}ms` }}
                    >
                      <RondaCard card={c} size="sm" />
                    </span>
                  ))}
                </div>
              )}
              {game.table.length === 0 ? (
                <p className="text-xs sm:text-sm font-display font-bold tracking-wider uppercase text-[#fde68a]/65">
                  Table Cleared — Ready!
                </p>
              ) : (
                game.table.map((c) => {
                  const isNewest = c.id === lastPlayedCardId;
                  return (
                    <RondaCard
                      key={c.id}
                      card={c}
                      size="md"
                      className={
                        isNewest
                          ? `${lastPlayEntryClass} relative z-10 ring-[3px] ring-amber-300 shadow-[0_0_26px_rgba(251,191,36,0.65)]`
                          : ''
                      }
                      highlightEste={game.esteRank === c.rank}
                    />
                  );
                })
              )}
            </div>

            {/* Subtle last play feedback line */}
            <p className="text-[11px] font-medium text-[var(--color-sand-cream)]/88 text-center">
              {game.lastPlay ? (
                <>
                  <span className="font-bold text-[var(--color-sunset-amber)]">
                    {game.lastPlay.playerName}
                  </span>{' '}
                  played {game.lastPlay.card.rank}
                  {game.lastPlay.captured.length > 0
                    ? ` and captured ${game.lastPlay.captured.length + 1} cards`
                    : ' onto the table'}
                </>
              ) : (
                'Match a table card to capture it and every consecutive higher rank (7 → 10 → 11 → 12)'
              )}
            </p>
            {game.responseChain &&
              game.responseChain.responderIdx === localSeatIndex &&
              game.phase === 'playing' && (
                <p className="text-[11px] font-black uppercase tracking-wider text-[#160e05] bg-amber-400 rounded-full px-3 py-1 shadow-[0_0_16px_rgba(251,191,36,0.5)]">
                  Response! Play rank {game.responseChain.rank} to capture back (+
                  {game.responseChain.level >= 2 ? 10 : 5})
                </p>
              )}
            {game.phase === 'playing' && (
              <p
                className={`inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider rounded-full px-3 py-1 border ${
                  secondsLeft <= 5
                    ? 'bg-rose-500/25 border-rose-400/60 text-rose-200'
                    : 'bg-black/35 border-white/15 text-[var(--color-sand-cream)]/85'
                }`}
              >
                <Timer className="w-3.5 h-3.5" />
                {secondsLeft > 0 ? `${secondsLeft}s` : 'Auto-play…'}
              </p>
            )}
          </div>

          {/* Right Seat (2v2 only) */}
          {rightBot ? (
            <div className="hidden sm:flex flex-col items-center gap-1.5 w-24 shrink-0">
              <div
                className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${
                  game.currentTurnIndex === 3 && game.phase === 'playing'
                    ? 'bg-[#f43f5e]/30 border-[#fda4af] text-white'
                    : 'bg-[#091220]/70 border-white/15 text-[var(--color-sand-muted)]'
                }`}
              >
                {rightBot.name}
              </div>
              <div className="flex flex-col -space-y-8">
                {rightBot.hand.map((c) => (
                  <RondaCard key={c.id} faceDown cardBack={cardBack} size="xs" className="-rotate-90" />
                ))}
              </div>
            </div>
          ) : (
            <div className="hidden sm:flex flex-col items-center justify-center w-24 shrink-0 text-center">
              <span className="text-[10px] uppercase tracking-wider text-[var(--color-sand-muted)]">
                Captures
              </span>
              <span className="font-display text-3xl font-black text-[#38bdf8] font-mono-tabular">
                {team0Cards}
              </span>
              <span className="text-[10px] text-[var(--color-sand-muted)]">
                vs {team1Cards}
              </span>
            </div>
          )}
        </div>

        {/* Bottom Seat: Local Player Hand */}
        <div className="flex flex-col items-center gap-2 shrink-0 pb-1">
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-full border text-xs font-bold transition-all ${
              isMyTurn
                ? 'bg-gradient-to-r from-[#f59e0b] to-[#f97316] border-[#fef08a] text-[#160e05] shadow-[0_0_20px_rgba(245,158,11,0.55)]'
                : 'bg-[#091220]/75 border-white/15 text-[var(--color-sand-muted)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isMyTurn ? 'Your Turn — Pick a card' : `${game.players[game.currentTurnIndex]?.name}'s Turn…`}</span>
          </div>

          <div
            data-testid="ronda-player-hand"
            className="flex items-end justify-center gap-3 sm:gap-5 min-h-[124px] sm:min-h-[160px]"
          >
            {localPlayer.hand.map((c) => {
              const caps = findCapturedCards(c, game.table);
              const canCapture = isMyTurn && caps.length > 0;
              const isEste =
                isMyTurn &&
                game.esteRank !== null &&
                c.rank === game.esteRank &&
                game.esteOwnerPlayerId !== localPlayer.id;
              return (
                <RondaCard
                  key={c.id}
                  card={c}
                  size="lg"
                  playable={canCapture}
                  highlightEste={isEste}
                  disabled={!isMyTurn}
                  onClick={() => handlePlayMyCard(c.id)}
                  className="ronda-card-enter"
                />
              );
            })}
          </div>
        </div>
      </main>

      {/* Flashy Callout Banner + Particle Burst VFX */}
      {activeBanner && (
        <div
          key={activeBanner.id}
          data-testid="ronda-callout-banner"
          className="pointer-events-none fixed left-1/2 top-[44%] z-50"
        >
          <div
            className={`ronda-banner-anim relative px-7 py-2.5 rounded-2xl border-2 shadow-[0_14px_50px_rgba(0,0,0,0.65)] text-center bg-gradient-to-r whitespace-nowrap ${CALLOUT_STYLES[activeBanner.kind]}`}
          >
            <p className="font-display text-4xl sm:text-5xl font-black tracking-wide leading-none">
              {activeBanner.title}
            </p>
            <p className="mt-0.5 text-xs font-bold opacity-95">
              {activeBanner.subtitle}
            </p>
          </div>

          <div key={burstKey} className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            {burstParticles.map((pt) => (
              <span
                key={pt.id}
                className="ronda-spark absolute w-2.5 h-2.5 rounded-full"
                style={{
                  backgroundColor: pt.color,
                  ['--sp-x' as string]: `${pt.x}px`,
                  ['--sp-y' as string]: `${pt.y}px`,
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Round Summary Modal */}
      {game.phase === 'roundOver' && game.roundSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#131b30] border border-[#fde68a]/35 p-6 text-center shadow-2xl space-y-4">
            <p className="text-xs uppercase tracking-wider text-[var(--color-sunset-amber)] font-bold">
              Round {game.roundNumber} Complete
            </p>
            <h2 className="font-display text-4xl font-black text-white">
              {game.scores[0]} — {game.scores[1]}
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs rounded-xl bg-black/30 p-3 border border-white/10">
              <div>
                <span className="block text-[var(--color-sand-muted)]">Our Cards</span>
                <span className="font-mono-tabular text-lg font-bold text-[#38bdf8]">
                  {game.roundSummary.cardsCount[0]}
                </span>
                {game.roundSummary.cartaBonus[0] > 0 && (
                  <span className="block text-[10px] text-[#fde047]">
                    +{game.roundSummary.cartaBonus[0]} Carta bonus
                  </span>
                )}
              </div>
              <div>
                <span className="block text-[var(--color-sand-muted)]">Opponent Cards</span>
                <span className="font-mono-tabular text-lg font-bold text-[#fb7185]">
                  {game.roundSummary.cardsCount[1]}
                </span>
                {game.roundSummary.cartaBonus[1] > 0 && (
                  <span className="block text-[10px] text-[#fde047]">
                    +{game.roundSummary.cartaBonus[1]} Carta bonus
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={handleNextRound}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#f59e0b] to-[#f97316] text-[#160e05] font-display text-xl font-black"
            >
              Deal Round {game.roundNumber + 1}
            </button>
          </div>
        </div>
      )}

      {/* Match Over Modal */}
      {game.phase === 'matchOver' && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#131b30] border border-[#fde68a]/40 p-6 text-center shadow-2xl space-y-4">
            <Trophy
              className={`w-12 h-12 mx-auto ${
                game.winnerTeam === localPlayer.team ? 'text-[#fbbf24]' : 'text-[#fb7185]'
              }`}
            />
            <h2 className="font-display text-5xl font-black text-white">
              {game.winnerTeam === localPlayer.team ? 'Victory!' : 'Defeat'}
            </h2>
            <p className="font-mono-tabular text-xl font-bold text-[var(--color-sunset-amber)]">
              {game.scores[0]} — {game.scores[1]}
            </p>
            <div className="grid grid-cols-4 gap-2 text-[10px] rounded-xl bg-black/30 p-3 border border-white/10">
              <div>
                <span className="block text-[var(--color-sand-muted)]">Ronda</span>
                <span className="font-mono-tabular text-base font-bold text-[#fbbf24]">
                  {game.playerCalloutTotals.rondas}
                </span>
              </div>
              <div>
                <span className="block text-[var(--color-sand-muted)]">Tringa</span>
                <span className="font-mono-tabular text-base font-bold text-[#c084fc]">
                  {game.playerCalloutTotals.tringas}
                </span>
              </div>
              <div>
                <span className="block text-[var(--color-sand-muted)]">Missa</span>
                <span className="font-mono-tabular text-base font-bold text-[#38bdf8]">
                  {game.playerCalloutTotals.missas}
                </span>
              </div>
              <div>
                <span className="block text-[var(--color-sand-muted)]">Este</span>
                <span className="font-mono-tabular text-base font-bold text-[#fb7185]">
                  {game.playerCalloutTotals.estes}
                </span>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleRematch}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-[#f59e0b] to-[#f97316] text-[#160e05] font-display text-lg font-black inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                Play Again
              </button>
              <button
                type="button"
                onClick={onExit}
                className="px-4 py-3 rounded-xl border border-white/15 text-sm font-semibold text-[var(--color-sand-cream)]"
              >
                Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
