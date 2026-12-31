import {
  EmPulseWave,
  LiveCometState,
  SectorData,
  SectorPhenomenaState,
  SectorPhenomenonData,
  SolarFlareEvent,
  Vec2,
} from '../types/universe';
import { SeededRng } from '../simulation/prng';
import { getPhenomenonPosition } from '../simulation/worldGen';
import {
  getCometSprite,
  preloadAllCometSprites,
} from '../assets/cometSprites';
import { setLruMapEntry } from './utils';

interface CachedPlanetesimal {
  orbitRadius: number;
  initialAngle: number;
  orbitSpeed: number;
  size: number;
  color: string;
}

const MAX_PLANETESIMAL_CACHE = 64;
const protoPlanetesimalCache = new Map<number, CachedPlanetesimal[]>();

function getProtoPlanetesimals(phen: SectorPhenomenonData): CachedPlanetesimal[] {
  const existing = protoPlanetesimalCache.get(phen.seed);
  if (existing) return existing;

  const rng = new SeededRng(phen.seed ^ 0x504c4e54);
  const count = phen.planetesimalCount ?? 36;
  const list: CachedPlanetesimal[] = [];
  const palette = ['#FDE68A', '#CBD5E1', '#FDBA74', '#94A3B8'];
  for (let i = 0; i < count; i++) {
    const t = rng.next();
    const orbitRadius =
      phen.innerRadius + (phen.outerRadius - phen.innerRadius) * (0.08 + t * 0.86);
    list.push({
      orbitRadius,
      initialAngle: rng.range(0, Math.PI * 2),
      orbitSpeed: (0.14 / Math.pow(orbitRadius / 800, 0.72)) * rng.range(0.88, 1.12),
      size: rng.range(7, 19),
      color: rng.pick(palette),
    });
  }
  return setLruMapEntry(
    protoPlanetesimalCache,
    phen.seed,
    list,
    MAX_PLANETESIMAL_CACHE,
  );
}

