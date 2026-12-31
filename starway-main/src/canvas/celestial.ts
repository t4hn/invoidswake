import {
  ActiveSalvageFuse,
  AsteroidBeltData,
  AsteroidNodeRuntimeState,
  DeepSpacePoiData,
  PlanetData,
  SalvageBlastEffect,
  SalvagePoiResolution,
  SectorData,
  SolarFlareEvent,
  SolarFlarePrecursor,
  SpectralClass,
  StarData,
  Vec2,
} from '../types/universe';
import { isAsteroidNodeDepleted } from '../simulation/engine';
import {
  formatSalvageHazardLabel,
  isHazardousSalvage,
  isSalvagePoiKind,
} from '../simulation/salvageCatalog';
import { fbm2D, hashStringToSeed, SeededRng } from '../simulation/prng';
import {
  getBakedPlanetTextures,
  getBakedRogueTextures,
  getPlanetAtmosphereProfile,
  getPlanetCityLightClusters,
  getPlanetRingletSystem,
} from './planetTextures';
import {
  getAsteroidSprite,
  preloadAllAsteroidSprites,
} from '../assets/asteroidSprites';
import {
  getCometSprite,
  preloadAllCometSprites,
} from '../assets/cometSprites';
import {
  formatStarClassification,
  getAsteroidTransform,
  getCometClusterMotion,
  getMoonPosition,
  getPlanetPosition,
  getPoiPosition,
  getSectorSystemCenter,
  getStarPosition,
} from '../simulation/worldGen';
import { setLruMapEntry } from './utils';

interface CachedBeltRock {
  angle: number;
  radius: number;
  size: number;
  alpha: number;
  rotation: number;
  spinSpeed: number;
  variant: number;
}

interface CachedComet {
  /** 0 = distant background, 1 = mid-plane, 2 = foreground hero */
  layer: 0 | 1 | 2;
  /** Depth parallax factor [0.42..1.18] controlling size, speed, and alpha */
  depth: number;
  /** Lateral offset perpendicular to swarm drift heading */
  lateral: number;
  /** Gentle lateral sinusoidal sway amplitude & frequency */
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  /** Initial normalized progress along the streaming corridor [0..1) */
  streamPhase: number;
  /** Corridor traversals per second (scales with depth for parallax) */
  streamSpeed: number;
  /** Visual nucleus radius in world units */
  nucleusRadius: number;
  /** Primary ion tail length in world units */
  tailLen: number;
  /** Subtle per-comet tail angle offset in radians */
  tailSpread: number;
  /** Initial sprite rotation & tumble speed */
  initialRot: number;
  spinSpeed: number;
  /** Sprite variant index & deterministic mirror flag */
  variant: number;
  mirrorX: boolean;
  /** Slight tint accent ('cyan' | 'aqua' | 'silver') */
  tintKind: 0 | 1 | 2;
}

interface CachedCometMote {
  lateral: number;
  streamPhase: number;
  streamSpeed: number;
  size: number;
  twinklePhase: number;
  twinkleSpeed: number;
  alpha: number;
}

interface CachedCometCluster {
  comets: CachedComet[];
  motes: CachedCometMote[];
  corridorLength: number;
}

interface DerelictDebrisChunk {
  orbitRadius: number;
  orbitAngle: number;
  orbitSpeed: number;
  spinAngle: number;
  spinSpeed: number;
  points: Vec2[];
  fillColor: string;
  edgeColor: string;
  isGirder: boolean;
  alpha: number;
}

interface GasBandFeature {
  yNorm: number;
  thickness: number;
  color: string;
  alpha: number;
  waveAmp: number;
  wavePhase: number;
}

interface StormOvalFeature {
  xNorm: number;
  yNorm: number;
  rx: number;
  ry: number;
  color: string;
  innerColor: string;
  driftSpeed: number;
}

interface SurfacePatchFeature {
  xNorm: number;
  yNorm: number;
  rx: number;
  ry: number;
  rotation: number;
  alpha: number;
}

interface CloudWispFeature {
  xNorm: number;
  yNorm: number;
  rx: number;
  ry: number;
  rotation: number;
  alpha: number;
  driftSpeed: number;
}

interface MagmaVeinFeature {
  points: Vec2[];
  widthNorm: number;
  glowColor: string;
}

interface PlanetSurfaceFeatures {
  axisTilt: number;
  gasBands: GasBandFeature[];
  storms: StormOvalFeature[];
  patches: SurfacePatchFeature[];
  clouds: CloudWispFeature[];
  polarCapSize: number;
  magmaVeins: MagmaVeinFeature[];
}

const beltRockCache = new Map<number, CachedBeltRock[]>();
const asteroidShapeCache = new Map<number, Vec2[]>();
const planetSurfaceCache = new Map<number, PlanetSurfaceFeatures>();
const cometClusterCache = new Map<number, CachedCometCluster>();
const derelictDebrisCache = new Map<number, DerelictDebrisChunk[]>();

function getDerelictDebrisChunks(seed: number, radius: number): DerelictDebrisChunk[] {
  const cacheKey = (seed ^ Math.round(radius * 100)) >>> 0;
  const existing = derelictDebrisCache.get(cacheKey);
  if (existing) return existing;

  const rng = new SeededRng((seed ^ 0x57524543) >>> 0);
  const chunks: DerelictDebrisChunk[] = [];
  const fillColors = ['#475569', '#334155', '#57534E', '#3F3F46', '#292524'];
  const edgeColors = ['#94A3B8', '#CBD5E1', '#D97706', '#A8A29E'];
  const count = 13;

  for (let i = 0; i < count; i++) {
    const isGirder = i % 4 === 0;
    const isMajorChunk = i < 3;
    const orbitRadius = radius * (isMajorChunk ? rng.range(1.08, 1.48) : rng.range(1.15, 2.25));
    const orbitAngle = (i / count) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const orbitDir = i % 3 === 0 ? -1 : 1;
    const orbitSpeed = orbitDir * rng.range(0.055, 0.19);
    const spinSpeed = rng.range(-1.15, 1.15);

    const points: Vec2[] = [];
    if (isGirder) {
      const halfL = radius * rng.range(0.14, 0.28);
      const halfW = Math.max(1.2, radius * rng.range(0.035, 0.055));
      points.push(
        { x: -halfL, y: -halfW },
        { x: halfL, y: -halfW * 0.85 },
        { x: halfL * 0.92, y: halfW },
        { x: -halfL, y: halfW * 0.9 },
      );
    } else {
      const verts = isMajorChunk ? 5 : 4;
      const baseSize = radius * (isMajorChunk ? rng.range(0.16, 0.25) : rng.range(0.075, 0.15));
      for (let v = 0; v < verts; v++) {
        const a = (v / verts) * Math.PI * 2 + rng.range(-0.26, 0.26);
        const rad = baseSize * rng.range(0.58, 1.18);
        points.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
      }
    }

    chunks.push({
      orbitRadius,
      orbitAngle,
      orbitSpeed,
      spinAngle: rng.range(0, Math.PI * 2),
      spinSpeed,
      points,
      fillColor: rng.pick(fillColors),
      edgeColor: rng.pick(edgeColors),
      isGirder,
      alpha: isMajorChunk ? rng.range(0.82, 0.96) : rng.range(0.55, 0.86),
    });
  }

  return setLruMapEntry(derelictDebrisCache, cacheKey, chunks, 128);
}

/**
 * Slow-blinking amber distress beacon envelope [0..1] (2.8s cadence with twin pulse).
 */
export function computeDistressBeaconIntensity(
  worldTime: number,
  pulseOffset: number,
): number {
  const period = 2.8;
  const phase = (((worldTime + pulseOffset * 1.7) % period) + period) % period;
  // Crisp twin amber distress flash followed by a quiet dark interval
  if (phase < 0.24) {
    return Math.sin((phase / 0.24) * Math.PI);
  }
  if (phase >= 0.42 && phase < 0.62) {
    return Math.sin(((phase - 0.42) / 0.2) * Math.PI) * 0.82;
  }
  return 0.08;
}

export interface FuseTelegraphProfile {
  progress: number;
  arcCount: number;
  arcReachScale: number;
  ventGlowRadiusScale: number;
  tremorPx: number;
  isArmedScuttle: boolean;
}

/**
 * Escalating in-world fuse danger profile for UNSTABLE_CORE and ARMED_SCUTTLE salvages.
 */
export function computeFuseTelegraphProfile(
  fuse: ActiveSalvageFuse,
): FuseTelegraphProfile {
  const progress = Math.max(
    0,
    Math.min(1, fuse.elapsed / Math.max(0.1, fuse.duration)),
  );
  const isArmedScuttle = fuse.hazardKind === 'ARMED_SCUTTLE';
  return {
    progress,
    arcCount: 3 + Math.floor(progress * 4),
    arcReachScale: 0.95 + progress * 0.95,
    ventGlowRadiusScale: 0.68 + progress * 0.88,
    tremorPx: 0.55 + progress * 2.45,
    isArmedScuttle,
  };
}

/**
 * Renders dramatic in-world fuse telegraphing directly on a destabilizing salvage POI:
 * venting reactor meltdown glow, directional plasma gas jets, and crackling multi-segment plasma arcs.
 */
