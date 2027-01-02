import { describe, expect, it } from 'vitest';
import { createUniverseState } from '../engine';
import {
  DEFAULT_STATION_DECK_ORDER,
  formatStationDeckCode,
  isDefaultStationDeckOrder,
  LOCKED_TOP_STATION_DECK,
  moveStationDeckByDelta,
  reorderStationDeck,
  sanitizeStationDeckOrder,
} from '../stationLayout';
import {
  DEFAULT_SAVED_OPTIONS,
  exportSaveJson,
  importSaveJson,
} from '../storage';

describe('Outpost Station Deck Layout & Reordering', () => {
  it('defaults Command Bridge to Deck 01 and always locks it to index 0 when sanitizing', () => {
    expect(DEFAULT_STATION_DECK_ORDER[0]).toBe(LOCKED_TOP_STATION_DECK);
    expect(isDefaultStationDeckOrder(DEFAULT_STATION_DECK_ORDER)).toBe(true);
    expect(formatStationDeckCode(0)).toBe('DECK 01');
    expect(formatStationDeckCode(4)).toBe('DECK 05');

    // Even if malformed/tampered data puts BRIDGE elsewhere or drops decks, sanitize restores invariant
    const sanitized = sanitizeStationDeckOrder([
      'STORAGE',
      'BRIDGE',
      'REFINERY',
      'INVALID_DECK',
      'STORAGE',
    ]);
    expect(sanitized[0]).toBe('BRIDGE');
    expect(sanitized).toEqual([
      'BRIDGE',
      'STORAGE',
      'REFINERY',
      'SHIPYARD',
      'REPAIR_UPGRADE',
      'OBSERVATORY',
      'HYDROPONICS',
      'BIO_TERRARIUM',
      'POWER_CORE',
      'CREW_QUARTERS',
      'DEFENCE',
      'TREASURY',
    ]);
  });

  it('reorders decks 02-05 freely while refusing to move or displace Command Bridge', () => {
    // Attempting to move BRIDGE does nothing
    expect(
      reorderStationDeck(DEFAULT_STATION_DECK_ORDER, 'BRIDGE', 3),
    ).toEqual([...DEFAULT_STATION_DECK_ORDER]);

    // Dropping STORAGE onto index 0 clamps safely to index 1 (directly under BRIDGE)
    const movedTop = reorderStationDeck(
      DEFAULT_STATION_DECK_ORDER,
      'STORAGE',
      0,
    );
    expect(movedTop).toEqual([
      'BRIDGE',
      'STORAGE',
      'SHIPYARD',
      'REPAIR_UPGRADE',
      'REFINERY',
      'OBSERVATORY',
      'HYDROPONICS',
      'BIO_TERRARIUM',
      'POWER_CORE',
      'CREW_QUARTERS',
      'DEFENCE',
      'TREASURY',
    ]);
    expect(isDefaultStationDeckOrder(movedTop)).toBe(false);

    // Moving STORAGE up/down respects boundaries
    const nudgedUp = moveStationDeckByDelta(movedTop, 'STORAGE', -1);
    expect(nudgedUp).toEqual(movedTop); // Already at Deck 02 directly below Bridge

    const nudgedDown = moveStationDeckByDelta(movedTop, 'STORAGE', 1);
    expect(nudgedDown).toEqual([
      'BRIDGE',
      'SHIPYARD',
      'STORAGE',
      'REPAIR_UPGRADE',
      'REFINERY',
      'OBSERVATORY',
      'HYDROPONICS',
      'BIO_TERRARIUM',
      'POWER_CORE',
      'CREW_QUARTERS',
      'DEFENCE',
      'TREASURY',
    ]);
  });

  it('persists custom station deck order across save export and import', () => {
    const state = createUniverseState('STATION-LAYOUT-01');
    const customOrder = reorderStationDeck(
      reorderStationDeck(DEFAULT_STATION_DECK_ORDER, 'REFINERY', 1),
      'STORAGE',
      2,
    );
    expect(customOrder).toEqual([
      'BRIDGE',
      'REFINERY',
      'STORAGE',
      'SHIPYARD',
      'REPAIR_UPGRADE',
      'OBSERVATORY',
      'HYDROPONICS',
      'BIO_TERRARIUM',
      'POWER_CORE',
      'CREW_QUARTERS',
      'DEFENCE',
      'TREASURY',
    ]);

    const json = exportSaveJson(state, {
      ...DEFAULT_SAVED_OPTIONS,
      stationDeckOrder: customOrder,
    });
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(imported.data.options.stationDeckOrder).toEqual(customOrder);
  });
});
