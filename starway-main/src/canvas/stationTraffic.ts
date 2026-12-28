import type {
  StationVisitorPhase,
  UniverseState,
  Vec2,
} from '../types/universe';
import { getCurrentSector } from '../simulation/engine';
import { getShipSpec } from '../simulation/ships';
import {
  drawHullVectorGeometry,
  drawNavigationStrobes,
  drawThrusterPlumeAtPort,
  resolveSectorStarRimRgb,
} from './ship';

const VISITOR_LABEL_MAX_RANGE = 1350;
const VISITOR_SUBLABEL_RANGE = 760;

function formatVisitorPhaseHint(phase: StationVisitorPhase): string {
  switch (phase) {
    case 'INBOUND_CRUISE':
      return 'APPROACH';
    case 'HOLDING':
      return 'HOLDING';
    case 'DEPARTURE_CLEARANCE':
      return 'UNDOCKING';
    case 'OUTBOUND_CRUISE':
      return 'DEPARTING';
  }
}

/**
 * Renders ephemeral ambient civilian visitors arriving at, holding near, and departing from
 * the player's station in world space using the existing procedural hull silhouettes/sprites,
 * multi-port thruster plumes, navigation strobes, and subtle nearby neutral transponder labels.
 */
export function drawStationTrafficLayer(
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
  const traffic = state.stationTraffic;
  if (!traffic || traffic.visitors.length === 0) return;

  const sector = getCurrentSector(state);
  if (traffic.sectorKey !== sector.key) return;

  const starRgb = resolveSectorStarRimRgb(sector.stars[0]);
  const worldTime = state.worldTime;
  const halfViewW = cssWidth * 0.5 / Math.max(0.1, zoom) + 180;
  const halfViewH = cssHeight * 0.5 / Math.max(0.1, zoom) + 180;

  for (const visitor of traffic.visitors) {
    if (
      Math.abs(visitor.x - camX) > halfViewW ||
      Math.abs(visitor.y - camY) > halfViewH
    ) {
      continue;
    }

    const spec = getShipSpec(visitor.hullType);
    const angleToStar = Math.atan2(
      primaryStarPos.y - visitor.y,
      primaryStarPos.x - visitor.x,
    );
    const localStarAngle = angleToStar - visitor.angle;

    ctx.save();
    ctx.translate(visitor.x, visitor.y);
    ctx.rotate(visitor.angle);

    // Subtle cruise bow-wave shimmer during high-speed inbound/outbound Cruise burns
    const speed = Math.hypot(visitor.vx, visitor.vy);
    if (visitor.cruiseActive && speed > 620) {
      const ratio = Math.min(1, (speed - 620) / 720);
      const bowR = spec.collisionRadius + 11;
      const isEmerald =
        spec.plumeStyle === 'EMERALD_TWIN' ||
        spec.plumeStyle === 'EMERALD_TRIPLE';
      const rgb = isEmerald ? '74, 222, 128' : '148, 215, 252';
      ctx.save();
      ctx.strokeStyle = `rgba(${rgb}, ${(ratio * 0.34).toFixed(3)})`;
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(6, 0, bowR, -0.68, 0.68);
      ctx.stroke();
      ctx.restore();
    }

    // Hull-matched multi-port thruster plumes (idle during HOLDING)
    if (visitor.thrustLevel > 0.04) {
      const baseLen = (visitor.cruiseActive ? 48 : 24) * visitor.thrustLevel;
      const baseWidth = visitor.cruiseActive ? 6.4 : 4.4;
      const plumeTone: 'CYAN' | 'AMBER' | 'EMERALD' =
        spec.plumeStyle === 'EMERALD_TRIPLE' ||
        spec.plumeStyle === 'EMERALD_TWIN'
          ? 'EMERALD'
          : visitor.cruiseActive || spec.plumeStyle === 'CYAN_TWIN'
            ? 'CYAN'
            : 'AMBER';

      spec.thrusterPorts.forEach((port, idx) => {
        const flicker = 0.88 + Math.sin(worldTime * 64 + idx * 2.1 + visitor.navLightPhase) * 0.12;
        const len = baseLen * port.lengthScale * flicker + 6;
        const halfW = baseWidth * port.widthScale;
        drawThrusterPlumeAtPort(ctx, port.x, port.y, len, halfW, plumeTone);
      });
    }

    // Procedural hull silhouette / painted liveried sprite with sector star-side lighting
    drawHullVectorGeometry(
      ctx,
      spec,
      visitor.cruiseActive,
      worldTime,
      visitor.liveryId,
      localStarAngle,
      starRgb,
    );

    // Wingtip & stern navigation strobes (especially visible while holding at berth)
    drawNavigationStrobes(
      ctx,
      spec.hullType,
      1.0,
      worldTime + visitor.navLightPhase,
    );

    // Soft neutral transponder beacon pulse when holding at station berth
    if (visitor.phase === 'HOLDING') {
      const pulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(worldTime * 2.2 + visitor.navLightPhase), 2);
      const glowR = 5.5 + pulse * 3.5;
      const g = ctx.createRadialGradient(0, 0, 0.5, 0, 0, glowR);
      g.addColorStop(0, `rgba(226, 232, 240, ${(0.55 * pulse).toFixed(3)})`);
      g.addColorStop(0.5, `rgba(148, 163, 184, ${(0.22 * pulse).toFixed(3)})`);
      g.addColorStop(1, 'rgba(148, 163, 184, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Subtle neutral transponder label when nearby (non-cluttering, distance-faded)
    if (showFlightLabels) {
      const distToPlayer = Math.hypot(
        visitor.x - state.ship.x,
        visitor.y - state.ship.y,
      );
      if (distToPlayer <= VISITOR_LABEL_MAX_RANGE) {
        const proximityAlpha = Math.max(
          0,
          Math.min(
            1,
            1 - (distToPlayer - VISITOR_SUBLABEL_RANGE) /
              Math.max(1, VISITOR_LABEL_MAX_RANGE - VISITOR_SUBLABEL_RANGE),
          ),
        );
        const labelAlpha = 0.22 + proximityAlpha * 0.56;
        const invZoom = 1 / Math.max(0.45, zoom);
        const labelOffsetY = spec.collisionRadius + 16 * invZoom;

        ctx.save();
        ctx.translate(visitor.x, visitor.y + labelOffsetY);
        ctx.scale(invZoom, invZoom);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = `rgba(203, 213, 225, ${labelAlpha.toFixed(3)})`;
        ctx.fillText(visitor.callsign, 0, 0);

        if (distToPlayer <= VISITOR_SUBLABEL_RANGE) {
          const subAlpha = labelAlpha * 0.72;
          ctx.font = '500 8px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillStyle = `rgba(148, 163, 184, ${subAlpha.toFixed(3)})`;
          ctx.fillText(formatVisitorPhaseHint(visitor.phase), 0, 10.5);
        }
        ctx.restore();
      }
    }
  }
}
