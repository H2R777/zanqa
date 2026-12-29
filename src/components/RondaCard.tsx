import { useEffect, useRef, useState } from 'react';
import { type CardBackId } from '../game/hubState';
import { RONDA_SUIT_META, type RondaCardData } from '../game/rondaEngine';
import {
  RONDA_SPRITE_SHEET_URL,
  getCardAssetSource,
  getCardAssetStatus,
} from '../game/rondaCardAssets';

interface RondaCardProps {
  card?: RondaCardData;
  faceDown?: boolean;
  cardBack?: CardBackId;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  playable?: boolean;
  highlightEste?: boolean;
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
}

// Perspective-calibrated per-row fallback for IMG_1322_b7789a16.jpeg (828x473, 4 rows x 10 cols)
// Used for any card missing from CARD_ASSET_MANIFEST (e.g. bastos_12) or when an individual PNG fails to load.
const IMG_W = 828;
const IMG_H = 473;
const ROW_SPECS: ReadonlyArray<{
  y0: number;
  y1: number;
  cx0: number;
  pitch: number;
  cardW: number;
}> = [
  { y0: 2, y1: 106, cx0: 60.5, pitch: 76.2, cardW: 64 },   // bastos (Clubs)
  { y0: 113, y1: 221, cx0: 61.5, pitch: 76.4, cardW: 66 }, // espadas (Swords)
  { y0: 227, y1: 337, cx0: 59.5, pitch: 77.7, cardW: 68 }, // oros (Coins)
  { y0: 342, y1: 453, cx0: 58.5, pitch: 79.1, cardW: 69 }, // copas (Cups)
];

const SIZE_CLASSES: Record<NonNullable<RondaCardProps['size']>, string> = {
  xs: 'w-[42px] h-[63px] rounded-[5px]',
  sm: 'w-[58px] h-[87px] rounded-[6px]',
  md: 'w-[74px] h-[112px] sm:w-[82px] sm:h-[124px] rounded-[8px]',
  lg: 'w-[92px] h-[140px] sm:w-[104px] sm:h-[158px] rounded-[9px]',
};

const BACK_THEMES: Record<CardBackId, { bg: string; accent: string; border: string }> = {
  zellige_gold: { bg: '#192a47', accent: '#f59e0b', border: '#fde68a' },
  majorelle_blue: { bg: '#1034a6', accent: '#38bdf8', border: '#bae6fd' },
  crimson_velvet: { bg: '#5e1424', accent: '#fbbf24', border: '#fcd34d' },
  atlas_emerald: { bg: '#0c4a3e', accent: '#f59e0b', border: '#fef08a' },
};

function ZelligePattern({ theme }: { theme: { bg: string; accent: string; border: string } }) {
  return (
    <svg viewBox="0 0 80 120" className="w-full h-full" aria-hidden="true">
      <rect x="4" y="4" width="72" height="112" rx="5" fill="none" stroke={theme.border} strokeWidth="2" opacity="0.8" />
      <rect x="10" y="10" width="60" height="100" rx="3" fill="none" stroke={theme.accent} strokeWidth="1.2" opacity="0.7" />
      <g transform="translate(40 60)" stroke={theme.accent} fill="none" strokeWidth="1.4" opacity="0.9">
        <rect x="-15" y="-15" width="30" height="30" />
        <rect x="-15" y="-15" width="30" height="30" transform="rotate(45)" />
        <circle r="7" fill={theme.accent} opacity="0.85" />
        <circle r="3" fill={theme.bg} />
      </g>
    </svg>
  );
}

