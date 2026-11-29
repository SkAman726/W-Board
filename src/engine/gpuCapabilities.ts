export type RenderingMode = 'auto' | 'software-fallback';

export interface GpuCapabilities {
  hardwareAccelerated: boolean;
  webglSupported: boolean;
  offscreenCanvasSupported: boolean;
  windowsInkApiSupported: boolean;
  rendererName: string;
}

let cachedCaps: GpuCapabilities | null = null;

const SOFTWARE_RENDERER_RE = /swiftshader|llvmpipe|softpipe|microsoft basic render|warp|software/i;

export function detectGpuCapabilities(): GpuCapabilities {
  if (cachedCaps) return cachedCaps;

  const offscreenCanvasSupported = typeof OffscreenCanvas !== 'undefined';
  const windowsInkApiSupported =
    typeof navigator !== 'undefined' &&
    typeof (navigator as Navigator & { ink?: { requestPresenter?: unknown } }).ink?.requestPresenter ===
      'function';

  let webglSupported = false;
  let rendererName = 'Canvas 2D';
  let hardwareAccelerated = false;

  if (typeof document !== 'undefined') {
    try {
      const testCanvas = document.createElement('canvas');
      const gl =
        (testCanvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) as WebGL2RenderingContext | null) ||
        (testCanvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null);

      if (gl) {
        webglSupported = true;
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const rawRenderer = dbg
          ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
          : String(gl.getParameter(gl.RENDERER) || '');
        rendererName = rawRenderer || 'GPU Accelerated WebGL';
        hardwareAccelerated = !SOFTWARE_RENDERER_RE.test(rendererName);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch {
      webglSupported = false;
      hardwareAccelerated = false;
      rendererName = 'Software 2D Fallback';
    }
  }

  cachedCaps = {
    hardwareAccelerated,
    webglSupported,
    offscreenCanvasSupported,
    windowsInkApiSupported,
    rendererName,
  };
  return cachedCaps;
}

/**
 * Create a reusable offscreen 2D buffer using OffscreenCanvas when hardware acceleration
 * is active and supported, or fall back cleanly to an HTMLCanvasElement.
 */
export function createReusableBuffer(
  width: number,
  height: number,
  mode: RenderingMode
): {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
} {
  const caps = detectGpuCapabilities();
  const useOffscreen = mode === 'auto' && caps.offscreenCanvasSupported;

  if (useOffscreen) {
    try {
      const off = new OffscreenCanvas(Math.max(1, width), Math.max(1, height));
      const ctx = off.getContext('2d', { willReadFrequently: false });
      if (ctx) {
        return { canvas: off, ctx };
      }
    } catch {
      // Fallback below
    }
  }

  const el = document.createElement('canvas');
  el.width = Math.max(1, width);
  el.height = Math.max(1, height);
  const ctx = el.getContext('2d', {
    willReadFrequently: mode === 'software-fallback',
  })!;
  return { canvas: el, ctx };
}
