import { describe, expect, it } from 'vitest';
import { createUniverseState } from '../engine';
import { getActiveOwnedShip } from '../ships';
import {
  CURRENT_SAVE_VERSION,
  DEFAULT_SAVED_OPTIONS,
  exportSaveJson,
  importSaveJson,
} from '../storage';

describe('storage', () => {
  it('round-trips a full universe state and options through JSON export/import', () => {
    const base = createUniverseState('VEGA-404K');
    const activeShip = getActiveOwnedShip(base.hangarShips, base.activeShipId);

    const modified = {
      ...base,
      worldTime: 432.5,
      hangarShips: base.hangarShips.map((s) =>
        s.id === activeShip.id
          ? {
              ...s,
              customName: 'Starstrider IV',
              totalDistanceFlown: 12345,
              cargo: [{ itemId: 'titanium_ore', quantity: 24 }],
            }
          : s,
      ),
      outpostWarehouse: {
        iron_ore: 150,
        quantum_crystal: 7,
      },
      bookmarks: {
        '16,16': {
          sectorKey: '16,16',
          gridX: 16,
          gridY: 16,
          label: 'Home System',
          createdAt: 1700000000000,
        },
      },
    };

    const options = {
      ...DEFAULT_SAVED_OPTIONS,
      joystickSide: 'left' as const,
      muted: true,
      uiTheme: 'obsidian_emerald' as const,
    };

    const json = exportSaveJson(modified, options);
    const parsed = JSON.parse(json) as { saveVersion: number };
    expect(parsed.saveVersion).toBe(CURRENT_SAVE_VERSION);

    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const restored = imported.data.state;
    expect(restored.globalSeed).toBe('VEGA-404K');
    expect(restored.worldTime).toBeCloseTo(432.5, 4);
    expect(restored.outpostWarehouse).toEqual({
      iron_ore: 150,
      quantum_crystal: 7,
    });
    expect(restored.bookmarks['16,16']?.label).toBe('Home System');

    const restoredShip = getActiveOwnedShip(
      restored.hangarShips,
      restored.activeShipId,
    );
    expect(restoredShip.customName).toBe('Starstrider IV');
    expect(restoredShip.totalDistanceFlown).toBe(12345);
    expect(restoredShip.cargo).toEqual([
      { itemId: 'titanium_ore', quantity: 24 },
    ]);

    expect(imported.data.options.joystickSide).toBe('left');
    expect(imported.data.options.muted).toBe(true);
    expect(imported.data.options.uiTheme).toBe('obsidian_emerald');
  });

  it('migrates legacy resource IDs losslessly during save import', () => {
    const base = createUniverseState('HELIOS-265X');
    const json = exportSaveJson(base, DEFAULT_SAVED_OPTIONS);
    const raw = JSON.parse(json) as Record<string, unknown>;

    // Inject legacy pre-v6 resource IDs into warehouse
    raw.outpostWarehouse = {
      ferro_nickel: 40,
      degenerate_neutronium: 3,
      tachyon_ash: 2,
    };

    const imported = importSaveJson(JSON.stringify(raw));
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(imported.data.state.outpostWarehouse).toEqual({
      iron_ore: 40,
      quantum_crystal: 3,
      void_matter: 2,
    });
  });

  it('rejects empty, malformed, or unrecognized save payloads cleanly', () => {
    expect(importSaveJson('').ok).toBe(false);
    expect(importSaveJson('{not valid json').ok).toBe(false);
    expect(importSaveJson('{"hello": "world"}').ok).toBe(false);
  });
});
