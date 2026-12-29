import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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
 * Persistent friends system backed by the `friendships` Firestore collection.
 * One document per pair: id = `${minUid}_${maxUid}`, fields
 * { uidA, uidB, requesterUid, status: 'pending' | 'accepted', createdAt, updatedAt }.
 * Friends are added by Account ID (the ZQxxxx code shown in the hub), requests
 * must be accepted by the other player, and either side can remove the
 * friendship at any time. Requires the friendships rules in firestore.rules
 * to be deployed.
 */

export type FriendshipStatus = 'pending' | 'accepted';

export interface Friendship {
  id: string;
  uidA: string;
  uidB: string;
  requesterUid: string;
  status: FriendshipStatus;
  /** The other player's uid (not me). */
  otherUid: string;
  otherName: string;
  otherAccountId: string;
  otherGender: 'male' | 'female';
  /** True when the friend currently sits in a squad party. */
  otherInSquad: boolean;
}

interface RawFriendship {
  id: string;
  uidA: string;
  uidB: string;
  requesterUid: string;
  status: FriendshipStatus;
}

interface FriendProfile {
  displayName: string;
  accountId: string;
  gender: 'male' | 'female';
  inSquad: boolean;
}

function pairIdFor(a: string, b: string): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

function normalizeAccountId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function useFriends(myUid: string | null) {
  const [rawList, setRawList] = useState<RawFriendship[]>([]);
  const [profiles, setProfiles] = useState<Map<string, FriendProfile>>(new Map());
  const [listError, setListError] = useState<string | null>(null);
  const [rulesMissing, setRulesMissing] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const rawListRef = useRef<RawFriendship[]>([]);
  rawListRef.current = rawList;

  // Two live queries (uidA == me / uidB == me) merged into one list.
  useEffect(() => {
    setRawList([]);
    setProfiles(new Map());
    setListError(null);
    if (!myUid) return;
    const byId = new Map<string, RawFriendship>();
    const emit = () => setRawList([...byId.values()]);
    const onErr = (err: unknown) => {
      console.warn('[FRIENDS] subscription error:', err);
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'permission-denied' || code === 'failed-precondition') {
        setRulesMissing(true);
        setListError(null);
      } else {
        setListError('Friends list unavailable right now. Please try again shortly.');
      }
    };
    const addSnap = (snap: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => {
      setRulesMissing(false);
      setListError(null);
      snap.docs.forEach((d) => {
        const data = d.data();
        byId.set(d.id, {
          id: d.id,
          uidA: String(data.uidA || ''),
          uidB: String(data.uidB || ''),
          requesterUid: String(data.requesterUid || ''),
          status: data.status === 'accepted' ? 'accepted' : 'pending',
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

  // While the rules are missing, keep retrying quietly — the moment the
  // owner publishes firestore.rules, the list starts working on its own.
  useEffect(() => {
    if (!rulesMissing) return;
    const t = setInterval(() => setRetryTick((x) => x + 1), 15000);
    return () => clearInterval(t);
  }, [rulesMissing]);

  const refreshProfiles = useCallback(async () => {
    if (!myUid) return;
    const others = new Set<string>();
    for (const f of rawListRef.current) {
      const other = f.uidA === myUid ? f.uidB : f.uidA;
      if (other) others.add(other);
    }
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
  }, [myUid]);

  // Refresh display names / online (in-squad) status whenever the roster changes.
  useEffect(() => {
    void refreshProfiles();
  }, [rawList, refreshProfiles]);

  const friendships = useMemo<Friendship[]>(() => {
    if (!myUid) return [];
    return rawList
      .map((f) => {
        const otherUid = f.uidA === myUid ? f.uidB : f.uidA;
        const profile = profiles.get(otherUid);
        return {
          id: f.id,
          uidA: f.uidA,
          uidB: f.uidB,
          requesterUid: f.requesterUid,
          status: f.status,
          otherUid,
          otherName: profile?.displayName || 'Player',
          otherAccountId: profile?.accountId || '',
          otherGender: profile?.gender || 'male',
          otherInSquad: profile?.inSquad ?? false,
        };
      })
      .filter((f) => f.otherUid)
      .sort((a, b) => a.otherName.localeCompare(b.otherName));
  }, [rawList, profiles, myUid]);

  const pendingIncoming = useMemo(
    () => friendships.filter((f) => f.status === 'pending' && f.requesterUid !== myUid),
    [friendships, myUid]
  );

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
        const targetUid = String(snap.docs[0].data().uid || snap.docs[0].id);
        if (targetUid === myUid) return 'That is your own Account ID.';
        const pairId = pairIdFor(myUid, targetUid);
        const ref = doc(db, 'friendships', pairId);
        const existing = await getDoc(ref);
        if (existing.exists()) {
          const data = existing.data();
          if (data.status === 'accepted') return 'You are already friends.';
          if (data.requesterUid === myUid) return 'Friend request already sent.';
          // They already asked — accept on the spot.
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
        console.warn('[FRIENDS] add failed:', err);
        const code = (err as { code?: string })?.code ?? '';
        if (code === 'permission-denied' || code === 'failed-precondition') {
          setRulesMissing(true);
          return 'Friends are not enabled yet on the server (Firestore rules deployment needed — see below).';
        }
        return 'Could not send friend request. Please try again.';
      } finally {
        setBusy(false);
      }
    },
    [myUid]
  );

  const acceptFriend = useCallback(
    async (friendshipId: string): Promise<boolean> => {
      setBusy(true);
      try {
        await updateDoc(doc(db, 'friendships', friendshipId), {
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (err) {
        console.warn('[FRIENDS] accept failed:', err);
        return false;
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const removeFriendship = useCallback(async (friendshipId: string): Promise<void> => {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'friendships', friendshipId));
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
    retryLists,
    busy,
    addFriendByAccountId,
    acceptFriend,
    removeFriendship,
    refreshProfiles,
  };
}

export type UseFriendsReturn = ReturnType<typeof useFriends>;
