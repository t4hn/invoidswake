import type {
  BioSizeClass,
  BioSpeciesKind,
  BioTemperament,
  BioVariantRarity,
  HostileArchetypeId,
  InventoryItemCategory,
  ResourceRarity,
  StasisSpecimenMetadata,
} from '../types/universe';

export const STASIS_SPECIMEN_POD_ITEM_ID = 'stasis_specimen_pod' as const;
export const BIO_NUTRIENT_CONCENTRATE_ITEM_ID =
  'bio_nutrient_concentrate' as const;
export const PHEROMONE_LURE_ITEM_ID = 'pheromone_lure' as const;

export const HOSTILE_CAPTURE_HULL_THRESHOLD = 0.25;
export const CONTAINMENT_CLOSE_RANGE = 290;
export const CONTAINMENT_WEAKEN_SHIELD_DPS = 54;
export const CONTAINMENT_WEAKEN_HULL_DPS = 36;

export interface XenobiologySpecialItemDef {
  id: string;
  name: string;
  shortCode: string;
  category: InventoryItemCategory;
  rarity: ResourceRarity;
  unitVolume: number;
  maxStackSize: number;
  accentColor: string;
  description: string;
}

export type StasisPodItemDef = XenobiologySpecialItemDef;

export const STASIS_SPECIMEN_POD_ITEM_DEF: StasisPodItemDef = {
  id: STASIS_SPECIMEN_POD_ITEM_ID,
  name: 'Stasis Specimen Pod',
  shortCode: 'Stasis',
  category: 'XENOBIOLOGY',
  rarity: 'EXOTIC',
  unitVolume: 4.0,
  maxStackSize: 1,
  accentColor: '#2DD4BF',
  description:
    'Pressurized cryogenic stasis canister containing a live captured spaceborne organism. Preserves species taxonomy, color morph, temperament, and scale telemetry.',
};

export const BIO_NUTRIENT_CONCENTRATE_ITEM_DEF: XenobiologySpecialItemDef = {
  id: BIO_NUTRIENT_CONCENTRATE_ITEM_ID,
  name: 'Bio-Nutrient Concentrate',
  shortCode: 'Bio-Nutr',
  category: 'XENOBIOLOGY',
  rarity: 'RARE',
  unitVolume: 0.8,
  maxStackSize: 20,
  accentColor: '#34D399',
  description:
    'Hyper-dense xenobiology nutrient emulsion synthesized from harvested bio-compounds. Restores full Satiation & Vitality and grants a major Bond boost to any housed Terrarium specimen.',
};

export const PHEROMONE_LURE_ITEM_DEF: XenobiologySpecialItemDef = {
  id: PHEROMONE_LURE_ITEM_ID,
  name: 'Pheromone Stasis Lure',
  shortCode: 'Bio-Lure',
  category: 'XENOBIOLOGY',
  rarity: 'EXOTIC',
  unitVolume: 1.0,
  maxStackSize: 10,
  accentColor: '#E879F9',
  description:
    'Deployable resonant xenobiology pheromone canister. Activate from Ship Cargo to attract nearby spaceborne wildlife and significantly boost rare & apex color-morph encounter odds for 3 minutes.',
};

export interface BioSpeciesProfile {
  species: BioSpeciesKind;
  name: string;
  temperament: BioTemperament;
  sizeClass: BioSizeClass;
  captureDurationSec: number;
  captureHitRadius: number;
}

export const BIO_SPECIES_PROFILES: Readonly<
  Record<BioSpeciesKind, BioSpeciesProfile>
