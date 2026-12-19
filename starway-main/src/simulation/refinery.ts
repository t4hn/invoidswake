import {
  CargoSlotStack,
  RefinedMaterialId,
  ResourceId,
  ResourceRarity,
  UniverseState,
  WarehouseInventory,
} from '../types/universe';
import { getActiveOwnedShip } from './ships';

export interface RefinedMaterialDefinition {
  id: RefinedMaterialId;
  name: string;
  shortCode: string;
  category: 'REFINED_MATERIAL';
  rarity: ResourceRarity;
  unitVolume: number;
  maxStackSize: number;
  accentColor: string;
  description: string;
}

export interface RefineryInputCost {
  itemId: ResourceId | RefinedMaterialId;
  quantity: number;
}

export type RefineryRecipeGroup = 'INDUSTRIAL' | 'ENERGY_EXOTIC' | 'XENOBIO';

export interface RefineryRecipe {
  id: string;
  name: string;
  group: RefineryRecipeGroup;
  outputItemId: RefinedMaterialId;
  outputQuantity: number;
  inputs: readonly RefineryInputCost[];
  summary: string;
}

export interface RefineBatchResult {
  nextState: UniverseState;
  refined: boolean;
  batchesCompleted: number;
  outputItemId: RefinedMaterialId;
  outputQuantity: number;
}

export const REFINED_MATERIAL_REGISTRY: Readonly<
  Record<RefinedMaterialId, RefinedMaterialDefinition>
> = {
  structural_plating: {
    id: 'structural_plating',
    name: 'Structural Plating',
    shortCode: 'SP',
    category: 'REFINED_MATERIAL',
    rarity: 'COMMON',
    unitVolume: 1.4,
    maxStackSize: 60,
    accentColor: '#94A3B8',
    description:
      'Smelted iron-aluminium hull plates pressed for ship armor, cargo frames, and bulkhead reinforcement.',
  },
  conduit_coil: {
    id: 'conduit_coil',
    name: 'Conduit Coil',
    shortCode: 'CC',
    category: 'REFINED_MATERIAL',
    rarity: 'COMMON',
    unitVolume: 1.2,
    maxStackSize: 60,
    accentColor: '#F97316',
    description:
      'High-conductivity copper-nickel power windings for shield emitters, thrusters, and beam optics.',
  },
  cryo_coolant: {
    id: 'cryo_coolant',
    name: 'Cryo-Coolant Cell',
    shortCode: 'CR',
    category: 'REFINED_MATERIAL',
    rarity: 'UNCOMMON',
    unitVolume: 1.3,
    maxStackSize: 50,
    accentColor: '#38BDF8',
    description:
      'Pressurized volatile-ice thermal sink used to cool overclocked thrusters, lasers, and sensor arrays.',
  },
  reinforced_alloy: {
    id: 'reinforced_alloy',
    name: 'Reinforced Alloy',
    shortCode: 'RA',
    category: 'REFINED_MATERIAL',
    rarity: 'UNCOMMON',
    unitVolume: 1.6,
    maxStackSize: 50,
    accentColor: '#7DD3FC',
    description:
      'High-tensile titanium-nickel aerospace composite engineered for heavy hull plating and drive nacelles.',
  },
  avionics_core: {
    id: 'avionics_core',
    name: 'Avionics Core',
    shortCode: 'AV',
    category: 'REFINED_MATERIAL',
    rarity: 'RARE',
    unitVolume: 1.5,
    maxStackSize: 40,
    accentColor: '#FACC15',
    description:
      'Precision gold-platinum telemetry processor driving deep-space radar dishes and articulated mining gimbals.',
  },
  flux_cell: {
    id: 'flux_cell',
    name: 'Flux Reactor Cell',
    shortCode: 'FX',
    category: 'REFINED_MATERIAL',
    rarity: 'RARE',
    unitVolume: 1.8,
    maxStackSize: 40,
    accentColor: '#A3E635',
    description:
      'Compact fissile-plasma power cell enriched with hydrogen and helium for high-output shields and engines.',
  },
  quantum_matrix: {
    id: 'quantum_matrix',
    name: 'Quantum Matrix',
    shortCode: 'QM',
    category: 'REFINED_MATERIAL',
    rarity: 'EXOTIC',
    unitVolume: 2.0,
    maxStackSize: 30,
    accentColor: '#C084FC',
    description:
      'Phase-locked exotic crystal lattice suspended in void matter for top-tier ship systems.',
  },
  bio_catalyst: {
    id: 'bio_catalyst',
    name: 'Bio-Resonant Catalyst',
    shortCode: 'BC',
    category: 'REFINED_MATERIAL',
    rarity: 'EXOTIC',
    unitVolume: 1.6,
    maxStackSize: 30,
    accentColor: '#2DD4BF',
    description:
      'Stabilized xenobiological compound distilled from spaceborne life specimens for adaptive hull & sensor tech.',
  },
};

