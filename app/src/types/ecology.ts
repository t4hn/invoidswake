import type { BioSpeciesKind, Vec2 } from './common';

export interface SectorBioSpawn {
  id: string;
  species: BioSpeciesKind;
  seed: number;
  count: number;
  hostStarId?: string;
  hostPlanetId?: string;
  hostBeltId?: string;
  hostAsteroidIds?: string[];
}

export interface LeviathanSpore {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  size: number;
}

export type BioVariantRarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'APEX';

export type BioTemperament = 'DOCILE' | 'TERRITORIAL' | 'APEX_HOSTILE';

export type BioSizeClass =
  | 'SWARMER'
  | 'SMALL'
  | 'MEDIUM'
  | 'LARGE'
  | 'COLOSSAL';

export interface BioColorVariantSpec {
  id: string;
  label: string;
  rarity: BioVariantRarity;
  weight: number;
  primaryColor: string;
  accentColor: string;
  /** Harvest yield multiplier when sampling/collecting from this variant. */
  yieldMultiplier: number;
}

export interface LeviathanEntity {
  id: string;
  species: 'VOID_LEVIATHAN';
  colorVariantId?: string;
  variantLabel?: string;
  variantRarity?: BioVariantRarity;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  baseSpeed: number;
  pathOriginX: number;
  pathOriginY: number;
  pathAngle: number;
  waveFreq: number;
  waveAmp: number;
  phase: number;
  scale: number;
  primaryColor: string;
  accentColor: string;
  segments: Vec2[];
  spores: LeviathanSpore[];
  sporeAccumulator: number;
  rippleIntensity: number;
  rippleCooldown: number;
  containmentProgress?: number;
}

export interface MantaEntity {
  id: string;
  species: 'CORONA_MANTA';
  colorVariantId?: string;
  variantLabel?: string;
  variantRarity?: BioVariantRarity;
  hostStarId: string;
  /** Optional virtual orbit anchor used for debug spawns in starless sectors. */
  anchorX?: number;
  anchorY?: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  orbitRadius: number;
  orbitAngle: number;
  orbitAngularSpeed: number;
  orbitDir: 1 | -1;
  radialWaveFreq: number;
  radialWaveAmp: number;
  phase: number;
  bankAngle: number;
  wingPhase: number;
  scale: number;
  color: string;
  wingColor: string;
  containmentProgress?: number;
}

export interface SwarmerBoid {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  orbitOffsetAngle: number;
  orbitDist: number;
  phase: number;
  size: number;
}

export interface SwarmerClusterEntity {
  id: string;
  species: 'ASTEROID_SWARMER';
  colorVariantId?: string;
  variantLabel?: string;
  variantRarity?: BioVariantRarity;
  hostBeltId: string;
  hostAsteroidId: string;
  nestX: number;
  nestY: number;
  provoked: boolean;
  boids: SwarmerBoid[];
  color: string;
  glowColor: string;
  containmentProgress?: number;
}

export interface JellyEntity {
  id: string;
  species: 'AETHER_JELLY';
  colorVariantId?: string;
  variantLabel?: string;
  variantRarity?: BioVariantRarity;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  homeX: number;
  homeY: number;
  pulsePeriod: number;
  pulsePhase: number;
  contraction: number;
  driftAngle: number;
  turnRate: number;
  scale: number;
  shockCooldown: number;
  chargeGlow: number;
  color: string;
  filamentColor: string;
  containmentProgress?: number;
}

export interface GlacialNautilusEntity {
  id: string;
  species: 'GLACIAL_NAUTILUS';
  colorVariantId?: string;
  variantLabel?: string;
  variantRarity?: BioVariantRarity;
  hostPlanetId?: string;
  anchorX: number;
  anchorY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  orbitRadius: number;
  orbitAngle: number;
  orbitSpeed: number;
  orbitDir: 1 | -1;
  phase: number;
  scale: number;
  shellColor: string;
  ciliaColor: string;
  containmentProgress?: number;
}

export interface PrismStriderEntity {
  id: string;
  species: 'PRISM_STRIDER';
  colorVariantId?: string;
  variantLabel?: string;
  variantRarity?: BioVariantRarity;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  homeX: number;
  homeY: number;
  glideAngle: number;
  wingPhase: number;
  phase: number;
  scale: number;
  bodyColor: string;
  prismColor: string;
  containmentProgress?: number;
}

export interface SolarDrifterEntity {
  id: string;
  species: 'SOLAR_DRIFTER';
  colorVariantId?: string;
  variantLabel?: string;
  variantRarity?: BioVariantRarity;
  hostStarId: string;
  anchorX?: number;
  anchorY?: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  orbitRadius: number;
  orbitAngle: number;
  orbitSpeed: number;
  orbitDir: 1 | -1;
  sailPhase: number;
  scale: number;
  coreColor: string;
  sailColor: string;
  containmentProgress?: number;
}

export interface BioEffectRing {
  id: number;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  kind: 'LEVIATHAN_RIPPLE' | 'JELLY_SHOCKWAVE' | 'STASIS_CAPTURE';
  color: string;
}

export interface SectorEcologyState {
  sectorKey: string;
  leviathans: LeviathanEntity[];
  mantas: MantaEntity[];
  swarmerClusters: SwarmerClusterEntity[];
  jellies: JellyEntity[];
  nautiluses: GlacialNautilusEntity[];
  striders: PrismStriderEntity[];
  drifters: SolarDrifterEntity[];
  effects: BioEffectRing[];
  effectCounter: number;
}

export interface BioSightingEvent {
  id: number;
  sectorKey: string;
  sectorName: string;
  gridX: number;
  gridY: number;
  species: BioSpeciesKind;
}

export interface SpecimenCaptureEvent {
  id: number;
  specimenId: string;
  speciesId: string;
  speciesName: string;
  colorMorphLabel: string;
  variantRarity: BioVariantRarity;
  temperament: BioTemperament;
  sizeClass: BioSizeClass;
  accentColor: string;
  sectorName: string;
}
