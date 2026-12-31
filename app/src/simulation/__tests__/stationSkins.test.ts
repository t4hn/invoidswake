import { describe, expect, it } from 'vitest';
import {
  createUniverseState,
  DEFAULT_STATION_SKIN_ID,
  equipStationSkin,
  getStationSkinSpec,
  isStationSkinUnlocked,
  purchaseStationSkin,
  resolveActiveStationSkinId,
  sanitizeStationSkinId,
  sanitizeUnlockedStationSkins,
  STATION_SKIN_CATALOG,
  STATION_SKIN_CREDIT_COST,
} from '../engine';
import {
  hydrateSaveData,
  loadFallbackOptions,
  migrateSaveData,
  serializeSaveData,
} from '../storage';
import { resolveNpcOutpostVisual } from '../../canvas/npcOutpostSprites';

describe('stationSkins', () => {
  it('initializes a new universe with ORBITAL_RING active and unlocked', () => {
    const state = createUniverseState('SKIN-TEST-SEED');
    expect(state.activeStationSkinId).toBe(DEFAULT_STATION_SKIN_ID);
    expect(state.unlockedStationSkins).toEqual([DEFAULT_STATION_SKIN_ID]);
    expect(isStationSkinUnlocked(state, 'ORBITAL_RING')).toBe(true);
    expect(isStationSkinUnlocked(state, 'TRI_WING_BASTION')).toBe(false);
    expect(isStationSkinUnlocked(state, 'SOLAR_SPIRE')).toBe(false);
  });

  it('prices purchasable skins at 5,000 CR and rejects purchases with insufficient credits', () => {
    const state = {
      ...createUniverseState('SKIN-COST-SEED'),
      credits: STATION_SKIN_CREDIT_COST - 1,
    };
    expect(getStationSkinSpec('TRI_WING_BASTION').costCredits).toBe(5000);
    expect(getStationSkinSpec('SOLAR_SPIRE').costCredits).toBe(5000);

    const res = purchaseStationSkin(state, 'TRI_WING_BASTION');
    expect(res.purchased).toBe(false);
    expect(res.reason).toBe('INSUFFICIENT_CREDITS');
    expect(res.creditsSpent).toBe(0);
    expect(res.nextState.credits).toBe(state.credits);
    expect(res.nextState.activeStationSkinId).toBe('ORBITAL_RING');
  });

  it('purchases, deducts credits, unlocks permanently, and allows free switching back and forth', () => {
    const initial = {
      ...createUniverseState('SKIN-BUY-SEED'),
      credits: 12000,
    };

    const buy1 = purchaseStationSkin(initial, 'TRI_WING_BASTION');
    expect(buy1.purchased).toBe(true);
    expect(buy1.creditsSpent).toBe(5000);
    expect(buy1.nextState.credits).toBe(7000);
    expect(buy1.nextState.activeStationSkinId).toBe('TRI_WING_BASTION');
    expect(buy1.nextState.unlockedStationSkins).toEqual([
      'ORBITAL_RING',
      'TRI_WING_BASTION',
    ]);

    // Buying an already owned skin is rejected and charges nothing
    const dup = purchaseStationSkin(buy1.nextState, 'TRI_WING_BASTION');
    expect(dup.purchased).toBe(false);
    expect(dup.reason).toBe('ALREADY_OWNED');
    expect(dup.nextState.credits).toBe(7000);

    // Switching back to default is free
    const backToDefault = equipStationSkin(buy1.nextState, 'ORBITAL_RING');
    expect(backToDefault.equipped).toBe(true);
    expect(backToDefault.nextState.activeStationSkinId).toBe('ORBITAL_RING');
    expect(backToDefault.nextState.credits).toBe(7000);

    // Re-equipping purchased skin is free
    const backToBastion = equipStationSkin(
      backToDefault.nextState,
      'TRI_WING_BASTION',
    );
    expect(backToBastion.equipped).toBe(true);
    expect(backToBastion.nextState.activeStationSkinId).toBe('TRI_WING_BASTION');
    expect(backToBastion.nextState.credits).toBe(7000);

    // Equipping a still-locked skin fails
    const lockedAttempt = equipStationSkin(
      backToBastion.nextState,
      'SOLAR_SPIRE',
    );
    expect(lockedAttempt.equipped).toBe(false);
    expect(lockedAttempt.reason).toBe('LOCKED');
  });

  it('persists and sanitizes station skins across save/load round-trips and legacy saves', () => {
    const initial = {
      ...createUniverseState('SKIN-SAVE-SEED'),
      credits: 10000,
    };
    const bought = purchaseStationSkin(initial, 'SOLAR_SPIRE').nextState;
    const saved = serializeSaveData(bought, loadFallbackOptions());
    expect(saved.activeStationSkinId).toBe('SOLAR_SPIRE');
    expect(saved.unlockedStationSkins).toEqual(['ORBITAL_RING', 'SOLAR_SPIRE']);

    const validated = migrateSaveData(saved);
    expect(validated).not.toBeNull();
    const { state: hydrated } = hydrateSaveData(validated!);
    expect(hydrated.activeStationSkinId).toBe('SOLAR_SPIRE');
    expect(hydrated.unlockedStationSkins).toEqual([
      'ORBITAL_RING',
      'SOLAR_SPIRE',
    ]);

    // Legacy save with missing/invalid skin fields safely defaults to ORBITAL_RING
    const legacy = { ...saved } as Record<string, unknown>;
    delete legacy.activeStationSkinId;
    delete legacy.unlockedStationSkins;
    const migratedLegacy = migrateSaveData(legacy);
    expect(migratedLegacy?.activeStationSkinId).toBe('ORBITAL_RING');
    expect(migratedLegacy?.unlockedStationSkins).toEqual(['ORBITAL_RING']);

    expect(sanitizeStationSkinId('BOGUS')).toBe('ORBITAL_RING');
    expect(sanitizeUnlockedStationSkins(['BOGUS', 'SOLAR_SPIRE'])).toEqual([
      'ORBITAL_RING',
      'SOLAR_SPIRE',
    ]);
    expect(
      resolveActiveStationSkinId({ activeStationSkinId: 'TRI_WING_BASTION' }),
    ).toBe('TRI_WING_BASTION');
  });

  it('deterministically mixes shared station sprites and procedural archetypes for NPC outposts', () => {
    const seenKinds = new Set<string>();
    const seenSpriteSkins = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const faction = {
        id: `npc-faction-${i}`,
        outpost: {
          stationName: `Outpost ${i} Bastion`,
          planetIndex: 0,
          anchorX: 0,
          anchorY: 0,
          orbitRadius: 100,
          orbitSpeed: 0.01,
          initialAngle: 0,
          dockingRingRadius: 200,
          stationRadius: 44,
        },
      };
      const first = resolveNpcOutpostVisual(faction);
      const second = resolveNpcOutpostVisual(faction);
      expect(first).toEqual(second);
      seenKinds.add(first.kind);
      if (first.kind === 'SPRITE') {
        seenSpriteSkins.add(first.skinId);
      }
    }

    expect(seenKinds.has('SPRITE')).toBe(true);
    expect(seenKinds.has('PROCEDURAL')).toBe(true);
    for (const spec of STATION_SKIN_CATALOG) {
      expect(seenSpriteSkins.has(spec.id)).toBe(true);
    }
  });
});
