import leisureCasinoStationSrc from './leisure/leisure-casino-station.webp';
import casinoVipCrestSrc from './leisure/casino-vip-crest.webp';
import symbolVoidCrownSrc from './leisure/symbol-void-crown.webp';
import symbolSupernova7Src from './leisure/symbol-supernova-7.webp';
import symbolHyperionBarSrc from './leisure/symbol-hyperion-bar.webp';
import symbolAetherCrystalSrc from './leisure/symbol-aether-crystal.webp';
import symbolNebulaCherrySrc from './leisure/symbol-nebula-cherry.webp';
import symbolCreditChipSrc from './leisure/symbol-credit-chip.webp';
import voidRaceCrestSrc from './leisure/void-race-crest.webp';
import racerViperSrc from './leisure/racer-viper.webp';
import racerSolarisSrc from './leisure/racer-solaris.webp';
import racerSpectreSrc from './leisure/racer-spectre.webp';
import racerTitanSrc from './leisure/racer-titan.webp';
import type { CasinoSymbolId, VoidRacerHullId } from '../types/leisure';

export const LEISURE_CASINO_STATION_SPRITE_SRC: string = leisureCasinoStationSrc;
export const CASINO_VIP_CREST_SRC: string = casinoVipCrestSrc;
export const VOID_RACE_CREST_SRC: string = voidRaceCrestSrc;

export const CASINO_SYMBOL_SPRITE_SRCS: Readonly<Record<CasinoSymbolId, string>> = {
  VOID_CROWN: symbolVoidCrownSrc,
  SUPERNOVA_7: symbolSupernova7Src,
  HYPERION_BAR: symbolHyperionBarSrc,
  AETHER_CRYSTAL: symbolAetherCrystalSrc,
  NEBULA_CHERRY: symbolNebulaCherrySrc,
  CREDIT_CHIP: symbolCreditChipSrc,
};

export const VOID_RACER_SPRITE_SRCS: Readonly<Record<VoidRacerHullId, string>> = {
  VIPER: racerViperSrc,
  SOLARIS: racerSolarisSrc,
  SPECTRE: racerSpectreSrc,
  TITAN: racerTitanSrc,
};

let cachedStationImage: HTMLImageElement | null = null;
let stationLoadStarted = false;

const cachedRacerImages = new Map<VoidRacerHullId, HTMLImageElement>();
const racerLoadStarted = new Set<VoidRacerHullId>();

/**
 * Lazily loads and caches the top-down Galactic Casino orbital station sprite
 * (already exterior flood-fill alpha cleaned into transparent WebP).
 */
export function getLeisureCasinoStationSprite(): HTMLImageElement | null {
  if (
    cachedStationImage &&
    cachedStationImage.complete &&
    cachedStationImage.naturalWidth > 0
  ) {
    return cachedStationImage;
  }

  if (!stationLoadStarted && typeof Image !== 'undefined') {
    stationLoadStarted = true;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      cachedStationImage = img;
    };
    img.onerror = () => {
      stationLoadStarted = false;
    };
    img.src = LEISURE_CASINO_STATION_SPRITE_SRC;
    if (img.complete && img.naturalWidth > 0) {
      cachedStationImage = img;
      return img;
    }
  }
  return null;
}

/**
 * Lazily loads and caches one of the 4 top-down Void Race ship hull sprites
 * for high-FPS live orbital circuit canvas rendering.
 */
export function getVoidRacerSprite(
  hullId: VoidRacerHullId,
): HTMLImageElement | null {
  const existing = cachedRacerImages.get(hullId);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return existing;
  }

  if (!racerLoadStarted.has(hullId) && typeof Image !== 'undefined') {
    racerLoadStarted.add(hullId);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      cachedRacerImages.set(hullId, img);
    };
    img.onerror = () => {
      racerLoadStarted.delete(hullId);
    };
    img.src = VOID_RACER_SPRITE_SRCS[hullId];
    if (img.complete && img.naturalWidth > 0) {
      cachedRacerImages.set(hullId, img);
      return img;
    }
  }
  return null;
}

export function preloadVoidRacerSprites(): void {
  const hulls: VoidRacerHullId[] = ['VIPER', 'SOLARIS', 'SPECTRE', 'TITAN'];
  for (const h of hulls) {
    getVoidRacerSprite(h);
  }
}

export function preloadLeisureCasinoAssets(): void {
  getLeisureCasinoStationSprite();
  preloadVoidRacerSprites();
}
