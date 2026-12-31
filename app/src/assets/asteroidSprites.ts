import asteroidBasaltSrc from './asteroids/asteroid-basalt.webp';
import asteroidCarbonSrc from './asteroids/asteroid-carbon.webp';
import asteroidChondriteSrc from './asteroids/asteroid-chondrite.webp';
import asteroidIcySrc from './asteroids/asteroid-icy.webp';
import asteroidIronSrc from './asteroids/asteroid-iron.webp';
import asteroidSilicateSrc from './asteroids/asteroid-silicate.webp';

export interface ProcessedAsteroidSprite {
  canvas: HTMLCanvasElement;
  pebbleCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  /** Cropped width / height ratio. */
  aspectRatio: number;
  /** Cropped height / width ratio. */
  heightToWidth: number;
}

/**
 * Top-down asteroid sprite sources (isolated on pure #000000 backgrounds).
 * Adding more WebP variants to this list automatically expands visual variety
 * across all procedurally generated asteroid belts.
 */
export const ASTEROID_SPRITE_SOURCES: readonly string[] = [
  asteroidSilicateSrc,
  asteroidBasaltSrc,
  asteroidIronSrc,
  asteroidCarbonSrc,
  asteroidChondriteSrc,
  asteroidIcySrc,
];

const MAX_TINT_CACHE_ENTRIES = 64;

const baseSpriteCache = new Map<number, ProcessedAsteroidSprite>();
const baseLoadPromises = new Map<
  number,
  Promise<ProcessedAsteroidSprite | null>
>();
const tintedSpriteCache = new Map<string, ProcessedAsteroidSprite>();

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [148, 163, 184];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [148, 163, 184];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function createPebbleCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const pebbleSize = 48;
  const aspect = source.width / Math.max(1, source.height);
  const pw = aspect >= 1 ? pebbleSize : Math.max(1, Math.round(pebbleSize * aspect));
  const ph = aspect >= 1 ? Math.max(1, Math.round(pebbleSize / aspect)) : pebbleSize;

  const canvas = document.createElement('canvas');
  canvas.width = pw;
  canvas.height = ph;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, pw, ph);
  }
  return canvas;
}

/**
 * Processes a top-down asteroid artwork (isolated on pure #000000 black) onto an offscreen canvas:
 * 1. Flood-fills ONLY contiguous exterior background pixels seeded from the 4 outer borders
 *    (using a 2px morphological barrier so dark rock crevices never leak into the interior).
 * 2. Applies a smooth 1-pixel anti-aliased alpha feather along the outer rock silhouette.
 * 3. Forces all interior pixels to strictly opaque alpha = 255 so dark craters never bleed through.
 * 4. Tightly crops with symmetric padding so rotation pivots around the rock's center.
 */
function processAsteroidSpriteImage(
  img: HTMLImageElement,
): ProcessedAsteroidSprite | null {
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

  // Radius-2 dilation barrier prevents BFS from leaking into dark interior rock crevices.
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

  // Tight rim expansion removes the dark anti-aliased halo outside the rock perimeter.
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
    pebbleCanvas: createPebbleCanvas(cropped),
    width: cropW,
    height: cropH,
    aspectRatio: cropW / Math.max(1, cropH),
    heightToWidth: cropH / Math.max(1, cropW),
  };
}

