import { describe, expect, it } from 'vitest';
import {
  getHostileSpriteVariantIndex,
  HOSTILE_SPRITE_VARIANTS,
} from '../../assets/hostileSprites';
import type {
  FallenVoidgateWreckData,
  UniverseState,
  VoidgateData,
} from '../../types/universe';
import {
  awakenSectorVoidgate,
  createSectorHostiles,
  createUniverseState,
  debugSpawnVoidgateInCurrentSector,
  deployVoidgateKitFromCargo,
  evaluateVoidgateFabrication,
  fabricateVoidgateKit,
  FALLEN_VOIDGATE_DRONE_DURATION,
  FALLEN_VOIDGATE_MINING_DURATION,
  FALLEN_VOIDGATE_SALVAGE_RANGE,
  GATE_CORE_MILESTONE_TARGET,
  getEngageableVoidgate,
  getHostileSpec,
  getSalvageableFallenVoidgate,
  getVoidgateNetworkDestinations,
  isFallenVoidgateSalvaged,
  isVoidgateAssemblyUnlocked,
  isVoidgateAwakened,
  MINING_EXTRACTION_CYCLE_DURATION,
  salvageFallenVoidgateCore,
  updateSimulation,
  stepVoidgateProximity,
  transitThroughVoidgate,
  VOIDGATE_APERTURE_RANGE,
  VOIDGATE_AWAKEN_RANGE,
  VOIDGATE_TRANSIT_WORLD_TIME_DELTA,
} from '../engine';
import { createDefaultGalaxyConfig } from '../galaxyConfig';
import { hexDistance } from '../hexMath';
import { tickScannerRuntime, triggerSensorPulse } from '../scanner';
import { getActiveOwnedShip } from '../ships';
import {
  CURRENT_SAVE_VERSION,
  DEFAULT_SAVED_OPTIONS,
  exportSaveJson,
  importSaveJson,
} from '../storage';
import {
  generateSector,
  sectorKey,
  START_GRID_X,
  START_GRID_Y,
} from '../worldGen';

function makeTestGate(key: string, name: string, x = 2200, y = -1600): VoidgateData {
  return {
    id: `${key}-voidgate`,
    name,
    x,
    y,
    radius: 144,
    seed: 123456,
    rotationSpeed: 0.18,
    initialAngle: 0.4,
    primaryColor: '#38BDF8',
    secondaryColor: '#A78BFA',
    isPlayerBuilt: false,
  };
}

function makeTestWreck(
  key: string,
  name: string,
  x = -2400,
  y = 1800,
): FallenVoidgateWreckData {
  return {
    id: `${key}-fallen-voidgate`,
    name,
    x,
    y,
    radius: 138,
    seed: 654321,
    initialAngle: 1.1,
    driftSpeed: 0.05,
    fragmentCount: 4,
    primaryColor: '#64748B',
    secondaryColor: '#38BDF8',
  };
}

