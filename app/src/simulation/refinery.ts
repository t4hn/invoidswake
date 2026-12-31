import {
  CargoSlotStack,
  RefinedMaterialId,
  RefineryJob,
  RefineryOutputItemId,
  ResourceId,
  ResourceRarity,
  SalvageItemId,
  UniverseState,
  WarehouseInventory,
} from '../types/universe';
import { getLogbookMilestoneBonuses } from './logbook';
import { getSalvageItemDef, SalvageItemDefinition } from './salvageCatalog';
import { getActiveOwnedShip } from './ships';
import { getStationModifiers } from './stationModifiers';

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
  itemId: ResourceId | RefinedMaterialId | SalvageItemId;
  quantity: number;
}

export type RefineryRecipeGroup =
  | 'INDUSTRIAL'
  | 'ORDNANCE'
  | 'ENERGY_EXOTIC'
  | 'XENOBIO'
  | 'SALVAGE';

export interface RefineryRecipe {
  id: string;
  name: string;
  group: RefineryRecipeGroup;
  outputItemId: RefineryOutputItemId;
  outputQuantity: number;
  /** Processing duration in seconds per batch. */
  processDurationSeconds: number;
  inputs: readonly RefineryInputCost[];
  summary: string;
  /** Optional Logbook Survey Milestone ID required to unlock this special blueprint. */
  requiredMilestoneId?: string;
  /** Short badge label shown for milestone-unlocked blueprints. */
  blueprintBadge?: string;
}

export interface QueueRefineryJobResult {
  nextState: UniverseState;
  queued: boolean;
  batchesQueued: number;
  outputItemId: RefineryOutputItemId;
  outputQuantity: number;
  totalDurationSeconds: number;
}

export interface CancelRefineryJobResult {
  nextState: UniverseState;
  cancelled: boolean;
  refundedBatches: number;
  outputItemId: RefineryOutputItemId | null;
}

export interface TickRefineryResult {
  nextJobs: RefineryJob[];
  nextWarehouse: WarehouseInventory;
  completedBatchesCount: number;
  completedOutputs: Array<{
    outputItemId: RefineryOutputItemId;
    quantity: number;
  }>;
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
  cruise_fuel_cell: {
    id: 'cruise_fuel_cell',
    name: 'Cruise Fuel Cell',
    shortCode: 'FC',
    category: 'REFINED_MATERIAL',
    rarity: 'UNCOMMON',
    unitVolume: 0.8,
    maxStackSize: 50,
    accentColor: '#22D3EE',
    description:
      'High-density compressed hydrogen fuel cell engineered for sustained Cruise Drive travel. Restores +100 u of Cruise Fuel in flight.',
  },
  overcharge_rounds: {
    id: 'overcharge_rounds',
    name: 'Overcharge Rounds',
    shortCode: 'OR',
    category: 'REFINED_MATERIAL',
    rarity: 'UNCOMMON',
    unitVolume: 0.12,
    maxStackSize: 120,
    accentColor: '#FB923C',
    description:
      'High-energy alloy munitions fabricated from mined ores. Toggle Overcharge Mode in flight to fire boosted bolts (+40% damage, -35% heat); auto-reverts to unlimited standard fire when depleted.',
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
    processDurationSeconds: 5,
    inputs: [
      { itemId: 'iron_ore', quantity: 4 },
      { itemId: 'aluminium_ore', quantity: 2 },
    ],
    summary: 'Foundational hull armor and cargo bay framing.',
  },
  {
    id: 'refine-hull-scrap',
    name: 'Hull Scrap',
    group: 'INDUSTRIAL',
    outputItemId: 'hull_scrap',
    outputQuantity: 1,
    processDurationSeconds: 6,
    inputs: [
      { itemId: 'iron_ore', quantity: 5 },
      { itemId: 'aluminium_ore', quantity: 3 },
    ],
    summary:
      'Fabricate stamped salvage-grade bulkhead scrap for station deck repairs and structural upgrades.',
  },
  {
    id: 'refine-conduit-coil',
    name: 'Conduit Coil',
    group: 'INDUSTRIAL',
    outputItemId: 'conduit_coil',
    outputQuantity: 1,
    processDurationSeconds: 6,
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
    processDurationSeconds: 9,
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
    processDurationSeconds: 11,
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
    processDurationSeconds: 15,
    inputs: [
      { itemId: 'gold_ore', quantity: 2 },
      { itemId: 'platinum_ore', quantity: 2 },
      { itemId: 'copper_ore', quantity: 2 },
    ],
    summary: 'Precision telemetry processors for sensors and mining rigs.',
  },

