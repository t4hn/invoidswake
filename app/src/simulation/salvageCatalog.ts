import {
  DeepSpacePoiData,
  DeepSpacePoiKind,
  RefinedMaterialId,
  ResourceRarity,
  SalvageHazardKind,
  SalvageItemId,
  SalvagePoiKind,
  SalvagePoiResolution,
} from '../types/universe';
import { hashStringToSeed, SeededRng } from './prng';

export interface SalvageItemDefinition {
  id: SalvageItemId;
  name: string;
  shortCode: string;
  category: 'SALVAGE';
  rarity: ResourceRarity;
  unitVolume: number;
  maxStackSize: number;
  accentColor: string;
  description: string;
}

export interface SalvageLootEntry {
  itemId: SalvageItemId | RefinedMaterialId;
  quantity: number;
}

export const SALVAGE_CYCLE_DURATION = 2.4;
export const SALVAGE_TETHER_EXTRA_RANGE = 165;
export const SALVAGE_FUSE_IGNITION_PROGRESS = 0.08;
export const SALVAGE_BLAST_EFFECT_DURATION = 1.05;

export const SALVAGE_ITEM_REGISTRY: Readonly<
  Record<SalvageItemId, SalvageItemDefinition>
> = {
  hull_scrap: {
    id: 'hull_scrap',
    name: 'Hull Scrap',
    shortCode: 'HS',
    category: 'SALVAGE',
    rarity: 'COMMON',
    unitVolume: 1.2,
    maxStackSize: 50,
    accentColor: '#94A3B8',
    description:
      'Sheared alloy hull plates and bulkhead ribs recovered from drifting wrecks. Reprocess in the Refinery into Structural Plating or Reinforced Alloy.',
  },
  damaged_avionics: {
    id: 'damaged_avionics',
    name: 'Damaged Avionics',
    shortCode: 'DA',
    category: 'SALVAGE',
    rarity: 'UNCOMMON',
    unitVolume: 1.0,
    maxStackSize: 40,
    accentColor: '#38BDF8',
    description:
      'Scorched telemetry arrays, gyro stabilizers, and copper-gold harnesses stripped from derelict probes. Reprocess into Conduit Coils or Avionics Cores.',
  },
  fused_power_core: {
    id: 'fused_power_core',
    name: 'Fused Power Core',
    shortCode: 'FC',
    category: 'SALVAGE',
    rarity: 'RARE',
    unitVolume: 1.5,
    maxStackSize: 30,
    accentColor: '#F59E0B',
    description:
      'Partially stabilized micro-fusion capacitor cell pulled from deep-space wrecks and caches. Reprocess into Flux Reactor Cells or high-tier alloys.',
  },
  encrypted_black_box: {
    id: 'encrypted_black_box',
    name: 'Encrypted Black Box',
    shortCode: 'BB',
    category: 'SALVAGE',
    rarity: 'EXOTIC',
    unitVolume: 1.1,
    maxStackSize: 20,
    accentColor: '#C084FC',
    description:
      'Hardened quantum-crystalline flight recorder and encrypted cache core. Reprocess in the Refinery into Quantum Matrices.',
  },
  gate_core: {
    id: 'gate_core',
    name: 'Gate Core',
    shortCode: 'GC',
    category: 'SALVAGE',
    rarity: 'EXOTIC',
    unitVolume: 1.5,
    maxStackSize: 10,
    accentColor: '#38BDF8',
    description:
      'Rare ancient hyper-spatial capacitor salvaged from a Fallen Voidgate Wreck. Recover 5 Gate Cores to unlock Voidgate construction milestones.',
  },
  voidgate_kit: {
    id: 'voidgate_kit',
    name: 'Deployable Voidgate Kit',
    shortCode: 'VG',
    category: 'SALVAGE',
    rarity: 'EXOTIC',
    unitVolume: 4.0,
    maxStackSize: 5,
    accentColor: '#A78BFA',
    description:
      'Prefabricated hyper-spatial stargate assembly. Deploy from Ship Cargo in any frontier sector to establish a permanent, awakened Voidgate relay.',
  },
};

export function isValidSalvageItemId(value: unknown): value is SalvageItemId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(SALVAGE_ITEM_REGISTRY, value)
  );
}

export function getSalvageItemDef(id: SalvageItemId): SalvageItemDefinition {
  return SALVAGE_ITEM_REGISTRY[id];
}

