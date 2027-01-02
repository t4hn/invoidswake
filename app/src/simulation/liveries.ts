import { LogbookEntry, ShipLiveryId } from '../types/universe';
import { getLogbookMilestoneBonuses } from './logbook';

export interface ShipLiverySpec {
  id: ShipLiveryId;
  name: string;
  tagline: string;
  /** Primary preview swatch color shown in the Hangar/Shipyard paint picker. */
  swatchPrimary: string;
  /** Accent/trim preview swatch color. */
  swatchAccent: string;
  /**
   * Optional hull plate wash tint applied to neutral metallic armor pixels on sprites.
   * Omitted for STANDARD (factory finish).
   */
  hullTint?: string;
  /** Blend strength [0..1] for neutral armor tinting. */
  hullTintStrength?: number;
  /** Optional luminance scale (< 1 darkens armor for stealth/obsidian coats, > 1 brightens). */
  hullBrightness?: number;
  /** Optional replacement accent color for hull trim stripes & vector accents. */
  trimColor?: string;
  /** Optional secondary glow/trim color. */
  secondaryColor?: string;
  /** Logbook milestone ID required to unlock this livery (undefined = always available). */
  requiredMilestoneId?: string;
  /** Display title of the milestone required to unlock this livery. */
  requiredMilestoneTitle?: string;
  /** Number of Logbook discoveries required to unlock this livery. */
  requiredDiscoveries?: number;
  /** Optional Bio Terrarium morph tier that permanently unlocks this Bio-Luminescent hull dye. */
  bioTerrariumMorphTier?:
    | 'BIOLUMINESCENT'
    | 'SOLAR_GOLD'
    | 'ABYSSAL_APEX'
    | 'SYNTHESIZED';
  /** Human-readable hint shown when a Bio-Luminescent livery is still locked. */
  bioUnlockHint?: string;
}

export const DEFAULT_SHIP_LIVERY_ID: ShipLiveryId = 'STANDARD';

