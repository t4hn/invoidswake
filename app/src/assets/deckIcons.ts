import bioTerrariumIconSrc from './deck-icons/bio-terrarium.webp';
import bridgeIconSrc from './deck-icons/bridge.webp';
import crewQuartersIconSrc from './deck-icons/crew-quarters.webp';
import defenceIconSrc from './deck-icons/defence.webp';
import hydroponicsIconSrc from './deck-icons/hydroponics.webp';
import observatoryIconSrc from './deck-icons/observatory.webp';
import powerCoreIconSrc from './deck-icons/power-core.webp';
import refineryIconSrc from './deck-icons/refinery.webp';
import repairUpgradeIconSrc from './deck-icons/repair-upgrade.webp';
import shipyardIconSrc from './deck-icons/shipyard.webp';
import storageIconSrc from './deck-icons/storage.webp';
import { StationDeckLevelId } from '../types/universe';

export const STATION_DECK_ICONS: Readonly<Record<StationDeckLevelId, string | null>> = {
  BRIDGE: bridgeIconSrc,
  SHIPYARD: shipyardIconSrc,
  REPAIR_UPGRADE: repairUpgradeIconSrc,
  REFINERY: refineryIconSrc,
  OBSERVATORY: observatoryIconSrc,
  HYDROPONICS: hydroponicsIconSrc,
  BIO_TERRARIUM: bioTerrariumIconSrc,
  POWER_CORE: powerCoreIconSrc,
  CREW_QUARTERS: crewQuartersIconSrc,
  DEFENCE: defenceIconSrc,
  STORAGE: storageIconSrc,
  TREASURY: null,
};
