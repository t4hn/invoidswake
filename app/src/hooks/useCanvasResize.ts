import { MutableRefObject, RefObject, useEffect } from 'react';

export interface ViewportSize {
  width: number;
  height: number;
}

/**
 * Keeps a full-viewport HTMLCanvasElement synchronized with its container size
 * and crisp devicePixelRatio (clamped to 2.5×) via a RAF-coalesced ResizeObserver.
 */
export function useCanvasResize(
  containerRef: RefObject<HTMLDivElement | null>,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  viewportSizeRef: MutableRefObject<ViewportSize>,
): void {
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let rafId: number | null = null;

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const pixelW = Math.round(width * dpr);
      const pixelH = Math.round(height * dpr);

      viewportSizeRef.current = { width, height };
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    const scheduleSync = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncCanvasSize();
      });
    };

    syncCanvasSize();
    const observer = new ResizeObserver(scheduleSync);
    observer.observe(container);
    window.addEventListener('orientationchange', scheduleSync);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      observer.disconnect();
      window.removeEventListener('orientationchange', scheduleSync);
    };
  }, [containerRef, canvasRef, viewportSizeRef]);
}
