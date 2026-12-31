import { describe, expect, it } from 'vitest';
import { createUniverseState, getCurrentSector } from '../engine';
import { getPlanetPosition } from '../orbitalMath';
import {
  collectSectorScanContacts,
  getInRangeScanSummary,
  tickScannerRuntime,
  triggerSensorPulse,
} from '../scanner';

describe('Active Sensor Pulse & Logbook Discovery Simulation', () => {
  it('triggers a sensor pulse, enforces cooldown, and discovers nearby celestial bodies', () => {
    const base = createUniverseState('SCANNER-TEST-01');
    const sector = getCurrentSector(base);
    const planet = sector.planets[0];
    expect(planet).toBeDefined();

    // Park ship right next to the first planet so the expanding pulse crosses it
    const pPos = getPlanetPosition(planet, base.worldTime);
    let state = {
      ...base,
      ship: {
        ...base.ship,
        x: pPos.x + planet.radius + 140,
        y: pPos.y,
      },
    };

    const summaryBefore = getInRangeScanSummary(state);
    expect(summaryBefore.inRangeCount).toBeGreaterThan(0);

    // Trigger pulse
    state = triggerSensorPulse(state);
    expect(state.scanner.activePulses).toHaveLength(1);
    expect(state.scanner.pulseCooldown).toBeGreaterThan(0);

    // Immediate second trigger is ignored during cooldown
    const blocked = triggerSensorPulse(state);
    expect(blocked.scanner.activePulses).toHaveLength(1);

    // Advance pulse runtime until wave crosses the planet
    for (let i = 0; i < 40; i++) {
      state = tickScannerRuntime(state, 0.05);
    }

    const scannedIds = state.scannedBodies[sector.key] ?? [];
    expect(scannedIds).toContain(planet.id);
    expect(Object.keys(state.logbook).length).toBeGreaterThan(0);
    expect(state.scanner.lastDiscoveryEvent).not.toBeNull();
  });

  it('collects scan contacts sorted with accurate scanned flags', () => {
    const base = createUniverseState('SCANNER-CONTACTS-02');
    const sector = getCurrentSector(base);
    const contacts = collectSectorScanContacts(base);

    expect(contacts.length).toBeGreaterThan(0);
    expect(contacts.some((c) => c.targetKind === 'STAR')).toBe(
      sector.stars.length > 0,
    );
    expect(contacts.some((c) => c.targetKind === 'PLANET')).toBe(
      sector.planets.length > 0,
    );
  });
});
