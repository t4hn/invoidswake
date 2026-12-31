import { describe, expect, it } from 'vitest';
import { DeepSpacePoiData } from '../../types/universe';
import { createUniverseState, getCurrentSector } from '../engine';
import {
  getCometClusterMotion,
  getPoiPosition,
  resolveWaypointTarget,
  SECTOR_HEX_RADIUS,
} from '../orbitalMath';

function makeCometPoi(overrides?: Partial<DeepSpacePoiData>): DeepSpacePoiData {
  return {
    id: 'test-comet-swarm-1',
    name: 'Comet Swarm V-09',
    kind: 'COMET_CLUSTER',
    x: 3200,
    y: -1800,
    radius: 190,
    seed: 133742,
    pulseSpeed: 1.4,
    pulseOffset: 0.5,
    color: '#7DD3FC',
    secondaryColor: '#E0F2FE',
    ...overrides,
  };
}

describe('Comet Swarm (COMET_CLUSTER) Deterministic Drift', () => {
  it('passes through initial (x, y) at t = 0 and drifts smoothly with matching analytical velocity', () => {
    const poi = makeCometPoi();
    const atZero = getPoiPosition(poi, 0);
    expect(atZero.x).toBeCloseTo(poi.x, 6);
    expect(atZero.y).toBeCloseTo(poi.y, 6);

    const t = 45;
    const m = getCometClusterMotion(poi, t);
    expect(Math.hypot(m.x - poi.x, m.y - poi.y)).toBeGreaterThan(800);
    expect(m.speed).toBeGreaterThanOrEqual(20);
    expect(m.speed).toBeLessThanOrEqual(60);

    // Numerical derivative check against analytical (vx, vy)
    const dt = 0.001;
    const mNext = getCometClusterMotion(poi, t + dt);
    const numVx = (mNext.x - m.x) / dt;
    const numVy = (mNext.y - m.y) / dt;
    expect(m.vx).toBeCloseTo(numVx, 1);
    expect(m.vy).toBeCloseTo(numVy, 1);
    expect(m.heading).toBeCloseTo(Math.atan2(m.vy, m.vx), 6);
  });

  it('keeps drifting comet swarms bounded inside the sector across long timescales', () => {
    const poi = makeCometPoi({ x: 6400, y: 0, seed: 98765 });
    for (let t = 0; t <= 4000; t += 100) {
      const pos = getPoiPosition(poi, t);
      const r = Math.hypot(pos.x, pos.y);
      expect(r).toBeGreaterThanOrEqual(899);
      expect(r).toBeLessThan(SECTOR_HEX_RADIUS * 0.7);
    }

    // Near-origin fallback also drifts smoothly and matches initial position at t = 0
    const nearOrigin = makeCometPoi({ x: 100, y: -50, seed: 42 });
    const p0 = getPoiPosition(nearOrigin, 0);
    const p30 = getPoiPosition(nearOrigin, 30);
    expect(p0.x).toBeCloseTo(100, 6);
    expect(p0.y).toBeCloseTo(-50, 6);
    expect(Math.hypot(p30.x - p0.x, p30.y - p0.y)).toBeGreaterThan(400);
  });

  it('keeps non-comet POIs static while POI waypoints follow drifting comet swarms', () => {
    const nebulaPoi: DeepSpacePoiData = {
      ...makeCometPoi(),
      id: 'test-nebula-1',
      kind: 'DENSE_NEBULA_POCKET',
    };
    expect(getPoiPosition(nebulaPoi, 250)).toEqual({
      x: nebulaPoi.x,
      y: nebulaPoi.y,
    });

    const state = createUniverseState('COMET-WAYPOINT-TEST');
    const sector = getCurrentSector(state);
    const cometPoi = makeCometPoi();
    const sectorWithComet = {
      ...sector,
      pois: [...sector.pois, cometPoi],
    };

    const wp = {
      sectorKey: sector.key,
      targetKind: 'POI' as const,
      targetId: cometPoi.id,
      label: cometPoi.name,
      color: cometPoi.color,
    };

    const resolvedAt60 = resolveWaypointTarget(sectorWithComet, wp, 60);
    const expectedAt60 = getPoiPosition(cometPoi, 60);
    expect(resolvedAt60).not.toBeNull();
    expect(resolvedAt60!.pos.x).toBeCloseTo(expectedAt60.x, 6);
    expect(resolvedAt60!.pos.y).toBeCloseTo(expectedAt60.y, 6);
  });
});
