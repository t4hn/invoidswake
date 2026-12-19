import { describe, expect, it } from 'vitest';
import {
  acceptSurveyContract,
  abandonSurveyContract,
  advanceContractsOnHarvest,
  advanceContractsOnSalvage,
  advanceContractsOnScan,
  advanceContractsOnSectorVisit,
  claimSurveyContract,
  generateContractBoard,
  getEffectiveContractRewardCredits,
  getUnlockedContractMaxTier,
  MAX_ACTIVE_CONTRACTS,
  refreshContractBoard,
} from '../contracts';
import { createUniverseState, updateSimulation } from '../engine';
import {
  resolveSalvageLeadsOnArrival,
  tryDecodeSalvageLead,
} from '../leads';
import {
  evaluateNewLogbookMilestones,
  getLogbookMilestoneBonuses,
  LOGBOOK_CATALOG,
  recordLogbookDiscovery,
} from '../logbook';
import {
  getRefineryRecipeById,
  isRefineryRecipeUnlocked,
  queueRefineryJob,
} from '../refinery';
import { buildGalacticRoute } from '../routing';
import {
  DEFAULT_SAVED_OPTIONS,
  exportSaveJson,
  importSaveJson,
} from '../storage';
import {
  LogbookEntry,
  SalvageCompletionEvent,
  SectorData,
  SurveyContract,
  UniverseState,
} from '../../types/universe';

function buildLogbookWithCount(count: number): Record<string, LogbookEntry> {
  let lb: Record<string, LogbookEntry> = {};
  for (let i = 0; i < Math.min(count, LOGBOOK_CATALOG.length); i++) {
    const spec = LOGBOOK_CATALOG[i];
    lb = recordLogbookDiscovery(lb, {
      archetypeId: spec.id,
      bodyId: `test-body-${i}`,
      bodyName: `Test Body ${i}`,
      sectorKey: '16,16',
      sectorName: 'Helios Prime',
      gridX: 16,
      gridY: 16,
      deposits: [],
      timestamp: 1000 + i,
    }).nextLogbook;
  }
  return lb;
}

function makeDockedState(seed = 'PROG-TEST-01'): UniverseState {
  const base = createUniverseState(seed);
  return {
    ...base,
    stationDecks: {
      ...base.stationDecks,
      REFINERY: 1,
      SHIPYARD: 1,
    },
    ship: {
      ...base.ship,
      isDocked: true,
      dockedStationName: 'Frontier Outpost',
    },
  };
}

