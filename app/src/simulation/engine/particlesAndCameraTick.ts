import type {
  ExhaustParticle,
  HexDirection,
  SectorData,
  ShipSpec,
  UniverseState,
} from '../../types/universe';
import { getPlanetPosition, getStarPosition } from '../orbitalMath';
import { normalizeAngleDiff } from '../mining';

export const MAX_PARTICLES = 72;

/**
 * Computes a smooth camera zoom multiplier (0.64 .. 1.0) when the ship approaches
 * large stars, black holes, or giant/ringed planets so their full silhouette and
 * corona/rings remain framed comfortably inside the viewport.
 */
export function computeCelestialProximityZoomScale(
  shipX: number,
  shipY: number,
  sector: SectorData,
  worldTime: number,
): number {
  let minScale = 1.0;

  for (let i = 0; i < sector.stars.length; i++) {
    const star = sector.stars[i];
    if (star.radius < 180 && star.objectKind !== 'BLACK_HOLE') continue;
    const pos = getStarPosition(star, worldTime);
    const dist = Math.hypot(shipX - pos.x, shipY - pos.y);
    const outerR = star.radius * 5.2;
    if (dist >= outerR) continue;
    const innerR = star.radius * 1.45;
    const raw = Math.max(
      0,
      Math.min(1, 1 - (dist - innerR) / Math.max(1, outerR - innerR)),
    );
    const smooth = raw * raw * (3 - 2 * raw);
    // Bigger stars (M-dwarf -> O-supergiant) ease camera out further so corona & horizon breathe
    const sizeNorm = Math.max(0, Math.min(1, (star.radius - 220) / 580));
    const maxPullOut = 0.16 + sizeNorm * 0.2;
    const scale = 1 - smooth * maxPullOut;
    if (scale < minScale) minScale = scale;
  }

  for (let i = 0; i < sector.planets.length; i++) {
    const planet = sector.planets[i];
    const isGiant =
      planet.category === 'GAS_GIANT' || planet.category === 'ICE_GIANT';
    if (!isGiant && planet.radius < 145) continue;
    const pos = getPlanetPosition(planet, worldTime);
    const dist = Math.hypot(shipX - pos.x, shipY - pos.y);
    const ringBonus = planet.hasRings ? 1.25 : 1.0;
    const outerR = planet.radius * 5.2 * ringBonus;
    if (dist >= outerR) continue;
    const innerR = planet.radius * 1.55;
    const raw = Math.max(
      0,
      Math.min(1, 1 - (dist - innerR) / Math.max(1, outerR - innerR)),
    );
    const smooth = raw * raw * (3 - 2 * raw);
    const sizeNorm = Math.max(0, Math.min(1, (planet.radius - 145) / 109));
    const maxPullOut = 0.12 + sizeNorm * 0.08 + (planet.hasRings ? 0.05 : 0);
    const scale = 1 - smooth * maxPullOut;
    if (scale < minScale) minScale = scale;
  }

  return Math.max(0.64, Math.min(1.0, minScale));
}

export interface ParticlesAndCameraTickParams {
  state: UniverseState;
  dt: number;
  worldTime: number;
  currentSectorRef: SectorData;
  activeSpec: ShipSpec;
  isDocked: boolean;
  cruiseActive: boolean;
  inputMag: number;
  ix: number;
  iy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  angle: number;
}

export interface ParticlesAndCameraTickResult {
  thrustLevel: number;
  warpFlashAlpha: number;
  warpFlashDirection: HexDirection | null;
  warpFlashBlocked: boolean;
  cameraZoom: number;
  particles: ExhaustParticle[];
  particleAccumulator: number;
  angularVelocity: number;
  brakingIntensity: number;
}

