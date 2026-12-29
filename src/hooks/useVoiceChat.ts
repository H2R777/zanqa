import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { RoomMember } from '../shared/types';
import {
  VoiceErrorCode,
  VoicePeerStatus,
  VoiceSignalKind,
  buildIceServers,
  describeVoiceError,
  isUsableSignal,
  shouldInitiateOffer,
} from '../shared/voice';

export interface VoiceDiagnosticEntry {
  at: number;
  code: string;
  detail: string;
}

export interface RemoteVoiceStream {
  peerId: string;
  stream: MediaStream;
}

export interface VoiceChatState {
  supported: boolean;
  deafened: boolean;
  autoplayBlocked: boolean;
  peerStatuses: Record<string, VoicePeerStatus>;
  remoteStreams: RemoteVoiceStream[];
  connectedPeers: number;
  errorCode: VoiceErrorCode | null;
  error: string | null;
  outputDevices: MediaDeviceInfo[];
  selectedOutputId: string | null;
  logs: VoiceDiagnosticEntry[];
  toggleDeafen: () => void;
  unlockAudio: () => void;
  selectOutputDevice: (deviceId: string) => void;
  reconnectPeers: () => void;
  clearVoiceError: () => void;
  registerAudioElement: (peerId: string, el: HTMLAudioElement | null) => void;
}

interface PeerEntry {
  pc: RTCPeerConnection;
  audioSender: RTCRtpSender | null;
  pendingIce: RTCIceCandidateInit[];
  makingOffer: boolean;
  ignoreOffer: boolean;
  iceRestarted: boolean;
  remoteStream: MediaStream | null;
}

