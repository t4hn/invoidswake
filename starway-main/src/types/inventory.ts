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
  | 'aether_gel';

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
  | 'SALVAGE'
  | 'SHIP_MODULE';

export interface CargoSlotStack {
  itemId: string;
  quantity: number;
}

export type WarehouseInventory = Record<string, number>;