function buildTintedVariant(
  base: ProcessedAsteroidSprite,
  tintHex: string,
  depleted: boolean,
): ProcessedAsteroidSprite {
  const w = base.width;
  const h = base.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return base;

  ctx.drawImage(base.canvas, 0, 0);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const [tr, tg, tb] = parseHexRgb(tintHex);
  const tintMix = depleted ? 0.14 : 0.28;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 0) continue;

    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

    if (depleted) {
      // Scorched, desaturated charcoal-slate rock for depleted mineral asteroids
      const darkLum = lum * 0.54;
      const nr = darkLum * 148 + (tr * darkLum - darkLum * 148) * tintMix;
      const ng = darkLum * 163 + (tg * darkLum - darkLum * 163) * tintMix;
      const nb = darkLum * 184 + (tb * darkLum - darkLum * 184) * tintMix;
      data[i] = Math.min(255, Math.max(0, Math.round(nr)));
      data[i + 1] = Math.min(255, Math.max(0, Math.round(ng)));
      data[i + 2] = Math.min(255, Math.max(0, Math.round(nb)));
    } else {
      // Preserve painted crater contrast while shifting hue gently toward belt palette
      const targetR = Math.min(255, lum * tr * 1.32);
      const targetG = Math.min(255, lum * tg * 1.32);
      const targetB = Math.min(255, lum * tb * 1.32);
      data[i] = Math.min(255, Math.max(0, Math.round(r * (1 - tintMix) + targetR * tintMix)));
      data[i + 1] = Math.min(255, Math.max(0, Math.round(g * (1 - tintMix) + targetG * tintMix)));
      data[i + 2] = Math.min(255, Math.max(0, Math.round(b * (1 - tintMix) + targetB * tintMix)));
    }
  }

  ctx.putImageData(imgData, 0, 0);

  return {
    canvas,
    pebbleCanvas: createPebbleCanvas(canvas),
    width: w,
    height: h,
    aspectRatio: base.aspectRatio,
    heightToWidth: base.heightToWidth,
  };
}

export function preloadAsteroidSprite(
  variantIndex: number,
): Promise<ProcessedAsteroidSprite | null> {
  const count = ASTEROID_SPRITE_SOURCES.length;
  if (count === 0) return Promise.resolve(null);
  const idx = ((variantIndex % count) + count) % count;

  const cached = baseSpriteCache.get(idx);
  if (cached) return Promise.resolve(cached);

  let promise = baseLoadPromises.get(idx);
  if (!promise) {
    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      return Promise.resolve(null);
    }
    const src = ASTEROID_SPRITE_SOURCES[idx];
    promise = new Promise<ProcessedAsteroidSprite | null>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        try {
          const processed = processAsteroidSpriteImage(img);
          if (processed) {
            baseSpriteCache.set(idx, processed);
          }
          resolve(processed);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
    baseLoadPromises.set(idx, promise);
  }

  return promise;
}

/**
 * Synchronous accessor for real-time canvas rendering of asteroids and belt rubble.
 * Triggers lazy background loading on first access and returns null until ready.
 */
export function getAsteroidSprite(
  variantSeed: number,
  tintHex?: string,
  depleted = false,
): ProcessedAsteroidSprite | null {
  const count = ASTEROID_SPRITE_SOURCES.length;
  if (count === 0) return null;
  const idx = ((Math.abs(variantSeed) % count) + count) % count;

  const base = baseSpriteCache.get(idx);
  if (!base) {
    if (!baseLoadPromises.has(idx)) {
      void preloadAsteroidSprite(idx);
    }
    return null;
  }

  if (!tintHex && !depleted) {
    return base;
  }

  const normalizedTint = (tintHex ?? '#94A3B8').toUpperCase();
  const cacheKey = `${idx}:${normalizedTint}:${depleted ? 'D' : 'A'}`;
  const existing = tintedSpriteCache.get(cacheKey);
  if (existing) return existing;

  if (tintedSpriteCache.size >= MAX_TINT_CACHE_ENTRIES) {
    const oldestKey = tintedSpriteCache.keys().next().value;
    if (oldestKey !== undefined) {
      tintedSpriteCache.delete(oldestKey);
    }
  }

  const variant = buildTintedVariant(base, normalizedTint, depleted);
  tintedSpriteCache.set(cacheKey, variant);
  return variant;
}

export function preloadAllAsteroidSprites(): void {
  for (let i = 0; i < ASTEROID_SPRITE_SOURCES.length; i++) {
    void preloadAsteroidSprite(i);
  }
}
