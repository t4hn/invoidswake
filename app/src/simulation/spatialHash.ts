/**
 * Lightweight 2D uniform spatial hash grid for fast O(1) broadphase proximity queries
 * over circles (asteroids, ships, projectiles, POIs).
 */
export class SpatialHash2D<T> {
  private readonly invCellSize: number;
  private readonly cells = new Map<number, T[]>();

  constructor(cellSize: number) {
    this.invCellSize = 1 / Math.max(1, cellSize);
  }

  private cellKey(cx: number, cy: number): number {
    // Pack signed 16-bit cell coordinates into a single integer key (supports ±32,767 cells)
    return ((cx + 32768) << 16) | ((cy + 32768) & 0xffff);
  }

  insertCircle(item: T, x: number, y: number, radius: number): void {
    const minCx = Math.floor((x - radius) * this.invCellSize);
    const maxCx = Math.floor((x + radius) * this.invCellSize);
    const minCy = Math.floor((y - radius) * this.invCellSize);
    const maxCy = Math.floor((y + radius) * this.invCellSize);

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = this.cellKey(cx, cy);
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(item);
      }
    }
  }

  /**
   * Returns the candidate bucket containing point (x, y), or undefined if empty.
   * For circles inserted with their full bounding radius + query padding, a single
   * point cell lookup is guaranteed to contain every overlapping circle.
   */
  queryPoint(x: number, y: number): readonly T[] | undefined {
    const cx = Math.floor(x * this.invCellSize);
    const cy = Math.floor(y * this.invCellSize);
    return this.cells.get(this.cellKey(cx, cy));
  }

  clear(): void {
    this.cells.clear();
  }
}
