/**
 * Shared WebGL helpers for software-renderer detection and fence-paced / FPS-capped loops.
 */

let cachedSoftwareGl: boolean | null = null;

export function detectSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === 'undefined') {
    cachedSoftwareGl = false;
    return false;
  }
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    const isSw = /swiftshader|llvmpipe|software|mesa offscreen|subzero/i.test(rendererStr);
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    cachedSoftwareGl = isSw;
    return isSw;
  } catch {
    cachedSoftwareGl = false;
    return false;
  }
}

/**
 * Schedules the next animation callback after the GPU actually finishes drawing
 * the previous frame, avoiding main-thread queue flooding on software WebGL,
 * and honoring optional FPS cap (30 / 60 / uncapped).
 */
export function createFramePacer(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null,
  isSoftwareGl: boolean,
  fpsCap: 30 | 60 | 0 = 0
): {
  scheduleNext: (fn: () => void) => void;
  setFpsCap: (cap: 30 | 60 | 0) => void;
  cancel: () => void;
} {
  let rafId = 0;
  let timerId = 0;
  let disposed = false;
  let cap = fpsCap;
  let lastRun = 0;

  const cancel = () => {
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (timerId) window.clearTimeout(timerId);
    rafId = 0;
    timerId = 0;
  };

  const setFpsCap = (nextCap: 30 | 60 | 0) => {
    cap = nextCap;
  };

  const scheduleNext = (fn: () => void) => {
    if (disposed) return;
    if (!isSoftwareGl) {
      if (cap > 0) {
        const minInterval = 1000 / cap;
        const loopCheck = () => {
          if (disposed) return;
          const now = performance.now();
          if (lastRun === 0 || now - lastRun >= minInterval - 1.5) {
            lastRun = now;
            fn();
          } else {
            rafId = requestAnimationFrame(loopCheck);
          }
        };
        rafId = requestAnimationFrame(loopCheck);
      } else {
        rafId = requestAnimationFrame(fn);
      }
      return;
    }
    // Software WebGL path: wait for fenceSync or 80ms cap, then run on next frame
    const isGl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    if (isGl2 && gl) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const started = performance.now();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync
          ? gl.clientWaitSync(sync, 0, 0)
          : gl.ALREADY_SIGNALED;
        if (
          status === gl.ALREADY_SIGNALED ||
          status === gl.CONDITION_SATISFIED ||
          performance.now() - started >= 220
        ) {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(() => {
            if (!disposed) rafId = requestAnimationFrame(fn);
          }, 16);
        } else {
          timerId = window.setTimeout(poll, 12);
        }
      };
      timerId = window.setTimeout(poll, 12);
    } else {
      timerId = window.setTimeout(() => {
        if (!disposed) rafId = requestAnimationFrame(fn);
      }, 32);
    }
  };

  return { scheduleNext, setFpsCap, cancel };
}
