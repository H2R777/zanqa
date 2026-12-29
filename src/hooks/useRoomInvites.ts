import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

/**
 * One-tap room invites between friends.
 *
 * Firestore room rules only let a player add THEMSELVES to memberIds, so the
 * host cannot silently add a friend. Instead the host sends a tiny realtime
 * broadcast on the friend's private channel; the friend sees a "Join room"
 * prompt and joins with one tap (joinRoom adds them as a normal member).
 *
 * The last invite is persisted for 30 minutes so a reload doesn't lose it.
 */

export interface RoomInvite {
  roomCode: string;
  fromUid: string;
  fromName: string;
  at: number;
}

const STORAGE_KEY = 'zanqa-room-invite';
const INVITE_TTL_MS = 30 * 60 * 1000;

function channelNameFor(uid: string): string {
  return `zanqa-friend-invite-${uid}`;
}

export function useRoomInvites(myUid: string | null, currentRoomCode: string | null) {
  const [pendingInvite, setPendingInvite] = useState<RoomInvite | null>(null);
  const currentRoomRef = useRef(currentRoomCode);
  currentRoomRef.current = currentRoomCode;

  // Restore a persisted invite after reload (still fresh).
  useEffect(() => {
    if (!myUid) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const inv = JSON.parse(raw) as RoomInvite;
      if (
        inv &&
        typeof inv.roomCode === 'string' &&
        Date.now() - (inv.at || 0) < INVITE_TTL_MS &&
        inv.roomCode !== currentRoomRef.current
      ) {
        setPendingInvite(inv);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore storage problems
    }
  }, [myUid]);

  // Clear once the invite's room is the room we're already in.
  useEffect(() => {
    if (currentRoomCode && pendingInvite?.roomCode === currentRoomCode) {
      setPendingInvite(null);
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  }, [currentRoomCode, pendingInvite]);

  // Listen on my private invite channel.
  useEffect(() => {
    const client = supabase;
    if (!myUid || !client) return;
    const channel = client.channel(channelNameFor(myUid));
    channel.on('broadcast', { event: 'room' }, ({ payload }) => {
      const p = (payload ?? {}) as Partial<RoomInvite>;
      if (!p.roomCode) return;
      const invite: RoomInvite = {
        roomCode: String(p.roomCode).toUpperCase(),
        fromUid: String(p.fromUid || ''),
        fromName: String(p.fromName || 'Friend'),
        at: Date.now(),
      };
      if (invite.roomCode === currentRoomRef.current) return;
      setPendingInvite(invite);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(invite));
      } catch {
        // ignore
      }
    });
    channel.subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [myUid]);

  /** Send a room invite to a friend's private channel. True when delivered to the channel. */
  const sendRoomInvite = useCallback(
    async (toUid: string, roomCode: string, fromName: string, fromUid: string): Promise<boolean> => {
      const client = supabase;
      if (!client || !toUid || !roomCode) return false;
      const channel = client.channel(channelNameFor(toUid));
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('timeout')), 4000);
          channel.subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              clearTimeout(timer);
              resolve();
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              clearTimeout(timer);
              reject(new Error(status));
            }
          });
        });
        await channel.send({
          type: 'broadcast',
          event: 'room',
          payload: {
            roomCode: roomCode.toUpperCase(),
            fromUid,
            fromName,
          },
        });
        return true;
      } catch {
        return false;
      } finally {
        void client.removeChannel(channel);
      }
    },
    []
  );

  const dismissInvite = useCallback(() => {
    setPendingInvite(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  return { pendingInvite, sendRoomInvite, dismissInvite };
}

export type UseRoomInvitesReturn = ReturnType<typeof useRoomInvites>;
