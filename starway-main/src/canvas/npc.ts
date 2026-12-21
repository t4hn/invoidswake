import {
  getShipSprite,
  SHIP_SPRITE_DRAW_WIDTH,
} from '../assets/shipSprites';
import { FREE_TRADER_HAIL_RANGE } from '../simulation/freeTraders';
import { FreeTraderVessel } from '../types/universe';

export function drawFreeTraders(
  ctx: CanvasRenderingContext2D,
  traders: readonly FreeTraderVessel[],
  currentGridX: number,
  currentGridY: number,
  playerX: number,
  playerY: number,
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  showFlightLabels: boolean,
): void {
  const halfW = cssWidth * 0.5;
  const halfH = cssHeight * 0.5;

  for (const trader of traders) {
    if (trader.gridX !== currentGridX || trader.gridY !== currentGridY) {
      continue;
    }

    const sx = (trader.x - camX) * zoom + halfW;
    const sy = (trader.y - camY) * zoom + halfH;
    const margin = 140;
    if (
      sx < -margin ||
      sx > cssWidth + margin ||
      sy < -margin ||
      sy > cssHeight + margin
    ) {
      continue;
    }

    const distToPlayer = Math.hypot(trader.x - playerX, trader.y - playerY);
    const inHailRange = distToPlayer <= FREE_TRADER_HAIL_RANGE;
    const pulse = 0.5 + 0.5 * Math.sin(worldTime * 3.2);

    ctx.save();
    ctx.translate(sx, sy);

    // Subtle transponder / hail-range ring
    const haloRadius = Math.max(22, (trader.hullType === 'TITAN_HAULER' ? 46 : 36) * zoom);
    ctx.strokeStyle = inHailRange
      ? `rgba(16, 185, 129, ${0.45 + pulse * 0.35})`
      : `rgba(245, 158, 11, ${0.28 + pulse * 0.2})`;
    ctx.lineWidth = inHailRange ? 1.6 : 1.1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw vessel sprite rotated to heading
    ctx.save();
    ctx.rotate(trader.angle);

    // Subtle thruster glow when moving
    const speed = Math.hypot(trader.vx, trader.vy);
    if (speed > 15) {
      const plumeLen = Math.min(28, (speed / 20) * zoom);
      const grad = ctx.createLinearGradient(-16 * zoom, 0, -16 * zoom - plumeLen, 0);
      grad.addColorStop(0, 'rgba(251, 191, 36, 0.85)');
      grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-14 * zoom, -5 * zoom);
      ctx.lineTo(-14 * zoom - plumeLen, 0);
      ctx.lineTo(-14 * zoom, 5 * zoom);
      ctx.closePath();
      ctx.fill();
    }

    const sprite = getShipSprite(trader.hullType, 'FOUNDRY_HAZARD');
    const drawWidth = (SHIP_SPRITE_DRAW_WIDTH[trader.hullType] ?? 44) * zoom;
    if (sprite) {
      const drawHeight = drawWidth * sprite.heightToWidth;
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(
        sprite.canvas,
        -drawWidth * 0.5,
        -drawHeight * 0.5,
        drawWidth,
        drawHeight,
      );
    } else {
      // Clean fallback hull silhouette
      ctx.fillStyle = trader.accentColor;
      ctx.beginPath();
      ctx.moveTo(drawWidth * 0.5, 0);
      ctx.lineTo(-drawWidth * 0.4, -drawWidth * 0.34);
      ctx.lineTo(-drawWidth * 0.25, 0);
      ctx.lineTo(-drawWidth * 0.4, drawWidth * 0.34);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // World-space transponder label
    if (showFlightLabels || inHailRange) {
      const labelY = haloRadius + 14;
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = inHailRange ? '#6EE7B7' : '#FCD34D';
      ctx.fillText(
        `${trader.callsign} · FREE TRADER`,
        0,
        labelY,
      );
      if (inHailRange) {
        ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = 'rgba(167, 243, 208, 0.85)';
        ctx.fillText('IN HAIL RANGE', 0, labelY + 12);
      }
    }

    ctx.restore();
  }
}