export const REFINERY_RECIPES: readonly RefineryRecipe[] = [
  // --- INDUSTRIAL ALLOYS & COMPONENTS ---
  {
    id: 'refine-structural-plating',
    name: 'Structural Plating',
    group: 'INDUSTRIAL',
    outputItemId: 'structural_plating',
    outputQuantity: 1,
    inputs: [
      { itemId: 'iron_ore', quantity: 4 },
      { itemId: 'aluminium_ore', quantity: 2 },
    ],
    summary: 'Foundational hull armor and cargo bay framing.',
  },
  {
    id: 'refine-conduit-coil',
    name: 'Conduit Coil',
    group: 'INDUSTRIAL',
    outputItemId: 'conduit_coil',
    outputQuantity: 1,
    inputs: [
      { itemId: 'copper_ore', quantity: 4 },
      { itemId: 'nickel_ore', quantity: 2 },
    ],
    summary: 'Conductive power relays for shields, drives, and sensors.',
  },
  {
    id: 'refine-cryo-coolant',
    name: 'Cryo-Coolant Cell',
    group: 'INDUSTRIAL',
    outputItemId: 'cryo_coolant',
    outputQuantity: 1,
    inputs: [
      { itemId: 'water_ice', quantity: 3 },
      { itemId: 'ammonia_ice', quantity: 2 },
      { itemId: 'methane_ice', quantity: 2 },
    ],
    summary: 'Thermal regulation cells for high-output thrusters and lasers.',
  },
  {
    id: 'refine-reinforced-alloy',
    name: 'Reinforced Alloy',
    group: 'INDUSTRIAL',
    outputItemId: 'reinforced_alloy',
    outputQuantity: 1,
    inputs: [
      { itemId: 'titanium_ore', quantity: 3 },
      { itemId: 'nickel_ore', quantity: 3 },
      { itemId: 'iron_ore', quantity: 2 },
    ],
    summary: 'Aerospace-grade composite for Mk II–III hulls, drives, and bays.',
  },
  {
    id: 'refine-avionics-core',
    name: 'Avionics Core',
    group: 'INDUSTRIAL',
    outputItemId: 'avionics_core',
    outputQuantity: 1,
    inputs: [
      { itemId: 'gold_ore', quantity: 2 },
      { itemId: 'platinum_ore', quantity: 2 },
      { itemId: 'copper_ore', quantity: 2 },
    ],
    summary: 'Precision telemetry processors for sensors and mining rigs.',
  },

  // --- ENERGY & EXOTIC PROCESSING ---
  {
    id: 'refine-flux-cell',
    name: 'Flux Reactor Cell',
    group: 'ENERGY_EXOTIC',
    outputItemId: 'flux_cell',
    outputQuantity: 1,
    inputs: [
      { itemId: 'uranium_ore', quantity: 2 },
      { itemId: 'hydrogen', quantity: 3 },
      { itemId: 'helium', quantity: 3 },
    ],
    summary: 'High-yield reactor cells powering advanced shields and drives.',
  },
  {
    id: 'refine-quantum-matrix',
    name: 'Quantum Matrix',
    group: 'ENERGY_EXOTIC',
    outputItemId: 'quantum_matrix',
    outputQuantity: 1,
    inputs: [
      { itemId: 'quantum_crystal', quantity: 2 },
      { itemId: 'void_matter', quantity: 1 },
      { itemId: 'gold_ore', quantity: 2 },
    ],
    summary: 'Exotic phase-locked matrix required for Mk III ship systems.',
  },

  // --- XENOBIOLOGY SYNTHESIS (any spaceborne species can synthesize Bio-Resonant Catalyst) ---
  {
    id: 'refine-bio-leviathan',
    name: 'Bio-Catalyst (Leviathan Spores)',
    group: 'XENOBIO',
    outputItemId: 'bio_catalyst',
    outputQuantity: 1,
    inputs: [
      { itemId: 'leviathan_spores', quantity: 2 },
      { itemId: 'water_ice', quantity: 2 },
    ],
    summary: 'Distill Void Leviathan spores into Bio-Resonant Catalyst.',
  },
  {
    id: 'refine-bio-manta',
    name: 'Bio-Catalyst (Manta Scale)',
    group: 'XENOBIO',
    outputItemId: 'bio_catalyst',
    outputQuantity: 1,
    inputs: [
      { itemId: 'manta_scale', quantity: 2 },
      { itemId: 'water_ice', quantity: 2 },
    ],
    summary: 'Distill Corona Manta scales into Bio-Resonant Catalyst.',
  },
  {
    id: 'refine-bio-swarmer',
    name: 'Bio-Catalyst (Hive Resin)',
    group: 'XENOBIO',
    outputItemId: 'bio_catalyst',
    outputQuantity: 1,
    inputs: [
      { itemId: 'hive_resin', quantity: 2 },
      { itemId: 'water_ice', quantity: 2 },
    ],
    summary: 'Distill Asteroid Swarmer resin into Bio-Resonant Catalyst.',
  },
  {
    id: 'refine-bio-jelly',
    name: 'Bio-Catalyst (Aether Gel)',
    group: 'XENOBIO',
    outputItemId: 'bio_catalyst',
    outputQuantity: 1,
    inputs: [
      { itemId: 'aether_gel', quantity: 2 },
      { itemId: 'water_ice', quantity: 2 },
    ],
    summary: 'Distill Aether Jelly filaments into Bio-Resonant Catalyst.',
  },
];

