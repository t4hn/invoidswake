import { describe, expect, it } from 'vitest';
import { createUniverseState, getCurrentSector } from '../engine';
import {
  createIdleScoopState,
  findActiveScoopCandidate,
  stepProximityScoop,
} from '../harvesting';
import { resolveMiningTargetInfo } from '../mining';
import { getActiveOwnedShip } from '../ships';
import {
  DeepSpacePoiData,
  SectorData,
  SectorEcologyState,
  SectorPhenomenaState,
  StarData,
} from '../../types/universe';

function makeEmptyEcology(sectorKey: string): SectorEcologyState {
  return {
    sectorKey,
    leviathans: [],
    mantas: [],
    swarmerClusters: [],
    jellies: [],
    effects: [],
    effectCounter: 0,
  };
}

function makeEmptyPhenomena(sectorKey: string): SectorPhenomenaState {
  return {
    sectorKey,
    activePhenomena: [],
    activeComets: [],
    liveComets: [],
    solarFlares: [],
    emPulses: [],
    flareShimmerIntensity: 0,
    emInterferenceIntensity: 0,
    emInterferenceActive: false,
    ghostSeed: 1,
    lastEmPulseSignature: '',
    debugCycleIndex: 0,
  };
}

function makeBareSector(overrides: Partial<SectorData> = {}): SectorData {
  const base = getCurrentSector(createUniverseState('HELIOS-265X'));
  return {
    ...base,
    stars: [],
    planets: [],
    asteroidBelts: [],
    pois: [],
    phenomena: [],
    comets: [],
    ...overrides,
  };
}

