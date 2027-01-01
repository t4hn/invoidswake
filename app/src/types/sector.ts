import type {
  BioSpeciesKind,
  CosmicPhenomenonKind,
  DeepSpacePoiKind,
  GalacticRegionKind,
  MoonCategory,
  PlanetCategory,
  RoguePlanetCategory,
  SalvageHazardKind,
  SectorKind,
  SingularityClass,
  SpectralClass,
  StellarObjectKind,
  SystemArchetype,
  SystemMetadataTag,
  Vec2,
} from './common';
import type { SectorBioSpawn } from './ecology';
import type { ResourceDeposit } from './inventory';
import type { LeisureStationData } from './leisure';
import type { EccentricCometData, SectorPhenomenonData } from './phenomena';
import type { FallenVoidgateWreckData, VoidgateData } from './voidgates';

export interface StarData {
  id: string;
  name: string;
  objectKind: StellarObjectKind;
  spectralClass: SpectralClass | null;
  /** Relative solar luminosity used to assign orbital-zone planet archetypes. */
  luminosity: number;
  radius: number;
  color: string;
  coreColor: string;
  glowColor: string;
  /** Optional system barycenter offset inside the hex sector (defaults to 0). */
  centerX?: number;
  centerY?: number;
  /** Distance from the sector barycenter (0 for single stars/exotics, >0 for binary/trinary). */
  orbitRadius: number;
  /** Radians per second around barycenter. */
  orbitSpeed: number;
  /** Initial orbital angle in radians at worldTime = 0. */
  initialAngle: number;
  /** Gravitational influence radius and strength for inverse-square stellar/exotic pull. */
  gravityRadius: number;
  gravityStrength: number;
  /** Optional singularity size/danger tier and tidal crushing DPS multiplier for Black Holes. */
  singularityClass?: SingularityClass;
  tidalDamageScale?: number;
  /** Optional relativistic beam parameters for Neutron Stars. */
  beamRotationSpeed?: number;
  beamInitialAngle?: number;
}

export interface MoonData {
  id: string;
  name: string;
  seed: number;
  category: MoonCategory;
  radius: number;
  orbitRadius: number;
  orbitSpeed: number;
  initialAngle: number;
  color: string;
  atmosphereColor?: string | null;
  deposits?: ResourceDeposit[];
}

export interface PlanetRingBand {
  innerScale: number;
  outerScale: number;
  color: string;
  opacity: number;
}

export interface PlanetData {
  id: string;
  name: string;
  seed: number;
  category: PlanetCategory;
  radius: number;
  /** Radius of the planet's local co-moving gravity sphere. */
  gravitySphereRadius: number;
  /** Optional system barycenter offset inside the hex sector (defaults to 0). */
  centerX?: number;
  centerY?: number;
  orbitRadius: number;
  orbitSpeed: number;
  initialAngle: number;
  color: string;
  secondaryColor: string;
  atmosphereColor: string | null;
  hasRings: boolean;
  ringBands: PlanetRingBand[];
  ringTilt: number;
  moons: MoonData[];
  deposits?: ResourceDeposit[];
}

export interface PhysicalAsteroidData {
  id: string;
  /** Optional system barycenter offset inside the hex sector (defaults to 0). */
  centerX?: number;
  centerY?: number;
  orbitRadius: number;
  initialAngle: number;
  orbitSpeed: number;
  radius: number;
  initialRotation: number;
  rotationSpeed: number;
  shapeSeed: number;
  color: string;
  /** True when this physical asteroid hosts an Asteroid Swarmer bioluminescent nest. */
  isBioNest?: boolean;
  /** True when this physical asteroid carries extractable mineral veins. */
  isMineralNode?: boolean;
  /** Deterministic resource seams carried by this mineral-bearing asteroid. */
  deposits?: ResourceDeposit[];
  /** Accent tint for the asteroid's crystalline ore-vein glint. */
  veinColor?: string;
  /** Number of extraction cycles (3-5) before this asteroid temporarily depletes. */
  maxCycles?: number;
}

export interface AsteroidBeltData {
  id: string;
  innerRadius: number;
  outerRadius: number;
  orbitSpeed: number;
  rockCount: number;
  seed: number;
  color: string;
  /** Larger deterministic physical asteroids grouped in drifting clusters along the belt. */
  asteroids: PhysicalAsteroidData[];
  deposits?: ResourceDeposit[];
}