function drawActiveFuseWreckTelegraph(
  ctx: CanvasRenderingContext2D,
  r: number,
  fuse: ActiveSalvageFuse,
  worldTime: number,
  invZoom: number,
  seed: number,
): void {
  const profile = computeFuseTelegraphProfile(fuse);
  const { progress, arcCount, arcReachScale, ventGlowRadiusScale, isArmedScuttle } =
    profile;

  const coreRgb = isArmedScuttle ? '255, 228, 230' : '255, 247, 237';
  const midRgb = isArmedScuttle ? '251, 113, 133' : '251, 146, 60';
  const outerRgb = isArmedScuttle ? '225, 29, 72' : '234, 88, 12';
  const flicker =
    0.76 + 0.24 * Math.sin(worldTime * (18 + progress * 28) + seed * 0.37);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // 1. Venting reactor core meltdown bloom erupting from the hull breach
  const glowR = r * ventGlowRadiusScale * (0.94 + flicker * 0.14);
  const glowGrad = ctx.createRadialGradient(0, 0, r * 0.06, 0, 0, glowR);
  glowGrad.addColorStop(
    0,
    `rgba(${coreRgb}, ${(Math.min(0.95, (0.58 + progress * 0.38) * flicker)).toFixed(3)})`,
  );
  glowGrad.addColorStop(
    0.34,
    `rgba(${midRgb}, ${((0.46 + progress * 0.34) * flicker).toFixed(3)})`,
  );
  glowGrad.addColorStop(
    0.72,
    `rgba(${outerRgb}, ${((0.18 + progress * 0.22) * flicker).toFixed(3)})`,
  );
  glowGrad.addColorStop(1, `rgba(${outerRgb}, 0)`);
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.arc(0, 0, glowR, 0, Math.PI * 2);
  ctx.fill();

  // 2. Directional superheated plasma venting jets shooting out from the breach seam
  const ventCount = 2 + (progress > 0.35 ? 1 : 0) + (progress > 0.7 ? 1 : 0);
  for (let v = 0; v < ventCount; v++) {
    const baseAngle =
      (v === 0 ? -Math.PI * 0.52 : v === 1 ? Math.PI * 0.48 : v === 2 ? -0.18 : Math.PI + 0.22) +
      Math.sin(worldTime * 4.5 + v * 2.1 + seed) * 0.12;
    const jetLen =
      r *
      (0.58 + progress * 0.78) *
      (0.82 + 0.18 * Math.sin(worldTime * (26 + v * 7) + seed));
    const halfSpread = 0.14 + progress * 0.08;
    const cosA = Math.cos(baseAngle);
    const sinA = Math.sin(baseAngle);
    const ex = cosA * jetLen;
    const ey = sinA * jetLen;

    const jetGrad = ctx.createLinearGradient(0, 0, ex, ey);
    jetGrad.addColorStop(0, `rgba(${coreRgb}, ${(0.72 * flicker).toFixed(3)})`);
    jetGrad.addColorStop(0.45, `rgba(${midRgb}, ${(0.42 * flicker).toFixed(3)})`);
    jetGrad.addColorStop(1, `rgba(${outerRgb}, 0)`);
    ctx.fillStyle = jetGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(
      Math.cos(baseAngle - halfSpread) * jetLen,
      Math.sin(baseAngle - halfSpread) * jetLen,
    );
    ctx.lineTo(
      Math.cos(baseAngle + halfSpread) * jetLen,
      Math.sin(baseAngle + halfSpread) * jetLen,
    );
    ctx.closePath();
    ctx.fill();
  }

  // 3. Crackling multi-segment jagged plasma arcs snapping across the wreck
  // Step time in fast discrete ticks so arcs snap/crackle like real high-voltage plasma
  const crackleTick = Math.floor(worldTime * (14 + progress * 18));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let a = 0; a < arcCount; a++) {
    const arcSeed = (seed * 31 + crackleTick * 17 + a * 131) >>> 0;
    const h1 = Math.sin(arcSeed * 12.9898) * 43758.5453;
    const frac1 = h1 - Math.floor(h1);
    const startAngle = (a / arcCount) * Math.PI * 2 + (frac1 - 0.5) * 0.95;
    const reach = r * arcReachScale * (0.72 + frac1 * 0.42);
    const segments = 4;

    const pts: Vec2[] = [
      { x: Math.cos(startAngle) * r * 0.12, y: Math.sin(startAngle) * r * 0.12 },
    ];
    const perpX = -Math.sin(startAngle);
    const perpY = Math.cos(startAngle);

    for (let s = 1; s <= segments; s++) {
      const t = s / segments;
      const segHash = Math.sin((arcSeed + s * 59) * 78.233) * 43758.5453;
      const jitter = (segHash - Math.floor(segHash) - 0.5) * 2;
      const lateral = jitter * r * (0.28 + progress * 0.18) * Math.sin(t * Math.PI);
      const dist = r * 0.12 + (reach - r * 0.12) * t;
      pts.push({
        x: Math.cos(startAngle) * dist + perpX * lateral,
        y: Math.sin(startAngle) * dist + perpY * lateral,
      });
    }

    // Wide outer plasma halo stroke
    ctx.strokeStyle = `rgba(${midRgb}, ${(0.42 + progress * 0.34).toFixed(3)})`;
    ctx.lineWidth = (3.6 + progress * 2.2) * invZoom;
    ctx.beginPath();
    for (let p = 0; p < pts.length; p++) {
      if (p === 0) ctx.moveTo(pts[p].x, pts[p].y);
      else ctx.lineTo(pts[p].x, pts[p].y);
    }
    ctx.stroke();

    // Razor-sharp white-hot core filament
    ctx.strokeStyle = `rgba(${coreRgb}, ${(0.82 + progress * 0.18).toFixed(3)})`;
    ctx.lineWidth = (1.25 + progress * 0.5) * invZoom;
    ctx.beginPath();
    for (let p = 0; p < pts.length; p++) {
      if (p === 0) ctx.moveTo(pts[p].x, pts[p].y);
      else ctx.lineTo(pts[p].x, pts[p].y);
    }
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws a detailed fractured derelict starship (broken fore & aft halves, exposed girders,
 * scorched armor seams, dead thrusters, orbiting tumbling scrap chunks, & amber distress beacon).
 */
function drawDerelictWreckHullAndDebris(
  ctx: CanvasRenderingContext2D,
  poi: DeepSpacePoiData,
  r: number,
  worldTime: number,
  invZoom: number,
  isLooted: boolean,
  activeFuse: ActiveSalvageFuse | null,
): void {
  const chunks = getDerelictDebrisChunks(poi.seed, r);
  const hullVariant = Math.abs(poi.seed) % 2; // 0 = Bulk Freighter, 1 = Survey Corvette
  const driftBreath = Math.sin(worldTime * 0.42 + poi.pulseOffset) * r * 0.045;
  const tiltBreath = Math.sin(worldTime * 0.28 + poi.seed) * 0.035;

  // 1. Orbiting tumbling scrap chunks & sheared girders around the wreck
  ctx.save();
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const orbA = c.orbitAngle + worldTime * c.orbitSpeed;
    const cx = Math.cos(orbA) * c.orbitRadius;
    const cy = Math.sin(orbA) * c.orbitRadius;
    const rot = c.spinAngle + worldTime * c.spinSpeed;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.globalAlpha = isLooted ? c.alpha * 0.45 : c.alpha;

    ctx.fillStyle = c.fillColor;
    ctx.beginPath();
    for (let p = 0; p < c.points.length; p++) {
      if (p === 0) ctx.moveTo(c.points[p].x, c.points[p].y);
      else ctx.lineTo(c.points[p].x, c.points[p].y);
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = c.edgeColor;
    ctx.lineWidth = (c.isGirder ? 0.9 : 1.05) * invZoom;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Base metallic armor palette (weathered industrial slate/titanium)
  const litArmor = isLooted ? '#334155' : '#64748B';
  const darkArmor = isLooted ? '#1E293B' : '#334155';
  const hullOutline = isLooted ? '#475569' : '#0F172A';
  const rimStroke = isLooted ? '#64748B' : '#94A3B8';
  const stripeColor = isLooted ? '#475569' : '#D97706';
  const girderColor = isLooted ? '#475569' : '#B45309';

  // 2. Exposed twisted structural girders & severed conduits spanning the central hull breach
  ctx.save();
  ctx.strokeStyle = girderColor;
  ctx.lineWidth = 1.6 * invZoom;
  ctx.beginPath();
  ctx.moveTo(-r * 0.24, -r * 0.28);
  ctx.lineTo(r * 0.28, -r * 0.16);
  ctx.moveTo(-r * 0.2, -r * 0.04);
  ctx.lineTo(r * 0.32, r * 0.08);
  ctx.moveTo(-r * 0.28, r * 0.24);
  ctx.lineTo(r * 0.22, r * 0.3);
  // Diagonal snapped cross-brace
  ctx.moveTo(-r * 0.12, -r * 0.24);
  ctx.lineTo(r * 0.1, r * 0.26);
  ctx.stroke();

  // Dim interior reactor glow inside the torn midship breach (superseded by dramatic telegraph when fuse active)
  if (!isLooted && !activeFuse) {
    const corePulse = 0.55 + 0.45 * Math.sin(worldTime * 2.1 + poi.pulseOffset);
    const coreGrad = ctx.createRadialGradient(0, 0, r * 0.04, 0, 0, r * 0.44);
    coreGrad.addColorStop(0, `rgba(254, 243, 199, ${(0.55 * corePulse).toFixed(3)})`);
    coreGrad.addColorStop(0.45, `rgba(245, 158, 11, ${(0.32 * corePulse).toFixed(3)})`);
    coreGrad.addColorStop(1, 'rgba(217, 119, 6, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 3. Fractured FORE (bow) hull half — tilted & drifting slightly forward-left
  ctx.save();
  ctx.translate(-r * 0.28 - driftBreath, -r * 0.04);
  ctx.rotate(-0.14 + tiltBreath);

  if (hullVariant === 0) {
    // Bulk Freighter twin-prow armored bow half
    ctx.fillStyle = litArmor;
    ctx.beginPath();
    ctx.moveTo(-r * 1.08, -r * 0.18);
    ctx.lineTo(-r * 1.08, -r * 0.52);
    ctx.lineTo(-r * 0.62, -r * 0.66);
    ctx.lineTo(r * 0.14, -r * 0.58);
    // Jagged sheared fracture edge along +X
    ctx.lineTo(r * 0.04, -r * 0.26);
    ctx.lineTo(r * 0.22, -r * 0.04);
    ctx.lineTo(-r * 0.02, r * 0.22);
    ctx.lineTo(r * 0.16, r * 0.54);
    ctx.lineTo(-r * 0.62, r * 0.66);
    ctx.lineTo(-r * 1.08, r * 0.52);
    ctx.lineTo(-r * 1.08, r * 0.18);
    ctx.lineTo(-r * 0.78, r * 0.14);
    ctx.lineTo(-r * 0.78, -r * 0.14);
    ctx.closePath();
    ctx.fill();

    // Starboard shadow half for solid 3D bevel volume
    ctx.fillStyle = darkArmor;
    ctx.beginPath();
    ctx.moveTo(-r * 0.78, 0);
    ctx.lineTo(r * 0.22, -r * 0.04);
    ctx.lineTo(-r * 0.02, r * 0.22);
    ctx.lineTo(r * 0.16, r * 0.54);
    ctx.lineTo(-r * 0.62, r * 0.66);
    ctx.lineTo(-r * 1.08, r * 0.52);
    ctx.lineTo(-r * 1.08, r * 0.18);
    ctx.lineTo(-r * 0.78, r * 0.14);
    ctx.closePath();
    ctx.fill();

    // Recessed forward cargo bays & fractured command bridge visor
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(-r * 0.56, -r * 0.34, r * 0.42, r * 0.24);
    ctx.fillRect(-r * 0.56, r * 0.1, r * 0.38, r * 0.24);
    ctx.fillStyle = isLooted ? '#0F172A' : '#0C4A6E';
    ctx.fillRect(-r * 0.76, -r * 0.11, r * 0.16, r * 0.22);

    // Faded industrial hazard stripes along bow sponsons
    ctx.strokeStyle = stripeColor;
    ctx.lineWidth = 2.1 * invZoom;
    ctx.beginPath();
    ctx.moveTo(-r * 0.94, -r * 0.46);
    ctx.lineTo(-r * 0.46, -r * 0.54);
    ctx.moveTo(-r * 0.94, r * 0.46);
    ctx.lineTo(-r * 0.46, r * 0.54);
    ctx.stroke();
  } else {
    // Survey Corvette sleek swept-delta bow half
    ctx.fillStyle = litArmor;
    ctx.beginPath();
    ctx.moveTo(-r * 1.18, 0);
    ctx.lineTo(-r * 0.55, -r * 0.34);
    ctx.lineTo(-r * 0.22, -r * 0.72);
    ctx.lineTo(r * 0.18, -r * 0.56);
    // Jagged fracture edge
    ctx.lineTo(r * 0.02, -r * 0.2);
    ctx.lineTo(r * 0.2, r * 0.04);
    ctx.lineTo(-r * 0.04, r * 0.28);
    ctx.lineTo(r * 0.12, r * 0.58);
    ctx.lineTo(-r * 0.28, r * 0.68);
    ctx.lineTo(-r * 0.55, r * 0.34);
    ctx.closePath();
    ctx.fill();

    // Starboard shadow half
    ctx.fillStyle = darkArmor;
    ctx.beginPath();
    ctx.moveTo(-r * 1.18, 0);
    ctx.lineTo(r * 0.2, r * 0.04);
    ctx.lineTo(-r * 0.04, r * 0.28);
    ctx.lineTo(r * 0.12, r * 0.58);
    ctx.lineTo(-r * 0.28, r * 0.68);
    ctx.lineTo(-r * 0.55, r * 0.34);
    ctx.closePath();
    ctx.fill();

    // Cracked lance cockpit canopy
    ctx.fillStyle = isLooted ? '#0F172A' : '#164E63';
    ctx.beginPath();
    ctx.moveTo(-r * 0.86, 0);
    ctx.lineTo(-r * 0.46, -r * 0.13);
    ctx.lineTo(-r * 0.34, 0);
    ctx.lineTo(-r * 0.46, r * 0.13);
    ctx.closePath();
    ctx.fill();

    // Wing trim accents
    ctx.strokeStyle = stripeColor;
    ctx.lineWidth = 1.9 * invZoom;
    ctx.beginPath();
    ctx.moveTo(-r * 0.44, -r * 0.42);
    ctx.lineTo(-r * 0.16, -r * 0.62);
    ctx.moveTo(-r * 0.44, r * 0.42);
    ctx.lineTo(-r * 0.2, r * 0.58);
    ctx.stroke();
  }

  // Blast scorch gradient along the sheared fracture edge
  const foreScorch = ctx.createLinearGradient(r * 0.22, 0, -r * 0.26, 0);
  foreScorch.addColorStop(0, 'rgba(12, 10, 9, 0.72)');
  foreScorch.addColorStop(1, 'rgba(12, 10, 9, 0)');
  ctx.fillStyle = foreScorch;
  ctx.fillRect(-r * 0.26, -r * 0.58, r * 0.48, r * 1.16);

  // Crisp silhouette outline + sunlit metallic edge rim
  ctx.strokeStyle = hullOutline;
  ctx.lineWidth = 1.6 * invZoom;
  ctx.stroke();
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 0.85 * invZoom;
  ctx.beginPath();
  ctx.moveTo(-r * 1.0, -r * 0.24);
  ctx.lineTo(-r * 0.46, -r * 0.56);
  ctx.stroke();

  // Slow-blinking amber distress beacon mounted on the fore bridge deck
  if (!isLooted) {
    const beaconX = -r * 0.58;
    const beaconY = -r * 0.22;
    const beaconIntensity = activeFuse
      ? 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(worldTime * 22))
      : computeDistressBeaconIntensity(worldTime, poi.pulseOffset);
    const beaconRgb = activeFuse ? '251, 113, 133' : '245, 158, 11';

    if (beaconIntensity > 0.05) {
      const haloR = r * (0.28 + beaconIntensity * 0.36);
      const bg = ctx.createRadialGradient(beaconX, beaconY, 0.5, beaconX, beaconY, haloR);
      bg.addColorStop(0, `rgba(254, 243, 199, ${(0.95 * beaconIntensity).toFixed(3)})`);
      bg.addColorStop(0.32, `rgba(${beaconRgb}, ${(0.72 * beaconIntensity).toFixed(3)})`);
      bg.addColorStop(1, `rgba(${beaconRgb}, 0)`);
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(beaconX, beaconY, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(255, 251, 235, ${(0.75 + 0.25 * beaconIntensity).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(beaconX, beaconY, Math.max(1.6, r * 0.065), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // 4. Fractured AFT (stern) hull half — offset & tilted across the breach
  ctx.save();
  ctx.translate(r * 0.34 + driftBreath, r * 0.08);
  ctx.rotate(0.24 - tiltBreath * 1.15);

  ctx.fillStyle = litArmor;
  ctx.beginPath();
  // Jagged torn forward fracture edge along -X
  ctx.moveTo(-r * 0.24, -r * 0.5);
  ctx.lineTo(r * 0.68, -r * 0.54);
  ctx.lineTo(r * 0.94, -r * 0.36);
  ctx.lineTo(r * 0.96, r * 0.36);
  ctx.lineTo(r * 0.68, r * 0.54);
  ctx.lineTo(-r * 0.18, r * 0.5);
  ctx.lineTo(r * 0.04, r * 0.22);
  ctx.lineTo(-r * 0.12, -r * 0.04);
  ctx.lineTo(r * 0.02, -r * 0.26);
  ctx.closePath();
  ctx.fill();

  // Starboard shadow half
  ctx.fillStyle = darkArmor;
  ctx.beginPath();
  ctx.moveTo(-r * 0.12, -r * 0.04);
  ctx.lineTo(r * 0.96, 0);
  ctx.lineTo(r * 0.96, r * 0.36);
  ctx.lineTo(r * 0.68, r * 0.54);
  ctx.lineTo(-r * 0.18, r * 0.5);
  ctx.lineTo(r * 0.04, r * 0.22);
  ctx.closePath();
  ctx.fill();

  // Dead unlit stern engine thruster bells
  ctx.fillStyle = '#1E293B';
  ctx.strokeStyle = hullOutline;
  ctx.lineWidth = 1.2 * invZoom;
  const bellYs = hullVariant === 0 ? [-r * 0.3, 0, r * 0.3] : [-r * 0.24, r * 0.24];
  for (let b = 0; b < bellYs.length; b++) {
    const by = bellYs[b];
    ctx.fillRect(r * 0.92, by - r * 0.095, r * 0.18, r * 0.19);
    ctx.strokeRect(r * 0.92, by - r * 0.095, r * 0.18, r * 0.19);
  }

  // Dorsal panel seams & industrial trim
  ctx.strokeStyle = stripeColor;
  ctx.lineWidth = 1.8 * invZoom;
  ctx.beginPath();
  ctx.moveTo(r * 0.24, -r * 0.42);
  ctx.lineTo(r * 0.72, -r * 0.42);
  ctx.moveTo(r * 0.24, r * 0.42);
  ctx.lineTo(r * 0.72, r * 0.42);
  ctx.stroke();

  // Aft fracture scorch shading
  const aftScorch = ctx.createLinearGradient(-r * 0.24, 0, r * 0.26, 0);
  aftScorch.addColorStop(0, 'rgba(12, 10, 9, 0.72)');
  aftScorch.addColorStop(1, 'rgba(12, 10, 9, 0)');
  ctx.fillStyle = aftScorch;
  ctx.fillRect(-r * 0.24, -r * 0.5, r * 0.5, r * 1.0);

  ctx.strokeStyle = hullOutline;
  ctx.lineWidth = 1.6 * invZoom;
  ctx.stroke();
  ctx.restore();
}

function getBeltRocks(belt: AsteroidBeltData): CachedBeltRock[] {
  const existing = beltRockCache.get(belt.seed);
  if (existing) return existing;

  const rng = new SeededRng(belt.seed);
  const rocks: CachedBeltRock[] = [];
  for (let i = 0; i < belt.rockCount; i++) {
    rocks.push({
      angle: rng.range(0, Math.PI * 2),
      radius: rng.range(belt.innerRadius, belt.outerRadius),
      size: rng.range(3.0, 8.5),
      alpha: rng.range(0.24, 0.58),
      rotation: rng.range(0, Math.PI * 2),
      spinSpeed: rng.range(-0.45, 0.45),
      variant: rng.int(0, 1024),
    });
  }
  return setLruMapEntry(beltRockCache, belt.seed, rocks, 96);
}

function getAsteroidPolygon(shapeSeed: number): Vec2[] {
  const existing = asteroidShapeCache.get(shapeSeed);
  if (existing) return existing;

  const rng = new SeededRng(shapeSeed);
  const verts = rng.int(7, 10);
  const pts: Vec2[] = [];
  for (let i = 0; i < verts; i++) {
    const baseAngle = (i / verts) * Math.PI * 2;
    const jitterAngle = baseAngle + rng.range(-0.18, 0.18);
    const r = rng.range(0.66, 1.12);
    pts.push({ x: Math.cos(jitterAngle) * r, y: Math.sin(jitterAngle) * r });
  }
  return setLruMapEntry(asteroidShapeCache, shapeSeed, pts, 256);
}

function getPlanetSurfaceFeatures(planet: PlanetData): PlanetSurfaceFeatures {
  const existing = planetSurfaceCache.get(planet.seed);
  if (existing) return existing;

  const rng = new SeededRng(planet.seed);
  const axisTilt = planet.hasRings ? planet.ringTilt : rng.range(-0.36, 0.36);
  const gasBands: GasBandFeature[] = [];
  const storms: StormOvalFeature[] = [];
  const patches: SurfacePatchFeature[] = [];
  const clouds: CloudWispFeature[] = [];
  const magmaVeins: MagmaVeinFeature[] = [];
  let polarCapSize = 0;

  if (
    planet.category === 'GAS_GIANT' ||
    planet.category === 'STORM_GIANT' ||
    planet.category === 'ICE_GIANT' ||
    planet.category === 'HAZE_GIANT' ||
    planet.category === 'PALE_GIANT' ||
    planet.category === 'HOT_JUPITER'
  ) {
    const palette =
      planet.category === 'HOT_JUPITER'
        ? [
            planet.secondaryColor,
            '#F43F5E',
            '#EA580C',
            '#7F1D1D',
            '#FDBA74',
            '#450A0A',
          ]
        : planet.category === 'STORM_GIANT'
          ? [
              planet.secondaryColor,
              '#60A5FA',
              '#818CF8',
              '#1E1B4B',
              '#38BDF8',
              '#0F172A',
            ]
          : planet.category === 'PALE_GIANT'
            ? [
                planet.secondaryColor,
                '#F8FAFC',
                '#E2E8F0',
                '#CBD5E1',
                '#94A3B8',
                '#F1F5F9',
              ]
            : planet.category === 'HAZE_GIANT'
              ? [
                  planet.secondaryColor,
                  '#C4B5FD',
                  '#8B5CF6',
                  '#5B6C8A',
                  '#99F6E4',
                  '#4C1D95',
                ]
              : planet.category === 'GAS_GIANT'
                ? [
                    planet.secondaryColor,
                    '#FEF3C7',
                    '#D97706',
                    '#92400E',
                    '#FDBA74',
                    '#78350F',
                  ]
                : [
                    planet.secondaryColor,
                    '#BAE6FD',
                    '#38BDF8',
                    '#1D4ED8',
                    '#A5F3FC',
                    '#1E3A8A',
                  ];

    const bandCount = rng.int(8, 11);
    for (let i = 0; i < bandCount; i++) {
      const yNorm = -0.92 + (i / (bandCount - 1)) * 1.84 + rng.range(-0.04, 0.04);
      gasBands.push({
        yNorm,
        thickness: rng.range(0.08, 0.19),
        color: rng.pick(palette),
        alpha: rng.range(0.18, 0.44),
        waveAmp: rng.range(0.015, 0.042),
        wavePhase: rng.range(0, Math.PI * 2),
      });
    }

    const stormCount = rng.int(1, 2);
    for (let s = 0; s < stormCount; s++) {
      storms.push({
        xNorm: rng.range(-0.45, 0.45),
        yNorm: rng.range(-0.48, 0.48),
        rx: rng.range(0.16, 0.28),
        ry: rng.range(0.09, 0.15),
        color:
          planet.category === 'HOT_JUPITER'
            ? '#E11D48'
            : planet.category === 'HAZE_GIANT'
              ? '#A78BFA'
              : planet.category === 'GAS_GIANT'
                ? '#EA580C'
                : '#E0F2FE',
        innerColor:
          planet.category === 'HOT_JUPITER'
            ? '#FEF08A'
            : planet.category === 'HAZE_GIANT'
              ? '#EDE9FE'
              : planet.category === 'GAS_GIANT'
                ? '#FED7AA'
                : '#0284C7',
        driftSpeed: rng.range(0.018, 0.036) * (rng.chance(0.5) ? 1 : -1),
      });
    }
  } else if (
    planet.category === 'TERRAN' ||
    planet.category === 'ARCHIPELAGO' ||
    planet.category === 'VERDANT' ||
    planet.category === 'BOG' ||
    planet.category === 'BIOLUMINESCENT' ||
    planet.category === 'OCEANIC' ||
    planet.category === 'SAVANNA' ||
    planet.category === 'TUNDRA' ||
    planet.category === 'GLACIAL' ||
    planet.category === 'FROZEN' ||
    planet.category === 'TOXIC' ||
    planet.category === 'ASH'
  ) {
    const patchCount =
      planet.category === 'TERRAN' || planet.category === 'VERDANT'
        ? rng.int(6, 9)
        : planet.category === 'OCEANIC'
          ? rng.int(4, 6)
          : rng.int(5, 8);
    for (let i = 0; i < patchCount; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0.12, 0.62);
      patches.push({
        xNorm: Math.cos(a) * d,
        yNorm: Math.sin(a) * d * 0.72,
        rx:
          planet.category === 'OCEANIC'
            ? rng.range(0.12, 0.26)
            : rng.range(0.2, 0.42),
        ry:
          planet.category === 'OCEANIC'
            ? rng.range(0.09, 0.2)
            : rng.range(0.14, 0.3),
        rotation: rng.range(0, Math.PI),
        alpha:
          planet.category === 'TERRAN' || planet.category === 'VERDANT'
            ? rng.range(0.52, 0.76)
            : planet.category === 'OCEANIC'
              ? rng.range(0.26, 0.44)
              : rng.range(0.32, 0.56),
      });
    }

    const cloudCount =
      planet.category === 'FROZEN' || planet.category === 'SAVANNA'
        ? rng.int(3, 5)
        : planet.category === 'TOXIC'
          ? rng.int(7, 10)
          : rng.int(5, 8);
    for (let c = 0; c < cloudCount; c++) {
      clouds.push({
        xNorm: rng.range(-0.7, 0.7),
        yNorm: rng.range(-0.62, 0.62),
        rx: rng.range(0.2, 0.44),
        ry: rng.range(0.06, 0.13),
        rotation: rng.range(-0.22, 0.22),
        alpha:
          planet.category === 'FROZEN' || planet.category === 'SAVANNA'
            ? rng.range(0.14, 0.26)
            : planet.category === 'TOXIC'
              ? rng.range(0.34, 0.54)
              : rng.range(0.22, 0.42),
        driftSpeed:
          planet.category === 'TOXIC'
            ? rng.range(0.018, 0.036)
            : rng.range(0.012, 0.028),
      });
    }

    polarCapSize =
      planet.category === 'TOXIC' || planet.category === 'VERDANT'
        ? 0
        : planet.category === 'FROZEN' || planet.category === 'TUNDRA'
          ? rng.range(0.38, 0.5)
          : planet.category === 'TERRAN'
            ? rng.range(0.22, 0.32)
            : rng.range(0.16, 0.24);
  } else if (
    planet.category === 'MAGMA_OCEAN' ||
    planet.category === 'VOLCANIC' ||
    planet.category === 'SCORCHED' ||
    planet.category === 'SHATTERED'
  ) {
    // Dark basalt basins / scorched craters
    const craterCount = rng.int(5, 8);
    for (let i = 0; i < craterCount; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0.1, 0.68);
      patches.push({
        xNorm: Math.cos(a) * d,
        yNorm: Math.sin(a) * d,
        rx: rng.range(0.12, 0.28),
        ry: rng.range(0.1, 0.24),
        rotation: rng.range(0, Math.PI),
        alpha: rng.range(0.28, 0.5),
      });
    }

    // Branching glowing magma veins (stronger on VOLCANIC, finer fissures on SCORCHED)
    const veinCount =
      planet.category === 'VOLCANIC' ? rng.int(6, 9) : rng.int(4, 6);
    for (let v = 0; v < veinCount; v++) {
      const startA = rng.range(0, Math.PI * 2);
      const startD = rng.range(0.15, 0.72);
      let cx = Math.cos(startA) * startD;
      let cy = Math.sin(startA) * startD;
      let dir = startA + Math.PI + rng.range(-0.9, 0.9);
      const segments = rng.int(4, 6);
      const points: Vec2[] = [{ x: cx, y: cy }];
      for (let s = 0; s < segments; s++) {
        dir += rng.range(-0.68, 0.68);
        const step = rng.range(0.16, 0.28);
        cx += Math.cos(dir) * step;
        cy += Math.sin(dir) * step;
        points.push({ x: cx, y: cy });
      }
      magmaVeins.push({
        points,
        widthNorm:
          planet.category === 'VOLCANIC'
            ? rng.range(0.032, 0.056)
            : rng.range(0.018, 0.034),
        glowColor:
          planet.category === 'VOLCANIC'
            ? rng.pick(['#FB923C', '#F97316', '#FACC15'])
            : rng.pick(['#EA580C', '#F59E0B']),
      });
    }
  } else {
    // ARID: canyon ridges & cratered basins
    const count = rng.int(5, 8);
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0.1, 0.65);
      patches.push({
        xNorm: Math.cos(a) * d,
        yNorm: Math.sin(a) * d,
        rx: rng.range(0.15, 0.34),
        ry: rng.range(0.08, 0.18),
        rotation: rng.range(-0.4, 0.4),
        alpha: rng.range(0.24, 0.42),
      });
    }
  }

  const features: PlanetSurfaceFeatures = {
    axisTilt,
    gasBands,
    storms,
    patches,
    clouds,
    polarCapSize,
    magmaVeins,
  };
  return setLruMapEntry(planetSurfaceCache, planet.seed, features, 128);
}

function getCometCluster(seed: number, clusterRadius: number): CachedCometCluster {
  const existing = cometClusterCache.get(seed);
  if (existing) return existing;

  const rng = new SeededRng(seed);
  const corridorLength = Math.max(360, clusterRadius * 2.55);
  const comets: CachedComet[] = [];

  // Layer 0: Distant background swarm members (smaller, slower, misty depth)
  const bgCount = rng.int(5, 7);
  for (let i = 0; i < bgCount; i++) {
    const depth = rng.range(0.42, 0.62);
    comets.push({
      layer: 0,
      depth,
      lateral: rng.range(-clusterRadius * 0.94, clusterRadius * 0.94),
      swayAmp: rng.range(4, 10),
      swayFreq: rng.range(0.28, 0.55),
      swayPhase: rng.range(0, Math.PI * 2),
      streamPhase: rng.range(0, 1),
      streamSpeed: rng.range(0.052, 0.078) * depth,
      nucleusRadius: rng.range(5.5, 8.8),
      tailLen: rng.range(70, 125),
      tailSpread: rng.range(-0.07, 0.07),
      initialRot: rng.range(0, Math.PI * 2),
      spinSpeed: rng.range(-0.45, 0.45),
      variant: rng.int(0, 2),
      mirrorX: rng.chance(0.5),
      tintKind: rng.int(0, 2) as 0 | 1 | 2,
    });
  }

  // Layer 1: Mid-plane streaming comets (rich sprites, clear dual tails)
  const midCount = rng.int(5, 7);
  for (let i = 0; i < midCount; i++) {
    const depth = rng.range(0.7, 0.9);
    comets.push({
      layer: 1,
      depth,
      lateral: rng.range(-clusterRadius * 0.82, clusterRadius * 0.82),
      swayAmp: rng.range(6, 14),
      swayFreq: rng.range(0.35, 0.68),
      swayPhase: rng.range(0, Math.PI * 2),
      streamPhase: (i / midCount + rng.range(-0.08, 0.08) + 1) % 1,
      streamSpeed: rng.range(0.075, 0.112) * depth,
      nucleusRadius: rng.range(9.5, 14.5),
      tailLen: rng.range(120, 205),
      tailSpread: rng.range(-0.06, 0.06),
      initialRot: rng.range(0, Math.PI * 2),
      spinSpeed: rng.range(-0.55, 0.55),
      variant: rng.int(0, 2),
      mirrorX: rng.chance(0.5),
      tintKind: rng.int(0, 2) as 0 | 1 | 2,
    });
  }

  // Layer 2: Hero foreground comet nuclei (largest, crispest painted detail, fastest parallax)
  const heroCount = rng.int(2, 3);
  for (let i = 0; i < heroCount; i++) {
    const depth = rng.range(0.98, 1.16);
    comets.push({
      layer: 2,
      depth,
      lateral: rng.range(-clusterRadius * 0.56, clusterRadius * 0.56),
      swayAmp: rng.range(7, 15),
      swayFreq: rng.range(0.32, 0.58),
      swayPhase: rng.range(0, Math.PI * 2),
      streamPhase: (i / heroCount + rng.range(0.05, 0.25)) % 1,
      streamSpeed: rng.range(0.095, 0.13) * depth,
      nucleusRadius: rng.range(15.5, 22),
      tailLen: rng.range(190, 295),
      tailSpread: rng.range(-0.045, 0.045),
      initialRot: rng.range(0, Math.PI * 2),
      spinSpeed: rng.range(-0.38, 0.38),
      variant: (i + rng.int(0, 2)) % 3,
      mirrorX: rng.chance(0.5),
      tintKind: rng.int(0, 2) as 0 | 1 | 2,
    });
  }

  comets.sort((a, b) => a.depth - b.depth);

  // Sparkling sublimating frost & dust motes streaming through the corridor
  const moteCount = rng.int(24, 34);
  const motes: CachedCometMote[] = [];
  for (let i = 0; i < moteCount; i++) {
    motes.push({
      lateral: rng.range(-clusterRadius * 1.05, clusterRadius * 1.05),
      streamPhase: rng.range(0, 1),
      streamSpeed: rng.range(0.08, 0.2),
      size: rng.range(1.1, 2.7),
      twinklePhase: rng.range(0, Math.PI * 2),
      twinkleSpeed: rng.range(2.2, 5.4),
      alpha: rng.range(0.28, 0.78),
    });
  }

  const cluster: CachedCometCluster = { comets, motes, corridorLength };
  return setLruMapEntry(cometClusterCache, seed, cluster, 64);
}

export function drawAsteroidBelts(
  ctx: CanvasRenderingContext2D,
  belts: AsteroidBeltData[],
  primaryStarPos: Vec2,
  asteroidNodes: Record<string, AsteroidNodeRuntimeState>,
  scannedBodyIds: readonly string[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  systemCenter: Vec2 = { x: 0, y: 0 },
  showBeltBands: boolean = false,
): void {
  const cullHalfW = cssWidth / (2 * zoom) + 120;
  const cullHalfH = cssHeight / (2 * zoom) + 120;

  if (belts.length > 0) {
    preloadAllAsteroidSprites();
  }

  for (const belt of belts) {
    const beltScanned = scannedBodyIds.includes(belt.id);
    if (showBeltBands) {
      const midR = (belt.innerRadius + belt.outerRadius) * 0.5;
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
      ctx.lineWidth = belt.outerRadius - belt.innerRadius;
      ctx.beginPath();
      ctx.arc(systemCenter.x, systemCenter.y, midR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Fine background belt dust pebbles (tumbling asteroid sprite stamps with vector fallback)
    const rocks = getBeltRocks(belt);
    ctx.fillStyle = belt.color;
    for (let i = 0; i < rocks.length; i++) {
      const rock = rocks[i];
      const angle = rock.angle + worldTime * belt.orbitSpeed;
      const rx = systemCenter.x + Math.cos(angle) * rock.radius;
      const ry = systemCenter.y + Math.sin(angle) * rock.radius;
      if (Math.abs(rx - camX) > cullHalfW || Math.abs(ry - camY) > cullHalfH) {
        continue;
      }
      const pebbleSprite = getAsteroidSprite(rock.variant, belt.color, false);
      if (pebbleSprite) {
        const s = Math.max(rock.size * 1.55, 2.4 / zoom);
        const pw =
          pebbleSprite.aspectRatio >= 1 ? s : s * pebbleSprite.aspectRatio;
        const ph =
          pebbleSprite.aspectRatio >= 1 ? s * pebbleSprite.heightToWidth : s;
        ctx.save();
        ctx.globalAlpha = Math.min(0.76, rock.alpha * 1.25);
        ctx.translate(rx, ry);
        ctx.rotate(rock.rotation + worldTime * rock.spinSpeed);
        ctx.drawImage(
          pebbleSprite.pebbleCanvas,
          -pw * 0.5,
          -ph * 0.5,
          pw,
          ph,
        );
        ctx.restore();
      } else {
        ctx.globalAlpha = rock.alpha;
        const s = Math.max(rock.size, 1.4 / zoom);
        ctx.fillRect(rx - s * 0.5, ry - s * 0.5, s, s * 0.78);
      }
    }
    ctx.globalAlpha = 1;

    // Larger physical drifting & rotating asteroid clusters (with collision deflection & mineral nodes)
    for (let i = 0; i < belt.asteroids.length; i++) {
      const ast = belt.asteroids[i];
      const tr = getAsteroidTransform(ast, worldTime);
      if (
        Math.abs(tr.x - camX) > cullHalfW ||
        Math.abs(tr.y - camY) > cullHalfH
      ) {
        continue;
      }

      const r = ast.radius;
      const toStar = Math.atan2(
        primaryStarPos.y - tr.y,
        primaryStarPos.x - tr.x,
      );
      const isDepleted = Boolean(
        ast.isMineralNode &&
          isAsteroidNodeDepleted(asteroidNodes, ast.id, worldTime),
      );
      const hasActiveOre = Boolean(ast.isMineralNode) && !isDepleted;
      const veinColor = ast.veinColor ?? '#FBBF24';
      const sprite = getAsteroidSprite(ast.shapeSeed, ast.color, isDepleted);

      ctx.save();
      ctx.translate(tr.x, tr.y);

      if (sprite) {
        // Subtle pulsing mineral aura around scanned ore-bearing asteroids
        if (hasActiveOre && beltScanned) {
          const haloPulse =
            0.22 + Math.sin(worldTime * 3.4 + ast.shapeSeed) * 0.08;
          const auraGrad = ctx.createRadialGradient(
            0,
            0,
            r * 0.72,
            0,
            0,
            r * 1.32,
          );
          auraGrad.addColorStop(0, veinColor);
          auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.save();
          ctx.globalAlpha = haloPulse;
          ctx.fillStyle = auraGrad;
          ctx.beginPath();
          ctx.arc(0, 0, r * 1.32, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Painted top-down asteroid sprite with deterministic mirroring & subtle aspect variety
        const flipX = (ast.shapeSeed & 2) !== 0 ? -1 : 1;
        const flipY = (ast.shapeSeed & 4) !== 0 ? -1 : 1;
        const stretch = 0.91 + ((Math.abs(ast.shapeSeed >> 3) % 100) / 100) * 0.18;
        const baseSpan = r * 2.18;
        const drawW =
          (sprite.aspectRatio >= 1
            ? baseSpan
            : baseSpan * sprite.aspectRatio) * stretch;
        const drawH =
          (sprite.aspectRatio >= 1
            ? baseSpan * sprite.heightToWidth
            : baseSpan) / Math.sqrt(stretch);

        ctx.save();
        ctx.rotate(tr.rotation);

        ctx.save();
        ctx.scale(flipX, flipY);
        ctx.drawImage(
          sprite.canvas,
          -drawW * 0.5,
          -drawH * 0.5,
          drawW,
          drawH,
        );
        ctx.restore();

        // Subtle dynamic starlight highlight & shadow terminator tracking the primary star
        const starLocal = toStar - tr.rotation;
        const lx = Math.cos(starLocal) * r * 0.45;
        const ly = Math.sin(starLocal) * r * 0.45;
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(0, 0, drawW * 0.43, drawH * 0.43, 0, 0, Math.PI * 2);
        ctx.clip();
        const starLight = ctx.createRadialGradient(
          lx,
          ly,
          r * 0.08,
          -lx * 0.65,
          -ly * 0.65,
          r * 1.35,
        );
        starLight.addColorStop(
          0,
          isDepleted
            ? 'rgba(203, 213, 225, 0.12)'
            : 'rgba(255, 250, 235, 0.24)',
        );
        starLight.addColorStop(0.55, 'rgba(15, 23, 42, 0)');
        starLight.addColorStop(1, 'rgba(2, 6, 23, 0.42)');
        ctx.fillStyle = starLight;
        ctx.fillRect(-drawW * 0.5, -drawH * 0.5, drawW, drawH);
        ctx.restore();

        // Mineral ore-vein fracture glints on active mineable asteroid nodes
        if (hasActiveOre) {
          const glintPhase =
            0.5 + 0.5 * Math.sin(worldTime * 2.9 + ast.shapeSeed * 0.017);
          const veinAlpha = beltScanned
            ? 0.68 + glintPhase * 0.3
            : 0.38 + glintPhase * 0.32;
          const flip = (ast.shapeSeed & 1) === 0 ? 1 : -1;

          ctx.save();
          ctx.beginPath();
          ctx.ellipse(0, 0, drawW * 0.39, drawH * 0.39, 0, 0, Math.PI * 2);
          ctx.clip();

          // Soft emissive vein underglow
          ctx.strokeStyle = veinColor;
          ctx.globalAlpha = veinAlpha * 0.4;
          ctx.lineWidth = Math.max(3.2, (beltScanned ? 4.4 : 3.4) / zoom);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-r * 0.56 * flip, -r * 0.24);
          ctx.lineTo(-r * 0.08 * flip, -r * 0.02);
          ctx.lineTo(r * 0.38 * flip, -r * 0.32);
          ctx.moveTo(-r * 0.08 * flip, -r * 0.02);
          ctx.lineTo(r * 0.24 * flip, r * 0.42);
          ctx.stroke();

          // Crisp crystalline vein core
          ctx.globalAlpha = veinAlpha;
          ctx.lineWidth = Math.max(1.3, (beltScanned ? 2.0 : 1.55) / zoom);
          ctx.stroke();

          // Specular crystalline ore glint nodes
          const sparkleA = beltScanned
            ? 0.6 + glintPhase * 0.4
            : 0.3 + glintPhase * 0.5;
          const crystalR = Math.max(1.7, (beltScanned ? 2.6 : 2.0) / zoom);
          const nodes: [number, number][] = [
            [-r * 0.08 * flip, -r * 0.02],
            [r * 0.3 * flip, -r * 0.23],
            [r * 0.16 * flip, r * 0.28],
          ];
          for (let n = 0; n < nodes.length; n++) {
            const [nx, ny] = nodes[n];
            const localGlint =
              0.45 +
              0.55 * Math.sin(worldTime * 4.1 + ast.shapeSeed * 0.03 + n * 2.1);
            ctx.fillStyle = veinColor;
            ctx.globalAlpha = sparkleA * localGlint;
            ctx.beginPath();
            ctx.arc(nx, ny, crystalR * 1.4, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#FFFFFF';
            ctx.globalAlpha = sparkleA * localGlint * 0.88;
            ctx.beginPath();
            ctx.arc(nx, ny, crystalR * 0.6, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else if (isDepleted) {
          // Scorched depleted fissure lines
          ctx.save();
          ctx.strokeStyle = 'rgba(2, 6, 23, 0.72)';
          ctx.lineWidth = Math.max(1.1, 1.3 / zoom);
          ctx.beginPath();
          ctx.moveTo(-r * 0.46, -r * 0.16);
          ctx.lineTo(r * 0.06, r * 0.05);
          ctx.lineTo(r * 0.38, -r * 0.22);
          ctx.stroke();
          ctx.restore();
        }

        // Bioluminescent mineral veins on Asteroid Swarmer nest rocks
        if (ast.isBioNest) {
          const veinPulse =
            0.65 + Math.sin(worldTime * 3.1 + ast.shapeSeed) * 0.35;
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(0, 0, drawW * 0.4, drawH * 0.4, 0, 0, Math.PI * 2);
          ctx.clip();

          ctx.strokeStyle = `rgba(163, 230, 53, ${(0.58 + veinPulse * 0.38).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.5, 2.2 / zoom);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-r * 0.62, -r * 0.18);
          ctx.lineTo(-r * 0.1, -r * 0.03);
          ctx.lineTo(r * 0.32, -r * 0.42);
          ctx.moveTo(-r * 0.1, -r * 0.03);
          ctx.lineTo(r * 0.2, r * 0.3);
          ctx.lineTo(r * 0.58, r * 0.16);
          ctx.moveTo(r * 0.2, r * 0.3);
          ctx.lineTo(-r * 0.28, r * 0.54);
          ctx.stroke();

          const coreGrad = ctx.createRadialGradient(
            -r * 0.06,
            r * 0.02,
            0,
            -r * 0.06,
            r * 0.02,
            r * 0.42,
          );
          coreGrad.addColorStop(
            0,
            `rgba(217, 249, 157, ${(0.68 * veinPulse).toFixed(3)})`,
          );
          coreGrad.addColorStop(1, 'rgba(74, 222, 128, 0)');
          ctx.fillStyle = coreGrad;
          ctx.beginPath();
          ctx.arc(-r * 0.06, r * 0.02, r * 0.42, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      } else {
        const poly = getAsteroidPolygon(ast.shapeSeed);

        // Faceted rock polygon fallback while sprites load
        ctx.save();
        ctx.rotate(tr.rotation);
        ctx.beginPath();
        for (let v = 0; v < poly.length; v++) {
          const px = poly[v].x * r;
          const py = poly[v].y * r;
          if (v === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();

        // Base mineral fill + directional starlight gradient
        const lx = Math.cos(toStar - tr.rotation) * r * 0.52;
        const ly = Math.sin(toStar - tr.rotation) * r * 0.52;
        const rockGrad = ctx.createRadialGradient(lx, ly, r * 0.12, 0, 0, r * 1.15);
        if (isDepleted) {
          rockGrad.addColorStop(0, '#64748B');
          rockGrad.addColorStop(0.45, '#334155');
          rockGrad.addColorStop(1, '#0F172A');
        } else {
          rockGrad.addColorStop(0, '#CBD5E1');
          rockGrad.addColorStop(0.42, ast.color);
          rockGrad.addColorStop(1, '#1E293B');
        }
        ctx.fillStyle = rockGrad;
        ctx.fill();

        // Crisp illuminated edge outline (accented when mineral-bearing rock in a scanned belt)
        if (hasActiveOre && beltScanned) {
          ctx.save();
          ctx.strokeStyle = veinColor;
          ctx.globalAlpha = 0.56 + Math.sin(worldTime * 3.4 + ast.shapeSeed) * 0.18;
          ctx.lineWidth = Math.max(1.55, 1.75 / zoom);
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.strokeStyle = isDepleted
            ? 'rgba(148, 163, 184, 0.18)'
            : 'rgba(226, 232, 240, 0.34)';
          ctx.lineWidth = Math.max(1.2, 1.35 / zoom);
          ctx.stroke();
        }

        // Subtle surface crater facet
        ctx.fillStyle = isDepleted
          ? 'rgba(2, 6, 23, 0.48)'
          : 'rgba(15, 23, 42, 0.36)';
        ctx.beginPath();
        ctx.arc(r * 0.18, -r * 0.14, r * 0.24, 0, Math.PI * 2);
        ctx.fill();

        // Mineral ore-vein fracture glints on active mineable asteroid nodes
        if (hasActiveOre) {
          const glintPhase = 0.5 + 0.5 * Math.sin(worldTime * 2.9 + ast.shapeSeed * 0.017);
          const veinAlpha = beltScanned
            ? 0.62 + glintPhase * 0.34
            : 0.34 + glintPhase * 0.32;
          const flip = (ast.shapeSeed & 1) === 0 ? 1 : -1;

          ctx.save();
          ctx.beginPath();
          for (let v = 0; v < poly.length; v++) {
            const px = poly[v].x * r * 0.9;
            const py = poly[v].y * r * 0.9;
            if (v === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.clip();

          ctx.strokeStyle = veinColor;
          ctx.globalAlpha = veinAlpha;
          ctx.lineWidth = Math.max(1.3, (beltScanned ? 2.0 : 1.55) / zoom);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-r * 0.64 * flip, -r * 0.28);
          ctx.lineTo(-r * 0.1 * flip, -r * 0.02);
          ctx.lineTo(r * 0.44 * flip, -r * 0.36);
          ctx.moveTo(-r * 0.1 * flip, -r * 0.02);
          ctx.lineTo(r * 0.28 * flip, r * 0.48);
          ctx.stroke();

          // Crisp crystalline specular ore glint facets
          const sparkleA = beltScanned
            ? 0.55 + glintPhase * 0.45
            : 0.26 + glintPhase * 0.52;
          const crystalR = Math.max(1.7, (beltScanned ? 2.5 : 2.0) / zoom);
          const nodes: [number, number][] = [
            [-r * 0.1 * flip, -r * 0.02],
            [r * 0.34 * flip, -r * 0.26],
            [r * 0.18 * flip, r * 0.32],
          ];
          for (let n = 0; n < nodes.length; n++) {
            const [nx, ny] = nodes[n];
            const localGlint =
              0.45 + 0.55 * Math.sin(worldTime * 4.1 + ast.shapeSeed * 0.03 + n * 2.1);
            ctx.fillStyle = veinColor;
            ctx.globalAlpha = sparkleA * localGlint;
            ctx.beginPath();
            ctx.arc(nx, ny, crystalR * 1.35, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#FFFFFF';
            ctx.globalAlpha = sparkleA * localGlint * 0.85;
            ctx.beginPath();
            ctx.arc(nx, ny, crystalR * 0.58, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else if (isDepleted) {
          // Scorched depleted fissure lines
          ctx.save();
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
          ctx.lineWidth = Math.max(1.1, 1.3 / zoom);
          ctx.beginPath();
          ctx.moveTo(-r * 0.52, -r * 0.18);
          ctx.lineTo(r * 0.08, r * 0.06);
          ctx.lineTo(r * 0.42, -r * 0.24);
          ctx.stroke();
          ctx.restore();
        }

        // Bioluminescent mineral veins on Asteroid Swarmer nest rocks
        if (ast.isBioNest) {
          const veinPulse = 0.65 + Math.sin(worldTime * 3.1 + ast.shapeSeed) * 0.35;
          ctx.save();
          ctx.beginPath();
          for (let v = 0; v < poly.length; v++) {
            const px = poly[v].x * r * 0.92;
            const py = poly[v].y * r * 0.92;
            if (v === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.clip();

          ctx.strokeStyle = `rgba(163, 230, 53, ${(0.55 + veinPulse * 0.38).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.5, 2.2 / zoom);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-r * 0.72, -r * 0.22);
          ctx.lineTo(-r * 0.12, -r * 0.04);
          ctx.lineTo(r * 0.36, -r * 0.48);
          ctx.moveTo(-r * 0.12, -r * 0.04);
          ctx.lineTo(r * 0.22, r * 0.34);
          ctx.lineTo(r * 0.68, r * 0.18);
          ctx.moveTo(r * 0.22, r * 0.34);
          ctx.lineTo(-r * 0.32, r * 0.62);
          ctx.stroke();

          // Luminous nest core node
          const coreGrad = ctx.createRadialGradient(
            -r * 0.08,
            r * 0.02,
            0,
            -r * 0.08,
            r * 0.02,
            r * 0.42,
          );
          coreGrad.addColorStop(0, `rgba(217, 249, 157, ${(0.65 * veinPulse).toFixed(3)})`);
          coreGrad.addColorStop(1, 'rgba(74, 222, 128, 0)');
          ctx.fillStyle = coreGrad;
          ctx.beginPath();
          ctx.arc(-r * 0.08, r * 0.02, r * 0.42, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      ctx.restore();
    }
  }
}

export function drawOrbitalPaths(
  ctx: CanvasRenderingContext2D,
  sector: SectorData,
  zoom: number,
): void {
  const sysCenter = getSectorSystemCenter(sector);
  const cx = sysCenter.x;
  const cy = sysCenter.y;

  if (sector.stars.length > 1) {
    ctx.save();
    ctx.setLineDash([8 / zoom, 10 / zoom]);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.16)';
    ctx.lineWidth = 1.2 / zoom;
    for (const star of sector.stars) {
      if (star.orbitRadius > 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, star.orbitRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    const cross = 16 / zoom;
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.35)';
    ctx.lineWidth = 1.2 / zoom;
    ctx.beginPath();
    ctx.moveTo(cx - cross, cy);
    ctx.lineTo(cx + cross, cy);
    ctx.moveTo(cx, cy - cross);
    ctx.lineTo(cx, cy + cross);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1.15 / zoom;
  for (const planet of sector.planets) {
    ctx.beginPath();
    ctx.arc(cx, cy, planet.orbitRadius, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawBlackHole(
  ctx: CanvasRenderingContext2D,
  star: StarData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
): void {
  const r = star.radius;

  // Faint outer gravitational influence ring
  if (star.gravityRadius) {
    ctx.save();
    ctx.setLineDash([12 / zoom, 18 / zoom]);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.lineWidth = 1.2 / zoom;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, star.gravityRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Soft gravitational lensing aura
  const lensGrad = ctx.createRadialGradient(pos.x, pos.y, r * 0.9, pos.x, pos.y, r * 4.4);
  lensGrad.addColorStop(0, 'rgba(251, 146, 60, 0.42)');
  lensGrad.addColorStop(0.28, 'rgba(192, 132, 252, 0.18)');
  lensGrad.addColorStop(0.65, 'rgba(99, 102, 241, 0.06)');
  lensGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = lensGrad;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r * 4.4, 0, Math.PI * 2);
  ctx.fill();

  const tilt = -0.32;
  const swirl = worldTime * 0.65;

  // Back half of swirling multi-band accretion disc
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(tilt);

  const discRings = [
    { rx: r * 3.1, ry: r * 0.92, w: r * 0.42, color: 'rgba(234, 88, 12, 0.28)' },
    { rx: r * 2.45, ry: r * 0.72, w: r * 0.34, color: 'rgba(245, 158, 11, 0.46)' },
    { rx: r * 1.85, ry: r * 0.54, w: r * 0.24, color: 'rgba(254, 240, 138, 0.68)' },
  ];

  for (const band of discRings) {
    ctx.strokeStyle = band.color;
    ctx.lineWidth = band.w;
    ctx.beginPath();
    ctx.ellipse(0, 0, band.rx, band.ry, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Event horizon pitch-black sphere
  ctx.fillStyle = '#02040A';
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
  ctx.fill();

  // Crisp relativistic photon ring around event horizon
  ctx.strokeStyle = 'rgba(254, 243, 199, 0.88)';
  ctx.lineWidth = Math.max(2.5, r * 0.045);
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r * 1.04, 0, Math.PI * 2);
  ctx.stroke();

  // Front half of swirling accretion disc (brighter Doppler-boosted plasma)
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(tilt);
  for (const band of discRings) {
    ctx.strokeStyle = band.color;
    ctx.lineWidth = band.w * 1.08;
    ctx.beginPath();
    ctx.ellipse(0, 0, band.rx, band.ry, 0, 0, Math.PI);
    ctx.stroke();
  }
  // Swirling bright plasma filaments
  ctx.strokeStyle = 'rgba(255, 251, 235, 0.48)';
  ctx.lineWidth = Math.max(2, r * 0.06);
  ctx.setLineDash([r * 0.7, r * 0.9]);
  ctx.lineDashOffset = -swirl * r;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 2.15, r * 0.63, 0, 0, Math.PI);
  ctx.stroke();
  ctx.restore();
}

function drawNeutronStar(
  ctx: CanvasRenderingContext2D,
  star: StarData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
): void {
  const r = star.radius;
  const beamAngle =
    (star.beamInitialAngle ?? 0) + worldTime * (star.beamRotationSpeed ?? 0.8);
  const beamLength = 3400;

  // Dual rotating relativistic pulsar beams
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(beamAngle);

  for (const dir of [1, -1]) {
    const beamGrad = ctx.createLinearGradient(0, 0, dir * beamLength, 0);
    beamGrad.addColorStop(0, 'rgba(224, 242, 254, 0.72)');
    beamGrad.addColorStop(0.18, 'rgba(56, 189, 248, 0.34)');
    beamGrad.addColorStop(0.65, 'rgba(14, 165, 233, 0.09)');
    beamGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');

    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.35);
    ctx.lineTo(dir * beamLength, -r * 5.2);
    ctx.lineTo(dir * beamLength, r * 5.2);
    ctx.lineTo(0, r * 0.35);
    ctx.closePath();
    ctx.fill();

    // Tight bright core ray
    ctx.strokeStyle = 'rgba(236, 254, 255, 0.48)';
    ctx.lineWidth = Math.max(2, r * 0.14);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(dir * beamLength * 0.55, 0);
    ctx.stroke();
  }
  ctx.restore();

  // Pulsing magnetosphere ring
  const pulse = (worldTime * 0.8) % 1;
  ctx.strokeStyle = `rgba(103, 232, 249, ${((1 - pulse) * 0.38).toFixed(3)})`;
  ctx.lineWidth = 1.6 / zoom;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r * (1.8 + pulse * 4.5), 0, Math.PI * 2);
  ctx.stroke();

  // Intense compact corona & core
  const glow = ctx.createRadialGradient(pos.x, pos.y, r * 0.2, pos.x, pos.y, r * 4.6);
  glow.addColorStop(0, '#FFFFFF');
  glow.addColorStop(0.25, 'rgba(103, 232, 249, 0.85)');
  glow.addColorStop(0.55, 'rgba(56, 189, 248, 0.28)');
  glow.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r * 4.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ECFEFF';
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawWhiteDwarf(
  ctx: CanvasRenderingContext2D,
  star: StarData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
): void {
  const r = star.radius;
  const pulse = 1 + Math.sin(worldTime * 2.6) * 0.04;

  // Compact blinding corona
  const glow = ctx.createRadialGradient(
    pos.x,
    pos.y,
    r * 0.3,
    pos.x,
    pos.y,
    r * 4.2 * pulse,
  );
  glow.addColorStop(0, '#FFFFFF');
  glow.addColorStop(0.28, 'rgba(186, 230, 253, 0.72)');
  glow.addColorStop(0.6, 'rgba(125, 211, 252, 0.18)');
  glow.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r * 4.2 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Crisp optical diffraction spikes
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.42)';
  ctx.lineWidth = 2 / zoom;
  const spikeLen = r * 3.4 * pulse;
  ctx.beginPath();
  ctx.moveTo(-spikeLen, 0);
  ctx.lineTo(spikeLen, 0);
  ctx.moveTo(0, -spikeLen);
  ctx.lineTo(0, spikeLen);
  ctx.stroke();
  ctx.restore();

  // Degenerate white-blue core
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#BAE6FD';
  ctx.lineWidth = 2 / zoom;
  ctx.stroke();
}

type RgbTriplet = readonly [number, number, number];

export interface MainSequenceStarVisualProfile {
  spectralClass: SpectralClass;
  darkCellRgb: RgbTriplet;
  midRgb: RgbTriplet;
  hotRgb: RgbTriplet;
  coreRgb: RgbTriplet;
  limbRgb: RgbTriplet;
  rimGlowRgb: RgbTriplet;
  coronaRgb: RgbTriplet;
  spikeRgb: RgbTriplet;
  prominenceRgb: RgbTriplet;
  prominenceCoreRgb: RgbTriplet;
  limbDarkeningStrength: number;
  granulationContrast: number;
  rotationSpeedA: number;
  rotationSpeedB: number;
  prominenceCount: number;
  prominenceActivity: number;
  prominenceReachScale: number;
  coronaScale: number;
  streamerCount: number;
  streamerOpacity: number;
  spikeIntensity: number;
  spikeLengthScale: number;
  opticalBloomIntensity: number;
}

const MAIN_SEQUENCE_STAR_PROFILES: Record<
  SpectralClass,
  MainSequenceStarVisualProfile
> = {
  O: {
    spectralClass: 'O',
    darkCellRgb: [30, 64, 175],
    midRgb: [96, 165, 250],
    hotRgb: [191, 219, 254],
    coreRgb: [255, 255, 255],
    limbRgb: [29, 78, 216],
    rimGlowRgb: [147, 197, 253],
    coronaRgb: [96, 165, 250],
    spikeRgb: [125, 211, 252],
    prominenceRgb: [56, 189, 248],
    prominenceCoreRgb: [240, 249, 255],
    limbDarkeningStrength: 0.72,
    granulationContrast: 1.05,
    rotationSpeedA: 0.046,
    rotationSpeedB: -0.031,
    prominenceCount: 5,
    prominenceActivity: 1.02,
    prominenceReachScale: 0.34,
    coronaScale: 4.15,
    streamerCount: 11,
    streamerOpacity: 0.42,
    spikeIntensity: 1.0,
    spikeLengthScale: 4.85,
    opticalBloomIntensity: 0.95,
  },
  B: {
    spectralClass: 'B',
    darkCellRgb: [30, 58, 138],
    midRgb: [125, 185, 252],
    hotRgb: [219, 234, 254],
    coreRgb: [255, 255, 255],
    limbRgb: [37, 99, 235],
    rimGlowRgb: [186, 230, 253],
    coronaRgb: [147, 197, 253],
    spikeRgb: [165, 216, 255],
    prominenceRgb: [96, 165, 250],
    prominenceCoreRgb: [248, 250, 252],
    limbDarkeningStrength: 0.74,
    granulationContrast: 0.98,
    rotationSpeedA: 0.04,
    rotationSpeedB: -0.027,
    prominenceCount: 4,
    prominenceActivity: 0.86,
    prominenceReachScale: 0.29,
    coronaScale: 3.85,
    streamerCount: 10,
    streamerOpacity: 0.38,
    spikeIntensity: 0.86,
    spikeLengthScale: 4.25,
    opticalBloomIntensity: 0.82,
  },
  A: {
    spectralClass: 'A',
    darkCellRgb: [100, 116, 139],
    midRgb: [203, 213, 225],
    hotRgb: [241, 245, 249],
    coreRgb: [255, 255, 255],
    limbRgb: [96, 165, 250],
    rimGlowRgb: [224, 242, 254],
    coronaRgb: [186, 230, 253],
    spikeRgb: [203, 226, 255],
    prominenceRgb: [147, 197, 253],
    prominenceCoreRgb: [255, 255, 255],
    limbDarkeningStrength: 0.76,
    granulationContrast: 0.9,
    rotationSpeedA: 0.032,
    rotationSpeedB: -0.022,
    prominenceCount: 3,
    prominenceActivity: 0.56,
    prominenceReachScale: 0.22,
    coronaScale: 3.45,
    streamerCount: 9,
    streamerOpacity: 0.33,
    spikeIntensity: 0.64,
    spikeLengthScale: 3.35,
    opticalBloomIntensity: 0.62,
  },
  F: {
    spectralClass: 'F',
    darkCellRgb: [161, 98, 7],
    midRgb: [253, 224, 71],
    hotRgb: [254, 249, 195],
    coreRgb: [255, 255, 250],
    limbRgb: [217, 119, 6],
    rimGlowRgb: [254, 240, 138],
    coronaRgb: [253, 224, 71],
    spikeRgb: [254, 243, 199],
    prominenceRgb: [245, 158, 11],
    prominenceCoreRgb: [255, 251, 235],
    limbDarkeningStrength: 0.8,
    granulationContrast: 0.96,
    rotationSpeedA: 0.03,
    rotationSpeedB: -0.02,
    prominenceCount: 3,
    prominenceActivity: 0.62,
    prominenceReachScale: 0.23,
    coronaScale: 3.3,
    streamerCount: 8,
    streamerOpacity: 0.31,
    spikeIntensity: 0.46,
    spikeLengthScale: 2.75,
    opticalBloomIntensity: 0.48,
  },
  G: {
    spectralClass: 'G',
    darkCellRgb: [154, 52, 18],
    midRgb: [245, 158, 11],
    hotRgb: [253, 224, 71],
    coreRgb: [255, 253, 240],
    limbRgb: [194, 65, 12],
    rimGlowRgb: [251, 191, 36],
    coronaRgb: [251, 146, 60],
    spikeRgb: [254, 215, 170],
    prominenceRgb: [249, 115, 22],
    prominenceCoreRgb: [254, 243, 199],
    limbDarkeningStrength: 0.84,
    granulationContrast: 1.08,
    rotationSpeedA: 0.032,
    rotationSpeedB: -0.021,
    prominenceCount: 4,
    prominenceActivity: 0.74,
    prominenceReachScale: 0.26,
    coronaScale: 3.35,
    streamerCount: 8,
    streamerOpacity: 0.34,
    spikeIntensity: 0.38,
    spikeLengthScale: 2.5,
    opticalBloomIntensity: 0.42,
  },
  K: {
    spectralClass: 'K',
    darkCellRgb: [124, 45, 18],
    midRgb: [234, 88, 12],
    hotRgb: [251, 146, 60],
    coreRgb: [255, 247, 237],
    limbRgb: [153, 27, 27],
    rimGlowRgb: [251, 146, 60],
    coronaRgb: [234, 88, 12],
    spikeRgb: [253, 186, 116],
    prominenceRgb: [239, 68, 68],
    prominenceCoreRgb: [254, 243, 199],
    limbDarkeningStrength: 0.88,
    granulationContrast: 1.22,
    rotationSpeedA: 0.038,
    rotationSpeedB: -0.025,
    prominenceCount: 5,
    prominenceActivity: 0.96,
    prominenceReachScale: 0.34,
    coronaScale: 3.1,
    streamerCount: 8,
    streamerOpacity: 0.32,
    spikeIntensity: 0.24,
    spikeLengthScale: 2.0,
    opticalBloomIntensity: 0.28,
  },
  M: {
    spectralClass: 'M',
    darkCellRgb: [69, 10, 10],
    midRgb: [185, 28, 28],
    hotRgb: [248, 113, 113],
    coreRgb: [254, 226, 226],
    limbRgb: [127, 29, 29],
    rimGlowRgb: [239, 68, 68],
    coronaRgb: [185, 28, 28],
    spikeRgb: [252, 165, 165],
    prominenceRgb: [220, 38, 38],
    prominenceCoreRgb: [253, 224, 71],
    limbDarkeningStrength: 0.92,
    granulationContrast: 1.38,
    rotationSpeedA: 0.044,
    rotationSpeedB: -0.029,
    prominenceCount: 6,
    prominenceActivity: 1.12,
    prominenceReachScale: 0.39,
    coronaScale: 2.85,
    streamerCount: 7,
    streamerOpacity: 0.28,
    spikeIntensity: 0.12,
    spikeLengthScale: 1.55,
    opticalBloomIntensity: 0.16,
  },
};

export function getMainSequenceStarVisualProfile(
  spectralClass: SpectralClass | null,
): MainSequenceStarVisualProfile {
  return MAIN_SEQUENCE_STAR_PROFILES[spectralClass ?? 'G'];
}

interface BakedStarPhotosphereTextures {
  baseCanvas: HTMLCanvasElement;
  upperCanvas: HTMLCanvasElement;
}

interface CachedStarCoronaGeometry {
  seedPhase: number;
  baseRotationOffset: number;
  upperRotationOffset: number;
  magneticAxisAngle: number;
  streamers: {
    angle: number;
    lengthScale: number;
    halfWidthRad: number;
    alpha: number;
    swaySpeed: number;
    swayPhase: number;
    layer: 0 | 1;
  }[];
  prominences: {
    baseAngle: number;
    driftSpeed: number;
    halfSpanRad: number;
    heightScale: number;
    pulseSpeed: number;
    pulsePhase: number;
    skew: number;
  }[];
}

const PHOTOSPHERE_TEX_SIZE = 160;
const starPhotosphereTextureCache = new Map<
  SpectralClass,
  BakedStarPhotosphereTextures
>();
const starCoronaGeometryCache = new Map<string, CachedStarCoronaGeometry>();

function rgbStr(rgb: RgbTriplet, alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`;
}

function lerpRgb(a: RgbTriplet, b: RgbTriplet, t: number): [number, number, number] {
  const c = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * c),
    Math.round(a[1] + (b[1] - a[1]) * c),
    Math.round(a[2] + (b[2] - a[2]) * c),
  ];
}

/**
 * Samples a 4-stop incandescent photosphere color ramp for a normalized heat value in [0..1].
 */
function samplePhotosphereRamp(
  profile: MainSequenceStarVisualProfile,
  heat: number,
): [number, number, number] {
  const h = Math.max(0, Math.min(1, heat));
  if (h < 0.36) {
    return lerpRgb(profile.darkCellRgb, profile.midRgb, h / 0.36);
  }
  if (h < 0.74) {
    return lerpRgb(profile.midRgb, profile.hotRgb, (h - 0.36) / 0.38);
  }
  return lerpRgb(profile.hotRgb, profile.coreRgb, (h - 0.74) / 0.26);
}

/**
 * Lazily bakes a pair of small offscreen 2D fBm granulation textures (base + counter-rotating
 * upper plasma layer) for a given spectral class using prng.ts's deterministic fbm2D.
 */
function getBakedStarPhotosphereTextures(
  profile: MainSequenceStarVisualProfile,
): BakedStarPhotosphereTextures | null {
  const existing = starPhotosphereTextureCache.get(profile.spectralClass);
  if (existing) return existing;
  if (typeof document === 'undefined') return null;

  const size = PHOTOSPHERE_TEX_SIZE;
  const half = size * 0.5;
  const invHalf = 1 / half;
  const classSeed = hashStringToSeed(`STAR_PHOTO::${profile.spectralClass}`);

  const bakeLayer = (layerIdx: 0 | 1): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const seedMacro = (classSeed + (layerIdx === 0 ? 101 : 7331)) >>> 0;
    const seedFine = (classSeed + (layerIdx === 0 ? 3571 : 11927)) >>> 0;
    const macroFreq = layerIdx === 0 ? 3.2 : 4.4;
    const fineFreq = layerIdx === 0 ? 7.6 : 9.8;
    const contrast = profile.granulationContrast;

    for (let y = 0; y < size; y++) {
      const ny = (y + 0.5 - half) * invHalf;
      for (let x = 0; x < size; x++) {
        const nx = (x + 0.5 - half) * invHalf;
        const dist = Math.hypot(nx, ny);
        const idx = (y * size + x) * 4;
        if (dist > 1.03) {
          data[idx + 3] = 0;
          continue;
        }

        // Spherical foreshortening so boiling convection cells wrap naturally near the limb
        const clampedD = Math.min(0.999, dist);
        const sphereR =
          clampedD > 0.0001 ? Math.asin(clampedD) / (Math.PI * 0.5) : 0;
        const scale = clampedD > 0.0001 ? sphereR / clampedD : 1;
        const sx = nx * scale;
        const sy = ny * scale;

        const macro = fbm2D(sx * macroFreq + 4.1, sy * macroFreq - 2.7, seedMacro, 4, 2.05, 0.52);
        const fineRaw = fbm2D(sx * fineFreq - 1.9, sy * fineFreq + 5.3, seedFine, 3, 2.1, 0.5);
        // Ridged cellular filament pattern mimics solar convection granules & magnetic plages
        const ridged = 1 - Math.abs(fineRaw * 2 - 1);

        let heat = macro * 0.58 + ridged * 0.42;
        heat = 0.5 + (heat - 0.5) * contrast * 1.45;
        // Slight magnetic sunspot / dark convection troughs on active cool stars
        if (profile.granulationContrast > 1.15 && macro < 0.34) {
          heat -= (0.34 - macro) * 0.85;
        }
        const clampedHeat = Math.max(0, Math.min(1, heat));
        const [r, g, b] = samplePhotosphereRamp(profile, clampedHeat);

        // Smooth edge feather at outer disk boundary
        const edgeFade = dist > 0.96 ? Math.max(0, 1 - (dist - 0.96) / 0.07) : 1;
        const layerAlpha =
          layerIdx === 0
            ? 1
            : Math.max(0.12, Math.min(0.88, 0.16 + Math.pow(clampedHeat, 1.35) * 0.72));

        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = Math.round(edgeFade * layerAlpha * 255);
      }
    }

    ctx.putImageData(img, 0, 0);
    return canvas;
  };

  const baked: BakedStarPhotosphereTextures = {
    baseCanvas: bakeLayer(0),
    upperCanvas: bakeLayer(1),
  };
  starPhotosphereTextureCache.set(profile.spectralClass, baked);
  return baked;
}

function getStarCoronaGeometry(
  star: StarData,
  profile: MainSequenceStarVisualProfile,
): CachedStarCoronaGeometry {
  const key = `${star.id}::${profile.spectralClass}`;
  const existing = starCoronaGeometryCache.get(key);
  if (existing) return existing;

  const seed = hashStringToSeed(`STAR_CORONA::${star.id}`);
  const rng = new SeededRng(seed);
  const magneticAxisAngle = rng.range(0, Math.PI * 2);

  const streamers: CachedStarCoronaGeometry['streamers'] = [];
  for (let i = 0; i < profile.streamerCount; i++) {
    const baseAngle =
      (i / profile.streamerCount) * Math.PI * 2 + rng.range(-0.22, 0.22);
    // Equatorial helmet streamers reach further than polar plumes -> natural anisotropy
    const eqAlignment = Math.abs(Math.sin(baseAngle - magneticAxisAngle));
    const anisotropyBoost = 0.72 + eqAlignment * 0.52;
    streamers.push({
      angle: baseAngle,
      lengthScale:
        profile.coronaScale *
        anisotropyBoost *
        rng.range(0.68, 1.14),
      halfWidthRad: rng.range(0.09, 0.24) * (0.85 + eqAlignment * 0.3),
      alpha: profile.streamerOpacity * rng.range(0.55, 1.05),
      swaySpeed: rng.range(0.22, 0.55) * (rng.chance(0.5) ? 1 : -1),
      swayPhase: rng.range(0, Math.PI * 2),
      layer: (i % 2) as 0 | 1,
    });
  }

  const prominences: CachedStarCoronaGeometry['prominences'] = [];
  for (let i = 0; i < profile.prominenceCount; i++) {
    prominences.push({
      baseAngle:
        (i / profile.prominenceCount) * Math.PI * 2 + rng.range(-0.32, 0.32),
      driftSpeed: rng.range(0.008, 0.024) * (rng.chance(0.5) ? 1 : -1),
      halfSpanRad: rng.range(0.12, 0.23),
      heightScale: profile.prominenceReachScale * rng.range(0.68, 1.24),
      pulseSpeed: rng.range(0.45, 1.15),
      pulsePhase: rng.range(0, Math.PI * 2),
      skew: rng.range(-0.32, 0.32),
    });
  }

  const geom: CachedStarCoronaGeometry = {
    seedPhase: rng.range(0, Math.PI * 2),
    baseRotationOffset: rng.range(0, Math.PI * 2),
    upperRotationOffset: rng.range(0, Math.PI * 2),
    magneticAxisAngle,
    streamers,
    prominences,
  };
  return setLruMapEntry(starCoronaGeometryCache, key, geom, 64);
}

/**
 * Draws a single curved magnetic plasma arch / prominence erupting along the star's rim.
 */
function drawCoronalLoopArc(
  ctx: CanvasRenderingContext2D,
  r: number,
  centerAngle: number,
  halfSpanRad: number,
  archHeight: number,
  skew: number,
  sway: number,
  outerRgb: RgbTriplet,
  coreRgb: RgbTriplet,
  intensity: number,
  invZoom: number,
): void {
  if (intensity <= 0.02 || archHeight <= 1) return;

  const a0 = centerAngle - halfSpanRad;
  const a1 = centerAngle + halfSpanRad;
  const anchorR = r * 0.965;
  const x0 = Math.cos(a0) * anchorR;
  const y0 = Math.sin(a0) * anchorR;
  const x1 = Math.cos(a1) * anchorR;
  const y1 = Math.sin(a1) * anchorR;

  const apexR = r + archHeight * 1.38;
  const perpX = -Math.sin(centerAngle);
  const perpY = Math.cos(centerAngle);
  const c1a = centerAngle - halfSpanRad * (0.58 - skew * 0.25);
  const c2a = centerAngle + halfSpanRad * (0.58 + skew * 0.25);
  const cx1 = Math.cos(c1a) * apexR + perpX * sway;
  const cy1 = Math.sin(c1a) * apexR + perpY * sway;
  const cx2 = Math.cos(c2a) * apexR - perpX * sway * 0.7;
  const cy2 = Math.sin(c2a) * apexR - perpY * sway * 0.7;

  ctx.lineCap = 'round';

  // Wide diffuse plasma haze around the magnetic loop
  ctx.strokeStyle = rgbStr(outerRgb, Math.min(0.32, 0.18 * intensity));
  ctx.lineWidth = Math.max(r * 0.085, 5.5 * invZoom);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x1, y1);
  ctx.stroke();

  // Mid glowing plasma arch
  ctx.strokeStyle = rgbStr(outerRgb, Math.min(0.62, 0.42 * intensity));
  ctx.lineWidth = Math.max(r * 0.036, 2.4 * invZoom);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x1, y1);
  ctx.stroke();

  // Secondary offset wispy plasma strand for organic magnetic turbulence
  ctx.strokeStyle = rgbStr(coreRgb, Math.min(0.45, 0.3 * intensity));
  ctx.lineWidth = Math.max(r * 0.015, 1.2 * invZoom);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.bezierCurveTo(
    cx1 + perpX * r * 0.028,
    cy1 + perpY * r * 0.028,
    cx2 - perpX * r * 0.022,
    cy2 - perpY * r * 0.022,
    x1,
    y1,
  );
  ctx.stroke();

  // Delicate incandescent core filament
  ctx.strokeStyle = rgbStr(coreRgb, Math.min(0.82, 0.64 * intensity));
  ctx.lineWidth = Math.max(r * 0.009, 0.9 * invZoom);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x1, y1);
  ctx.stroke();

  // Bright magnetic footpoints where the plasma arc erupts from the photosphere
  const footR = Math.max(r * 0.085, 4.2 * invZoom);
  for (const [fx, fy] of [
    [x0, y0],
    [x1, y1],
  ] as const) {
    const fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, footR);
    fg.addColorStop(0, rgbStr(coreRgb, Math.min(0.85, 0.62 * intensity)));
    fg.addColorStop(0.42, rgbStr(outerRgb, Math.min(0.55, 0.36 * intensity)));
    fg.addColorStop(1, rgbStr(outerRgb, 0));
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(fx, fy, footR, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Draws a tapered optical diffraction spike / lens ray pair passing through the star center.
 */
function drawDiffractionSpikePair(
  ctx: CanvasRenderingContext2D,
  angle: number,
  halfLength: number,
  halfWidth: number,
  sheathRgb: RgbTriplet,
  coreRgb: RgbTriplet,
  alpha: number,
): void {
  if (alpha <= 0.01 || halfLength <= 2) return;

  ctx.save();
  ctx.rotate(angle);

  // Outer spectral-colored optical ray sheath
  const sheathGrad = ctx.createLinearGradient(-halfLength, 0, halfLength, 0);
  sheathGrad.addColorStop(0, rgbStr(sheathRgb, 0));
  sheathGrad.addColorStop(0.28, rgbStr(sheathRgb, alpha * 0.24));
  sheathGrad.addColorStop(0.5, rgbStr(sheathRgb, alpha * 0.68));
  sheathGrad.addColorStop(0.72, rgbStr(sheathRgb, alpha * 0.24));
  sheathGrad.addColorStop(1, rgbStr(sheathRgb, 0));
  ctx.fillStyle = sheathGrad;
  ctx.beginPath();
  ctx.moveTo(-halfLength, 0);
  ctx.quadraticCurveTo(0, -halfWidth, halfLength, 0);
  ctx.quadraticCurveTo(0, halfWidth, -halfLength, 0);
  ctx.closePath();
  ctx.fill();

  // Crisp incandescent central needle
  const coreLen = halfLength * 0.76;
  const coreW = Math.max(1.2, halfWidth * 0.28);
  const coreGrad = ctx.createLinearGradient(-coreLen, 0, coreLen, 0);
  coreGrad.addColorStop(0, rgbStr(coreRgb, 0));
  coreGrad.addColorStop(0.32, rgbStr(coreRgb, alpha * 0.42));
  coreGrad.addColorStop(0.5, rgbStr(coreRgb, Math.min(0.95, alpha * 0.92)));
  coreGrad.addColorStop(0.68, rgbStr(coreRgb, alpha * 0.42));
  coreGrad.addColorStop(1, rgbStr(coreRgb, 0));
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.moveTo(-coreLen, 0);
  ctx.quadraticCurveTo(0, -coreW, coreLen, 0);
  ctx.quadraticCurveTo(0, coreW, -coreLen, 0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/**
 * Renders a main-sequence star with:
 * 1. Anisotropic radial coronal streamers & spectral-colored optical bloom/diffraction spikes
 * 2. Baked fBm boiling photosphere (two counter-rotating layers) + real limb darkening
 * 3. Animated coronal loops & solar prominences (stronger on active M/K/O stars & pre-flare buildup)
 */
function drawMainSequenceStar(
  ctx: CanvasRenderingContext2D,
  star: StarData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
  activeFlares: readonly SolarFlareEvent[] | undefined,
  flarePrecursors: readonly SolarFlarePrecursor[] | undefined,
): void {
  const r = star.radius;
  const invZoom = 1 / Math.max(0.05, zoom);
  const profile = getMainSequenceStarVisualProfile(star.spectralClass);
  const geom = getStarCoronaGeometry(star, profile);
  const breath = 1 + Math.sin(worldTime * 1.35 + geom.seedPhase) * 0.028;

  // Evaluate magnetic agitation from impending flare precursors or active flares on this star
  let maxPrecursorBuildup = 0;
  const starPrecursors: SolarFlarePrecursor[] = [];
  if (flarePrecursors) {
    for (let p = 0; p < flarePrecursors.length; p++) {
      const prec = flarePrecursors[p];
      if (prec.starId === star.id) {
        starPrecursors.push(prec);
        if (prec.buildup > maxPrecursorBuildup) {
          maxPrecursorBuildup = prec.buildup;
        }
      }
    }
  }
  let maxActiveFlareIntensity = 0;
  if (activeFlares) {
    for (let f = 0; f < activeFlares.length; f++) {
      const fl = activeFlares[f];
      if (fl.starId === star.id && fl.intensity > maxActiveFlareIntensity) {
        maxActiveFlareIntensity = fl.intensity;
      }
    }
  }
  const flareAgitation = Math.max(
    maxPrecursorBuildup,
    maxActiveFlareIntensity * 0.72,
  );

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // ---------------------------------------------------------------------------
  // 1. ANISOTROPIC CORONA & LAYERED RADIAL STREAMERS (behind the photosphere)
  // ---------------------------------------------------------------------------
  const outerHaloR = r * profile.coronaScale * breath;
  ctx.save();
  // Slightly elliptical base corona aligned with the star's magnetic equator
  ctx.rotate(geom.magneticAxisAngle + worldTime * 0.008);
  ctx.scale(1.08, 0.94);
  const baseCorona = ctx.createRadialGradient(0, 0, r * 0.78, 0, 0, outerHaloR);
  baseCorona.addColorStop(
    0,
    rgbStr(profile.rimGlowRgb, 0.48 + profile.opticalBloomIntensity * 0.16),
  );
  baseCorona.addColorStop(
    0.26,
    rgbStr(profile.coronaRgb, 0.24 + profile.opticalBloomIntensity * 0.1),
  );
  baseCorona.addColorStop(0.62, rgbStr(profile.limbRgb, 0.075));
  baseCorona.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = baseCorona;
  ctx.beginPath();
  ctx.arc(0, 0, outerHaloR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Layered radial coronal helmet streamers & polar plumes (feathered multi-pass for soft gaseous edges)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const streamerPasses = [
    { widthMult: 1.55, lenMult: 1.04, alphaMult: 0.24 },
    { widthMult: 1.0, lenMult: 1.0, alphaMult: 0.32 },
    { widthMult: 0.48, lenMult: 0.88, alphaMult: 0.34 },
  ] as const;

  for (let s = 0; s < geom.streamers.length; s++) {
    const st = geom.streamers[s];
    const drift =
      st.layer === 0 ? worldTime * 0.011 : -worldTime * 0.007;
    const sway = Math.sin(worldTime * st.swaySpeed + st.swayPhase) * 0.045;
    const a = st.angle + drift + sway;
    const lenPulse =
      1 + Math.sin(worldTime * (0.65 + st.layer * 0.35) + st.swayPhase) * 0.08;
    const baseReach =
      r * st.lengthScale * lenPulse * (1 + flareAgitation * 0.12);
    const baseR = r * 0.92;
    const stAlpha = st.alpha * (1 + flareAgitation * 0.25);

    for (let pass = 0; pass < streamerPasses.length; pass++) {
      const sp = streamerPasses[pass];
      const reach = baseReach * sp.lenMult;
      const tipX = Math.cos(a + sway * 0.6) * reach;
      const tipY = Math.sin(a + sway * 0.6) * reach;
      const halfW = st.halfWidthRad * sp.widthMult;
      const aL = a - halfW;
      const aR = a + halfW;
      const midR = r + (reach - r) * 0.34;
      const midSpread = halfW * 0.56;
      const pAlpha = stAlpha * sp.alphaMult;

      const stGrad = ctx.createLinearGradient(
        Math.cos(a) * baseR,
        Math.sin(a) * baseR,
        tipX,
        tipY,
      );
      stGrad.addColorStop(0, rgbStr(profile.rimGlowRgb, Math.min(0.42, pAlpha * 1.15)));
      stGrad.addColorStop(0.28, rgbStr(profile.coronaRgb, pAlpha * 0.62));
      stGrad.addColorStop(0.68, rgbStr(profile.limbRgb, pAlpha * 0.18));
      stGrad.addColorStop(1, rgbStr(profile.limbRgb, 0));

      ctx.fillStyle = stGrad;
      ctx.beginPath();
      ctx.moveTo(Math.cos(aL) * baseR, Math.sin(aL) * baseR);
      ctx.quadraticCurveTo(
        Math.cos(a - midSpread) * midR,
        Math.sin(a - midSpread) * midR,
        tipX,
        tipY,
      );
      ctx.quadraticCurveTo(
        Math.cos(a + midSpread) * midR,
        Math.sin(a + midSpread) * midR,
        Math.cos(aR) * baseR,
        Math.sin(aR) * baseR,
      );
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  // ---------------------------------------------------------------------------
  // 2. CORONAL LOOPS & SOLAR PROMINENCES ALONG THE STAR'S RIM
  // ---------------------------------------------------------------------------
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const activityBoost = 1 + flareAgitation * 0.42;

  for (let p = 0; p < geom.prominences.length; p++) {
    const prom = geom.prominences[p];
    const pulse =
      0.48 + 0.52 * Math.sin(worldTime * prom.pulseSpeed + prom.pulsePhase);
    const intensity = Math.min(
      1.15,
      profile.prominenceActivity * (0.42 + pulse * 0.58) * activityBoost,
    );
    const archH =
      r * prom.heightScale * (0.68 + pulse * 0.45) * (1 + flareAgitation * 0.28);
    const centerA = prom.baseAngle + worldTime * prom.driftSpeed;
    const sway =
      Math.sin(worldTime * (1.8 + prom.pulseSpeed) + prom.pulsePhase) *
      r *
      0.045;

    drawCoronalLoopArc(
      ctx,
      r,
      centerA,
      prom.halfSpanRad,
      archH,
      prom.skew,
      sway,
      profile.prominenceRgb,
      profile.prominenceCoreRgb,
      intensity,
      invZoom,
    );
  }

  // Dedicated intensifying magnetic prominence right before an impending Solar Flare
  for (let i = 0; i < starPrecursors.length; i++) {
    const prec = starPrecursors[i];
    const b = prec.buildup;
    const crackle = 0.86 + 0.14 * Math.sin(worldTime * (16 + b * 24) + prec.angle * 5);
    const archH = r * (0.1 + b * 0.54) * crackle;
    const sway = Math.sin(worldTime * 9.5 + prec.angle * 3) * r * (0.04 + b * 0.08);
    drawCoronalLoopArc(
      ctx,
      r,
      prec.angle,
      prec.angularHalfSpan * (0.72 + b * 0.28),
      archH,
      0,
      sway,
      profile.prominenceRgb,
      profile.prominenceCoreRgb,
      (0.45 + b * 0.95) * crackle,
      invZoom,
    );
  }
  ctx.restore();

  // ---------------------------------------------------------------------------
  // 3. BOILING PHOTOSPHERE (TWO COUNTER-ROTATING fBm LAYERS) + REAL LIMB DARKENING
  // ---------------------------------------------------------------------------
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();

  // Base fallback fill
  ctx.fillStyle = star.color;
  ctx.fillRect(-r, -r, r * 2, r * 2);

  const baked = getBakedStarPhotosphereTextures(profile);
  const drawR = r * 1.035;
  if (baked) {
    // Layer 0: deep boiling convection photosphere
    ctx.save();
    ctx.rotate(geom.baseRotationOffset + worldTime * profile.rotationSpeedA);
    ctx.drawImage(baked.baseCanvas, -drawR, -drawR, drawR * 2, drawR * 2);
    ctx.restore();

    // Layer 1: slowly counter-rotating upper plasma filaments & convective eddies
    ctx.save();
    ctx.rotate(geom.upperRotationOffset + worldTime * profile.rotationSpeedB);
    ctx.globalAlpha = 0.62;
    ctx.drawImage(baked.upperCanvas, -drawR, -drawR, drawR * 2, drawR * 2);
    ctx.restore();
  }

  // White-hot incandescent center boost (Eddington center brightness)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const coreBoostR = r * (0.64 + profile.opticalBloomIntensity * 0.2);
  const coreBoost = ctx.createRadialGradient(0, 0, 0, 0, 0, coreBoostR);
  const corePeak = 0.42 + profile.opticalBloomIntensity * 0.34;
  coreBoost.addColorStop(0, rgbStr(profile.coreRgb, corePeak));
  coreBoost.addColorStop(0.48, rgbStr(profile.hotRgb, corePeak * 0.44));
  coreBoost.addColorStop(1, rgbStr(profile.hotRgb, 0));
  ctx.fillStyle = coreBoost;
  ctx.beginPath();
  ctx.arc(0, 0, coreBoostR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Physical limb darkening: white-hot center fading to deep saturated amber/crimson/blue edge
  const ld = profile.limbDarkeningStrength;
  const limbGrad = ctx.createRadialGradient(0, 0, r * 0.28, 0, 0, r * 1.01);
  limbGrad.addColorStop(0, rgbStr(profile.limbRgb, 0));
  limbGrad.addColorStop(0.52, rgbStr(profile.limbRgb, 0.14 * ld));
  limbGrad.addColorStop(0.78, rgbStr(profile.limbRgb, 0.52 * ld));
  limbGrad.addColorStop(0.92, rgbStr(profile.darkCellRgb, 0.82 * ld));
  limbGrad.addColorStop(1, rgbStr(profile.darkCellRgb, 0.95 * ld));
  ctx.fillStyle = limbGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.01, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore(); // end disk clip

  // Soft luminous chromosphere rim halo (replaces flat white stroke while preserving limb darkening)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const chromoGrad = ctx.createRadialGradient(0, 0, r * 0.93, 0, 0, r * 1.14);
  chromoGrad.addColorStop(0, rgbStr(profile.rimGlowRgb, 0));
  chromoGrad.addColorStop(
    0.36,
    rgbStr(profile.rimGlowRgb, 0.34 + flareAgitation * 0.18),
  );
  chromoGrad.addColorStop(0.68, rgbStr(profile.coronaRgb, 0.16));
  chromoGrad.addColorStop(1, rgbStr(profile.coronaRgb, 0));
  ctx.fillStyle = chromoGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.14, 0, Math.PI * 2);
  ctx.fill();

  // ---------------------------------------------------------------------------
  // 4. SPECTRAL-COLORED OPTICAL BLOOM & DIFFRACTION SPIKES / LENS RAYS
  // ---------------------------------------------------------------------------
  if (profile.opticalBloomIntensity > 0.18) {
    const bloomR = r * (1.75 + profile.opticalBloomIntensity * 1.35) * breath;
    const bloomGrad = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, bloomR);
    bloomGrad.addColorStop(
      0,
      rgbStr(profile.coreRgb, 0.22 * profile.opticalBloomIntensity),
    );
    bloomGrad.addColorStop(
      0.38,
      rgbStr(profile.spikeRgb, 0.18 * profile.opticalBloomIntensity),
    );
    bloomGrad.addColorStop(1, rgbStr(profile.spikeRgb, 0));
    ctx.fillStyle = bloomGrad;
    ctx.beginPath();
    ctx.arc(0, 0, bloomR, 0, Math.PI * 2);
    ctx.fill();
  }

  if (profile.spikeIntensity > 0.08) {
    const spikePulse = 1 + Math.sin(worldTime * 2.1 + geom.seedPhase) * 0.04;
    const primaryLen = r * profile.spikeLengthScale * spikePulse;
    const primaryW = Math.max(r * 0.075, 4.5 * invZoom);
    const primaryAlpha = profile.spikeIntensity * 0.72;

    // Horizontal & vertical primary astronomical diffraction cross
    drawDiffractionSpikePair(
      ctx,
      0,
      primaryLen * 1.12,
      primaryW * 1.08,
      profile.spikeRgb,
      profile.coreRgb,
      primaryAlpha,
    );
    drawDiffractionSpikePair(
      ctx,
      Math.PI * 0.5,
      primaryLen * 0.92,
      primaryW * 0.92,
      profile.spikeRgb,
      profile.coreRgb,
      primaryAlpha * 0.88,
    );

    // Secondary diagonal lens rays on hotter stars (O, B, A, F)
    if (profile.spikeIntensity >= 0.42) {
      const diagLen = primaryLen * 0.58;
      const diagW = primaryW * 0.62;
      const diagAlpha = primaryAlpha * 0.52;
      drawDiffractionSpikePair(
        ctx,
        Math.PI * 0.25,
        diagLen,
        diagW,
        profile.coronaRgb,
        profile.coreRgb,
        diagAlpha,
      );
      drawDiffractionSpikePair(
        ctx,
        -Math.PI * 0.25,
        diagLen,
        diagW,
        profile.coronaRgb,
        profile.coreRgb,
        diagAlpha,
      );
    }

    // Subtle blinding chromatic lens halo ring on O/B supergiants
    if (profile.spikeIntensity >= 0.8) {
      const ringR = r * (1.85 + (profile.spikeIntensity - 0.8) * 1.1) * breath;
      ctx.strokeStyle = rgbStr(
        profile.spikeRgb,
        0.16 * profile.opticalBloomIntensity,
      );
      ctx.lineWidth = Math.max(r * 0.035, 2.2 * invZoom);
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.restore();
  ctx.restore();
}

export function drawStars(
  ctx: CanvasRenderingContext2D,
  stars: StarData[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  topEdgeSafeY: number,
  showEdgeAvoidance: boolean,
  activeFlares?: readonly SolarFlareEvent[],
  flarePrecursors?: readonly SolarFlarePrecursor[],
): void {
  const cullHalfW = cssWidth / (2 * Math.max(0.05, zoom));
  const cullHalfH = cssHeight / (2 * Math.max(0.05, zoom));

  for (let i = 0; i < stars.length; i++) {
    const star = stars[i];
    const pos = getStarPosition(star, worldTime);
    const cullPad =
      star.objectKind === 'NEUTRON_STAR' ? 3600 : star.radius * 6.5;

    if (
      Math.abs(pos.x - camX) <= cullHalfW + cullPad &&
      Math.abs(pos.y - camY) <= cullHalfH + cullPad
    ) {
      if (star.objectKind === 'BLACK_HOLE') {
        drawBlackHole(ctx, star, pos, worldTime, zoom);
      } else if (star.objectKind === 'NEUTRON_STAR') {
        drawNeutronStar(ctx, star, pos, worldTime, zoom);
      } else if (star.objectKind === 'WHITE_DWARF') {
        drawWhiteDwarf(ctx, star, pos, worldTime, zoom);
      } else {
        drawMainSequenceStar(
          ctx,
          star,
          pos,
          worldTime,
          zoom,
          activeFlares,
          flarePrecursors,
        );
      }
    }

    // Project label screen coordinates to avoid colliding with top North edge indicator
    if (!showEdgeAvoidance) {
      continue;
    }

    const labelOffset =
      star.objectKind === 'BLACK_HOLE' ? star.radius * 1.45 : star.radius;
    const labelWorldY = pos.y + labelOffset + 18 / zoom;
    const labelScreenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
    const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
    const starCenterScreenY = cssHeight * 0.5 + (pos.y - camY) * zoom;

    const inTopCenterBand =
      labelScreenY < topEdgeSafeY &&
      Math.abs(labelScreenX - cssWidth * 0.5) < 165;
    const starAboveScreen = starCenterScreenY < topEdgeSafeY * 0.45;
    if (inTopCenterBand || starAboveScreen) {
      continue;
    }
    if (
      labelScreenY > cssHeight - 76 &&
      Math.abs(labelScreenX - cssWidth * 0.5) < 150
    ) {
      continue;
    }

    ctx.fillStyle = 'rgba(226, 232, 240, 0.74)';
    ctx.font = `500 ${11 / zoom}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(
      `${star.name} · ${formatStarClassification(star)}`,
      pos.x,
      labelWorldY,
    );
  }
}

function drawPlanetRingArcs(
  ctx: CanvasRenderingContext2D,
  pos: Vec2,
  planet: PlanetData,
  angleToStar: number,
  startAngle: number,
  endAngle: number,
  castPlanetUmbra: boolean,
): void {
  if (!planet.hasRings || planet.ringBands.length === 0) return;
  const ringlets = getPlanetRingletSystem(planet);
  if (ringlets.length === 0) return;

  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(planet.ringTilt);

  let minInnerScale = Infinity;
  let maxOuterScale = 1.6;
  for (let i = 0; i < ringlets.length; i++) {
    const rl = ringlets[i];
    if (rl.scale < minInnerScale) minInnerScale = rl.scale;
    if (rl.scale > maxOuterScale) maxOuterScale = rl.scale;
    const rx = planet.radius * rl.scale;
    const ry = rx * 0.32;
    ctx.globalAlpha = rl.alpha;
    ctx.strokeStyle = rl.color;
    ctx.lineWidth = Math.max(0.85, rl.widthScale * planet.radius);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, startAngle, endAngle);
    ctx.stroke();
  }

  // Subtle radial icy specular glint along the star-facing ring ansa
  const starLocal = angleToStar - planet.ringTilt;
  const midRingScale = (Math.min(minInnerScale, maxOuterScale) + maxOuterScale) * 0.5;
  const glintX = Math.cos(starLocal) * planet.radius * midRingScale;
  const glintY = Math.sin(starLocal) * planet.radius * midRingScale * 0.32;
  const glintR = planet.radius * (maxOuterScale - minInnerScale + 0.35) * 0.72;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glintGrad = ctx.createRadialGradient(glintX, glintY, 0, glintX, glintY, glintR);
  glintGrad.addColorStop(0, 'rgba(248, 250, 252, 0.24)');
  glintGrad.addColorStop(0.45, 'rgba(224, 242, 254, 0.10)');
  glintGrad.addColorStop(1, 'rgba(224, 242, 254, 0)');
  ctx.strokeStyle = glintGrad;
  for (let i = 0; i < ringlets.length; i += 2) {
    const rl = ringlets[i];
    const rx = planet.radius * rl.scale;
    ctx.globalAlpha = rl.alpha * rl.glintWeight * 0.72;
    ctx.lineWidth = Math.max(0.7, rl.widthScale * planet.radius * 0.85);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, rx * 0.32, 0, startAngle, endAngle);
    ctx.stroke();
  }
  ctx.restore();

  // Subtle planet shadow cast across the back ring arc away from the star
  if (castPlanetUmbra) {
    const antiStarLocal = angleToStar + Math.PI - planet.ringTilt;
    const shadowX = Math.cos(antiStarLocal) * planet.radius * 1.4;
    const shadowY = Math.sin(antiStarLocal) * planet.radius * 0.48;
    const umbra = ctx.createRadialGradient(
      shadowX,
      shadowY,
      planet.radius * 0.15,
      shadowX,
      shadowY,
      planet.radius * maxOuterScale * 0.62,
    );
    umbra.addColorStop(0, 'rgba(2, 5, 14, 0.82)');
    umbra.addColorStop(0.65, 'rgba(2, 5, 14, 0.42)');
    umbra.addColorStop(1, 'rgba(2, 5, 14, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = umbra;
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      planet.radius * (maxOuterScale + 0.08),
      planet.radius * (maxOuterScale + 0.08) * 0.34,
      0,
      startAngle,
      endAngle,
    );
    ctx.fill();
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawPlanetPolarAuroras(
  ctx: CanvasRenderingContext2D,
  r: number,
  axisTilt: number,
  angleToStar: number,
  worldTime: number,
  seed: number,
  primaryRgb: readonly [number, number, number],
  secondaryRgb: readonly [number, number, number],
  intensity: number,
): void {
  if (intensity <= 0.01) return;
  const sunLocalAngle = angleToStar - axisTilt;
  const sunDirX = Math.cos(sunLocalAngle);
  const sunDirY = Math.sin(sunLocalAngle);

  ctx.save();
  ctx.rotate(axisTilt);
  ctx.globalCompositeOperation = 'lighter';

  for (const poleSign of [-1, 1] as const) {
    const poleY = poleSign * r * 0.82;
    const poleDotSun = poleSign * sunDirY;
    // Auroras shimmer more vividly when the polar cap leans toward twilight/night
    const nightWeight = 0.55 + Math.max(0, -poleDotSun) * 0.55;
    const shimmer =
      0.72 + 0.28 * Math.sin(worldTime * 1.45 + seed * 0.13 + poleSign * 2.1);
    const alpha = intensity * nightWeight * shimmer;

    const ovalRx = r * 0.38;
    const ovalRy = r * 0.095;
    const waveShift = Math.sin(worldTime * 0.9 + seed + poleSign) * r * 0.03;

    // Soft diffuse auroral curtain glow
    const aurGrad = ctx.createRadialGradient(
      -sunDirX * r * 0.08 + waveShift,
      poleY,
      r * 0.04,
      0,
      poleY,
      ovalRx * 1.25,
    );
    aurGrad.addColorStop(0, `rgba(${primaryRgb[0]}, ${primaryRgb[1]}, ${primaryRgb[2]}, ${(alpha * 0.65).toFixed(3)})`);
    aurGrad.addColorStop(0.55, `rgba(${secondaryRgb[0]}, ${secondaryRgb[1]}, ${secondaryRgb[2]}, ${(alpha * 0.32).toFixed(3)})`);
    aurGrad.addColorStop(1, `rgba(${secondaryRgb[0]}, ${secondaryRgb[1]}, ${secondaryRgb[2]}, 0)`);
    ctx.fillStyle = aurGrad;
    ctx.beginPath();
    ctx.ellipse(waveShift, poleY, ovalRx * 1.15, ovalRy * 1.85, 0, 0, Math.PI * 2);
    ctx.fill();

    // Delicate shimmering auroral ribbon arc
    ctx.strokeStyle = `rgba(${primaryRgb[0]}, ${primaryRgb[1]}, ${primaryRgb[2]}, ${(alpha * 0.72).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.2, r * 0.024);
    ctx.beginPath();
    ctx.ellipse(
      waveShift,
      poleY,
      ovalRx * 0.88,
      ovalRy,
      0,
      poleSign < 0 ? 0.15 : Math.PI + 0.15,
      poleSign < 0 ? Math.PI - 0.15 : Math.PI * 2 - 0.15,
    );
    ctx.stroke();
  }

  ctx.restore();
}

function drawHomeBaseCityLights(
  ctx: CanvasRenderingContext2D,
  planet: PlanetData,
  r: number,
  axisTilt: number,
  angleToStar: number,
  worldTime: number,
): void {
  const dots = getPlanetCityLightClusters(planet);
  if (dots.length === 0) return;

  const sunLocal = angleToStar - axisTilt;
  const sunX = Math.cos(sunLocal);
  const sunY = Math.sin(sunLocal);

  ctx.save();
  ctx.rotate(axisTilt);
  ctx.globalCompositeOperation = 'lighter';

  for (let i = 0; i < dots.length; i++) {
    const dot = dots[i];
    // Project point onto star direction; only illuminate settlements on the night side / dusk
    const dotSun = dot.xNorm * sunX + dot.yNorm * sunY;
    const rawNight = Math.max(0, Math.min(1, (-dotSun + 0.08) / 0.42));
    if (rawNight <= 0.02) continue;
    const nightVis = rawNight * rawNight * (3 - 2 * rawNight);
    const twinkle =
      0.8 + 0.2 * Math.sin(worldTime * dot.twinkleSpeed + dot.twinklePhase);
    const alpha = nightVis * twinkle * (dot.isHub ? 0.92 : 0.72);

    const cx = dot.xNorm * r;
    const cy = dot.yNorm * r;
    const dotR = Math.max(0.85, dot.radiusNorm * r);

    // Warm urban glow halo
    const haloR = dotR * (dot.isHub ? 3.2 : 2.2);
    const g = Math.round(218 - dot.warmth * 60);
    const b = Math.round(138 - dot.warmth * 88);
    const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, haloR);
    halo.addColorStop(0, `rgba(255, ${g}, ${b}, ${(alpha * 0.85).toFixed(3)})`);
    halo.addColorStop(0.45, `rgba(251, 146, 60, ${(alpha * 0.34).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Crisp warm pinpoint core
    ctx.fillStyle = `rgba(255, 247, 224, ${(alpha * 0.95).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(cx, cy, dotR * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawPlanetsAndMoons(
  ctx: CanvasRenderingContext2D,
  planets: PlanetData[],
  primaryStarPos: Vec2,
  worldTime: number,
  zoom: number,
  shipX: number,
  shipY: number,
  orbitSyncPlanetId: string | null,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  topEdgeSafeY: number,
  showEdgeAvoidance: boolean,
  showOrbitalPaths: boolean,
  homeBasePlanetId?: string | null,
): void {
  const cullHalfW = cssWidth / (2 * Math.max(0.05, zoom));
  const cullHalfH = cssHeight / (2 * Math.max(0.05, zoom));

  for (const planet of planets) {
    const pos = getPlanetPosition(planet, worldTime);
    const r = planet.radius;

    // Subtle co-moving gravity sphere indicator when the ship is actively orbit-synced
    if (orbitSyncPlanetId === planet.id) {
      ctx.save();
      ctx.setLineDash([10 / zoom, 14 / zoom]);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.22)';
      ctx.lineWidth = 1.35 / zoom;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, planet.gravitySphereRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Moon orbit paths
    if (showOrbitalPaths && planet.moons.length > 0) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1 / zoom;
      for (const moon of planet.moons) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, moon.orbitRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    const maxExtent = Math.max(
      r * 3.2,
      planet.moons.reduce((m, moon) => Math.max(m, moon.orbitRadius + moon.radius * 2), 0),
    );
    if (
      Math.abs(pos.x - camX) > cullHalfW + maxExtent ||
      Math.abs(pos.y - camY) > cullHalfH + maxExtent
    ) {
      continue;
    }

    const angleToStar = Math.atan2(
      primaryStarPos.y - pos.y,
      primaryStarPos.x - pos.x,
    );
    const features = getPlanetSurfaceFeatures(planet);
    const atmo = getPlanetAtmosphereProfile(planet.category);
    const baked = getBakedPlanetTextures(planet);

    // Back half of fine multi-ringlet systems (with subtle planetary umbra)
    drawPlanetRingArcs(ctx, pos, planet, angleToStar, Math.PI, Math.PI * 2, true);

    // Atmospheric outer scattering halo (star-facing biased)
    if (planet.atmosphereColor || atmo.hasAtmosphere) {
      const haloScale =
        planet.category === 'TERRAN' ||
        planet.category === 'ARCHIPELAGO' ||
        planet.category === 'VERDANT' ||
        planet.category === 'BIOLUMINESCENT' ||
        planet.category === 'OCEANIC' ||
        planet.category === 'GLACIAL' ||
        planet.category === 'EYEBALL' ||
        planet.category === 'HYDROCARBON' ||
        planet.category === 'TOXIC' ||
        planet.category === 'HOT_JUPITER' ||
        planet.category === 'MAGMA_OCEAN' ||
        planet.category === 'GAS_GIANT' ||
        planet.category === 'STORM_GIANT' ||
        planet.category === 'HAZE_GIANT' ||
        planet.category === 'PALE_GIANT' ||
        planet.category === 'ICE_GIANT' ||
        planet.category === 'CRYSTALLINE'
          ? 1.36
          : 1.22;
      const haloGrad = ctx.createRadialGradient(
        pos.x + Math.cos(angleToStar) * r * 0.18,
        pos.y + Math.sin(angleToStar) * r * 0.18,
        r * 0.86,
        pos.x,
        pos.y,
        r * haloScale,
      );
      haloGrad.addColorStop(
        0,
        planet.atmosphereColor ??
          `rgba(${atmo.fresnelRgb[0]}, ${atmo.fresnelRgb[1]}, ${atmo.fresnelRgb[2]}, 0.34)`,
      );
      haloGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r * haloScale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Planet sphere clipped interior
    ctx.save();
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.clip();

    // Base surface fill (instant fallback if offscreen baking unavailable)
    ctx.fillStyle = planet.color;
    ctx.fillRect(pos.x - r, pos.y - r, r * 2, r * 2);

    // Pre-baked 256x256 procedural fBm planet surface oriented by axisTilt
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(features.axisTilt);

    if (baked) {
      const drawR = r * 1.015;
      ctx.drawImage(baked.surfaceCanvas, -drawR, -drawR, drawR * 2, drawR * 2);
    }

    if (
      planet.category === 'GAS_GIANT' ||
      planet.category === 'STORM_GIANT' ||
      planet.category === 'ICE_GIANT' ||
      planet.category === 'HAZE_GIANT' ||
      planet.category === 'PALE_GIANT' ||
      planet.category === 'HOT_JUPITER'
    ) {
      // Subtle live drifting secondary shear eddies on top of baked turbulent bands
      for (const storm of features.storms) {
        const rawX = storm.xNorm + ((worldTime * storm.driftSpeed) % 2.4);
        const wrappedX = ((((rawX + 1.2) % 2.4) + 2.4) % 2.4) - 1.2;
        const sx = wrappedX * r;
        const sy = storm.yNorm * r;
        const srx = storm.rx * r * 0.82;
        const sry = storm.ry * r * 0.78;

        const stormGrad = ctx.createRadialGradient(sx, sy, srx * 0.1, sx, sy, srx);
        stormGrad.addColorStop(0, storm.innerColor);
        stormGrad.addColorStop(0.55, storm.color);
        stormGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.globalAlpha = 0.36;
        ctx.fillStyle = stormGrad;
        ctx.beginPath();
        ctx.ellipse(sx, sy, srx, sry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (
      planet.category === 'TERRAN' ||
      planet.category === 'OCEANIC' ||
      planet.category === 'ARCHIPELAGO'
    ) {
      // Specular sun-glint on ocean basins facing the primary star
      const localLight = angleToStar - features.axisTilt;
      const specX = Math.cos(localLight) * r * 0.4;
      const specY = Math.sin(localLight) * r * 0.4;
      const specGrad = ctx.createRadialGradient(
        specX,
        specY,
        r * 0.015,
        specX,
        specY,
        r * 0.46,
      );
      specGrad.addColorStop(
        0,
        planet.category === 'OCEANIC'
          ? 'rgba(224, 242, 254, 0.56)'
          : 'rgba(224, 242, 254, 0.36)',
      );
      specGrad.addColorStop(0.38, 'rgba(186, 230, 253, 0.14)');
      specGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = specGrad;
      ctx.beginPath();
      ctx.arc(specX, specY, r * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Ring shadow cast across any ringed planet's surface away from the primary star
    if (planet.hasRings && planet.ringBands.length > 0) {
      const starRelAngle = angleToStar - features.axisTilt;
      const shadowShiftY = -Math.sin(starRelAngle) * r * 0.28;
      const shadowBandY = shadowShiftY + (shadowShiftY >= 0 ? r * 0.08 : -r * 0.08);
      ctx.globalAlpha = 0.44;
      ctx.strokeStyle = '#020612';
      ctx.lineWidth = r * 0.14;
      ctx.beginPath();
      ctx.ellipse(0, shadowBandY, r * 1.25, r * 0.24, 0, 0, Math.PI);
      ctx.stroke();

      ctx.globalAlpha = 0.22;
      ctx.lineWidth = r * 0.05;
      ctx.beginPath();
      ctx.ellipse(0, shadowBandY + r * 0.13, r * 1.22, r * 0.22, 0, 0, Math.PI);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Separate slowly drifting fractal cloud layer on top (TERRAN, OCEANIC, FROZEN, TOXIC, ASH)
    if (baked?.cloudCanvas) {
      const drawR = r * 1.02;
      ctx.save();
      const cloudSpeed =
        planet.category === 'TOXIC'
          ? 0.017
          : planet.category === 'ASH'
            ? 0.008
            : 0.011;
      ctx.rotate(worldTime * cloudSpeed + (planet.seed % 100) * 0.02);
      ctx.globalAlpha =
        planet.category === 'FROZEN'
          ? 0.55
          : planet.category === 'TOXIC'
            ? 0.9
            : planet.category === 'ASH'
              ? 0.82
              : 0.86;
      ctx.drawImage(baked.cloudCanvas, -drawR, -drawR, drawR * 2, drawR * 2);
      ctx.restore();
    }

    ctx.restore();
    ctx.globalAlpha = 1;

    // Directional starlight shading (day/night terminator shadow relative to primary star)
    const lightX = pos.x + Math.cos(angleToStar) * r * 0.56;
    const lightY = pos.y + Math.sin(angleToStar) * r * 0.56;
    const shadeGrad = ctx.createRadialGradient(
      lightX,
      lightY,
      r * 0.16,
      pos.x,
      pos.y,
      r * 1.24,
    );
    shadeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    shadeGrad.addColorStop(0.5, 'rgba(5, 8, 17, 0.08)');
    shadeGrad.addColorStop(0.82, 'rgba(2, 6, 18, 0.76)');
    shadeGrad.addColorStop(1, 'rgba(2, 5, 14, 0.95)');
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(pos.x - r, pos.y - r, r * 2, r * 2);

    // Atmospheric twilight Rayleigh scattering band right along the day/night terminator
    if (atmo.hasAtmosphere && atmo.twilightOpacity > 0.02) {
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(angleToStar);
      ctx.globalCompositeOperation = 'lighter';
      const [tr, tg, tb] = atmo.twilightRgb;
      const twGrad = ctx.createLinearGradient(-r * 0.34, 0, r * 0.28, 0);
      twGrad.addColorStop(0, `rgba(${tr}, ${tg}, ${tb}, 0)`);
      twGrad.addColorStop(0.46, `rgba(${tr}, ${tg}, ${tb}, ${(atmo.twilightOpacity * 0.85).toFixed(3)})`);
      twGrad.addColorStop(0.62, `rgba(${tr}, ${tg}, ${tb}, ${(atmo.twilightOpacity * 0.35).toFixed(3)})`);
      twGrad.addColorStop(1, `rgba(${tr}, ${tg}, ${tb}, 0)`);
      ctx.strokeStyle = twGrad;
      ctx.lineWidth = r * 0.24;
      ctx.beginPath();
      ctx.ellipse(-r * 0.06, 0, r * 0.24, r * 1.05, 0, -Math.PI * 0.52, Math.PI * 0.52);
      ctx.stroke();
      ctx.restore();
    }

    // Emissive lava fissures on VOLCANIC & SCORCHED worlds — drawn AFTER terminator shadow
    // so glowing tectonic cracks shine vividly across the shaded night hemisphere!
    if (baked?.emissiveCanvas) {
      const magmaPulse = 0.84 + Math.sin(worldTime * 2.2 + planet.seed) * 0.16;
      const drawR = r * 1.015;
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(features.axisTilt);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha =
        (planet.category === 'VOLCANIC' ? 0.94 : 0.72) * magmaPulse;
      ctx.drawImage(baked.emissiveCanvas, -drawR, -drawR, drawR * 2, drawR * 2);
      ctx.restore();
    }

    // Subtle "Living World" details:
    // 1. Faint polar aurora shimmer on TERRAN, OCEANIC, GAS_GIANT, ICE_GIANT
    if (atmo.hasAurora) {
      ctx.save();
      ctx.translate(pos.x, pos.y);
      drawPlanetPolarAuroras(
        ctx,
        r,
        features.axisTilt,
        angleToStar,
        worldTime,
        planet.seed,
        atmo.auroraPrimaryRgb,
        atmo.auroraSecondaryRgb,
        atmo.auroraIntensity,
      );
      ctx.restore();
    }

    // 2. Warm twinkling city / colony light clusters on the night side of the Home Base planet
    if (homeBasePlanetId && planet.id === homeBasePlanetId) {
      ctx.save();
      ctx.translate(pos.x, pos.y);
      drawHomeBaseCityLights(
        ctx,
        planet,
        r,
        features.axisTilt,
        angleToStar,
        worldTime,
      );
      ctx.restore();
    }

    // Crisp star-facing atmospheric Fresnel inner rim glow
    if (atmo.hasAtmosphere && atmo.fresnelOpacity > 0.05) {
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(angleToStar);
      ctx.globalCompositeOperation = 'lighter';
      const [fr, fg, fb] = atmo.fresnelRgb;
      const fresnelGrad = ctx.createRadialGradient(
        -r * 0.18,
        0,
        r * 0.74,
        0,
        0,
        r * 1.02,
      );
      fresnelGrad.addColorStop(0, `rgba(${fr}, ${fg}, ${fb}, 0)`);
      fresnelGrad.addColorStop(0.68, `rgba(${fr}, ${fg}, ${fb}, ${(atmo.fresnelOpacity * 0.22).toFixed(3)})`);
      fresnelGrad.addColorStop(0.92, `rgba(${fr}, ${fg}, ${fb}, ${(atmo.fresnelOpacity * 0.62).toFixed(3)})`);
      fresnelGrad.addColorStop(1, `rgba(255, 255, 255, ${(atmo.fresnelOpacity * 0.78).toFixed(3)})`);
      ctx.fillStyle = fresnelGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, -Math.PI * 0.56, Math.PI * 0.56);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.restore(); // end planet disk clip

    // Crisp star-facing outer Fresnel atmospheric limb arc
    if (atmo.hasAtmosphere && atmo.fresnelOpacity > 0.15) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const [fr, fg, fb] = atmo.fresnelRgb;
      ctx.strokeStyle = `rgba(${fr}, ${fg}, ${fb}, ${(atmo.fresnelOpacity * 0.68).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.6, r * 0.032);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r - 0.4, angleToStar - 1.18, angleToStar + 1.18);
      ctx.stroke();
      ctx.restore();
    }

    // Front half of fine multi-ringlet systems
    drawPlanetRingArcs(ctx, pos, planet, angleToStar, 0, Math.PI, false);

    // Draw orbiting moons with category-specific silhouettes, surface details & atmospheres
    for (const moon of planet.moons) {
      const mPos = getMoonPosition(moon, pos, worldTime);
      const mr = moon.radius;
      const mSeed = (moon.seed ?? 1337) >>> 0;
      const mCat = moon.category ?? 'REGOLITH';

      // Hazy (Titan-style) outer atmospheric scattering halo
      if (mCat === 'HAZY') {
        const haloR = mr * 1.36;
        const mHalo = ctx.createRadialGradient(
          mPos.x + Math.cos(angleToStar) * mr * 0.16,
          mPos.y + Math.sin(angleToStar) * mr * 0.16,
          mr * 0.84,
          mPos.x,
          mPos.y,
          haloR,
        );
        mHalo.addColorStop(0, moon.atmosphereColor ?? 'rgba(251, 191, 36, 0.48)');
        mHalo.addColorStop(1, 'rgba(5, 8, 17, 0)');
        ctx.fillStyle = mHalo;
        ctx.beginPath();
        ctx.arc(mPos.x, mPos.y, haloR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.beginPath();
      if (mCat === 'CAPTURED_ASTEROID') {
        // Irregular lumpy 10-vertex silhouette slowly tumbling in orbit
        const rot = worldTime * 0.08 * (mSeed % 2 === 0 ? 1 : -1) + (mSeed % 628) * 0.01;
        const verts = 10;
        for (let v = 0; v < verts; v++) {
          const a = rot + (v / verts) * Math.PI * 2;
          const h = Math.sin(mSeed * 0.013 + v * 2.17) * 0.5 + 0.5;
          const h2 = Math.cos(mSeed * 0.007 + v * 3.91) * 0.5 + 0.5;
          const rad = mr * (0.76 + (h * 0.6 + h2 * 0.4) * 0.3);
          const vx = mPos.x + Math.cos(a) * rad;
          const vy = mPos.y + Math.sin(a) * rad;
          if (v === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
      } else {
        ctx.arc(mPos.x, mPos.y, mr, 0, Math.PI * 2);
      }
      ctx.clip();

      // Sunlit moon directional gradient
      const mLightX = mPos.x + Math.cos(angleToStar) * mr * 0.45;
      const mLightY = mPos.y + Math.sin(angleToStar) * mr * 0.45;
      const mGrad = ctx.createRadialGradient(
        mLightX,
        mLightY,
        mr * 0.1,
        mPos.x,
        mPos.y,
        mr * 1.18,
      );
      if (mCat === 'HAZY') {
        mGrad.addColorStop(0, '#FEF3C7');
        mGrad.addColorStop(0.32, moon.color);
        mGrad.addColorStop(0.76, '#451A03');
        mGrad.addColorStop(1, '#0C0A09');
      } else if (mCat === 'SULFUR') {
        mGrad.addColorStop(0, '#FEF08A');
        mGrad.addColorStop(0.3, moon.color);
        mGrad.addColorStop(0.74, '#3F2E1A');
        mGrad.addColorStop(1, '#09090B');
      } else if (mCat === 'ICY') {
        mGrad.addColorStop(0, '#FFFFFF');
        mGrad.addColorStop(0.32, moon.color);
        mGrad.addColorStop(0.76, '#1E3A5F');
        mGrad.addColorStop(1, '#020617');
      } else if (mCat === 'CAPTURED_ASTEROID') {
        mGrad.addColorStop(0, '#D6D3D1');
        mGrad.addColorStop(0.26, moon.color);
        mGrad.addColorStop(0.72, '#1C1917');
        mGrad.addColorStop(1, '#020617');
      } else {
        mGrad.addColorStop(0, '#F8FAFC');
        mGrad.addColorStop(0.28, moon.color);
        mGrad.addColorStop(0.74, '#1E293B');
        mGrad.addColorStop(1, '#020617');
      }
      ctx.fillStyle = mGrad;
      ctx.fillRect(mPos.x - mr * 1.15, mPos.y - mr * 1.15, mr * 2.3, mr * 2.3);

      // Category-specific surface details
      if (mCat === 'ICY') {
        // Subtle Europa-style intersecting ice fractures
        ctx.strokeStyle = 'rgba(56, 114, 152, 0.42)';
        ctx.lineWidth = Math.max(0.7, mr * 0.04);
        for (let k = 0; k < 3; k++) {
          const a = ((mSeed % 314) * 0.01) + k * 1.08;
          const off = (Math.sin(mSeed + k * 4.3) * 0.32) * mr;
          const cx = mPos.x + Math.cos(a + Math.PI * 0.5) * off;
          const cy = mPos.y + Math.sin(a + Math.PI * 0.5) * off;
          ctx.beginPath();
          ctx.moveTo(cx - Math.cos(a) * mr * 1.1, cy - Math.sin(a) * mr * 1.1);
          ctx.quadraticCurveTo(
            cx + Math.cos(a + 1.2) * mr * 0.22,
            cy + Math.sin(a + 1.2) * mr * 0.22,
            cx + Math.cos(a) * mr * 1.1,
            cy + Math.sin(a) * mr * 1.1,
          );
          ctx.stroke();
        }
      } else if (mCat === 'SULFUR') {
        // Dark volcanic calderas + tiny glowing Io-style magma specks
        for (let k = 0; k < 3; k++) {
          const a = ((mSeed % 628) * 0.01) + k * 2.15;
          const d = (0.22 + ((mSeed >> (k * 3)) & 7) * 0.06) * mr;
          const vx = mPos.x + Math.cos(a) * d;
          const vy = mPos.y + Math.sin(a) * d;
          ctx.fillStyle = 'rgba(28, 25, 23, 0.48)';
          ctx.beginPath();
          ctx.arc(vx, vy, mr * 0.14, 0, Math.PI * 2);
          ctx.fill();

          const pulse = 0.72 + Math.sin(worldTime * 2.6 + mSeed + k * 1.7) * 0.28;
          ctx.fillStyle = `rgba(251, 146, 60, ${(0.88 * pulse).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(vx, vy, Math.max(1.2, mr * 0.055), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (mCat === 'HAZY') {
        // Soft atmospheric methane haze bands across Titan-like globe
        ctx.fillStyle = 'rgba(253, 224, 155, 0.16)';
        ctx.beginPath();
        ctx.ellipse(mPos.x, mPos.y - mr * 0.18, mr * 1.05, mr * 0.22, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(180, 83, 9, 0.2)';
        ctx.beginPath();
        ctx.ellipse(mPos.x, mPos.y + mr * 0.24, mr * 1.05, mr * 0.2, 0.15, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // REGOLITH & CAPTURED_ASTEROID: deterministic crater dimples
        const craterCount = mCat === 'CAPTURED_ASTEROID' ? 2 : 3;
        for (let k = 0; k < craterCount; k++) {
          const a = ((mSeed % 628) * 0.01) + k * 2.1;
          const d = (0.18 + ((mSeed >> (k * 4)) & 7) * 0.065) * mr;
          const crR = mr * (0.14 + (k === 0 ? 0.1 : 0.04));
          ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
          ctx.beginPath();
          ctx.arc(
            mPos.x + Math.cos(a) * d,
            mPos.y + Math.sin(a) * d,
            crR,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
      ctx.restore();

      // Star-facing rim highlight (skip circular rim on irregular captured asteroids)
      if (mCat !== 'CAPTURED_ASTEROID') {
        ctx.strokeStyle =
          mCat === 'HAZY'
            ? 'rgba(253, 224, 155, 0.62)'
            : mCat === 'ICY'
              ? 'rgba(224, 242, 254, 0.52)'
              : mCat === 'SULFUR'
                ? 'rgba(254, 240, 138, 0.42)'
                : 'rgba(226, 232, 240, 0.32)';
        ctx.lineWidth =
          mCat === 'HAZY'
            ? Math.max(1.3, 1.8 / zoom)
            : Math.max(0.8, 1.0 / zoom);
        ctx.beginPath();
        ctx.arc(mPos.x, mPos.y, mr - 0.3, angleToStar - 1.1, angleToStar + 1.1);
        ctx.stroke();
      }
    }

    // Quiet planet label when within sensor view distance and clear of top edge indicator
    const distToShip = Math.hypot(pos.x - shipX, pos.y - shipY);
    if (showEdgeAvoidance && distToShip < 2800) {
      const labelWorldY = pos.y + r + 14 / zoom;
      const labelScreenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
      const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
      const blockedByTopEdge =
        labelScreenY < topEdgeSafeY &&
        Math.abs(labelScreenX - cssWidth * 0.5) < 150;
      if (!blockedByTopEdge) {
        ctx.fillStyle = 'rgba(203, 213, 225, 0.68)';
        ctx.font = `500 ${10.5 / zoom}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(planet.name, pos.x, labelWorldY);
      }
    }
  }
}

export function drawDeepSpacePois(
  ctx: CanvasRenderingContext2D,
  pois: DeepSpacePoiData[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  topEdgeSafeY: number,
  showEdgeAvoidance: boolean,
  sectorSalvageStates?: Record<string, SalvagePoiResolution>,
  scannedBodyIds?: readonly string[],
  activeSalvageFuses?: readonly ActiveSalvageFuse[],
  salvageBlastEffects?: readonly SalvageBlastEffect[],
): void {
  const scannedSet =
    scannedBodyIds && scannedBodyIds.length > 0
      ? new Set(scannedBodyIds)
      : null;
  const invZoom = 1 / Math.max(zoom, 0.25);

  for (const poi of pois) {
    const poiPos = getPoiPosition(poi, worldTime);
    const salvagePoi = isSalvagePoiKind(poi.kind);
    const salvageStatus = salvagePoi ? (sectorSalvageStates?.[poi.id] ?? null) : null;
    const activeFuse = activeSalvageFuses?.find((f) => f.poiId === poi.id) ?? null;

    if (poi.kind === 'ROGUE_PLANET') {
      const r = poi.radius;
      const category = poi.rogueCategory ?? 'FROZEN_ORPHAN';
      const axisTilt = poi.axisTilt ?? 0;
      const hasRings = Boolean(poi.hasRings && poi.ringBands && poi.ringBands.length > 0);
      const ringTilt = poi.ringTilt ?? axisTilt;
      const ringBands = poi.ringBands ?? [];

      const drawRogueRingHalf = (frontHalf: boolean) => {
        if (!hasRings) return;
        ctx.save();
        ctx.translate(poi.x, poi.y);
        ctx.rotate(ringTilt);
        const startA = frontHalf ? 0 : Math.PI;
        const endA = frontHalf ? Math.PI : Math.PI * 2;
        for (const band of ringBands) {
          const midR = r * (band.innerScale + band.outerScale) * 0.5;
          const width = Math.max(1.5, r * (band.outerScale - band.innerScale));
          ctx.strokeStyle = band.color;
          ctx.globalAlpha = band.opacity * (frontHalf ? 0.92 : 0.52);
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.ellipse(0, 0, midR, midR * 0.34, 0, startA, endA);
          ctx.stroke();

          // Subtle frosty inner specular filament
          ctx.strokeStyle = '#E0F2FE';
          ctx.globalAlpha = band.opacity * (frontHalf ? 0.32 : 0.14);
          ctx.lineWidth = Math.max(0.8, width * 0.16);
          ctx.beginPath();
          ctx.ellipse(0, 0, midR, midR * 0.34, 0, startA, endA);
          ctx.stroke();
        }
        ctx.restore();
      };

      // 1. Back half of debris/ice rings
      drawRogueRingHalf(false);

      // 2. Category-tailored deep-space twilight rim halo
      const haloColor =
        category === 'GEOTHERMAL_ROGUE'
          ? 'rgba(249, 115, 22, 0.24)'
          : category === 'ROGUE_GIANT'
            ? 'rgba(168, 85, 247, 0.26)'
            : category === 'ABYSSAL_ROGUE'
              ? 'rgba(45, 212, 191, 0.24)'
              : category === 'CORE_REMNANT'
                ? 'rgba(52, 211, 153, 0.22)'
                : category === 'CRYSTALLINE_ROGUE'
                  ? 'rgba(232, 121, 249, 0.28)'
                  : category === 'CARBON_ROGUE'
                    ? 'rgba(147, 197, 253, 0.18)'
                    : category === 'RINGED_ROGUE'
                      ? 'rgba(186, 230, 253, 0.22)'
                      : 'rgba(148, 163, 184, 0.22)';
      const haloScale =
        category === 'ROGUE_GIANT'
          ? 1.56
          : category === 'CRYSTALLINE_ROGUE' || category === 'ABYSSAL_ROGUE'
            ? 1.5
            : 1.44;
      const rimGrad = ctx.createRadialGradient(
        poi.x,
        poi.y,
        r * 0.82,
        poi.x,
        poi.y,
        r * haloScale,
      );
      rimGrad.addColorStop(0, haloColor);
      rimGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.arc(poi.x, poi.y, r * haloScale, 0, Math.PI * 2);
      ctx.fill();

      // 3. Procedural spherical body
      const baked = getBakedRogueTextures(poi);
      ctx.save();
      ctx.beginPath();
      ctx.arc(poi.x, poi.y, r, 0, Math.PI * 2);
      ctx.clip();

      if (baked) {
        ctx.save();
        ctx.translate(poi.x, poi.y);
        ctx.rotate(axisTilt);
        ctx.drawImage(baked.surfaceCanvas, -r, -r, r * 2, r * 2);

        if (baked.cloudCanvas) {
          const drift = Math.sin(worldTime * 0.04 + poi.pulseOffset) * r * 0.06;
          ctx.globalAlpha = category === 'ABYSSAL_ROGUE' ? 0.56 : 0.62;
          ctx.drawImage(baked.cloudCanvas, -r + drift, -r, r * 2, r * 2);
          ctx.globalAlpha = 1;
        }
        ctx.restore();
      } else {
        ctx.fillStyle = poi.color;
        ctx.fillRect(poi.x - r, poi.y - r, r * 2, r * 2);
      }

      // 4. Starless deep-space lighting (faint cosmic bounce + deep umbral shadow)
      const darkGrad = ctx.createRadialGradient(
        poi.x - r * 0.36,
        poi.y - r * 0.36,
        r * 0.08,
        poi.x + r * 0.14,
        poi.y + r * 0.14,
        r * 1.18,
      );
      darkGrad.addColorStop(
        0,
        category === 'CRYSTALLINE_ROGUE'
          ? 'rgba(240, 171, 252, 0.18)'
          : category === 'CARBON_ROGUE'
            ? 'rgba(191, 219, 254, 0.14)'
            : 'rgba(226, 232, 240, 0.14)',
      );
      darkGrad.addColorStop(
        0.52,
        category === 'GEOTHERMAL_ROGUE' ||
          category === 'ROGUE_GIANT' ||
          category === 'CRYSTALLINE_ROGUE' ||
          category === 'ABYSSAL_ROGUE'
          ? 'rgba(4, 7, 16, 0.42)'
          : 'rgba(4, 8, 18, 0.56)',
      );
      darkGrad.addColorStop(
        1,
        category === 'CARBON_ROGUE'
          ? 'rgba(2, 4, 10, 0.94)'
          : 'rgba(2, 5, 14, 0.88)',
      );
      ctx.fillStyle = darkGrad;
      ctx.fillRect(poi.x - r, poi.y - r, r * 2, r * 2);

      // 5. Subtle ring shadow across planet face
      if (hasRings) {
        ctx.save();
        ctx.translate(poi.x, poi.y);
        ctx.rotate(ringTilt);
        ctx.fillStyle = 'rgba(2, 6, 16, 0.36)';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.12, r * 1.12, r * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 6. Emissive layer (geothermal fissures, infrared, diamond glints, abyssal blooms, decay seams, crystal facets)
      if (baked?.emissiveCanvas) {
        const pulse =
          category === 'CARBON_ROGUE' || category === 'CRYSTALLINE_ROGUE'
            ? 0.62 + 0.34 * Math.sin(worldTime * poi.pulseSpeed * 1.5 + poi.pulseOffset)
            : 0.78 + 0.22 * Math.sin(worldTime * poi.pulseSpeed + poi.pulseOffset);
        ctx.save();
        ctx.translate(poi.x, poi.y);
        ctx.rotate(axisTilt);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = pulse;
        ctx.drawImage(baked.emissiveCanvas, -r, -r, r * 2, r * 2);
        ctx.restore();
      }

      // 7. Faint magnetospheric polar aurora on ROGUE_GIANT
      if (category === 'ROGUE_GIANT') {
        const auroraWave = 0.22 + 0.14 * Math.sin(worldTime * 1.15 + poi.pulseOffset);
        ctx.save();
        ctx.translate(poi.x, poi.y);
        ctx.rotate(axisTilt);
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(192, 132, 252, ${auroraWave.toFixed(3)})`;
        ctx.lineWidth = Math.max(2, r * 0.045);
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.76, r * 0.44, r * 0.1, 0, Math.PI * 0.1, Math.PI * 0.9);
        ctx.stroke();
        ctx.strokeStyle = `rgba(244, 63, 94, ${(auroraWave * 0.75).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, r * 0.76, r * 0.4, r * 0.09, 0, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();

      // 8. Crisp cosmic rim highlight crescent so dark rogues remain legible in deep space
      ctx.strokeStyle = poi.secondaryColor;
      ctx.globalAlpha = category === 'CARBON_ROGUE' ? 0.62 : 0.48;
      ctx.lineWidth = (category === 'CARBON_ROGUE' ? 2.0 : 1.6) / zoom;
      ctx.beginPath();
      ctx.arc(poi.x, poi.y, r, -2.75, -0.95);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // 9. Front half of debris/ice rings
      drawRogueRingHalf(true);
    } else if (poi.kind === 'COMET_CLUSTER') {
      const cullMargin = poi.radius * 2.2 + 340;
      const cullHalfW = cssWidth / (2 * zoom) + cullMargin;
      const cullHalfH = cssHeight / (2 * zoom) + cullMargin;
      if (
        Math.abs(poiPos.x - camX) <= cullHalfW &&
        Math.abs(poiPos.y - camY) <= cullHalfH
      ) {
        preloadAllCometSprites();
        const cluster = getCometCluster(poi.seed, poi.radius);
        const motion = getCometClusterMotion(poi, worldTime);
        const heading = motion.heading;
        const cosH = Math.cos(heading);
        const sinH = Math.sin(heading);
        // Perpendicular lateral axis
        const perpX = -sinH;
        const perpY = cosH;

        // 1. Volumetric Cryo-Haze & Drifting Ice-Dust Stream Envelope
        ctx.save();
        ctx.translate(poiPos.x, poiPos.y);
        ctx.rotate(heading);
        ctx.globalCompositeOperation = 'lighter';
        const breathe = 1 + Math.sin(worldTime * poi.pulseSpeed * 0.65 + poi.pulseOffset) * 0.045;
        const hazeRx = cluster.corridorLength * 0.62 * breathe;
        const hazeRy = poi.radius * 1.08 * breathe;

        ctx.save();
        ctx.scale(1, hazeRy / Math.max(1, hazeRx));
        const hazeGrad = ctx.createRadialGradient(
          -hazeRx * 0.14,
          0,
          hazeRx * 0.05,
          -hazeRx * 0.08,
          0,
          hazeRx,
        );
        hazeGrad.addColorStop(0, 'rgba(125, 211, 252, 0.11)');
        hazeGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.055)');
        hazeGrad.addColorStop(0.78, 'rgba(14, 116, 144, 0.02)');
        hazeGrad.addColorStop(1, 'rgba(14, 116, 144, 0)');
        ctx.fillStyle = hazeGrad;
        ctx.beginPath();
        ctx.arc(-hazeRx * 0.08, 0, hazeRx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.restore();

        // 2. Multi-Layer Streaming Comets (Background -> Mid-Plane -> Foreground Hero)
        const span = cluster.corridorLength;
        const smoothEdgeFade = (u: number): number => {
          const edge = 0.14;
          if (u < edge) {
            const t = u / edge;
            return t * t * (3 - 2 * t);
          }
          if (u > 1 - edge) {
            const t = (1 - u) / edge;
            return t * t * (3 - 2 * t);
          }
          return 1;
        };

        for (const comet of cluster.comets) {
          const u =
            (((comet.streamPhase + worldTime * comet.streamSpeed) % 1) + 1) % 1;
          const fade = smoothEdgeFade(u);
          if (fade <= 0.01) continue;

          const along = (u - 0.5) * span;
          const sway =
            Math.sin(worldTime * comet.swayFreq + comet.swayPhase) * comet.swayAmp;
          const lat = comet.lateral + sway;
          const cx = poiPos.x + cosH * along + perpX * lat;
          const cy = poiPos.y + sinH * along + perpY * lat;

          const r = comet.nucleusRadius;
          const layerAlpha =
            comet.layer === 0 ? 0.52 : comet.layer === 1 ? 0.84 : 1.0;
          const alpha = fade * layerAlpha;

          // Tail trails opposite the drift heading (+ slight per-comet angular spread)
          const tailAngle = heading + Math.PI + comet.tailSpread;
          const dustLen = comet.tailLen * (comet.layer === 2 ? 1.08 : 0.92);
          const ionLen = comet.tailLen * (comet.layer === 2 ? 1.22 : 1.0);

          ctx.save();
          ctx.translate(cx, cy);

          // 2a. Dual Volumetric Tails (Broad silver-blue Dust Tail + Crisp Cyan Ion Streamer)
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.rotate(tailAngle);

          // Broad curved dust fan
          const dustGrad = ctx.createLinearGradient(0, 0, dustLen, 0);
          const dustPeak =
            comet.tintKind === 2
              ? `rgba(241, 245, 249, ${(0.34 * alpha).toFixed(3)})`
              : `rgba(224, 242, 254, ${(0.36 * alpha).toFixed(3)})`;
          dustGrad.addColorStop(0, dustPeak);
          dustGrad.addColorStop(0.38, `rgba(125, 211, 252, ${(0.16 * alpha).toFixed(3)})`);
          dustGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.fillStyle = dustGrad;
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.72);
          ctx.quadraticCurveTo(dustLen * 0.48, -r * 1.65, dustLen, -r * 2.75);
          ctx.lineTo(dustLen, r * 2.45);
          ctx.quadraticCurveTo(dustLen * 0.48, r * 1.45, 0, r * 0.72);
          ctx.closePath();
          ctx.fill();

          // Narrow high-energy ion tail
          const ionGrad = ctx.createLinearGradient(0, 0, ionLen, 0);
          const ionMid =
            comet.tintKind === 1
              ? `rgba(45, 212, 191, ${(0.44 * alpha).toFixed(3)})`
              : `rgba(56, 189, 248, ${(0.48 * alpha).toFixed(3)})`;
          ionGrad.addColorStop(0, `rgba(224, 242, 254, ${(0.72 * alpha).toFixed(3)})`);
          ionGrad.addColorStop(0.28, ionMid);
          ionGrad.addColorStop(0.72, `rgba(14, 165, 233, ${(0.14 * alpha).toFixed(3)})`);
          ionGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
          ctx.fillStyle = ionGrad;
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.42);
          ctx.lineTo(ionLen, -r * 1.05);
          ctx.lineTo(ionLen, r * 1.05);
          ctx.lineTo(0, r * 0.42);
          ctx.closePath();
          ctx.fill();

          // Animated central plasma filament for mid/hero comets
          if (comet.layer >= 1) {
            const wave =
              Math.sin(worldTime * 4.2 + comet.swayPhase) * r * 0.24;
            ctx.strokeStyle = `rgba(186, 230, 253, ${(0.48 * alpha).toFixed(3)})`;
            ctx.lineWidth = Math.max(1.1, r * 0.14);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(ionLen * 0.42, wave, ionLen * 0.84, -wave * 0.55);
            ctx.stroke();
          }
          ctx.restore();

          // 2b. Soft Coma Halo Behind Nucleus
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const comaR = r * (comet.layer === 2 ? 2.45 : 2.1);
          const comaGrad = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, comaR);
          comaGrad.addColorStop(0, `rgba(224, 242, 254, ${(0.62 * alpha).toFixed(3)})`);
          comaGrad.addColorStop(0.4, `rgba(125, 211, 252, ${(0.28 * alpha).toFixed(3)})`);
          comaGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.fillStyle = comaGrad;
          ctx.beginPath();
          ctx.arc(0, 0, comaR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // 2c. Tumbling Nano Banana Comet Nucleus Sprite (with vector fallback while loading)
          const sprite = getCometSprite(comet.variant);
          const rot = comet.initialRot + worldTime * comet.spinSpeed;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.rotate(rot);
          if (comet.mirrorX) {
            ctx.scale(-1, 1);
          }

          if (sprite) {
            const spanPx = r * 2.25;
            const drawW =
              sprite.aspectRatio >= 1 ? spanPx : spanPx * sprite.aspectRatio;
            const drawH =
              sprite.aspectRatio >= 1 ? spanPx * sprite.heightToWidth : spanPx;
            const imgSource =
              comet.layer === 0 ? sprite.miniCanvas : sprite.canvas;
            ctx.drawImage(imgSource, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
          } else {
            // Crisp faceted icy nucleus fallback while WebP sprites decode
            ctx.fillStyle = '#BAE6FD';
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#F0F9FF';
            ctx.beginPath();
            ctx.arc(-r * 0.22, -r * 0.22, r * 0.36, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          // 2d. Leading-Edge Sublimation Rim Glint for Hero Comets
          if (comet.layer === 2) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.rotate(heading);
            const rimGrad = ctx.createRadialGradient(
              r * 0.45,
              0,
              r * 0.08,
              r * 0.35,
              0,
              r * 1.25,
            );
            rimGrad.addColorStop(0, `rgba(240, 249, 255, ${(0.55 * alpha).toFixed(3)})`);
            rimGrad.addColorStop(0.5, `rgba(125, 211, 252, ${(0.18 * alpha).toFixed(3)})`);
            rimGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
            ctx.fillStyle = rimGrad;
            ctx.beginPath();
            ctx.arc(r * 0.35, 0, r * 1.25, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          ctx.restore();
        }

        // 3. Sparkling Sublimating Frost & Ice Motes Streaming Through the Corridor
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const mote of cluster.motes) {
          const u =
            (((mote.streamPhase + worldTime * mote.streamSpeed) % 1) + 1) % 1;
          const fade = smoothEdgeFade(u);
          if (fade <= 0.02) continue;

          const along = (u - 0.5) * span;
          const mx = poiPos.x + cosH * along + perpX * mote.lateral;
          const my = poiPos.y + sinH * along + perpY * mote.lateral;
          const twinkle =
            0.55 + 0.45 * Math.sin(worldTime * mote.twinkleSpeed + mote.twinklePhase);
          const ma = mote.alpha * fade * twinkle;

          ctx.fillStyle = `rgba(224, 242, 254, ${ma.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(mx, my, mote.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    } else if (poi.kind === 'DENSE_NEBULA_POCKET') {
      // DENSE_NEBULA_POCKET: swirling localized gas knot
      const r = poi.radius;
      const pulse = 1 + Math.sin(worldTime * poi.pulseSpeed + poi.pulseOffset) * 0.05;
      for (let i = 0; i < 3; i++) {
        const a = worldTime * 0.08 * (i % 2 === 0 ? 1 : -1) + (i * Math.PI * 2) / 3;
        const ox = Math.cos(a) * r * 0.24;
        const oy = Math.sin(a) * r * 0.24;
        const g = ctx.createRadialGradient(
          poi.x + ox,
          poi.y + oy,
          r * 0.08,
          poi.x + ox,
          poi.y + oy,
          r * 0.85 * pulse,
        );
        g.addColorStop(0, i === 0 ? poi.color : poi.secondaryColor);
        g.addColorStop(1, 'rgba(5, 8, 17, 0)');
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(poi.x + ox, poi.y + oy, r * 0.85 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Faint protostellar dust core
      ctx.fillStyle = 'rgba(248, 250, 252, 0.65)';
      ctx.beginPath();
      ctx.arc(poi.x, poi.y, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (poi.kind === 'ANCIENT_RUINS') {
      // ANCIENT_RUINS: Precursor geometric monolith rings, orbiting obelisk pylons, & glowing resonance core
      const r = poi.radius;
      const pulse = 0.5 + 0.5 * Math.sin(worldTime * poi.pulseSpeed * 1.9 + poi.pulseOffset);
      const outerRot = ((poi.seed % 100) / 100) * Math.PI * 2 + worldTime * 0.14;
      const innerRot = -worldTime * 0.28 + poi.pulseOffset;

      ctx.save();
      ctx.translate(poi.x, poi.y);

      // Soft ancient violet-cyan resonance aura
      const auraGrad = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 1.95);
      auraGrad.addColorStop(0, `rgba(192, 132, 252, ${(0.24 + pulse * 0.14).toFixed(3)})`);
      auraGrad.addColorStop(0.5, `rgba(34, 211, 238, ${(0.1 + pulse * 0.06).toFixed(3)})`);
      auraGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.95, 0, Math.PI * 2);
      ctx.fill();

      // Outer fractured geometric monolith ring (3 stepped obsidian arc megaliths)
      ctx.save();
      ctx.rotate(outerRot);
      for (let seg = 0; seg < 3; seg++) {
        const startA = (seg * Math.PI * 2) / 3 + 0.14;
        const endA = ((seg + 1) * Math.PI * 2) / 3 - 0.22;

        // Broad dark obsidian base megalith slab
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = Math.max(5.5, r * 0.17);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.96, startA, endA);
        ctx.stroke();

        // Stepped slate-titanium outer bevel ridge
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = Math.max(3.2, r * 0.095);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.96, startA + 0.03, endA - 0.03);
        ctx.stroke();

        // Luminous precursor circuit inlay along each monolith arc
        ctx.strokeStyle = `rgba(192, 132, 252, ${(0.72 + pulse * 0.28).toFixed(3)})`;
        ctx.lineWidth = 1.7 * invZoom;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.96, startA + 0.07, endA - 0.07);
        ctx.stroke();
      }

      // 4 orbiting monolith obelisk pylons with faint energy tethers to the core
      for (let p = 0; p < 4; p++) {
        const a = (p * Math.PI) / 2;
        ctx.save();
        ctx.rotate(a);

        // Faint cyan resonance conduit linking pylon inward toward singularity core
        ctx.strokeStyle = `rgba(34, 211, 238, ${(0.22 + pulse * 0.22).toFixed(3)})`;
        ctx.lineWidth = 1.1 * invZoom;
        ctx.beginPath();
        ctx.moveTo(r * 0.56, 0);
        ctx.lineTo(r * 1.06, 0);
        ctx.stroke();

        ctx.translate(r * 1.24, 0);
        ctx.fillStyle = '#1E1B4B';
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 1.4 * invZoom;
        ctx.beginPath();
        ctx.moveTo(r * 0.25, 0);
        ctx.lineTo(0, r * 0.125);
        ctx.lineTo(-r * 0.2, 0);
        ctx.lineTo(0, -r * 0.125);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing violet obelisk keystone pip
        ctx.fillStyle = `rgba(216, 180, 254, ${(0.65 + pulse * 0.35).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1.4, r * 0.045), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // Counter-rotating inner octagonal glyph lattice
      ctx.save();
      ctx.rotate(innerRot);
      ctx.strokeStyle = `rgba(34, 211, 238, ${(0.55 + pulse * 0.35).toFixed(3)})`;
      ctx.lineWidth = 1.4 * invZoom;
      ctx.beginPath();
      for (let v = 0; v < 6; v++) {
        const a = (v / 6) * Math.PI * 2;
        const vx = Math.cos(a) * r * 0.56;
        const vy = Math.sin(a) * r * 0.56;
        if (v === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // Pulsing central quantum singularity / crystal core
      ctx.fillStyle = '#F5D0FE';
      ctx.globalAlpha = 0.72 + pulse * 0.28;
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.2 + pulse * 0.05), 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#22D3EE';
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.4 * invZoom;
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.32 + pulse * 0.08), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.restore();
    } else {
      // Interactive Salvage POIs: SURVEY_PROBE, DERELICT_WRECK, SIGNAL_CACHE
      const r = poi.radius;
      const isLooted = salvageStatus === 'LOOTED';
      const isDetonated = salvageStatus === 'DETONATED';
      const isHazardous = isHazardousSalvage(poi.salvageHazard);
      const spin =
        ((poi.seed % 100) / 100) * Math.PI * 2 +
        worldTime * (isLooted || isDetonated ? 0.04 : 0.14);
      const beaconPulse =
        0.5 + 0.5 * Math.sin(worldTime * poi.pulseSpeed * 2.2 + poi.pulseOffset);

      ctx.save();
      // Subtle escalating structural tremor when an active salvage fuse is destabilizing the wreck
      let tremorX = 0;
      let tremorY = 0;
      if (activeFuse && !isDetonated) {
        const fuseProfile = computeFuseTelegraphProfile(activeFuse);
        tremorX = Math.sin(worldTime * 71.3 + poi.seed) * fuseProfile.tremorPx;
        tremorY = Math.cos(worldTime * 63.7 + poi.seed * 1.3) * fuseProfile.tremorPx;
      }
      ctx.translate(poi.x + tremorX, poi.y + tremorY);

      if (isDetonated) {
        // Charred blasted debris field
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2 + (poi.seed % 7) * 0.31;
          const dist = r * (0.45 + (((i * 37) % 100) / 100) * 1.15);
          const fx = Math.cos(a + worldTime * 0.03) * dist;
          const fy = Math.sin(a + worldTime * 0.03) * dist;
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(a + i);
          ctx.fillStyle = i % 3 === 0 ? '#475569' : '#334155';
          ctx.fillRect(-4.5, -2.2, 9, 4.4);
          ctx.restore();
        }
      } else {
        // Faint expanding transponder ring for unresolved salvage POIs
        if (!isLooted) {
          const ringPhase = (((worldTime * 0.48 + poi.pulseOffset) % 1) + 1) % 1;
          const pingR = r * 1.1 + ringPhase * (r * 2.4);
          ctx.strokeStyle = activeFuse ? '#FB7185' : poi.color;
          ctx.globalAlpha = (1 - ringPhase) * (activeFuse ? 0.65 : 0.35);
          ctx.lineWidth = (activeFuse ? 2.1 : 1.3) * invZoom;
          ctx.beginPath();
          ctx.arc(0, 0, pingR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        ctx.rotate(spin);
        ctx.globalAlpha = isLooted ? 0.45 : 1;

        if (poi.kind === 'SURVEY_PROBE') {
          // Twin solar wings
          ctx.fillStyle = isLooted ? '#334155' : '#0F2A44';
          ctx.strokeStyle = isLooted ? '#64748B' : '#38BDF8';
          ctx.lineWidth = 1.3 * invZoom;
          ctx.fillRect(-r * 1.45, -r * 0.26, r * 0.95, r * 0.52);
          ctx.strokeRect(-r * 1.45, -r * 0.26, r * 0.95, r * 0.52);
          ctx.fillRect(r * 0.5, -r * 0.26, r * 0.95, r * 0.52);
          ctx.strokeRect(r * 0.5, -r * 0.26, r * 0.95, r * 0.52);

          // Central octagonal chassis
          ctx.fillStyle = isLooted ? '#475569' : '#1E293B';
          ctx.strokeStyle = isLooted ? '#64748B' : '#BAE6FD';
          ctx.lineWidth = 1.6 * invZoom;
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
            const vx = Math.cos(a) * r * 0.56;
            const vy = Math.sin(a) * r * 0.56;
            if (i === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Dish antenna & core beacon
          ctx.beginPath();
          ctx.arc(0, -r * 0.72, r * 0.24, 0.2, Math.PI - 0.2);
          ctx.stroke();

          if (!isLooted) {
            ctx.fillStyle = activeFuse ? '#FB7185' : '#38BDF8';
            ctx.globalAlpha = 0.55 + beaconPulse * 0.45;
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (poi.kind === 'DERELICT_WRECK') {
          drawDerelictWreckHullAndDebris(
            ctx,
            poi,
            r,
            worldTime,
            invZoom,
            isLooted,
            activeFuse,
          );
        } else {
          // SIGNAL_CACHE: armored hexagonal encrypted dead-drop pod
          ctx.fillStyle = isLooted ? '#334155' : '#1E1433';
          ctx.strokeStyle = isLooted ? '#64748B' : '#C084FC';
          ctx.lineWidth = 1.7 * invZoom;
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            const vx = Math.cos(a) * r * 0.82;
            const vy = Math.sin(a) * r * 0.82;
            if (i === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Inner lock ring & glowing cipher core
          ctx.strokeStyle = isLooted ? '#475569' : '#E9D5FF';
          ctx.lineWidth = 1.2 * invZoom;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
          ctx.stroke();

          if (!isLooted) {
            ctx.fillStyle = activeFuse ? '#FB7185' : '#C084FC';
            ctx.globalAlpha = 0.55 + beaconPulse * 0.45;
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Dramatic in-world fuse telegraphing: crackling plasma arcs + venting reactor meltdown glow
        if (!isLooted && activeFuse) {
          ctx.globalAlpha = 1;
          drawActiveFuseWreckTelegraph(
            ctx,
            r,
            activeFuse,
            worldTime,
            invZoom,
            poi.seed,
          );
        } else if (!isLooted && isHazardous) {
          // Subtle intermittent visual tell for dormant volatile / booby-trapped salvage POIs
          const sparkFlash = Math.sin(worldTime * 15 + poi.seed) > 0.72;
          if (sparkFlash) {
            ctx.globalAlpha = 0.82;
            ctx.strokeStyle =
              poi.salvageHazard === 'ARMED_SCUTTLE' ? '#FB7185' : '#F97316';
            ctx.lineWidth = 1.5 * invZoom;
            const a0 = (worldTime * 5.2 + poi.seed) % (Math.PI * 2);
            ctx.beginPath();
            ctx.moveTo(Math.cos(a0) * r * 0.35, Math.sin(a0) * r * 0.35);
            ctx.lineTo(
              Math.cos(a0 + 0.18) * r * 0.68,
              Math.sin(a0 + 0.18) * r * 0.68,
            );
            ctx.lineTo(
              Math.cos(a0 + 0.35) * r * 0.98,
              Math.sin(a0 + 0.35) * r * 0.98,
            );
            ctx.stroke();

            ctx.fillStyle =
              poi.salvageHazard === 'ARMED_SCUTTLE' ? '#FB7185' : '#FB923C';
            ctx.beginPath();
            ctx.arc(r * 0.36, -r * 0.36, 3.2 * invZoom, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      ctx.restore();
    }

    // Label beneath POI (avoid top edge band)
    if (showEdgeAvoidance) {
      const labelWorldY =
        poiPos.y +
        (poi.kind === 'DENSE_NEBULA_POCKET'
          ? poi.radius * 0.75
          : poi.kind === 'ANCIENT_RUINS'
            ? poi.radius * 1.45
            : salvagePoi
              ? poi.radius * 1.35
              : poi.radius) +
        20 / zoom;
      const labelScreenX = cssWidth * 0.5 + (poiPos.x - camX) * zoom;
      const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
      const blockedByTopEdge =
        labelScreenY < topEdgeSafeY &&
        Math.abs(labelScreenX - cssWidth * 0.5) < 150;

      if (!blockedByTopEdge) {
        const isResolved = salvageStatus === 'LOOTED' || salvageStatus === 'DETONATED';
        ctx.fillStyle = isResolved
          ? 'rgba(148, 163, 184, 0.48)'
          : 'rgba(203, 213, 225, 0.78)';
        ctx.font = `500 ${11 / zoom}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(poi.name, poiPos.x, labelWorldY);

        if (salvagePoi) {
          const isScanned = scannedSet?.has(poi.id) ?? false;
          let subText = '';
          let subColor = 'rgba(148, 163, 184, 0.65)';
          if (salvageStatus === 'LOOTED') {
            subText = 'SALVAGED';
            subColor = 'rgba(148, 163, 184, 0.52)';
          } else if (salvageStatus === 'DETONATED') {
            subText = 'DETONATED';
            subColor = 'rgba(251, 113, 133, 0.55)';
          } else if (isScanned) {
            if (isHazardousSalvage(poi.salvageHazard)) {
              subText = `⚠ ${formatSalvageHazardLabel(poi.salvageHazard).toUpperCase()}`;
              subColor = 'rgba(251, 113, 133, 0.92)';
            } else {
              subText = 'INTACT SALVAGE';
              subColor = 'rgba(56, 189, 248, 0.85)';
            }
          }

          if (subText) {
            ctx.fillStyle = subColor;
            ctx.font = `600 ${9.5 / zoom}px "IBM Plex Mono", monospace`;
            ctx.fillText(subText, poiPos.x, labelWorldY + 13 / zoom);
          }
        }
      }
    }
  }

  // Draw active destabilizing fuse danger zones & countdown timers
  if (activeSalvageFuses && activeSalvageFuses.length > 0) {
    for (const fuse of activeSalvageFuses) {
      const progress = Math.max(0, Math.min(1, fuse.elapsed / Math.max(0.1, fuse.duration)));
      const remaining = Math.max(0, fuse.duration - fuse.elapsed);
      const pulse = 0.5 + 0.5 * Math.sin(worldTime * (12 + progress * 20));
      const baseColor =
        fuse.hazardKind === 'ARMED_SCUTTLE' ? '251, 113, 133' : '249, 115, 22';

      ctx.save();
      const zoneGrad = ctx.createRadialGradient(
        fuse.x,
        fuse.y,
        12,
        fuse.x,
        fuse.y,
        fuse.blastRadius,
      );
      zoneGrad.addColorStop(0, `rgba(${baseColor}, ${(0.18 + progress * 0.22).toFixed(3)})`);
      zoneGrad.addColorStop(0.75, `rgba(${baseColor}, ${(0.06 + pulse * 0.08).toFixed(3)})`);
      zoneGrad.addColorStop(1, `rgba(${baseColor}, 0.16)`);
      ctx.fillStyle = zoneGrad;
      ctx.beginPath();
      ctx.arc(fuse.x, fuse.y, fuse.blastRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(${baseColor}, ${(0.65 + pulse * 0.35).toFixed(3)})`;
      ctx.lineWidth = 2.2 * invZoom;
      ctx.setLineDash([12 * invZoom, 8 * invZoom]);
      ctx.beginPath();
      ctx.arc(fuse.x, fuse.y, fuse.blastRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const innerR = Math.max(12, fuse.blastRadius * (1 - progress));
      ctx.strokeStyle = `rgba(255, 241, 242, ${(0.45 + progress * 0.45).toFixed(3)})`;
      ctx.lineWidth = 1.6 * invZoom;
      ctx.beginPath();
      ctx.arc(fuse.x, fuse.y, innerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#FFE4E6';
      ctx.font = `700 ${13 / zoom}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`⚠ ${remaining.toFixed(1)}s`, fuse.x, fuse.y - 46 * invZoom);
      ctx.restore();
    }
  }

  // Draw expanding detonation shockwave rings
  if (salvageBlastEffects && salvageBlastEffects.length > 0) {
    for (const fx of salvageBlastEffects) {
      const t = Math.max(0, Math.min(1, fx.age / Math.max(0.1, fx.duration)));
      const easeOut = 1 - Math.pow(1 - t, 3);
      const curR = Math.max(8, fx.maxRadius * easeOut);
      const fade = Math.max(0, 1 - t);

      ctx.save();
      if (t < 0.35) {
        const flashAlpha = (1 - t / 0.35) * 0.72;
        const flashGrad = ctx.createRadialGradient(fx.x, fx.y, 4, fx.x, fx.y, curR * 0.85);
        flashGrad.addColorStop(0, `rgba(255, 251, 235, ${flashAlpha.toFixed(3)})`);
        flashGrad.addColorStop(0.45, `rgba(251, 146, 60, ${(flashAlpha * 0.65).toFixed(3)})`);
        flashGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
        ctx.fillStyle = flashGrad;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, curR * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = fx.color;
      ctx.globalAlpha = fade * 0.9;
      ctx.lineWidth = 7.5 * (1 - t * 0.65) * invZoom;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, curR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#FFF7ED';
      ctx.globalAlpha = fade * 0.65;
      ctx.lineWidth = 2.2 * invZoom;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, curR * 0.94, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}
