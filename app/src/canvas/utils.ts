export interface RenderOptions {
  /** When true, runs in cinematic Title Showcase Mode (shorthand for titleShowcaseBlend = 1). */
  titleScreenMode?: boolean;
  /**
   * Continuous showcase blend factor in [0..1]:
   * 1 = full Title Showcase Mode (planet-tracking lower-viewport framing, no grids/orbits/labels/HUD),
   * (0..1) = smooth glide transition into active flight,
   * 0 = active flight camera.
   */
  titleShowcaseBlend?: number;
  /** Safe top inset in CSS pixels. */
  topHudHeight?: number;
  /** When false, omits background coordinate grid lines and hexagonal sector perimeter guide lines. */
  showGridGuides?: boolean;
  /** When false, omits circular/elliptical orbital path rings around stars, planets, moons, outposts, and comets. */
  showOrbitalPaths?: boolean;
  /** When true, draws the faint grey circular band shading behind asteroid belts in flight view. */
  showAsteroidBeltBands?: boolean;
  /** When false, omits the 6 directional hex-sector perimeter chevrons and neighbor distance/signature labels. */
  showEdgeIndicators?: boolean;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function formatUnits(value: number): string {
  const rounded = Math.max(0, Math.round(value));
  return `${rounded.toLocaleString('en-US')} u`;
}

export function positiveMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/**
 * Reads an entry from a Map and refreshes its recency (LRU promotion).
 */
export function getLruMapEntry<K, V>(cache: Map<K, V>, key: K): V | undefined {
  const value = cache.get(key);
  if (value !== undefined) {
    cache.delete(key);
    cache.set(key, value);
  }
  return value;
}

/**
 * Inserts an entry into a Map and evicts the oldest entry if maxSize is exceeded.
 */
export function setLruMapEntry<K, V>(
  cache: Map<K, V>,
  key: K,
  value: V,
  maxSize: number,
): V {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= maxSize) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
  return value;
}