function SuitFallbackSvg({ suit }: { suit: RondaCardData['suit'] }) {
  const color = RONDA_SUIT_META[suit].color;
  if (suit === 'oros') {
    return (
      <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r="10" fill="#fbbf24" stroke={color} strokeWidth="2" />
        <circle cx="14" cy="14" r="5" fill="none" stroke={color} strokeWidth="1.5" />
      </svg>
    );
  }
  if (suit === 'copas') {
    return (
      <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true">
        <path d="M7 6h14v6a7 7 0 0 1-14 0V6Z" fill={color} />
        <path d="M14 19v4m-5 0h10" stroke="#b45309" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (suit === 'espadas') {
    return (
      <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true">
        <path d="M14 3l3 14h-6L14 3Z" fill={color} />
        <path d="M8 17h12m-6 0v7" stroke="#b45309" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true">
      <path d="M11 24l1-15c0-3 4-4 5-1l-1 16h-5Z" fill={color} />
      <circle cx="14" cy="10" r="2.2" fill="#dc2626" />
    </svg>
  );
}

type RenderStage = 'individual' | 'sprite' | 'placeholder';

export function RondaCard({
  card,
  faceDown = false,
  cardBack = 'zellige_gold',
  size = 'md',
  playable = false,
  highlightEste = false,
  selected = false,
  disabled = false,
  onClick,
  className = '',
}: RondaCardProps) {
  const initialSource = card ? getCardAssetSource(card) : null;
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [stage, setStage] = useState<RenderStage>(
    initialSource ? initialSource.mode : 'placeholder'
  );
  const [loaded, setLoaded] = useState<boolean>(() =>
    initialSource ? getCardAssetStatus(initialSource.url) === 'loaded' : false
  );
  const prevCardIdentityRef = useRef<string>(card ? `${card.id}|${card.suit}|${card.rank}` : '');

  useEffect(() => {
    if (!card) return;
    const identity = `${card.id}|${card.suit}|${card.rank}`;
    if (prevCardIdentityRef.current !== identity) {
      prevCardIdentityRef.current = identity;
      const src = getCardAssetSource(card);
      setStage(src.mode);
      setLoaded(getCardAssetStatus(src.url) === 'loaded');
      return;
    }
    // If image was already decoded from browser cache before React attached listeners
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [card]);

  const interactive = Boolean(onClick) && !disabled;
  const Wrapper = onClick ? 'button' : 'div';
  const theme = BACK_THEMES[cardBack];

  const ringClass = highlightEste
    ? 'ring-2 ring-[#f43f5e] shadow-[0_0_20px_rgba(244,63,94,0.65)]'
    : playable
      ? 'ring-2 ring-[#fbbf24] shadow-[0_0_18px_rgba(251,191,36,0.45)]'
      : selected
        ? 'ring-2 ring-[#38bdf8] shadow-[0_0_18px_rgba(56,189,248,0.5)]'
        : 'shadow-[0_6px_16px_rgba(0,0,0,0.45)]';

  if (faceDown || !card) {
    return (
      <div
        className={`relative overflow-hidden border border-white/30 ${SIZE_CLASSES[size]} ${ringClass} ${className}`}
        style={{ backgroundColor: theme.bg }}
        aria-label="Face-down card"
      >
        <ZelligePattern theme={theme} />
      </div>
    );
  }

  const assetSource = getCardAssetSource(card);
  const spec = ROW_SPECS[card.row] || ROW_SPECS[0];
  const cropW = spec.cardW;
  const cropH = spec.y1 - spec.y0;
  const cropX = spec.cx0 + card.col * spec.pitch - cropW / 2;
  const cropY = spec.y0;
  const imgWidthPct = (IMG_W / cropW) * 100;
  const imgHeightPct = (IMG_H / cropH) * 100;
  const leftPct = -(cropX / cropW) * 100;
  const topPct = -(cropY / cropH) * 100;

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      disabled={onClick ? disabled : undefined}
      onClick={onClick}
      aria-label={`${card.rank} of ${RONDA_SUIT_META[card.suit].name}`}
      data-testid={`ronda-card-${card.id}`}
      data-card-stage={stage}
      className={`relative overflow-hidden border border-[#d6c9b4] ${SIZE_CLASSES[size]} ${ringClass} transition-transform duration-150 ${
        interactive
          ? 'cursor-pointer hover:-translate-y-2.5 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-[#fbbf24]'
          : ''
      } ${disabled ? 'opacity-65 cursor-default' : ''} ${className}`}
      style={{ backgroundColor: theme.bg }}
    >
      {/* Keep ornate zellige back underneath until bitmap paints so cards never show a solid white box */}
      {!loaded && stage !== 'placeholder' && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center"
          style={{ backgroundColor: theme.bg }}
        >
          <ZelligePattern theme={theme} />
        </div>
      )}

      {stage === 'individual' && (
        <img
          ref={imgRef}
          src={assetSource.url}
          alt={`${card.rank} of ${RONDA_SUIT_META[card.suit].name}`}
          referrerPolicy="no-referrer"
          draggable={false}
          decoding="sync"
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            setStage('sprite');
          }}
          className="pointer-events-none select-none relative z-10 w-full h-full object-cover"
          style={{ opacity: loaded ? 1 : 0 }}
        />
      )}

      {stage === 'sprite' && (
        <img
          ref={imgRef}
          src={RONDA_SPRITE_SHEET_URL}
          alt={`${card.rank} of ${RONDA_SUIT_META[card.suit].name}`}
          referrerPolicy="no-referrer"
          draggable={false}
          decoding="sync"
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            setStage('placeholder');
          }}
          className="pointer-events-none select-none max-w-none absolute z-10"
          style={{
            width: `${imgWidthPct}%`,
            height: `${imgHeightPct}%`,
            left: `${leftPct}%`,
            top: `${topPct}%`,
            opacity: loaded ? 1 : 0,
          }}
        />
      )}

      {stage === 'placeholder' && (
        <div
          data-testid={`ronda-card-fallback-${card.id}`}
          className="w-full h-full flex flex-col items-center justify-center p-1 bg-gradient-to-b from-[#fef7e6] to-[#efe3cb] border border-[#d97706]/35"
        >
          <span
            className="font-display text-lg font-black leading-none"
            style={{ color: RONDA_SUIT_META[card.suit].color }}
          >
            {card.rank}
          </span>
          <SuitFallbackSvg suit={card.suit} />
          <span className="text-[8px] font-semibold uppercase text-slate-700 leading-tight">
            {RONDA_SUIT_META[card.suit].darija}
          </span>
        </div>
      )}

      {highlightEste && (
        <span className="pointer-events-none absolute bottom-0 inset-x-0 bg-[#f43f5e]/92 text-white text-[8px] font-black uppercase tracking-wider text-center py-0.5 leading-none">
          ESTE!
        </span>
      )}
      {!highlightEste && playable && (
        <span className="pointer-events-none absolute bottom-0 inset-x-0 bg-[#f59e0b]/92 text-[#160e05] text-[8px] font-black uppercase tracking-wider text-center py-0.5 leading-none">
          MATCH
        </span>
      )}
    </Wrapper>
  );
}