  // --- ORDNANCE & WEAPON MUNITIONS ---
  {
    id: 'refine-overcharge-rounds',
    name: 'Overcharge Rounds (Batch ×25)',
    group: 'ORDNANCE',
    outputItemId: 'overcharge_rounds',
    outputQuantity: 25,
    processDurationSeconds: 5,
    inputs: [
      { itemId: 'iron_ore', quantity: 3 },
      { itemId: 'copper_ore', quantity: 2 },
    ],
    summary:
      'Fabricate 25 Overcharge Rounds from mined Iron & Copper for boosted weapon volleys (+40% DMG, -35% heat).',
  },
  {
    id: 'refine-overcharge-rounds-bulk',
    name: 'Overcharge Rounds (High-Yield ×60)',
    group: 'ORDNANCE',
    outputItemId: 'overcharge_rounds',
    outputQuantity: 60,
    processDurationSeconds: 9,
    inputs: [
      { itemId: 'titanium_ore', quantity: 2 },
      { itemId: 'copper_ore', quantity: 3 },
      { itemId: 'hydrogen', quantity: 2 },
    ],
    summary:
      'High-yield titanium-jacketed munitions press producing 60 Overcharge Rounds per batch.',
  },

  // --- ENERGY & EXOTIC PROCESSING ---
  {
    id: 'refine-cruise-fuel-cell',
    name: 'Cruise Fuel Cell',
    group: 'ENERGY_EXOTIC',
    outputItemId: 'cruise_fuel_cell',
    outputQuantity: 1,
    processDurationSeconds: 5,
    inputs: [{ itemId: 'hydrogen', quantity: 4 }],
    summary:
      'Compress mined Hydrogen into a high-efficiency Cruise Fuel Cell (+100 u Cruise Fuel).',
  },
  {
    id: 'refine-flux-cell',
    name: 'Flux Reactor Cell',
    group: 'ENERGY_EXOTIC',
    outputItemId: 'flux_cell',
    outputQuantity: 1,
    processDurationSeconds: 18,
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
    processDurationSeconds: 25,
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
    processDurationSeconds: 19,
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
    processDurationSeconds: 19,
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
    processDurationSeconds: 19,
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
    processDurationSeconds: 19,
    inputs: [
      { itemId: 'aether_gel', quantity: 2 },
      { itemId: 'water_ice', quantity: 2 },
    ],
    summary: 'Distill Aether Jelly filaments into Bio-Resonant Catalyst.',
  },

  // --- SALVAGE REPROCESSING (break down derelict salvage into refined ship materials) ---
  {
    id: 'reprocess-hull-scrap',
    name: 'Structural Plating (Salvage)',
    group: 'SALVAGE',
    outputItemId: 'structural_plating',
    outputQuantity: 1,
    processDurationSeconds: 4,
    inputs: [{ itemId: 'hull_scrap', quantity: 3 }],
    summary: 'Re-smelt recovered derelict hull scrap into Structural Plating.',
  },
  {
    id: 'reprocess-damaged-avionics',
    name: 'Conduit Coil (Salvage)',
    group: 'SALVAGE',
    outputItemId: 'conduit_coil',
    outputQuantity: 1,
    processDurationSeconds: 4,
    inputs: [{ itemId: 'damaged_avionics', quantity: 2 }],
    summary: 'Strip intact power windings from salvaged avionics harnesses.',
  },
  {
    id: 'reprocess-alloy-scrap',
    name: 'Reinforced Alloy (Salvage)',
    group: 'SALVAGE',
    outputItemId: 'reinforced_alloy',
    outputQuantity: 1,
    processDurationSeconds: 6,
    inputs: [
      { itemId: 'hull_scrap', quantity: 4 },
      { itemId: 'fused_power_core', quantity: 1 },
    ],
    summary: 'Arc-forge heavy scrap plating with core alloys into aerospace composite.',
  },
  {
    id: 'reprocess-avionics-core',
    name: 'Avionics Core (Salvage)',
    group: 'SALVAGE',
    outputItemId: 'avionics_core',
    outputQuantity: 1,
    processDurationSeconds: 8,
    inputs: [
      { itemId: 'damaged_avionics', quantity: 3 },
      { itemId: 'fused_power_core', quantity: 1 },
    ],
    summary: 'Recondition salvaged optics and telemetry chips into an Avionics Core.',
  },
  {
    id: 'reprocess-power-core',
    name: 'Flux Reactor Cell (Salvage)',
    group: 'SALVAGE',
    outputItemId: 'flux_cell',
    outputQuantity: 1,
    processDurationSeconds: 9,
    inputs: [{ itemId: 'fused_power_core', quantity: 2 }],
    summary: 'Re-stabilize salvaged micro-fusion cells into a Flux Reactor Cell.',
  },
  {
    id: 'reprocess-black-box',
    name: 'Quantum Matrix (Salvage)',
    group: 'SALVAGE',
    outputItemId: 'quantum_matrix',
    outputQuantity: 1,
    processDurationSeconds: 11,
    inputs: [{ itemId: 'encrypted_black_box', quantity: 2 }],
    summary: 'Extract phase-locked crystal lattices from encrypted deep-space black boxes.',
  },

