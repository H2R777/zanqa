import { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, Map as MapIcon, Play, Spade, Users, X } from 'lucide-react';
import {
  CharacterId,
  GameMode,
  SHOOT_FORMATS,
  ShootFormat,
  WeaponId,
} from './shared/types';
import {
  PlayerGender,
  defaultCharacterForGender,
  resolveCharacterForGender,
} from './shared/account';
import { LEVELS, LevelDefinition, getLevelById } from './game/levels';
import { GameProgress, loadProgress, recordLevelResult } from './game/progress';
import { HubProfileState, loadHubProfile } from './game/hubState';
import {
  type RondaRoom,
  createLocalRondaRoom,
  fillRondaRoomWithBots,
} from './game/rondaRoomStore';
import {
  GraphicsSettings,
  loadGraphicsSettings,
  saveGraphicsSettings,
} from './game3d/graphicsSettings';
import { rondaSync, type RondaLaunchPayload, type RondaSyncSeat } from './game/rondaSync';
import { randomSeed } from './lib/supabase';
import { useSquadConnection } from './hooks/useSquadConnection';
import { usePartyAccount } from './hooks/usePartyAccount';
import { useMicMonitor } from './hooks/useMicMonitor';
import { useVoiceChat } from './hooks/useVoiceChat';
import { useFullscreen } from './hooks/useFullscreen';
import { RoomModal, RoomModalTab } from './components/RoomModal';
import { LevelSelectModal } from './components/LevelSelectModal';
import { ZanqaGameView } from './components/ZanqaGameView';
import { ClashArenaView } from './components/ClashArenaView';
import { ZanqaHubLobby } from './components/ZanqaHubLobby';
import { RondaRoomHub } from './components/RondaRoomHub';
import { RondaGameTable } from './components/RondaGameTable';
import { HubModalKind, HubSideModals } from './components/HubSideModals';
import { GameModeSelectorModal, HubGameMode } from './components/GameModeSelectorModal';
import { AccountModal } from './components/AccountModal';
import { PartyPanelModal } from './components/PartyPanelModal';
import { FriendsModal } from './components/FriendsModal';
import { useFriends } from './hooks/useFriends';
import { VoiceAudioOutputs } from './components/VoiceAudioOutputs';
import { LandscapeGuard, enterLandscapeFullscreen } from './components/LandscapeGuard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { zanqaAudio } from './game/audio';

type ActiveScreen = 'title' | 'game' | 'ronda';

const RONDA_BOT_NAMES = ['Amine', 'Salma', 'Mehdi', 'Kenza', 'Hamza', 'Lina', 'Yassine', 'Nadia'];

/** Build the room used to enter a synced RONDA match from a host launch payload. */
function buildSyncedRondaRoom(base: RondaRoom, launch: RondaLaunchPayload): RondaRoom {
  const mode = (
    ['1v1', '2v2', '4v4', 'quick'].includes(launch.mode) ? launch.mode : base.mode
  ) as RondaRoom['mode'];
  return {
    ...base,
    mode,
    targetScore: launch.targetScore || base.targetScore,
    players: launch.seats.map((seat, i) => ({
      id: seat.id,
      name: seat.name,
      isHost: i === 0,
      isBot: seat.isBot,
      ready: true,
      team: (i % 2 === 0 ? 0 : 1) as 0 | 1,
      level: 80,
    })),
    syncSeed: launch.seed,
    syncSeats: launch.seats,
  };
}