> = {
  VOID_LEVIATHAN: {
    species: 'VOID_LEVIATHAN',
    name: 'Void Leviathan',
    temperament: 'DOCILE',
    sizeClass: 'COLOSSAL',
    captureDurationSec: 4.2,
    captureHitRadius: 72,
  },
  CORONA_MANTA: {
    species: 'CORONA_MANTA',
    name: 'Corona Manta',
    temperament: 'DOCILE',
    sizeClass: 'MEDIUM',
    captureDurationSec: 2.5,
    captureHitRadius: 42,
  },
  ASTEROID_SWARMER: {
    species: 'ASTEROID_SWARMER',
    name: 'Asteroid Swarmer',
    temperament: 'TERRITORIAL',
    sizeClass: 'SWARMER',
    captureDurationSec: 1.8,
    captureHitRadius: 54,
  },
  AETHER_JELLY: {
    species: 'AETHER_JELLY',
    name: 'Aether Jelly',
    temperament: 'DOCILE',
    sizeClass: 'MEDIUM',
    captureDurationSec: 2.5,
    captureHitRadius: 42,
  },
  GLACIAL_NAUTILUS: {
    species: 'GLACIAL_NAUTILUS',
    name: 'Glacial Nautilus',
    temperament: 'DOCILE',
    sizeClass: 'SMALL',
    captureDurationSec: 2.0,
    captureHitRadius: 34,
  },
  PRISM_STRIDER: {
    species: 'PRISM_STRIDER',
    name: 'Prism Strider',
    temperament: 'DOCILE',
    sizeClass: 'LARGE',
    captureDurationSec: 3.2,
    captureHitRadius: 58,
  },
  SOLAR_DRIFTER: {
    species: 'SOLAR_DRIFTER',
    name: 'Solar Drifter',
    temperament: 'DOCILE',
    sizeClass: 'SMALL',
    captureDurationSec: 2.0,
    captureHitRadius: 34,
  },
};

export interface HostileFaunaProfile {
  archetypeId: HostileArchetypeId;
  name: string;
  temperament: BioTemperament;
  sizeClass: BioSizeClass;
  captureDurationSec: number;
}

export const HOSTILE_FAUNA_PROFILES: Readonly<
  Partial<Record<HostileArchetypeId, HostileFaunaProfile>>
> = {
  VOID_MITE: {
    archetypeId: 'VOID_MITE',
    name: 'Void Mite',
    temperament: 'TERRITORIAL',
    sizeClass: 'SWARMER',
    captureDurationSec: 1.6,
  },
  PLASMA_WASP: {
    archetypeId: 'PLASMA_WASP',
    name: 'Plasma Wasp',
    temperament: 'TERRITORIAL',
    sizeClass: 'SMALL',
    captureDurationSec: 2.0,
  },
  CRAG_LEECH: {
    archetypeId: 'CRAG_LEECH',
    name: 'Ore Leech',
    temperament: 'TERRITORIAL',
    sizeClass: 'MEDIUM',
    captureDurationSec: 2.5,
  },
  RIFT_STALKER: {
    archetypeId: 'RIFT_STALKER',
    name: 'Rift Stalker',
    temperament: 'TERRITORIAL',
    sizeClass: 'MEDIUM',
    captureDurationSec: 2.6,
  },
  SPORE_MEDUSA: {
    archetypeId: 'SPORE_MEDUSA',
    name: 'Spore Medusa',
    temperament: 'TERRITORIAL',
    sizeClass: 'LARGE',
    captureDurationSec: 3.2,
  },
  ABYSSAL_HYDRA: {
    archetypeId: 'ABYSSAL_HYDRA',
    name: 'Abyssal Hydra',
    temperament: 'APEX_HOSTILE',
    sizeClass: 'LARGE',
    captureDurationSec: 3.6,
  },
  SOLAR_BEHEMOTH: {
    archetypeId: 'SOLAR_BEHEMOTH',
    name: 'Solar Behemoth',
    temperament: 'APEX_HOSTILE',
    sizeClass: 'COLOSSAL',
    captureDurationSec: 4.4,
  },
};

export const VALID_BIO_TEMPERAMENTS = new Set<BioTemperament>([
  'DOCILE',
  'TERRITORIAL',
  'APEX_HOSTILE',
]);

export const VALID_BIO_SIZE_CLASSES = new Set<BioSizeClass>([
  'SWARMER',
  'SMALL',
  'MEDIUM',
  'LARGE',
  'COLOSSAL',
]);

export const VALID_BIO_VARIANT_RARITIES = new Set<BioVariantRarity>([
  'COMMON',
  'UNCOMMON',
  'RARE',
  'APEX',
]);

export function formatBioTemperament(temperament: BioTemperament): string {
  switch (temperament) {
    case 'DOCILE':
      return 'Docile';
    case 'TERRITORIAL':
      return 'Territorial';
    case 'APEX_HOSTILE':
      return 'Apex Hostile';
  }
}

export function getBioTemperamentAccent(temperament: BioTemperament): string {
  switch (temperament) {
    case 'DOCILE':
      return '#34D399';
    case 'TERRITORIAL':
      return '#FBBF24';
    case 'APEX_HOSTILE':
      return '#FB7185';
  }
}