  // --- ARCHIVIST MASTERWORK BLUEPRINTS (Unlocked via Galactic Logbook Milestone 4: 26 entries) ---
  {
    id: 'archivist-alloy-press',
    name: 'Masterwork Alloy Press',
    group: 'INDUSTRIAL',
    outputItemId: 'reinforced_alloy',
    outputQuantity: 2,
    processDurationSeconds: 9,
    inputs: [
      { itemId: 'titanium_ore', quantity: 4 },
      { itemId: 'iron_ore', quantity: 3 },
    ],
    summary:
      'High-yield Archivist forging schematic producing double Reinforced Alloy with zero nickel loss.',
    requiredMilestoneId: 'archivist',
    blueprintBadge: 'Archivist Blueprint',
  },
  {
    id: 'archivist-quantum-synthesis',
    name: 'Archivist Quantum Synthesis',
    group: 'ENERGY_EXOTIC',
    outputItemId: 'quantum_matrix',
    outputQuantity: 2,
    processDurationSeconds: 18,
    inputs: [
      { itemId: 'encrypted_black_box', quantity: 1 },
      { itemId: 'fused_power_core', quantity: 1 },
      { itemId: 'quantum_crystal', quantity: 1 },
    ],
    summary:
      'Resonant deep-archive synthesis combining salvage telemetry with crystal lattices for 2× Quantum Matrices.',
    requiredMilestoneId: 'archivist',
    blueprintBadge: 'Archivist Blueprint',
  },
  {
    id: 'archivist-bio-matrix',
    name: 'Archivist Bio-Catalyst Press',
    group: 'XENOBIO',
    outputItemId: 'bio_catalyst',
    outputQuantity: 3,
    processDurationSeconds: 15,
    inputs: [
      { itemId: 'leviathan_spores', quantity: 1 },
      { itemId: 'aether_gel', quantity: 1 },
      { itemId: 'water_ice', quantity: 2 },
    ],
    summary:
      'Cross-species xenobiology synthesis yielding 3× Bio-Resonant Catalyst per batch.',
    requiredMilestoneId: 'archivist',
    blueprintBadge: 'Archivist Blueprint',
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

export function getRefineryOutputDef(
  id: RefineryOutputItemId,
): RefinedMaterialDefinition | SalvageItemDefinition {
  if (isValidRefinedMaterialId(id)) {
    return REFINED_MATERIAL_REGISTRY[id];
  }
  return getSalvageItemDef(id);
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

export function isRefineryRecipeUnlocked(
  state: Pick<UniverseState, 'logbook'>,
  recipe: RefineryRecipe,
): boolean {
  if (!recipe.requiredMilestoneId) return true;
  const bonuses = getLogbookMilestoneBonuses(state.logbook);
  return (
    bonuses.earnedMilestoneIds.includes(recipe.requiredMilestoneId) ||
    bonuses.unlockedBlueprintIds.includes(recipe.id)
  );
}

/**
 * Maximum whole batches of `recipe` currently affordable using Outpost Warehouse + active ship hold.
 */
export function getMaxRefinableBatches(
  state: UniverseState,
  recipe: RefineryRecipe,
): number {
  if (!state.ship.isDocked) return 0;
  if (!isRefineryRecipeUnlocked(state, recipe)) return 0;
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

export function getRefineryJobBatchRemainingSeconds(job: RefineryJob): number {
  return Math.max(0, job.durationPerBatch - job.elapsedInBatch);
}

export function getRefineryJobTotalRemainingSeconds(job: RefineryJob): number {
  const remainingBatches = Math.max(0, job.totalBatches - job.completedBatches);
  if (remainingBatches <= 0) return 0;
  return Math.max(
    0,
    remainingBatches * job.durationPerBatch - job.elapsedInBatch,
  );
}

export function formatRefineryDuration(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  if (safe < 60) {
    return `${safe}s`;
  }
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function sanitizeRefineryJobs(raw: unknown): RefineryJob[] {
  if (!Array.isArray(raw)) return [];
  const out: RefineryJob[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Record<string, unknown>;
    const recipeId = typeof rec.recipeId === 'string' ? rec.recipeId : '';
    const recipe = getRefineryRecipeById(recipeId);
    if (!recipe) continue;

    const totalBatches =
      typeof rec.totalBatches === 'number' && Number.isFinite(rec.totalBatches)
        ? Math.max(1, Math.min(999, Math.floor(rec.totalBatches)))
        : 0;
    const completedBatches =
      typeof rec.completedBatches === 'number' &&
      Number.isFinite(rec.completedBatches)
        ? Math.max(0, Math.min(totalBatches, Math.floor(rec.completedBatches)))
        : 0;
    if (completedBatches >= totalBatches) continue;

    const durationPerBatch = recipe.processDurationSeconds;
    const elapsedInBatch =
      typeof rec.elapsedInBatch === 'number' &&
      Number.isFinite(rec.elapsedInBatch)
        ? Math.max(0, Math.min(durationPerBatch, rec.elapsedInBatch))
        : 0;

    const rawId =
      typeof rec.id === 'string' && rec.id.trim().length > 0
        ? rec.id.trim().slice(0, 64)
        : `job-${recipe.id}-${out.length + 1}`;
    if (seenIds.has(rawId)) continue;
    seenIds.add(rawId);

    out.push({
      id: rawId,
      recipeId: recipe.id,
      outputItemId: recipe.outputItemId,
      outputPerBatch: recipe.outputQuantity,
      totalBatches,
      completedBatches,
      durationPerBatch,
      elapsedInBatch,
    });
    if (out.length >= 24) break;
  }
  return out;
}

/**
 * Queues a timed refinery job while docked at the Home Outpost.
 * Deducts raw inputs immediately from Outpost Warehouse (spilling into active ship cargo).
 * If a job for the same recipe is already running, appends the new batches to it cleanly.
 */
export function queueRefineryJob(
  state: UniverseState,
  recipeId: string,
  requestedBatches = 1,
): QueueRefineryJobResult {
  const recipe = getRefineryRecipeById(recipeId);
  const mods = getStationModifiers(state);
  if (!recipe || !state.ship.isDocked || !mods.refineryUnlocked) {
    return {
      nextState: state,
      queued: false,
      batchesQueued: 0,
      outputItemId: recipe?.outputItemId ?? 'structural_plating',
      outputQuantity: 0,
      totalDurationSeconds: 0,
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
      queued: false,
      batchesQueued: 0,
      outputItemId: recipe.outputItemId,
      outputQuantity: 0,
      totalDurationSeconds: 0,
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

  const existingIdx = state.refineryJobs.findIndex(
    (j) => j.recipeId === recipe.id,
  );
  let nextJobs: RefineryJob[];
  let nextEventCounter = state.eventCounter;

  if (existingIdx >= 0) {
    nextJobs = state.refineryJobs.map((job, idx) =>
      idx === existingIdx
        ? { ...job, totalBatches: job.totalBatches + batches }
        : job,
    );
  } else {
    nextEventCounter += 1;
    nextJobs = [
      ...state.refineryJobs,
      {
        id: `refinery-${recipe.id}-${nextEventCounter}`,
        recipeId: recipe.id,
        outputItemId: recipe.outputItemId,
        outputPerBatch: recipe.outputQuantity,
        totalBatches: batches,
        completedBatches: 0,
        durationPerBatch: recipe.processDurationSeconds,
        elapsedInBatch: 0,
      },
    ];
  }

  return {
    nextState: {
      ...state,
      eventCounter: nextEventCounter,
      hangarShips: nextHangarShips,
      outpostWarehouse: nextWarehouse,
      refineryJobs: nextJobs,
    },
    queued: true,
    batchesQueued: batches,
    outputItemId: recipe.outputItemId,
    outputQuantity: recipe.outputQuantity * batches,
    totalDurationSeconds: recipe.processDurationSeconds * batches,
  };
}

/**
 * Cancels an active refinery job and refunds raw inputs for any uncompleted batches
 * back into the Outpost Warehouse.
 */
export function cancelRefineryJob(
  state: UniverseState,
  jobId: string,
): CancelRefineryJobResult {
  const idx = state.refineryJobs.findIndex((j) => j.id === jobId);
  if (idx < 0) {
    return {
      nextState: state,
      cancelled: false,
      refundedBatches: 0,
      outputItemId: null,
    };
  }

  const job = state.refineryJobs[idx];
  const remainingBatches = Math.max(0, job.totalBatches - job.completedBatches);
  const recipe = getRefineryRecipeById(job.recipeId);
  const nextWarehouse: WarehouseInventory = { ...state.outpostWarehouse };

  if (recipe && remainingBatches > 0) {
    for (const inp of recipe.inputs) {
      const refund = inp.quantity * remainingBatches;
      nextWarehouse[inp.itemId] = Math.min(
        9999999,
        (nextWarehouse[inp.itemId] ?? 0) + refund,
      );
    }
  }

  const nextJobs = state.refineryJobs.filter((j) => j.id !== jobId);

  return {
    nextState: {
      ...state,
      outpostWarehouse: nextWarehouse,
      refineryJobs: nextJobs,
    },
    cancelled: true,
    refundedBatches: remainingBatches,
    outputItemId: job.outputItemId,
  };
}

/**
 * Advances all active timed refinery jobs by `dt` seconds.
 * Deposits each completed batch directly into the Outpost Warehouse as it finishes.
 */
export function tickRefineryJobs(
  jobs: readonly RefineryJob[],
  warehouse: WarehouseInventory,
  dt: number,
  options?: {
    speedMultiplier?: number;
    bonusOutputChance?: number;
    bonusSeedCounter?: number;
  },
): TickRefineryResult {
  if (jobs.length === 0 || dt <= 0) {
    return {
      nextJobs: jobs as RefineryJob[],
      nextWarehouse: warehouse,
      completedBatchesCount: 0,
      completedOutputs: [],
    };
  }

  const speedMult = Math.max(0.1, options?.speedMultiplier ?? 1.0);
  const bonusChance = Math.max(0, Math.min(1, options?.bonusOutputChance ?? 0));
  const seedBase = options?.bonusSeedCounter ?? 0;

  let nextWarehouse: WarehouseInventory | null = null;
  const nextJobs: RefineryJob[] = [];
  let completedBatchesCount = 0;
  const completedOutputs: Array<{
    outputItemId: RefineryOutputItemId;
    quantity: number;
  }> = [];

  for (const job of jobs) {
    const duration = Math.max(0.5, job.durationPerBatch);
    let elapsed = job.elapsedInBatch + dt * speedMult;
    let completed = job.completedBatches;
    let newlyCompleted = 0;

    while (elapsed >= duration && completed < job.totalBatches) {
      elapsed -= duration;
      completed += 1;
      newlyCompleted += 1;
    }

    if (newlyCompleted > 0) {
      if (!nextWarehouse) {
        nextWarehouse = { ...warehouse };
      }
      let bonusUnits = 0;
      if (bonusChance > 0) {
        for (let i = 0; i < newlyCompleted; i++) {
          const hash =
            ((seedBase + completed - newlyCompleted + i + 1) * 2654435761) >>> 0;
          if ((hash % 1000) / 1000 < bonusChance) {
            bonusUnits += 1;
          }
        }
      }
      const producedQty = newlyCompleted * job.outputPerBatch + bonusUnits;
      nextWarehouse[job.outputItemId] = Math.min(
        9999999,
        (nextWarehouse[job.outputItemId] ?? 0) + producedQty,
      );
      completedBatchesCount += newlyCompleted;
      completedOutputs.push({
        outputItemId: job.outputItemId,
        quantity: producedQty,
      });
    }

    if (completed < job.totalBatches) {
      nextJobs.push({
        ...job,
        completedBatches: completed,
        elapsedInBatch: elapsed,
      });
    }
  }

  return {
    nextJobs,
    nextWarehouse: nextWarehouse ?? warehouse,
    completedBatchesCount,
    completedOutputs,
  };
}

/**
 * Backwards-compatible alias for queuing a refinery job.
 */
export const refineMaterial = queueRefineryJob;
