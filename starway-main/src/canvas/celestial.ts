import {
  ActiveSalvageFuse,
  AsteroidBeltData,
  AsteroidNodeRuntimeState,
  DeepSpacePoiData,
  PlanetData,
  SalvageBlastEffect,
  SalvagePoiResolution,
  SectorData,
  StarData,
  Vec2,
} from '../types/universe';
import { isAsteroidNodeDepleted } from '../simulation/engine';
import {
  formatSalvageHazardLabel,
  isHazardousSalvage,
  isSalvagePoiKind,
} from '../simulation/salvageCatalog';
import { SeededRng } from '../simulation/prng';
import {
  formatStarClassification,
  getAsteroidTransform,
  getMoonPosition,
  getPlanetPosition,
  getStarPosition,
} from '../simulation/worldGen';

interface CachedBeltRock {
  angle: number;
  radius: number;
  size: number;
  alpha: number;
}

interface CachedComet {
  ox: number;
  oy: number;
  size: number;
  tailLen: number;
  driftPhase: number;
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
const cometClusterCache = new Map<number, CachedComet[]>();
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

  derelictDebrisCache.set(cacheKey, chunks);
  return chunks;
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
    });
  }
  beltRockCache.set(belt.seed, rocks);
  return rocks;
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
  asteroidShapeCache.set(shapeSeed, pts);
  return pts;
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

  if (planet.category === 'GAS_GIANT' || planet.category === 'ICE_GIANT') {
    const palette =
      planet.category === 'GAS_GIANT'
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
        color: planet.category === 'GAS_GIANT' ? '#EA580C' : '#E0F2FE',
        innerColor: planet.category === 'GAS_GIANT' ? '#FED7AA' : '#0284C7',
        driftSpeed: rng.range(0.018, 0.036) * (rng.chance(0.5) ? 1 : -1),
      });
    }
  } else if (
    planet.category === 'TERRAN' ||
    planet.category === 'OCEANIC' ||
    planet.category === 'FROZEN'
  ) {
    const patchCount =
      planet.category === 'TERRAN'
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
          planet.category === 'TERRAN'
            ? rng.range(0.52, 0.76)
            : planet.category === 'OCEANIC'
              ? rng.range(0.26, 0.44)
              : rng.range(0.32, 0.56),
      });
    }

    const cloudCount =
      planet.category === 'FROZEN' ? rng.int(3, 5) : rng.int(5, 8);
    for (let c = 0; c < cloudCount; c++) {
      clouds.push({
        xNorm: rng.range(-0.7, 0.7),
        yNorm: rng.range(-0.62, 0.62),
        rx: rng.range(0.2, 0.44),
        ry: rng.range(0.06, 0.13),
        rotation: rng.range(-0.22, 0.22),
        alpha:
          planet.category === 'FROZEN'
            ? rng.range(0.14, 0.26)
            : rng.range(0.22, 0.42),
        driftSpeed: rng.range(0.012, 0.028),
      });
    }

    polarCapSize =
      planet.category === 'FROZEN'
        ? rng.range(0.38, 0.5)
        : planet.category === 'TERRAN'
          ? rng.range(0.22, 0.32)
          : rng.range(0.18, 0.26);
  } else if (
    planet.category === 'VOLCANIC' ||
    planet.category === 'SCORCHED'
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
  planetSurfaceCache.set(planet.seed, features);
  return features;
}

