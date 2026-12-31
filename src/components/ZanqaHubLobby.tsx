import { useEffect } from 'react';
import {
  Check,
  Crown,
  Gamepad2,
  HeartHandshake,
  Hash,
  Layers,
  Maximize2,
  Minimize2,
  Plus,
  Settings,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { type CharacterId } from '../shared/types';
import { type GraphicsSettings } from '../game3d/graphicsSettings';
import { preloadRondaCardAssets } from '../game/rondaCardAssets';
import type {
  IncomingPartyInvite,
  PartyState,
  PlayerAccount,
} from '../hooks/usePartyAccount';
import { TitleScene3D } from './TitleScene3D';
import { CharacterAvatar } from './CharacterAvatar';
import { type HubModalKind } from './HubSideModals';
import { type HubGameMode } from './GameModeSelectorModal';

interface ZanqaHubLobbyProps {
  account: PlayerAccount;
  party: PartyState | null;
  invites: IncomingPartyInvite[];
  isPartyLeader: boolean;
  selectedCharacter: CharacterId;
  selectedGameMode: HubGameMode;
  graphics: GraphicsSettings;
  squadRoomCode: string | null;
  squadCompanions: Array<{ key: string; character: CharacterId }>;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenAccount: () => void;
  onOpenParty: () => void;
  onOpenFriends: () => void;
  friendsPendingCount: number;
  onAcceptInvite: (invite: IncomingPartyInvite) => void;
  onDeclineInvite: (invite: IncomingPartyInvite) => void;
  onOpenModal: (modal: HubModalKind) => void;
  onOpenModeSelector: () => void;
  onOpenRoomCode: () => void;
  onStartPrimary: () => void;
}

const MODE_CTA_META: Record<
  HubGameMode,
  { title: string; subtitle: string; symbol: string; gradient: string; label: string }
> = {
  ronda: {
    title: 'RONDA',
    subtitle: 'START MATCH',
    symbol: '♠',
    label: 'RONDA',
    gradient:
      'from-[#5a160c]/95 via-[#9a2810]/95 to-[#dc4c16]/95 hover:from-[#7c1d0d] hover:via-[#b93112] hover:to-[#f97316] border-[#fb923c] shadow-[0_0_28px_rgba(249,115,22,0.5)]',
  },
  shoot: {
    title: 'ROOMSHOT',
    subtitle: 'START ARENA',
    symbol: '◎',
    label: 'Roomshot',
    gradient:
      'from-[#4c0519]/95 via-[#9f1239]/95 to-[#ea580c]/95 hover:from-[#881337] hover:via-[#be123c] hover:to-[#f97316] border-[#fb7185] shadow-[0_0_28px_rgba(244,63,94,0.5)]',
  },
  parkour: {
    title: 'PARKOUR',
    subtitle: 'START RUN',
    symbol: '▲',
    label: 'Parkour',
    gradient:
      'from-[#082f49]/95 via-[#0369a1]/95 to-[#0ea5e9]/95 hover:from-[#0c4a6e] hover:via-[#0284c7] hover:to-[#38bdf8] border-[#7dd3fc] shadow-[0_0_28px_rgba(56,189,248,0.45)]',
  },  bots: {
    title: 'BOT ARENA',
    subtitle: 'VERDANT RIDGE',
    symbol: '🤖',
    label: 'Bot Arena',
    gradient:
      'from-[#022c22]/95 via-[#065f46]/95 to-[#047857]/95 hover:from-[#064e3b] hover:via-[#065f46] hover:to-[#10b981] border-[#6ee7b7] shadow-[0_0_28px_rgba(52,211,153,0.45)]',
  },
};

export function ZanqaHubLobby({
  account,
  party,
  invites,
  isPartyLeader,
  selectedCharacter,
  selectedGameMode,
  graphics,
  squadRoomCode,
  squadCompanions,
  isFullscreen,
  onToggleFullscreen,
  onOpenAccount,
  onOpenParty,
  onOpenFriends,
  friendsPendingCount,
  onAcceptInvite,
  onDeclineInvite,
  onOpenModal,
  onOpenModeSelector,
  onOpenRoomCode,
  onStartPrimary,
}: ZanqaHubLobbyProps) {
  // Warm-preload all 40 Ronda card textures in the background
  useEffect(() => {
    void preloadRondaCardAssets();
  }, []);

  const ctaMeta = MODE_CTA_META[selectedGameMode];
  const inParty = Boolean(party && party.memberIds.length > 0);
  const otherMembers = (party?.members || []).filter((m) => m.uid !== account.uid).slice(0, 3);
  const pendingInvite = invites[0] || null;
  const partySubtitle =
    inParty && party!.memberIds.length > 1
      ? isPartyLeader
        ? `LAUNCH SQUAD (${party!.memberIds.length})`
        : 'WAITING FOR LEADER'
      : ctaMeta.subtitle;

  return (
    <div
      data-testid="zanqa-hub-lobby"
      data-selected-mode={selectedGameMode}
      data-gender={account.gender}
      className="lobby-container bg-gradient-to-b from-[#181030] via-[#5a2d4a] to-[#1a0f2e]"
    >
      {/* Live 3D Moroccan Rooftop Sunset Stage with Gender-Linked Hero Character */}
      <TitleScene3D
        quality={graphics.quality}
        fpsCap={graphics.fpsCap}
        selectedCharacter={selectedCharacter}
        gender={account.gender}
        companions={squadCompanions}
      />

      {/* Subtle vignette so HUD text stays crisp over golden-hour WebGL sky */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          background:
            'radial-gradient(circle at 52% 45%, rgba(0,0,0,0) 40%, rgba(10,12,24,0.48) 100%)',
        }}
      />

      {/* Top-Center Incoming Party Invite Banner */}
      {pendingInvite && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-40 rounded-xl bg-[#0f172a]/95 border border-amber-400/50 px-3.5 py-2 shadow-2xl flex items-center gap-3 backdrop-blur-md">
          <div className="text-left leading-tight">
            <p className="text-xs font-black text-white">{pendingInvite.fromName}</p>
            <p className="text-[10px] font-mono-tabular text-amber-200/80">
              Invited you to Squad ({pendingInvite.fromAccountId})
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAcceptInvite(pendingInvite)}
            aria-label="Accept squad invite"
            className="w-7 h-7 rounded-lg bg-emerald-500 text-[#052e16] flex items-center justify-center hover:brightness-110"
          >
            <Check className="w-4 h-4 stroke-[3]" />
          </button>
          <button
            type="button"
            onClick={() => onDeclineInvite(pendingInvite)}
            aria-label="Decline squad invite"
            className="w-7 h-7 rounded-lg bg-white/10 text-white/80 flex items-center justify-center hover:bg-white/20"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* GRID ROW 1: MINIMALIST TOP BAR */}
      <header className="lobby-header relative z-10">
        {/* Top-Left: Account + Copyable ID + Gender Indicator */}
        <button
          type="button"
          data-testid="hub-account-btn"
          onClick={onOpenAccount}
          className="flex items-center gap-2.5 bg-[#0f172a]/82 hover:bg-[#16213a]/90 backdrop-blur-md border-b border-r border-white/15 pl-3 pr-5 h-11 shadow-xl transition-colors"
          style={{ clipPath: 'polygon(0 0, 100% 0, calc(100% - 14px) 100%, 0 100%)' }}
        >
          <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center text-[#fb923c] shrink-0">
            <UserCircle2 className="w-4 h-4" />
          </div>
          <div className="text-left leading-tight min-w-0">
            <span className="block text-xs sm:text-sm font-black text-white truncate max-w-[120px] sm:max-w-[160px]">
              {account.displayName}
            </span>
            <span className="block text-[10px] font-mono-tabular text-[#38bdf8]">
              ID: {account.accountId} · {account.gender === 'female' ? 'F' : 'M'}
            </span>
          </div>
        </button>

        {/* Top-Right: Fullscreen Toggle + Settings */}
        <div
          className="flex items-center gap-1.5 bg-[#0f172a]/82 backdrop-blur-md border-b border-l border-white/15 pl-5 pr-3 h-11 shadow-xl shrink-0"
          style={{ clipPath: 'polygon(14px 0, 100% 0, 100% 100%, 0 100%)' }}
        >
          <button
            type="button"
            data-testid="hub-fullscreen-toggle"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="w-8 h-8 rounded-lg hover:bg-white/12 border border-white/12 flex items-center justify-center text-[#38bdf8] hover:text-white transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            data-testid="hub-settings-btn"
            onClick={() => onOpenModal('settings')}
            aria-label="Settings"
            title="Settings"
            className="w-8 h-8 rounded-lg hover:bg-white/12 border border-white/12 flex items-center justify-center text-white transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* GRID ROW 2: CENTER STAGE (CLEAN ZANQA LOGO IN TOP SKY, UNOBSTRUCTED 3D HERO BELOW) */}
      <div className="lobby-body relative z-10">
        {/* Left Minimal Action Rail: Deck, Account/Character, Squad */}
        <aside className="flex items-center shrink-0">
          <div className="flex flex-col gap-1.5 bg-[#0f172a]/76 backdrop-blur-md border-y border-r border-white/15 rounded-r-2xl py-2 px-1.5 sm:px-2 shadow-xl">
            <button
              type="button"
              data-testid="hub-dock-deck"
              onClick={() => onOpenModal('deck')}
              title="Cards Deck"
              aria-label="Cards Deck"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl hover:bg-white/12 flex items-center justify-center text-white/90 hover:text-[#fde68a] transition-colors"
            >
              <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
            <button
              type="button"
              onClick={onOpenAccount}
              title="Character & Account"
              aria-label="Character and Account"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl hover:bg-white/12 flex items-center justify-center text-white/90 hover:text-[#38bdf8] transition-colors"
            >
              <UserCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
            <button
              type="button"
              data-testid="hub-dock-party"
              onClick={onOpenParty}
              title="Squad Party"
              aria-label="Squad Party"
              className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl hover:bg-white/12 flex items-center justify-center text-white/90 hover:text-[#fb923c] transition-colors"
            >
              <Users className="w-4 h-4 sm:w-5 sm:h-5" />
              {invites.length > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              )}
            </button>
          </div>
        </aside>

        {/* Center Stage: Keep clear so 3D character stands in front of rear Arabic "الزنقة" backdrop */}
        <main className="flex-1 flex flex-col items-center justify-start self-stretch pointer-events-none select-none">
          <h1 className="sr-only">الزنقة - ZANQA</h1>
          {squadRoomCode && (
            <button
              type="button"
              onClick={onOpenRoomCode}
              className="pointer-events-auto mt-1 px-3 py-1 rounded-full bg-[#0f172a]/88 border border-[#38bdf8]/55 text-[11px] font-mono-tabular font-bold text-[#38bdf8] shadow-lg"
            >
              Room {squadRoomCode}
            </button>
          )}
        </main>

        {/* Right Rail: Real Squad Slots (ZERO dummy bots) */}
        <aside
          aria-label="Squad slots"
          className="flex flex-col gap-1.5 sm:gap-2 bg-[#0f172a]/76 backdrop-blur-md border-y border-l border-white/15 rounded-l-2xl p-1.5 sm:p-2 shadow-xl shrink-0"
        >
          {[0, 1, 2].map((idx) => {
            const member = otherMembers[idx];
            return (
              <button
                key={idx}
                type="button"
                data-testid={`hub-party-slot-${idx}`}
                onClick={onOpenParty}
                title={member ? `${member.displayName} (${member.accountId})` : 'Invite by Account ID'}
                aria-label={member ? member.displayName : 'Invite player by Account ID'}
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border flex flex-col items-center justify-center transition-all hover:scale-105 ${
                  member
                    ? 'bg-[#38bdf8]/20 border-[#38bdf8]/65 text-white'
                    : 'bg-white/6 hover:bg-white/14 border-white/18 text-white/75 hover:border-[#fb923c]/60'
                }`}
              >
                {member ? (
                  <>
                    {party?.leaderId === member.uid && (
                      <Crown className="w-2.5 h-2.5 text-amber-400 -mb-0.5" />
                    )}
                    <CharacterAvatar
                      character={
                        squadCompanions.find((c) => c.key === member.uid)?.character ??
                        'youssef'
                      }
                      size={26}
                    />
                  </>
                ) : (
                  <Plus className="w-4 h-4" />
                )}
              </button>
            );
          })}
        </aside>
      </div>

      {/* GRID ROW 3: MINIMALIST FOOTER */}
      <footer className="lobby-footer relative z-10">
        {/* Bottom-Left: Room Code + Squad Controls */}
        <div
          className="flex items-center gap-1.5 bg-[#0f172a]/84 backdrop-blur-md border-t border-r border-white/15 pl-3 pr-6 h-11 shadow-xl shrink-0"
          style={{ clipPath: 'polygon(0 0, calc(100% - 14px) 0, 100% 100%, 0 100%)' }}
        >
          <button
            type="button"
            data-testid="hub-room-code-btn"
            onClick={onOpenRoomCode}
            className="px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Hash className="w-3.5 h-3.5 text-[#38bdf8]" />
            Room Code
          </button>
          <button
            type="button"
            data-testid="hub-party-btn"
            onClick={onOpenParty}
            className="relative px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Users className="w-3.5 h-3.5 text-[#fb923c]" />
            Squad{inParty ? ` (${party!.memberIds.length}/4)` : ''}
            {invites.length > 0 && (
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            )}
          </button>
          <button
            type="button"
            data-testid="hub-friends-btn"
            onClick={onOpenFriends}
            className="relative px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <HeartHandshake className="w-3.5 h-3.5 text-rose-300" />
            Friends
            {friendsPendingCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-0.5 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
                {friendsPendingCount}
              </span>
            )}
          </button>
        </div>

        {/* Bottom-Right: Mode Selector + Primary Start Button */}
        <div className="flex items-end gap-2 pr-2.5 sm:pr-5 pb-2 sm:pb-3 shrink-0">
          <button
            type="button"
            data-testid="hub-mode-selector-btn"
            onClick={onOpenModeSelector}
            className="px-3 py-2 sm:py-2.5 rounded-xl bg-[#0f172a]/88 hover:bg-[#1e293b] border border-white/20 text-xs font-bold text-[#fde68a] hover:text-white inline-flex items-center gap-1.5 shadow-xl transition-colors whitespace-nowrap"
          >
            <Gamepad2 className="w-4 h-4" />
            {ctaMeta.label}
          </button>

          <button
            type="button"
            data-testid="hub-ronda-cta"
            onClick={onStartPrimary}
            className={`group relative overflow-hidden px-5 sm:px-7 py-2 sm:py-2.5 rounded-xl bg-gradient-to-r border-2 transition-all duration-200 hover:scale-[1.03] active:scale-[0.98] ${ctaMeta.gradient}`}
          >
            <span className="relative flex items-center gap-2.5">
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 border-[#fed7aa]/85 bg-black/25 flex items-center justify-center text-[#fef08a] font-display text-base sm:text-lg font-black shrink-0">
                {ctaMeta.symbol}
              </span>
              <span className="text-left leading-none">
                <span className="block font-display text-xl sm:text-2xl font-black tracking-wide text-white whitespace-nowrap">
                  {ctaMeta.title}
                </span>
                <span className="mt-0.5 block text-[9px] sm:text-[10px] font-bold tracking-[0.14em] text-[#fed7aa] uppercase whitespace-nowrap">
                  {partySubtitle}
                </span>
              </span>
            </span>
          </button>
        </div>
      </footer>
    </div>
  );
}
