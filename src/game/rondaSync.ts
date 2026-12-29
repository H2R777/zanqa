import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

/**
 * Cross-device RONDA room sync over Supabase Realtime (Presence + Broadcast).
 *
 * The old RONDA hub was 100% local (fake public rooms + bots in the browser),
 * so two friends entering the same code never met. This module-level manager
 * keeps ONE channel alive across the hub -> game table transition:
 *  - Presence tells everyone who is really in the room (seat 0 = host).
 *  - The host broadcasts a `launch` with a shared seed + seat list, so both
 *    clients deal the exact same deck and play on the same screen.
 *  - Card plays / rematch / next-round are broadcast as room messages.
 * Falls back to fully-local solo play when Supabase is not configured.
 */

export interface RondaSyncPeer {
  id: string;
  name: string;
  joinedAt: number;
}

export interface RondaSyncSeat {
  id: string;
  name: string;
  isBot: boolean;
}

export interface RondaLaunchPayload {
  seed: number;
  seats: RondaSyncSeat[];
  mode: string;
  targetScore: number;
  /** Epoch ms when the host launched — used for first-launch-wins de-duping. */
  launchedAt?: number;
}

export type RondaSyncMessage = Record<string, unknown> & { type: string; _from?: string };

type PeerListener = (peers: RondaSyncPeer[]) => void;
type MessageListener = (msg: RondaSyncMessage) => void;
type LaunchListener = (launch: RondaLaunchPayload & { from: string }) => void;

function createSessionPeerId(): string {
  try {
    let id = sessionStorage.getItem('zanqa-ronda-peer-id');
    if (!id) {
      id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `peer-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem('zanqa-ronda-peer-id', id);
    }
    return id;
  } catch {
    return `peer-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

class RondaSyncManager {
  readonly peerId = createSessionPeerId();
  peers: RondaSyncPeer[] = [];
  lastLaunch: (RondaLaunchPayload & { from: string }) | null = null;

  private channel: RealtimeChannel | null = null;
  private connectedCode: string | null = null;
  private joinedAt = Date.now();
  private peerListeners = new Set<PeerListener>();
  private messageListeners = new Set<MessageListener>();
  private launchListeners = new Set<LaunchListener>();

  get isConnected(): boolean {
    return this.channel !== null && this.connectedCode !== null;
  }

  onPeers(listener: PeerListener): () => void {
    this.peerListeners.add(listener);
    listener(this.peers);
    return () => {
      this.peerListeners.delete(listener);
    };
  }

  onMessage(listener: MessageListener): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  onLaunch(listener: LaunchListener): () => void {
    this.launchListeners.add(listener);
    if (this.lastLaunch) listener(this.lastLaunch);
    return () => {
      this.launchListeners.delete(listener);
    };
  }

  async connect(code: string, name: string): Promise<RondaSyncPeer[] | null> {
    if (!supabase) return null;
    const normalized = code.trim().toUpperCase();
    if (!normalized) return null;
    if (this.connectedCode === normalized && this.channel) {
      // Refresh our presence name if it changed.
      await this.channel.track({ id: this.peerId, name: name || 'Runner', joinedAt: this.joinedAt });
      return this.peers;
    }
    this.disconnect();
    this.joinedAt = Date.now();
    this.lastLaunch = null;
    this.peers = [];
    const channel = supabase.channel(`zanqa-ronda-${normalized}`, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: this.peerId },
      },
    });
    this.channel = channel;
    this.connectedCode = normalized;

    channel.on('presence', { event: 'sync' }, () => this.refreshPeers(channel));
    channel.on('broadcast', { event: 'ronda' }, ({ payload }: { payload: RondaSyncMessage }) => {
      if (!payload || typeof payload !== 'object') return;
      if (payload._from === this.peerId) return;
      if (payload.type === 'launch-request') {
        // A late joiner (e.g. party follower who connected after the host
        // launched) asks for the launch again — the original host re-sends it.
        if (this.lastLaunch && this.lastLaunch.from === this.peerId) {
          void channel
            .send({
              type: 'broadcast',
              event: 'ronda',
              payload: { ...this.lastLaunch, type: 'launch', _from: this.peerId },
            })
            .catch(() => {});
        }
        return;
      }
      if (payload.type === 'launch') {
        const launch = payload as unknown as RondaLaunchPayload & { from: string; _from?: string };
        if (Array.isArray(launch.seats) && typeof launch.seed === 'number') {
          const prev = this.lastLaunch;
          const bothStamped =
            prev &&
            typeof prev.launchedAt === 'number' &&
            typeof launch.launchedAt === 'number';
          // First launch wins: if two clients both thought they were host
          // and launched within 20s with different seeds, everyone converges
          // on the earliest launch instead of splitting into two games.
          if (
            bothStamped &&
            (prev as RondaLaunchPayload).seed !== launch.seed &&
            Math.abs((launch.launchedAt as number) - (prev.launchedAt as number)) < 20000 &&
            (launch.launchedAt as number) >= (prev.launchedAt as number)
          ) {
            return;
          }
          this.lastLaunch = { ...launch, from: launch._from || launch.from || '' };
          for (const l of this.launchListeners) l(this.lastLaunch);
          return;
        }
      }
      for (const l of this.messageListeners) l(payload);
    });

    await new Promise<void>((resolve) => {
      channel.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ id: this.peerId, name: name || 'Runner', joinedAt: this.joinedAt });
          this.refreshPeers(channel);
          resolve();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          resolve();
        }
      });
    });
    return this.peers;
  }

  private refreshPeers(channel: RealtimeChannel) {
    const state = channel.presenceState() as Record<string, unknown>;
    const byId = new Map<string, RondaSyncPeer>();
    for (const entries of Object.values(state)) {
      if (!Array.isArray(entries)) continue;
      for (const raw of entries) {
        const p = raw as { id?: unknown; name?: unknown; joinedAt?: unknown };
        const id = typeof p.id === 'string' ? p.id : '';
        if (!id) continue;
        const existing = byId.get(id);
        const peer: RondaSyncPeer = {
          id,
          name: typeof p.name === 'string' && p.name.trim() ? p.name : 'Runner',
          joinedAt: typeof p.joinedAt === 'number' ? p.joinedAt : Date.now(),
        };
        if (!existing || peer.joinedAt < existing.joinedAt) byId.set(id, peer);
      }
    }
    const peers = [...byId.values()].sort(
      (a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id)
    );
    this.peers = peers;
    for (const l of this.peerListeners) l(peers);
  }

  send(type: string, payload: Record<string, unknown> = {}): boolean {
    if (!this.channel) return false;
    void this.channel
      .send({ type: 'broadcast', event: 'ronda', payload: { type, ...payload, _from: this.peerId } })
      .catch(() => {});
    return true;
  }

  disconnect() {
    if (this.channel && supabase) {
      void supabase.removeChannel(this.channel);
    }
    this.channel = null;
    this.connectedCode = null;
    this.peers = [];
    this.lastLaunch = null;
    for (const l of this.peerListeners) l([]);
  }
}

export const rondaSync = new RondaSyncManager();
