import bioTerrariumDeckSrc from './station/terrarium-lv2.webp';
import bridgeDeckSrc from './decks/bridge.webp';
import crewQuartersDeckSrc from './decks/crew-quarters.webp';
import defenceDeckSrc from './decks/defence.webp';
import hydroponicsDeckSrc from './decks/hydroponics.webp';
import observatoryDeckSrc from './decks/observatory.webp';
import powerCoreDeckSrc from './decks/power-core.webp';
import refineryDeckSrc from './decks/refinery.webp';
import repairUpgradeDeckSrc from './decks/repair-upgrade.webp';
import shipyardDeckSrc from './decks/shipyard.webp';
import storageDeckSrc from './decks/storage.webp';
import { StationDeckLevelId } from '../types/universe';

/**
 * Side-view "Tiny Tower"-style architectural cross-section backdrops for station decks.
 * Decks with `null` render a matching bespoke architectural cutaway SVG in DeckVisualBackdrop.
 */
export const DECK_BACKDROP_IMAGES: Readonly<
  Record<StationDeckLevelId, string | null>
> = {
  BRIDGE: bridgeDeckSrc,
  STORAGE: storageDeckSrc,
  REPAIR_UPGRADE: repairUpgradeDeckSrc,
  REFINERY: refineryDeckSrc,
  SHIPYARD: shipyardDeckSrc,
  OBSERVATORY: observatoryDeckSrc,
  HYDROPONICS: hydroponicsDeckSrc,
  BIO_TERRARIUM: bioTerrariumDeckSrc,
  POWER_CORE: powerCoreDeckSrc,
  CREW_QUARTERS: crewQuartersDeckSrc,
  DEFENCE: defenceDeckSrc,
  TREASURY: null,
};
