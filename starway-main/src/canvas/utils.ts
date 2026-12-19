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
