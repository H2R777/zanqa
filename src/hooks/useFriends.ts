import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';

/**
 * Persistent friends system with TWO transports, merged into one list:
 *
 * 1. `friendships` collection — one doc per pair (`${minUid}_${maxUid}`).
 *    Preferred source; needs the friendships rules in firestore.rules to be
 *    published to Firebase.
 * 2. `partyInvites` collection — the pre-existing squad-invite channel,
 *    already allowed by the deployed rules. Used automatically whenever the
 *    friendships collection is permission-denied (rules not yet published),
 *    so friends work with zero server setup. An accepted invite (either
 *    accepted in Friends or accepted as a squad invite) counts as a friend.
 *
 * Either way: add by Account ID, accept/decline requests, remove friends,
 * see who is currently in a squad, and friendships never expire.
 */

export type FriendshipStatus = 'pending' | 'accepted';
export type FriendshipSource = 'friendships' | 'invite';

export interface Friendship {
  id: string;
  source: FriendshipSource;
  requesterUid: string;
  status: FriendshipStatus;
  otherUid: string;
  otherName: string;
  otherAccountId: string;
  otherGender: 'male' | 'female';
  otherInSquad: boolean;
}

interface BaseEntry {
  id: string;
  source: FriendshipSource;
  requesterUid: string;
  status: FriendshipStatus;
  otherUid: string;
}

interface FriendProfile {
  displayName: string;
  accountId: string;
  gender: 'male' | 'female';
  inSquad: boolean;
}

export interface UseFriendsOptions {
  myName?: string;
  myAccountId?: string;
  getPartyId?: () => string;
  createParty?: () => Promise<string | null>;
}

function pairIdFor(a: string, b: string): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

function normalizeAccountId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function errCode(err: unknown): string {
  return (err as { code?: string })?.code ?? '';
}
function isDenied(err: unknown): boolean {
  const code = errCode(err);
  return code === 'permission-denied' || code === 'failed-precondition';
}