describe('Command Bridge Survey Contracts & Credits Currency', () => {
  it('generates deterministic tiered boards and unlocks higher tiers with progression', () => {
    expect(getUnlockedContractMaxTier(0, 0)).toBe(1);
    expect(getUnlockedContractMaxTier(1, 0)).toBe(2);
    expect(getUnlockedContractMaxTier(0, 4)).toBe(2);
    expect(getUnlockedContractMaxTier(3, 0)).toBe(3);
    expect(getUnlockedContractMaxTier(0, 10)).toBe(3);

    const boardA = generateContractBoard({
      globalSeed: 'SEED-ALPHA',
      revision: 0,
      completedContractsCount: 0,
      logbook: {},
      activeContracts: [],
    });
    const boardB = generateContractBoard({
      globalSeed: 'SEED-ALPHA',
      revision: 0,
      completedContractsCount: 0,
      logbook: {},
      activeContracts: [],
    });
    expect(boardA).toEqual(boardB);
    expect(boardA.length).toBe(4);
    expect(boardA.every((c) => c.tier === 1)).toBe(true);

    const tier3Board = generateContractBoard({
      globalSeed: 'SEED-ALPHA',
      revision: 0,
      completedContractsCount: 4,
      logbook: buildLogbookWithCount(12),
      activeContracts: [],
    });
    expect(tier3Board.some((c) => c.tier === 3)).toBe(true);
  });

  it('enforces docked acceptance, 3-slot cap, abandon, refresh, and Credit payouts with milestone bonus', () => {
    const undocked = createUniverseState('CONTRACT-LOOP');
    expect(
      acceptSurveyContract(undocked, undocked.offeredContracts[0].id).accepted,
    ).toBe(false);

    let state = makeDockedState('CONTRACT-LOOP');
    for (let i = 0; i < MAX_ACTIVE_CONTRACTS; i++) {
      const offerId = state.offeredContracts[0].id;
      const res = acceptSurveyContract(state, offerId);
      expect(res.accepted).toBe(true);
      state = res.nextState;
    }
    expect(state.activeContracts.length).toBe(MAX_ACTIVE_CONTRACTS);

    // 4th contract blocked when slots full
    expect(
      acceptSurveyContract(state, state.offeredContracts[0].id).accepted,
    ).toBe(false);

    // Abandon frees a slot
    const abandoned = abandonSurveyContract(state, state.activeContracts[2].id);
    expect(abandoned.abandoned).toBe(true);
    state = abandoned.nextState;
    expect(state.activeContracts.length).toBe(2);

    // Refresh generates fresh revision offers
    const prevRevision = state.contractBoardRevision;
    state = refreshContractBoard(state);
    expect(state.contractBoardRevision).toBe(prevRevision + 1);

    // Mark first active contract completed + apply Deep-Space Naturalist (+20% payout) milestone
    const completedContract: SurveyContract = {
      ...state.activeContracts[0],
      progress: state.activeContracts[0].target,
      status: 'COMPLETED',
    };
    state = {
      ...state,
      logbook: buildLogbookWithCount(18),
      activeContracts: [completedContract, state.activeContracts[1]],
    };

    const expectedPayout = getEffectiveContractRewardCredits(
      completedContract,
      state.logbook,
    );
    expect(expectedPayout).toBeGreaterThan(completedContract.baseRewardCredits);

    const claimRes = claimSurveyContract(state, completedContract.id);
    expect(claimRes.claimed).toBe(true);
    expect(claimRes.creditsAwarded).toBe(expectedPayout);
    expect(claimRes.nextState.credits).toBe(expectedPayout);
    expect(claimRes.nextState.completedContractsCount).toBe(1);
    expect(claimRes.nextState.activeContracts.length).toBe(1);
  });

  it('tracks context-specific harvest, bio, salvage, scan, and sector survey objectives accurately', () => {
    const volcanicContract: SurveyContract = {
      id: 't2-volcanic-uranium::test',
      tier: 2,
      category: 'MINING',
      title: 'Volcanic Uranium Extraction',
      description: 'Extract 10 Uranium Ore from a Volcanic World.',
      fieldHint: '',
      objective: {
        kind: 'HARVEST_RESOURCE',
        resourceIds: ['uranium_ore'],
        requiredPlanetCategory: 'VOLCANIC',
      },
      progress: 0,
      target: 10,
      baseRewardCredits: 1000,
      status: 'ACTIVE',
    };
    const jellyVoidContract: SurveyContract = {
      id: 't3-aether-jelly-void::test',
      tier: 3,
      category: 'BIO_SAMPLING',
      title: 'Deep Void Aether Jelly Sampling',
      description: 'Sample 2 Aether Gel in a Galactic Void.',
      fieldHint: '',
      objective: {
        kind: 'SAMPLE_BIO',
        species: 'AETHER_JELLY',
        resourceId: 'aether_gel',
        requireDeepVoid: true,
      },
      progress: 0,
      target: 2,
      baseRewardCredits: 2000,
      status: 'ACTIVE',
    };
    const hazardSalvageContract: SurveyContract = {
      id: 't2-hazardous-salvage::test',
      tier: 2,
      category: 'SALVAGE',
      title: 'Hazardous Derelict Extraction',
      description: 'Salvage 2 unstable derelicts.',
      fieldHint: '',
      objective: {
        kind: 'SALVAGE_POI',
        poiKind: 'ANY',
        requireHazardous: true,
      },
      progress: 0,
      target: 2,
      baseRewardCredits: 1200,
      status: 'ACTIVE',
    };
    const exoticSurveyContract: SurveyContract = {
      id: 't3-exotic-survey::test',
      tier: 3,
      category: 'SURVEY',
      title: 'Exotic Remnant Expedition',
      description: 'Survey 1 Exotic sector.',
      fieldHint: '',
      objective: {
        kind: 'SURVEY_SECTORS',
        sectorFilter: 'EXOTIC_REMNANT',
      },
      progress: 0,
      target: 1,
      baseRewardCredits: 1600,
      status: 'ACTIVE',
    };
    const scanContract: SurveyContract = {
      id: 't1-scan-bodies::test',
      tier: 1,
      category: 'SURVEY',
      title: 'Planetary Telemetry Sweep',
      description: 'Scan 2 targets.',
      fieldHint: '',
      objective: {
        kind: 'SCAN_TARGETS',
        targetFilter: 'ANY',
      },
      progress: 0,
      target: 2,
      baseRewardCredits: 400,
      status: 'ACTIVE',
    };

    let active = [
      volcanicContract,
      jellyVoidContract,
      hazardSalvageContract,
      exoticSurveyContract,
      scanContract,
    ];

    // Uranium from FROZEN planet must NOT advance Volcanic contract
    const wrongPlanetRes = advanceContractsOnHarvest(
      active,
      {
        id: 1,
        itemId: 'uranium_ore',
        itemName: 'Uranium Ore',
        quantity: 6,
        targetName: 'Frost IV',
        accentColor: '#A3E635',
        context: { sourceKind: 'PLANET', planetCategory: 'FROZEN' },
      },
      1,
      10,
    );
    expect(wrongPlanetRes.nextActiveContracts[0].progress).toBe(0);

    // Uranium from VOLCANIC planet advances and completes at 10
    const rightPlanetRes = advanceContractsOnHarvest(
      active,
      {
        id: 2,
        itemId: 'uranium_ore',
        itemName: 'Uranium Ore',
        quantity: 10,
        targetName: 'Cinder I',
        accentColor: '#A3E635',
        context: { sourceKind: 'PLANET', planetCategory: 'VOLCANIC' },
      },
      2,
      11,
    );
    active = rightPlanetRes.nextActiveContracts;
    expect(active[0].progress).toBe(10);
    expect(active[0].status).toBe('COMPLETED');
    expect(rightPlanetRes.completedEvent?.contractId).toBe(volcanicContract.id);

    // Aether Gel in GALACTIC_VOID advances & completes
    const bioRes = advanceContractsOnHarvest(
      active,
      {
        id: 3,
        itemId: 'aether_gel',
        itemName: 'Aether Gel',
        quantity: 2,
        targetName: 'Aether Jelly',
        accentColor: '#C084FC',
        context: {
          sourceKind: 'BIO',
          scoopMode: 'BIO_SAMPLE',
          bioSpecies: 'AETHER_JELLY',
          regionKind: 'GALACTIC_VOID',
        },
      },
      3,
      12,
    );
    active = bioRes.nextActiveContracts;
    expect(active[1].status).toBe('COMPLETED');

    // Intact salvage does not advance Hazardous salvage contract; UNSTABLE_CORE does
    const intactSalvage = advanceContractsOnSalvage(
      active,
      {
        id: 4,
        poiId: 'p1',
        poiName: 'Probe 1',
        poiKind: 'SURVEY_PROBE',
        hazardKind: 'INTACT',
        lootSummary: '+2 Hull Scrap',
        itemsAwarded: [],
      },
      4,
      13,
    );
    expect(intactSalvage.nextActiveContracts[2].progress).toBe(0);

    const hazardSalvage = advanceContractsOnSalvage(
      active,
      {
        id: 5,
        poiId: 'p2',
        poiName: 'Wreck 2',
        poiKind: 'DERELICT_WRECK',
        hazardKind: 'UNSTABLE_CORE',
        lootSummary: '+2 Fused Power Core',
        itemsAwarded: [],
      },
      5,
      14,
    );
    active = hazardSalvage.nextActiveContracts;
    expect(active[2].progress).toBe(1);

    // Newly discovered EXOTIC_SYSTEM completes Exotic Remnant survey contract
    const fakeExoticSector = {
      kind: 'EXOTIC_SYSTEM',
      nebula: { isNebula: false },
      stars: [{ objectKind: 'NEUTRON_STAR' }],
    } as unknown as SectorData;
    const surveyRes = advanceContractsOnSectorVisit(
      active,
      fakeExoticSector,
      true,
      6,
      15,
    );
    active = surveyRes.nextActiveContracts;
    expect(active[3].status).toBe('COMPLETED');

    // First scans advance scan contract
    const scan1 = advanceContractsOnScan(active, 'PLANET', true, 7, 16);
    const scan2 = advanceContractsOnScan(
      scan1.nextActiveContracts,
      'STAR',
      true,
      scan1.nextEventCounter,
      17,
    );
    expect(scan2.nextActiveContracts[4].status).toBe('COMPLETED');
  });
});

