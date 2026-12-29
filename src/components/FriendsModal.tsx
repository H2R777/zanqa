import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  DoorOpen,
  Gamepad2,
  LogIn,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { PlayerAccount } from '../hooks/usePartyAccount';
import type { Friendship, UseFriendsReturn } from '../hooks/useFriends';
import type { RoomInvite } from '../hooks/useRoomInvites';
import { defaultCharacterForGender } from '../shared/account';
import { CharacterAvatar } from './CharacterAvatar';

interface FriendsModalProps {
  open: boolean;
  account: PlayerAccount;
  friends: UseFriendsReturn;
  onSignIn: () => Promise<boolean>;
  onInviteByAccountId: (id: string) => Promise<boolean>;
  /** Room code I am currently in (if any) — used for the Room invite hint. */
  myRoomCode?: string | null;
  /** Invite a friend straight into my room with one tap (no code typing for them). */
  onInviteFriendToRoom?: (friend: Friendship) => Promise<string>;
  /** Incoming room invite waiting for me. */
  roomInvite?: RoomInvite | null;
  onJoinRoomInvite?: (invite: RoomInvite) => void;
  onDismissRoomInvite?: () => void;
  onClose: () => void;
}

/**
 * Persistent friends list: add players by Account ID, accept/decline
 * requests, see who is currently in a squad, invite friends into your
 * squad or straight into your room (one tap, no room code to type), and
 * remove friends. Friendships never expire.
 *
 * Layout: compact and landscape-friendly — on wide screens the panel is a
 * short two-column strip (add/requests left, friends right) instead of one
 * tall column covering the whole phone.
 */
