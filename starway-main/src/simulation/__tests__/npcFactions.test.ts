import { describe, expect, it } from 'vitest';
import {
  adjustNpcFactionStanding,
  assignNpcSectorRoles,
  buyFromNpcOutpost,
  canPlayerMineInNpcSector,
  createInitialNpcFactions,
  fulfillNpcEnclaveContract,
  getNearestHailableNpcOutpost,
  getNpcFactionClaimAt,
  getNpcOutpostBuyPrice,
  getNpcOutpostPosition,
  getNpcOutpostRepairQuote,
  getNpcOutpostSellPrice,
  getNpcPersonalitySpec,
  getNpcSecondaryInfrastructure,
  getNpcSectorRoleAt,
  getNpcStandingTier,
  NPC_BEACON_RADIUS,
  NPC_CORE_RADIUS,
  NPC_HOME_BUFFER_RADIUS,
  NPC_NEAR_NEIGHBOR_MAX_RING,
  NPC_NEAR_NEIGHBOR_MIN_RING,
  NPC_RELAY_RADIUS,
  repairShipAtNpcOutpost,
  sanitizeNpcFactions,
  seedOuterMacroRegionNpcFactions,
  sellToNpcOutpost,
} from '../npcFactions';
import { createAmbientNpcVesselsForSector } from '../systemFleet';
import { createUniverseState, undockShip, updateSimulation } from '../engine';
import {
  createDefaultGalaxyConfig,
  NPC_ENCLAVE_COUNT_BOUNDS,
} from '../galaxyConfig';
import { hexDistance } from '../hexMath';
import { addItemToShipHold } from '../inventory';
import {
  getAsteroidTransform,
  sectorKey,
  START_GRID_X,
  START_GRID_Y,
} from '../orbitalMath';
import { getActiveOwnedShip } from '../ships';
import { canClaimTerritory } from '../territory';
import { generateSector } from '../worldGen';
import type { SimulationInput } from '../../types/universe';

const IDLE_INPUT: SimulationInput = {
  moveX: 0,
  moveY: 0,
  shiftBoostHeld: false,
  cruiseToggleJustPressed: false,
  miningBeamHeld: false,
};

