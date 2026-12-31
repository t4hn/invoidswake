import { describe, expect, it } from 'vitest';
import {
  applyWarehouseAdditions,
  canCommissionSystemVessel,
  commissionPlayerSystemVessel,
  createAmbientNpcVesselsForSector,
  getMaxPlayerSystemVesselsPerSector,
  SURVEYOR_CYCLE_CREDIT_REWARD,
  tickLocalSystemVessels,
} from '../systemFleet';
import { createUniverseState } from '../engine';
import { sectorKey } from '../orbitalMath';
import { generateSector } from '../worldGen';

describe('Autonomous Local System Fleet (Player & NPC Enclaves)', () => {
  it('commissions player local ships, deducts costs, and enforces Shipyard Mk sector cap', () => {
    let state = createUniverseState('SYS-FLEET-1');
    const cap = getMaxPlayerSystemVesselsPerSector(state);
    expect(cap).toBe(2);

    state = {
      ...state,
      credits: 5000,
      outpostWarehouse: {
        ...state.outpostWarehouse,
        structural_plating: 20,
        conduit_coil: 20,
        avionics_core: 20,
        reinforced_alloy: 20,
      },
    };

    const r1 = commissionPlayerSystemVessel(
      state,
      'MINER',
      state.currentGridX,
      state.currentGridY,
    );
    expect(r1.vessel).not.toBeNull();
    expect(r1.nextState.playerSystemVessels).toHaveLength(1);
    expect(r1.nextState.credits).toBeLessThan(state.credits);

    const r2 = commissionPlayerSystemVessel(
      r1.nextState,
      'SURVEYOR',
      state.currentGridX,
      state.currentGridY,
    );
    expect(r2.vessel).not.toBeNull();
    expect(r2.nextState.playerSystemVessels).toHaveLength(2);

    // 3rd utility ship blocked at Mk I Shipyard cap (2)
    const check3 = canCommissionSystemVessel(
      r2.nextState,
      'MINER',
      state.currentGridX,
      state.currentGridY,
    );
    expect(check3.allowed).toBe(false);
    expect(check3.reason).toBe('CAP_REACHED');

    // PATROL now requires Defence Deck Mk I
    const checkPatrol = canCommissionSystemVessel(
      r2.nextState,
      'PATROL',
      state.currentGridX,
      state.currentGridY,
    );
    expect(checkPatrol.allowed).toBe(false);
    expect(checkPatrol.reason).toBe('DEFENCE_DECK_REQUIRED');
  });

  it('runs full MINER and SURVEYOR autonomous cycles yielding warehouse ore and Credits', () => {
    let state = createUniverseState('SYS-FLEET-CYCLES-2');
    state = {
      ...state,
      credits: 5000,
      outpostWarehouse: {
        structural_plating: 10,
        conduit_coil: 10,
        avionics_core: 10,
      },
    };

    const r1 = commissionPlayerSystemVessel(
      state,
      'MINER',
      state.currentGridX,
      state.currentGridY,
    );
    const r2 = commissionPlayerSystemVessel(
      r1.nextState,
      'SURVEYOR',
      state.currentGridX,
      state.currentGridY,
    );

    const sector =
      r2.nextState.sectors[
        sectorKey(r2.nextState.currentGridX, r2.nextState.currentGridY)
      ];
    const anchor = { x: 0, y: 1200 };

    // Newly commissioned vessels start in BUILDING and launch once construction finishes
    expect(r2.nextState.playerSystemVessels.every((v) => v.activity === 'BUILDING')).toBe(true);
    const launched = tickLocalSystemVessels(
      r2.nextState.playerSystemVessels,
      sector,
      anchor,
      0,
      state.globalSeed,
      150,
    ).vessels;
    expect(launched.every((v) => v.activity === 'OUTBOUND')).toBe(true);

    // Place vessels close to their targets so cycles finish quickly in test
    let vessels = launched.map((v) => ({
      ...v,
      x: v.targetX - 40,
      y: v.targetY,
    }));

    let warehouse = { ...r2.nextState.outpostWarehouse };
    let totalCredits = 0;
    let sawMiningBeam = false;
    let sawSurveyPulse = false;

    for (let i = 0; i < 120; i++) {
      const res = tickLocalSystemVessels(
        vessels,
        sector,
        anchor,
        i * 0.5,
        state.globalSeed,
        0.5,
      );
      vessels = res.vessels;
      if (vessels.some((v) => v.role === 'MINER' && v.effectActive)) {
        sawMiningBeam = true;
      }
      if (vessels.some((v) => v.role === 'SURVEYOR' && v.effectActive)) {
        sawSurveyPulse = true;
      }
      warehouse = applyWarehouseAdditions(warehouse, res.warehouseAdditions);
      totalCredits += res.creditsEarned;
    }

    expect(sawMiningBeam).toBe(true);
    expect(sawSurveyPulse).toBe(true);
    expect(totalCredits).toBeGreaterThanOrEqual(SURVEYOR_CYCLE_CREDIT_REWARD);

    const miner = vessels.find((v) => v.role === 'MINER')!;
    expect(miner.cyclesCompleted).toBeGreaterThanOrEqual(1);
    const totalOreUnits = Object.entries(warehouse)
      .filter(([id]) => id.endsWith('_ore'))
      .reduce((sum, [, qty]) => sum + qty, 0);
    expect(totalOreUnits).toBeGreaterThanOrEqual(3);
  });

  it('spawns ambient local NPC enclave vessels in NPC capital sectors with faction colors', () => {
    const state = createUniverseState('SYS-FLEET-NPC-3');
    const faction = state.npcFactions[0];
    const capSector = generateSector(
      state.globalSeed,
      faction.capitalQ,
      faction.capitalR,
      state.galaxyConfig,
    );

    const npcVessels = createAmbientNpcVesselsForSector(faction, capSector, 0);
    expect(npcVessels.length).toBeGreaterThanOrEqual(2);
    expect(npcVessels.some((v) => v.role === 'PATROL')).toBe(true);
    expect(npcVessels.some((v) => v.role === 'SURVEYOR')).toBe(true);
    for (const v of npcVessels) {
      expect(v.ownerKind).toBe('NPC_FACTION');
      expect(v.ownerFactionId).toBe(faction.id);
      expect(v.accentColor).toBe(faction.colorHex);
      expect(v.liveryId).toBe(faction.liveryId);
    }
  });

  it('ticks player MINER and SURVEYOR vessels passively while the player is off-sector', () => {
    let state = createUniverseState('SYS-FLEET-OFFSEC-4');
    state = {
      ...state,
      credits: 5000,
      outpostWarehouse: {
        structural_plating: 10,
        conduit_coil: 10,
        avionics_core: 10,
      },
    };
    const r1 = commissionPlayerSystemVessel(
      state,
      'MINER',
      state.currentGridX,
      state.currentGridY,
    );
    const r2 = commissionPlayerSystemVessel(
      r1.nextState,
      'SURVEYOR',
      state.currentGridX,
      state.currentGridY,
    );

    // Simulate player occupying a distant sector (5, 5): first finish construction, then tick passive cycles
    const distantSector = generateSector(state.globalSeed, 5, 5, state.galaxyConfig);
    const builtOffSector = tickLocalSystemVessels(
      r2.nextState.playerSystemVessels,
      distantSector,
      { x: 0, y: 0 },
      120,
      state.globalSeed,
      120,
      r2.nextState.sectors,
    );
    expect(builtOffSector.vessels.every((v) => v.activity === 'OUTBOUND')).toBe(true);

    const res = tickLocalSystemVessels(
      builtOffSector.vessels,
      distantSector,
      { x: 0, y: 0 },
      180,
      state.globalSeed,
      30,
      r2.nextState.sectors,
    );

    expect(res.warehouseAdditions.length).toBeGreaterThanOrEqual(1);
    expect(res.creditsEarned).toBeGreaterThanOrEqual(SURVEYOR_CYCLE_CREDIT_REWARD);
  });
});
