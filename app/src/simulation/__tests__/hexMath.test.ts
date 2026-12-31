import { describe, expect, it } from 'vitest';
import {
  axialToHexPlane,
  checkHexBoundaryCross,
  clampPointToHex,
  distanceToHexEdge,
  getHexNeighbors,
  getHexNeighborInDirection,
  getOppositeHexDirection,
  HEX_DIRECTIONS,
  HEX_EDGE_BY_DIR,
  HEX_WARP_INSET,
  hexDistance,
  hexPlaneToAxial,
  isPointInHex,
  SECTOR_HEX_APOTHEM,
  SECTOR_HEX_RADIUS,
  wrapPositionAcrossHexEdge,
} from '../hexMath';

describe('hexMath', () => {
  it('maintains symmetric opposite directions and reciprocal neighbor offsets', () => {
    const q = 16;
    const r = 16;
    const neighbors = getHexNeighbors(q, r);
    expect(neighbors).toHaveLength(6);

    for (const { dir, q: nq, r: nr } of neighbors) {
      const opp = getOppositeHexDirection(dir);
      expect(getOppositeHexDirection(opp)).toBe(dir);

      const back = getHexNeighborInDirection(nq, nr, opp);
      expect(back).toEqual({ q, r });
      expect(hexDistance(q, r, nq, nr)).toBe(1);
    }
  });

  it('round-trips axial coordinates through continuous hex plane space', () => {
    for (let q = -6; q <= 6; q++) {
      for (let r = -6; r <= 6; r++) {
        const pt = axialToHexPlane(q, r);
        const back = hexPlaneToAxial(pt.x, pt.y);
        expect(back).toEqual({ q, r });
      }
    }
  });

  it('accurately detects inside/outside points and crossed boundary direction', () => {
    expect(isPointInHex(0, 0)).toBe(true);
    expect(checkHexBoundaryCross(0, 0)).toBeNull();

    for (const dir of HEX_DIRECTIONS) {
      const edge = HEX_EDGE_BY_DIR[dir];
      const justInsideX = edge.nx * (SECTOR_HEX_APOTHEM - 10);
      const justInsideY = edge.ny * (SECTOR_HEX_APOTHEM - 10);
      expect(isPointInHex(justInsideX, justInsideY)).toBe(true);
      expect(checkHexBoundaryCross(justInsideX, justInsideY)).toBeNull();
      expect(distanceToHexEdge(justInsideX, justInsideY, dir)).toBeCloseTo(10, 4);

      const justOutsideX = edge.nx * (SECTOR_HEX_APOTHEM + 25);
      const justOutsideY = edge.ny * (SECTOR_HEX_APOTHEM + 25);
      expect(isPointInHex(justOutsideX, justOutsideY)).toBe(false);
      expect(checkHexBoundaryCross(justOutsideX, justOutsideY)).toBe(dir);
    }
  });

  it('wraps crossed positions cleanly inside the destination sector without re-triggering a warp', () => {
    for (const dir of HEX_DIRECTIONS) {
      const edge = HEX_EDGE_BY_DIR[dir];
      const exitX = edge.nx * (SECTOR_HEX_APOTHEM + 30);
      const exitY = edge.ny * (SECTOR_HEX_APOTHEM + 30);

      const wrapped = wrapPositionAcrossHexEdge(
        exitX,
        exitY,
        dir,
        SECTOR_HEX_RADIUS,
        HEX_WARP_INSET,
      );

      expect(isPointInHex(wrapped.x, wrapped.y)).toBe(true);
      expect(checkHexBoundaryCross(wrapped.x, wrapped.y)).toBeNull();

      // Should enter near the opposite wall, inset by at least ~HEX_WARP_INSET
      const opp = getOppositeHexDirection(dir);
      const distFromEntryWall = distanceToHexEdge(wrapped.x, wrapped.y, opp);
      expect(distFromEntryWall).toBeGreaterThanOrEqual(HEX_WARP_INSET - 50);
    }
  });

  it('clamps far-outside corner coordinates back inside the specified apothem', () => {
    const clamped = clampPointToHex(50000, -50000, SECTOR_HEX_APOTHEM - 100);
    expect(isPointInHex(clamped.x, clamped.y)).toBe(true);
  });
});
