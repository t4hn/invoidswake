import {
  GalaxyConfig,
  NpcEnclaveDistance,
  StartingSectorTheme,
} from '../types/universe';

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

export const NPC_ENCLAVE_COUNT_BOUNDS = {
  min: 0,
  max: 8,
  step: 1,
  default: 4,
} as const;

export interface NpcEnclaveDistanceSpec {
  id: NpcEnclaveDistance;
  label: string;
  rangeLabel: string;
  summary: string;
  minRing: number;
  maxRing: number;
  minSeparation: number;
}

export const NPC_ENCLAVE_DISTANCE_SPECS: readonly NpcEnclaveDistanceSpec[] = [
  {
    id: 'CLOSE',
    label: 'Close Frontier',
    rangeLabel: '5–8 hexes',
    summary: 'Nearby enclaves for early trade and tight border competition',
    minRing: 5,
    maxRing: 8,
    minSeparation: 3,
  },
  {
    id: 'STANDARD',
    label: 'Standard Rim',
    rangeLabel: '8–12 hexes',
    summary: 'Independent polities in mid-frontier rings (classic pacing)',
    minRing: 8,
    maxRing: 12,
    minSeparation: 4,
  },
  {
    id: 'DISTANT',
    label: 'Deep Outer Rim',
    rangeLabel: '12–16 hexes',
    summary: 'Remote enclaves leaving vast unclaimed space around your capital',
    minRing: 12,
    maxRing: 16,
    minSeparation: 4,
  },
];

export interface StartingSectorThemeSpec {
  id: StartingSectorTheme;
  label: string;
  summary: string;
}

export const STARTING_SECTOR_THEME_SPECS: readonly StartingSectorThemeSpec[] = [
  {
    id: 'BALANCED',
    label: 'Balanced Core',
    summary: 'Classic frontier star system with balanced planets and belts',
  },
  {
    id: 'NEBULA_EDGE',
    label: 'Nebula Edge',
    summary: 'Home system bathed in luminous gas clouds and nebular glow',
  },
  {
    id: 'FRONTIER_BELT',
    label: 'Frontier Belt',
    summary: 'Dense multi-ring asteroid complex rich in starter mineral seams',
  },
  {
    id: 'QUIET_VOID',
    label: 'Quiet Void',
    summary: 'Crisp dark deep-space system free of nebula haze',
  },
];

const ENCLAVE_DISTANCE_BY_ID = new Map<
  NpcEnclaveDistance,
  NpcEnclaveDistanceSpec
>(NPC_ENCLAVE_DISTANCE_SPECS.map((s) => [s.id, s]));

const STARTING_THEME_BY_ID = new Map<
  StartingSectorTheme,
  StartingSectorThemeSpec
>(STARTING_SECTOR_THEME_SPECS.map((s) => [s.id, s]));

export function isValidNpcEnclaveDistance(
  value: unknown,
): value is NpcEnclaveDistance {
  return (
    typeof value === 'string' &&
    ENCLAVE_DISTANCE_BY_ID.has(value as NpcEnclaveDistance)
  );
}

export function isValidStartingSectorTheme(
  value: unknown,
): value is StartingSectorTheme {
  return (
    typeof value === 'string' &&
    STARTING_THEME_BY_ID.has(value as StartingSectorTheme)
  );
}

export function getNpcEnclaveDistanceSpec(
  distance?: NpcEnclaveDistance,
): NpcEnclaveDistanceSpec {
  return (
    (distance ? ENCLAVE_DISTANCE_BY_ID.get(distance) : undefined) ??
    NPC_ENCLAVE_DISTANCE_SPECS[1]
  );
}

export function getStartingSectorThemeSpec(
  theme?: StartingSectorTheme,
): StartingSectorThemeSpec {
  return (
    (theme ? STARTING_THEME_BY_ID.get(theme) : undefined) ??
    STARTING_SECTOR_THEME_SPECS[0]
  );
}

export function resolveNpcEnclaveCount(
  config?: Pick<GalaxyConfig, 'npcEnclaveCount'>,
): number {
  const raw = config?.npcEnclaveCount;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return NPC_ENCLAVE_COUNT_BOUNDS.default;
  }
  return Math.max(
    NPC_ENCLAVE_COUNT_BOUNDS.min,
    Math.min(NPC_ENCLAVE_COUNT_BOUNDS.max, Math.round(raw)),
  );
}

export function resolveNpcEnclaveDistance(
  config?: Pick<GalaxyConfig, 'npcEnclaveDistance'>,
): NpcEnclaveDistance {
  return isValidNpcEnclaveDistance(config?.npcEnclaveDistance)
    ? config.npcEnclaveDistance
    : 'STANDARD';
}

export function resolveStartingSectorTheme(
  config?: Pick<GalaxyConfig, 'startingSectorTheme'>,
): StartingSectorTheme {
  return isValidStartingSectorTheme(config?.startingSectorTheme)
    ? config.startingSectorTheme
    : 'BALANCED';
}

export function formatNpcEnclaveCountLabel(count: number): string {
  if (count <= 0) return 'None';
  if (count <= 2) return 'Sparse';
  if (count <= 4) return 'Normal';
  if (count <= 6) return 'Crowded';
  return 'Contested';
}

export interface GalaxyPreset {
  id: 'standard' | 'living_nebula' | 'deep_void';
  label: string;
  summary: string;
  modifiers: Pick<GalaxyConfig, GalaxyModifierKey>;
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
    npcEnclaveCount: NPC_ENCLAVE_COUNT_BOUNDS.default,
    npcEnclaveDistance: 'STANDARD',
    startingSectorTheme: 'BALANCED',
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
    npcEnclaveCount: resolveNpcEnclaveCount(input),
    npcEnclaveDistance: resolveNpcEnclaveDistance(input),
    startingSectorTheme: resolveStartingSectorTheme(input),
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