export function isValidRefinedMaterialId(
  value: unknown,
): value is RefinedMaterialId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(REFINED_MATERIAL_REGISTRY, value)
  );
}

export function getRefinedMaterialDef(
  id: RefinedMaterialId,
): RefinedMaterialDefinition {
  return REFINED_MATERIAL_REGISTRY[id];
}

export function getRefineryRecipeById(recipeId: string): RefineryRecipe | null {
  return REFINERY_RECIPES.find((r) => r.id === recipeId) ?? null;
}

/**
 * Total available quantity of an item across the Outpost Warehouse
 * plus the currently active docked ship's cargo hold.
 */
export function getAvailableStationItemCount(
  state: UniverseState,
  itemId: string,
): number {
  const warehouseQty = Math.max(
    0,
    Math.floor(state.outpostWarehouse[itemId] ?? 0),
  );
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  let shipQty = 0;
  for (const slot of activeShip.cargo) {
    if (slot.itemId === itemId) {
      shipQty += slot.quantity;
    }
  }
  return warehouseQty + shipQty;
}

/**
 * Maximum whole batches of `recipe` currently affordable using Outpost Warehouse + active ship hold.
 */
export function getMaxRefinableBatches(
  state: UniverseState,
  recipe: RefineryRecipe,
): number {
  if (!state.ship.isDocked) return 0;
  if (recipe.inputs.length === 0) return 0;
  let maxBatches = Infinity;
  for (const input of recipe.inputs) {
    if (input.quantity <= 0) continue;
    const avail = getAvailableStationItemCount(state, input.itemId);
    const possible = Math.floor(avail / input.quantity);
    if (possible < maxBatches) {
      maxBatches = possible;
    }
  }
  return Number.isFinite(maxBatches) ? Math.max(0, maxBatches) : 0;
}

export function canRefineRecipe(
  state: UniverseState,
  recipeId: string,
  batches = 1,
): boolean {
  const recipe = getRefineryRecipeById(recipeId);
  if (!recipe) return false;
  const requested = Math.max(1, Math.floor(batches));
  return getMaxRefinableBatches(state, recipe) >= requested;
}