export interface DeepSpacePoiData {
  id: string;
  name: string;
  kind: DeepSpacePoiKind;
  x: number;
  y: number;
  radius: number;
  seed: number;
  pulseSpeed: number;
  pulseOffset: number;
  color: string;
  secondaryColor: string;
  deposits?: ResourceDeposit[];
  /** Salvage POI integrity / hazard classification (only set on interactive salvage POIs). */
  salvageHazard?: SalvageHazardKind;
  /** Blast radius in world units if a volatile/armed salvage POI detonates. */
  blastRadius?: number;
  /** Epicenter blast damage if a volatile/armed salvage POI detonates. */
  blastDamage?: number;
  /** Destabilization fuse countdown duration in seconds once tether engages. */
  fuseDuration?: number;
  /** Optional contextual flavor tag (e.g., "Swarmer Fringe", "Storm Fringe"). */
  salvageContext?: string;
  /** Rogue planet classification (only set on ROGUE_PLANET POIs). */
  rogueCategory?: RoguePlanetCategory;
  /** Axial tilt in radians for procedural rogue planet rendering. */
  axisTilt?: number;
  /** Whether a rogue planet carries a debris/ice ring system. */
  hasRings?: boolean;
  /** Ring plane tilt in radians (for ringed rogue planets). */
  ringTilt?: number;
  /** Multi-band ring definitions (for ringed rogue planets). */
  ringBands?: PlanetRingBand[];
}

export interface NebulaRegionInfo {
  isNebula: boolean;
  /** RGB triplet string e.g. "56, 189, 248" for rich multi-layer shading & chart tinting. */
  rgb: string;
  secondaryRgb: string;
  /** Hex preview color for UI/Star Chart tinting. */
  tintHex: string;
  /** Normalized cloud richness [0..1]. */
  intensity: number;
  /** Seed for deterministic multi-lobe parallax gas clouds. */
  cloudSeed: number;
}

export type SectorHazardClass = 0 | 1 | 2 | 3;

export type SectorHazardProfile =
  | 'NONE'
  | 'RADIATION_STORM'
  | 'GRAVITY_WELL'
  | 'EM_MAELSTROM'
  | 'EXOTIC_RIFT';

export interface SectorData {
  key: string;
  gridX: number;
  gridY: number;
  name: string;
  kind: SectorKind;
  archetype: SystemArchetype;
  regionKind: GalacticRegionKind;
  seed: number;
  /** Environmental hazard tier (0 = safe, 1 = Class I, 2 = Class II, 3 = Class III). */
  hazardClass: SectorHazardClass;
  /** Dominant environmental hazard profile for this sector. */
  hazardProfile: SectorHazardProfile;
  /** Deterministic barycenter offset for star-bearing systems ({ x: 0, y: 0 } for DEEP_SPACE or legacy saves). */
  systemCenter?: Vec2;
  stars: StarData[];
  planets: PlanetData[];
  asteroidBelts: AsteroidBeltData[];
  pois: DeepSpacePoiData[];
  tags: SystemMetadataTag[];
  nebula: NebulaRegionInfo;
  /** Deterministic rare spaceborne life blueprints for this sector (~8% of sectors overall). */
  bioSpawns: SectorBioSpawn[];
  /** Species sighted within sensor/visual range (< 1,000 u) in this sector. */
  sightedSpecies: BioSpeciesKind[];
  /** Deterministic rare cosmic phenomena in this sector (~5% base chance per eligible sector, scaled by phenomenaRarity). */
  phenomena: SectorPhenomenonData[];
  /** Deterministic periodic eccentric comets (~8% base chance per star system, scaled by phenomenaRarity). */
  comets: EccentricCometData[];
  /** Cosmic phenomena registered via proximity scan in this sector. */
  sightedPhenomena: CosmicPhenomenonKind[];
  /** Deterministic rare intact Ancient Voidgate stargate in this sector (~3% of sectors). */
  voidgate?: VoidgateData | null;
  /** Deterministic rare Fallen / Shattered Voidgate Wreck in this sector (~3.5% of sectors). */
  fallenVoidgateWreck?: FallenVoidgateWreckData | null;
  /** Deterministic uncommon NPC Leisure Station in this sector (~2-4% of star systems). */
  leisureStation?: LeisureStationData | null;
}