describe('Procedural NPC Enclaves, Claims & Outposts', () => {
  it('generates organic filament-following POLITIES factions across the 50-hex core outside the 5-hex home buffer', () => {
    const seed = 'NPC-ENCLAVE-SEED-1';
    const cfg = createDefaultGalaxyConfig(seed);
    const factionsA = createInitialNpcFactions(seed, cfg);
    const factionsB = createInitialNpcFactions(seed, cfg);

    expect(factionsA).toHaveLength(NPC_ENCLAVE_COUNT_BOUNDS.default);
    expect(factionsA).toEqual(factionsB);

    const seenHexes = new Set<string>();
    const seenNames = new Set<string>();

    for (const f of factionsA) {
      expect(seenNames.has(f.name)).toBe(false);
      seenNames.add(f.name);

      const capDist = hexDistance(
        START_GRID_X,
        START_GRID_Y,
        f.capitalQ,
        f.capitalR,
      );
      expect(capDist).toBeGreaterThan(NPC_HOME_BUFFER_RADIUS);
      expect(capDist).toBeLessThanOrEqual(NPC_CORE_RADIUS);

      expect(f.claimedCoords.length).toBeGreaterThanOrEqual(3);
      expect(f.claimedCoords.length).toBeLessThanOrEqual(6);

      for (const c of f.claimedCoords) {
        const key = `${c.q},${c.r}`;
        expect(seenHexes.has(key)).toBe(false);
        seenHexes.add(key);
        expect(hexDistance(START_GRID_X, START_GRID_Y, c.q, c.r)).toBeGreaterThan(
          NPC_HOME_BUFFER_RADIUS,
        );
        expect(getNpcFactionClaimAt(factionsA, c.q, c.r)?.id).toBe(f.id);
      }
    }

    // At least one near-neighbor enclave is guaranteed within 7–13 hexes of home
    const hasNearNeighbor = factionsA.some((f) => {
      const d = hexDistance(START_GRID_X, START_GRID_Y, f.capitalQ, f.capitalR);
      return d >= NPC_NEAR_NEIGHBOR_MIN_RING && d <= NPC_NEAR_NEIGHBOR_MAX_RING;
    });
    expect(hasNearNeighbor).toBe(true);
  });

  it('prevents the player from claiming a sector already claimed by an NPC enclave', () => {
    let state = createUniverseState('NPC-CLAIM-BLOCK-2');
    const faction = state.npcFactions[0];
    const targetKey = sectorKey(faction.capitalQ, faction.capitalR);

    state = {
      ...state,
      credits: 999999,
      discovery: {
        ...state.discovery,
        [targetKey]: 'VISITED',
      },
    };

    const check = canClaimTerritory(state, faction.capitalQ, faction.capitalR);
    expect(check.allowed).toBe(false);
    expect(check.reason).toBe('NPC_CLAIMED');
  });

  it('blocks player mining extraction inside NPC-claimed territory', () => {
    let state = undockShip(createUniverseState('NPC-MINING-BLOCK-3'));
    const currentKey = sectorKey(state.currentGridX, state.currentGridY);
    const currentSector = state.sectors[currentKey];

    // Find a mineral asteroid in the current sector
    let targetAstPos: { x: number; y: number } | null = null;
    for (const belt of currentSector.asteroidBelts) {
      const ast = belt.asteroids.find((a) => a.isMineralNode);
      if (ast) {
        const tf = getAsteroidTransform(ast, state.worldTime);
        targetAstPos = { x: tf.x, y: tf.y };
        break;
      }
    }
    expect(targetAstPos).not.toBeNull();

    // Mark the current sector as claimed by the first NPC enclave
    const npcFactions = state.npcFactions.map((f, idx) =>
      idx === 0
        ? {
            ...f,
            claimedCoords: [
              ...f.claimedCoords,
              { q: state.currentGridX, r: state.currentGridY, role: 'BORDER' as const },
            ],
          }
        : f,
    );

    state = {
      ...state,
      npcFactions,
      ship: {
        ...state.ship,
        x: targetAstPos!.x - 120,
        y: targetAstPos!.y,
        vx: 0,
        vy: 0,
        angle: 0,
      },
    };

    const next = updateSimulation(state, 0.05, {
      ...IDLE_INPUT,
      miningBeamHeld: true,
    });
    expect(next.ship.miningBeam.extractionStatus).toBe('TERRITORY_RESTRICTED');
    expect(next.ship.miningBeam.extractionProgress).toBe(0);
  });

  it('supports NPC outpost hailing, credit hull repair, supply purchase, and cargo sale', () => {
    let state = undockShip(createUniverseState('NPC-OUTPOST-SERVICES-4'));
    const faction = state.npcFactions[0];
    const capKey = sectorKey(faction.capitalQ, faction.capitalR);
    const capSector = generateSector(
      state.globalSeed,
      faction.capitalQ,
      faction.capitalR,
      state.galaxyConfig,
    );
    const opPos = getNpcOutpostPosition(faction, capSector, state.worldTime);

    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const { nextCargo } = addItemToShipHold(activeShip.cargo, 6, 'iron_ore', 3);

    state = {
      ...state,
      credits: 5000,
      currentGridX: faction.capitalQ,
      currentGridY: faction.capitalR,
      sectors: {
        ...state.sectors,
        [capKey]: capSector,
      },
      hangarShips: state.hangarShips.map((s) =>
        s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
      ),
      ship: {
        ...state.ship,
        x: opPos.x + 120,
        y: opPos.y,
        hull: Math.max(10, state.ship.maxHull - 50),
      },
    };

    // Hail detection
    const hailable = getNearestHailableNpcOutpost(state);
    expect(hailable).not.toBeNull();
    expect(hailable?.faction.id).toBe(faction.id);

    // Repair hull
    const repairRes = repairShipAtNpcOutpost(state, faction.id);
    expect(repairRes.repaired).toBe(true);
    expect(repairRes.nextState.ship.hull).toBe(repairRes.nextState.ship.maxHull);
    expect(repairRes.nextState.credits).toBe(state.credits - repairRes.cost);

    // Buy supply
    const supply = faction.supplies[0];
    const buyRes = buyFromNpcOutpost(
      repairRes.nextState,
      faction.id,
      supply.itemId,
      1,
    );
    expect(buyRes.result.success).toBe(true);

    // Sell cargo
    const sellRes = sellToNpcOutpost(
      buyRes.nextState,
      faction.id,
      'iron_ore',
      3,
    );
    expect(sellRes.result.success).toBe(true);
    expect(sellRes.result.creditsDelta).toBeGreaterThan(0);
  });

  it('backfills NPC factions safely when sanitizeNpcFactions receives undefined', () => {
    const seed = 'NPC-LEGACY-5';
    const cfg = createDefaultGalaxyConfig(seed);
    const restored = sanitizeNpcFactions(undefined, seed, cfg);
    expect(restored).toHaveLength(NPC_ENCLAVE_COUNT_BOUNDS.default);
  });

  it('supports zero enclaves cleanly when npcEnclaveCount is 0', () => {
    const seed = 'SOLO-GALAXY-0';
    const cfg = {
      ...createDefaultGalaxyConfig(seed),
      npcEnclaveCount: 0,
    };
    const factions = createInitialNpcFactions(seed, cfg);
    expect(factions).toEqual([]);
    expect(sanitizeNpcFactions([], seed, cfg)).toEqual([]);
  });

  it('places up to 8 distinct non-overlapping CITY_STATES enclaves (1–3 hexes) outside the 5-hex home buffer', () => {
    const seed = 'CROWDED-CITY-8';
    const cfg = {
      ...createDefaultGalaxyConfig(seed),
      npcEnclaveCount: 8,
      npcEnclaveTopology: 'CITY_STATES' as const,
    };
    const factions = createInitialNpcFactions(seed, cfg);
    expect(factions).toHaveLength(8);

    const seenNames = new Set<string>();
    const seenHexes = new Set<string>();
    for (const f of factions) {
      expect(seenNames.has(f.name)).toBe(false);
      seenNames.add(f.name);
      expect(f.claimedCoords.length).toBeGreaterThanOrEqual(1);
      expect(f.claimedCoords.length).toBeLessThanOrEqual(3);

      const capDist = hexDistance(
        START_GRID_X,
        START_GRID_Y,
        f.capitalQ,
        f.capitalR,
      );
      expect(capDist).toBeGreaterThan(NPC_HOME_BUFFER_RADIUS);
      expect(capDist).toBeLessThanOrEqual(NPC_CORE_RADIUS);

      for (const hex of f.claimedCoords) {
        const key = sectorKey(hex.q, hex.r);
        expect(seenHexes.has(key)).toBe(false);
        seenHexes.add(key);
        expect(hexDistance(START_GRID_X, START_GRID_Y, hex.q, hex.r)).toBeGreaterThan(
          NPC_HOME_BUFFER_RADIUS,
        );
      }
    }
  });

  it('places HEGEMONIES enclaves with 5–10 connected hexes across the core', () => {
    const seed = 'OUTER-RIM-HEGEMONIES';
    const cfg = {
      ...createDefaultGalaxyConfig(seed),
      npcEnclaveCount: 4,
      npcEnclaveTopology: 'HEGEMONIES' as const,
    };
    const factions = createInitialNpcFactions(seed, cfg);
    expect(factions).toHaveLength(4);

    for (const f of factions) {
      expect(f.claimedCoords.length).toBeGreaterThanOrEqual(5);
      expect(f.claimedCoords.length).toBeLessThanOrEqual(10);
    }
  });

  it('lazily seeds 0–2 deterministic frontier enclaves once per 64x64 outer-rim macro-region', () => {
    const seed = 'OUTER-MACRO-SEED-7';
    const cfg = createDefaultGalaxyConfig(seed);
    const core = createInitialNpcFactions(seed, cfg);

    // Inside core (radius <= 50) does not trigger outer-rim seeding
    const coreCheck = seedOuterMacroRegionNpcFactions(
      seed,
      cfg,
      START_GRID_X + 20,
      START_GRID_Y - 10,
      core,
      [],
    );
    expect(coreCheck.macroRegionKey).toBeNull();
    expect(coreCheck.addedFactions).toEqual([]);

    // Outside core (|q - 16| > 50) initializes the 64x64 macro-region deterministically
    const outerQ = START_GRID_X + 80;
    const outerR = START_GRID_Y + 20;
    const first = seedOuterMacroRegionNpcFactions(
      seed,
      cfg,
      outerQ,
      outerR,
      core,
      [],
    );
    expect(first.macroRegionKey).not.toBeNull();
    expect(first.addedFactions.length).toBeGreaterThanOrEqual(0);
    expect(first.addedFactions.length).toBeLessThanOrEqual(2);

    // Re-entering an already initialized macro-region is a no-op
    const second = seedOuterMacroRegionNpcFactions(
      seed,
      cfg,
      outerQ + 2,
      outerR + 2,
      [...core, ...first.addedFactions],
      [first.macroRegionKey!],
    );
    expect(second.macroRegionKey).toBeNull();
    expect(second.addedFactions).toEqual([]);
  });

  it('assigns CAPITAL/CORE/BORDER roles, spawns relays/beacons, and scales ambient traffic by role', () => {
    const seed = 'NPC-ROLES-TEST';
    const cfg = createDefaultGalaxyConfig(seed);
    const baseFaction = createInitialNpcFactions(seed, cfg)[0];
    const centerQ = 40;
    const centerR = 40;
    const coreQ = 41;
    const coreR = 40;

    // Surround (coreQ, coreR) on all 6 hex sides with the same faction so it becomes CORE
    const ringOffsets: Array<[number, number]> = [
      [1, 0],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [0, -1],
      [1, -1],
    ];
    const coords = [
      { q: centerQ, r: centerR, role: 'CAPITAL' as const },
      { q: coreQ, r: coreR, role: 'BORDER' as const },
      ...ringOffsets.map(([dq, dr]) => ({
        q: coreQ + dq,
        r: coreR + dr,
        role: 'BORDER' as const,
      })),
    ];
    const [assigned] = assignNpcSectorRoles([
      {
        ...baseFaction,
        capitalQ: centerQ,
        capitalR: centerR,
        claimedCoords: coords,
      },
    ]);

    expect(getNpcSectorRoleAt(assigned, centerQ, centerR)).toBe('CAPITAL');
    expect(getNpcSectorRoleAt(assigned, coreQ, coreR)).toBe('CORE');
    expect(getNpcSectorRoleAt(assigned, coreQ + 1, coreR)).toBe('BORDER');

    const capSector = generateSector(seed, centerQ, centerR, cfg);
    const coreSector = generateSector(seed, coreQ, coreR, cfg);
    const borderSector = generateSector(seed, coreQ + 1, coreR, cfg);

    expect(getNpcSecondaryInfrastructure(assigned, capSector, 0)).toBeNull();

    const relay = getNpcSecondaryInfrastructure(assigned, coreSector, 0);
    expect(relay?.kind).toBe('RELAY');
    expect(relay?.radius).toBe(NPC_RELAY_RADIUS);

    const beacon = getNpcSecondaryInfrastructure(assigned, borderSector, 0);
    expect(beacon?.kind).toBe('BEACON');
    expect(beacon?.radius).toBe(NPC_BEACON_RADIUS);

    const capShips = createAmbientNpcVesselsForSector(assigned, capSector, 0);
    expect(capShips.some((v) => v.role === 'PATROL')).toBe(true);
    expect(capShips.some((v) => v.role === 'SURVEYOR')).toBe(true);

    const borderShips = createAmbientNpcVesselsForSector(assigned, borderSector, 0);
    expect(borderShips).toHaveLength(1);
    expect(borderShips[0].role === 'PATROL' || borderShips[0].role === 'SURVEYOR').toBe(true);
  });

  it('assigns faction personalities with wanted-item sell premiums and tailored traffic', () => {
    const seed = 'NPC-PERSONALITY-TEST';
    const cfg = createDefaultGalaxyConfig(seed);
    const factions = createInitialNpcFactions(seed, cfg);

    for (const f of factions) {
      const spec = getNpcPersonalitySpec(f.personality);
      expect(spec.id).toBe(f.personality);
      const wantedId = spec.wantedItemIds[0];
      const wantedPrice = getNpcOutpostSellPrice(f, wantedId);
      const regularPrice = getNpcOutpostSellPrice(f, 'copper_ore');
      expect(wantedPrice.isWanted).toBe(true);
      expect(wantedPrice.unitPrice).toBeGreaterThan(0);
      expect(regularPrice.isWanted).toBe(false);
    }

    // Militant Wardens always deploy a PATROL vessel on BORDER sectors
    const warden = {
      ...factions[0],
      personality: 'MILITANT_WARDEN' as const,
      claimedCoords: [
        ...factions[0].claimedCoords,
        { q: 35, r: 35, role: 'BORDER' as const },
      ],
    };
    const borderSec = generateSector(seed, 35, 35, cfg);
    const wardenBorderShips = createAmbientNpcVesselsForSector(warden, borderSec, 0);
    expect(wardenBorderShips).toHaveLength(1);
    expect(wardenBorderShips[0].role).toBe('PATROL');
  });

  it('tracks standing tiers, applies discounts/bonuses, revokes hostile services, and grants Allied mining permit', () => {
    expect(getNpcStandingTier(-30)).toBe('HOSTILE');
    expect(getNpcStandingTier(0)).toBe('NEUTRAL');
    expect(getNpcStandingTier(30)).toBe('FRIENDLY');
    expect(getNpcStandingTier(65)).toBe('ALLIED');

    let state = createUniverseState('NPC-STANDING-TEST');
    const faction = state.npcFactions[0];
    expect(faction.standing).toBe(0);
    expect(canPlayerMineInNpcSector(faction)).toBe(false);

    // Repair discount scales with standing
    const neutralRepair = getNpcOutpostRepairQuote(50, 100, 0).creditCost;
    const friendlyRepair = getNpcOutpostRepairQuote(50, 100, 30).creditCost;
    const alliedRepair = getNpcOutpostRepairQuote(50, 100, 70).creditCost;
    expect(friendlyRepair).toBeLessThan(neutralRepair);
    expect(alliedRepair).toBeLessThan(friendlyRepair);

    // Buy/sell price modifiers scale with standing
    expect(getNpcOutpostBuyPrice({ standing: 65 }, 100)).toBeLessThan(
      getNpcOutpostBuyPrice({ standing: 0 }, 100),
    );
    expect(
      getNpcOutpostSellPrice({ personality: faction.personality, standing: 65 }, 'iron_ore').unitPrice,
    ).toBeGreaterThan(
      getNpcOutpostSellPrice({ personality: faction.personality, standing: 0 }, 'iron_ore').unitPrice,
    );

    // Allied grants mining permit
    const alliedFactions = adjustNpcFactionStanding(state.npcFactions, faction.id, 65);
    expect(canPlayerMineInNpcSector(alliedFactions[0])).toBe(true);

    // Hostile revokes outpost repair & trade
    const hostileFactions = adjustNpcFactionStanding(state.npcFactions, faction.id, -40);
    state = {
      ...state,
      currentGridX: faction.capitalQ,
      currentGridY: faction.capitalR,
      credits: 5000,
      npcFactions: hostileFactions,
      ship: { ...state.ship, hull: 40, maxHull: 100 },
    };
    expect(repairShipAtNpcOutpost(state, faction.id).repaired).toBe(false);
    expect(
      buyFromNpcOutpost(state, faction.id, faction.supplies[0].itemId, 1).result.success,
    ).toBe(false);
  });

  it('fulfills Envoy Desk contracts for Credits + Standing and rotates a fresh batch', () => {
    let state = createUniverseState('NPC-CONTRACT-TEST');
    const faction = state.npcFactions[0];
    expect(faction.contracts?.length).toBe(2);

    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const [first, second] = faction.contracts!;
    const withFirst = addItemToShipHold(activeShip.cargo, 20, first.itemId, first.quantity).nextCargo;
    const withBoth = addItemToShipHold(withFirst, 20, second.itemId, second.quantity).nextCargo;

    state = {
      ...state,
      currentGridX: faction.capitalQ,
      currentGridY: faction.capitalR,
      hangarShips: state.hangarShips.map((s) =>
        s.id === activeShip.id ? { ...s, cargo: withBoth } : s,
      ),
    };

    const creditsBefore = state.credits;
    const r1 = fulfillNpcEnclaveContract(state, faction.id, first.id);
    expect(r1.result.success).toBe(true);
    expect(r1.nextState.credits).toBe(creditsBefore + first.rewardCredits);
    expect(r1.nextState.npcFactions[0].standing).toBe(first.rewardStanding);
    expect(r1.nextState.npcFactions[0].contracts).toHaveLength(1);

    const r2 = fulfillNpcEnclaveContract(r1.nextState, faction.id, second.id);
    expect(r2.result.success).toBe(true);
    expect(r2.nextState.npcFactions[0].contractsCompletedCount).toBe(2);
    // Completing the last contract rotates in a fresh batch of 2 requisitions
    expect(r2.nextState.npcFactions[0].contracts).toHaveLength(2);
  });
});
