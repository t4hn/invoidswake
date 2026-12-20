import type { CosmicPhenomenonKind } from './common';

export interface SectorPhenomenonData {
  id: string;
  kind: CosmicPhenomenonKind;
  name: string;
  x: number;
  y: number;
  /** Inner core or exclusion radius (pulsar core, magnetar star, disk inner edge). */
  innerRadius: number;
  /** Outer visible extent (shockwave shell, storm radius, accretion disk outer edge). */
  outerRadius: number;
  /** Proximity distance from center that logs the phenomenon as sighted. */
  scanRadius: number;
  /** Deterministic structural seed for filaments, planetesimals, and phase offsets. */
  seed: number;
  /** Optional host star ID for star-anchored Magnetars or Proto-Planetary Disks. */
  hostStarId?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  /** Pulse cadence in seconds (Magnetar / Ion Storm) or swirl/expansion rate. */
  pulsePeriod: number;
  pulsePhase: number;
  /** Maximum reach of EM pulse rings across the sector. */
  maxPulseRadius: number;
  /** Embedded rocky planetesimal count (for Proto-Planetary Accretion Disks). */
  planetesimalCount?: number;
}

export interface EccentricCometData {
  id: string;
  name: string;
  seed: number;
  /** Semi-major axis in world units. */
  semiMajorAxis: number;
  /** Eccentricity e in [0.62..0.76], focus at primary star / barycenter. */
  eccentricity: number;
  /** Argument of periapsis (ellipse orientation angle in radians). */
  periapsisAngle: number;
  /** Full Keplerian orbital period in seconds. */
  orbitalPeriod: number;
  /** Initial mean anomaly at worldTime = 0. */
  initialMeanAnomaly: number;
  orbitDirection: 1 | -1;
  nucleusRadius: number;
  ionColor: string;
  dustColor: string;
}

export interface LiveCometState {
  data: EccentricCometData;
  x: number;
  y: number;
  vx: number;
  vy: number;
  starDist: number;
  /** Normalized [0..1] intensity peaking near perihelion. */
  perihelionFactor: number;
  /** Unit vector pointing directly away from the primary star. */
  tailDirX: number;
  tailDirY: number;
  ionTailLength: number;
  dustTailLength: number;
}

export interface SolarFlareEvent {
  id: string;
  starId: string;
  starX: number;
  starY: number;
  starRadius: number;
  /** Coronal eruption center angle (radians). */
  angle: number;
  /** Angular half-span of the magnetic plasma loop (radians). */
  angularHalfSpan: number;
  /** Radial arch height above star photosphere in world units. */
  maxHeight: number;
  /** Lifecycle progress [0..1]. */
  progress: number;
  /** Smooth visual & physical envelope [0..1]. */
  intensity: number;
  color: string;
  coreColor: string;
}

export interface SolarFlarePrecursor {
  starId: string;
  /** Upcoming coronal eruption center angle (radians), matching the impending SolarFlareEvent. */
  angle: number;
  /** Angular half-span of the upcoming eruption loop (radians). */
  angularHalfSpan: number;
  /** Normalized [0..1] pre-eruption magnetic buildup intensity (0 = quiet, 1 = eruption imminent). */
  buildup: number;
}

export interface EmPulseWave {
  id: string;
  sourceId: string;
  sourceKind: 'MAGNETAR' | 'ION_STORM';
  originX: number;
  originY: number;
  /** Current expanding wave radius in world units. */
  radius: number;
  maxRadius: number;
  /** Radial thickness of the active electromagnetic interference front. */
  bandWidth: number;
  intensity: number;
  color: string;
}

export interface PhenomenonSightingEvent {
  id: number;
  sectorKey: string;
  sectorName: string;
  gridX: number;
  gridY: number;
  kind: CosmicPhenomenonKind;
  name: string;
}

export interface SectorPhenomenaState {
  sectorKey: string;
  /** Active sector phenomena (procedural + any debug-spawned previews). */
  activePhenomena: SectorPhenomenonData[];
  /** Active eccentric comets (procedural + any debug-spawned previews). */
  activeComets: EccentricCometData[];
  /** Live evaluated comet transforms & dynamic anti-solar tails for current worldTime. */
  liveComets: LiveCometState[];
  /** Currently erupting directional solar flares on active M, K, and B stars. */
  solarFlares: SolarFlareEvent[];
  /** Currently expanding electromagnetic pulse waves from Magnetars & Ion Storms. */
  emPulses: EmPulseWave[];
  /** Normalized [0..1] hull heat shimmer when flying through an active solar flare. */
  flareShimmerIntensity: number;
  /** Normalized [0..1] electromagnetic radar interference intensity. */
  emInterferenceIntensity: number;
  /** True while the corner Minimap Radar should display the EM INTERFERENCE badge. */
  emInterferenceActive: boolean;
  /** Deterministic phase seed for flickering radar ghost blips. */
  ghostSeed: number;
  /** Tracks active EM pulse cycle signature for subtle audio emission cues. */
  lastEmPulseSignature: string;
  /** Cycles through debug phenomenon showcases in Flight Options. */
  debugCycleIndex: number;
}