export function useFriends(myUid: string | null, opts?: UseFriendsOptions) {
  const [primaryEntries, setPrimaryEntries] = useState<BaseEntry[]>([]);
  const [inviteEntries, setInviteEntries] = useState<BaseEntry[]>([]);
  const [profiles, setProfiles] = useState<Map<string, FriendProfile>>(new Map());
  const [listError, setListError] = useState<string | null>(null);
  const [rulesMissing, setRulesMissing] = useState(false);
  const [inviteWorking, setInviteWorking] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [busy, setBusy] = useState(false);

  const optsRef = useRef(opts);
  optsRef.current = opts;
  const rulesMissingRef = useRef(false);
  rulesMissingRef.current = rulesMissing;

  // ---- Source 1: friendships collection (preferred) ----
  useEffect(() => {
    setPrimaryEntries([]);
    if (!myUid) return;
    const byId = new Map<string, BaseEntry>();
    const emit = () => setPrimaryEntries([...byId.values()]);
    const onErr = (err: unknown) => {
      console.warn('[FRIENDS] friendships subscription error:', err);
      if (isDenied(err)) {
        setRulesMissing(true);
      } else {
        setListError('Friends list unavailable right now. Please try again shortly.');
      }
    };
    const addSnap = (snap: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => {
      setRulesMissing(false);
      setListError(null);
      snap.docs.forEach((d) => {
        const data = d.data();
        const uidA = String(data.uidA || '');
        const uidB = String(data.uidB || '');
        byId.set(d.id, {
          id: d.id,
          source: 'friendships',
          requesterUid: String(data.requesterUid || ''),
          status: data.status === 'accepted' ? 'accepted' : 'pending',
          otherUid: uidA === myUid ? uidB : uidA,
        });
      });
      emit();
    };
    const qA = query(collection(db, 'friendships'), where('uidA', '==', myUid), limit(50));
    const qB = query(collection(db, 'friendships'), where('uidB', '==', myUid), limit(50));
    const unsubA = onSnapshot(qA, addSnap, onErr);
    const unsubB = onSnapshot(qB, addSnap, onErr);
    return () => {
      unsubA();
      unsubB();
    };
  }, [myUid, retryTick]);

  // ---- Source 2: partyInvites (already allowed by deployed rules) ----
  useEffect(() => {
    setInviteEntries([]);
    setInviteWorking(false);
    if (!myUid) return;
    const byId = new Map<string, BaseEntry>();
    const emit = () => setInviteEntries([...byId.values()]);
    const onErr = (err: unknown) => {
      console.warn('[FRIENDS] invite subscription error:', err);
    };
    const addSnap = (snap: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => {
      setInviteWorking(true);
      snap.docs.forEach((d) => {
        const data = d.data();
        if (data.status === 'declined') {
          byId.delete(d.id);
          return;
        }
        const fromUid = String(data.fromUid || '');
        const toUid = String(data.toUid || '');
        byId.set(d.id, {
          id: d.id,
          source: 'invite',
          requesterUid: fromUid,
          status: data.status === 'accepted' ? 'accepted' : 'pending',
          otherUid: fromUid === myUid ? toUid : fromUid,
        });
      });
      emit();
    };
    const qFrom = query(collection(db, 'partyInvites'), where('fromUid', '==', myUid), limit(50));
    const qTo = query(collection(db, 'partyInvites'), where('toUid', '==', myUid), limit(50));
    const unsubFrom = onSnapshot(qFrom, addSnap, onErr);
    const unsubTo = onSnapshot(qTo, addSnap, onErr);
    return () => {
      unsubFrom();
      unsubTo();
    };
  }, [myUid]);

  // While the friendships rules are missing, keep retrying quietly — the
  // moment firestore.rules is published, the primary source takes over.
  useEffect(() => {
    if (!rulesMissing) return;
    const t = setInterval(() => setRetryTick((x) => x + 1), 15000);
    return () => clearInterval(t);
  }, [rulesMissing]);

  // Merge both sources, de-duplicated by otherUid (friendships wins ties,
  // accepted beats pending).
  const merged = useMemo<BaseEntry[]>(() => {
    if (!myUid) return [];
    const all = [...primaryEntries, ...inviteEntries].filter((e) => e.otherUid && e.otherUid !== myUid);
    all.sort((a, b) => {
      const score = (e: BaseEntry) =>
        (e.source === 'friendships' ? 2 : 0) + (e.status === 'accepted' ? 1 : 0);
      return score(b) - score(a);
    });
    const seen = new Map<string, BaseEntry>();
    for (const e of all) {
      if (!seen.has(e.otherUid)) seen.set(e.otherUid, e);
    }
    return [...seen.values()];
  }, [primaryEntries, inviteEntries, myUid]);

  const mergedRef = useRef<BaseEntry[]>([]);
  mergedRef.current = merged;

  const refreshProfiles = useCallback(async () => {
    const others = new Set<string>();
    for (const e of mergedRef.current) others.add(e.otherUid);
    if (others.size === 0) return;
    try {
      const entries = await Promise.all(
        [...others].map(async (uid) => {
          const snap = await getDoc(doc(db, 'users', uid));
          const data = snap.exists() ? snap.data() : {};
          const profile: FriendProfile = {
            displayName: String(data.displayName || 'Player'),
            accountId: String(data.accountId || ''),
            gender: data.gender === 'female' ? 'female' : 'male',
            inSquad: Boolean(data.partyId),
          };
          return [uid, profile] as const;
        })
      );
      setProfiles(new Map(entries));
    } catch {
      // Keep stale profiles; the list itself stays usable.
    }
  }, []);

  const mergedKey = useMemo(() => merged.map((e) => e.otherUid).sort().join(','), [merged]);
  useEffect(() => {
    void refreshProfiles();
  }, [mergedKey, refreshProfiles]);

  const friendships = useMemo<Friendship[]>(() => {
    return merged
      .map((e) => {
        const profile = profiles.get(e.otherUid);
        return {
          id: e.id,
          source: e.source,
          requesterUid: e.requesterUid,
          status: e.status,
          otherUid: e.otherUid,
          otherName: profile?.displayName || 'Player',
          otherAccountId: profile?.accountId || '',
          otherGender: profile?.gender || 'male',
          otherInSquad: profile?.inSquad ?? false,
        };
      })
      .sort((a, b) => a.otherName.localeCompare(b.otherName));
  }, [merged, profiles]);

  const pendingIncoming = useMemo(
    () => friendships.filter((f) => f.status === 'pending' && f.requesterUid !== myUid),
    [friendships, myUid]
  );

  const ensurePartyId = useCallback(async (): Promise<string | null> => {
    const o = optsRef.current;
    const existing = o?.getPartyId?.() || '';
    if (existing) return existing;
    if (myUid) {
      try {
        const snap = await getDoc(doc(db, 'users', myUid));
        const pid = String(snap.data()?.partyId || '');
        if (pid) return pid;
      } catch {
        // fall through to creating a party
      }
    }
    return o?.createParty ? await o.createParty() : null;
  }, [myUid]);

  /** Returns an error message, or '' on success. */
  const addFriendByAccountId = useCallback(
    async (rawAccountId: string): Promise<string> => {
      if (!myUid) return 'Sign in with Gmail to add friends.';
      const normalized = normalizeAccountId(rawAccountId);
      if (normalized.length < 4 || normalized.length > 10) {
        return 'Enter a valid Account ID (e.g. ZQ48K2).';
      }
      setBusy(true);
      try {
        const userQ = query(
          collection(db, 'users'),
          where('accountId', '==', normalized),
          limit(1)
        );
        const snap = await getDocs(userQ);
        if (snap.empty) return `No player found with ID ${normalized}.`;
        const target = snap.docs[0].data();
        const targetUid = String(target.uid || snap.docs[0].id);
        const targetAccountId = String(target.accountId || normalized);
        if (targetUid === myUid) return 'That is your own Account ID.';

        // Already friends / already asked (either transport)?
        const existing = mergedRef.current.find((e) => e.otherUid === targetUid);
        if (existing) {
          if (existing.status === 'accepted') return 'You are already friends.';
          if (existing.requesterUid === myUid) return 'Friend request already sent.';
          // They already asked — accept on the spot.
          await acceptEntry(existing);
          return '';
        }

        // Preferred transport: friendships collection.
        if (!rulesMissingRef.current) {
          try {
            const pairId = pairIdFor(myUid, targetUid);
            const ref = doc(db, 'friendships', pairId);
            const existingDoc = await getDoc(ref);
            if (existingDoc.exists()) {
              const data = existingDoc.data();
              if (data.status === 'accepted') return 'You are already friends.';
              if (data.requesterUid === myUid) return 'Friend request already sent.';
              await updateDoc(ref, { status: 'accepted', updatedAt: serverTimestamp() });
              return '';
            }
            const [uidA, uidB] = myUid < targetUid ? [myUid, targetUid] : [targetUid, myUid];
            await setDoc(ref, {
              uidA,
              uidB,
              requesterUid: myUid,
              status: 'pending',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            return '';
          } catch (err) {
            if (!isDenied(err)) throw err;
            setRulesMissing(true);
            // Fall through to the invite transport below.
          }
        }

        // Fallback transport: party invite (works with today's deployed rules).
        const partyId = await ensurePartyId();
        if (!partyId) {
          return 'Could not send the request — create a Squad first (Squad button), then retry.';
        }
        const o = optsRef.current;
        await addDoc(collection(db, 'partyInvites'), {
          partyId,
          fromUid: myUid,
          fromName: (o?.myName || 'Player').slice(0, 24),
          fromAccountId: o?.myAccountId || '',
          toUid: targetUid,
          toAccountId: targetAccountId,
          status: 'pending',
          createdAt: serverTimestamp(),
        });
        return '';
      } catch (err) {
        console.warn('[FRIENDS] add failed:', err);
        if (isDenied(err)) {
          setRulesMissing(true);
          return 'Friends are not enabled yet on the server (Firestore rules deployment needed — see below).';
        }
        return 'Could not send friend request. Please try again.';
      } finally {
        setBusy(false);
      }
    },
    [myUid, ensurePartyId]
  );

  const acceptEntry = useCallback(async (entry: BaseEntry): Promise<boolean> => {
    try {
      if (entry.source === 'friendships') {
        await updateDoc(doc(db, 'friendships', entry.id), {
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'partyInvites', entry.id), { status: 'accepted' });
      }
      return true;
    } catch (err) {
      console.warn('[FRIENDS] accept failed:', err);
      return false;
    }
  }, []);

  const acceptFriendship = useCallback(
    async (f: Friendship): Promise<boolean> => {
      setBusy(true);
      try {
        return await acceptEntry(f);
      } finally {
        setBusy(false);
      }
    },
    [acceptEntry]
  );

  const removeFriendship = useCallback(async (f: Friendship): Promise<void> => {
    setBusy(true);
    try {
      if (f.source === 'friendships') {
        await deleteDoc(doc(db, 'friendships', f.id));
      } else {
        await deleteDoc(doc(db, 'partyInvites', f.id));
      }
    } catch (err) {
      console.warn('[FRIENDS] remove failed:', err);
    } finally {
      setBusy(false);
    }
  }, []);

  const retryLists = useCallback(() => {
    setRulesMissing(false);
    setListError(null);
    setRetryTick((t) => t + 1);
  }, []);

  return {
    friendships,
    pendingIncoming,
    listError,
    rulesMissing,
    inviteWorking,
    retryLists,
    busy,
    addFriendByAccountId,
    acceptFriendship,
    removeFriendship,
    refreshProfiles,
  };
}

export type UseFriendsReturn = ReturnType<typeof useFriends>;