function getIceServers() {
  return buildIceServers({
    turnUrl: import.meta.env.VITE_TURN_URL,
    turnUsername: import.meta.env.VITE_TURN_USERNAME,
    turnCredential: import.meta.env.VITE_TURN_CREDENTIAL,
  });
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export function useVoiceChat(params: {
  roomCode: string | null;
  localUid: string | null;
  members: RoomMember[];
  localStream: MediaStream | null;
  micMuted: boolean;
}): VoiceChatState {
  const { roomCode, localUid, members, localStream, micMuted } = params;

  const supported =
    typeof window !== 'undefined' && typeof window.RTCPeerConnection === 'function';

  const [deafened, setDeafened] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [peerStatuses, setPeerStatuses] = useState<Record<string, VoicePeerStatus>>({});
  const [remoteStreams, setRemoteStreams] = useState<RemoteVoiceStream[]>([]);
  const [errorCode, setErrorCode] = useState<VoiceErrorCode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outputDevices, setOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedOutputId, setSelectedOutputId] = useState<string | null>(null);
  const [logs, setLogs] = useState<VoiceDiagnosticEntry[]>([]);
  const [reconnectTick, setReconnectTick] = useState(0);

  const peersRef = useRef<Map<string, PeerEntry>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(localStream);
  localStreamRef.current = localStream;
  const micMutedRef = useRef(micMuted);
  micMutedRef.current = micMuted;
  const deafenedRef = useRef(deafened);
  deafenedRef.current = deafened;
  const selectedOutputRef = useRef<string | null>(selectedOutputId);
  selectedOutputRef.current = selectedOutputId;
  const errorCodeRef = useRef<VoiceErrorCode | null>(errorCode);
  errorCodeRef.current = errorCode;
  const processedSignalIdsRef = useRef<Set<string>>(new Set());

  const pushLog = useCallback((code: string, detail: string) => {
    const entry: VoiceDiagnosticEntry = { at: Date.now(), code, detail };
    setLogs((prev) => [...prev.slice(-11), entry]);
    console.log('[VOICE_RTC]', code, detail);
  }, []);

  const reportError = useCallback(
    (code: VoiceErrorCode, detail?: string) => {
      const msg = describeVoiceError(code, detail);
      setErrorCode(code);
      setError(msg);
      pushLog(code, detail || msg);
    },
    [pushLog]
  );

  const clearVoiceError = useCallback(() => {
    setErrorCode(null);
    setError(null);
  }, []);

  const applySinkId = useCallback((el: HTMLAudioElement, sinkId: string | null) => {
    if (!sinkId) return;
    const withSink = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
    if (typeof withSink.setSinkId === 'function') {
      void withSink.setSinkId(sinkId).catch((err) => {
        pushLog('OUTPUT_SWITCH_FAILED', err instanceof Error ? err.message : String(err));
      });
    }
  }, [pushLog]);

  const tryPlayAudioElement = useCallback(
    (peerId: string, el: HTMLAudioElement) => {
      try {
        el.muted = deafenedRef.current;
        el.volume = 1;
        applySinkId(el, selectedOutputRef.current);
        const promise = el.play();
        if (promise && typeof promise.then === 'function') {
          promise
            .then(() => {
              setAutoplayBlocked(false);
            })
            .catch((err: unknown) => {
              const name =
                err && typeof err === 'object' && 'name' in err
                  ? String((err as { name?: unknown }).name)
                  : '';
              if (name === 'NotAllowedError') {
                setAutoplayBlocked(true);
                pushLog('AUTOPLAY_BLOCKED', `peer=${peerId.slice(0, 6)}`);
              }
            });
        }
      } catch (err) {
        pushLog('AUDIO_PLAY_FAILED', err instanceof Error ? err.message : String(err));
      }
    },
    [applySinkId, pushLog]
  );

  const registerAudioElement = useCallback(
    (peerId: string, el: HTMLAudioElement | null) => {
      if (!el) {
        audioElsRef.current.delete(peerId);
        return;
      }
      const prev = audioElsRef.current.get(peerId);
      audioElsRef.current.set(peerId, el);
      const entry = peersRef.current.get(peerId);
      let streamChanged = false;
      try {
        if (entry?.remoteStream && el.srcObject !== entry.remoteStream) {
          el.srcObject = entry.remoteStream;
          streamChanged = true;
        }
      } catch {
        // ignore srcObject error
      }
      if (prev !== el || streamChanged) {
        tryPlayAudioElement(peerId, el);
      }
    },
    [tryPlayAudioElement]
  );

  const unlockAudio = useCallback(() => {
    setAutoplayBlocked(false);
    clearVoiceError();
    audioElsRef.current.forEach((el, peerId) => {
      tryPlayAudioElement(peerId, el);
    });
    pushLog('AUDIO_UNLOCKED', `outputs=${audioElsRef.current.size}`);
  }, [clearVoiceError, pushLog, tryPlayAudioElement]);

  const sendSignal = useCallback(
    async (activeRoom: string, fromUid: string, toUid: string, kind: VoiceSignalKind, data: unknown) => {
      try {
        const sigRef = doc(collection(db, 'rooms', activeRoom, 'signals'));
        await setDoc(sigRef, {
          roomId: activeRoom,
          fromUid,
          toUid,
          kind,
          payload: JSON.stringify(data),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        pushLog('SIGNAL_SEND_FAILED', `${kind} -> ${toUid.slice(0, 6)}: ${msg}`);
      }
    },
    [pushLog]
  );

  const updatePeerStatus = useCallback((peerId: string, status: VoicePeerStatus) => {
    setPeerStatuses((prev) => (prev[peerId] === status ? prev : { ...prev, [peerId]: status }));
  }, []);

  const syncRemoteStreamsState = useCallback(() => {
    const next: RemoteVoiceStream[] = [];
    peersRef.current.forEach((entry, peerId) => {
      if (entry.remoteStream) {
        next.push({ peerId, stream: entry.remoteStream });
      }
    });
    setRemoteStreams(next);
  }, []);

  const closePeer = useCallback(
    (peerId: string) => {
      const entry = peersRef.current.get(peerId);
      if (!entry) return;
      peersRef.current.delete(peerId);
      try {
        entry.pc.onicecandidate = null;
        entry.pc.ontrack = null;
        entry.pc.oniceconnectionstatechange = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.close();
      } catch {
        // ignore close errors
      }
      setPeerStatuses((prev) => {
        if (!(peerId in prev)) return prev;
        const copy = { ...prev };
        delete copy[peerId];
        return copy;
      });
      syncRemoteStreamsState();
    },
    [syncRemoteStreamsState]
  );

  const closeAllPeers = useCallback(() => {
    [...peersRef.current.keys()].forEach((peerId) => closePeer(peerId));
    processedSignalIdsRef.current.clear();
  }, [closePeer]);

  const ensurePeer = useCallback(
    (activeRoom: string, myUid: string, peerId: string): PeerEntry | null => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      if (!supported) {
        reportError('WEBRTC_UNSUPPORTED');
        return null;
      }

      let pc: RTCPeerConnection;
      try {
        pc = new RTCPeerConnection({
          iceServers: getIceServers(),
          iceCandidatePoolSize: 4,
        });
      } catch (err) {
        reportError('WEBRTC_UNSUPPORTED', err instanceof Error ? err.message : 'RTCPeerConnection failed');
        return null;
      }

      const entry: PeerEntry = {
        pc,
        audioSender: null,
        pendingIce: [],
        makingOffer: false,
        ignoreOffer: false,
        iceRestarted: false,
        remoteStream: null,
      };
      peersRef.current.set(peerId, entry);
      updatePeerStatus(peerId, 'new');

      // Attach local audio track if already live; otherwise open sendrecv transceiver so we still HEAR remote peers!
      try {
        const liveTrack = localStreamRef.current?.getAudioTracks()[0] || null;
        if (liveTrack && localStreamRef.current && liveTrack.readyState === 'live') {
          liveTrack.enabled = !micMutedRef.current;
          entry.audioSender = pc.addTrack(liveTrack, localStreamRef.current);
        } else {
          const transceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });
          entry.audioSender = transceiver.sender;
        }
      } catch (err) {
        pushLog('TRACK_INIT_FAILED', err instanceof Error ? err.message : String(err));
      }

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        void sendSignal(activeRoom, myUid, peerId, 'ice', ev.candidate.toJSON());
      };

      pc.ontrack = (ev) => {
        const incomingStream = ev.streams[0] || new MediaStream([ev.track]);
        entry.remoteStream = incomingStream;
        syncRemoteStreamsState();
        const el = audioElsRef.current.get(peerId);
        if (el) {
          el.srcObject = incomingStream;
          tryPlayAudioElement(peerId, el);
        }
        pushLog('REMOTE_TRACK', `peer=${peerId.slice(0, 6)} state=${ev.track.readyState}`);
      };

      const handleConnState = () => {
        const ice = pc.iceConnectionState;
        const conn = pc.connectionState;
        if (ice === 'connected' || ice === 'completed' || conn === 'connected') {
          entry.iceRestarted = false;
          updatePeerStatus(peerId, 'connected');
          pushLog('CONNECTED', `peer=${peerId.slice(0, 6)} ice=${ice}`);
          if (errorCodeRef.current === 'ICE_FAILED') clearVoiceError();
        } else if (ice === 'checking' || conn === 'connecting') {
          updatePeerStatus(peerId, 'connecting');
        } else if (ice === 'disconnected' || conn === 'disconnected') {
          updatePeerStatus(peerId, 'disconnected');
          pushLog('ICE_DISCONNECTED', `peer=${peerId.slice(0, 6)}`);
        } else if (ice === 'failed' || conn === 'failed') {
          updatePeerStatus(peerId, 'failed');
          if (!entry.iceRestarted && shouldInitiateOffer(myUid, peerId)) {
            entry.iceRestarted = true;
            pushLog('ICE_RESTART', `peer=${peerId.slice(0, 6)}`);
            void (async () => {
              try {
                const offer = await pc.createOffer({ iceRestart: true });
                await pc.setLocalDescription(offer);
                if (pc.localDescription) {
                  await sendSignal(activeRoom, myUid, peerId, 'offer', pc.localDescription.toJSON());
                }
              } catch (err) {
                reportError('ICE_FAILED', err instanceof Error ? err.message : String(err));
              }
            })();
          } else {
            reportError('ICE_FAILED', `peer=${peerId.slice(0, 6)}`);
          }
        } else if (ice === 'closed' || conn === 'closed') {
          updatePeerStatus(peerId, 'closed');
        }
      };

      pc.oniceconnectionstatechange = handleConnState;
      pc.onconnectionstatechange = handleConnState;

      return entry;
    },
    [
      clearVoiceError,
      pushLog,
      reportError,
      sendSignal,
      supported,
      syncRemoteStreamsState,
      tryPlayAudioElement,
      updatePeerStatus,
    ]
  );

  // Enumerate output devices (speaker/headset routing where supported)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    const load = async () => {
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        setOutputDevices(list.filter((d) => d.kind === 'audiooutput'));
      } catch {
        // ignore restricted environments
      }
    };
    void load();
    navigator.mediaDevices.addEventListener?.('devicechange', load);
    return () => {
      navigator.mediaDevices.removeEventListener?.('devicechange', load);
    };
  }, [localStream]);

  // Apply mute/deafen changes to existing remote audio elements
  useEffect(() => {
    audioElsRef.current.forEach((el) => {
      el.muted = deafened;
    });
  }, [deafened]);

  // Hot-swap local microphone track across all active peer connections without dropping the call
  useEffect(() => {
    let newTrack: MediaStreamTrack | null = null;
    try {
      const candidate = localStream?.getAudioTracks()[0] || null;
      if (candidate && candidate.readyState === 'live') {
        candidate.enabled = !micMuted;
        newTrack = candidate;
      }
    } catch {
      newTrack = null;
    }
    peersRef.current.forEach((entry, peerId) => {
      if (!entry.audioSender || entry.pc.signalingState === 'closed') return;
      try {
        void entry.audioSender
          .replaceTrack(newTrack)
          .then(() => {
            pushLog(
              newTrack ? 'TRACK_ATTACHED' : 'TRACK_DETACHED',
              `peer=${peerId.slice(0, 6)} muted=${micMuted}`
            );
          })
          .catch((err) => {
            pushLog('TRACK_SWAP_FAILED', err instanceof Error ? err.message : String(err));
          });
      } catch (err) {
        pushLog('TRACK_SWAP_SYNC_FAILED', err instanceof Error ? err.message : String(err));
      }
    });
  }, [localStream, micMuted, pushLog]);

  // Stable primitive key so speakingLevel updates never recreate peers or snapshot listeners
  const memberIdsKey = members
    .map((m) => m.id)
    .filter((id) => id && id !== localUid)
    .sort()
    .join(',');

  // Sync peers with room membership & initiate offers deterministically
  useEffect(() => {
    if (!roomCode || !localUid || !supported) {
      closeAllPeers();
      return;
    }

    const remoteMemberIds = new Set(
      memberIdsKey ? memberIdsKey.split(',').filter(Boolean) : []
    );

    // Close peers who left
    peersRef.current.forEach((_entry, peerId) => {
      if (!remoteMemberIds.has(peerId)) {
        closePeer(peerId);
      }
    });

    // Ensure peer connections and initiate offers where localUid < remoteUid
    remoteMemberIds.forEach((peerId) => {
      const existed = peersRef.current.has(peerId);
      const entry = ensurePeer(roomCode, localUid, peerId);
      if (!entry || existed) return;

      if (shouldInitiateOffer(localUid, peerId)) {
        entry.makingOffer = true;
        updatePeerStatus(peerId, 'connecting');
        pushLog('OFFER_CREATE', `peer=${peerId.slice(0, 6)}`);
        void (async () => {
          try {
            const offer = await entry.pc.createOffer({ offerToReceiveAudio: true });
            await entry.pc.setLocalDescription(offer);
            if (entry.pc.localDescription) {
              await sendSignal(roomCode, localUid, peerId, 'offer', entry.pc.localDescription.toJSON());
            }
          } catch (err) {
            pushLog('OFFER_FAILED', err instanceof Error ? err.message : String(err));
          } finally {
            entry.makingOffer = false;
          }
        })();
      }
    });
  }, [
    roomCode,
    localUid,
    memberIdsKey,
    supported,
    reconnectTick,
    closeAllPeers,
    closePeer,
    ensurePeer,
    pushLog,
    sendSignal,
    updatePeerStatus,
  ]);

  // Subscribe to Firestore WebRTC signals addressed to localUid (single-field query: no composite index needed)
  useEffect(() => {
    if (!roomCode || !localUid || !supported) return;

    const sigQuery = query(
      collection(db, 'rooms', roomCode, 'signals'),
      where('toUid', '==', localUid),
      limit(60)
    );

    const unsub = onSnapshot(
      sigQuery,
      (snap) => {
        const docs = snap.docChanges().filter((c) => c.type === 'added');
        // Process offers/answers before ICE candidates arriving in the same snapshot
        docs.sort((a, b) => {
          const order: Record<string, number> = { offer: 0, answer: 1, ice: 2, hangup: 3 };
          const ka = String(a.doc.data().kind || 'ice');
          const kb = String(b.doc.data().kind || 'ice');
          if (order[ka] !== order[kb]) return (order[ka] ?? 9) - (order[kb] ?? 9);
          return toMs(a.doc.data().createdAt) - toMs(b.doc.data().createdAt);
        });

        for (const change of docs) {
          const sigId = change.doc.id;
          if (processedSignalIdsRef.current.has(sigId)) continue;
          processedSignalIdsRef.current.add(sigId);

          const data = change.doc.data();
          const sigRoomId = String(data.roomId || '');
          const fromUid = String(data.fromUid || '');
          const kind = String(data.kind || '') as VoiceSignalKind;
          const createdAtMs = toMs(data.createdAt);

          // Always clean up consumed signal doc best-effort
          const cleanup = () => {
            void deleteDoc(doc(db, 'rooms', roomCode, 'signals', sigId)).catch(() => {});
          };

          const usable = isUsableSignal(sigRoomId, roomCode, createdAtMs);
          if (!usable.ok) {
            if (usable.reason === 'ROOM_MISMATCH') {
              reportError('ROOM_MISMATCH', `signal=${sigRoomId} active=${roomCode}`);
            }
            cleanup();
            continue;
          }
          if (!fromUid || fromUid === localUid) {
            cleanup();
            continue;
          }

          let parsed: unknown;
          try {
            parsed = JSON.parse(String(data.payload || '{}'));
          } catch {
            cleanup();
            continue;
          }

          if (kind === 'hangup') {
            closePeer(fromUid);
            cleanup();
            continue;
          }

          const entry = ensurePeer(roomCode, localUid, fromUid);
          if (!entry) {
            cleanup();
            continue;
          }

          const polite = !shouldInitiateOffer(localUid, fromUid);

          void (async () => {
            try {
              if (kind === 'offer') {
                const offerDesc = parsed as RTCSessionDescriptionInit;
                const offerCollision =
                  entry.makingOffer || entry.pc.signalingState !== 'stable';
                entry.ignoreOffer = !polite && offerCollision;
                if (entry.ignoreOffer) {
                  pushLog('OFFER_IGNORED_COLLISION', `peer=${fromUid.slice(0, 6)}`);
                  return;
                }
                if (offerCollision && polite) {
                  await entry.pc.setLocalDescription({ type: 'rollback' });
                }
                await entry.pc.setRemoteDescription(offerDesc);
                // Flush buffered ICE candidates
                for (const cand of entry.pendingIce.splice(0)) {
                  await entry.pc.addIceCandidate(cand).catch(() => {});
                }
                const answer = await entry.pc.createAnswer();
                await entry.pc.setLocalDescription(answer);
                if (entry.pc.localDescription) {
                  await sendSignal(roomCode, localUid, fromUid, 'answer', entry.pc.localDescription.toJSON());
                }
                pushLog('ANSWER_SENT', `peer=${fromUid.slice(0, 6)}`);
              } else if (kind === 'answer') {
                if (entry.pc.signalingState === 'have-local-offer') {
                  await entry.pc.setRemoteDescription(parsed as RTCSessionDescriptionInit);
                  for (const cand of entry.pendingIce.splice(0)) {
                    await entry.pc.addIceCandidate(cand).catch(() => {});
                  }
                  pushLog('ANSWER_APPLIED', `peer=${fromUid.slice(0, 6)}`);
                }
              } else if (kind === 'ice') {
                const cand = parsed as RTCIceCandidateInit;
                if (entry.pc.remoteDescription && entry.pc.remoteDescription.type) {
                  await entry.pc.addIceCandidate(cand).catch((err) => {
                    if (!entry.ignoreOffer) {
                      pushLog('ICE_ADD_FAILED', err instanceof Error ? err.message : String(err));
                    }
                  });
                } else {
                  entry.pendingIce.push(cand);
                }
              }
            } catch (err) {
              pushLog('SIGNAL_APPLY_FAILED', `${kind}: ${err instanceof Error ? err.message : String(err)}`);
            } finally {
              cleanup();
            }
          })();
        }
      },
      (err) => {
        pushLog('SIGNAL_SUB_ERROR', err instanceof Error ? err.message : String(err));
      }
    );

    return () => {
      unsub();
    };
  }, [roomCode, localUid, supported, closePeer, ensurePeer, pushLog, reportError, sendSignal]);

  // Cleanup all peer connections when unmounting
  useEffect(() => closeAllPeers, [closeAllPeers]);

  const toggleDeafen = useCallback(() => {
    setDeafened((prev) => {
      const next = !prev;
      pushLog(next ? 'AUDIO_DEAFENED' : 'AUDIO_UNDEAFENED', 'output toggle');
      return next;
    });
  }, [pushLog]);

  const selectOutputDevice = useCallback(
    (deviceId: string) => {
      setSelectedOutputId(deviceId);
      audioElsRef.current.forEach((el) => applySinkId(el, deviceId));
      pushLog('OUTPUT_DEVICE_SELECTED', deviceId.slice(0, 12));
    },
    [applySinkId, pushLog]
  );

  const reconnectPeers = useCallback(() => {
    clearVoiceError();
    pushLog('RECONNECTING', 'rebuilding peer connections');
    closeAllPeers();
    setReconnectTick((n) => n + 1);
  }, [clearVoiceError, closeAllPeers, pushLog]);

  const connectedPeers = Object.values(peerStatuses).filter((s) => s === 'connected').length;

  return {
    supported,
    deafened,
    autoplayBlocked,
    peerStatuses,
    remoteStreams,
    connectedPeers,
    errorCode,
    error,
    outputDevices,
    selectedOutputId,
    logs,
    toggleDeafen,
    unlockAudio,
    selectOutputDevice,
    reconnectPeers,
    clearVoiceError,
    registerAudioElement,
  };
}