function drawSupernovaRemnant(
  ctx: CanvasRenderingContext2D,
  phen: SectorPhenomenonData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
): void {
  const outerR = phen.outerRadius;
  const breath = 1 + Math.sin(worldTime * 0.55 + phen.pulsePhase) * 0.024;
  const slowSpin = worldTime * 0.018;

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // Soft interior synchrotron nebula glow
  const nebulaGrad = ctx.createRadialGradient(0, 0, phen.innerRadius * 1.5, 0, 0, outerR * 1.12 * breath);
  nebulaGrad.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
  nebulaGrad.addColorStop(0.36, 'rgba(232, 121, 249, 0.14)');
  nebulaGrad.addColorStop(0.72, 'rgba(245, 158, 11, 0.11)');
  nebulaGrad.addColorStop(0.92, 'rgba(56, 189, 248, 0.16)');
  nebulaGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = nebulaGrad;
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 1.12 * breath, 0, Math.PI * 2);
  ctx.fill();

  // Multi-layered glowing shockwave filament shells (cyan, magenta, amber)
  ctx.globalCompositeOperation = 'lighter';
  const layers = [
    { scale: 1.0, rgb: '56, 189, 248', freqA: 5, freqB: 9, amp: 0.075, width: 34, alpha: 0.34, speed: 1.0 },
    { scale: 0.86, rgb: '232, 121, 249', freqA: 7, freqB: 11, amp: 0.09, width: 26, alpha: 0.32, speed: -0.75 },
    { scale: 0.72, rgb: '245, 158, 11', freqA: 6, freqB: 13, amp: 0.085, width: 20, alpha: 0.3, speed: 0.55 },
  ] as const;

  const seedPhase = (phen.seed % 1000) * 0.01;
  const steps = 64;

  for (let l = 0; l < layers.length; l++) {
    const layer = layers[l];
    const baseR = outerR * layer.scale * breath;

    // Soft broad luminous filament ribbon + crisp bright shockwave edge
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        const w1 = Math.sin(theta * layer.freqA + seedPhase + l * 1.9 + slowSpin * layer.speed);
        const w2 = Math.cos(theta * layer.freqB - seedPhase * 1.7 + worldTime * 0.14 * layer.speed);
        const r = baseR * (1 + (w1 * 0.62 + w2 * 0.38) * layer.amp);
        const px = Math.cos(theta) * r;
        const py = Math.sin(theta) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (pass === 0) {
        ctx.strokeStyle = `rgba(${layer.rgb}, ${(layer.alpha * 0.45).toFixed(3)})`;
        ctx.lineWidth = Math.max(layer.width, 14 / zoom);
      } else {
        ctx.strokeStyle = `rgba(${layer.rgb}, ${(layer.alpha * 1.15).toFixed(3)})`;
        ctx.lineWidth = Math.max(4.5, 3.2 / zoom);
      }
      ctx.stroke();
    }
  }

  // Delicate radial filament wisps bridging the shockwave shells
  for (let f = 0; f < 10; f++) {
    const a = (f / 10) * Math.PI * 2 + seedPhase * 0.4 + slowSpin * 0.4;
    const r0 = outerR * (0.44 + ((f * 19) % 10) * 0.02);
    const r1 = outerR * (0.94 + ((f * 7) % 5) * 0.015) * breath;
    const ctrlA = a + Math.sin(f * 2.3 + seedPhase) * 0.18;
    const ctrlR = (r0 + r1) * 0.52;
    ctx.strokeStyle =
      f % 3 === 0
        ? 'rgba(56, 189, 248, 0.22)'
        : f % 3 === 1
          ? 'rgba(232, 121, 249, 0.20)'
          : 'rgba(245, 158, 11, 0.20)';
    ctx.lineWidth = Math.max(3, 2.2 / zoom);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.quadraticCurveTo(
      Math.cos(ctrlA) * ctrlR,
      Math.sin(ctrlA) * ctrlR,
      Math.cos(a + 0.06) * r1,
      Math.sin(a + 0.06) * r1,
    );
    ctx.stroke();
  }

  // Tiny high-energy central pulsar + fast spinning bipolar beams
  const pulsarR = phen.innerRadius;
  const jetAngle = worldTime * 2.6 + seedPhase;
  const jetLen = outerR * 0.56;
  ctx.save();
  ctx.rotate(jetAngle);
  for (const dir of [1, -1]) {
    const jGrad = ctx.createLinearGradient(0, 0, dir * jetLen, 0);
    jGrad.addColorStop(0, 'rgba(224, 242, 254, 0.85)');
    jGrad.addColorStop(0.28, 'rgba(56, 189, 248, 0.34)');
    jGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = jGrad;
    ctx.beginPath();
    ctx.moveTo(0, -pulsarR * 0.24);
    ctx.lineTo(dir * jetLen, -pulsarR * 2.1);
    ctx.lineTo(dir * jetLen, pulsarR * 2.1);
    ctx.lineTo(0, pulsarR * 0.24);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const pPulse = 0.85 + Math.sin(worldTime * 11.5) * 0.15;
  const coreGlow = ctx.createRadialGradient(0, 0, pulsarR * 0.1, 0, 0, pulsarR * 5.2 * pPulse);
  coreGlow.addColorStop(0, '#FFFFFF');
  coreGlow.addColorStop(0.26, 'rgba(103, 232, 249, 0.88)');
  coreGlow.addColorStop(0.58, 'rgba(232, 121, 249, 0.26)');
  coreGlow.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(0, 0, pulsarR * 5.2 * pPulse, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#F0F9FF';
  ctx.beginPath();
  ctx.arc(0, 0, pulsarR * 0.65, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMagnetarOrIonStormCore(
  ctx: CanvasRenderingContext2D,
  phen: SectorPhenomenonData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
): void {
  ctx.save();
  ctx.translate(pos.x, pos.y);
  const seedPhase = (phen.seed % 1000) * 0.01;

  if (phen.kind === 'MAGNETAR') {
    const r = Math.max(48, phen.innerRadius);
    const spin = worldTime * 0.55 + seedPhase;
    ctx.rotate(spin);
    ctx.globalCompositeOperation = 'lighter';

    // Hyper-magnetized dipole torus loops curving from magnetic poles
    for (let ring = 0; ring < 3; ring++) {
      const loopW = r * (3.2 + ring * 1.9);
      const loopH = r * (2.1 + ring * 1.35);
      const alpha = 0.36 - ring * 0.08;
      ctx.strokeStyle =
        ring % 2 === 0
          ? `rgba(192, 132, 252, ${alpha.toFixed(3)})`
          : `rgba(56, 189, 248, ${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(2.4, (3.2 - ring * 0.6) / zoom);

      ctx.beginPath();
      ctx.ellipse(loopW * 0.52, 0, loopW * 0.52, loopH, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(-loopW * 0.52, 0, loopW * 0.52, loopH, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // If unhosted debug magnetar, draw its intense violet-cyan degenerate core
    if (!phen.hostStarId) {
      const glow = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 4.2);
      glow.addColorStop(0, '#FFFFFF');
      glow.addColorStop(0.24, 'rgba(192, 132, 252, 0.85)');
      glow.addColorStop(0.55, 'rgba(56, 189, 248, 0.28)');
      glow.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#FAF5FF';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // ION_STORM: Electrically charged multi-lobe gas pocket with crackling arcs
    const r = phen.outerRadius;
    const stormGrad = ctx.createRadialGradient(0, 0, r * 0.06, 0, 0, r);
    stormGrad.addColorStop(0, 'rgba(192, 132, 252, 0.32)');
    stormGrad.addColorStop(0.38, 'rgba(168, 85, 247, 0.22)');
    stormGrad.addColorStop(0.72, 'rgba(56, 189, 248, 0.12)');
    stormGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
    ctx.fillStyle = stormGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Swirling ionized gas knots
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 5; k++) {
      const ka = (k / 5) * Math.PI * 2 + worldTime * (0.06 + (k % 2) * 0.03) + seedPhase;
      const kd = r * (0.28 + (k % 3) * 0.14);
      const kx = Math.cos(ka) * kd;
      const ky = Math.sin(ka) * kd;
      const kr = r * 0.34;
      const kg = ctx.createRadialGradient(kx, ky, 4, kx, ky, kr);
      kg.addColorStop(
        0,
        k % 2 === 0 ? 'rgba(56, 189, 248, 0.22)' : 'rgba(192, 132, 252, 0.24)',
      );
      kg.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = kg;
      ctx.beginPath();
      ctx.arc(kx, ky, kr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Deterministic flickering electromagnetic lightning arcs inside the storm
    const arcTick = Math.floor(worldTime * 4.5);
    for (let a = 0; a < 4; a++) {
      const activePhase = Math.sin(worldTime * 6.5 + a * 2.1 + seedPhase);
      if (activePhase < 0.25) continue;
      const alpha = Math.min(0.9, (activePhase - 0.25) * 1.15);
      const startAngle = ((arcTick * 1.7 + a * 2.3 + seedPhase) % (Math.PI * 2));
      const endAngle = startAngle + 0.9 + ((a % 2) * 0.5);
      const rA = r * (0.14 + ((a * 17) % 10) * 0.03);
      const rB = r * (0.52 + ((a * 13) % 10) * 0.03);
      const x0 = Math.cos(startAngle) * rA;
      const y0 = Math.sin(startAngle) * rA;
      const x3 = Math.cos(endAngle) * rB;
      const y3 = Math.sin(endAngle) * rB;

      ctx.strokeStyle =
        a % 2 === 0
          ? `rgba(224, 242, 254, ${alpha.toFixed(3)})`
          : `rgba(216, 180, 254, ${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(2.2, 2.4 / zoom);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      for (let seg = 1; seg <= 3; seg++) {
        const f = seg / 4;
        const jx = Math.sin(arcTick * 13.7 + a * 7 + seg * 5) * r * 0.08;
        const jy = Math.cos(arcTick * 11.3 + a * 9 + seg * 3) * r * 0.08;
        ctx.lineTo(x0 + (x3 - x0) * f + jx, y0 + (y3 - y0) * f + jy);
      }
      ctx.lineTo(x3, y3);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawEmPulseWaves(
  ctx: CanvasRenderingContext2D,
  pulses: EmPulseWave[],
  worldTime: number,
  zoom: number,
): void {
  if (pulses.length === 0) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const pulse of pulses) {
    const baseAlpha = Math.max(0.03, pulse.intensity * 0.58);
    const isMagnetar = pulse.sourceKind === 'MAGNETAR';
    const primaryRgb = isMagnetar ? '192, 132, 252' : '168, 85, 247';
    const rimRgb = '56, 189, 248';

    // Broad glowing EM shock band
    ctx.strokeStyle = `rgba(${primaryRgb}, ${(baseAlpha * 0.28).toFixed(3)})`;
    ctx.lineWidth = Math.max(pulse.bandWidth * 0.28, 22 / zoom);
    ctx.beginPath();
    ctx.arc(pulse.originX, pulse.originY, pulse.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Sharp leading pulse front
    ctx.strokeStyle = `rgba(${rimRgb}, ${(baseAlpha * 0.85).toFixed(3)})`;
    ctx.lineWidth = Math.max(3.5, 2.8 / zoom);
    ctx.beginPath();
    ctx.arc(pulse.originX, pulse.originY, pulse.radius + pulse.bandWidth * 0.14, 0, Math.PI * 2);
    ctx.stroke();

    // Shimmering dashed electromagnetic harmonic ring
    ctx.save();
    ctx.strokeStyle = `rgba(233, 213, 255, ${(baseAlpha * 0.65).toFixed(3)})`;
    ctx.lineWidth = Math.max(2, 1.8 / zoom);
    ctx.setLineDash([42 / zoom, 28 / zoom]);
    ctx.lineDashOffset = -worldTime * 85;
    ctx.beginPath();
    ctx.arc(pulse.originX, pulse.originY, Math.max(20, pulse.radius - pulse.bandWidth * 0.14), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawProtoPlanetaryDisk(
  ctx: CanvasRenderingContext2D,
  phen: SectorPhenomenonData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
): void {
  const innerR = phen.innerRadius;
  const outerR = phen.outerRadius;
  const seedPhase = (phen.seed % 1000) * 0.01;
  const spin = worldTime * 0.075;

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // Warm luminous ambient dust annulus
  const diskGrad = ctx.createRadialGradient(0, 0, innerR * 0.85, 0, 0, outerR * 1.06);
  diskGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
  diskGrad.addColorStop(0.14, 'rgba(125, 211, 252, 0.22)');
  diskGrad.addColorStop(0.34, 'rgba(253, 230, 138, 0.24)');
  diskGrad.addColorStop(0.68, 'rgba(245, 158, 11, 0.17)');
  diskGrad.addColorStop(0.92, 'rgba(217, 119, 6, 0.07)');
  diskGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = diskGrad;
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 1.06, 0, Math.PI * 2);
  ctx.fill();

  // Dense swirling logarithmic luminous dust spirals
  ctx.globalCompositeOperation = 'lighter';
  const armCount = 6;
  const segs = 34;
  for (let arm = 0; arm < armCount; arm++) {
    const armOffset = (arm / armCount) * Math.PI * 2 + seedPhase;
    const isHotArm = arm % 2 === 0;
    ctx.beginPath();
    for (let s = 0; s <= segs; s++) {
      const f = s / segs;
      const r = innerR + (outerR - innerR) * f;
      const twist = f * 2.85 + Math.sin(f * Math.PI * 2 + arm) * 0.14;
      const theta = armOffset + twist + spin * (1.28 - f * 0.45);
      const px = Math.cos(theta) * r;
      const py = Math.sin(theta) * r;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = isHotArm
      ? 'rgba(251, 191, 36, 0.18)'
      : 'rgba(125, 211, 252, 0.14)';
    ctx.lineWidth = Math.max(46, (outerR - innerR) * 0.06);
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.strokeStyle = isHotArm
      ? 'rgba(254, 243, 199, 0.24)'
      : 'rgba(224, 242, 254, 0.18)';
    ctx.lineWidth = Math.max(9, 6 / zoom);
    ctx.stroke();
  }

  // Subtle cleared proto-planetary accretion lane rings
  ctx.globalCompositeOperation = 'source-over';
  for (let lane = 1; lane <= 2; lane++) {
    const lr = innerR + (outerR - innerR) * (lane * 0.34);
    ctx.strokeStyle = 'rgba(5, 8, 17, 0.26)';
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.arc(0, 0, lr, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Embedded orbiting rocky planetesimals
  const planetesimals = getProtoPlanetesimals(phen);
  for (let i = 0; i < planetesimals.length; i++) {
    const p = planetesimals[i];
    const angle = p.initialAngle + worldTime * p.orbitSpeed;
    const px = Math.cos(angle) * p.orbitRadius;
    const py = Math.sin(angle) * p.orbitRadius;
    const sz = Math.max(p.size, 2.6 / zoom);

    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(px, py, sz, 0, Math.PI * 2);
    ctx.fill();

    // Heated dust wake glow on larger proto-planetesimals
    if (p.size > 13) {
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.42)';
      ctx.lineWidth = Math.max(1.4, 1.5 / zoom);
      ctx.beginPath();
      ctx.arc(px, py, sz * 1.45, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function drawCosmicPhenomenaLayer(
  ctx: CanvasRenderingContext2D,
  sector: SectorData,
  phenomenaState: SectorPhenomenaState,
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  topEdgeSafeY: number,
  showLabels: boolean,
): void {
  const cullHalfW = cssWidth / (2 * zoom);
  const cullHalfH = cssHeight / (2 * zoom);

  for (const phen of phenomenaState.activePhenomena) {
    const pos = getPhenomenonPosition(phen, sector, worldTime);
    const pad = phen.outerRadius + 400;
    if (
      Math.abs(pos.x - camX) <= cullHalfW + pad &&
      Math.abs(pos.y - camY) <= cullHalfH + pad
    ) {
      if (phen.kind === 'SUPERNOVA_REMNANT') {
        drawSupernovaRemnant(ctx, phen, pos, worldTime, zoom);
      } else if (phen.kind === 'PROTO_PLANETARY_DISK') {
        drawProtoPlanetaryDisk(ctx, phen, pos, worldTime, zoom);
      } else {
        drawMagnetarOrIonStormCore(ctx, phen, pos, worldTime, zoom);
      }

      if (showLabels && !phen.hostStarId) {
        const labelWorldY = pos.y + Math.min(phen.outerRadius * 0.25, 340) + 18 / zoom;
        const screenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
        const screenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
        if (
          !(screenY < topEdgeSafeY && Math.abs(screenX - cssWidth * 0.5) < 160) &&
          !(screenY > cssHeight - 76 && Math.abs(screenX - cssWidth * 0.5) < 150)
        ) {
          ctx.fillStyle = 'rgba(232, 121, 249, 0.82)';
          ctx.font = `500 ${10.5 / zoom}px "IBM Plex Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(phen.name.toUpperCase(), pos.x, labelWorldY);
        }
      }
    }
  }

  // Expanding Magnetar / Ion Storm electromagnetic pulse rings across the sector
  drawEmPulseWaves(ctx, phenomenaState.emPulses, worldTime, zoom);
}

export function drawSolarFlares(
  ctx: CanvasRenderingContext2D,
  flares: SolarFlareEvent[],
  worldTime: number,
  zoom: number,
): void {
  if (flares.length === 0) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (const flare of flares) {
    const r = flare.starRadius;
    const h = flare.maxHeight * (0.35 + 0.65 * flare.intensity);
    const a0 = flare.angle - flare.angularHalfSpan;
    const a1 = flare.angle + flare.angularHalfSpan;
    const midA = flare.angle;

    const x0 = flare.starX + Math.cos(a0) * (r * 0.94);
    const y0 = flare.starY + Math.sin(a0) * (r * 0.94);
    const x1 = flare.starX + Math.cos(a1) * (r * 0.94);
    const y1 = flare.starY + Math.sin(a1) * (r * 0.94);

    const sway = Math.sin(worldTime * 5.2 + flare.angle * 3) * r * 0.14;
    const apexR = r + h * 1.48;
    const c1a = flare.angle - flare.angularHalfSpan * 0.52;
    const c2a = flare.angle + flare.angularHalfSpan * 0.52;
    const cx1 = flare.starX + Math.cos(c1a) * apexR + Math.cos(midA + 1.57) * sway;
    const cy1 = flare.starY + Math.sin(c1a) * apexR + Math.sin(midA + 1.57) * sway;
    const cx2 = flare.starX + Math.cos(c2a) * apexR - Math.cos(midA + 1.57) * sway;
    const cy2 = flare.starY + Math.sin(c2a) * apexR - Math.sin(midA + 1.57) * sway;

    // Outer plasma glow loop
    ctx.globalAlpha = flare.intensity * 0.42;
    ctx.strokeStyle = flare.color;
    ctx.lineWidth = Math.max(24, r * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x1, y1);
    ctx.stroke();

    // Inner incandescent plasma filament
    ctx.globalAlpha = flare.intensity * 0.86;
    ctx.strokeStyle = flare.coreColor;
    ctx.lineWidth = Math.max(6.5, r * 0.048);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x1, y1);
    ctx.stroke();

    // Secondary coronal mass ejection plume bursting from loop crest near peak
    if (flare.intensity > 0.35) {
      const jetReach = r + h * (1.28 + (flare.progress - 0.2) * 0.45);
      const jx0 = flare.starX + Math.cos(midA) * (r + h * 0.72);
      const jy0 = flare.starY + Math.sin(midA) * (r + h * 0.72);
      const jx1 = flare.starX + Math.cos(midA) * jetReach;
      const jy1 = flare.starY + Math.sin(midA) * jetReach;
      const grad = ctx.createLinearGradient(jx0, jy0, jx1, jy1);
      grad.addColorStop(0, flare.coreColor);
      grad.addColorStop(0.5, flare.color);
      grad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.globalAlpha = (flare.intensity - 0.3) * 0.72;
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(12, 10 / zoom);
      ctx.beginPath();
      ctx.moveTo(jx0, jy0);
      ctx.lineTo(jx1, jy1);
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

export function drawEccentricComets(
  ctx: CanvasRenderingContext2D,
  liveComets: LiveCometState[],
  focusPos: Vec2,
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  showOrbitalPaths: boolean,
  showLabels: boolean,
): void {
  if (liveComets.length === 0) return;

  const cullHalfW = cssWidth / (2 * zoom) + 1100;
  const cullHalfH = cssHeight / (2 * zoom) + 1100;

  for (const comet of liveComets) {
    const { data } = comet;
    // Faint dashed elliptical comet orbit path
    if (showOrbitalPaths) {
      const a = data.semiMajorAxis;
      const e = data.eccentricity;
      const b = a * Math.sqrt(Math.max(0.01, 1 - e * e));
      const centerOffset = -a * e;
      const centerX = focusPos.x + Math.cos(data.periapsisAngle) * centerOffset;
      const centerY = focusPos.y + Math.sin(data.periapsisAngle) * centerOffset;

      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(data.periapsisAngle);
      ctx.setLineDash([16 / zoom, 22 / zoom]);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 1.15 / zoom;
      ctx.beginPath();
      ctx.ellipse(0, 0, a, b, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (
      Math.abs(comet.x - camX) > cullHalfW ||
      Math.abs(comet.y - camY) > cullHalfH
    ) {
      continue;
    }

    const r = data.nucleusRadius;
    const tailAngle = Math.atan2(comet.tailDirY, comet.tailDirX);
    const speed = Math.hypot(comet.vx, comet.vy);
    const velLagX = speed > 1 ? -comet.vx / speed : comet.tailDirX;
    const velLagY = speed > 1 ? -comet.vy / speed : comet.tailDirY;
    // Dust tail curves gently between anti-solar direction and trailing orbital path
    const dustDirX = comet.tailDirX * 0.78 + velLagX * 0.22;
    const dustDirY = comet.tailDirY * 0.78 + velLagY * 0.22;
    const dustNorm = Math.hypot(dustDirX, dustDirY) || 1;
    const dustAngle = Math.atan2(dustDirY / dustNorm, dustDirX / dustNorm);
    const bright = 0.52 + comet.perihelionFactor * 0.48;

    ctx.save();
    ctx.translate(comet.x, comet.y);
    ctx.globalCompositeOperation = 'lighter';

    // 1. Broad, slightly curved warm-white Dust Tail
    ctx.save();
    ctx.rotate(dustAngle);
    const dLen = comet.dustTailLength;
    const dustGrad = ctx.createLinearGradient(0, 0, dLen, 0);
    dustGrad.addColorStop(0, `rgba(254, 243, 199, ${(0.58 * bright).toFixed(3)})`);
    dustGrad.addColorStop(0.35, `rgba(224, 242, 254, ${(0.28 * bright).toFixed(3)})`);
    dustGrad.addColorStop(1, 'rgba(224, 242, 254, 0)');
    ctx.fillStyle = dustGrad;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.1);
    ctx.quadraticCurveTo(dLen * 0.5, -r * (2.6 + comet.perihelionFactor * 2.2), dLen, -r * (4.4 + comet.perihelionFactor * 3.8));
    ctx.lineTo(dLen, r * (4.4 + comet.perihelionFactor * 3.8));
    ctx.quadraticCurveTo(dLen * 0.5, r * (2.6 + comet.perihelionFactor * 2.2), 0, r * 1.1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 2. Crisp, straight anti-solar Cyan Ion Tail with animated plasma streak
    ctx.save();
    ctx.rotate(tailAngle);
    const iLen = comet.ionTailLength;
    const ionGrad = ctx.createLinearGradient(0, 0, iLen, 0);
    ionGrad.addColorStop(0, `rgba(224, 242, 254, ${(0.88 * bright).toFixed(3)})`);
    ionGrad.addColorStop(0.24, `rgba(56, 189, 248, ${(0.56 * bright).toFixed(3)})`);
    ionGrad.addColorStop(0.68, `rgba(14, 165, 233, ${(0.18 * bright).toFixed(3)})`);
    ionGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = ionGrad;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.lineTo(iLen, -r * (1.8 + comet.perihelionFactor * 1.5));
    ctx.lineTo(iLen, r * (1.8 + comet.perihelionFactor * 1.5));
    ctx.lineTo(0, r * 0.72);
    ctx.closePath();
    ctx.fill();

    // Central high-energy ion streamer
    const wave = Math.sin(worldTime * 4.8 + data.seed) * r * 0.35;
    ctx.strokeStyle = `rgba(186, 230, 253, ${(0.62 * bright).toFixed(3)})`;
    ctx.lineWidth = Math.max(2.2, 2.2 / zoom);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(iLen * 0.45, wave, iLen * 0.86, -wave * 0.6);
    ctx.stroke();
    ctx.restore();

    // 3. Glowing Coma Envelope
    const comaR = r * (3.1 + comet.perihelionFactor * 2.1);
    const comaGrad = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, comaR);
    comaGrad.addColorStop(0, '#FFFFFF');
    comaGrad.addColorStop(0.26, `rgba(186, 230, 253, ${(0.82 * bright).toFixed(3)})`);
    comaGrad.addColorStop(0.58, `rgba(56, 189, 248, ${(0.28 * bright).toFixed(3)})`);
    comaGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = comaGrad;
    ctx.beginPath();
    ctx.arc(0, 0, comaR, 0, Math.PI * 2);
    ctx.fill();

    // 4. Frosted Icy Nucleus (Nano Banana top-down sprite with crisp vector fallback)
    preloadAllCometSprites();
    ctx.globalCompositeOperation = 'source-over';
    const nucleusSprite = getCometSprite(data.seed);
    if (nucleusSprite) {
      const spanPx = Math.max(r * 2.4, 7.5 / zoom);
      const drawW =
        nucleusSprite.aspectRatio >= 1
          ? spanPx
          : spanPx * nucleusSprite.aspectRatio;
      const drawH =
        nucleusSprite.aspectRatio >= 1
          ? spanPx * nucleusSprite.heightToWidth
          : spanPx;
      ctx.save();
      ctx.rotate(data.seed * 0.017 + worldTime * 0.24);
      ctx.drawImage(
        nucleusSprite.canvas,
        -drawW * 0.5,
        -drawH * 0.5,
        drawW,
        drawH,
      );
      ctx.restore();
    } else {
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(r * 0.78, 3.2 / zoom), 0, Math.PI * 2);
      ctx.fill();
    }

    // Label
    if (showLabels) {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.84)';
      ctx.font = `500 ${10 / zoom}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(data.name.toUpperCase(), 0, comaR * 0.75 + 8 / zoom);
    }

    ctx.restore();
  }
}
