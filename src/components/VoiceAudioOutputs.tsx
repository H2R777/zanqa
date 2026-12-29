import { useEffect, useRef } from 'react';
import { RemoteVoiceStream } from '../hooks/useVoiceChat';

interface VoiceAudioOutputsProps {
  streams: RemoteVoiceStream[];
  deafened: boolean;
  registerAudioElement: (peerId: string, el: HTMLAudioElement | null) => void;
}

interface RemoteAudioTrackProps {
  peerId: string;
  stream: MediaStream;
  deafened: boolean;
  registerAudioElement: (peerId: string, el: HTMLAudioElement | null) => void;
}

function RemoteAudioTrack({
  peerId,
  stream,
  deafened,
  registerAudioElement,
}: RemoteAudioTrackProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    try {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      el.muted = deafened;
    } catch {
      // Ignore restricted media element assignment errors
    }
    registerAudioElement(peerId, el);
    return () => {
      registerAudioElement(peerId, null);
    };
  }, [peerId, stream, registerAudioElement]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    try {
      el.muted = deafened;
    } catch {
      // Ignore muted assignment errors
    }
  }, [deafened]);

  return <audio ref={audioRef} autoPlay playsInline muted={deafened} />;
}

/**
 * Hidden always-mounted audio output bank so remote squad voices play
 * continuously across both Lobby and active gameplay without re-render loops.
 */
export function VoiceAudioOutputs({
  streams,
  deafened,
  registerAudioElement,
}: VoiceAudioOutputsProps) {
  return (
    <div className="sr-only" aria-hidden="true">
      {streams.map(({ peerId, stream }) => (
        <RemoteAudioTrack
          key={peerId}
          peerId={peerId}
          stream={stream}
          deafened={deafened}
          registerAudioElement={registerAudioElement}
        />
      ))}
    </div>
  );
}
