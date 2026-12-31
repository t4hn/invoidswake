import type { BioSpeciesKind, Vec2 } from './common';

export interface SectorBioSpawn {
  id: string;
  species: BioSpeciesKind;
  seed: number;
  count: number;
  hostStarId?: string;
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
}

export interface BioEffectRing {
  id: number;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  kind: 'LEVIATHAN_RIPPLE' | 'JELLY_SHOCKWAVE';
  color: string;
}

export interface SectorEcologyState {
  sectorKey: string;
  leviathans: LeviathanEntity[];
  mantas: MantaEntity[];
  swarmerClusters: SwarmerClusterEntity[];
  jellies: JellyEntity[];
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
