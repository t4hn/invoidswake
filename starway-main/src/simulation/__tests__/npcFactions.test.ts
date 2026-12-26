import { describe, expect, it } from 'vitest';
import {
  buyFromNpcOutpost,
  createInitialNpcFactions,
  getNearestHailableNpcOutpost,
  getNpcFactionClaimAt,
  getNpcOutpostPosition,
  NPC_FACTION_COUNT,
  NPC_FACTION_MAX_RING,
  NPC_FACTION_MIN_RING,
  repairShipAtNpcOutpost,
  sanitizeNpcFactions,
  sellToNpcOutpost,
} from '../npcFactions';
import { createUniverseState, undockShip, updateSimulation } from '../engine';
import { createDefaultGalaxyConfig } from '../galaxyConfig';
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
  it('generates distant (8–12 ring) Stellaris-style factions with non-overlapping 1–3 hex clusters', () => {
    const seed = 'NPC-ENCLAVE-SEED-1';
    const cfg = createDefaultGalaxyConfig(seed);
    const factionsA = createInitialNpcFactions(seed, cfg);
    const factionsB = createInitialNpcFactions(seed, cfg);

    expect(factionsA).toHaveLength(NPC_FACTION_COUNT);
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
      expect(capDist).toBeGreaterThanOrEqual(NPC_FACTION_MIN_RING);
      expect(capDist).toBeLessThanOrEqual(NPC_FACTION_MAX_RING);

      expect(f.claimedCoords.length).toBeGreaterThanOrEqual(1);
      expect(f.claimedCoords.length).toBeLessThanOrEqual(3);

      for (const c of f.claimedCoords) {
        const key = `${c.q},${c.r}`;
        expect(seenHexes.has(key)).toBe(false);
        seenHexes.add(key);
        expect(getNpcFactionClaimAt(factionsA, c.q, c.r)?.id).toBe(f.id);
      }
    }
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
              { q: state.currentGridX, r: state.currentGridY },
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

  it('backfills NPC factions safely for legacy saves', () => {
    const seed = 'NPC-LEGACY-5';
    const cfg = createDefaultGalaxyConfig(seed);
    const restored = sanitizeNpcFactions(undefined, seed, cfg);
    expect(restored).toHaveLength(NPC_FACTION_COUNT);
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

  it('places up to 8 distinct non-overlapping CLOSE enclaves safely outside the home bubble', () => {
    const seed = 'CROWDED-CLOSE-8';
    const cfg = {
      ...createDefaultGalaxyConfig(seed),
      npcEnclaveCount: 8,
      npcEnclaveDistance: 'CLOSE' as const,
    };
    const factions = createInitialNpcFactions(seed, cfg);
    expect(factions).toHaveLength(8);

    const seenNames = new Set<string>();
    const seenHexes = new Set<string>();
    for (const f of factions) {
      expect(seenNames.has(f.name)).toBe(false);
      seenNames.add(f.name);

      const capDist = hexDistance(
        START_GRID_X,
        START_GRID_Y,
        f.capitalQ,
        f.capitalR,
      );
      expect(capDist).toBeGreaterThanOrEqual(5);
      expect(capDist).toBeLessThanOrEqual(8);

      for (const hex of f.claimedCoords) {
        const key = sectorKey(hex.q, hex.r);
        expect(seenHexes.has(key)).toBe(false);
        seenHexes.add(key);
        expect(hexDistance(START_GRID_X, START_GRID_Y, hex.q, hex.r)).toBeGreaterThan(1);
      }
    }
  });

  it('places DISTANT enclave capitals within rings 12–16', () => {
    const seed = 'OUTER-RIM-DISTANT';
    const cfg = {
      ...createDefaultGalaxyConfig(seed),
      npcEnclaveCount: 6,
      npcEnclaveDistance: 'DISTANT' as const,
    };
    const factions = createInitialNpcFactions(seed, cfg);
    expect(factions).toHaveLength(6);

    for (const f of factions) {
      const capDist = hexDistance(
        START_GRID_X,
        START_GRID_Y,
        f.capitalQ,
        f.capitalR,
      );
      expect(capDist).toBeGreaterThanOrEqual(12);
      expect(capDist).toBeLessThanOrEqual(16);
    }
  });
});