describe('harvesting toolkit', () => {
  it('scoops Hydrogen / Helium from Dense Nebula Pocket POIs into ship cargo', () => {
    const state = createUniverseState('HELIOS-265X');
    const nebulaPoi: DeepSpacePoiData = {
      id: 'poi-nebula-1',
      name: 'Azure Nebula Pocket',
      kind: 'DENSE_NEBULA_POCKET',
      x: 1000,
      y: 1000,
      radius: 220,
      seed: 12345,
      pulseSpeed: 1,
      pulseOffset: 0,
      color: '#38BDF8',
      secondaryColor: '#818CF8',
      deposits: [
        { resourceId: 'hydrogen', richness: 'RICH' },
        { resourceId: 'helium', richness: 'MODERATE' },
      ],
    };
    const sector = makeBareSector({ pois: [nebulaPoi] });
    const eco = makeEmptyEcology(sector.key);
    const phen = makeEmptyPhenomena(sector.key);

    // Advance enough time to complete one scoop cycle
    const res = stepProximityScoop({
      globalSeed: state.globalSeed,
      sector,
      ecology: eco,
      phenomenaState: phen,
      prevScoop: createIdleScoopState(),
      shipX: 1020,
      shipY: 1010,
      isDocked: false,
      cruiseActive: false,
      miningBeamActive: false,
      hangarShips: state.hangarShips,
      activeShipId: state.activeShipId,
      cargoSlots: 6,
      miningCycleCounter: 0,
      eventCounter: 0,
      miningCargoFullCounter: 0,
      worldTime: 10,
      dt: 2.5,
    });

    expect(res.scoop.active).toBe(true);
    expect(res.scoop.mode).toBe('GAS_SCOOP');
    expect(res.harvestEvent).not.toBeNull();
    expect(['hydrogen', 'helium']).toContain(res.harvestEvent?.itemId);
    const activeShip = getActiveOwnedShip(res.hangarShips, state.activeShipId);
    expect(activeShip.cargo.length).toBe(1);
    expect(activeShip.cargo[0].quantity).toBeGreaterThan(0);
  });

  it('skims Quantum Crystal / Void Matter near Neutron Stars and Black Holes', () => {
    const state = createUniverseState('HELIOS-265X');
    const neutronStar: StarData = {
      id: 'star-neutron-1',
      name: 'Vela Pulsar',
      objectKind: 'NEUTRON_STAR',
      spectralClass: null,
      luminosity: 0.4,
      radius: 45,
      color: '#38BDF8',
      coreColor: '#FFFFFF',
      glowColor: '#38BDF8',
      orbitRadius: 0,
      orbitSpeed: 0,
      initialAngle: 0,
      gravityRadius: 900,
      gravityStrength: 320,
    };
    const sector = makeBareSector({ stars: [neutronStar] });
    const eco = makeEmptyEcology(sector.key);
    const phen = makeEmptyPhenomena(sector.key);

    const res = stepProximityScoop({
      globalSeed: state.globalSeed,
      sector,
      ecology: eco,
      phenomenaState: phen,
      prevScoop: createIdleScoopState(),
      shipX: 140,
      shipY: 0,
      isDocked: false,
      cruiseActive: false,
      miningBeamActive: false,
      hangarShips: state.hangarShips,
      activeShipId: state.activeShipId,
      cargoSlots: 6,
      miningCycleCounter: 0,
      eventCounter: 0,
      miningCargoFullCounter: 0,
      worldTime: 10,
      dt: 3.0,
    });

    expect(res.scoop.mode).toBe('EXOTIC_SKIM');
    expect(res.harvestEvent).not.toBeNull();
    expect(['quantum_crystal', 'void_matter']).toContain(
      res.harvestEvent?.itemId,
    );
  });

  it('samples Void Leviathan spores, Corona Manta scales, and Aether Jelly gel non-lethally', () => {
    const state = createUniverseState('HELIOS-265X');
    const sector = makeBareSector();
    const phen = makeEmptyPhenomena(sector.key);

    // 1. Void Leviathan spore wake (and consumes the spore particle!)
    const levEco = makeEmptyEcology(sector.key);
    levEco.leviathans.push({
      id: 'lev-1',
      species: 'VOID_LEVIATHAN',
      x: 500,
      y: 500,
      vx: 10,
      vy: 0,
      angle: 0,
      baseSpeed: 20,
      pathOriginX: 0,
      pathOriginY: 0,
      pathAngle: 0,
      waveFreq: 1,
      waveAmp: 10,
      phase: 0,
      scale: 1,
      primaryColor: '#2DD4BF',
      accentColor: '#5EEAD4',
      segments: [],
      spores: [{ x: 100, y: 100, life: 5, maxLife: 5, size: 4 }],
      sporeAccumulator: 0,
      rippleIntensity: 0,
      rippleCooldown: 0,
    });
    const levRes = stepProximityScoop({
      globalSeed: state.globalSeed,
      sector,
      ecology: levEco,
      phenomenaState: phen,
      prevScoop: createIdleScoopState(),
      shipX: 110,
      shipY: 100,
      isDocked: false,
      cruiseActive: false,
      miningBeamActive: false,
      hangarShips: state.hangarShips,
      activeShipId: state.activeShipId,
      cargoSlots: 6,
      miningCycleCounter: 0,
      eventCounter: 0,
      miningCargoFullCounter: 0,
      worldTime: 10,
      dt: 1.2,
    });
    expect(levRes.scoop.mode).toBe('BIO_SAMPLE');
    expect(levRes.harvestEvent?.itemId).toBe('leviathan_spores');
    expect(levEco.leviathans[0].spores.length).toBe(0);

    // 2. Corona Manta -> manta_scale
    const mantaEco = makeEmptyEcology(sector.key);
    mantaEco.mantas.push({
      id: 'manta-1',
      species: 'CORONA_MANTA',
      hostStarId: 'star-1',
      x: 200,
      y: 200,
      vx: 0,
      vy: 0,
      angle: 0,
      orbitRadius: 400,
      orbitAngle: 0,
      orbitAngularSpeed: 0.1,
      orbitDir: 1,
      radialWaveFreq: 1,
      radialWaveAmp: 10,
      phase: 0,
      bankAngle: 0,
      wingPhase: 0,
      scale: 1,
      color: '#FBBF24',
      wingColor: '#FDE68A',
    });
    const mantaCand = findActiveScoopCandidate(
      state.globalSeed,
      sector,
      mantaEco,
      phen,
      250,
      200,
      10,
    );
    expect(mantaCand?.mode).toBe('BIO_SAMPLE');
    expect(mantaCand?.deposits[0].resourceId).toBe('manta_scale');

    // 3. Aether Jelly -> aether_gel
    const jellyEco = makeEmptyEcology(sector.key);
    jellyEco.jellies.push({
      id: 'jelly-1',
      species: 'AETHER_JELLY',
      x: 300,
      y: 300,
      vx: 0,
      vy: 0,
      angle: 0,
      homeX: 300,
      homeY: 300,
      pulsePeriod: 3,
      pulsePhase: 0,
      contraction: 0,
      driftAngle: 0,
      turnRate: 0.1,
      scale: 1,
      shockCooldown: 0,
      chargeGlow: 0,
      color: '#C084FC',
      filamentColor: '#E9D5FF',
    });
    const jellyCand = findActiveScoopCandidate(
      state.globalSeed,
      sector,
      jellyEco,
      phen,
      340,
      300,
      10,
    );
    expect(jellyCand?.mode).toBe('BIO_SAMPLE');
    expect(jellyCand?.deposits[0].resourceId).toBe('aether_gel');
  });

  it('allows Mining Beam extraction of Hive Resin from Swarmer Bio-Nest asteroids', () => {
    const sector = makeBareSector({
      asteroidBelts: [
        {
          id: 'belt-1',
          innerRadius: 1000,
          outerRadius: 1200,
          orbitSpeed: 0.01,
          rockCount: 10,
          seed: 99,
          color: '#94A3B8',
          asteroids: [
            {
              id: 'ast-bionest-1',
              orbitRadius: 1100,
              initialAngle: 0,
              orbitSpeed: 0.01,
              radius: 36,
              initialRotation: 0,
              rotationSpeed: 0.1,
              shapeSeed: 77,
              color: '#64748B',
              isBioNest: true,
              isMineralNode: false,
            },
          ],
        },
      ],
    });

    const resolved = resolveMiningTargetInfo(
      sector,
      'ast-bionest-1',
      'ASTEROID',
      new Set(),
      {},
      10,
    );

    expect(resolved.mineable).toBe(true);
    expect(resolved.targetName).toBe('Swarmer Bio-Nest');
    expect(resolved.deposits).toEqual([
      { resourceId: 'hive_resin', richness: 'MODERATE' },
    ]);
  });

  it('pauses scooping when docked, in supercruise, or when cargo hold is full', () => {
    const state = createUniverseState('HELIOS-265X');
    const nebulaPoi: DeepSpacePoiData = {
      id: 'poi-nebula-2',
      name: 'Dense Nebula',
      kind: 'DENSE_NEBULA_POCKET',
      x: 0,
      y: 0,
      radius: 250,
      seed: 42,
      pulseSpeed: 1,
      pulseOffset: 0,
      color: '#38BDF8',
      secondaryColor: '#818CF8',
      deposits: [{ resourceId: 'hydrogen', richness: 'RICH' }],
    };
    const sector = makeBareSector({ pois: [nebulaPoi] });
    const eco = makeEmptyEcology(sector.key);
    const phen = makeEmptyPhenomena(sector.key);

    // Supercruise disables scoop
    const cruiseRes = stepProximityScoop({
      globalSeed: state.globalSeed,
      sector,
      ecology: eco,
      phenomenaState: phen,
      prevScoop: createIdleScoopState(),
      shipX: 10,
      shipY: 10,
      isDocked: false,
      cruiseActive: true,
      miningBeamActive: false,
      hangarShips: state.hangarShips,
      activeShipId: state.activeShipId,
      cargoSlots: 6,
      miningCycleCounter: 0,
      eventCounter: 0,
      miningCargoFullCounter: 0,
      worldTime: 10,
      dt: 2.5,
    });
    expect(cruiseRes.scoop.active).toBe(false);

    // Full cargo hold flags cargoFull and emits warning
    const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
    const fullShips = state.hangarShips.map((s) =>
      s.id === activeShip.id
        ? { ...s, cargo: [{ itemId: 'iron_ore', quantity: 100 }] }
        : s,
    );
    const fullRes = stepProximityScoop({
      globalSeed: state.globalSeed,
      sector,
      ecology: eco,
      phenomenaState: phen,
      prevScoop: createIdleScoopState(),
      shipX: 10,
      shipY: 10,
      isDocked: false,
      cruiseActive: false,
      miningBeamActive: false,
      hangarShips: fullShips,
      activeShipId: state.activeShipId,
      cargoSlots: 1,
      miningCycleCounter: 0,
      eventCounter: 0,
      miningCargoFullCounter: 0,
      worldTime: 10,
      dt: 1.0,
    });
    expect(fullRes.scoop.active).toBe(true);
    expect(fullRes.scoop.cargoFull).toBe(true);
    expect(fullRes.pickupReadout?.text).toBe('CARGO HOLD FULL');
  });
});
