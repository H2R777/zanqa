import { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Timestamp,
  arrayRemove,
  arrayUnion,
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
  writeBatch,
} from 'firebase/firestore';
import { db, signInWithGoogle, signOutUser } from '../lib/firebase';
import {
  MAX_PARTY_SIZE,
  PlayerGender,
  deriveAccountId,
  generatePartyId,
  isValidAccountId,
  isValidPartyId,
  normalizeAccountId,
  normalizePartyId,
  sanitizeDisplayName,
} from '../shared/account';
import type { ShootFormat } from '../shared/types';
import type { HubGameMode } from '../components/GameModeSelectorModal';

const LOCAL_ACCOUNT_KEY = 'zanqa_account_v1';

export interface PlayerAccount {
  uid: string | null;
  accountId: string;
  displayName: string;
  gender: PlayerGender;
  signedIn: boolean;
  email: string | null;
  needsOnboarding: boolean;
}

export interface PartyMemberInfo {
  uid: string;
  accountId: string;
  displayName: string;
  gender: PlayerGender;
}

export interface PartyLaunchEvent {
  nonce: number;
  mode: HubGameMode;
  roomCode: string;
  levelId: string;
  shootFormat: ShootFormat;
  rondaMode: '1v1' | '2v2' | '4v4' | 'classic' | 'quick';
  partyId: string;
}

export interface PartyState {
  id: string;
  leaderId: string;
  memberIds: string[];
  members: PartyMemberInfo[];
  activeMode: HubGameMode;
  activeRoomCode: string;
  activeLevelId: string;
  activeShootFormat: ShootFormat;
  activeRondaMode: '1v1' | '2v2' | '4v4' | 'classic' | 'quick';
  launchNonce: number;
}

export interface IncomingPartyInvite {
  id: string;
  partyId: string;
  fromUid: string;
  fromName: string;
  fromAccountId: string;
  createdAtMs: number;
}

interface StoredLocalAccount {
  displayName: string;
  gender: PlayerGender;
  guestSeed: string;
  onboarded?: boolean;
}

function loadLocalAccount(): StoredLocalAccount {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredLocalAccount>;
      return {
        displayName: sanitizeDisplayName(parsed.displayName || 'Player'),
        gender: parsed.gender === 'female' ? 'female' : 'male',
        guestSeed:
          typeof parsed.guestSeed === 'string' && parsed.guestSeed.length >= 4
            ? parsed.guestSeed
            : `guest-${Math.random().toString(36).slice(2, 10)}`,
        onboarded: Boolean(parsed.onboarded),
      };
    }
  } catch {
    // ignore storage errors
  }
  const fresh: StoredLocalAccount = {
    displayName: 'Player',
    gender: 'male',
    guestSeed: `guest-${Math.random().toString(36).slice(2, 10)}`,
    onboarded: false,
  };
  try {
    localStorage.setItem(LOCAL_ACCOUNT_KEY, JSON.stringify(fresh));
  } catch {
    // ignore
  }
  return fresh;
}

