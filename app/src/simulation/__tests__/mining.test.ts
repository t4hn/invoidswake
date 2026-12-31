import { describe, expect, it } from 'vitest';
import { createUniverseState, getCurrentSector } from '../engine';
import {
  ASTEROID_NODE_REGEN_DURATION,
  computeMiningBeamState,
  createIdleMiningBeamState,
  isAsteroidNodeDepleted,
  MINING_BEAM_MAX_RANGE,
  normalizeAngleDiff,
  resolveMiningTargetInfo,
  rollRichnessWeightedDeposit,
} from '../mining';
import { getPlanetPosition } from '../orbitalMath';
import type { ResourceDeposit } from '../../types/universe';

describe('Mining Beam & Extraction Simulation', () => {
  it('normalizes angle differences cleanly to [-PI, PI]', () => {
    expect(normalizeAngleDiff(Math.PI * 2, 0)).toBeCloseTo(0, 5);
    expect(normalizeAngleDiff(-Math.PI * 1.5, 0)).toBeCloseTo(Math.PI * 0.5, 5);
    expect(normalizeAngleDiff(Math.PI * 1.5, 0)).toBeCloseTo(-Math.PI * 0.5, 5);
  });

  it('tracks asteroid node depletion and natural regeneration after duration elapses', () => {
    const nodes = {
      'ast-1': { remainingCycles: 0, depletedAtWorldTime: 100 },
    };
    expect(isAsteroidNodeDepleted(nodes, 'ast-1', 110)).toBe(true);
    expect(
      isAsteroidNodeDepleted(
        nodes,
        'ast-1',
        100 + ASTEROID_NODE_REGEN_DURATION + 1,
      ),
    ).toBe(false);
    expect(isAsteroidNodeDepleted(nodes, 'ast-unknown', 110)).toBe(false);
  });

  it('gates solid planets behind SCAN_REQUIRED until scanned, then allows EXTRACTING', () => {
    const state = createUniverseState('MINING-TEST-01');
    const sector = getCurrentSector(state);
    const rockyPlanet = sector.planets.find(
      (p) =>
        p.category !== 'GAS_GIANT' &&
        p.category !== 'ICE_GIANT' &&
        p.deposits &&
        p.deposits.length > 0,
    );
    expect(rockyPlanet).toBeDefined();

    const unscanned = resolveMiningTargetInfo(
      sector,
      rockyPlanet!.id,
      'PLANET',
      new Set(),
      {},
      0,
    );
    expect(unscanned.mineable).toBe(false);
    expect(unscanned.status).toBe('SCAN_REQUIRED');

    const scanned = resolveMiningTargetInfo(
      sector,
      rockyPlanet!.id,
      'PLANET',
      new Set([rockyPlanet!.id]),
      {},
      0,
    );
    expect(scanned.mineable).toBe(true);
    expect(scanned.status).toBe('EXTRACTING');
    expect(scanned.deposits.length).toBeGreaterThan(0);
  });

  it('locks forward gimbal onto a nearby planet and respects custom upgraded beam range', () => {
    const state = createUniverseState('MINING-RANGE-TEST');
    const sector = getCurrentSector(state);
    const planet = sector.planets[0];
    expect(planet).toBeDefined();

    const pPos = getPlanetPosition(planet, 0);
    // Position ship just outside stock range (380u) from planet surface, but inside upgraded range (520u)
    const distFromSurface = MINING_BEAM_MAX_RANGE + 55;
    const shipX = pPos.x - (planet.radius + distFromSurface);
    const shipY = pPos.y;

    const stockBeam = computeMiningBeamState(
      createIdleMiningBeamState(),
      true,
      shipX,
      shipY,
      0,
      'HELIOS_SURVEYOR',
      sector,
      null,
      {},
      new Set([planet.id]),
      0,
      0.016,
      MINING_BEAM_MAX_RANGE,
    );
    expect(stockBeam.hasImpact).toBe(false);

    const upgradedBeam = computeMiningBeamState(
      createIdleMiningBeamState(),
      true,
      shipX,
      shipY,
      0,
      'HELIOS_SURVEYOR',
      sector,
      null,
      {},
      new Set([planet.id]),
      0,
      0.016,
      MINING_BEAM_MAX_RANGE * 1.4,
    );
    expect(upgradedBeam.hasImpact).toBe(true);
    expect(upgradedBeam.targetId).toBe(planet.id);
    expect(upgradedBeam.isGimbalLocked).toBe(true);
  });

  it('rolls richness-weighted deposits deterministically with positive yield', () => {
    const deposits: ResourceDeposit[] = [
      { resourceId: 'iron_ore', richness: 'RICH' },
      { resourceId: 'gold_ore', richness: 'TRACE' },
    ];
    const rollA = rollRichnessWeightedDeposit(deposits, 1, 'target-alpha');
    const rollB = rollRichnessWeightedDeposit(deposits, 1, 'target-alpha');
    expect(rollA).toEqual(rollB);
    expect(rollA.quantity).toBeGreaterThanOrEqual(1);
  });
});
