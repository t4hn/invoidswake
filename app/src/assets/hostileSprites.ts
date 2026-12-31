import ancientDefenceDroneASrc from './hostiles/ancient-defence-drone-a.webp';
import ancientDefenceDroneBSrc from './hostiles/ancient-defence-drone-b.webp';
import cragLeechSrc from './hostiles/crag-leech.webp';
import raiderCorvetteSrc from './hostiles/raider-corvette.webp';
import raiderScoutSrc from './hostiles/raider-scout.webp';
import riftStalkerSrc from './hostiles/rift-stalker.webp';
import sentinelDroneSrc from './hostiles/sentinel-drone.webp';
import sporeMedusaSrc from './hostiles/spore-medusa.webp';
import type { HostileArchetypeId } from '../types/universe';

export interface ProcessedHostileSprite {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  heightToWidth: number;
  variantIndex: number;
}

export const HOSTILE_SPRITE_SOURCES: Readonly<
  Partial<Record<HostileArchetypeId, string>>
> = {
  SENTINEL_DRONE: sentinelDroneSrc,
  ANCIENT_DEFENCE_DRONE: ancientDefenceDroneASrc,
  RAIDER_SCOUT: raiderScoutSrc,
  RAIDER_CORVETTE: raiderCorvetteSrc,
  RIFT_STALKER: riftStalkerSrc,
  CRAG_LEECH: cragLeechSrc,
  SPORE_MEDUSA: sporeMedusaSrc,
};

/** Optional cosmetic sprite variants (purely visual, deterministically selected per instance). */
export const HOSTILE_SPRITE_VARIANTS: Readonly<
  Partial<Record<HostileArchetypeId, readonly string[]>>
> = {
  ANCIENT_DEFENCE_DRONE: [ancientDefenceDroneASrc, ancientDefenceDroneBSrc],
};

const spriteCache = new Map<string, ProcessedHostileSprite>();
const loadPromises = new Map<string, Promise<ProcessedHostileSprite | null>>();

export function getHostileSpriteVariantIndex(
  archetypeId: HostileArchetypeId,
  variantKey?: string,
): number {
  const variants = HOSTILE_SPRITE_VARIANTS[archetypeId];
  if (!variants || variants.length <= 1 || !variantKey) return 0;
  let sum = 0;
  for (let i = 0; i < variantKey.length; i++) {
    sum += variantKey.charCodeAt(i);
  }
  return Math.abs(sum) % variants.length;
}

function getHostileSpriteSource(
  archetypeId: HostileArchetypeId,
  variantIndex: number,
): string | null {
  const variants = HOSTILE_SPRITE_VARIANTS[archetypeId];
  if (variants && variants.length > 0) {
    return variants[Math.abs(variantIndex) % variants.length] ?? null;
  }
  return HOSTILE_SPRITE_SOURCES[archetypeId] ?? null;
}

/**
 * Flood-fills exterior pure-black background pixels from the outer edges,
 * preserves opaque interior dark hull plating, feathers outer silhouette 1px,
 * and crops symmetrically around the hull center.
 */
function processHostileImage(
  img: HTMLImageElement,
  variantIndex: number,
): ProcessedHostileSprite | null {
  if (typeof document === 'undefined') return null;
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (naturalW <= 0 || naturalH <= 0) return null;

  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
  const w = Math.max(1, Math.round(naturalW * scale));
  const h = Math.max(1, Math.round(naturalH * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const total = w * h;

  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isBg = (idx: number): boolean => {
    const o = idx * 4;
    const maxC = Math.max(data[o], data[o + 1], data[o + 2]);
    return maxC < 24;
  };

  const enqueue = (idx: number) => {
    if (bgMask[idx] === 0 && isBg(idx)) {
      bgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    enqueue(x);
    enqueue((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    enqueue(y * w);
    enqueue(y * w + (w - 1));
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) enqueue(idx - 1);
    if (x < w - 1) enqueue(idx + 1);
    if (y > 0) enqueue(idx - w);
    if (y < h - 1) enqueue(idx + w);
  }

  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const o = idx * 4;
      if (bgMask[idx] === 1) {
        data[o + 3] = 0;
      } else {
        // Check if adjacent to background for subtle 1px anti-aliasing
        const adjBg =
          (x > 0 && bgMask[idx - 1] === 1) ||
          (x < w - 1 && bgMask[idx + 1] === 1) ||
          (y > 0 && bgMask[idx - w] === 1) ||
          (y < h - 1 && bgMask[idx + w] === 1);
        if (adjBg) {
          const maxC = Math.max(data[o], data[o + 1], data[o + 2]);
          data[o + 3] = Math.min(255, Math.max(60, Math.round((maxC / 40) * 255)));
        } else {
          data[o + 3] = 255;
        }
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);

  if (maxX <= minX || maxY <= minY) {
    return {
      canvas: work,
      width: w,
      height: h,
      heightToWidth: h / w,
      variantIndex,
    };
  }

  const pad = 4;
  const cx = Math.max(0, minX - pad);
  const cy = Math.max(0, minY - pad);
  const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2);
  const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2);

  const cropped = document.createElement('canvas');
  cropped.width = cw;
  cropped.height = ch;
  const cCtx = cropped.getContext('2d');
  if (!cCtx) return null;
  cCtx.drawImage(work, cx, cy, cw, ch, 0, 0, cw, ch);

  return {
    canvas: cropped,
    width: cw,
    height: ch,
    heightToWidth: ch / Math.max(1, cw),
    variantIndex,
  };
}

export function preloadHostileSprite(
  archetypeId: HostileArchetypeId,
  variantIndex: number = 0,
): Promise<ProcessedHostileSprite | null> {
  const cacheKey = `${archetypeId}:${variantIndex}`;
  const cached = spriteCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  let promise = loadPromises.get(cacheKey);
  if (!promise) {
    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      return Promise.resolve(null);
    }
    const src = getHostileSpriteSource(archetypeId, variantIndex);
    if (!src) {
      return Promise.resolve(null);
    }
    promise = new Promise<ProcessedHostileSprite | null>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        try {
          const processed = processHostileImage(img, variantIndex);
          if (processed) spriteCache.set(cacheKey, processed);
          resolve(processed);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
    loadPromises.set(cacheKey, promise);
  }
  return promise;
}

export function getHostileSprite(
  archetypeId: HostileArchetypeId,
  variantKey?: string,
): ProcessedHostileSprite | null {
  const variantIndex = getHostileSpriteVariantIndex(archetypeId, variantKey);
  const cacheKey = `${archetypeId}:${variantIndex}`;
  const cached = spriteCache.get(cacheKey);
  if (cached) return cached;
  if (!loadPromises.has(cacheKey)) {
    void preloadHostileSprite(archetypeId, variantIndex);
  }
  return null;
}