describe('Salvage-Triggered Leads & Multi-Hop Routing', () => {
  it('decodes a real unvisited multi-hop lead from a Signal Cache / Black Box and auto-plots route via routing.ts', () => {
    const state = createUniverseState('LEAD-SEED-77');
    const salvageEvent: SalvageCompletionEvent = {
      id: 1,
      poiId: '16,16-cache-test',
      poiName: 'Encrypted Dead-Drop',
      poiKind: 'SIGNAL_CACHE',
      hazardKind: 'ARMED_SCUTTLE',
      lootSummary: '+1 Encrypted Black Box',
      itemsAwarded: [
        {
          itemId: 'encrypted_black_box',
          itemName: 'Encrypted Black Box',
          quantity: 1,
        },
      ],
    };

    const decoded = tryDecodeSalvageLead({
      globalSeed: state.globalSeed,
      galaxyConfig: state.galaxyConfig,
      currentGridX: state.currentGridX,
      currentGridY: state.currentGridY,
      discovery: state.discovery,
      salvageLeads: [],
      galacticRoute: null,
      salvageEvent,
      worldTime: 42,
      eventCounter: 10,
    });

    expect(decoded.leadEvent).not.toBeNull();
    expect(decoded.leadEvent?.kind).toBe('DECODED');
    expect(decoded.leadEvent?.autoPlotted).toBe(true);
    expect(decoded.nextSalvageLeads.length).toBe(1);
    expect(decoded.nextGalacticRoute).not.toBeNull();
    expect(decoded.nextGalacticRoute!.steps.length).toBeGreaterThanOrEqual(3); // 2+ hops!
    expect(decoded.nextGalacticRoute!.targetQ).toBe(
      decoded.nextSalvageLeads[0].targetQ,
    );
    expect(decoded.nextGalacticRoute!.targetR).toBe(
      decoded.nextSalvageLeads[0].targetR,
    );

    // Does not clobber an existing manual route
    const manualRoute = buildGalacticRoute(16, 16, 19, 16, 'Manual Waypoint');
    const decodedWithManual = tryDecodeSalvageLead({
      globalSeed: state.globalSeed,
      galaxyConfig: state.galaxyConfig,
      currentGridX: state.currentGridX,
      currentGridY: state.currentGridY,
      discovery: state.discovery,
      salvageLeads: [],
      galacticRoute: manualRoute,
      salvageEvent,
      worldTime: 42,
      eventCounter: 10,
    });
    expect(decodedWithManual.leadEvent?.autoPlotted).toBe(false);
    expect(decodedWithManual.nextGalacticRoute).toBe(manualRoute);

    // Arriving at the lead's target sector resolves it and awards finder's bonus Credits
    const lead = decoded.nextSalvageLeads[0];
    const arrival = resolveSalvageLeadsOnArrival({
      salvageLeads: decoded.nextSalvageLeads,
      arrivedQ: lead.targetQ,
      arrivedR: lead.targetR,
      credits: 100,
      eventCounter: 20,
    });
    expect(arrival.arrivedEvent?.kind).toBe('ARRIVED');
    expect(arrival.nextSalvageLeads[0].resolved).toBe(true);
    expect(arrival.nextCredits).toBe(100 + lead.bonusCredits);
  });

  it('triggers salvage lead decoding end-to-end inside updateSimulation upon completing a Signal Cache tether', () => {
    const base = createUniverseState('SIM-LEAD-99');
    const secKey = `${base.currentGridX},${base.currentGridY}`;
    const currentSec = base.sectors[secKey];
    const testCache = {
      id: 'sim-test-cache-1',
      name: 'Black-Box Vault IX',
      kind: 'SIGNAL_CACHE' as const,
      x: 500,
      y: 500,
      radius: 26,
      seed: 12345,
      pulseSpeed: 1,
      pulseOffset: 0,
      color: '#C084FC',
      secondaryColor: '#E9D5FF',
      salvageHazard: 'INTACT' as const,
    };

    let state: UniverseState = {
      ...base,
      sectors: {
        ...base.sectors,
        [secKey]: {
          ...currentSec,
          pois: [...currentSec.pois, testCache],
        },
      },
      ship: {
        ...base.ship,
        x: 540,
        y: 500,
        vx: 0,
        vy: 0,
        isDocked: false,
      },
    };

    // Advance simulation for ~3 seconds so salvage tether completes (2.4s cycle)
    for (let i = 0; i < 65; i++) {
      state = updateSimulation(state, 0.05, {
        moveX: 0,
        moveY: 0,
        shiftBoostHeld: false,
        cruiseToggleJustPressed: false,
        miningBeamHeld: false,
      });
    }

    expect(state.lastSalvageEvent?.poiId).toBe(testCache.id);
    expect(state.salvageLeads.length).toBeGreaterThanOrEqual(1);
    expect(state.galacticRoute).not.toBeNull();
    expect(state.lastSalvageLeadEvent?.kind).toBe('DECODED');
  });
});

