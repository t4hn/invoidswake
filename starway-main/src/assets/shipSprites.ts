import aegisCartographerSrc from './aegis-cartographer.webp';
import atlasFreighterSrc from './atlas-freighter.webp';
import ceresProspectorSrc from './ceres-prospector.webp';
import courierFreighterSrc from './courier-freighter.webp';
import heavyCruiserSrc from './heavy-cruiser.webp';
import heliosSurveyorSrc from './helios-surveyor.webp';
import magpieSkiffSrc from './magpie-skiff.webp';
import meridianCorvetteSrc from './meridian-corvette.webp';
import shadeInterceptorSrc from './shade-interceptor.webp';
import solarisFrigateSrc from './solaris-frigate.webp';
import titanHaulerSrc from './titan-hauler.webp';
import vanguardDartSrc from './vanguard-dart.webp';
import vanguardEscortSrc from './vanguard-escort.webp';
import vestaMinerSrc from './vesta-miner.webp';
import viperInterceptorSrc from './viper-interceptor.webp';
import { ShipHullType, ShipLiveryId } from '../types/universe';
import {
  DEFAULT_SHIP_LIVERY_ID,
  getShipLiverySpec,
  ShipLiverySpec,
} from '../simulation/liveries';

export interface ProcessedShipSprite {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
  /** Cropped width / height ratio. */
  aspectRatio: number;
  /** Cropped height / width ratio for portrait-preserving drawHeight = drawWidth * heightToWidth. */
  heightToWidth: number;
  dataUrl: string;
}

export const SHIP_SPRITE_SOURCES: Readonly<Record<ShipHullType, string>> = {
  HELIOS_SURVEYOR: heliosSurveyorSrc,
  VANGUARD_DART: vanguardDartSrc,
  COURIER_FREIGHTER: courierFreighterSrc,
  VESTA_MINER: vestaMinerSrc,
  MAGPIE_SKIFF: magpieSkiffSrc,
  ATLAS_FREIGHTER: atlasFreighterSrc,
  CERES_PROSPECTOR: ceresProspectorSrc,
  MERIDIAN_CORVETTE: meridianCorvetteSrc,
  AEGIS_CARTOGRAPHER: aegisCartographerSrc,
  TITAN_HAULER: titanHaulerSrc,
  SOLARIS_FRIGATE: solarisFrigateSrc,
  VANGUARD_ESCORT: vanguardEscortSrc,
  VIPER_INTERCEPTOR: viperInterceptorSrc,
  SHADE_INTERCEPTOR: shadeInterceptorSrc,
  HEAVY_CRUISER: heavyCruiserSrc,
};

/**
 * Calibrated in-world wingspan (drawWidth before +PI/2 rotation) for each ship sprite
 * so each vessel's visual footprint matches its role and collision envelope.
 */
export const SHIP_SPRITE_DRAW_WIDTH: Readonly<Record<ShipHullType, number>> = {
  VANGUARD_DART: 37,
  HELIOS_SURVEYOR: 42,
  COURIER_FREIGHTER: 20,
  VESTA_MINER: 24,
  MAGPIE_SKIFF: 34,
  ATLAS_FREIGHTER: 42,
  CERES_PROSPECTOR: 43,
  MERIDIAN_CORVETTE: 38,
  AEGIS_CARTOGRAPHER: 56,
  TITAN_HAULER: 46,
  SOLARIS_FRIGATE: 45,
  VANGUARD_ESCORT: 44,
  VIPER_INTERCEPTOR: 44,
  SHADE_INTERCEPTOR: 44,
  HEAVY_CRUISER: 52,
};

const baseSpriteCache = new Map<ShipHullType, ProcessedShipSprite>();
const baseLoadPromises = new Map<
  ShipHullType,
  Promise<ProcessedShipSprite | null>
