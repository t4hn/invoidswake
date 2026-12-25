import cometGlacialSrc from './comets/comet-glacial.webp';
import cometPorousSrc from './comets/comet-porous.webp';
import cometShardSrc from './comets/comet-shard.webp';

export interface ProcessedCometSprite {
  canvas: HTMLCanvasElement;
  /** Compact 64px pre-scaled canvas for distant / mid-depth swarm members. */
  miniCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  /** Cropped width / height ratio. */
  aspectRatio: number;
  /** Cropped height / width ratio. */
  heightToWidth: number;
}

/**
 * Top-down Nano Banana comet nucleus sprite sources (isolated on pure #000000 backgrounds).
 * Variants cover glacial fractured cores, elongated crystalline shards, and bilobed porous nuclei.
 */
export const COMET_SPRITE_SOURCES: readonly string[] = [
  cometGlacialSrc,
  cometShardSrc,
  cometPorousSrc,
];

const spriteCache = new Map<number, ProcessedCometSprite>();
const loadPromises = new Map<number, Promise<ProcessedCometSprite | null>>();

function createMiniCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const miniSize = 64;
  const aspect = source.width / Math.max(1, source.height);
  const mw = aspect >= 1 ? miniSize : Math.max(1, Math.round(miniSize * aspect));
  const mh = aspect >= 1 ? Math.max(1, Math.round(miniSize / aspect)) : miniSize;

  const canvas = document.createElement('canvas');
  canvas.width = mw;
  canvas.height = mh;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, mw, mh);
  }
  return canvas;
}

/**
 * Processes a top-down comet nucleus artwork (isolated on pure #000000 black) onto an offscreen canvas:
 * 1. Flood-fills ONLY contiguous exterior background pixels seeded from the 4 outer borders
 *    (using a 2px morphological barrier so dark impact pits never leak into the interior).
 * 2. Applies a smooth 1-pixel anti-aliased alpha feather along the outer icy silhouette.
 * 3. Keeps interior pixels strictly opaque so dark rock shadows stay solid against starfields.
 * 4. Tightly crops with symmetric padding so rotation pivots around the nucleus center.
 */