export default function App() {
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const [legacyProfile] = useState<HubProfileState>(() => loadHubProfile());
  const [progress, setProgress] = useState<GameProgress>(() => loadProgress());
  const [currentLevel, setCurrentLevel] = useState<LevelDefinition>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const lvl = params.get('level');
      if (lvl) return getLevelById(lvl);
    }
    return getLevelById(loadProgress().lastLevelId);
  });
  const [mode, setMode] = useState<ActiveScreen>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        return params.get('mode') === 'ronda' ? 'ronda' : 'game';
      }
    }
    return 'title';
  });
  const [gameMode, setGameMode] = useState<GameMode>(() => {
    if (typeof window !== 'undefined') {
      const m = new URLSearchParams(window.location.search).get('mode');
      if (m === 'shoot') return 'shoot';
      if (m === 'ronda') return 'ronda';
    }
    return 'parkour';
  });
  const [hubGameMode, setHubGameMode] = useState<HubGameMode>(() => {
    if (typeof window !== 'undefined') {
      const m = new URLSearchParams(window.location.search).get('mode');
      if (m === 'shoot') return 'shoot';
      if (m === 'parkour') return 'parkour';
    }
    return 'ronda';
  });
  const [modeSelectorOpen, setModeSelectorOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [shootFormat, setShootFormat] = useState<ShootFormat>(() => {
    if (typeof window !== 'undefined') {
      const fmt = new URLSearchParams(window.location.search).get('format');
      if (fmt === '1v1' || fmt === '2v2' || fmt === '4v4' || fmt === 'ffa') return fmt;
    }
    return '4v4';
  });
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>(() => {
    if (typeof window !== 'undefined') {
      const w = new URLSearchParams(window.location.search).get('weapon');
      if (w === 'ak47' || w === 'ump45' || w === 'mp40') return w;
    }
    return 'ak47';
  });
  const [shootPickerOpen, setShootPickerOpen] = useState(false);
  const [levelSelectOpen, setLevelSelectOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      return Boolean(new URLSearchParams(window.location.search).get('room'));
    }
    return false;
  });
  const [roomModalTab, setRoomModalTab] = useState<RoomModalTab>('friends');
  const [rondaHubOpen, setRondaHubOpen] = useState(false);
  const [activeRondaRoom, setActiveRondaRoom] = useState<RondaRoom | null>(null);
  const [hubModal, setHubModal] = useState<HubModalKind>(null);
  const [graphics, setGraphics] = useState<GraphicsSettings>(() => loadGraphicsSettings());

  const squad = useSquadConnection();
  const partyAccount = usePartyAccount({
    authReady: squad.authReady,
    user: squad.user,
  });
  const friendsState = useFriends(
    partyAccount.account.signedIn ? partyAccount.account.uid : null,
    {
      myName: partyAccount.account.displayName,
      myAccountId: partyAccount.account.accountId,
      getPartyId: () => partyAccount.party?.id ?? '',
      createParty: partyAccount.createParty,
    }
  );

  const [selectedCharacter, setSelectedCharacter] = useState<CharacterId>(() =>
    defaultCharacterForGender(partyAccount.account.gender)
  );

  // Sync 3D character automatically whenever account gender changes
  useEffect(() => {
    setSelectedCharacter((prev) => resolveCharacterForGender(prev, partyAccount.account.gender));
  }, [partyAccount.account.gender]);

  // Prompt brand-new Gmail users to pick Male / Female character immediately
  useEffect(() => {
    if (partyAccount.account.needsOnboarding) {
      setAccountModalOpen(true);
    }
  }, [partyAccount.account.needsOnboarding]);

  const handleUpdateGraphics = useCallback((next: GraphicsSettings) => {
    setGraphics(next);
    saveGraphicsSettings(next);
  }, []);

  const handleMicLevel = useCallback(
    (level: number, muted: boolean) => {
      if (squad.roomCode) {
        squad.sendVoiceState(level, muted, selectedCharacter);
      }
    },
    [squad, selectedCharacter]
  );

  const mic = useMicMonitor(handleMicLevel);

  const voice = useVoiceChat({
    roomCode: squad.roomCode,
    localUid: squad.memberId,
    members: squad.members,
    localStream: mic.stream,
    micMuted: mic.muted,
  });

  const handleSaveProfile = useCallback(
    async (updates: { displayName: string; gender: PlayerGender; markOnboarded?: boolean }) => {
      await partyAccount.updateProfile(updates);
      setSelectedCharacter((prev) => resolveCharacterForGender(prev, updates.gender));
    },
    [partyAccount]
  );

  const enterGameplay = useCallback(
    (overrideMode?: GameMode, overrideFormat?: ShootFormat) => {
      voice.unlockAudio();
      enterLandscapeFullscreen();
      const targetMode = overrideMode ?? gameMode;
      const targetFmt = overrideFormat ?? shootFormat;
      setGameMode(targetMode);
      setHubGameMode(targetMode);
      setShootFormat(targetFmt);
      setLevelSelectOpen(false);
      setRoomModalOpen(false);
      setShootPickerOpen(false);
      setModeSelectorOpen(false);
      setHubModal(null);
      setRondaHubOpen(false);
      setPartyModalOpen(false);
      if (targetMode === 'ronda') {
        const rondaFmt = targetFmt === '4v4' ? '4v4' : targetFmt === '2v2' ? '2v2' : '1v1';
        const room = createLocalRondaRoom({
          hostName: partyAccount.account.displayName,
          hostLevel: 1,
          mode: rondaFmt,
          isPublic: false,
          entryCoins: 0,
          targetScore: 21,
          roomName: squad.roomCode ? `RONDA · ${squad.roomCode}` : 'RONDA',
        });
        if (squad.roomCode) {
          // Inside a shared squad room, RONDA plays on the room's own code:
          // the room creator launches one synced match and pulls everyone
          // in at the same moment (guests wait for the launch).
          void startSyncedRondaFromRoom(
            { ...room, code: squad.roomCode },
            squad.isRoomHost,
            squad.members.length
          );
        } else {
          setActiveRondaRoom(fillRondaRoomWithBots(room));
          setMode('ronda');
        }
      } else {
        setMode('game');
      }
    },
    [gameMode, partyAccount.account.displayName, shootFormat, squad.roomCode, squad.isRoomHost, squad.members.length, voice]
  );

  const handleSelectHubMode = useCallback((next: HubGameMode) => {
    setHubGameMode(next);
    setGameMode(next);
    if (next !== 'shoot') {
      setShootFormat((prev) => (prev === 'ffa' ? '2v2' : prev));
    }
  }, []);

  const handleStartRondaMatch = useCallback(
    (room: RondaRoom) => {
      voice.unlockAudio();
      zanqaAudio.cardDeal();
      const readyRoom = room.players.length < room.maxPlayers ? fillRondaRoomWithBots(room) : room;
      setActiveRondaRoom(readyRoom);
      setRondaHubOpen(false);
      setHubModal(null);
      setPartyModalOpen(false);
      setMode('ronda');
    },
    [voice]
  );

  // Public launch entry: when WE created the squad room, pressing Play is
  // the simultaneous start signal for every member (matchStartedAtMs bump).
  const handleLaunchGame = useCallback(
    (overrideMode?: GameMode, overrideFormat?: ShootFormat) => {
      const targetMode = overrideMode ?? gameMode;
      if (squad.roomCode && squad.isRoomHost && squad.members.length > 1) {
        squad.launchRoomMatch({
          levelId: currentLevel.id,
          gameMode: targetMode,
          shootFormat: overrideFormat ?? shootFormat,
        });
      }
      enterGameplay(overrideMode, overrideFormat);
    },
    [
      currentLevel.id,
      enterGameplay,
      gameMode,
      shootFormat,
      squad.isRoomHost,
      squad.launchRoomMatch,
      squad.members.length,
      squad.roomCode,
    ]
  );

  // Everyone else in the room enters at the same moment the creator launches.
  const lastRoomLaunchRef = useRef(0);
  const roomLaunchPrimedRef = useRef(false);
  useEffect(() => {
    const ms = squad.roomMatchStartedAtMs;
    if (!ms) {
      roomLaunchPrimedRef.current = false;
      lastRoomLaunchRef.current = 0;
      return;
    }
    if (!roomLaunchPrimedRef.current) {
      roomLaunchPrimedRef.current = true;
      lastRoomLaunchRef.current = ms;
      return;
    }
    if (ms === lastRoomLaunchRef.current) return;
    lastRoomLaunchRef.current = ms;
    if (squad.isRoomHost) return;
    if (mode !== 'title') return;
    setCurrentLevel(getLevelById(squad.roomLevelId || currentLevel.id));
    enterGameplay(squad.roomGameMode, squad.roomShootFormat);
  }, [
    squad.roomMatchStartedAtMs,
    squad.isRoomHost,
    squad.roomLevelId,
    squad.roomGameMode,
    squad.roomShootFormat,
    mode,
    enterGameplay,
    currentLevel.id,
  ]);

  // Squad-aware launch helper: if in a multi-player party as leader, create a shared room and pull everyone in!
  // One synced RONDA entry used by party launches AND squad-room launches.
  // Host: join the room channel, wait for the expected players to appear in
  // presence, then broadcast ONE launch (shared seed + absolute seats).
  // Guest: join the same code and wait for that launch, then enter together.
  async function startSyncedRondaFromRoom(baseRoom: RondaRoom, isHost: boolean, expectedPeers: number) {
    const code = baseRoom.code;
    const myName = partyAccount.account.displayName;
    if (isHost) {
      const connected = await rondaSync.connect(code, myName);
      if (connected === null) {
        handleStartRondaMatch(fillRondaRoomWithBots(baseRoom));
        return;
      }
      const expected = Math.max(1, expectedPeers);
      const deadline = Date.now() + 12000;
      while (Date.now() < deadline && rondaSync.peers.length < expected) {
        await new Promise((r) => setTimeout(r, 250));
      }
      const peers =
        rondaSync.peers.length > 0
          ? rondaSync.peers
          : [{ id: rondaSync.peerId, name: myName, joinedAt: Date.now() }];
      const seats: RondaSyncSeat[] = peers.map((peer) => ({
        id: peer.id,
        name: peer.id === rondaSync.peerId ? myName : peer.name,
        isBot: false,
      }));
      if (!seats.some((seat) => seat.id === rondaSync.peerId)) {
        seats.unshift({ id: rondaSync.peerId, name: myName, isBot: false });
      }
      let bi = 0;
      while (seats.length < baseRoom.maxPlayers && bi < RONDA_BOT_NAMES.length) {
        const botName = RONDA_BOT_NAMES[bi];
        bi += 1;
        if (!seats.some((seat) => seat.name === botName)) {
          seats.push({ id: `bot-${botName}`, name: botName, isBot: true });
        }
      }
      const launch: RondaLaunchPayload = {
        seed: randomSeed(),
        seats: seats.slice(0, baseRoom.maxPlayers),
        mode: baseRoom.mode,
        targetScore: baseRoom.targetScore || 21,
        launchedAt: Date.now(),
      };
      rondaSync.send('launch', { ...launch });
      rondaSync.lastLaunch = { ...launch, from: rondaSync.peerId };
      handleStartRondaMatch(buildSyncedRondaRoom(baseRoom, launch));
      return;
    }
    let started = false;
    let unsubLaunch: () => void = () => {};
    unsubLaunch = rondaSync.onLaunch((payload) => {
      if (started) return;
      if (!payload.seats.some((seat) => seat.id === rondaSync.peerId)) return;
      started = true;
      unsubLaunch();
      handleStartRondaMatch(buildSyncedRondaRoom(baseRoom, payload));
    });
    const connected = await rondaSync.connect(code, myName);
    if (connected === null) {
      unsubLaunch();
      handleStartRondaMatch(fillRondaRoomWithBots(baseRoom));
      return;
    }
    setTimeout(() => rondaSync.send('launch-request', {}), 400);
    setTimeout(() => {
      if (started) return;
      started = true;
      unsubLaunch();
      handleStartRondaMatch(fillRondaRoomWithBots(baseRoom));
    }, 30000);
  }

  const launchWithOptionalSquad = useCallback(
    async (targetMode: HubGameMode, opts?: { format?: ShootFormat; level?: LevelDefinition }) => {
      voice.unlockAudio();
      enterLandscapeFullscreen();
      const lvl = opts?.level || currentLevel;
      const fmt = opts?.format || shootFormat;
      const inMultiParty =
        Boolean(partyAccount.party) &&
        partyAccount.party!.memberIds.length > 1 &&
        partyAccount.isLeader;

      if (targetMode === 'ronda') {
        const chosenRondaMode =
          fmt === '4v4'
            ? '4v4'
            : fmt === '2v2'
              ? '2v2'
              : fmt === '1v1'
                ? '1v1'
                : inMultiParty && partyAccount.party!.memberIds.length > 2
                  ? '2v2'
                  : '1v1';
        const room = createLocalRondaRoom({
          hostName: partyAccount.account.displayName,
          hostLevel: 1,
          mode: chosenRondaMode,
          isPublic: false,
          entryCoins: 0,
          targetScore: 21,
          roomName: 'RONDA',
        });
        if (inMultiParty) {
          await partyAccount.launchSquad({
            mode: 'ronda',
            roomCode: room.code,
            levelId: lvl.id,
            shootFormat: fmt,
            rondaMode: chosenRondaMode,
          });
          // Same-room RONDA via the shared starter (join presence, wait for
          // the party to arrive, broadcast one shared-seed launch).
          await startSyncedRondaFromRoom(room, true, partyAccount.party!.memberIds.length);
          return;
        }
        handleStartRondaMatch(room);
        return;
      }

      // Parkour or Roomshot: automatically create a shared Firestore room for the whole party
      if (inMultiParty && squad.user) {
        const createdCode = await squad.createRoom(
          partyAccount.account.displayName,
          selectedCharacter,
          {
            isPublic: false,
            levelId: lvl.id,
            gameMode: targetMode,
            shootFormat: fmt,
          }
        );
        if (createdCode) {
          await partyAccount.launchSquad({
            mode: targetMode,
            roomCode: createdCode,
            levelId: lvl.id,
            shootFormat: fmt,
            rondaMode: '1v1',
          });
        }
      }

      if (opts?.level) setCurrentLevel(opts.level);
      handleLaunchGame(targetMode, fmt);
    },
    [
      currentLevel,
      handleLaunchGame,
      handleStartRondaMatch,
      partyAccount,
      selectedCharacter,
      shootFormat,
      squad,
      voice,
    ]
  );

  // Auto-enter shared room when squad leader launches any mode (zero room code typing!)
  useEffect(() => {
    const launch = partyAccount.pendingLaunch;
    if (!launch) return;
    partyAccount.clearPendingLaunch();

    void (async () => {
      voice.unlockAudio();
      enterLandscapeFullscreen();
      setHubGameMode(launch.mode);

      if (launch.mode === 'ronda') {
        const squadNames = (partyAccount.party?.members || [])
          .filter((m) => m.uid !== partyAccount.account.uid)
          .map((m) => m.displayName);
        const resolvedRondaMode =
          launch.rondaMode === '4v4'
            ? '4v4'
            : launch.rondaMode === '2v2' || squadNames.length > 1
              ? '2v2'
              : '1v1';
        const localRoom = createLocalRondaRoom({
          hostName: partyAccount.account.displayName,
          hostLevel: 1,
          mode: resolvedRondaMode,
          isPublic: false,
          entryCoins: 0,
          targetScore: 21,
          roomName: 'RONDA',
        });
        // Same-room RONDA via the shared starter (wait for the host launch
        // on this code instead of dealing a private solo game vs AI).
        const code = (launch.roomCode || '').trim().toUpperCase();
        if (code) {
          await startSyncedRondaFromRoom({ ...localRoom, code }, false, 0);
          return;
        }
        handleStartRondaMatch(localRoom);
        return;
      }

      const targetLvl = getLevelById(launch.levelId || currentLevel.id);
      setCurrentLevel(targetLvl);
      setGameMode(launch.mode);
      setShootFormat(launch.shootFormat);
      if (launch.roomCode && squad.user && squad.roomCode !== launch.roomCode) {
        await squad.joinRoom(launch.roomCode, partyAccount.account.displayName, selectedCharacter);
      }
      handleLaunchGame(launch.mode, launch.shootFormat);
    })();
  }, [
    currentLevel.id,
    handleLaunchGame,
    handleStartRondaMatch,
    partyAccount,
    selectedCharacter,
    squad,
    voice,
  ]);

  const handlePrimaryStart = useCallback(() => {
    voice.unlockAudio();
    setGameMode(hubGameMode);
    if (hubGameMode !== 'shoot' && shootFormat === 'ffa') {
      setShootFormat('2v2');
    }
    if (partyAccount.party && partyAccount.party.memberIds.length > 1) {
      void launchWithOptionalSquad(hubGameMode, { format: shootFormat, level: currentLevel });
      return;
    }
    // Open unified format & room launcher (1v1 / 2v2 / 4v4 + Play Now or Friend Room) for ALL 3 modes!
    setShootPickerOpen(true);
  }, [currentLevel, hubGameMode, launchWithOptionalSquad, partyAccount.party, shootFormat, voice]);

  const handleSelectLevel = useCallback(
    (lvl: LevelDefinition) => {
      void launchWithOptionalSquad('parkour', { level: lvl });
    },
    [launchWithOptionalSquad]
  );

  const handleNextLevel = useCallback(() => {
    const nextIdx = (currentLevel.index + 1) % LEVELS.length;
    const nextLvl = LEVELS[nextIdx];
    setCurrentLevel(nextLvl);
    if (squad.roomCode) squad.setRoomLevel(nextLvl.id);
    voice.unlockAudio();
  }, [currentLevel.index, squad, voice]);

  const handleLevelComplete = useCallback(
    (levelId: string, score: number, stars: number, cleared: boolean, clearTime?: number) => {
      const lvl = getLevelById(levelId);
      setProgress((prev) =>
        recordLevelResult(prev, levelId, score, stars, cleared, clearTime, lvl.parTime)
      );
    },
    []
  );

  useEffect(() => {
    document.body.dataset.state = mode;
  }, [mode]);

  // Squad mates' characters standing beside mine in the lobby scene.
  const squadCompanions = (partyAccount.party?.members || [])
    .filter((m) => m.uid !== partyAccount.account.uid)
    .map((m) => {
      const roomMate = squad.members.find((rm) => rm.id === m.uid);
      return {
        key: m.uid,
        character: roomMate?.character ?? defaultCharacterForGender(m.gender),
      };
    });

  const rondaOpponents = activeRondaRoom
    ? activeRondaRoom.players.filter((p) => p.id !== 'local-host').map((p) => p.name)
    : undefined;

  return (
    <ErrorBoundary>
      {/* Always-mounted remote voice outputs so audio stays live across screens and levels */}
      <VoiceAudioOutputs
        streams={voice.remoteStreams}
        deafened={voice.deafened}
        registerAudioElement={voice.registerAudioElement}
      />

      {mode === 'ronda' ? (
        <LandscapeGuard>
          <RondaGameTable
            mode={activeRondaRoom?.mode || '1v1'}
            targetScore={activeRondaRoom?.targetScore || 21}
            playerName={partyAccount.account.displayName}
            opponents={rondaOpponents}
            entryCoins={0}
            cardBack={legacyProfile.selectedCardBack}
            tableFelt={legacyProfile.selectedFelt}
            mic={mic}
            voice={voice}
            squad={squad}
            syncSeed={activeRondaRoom?.syncSeed ?? null}
            syncSeats={activeRondaRoom?.syncSeats ?? null}
            syncCode={activeRondaRoom?.code ?? null}
            onFinishMatch={() => {}}
            onExit={() => setMode('title')}
          />
        </LandscapeGuard>
      ) : mode === 'game' ? (
        gameMode === 'shoot' ? (
          <ClashArenaView
            format={squad.roomCode ? squad.roomShootFormat : shootFormat}
            selectedCharacter={selectedCharacter}
            initialWeapon={selectedWeapon}
            graphics={graphics}
            squad={squad}
            mic={mic}
            voice={voice}
            onExit={() => setMode('title')}
          />
        ) : (
          <ZanqaGameView
            key={currentLevel.id}
            level={currentLevel}
            selectedCharacter={selectedCharacter}
            graphics={graphics}
            onUpdateGraphics={handleUpdateGraphics}
            squad={squad}
            mic={mic}
            voice={voice}
            onLevelComplete={handleLevelComplete}
            onNextLevel={currentLevel.index < LEVELS.length - 1 ? handleNextLevel : undefined}
            onOpenLevelSelect={() => setLevelSelectOpen(true)}
            onExit={() => setMode('title')}
          />
        )
      ) : (
        <LandscapeGuard>
          <ZanqaHubLobby
            account={partyAccount.account}
            party={partyAccount.party}
            invites={partyAccount.invites}
            isPartyLeader={partyAccount.isLeader}
            selectedCharacter={selectedCharacter}
            selectedGameMode={hubGameMode}
            graphics={graphics}
            squadRoomCode={squad.roomCode}
            squadCompanions={squadCompanions}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
            onOpenAccount={() => {
              partyAccount.clearFeedback();
              setAccountModalOpen(true);
            }}
            onOpenFriends={() => setFriendsOpen(true)}
            friendsPendingCount={friendsState.pendingIncoming.length}
            onOpenParty={() => {
              partyAccount.clearFeedback();
              setPartyModalOpen(true);
            }}
            onAcceptInvite={(inv) => {
              void partyAccount.acceptInvite(inv);
            }}
            onDeclineInvite={(inv) => {
              void partyAccount.declineInvite(inv);
            }}
            onOpenModal={(m) => setHubModal(m)}
            onOpenModeSelector={() => setModeSelectorOpen(true)}
            onOpenRoomCode={() => {
              voice.unlockAudio();
              setGameMode(hubGameMode);
              if (hubGameMode !== 'shoot' && shootFormat === 'ffa') setShootFormat('2v2');
              setRoomModalTab('friends');
              setRoomModalOpen(true);
            }}
            onStartPrimary={handlePrimaryStart}
          />

          {/* Game Mode Selector Modal */}
          <GameModeSelectorModal
            open={modeSelectorOpen}
            selectedMode={hubGameMode}
            onSelectMode={handleSelectHubMode}
            onClose={() => setModeSelectorOpen(false)}
          />

          {/* Account & Gender Selection Modal */}
          <AccountModal
            open={accountModalOpen}
            account={partyAccount.account}
            busy={partyAccount.busy}
            notice={partyAccount.notice}
            error={partyAccount.error}
            onSignIn={partyAccount.signInWithGmail}
            onSignOut={partyAccount.signOut}
            onSaveProfile={handleSaveProfile}
            onClose={() => setAccountModalOpen(false)}
          />

          {/* Party / Squad ID Invitation Modal */}
          <PartyPanelModal
            open={partyModalOpen}
            account={partyAccount.account}
            party={partyAccount.party}
            invites={partyAccount.invites}
            isLeader={partyAccount.isLeader}
            busy={partyAccount.busy}
            notice={partyAccount.notice}
            error={partyAccount.error}
            onSignIn={partyAccount.signInWithGmail}
            onCreateParty={partyAccount.createParty}
            onInviteById={partyAccount.inviteByAccountId}
            onJoinById={partyAccount.joinById}
            onAcceptInvite={partyAccount.acceptInvite}
            onDeclineInvite={partyAccount.declineInvite}
            onLeaveParty={partyAccount.leaveParty}
            onKickMember={partyAccount.kickMember}
            onClose={() => setPartyModalOpen(false)}
          />

          <FriendsModal
            open={friendsOpen}
            account={partyAccount.account}
            friends={friendsState}
            onSignIn={partyAccount.signInWithGmail}
            onInviteByAccountId={partyAccount.inviteByAccountId}
            onClose={() => setFriendsOpen(false)}
          />

          {/* Unified Format (1v1 / 2v2 / 4v4) & Friend Room Launcher for ALL modes */}
          {shootPickerOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Match format picker"
              data-testid="format-room-picker-modal"
              onClick={() => setShootPickerOpen(false)}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm rounded-2xl bg-[#10182b] border border-[#fb923c]/40 p-5 space-y-4 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <div className="inline-flex items-center gap-2">
                    {hubGameMode === 'ronda' ? (
                      <Spade className="w-5 h-5 text-[#fbbf24]" />
                    ) : hubGameMode === 'shoot' ? (
                      <Crosshair className="w-5 h-5 text-[#fb923c]" />
                    ) : (
                      <MapIcon className="w-5 h-5 text-[#38bdf8]" />
                    )}
                    <h2 className="font-display text-2xl font-black text-white uppercase">
                      {hubGameMode === 'ronda'
                        ? 'RONDA'
                        : hubGameMode === 'shoot'
                          ? 'ROOMSHOT'
                          : 'PARKOUR'}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShootPickerOpen(false)}
                    aria-label="Close format picker"
                    className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-white/80"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div
                  className={`grid ${hubGameMode === 'shoot' ? 'grid-cols-4' : 'grid-cols-3'} gap-2`}
                >
                  {(hubGameMode === 'shoot'
                    ? SHOOT_FORMATS
                    : SHOOT_FORMATS.filter((f) => f.id === '1v1' || f.id === '2v2' || f.id === '4v4')
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      data-testid={`picker-format-${f.id}`}
                      onClick={() => setShootFormat(f.id)}
                      className={`py-2.5 rounded-xl border text-center transition-colors ${
                        shootFormat === f.id
                          ? 'bg-[#ef4444]/25 border-[#fbbf24] text-white'
                          : 'bg-black/30 border-white/10 text-[var(--color-sand-muted)] hover:text-white'
                      }`}
                    >
                      <span className="block font-mono-tabular text-sm font-bold">{f.label}</span>
                      <span className="block text-[9px] opacity-75">{f.subtitle}</span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="launch-shoot-now"
                    onClick={() => void launchWithOptionalSquad(hubGameMode, { format: shootFormat })}
                    className="py-2.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#dc2626] text-white font-display text-lg font-black inline-flex items-center justify-center gap-1.5"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Play {shootFormat.toUpperCase()}
                  </button>
                  <button
                    type="button"
                    data-testid="picker-open-friend-room"
                    onClick={() => {
                      setGameMode(hubGameMode);
                      setShootPickerOpen(false);
                      setRoomModalTab('friends');
                      setRoomModalOpen(true);
                    }}
                    className="py-2.5 rounded-xl bg-white/10 hover:bg-white/18 text-[var(--color-sand-cream)] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Users className="w-3.5 h-3.5 text-[#38bdf8]" />
                    Friend Room
                  </button>
                </div>

                {hubGameMode === 'parkour' && (
                  <button
                    type="button"
                    onClick={() => {
                      setShootPickerOpen(false);
                      setLevelSelectOpen(true);
                    }}
                    className="w-full py-2 rounded-xl border border-white/12 bg-black/25 hover:bg-white/10 text-[11px] font-bold text-[#bae6fd] inline-flex items-center justify-center gap-1.5"
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    Choose Course ({currentLevel.name})
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Dedicated RONDA Multiplayer Room Hub */}
          <RondaRoomHub
            open={rondaHubOpen}
            playerName={partyAccount.account.displayName}
            playerLevel={1}
            coins={0}
            initialRoom={activeRondaRoom}
            onStartMatch={handleStartRondaMatch}
            onRoomChange={setActiveRondaRoom}
            onClose={() => setRondaHubOpen(false)}
          />

          {/* Minimalist Settings & Ronda Deck Modals */}
          <HubSideModals
            active={hubModal}
            graphics={graphics}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
            onUpdateGraphics={handleUpdateGraphics}
            onClose={() => setHubModal(null)}
          />
        </LandscapeGuard>
      )}

      <RoomModal
        open={roomModalOpen}
        initialTab={roomModalTab}
        selectedCharacter={selectedCharacter}
        currentLevelId={currentLevel.id}
        gameMode={gameMode}
        shootFormat={shootFormat}
        selectedWeapon={selectedWeapon}
        onChangeMode={setGameMode}
        onChangeFormat={setShootFormat}
        onChangeWeapon={setSelectedWeapon}
        squad={squad}
        mic={mic}
        voice={voice}
        onPlay={handleLaunchGame}
        onClose={() => setRoomModalOpen(false)}
      />

      <LevelSelectModal
        open={levelSelectOpen}
        currentLevelId={currentLevel.id}
        progress={progress}
        onSelect={handleSelectLevel}
        onClose={() => setLevelSelectOpen(false)}
      />
    </ErrorBoundary>
  );
}
