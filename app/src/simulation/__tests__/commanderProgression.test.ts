import { describe, expect, it } from 'vitest';
import {
  awardProgressionXp,
  COMMANDER_LEVEL_XP_THRESHOLDS,
  COMMANDER_SKILL_ORDER,
  computeCommanderBonuses,
  computeHostileDestroyedXp,
  computeMiningHarvestXp,
  computeSalvageCompletionXp,
  createInitialProgressionState,
  getCommanderLevelInfo,
  getSkillLevelInfo,
  grantStateXp,
  MAX_COMMANDER_LEVEL,
  MAX_SKILL_LEVEL,
  sanitizeProgressionState,
  SKILL_LEVEL_XP_THRESHOLDS,
} from '../progression';
import { createUniverseState } from '../engine';
import { harvestHydroponicsBed, plantHydroponicsCrop } from '../hydroponics';
import { claimSurveyContract } from '../contracts';
import { installShipUpgrade } from '../upgrades';
import {
  DEFAULT_SAVED_OPTIONS,
  exportSaveJson,
  importSaveJson,
} from '../storage';

describe('Commander & Discipline XP Progression', () => {
  it('defines strictly ascending XP thresholds for Commander and Discipline levels', () => {
    expect(COMMANDER_LEVEL_XP_THRESHOLDS.length).toBe(MAX_COMMANDER_LEVEL);
    expect(COMMANDER_LEVEL_XP_THRESHOLDS[0]).toBe(0);
    for (let i = 1; i < COMMANDER_LEVEL_XP_THRESHOLDS.length; i++) {
      expect(COMMANDER_LEVEL_XP_THRESHOLDS[i]).toBeGreaterThan(
        COMMANDER_LEVEL_XP_THRESHOLDS[i - 1],
      );
    }

    expect(SKILL_LEVEL_XP_THRESHOLDS.length).toBe(MAX_SKILL_LEVEL);
    expect(SKILL_LEVEL_XP_THRESHOLDS[0]).toBe(0);
    for (let i = 1; i < SKILL_LEVEL_XP_THRESHOLDS.length; i++) {
      expect(SKILL_LEVEL_XP_THRESHOLDS[i]).toBeGreaterThan(
        SKILL_LEVEL_XP_THRESHOLDS[i - 1],
      );
    }
  });

  it('computes accurate level progress ratios and max-level caps', () => {
    const lv1 = getCommanderLevelInfo(0);
    expect(lv1.level).toBe(1);
    expect(lv1.xpIntoLevel).toBe(0);
    expect(lv1.xpNeededForNext).toBe(COMMANDER_LEVEL_XP_THRESHOLDS[1]);
    expect(lv1.progressRatio).toBe(0);
    expect(lv1.isMaxLevel).toBe(false);

    const midXp = Math.floor(COMMANDER_LEVEL_XP_THRESHOLDS[1] / 2);
    const mid = getCommanderLevelInfo(midXp);
    expect(mid.level).toBe(1);
    expect(mid.progressRatio).toBeCloseTo(0.5, 2);

    const maxThreshold =
      COMMANDER_LEVEL_XP_THRESHOLDS[COMMANDER_LEVEL_XP_THRESHOLDS.length - 1];
    const maxed = getCommanderLevelInfo(maxThreshold + 500);
    expect(maxed.level).toBe(MAX_COMMANDER_LEVEL);
    expect(maxed.isMaxLevel).toBe(true);
    expect(maxed.nextLevelXp).toBeNull();
    expect(maxed.progressRatio).toBe(1);
  });

  it('awards XP to both the discipline and overall Commander XP and emits level-up events', () => {
    const initial = createInitialProgressionState();

    // Cross Skill Lv 2 (150 XP) without crossing Commander Lv 2 (250 XP)
    const step1 = awardProgressionXp({
      progression: initial,
      skillId: 'MINING',
      amount: 160,
      eventCounter: 10,
      lastLevelUpEvent: null,
    });
    expect(step1.progression.totalXp).toBe(160);
    expect(step1.progression.skillXp.MINING).toBe(160);
    expect(step1.skillLeveledUp).toBe(true);
    expect(step1.commanderLeveledUp).toBe(false);
    expect(step1.levelUpEvent).toEqual({
      id: 11,
      kind: 'SKILL',
      skillId: 'MINING',
      previousLevel: 1,
      newLevel: 2,
      xpAwarded: 160,
      sourceSkill: 'MINING',
    });

    // Cross Commander Lv 2 (250 XP) via Combat
    const step2 = awardProgressionXp({
      progression: step1.progression,
      skillId: 'COMBAT',
      amount: 100,
      eventCounter: step1.eventCounter,
      lastLevelUpEvent: step1.lastLevelUpEvent,
    });
    expect(step2.progression.totalXp).toBe(260);
    expect(step2.progression.skillXp.COMBAT).toBe(100);
    expect(step2.commanderLeveledUp).toBe(true);
    expect(step2.levelUpEvent?.kind).toBe('COMMANDER');
    expect(step2.levelUpEvent?.newLevel).toBe(2);
    expect(step2.levelUpEvent?.sourceSkill).toBe('COMBAT');
  });

  it('awards XP across Farming, Contracts, and Ship Upgrades', () => {
    let state = createUniverseState('CMD-XP-SEED');
    state = {
      ...state,
      credits: 5000,
      stationDecks: {
        ...state.stationDecks,
        HYDROPONICS: 1,
        REPAIR_UPGRADE: 1,
      },
      outpostWarehouse: {
        ...state.outpostWarehouse,
        water_ice: 20,
        verdant_spores: 10,
        structural_plating: 20,
        titanium_alloy: 20,
        iron_ore: 50,
      },
      ship: {
        ...state.ship,
        isDocked: true,
        dockedStationName: 'Home Outpost',
      },
    };

    // 1. Hydroponics harvest grants FARMING + Commander XP
    const planted = plantHydroponicsCrop(state, 0, 'lumen_kelp');
    expect(planted.planted).toBe(true);
    const grownState = {
      ...planted.nextState,
      hydroponicsState: {
        ...planted.nextState.hydroponicsState,
        beds: planted.nextState.hydroponicsState.beds.map((b) => ({
          ...b,
          elapsedSeconds: b.totalDurationSeconds,
        })),
      },
    };
    const harvested = harvestHydroponicsBed(grownState, 0);
    expect(harvested.totalXpGained).toBeGreaterThan(0);
    expect(harvested.nextState.progression.skillXp.FARMING).toBe(
      harvested.totalXpGained,
    );
    expect(harvested.nextState.progression.totalXp).toBe(
      harvested.totalXpGained,
    );

    // 2. Ship upgrade installation grants ENGINEERING XP
    const upgRes = installShipUpgrade(
      harvested.nextState,
      harvested.nextState.activeShipId,
      'HULL_PLATING',
    );
    expect(upgRes.installed).toBe(true);
    expect(upgRes.nextState.progression.skillXp.ENGINEERING).toBe(25);
    expect(upgRes.nextState.progression.totalXp).toBe(
      harvested.totalXpGained + 25,
    );

    // 3. Claiming a completed Survey Contract grants category-matched XP
    const sampleContract = upgRes.nextState.offeredContracts[0];
    const withCompleted = {
      ...upgRes.nextState,
      activeContracts: [
        {
          ...sampleContract,
          status: 'COMPLETED' as const,
          progress: sampleContract.target,
        },
      ],
    };
    const claimed = claimSurveyContract(withCompleted, sampleContract.id);
    expect(claimed.claimed).toBe(true);
    expect(claimed.nextState.progression.totalXp).toBeGreaterThan(
      upgRes.nextState.progression.totalXp,
    );
  });

  it('scales mining, salvage, and combat XP helpers sensibly', () => {
    const commonMine = computeMiningHarvestXp({
      id: 1,
      itemId: 'iron_ore',
      itemName: 'Iron Ore',
      quantity: 2,
      targetName: 'Belt',
      accentColor: '#94A3B8',
    });
    const exoticMine = computeMiningHarvestXp({
      id: 2,
      itemId: 'void_matter',
      itemName: 'Void Matter',
      quantity: 2,
      targetName: 'Rift',
      accentColor: '#C084FC',
    });
    expect(exoticMine).toBeGreaterThan(commonMine);

    const safeSalvage = computeSalvageCompletionXp({
      id: 3,
      poiId: 'poi-1',
      poiName: 'Derelict',
      poiKind: 'DERELICT_WRECK',
      hazardKind: 'INTACT',
      lootSummary: '2x Scrap',
      itemsAwarded: [{ itemId: 'salvage_hull_scrap', itemName: 'Scrap', quantity: 2 }],
    });
    const armedSalvage = computeSalvageCompletionXp({
      id: 4,
      poiId: 'poi-2',
      poiName: 'Armed Wreck',
      poiKind: 'DERELICT_WRECK',
      hazardKind: 'ARMED_SCUTTLE',
      lootSummary: '2x Scrap',
      itemsAwarded: [{ itemId: 'salvage_hull_scrap', itemName: 'Scrap', quantity: 2 }],
    });
    expect(armedSalvage).toBeGreaterThan(safeSalvage);

    const droneXp = computeHostileDestroyedXp({
      id: 5,
      hostileId: 'h-1',
      archetypeId: 'SENTINEL_DRONE',
      name: 'Sentinel Defense Drone',
      bountyCredits: 75,
      lootItemId: null,
      lootItemName: null,
      lootQuantity: 0,
      x: 0,
      y: 0,
    });
    const apexXp = computeHostileDestroyedXp({
      id: 6,
      hostileId: 'h-2',
      archetypeId: 'RIFT_STALKER',
      name: 'Rift Stalker',
      bountyCredits: 320,
      variantRarity: 'APEX',
      lootItemId: null,
      lootItemName: null,
      lootQuantity: 0,
      x: 0,
      y: 0,
    });
    expect(apexXp).toBeGreaterThan(droneXp);
  });

  it('round-trips progression through save export/import and backfills legacy farmingXp on older saves', () => {
    let state = createUniverseState('SAVE-XP-SEED');
    for (const skillId of COMMANDER_SKILL_ORDER) {
      state = grantStateXp(state, skillId, 40);
    }

    const json = exportSaveJson(state, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(imported.data.state.progression.totalXp).toBe(
      40 * COMMANDER_SKILL_ORDER.length,
    );
    for (const skillId of COMMANDER_SKILL_ORDER) {
      expect(imported.data.state.progression.skillXp[skillId]).toBe(40);
    }
    expect(imported.data.state.lastLevelUpEvent).toBeNull();

    // Simulate legacy save with no `progression` field but existing hydroponics farmingXp
    const legacyRaw = JSON.parse(json) as Record<string, unknown>;
    delete legacyRaw.progression;
    legacyRaw.hydroponicsState = {
      beds: [],
      farmingXp: 185,
      totalHarvests: 6,
      rareHarvests: 1,
      goldenHarvests: 0,
      harvestRollCounter: 6,
    };

    const migrated = importSaveJson(JSON.stringify(legacyRaw));
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.data.state.progression.skillXp.FARMING).toBe(185);
    expect(migrated.data.state.progression.totalXp).toBe(185);
  });

  it('sanitizes malformed progression payloads and returns neutral v1 bonuses', () => {
    const clean = sanitizeProgressionState({
      totalXp: -50,
      skillXp: { MINING: 120.9, COMBAT: 'invalid', SALVAGE: -10 },
    });
    expect(clean.skillXp.MINING).toBe(120);
    expect(clean.skillXp.COMBAT).toBe(0);
    expect(clean.skillXp.SALVAGE).toBe(0);
    expect(clean.totalXp).toBe(120);

    expect(getSkillLevelInfo(clean.skillXp.MINING).level).toBe(1);
    expect(computeCommanderBonuses(clean)).toEqual({
      miningSpeedBonusPct: 0,
      combatDamageBonusPct: 0,
      salvageSpeedBonusPct: 0,
      scannerRangeBonusPct: 0,
      farmingSpeedBonusPct: 0,
      engineeringSpeedBonusPct: 0,
    });
  });
});