export function isSalvagePoiKind(
  kind: DeepSpacePoiKind,
): kind is SalvagePoiKind {
  return (
    kind === 'SURVEY_PROBE' ||
    kind === 'DERELICT_WRECK' ||
    kind === 'SIGNAL_CACHE'
  );
}

export function isSalvagePoi(poi: DeepSpacePoiData): boolean {
  return isSalvagePoiKind(poi.kind);
}

export function getSalvagePoiStatus(
  salvageStates: Record<string, Record<string, SalvagePoiResolution>> | undefined,
  secKey: string,
  poiId: string,
): SalvagePoiResolution | null {
  return salvageStates?.[secKey]?.[poiId] ?? null;
}

export function getSalvageTetherRange(poi: DeepSpacePoiData): number {
  return Math.max(poi.radius + SALVAGE_TETHER_EXTRA_RANGE, 185);
}

export function formatSalvagePoiKindName(kind: SalvagePoiKind): string {
  switch (kind) {
    case 'SURVEY_PROBE':
      return 'Abandoned Survey Probe';
    case 'DERELICT_WRECK':
      return 'Derelict Wreck';
    case 'SIGNAL_CACHE':
      return 'Signal Cache';
  }
}

export function formatSalvagePoiShortLabel(kind: SalvagePoiKind): string {
  switch (kind) {
    case 'SURVEY_PROBE':
      return 'PROBE';
    case 'DERELICT_WRECK':
      return 'WRECK';
    case 'SIGNAL_CACHE':
      return 'CACHE';
  }
}

export function formatSalvageHazardLabel(hazard: SalvageHazardKind): string {
  switch (hazard) {
    case 'INTACT':
      return 'Intact';
    case 'UNSTABLE_CORE':
      return 'Unstable Core';
    case 'ARMED_SCUTTLE':
      return 'Armed Scuttle';
  }
}

export function isHazardousSalvage(
  hazard: SalvageHazardKind | undefined,
): hazard is Exclude<SalvageHazardKind, 'INTACT'> {
  return hazard === 'UNSTABLE_CORE' || hazard === 'ARMED_SCUTTLE';
}

/**
 * Deterministically computes the loot bundle contained inside an interactive salvage POI.
 * Volatile/booby-trapped POIs yield upgraded bonus parts and rare salvage to reward the risk.
 */
export function rollSalvageLoot(
  poi: DeepSpacePoiData,
  globalSeed: string,
): SalvageLootEntry[] {
  if (!isSalvagePoiKind(poi.kind)) return [];

  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::SALVAGE_LOOT::${poi.id}::${poi.seed}`),
  );
  const hazardous = isHazardousSalvage(poi.salvageHazard);
  const entries = new Map<SalvageItemId | RefinedMaterialId, number>();

  const add = (itemId: SalvageItemId | RefinedMaterialId, qty: number) => {
    if (qty <= 0) return;
    entries.set(itemId, (entries.get(itemId) ?? 0) + qty);
  };

  if (poi.kind === 'SURVEY_PROBE') {
    add('damaged_avionics', rng.int(2, 4));
    add('hull_scrap', rng.int(1, 3));
    if (hazardous) {
      add('fused_power_core', rng.int(1, 2));
      add('avionics_core', 1);
    } else if (rng.chance(0.45)) {
      add('conduit_coil', rng.int(1, 2));
    } else if (rng.chance(0.22)) {
      add('cryo_coolant', 1);
    }
  } else if (poi.kind === 'DERELICT_WRECK') {
    add('hull_scrap', rng.int(3, 6));
    add('damaged_avionics', rng.int(1, 3));
    add('fused_power_core', rng.int(1, 2));
    if (hazardous) {
      add('fused_power_core', 1);
      add(rng.chance(0.55) ? 'flux_cell' : 'reinforced_alloy', rng.int(1, 2));
    } else if (rng.chance(0.5)) {
      add(rng.chance(0.55) ? 'structural_plating' : 'reinforced_alloy', rng.int(1, 2));
    }
  } else {
    // SIGNAL_CACHE
    add('damaged_avionics', rng.int(2, 4));
    add('fused_power_core', rng.int(1, 2));
    add('encrypted_black_box', rng.int(1, 2));
    if (hazardous) {
      add('encrypted_black_box', 1);
      add(rng.chance(0.6) ? 'quantum_matrix' : 'flux_cell', 1);
    } else if (rng.chance(0.58)) {
      add(rng.chance(0.55) ? 'avionics_core' : 'flux_cell', 1);
    }
  }

  return Array.from(entries.entries()).map(([itemId, quantity]) => ({
    itemId,
    quantity,
  }));
}
