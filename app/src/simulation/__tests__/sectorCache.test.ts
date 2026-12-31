import { describe, expect, it } from 'vitest';
import { createUniverseState, DEFAULT_SEED } from '../engine';
import {
  ensureSectorCached,
  getOrGenerateSector,
  pruneSectorCache,
} from '../sectorCache';
import { sectorKey } from '../worldGen';

describe('sectorCache bounded LRU pruning', () => {
  it('evicts oldest unpinned sectors once count exceeds maxEntries while preserving pinned sectors', () => {
    const state = createUniverseState(DEFAULT_SEED);
    const sectors = { ...state.sectors };

    // Populate 30 extra sectors far away from (16, 16)
    for (let i = 0; i < 30; i++) {
      ensureSectorCached(sectors, state.globalSeed, 100 + i, 100, state.galaxyConfig);
    }

    const bookmarkedKey = sectorKey(100, 100);
    const sightedKey = sectorKey(101, 100);
    const claimedKey = sectorKey(102, 100);

    const pruned = pruneSectorCache(sectors, {
      currentGridX: state.currentGridX,
      currentGridY: state.currentGridY,
      homeBase: state.homeBase,
      bookmarks: { [bookmarkedKey]: { sectorKey: bookmarkedKey } },
      bioSightings: { [sightedKey]: ['AETHER_JELLY'] },
      claimedTerritories: { [claimedKey]: { q: 102, r: 100 } },
      maxEntries: 15,
    });

    expect(Object.keys(pruned).length).toBe(15);
    // Current sector and home base remain pinned
    expect(pruned[sectorKey(state.currentGridX, state.currentGridY)]).toBeDefined();
    // Explicitly pinned distant sectors remain
    expect(pruned[bookmarkedKey]).toBeDefined();
    expect(pruned[sightedKey]).toBeDefined();
    expect(pruned[claimedKey]).toBeDefined();
    // Oldest unpinned distant sector (103, 100) should have been evicted
    expect(pruned[sectorKey(103, 100)]).toBeUndefined();
    // Most recently added distant sector (129, 100) should still be cached
    expect(pruned[sectorKey(129, 100)]).toBeDefined();
  });

  it('refreshes LRU recency when ensureSectorCached hits an existing sector', () => {
    const state = createUniverseState(DEFAULT_SEED);
    const sectors = { ...state.sectors };

    for (let i = 0; i < 20; i++) {
      ensureSectorCached(sectors, state.globalSeed, 200 + i, 200, state.galaxyConfig);
    }

    // Touch the oldest distant sector so it moves to the tail of LRU order
    ensureSectorCached(sectors, state.globalSeed, 200, 200, state.galaxyConfig);

    const pruned = pruneSectorCache(sectors, {
      currentGridX: state.currentGridX,
      currentGridY: state.currentGridY,
      homeBase: state.homeBase,
      maxEntries: 12,
    });

    // (200, 200) was refreshed so it survives; (201, 200) was oldest untouched and gets evicted
    expect(pruned[sectorKey(200, 200)]).toBeDefined();
    expect(pruned[sectorKey(201, 200)]).toBeUndefined();
  });

  it('deterministically regenerates evicted sectors and re-hydrates sightings via getOrGenerateSector', () => {
    const state = createUniverseState(DEFAULT_SEED);
    const targetQ = 42;
    const targetR = -17;
    const key = sectorKey(targetQ, targetR);

    expect(state.sectors[key]).toBeUndefined();

    const stateWithSightings = {
      ...state,
      bioSightings: { ...state.bioSightings, [key]: ['VOID_LEVIATHAN' as const] },
      phenomenonSightings: {
        ...state.phenomenonSightings,
        [key]: ['MAGNETAR' as const],
      },
    };

    const regenerated = getOrGenerateSector(stateWithSightings, targetQ, targetR);
    expect(regenerated.gridX).toBe(targetQ);
    expect(regenerated.gridY).toBe(targetR);
    expect(regenerated.sightedSpecies).toContain('VOID_LEVIATHAN');
    expect(regenerated.sightedPhenomena).toContain('MAGNETAR');
  });
});
