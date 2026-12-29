import { ReactNode, useEffect, useState } from 'react';

interface LandscapeGuardProps {
  children: ReactNode;
}

/**
 * Returns true when the game view is currently auto-rotated 90° clockwise in CSS
 * to force landscape play on a portrait phone (iOS Safari, iframes, etc.).
 */
export function isLandscapeCssRotated(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.dataset.landscapeRotated === 'true';
}

/**
 * Maps raw screen pointer delta `(dx, dy)` into the rotated game's local delta
 * so joystick, analog Fire-and-Aim stick, and drag-to-look match what the player sees!
 * Under CSS `rotate(90deg)` clockwise:
 *   visual right = +screenY, visual down = -screenX.
 */
export function mapScreenDeltaToLandscape(dx: number, dy: number): { dx: number; dy: number } {
  if (!isLandscapeCssRotated()) return { dx, dy };
  return { dx: dy, dy: -dx };
}

/**
 * Attempts fullscreen + native hardware landscape orientation lock when supported
 * (e.g. Android Chrome outside iframes). On iOS Safari or preview iframes where the
 * OS blocks orientation lock, LandscapeGuard automatically rotates the game 90° in CSS.
 */
export function enterLandscapeFullscreen(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const isTouchOrSmall =
    window.innerWidth <= 920 ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0;
  if (!isTouchOrSmall) return;

  const lockOrientation = () => {
    try {
      const ori = screen.orientation as unknown as {
        lock?: (mode: string) => Promise<void>;
      };
      if (ori && typeof ori.lock === 'function') {
        void ori.lock('landscape').catch(() => {});
      }
    } catch {
      // Orientation lock unsupported (e.g. iOS Safari)
    }
  };

  try {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (!document.fullscreenElement) {
      if (typeof docEl.requestFullscreen === 'function') {
        void docEl
          .requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions)
          .then(() => lockOrientation())
          .catch(() => {
            // Engines that reject the options object get a plain retry.
            void docEl
              .requestFullscreen()
              .then(() => lockOrientation())
              .catch(() => lockOrientation());
          });
        return;
      }
      if (typeof docEl.webkitRequestFullscreen === 'function') {
        void Promise.resolve(docEl.webkitRequestFullscreen())
          .then(() => lockOrientation())
          .catch(() => lockOrientation());
        return;
      }
    }
  } catch {
    // Fullscreen blocked or unsupported
  }

  lockOrientation();
}

/**
 * Automatically puts mobile players into true fullscreen landscape the instant
 * they enter a room: tries native orientation lock AND automatically rotates
 * the game container 90° clockwise in CSS whenever the phone is still upright
 * (so it works everywhere — iPhone Safari, Android Chrome, and embedded iframes!).
 */
export function LandscapeGuard({ children }: LandscapeGuardProps) {
  const [size, setSize] = useState(() => ({
    w: typeof window === 'undefined' ? 1280 : window.innerWidth,
    h: typeof window === 'undefined' ? 720 : window.innerHeight,
  }));

  useEffect(() => {
    const onFirstTouch = () => {
      enterLandscapeFullscreen();
      window.removeEventListener('pointerdown', onFirstTouch);
    };
    window.addEventListener('pointerdown', onFirstTouch, { passive: true });

    const syncSize = () => {
      setSize({
        w: Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1280),
        h: Math.max(1, window.innerHeight || document.documentElement.clientHeight || 720),
      });
    };
    syncSize();
    window.addEventListener('resize', syncSize);
    window.addEventListener('orientationchange', syncSize);
    return () => {
      window.removeEventListener('pointerdown', onFirstTouch);
      window.removeEventListener('resize', syncSize);
      window.removeEventListener('orientationchange', syncSize);
    };
  }, []);

  const safeW = Math.max(1, size.w);
  const safeH = Math.max(1, size.h);
  const autoRotated = safeW < safeH && safeW <= 700;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.landscapeRotated = autoRotated ? 'true' : 'false';
    // Notify Three.js renderers to resize to the rotated container dimensions cleanly
    const raf = requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [autoRotated, safeW, safeH]);

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') {
        delete document.documentElement.dataset.landscapeRotated;
      }
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#120b22]">
      <div
        data-testid="auto-landscape-shell"
        data-landscape-rotated={autoRotated ? 'true' : 'false'}
        style={
          autoRotated
            ? {
                position: 'fixed',
                top: '50%',
                left: '50%',
                width: `${safeH}px`,
                height: `${safeW}px`,
                transform: 'translate(-50%, -50%) rotate(90deg)',
                transformOrigin: 'center center',
                overflow: 'hidden',
              }
            : {
                position: 'fixed',
                inset: 0,
                overflow: 'hidden',
              }
        }
      >
        {children}
      </div>
    </div>
  );
}
