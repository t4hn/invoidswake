export type DiscoveryState = 'UNEXPLORED' | 'SCANNED' | 'VISITED';

export type SystemArchetype =
  | 'FRONTIER_STANDARD'
  | 'BELT_CLUSTER'
  | 'SHIP_GRAVEYARD'
  | 'FORGE_SYSTEM'
  | 'BIO_SANCTUARY'
  | 'RELIC_ANOMALY';

export type GalacticRegionKind =
  | 'STAR_CLUSTER'
  | 'GALACTIC_ARM'
  | 'GALACTIC_VOID';

export type SystemMetadataTag =
  | 'STAR_CLUSTER'
  | 'GALACTIC_VOID'
  | 'NEBULA_CLOUD'
  | 'MINERAL_BELT'
  | 'EXOTIC_REMNANT'
  | 'ROGUE_BODY'
  | 'HIGH_LUMINOSITY'
  | 'BINARY_DYNAMICS';

export type SectorKind =
  | 'SINGLE_STAR'
  | 'BINARY_STAR'
  | 'TRINARY_STAR'
  | 'EXOTIC_SYSTEM'
  | 'DEEP_SPACE';

export type SpectralClass = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M';

export type StellarObjectKind =
  | 'MAIN_SEQUENCE'
  | 'WHITE_DWARF'
  | 'NEUTRON_STAR'
  | 'BLACK_HOLE';

export type SingularityClass = 'STELLAR' | 'MASSIVE' | 'SUPERMASSIVE';

export type PlanetCategory =
  | 'MAGMA_OCEAN'
  | 'VOLCANIC'
  | 'SCORCHED'
  | 'ASH'
  | 'SHATTERED'
  | 'CARBON'
  | 'TOXIC'
  | 'ARID'
  | 'ALKALI'
  | 'SAVANNA'
  | 'EYEBALL'
  | 'TERRAN'
  | 'ARCHIPELAGO'
  | 'VERDANT'
  | 'BOG'
  | 'BIOLUMINESCENT'
  | 'OCEANIC'
  | 'TUNDRA'
  | 'GLACIAL'
  | 'HYDROCARBON'
  | 'HOT_JUPITER'
  | 'GAS_GIANT'
  | 'STORM_GIANT'
  | 'HAZE_GIANT'
  | 'PALE_GIANT'
  | 'ICE_GIANT'
  | 'RINGED_DWARF'
  | 'CRYSTALLINE'
  | 'FROZEN';

export type MoonCategory =
  | 'REGOLITH'
  | 'ICY'
  | 'SULFUR'
  | 'HAZY'
  | 'CAPTURED_ASTEROID';

export type RoguePlanetCategory =
  | 'FROZEN_ORPHAN'
  | 'GEOTHERMAL_ROGUE'
  | 'ROGUE_GIANT'
  | 'RINGED_ROGUE'
  | 'CARBON_ROGUE'
  | 'ABYSSAL_ROGUE'
  | 'CORE_REMNANT'
  | 'CRYSTALLINE_ROGUE';

export type DeepSpacePoiKind =
  | 'ROGUE_PLANET'
  | 'COMET_CLUSTER'
  | 'DENSE_NEBULA_POCKET'
  | 'ANCIENT_RUINS'
  | 'SURVEY_PROBE'
  | 'DERELICT_WRECK'
  | 'SIGNAL_CACHE';

export type SalvagePoiKind =
  | 'SURVEY_PROBE'
  | 'DERELICT_WRECK'
  | 'SIGNAL_CACHE';

export type SalvageHazardKind =
  | 'INTACT'
  | 'UNSTABLE_CORE'
  | 'ARMED_SCUTTLE';

export type SalvagePoiResolution = 'LOOTED' | 'DETONATED';

export type WaypointTargetKind =
  | 'STAR'
  | 'PLANET'
  | 'MOON'
  | 'POI'
  | 'COMET'
  | 'PHENOMENON'
  | 'OUTPOST'
  | 'VOIDGATE'
  | 'FALLEN_VOIDGATE';

export type HexDirection = 'N' | 'NE' | 'SE' | 'S' | 'SW' | 'NW';

