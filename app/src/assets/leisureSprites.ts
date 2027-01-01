import leisureCasinoStationSrc from './leisure/leisure-casino-station.webp';
import casinoVipCrestSrc from './leisure/casino-vip-crest.webp';
import symbolVoidCrownSrc from './leisure/symbol-void-crown.webp';
import symbolSupernova7Src from './leisure/symbol-supernova-7.webp';
import symbolHyperionBarSrc from './leisure/symbol-hyperion-bar.webp';
import symbolAetherCrystalSrc from './leisure/symbol-aether-crystal.webp';
import symbolNebulaCherrySrc from './leisure/symbol-nebula-cherry.webp';
import symbolCreditChipSrc from './leisure/symbol-credit-chip.webp';
import type { CasinoSymbolId } from '../types/leisure';

export const LEISURE_CASINO_STATION_SPRITE_SRC: string = leisureCasinoStationSrc;
export const CASINO_VIP_CREST_SRC: string = casinoVipCrestSrc;

export const CASINO_SYMBOL_SPRITE_SRCS: Readonly<Record<CasinoSymbolId, string>> = {
  VOID_CROWN: symbolVoidCrownSrc,
  SUPERNOVA_7: symbolSupernova7Src,
  HYPERION_BAR: symbolHyperionBarSrc,
  AETHER_CRYSTAL: symbolAetherCrystalSrc,
  NEBULA_CHERRY: symbolNebulaCherrySrc,
  CREDIT_CHIP: symbolCreditChipSrc,
};

let cachedStationImage: HTMLImageElement | null = null;
let stationLoadStarted = false;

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

export function preloadLeisureCasinoAssets(): void {
  getLeisureCasinoStationSprite();
}
