import { GalaxyConfig } from '../types/universe';

export const GALAXY_MODIFIER_BOUNDS = {
  starDensity: { min: 0.25, max: 2.0, step: 0.05, default: 1.0 },
  nebulaCoverage: { min: 0.0, max: 2.0, step: 0.05, default: 1.0 },
  exoticFrequency: { min: 0.0, max: 2.5, step: 0.05, default: 1.0 },
  phenomenaRarity: { min: 0.0, max: 3.0, step: 0.1, default: 1.0 },
  lifeRarity: { min: 0.0, max: 3.0, step: 0.1, default: 1.0 },
  planetAbundance: { min: 0.4, max: 1.8, step: 0.05, default: 1.0 },
  salvageFrequency: { min: 0.0, max: 2.5, step: 0.05, default: 1.0 },
} as const;

export type GalaxyModifierKey = keyof typeof GALAXY_MODIFIER_BOUNDS;

export interface GalaxyPreset {
  id: 'standard' | 'living_nebula' | 'deep_void';
  label: string;
  summary: string;
  modifiers: Omit<GalaxyConfig, 'seed'>;
}

export const GALAXY_PRESETS: readonly GalaxyPreset[] = [
  {
    id: 'standard',
    label: 'Standard',
    summary: 'Balanced spiral arms, nebulae, and worlds',
    modifiers: {
      starDensity: 1.0,
      nebulaCoverage: 1.0,
      exoticFrequency: 1.0,
      phenomenaRarity: 1.0,
      lifeRarity: 1.0,
      planetAbundance: 1.0,
      salvageFrequency: 1.0,
    },
  },
  {
    id: 'living_nebula',
    label: 'Living Nebula',
    summary: 'Dense gas clouds teeming with spaceborne life',
    modifiers: {
      starDensity: 1.35,
      nebulaCoverage: 1.85,
      exoticFrequency: 1.0,
      phenomenaRarity: 1.3,
      lifeRarity: 2.6,
      planetAbundance: 1.45,
      salvageFrequency: 0.85,
    },
  },
  {
    id: 'deep_void',
    label: 'Deep Void',
    summary: 'Sparse dark expanses with frequent exotic remnants & anomalies',
    modifiers: {
      starDensity: 0.35,
      nebulaCoverage: 0.2,
      exoticFrequency: 2.2,
      phenomenaRarity: 1.9,
      lifeRarity: 0.6,
      planetAbundance: 0.6,
      salvageFrequency: 1.65,
    },
  },
];

function clampModifier(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.max(min, Math.min(max, value));
  return Math.round(clamped * 100) / 100;
}

export function createDefaultGalaxyConfig(seed: string): GalaxyConfig {
  return {
    seed: seed.trim().toUpperCase() || 'HELIOS-265X',
    starDensity: GALAXY_MODIFIER_BOUNDS.starDensity.default,
    nebulaCoverage: GALAXY_MODIFIER_BOUNDS.nebulaCoverage.default,
    exoticFrequency: GALAXY_MODIFIER_BOUNDS.exoticFrequency.default,
    phenomenaRarity: GALAXY_MODIFIER_BOUNDS.phenomenaRarity.default,
    lifeRarity: GALAXY_MODIFIER_BOUNDS.lifeRarity.default,
    planetAbundance: GALAXY_MODIFIER_BOUNDS.planetAbundance.default,
    salvageFrequency: GALAXY_MODIFIER_BOUNDS.salvageFrequency.default,
  };
}

export function sanitizeGalaxyConfig(
  input: Partial<GalaxyConfig> | undefined,
  fallbackSeed: string,
): GalaxyConfig {
  const rawSeed =
    typeof input?.seed === 'string' && input.seed.trim().length > 0
      ? input.seed.trim().toUpperCase().slice(0, 24)
      : fallbackSeed.trim().toUpperCase() || 'HELIOS-265X';

  return {
    seed: rawSeed,
    starDensity: clampModifier(
      input?.starDensity,
      GALAXY_MODIFIER_BOUNDS.starDensity.min,
      GALAXY_MODIFIER_BOUNDS.starDensity.max,
      GALAXY_MODIFIER_BOUNDS.starDensity.default,
    ),
    nebulaCoverage: clampModifier(
      input?.nebulaCoverage,
      GALAXY_MODIFIER_BOUNDS.nebulaCoverage.min,
      GALAXY_MODIFIER_BOUNDS.nebulaCoverage.max,
      GALAXY_MODIFIER_BOUNDS.nebulaCoverage.default,
    ),
    exoticFrequency: clampModifier(
      input?.exoticFrequency,
      GALAXY_MODIFIER_BOUNDS.exoticFrequency.min,
      GALAXY_MODIFIER_BOUNDS.exoticFrequency.max,
      GALAXY_MODIFIER_BOUNDS.exoticFrequency.default,
    ),
    phenomenaRarity: clampModifier(
      input?.phenomenaRarity,
      GALAXY_MODIFIER_BOUNDS.phenomenaRarity.min,
      GALAXY_MODIFIER_BOUNDS.phenomenaRarity.max,
      GALAXY_MODIFIER_BOUNDS.phenomenaRarity.default,
    ),
    lifeRarity: clampModifier(
      input?.lifeRarity,
      GALAXY_MODIFIER_BOUNDS.lifeRarity.min,
      GALAXY_MODIFIER_BOUNDS.lifeRarity.max,
      GALAXY_MODIFIER_BOUNDS.lifeRarity.default,
    ),
    planetAbundance: clampModifier(
      input?.planetAbundance,
      GALAXY_MODIFIER_BOUNDS.planetAbundance.min,
      GALAXY_MODIFIER_BOUNDS.planetAbundance.max,
      GALAXY_MODIFIER_BOUNDS.planetAbundance.default,
    ),
    salvageFrequency: clampModifier(
      input?.salvageFrequency,
      GALAXY_MODIFIER_BOUNDS.salvageFrequency.min,
      GALAXY_MODIFIER_BOUNDS.salvageFrequency.max,
      GALAXY_MODIFIER_BOUNDS.salvageFrequency.default,
    ),
  };
}