>();
const liverySpriteCache = new Map<string, ProcessedShipSprite>();

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [180, 200, 220];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [180, 200, 220];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Processes a top-down ship artwork (facing -Y on a pure black background) onto an offscreen canvas:
 * 1. Flood-fills ONLY contiguous exterior background pixels seeded from the 4 outer borders
 *    (using a 2px morphological barrier so thin dark hull seams never leak into interior armor,
 *    followed by tight rim expansion up to max(r, g, b) < 28).
 * 2. Applies a smooth 1-pixel anti-aliased alpha feather strictly along the outer silhouette boundary.
 * 3. Forces every interior hull pixel to strictly opaque alpha = 255 so dark armor plates and
 *    panel seams never let bright planets bleed through.
 * 4. Tightly crops around the hull with symmetric padding so rotation pivots around true center.
 */
function processShipSpriteImage(
  img: HTMLImageElement,
  fallbackSrc: string,
): ProcessedShipSprite | null {
  if (typeof document === 'undefined') return null;

  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (naturalW <= 0 || naturalH <= 0) return null;

  const maxDim = 768;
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

  // Separable radius-2 dilation of solid hull pixels (maxChannel >= 22) prevents BFS from leaking
  // through narrow 1-4px dark bevel seams into interior armor plates.
  const BARRIER_RADIUS = 2;
  const BARRIER_THRESHOLD = 22;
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

  const blocked = new Uint8Array(totalPixels);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (horizBlocked[row + x] === 1) {
        const y0 = Math.max(0, y - BARRIER_RADIUS);
        const y1 = Math.min(h - 1, y + BARRIER_RADIUS);
        for (let ny = y0; ny <= y1; ny++) {
          blocked[ny * w + x] = 1;
        }
      }
    }
  }

  // Border-seeded 4-connected exterior BFS flood-fill
  const bgMask = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x: number, y: number) => {
    const idx = y * w + x;
    if (bgMask[idx] === 1 || blocked[idx] === 1) return;
    bgMask[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < w; x++) {
    tryEnqueue(x, 0);
    tryEnqueue(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    tryEnqueue(0, y);
    tryEnqueue(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;

    if (x > 0) tryEnqueue(x - 1, y);
    if (x + 1 < w) tryEnqueue(x + 1, y);
    if (y > 0) tryEnqueue(x, y - 1);
    if (y + 1 < h) tryEnqueue(x, y + 1);
  }

  // Expand exterior background back across the 2px barrier rim strictly where max(r, g, b) < 28
  const EXTERIOR_MAX_THRESHOLD = 28;
  const expandScratch = new Uint8Array(totalPixels);
  for (let step = 0; step <= BARRIER_RADIUS; step++) {
    expandScratch.fill(0);
    let expandedAny = false;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        if (bgMask[idx] === 1 || maxChannel[idx] >= EXTERIOR_MAX_THRESHOLD) {
          continue;
        }
        const touchesBg =
          (x > 0 && bgMask[idx - 1] === 1) ||
          (x + 1 < w && bgMask[idx + 1] === 1) ||
          (y > 0 && bgMask[idx - w] === 1) ||
          (y + 1 < h && bgMask[idx + w] === 1);
        if (touchesBg) {
          expandScratch[idx] = 1;
          expandedAny = true;
        }
      }
    }
    if (!expandedAny) break;
    for (let i = 0; i < totalPixels; i++) {
      if (expandScratch[i] === 1) bgMask[i] = 1;
    }
  }

  // Set exterior background to alpha = 0, smooth 1px outer silhouette edge feathering,
  // and guarantee every interior pixel remains strictly opaque (alpha = 255)
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < h; y++) {
    const rowOffset = y * w;
    for (let x = 0; x < w; x++) {
      const idx = rowOffset + x;
      const o = idx * 4;
      if (bgMask[idx] === 1) {
        data[o + 3] = 0;
        continue;
      }

      const touchesBg =
        (x > 0 && bgMask[idx - 1] === 1) ||
        (x + 1 < w && bgMask[idx + 1] === 1) ||
        (y > 0 && bgMask[idx - w] === 1) ||
        (y + 1 < h && bgMask[idx + w] === 1);

      if (touchesBg) {
        const maxC = maxChannel[idx];
        const feathered = Math.round(((maxC - 10) / 22) * 255);
        data[o + 3] = Math.max(0, Math.min(255, feathered));
      } else {
        data[o + 3] = 255;
      }

      if (data[o + 3] > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  workCtx.putImageData(imageData, 0, 0);

  if (maxX <= minX || maxY <= minY) {
    minX = 0;
    minY = 0;
    maxX = w - 1;
    maxY = h - 1;
  }

  // Tightly crop hull with small symmetric padding for accurate geometric centering
  const pad = 4;
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(w - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(h - sy, maxY - minY + 1 + pad * 2);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = sw;
  outCanvas.height = sh;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return null;

  outCtx.drawImage(workCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

  let dataUrl = '';
  try {
    dataUrl = outCanvas.toDataURL('image/png');
  } catch {
    dataUrl = fallbackSrc;
  }

  return {
    canvas: outCanvas,
    width: sw,
    height: sh,
    naturalWidth: naturalW,
    naturalHeight: naturalH,
    aspectRatio: sw / sh,
    heightToWidth: sh / sw,
    dataUrl,
  };
}

/**
 * Generates a luminance-preserving livery-tinted copy of a processed ship sprite.
 * Neutral metallic armor plates adopt the livery hull coat while dark panel seams stay
 * sharp and saturated trim stripes/vents shift smoothly to the livery trim color.
 */
function buildLiveryVariant(
  base: ProcessedShipSprite,
  livery: ShipLiverySpec,
): ProcessedShipSprite {
  if (typeof document === 'undefined' || !livery.hullTint) {
    return base;
  }

  const w = base.width;
  const h = base.height;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) return base;

  outCtx.drawImage(base.canvas, 0, 0);
  const imageData = outCtx.getImageData(0, 0, w, h);
  const data = imageData.data;

  const [hr, hg, hb] = parseHexRgb(livery.hullTint);
  const hullStrength = Math.max(0, Math.min(0.85, livery.hullTintStrength ?? 0.38));
  const brightness = livery.hullBrightness ?? 1;
  const hasTrim = Boolean(livery.trimColor);
  const [tr, tg, tb] = hasTrim
    ? parseHexRgb(livery.trimColor!)
    : [hr, hg, hb];

  const trimMax = Math.max(1, tr, tg, tb);
  const trNorm = tr / trimMax;
  const tgNorm = tg / trimMax;
  const tbNorm = tb / trimMax;

  const hullMax = Math.max(1, hr, hg, hb);
  const hrNorm = hr / hullMax;
  const hgNorm = hg / hullMax;
  const hbNorm = hb / hullMax;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 0) continue;

    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

    if (sat >= 0.24 && hasTrim) {
      // Recolor painted stripes, vents, and class accents toward the livery trim
      const accentWeight = Math.min(1, (sat - 0.24) / 0.34);
      const targetScale = Math.min(255, Math.max(maxC, lum * 1.15));
      const nr = r + (trNorm * targetScale - r) * accentWeight * 0.86;
      const ng = g + (tgNorm * targetScale - g) * accentWeight * 0.86;
      const nb = b + (tbNorm * targetScale - b) * accentWeight * 0.86;
      data[i] = Math.max(0, Math.min(255, Math.round(nr)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(ng)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round(nb)));
    } else {
      // Metallic neutral armor: keep dark seams crisp, apply coat tint & brightness to mid/high armor
      const seamMask = Math.max(0, Math.min(1, (lum - 24) / 96));
      const specLift = Math.max(0, (lum - 185) / 70) * 0.45;
      const effectiveStrength = hullStrength * seamMask * (1 - specLift);
      const targetLum = Math.min(255, lum * brightness);

      const tintedR = targetLum * (0.28 + 0.72 * hrNorm);
      const tintedG = targetLum * (0.28 + 0.72 * hgNorm);
      const tintedB = targetLum * (0.28 + 0.72 * hbNorm);

      const baseR = r * brightness;
      const baseG = g * brightness;
      const baseB = b * brightness;

      data[i] = Math.max(
        0,
        Math.min(255, Math.round(baseR + (tintedR - baseR) * effectiveStrength)),
      );
      data[i + 1] = Math.max(
        0,
        Math.min(255, Math.round(baseG + (tintedG - baseG) * effectiveStrength)),
      );
      data[i + 2] = Math.max(
        0,
        Math.min(255, Math.round(baseB + (tintedB - baseB) * effectiveStrength)),
      );
    }
  }

  outCtx.putImageData(imageData, 0, 0);

  let dataUrl = base.dataUrl;
  try {
    dataUrl = outCanvas.toDataURL('image/png');
  } catch {
    dataUrl = base.dataUrl;
  }

  return {
    canvas: outCanvas,
    width: w,
    height: h,
    naturalWidth: base.naturalWidth,
    naturalHeight: base.naturalHeight,
    aspectRatio: base.aspectRatio,
    heightToWidth: base.heightToWidth,
    dataUrl,
  };
}

/**
 * Initiates asynchronous loading & alpha-processing of a ship hull sprite (cached singleton).
 */
export function preloadShipSprite(
  hullType: ShipHullType,
  liveryId: ShipLiveryId = DEFAULT_SHIP_LIVERY_ID,
): Promise<ProcessedShipSprite | null> {
  const existingBase = baseSpriteCache.get(hullType);
  if (existingBase) {
    return Promise.resolve(getShipSprite(hullType, liveryId));
  }

  let promise = baseLoadPromises.get(hullType);
  if (!promise) {
    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      return Promise.resolve(null);
    }
    const src = SHIP_SPRITE_SOURCES[hullType];
    promise = new Promise<ProcessedShipSprite | null>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        try {
          const processed = processShipSpriteImage(img, src);
          if (processed) {
            baseSpriteCache.set(hullType, processed);
          }
          resolve(processed);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
    baseLoadPromises.set(hullType, promise);
  }

  return promise.then((base) => {
    if (!base) return null;
    return getShipSprite(hullType, liveryId);
  });
}

/**
 * Synchronous accessor for real-time canvas rendering and UI previews.
 * Kicks off background loading on first access and returns null until processed.
 */
export function getShipSprite(
  hullType: ShipHullType,
  liveryId: ShipLiveryId = DEFAULT_SHIP_LIVERY_ID,
): ProcessedShipSprite | null {
  const base = baseSpriteCache.get(hullType);
  if (!base) {
    if (!baseLoadPromises.has(hullType)) {
      void preloadShipSprite(hullType, liveryId);
    }
    return null;
  }

  if (!liveryId || liveryId === DEFAULT_SHIP_LIVERY_ID) {
    return base;
  }

  const cacheKey = `${hullType}:${liveryId}`;
  const cachedVariant = liverySpriteCache.get(cacheKey);
  if (cachedVariant) return cachedVariant;

  const livery = getShipLiverySpec(liveryId);
  if (!livery.hullTint) return base;

  const variant = buildLiveryVariant(base, livery);
  liverySpriteCache.set(cacheKey, variant);
  return variant;
}

/**
 * Preloads all 5 ship sprites in the background so Shipyard previews and ship swaps are instant.
 */
export function preloadAllShipSprites(): void {
  const hulls: ShipHullType[] = [
    'HELIOS_SURVEYOR',
    'VANGUARD_DART',
    'COURIER_FREIGHTER',
    'VESTA_MINER',
    'MAGPIE_SKIFF',
    'ATLAS_FREIGHTER',
    'CERES_PROSPECTOR',
    'MERIDIAN_CORVETTE',
    'AEGIS_CARTOGRAPHER',
    'TITAN_HAULER',
    'SOLARIS_FRIGATE',
    'VANGUARD_ESCORT',
    'VIPER_INTERCEPTOR',
    'SHADE_INTERCEPTOR',
    'HEAVY_CRUISER',
  ];
  for (const hull of hulls) {
    void preloadShipSprite(hull);
  }
}
