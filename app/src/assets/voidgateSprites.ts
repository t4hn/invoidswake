import voidgateDormantSrc from './voidgates/voidgate-dormant.jpg';
import voidgateActiveSrc from './voidgates/voidgate-active.jpg';
import voidgateFallenSrc from './voidgates/voidgate-fallen.jpg';

export type VoidgateSpriteVariant = 'dormant' | 'active' | 'fallen';

const SPRITE_SRCS: Record<VoidgateSpriteVariant, string> = {
  dormant: voidgateDormantSrc,
  active: voidgateActiveSrc,
  fallen: voidgateFallenSrc,
};

/** Dark threshold for exterior border flood-fill transparency removal. */
export const VOIDGATE_BG_LUMA_THRESHOLD = 28;

const processedCache: Partial<Record<VoidgateSpriteVariant, HTMLCanvasElement>> =
  {};
const loadStarted: Partial<Record<VoidgateSpriteVariant, boolean>> = {};

/**
 * Applies an exterior-only border flood-fill (`max(r, g, b) < 28`) to remove
 * the pitch-black outer background of a square Voidgate `.jpg` while keeping
 * interior obsidian stonework, bronze chevrons, and glowing aperture 100% opaque,
 * plus a 1-pixel anti-aliased edge feather.
 */
export function processExteriorFloodFillAlpha(
  img: HTMLImageElement,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w <= 0 || h <= 0) return null;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const total = w * h;

  const isExterior = new Uint8Array(total);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isDarkBg = (pixelIdx: number): boolean => {
    const o = pixelIdx * 4;
    const maxC = Math.max(data[o], data[o + 1], data[o + 2]);
    return maxC < VOIDGATE_BG_LUMA_THRESHOLD;
  };

  const trySeed = (x: number, y: number) => {
    const idx = y * w + x;
    if (visited[idx]) return;
    visited[idx] = 1;
    if (isDarkBg(idx)) {
      isExterior[idx] = 1;
      queue[tail++] = idx;
    }
  };

  // Seed BFS strictly from the 4 outer image borders
  for (let x = 0; x < w; x++) {
    trySeed(x, 0);
    trySeed(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }

  // 4-connected exterior flood-fill
  while (head < tail) {
    const idx = queue[head++];
    data[idx * 4 + 3] = 0;

    const x = idx % w;
    const y = (idx - x) / w;

    if (x > 0) {
      const n = idx - 1;
      if (!visited[n]) {
        visited[n] = 1;
        if (isDarkBg(n)) {
          isExterior[n] = 1;
          queue[tail++] = n;
        }
      }
    }
    if (x + 1 < w) {
      const n = idx + 1;
      if (!visited[n]) {
        visited[n] = 1;
        if (isDarkBg(n)) {
          isExterior[n] = 1;
          queue[tail++] = n;
        }
      }
    }
    if (y > 0) {
      const n = idx - w;
      if (!visited[n]) {
        visited[n] = 1;
        if (isDarkBg(n)) {
          isExterior[n] = 1;
          queue[tail++] = n;
        }
      }
    }
    if (y + 1 < h) {
      const n = idx + w;
      if (!visited[n]) {
        visited[n] = 1;
        if (isDarkBg(n)) {
          isExterior[n] = 1;
          queue[tail++] = n;
        }
      }
    }
  }

  // 1-pixel anti-aliased edge feather on pixels directly adjacent to exterior transparency
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      if (isExterior[idx]) continue;

      const extNeighbors =
        isExterior[idx - 1] +
        isExterior[idx + 1] +
        isExterior[idx - w] +
        isExterior[idx + w];
      if (extNeighbors === 0) continue;

      const o = idx * 4;
      const maxC = Math.max(data[o], data[o + 1], data[o + 2]);
      const lumaFactor = Math.min(1, Math.max(0, (maxC - 22) / 54));
      const coverageFactor = extNeighbors >= 3 ? 0.42 : extNeighbors === 2 ? 0.65 : 0.82;
      const featheredAlpha = Math.round(
        255 * Math.min(1, Math.max(0.22, lumaFactor * 0.55 + coverageFactor * 0.45)),
      );
      data[o + 3] = featheredAlpha;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

/**
 * Starts loading and flood-fill alpha-processing a Voidgate sprite (idempotent).
 * Returns the processed offscreen canvas once ready, or null while decoding (allowing vector fallback).
 */
export function getVoidgateSprite(
  variant: VoidgateSpriteVariant,
): HTMLCanvasElement | null {
  const cached = processedCache[variant];
  if (cached) return cached;

  if (!loadStarted[variant] && typeof Image !== 'undefined') {
    loadStarted[variant] = true;
    const img = new Image();
    img.decoding = 'async';
    const finalize = () => {
      if (processedCache[variant]) return;
      const processed = processExteriorFloodFillAlpha(img);
      if (processed) {
        processedCache[variant] = processed;
      }
    };
    img.onload = finalize;
    img.onerror = () => {
      loadStarted[variant] = false;
    };
    img.src = SPRITE_SRCS[variant];
    if (img.complete && img.naturalWidth > 0) {
      finalize();
      return processedCache[variant] ?? null;
    }
  }
  return null;
}

export function preloadVoidgateSprites(): void {
  getVoidgateSprite('dormant');
  getVoidgateSprite('active');
  getVoidgateSprite('fallen');
}
