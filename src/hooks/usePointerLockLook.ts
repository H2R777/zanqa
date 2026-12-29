import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * FPS-style pointer-lock mouse look for PC play.
 *
 * Clicking the game view requests pointer lock; while locked, raw mouse
 * movement deltas are forwarded to `applyDelta` so the camera rotates with
 * the mouse (no drag needed). Esc exits the lock (browser default). When not
 * locked, the existing drag-look handlers keep working as a fallback.
 */
export function usePointerLockLook(applyDelta: (dx: number, dy: number) => void, enabled = true) {
  const [locked, setLocked] = useState(false);
  const applyRef = useRef(applyDelta);
  applyRef.current = applyDelta;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const targetElRef = useRef<HTMLElement | null>(null);

  const requestLock = useCallback((el: HTMLElement | null) => {
    if (!el || !enabledRef.current) return;
    targetElRef.current = el;
    if (document.pointerLockElement === el) return;
    try {
      const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
      if (res && typeof res.catch === 'function') {
        // Chrome rejects re-locks requested too soon after an Esc exit.
        res.catch(() => {});
      }
    } catch {
      // Pointer lock unsupported — drag-look fallback still works.
    }
  }, []);

  useEffect(() => {
    const onChange = () => setLocked(document.pointerLockElement !== null);
    const onMove = (e: MouseEvent) => {
      if (!document.pointerLockElement || !enabledRef.current) return;
      applyRef.current(e.movementX, e.movementY);
    };
    document.addEventListener('pointerlockchange', onChange);
    document.addEventListener('mousemove', onMove);
    return () => {
      document.removeEventListener('pointerlockchange', onChange);
      document.removeEventListener('mousemove', onMove);
    };
  }, []);

  const exitLock = useCallback(() => {
    if (document.pointerLockElement) document.exitPointerLock();
  }, []);

  // Keyboard toggle (e.g. L key): lock if free, release if locked.
  const toggleLock = useCallback((el?: HTMLElement | null) => {
    if (document.pointerLockElement) {
      document.exitPointerLock();
      return;
    }
    const target = el ?? targetElRef.current;
    if (target) requestLock(target);
  }, [requestLock]);

  return { locked, requestLock, exitLock, toggleLock };
}