export function stepParticlesAndCamera(
  params: ParticlesAndCameraTickParams,
): ParticlesAndCameraTickResult {
  const {
    state,
    dt,
    worldTime,
    currentSectorRef,
    activeSpec,
    isDocked,
    cruiseActive,
    inputMag,
    ix,
    iy,
    x,
    y,
    vx,
    vy,
    speed,
    angle,
  } = params;

  // Smooth thrust visual level (0 while docked)
  const targetThrust = isDocked ? 0 : inputMag;
  const thrustLevel =
    state.ship.thrustLevel +
    (targetThrust - state.ship.thrustLevel) * Math.min(1, dt * 14);

  // Decay ceremonial sector warp burst (~0.65s duration for radial streaks & FOV pull/snap)
  let warpFlashAlpha = Math.max(0, state.warpFlashAlpha - dt * 1.55);
  let warpFlashDirection = state.warpFlashDirection;
  const warpFlashBlocked = state.warpFlashBlocked;
  if (warpFlashAlpha <= 0.001) {
    warpFlashAlpha = 0;
    warpFlashDirection = null;
  }

  // Pronounced smooth Cruise Zoom-Out scaled dynamically to the active hull's speed envelope
  const cruiseSpeedRatio = Math.min(
    1,
    speed / Math.max(1, activeSpec.cruiseMaxSpeed),
  );
  const maneuverSpeedRatio = Math.min(
    1,
    speed / Math.max(1, activeSpec.maneuverMaxSpeed),
  );
  const cruiseZoomFloor =
    activeSpec.hullType === 'HEAVY_CRUISER'
      ? 0.48
      : activeSpec.hullType === 'AEGIS_CARTOGRAPHER' ||
          activeSpec.hullType === 'TITAN_HAULER'
        ? 0.5
        : activeSpec.hullType === 'MERIDIAN_CORVETTE'
          ? 0.51
          : 0.54;
  const baseTargetZoom = cruiseActive
    ? 0.68 - cruiseSpeedRatio * (0.68 - cruiseZoomFloor)
    : 1.0 - maneuverSpeedRatio * 0.06;
  const proximityZoomScale = computeCelestialProximityZoomScale(
    x,
    y,
    currentSectorRef,
    worldTime,
  );
  const targetZoom = Math.max(0.42, baseTargetZoom * proximityZoomScale);
  const zoomRate = cruiseActive ? 2.4 : 2.8;
  const cameraZoom =
    state.cameraZoom +
    (targetZoom - state.cameraZoom) * Math.min(1, dt * zoomRate);

  // Update exhaust, RCS, and hull-damage particles (deterministic turbulence using worldTime)
  let particles: ExhaustParticle[] = [];
  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    const nextLife = p.life - dt;
    if (nextLife > 0) {
      const dragRate =
        p.kind === 'SMOKE' ? 0.9 : p.kind === 'RCS' ? 3.2 : 1.8;
      particles.push({
        x: p.x + p.vx * dt,
        y: p.y + p.vy * dt,
        vx: p.vx * Math.exp(-dragRate * dt),
        vy: p.vy * Math.exp(-dragRate * dt),
        life: nextLife,
        maxLife: p.maxLife,
        size: p.size,
        cruise: p.cruise,
        tint: p.tint,
        ...(p.kind ? { kind: p.kind } : {}),
      });
    }
  }

  // Compute angular velocity & retro-braking intensity for cold-gas RCS puffs
  const angularVelocity =
    !isDocked && dt > 0
      ? normalizeAngleDiff(angle, state.ship.angle) / dt
      : 0;
  let brakingIntensity = 0;
  if (!isDocked && dt > 0 && state.ship.speed > 45) {
    const speedDropRate = (state.ship.speed - speed) / dt;
    const reverseThrustDot =
      inputMag > 0.15
        ? (ix * state.ship.vx + iy * state.ship.vy) /
          Math.max(1, state.ship.speed)
        : 0;
    const decelSignal = Math.max(0, (speedDropRate - 90) / 420);
    const reverseSignal =
      reverseThrustDot < -0.25
        ? Math.min(1, (-reverseThrustDot - 0.25) / 0.65)
        : 0;
    brakingIntensity = Math.max(
      0,
      Math.min(1, Math.max(decelSignal, reverseSignal)),
    );
  }

  let particleAccumulator = state.particleAccumulator;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  if (thrustLevel > 0.12 && dt > 0) {
    const ports = activeSpec.thrusterPorts;
    const portCount = Math.max(1, ports.length);
    const spawnRate = (cruiseActive ? 42 : 26) * (0.75 + portCount * 0.25);
    particleAccumulator += dt * spawnRate * thrustLevel;
    const particleTint: 'CYAN' | 'AMBER' | 'EMERALD' =
      activeSpec.plumeStyle === 'EMERALD_TRIPLE' ||
      activeSpec.plumeStyle === 'EMERALD_TWIN'
        ? 'EMERALD'
        : cruiseActive || activeSpec.plumeStyle === 'CYAN_TWIN'
          ? 'CYAN'
          : 'AMBER';
    while (particleAccumulator >= 1) {
      particleAccumulator -= 1;
      const port = ports[particles.length % portCount];
      const px = x + cosA * port.x - sinA * port.y;
      const py = y + sinA * port.x + cosA * port.y;
      const jitter = Math.sin(worldTime * 97.3 + particles.length * 1.7) * 0.18;
      const exhaustSpeed =
        (cruiseActive ? 430 : 220) *
        port.lengthScale *
        (0.8 + thrustLevel * 0.4);
      const backAngle = angle + Math.PI + jitter;
      const maxLife = cruiseActive ? 0.5 : 0.34;
      particles.push({
        x: px,
        y: py,
        vx: vx * 0.25 + Math.cos(backAngle) * exhaustSpeed,
        vy: vy * 0.25 + Math.sin(backAngle) * exhaustSpeed,
        life: maxLife,
        maxLife,
        size: (cruiseActive ? 5.0 : 3.4) * port.widthScale,
        cruise: cruiseActive,
        tint: particleTint,
        kind: 'EXHAUST',
      });
      if (particles.length > MAX_PARTICLES) {
        particles = particles.slice(particles.length - MAX_PARTICLES);
      }
    }
  } else {
    particleAccumulator = 0;
  }

  // Cold-gas RCS thruster puffs on bow/flanks when turning sharply or retro-braking
  if (!isDocked && dt > 0) {
    const rcsRadius = activeSpec.collisionRadius;
    const absTurn = Math.abs(angularVelocity);
    if (absTurn > 1.8 && Math.sin(worldTime * 54) > 0.35) {
      const turnDir = Math.sign(angularVelocity);
      const bowX = rcsRadius * 0.72;
      const bowY = -turnDir * rcsRadius * 0.52;
      const jetAngle =
        angle + -turnDir * Math.PI * 0.5 + Math.sin(worldTime * 81) * 0.14;
      const rcsSpeed = 115 + Math.min(90, absTurn * 16);
      particles.push({
        x: x + cosA * bowX - sinA * bowY,
        y: y + sinA * bowX + cosA * bowY,
        vx: vx * 0.45 + Math.cos(jetAngle) * rcsSpeed,
        vy: vy * 0.45 + Math.sin(jetAngle) * rcsSpeed,
        life: 0.22,
        maxLife: 0.22,
        size: 2.3,
        cruise: false,
        kind: 'RCS',
      });
    }
    if (brakingIntensity > 0.28 && Math.sin(worldTime * 48 + 1.1) > 0.3) {
      const side = Math.sin(worldTime * 73) >= 0 ? 1 : -1;
      const bowX = rcsRadius * 0.78;
      const bowY = side * rcsRadius * 0.45;
      const jetAngle = angle + side * 0.28 + Math.sin(worldTime * 67) * 0.1;
      const rcsSpeed = 135 + brakingIntensity * 95;
      particles.push({
        x: x + cosA * bowX - sinA * bowY,
        y: y + sinA * bowX + cosA * bowY,
        vx: vx * 0.4 + Math.cos(jetAngle) * rcsSpeed,
        vy: vy * 0.4 + Math.sin(jetAngle) * rcsSpeed,
        life: 0.24,
        maxLife: 0.24,
        size: 2.5,
        cruise: false,
        kind: 'RCS',
      });
    }
  }

  // Visible hull damage venting smoke wisps & electrical sparks when hull < 50% / 25%
  const hullRatio = state.ship.hull / Math.max(1, state.ship.maxHull);
  if (hullRatio < 0.5 && dt > 0) {
    const critical = hullRatio < 0.25;
    const damageRadius = activeSpec.collisionRadius * 0.58;
    const smokeGate = critical ? 0.18 : 0.58;
    if (Math.sin(worldTime * (critical ? 39 : 23) + 0.7) > smokeGate) {
      const offsetX = Math.sin(worldTime * 19.3) * damageRadius * 0.7;
      const offsetY = Math.cos(worldTime * 27.1) * damageRadius * 0.65;
      const sx = x + cosA * offsetX - sinA * offsetY;
      const sy = y + sinA * offsetX + cosA * offsetY;
      const driftAngle = angle + Math.PI + Math.sin(worldTime * 31.7) * 0.85;
      const driftSpeed = 35 + (critical ? 35 : 18);
      particles.push({
        x: sx,
        y: sy,
        vx: vx * 0.3 + Math.cos(driftAngle) * driftSpeed,
        vy: vy * 0.3 + Math.sin(driftAngle) * driftSpeed,
        life: critical ? 0.78 : 0.62,
        maxLife: critical ? 0.78 : 0.62,
        size: critical ? 5.6 : 4.2,
        cruise: false,
        kind: 'SMOKE',
      });
    }
    const sparkGate = critical ? 0.45 : 0.78;
    if (Math.sin(worldTime * (critical ? 71 : 41) + 2.1) > sparkGate) {
      const offsetX = Math.cos(worldTime * 43.7) * damageRadius * 0.75;
      const offsetY = Math.sin(worldTime * 53.3) * damageRadius * 0.7;
      const sx = x + cosA * offsetX - sinA * offsetY;
      const sy = y + sinA * offsetX + cosA * offsetY;
      const sparkAngle = Math.sin(worldTime * 97.1) * Math.PI;
      const sparkSpeed = 95 + Math.abs(Math.cos(worldTime * 61.3)) * 120;
      particles.push({
        x: sx,
        y: sy,
        vx: vx * 0.5 + Math.cos(sparkAngle) * sparkSpeed,
        vy: vy * 0.5 + Math.sin(sparkAngle) * sparkSpeed,
        life: 0.28,
        maxLife: 0.28,
        size: critical ? 2.4 : 1.9,
        cruise: false,
        kind: 'SPARK',
      });
    }
    if (particles.length > MAX_PARTICLES) {
      particles = particles.slice(particles.length - MAX_PARTICLES);
    }
  }

  return {
    thrustLevel,
    warpFlashAlpha,
    warpFlashDirection,
    warpFlashBlocked,
    cameraZoom,
    particles,
    particleAccumulator,
    angularVelocity,
    brakingIntensity,
  };
}