export function formatBioSizeClass(sizeClass: BioSizeClass): string {
  switch (sizeClass) {
    case 'SWARMER':
      return 'Swarmer';
    case 'SMALL':
      return 'Small';
    case 'MEDIUM':
      return 'Medium';
    case 'LARGE':
      return 'Large';
    case 'COLOSSAL':
      return 'Colossal';
  }
}

export function formatBioVariantRarity(rarity: BioVariantRarity): string {
  switch (rarity) {
    case 'COMMON':
      return 'Standard';
    case 'UNCOMMON':
      return 'Uncommon';
    case 'RARE':
      return 'Rare';
    case 'APEX':
      return 'Apex Morph';
  }
}

export function getContainmentDurationForSize(sizeClass: BioSizeClass): number {
  switch (sizeClass) {
    case 'SWARMER':
      return 1.6;
    case 'SMALL':
      return 2.0;
    case 'MEDIUM':
      return 2.6;
    case 'LARGE':
      return 3.4;
    case 'COLOSSAL':
      return 4.4;
  }
}

export function isHostileFaunaArchetype(
  archetypeId: HostileArchetypeId,
): boolean {
  return Boolean(HOSTILE_FAUNA_PROFILES[archetypeId]);
}

export function getBioSpeciesProfile(
  species: BioSpeciesKind,
): BioSpeciesProfile {
  return BIO_SPECIES_PROFILES[species];
}

export function getHostileFaunaProfile(
  archetypeId: HostileArchetypeId,
): HostileFaunaProfile | null {
  return HOSTILE_FAUNA_PROFILES[archetypeId] ?? null;
}

export function getSpecimenLockKey(specimenId: string): string {
  return `specimen:${specimenId}`;
}

export const SPECIMEN_BEHAVIOR_LORE: Readonly<Record<string, string>> = {
  VOID_LEVIATHAN:
    'Ancient abyssal filter-feeders that surf gravitic slipstreams, shedding resonant spores along quiet orbital lanes.',
  CORONA_MANTA:
    'Photovoltaic wing-membranes drink solar wind directly; thrives when bathed in clean hydrogen plasma streams.',
  ASTEROID_SWARMER:
    'Cooperative lithovore hive-drifters that cement ore shavings into iridescent mineral nests.',
  AETHER_JELLY:
    'Translucent bio-capacitors drifting through nebula ionization layers; discharges soft cyan pulses when startled.',
  GLACIAL_NAUTILUS:
    'Cryogenic shell-dwellers adapted to outer icy rings, metabolizing frozen volatiles into buoyant frost-gas.',
  PRISM_STRIDER:
    'Graceful refractive gliders that bend starlight across crystalline sails to signal mates across deep space.',
  SOLAR_DRIFTER:
    'Compact heliophile drifters that unfurl gilded solar sails near bright stellar coronas.',
  VOID_MITE:
    'Hyper-agile metallic scavengers that swarm derelicts and belts, nibbling ferrite hulls in darting packs.',
  PLASMA_WASP:
    'Fast-striking coronal stingers that metabolize ionized hydrogen into crackling bio-plasma arcs.',
  CRAG_LEECH:
    'Armored mineral parasites that latch onto rich asteroid veins and defend their claim with scatter spines.',
  RIFT_STALKER:
    'Ambush hunters that phase along dark dust lanes before lunging with razor-edged dorsal fins.',
  SPORE_MEDUSA:
    'Large territorial bio-electric drifters capable of pulsing dense spore clouds when cornered.',
  ABYSSAL_HYDRA:
    'Multi-fronded deep-void apex predator that coordinates pulsing tendrils to corral prey in dark rifts.',
  SOLAR_BEHEMOTH:
    'Towering colossal apex organism forged in stellar coronas; its bio-furnace radiates intense golden plasma.',
};

export function getSpecimenBehaviorLore(speciesId: string): string {
  return (
    SPECIMEN_BEHAVIOR_LORE[speciesId] ??
    'Cataloged spaceborne organism stabilized inside cryogenic containment.'
  );
}

export function sanitizeSpecimenNickname(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 28);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function formatStasisSpecimenTitle(
  specimen: Pick<
    StasisSpecimenMetadata,
    'speciesName' | 'colorMorphLabel' | 'variantRarity'
  >,
): string {
  const prefix = specimen.variantRarity === 'APEX' ? '★ ' : '';
  return `${prefix}${specimen.colorMorphLabel} ${specimen.speciesName}`;
}

