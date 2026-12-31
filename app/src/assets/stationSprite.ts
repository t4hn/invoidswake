import homeStationSpriteSrc from './home-station-sprite.webp';
import stationTriWingBastionSrc from './station-tri-wing-bastion.webp';
import stationSolarSpireSrc from './station-solar-spire.webp';
import {
  DEFAULT_STATION_SKIN_ID,
  sanitizeStationSkinId,
  STATION_SKIN_CATALOG,
} from '../simulation/stationSkins';
import type { StationSkinId } from '../types/station';

export const STATION_SPRITE_SOURCES: Readonly<Record<StationSkinId, string>> = {
  ORBITAL_RING: homeStationSpriteSrc,
  TRI_WING_BASTION: stationTriWingBastionSrc,
  SOLAR_SPIRE: stationSolarSpireSrc,
};

const cachedImages = new Map<StationSkinId, HTMLImageElement>();
const loadStartedIds = new Set<StationSkinId>();

/**
 * Starts loading a top-down Station skin sprite (idempotent)
 * and returns the loaded HTMLImageElement once ready, or null while loading.
 */
export function getStationSprite(
  skinId: StationSkinId = DEFAULT_STATION_SKIN_ID,
): HTMLImageElement | null {
  const safeId = sanitizeStationSkinId(skinId);
  const existing = cachedImages.get(safeId);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return existing;
  }

  if (!loadStartedIds.has(safeId) && typeof Image !== 'undefined') {
    loadStartedIds.add(safeId);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      cachedImages.set(safeId, img);
    };
    img.onerror = () => {
      loadStartedIds.delete(safeId);
    };
    img.src = STATION_SPRITE_SOURCES[safeId];
    if (img.complete && img.naturalWidth > 0) {
      cachedImages.set(safeId, img);
      return img;
    }
  }
  return null;
}

/**
 * Backward-compatible helper returning the loaded sprite for the given station skin
 * (defaults to the standard Orbital Ring Citadel).
 */
export function getHomeStationSprite(
  skinId: StationSkinId = DEFAULT_STATION_SKIN_ID,
): HTMLImageElement | null {
  return getStationSprite(skinId);
}

export function preloadStationSprites(): void {
  for (const spec of STATION_SKIN_CATALOG) {
    getStationSprite(spec.id);
  }
}

export function preloadHomeStationSprite(): void {
  preloadStationSprites();
}