export type BioSpeciesKind =
  | 'VOID_LEVIATHAN'
  | 'CORONA_MANTA'
  | 'ASTEROID_SWARMER'
  | 'AETHER_JELLY'
  | 'GLACIAL_NAUTILUS'
  | 'PRISM_STRIDER'
  | 'SOLAR_DRIFTER';

export type CosmicPhenomenonKind =
  | 'SUPERNOVA_REMNANT'
  | 'MAGNETAR'
  | 'ION_STORM'
  | 'PROTO_PLANETARY_DISK';

export type JoystickSide = 'right' | 'left';

export interface RadarSettings {
  enabled: boolean;
  showBioSignatures: boolean;
  showPhenomena: boolean;
  showOutpostAndWaypoints: boolean;
}

export type UiThemeId =
  | 'void_cobalt'
  | 'obsidian_emerald'
  | 'graphite_amber'
  | 'abyssal_crimson'
  | 'astral_violet';

export type StationDeckLevelId =
  | 'BRIDGE'
  | 'SHIPYARD'
  | 'REPAIR_UPGRADE'
  | 'REFINERY'
  | 'OBSERVATORY'
  | 'HYDROPONICS'
  | 'BIO_TERRARIUM'
  | 'POWER_CORE'
  | 'CREW_QUARTERS'
  | 'DEFENCE'
  | 'STORAGE'
  | 'TREASURY';

export interface SavedOptions {
  joystickSide: JoystickSide;
  radar: RadarSettings;
  muted: boolean;
  showGridGuides: boolean;
  showOrbitalPaths: boolean;
  showAsteroidBeltBands: boolean;
  showEdgeIndicators: boolean;
  showOrbitSyncIndicator: boolean;
  uiTheme: UiThemeId;
  stationDeckOrder: StationDeckLevelId[];
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface NavigationWaypoint {
  sectorKey: string;
  targetKind: WaypointTargetKind;
  targetId: string;
  label: string;
  color: string;
}

export interface GalacticRouteStep {
  q: number;
  r: number;
}

export interface GalacticRoute {
  targetQ: number;
  targetR: number;
  targetLabel: string;
  /** Ordered axial hex coordinates from current sector (index 0) to target (last). */
  steps: GalacticRouteStep[];
}

export interface RouteArrivalEvent {
  id: number;
  targetQ: number;
  targetR: number;
  targetLabel: string;
}

export interface SectorBookmark {
  sectorKey: string;
  gridX: number;
  gridY: number;
  label: string;
  createdAt: number;
}

export type NpcEnclaveTopology = 'CITY_STATES' | 'POLITIES' | 'HEGEMONIES';

export type StartingSectorTheme =
  | 'BALANCED'
  | 'NEBULA_EDGE'
  | 'FRONTIER_BELT'
  | 'QUIET_VOID';

export interface GalaxyConfig {
  seed: string;
  /** Scales star system prevalence vs deep space (0.25 to 2.0, default 1.0). */
  starDensity: number;
  /** Scales nebula cloud prevalence and richness (0.0 to 2.0, default 1.0). */
  nebulaCoverage: number;
  /** Scales binary/trinary stars, White Dwarfs, Neutron Stars, and Black Holes (0.0 to 2.5, default 1.0). */
  exoticFrequency: number;
  /** Scales rare cosmic phenomena & eccentric comet frequency (0.0 disables them; 3.0 is volatile, default 1.0). */
  phenomenaRarity: number;
  /** Scales spaceborne life encounter rate (0.0 disables life; 3.0 is ~3x frequent, default 1.0). */
  lifeRarity: number;
  /** Scales average planet count per system (0.4 to 1.8, default 1.0). */
  planetAbundance: number;
  /** Scales ship graveyards, derelict wrecks, survey probes, and signal caches (0.0 disables salvage; 2.5 is abundant, default 1.0). */
  salvageFrequency: number;
  /** Number of procedural independent NPC enclaves generated in the core region at launch (0 to 8, default 4). */
  npcEnclaveCount?: number;
  /** Enclave territory topology controlling cluster size and capital spacing (default 'POLITIES'). */
  npcEnclaveTopology?: NpcEnclaveTopology;
  /** Theme shaping the player's starting home system (16, 16) while keeping hazardClass 0 (default 'BALANCED'). */
  startingSectorTheme?: StartingSectorTheme;
}
