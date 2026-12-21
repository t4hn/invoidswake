import { describe, expect, it } from 'vitest';
import { SpatialHash2D } from '../spatialHash';

describe('SpatialHash2D', () => {
  it('returns circles overlapping a queried point including across negative coordinates', () => {
    const hash = new SpatialHash2D<{ id: string; x: number; y: number; r: number }>(
      160,
    );
    const a = { id: 'a', x: -155, y: 158, r: 20 };
    const b = { id: 'b', x: 640, y: -320, r: 15 };
    hash.insertCircle(a, a.x, a.y, a.r);
    hash.insertCircle(b, b.x, b.y, b.r);

    // Point near cell boundary (-160, 160) should still find circle 'a'
    const nearA = hash.queryPoint(-162, 162);
    expect(nearA).toBeDefined();
    expect(nearA?.some((item) => item.id === 'a')).toBe(true);
    expect(nearA?.some((item) => item.id === 'b')).toBe(false);

    // Empty cell returns undefined
    expect(hash.queryPoint(0, 0)).toBeUndefined();
  });

  it('clears all buckets cleanly', () => {
    const hash = new SpatialHash2D<string>(100);
    hash.insertCircle('rock', 50, 50, 10);
    expect(hash.queryPoint(50, 50)).toEqual(['rock']);
    hash.clear();
    expect(hash.queryPoint(50, 50)).toBeUndefined();
  });
});
