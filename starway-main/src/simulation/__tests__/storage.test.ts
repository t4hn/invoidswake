import { describe, expect, it } from 'vitest';
import { createUniverseState } from '../engine';
import { createDefaultGalaxyConfig } from '../galaxyConfig';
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

  it('round-trips full playerIdentity through save export and import', () => {
    const base = createUniverseState('SOLSTICE-777', {
      playerIdentity: {
        empireName: 'Kestrel Free Haulers',
        shortCode: 'KFH',
        polityType: 'MERCHANT_LINE',
        motto: 'Open bays for any honest dock.',
        commanderName: 'Nadia Sato',
        commanderCallsign: 'TRANSIT',
        originId: 'FREE_HAULERS',
        starterLiveryId: 'SOLAR_VANGUARD',
        homeStationName: 'Kestrel Depot',
        flagshipName: 'MSV Amber Drift',
        heraldry: {
          primaryColor: '#F59E0B',
          accentColor: '#FDE047',
          emblemShape: 'DIAMOND',
          emblemIcon: 'CRATE',
        },
      },
    });

    const json = exportSaveJson(base, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(imported.data.state.playerIdentity).toEqual(base.playerIdentity);
    expect(imported.data.state.stationColors.primaryColor).toBe('#F59E0B');
    expect(imported.data.state.hangarShips[0]?.liveryId).toBe('SOLAR_VANGUARD');
    expect(imported.data.state.hangarShips[0]?.customName).toBe(
      'MSV Amber Drift',
    );
  });

  it('sanitizes missing or malformed playerIdentity payloads cleanly on import', () => {
    const base = createUniverseState('HELIOS-265X');
    const json = exportSaveJson(base, DEFAULT_SAVED_OPTIONS);
    const raw = JSON.parse(json) as Record<string, unknown>;

    delete raw.playerIdentity;
    const missingImported = importSaveJson(JSON.stringify(raw));
    expect(missingImported.ok).toBe(true);
    if (missingImported.ok) {
      expect(missingImported.data.state.playerIdentity.empireName).toBe(
        'Starway Charter',
      );
      expect(missingImported.data.state.playerIdentity.shortCode).toBe('STW');
    }

    raw.playerIdentity = {
      empireName: '   ',
      shortCode: '!',
      starterLiveryId: 'WAKE_SOVEREIGN',
      heraldry: {
        primaryColor: 'INVALID',
        accentColor: '#123456',
        emblemShape: 'NOPE',
        emblemIcon: 'NOPE',
      },
    };
    const malformedImported = importSaveJson(JSON.stringify(raw));
    expect(malformedImported.ok).toBe(true);
    if (!malformedImported.ok) return;

    const pid = malformedImported.data.state.playerIdentity;
    expect(pid.empireName).toBe('Starway Charter');
    expect(pid.shortCode).toBe('SCH');
    expect(pid.starterLiveryId).toBe('STANDARD');
    expect(pid.heraldry).toEqual({
      primaryColor: '#38BDF8',
      accentColor: '#123456',
      emblemShape: 'HEX',
      emblemIcon: 'COMPASS',
    });
  });

  it('round-trips frontier enclave and starting sector theme settings cleanly', () => {
    const cfg = {
      ...createDefaultGalaxyConfig('SOLO-BELT-9'),
      npcEnclaveCount: 0,
      npcEnclaveTopology: 'HEGEMONIES' as const,
      startingSectorTheme: 'FRONTIER_BELT' as const,
    };
    const base = createUniverseState(cfg);
    expect(base.npcFactions).toEqual([]);

    const json = exportSaveJson(base, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const restored = imported.data.state;
    expect(restored.galaxyConfig.npcEnclaveCount).toBe(0);
    expect(restored.galaxyConfig.npcEnclaveTopology).toBe('HEGEMONIES');
    expect(restored.galaxyConfig.startingSectorTheme).toBe('FRONTIER_BELT');
    expect(restored.npcFactions).toEqual([]);
  });

  it('preserves initializedNpcMacroRegions across export and import migration', () => {
    const base = {
      ...createUniverseState(createDefaultGalaxyConfig('MACRO-REGIONS-7')),
      initializedNpcMacroRegions: ['0,0', '1,0', '-1,2'],
    };

    const json = exportSaveJson(base, DEFAULT_SAVED_OPTIONS);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(imported.data.state.initializedNpcMacroRegions).toEqual([
      '0,0',
      '1,0',
      '-1,2',
    ]);
  });
});
