import { useState } from 'react';
import { Check, Gamepad2, Smartphone } from 'lucide-react';
import {
  COVER_ART_URL,
  CharacterId,
  SQUAD_CHARACTERS,
} from '../shared/types';

interface SquadSectionProps {
  selectedCharacter: CharacterId;
  onSelectCharacter: (id: CharacterId) => void;
}

export function SquadSection({
  selectedCharacter,
  onSelectCharacter,
}: SquadSectionProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  return (
    <section
      id="squad"
      className="py-20 md:py-24 border-t border-[var(--color-dusk-line)]"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <h2 className="font-display text-4xl md:text-5xl font-extrabold tracking-tight text-[var(--color-sand-cream)] [text-wrap:balance]">
              Four Cities. One Squad Channel.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[var(--color-sand-muted)]">
              Connect across mobile touchscreens and gamepads from separate stah terraces. Pick your runner before launching into the Medina rooftops.
            </p>
          </div>
          <p className="text-sm text-[var(--color-sand-muted)] whitespace-nowrap shrink-0">
            Selected:{' '}
            <span className="font-semibold text-[var(--color-sand-cream)]">
              {SQUAD_CHARACTERS.find((c) => c.id === selectedCharacter)?.name}
            </span>
          </p>
        </div>

        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {SQUAD_CHARACTERS.map((member) => {
            const isSelected = member.id === selectedCharacter;
            const imgFailed = failedImages[member.id];
            return (
              <article
                key={member.id}
                className={`flex flex-col rounded-xl bg-[var(--color-dusk-surface)] border transition-colors overflow-hidden ${
                  isSelected
                    ? 'border-[var(--color-sunset-gold)]'
                    : 'border-[var(--color-dusk-line)] hover:border-[var(--color-dusk-line-strong)]'
                }`}
              >
                {/* Cropped portrait frame from the attached cover art */}
                <div className="relative aspect-[4/3] overflow-hidden bg-[#1a132c]">
                  {imgFailed ? (
                    <div
                      className="w-full h-full flex items-center justify-center font-display text-5xl font-extrabold"
                      style={{
                        background: `linear-gradient(135deg, ${member.hoodieColor}40, #130f21)`,
                        color: member.accentColor,
                      }}
                    >
                      {member.name[0]}
                    </div>
                  ) : (
                    <img
                      src={COVER_ART_URL}
                      alt={`${member.name} from ${member.city} wearing a headset`}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [member.id]: true }))
                      }
                      style={{
                        objectPosition: member.posterCrop,
                        transform: 'scale(3.15)',
                        transformOrigin: member.posterCrop,
                      }}
                      className="w-full h-full object-cover select-none"
                    />
                  )}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#1d1731] to-transparent" />
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="text-xs text-[var(--color-sand-dim)] flex items-center gap-1.5">
                    <span>{member.city}</span>
                    <span aria-hidden="true">·</span>
                    <span>{member.role}</span>
                  </div>

                  <h3 className="mt-1 font-display text-3xl font-bold leading-none text-[var(--color-sand-cream)]">
                    {member.name}
                  </h3>

                  <p className="mt-3 text-sm leading-relaxed text-[var(--color-sand-muted)] flex-1">
                    {member.bio}
                  </p>

                  <div className="mt-4 pt-4 border-t border-[var(--color-dusk-line)] flex items-center justify-between gap-2 text-xs text-[var(--color-sand-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      {member.deviceType === 'phone' ? (
                        <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Gamepad2 className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {member.deviceLabel}
                    </span>
                    <span aria-hidden="true" className="text-[var(--color-sand-dim)]">
                      ·
                    </span>
                    <span className="truncate">{member.gadget}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectCharacter(member.id)}
                    className={`mt-4 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                      isSelected
                        ? 'bg-[var(--color-sunset-gold)] text-[#160e05]'
                        : 'bg-white/6 hover:bg-white/12 text-[var(--color-sand-cream)]'
                    }`}
                  >
                    {isSelected ? (
                      <>
                        <Check className="w-4 h-4" aria-hidden="true" />
                        Selected Runner
                      </>
                    ) : (
                      `Play as ${member.name}`
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