/**
 * Deducts a list of item costs from Outpost Warehouse first, spilling into the active
 * docked ship's cargo hold if needed. Returns updated warehouse and hangarShips.
 * Assumes caller has already verified affordability.
 */
export function deductStationResources(
  state: UniverseState,
  costs: readonly { itemId: string; quantity: number }[],
): {
  nextWarehouse: WarehouseInventory;
  nextHangarShips: UniverseState['hangarShips'];
} {
  const nextWarehouse: WarehouseInventory = { ...state.outpostWarehouse };
  const activeShipIndex = state.hangarShips.findIndex(
    (s) => s.id === state.activeShipId,
  );
  let nextActiveCargo: CargoSlotStack[] =
    activeShipIndex >= 0
      ? state.hangarShips[activeShipIndex].cargo.map((slot) => ({ ...slot }))
      : [];

  for (const cost of costs) {
    let remaining = Math.max(0, Math.floor(cost.quantity));
    if (remaining <= 0) continue;

    const inWarehouse = Math.max(
      0,
      Math.floor(nextWarehouse[cost.itemId] ?? 0),
    );
    if (inWarehouse > 0) {
      const takeWarehouse = Math.min(inWarehouse, remaining);
      const left = inWarehouse - takeWarehouse;
      if (left > 0) {
        nextWarehouse[cost.itemId] = left;
      } else {
        delete nextWarehouse[cost.itemId];
      }
      remaining -= takeWarehouse;
    }

    if (remaining > 0 && nextActiveCargo.length > 0) {
      const updatedCargo: CargoSlotStack[] = [];
      for (const slot of nextActiveCargo) {
        if (slot.itemId === cost.itemId && remaining > 0) {
          const takeSlot = Math.min(slot.quantity, remaining);
          remaining -= takeSlot;
          const left = slot.quantity - takeSlot;
          if (left > 0) {
            updatedCargo.push({ ...slot, quantity: left });
          }
        } else {
          updatedCargo.push(slot);
        }
      }
      nextActiveCargo = updatedCargo;
    }
  }

  const nextHangarShips = state.hangarShips.map((ship, idx) =>
    idx === activeShipIndex ? { ...ship, cargo: nextActiveCargo } : ship,
  );

  return { nextWarehouse, nextHangarShips };
}

/**
 * Executes instant batch refining while docked at the Home Outpost.
 * Pulls inputs from Warehouse first (then active ship hold) and deposits
 * refined output directly into the Outpost Warehouse.
 */
export function refineMaterial(
  state: UniverseState,
  recipeId: string,
  requestedBatches = 1,
): RefineBatchResult {
  const recipe = getRefineryRecipeById(recipeId);
  if (!recipe || !state.ship.isDocked) {
    return {
      nextState: state,
      refined: false,
      batchesCompleted: 0,
      outputItemId: recipe?.outputItemId ?? 'structural_plating',
      outputQuantity: 0,
    };
  }

  const maxBatches = getMaxRefinableBatches(state, recipe);
  const batches = Math.min(
    maxBatches,
    Math.max(1, Math.floor(requestedBatches)),
  );
  if (batches <= 0) {
    return {
      nextState: state,
      refined: false,
      batchesCompleted: 0,
      outputItemId: recipe.outputItemId,
      outputQuantity: 0,
    };
  }

  const scaledCosts = recipe.inputs.map((inp) => ({
    itemId: inp.itemId,
    quantity: inp.quantity * batches,
  }));

  const { nextWarehouse, nextHangarShips } = deductStationResources(
    state,
    scaledCosts,
  );

  const outputQty = recipe.outputQuantity * batches;
  nextWarehouse[recipe.outputItemId] = Math.min(
    9999999,
    (nextWarehouse[recipe.outputItemId] ?? 0) + outputQty,
  );

  return {
    nextState: {
      ...state,
      hangarShips: nextHangarShips,
      outpostWarehouse: nextWarehouse,
    },
    refined: true,
    batchesCompleted: batches,
    outputItemId: recipe.outputItemId,
    outputQuantity: outputQty,
  };
}
