import { describe, expect, it } from 'vitest';
import { computeSupercruiseSpeedLineProfile } from '../../canvas/backdrop';
import { computeWarpFovMultiplier } from '../../canvas/overlays';

describe('Supercruise & Ceremonial Hex-Warp FX', () => {
  it('scales star and foreground dust streaks dramatically as Cruise climbs past 1,000+ u/s', () => {
    // Maneuver speed: no speed-line stretching
    const maneuver = computeSupercruiseSpeedLineProfile(460, false);
    expect(maneuver.starStreak).toBe(0);
    expect(maneuver.hyperStreak).toBe(0);
    expect(maneuver.dustStreak).toBe(0);

    // Early Cruise ramp (750 u/s): gentle onset, hyper-streak not yet engaged
    const earlyCruise = computeSupercruiseSpeedLineProfile(750, true);
    expect(earlyCruise.starStreak).toBeGreaterThan(0.1);
    expect(earlyCruise.dustStreak).toBeGreaterThan(0.05);
    expect(earlyCruise.hyperStreak).toBe(0);

    // High Supercruise (1,500 u/s): pronounced hyper-streak and foreground dust speed-lines
    const supercruise = computeSupercruiseSpeedLineProfile(1500, true);
    expect(supercruise.starStreak).toBe(1);
    expect(supercruise.hyperStreak).toBeGreaterThan(0.3);
    expect(supercruise.dustStreak).toBeGreaterThan(0.55);

    // Top-end Supercruise (2,400 u/s): full speed-line saturation
    const topCruise = computeSupercruiseSpeedLineProfile(2400, true);
    expect(topCruise.hyperStreak).toBe(1);
    expect(topCruise.dustStreak).toBe(1);

    // Smooth coast-down when releasing Cruise at high velocity (no abrupt snap to zero)
    const coastDown = computeSupercruiseSpeedLineProfile(1100, false);
    expect(coastDown.dustStreak).toBeGreaterThan(0.2);
  });

  it('applies a brief FOV pull-out and elastic snap-in during unblocked sector warps', () => {
    // Idle or blocked warps do not alter FOV
    expect(computeWarpFovMultiplier(0, false)).toBe(1);
    expect(computeWarpFovMultiplier(0.9, true)).toBe(1);

    // Peak pull-out near start of jump (p = 0.10 => alpha = 0.90) widens FOV (zoom < 0.88)
    const pullOut = computeWarpFovMultiplier(0.9, false);
    expect(pullOut).toBeLessThan(0.88);
    expect(pullOut).toBeGreaterThan(0.75);

    // Mid-jump snap-in (p = 0.50 => alpha = 0.50) briefly overshoots slightly above 1.0
    const snapIn = computeWarpFovMultiplier(0.5, false);
    expect(snapIn).toBeGreaterThan(1.01);
    expect(snapIn).toBeLessThan(1.08);

    // End of jump settles smoothly back to exact 1.0
    expect(computeWarpFovMultiplier(0.001, false)).toBe(1);
  });
});