export function detectGalaxyPreset(
  config: Pick<
    GalaxyConfig,
    | 'starDensity'
    | 'nebulaCoverage'
    | 'exoticFrequency'
    | 'phenomenaRarity'
    | 'lifeRarity'
    | 'planetAbundance'
    | 'salvageFrequency'
  >,
): GalaxyPreset | null {
  for (const preset of GALAXY_PRESETS) {
    const m = preset.modifiers;
    if (
      Math.abs(config.starDensity - m.starDensity) < 0.005 &&
      Math.abs(config.nebulaCoverage - m.nebulaCoverage) < 0.005 &&
      Math.abs(config.exoticFrequency - m.exoticFrequency) < 0.005 &&
      Math.abs(config.phenomenaRarity - m.phenomenaRarity) < 0.005 &&
      Math.abs(config.lifeRarity - m.lifeRarity) < 0.005 &&
      Math.abs(config.planetAbundance - m.planetAbundance) < 0.005 &&
      Math.abs(config.salvageFrequency - m.salvageFrequency) < 0.005
    ) {
      return preset;
    }
  }
  return null;
}

export function formatStarDensityLabel(value: number): string {
  if (value <= 0.45) return 'Sparse';
  if (value <= 0.8) return 'Low';
  if (value <= 1.2) return 'Normal';
  if (value <= 1.6) return 'High';
  return 'Abundant';
}

export function formatNebulaCoverageLabel(value: number): string {
  if (value <= 0.001) return 'None';
  if (value <= 0.45) return 'Rare';
  if (value <= 0.8) return 'Low';
  if (value <= 1.2) return 'Normal';
  if (value <= 1.6) return 'High';
  return 'Abundant';
}

export function formatExoticFrequencyLabel(value: number): string {
  if (value <= 0.001) return 'None';
  if (value <= 0.55) return 'Rare';
  if (value <= 1.2) return 'Normal';
  if (value <= 1.85) return 'High';
  return 'Abundant';
}

export function formatPhenomenaRarityLabel(value: number): string {
  if (value <= 0.001) return 'None';
  if (value <= 0.45) return 'Ultra-Rare';
  if (value <= 0.85) return 'Rare';
  if (value <= 1.45) return 'Normal';
  return 'Volatile';
}

export function formatLifeRarityLabel(value: number): string {
  if (value <= 0.001) return 'None';
  if (value <= 0.65) return 'Rare';
  if (value <= 1.35) return 'Normal';
  if (value <= 2.2) return 'High';
  return 'Abundant';
}

export function formatPlanetAbundanceLabel(value: number): string {
  if (value <= 0.65) return 'Rare';
  if (value <= 0.85) return 'Low';
  if (value <= 1.15) return 'Normal';
  if (value <= 1.45) return 'High';
  return 'Abundant';
}

export function formatSalvageFrequencyLabel(value: number): string {
  if (value <= 0.001) return 'None';
  if (value <= 0.55) return 'Rare';
  if (value <= 1.2) return 'Normal';
  if (value <= 1.85) return 'High';
  return 'Abundant';
}

export function formatModifierValueLabel(
  key: GalaxyModifierKey,
  value: number,
): string {
  switch (key) {
    case 'starDensity':
      return formatStarDensityLabel(value);
    case 'nebulaCoverage':
      return formatNebulaCoverageLabel(value);
    case 'exoticFrequency':
      return formatExoticFrequencyLabel(value);
    case 'phenomenaRarity':
      return formatPhenomenaRarityLabel(value);
    case 'lifeRarity':
      return formatLifeRarityLabel(value);
    case 'planetAbundance':
      return formatPlanetAbundanceLabel(value);
    case 'salvageFrequency':
      return formatSalvageFrequencyLabel(value);
  }
}

export function formatModifierMultiplier(value: number): string {
  if (value <= 0.001) return '0×';
  const rounded = Math.round(value * 100) / 100;
  return `${Number(rounded.toFixed(2))}×`;
}
