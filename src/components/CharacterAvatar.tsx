import { useState } from 'react';
import { COVER_ART_URL, type CharacterId, getCharacterById } from '../shared/types';

/**
 * Small circular character portrait (cropped from the cover art, same
 * technique as SquadSection) used so every squad/friend member's character
 * is visible next to the local player's.
 */
export function CharacterAvatar({
  character,
  size = 36,
  className = '',
}: {
  character: CharacterId;
  size?: number;
  className?: string;
}) {
  const ch = getCharacterById(character);
  const [failed, setFailed] = useState(false);
  return (
    <span
      title={ch.name}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 ${className}`}
      style={{
        width: size,
        height: size,
        borderColor: ch.accentColor,
        background: `linear-gradient(135deg, ${ch.hoodieColor}55, #130f21)`,
      }}
    >
      {failed ? (
        <span
          className="font-display font-black"
          style={{ color: ch.accentColor, fontSize: Math.max(10, size * 0.45) }}
        >
          {ch.name[0]}
        </span>
      ) : (
        <img
          src={COVER_ART_URL}
          alt={ch.name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover select-none"
          style={{
            objectPosition: ch.posterCrop,
            transform: 'scale(3.15)',
            transformOrigin: ch.posterCrop,
          }}
        />
      )}
    </span>
  );
}