export function FriendsModal({
  open,
  account,
  friends,
  onSignIn,
  onInviteByAccountId,
  myRoomCode,
  onInviteFriendToRoom,
  roomInvite,
  onJoinRoomInvite,
  onDismissRoomInvite,
  onClose,
}: FriendsModalProps) {
  const [addInput, setAddInput] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Keep names/online status fresh while the panel is open.
  useEffect(() => {
    if (!open) return;
    friends.retryLists();
    void friends.refreshProfiles();
    const t = setInterval(() => void friends.refreshProfiles(), 20000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const accepted = friends.friendships.filter((f) => f.status === 'accepted');
  const incoming = friends.pendingIncoming;
  const outgoing = friends.friendships.filter(
    (f) => f.status === 'pending' && f.requesterUid === account.uid
  );

  const handleAdd = async () => {
    const err = await friends.addFriendByAccountId(addInput);
    if (err) {
      setFeedback(err);
      return;
    }
    setFeedback('Friend request sent ✓');
    setAddInput('');
  };

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(account.accountId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const row = (f: Friendship, actions: React.ReactNode) => (
    <div
      key={f.id}
      className="rounded-xl bg-white/5 border border-white/15 px-2.5 py-2 flex items-center gap-2.5"
    >
      <span className="relative shrink-0">
        <CharacterAvatar character={defaultCharacterForGender(f.otherGender)} size={34} />
        <span
          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[#10182b] ${
            f.otherInSquad ? 'bg-emerald-400' : 'bg-white/35'
          }`}
        />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-[13px] font-bold text-white truncate">{f.otherName}</span>
        <span className="block text-[10px] font-mono-tabular text-white/50">
          {f.otherAccountId} · {f.otherInSquad ? 'In Squad' : 'Offline'}
        </span>
      </span>
      <span className="flex items-center gap-1.5 shrink-0">{actions}</span>
    </div>
  );

  const iconBtn =
    'w-8 h-8 rounded-lg flex items-center justify-center hover:brightness-110 disabled:opacity-40 shrink-0';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Friends"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 @container"
    >
      <div className="w-[min(94%,720px)] max-h-[92%] overflow-y-auto rounded-2xl bg-[#10182b] border border-white/15 p-3.5 sm:p-4 shadow-2xl space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-400/35 flex items-center justify-center text-rose-300">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-black text-white leading-tight">FRIENDS</h2>
              <p className="text-[11px] text-white/60">
                {account.signedIn
                  ? `${accepted.length} friend${accepted.length === 1 ? '' : 's'} saved`
                  : 'Your permanent friends list'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close friends"
            className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-white/75"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Incoming room invite (one-tap join, no code typing) */}
        {roomInvite && (
          <div className="rounded-xl bg-emerald-400/10 border border-emerald-400/45 px-3 py-2 flex items-center gap-2">
            <DoorOpen className="w-4 h-4 text-emerald-300 shrink-0" />
            <p className="flex-1 min-w-0 text-xs text-emerald-100/90 truncate">
              <b>{roomInvite.fromName}</b> invited you to room{' '}
              <b className="font-mono-tabular">{roomInvite.roomCode}</b>
            </p>
            <button
              type="button"
              onClick={() => onJoinRoomInvite?.(roomInvite)}
              className="h-8 px-3 rounded-lg bg-emerald-400 text-[#052e16] text-[11px] font-black hover:brightness-110 shrink-0"
            >
              Join Room
            </button>
            <button
              type="button"
              onClick={() => onDismissRoomInvite?.()}
              aria-label="Dismiss room invite"
              className="w-8 h-8 rounded-lg bg-white/10 text-white/75 flex items-center justify-center hover:bg-white/20 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {!account.signedIn ? (
          <div className="rounded-xl bg-white/5 border border-white/10 p-4 text-center space-y-3">
            <p className="text-xs text-white/75">
              Sign in with Gmail to add friends by Account ID, keep them saved forever, and invite
              them straight into your squad.
            </p>
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#dc2626] text-white font-display text-base font-black inline-flex items-center gap-2 hover:brightness-110 transition-all"
            >
              <LogIn className="w-4 h-4" /> Sign In With Gmail
            </button>
          </div>
        ) : (
          <div className="grid gap-3 @lg:grid-cols-[1fr_1.05fr] items-start">
            {/* Left column: my ID, add-by-ID, requests */}
            <div className="space-y-3 min-w-0">
              <div className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
                <div className="text-xs text-white/70 truncate">
                  Your ID:{' '}
                  <span className="font-mono-tabular font-black text-[#38bdf8]">
                    {account.accountId}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyId()}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    value={addInput}
                    onChange={(e) => setAddInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleAdd();
                    }}
                    placeholder="Friend Account ID (e.g. ZQ48K2)"
                    maxLength={10}
                    className="flex-1 min-w-0 rounded-xl bg-black/35 border border-white/15 px-3 py-2 text-sm font-mono-tabular font-bold text-white placeholder:text-white/35 outline-none focus:border-[#38bdf8]/60"
                  />
                  <button
                    type="button"
                    disabled={friends.busy || !addInput.trim()}
                    onClick={() => void handleAdd()}
                    className="px-3 rounded-xl bg-gradient-to-r from-[#f97316] to-[#dc2626] text-white text-sm font-black inline-flex items-center gap-1.5 hover:brightness-110 disabled:opacity-40 shrink-0"
                  >
                    <UserPlus className="w-4 h-4" /> Add
                  </button>
                </div>
                {feedback && <p className="text-[11px] text-amber-200/90">{feedback}</p>}
                {friends.listError && (
                  <p className="text-[11px] text-rose-300/90">{friends.listError}</p>
                )}
                {friends.rulesMissing && !friends.inviteWorking && (
                  <div className="rounded-xl bg-amber-400/10 border border-amber-400/40 px-3 py-2.5 space-y-2">
                    <p className="text-xs font-bold text-amber-200">
                      One-time setup needed (about 1 minute):
                    </p>
                    <ol className="list-decimal ml-4 space-y-1 text-[11px] leading-relaxed text-amber-100/85">
                      <li>
                        Open{' '}
                        <a
                          href="https://console.firebase.google.com"
                          target="_blank"
                          rel="noreferrer"
                          className="underline font-bold"
                        >
                          console.firebase.google.com
                        </a>{' '}
                        → project <b>electric-dimension-htpdm</b>.
                      </li>
                      <li>
                        Go to <b>Firestore Database</b> → <b>Rules</b> tab (pick the{' '}
                        <b>ai-studio-zanqa…</b> database at the top if asked).
                      </li>
                      <li>
                        Replace the rules with the contents of <b>firestore.rules</b> from the
                        GitHub repo (<b>H2R777/zanqa</b>) and click <b>Publish</b>.
                      </li>
                      <li>Come back here and tap Retry — no redeploy needed.</li>
                    </ol>
                    <button
                      type="button"
                      onClick={() => friends.retryLists()}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 text-[#3a2a00] text-[11px] font-black hover:brightness-110"
                    >
                      Retry
                    </button>
                  </div>
                )}
              </div>

              {/* Incoming requests */}
              {incoming.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-amber-300 font-bold">
                    Friend Requests ({incoming.length})
                  </p>
                  {incoming.map((f) =>
                    row(
                      f,
                      <>
                        <button
                          type="button"
                          disabled={friends.busy}
                          onClick={() => void friends.acceptFriendship(f)}
                          aria-label={`Accept ${f.otherName}`}
                          className={`${iconBtn} bg-emerald-500 text-[#052e16]`}
                        >
                          <Check className="w-4 h-4 stroke-[3]" />
                        </button>
                        <button
                          type="button"
                          disabled={friends.busy}
                          onClick={() => void friends.removeFriendship(f)}
                          aria-label={`Decline ${f.otherName}`}
                          className={`${iconBtn} bg-white/10 text-white/80 hover:bg-white/20`}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    )
                  )}
                </div>
              )}

              {/* Outgoing requests */}
              {outgoing.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-white/45 font-bold">
                    Sent Requests
                  </p>
                  {outgoing.map((f) =>
                    row(
                      f,
                      <button
                        type="button"
                        disabled={friends.busy}
                        onClick={() => void friends.removeFriendship(f)}
                        aria-label={`Cancel request to ${f.otherName}`}
                        className="h-8 px-2.5 rounded-lg bg-white/10 text-white/75 text-[11px] font-bold flex items-center justify-center hover:bg-white/20 disabled:opacity-40"
                      >
                        Cancel
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Right column: friends list */}
            <div className="space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] uppercase tracking-[0.14em] text-white/45 font-bold">
                  My Friends
                </p>
                <p className="text-[10px] text-white/45 truncate">
                  {myRoomCode ? (
                    <>
                      Room <b className="font-mono-tabular text-sky-300">{myRoomCode}</b> · tap{' '}
                      <b className="text-sky-300">Room</b> to bring a friend in
                    </>
                  ) : (
                    <>
                      Tap <b className="text-sky-300">Room</b> on a friend to invite them into a room
                    </>
                  )}
                </p>
              </div>
              {accepted.length === 0 ? (
                <p className="text-xs text-white/50 rounded-xl bg-white/5 border border-white/10 px-3 py-2.5">
                  No friends yet. Share your Account ID {account.accountId} so players can add you,
                  or add a friend by their ID on the left.
                </p>
              ) : (
                <div className="space-y-2 max-h-[200px] overflow-y-auto pr-0.5">
                  {accepted.map((f) =>
                    row(
                      f,
                      <>
                        <button
                          type="button"
                          disabled={friends.busy || !f.otherAccountId}
                          onClick={async () => {
                            const ok = await onInviteByAccountId(f.otherAccountId);
                            setFeedback(
                              ok ? `Squad invite sent to ${f.otherName} ✓` : 'Could not send invite.'
                            );
                          }}
                          aria-label={`Invite ${f.otherName} to squad`}
                          className="h-8 px-2.5 rounded-lg bg-gradient-to-r from-[#f97316] to-[#dc2626] text-white text-[11px] font-black flex items-center gap-1 hover:brightness-110 disabled:opacity-40 shrink-0"
                        >
                          <Gamepad2 className="w-3.5 h-3.5" /> Squad
                        </button>
                        <button
                          type="button"
                          disabled={friends.busy}
                          onClick={async () => {
                            if (!onInviteFriendToRoom) return;
                            setFeedback(await onInviteFriendToRoom(f));
                          }}
                          aria-label={`Invite ${f.otherName} into your room`}
                          className="h-8 px-2.5 rounded-lg bg-[#38bdf8]/20 border border-sky-400/40 text-sky-200 text-[11px] font-black flex items-center gap-1 hover:bg-[#38bdf8]/35 disabled:opacity-40 shrink-0"
                        >
                          <DoorOpen className="w-3.5 h-3.5" /> Room
                        </button>
                        <button
                          type="button"
                          disabled={friends.busy}
                          onClick={() => void friends.removeFriendship(f)}
                          aria-label={`Remove ${f.otherName}`}
                          className={`${iconBtn} bg-rose-500/15 hover:bg-rose-500/30 text-rose-300`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
