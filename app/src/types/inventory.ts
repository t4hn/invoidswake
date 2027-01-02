export type ResourceCategory =
  | 'RAW_ORE'
  | 'VOLATILE_GAS'
  | 'ICE'
  | 'EXOTIC_MATTER'
  | 'XENOBIOLOGY';

export type ResourceRarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EXOTIC';

export type ResourceId =
  | 'iron_ore'
  | 'copper_ore'
  | 'aluminium_ore'
  | 'nickel_ore'
  | 'titanium_ore'
  | 'gold_ore'
  | 'platinum_ore'
  | 'uranium_ore'
  | 'water_ice'
  | 'ammonia_ice'
  | 'methane_ice'
  | 'hydrogen'
  | 'helium'
  | 'quantum_crystal'
  | 'void_matter'
  | 'leviathan_spores'
  | 'manta_scale'
  | 'hive_resin'
  | 'aether_gel'
  | 'verdant_spores';

export type RefinedMaterialId =
  | 'structural_plating'
  | 'conduit_coil'
  | 'cryo_coolant'
  | 'cruise_fuel_cell'
  | 'overcharge_rounds'
  | 'reinforced_alloy'
  | 'avionics_core'
  | 'flux_cell'
  | 'quantum_matrix'
  | 'bio_catalyst';

export type SalvageItemId =
  | 'hull_scrap'
  | 'damaged_avionics'
  | 'fused_power_core'
  | 'encrypted_black_box'
  | 'gate_core'
  | 'voidgate_kit';

export type DepositRichness = 'TRACE' | 'MODERATE' | 'RICH';

export interface ResourceDefinition {
  id: ResourceId;
  name: string;
  shortCode: string;
  category: ResourceCategory;
  rarity: ResourceRarity;
  /** Cargo volume per unit in m³. */
  unitVolume: number;
  /** Maximum units per stack slot in a ship cargo bay. */
  maxStackSize: number;
  accentColor: string;
  description: string;
}

export interface ResourceDeposit {
  resourceId: ResourceId;
  richness: DepositRichness;
}

export type InventoryItemCategory =
  | ResourceCategory
  | 'REFINED_MATERIAL'
  | 'SALVAGE'
  | 'HYDROPONICS'
  | 'SHIP_MODULE';

import type { BioSizeClass, BioTemperament, BioVariantRarity } from './ecology';

export interface StasisSpecimenMetadata {
  specimenId: string;
  speciesId: string;
  speciesName: string;
  category: 'DOCILE_ECOLOGY' | 'HOSTILE_FAUNA';
  temperament: BioTemperament;
  sizeClass: BioSizeClass;
  colorMorphId: string;
  colorMorphLabel: string;
  variantRarity: BioVariantRarity;
  accentColor: string;
  capturedAtWorldTime: number;
  capturedSectorKey: string;
  capturedSectorName: string;
  /** Optional custom player-assigned nickname persisted across Terrarium, Cargo, Vault, and saves. */
  nickname?: string;
}

export interface CargoSlotStack {
  itemId: string;
  quantity: number;
  /** Optional per-specimen metadata for non-stackable Stasis Specimen Pods. */
  specimen?: StasisSpecimenMetadata;
}

export type WarehouseInventory = Record<string, number>;

export type RefineryOutputItemId = RefinedMaterialId | 'hull_scrap';

export interface RefineryJob {
  id: string;
  recipeId: string;
  outputItemId: RefineryOutputItemId;
  /** Units produced per completed batch. */
  outputPerBatch: number;
  /** Total batches queued in this processing job. */
  totalBatches: number;
  /** Batches already completed and deposited into the Outpost Warehouse. */
  completedBatches: number;
  /** Processing duration in seconds for a single batch. */
  durationPerBatch: number;
  /** Elapsed seconds on the currently active batch. */
  elapsedInBatch: number;
}