export const SHIP_LIVERY_CATALOG: readonly ShipLiverySpec[] = [
  {
    id: 'STANDARD',
    name: 'Factory Spec',
    tagline: 'Original shipyard titanium-ceramic finish and class markings.',
    swatchPrimary: '#CBD5E1',
    swatchAccent: '#38BDF8',
  },
  {
    id: 'POLAR_SURVEY',
    name: 'Polar Survey',
    tagline: 'High-albedo glacier white hull plating with cryo-cyan trim.',
    swatchPrimary: '#F1F5F9',
    swatchAccent: '#38BDF8',
    hullTint: '#E2F1FF',
    hullTintStrength: 0.34,
    hullBrightness: 1.14,
    trimColor: '#38BDF8',
    secondaryColor: '#BAE6FD',
  },
  {
    id: 'SOLAR_VANGUARD',
    name: 'Solar Vanguard',
    tagline: 'Warm titanium-gold plating rated for inner-corona survey passes.',
    swatchPrimary: '#D4B475',
    swatchAccent: '#F59E0B',
    hullTint: '#EAB308',
    hullTintStrength: 0.32,
    hullBrightness: 1.04,
    trimColor: '#F59E0B',
    secondaryColor: '#FDE047',
  },
  {
    id: 'CRIMSON_CORSAIR',
    name: 'Crimson Horizon',
    tagline: 'Deep frontier-red composite coat with coral-amber accent stripes.',
    swatchPrimary: '#9F2D3A',
    swatchAccent: '#FB7185',
    hullTint: '#DC2626',
    hullTintStrength: 0.44,
    hullBrightness: 0.94,
    trimColor: '#FB7185',
    secondaryColor: '#FDA4AF',
  },
  {
    id: 'DEEP_COBALT',
    name: 'Deep Cobalt',
    tagline: 'Naval steel-blue armor finish with sapphire telemetry markings.',
    swatchPrimary: '#3B6BA5',
    swatchAccent: '#60A5FA',
    hullTint: '#2563EB',
    hullTintStrength: 0.42,
    hullBrightness: 0.96,
    trimColor: '#60A5FA',
    secondaryColor: '#93C5FD',
  },
  {
    id: 'VIRIDIAN_RECON',
    name: 'Viridian Recon',
    tagline: 'Muted emerald-slate scout coat with mint-phosphor wing stripes.',
    swatchPrimary: '#2F6F5E',
    swatchAccent: '#34D399',
    hullTint: '#059669',
    hullTintStrength: 0.4,
    hullBrightness: 0.94,
    trimColor: '#34D399',
    secondaryColor: '#6EE7B7',
  },
  {
    id: 'FOUNDRY_HAZARD',
    name: 'Foundry Hazard',
    tagline: 'Industrial gunmetal-ochre chassis with high-visibility amber trim.',
    swatchPrimary: '#78614A',
    swatchAccent: '#F97316',
    hullTint: '#C2410C',
    hullTintStrength: 0.36,
    hullBrightness: 0.92,
    trimColor: '#F97316',
    secondaryColor: '#FACC15',
  },
  // ===================== LOGBOOK MILESTONE UNLOCKS =====================
  {
    id: 'CARTOGRAPHER_INDIGO',
    name: "Cartographer's Indigo",
    tagline: 'Deep astrometric indigo plating with luminous periwinkle trim.',
    swatchPrimary: '#4338CA',
    swatchAccent: '#818CF8',
    hullTint: '#4F46E5',
    hullTintStrength: 0.46,
    hullBrightness: 0.92,
    trimColor: '#818CF8',
    secondaryColor: '#C7D2FE',
    requiredMilestoneId: 'initiate',
    requiredMilestoneTitle: 'Initiate Cartographer',
    requiredDiscoveries: 4,
  },
  {
    id: 'PROSPECTOR_FORGE',
    name: "Prospector's Forge",
    tagline: 'Burnished bronze-copper armor forged from frontier asteroid alloys.',
    swatchPrimary: '#9A4E24',
    swatchAccent: '#FB923C',
    hullTint: '#EA580C',
    hullTintStrength: 0.46,
    hullBrightness: 0.96,
    trimColor: '#FB923C',
    secondaryColor: '#FDE68A',
    requiredMilestoneId: 'prospector',
    requiredMilestoneTitle: 'Frontier Prospector',
    requiredDiscoveries: 10,
  },
  {
    id: 'BIOLUME_DRIFT',
    name: 'Bioluminescent Drift',
    tagline: 'Abyssal teal stealth hull inspired by deep-nebula Void Leviathans.',
    swatchPrimary: '#0F766E',
    swatchAccent: '#2DD4BF',
    hullTint: '#0D9488',
    hullTintStrength: 0.5,
    hullBrightness: 0.88,
    trimColor: '#2DD4BF',
    secondaryColor: '#5EEAD4',
    requiredMilestoneId: 'naturalist',
    requiredMilestoneTitle: 'Deep-Space Naturalist',
    requiredDiscoveries: 18,
  },
  {
    id: 'ARCHIVIST_GILDED',
    name: "Archivist's Gilded",
    tagline: 'Royal obsidian-violet hull inlaid with masterwork starlight gold.',
    swatchPrimary: '#4C1D95',
    swatchAccent: '#FCD34D',
    hullTint: '#6D28D9',
    hullTintStrength: 0.48,
    hullBrightness: 0.82,
    trimColor: '#FCD34D',
    secondaryColor: '#FDE68A',
    requiredMilestoneId: 'archivist',
    requiredMilestoneTitle: 'Galactic Archivist',
    requiredDiscoveries: 26,
  },
  {
    id: 'WAKE_SOVEREIGN',
    name: 'Wake Sovereign',
    tagline: 'Stealth obsidian-carbon flagship coat with prismatic nebula violet.',
    swatchPrimary: '#1E1B2E',
    swatchAccent: '#C084FC',
    hullTint: '#312E81',
    hullTintStrength: 0.44,
    hullBrightness: 0.66,
    trimColor: '#C084FC',
    secondaryColor: '#67E8F9',
    requiredMilestoneId: 'master',
    requiredMilestoneTitle: 'Master of the Wake',
    requiredDiscoveries: 35,
  },
  // ===================== BIO TERRARIUM BIO-LUMINESCENT DYES =====================
  {
    id: 'BIOLUME_CYAN',
    name: 'Bioluminescent Pulse',
    tagline:
      'Living cyan-emerald phosphor coat synthesized from thriving Bioluminescent specimens.',
    swatchPrimary: '#0B3B49',
    swatchAccent: '#22D3EE',
    hullTint: '#06B6D4',
    hullTintStrength: 0.48,
    hullBrightness: 0.92,
    trimColor: '#22D3EE',
    secondaryColor: '#5EEAD4',
    bioTerrariumMorphTier: 'BIOLUMINESCENT',
    bioUnlockHint: 'Thrive a Bioluminescent morph in the Bio Terrarium',
  },
  {
    id: 'SOLAR_AUREATE',
    name: 'Solar Aureate',
    tagline:
      'Radiant corona-gold bio-luminous finish distilled from thriving Golden / Solar specimens.',
    swatchPrimary: '#78350F',
    swatchAccent: '#FBBF24',
    hullTint: '#F59E0B',
    hullTintStrength: 0.5,
    hullBrightness: 1.05,
    trimColor: '#FDE047',
    secondaryColor: '#FDBA74',
    bioTerrariumMorphTier: 'SOLAR_GOLD',
    bioUnlockHint: 'Thrive a Golden / Solar morph in the Bio Terrarium',
  },
  {
    id: 'ABYSSAL_ALBINO',
    name: 'Abyssal Iridescence',
    tagline:
      'Ghostly pearl-obsidian hull finish infused with rare Abyssal / Albino apex pigmentation.',
    swatchPrimary: '#1E1B4B',
    swatchAccent: '#F8FAFC',
    hullTint: '#A855F7',
    hullTintStrength: 0.44,
    hullBrightness: 1.08,
    trimColor: '#F8FAFC',
    secondaryColor: '#E879F9',
    bioTerrariumMorphTier: 'ABYSSAL_APEX',
    bioUnlockHint: 'Thrive an Abyssal / Albino Apex morph in the Bio Terrarium',
  },
  {
    id: 'NEBULA_PRISM',
    name: 'Nebula Prism',
    tagline:
      'Refractive violet-cyan iridescent coat synthesized in the Bio Terrarium Bio-Synthesis lab.',
    swatchPrimary: '#4C1D95',
    swatchAccent: '#38BDF8',
    hullTint: '#9333EA',
    hullTintStrength: 0.52,
    hullBrightness: 1.0,
    trimColor: '#38BDF8',
    secondaryColor: '#F472B6',
    bioTerrariumMorphTier: 'SYNTHESIZED',
    bioUnlockHint: 'Synthesize in Bio Terrarium · Bio-Synthesis Lab',
  },
  {
    id: 'VOID_EMERALD',
    name: 'Void Emerald',
    tagline:
      'Deep abyssal-emerald phosphor coat synthesized from rare xenobiology spore resins.',
    swatchPrimary: '#064E3B',
    swatchAccent: '#34D399',
    hullTint: '#10B981',
    hullTintStrength: 0.5,
    hullBrightness: 0.88,
    trimColor: '#34D399',
    secondaryColor: '#A7F3D0',
    bioTerrariumMorphTier: 'SYNTHESIZED',
    bioUnlockHint: 'Synthesize in Bio Terrarium · Bio-Synthesis Lab',
  },
];