function getCometCluster(seed: number, clusterRadius: number): CachedComet[] {
  const existing = cometClusterCache.get(seed);
  if (existing) return existing;

  const rng = new SeededRng(seed);
  const count = rng.int(4, 6);
  const comets: CachedComet[] = [];
  for (let i = 0; i < count; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(18, clusterRadius * 0.85);
    comets.push({
      ox: Math.cos(a) * d,
      oy: Math.sin(a) * d,
      size: rng.range(5.5, 11),
      tailLen: rng.range(75, 165),
      driftPhase: rng.range(0, Math.PI * 2),
    });
  }
  cometClusterCache.set(seed, comets);
  return comets;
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
): void {
  const cullHalfW = cssWidth / (2 * zoom) + 120;
  const cullHalfH = cssHeight / (2 * zoom) + 120;

  for (const belt of belts) {
    const beltScanned = scannedBodyIds.includes(belt.id);
    const midR = (belt.innerRadius + belt.outerRadius) * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
    ctx.lineWidth = belt.outerRadius - belt.innerRadius;
    ctx.beginPath();
    ctx.arc(0, 0, midR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Fine background belt dust pebbles
    const rocks = getBeltRocks(belt);
    ctx.fillStyle = belt.color;
    for (let i = 0; i < rocks.length; i++) {
      const rock = rocks[i];
      const angle = rock.angle + worldTime * belt.orbitSpeed;
      const rx = Math.cos(angle) * rock.radius;
      const ry = Math.sin(angle) * rock.radius;
      if (Math.abs(rx - camX) > cullHalfW || Math.abs(ry - camY) > cullHalfH) {
        continue;
      }
      ctx.globalAlpha = rock.alpha;
      const s = Math.max(rock.size, 1.4 / zoom);
      ctx.fillRect(rx - s * 0.5, ry - s * 0.5, s, s * 0.78);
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

      const poly = getAsteroidPolygon(ast.shapeSeed);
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

      ctx.save();
      ctx.translate(tr.x, tr.y);

      // Faceted rock polygon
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

      ctx.restore();
    }
  }
}

export function drawOrbitalPaths(
  ctx: CanvasRenderingContext2D,
  sector: SectorData,
  zoom: number,
): void {
  if (sector.stars.length > 1) {
    ctx.save();
    ctx.setLineDash([8 / zoom, 10 / zoom]);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.16)';
    ctx.lineWidth = 1.2 / zoom;
    for (const star of sector.stars) {
      if (star.orbitRadius > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, star.orbitRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    const cross = 16 / zoom;
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.35)';
    ctx.lineWidth = 1.2 / zoom;
    ctx.beginPath();
    ctx.moveTo(-cross, 0);
    ctx.lineTo(cross, 0);
    ctx.moveTo(0, -cross);
    ctx.lineTo(0, cross);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1.15 / zoom;
  for (const planet of sector.planets) {
    ctx.beginPath();
    ctx.arc(0, 0, planet.orbitRadius, 0, Math.PI * 2);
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
): void {
  for (let i = 0; i < stars.length; i++) {
    const star = stars[i];
    const pos = getStarPosition(star, worldTime);

    if (star.objectKind === 'BLACK_HOLE') {
      drawBlackHole(ctx, star, pos, worldTime, zoom);
    } else if (star.objectKind === 'NEUTRON_STAR') {
      drawNeutronStar(ctx, star, pos, worldTime, zoom);
    } else if (star.objectKind === 'WHITE_DWARF') {
      drawWhiteDwarf(ctx, star, pos, worldTime, zoom);
    } else {
      const pulse = 1 + Math.sin(worldTime * 1.9 + i * 2.1) * 0.035;
      const coronaR = star.radius * 3.4 * pulse;

      const outerGlow = ctx.createRadialGradient(
        pos.x,
        pos.y,
        star.radius * 0.6,
        pos.x,
        pos.y,
        coronaR,
      );
      outerGlow.addColorStop(0, star.glowColor);
      outerGlow.addColorStop(0.35, star.glowColor.replace(/[\d.]+\)$/, '0.18)'));
      outerGlow.addColorStop(1, 'rgba(5, 8, 17, 0)');

      ctx.fillStyle = outerGlow;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, coronaR, 0, Math.PI * 2);
      ctx.fill();

      const bodyGrad = ctx.createRadialGradient(
        pos.x,
        pos.y,
        star.radius * 0.1,
        pos.x,
        pos.y,
        star.radius,
      );
      bodyGrad.addColorStop(0, star.coreColor);
      bodyGrad.addColorStop(0.72, star.color);
      bodyGrad.addColorStop(1, star.color);

      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, star.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.5 / zoom;
      ctx.stroke();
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
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(planet.ringTilt);

  let maxOuterScale = 1.6;
  for (const band of planet.ringBands) {
    maxOuterScale = Math.max(maxOuterScale, band.outerScale);
    const midScale = (band.innerScale + band.outerScale) * 0.5;
    const thickness = (band.outerScale - band.innerScale) * planet.radius;
    ctx.globalAlpha = band.opacity;
    ctx.strokeStyle = band.color;
    ctx.lineWidth = Math.max(2, thickness);
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      planet.radius * midScale,
      planet.radius * midScale * 0.32,
      0,
      startAngle,
      endAngle,
    );
    ctx.stroke();
  }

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
    umbra.addColorStop(0, 'rgba(2, 5, 14, 0.78)');
    umbra.addColorStop(0.65, 'rgba(2, 5, 14, 0.38)');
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
): void {
  for (const planet of planets) {
    const pos = getPlanetPosition(planet, worldTime);
    const angleToStar = Math.atan2(
      primaryStarPos.y - pos.y,
      primaryStarPos.x - pos.x,
    );
    const r = planet.radius;
    const features = getPlanetSurfaceFeatures(planet);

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

    // Back half of multi-ring systems (with subtle planetary umbra)
    drawPlanetRingArcs(ctx, pos, planet, angleToStar, Math.PI, Math.PI * 2, true);

    // Atmospheric halo glow on TERRAN, OCEANIC, GAS_GIANT, ICE_GIANT
    if (planet.atmosphereColor) {
      const haloScale =
        planet.category === 'TERRAN' ||
        planet.category === 'OCEANIC' ||
        planet.category === 'GAS_GIANT'
          ? 1.38
          : 1.24;
      const haloGrad = ctx.createRadialGradient(
        pos.x + Math.cos(angleToStar) * r * 0.16,
        pos.y + Math.sin(angleToStar) * r * 0.16,
        r * 0.84,
        pos.x,
        pos.y,
        r * haloScale,
      );
      haloGrad.addColorStop(0, planet.atmosphereColor);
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

    // Base surface fill
    ctx.fillStyle = planet.color;
    ctx.fillRect(pos.x - r, pos.y - r, r * 2, r * 2);

    // Procedural archetype surface details oriented by deterministic axisTilt
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(features.axisTilt);

    if (planet.category === 'GAS_GIANT' || planet.category === 'ICE_GIANT') {
      // Multi-tone atmospheric bands with gentle turbulent shear waves
      for (const band of features.gasBands) {
        const y0 = band.yNorm * r;
        const h = band.thickness * r;
        const wave = Math.sin(worldTime * 0.12 + band.wavePhase) * band.waveAmp * r;
        ctx.globalAlpha = band.alpha;
        ctx.fillStyle = band.color;
        ctx.beginPath();
        ctx.moveTo(-r * 1.15, y0 - h * 0.5);
        ctx.quadraticCurveTo(0, y0 - h * 0.5 + wave, r * 1.15, y0 - h * 0.5);
        ctx.lineTo(r * 1.15, y0 + h * 0.5);
        ctx.quadraticCurveTo(0, y0 + h * 0.5 - wave * 0.7, -r * 1.15, y0 + h * 0.5);
        ctx.closePath();
        ctx.fill();
      }

      // Subtle swirling storm ovals drifting along equatorial belts
      for (const storm of features.storms) {
        const rawX = storm.xNorm + ((worldTime * storm.driftSpeed) % 2.4);
        const wrappedX = ((((rawX + 1.2) % 2.4) + 2.4) % 2.4) - 1.2;
        const sx = wrappedX * r;
        const sy = storm.yNorm * r;
        const srx = storm.rx * r;
        const sry = storm.ry * r;

        ctx.globalAlpha = 0.56;
        ctx.fillStyle = storm.color;
        ctx.beginPath();
        ctx.ellipse(sx, sy, srx, sry, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = storm.innerColor;
        ctx.lineWidth = Math.max(1.2, r * 0.025);
        ctx.beginPath();
        ctx.ellipse(sx, sy, srx * 0.65, sry * 0.58, 0.1, 0, Math.PI * 1.65);
        ctx.stroke();

        ctx.globalAlpha = 0.4;
        ctx.fillStyle = storm.innerColor;
        ctx.beginPath();
        ctx.ellipse(sx, sy, srx * 0.34, sry * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ring shadow cast across the planet's surface away from the primary star
      if (planet.hasRings && planet.ringBands.length > 0) {
        const starRelAngle = angleToStar - features.axisTilt;
        const shadowShiftY = -Math.sin(starRelAngle) * r * 0.28;
        const shadowBandY = shadowShiftY + (shadowShiftY >= 0 ? r * 0.08 : -r * 0.08);
        ctx.globalAlpha = 0.42;
        ctx.strokeStyle = '#020612';
        ctx.lineWidth = r * 0.16;
        ctx.beginPath();
        ctx.ellipse(0, shadowBandY, r * 1.25, r * 0.24, 0, 0, Math.PI);
        ctx.stroke();

        ctx.globalAlpha = 0.22;
        ctx.lineWidth = r * 0.06;
        ctx.beginPath();
        ctx.ellipse(0, shadowBandY + r * 0.14, r * 1.22, r * 0.22, 0, 0, Math.PI);
        ctx.stroke();
      }
    } else if (
      planet.category === 'TERRAN' ||
      planet.category === 'OCEANIC' ||
      planet.category === 'FROZEN'
    ) {
      // Procedural continents / archipelagos / glacial shelves
      ctx.fillStyle = planet.secondaryColor;
      for (const patch of features.patches) {
        ctx.globalAlpha = patch.alpha;
        ctx.beginPath();
        ctx.ellipse(
          patch.xNorm * r,
          patch.yNorm * r,
          patch.rx * r,
          patch.ry * r,
          patch.rotation,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      // Polar ice caps
      if (features.polarCapSize > 0) {
        const capH = features.polarCapSize * r;
        ctx.fillStyle = planet.category === 'FROZEN' ? '#F0F9FF' : '#E2E8F0';
        ctx.globalAlpha = planet.category === 'FROZEN' ? 0.62 : 0.72;
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.94, r * 0.74, capH, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(0, r * 0.94, r * 0.72, capH * 0.92, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Specular ocean highlight facing the primary star (TERRAN & OCEANIC)
      if (planet.category === 'TERRAN' || planet.category === 'OCEANIC') {
        const localLight = angleToStar - features.axisTilt;
        const specX = Math.cos(localLight) * r * 0.42;
        const specY = Math.sin(localLight) * r * 0.42;
        const specGrad = ctx.createRadialGradient(
          specX,
          specY,
          r * 0.02,
          specX,
          specY,
          r * 0.42,
        );
        specGrad.addColorStop(
          0,
          planet.category === 'OCEANIC'
            ? 'rgba(224, 242, 254, 0.58)'
            : 'rgba(224, 242, 254, 0.38)',
        );
        specGrad.addColorStop(0.45, 'rgba(186, 230, 253, 0.14)');
        specGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = specGrad;
        ctx.beginPath();
        ctx.arc(specX, specY, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft drifting atmospheric cloud wisps
      ctx.fillStyle = '#F8FAFC';
      for (const cloud of features.clouds) {
        const rawX = cloud.xNorm + ((worldTime * cloud.driftSpeed) % 2.6);
        const wrappedX = ((((rawX + 1.3) % 2.6) + 2.6) % 2.6) - 1.3;
        ctx.globalAlpha = cloud.alpha;
        ctx.beginPath();
        ctx.ellipse(
          wrappedX * r,
          cloud.yNorm * r,
          cloud.rx * r,
          cloud.ry * r,
          cloud.rotation,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    } else if (
      planet.category === 'VOLCANIC' ||
      planet.category === 'SCORCHED'
    ) {
      // Dark basalt plains & impact craters
      ctx.fillStyle =
        planet.category === 'VOLCANIC' ? '#1C1917' : '#292524';
      for (const patch of features.patches) {
        ctx.globalAlpha = patch.alpha;
        ctx.beginPath();
        ctx.ellipse(
          patch.xNorm * r,
          patch.yNorm * r,
          patch.rx * r,
          patch.ry * r,
          patch.rotation,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    } else {
      // ARID basins & canyon ridges
      ctx.fillStyle = planet.secondaryColor;
      for (const patch of features.patches) {
        ctx.globalAlpha = patch.alpha;
        ctx.beginPath();
        ctx.ellipse(
          patch.xNorm * r,
          patch.yNorm * r,
          patch.rx * r,
          patch.ry * r,
          patch.rotation,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // Directional starlight shading (day/night terminator shadow relative to primary star)
    const lightX = pos.x + Math.cos(angleToStar) * r * 0.58;
    const lightY = pos.y + Math.sin(angleToStar) * r * 0.58;
    const shadeGrad = ctx.createRadialGradient(
      lightX,
      lightY,
      r * 0.18,
      pos.x,
      pos.y,
      r * 1.24,
    );
    shadeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
    shadeGrad.addColorStop(0.52, 'rgba(5, 8, 17, 0.08)');
    shadeGrad.addColorStop(0.84, 'rgba(2, 6, 18, 0.74)');
    shadeGrad.addColorStop(1, 'rgba(2, 5, 14, 0.94)');
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(pos.x - r, pos.y - r, r * 2, r * 2);

    // Emissive cracked magma veins on VOLCANIC & SCORCHED worlds — drawn AFTER terminator
    // shadow so glowing fissures shine dramatically across the shaded night hemisphere!
    if (
      (planet.category === 'VOLCANIC' || planet.category === 'SCORCHED') &&
      features.magmaVeins.length > 0
    ) {
      const sunDirX = Math.cos(angleToStar);
      const sunDirY = Math.sin(angleToStar);
      const magmaPulse = 0.86 + Math.sin(worldTime * 2.4 + planet.seed) * 0.14;

      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (const vein of features.magmaVeins) {
        if (vein.points.length < 2) continue;
        // Compute midpoint dot with sun direction so night-side veins glow brighter
        const mid = vein.points[Math.floor(vein.points.length / 2)];
        const dotSun = mid.x * sunDirX + mid.y * sunDirY;
        const nightBoost = Math.max(0.32, Math.min(1, 0.68 - dotSun * 0.55));
        const baseAlpha =
          (planet.category === 'VOLCANIC' ? 0.92 : 0.62) *
          nightBoost *
          magmaPulse;

        // Soft outer ember bloom
        ctx.strokeStyle = '#EA580C';
        ctx.globalAlpha = baseAlpha * 0.42;
        ctx.lineWidth = Math.max(2.6, vein.widthNorm * r * 2.5);
        ctx.beginPath();
        for (let p = 0; p < vein.points.length; p++) {
          const vx = vein.points[p].x * r;
          const vy = vein.points[p].y * r;
          if (p === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.stroke();

        // Crisp molten magma core fissure
        ctx.strokeStyle = vein.glowColor;
        ctx.globalAlpha = baseAlpha;
        ctx.lineWidth = Math.max(1.2, vein.widthNorm * r);
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    // Crisp sunlit atmospheric crescent rim on TERRAN, OCEANIC, GAS_GIANT, ICE_GIANT
    if (
      planet.category === 'TERRAN' ||
      planet.category === 'OCEANIC' ||
      planet.category === 'GAS_GIANT' ||
      planet.category === 'ICE_GIANT'
    ) {
      ctx.save();
      ctx.strokeStyle =
        planet.category === 'GAS_GIANT'
          ? 'rgba(253, 230, 138, 0.42)'
          : 'rgba(125, 211, 252, 0.55)';
      ctx.lineWidth = Math.max(2, r * 0.045);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r - 0.5, angleToStar - 1.15, angleToStar + 1.15);
      ctx.stroke();
      ctx.restore();
    }

    // Front half of multi-ring systems
    drawPlanetRingArcs(ctx, pos, planet, angleToStar, 0, Math.PI, false);

    // Draw orbiting moons with directional terminator shading
    for (const moon of planet.moons) {
      const mPos = getMoonPosition(moon, pos, worldTime);
      ctx.fillStyle = moon.color;
      ctx.beginPath();
      ctx.arc(mPos.x, mPos.y, moon.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(2, 6, 18, 0.52)';
      ctx.beginPath();
      ctx.arc(
        mPos.x - Math.cos(angleToStar) * moon.radius * 0.34,
        mPos.y - Math.sin(angleToStar) * moon.radius * 0.34,
        moon.radius * 0.85,
        0,
        Math.PI * 2,
      );
      ctx.fill();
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
    const salvagePoi = isSalvagePoiKind(poi.kind);
    const salvageStatus = salvagePoi ? (sectorSalvageStates?.[poi.id] ?? null) : null;
    const activeFuse = activeSalvageFuses?.find((f) => f.poiId === poi.id) ?? null;

    if (poi.kind === 'ROGUE_PLANET') {
      // Starless drifting rogue world with faint twilight atmospheric rim
      const r = poi.radius;
      const rimGrad = ctx.createRadialGradient(poi.x, poi.y, r * 0.82, poi.x, poi.y, r * 1.45);
      rimGrad.addColorStop(0, 'rgba(148, 163, 184, 0.22)');
      rimGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.arc(poi.x, poi.y, r * 1.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(poi.x, poi.y, r, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = poi.color;
      ctx.fillRect(poi.x - r, poi.y - r, r * 2, r * 2);

      // Dim starless hemisphere gradient
      const darkGrad = ctx.createRadialGradient(
        poi.x - r * 0.35,
        poi.y - r * 0.35,
        r * 0.1,
        poi.x,
        poi.y,
        r * 1.15,
      );
      darkGrad.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
      darkGrad.addColorStop(0.55, 'rgba(4, 8, 18, 0.55)');
      darkGrad.addColorStop(1, 'rgba(2, 5, 14, 0.94)');
      ctx.fillStyle = darkGrad;
      ctx.fillRect(poi.x - r, poi.y - r, r * 2, r * 2);
      ctx.restore();

      ctx.strokeStyle = poi.secondaryColor;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.6 / zoom;
      ctx.beginPath();
      ctx.arc(poi.x, poi.y, r, -2.6, -1.1);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (poi.kind === 'COMET_CLUSTER') {
      const comets = getCometCluster(poi.seed, poi.radius);
      const streamAngle = -0.62;
      const cosT = Math.cos(streamAngle);
      const sinT = Math.sin(streamAngle);

      for (const comet of comets) {
        const wobble = Math.sin(worldTime * 0.7 + comet.driftPhase) * 14;
        const cx = poi.x + comet.ox + cosT * wobble;
        const cy = poi.y + comet.oy + sinT * wobble;
        const tx = cx - cosT * comet.tailLen;
        const ty = cy - sinT * comet.tailLen;

        // Luminous ion & dust tail
        const tailGrad = ctx.createLinearGradient(cx, cy, tx, ty);
        tailGrad.addColorStop(0, 'rgba(224, 242, 254, 0.72)');
        tailGrad.addColorStop(0.35, 'rgba(125, 211, 252, 0.28)');
        tailGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.strokeStyle = tailGrad;
        ctx.lineWidth = comet.size * 1.35;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        // Bright icy coma
        ctx.fillStyle = '#E0F2FE';
        ctx.beginPath();
        ctx.arc(cx, cy, comet.size * 0.7, 0, Math.PI * 2);
        ctx.fill();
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
        poi.y +
        (poi.kind === 'DENSE_NEBULA_POCKET'
          ? poi.radius * 0.75
          : poi.kind === 'ANCIENT_RUINS'
            ? poi.radius * 1.45
            : salvagePoi
              ? poi.radius * 1.35
              : poi.radius) +
        20 / zoom;
      const labelScreenX = cssWidth * 0.5 + (poi.x - camX) * zoom;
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
        ctx.fillText(poi.name, poi.x, labelWorldY);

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
            ctx.fillText(subText, poi.x, labelWorldY + 13 / zoom);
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