function saveLocalAccount(data: StoredLocalAccount): void {
  try {
    localStorage.setItem(LOCAL_ACCOUNT_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export interface UsePartyAccountResult {
  account: PlayerAccount;
  party: PartyState | null;
  invites: IncomingPartyInvite[];
  pendingLaunch: PartyLaunchEvent | null;
  busy: boolean;
  notice: string | null;
  error: string | null;
  clearFeedback: () => void;
  clearPendingLaunch: () => void;
  signInWithGmail: () => Promise<boolean>;
  signOut: () => Promise<void>;
  updateProfile: (updates: { displayName?: string; gender?: PlayerGender; markOnboarded?: boolean }) => Promise<void>;
  createParty: () => Promise<string | null>;
  inviteByAccountId: (rawAccountId: string) => Promise<boolean>;
  joinById: (rawCodeOrAccountId: string) => Promise<boolean>;
  acceptInvite: (invite: IncomingPartyInvite) => Promise<boolean>;
  declineInvite: (invite: IncomingPartyInvite) => Promise<void>;
  leaveParty: () => Promise<void>;
  kickMember: (targetUid: string) => Promise<void>;
  launchSquad: (params: {
    mode: HubGameMode;
    roomCode: string;
    levelId: string;
    shootFormat: ShootFormat;
    rondaMode: '1v1' | '2v2' | '4v4' | 'classic' | 'quick';
  }) => Promise<boolean>;
  isLeader: boolean;
}

export function usePartyAccount(params: {
  authReady: boolean;
  user: User | null;
}): UsePartyAccountResult {
  const { authReady, user } = params;
  const localRef = useRef<StoredLocalAccount>(loadLocalAccount());

  const [account, setAccount] = useState<PlayerAccount>(() => ({
    uid: null,
    accountId: deriveAccountId(localRef.current.guestSeed),
    displayName: localRef.current.displayName,
    gender: localRef.current.gender,
    signedIn: false,
    email: null,
    needsOnboarding: false,
  }));
  const [partyId, setPartyId] = useState<string>('');
  const [partyDoc, setPartyDoc] = useState<Omit<PartyState, 'members'> | null>(null);
  const [partyMembers, setPartyMembers] = useState<PartyMemberInfo[]>([]);
  const [invites, setInvites] = useState<IncomingPartyInvite[]>([]);
  const [pendingLaunch, setPendingLaunch] = useState<PartyLaunchEvent | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const lastSeenLaunchRef = useRef<Record<string, number>>({});
  const accountRef = useRef(account);
  accountRef.current = account;

  const clearFeedback = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);

  const clearPendingLaunch = useCallback(() => {
    setPendingLaunch(null);
  }, []);

  // Load or initialize Firestore user profile when Firebase Auth changes
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setPartyId('');
      setPartyDoc(null);
      setPartyMembers([]);
      setInvites([]);
      setAccount({
        uid: null,
        accountId: deriveAccountId(localRef.current.guestSeed),
        displayName: localRef.current.displayName,
        gender: localRef.current.gender,
        signedIn: false,
        email: null,
        needsOnboarding: false,
      });
      return;
    }

    const userRef = doc(db, 'users', user.uid);
    const derivedId = deriveAccountId(user.uid);
    const defaultName = sanitizeDisplayName(
      user.displayName || localRef.current.displayName || user.email?.split('@')[0] || 'Player'
    );

    const unsub = onSnapshot(
      userRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const nextGender: PlayerGender = data.gender === 'female' ? 'female' : 'male';
          const nextName = sanitizeDisplayName(String(data.displayName || defaultName));
          localRef.current = {
            ...localRef.current,
            displayName: nextName,
            gender: nextGender,
            onboarded: true,
          };
          saveLocalAccount(localRef.current);
          setAccount({
            uid: user.uid,
            accountId: String(data.accountId || derivedId),
            displayName: nextName,
            gender: nextGender,
            signedIn: true,
            email: user.email,
            needsOnboarding: false,
          });
          setPartyId(typeof data.partyId === 'string' ? data.partyId : '');
        } else {
          // Brand-new Google/Gmail account: prompt gender selection immediately and create profile
          setAccount({
            uid: user.uid,
            accountId: derivedId,
            displayName: defaultName,
            gender: localRef.current.gender,
            signedIn: true,
            email: user.email,
            needsOnboarding: true,
          });
          void setDoc(userRef, {
            uid: user.uid,
            accountId: derivedId,
            displayName: defaultName,
            gender: localRef.current.gender,
            partyId: '',
            updatedAt: serverTimestamp(),
          }).catch((err) => {
            console.warn('[ACCOUNT] initial profile create failed:', err);
          });
        }
      },
      (err) => {
        console.warn('[ACCOUNT] profile snapshot error:', err);
        setAccount({
          uid: user.uid,
          accountId: derivedId,
          displayName: defaultName,
          gender: localRef.current.gender,
          signedIn: true,
          email: user.email,
          needsOnboarding: false,
        });
      }
    );

    return () => unsub();
  }, [authReady, user]);

  // Subscribe to active party document + members subcollection
  useEffect(() => {
    if (!authReady || !user || !partyId || !isValidPartyId(partyId)) {
      setPartyDoc(null);
      setPartyMembers([]);
      return;
    }

    const pRef = doc(db, 'parties', partyId);
    const unsubParty = onSnapshot(
      pRef,
      (snap) => {
        if (!snap.exists()) {
          setPartyDoc(null);
          setPartyMembers([]);
          // Clear stale pointer on user profile silently
          void updateDoc(doc(db, 'users', user.uid), {
            partyId: '',
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          setPartyId('');
          return;
        }
        const data = snap.data();
        const memberIds = Array.isArray(data.memberIds) ? data.memberIds.map(String) : [];
        if (!memberIds.includes(user.uid)) {
          setPartyDoc(null);
          setPartyMembers([]);
          void updateDoc(doc(db, 'users', user.uid), {
            partyId: '',
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          setPartyId('');
          return;
        }

        const activeMode: HubGameMode =
          data.activeMode === 'shoot' || data.activeMode === 'parkour' || data.activeMode === 'ronda'
            ? data.activeMode
            : 'ronda';
        const activeShootFormat: ShootFormat =
          data.activeShootFormat === '1v1' ||
          data.activeShootFormat === '2v2' ||
          data.activeShootFormat === '4v4' ||
          data.activeShootFormat === 'ffa'
            ? data.activeShootFormat
            : '4v4';
        const activeRondaMode: '1v1' | '2v2' | '4v4' | 'classic' | 'quick' =
          data.activeRondaMode === '1v1' ||
          data.activeRondaMode === '2v2' ||
          data.activeRondaMode === '4v4' ||
          data.activeRondaMode === 'classic' ||
          data.activeRondaMode === 'quick'
            ? data.activeRondaMode
            : '1v1';
        const nonce = typeof data.launchNonce === 'number' ? data.launchNonce : 0;
        const activeRoomCode = String(data.activeRoomCode || '');

        setPartyDoc({
          id: String(data.id || partyId),
          leaderId: String(data.leaderId || ''),
          memberIds,
          activeMode,
          activeRoomCode,
          activeLevelId: String(data.activeLevelId || ''),
          activeShootFormat,
          activeRondaMode,
          launchNonce: nonce,
        });

        // Detect new squad launch triggered by leader (skip initial snapshot baseline)
        const prevNonce = lastSeenLaunchRef.current[partyId];
        if (prevNonce === undefined) {
          lastSeenLaunchRef.current[partyId] = nonce;
        } else if (nonce > prevNonce) {
          lastSeenLaunchRef.current[partyId] = nonce;
          setPendingLaunch({
            nonce,
            mode: activeMode,
            roomCode: activeRoomCode,
            levelId: String(data.activeLevelId || ''),
            shootFormat: activeShootFormat,
            rondaMode: activeRondaMode,
            partyId,
          });
        }
      },
      (err) => {
        console.warn('[PARTY] snapshot error:', err);
      }
    );

    const membersCol = collection(db, 'parties', partyId, 'members');
    const unsubMembers = onSnapshot(
      membersCol,
      (snap) => {
        const list: PartyMemberInfo[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            uid: String(data.uid || d.id),
            accountId: String(data.accountId || ''),
            displayName: sanitizeDisplayName(String(data.displayName || 'Player')),
            gender: data.gender === 'female' ? 'female' : 'male',
          };
        });
        setPartyMembers(list);
      },
      (err) => {
        console.warn('[PARTY] members snapshot error:', err);
      }
    );

    return () => {
      unsubParty();
      unsubMembers();
    };
  }, [authReady, user, partyId]);

  // Subscribe to incoming pending invites addressed to current user
  useEffect(() => {
    if (!authReady || !user) {
      setInvites([]);
      return;
    }

    const q = query(
      collection(db, 'partyInvites'),
      where('toUid', '==', user.uid),
      limit(12)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: IncomingPartyInvite[] = [];
        for (const d of snap.docs) {
          const data = d.data();
          if (data.status !== 'pending') continue;
          next.push({
            id: d.id,
            partyId: String(data.partyId || ''),
            fromUid: String(data.fromUid || ''),
            fromName: sanitizeDisplayName(String(data.fromName || 'Player')),
            fromAccountId: String(data.fromAccountId || ''),
            createdAtMs: toMs(data.createdAt),
          });
        }
        next.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setInvites(next);
      },
      (err) => {
        console.warn('[PARTY] invites snapshot error:', err);
      }
    );
    return () => unsub();
  }, [authReady, user]);

  const signInWithGmail = useCallback(async () => {
    clearFeedback();
    setBusy(true);
    try {
      await signInWithGoogle();
      setNotice('Signed in with Google.');
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in canceled.';
      if (!msg.toLowerCase().includes('popup-closed')) {
        setError('Could not sign in with Google right now.');
      }
      return false;
    } finally {
      setBusy(false);
    }
  }, [clearFeedback]);

  const signOut = useCallback(async () => {
    clearFeedback();
    setBusy(true);
    try {
      await signOutUser();
      setNotice('Signed out.');
    } catch {
      setError('Could not sign out.');
    } finally {
      setBusy(false);
    }
  }, [clearFeedback]);

  const updateProfile = useCallback(
    async (updates: { displayName?: string; gender?: PlayerGender; markOnboarded?: boolean }) => {
      const cur = accountRef.current;
      const nextName =
        updates.displayName !== undefined
          ? sanitizeDisplayName(updates.displayName, cur.displayName)
          : cur.displayName;
      const nextGender: PlayerGender = updates.gender ?? cur.gender;

      localRef.current = {
        ...localRef.current,
        displayName: nextName,
        gender: nextGender,
        onboarded: updates.markOnboarded ? true : localRef.current.onboarded,
      };
      saveLocalAccount(localRef.current);

      setAccount((prev) => ({
        ...prev,
        displayName: nextName,
        gender: nextGender,
        needsOnboarding: updates.markOnboarded ? false : prev.needsOnboarding,
      }));

      if (user) {
        try {
          await updateDoc(doc(db, 'users', user.uid), {
            displayName: nextName,
            gender: nextGender,
            updatedAt: serverTimestamp(),
          });
          if (partyId && isValidPartyId(partyId)) {
            await updateDoc(doc(db, 'parties', partyId, 'members', user.uid), {
              displayName: nextName,
              gender: nextGender,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
          setNotice('Profile saved.');
        } catch (err) {
          console.warn('[ACCOUNT] update failed:', err);
          setError('Could not save profile to cloud.');
        }
      } else {
        setNotice('Character updated.');
      }
    },
    [partyId, user]
  );

  const createParty = useCallback(async (): Promise<string | null> => {
    clearFeedback();
    if (!user) {
      setError('Sign in with Gmail to create a squad.');
      return null;
    }
    setBusy(true);
    try {
      const newId = generatePartyId();
      const cur = accountRef.current;
      const batch = writeBatch(db);
      const pRef = doc(db, 'parties', newId);
      const mRef = doc(db, 'parties', newId, 'members', user.uid);
      const uRef = doc(db, 'users', user.uid);
      batch.set(pRef, {
        id: newId,
        leaderId: user.uid,
        memberIds: [user.uid],
        activeMode: 'ronda',
        activeRoomCode: '',
        activeLevelId: '',
        activeShootFormat: '4v4',
        activeRondaMode: '1v1',
        launchNonce: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(mRef, {
        uid: user.uid,
        accountId: cur.accountId,
        displayName: cur.displayName,
        gender: cur.gender,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(uRef, {
        partyId: newId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      lastSeenLaunchRef.current[newId] = 0;
      setPartyId(newId);
      setNotice(`Squad created (${newId}).`);
      return newId;
    } catch (err) {
      console.warn('[PARTY] create failed:', err);
      setError('Could not create squad.');
      return null;
    } finally {
      setBusy(false);
    }
  }, [clearFeedback, user]);

  const joinPartyInternal = useCallback(
    async (targetPartyId: string): Promise<boolean> => {
      if (!user) return false;
      const pRef = doc(db, 'parties', targetPartyId);
      const snap = await getDoc(pRef);
      if (!snap.exists()) {
        setError('Squad not found.');
        return false;
      }
      const data = snap.data();
      const existingMembers = Array.isArray(data.memberIds) ? data.memberIds.map(String) : [];
      if (!existingMembers.includes(user.uid) && existingMembers.length >= MAX_PARTY_SIZE) {
        setError('Squad is full (4/4).');
        return false;
      }

      // Leave previous party if switching
      if (partyId && partyId !== targetPartyId) {
        try {
          const oldRef = doc(db, 'parties', partyId);
          const oldSnap = await getDoc(oldRef);
          if (oldSnap.exists()) {
            const oldMembers = (oldSnap.data().memberIds as string[]) || [];
            const remaining = oldMembers.filter((m) => m !== user.uid);
            await deleteDoc(doc(db, 'parties', partyId, 'members', user.uid)).catch(() => {});
            if (remaining.length === 0) {
              await deleteDoc(oldRef).catch(() => {});
            } else {
              await updateDoc(oldRef, {
                memberIds: arrayRemove(user.uid),
                leaderId:
                  oldSnap.data().leaderId === user.uid ? remaining[0] : oldSnap.data().leaderId,
                updatedAt: serverTimestamp(),
              }).catch(() => {});
            }
          }
        } catch {
          // best effort
        }
      }

      const cur = accountRef.current;
      const batch = writeBatch(db);
      if (!existingMembers.includes(user.uid)) {
        batch.update(pRef, {
          memberIds: arrayUnion(user.uid),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'parties', targetPartyId, 'members', user.uid), {
        uid: user.uid,
        accountId: cur.accountId,
        displayName: cur.displayName,
        gender: cur.gender,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', user.uid), {
        partyId: targetPartyId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      lastSeenLaunchRef.current[targetPartyId] =
        typeof data.launchNonce === 'number' ? data.launchNonce : 0;
      setPartyId(targetPartyId);
      setNotice(`Joined squad ${targetPartyId}.`);
      return true;
    },
    [partyId, user]
  );

  const inviteByAccountId = useCallback(
    async (rawAccountId: string): Promise<boolean> => {
      clearFeedback();
      if (!user) {
        setError('Sign in with Gmail to invite players by ID.');
        return false;
      }
      const normalized = normalizeAccountId(rawAccountId);
      if (!isValidAccountId(normalized)) {
        setError('Enter a valid Account ID (e.g. ZQ48K2).');
        return false;
      }
      if (normalized === accountRef.current.accountId) {
        setError('You cannot invite your own Account ID.');
        return false;
      }

      setBusy(true);
      try {
        const userQ = query(
          collection(db, 'users'),
          where('accountId', '==', normalized),
          limit(1)
        );
        const snap = await getDocs(userQ);
        if (snap.empty) {
          setError(`No player found with ID ${normalized}.`);
          return false;
        }
        const target = snap.docs[0].data();
        const targetUid = String(target.uid || snap.docs[0].id);

        // Auto-create a squad if inviting while solo
        let activePid = partyId;
        if (!activePid || !isValidPartyId(activePid)) {
          const created = await createParty();
          if (!created) return false;
          activePid = created;
        }

        const cur = accountRef.current;
        const inviteRef = doc(collection(db, 'partyInvites'));
        await setDoc(inviteRef, {
          partyId: activePid,
          fromUid: user.uid,
          fromName: cur.displayName,
          fromAccountId: cur.accountId,
          toUid: targetUid,
          toAccountId: normalized,
          status: 'pending',
          createdAt: serverTimestamp(),
        });
        setNotice(`Invite sent to ${String(target.displayName || normalized)}.`);
        return true;
      } catch (err) {
        console.warn('[PARTY] invite failed:', err);
        setError('Could not send invite.');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [clearFeedback, createParty, partyId, user]
  );

  const joinById = useCallback(
    async (rawCodeOrAccountId: string): Promise<boolean> => {
      clearFeedback();
      if (!user) {
        setError('Sign in with Gmail to join a squad.');
        return false;
      }
      setBusy(true);
      try {
        const candidateAccount = normalizeAccountId(rawCodeOrAccountId);
        if (isValidAccountId(candidateAccount)) {
          const userQ = query(
            collection(db, 'users'),
            where('accountId', '==', candidateAccount),
            limit(1)
          );
          const snap = await getDocs(userQ);
          if (snap.empty) {
            setError(`No player found with ID ${candidateAccount}.`);
            return false;
          }
          const targetParty = String(snap.docs[0].data().partyId || '');
          if (!targetParty || !isValidPartyId(targetParty)) {
            setError('That player is not in an active squad yet.');
            return false;
          }
          return await joinPartyInternal(targetParty);
        }

        const candidateParty = normalizePartyId(rawCodeOrAccountId);
        if (!isValidPartyId(candidateParty)) {
          setError('Enter an Account ID (ZQ48K2) or Squad ID.');
          return false;
        }
        return await joinPartyInternal(candidateParty);
      } catch (err) {
        console.warn('[PARTY] join failed:', err);
        setError('Could not join squad.');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [clearFeedback, joinPartyInternal, user]
  );

  const acceptInvite = useCallback(
    async (invite: IncomingPartyInvite): Promise<boolean> => {
      clearFeedback();
      if (!user) return false;
      setBusy(true);
      try {
        const ok = await joinPartyInternal(invite.partyId);
        await updateDoc(doc(db, 'partyInvites', invite.id), {
          status: ok ? 'accepted' : 'declined',
        }).catch(() => {});
        return ok;
      } finally {
        setBusy(false);
      }
    },
    [clearFeedback, joinPartyInternal, user]
  );

  const declineInvite = useCallback(async (invite: IncomingPartyInvite) => {
    try {
      await updateDoc(doc(db, 'partyInvites', invite.id), {
        status: 'declined',
      });
    } catch {
      // best effort
    }
  }, []);

  const leaveParty = useCallback(async () => {
    clearFeedback();
    if (!user || !partyId) return;
    setBusy(true);
    try {
      const pRef = doc(db, 'parties', partyId);
      const snap = await getDoc(pRef);
      await deleteDoc(doc(db, 'parties', partyId, 'members', user.uid)).catch(() => {});
      if (snap.exists()) {
        const members = (snap.data().memberIds as string[]) || [];
        const remaining = members.filter((id) => id !== user.uid);
        if (remaining.length === 0) {
          await deleteDoc(pRef).catch(() => {});
        } else {
          await updateDoc(pRef, {
            memberIds: arrayRemove(user.uid),
            leaderId: snap.data().leaderId === user.uid ? remaining[0] : snap.data().leaderId,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await updateDoc(doc(db, 'users', user.uid), {
        partyId: '',
        updatedAt: serverTimestamp(),
      });
      setPartyId('');
      setPartyDoc(null);
      setPartyMembers([]);
      setNotice('Left squad.');
    } catch (err) {
      console.warn('[PARTY] leave failed:', err);
      setError('Could not leave squad.');
    } finally {
      setBusy(false);
    }
  }, [clearFeedback, partyId, user]);

  const kickMember = useCallback(
    async (targetUid: string) => {
      if (!user || !partyDoc || partyDoc.leaderId !== user.uid || targetUid === user.uid) return;
      try {
        await updateDoc(doc(db, 'parties', partyDoc.id), {
          memberIds: arrayRemove(targetUid),
          updatedAt: serverTimestamp(),
        });
        await deleteDoc(doc(db, 'parties', partyDoc.id, 'members', targetUid)).catch(() => {});
        setNotice('Member removed.');
      } catch {
        setError('Could not remove member.');
      }
    },
    [partyDoc, user]
  );

  const launchSquad = useCallback(
    async (params: {
      mode: HubGameMode;
      roomCode: string;
      levelId: string;
      shootFormat: ShootFormat;
      rondaMode: '1v1' | '2v2' | '4v4' | 'classic' | 'quick';
    }): Promise<boolean> => {
      if (!user || !partyDoc || partyDoc.leaderId !== user.uid) return false;
      try {
        const nextNonce = partyDoc.launchNonce + 1;
        // Mark seen locally so leader doesn't double-trigger their own launch event
        lastSeenLaunchRef.current[partyDoc.id] = nextNonce;
        await updateDoc(doc(db, 'parties', partyDoc.id), {
          activeMode: params.mode,
          activeRoomCode: params.roomCode,
          activeLevelId: params.levelId,
          activeShootFormat: params.shootFormat,
          activeRondaMode: params.rondaMode,
          launchNonce: nextNonce,
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (err) {
        console.warn('[PARTY] launch failed:', err);
        setError('Could not launch squad together.');
        return false;
      }
    },
    [partyDoc, user]
  );

  const party: PartyState | null = partyDoc
    ? {
        ...partyDoc,
        members: partyMembers,
      }
    : null;

  const isLeader = Boolean(party && user && party.leaderId === user.uid);

  return {
    account,
    party,
    invites,
    pendingLaunch,
    busy,
    notice,
    error,
    clearFeedback,
    clearPendingLaunch,
    signInWithGmail,
    signOut,
    updateProfile,
    createParty,
    inviteByAccountId,
    joinById,
    acceptInvite,
    declineInvite,
    leaveParty,
    kickMember,
    launchSquad,
    isLeader,
  };
}
