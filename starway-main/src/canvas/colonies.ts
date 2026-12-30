import type {
  ColonySupplyShuttle,
  PlanetaryColony,
  UniverseState,
  Vec2,
} from '../types/universe';
import { getColonyKey, isColonyEstablishing } from '../simulation/colonies';
import { getCurrentSector } from '../simulation/engine';
import { getInventoryItemDef } from '../simulation/inventory';
import { getPlanetPosition } from '../simulation/orbitalMath';
import { hashStringToSeed, SeededRng } from '../simulation/prng';
import { getShipSpec } from '../simulation/ships';
import {
  drawHullVectorGeometry,
  drawNavigationStrobes,
  drawThrusterPlumeAtPort,
  resolveSectorStarRimRgb,
} from './ship';

const SHUTTLE_LABEL_MAX_RANGE = 1600;
const SHUTTLE_SUBLABEL_RANGE = 950;

interface CityLightDot {
  /** Normalized offset inside unit circle [-0.84..0.84]. */
  nx: number;
  ny: number;
  size: number;
  warm: boolean;
  twinklePhase: number;
}

const cityLightCache = new Map<string, CityLightDot[]>();

function getCityLightsForColony(colony: PlanetaryColony): CityLightDot[] {
  const cacheKey = `${colony.id}:t${colony.tier}`;
  const existing = cityLightCache.get(cacheKey);
  if (existing) return existing;

  const rng = new SeededRng(hashStringToSeed(`city-lights:${colony.id}`));
  const clusterCount = colony.tier === 3 ? 7 : colony.tier === 2 ? 4 : 2;
  const dotsPerCluster = colony.tier === 3 ? 11 : colony.tier === 2 ? 6 : 3;
  const dots: CityLightDot[] = [];

  for (let c = 0; c < clusterCount; c++) {
    const angle = rng.range(0, Math.PI * 2);
    const dist = Math.sqrt(rng.next()) * 0.72;
    const cx = Math.cos(angle) * dist;
    const cy = Math.sin(angle) * dist;
    for (let i = 0; i < dotsPerCluster; i++) {
      const spread = i === 0 ? 0 : rng.range(0.02, 0.14);
      const a2 = rng.range(0, Math.PI * 2);
      const nx = cx + Math.cos(a2) * spread;
      const ny = cy + Math.sin(a2) * spread;
      if (nx * nx + ny * ny > 0.86 * 0.86) continue;
      dots.push({
        nx,
        ny,
        size: i === 0 ? rng.range(1.6, 2.5) : rng.range(0.75, 1.5),
        warm: rng.next() < 0.78,
        twinklePhase: rng.range(0, Math.PI * 2),
      });
    }
  }

  cityLightCache.set(cacheKey, dots);
  return dots;
}

/**
 * Draws glowing night-side city lights on colonized habitable planets in the active sector.
 * Scales in density and luminance from Tier I (Landing Hub) through Tier III (Biosphere Metropolis).
 */
