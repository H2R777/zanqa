import { useCallback, useEffect, useState } from 'react';

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export function getActiveFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement || doc.webkitFullscreenElement || null;
}

export async function toggleDocumentFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  const root = document.documentElement as FullscreenElement;

  try {
    if (getActiveFullscreenElement()) {
      if (typeof doc.exitFullscreen === 'function') {
        await doc.exitFullscreen();
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        await doc.webkitExitFullscreen();
      }
      return false;
    }

    if (typeof root.requestFullscreen === 'function') {
      try {
        // Hides browser chrome (address/navigation bars) where supported.
        await root.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      } catch {
        // Older engines reject the options object — retry plainly so the
        // dedicated fullscreen button still works there.
        await root.requestFullscreen();
      }
      return true;
    }
    if (typeof root.webkitRequestFullscreen === 'function') {
      await root.webkitRequestFullscreen();
      return true;
    }
  } catch {
    // Fullscreen can be declined by iframe policy or unsupported browsers
  }
  return Boolean(getActiveFullscreenElement());
}

/**
 * Tracks browser fullscreen state and provides reliable enter/exit/toggle
 * actions so users can hide browser chrome during play and exit cleanly.
 */
export function useFullscreen() {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    Boolean(getActiveFullscreenElement())
  );

  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(getActiveFullscreenElement()));
    sync();
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    void toggleDocumentFullscreen().then((active) => setIsFullscreen(active));
  }, []);

  const enterFullscreen = useCallback(() => {
    if (getActiveFullscreenElement()) return;
    void toggleDocumentFullscreen().then((active) => setIsFullscreen(active));
  }, []);

  const exitFullscreen = useCallback(() => {
    if (!getActiveFullscreenElement()) return;
    void toggleDocumentFullscreen().then((active) => setIsFullscreen(active));
  }, []);

  return {
    isFullscreen,
    toggleFullscreen,
    enterFullscreen,
    exitFullscreen,
  };
}