describe('Voidgates & Fallen Voidgate Wrecks', () => {
  it('spawns Intact Voidgates (~3%) and Fallen Voidgate Wrecks (~3.5%) deterministically with no exclusion zones', () => {
    const seed = 'VOIDGATE-DIST-901';
    const cfg = createDefaultGalaxyConfig(seed);

    let total = 0;
    let intactCount = 0;
    let fallenCount = 0;
    let weightedTotal = 0;
    let weightedIntact = 0;
    let standardTotal = 0;
    let standardIntact = 0;

    for (let q = -10; q < 35; q++) {
      for (let r = -10; r < 35; r++) {
        const sec = generateSector(seed, q, r, cfg);
        total += 1;
        if (sec.voidgate) intactCount += 1;
        if (sec.fallenVoidgateWreck) fallenCount += 1;
        // Never both overlapping in the same sector
        expect(Boolean(sec.voidgate && sec.fallenVoidgateWreck)).toBe(false);

        const isWeighted =
          sec.archetype === 'RELIC_ANOMALY' || sec.regionKind === 'GALACTIC_VOID';
        if (isWeighted) {
          weightedTotal += 1;
          if (sec.voidgate) weightedIntact += 1;
        } else {
          standardTotal += 1;
          if (sec.voidgate) standardIntact += 1;
        }
      }
    }

    const intactRate = intactCount / total;
    const fallenRate = fallenCount / total;
    expect(intactRate).toBeGreaterThanOrEqual(0.018);
    expect(intactRate).toBeLessThanOrEqual(0.045);
    expect(fallenRate).toBeGreaterThanOrEqual(0.022);
    expect(fallenRate).toBeLessThanOrEqual(0.05);

    // Weighted sectors (RELIC_ANOMALY / GALACTIC_VOID) should spawn intact gates more often
    expect(weightedIntact / Math.max(1, weightedTotal)).toBeGreaterThan(
      standardIntact / Math.max(1, standardTotal),
    );

    // No artificial exclusion zone on starting hex (16, 16): across 250 seeds, starter can spawn both relics
    let starterGateFound = false;
    let starterWreckFound = false;
    for (let i = 0; i < 250 && (!starterGateFound || !starterWreckFound); i++) {
      const s = generateSector(`NO-EXCLUSION-${i}`, START_GRID_X, START_GRID_Y);
      if (s.voidgate) starterGateFound = true;
      if (s.fallenVoidgateWreck) starterWreckFound = true;
    }
    expect(starterGateFound).toBe(true);
    expect(starterWreckFound).toBe(true);
  });

  it('awakens a dormant Voidgate on proximity (< 450 u) or Sensor Pulse and logs it to the Logbook', () => {
    const base = createUniverseState('VOIDGATE-AWAKEN-1');
    const curKey = sectorKey(base.currentGridX, base.currentGridY);
    const gate = makeTestGate(curKey, 'Aethyr Gate VII', 3000, 0);
    const withGate = {
      ...base,
      sectors: {
        ...base.sectors,
        [curKey]: {
          ...base.sectors[curKey],
          voidgate: gate,
          fallenVoidgateWreck: null,
        },
      },
      ship: {
        ...base.ship,
        x: 3000 - (VOIDGATE_AWAKEN_RANGE + 120),
        y: 0,
        isDocked: false,
      },
    };

    // Outside 450 u -> stays dormant
    const farStep = stepVoidgateProximity(withGate);
    expect(isVoidgateAwakened(farStep, curKey)).toBe(false);

    // Inside 450 u -> awakens automatically
    const nearState = {
      ...withGate,
      ship: { ...withGate.ship, x: 3000 - (VOIDGATE_AWAKEN_RANGE - 40), y: 0 },
    };
    const awakened = stepVoidgateProximity(nearState);
    expect(isVoidgateAwakened(awakened, curKey)).toBe(true);
    expect(awakened.discoveredVoidgates[curKey]?.name).toBe('Aethyr Gate VII');
    expect(awakened.discoveredVoidgates[curKey]?.isPlayerBuilt).toBe(false);
    expect(awakened.logbook['RELIC_VOIDGATE']).toBeDefined();
    expect(awakened.lastVoidgateAwakenedEvent?.gateName).toBe('Aethyr Gate VII');

    // Also awakens via active Sensor Pulse from beyond 450 u (within scanner range)
    const pulseStart = {
      ...withGate,
      ship: { ...withGate.ship, x: 3000 - 650, y: 0 },
    };
    let pulsed = triggerSensorPulse(pulseStart);
    for (let i = 0; i < 15; i++) {
      pulsed = tickScannerRuntime(pulsed, 0.1);
    }
    expect(isVoidgateAwakened(pulsed, curKey)).toBe(true);
    expect(pulsed.logbook['RELIC_VOIDGATE']).toBeDefined();
  });

  it('recovers 1x Gate Core from a Fallen Voidgate Wreck via proximity salvage or Sensor Pulse and handles full cargo', () => {
    const base = createUniverseState('VOIDGATE-CORE-2');
    const curKey = sectorKey(base.currentGridX, base.currentGridY);
    const wreck = makeTestWreck(curKey, 'Shattered Vespera Gate IV', -2200, 0);
    const withWreck = {
      ...base,
      sectors: {
        ...base.sectors,
        [curKey]: {
          ...base.sectors[curKey],
          voidgate: null,
          fallenVoidgateWreck: wreck,
        },
      },
      ship: {
        ...base.ship,
        x: -2200 + (FALLEN_VOIDGATE_SALVAGE_RANGE - 40),
        y: 0,
        isDocked: false,
      },
    };

    expect(getSalvageableFallenVoidgate(withWreck)?.wreck.id).toBe(wreck.id);

    // Direct salvage deposits 1x gate_core into cargo hold & tracks milestone count
    const res = salvageFallenVoidgateCore(withWreck);
    expect(res.outcome).toBe('RECOVERED');
    expect(isFallenVoidgateSalvaged(res.state, curKey)).toBe(true);
    expect(res.state.gateCoresRecovered).toBe(1);
    expect(res.state.lastGateCoreRecoveredEvent?.milestoneTarget).toBe(
      GATE_CORE_MILESTONE_TARGET,
    );
    expect(res.state.logbook['RELIC_FALLEN_VOIDGATE']).toBeDefined();

    const activeShip = getActiveOwnedShip(
      res.state.hangarShips,
      res.state.activeShipId,
    );
    expect(
      activeShip.cargo.find((c) => c.itemId === 'gate_core')?.quantity,
    ).toBe(1);

    // Second salvage attempt is blocked
    const second = salvageFallenVoidgateCore(res.state);
    expect(second.outcome).toBe('ALREADY_SALVAGED');

    // Full cargo hold refuses salvage without marking wreck salvaged
    const fullCargoState = {
      ...withWreck,
      hangarShips: withWreck.hangarShips.map((s) =>
        s.id === withWreck.activeShipId
          ? {
              ...s,
              cargo: Array.from({ length: 40 }, () => ({
                itemId: 'iron_ore',
                quantity: 50,
              })),
            }
          : s,
      ),
    };
    const fullRes = salvageFallenVoidgateCore(fullCargoState);
    expect(fullRes.outcome).toBe('CARGO_FULL');
    expect(isFallenVoidgateSalvaged(fullRes.state, curKey)).toBe(false);

    // Sensor Pulse over an unsalvaged Fallen Voidgate Wreck scans it (does NOT instantaneously recover the core)
    let pulsed = triggerSensorPulse(withWreck);
    for (let i = 0; i < 15; i++) {
      pulsed = tickScannerRuntime(pulsed, 0.1);
    }
    expect(pulsed.scannedBodies[curKey]).toContain(wreck.id);
    expect(isFallenVoidgateSalvaged(pulsed, curKey)).toBe(false);
    expect(pulsed.gateCoresRecovered).toBe(0);
  });

  it('requires scanning a Fallen Voidgate Wreck before slow Mining Beam or Orbital Drone Gate Core extraction', () => {
    expect(FALLEN_VOIDGATE_MINING_DURATION).toBeGreaterThan(
      MINING_EXTRACTION_CYCLE_DURATION * 3,
    );
    expect(FALLEN_VOIDGATE_DRONE_DURATION).toBeGreaterThan(
      FALLEN_VOIDGATE_MINING_DURATION,
    );

    const base = createUniverseState('VOIDGATE-MINE-DRONE-8');
    const curKey = sectorKey(base.currentGridX, base.currentGridY);
    const wreck = makeTestWreck(curKey, 'Shattered Oryn Gate II', 4000, 0);
    const baseInput = {
      moveX: 0,
      moveY: 0,
      cruiseToggleJustPressed: false,
      shiftBoostHeld: false,
      miningBeamHeld: false,
      weaponFireHeld: false,
    };

    const unscannedState = {
      ...base,
      sectors: {
        ...base.sectors,
        [curKey]: {
          ...base.sectors[curKey],
          voidgate: null,
          fallenVoidgateWreck: wreck,
        },
      },
      ship: {
        ...base.ship,
        x: 4000 - 240,
        y: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        cruiseActive: false,
        cruiseToggled: false,
        isDocked: false,
        passiveMiningEnabled: true,
      },
    };

    // 1. Unscanned: Orbital Drones prompt SCAN_REQUIRED and Mining Beam reports SCAN_REQUIRED
    const unscannedDroneStep = updateSimulation(unscannedState, 0.2, baseInput);
    expect(unscannedDroneStep.ship.scoop.scanRequired).toBe(true);
    expect(isFallenVoidgateSalvaged(unscannedDroneStep, curKey)).toBe(false);

    const unscannedMineStep = updateSimulation(
      unscannedState,
      0.2,
      { ...baseInput, miningBeamHeld: true },
    );
    expect(unscannedMineStep.ship.miningBeam.extractionStatus).toBe(
      'SCAN_REQUIRED',
    );
    expect(isFallenVoidgateSalvaged(unscannedMineStep, curKey)).toBe(false);

    // 2. Scanned: Mining Beam slowly extracts over FALLEN_VOIDGATE_MINING_DURATION (~7.5s)
    const scannedState: UniverseState = {
      ...unscannedState,
      scannedBodies: { ...unscannedState.scannedBodies, [curKey]: [wreck.id] },
    };

    let mineState: UniverseState = scannedState;
    // After 2.0s (40 * 0.05s, longer than a normal 1.8s mining cycle), still extracting!
    for (let i = 0; i < 40; i++) {
      mineState = updateSimulation(
        { ...mineState, ship: { ...mineState.ship, x: 4000 - 240, y: 0, vx: 0, vy: 0, angle: 0 } },
        0.05,
        { ...baseInput, miningBeamHeld: true },
      );
    }
    expect(isFallenVoidgateSalvaged(mineState, curKey)).toBe(false);
    expect(mineState.ship.miningBeam.extractionProgress).toBeGreaterThan(0.2);

    // Continue mining until complete (~7.5s total)
    for (let i = 0; i < 160 && !isFallenVoidgateSalvaged(mineState, curKey); i++) {
      mineState = updateSimulation(
        { ...mineState, ship: { ...mineState.ship, x: 4000 - 240, y: 0, vx: 0, vy: 0, angle: 0 } },
        0.05,
        { ...baseInput, miningBeamHeld: true },
      );
    }
    expect(isFallenVoidgateSalvaged(mineState, curKey)).toBe(true);
    expect(mineState.gateCoresRecovered).toBe(1);
    expect(
      getActiveOwnedShip(mineState.hangarShips, mineState.activeShipId).cargo.find(
        (c) => c.itemId === 'gate_core',
      )?.quantity,
    ).toBe(1);

    // 3. Scanned: Orbital Drones also slowly recover 1x Gate Core over FALLEN_VOIDGATE_DRONE_DURATION (~9.0s)
    let droneState: UniverseState = scannedState;
    // After 3.0s (60 * 0.05s, longer than a normal 2.6s orbital probe cycle), still extracting!
    for (let i = 0; i < 60; i++) {
      droneState = updateSimulation(
        { ...droneState, ship: { ...droneState.ship, x: 4000 - 240, y: 0, vx: 0, vy: 0, angle: 0 } },
        0.05,
        baseInput,
      );
    }
    expect(isFallenVoidgateSalvaged(droneState, curKey)).toBe(false);
    expect(droneState.ship.scoop.active).toBe(true);
    expect(droneState.ship.scoop.mode).toBe('ORBITAL_PROBE');

    for (let i = 0; i < 180 && !isFallenVoidgateSalvaged(droneState, curKey); i++) {
      droneState = updateSimulation(
        { ...droneState, ship: { ...droneState.ship, x: 4000 - 240, y: 0, vx: 0, vy: 0, angle: 0 } },
        0.05,
        baseInput,
      );
    }
    expect(isFallenVoidgateSalvaged(droneState, curKey)).toBe(true);
    expect(droneState.gateCoresRecovered).toBe(1);
  });

  it('guards unsalvaged Fallen Voidgate Wrecks with 4-6 powerful Ancient Defence Drones', () => {
    const base = createUniverseState('VOIDGATE-GUARD-9');
    const curKey = sectorKey(base.currentGridX, base.currentGridY);
    const wreck = makeTestWreck(curKey, 'Shattered Vespera Gate X', -3200, 1400);
    const guardedSector = {
      ...base.sectors[curKey],
      fallenVoidgateWreck: wreck,
    };

    const hostiles = createSectorHostiles({
      globalSeed: base.globalSeed,
      sector: guardedSector,
      salvagedVoidgateWrecks: {},
    });
    const guardians = hostiles.filter(
      (h) => h.archetypeId === 'ANCIENT_DEFENCE_DRONE',
    );
    expect(guardians.length).toBeGreaterThanOrEqual(4);
    expect(guardians.length).toBeLessThanOrEqual(6);

    const spec = getHostileSpec('ANCIENT_DEFENCE_DRONE');
    expect(spec.maxHull + spec.maxShield).toBeGreaterThanOrEqual(300);
    expect(spec.salvoBarrels).toBeGreaterThanOrEqual(2);

    // Cosmetic sprite variation: 2 distinct assets distributed across the guardian squad
    const droneSprites = HOSTILE_SPRITE_VARIANTS.ANCIENT_DEFENCE_DRONE ?? [];
    expect(droneSprites).toHaveLength(2);
    expect(droneSprites[0]).not.toBe(droneSprites[1]);
    const assignedVariants = new Set(
      guardians.map((g) =>
        getHostileSpriteVariantIndex('ANCIENT_DEFENCE_DRONE', g.id),
      ),
    );
    expect(assignedVariants.size).toBe(2);

    // Once salvaged, no Ancient Defence Drones spawn for that wreck
    const afterSalvage = createSectorHostiles({
      globalSeed: base.globalSeed,
      sector: guardedSector,
      salvagedVoidgateWrecks: { [curKey]: true },
    });
    expect(
      afterSalvage.filter((h) => h.archetypeId === 'ANCIENT_DEFENCE_DRONE'),
    ).toHaveLength(0);
  });

  it('gates transit engagement to < 180 u with Cruise off and warps ship to destination Voidgate aperture', () => {
    const base = createUniverseState('VOIDGATE-TRANSIT-3');
    const originKey = sectorKey(base.currentGridX, base.currentGridY);
    const destQ = base.currentGridX + 5;
    const destR = base.currentGridY - 3;
    const destKey = sectorKey(destQ, destR);

    const originGate = makeTestGate(originKey, 'Oryn Conduit I', 1600, 900);
    const destSectorBase = generateSector(
      base.globalSeed,
      destQ,
      destR,
      base.galaxyConfig,
    );
    const destGate = makeTestGate(destKey, 'Vespera Arch IX', -3100, 2400);

    let state = {
      ...base,
      sectors: {
        ...base.sectors,
        [originKey]: { ...base.sectors[originKey], voidgate: originGate },
        [destKey]: { ...destSectorBase, voidgate: destGate },
      },
      ship: {
        ...base.ship,
        x: originGate.x + 80,
        y: originGate.y,
        vx: 45,
        vy: -20,
        cruiseActive: false,
        cruiseToggled: false,
        isDocked: false,
      },
    };

    // Awaken origin gate only -> network has 1 gate, no destinations yet
    state = awakenSectorVoidgate(state, originKey);
    expect(getVoidgateNetworkDestinations(state)).toHaveLength(0);
    expect(getEngageableVoidgate(state)?.gate.id).toBe(originGate.id);

    // Cruise ON disables engagement
    const cruising = {
      ...state,
      ship: { ...state.ship, cruiseToggled: true, cruiseActive: true },
    };
    expect(getEngageableVoidgate(cruising)).toBeNull();

    // Outside 180 u disables engagement
    const tooFar = {
      ...state,
      ship: { ...state.ship, x: originGate.x + VOIDGATE_APERTURE_RANGE + 20 },
    };
    expect(getEngageableVoidgate(tooFar)).toBeNull();

    // Awaken second gate -> appears in destinations with accurate hex distance
    state = awakenSectorVoidgate(state, destKey);
    const destinations = getVoidgateNetworkDestinations(state);
    expect(destinations).toHaveLength(1);
    expect(destinations[0].record.name).toBe('Vespera Arch IX');
    expect(destinations[0].hexDistance).toBe(
      hexDistance(base.currentGridX, base.currentGridY, destQ, destR),
    );

    const prevTime = state.worldTime;
    const transitRes = transitThroughVoidgate(state, destKey);
    expect(transitRes.ok).toBe(true);
    expect(transitRes.state.currentGridX).toBe(destQ);
    expect(transitRes.state.currentGridY).toBe(destR);
    expect(transitRes.state.ship.x).toBe(destGate.x);
    expect(transitRes.state.ship.y).toBe(destGate.y);
    expect(transitRes.state.ship.vx).toBe(0);
    expect(transitRes.state.ship.vy).toBe(0);
    expect(transitRes.state.worldTime).toBeCloseTo(
      prevTime + VOIDGATE_TRANSIT_WORLD_TIME_DELTA,
      4,
    );
    expect(transitRes.state.discovery[destKey]).toBe('VISITED');
    expect(transitRes.state.lastVoidgateTransitEvent?.toGateName).toBe(
      'Vespera Arch IX',
    );
  });

  it('persists discovered Voidgates, salvaged wrecks, and Gate Core progress in save schema v15+ and hydrates legacy saves', () => {
    expect(CURRENT_SAVE_VERSION).toBeGreaterThanOrEqual(15);

    const base = createUniverseState('VOIDGATE-SAVE-4');
    const modified = {
      ...base,
      discoveredVoidgates: {
        '16,16': {
          sectorKey: '16,16',
          q: 16,
          r: 16,
          name: 'Aethyr Gate I',
          isPlayerBuilt: true,
          awakenedAt: 120.5,
        },
        '20,14': {
          sectorKey: '20,14',
          q: 20,
          r: 14,
          name: 'Nyxar Relay V',
          isPlayerBuilt: false,
          awakenedAt: 240.0,
        },
      },
      salvagedVoidgateWrecks: {
        '17,15': true,
      },
      gateCoresRecovered: 3,
    };

    const json = exportSaveJson(modified, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(imported.data.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(imported.data.state.discoveredVoidgates['16,16']?.isPlayerBuilt).toBe(
      true,
    );
    expect(imported.data.state.discoveredVoidgates['20,14']?.name).toBe(
      'Nyxar Relay V',
    );
    expect(imported.data.state.salvagedVoidgateWrecks['17,15']).toBe(true);
    expect(imported.data.state.gateCoresRecovered).toBe(3);

    // Legacy v14 save without Voidgate fields hydrates cleanly
    const legacyRaw = JSON.parse(json) as Record<string, unknown>;
    legacyRaw.saveVersion = 14;
    delete legacyRaw.discoveredVoidgates;
    delete legacyRaw.salvagedVoidgateWrecks;
    delete legacyRaw.gateCoresRecovered;
    const legacyImported = importSaveJson(JSON.stringify(legacyRaw));
    expect(legacyImported.ok).toBe(true);
    if (!legacyImported.ok) return;
    expect(legacyImported.data.state.discoveredVoidgates).toEqual({});
    expect(legacyImported.data.state.salvagedVoidgateWrecks).toEqual({});
    expect(legacyImported.data.state.gateCoresRecovered).toBe(0);
  });

  it('debugSpawnVoidgateInCurrentSector spawns an awakened gate ahead of ship or awakens an existing dormant gate', () => {
    const base = createUniverseState('VOIDGATE-DEBUG-5');
    const curKey = sectorKey(base.currentGridX, base.currentGridY);
    const cleanSector = {
      ...base,
      sectors: {
        ...base.sectors,
        [curKey]: { ...base.sectors[curKey], voidgate: null },
      },
      ship: {
        ...base.ship,
        x: 1200,
        y: -400,
        angle: 0,
        isDocked: false,
      },
    };

    const spawned = debugSpawnVoidgateInCurrentSector(cleanSector);
    expect(spawned.action).toBe('SPAWNED');
    const gate = spawned.state.sectors[curKey].voidgate;
    expect(gate).toBeTruthy();
    expect(isVoidgateAwakened(spawned.state, curKey)).toBe(true);
    expect(spawned.state.logbook['RELIC_VOIDGATE']).toBeDefined();
    expect(Math.hypot((gate?.x ?? 0) - 1200, (gate?.y ?? 0) - -400)).toBeGreaterThanOrEqual(350);

    // Calling again on an already-awakened sector does not duplicate
    const repeat = debugSpawnVoidgateInCurrentSector(spawned.state);
    expect(repeat.action).toBe('ALREADY_ACTIVE');
    expect(repeat.gateName).toBe(gate?.name);

    // Existing dormant gate -> awakens it immediately instead of spawning a new one
    const dormantGate = makeTestGate(curKey, 'Dormant Khor-Vael IX', 2000, 1000);
    const withDormant = {
      ...cleanSector,
      sectors: {
        ...cleanSector.sectors,
        [curKey]: { ...cleanSector.sectors[curKey], voidgate: dormantGate },
      },
    };
    const awakened = debugSpawnVoidgateInCurrentSector(withDormant);
    expect(awakened.action).toBe('AWAKENED_EXISTING');
    expect(awakened.gateName).toBe('Dormant Khor-Vael IX');
    expect(isVoidgateAwakened(awakened.state, curKey)).toBe(true);
    expect(awakened.state.sectors[curKey].voidgate?.x).toBe(2000);
  });

  it('unlocks Voidgate Assembly at 5 Gate Cores (Cargo + Warehouse) and fabricates/deploys player-built Voidgates', () => {
    const base = createUniverseState('VOIDGATE-FAB-6');
    const curKey = sectorKey(base.currentGridX, base.currentGridY);
    const stocked = {
      ...base,
      sectors: {
        ...base.sectors,
        [curKey]: { ...base.sectors[curKey], voidgate: null },
      },
      hangarShips: base.hangarShips.map((s) =>
        s.id === base.activeShipId
          ? { ...s, cargo: [{ itemId: 'gate_core', quantity: 2 }] }
          : s,
      ),
      outpostWarehouse: {
        ...base.outpostWarehouse,
        gate_core: 3,
        reinforced_alloy: 20,
        quantum_matrix: 10,
        flux_cell: 12,
        void_matter: 8,
      },
    };

    // 2 in Cargo + 3 in Warehouse = 5 Gate Cores -> unlocked & ready
    expect(isVoidgateAssemblyUnlocked(stocked)).toBe(true);
    const evalStatus = evaluateVoidgateFabrication(stocked);
    expect(evalStatus.unlocked).toBe(true);
    expect(evalStatus.gateCoresTotal).toBe(5);
    expect(evalStatus.canFabricateToCargo).toBe(true);
    expect(evalStatus.canDeployInCurrentSector).toBe(true);

    // Fabricate to Cargo -> consumes 5 Gate Cores + warehouse mats, deposits 1x voidgate_kit
    const fabCargo = fabricateVoidgateKit(stocked, { mode: 'CARGO' });
    expect(fabCargo.ok).toBe(true);
    expect(fabCargo.state.outpostWarehouse.gate_core).toBeUndefined();
    expect(fabCargo.state.outpostWarehouse.reinforced_alloy).toBe(8);
    const shipAfterFab = getActiveOwnedShip(
      fabCargo.state.hangarShips,
      fabCargo.state.activeShipId,
    );
    expect(
      shipAfterFab.cargo.find((c) => c.itemId === 'gate_core'),
    ).toBeUndefined();
    expect(
      shipAfterFab.cargo.find((c) => c.itemId === 'voidgate_kit')?.quantity,
    ).toBe(1);

    // Deploy kit from Cargo with custom designation -> registers awakened player-built Voidgate
    const deployed = deployVoidgateKitFromCargo(
      fabCargo.state,
      'Solstice Prime Gate',
    );
    expect(deployed.ok).toBe(true);
    expect(deployed.gateName).toBe('Solstice Prime Gate');
    expect(deployed.state.discoveredVoidgates[curKey]?.isPlayerBuilt).toBe(true);
    expect(deployed.state.discoveredVoidgates[curKey]?.name).toBe(
      'Solstice Prime Gate',
    );
    expect(deployed.state.sectors[curKey].voidgate?.isPlayerBuilt).toBe(true);
  });

  it('persists debug-spawned Voidgates (including x/y coordinates) across save export and reload', () => {
    const base = createUniverseState('VOIDGATE-DEBUG-PERSIST-7');
    const curKey = sectorKey(base.currentGridX, base.currentGridY);
    const clean = {
      ...base,
      sectors: {
        ...base.sectors,
        [curKey]: { ...base.sectors[curKey], voidgate: null },
      },
      ship: { ...base.ship, x: 900, y: -300, angle: 0, isDocked: false },
    };

    const spawned = debugSpawnVoidgateInCurrentSector(clean);
    const originalGate = spawned.state.sectors[curKey].voidgate;
    expect(originalGate).toBeTruthy();

    const json = exportSaveJson(spawned.state, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const restoredGate = imported.data.state.sectors[curKey].voidgate;
    expect(restoredGate).toBeTruthy();
    expect(restoredGate?.name).toBe(originalGate?.name);
    expect(restoredGate?.x).toBe(originalGate?.x);
    expect(restoredGate?.y).toBe(originalGate?.y);
    expect(isVoidgateAwakened(imported.data.state, curKey)).toBe(true);
  });
});
