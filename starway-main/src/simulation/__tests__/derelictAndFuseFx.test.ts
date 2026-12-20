import { describe, expect, it } from 'vitest';
import {
  computeDistressBeaconIntensity,
  computeFuseTelegraphProfile,
} from '../../canvas/celestial';
import { ActiveSalvageFuse } from '../../types/universe';

describe('Derelict Wreck Beacon & Fuse Telegraph FX', () => {
  it('pulses the amber distress beacon with a slow twin-blink cadence and quiet interval', () => {
    // Primary pulse peak near phase = 0.12s
    const firstPeak = computeDistressBeaconIntensity(0.12, 0);
    expect(firstPeak).toBeGreaterThan(0.95);

    // Secondary twin pulse near phase = 0.52s
    const secondPeak = computeDistressBeaconIntensity(0.52, 0);
    expect(secondPeak).toBeGreaterThan(0.75);

    // Quiet resting baseline during the dark interval (e.g. phase = 1.6s)
    const resting = computeDistressBeaconIntensity(1.6, 0);
    expect(resting).toBeLessThan(0.12);
  });

  it('escalates plasma arc count, reach, venting glow, and tremor as salvage fuse nears detonation', () => {
    const baseFuse: ActiveSalvageFuse = {
      poiId: 'poi-wreck-1',
      poiName: 'Drifting Freighter Hulk',
      hazardKind: 'UNSTABLE_CORE',
      x: 0,
      y: 0,
      blastRadius: 260,
      blastDamage: 45,
      elapsed: 0.2,
      duration: 4.0,
    };

    const early = computeFuseTelegraphProfile(baseFuse);
    const late = computeFuseTelegraphProfile({
      ...baseFuse,
      hazardKind: 'ARMED_SCUTTLE',
      elapsed: 3.6,
    });

    expect(early.isArmedScuttle).toBe(false);
    expect(late.isArmedScuttle).toBe(true);
    expect(late.arcCount).toBeGreaterThan(early.arcCount);
    expect(late.arcReachScale).toBeGreaterThan(early.arcReachScale);
    expect(late.ventGlowRadiusScale).toBeGreaterThan(early.ventGlowRadiusScale);
    expect(late.tremorPx).toBeGreaterThan(early.tremorPx);
  });
});
