import { useState } from 'react';
import { Check, Copy, Crown, LogIn, Plus, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { defaultCharacterForGender } from '../shared/account';
import { CharacterAvatar } from './CharacterAvatar';
import type {
  IncomingPartyInvite,
  PartyState,
  PlayerAccount,
} from '../hooks/usePartyAccount';

interface PartyPanelModalProps {
  open: boolean;
  account: PlayerAccount;
  party: PartyState | null;
  invites: IncomingPartyInvite[];
  isLeader: boolean;
  busy: boolean;
  notice: string | null;
  error: string | null;
  onSignIn: () => Promise<boolean>;
  onCreateParty: () => Promise<string | null>;
  onInviteById: (id: string) => Promise<boolean>;
  onJoinById: (id: string) => Promise<boolean>;
  onAcceptInvite: (invite: IncomingPartyInvite) => Promise<boolean>;
  onDeclineInvite: (invite: IncomingPartyInvite) => Promise<void>;
  onLeaveParty: () => Promise<void>;
  onKickMember: (uid: string) => Promise<void>;
  onClose: () => void;
}

export function PartyPanelModal({
  open,
  account,
  party,
  invites,
  isLeader,
  busy,
  notice,
  error,
  onSignIn,
  onCreateParty,
  onInviteById,
  onJoinById,
  onAcceptInvite,
  onDeclineInvite,
  onLeaveParty,
  onKickMember,
  onClose,
}: PartyPanelModalProps) {
  const [inviteInput, setInviteInput] = useState('');
  const [joinInput, setJoinInput] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  if (!open) return null;

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1500);
    } catch {
      // ignore
    }
  };

  const slots = Array.from({ length: 4 }, (_, i) => party?.members[i] || null);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Squad party"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 @container"
    >
      <div className="w-[min(94%,620px)] max-h-[92%] overflow-y-auto rounded-2xl bg-[#10182b] border border-white/15 p-3.5 shadow-2xl space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#38bdf8]/15 border border-[#38bdf8]/35 flex items-center justify-center text-[#38bdf8]">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-xl font-black text-white leading-tight">
                SQUAD PARTY
              </h2>
              <p className="text-[11px] text-white/60">
                {party
                  ? `Squad ${party.id} · ${party.memberIds.length}/4 players`
                  : 'Group up by Account ID to launch together'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close squad party"
            className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-white/75"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Own Account ID bar */}
        <div className="rounded-xl bg-black/35 border border-white/10 px-3.5 py-2 flex items-center justify-between gap-2">
          <div className="text-xs text-white/70">
            Your ID:{' '}
            <span className="font-mono-tabular font-black text-[#38bdf8]">{account.accountId}</span>
          </div>
          <button
            type="button"
            onClick={() => handleCopy(party ? party.id : account.accountId)}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            {copiedId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            {copiedId ? 'Copied' : party ? 'Copy Squad ID' : 'Copy My ID'}
          </button>
        </div>

        {!account.signedIn ? (
          <div className="rounded-xl bg-white/5 border border-white/10 p-4 text-center space-y-3">
            <p className="text-xs text-white/75">
              Sign in with your Gmail account to create a squad, invite friends by Account ID, and enter any game mode together automatically.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={onSignIn}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#dc2626] text-white font-display text-base font-black inline-flex items-center gap-2 hover:brightness-110 transition-all"
            >
              <LogIn className="w-4 h-4" />
              Sign In With Gmail
            </button>
          </div>
        ) : (
          <>
            {/* Real Squad Slots (zero bots / zero dummies) */}
            <div className="grid grid-cols-2 @lg:grid-cols-4 gap-2">
              {slots.map((member, idx) =>
                member ? (
                  <div
                    key={member.uid}
                    className="rounded-xl bg-white/5 border border-white/15 px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <CharacterAvatar character={defaultCharacterForGender(member.gender)} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {party?.leaderId === member.uid && (
                          <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        )}
                        <span className="text-sm font-bold text-white truncate">
                          {member.displayName}
                        </span>
                      </div>
                      <span className="block text-[10px] font-mono-tabular text-white/50">
                        {member.accountId} · {member.gender === 'female' ? 'F' : 'M'}
                      </span>
                    </div>
                    {isLeader && member.uid !== account.uid && (
                      <button
                        type="button"
                        onClick={() => onKickMember(member.uid)}
                        aria-label={`Remove ${member.displayName}`}
                        className="w-7 h-7 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 flex items-center justify-center shrink-0"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    key={`empty-${idx}`}
                    className="rounded-xl bg-black/25 border border-dashed border-white/12 px-2.5 py-2 flex items-center gap-2 text-white/35"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-semibold">Open Slot</span>
                  </div>
                )
              )}
            </div>

            {/* Incoming Invites */}
            {invites.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] uppercase tracking-[0.14em] text-amber-300 font-bold">
                  Incoming Invites
                </p>
                {invites.map((inv) => (
                  <div
                    key={inv.id}
                    className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{inv.fromName}</p>
                      <p className="text-[10px] font-mono-tabular text-amber-200/75">
                        {inv.fromAccountId} · Squad {inv.partyId}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onAcceptInvite(inv)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500 text-black text-[11px] font-black"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDeclineInvite(inv)}
                        className="px-2.5 py-1 rounded-lg bg-white/10 text-white/80 text-[11px] font-bold"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Invite by Account ID */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/60">
                Invite Player by Account ID
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inviteInput}
                  maxLength={8}
                  onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                  placeholder="ZQ48K2"
                  className="flex-1 rounded-xl bg-black/40 border border-white/15 px-3 py-2 font-mono-tabular text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#38bdf8]"
                />
                <button
                  type="button"
                  disabled={busy || !inviteInput.trim()}
                  onClick={async () => {
                    const ok = await onInviteById(inviteInput);
                    if (ok) setInviteInput('');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#38bdf8] text-[#08101c] text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-45"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Invite
                </button>
              </div>
            </div>

            {/* Join Squad by Leader Account ID or Squad ID */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/60">
                Join Squad by ID
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={joinInput}
                  maxLength={8}
                  onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                  placeholder="ZQ48K2 or P4K9M2"
                  className="flex-1 rounded-xl bg-black/40 border border-white/15 px-3 py-2 font-mono-tabular text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#fb923c]"
                />
                <button
                  type="button"
                  disabled={busy || !joinInput.trim()}
                  onClick={async () => {
                    const ok = await onJoinById(joinInput);
                    if (ok) setJoinInput('');
                  }}
                  className="px-4 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-black whitespace-nowrap shrink-0 disabled:opacity-45"
                >
                  Join
                </button>
              </div>
            </div>

            {(error || notice) && (
              <p className={`text-xs font-semibold ${error ? 'text-rose-400' : 'text-emerald-400'}`}>
                {error || notice}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              {party ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onLeaveParty}
                  className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-rose-200 text-xs font-bold"
                >
                  Leave Squad
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onCreateParty}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#f97316] to-[#dc2626] text-white text-xs font-black"
                >
                  Create Squad
                </button>
              )}
              <span className="text-[11px] text-white/45 text-right">
                Leader picks any mode to pull the whole squad in.
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
