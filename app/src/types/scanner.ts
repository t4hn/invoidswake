import type { ResourceDeposit } from './inventory';

export type ScanTargetKind =
  | 'STAR'
  | 'PLANET'
  | 'MOON'
  | 'ASTEROID_BELT'
  | 'POI'
  | 'COMET'
  | 'PHENOMENON'
  | 'BIO'
  | 'VOIDGATE'
  | 'FALLEN_VOIDGATE';

export type LogbookCategory =
  | 'STARS_REMNANTS'
  | 'WORLDS_BELTS'
  | 'COSMIC_PHENOMENA'
  | 'SPACEBORNE_LIFE';

export type LogbookArchetypeId =
  | 'STAR_O'
  | 'STAR_B'
  | 'STAR_A'
  | 'STAR_F'
  | 'STAR_G'
  | 'STAR_K'
  | 'STAR_M'
  | 'STAR_WHITE_DWARF'
  | 'STAR_NEUTRON_STAR'
  | 'STAR_BLACK_HOLE'
  | 'PLANET_MAGMA_OCEAN'
  | 'PLANET_VOLCANIC'
  | 'PLANET_SCORCHED'
  | 'PLANET_ASH'
  | 'PLANET_SHATTERED'
  | 'PLANET_CARBON'
  | 'PLANET_TOXIC'
  | 'PLANET_ARID'
  | 'PLANET_ALKALI'
  | 'PLANET_SAVANNA'
  | 'PLANET_EYEBALL'
  | 'PLANET_TERRAN'
  | 'PLANET_ARCHIPELAGO'
  | 'PLANET_VERDANT'
  | 'PLANET_BOG'
  | 'PLANET_BIOLUMINESCENT'
  | 'PLANET_OCEANIC'
  | 'PLANET_TUNDRA'
  | 'PLANET_GLACIAL'
  | 'PLANET_HYDROCARBON'
  | 'PLANET_HOT_JUPITER'
  | 'PLANET_GAS_GIANT'
  | 'PLANET_STORM_GIANT'
  | 'PLANET_HAZE_GIANT'
  | 'PLANET_PALE_GIANT'
  | 'PLANET_ICE_GIANT'
  | 'PLANET_RINGED_DWARF'
  | 'PLANET_CRYSTALLINE'
  | 'PLANET_FROZEN'
  | 'BODY_MOON'
  | 'BODY_ASTEROID_BELT'
  | 'POI_ROGUE_PLANET'
  | 'POI_COMET_CLUSTER'
  | 'POI_DENSE_NEBULA_POCKET'
  | 'POI_ANCIENT_RUINS'
  | 'POI_SURVEY_PROBE'
  | 'POI_DERELICT_WRECK'
  | 'POI_SIGNAL_CACHE'
  | 'PHEN_SUPERNOVA_REMNANT'
  | 'PHEN_MAGNETAR'
  | 'PHEN_ION_STORM'
  | 'PHEN_PROTO_PLANETARY_DISK'
  | 'PHEN_ECCENTRIC_COMET'
  | 'BIO_VOID_LEVIATHAN'
  | 'BIO_CORONA_MANTA'
  | 'BIO_ASTEROID_SWARMER'
  | 'BIO_AETHER_JELLY'
  | 'BIO_GLACIAL_NAUTILUS'
  | 'BIO_PRISM_STRIDER'
  | 'BIO_SOLAR_DRIFTER'
  | 'BIO_VOID_MITE'
  | 'BIO_PLASMA_WASP'
  | 'BIO_RIFT_STALKER'
  | 'BIO_CRAG_LEECH'
  | 'BIO_SPORE_MEDUSA'
  | 'BIO_ABYSSAL_HYDRA'
  | 'BIO_SOLAR_BEHEMOTH'
  | 'RELIC_VOIDGATE'
  | 'RELIC_FALLEN_VOIDGATE';

export interface ProspectedSiteRecord {
  bodyId: string;
  bodyName: string;
  sectorKey: string;
  sectorName: string;
  gridX: number;
  gridY: number;
  deposits: ResourceDeposit[];
  scannedAt: number;
}

export interface LogbookEntry {
  archetypeId: LogbookArchetypeId;
  category: LogbookCategory;
  firstDiscoveredAt: number;
  firstSectorKey: string;
  firstSectorName: string;
  firstGridX: number;
  firstGridY: number;
  firstBodyName: string;
  scanCount: number;
  /** Prospected sites for locating rich deposits later (capped compactly). */
  prospectedSites: ProspectedSiteRecord[];
  /** Colour variant IDs discovered for SPACEBORNE_LIFE species. */
  discoveredVariants?: string[];
}

export interface ScannerPulseWave {
  id: number;
  originX: number;
  originY: number;
  radius: number;
  maxRadius: number;
  speed: number;
  age: number;
  duration: number;
  /** Target IDs already analyzed by this wave so each target triggers once as the ring crosses it. */
  analyzedTargetIds: string[];
}

export interface ScanHighlightBracket {
  id: string;
  targetId: string;
  targetKind: ScanTargetKind;
  label: string;
  subtitle: string;
  accentColor: string;
  /** Fallback world coordinates if body is static (e.g., belt point or POI). */
  fallbackX: number;
  fallbackY: number;
  fallbackRadius: number;
  age: number;
  duration: number;
  isNewArchetype: boolean;
  bioTemperament?: import('./ecology').BioTemperament;
  bioSizeClass?: import('./ecology').BioSizeClass;
  bioColorMorph?: string;
  bioVariantRarity?: import('./ecology').BioVariantRarity;
}

export interface ScanDiscoveryEvent {
  id: number;
  targetId: string;
  targetKind: ScanTargetKind;
  targetName: string;
  classification: string;
  summaryLine: string;
  isNewLogbookEntry: boolean;
  deposits: ResourceDeposit[];
  bioTemperament?: import('./ecology').BioTemperament;
  bioSizeClass?: import('./ecology').BioSizeClass;
  bioColorMorph?: string;
  bioVariantRarity?: import('./ecology').BioVariantRarity;
}

export interface ScannerRuntimeState {
  activePulses: ScannerPulseWave[];
  highlights: ScanHighlightBracket[];
  pulseCooldown: number;
  lastDiscoveryEvent: ScanDiscoveryEvent | null;
  pulseCounter: number;
}