export function drawColonyCityLightsLayer(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  primaryStarPos: Vec2,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
): void {
  const colonies = state.planetaryColonies;
  if (!colonies) return;

  const sector = getCurrentSector(state);
  const halfViewW = (cssWidth * 0.5) / Math.max(0.1, zoom) + 260;
  const halfViewH = (cssHeight * 0.5) / Math.max(0.1, zoom) + 260;

  for (const planet of sector.planets) {
    const cKey = getColonyKey(sector.gridX, sector.gridY, planet.id);
    const colony = colonies[cKey];
    if (!colony) continue;

    const pos = getPlanetPosition(planet, state.worldTime);
    if (
      Math.abs(pos.x - camX) > halfViewW + planet.radius ||
      Math.abs(pos.y - camY) > halfViewH + planet.radius
    ) {
      continue;
    }

    const screenRadius = planet.radius * zoom;
    if (screenRadius < 7) continue;

    const starDx = primaryStarPos.x - pos.x;
    const starDy = primaryStarPos.y - pos.y;
    const starDist = Math.hypot(starDx, starDy) || 1;
    // Unit vector pointing toward the star (day side)
    const sunX = starDx / starDist;
    const sunY = starDy / starDist;

    const isEstablishing = isColonyEstablishing(colony);
    if (isEstablishing) {
      const pulse = 0.45 + 0.55 * Math.sin(state.worldTime * 3.2);
      const bx = pos.x - sunX * planet.radius * 0.35;
      const by = pos.y - sunY * planet.radius * 0.35;
      const beaconR = Math.max(3, planet.radius * 0.12) * (0.85 + pulse * 0.35);
      ctx.save();
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, Math.max(1, planet.radius - 1), 0, Math.PI * 2);
      ctx.clip();
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, beaconR * 2.4);
      g.addColorStop(0, `rgba(110, 231, 183, ${(0.95 * pulse).toFixed(3)})`);
      g.addColorStop(0.5, `rgba(56, 189, 248, ${(0.45 * pulse).toFixed(3)})`);
      g.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, beaconR * 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }

    const isThriving = colony.thrivingRemainingSeconds > 0;
    const baseBrightness = isThriving ? 0.92 : 0.48;
    const dots = getCityLightsForColony(colony);

    ctx.save();
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, Math.max(1, planet.radius - 1), 0, Math.PI * 2);
    ctx.clip();

    for (const dot of dots) {
      // Dot product with sun vector: negative = night hemisphere
      const sunDot = dot.nx * sunX + dot.ny * sunY;
      // Smoothly fade lights in across the dusk terminator (sunDot < 0.08)
      if (sunDot > 0.08) continue;
      const nightFactor = Math.min(1, (0.08 - sunDot) / 0.42);
      const twinkle =
        0.84 +
        0.16 * Math.sin(state.worldTime * 1.8 + dot.twinklePhase);
      const alpha = nightFactor * baseBrightness * twinkle;
      if (alpha <= 0.03) continue;

      const wx = pos.x + dot.nx * planet.radius;
      const wy = pos.y + dot.ny * planet.radius;
      const r = Math.max(0.8, (dot.size * planet.radius) / 72);

      // Soft city halo
      const haloR = r * (colony.tier === 3 ? 3.2 : 2.5);
      const glow = ctx.createRadialGradient(wx, wy, 0, wx, wy, haloR);
      if (dot.warm) {
        glow.addColorStop(0, `rgba(255, 226, 154, ${(alpha * 0.95).toFixed(3)})`);
        glow.addColorStop(0.45, `rgba(251, 191, 36, ${(alpha * 0.45).toFixed(3)})`);
        glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
      } else {
        glow.addColorStop(0, `rgba(186, 244, 255, ${(alpha * 0.9).toFixed(3)})`);
        glow.addColorStop(0.45, `rgba(56, 189, 248, ${(alpha * 0.4).toFixed(3)})`);
        glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      }
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(wx, wy, haloR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

function formatShuttleSublabel(shuttle: ColonySupplyShuttle): string {
  if (shuttle.phase === 'TO_PLANET') {
    if (shuttle.carriedCropItemId) {
      const def = getInventoryItemDef(shuttle.carriedCropItemId);
      if (def) return `DELIVERING ${def.name.toUpperCase()}`;
    }
    return 'SUPPLY INBOUND';
  }
  if (shuttle.phase === 'AT_PLANET') {
    return 'UNLOADING AT COLONY';
  }
  if (shuttle.phase === 'TO_STATION') {
    if (shuttle.carriedReturnResourceId && shuttle.carriedReturnQuantity > 0) {
      const def = getInventoryItemDef(shuttle.carriedReturnResourceId);
      if (def) {
        return `RETURNING ${shuttle.carriedReturnQuantity}× ${def.name.toUpperCase()}`;
      }
    }
    return 'RETURNING TO STATION';
  }
  return 'IDLE';
}

/**
 * Renders live Colony Supply Shuttles ferrying Hydroponics crops from the sector's
 * orbital station down to colonized habitable planets and returning biome exports.
 */
export function drawColonyShuttlesLayer(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  primaryStarPos: Vec2,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  showFlightLabels: boolean,
): void {
  const shuttles = state.colonyShuttles;
  if (!shuttles || shuttles.length === 0) return;

  const sector = getCurrentSector(state);
  const starRgb = resolveSectorStarRimRgb(sector.stars[0]);
  const worldTime = state.worldTime;
  const halfViewW = (cssWidth * 0.5) / Math.max(0.1, zoom) + 180;
  const halfViewH = (cssHeight * 0.5) / Math.max(0.1, zoom) + 180;

  for (const shuttle of shuttles) {
    if (shuttle.sectorKey !== sector.key) continue;
    if (
      Math.abs(shuttle.x - camX) > halfViewW ||
      Math.abs(shuttle.y - camY) > halfViewH
    ) {
      continue;
    }

    const spec = getShipSpec(shuttle.hullType);
    const angleToStar = Math.atan2(
      primaryStarPos.y - shuttle.y,
      primaryStarPos.x - shuttle.x,
    );
    const localStarAngle = angleToStar - shuttle.angle;

    ctx.save();
    ctx.translate(shuttle.x, shuttle.y);
    ctx.rotate(shuttle.angle);

    // Thruster plumes while ferrying between station and planet
    if (shuttle.thrustLevel > 0.04) {
      const baseLen = 22 * shuttle.thrustLevel;
      const baseWidth = 4.2;
      const plumeTone: 'CYAN' | 'AMBER' | 'EMERALD' =
        shuttle.phase === 'TO_PLANET' ? 'EMERALD' : 'CYAN';

      spec.thrusterPorts.forEach((port, idx) => {
        const flicker =
          0.88 +
          Math.sin(worldTime * 60 + idx * 2.1 + shuttle.navLightPhase) * 0.12;
        const len = baseLen * port.lengthScale * flicker + 5;
        const halfW = baseWidth * port.widthScale;
        drawThrusterPlumeAtPort(ctx, port.x, port.y, len, halfW, plumeTone);
      });
    }

    drawHullVectorGeometry(
      ctx,
      spec,
      false,
      worldTime,
      shuttle.liveryId,
      localStarAngle,
      starRgb,
    );

    drawNavigationStrobes(
      ctx,
      spec.hullType,
      1.0,
      worldTime + shuttle.navLightPhase,
    );

    // Soft emerald cargo beacon while unloading at colony
    if (shuttle.phase === 'AT_PLANET') {
      const pulse =
        0.4 +
        0.6 *
          Math.pow(0.5 + 0.5 * Math.sin(worldTime * 3.0 + shuttle.navLightPhase), 2);
      const glowR = 7 + pulse * 4;
      const g = ctx.createRadialGradient(0, 0, 0.5, 0, 0, glowR);
      g.addColorStop(0, `rgba(52, 211, 153, ${(0.65 * pulse).toFixed(3)})`);
      g.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    if (showFlightLabels) {
      const distToPlayer = Math.hypot(
        shuttle.x - state.ship.x,
        shuttle.y - state.ship.y,
      );
      if (distToPlayer <= SHUTTLE_LABEL_MAX_RANGE) {
        const alpha = Math.max(
          0,
          Math.min(
            1,
            (SHUTTLE_LABEL_MAX_RANGE - distToPlayer) /
              (SHUTTLE_LABEL_MAX_RANGE * 0.45),
          ),
        );
        const fontSize = Math.max(9.5, Math.min(12.5, 11 / Math.max(0.5, zoom)));
        ctx.save();
        ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const labelY = shuttle.y + spec.collisionRadius + 10 / Math.max(0.4, zoom);
        ctx.fillStyle = `rgba(110, 231, 183, ${(0.92 * alpha).toFixed(3)})`;
        ctx.fillText(shuttle.callsign, shuttle.x, labelY);

        if (distToPlayer <= SHUTTLE_SUBLABEL_RANGE) {
          const subSize = Math.max(8, fontSize * 0.82);
          ctx.font = `500 ${subSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.fillStyle = `rgba(167, 243, 208, ${(0.76 * alpha).toFixed(3)})`;
          ctx.fillText(
            formatShuttleSublabel(shuttle),
            shuttle.x,
            labelY + fontSize + 2,
          );
        }
        ctx.restore();
      }
    }
  }
}