function processCometSpriteImage(
  img: HTMLImageElement,
): ProcessedCometSprite | null {
  if (typeof document === 'undefined') return null;

  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (naturalW <= 0 || naturalH <= 0) return null;

  const maxDim = 384;
  const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
  const w = Math.max(1, Math.round(naturalW * scale));
  const h = Math.max(1, Math.round(naturalH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!workCtx) return null;

  workCtx.drawImage(img, 0, 0, w, h);
  const imageData = workCtx.getImageData(0, 0, w, h);
  const data = imageData.data;

  const totalPixels = w * h;
  const maxChannel = new Uint8Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    const o = i * 4;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    maxChannel[i] = r > g ? (r > b ? r : b) : g > b ? g : b;
  }

  const BARRIER_RADIUS = 2;
  const BARRIER_THRESHOLD = 20;
  const horizBlocked = new Uint8Array(totalPixels);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (maxChannel[row + x] >= BARRIER_THRESHOLD) {
        const x0 = Math.max(0, x - BARRIER_RADIUS);
        const x1 = Math.min(w - 1, x + BARRIER_RADIUS);
        for (let nx = x0; nx <= x1; nx++) {
          horizBlocked[row + nx] = 1;
        }
      }
    }
  }

  const barrier = new Uint8Array(totalPixels);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - BARRIER_RADIUS);
    const y1 = Math.min(h - 1, y + BARRIER_RADIUS);
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (horizBlocked[row + x]) {
        for (let ny = y0; ny <= y1; ny++) {
          barrier[ny * w + x] = 1;
        }
      }
    }
  }

  const isExteriorBg = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const trySeed = (idx: number) => {
    if (!isExteriorBg[idx] && !barrier[idx]) {
      isExteriorBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    trySeed(x);
    trySeed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    trySeed(y * w);
    trySeed(y * w + (w - 1));
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;

    if (x > 0) trySeed(idx - 1);
    if (x < w - 1) trySeed(idx + 1);
    if (y > 0) trySeed(idx - w);
    if (y < h - 1) trySeed(idx + w);
  }

  const RIM_THRESHOLD = 28;
  for (let pass = 0; pass < BARRIER_RADIUS + 1; pass++) {
    const toMark: number[] = [];
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        if (isExteriorBg[idx] || maxChannel[idx] >= RIM_THRESHOLD) continue;
        if (
          (x > 0 && isExteriorBg[idx - 1]) ||
          (x < w - 1 && isExteriorBg[idx + 1]) ||
          (y > 0 && isExteriorBg[idx - w]) ||
          (y < h - 1 && isExteriorBg[idx + w])
        ) {
          toMark.push(idx);
        }
      }
    }
    if (toMark.length === 0) break;
    for (let i = 0; i < toMark.length; i++) {
      isExteriorBg[toMark[i]] = 1;
    }
  }

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      const o = idx * 4;
      if (isExteriorBg[idx]) {
        data[o + 3] = 0;
        continue;
      }

      const touchesBg =
        (x > 0 && isExteriorBg[idx - 1]) ||
        (x < w - 1 && isExteriorBg[idx + 1]) ||
        (y > 0 && isExteriorBg[idx - w]) ||
        (y < h - 1 && isExteriorBg[idx + w]);

      if (touchesBg) {
        const v = maxChannel[idx];
        const edgeAlpha =
          v <= 24 ? 0 : v >= 58 ? 255 : Math.round(((v - 24) / 34) * 255);
        data[o + 3] = edgeAlpha;
        if (edgeAlpha > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      } else {
        data[o + 3] = 255;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;

  workCtx.putImageData(imageData, 0, 0);

  const pad = 4;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);

  const cropped = document.createElement('canvas');
  cropped.width = cropW;
  cropped.height = cropH;
  const cropCtx = cropped.getContext('2d');
  if (!cropCtx) return null;
  cropCtx.drawImage(workCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

  return {
    canvas: cropped,
    miniCanvas: createMiniCanvas(cropped),
    width: cropW,
    height: cropH,
    aspectRatio: cropW / Math.max(1, cropH),
    heightToWidth: cropH / Math.max(1, cropW),
  };
}

export function preloadCometSprite(
  variantIndex: number,
): Promise<ProcessedCometSprite | null> {
  const count = COMET_SPRITE_SOURCES.length;
  if (count === 0) return Promise.resolve(null);
  const idx = ((variantIndex % count) + count) % count;

  const cached = spriteCache.get(idx);
  if (cached) return Promise.resolve(cached);

  let promise = loadPromises.get(idx);
  if (!promise) {
    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      return Promise.resolve(null);
    }
    const src = COMET_SPRITE_SOURCES[idx];
    promise = new Promise<ProcessedCometSprite | null>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        try {
          const processed = processCometSpriteImage(img);
          if (processed) {
            spriteCache.set(idx, processed);
          }
          resolve(processed);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
    loadPromises.set(idx, promise);
  }

  return promise;
}

/**
 * Synchronous accessor for real-time canvas rendering of comet nuclei.
 * Triggers lazy background loading on first access and returns null until ready.
 */
export function getCometSprite(variantSeed: number): ProcessedCometSprite | null {
  const count = COMET_SPRITE_SOURCES.length;
  if (count === 0) return null;
  const idx = ((Math.abs(Math.floor(variantSeed)) % count) + count) % count;

  const cached = spriteCache.get(idx);
  if (!cached) {
    if (!loadPromises.has(idx)) {
      void preloadCometSprite(idx);
    }
    return null;
  }
  return cached;
}

export function preloadAllCometSprites(): void {
  for (let i = 0; i < COMET_SPRITE_SOURCES.length; i++) {
    void preloadCometSprite(i);
  }
}