const LIVERY_BY_ID = new Map<ShipLiveryId, ShipLiverySpec>(
  SHIP_LIVERY_CATALOG.map((l) => [l.id, l]),
);

export function isValidShipLiveryId(value: unknown): value is ShipLiveryId {
  return typeof value === 'string' && LIVERY_BY_ID.has(value as ShipLiveryId);
}

export function sanitizeShipLiveryId(raw: unknown): ShipLiveryId {
  return isValidShipLiveryId(raw) ? raw : DEFAULT_SHIP_LIVERY_ID;
}

export function getShipLiverySpec(liveryId?: ShipLiveryId): ShipLiverySpec {
  return (
    (liveryId ? LIVERY_BY_ID.get(liveryId) : undefined) ??
    SHIP_LIVERY_CATALOG[0]
  );
}

export function isShipLiveryUnlocked(
  liveryId: ShipLiveryId,
  logbook: Record<string, LogbookEntry> | undefined,
  unlockedBioLiveries?: readonly ShipLiveryId[],
): boolean {
  const spec = getShipLiverySpec(liveryId);
  if (spec.bioTerrariumMorphTier) {
    return Boolean(unlockedBioLiveries?.includes(liveryId));
  }
  if (!spec.requiredMilestoneId) return true;
  const bonuses = getLogbookMilestoneBonuses(logbook);
  return bonuses.earnedMilestoneIds.includes(spec.requiredMilestoneId);
}

export function getUnlockedShipLiveryIds(
  logbook: Record<string, LogbookEntry> | undefined,
  unlockedBioLiveries?: readonly ShipLiveryId[],
): ShipLiveryId[] {
  const bonuses = getLogbookMilestoneBonuses(logbook);
  const earned = new Set(bonuses.earnedMilestoneIds);
  const bioSet = new Set(unlockedBioLiveries ?? []);
  return SHIP_LIVERY_CATALOG.filter((l) => {
    if (l.bioTerrariumMorphTier) return bioSet.has(l.id);
    return !l.requiredMilestoneId || earned.has(l.requiredMilestoneId);
  }).map((l) => l.id);
}

export function getStarterShipLiveryIds(): ShipLiveryId[] {
  return SHIP_LIVERY_CATALOG.filter(
    (l) => !l.requiredMilestoneId && !l.bioTerrariumMorphTier,
  ).map((l) => l.id);
}

export function isStarterShipLiveryId(value: unknown): value is ShipLiveryId {
  if (!isValidShipLiveryId(value)) return false;
  const spec = getShipLiverySpec(value);
  return !spec.requiredMilestoneId && !spec.bioTerrariumMorphTier;
}

export function getLiveryForMilestone(
  milestoneId: string,
): ShipLiverySpec | null {
  return (
    SHIP_LIVERY_CATALOG.find((l) => l.requiredMilestoneId === milestoneId) ??
    null
  );
}
