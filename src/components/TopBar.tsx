interface TopBarProps {
  onPlay: () => void;
}

export function TopBar({ onPlay }: TopBarProps) {
  return (
    <header className="sticky top-0 z-40 bg-[#130f21]/92 border-b border-[var(--color-dusk-line)] backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="#cover"
          className="font-display text-2xl font-extrabold tracking-tight text-[var(--color-sunset-amber)] whitespace-nowrap shrink-0"
        >
          ZANQA
        </a>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--color-sand-muted)]"
        >
          <a
            href="#cover"
            className="hover:text-[var(--color-sand-cream)] transition-colors whitespace-nowrap shrink-0"
          >
            Cover
          </a>
          <a
            href="#squad"
            className="hover:text-[var(--color-sand-cream)] transition-colors whitespace-nowrap shrink-0"
          >
            Squad
          </a>
          <a
            href="#world"
            className="hover:text-[var(--color-sand-cream)] transition-colors whitespace-nowrap shrink-0"
          >
            World
          </a>
          <a
            href="#lobby"
            className="hover:text-[var(--color-sand-cream)] transition-colors whitespace-nowrap shrink-0"
          >
            Lobby
          </a>
        </nav>

        {/* Zone 3: 1 primary CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onPlay}
            data-start="true"
            className="px-5 py-2.5 rounded-lg bg-[var(--color-sunset-gold)] hover:bg-[var(--color-sunset-amber)] text-[#160e05] font-display text-lg font-bold tracking-wide transition-colors whitespace-nowrap shrink-0"
          >
            Play Co-Op
          </button>
        </div>
      </div>
    </header>
  );
}