export function formatSpecimenDisplayName(
  specimen: Pick<
    StasisSpecimenMetadata,
    'speciesName' | 'colorMorphLabel' | 'variantRarity' | 'nickname'
  >,
): string {
  const cleanNick = sanitizeSpecimenNickname(specimen.nickname);
  if (cleanNick) return cleanNick;
  return formatStasisSpecimenTitle(specimen);
}

export function sanitizeStasisSpecimenMetadata(
  raw: unknown,
): StasisSpecimenMetadata | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const rec = raw as Record<string, unknown>;
  const specimenId =
    typeof rec.specimenId === 'string' && rec.specimenId.trim().length > 0
      ? rec.specimenId.trim().slice(0, 96)
      : null;
  const speciesId =
    typeof rec.speciesId === 'string' && rec.speciesId.trim().length > 0
      ? rec.speciesId.trim().slice(0, 64)
      : null;
  const speciesName =
    typeof rec.speciesName === 'string' && rec.speciesName.trim().length > 0
      ? rec.speciesName.trim().slice(0, 80)
      : null;
  const category =
    rec.category === 'DOCILE_ECOLOGY' || rec.category === 'HOSTILE_FAUNA'
      ? rec.category
      : null;
  const temperament =
    typeof rec.temperament === 'string' &&
    VALID_BIO_TEMPERAMENTS.has(rec.temperament as BioTemperament)
      ? (rec.temperament as BioTemperament)
      : null;
  const sizeClass =
    typeof rec.sizeClass === 'string' &&
    VALID_BIO_SIZE_CLASSES.has(rec.sizeClass as BioSizeClass)
      ? (rec.sizeClass as BioSizeClass)
      : null;
  const colorMorphId =
    typeof rec.colorMorphId === 'string' && rec.colorMorphId.trim().length > 0
      ? rec.colorMorphId.trim().slice(0, 64)
      : 'STANDARD';
  const colorMorphLabel =
    typeof rec.colorMorphLabel === 'string' &&
    rec.colorMorphLabel.trim().length > 0
      ? rec.colorMorphLabel.trim().slice(0, 48)
      : 'Standard';
  const variantRarity =
    typeof rec.variantRarity === 'string' &&
    VALID_BIO_VARIANT_RARITIES.has(rec.variantRarity as BioVariantRarity)
      ? (rec.variantRarity as BioVariantRarity)
      : 'COMMON';
  const accentColor =
    typeof rec.accentColor === 'string' &&
    /^#[0-9a-fA-F]{3,8}$/.test(rec.accentColor.trim())
      ? rec.accentColor.trim()
      : '#2DD4BF';
  const capturedAtWorldTime =
    typeof rec.capturedAtWorldTime === 'number' &&
    Number.isFinite(rec.capturedAtWorldTime)
      ? Math.max(0, rec.capturedAtWorldTime)
      : 0;
  const capturedSectorKey =
    typeof rec.capturedSectorKey === 'string' &&
    rec.capturedSectorKey.trim().length > 0
      ? rec.capturedSectorKey.trim().slice(0, 32)
      : '16,16';
  const capturedSectorName =
    typeof rec.capturedSectorName === 'string' &&
    rec.capturedSectorName.trim().length > 0
      ? rec.capturedSectorName.trim().slice(0, 80)
      : 'Frontier Sector';
  const nickname = sanitizeSpecimenNickname(rec.nickname);

  if (
    !specimenId ||
    !speciesId ||
    !speciesName ||
    !category ||
    !temperament ||
    !sizeClass
  ) {
    return null;
  }

  return {
    specimenId,
    speciesId,
    speciesName,
    category,
    temperament,
    sizeClass,
    colorMorphId,
    colorMorphLabel,
    variantRarity,
    accentColor,
    capturedAtWorldTime,
    capturedSectorKey,
    capturedSectorName,
    ...(nickname ? { nickname } : {}),
  };
}

export function sanitizeStoredSpecimens(
  raw: unknown,
): StasisSpecimenMetadata[] {
  if (!Array.isArray(raw)) return [];
  const out: StasisSpecimenMetadata[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const clean = sanitizeStasisSpecimenMetadata(item);
    if (!clean || seen.has(clean.specimenId)) continue;
    seen.add(clean.specimenId);
    out.push(clean);
  }
  return out;
}