describe('Logbook Milestone Payoffs, Archivist Blueprints & Save Persistence', () => {
  it('stacks passive fleet bonuses, grants one-time Credits, and unlocks Archivist Refinery Blueprints at 26 entries', () => {
    const lb0 = buildLogbookWithCount(0);
    expect(getLogbookMilestoneBonuses(lb0).scannerRangeMultiplier).toBe(1);

    const lb10 = buildLogbookWithCount(10);
    const b10 = getLogbookMilestoneBonuses(lb10);
    expect(b10.scannerRangeBonusPct).toBe(12);
    expect(b10.extractionSpeedBonusPct).toBe(15);
    expect(b10.unlockedBlueprintIds).toEqual([]);

    const archivistRecipe = getRefineryRecipeById('archivist-alloy-press')!;
    let state = makeDockedState('ARCHIVIST-TEST');
    state = {
      ...state,
      logbook: lb10,
      outpostWarehouse: { titanium_ore: 20, iron_ore: 20 },
    };
    expect(isRefineryRecipeUnlocked(state, archivistRecipe)).toBe(false);
    expect(queueRefineryJob(state, archivistRecipe.id, 1).queued).toBe(false);

    // Unlock Galactic Archivist (26 entries)
    const lb26 = buildLogbookWithCount(26);
    const b26 = getLogbookMilestoneBonuses(lb26);
    expect(b26.scannerRangeBonusPct).toBe(27);
    expect(b26.refinerySpeedBonusPct).toBe(25);
    expect(b26.unlockedBlueprintIds).toContain('archivist-alloy-press');

    state = { ...state, logbook: lb26 };
    expect(isRefineryRecipeUnlocked(state, archivistRecipe)).toBe(true);
    const queued = queueRefineryJob(state, archivistRecipe.id, 1);
    expect(queued.queued).toBe(true);
    expect(queued.outputQuantity).toBe(2);

    // Milestone one-time Credits grant never double-pays
    const grant1 = evaluateNewLogbookMilestones(lb26, [], 0, 0);
    expect(grant1.nextCredits).toBe(750 + 1500 + 3000 + 6000);
    expect(grant1.nextClaimedMilestones).toEqual([
      'initiate',
      'prospector',
      'naturalist',
      'archivist',
    ]);
    const grant2 = evaluateNewLogbookMilestones(
      lb26,
      grant1.nextClaimedMilestones,
      grant1.nextCredits,
      grant1.nextEventCounter,
    );
    expect(grant2.nextCredits).toBe(grant1.nextCredits);
    expect(grant2.unlockedEvent).toBeNull();
  });

  it('persists Credits, Contracts, Leads, and Claimed Milestones across save export/import and migrates legacy saves', () => {
    let state = makeDockedState('SAVE-PROG-10');
    const accepted = acceptSurveyContract(state, state.offeredContracts[0].id);
    state = {
      ...accepted.nextState,
      credits: 4250,
      completedContractsCount: 2,
      claimedLogbookMilestones: ['initiate'],
      logbook: buildLogbookWithCount(4),
      salvageLeads: [
        {
          id: 'lead-save-1',
          kind: 'ANOMALY_SIGNAL',
          title: 'Anomaly Signal · Magnetar',
          sourcePoiId: 'poi-1',
          sourcePoiName: 'Cache Alpha',
          sourceSectorKey: '16,16',
          targetQ: 19,
          targetR: 15,
          targetSectorKey: '19,15',
          targetSectorName: 'Vespera IX',
          signalDetail: 'Magnetar signature 3 hops away',
          bonusCredits: 600,
          discoveredAt: 100,
          resolved: false,
        },
      ],
    };

    const json = exportSaveJson(state, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const restored = imported.data.state;
    expect(restored.credits).toBe(4250);
    expect(restored.completedContractsCount).toBe(2);
    expect(restored.activeContracts.length).toBe(1);
    expect(restored.activeContracts[0].id).toBe(state.activeContracts[0].id);
    expect(restored.salvageLeads.length).toBe(1);
    expect(restored.salvageLeads[0].targetSectorKey).toBe('19,15');
    expect(restored.claimedLogbookMilestones).toEqual(['initiate']);

    // Simulate a legacy v9 save with 4 logbook entries and no credits/claimedMilestones yet
    const legacyObj = JSON.parse(json);
    legacyObj.saveVersion = 9;
    delete legacyObj.credits;
    delete legacyObj.claimedLogbookMilestones;
    delete legacyObj.offeredContracts;
    delete legacyObj.activeContracts;

    const migrated = importSaveJson(JSON.stringify(legacyObj));
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    // Retroactively awarded the 750 CR Initiate Cartographer stipend and seeded a fresh contract board!
    expect(migrated.data.state.credits).toBe(750);
    expect(migrated.data.state.claimedLogbookMilestones).toEqual(['initiate']);
    expect(migrated.data.state.offeredContracts.length).toBe(4);
  });
});
