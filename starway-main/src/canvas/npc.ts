import {
  getShipSprite,
  SHIP_SPRITE_DRAW_WIDTH,
} from '../assets/shipSprites';
import { FREE_TRADER_HAIL_RANGE } from '../simulation/freeTraders';
import {
  getNpcOutpostPosition,
  NPC_OUTPOST_HAIL_RANGE,
} from '../simulation/npcFactions';
import {
  FreeTraderVessel,
  LocalSystemVessel,
  NpcFaction,
  SectorData,
} from '../types/universe';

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

    const dxPlayer = trader.x - playerX;
    const dyPlayer = trader.y - playerY;
    const inHailRange =
      dxPlayer * dxPlayer + dyPlayer * dyPlayer <=
      FREE_TRADER_HAIL_RANGE * FREE_TRADER_HAIL_RANGE;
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

export function drawNpcFactionOutpost(
  ctx: CanvasRenderingContext2D,
  faction: NpcFaction,
  sector: SectorData,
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
  const pos = getNpcOutpostPosition(faction, sector, worldTime);
  const sx = (pos.x - camX) * zoom + cssWidth * 0.5;
  const sy = (pos.y - camY) * zoom + cssHeight * 0.5;
  const margin = 220;
  if (
    sx < -margin ||
    sx > cssWidth + margin ||
    sy < -margin ||
    sy > cssHeight + margin
  ) {
    return;
  }

  const dxPlayer = pos.x - playerX;
  const dyPlayer = pos.y - playerY;
  const inHailRange =
    dxPlayer * dxPlayer + dyPlayer * dyPlayer <=
    NPC_OUTPOST_HAIL_RANGE * NPC_OUTPOST_HAIL_RANGE;
  const pulse = 0.5 + 0.5 * Math.sin(worldTime * 2.6);
  const stationR = Math.max(12, faction.outpost.stationRadius * zoom);
  const hailR = Math.max(stationR + 14, NPC_OUTPOST_HAIL_RANGE * zoom);

  ctx.save();
  ctx.translate(sx, sy);

  // Hail / docking perimeter ring
  ctx.strokeStyle = inHailRange
    ? `rgba(${faction.colorRgb}, ${0.58 + pulse * 0.32})`
    : `rgba(${faction.colorRgb}, ${0.22 + pulse * 0.14})`;
  ctx.lineWidth = inHailRange ? 1.8 : 1.1;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, hailR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Soft ambient glow
  const glow = ctx.createRadialGradient(0, 0, stationR * 0.2, 0, 0, stationR * 2.2);
  glow.addColorStop(0, `rgba(${faction.colorRgb}, 0.35)`);
  glow.addColorStop(1, `rgba(${faction.colorRgb}, 0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, stationR * 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Rudimentary octagonal frontier station silhouette
  ctx.save();
  ctx.rotate(worldTime * 0.08);
  ctx.beginPath();
  const sides = 6;
  for (let i = 0; i < sides; i++) {
    const a = (i * Math.PI * 2) / sides;
    const vx = Math.cos(a) * stationR;
    const vy = Math.sin(a) * stationR;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.fillStyle = '#0E1729';
  ctx.fill();
  ctx.strokeStyle = faction.colorHex;
  ctx.lineWidth = Math.max(1.5, 2.2 * zoom);
  ctx.stroke();

  // Cross-truss arms & central beacon core
  ctx.strokeStyle = `rgba(${faction.colorRgb}, 0.65)`;
  ctx.lineWidth = Math.max(1.2, 1.8 * zoom);
  ctx.beginPath();
  ctx.moveTo(-stationR * 0.72, 0);
  ctx.lineTo(stationR * 0.72, 0);
  ctx.moveTo(0, -stationR * 0.72);
  ctx.lineTo(0, stationR * 0.72);
  ctx.stroke();

  ctx.fillStyle = faction.colorHex;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(3.5, stationR * 0.24), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Transponder label
  if (showFlightLabels || inHailRange) {
    const labelY = stationR + 18;
    ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = faction.colorHex;
    ctx.fillText(faction.outpost.stationName.toUpperCase(), 0, labelY);
    ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.fillText(
      inHailRange ? `${faction.name} · IN HAIL RANGE` : faction.name,
      0,
      labelY + 13,
    );
  }

  ctx.restore();
}

export function drawLocalSystemVessels(
  ctx: CanvasRenderingContext2D,
  vessels: readonly LocalSystemVessel[],
  currentGridX: number,
  currentGridY: number,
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

  for (const v of vessels) {
    if (v.sectorQ !== currentGridX || v.sectorR !== currentGridY) continue;
    if (v.activity === 'BUILDING') continue;

    const sx = (v.x - camX) * zoom + halfW;
    const sy = (v.y - camY) * zoom + halfH;
    const margin = 160;
    if (
      sx < -margin ||
      sx > cssWidth + margin ||
      sy < -margin ||
      sy > cssHeight + margin
    ) {
      continue;
    }

    // Active mining beam (for MINER)
    if (v.role === 'MINER' && v.effectActive) {
      const bx = (v.beamTargetX - camX) * zoom + halfW;
      const by = (v.beamTargetY - camY) * zoom + halfH;
      const flicker = 0.65 + 0.35 * Math.sin(worldTime * 22);
      ctx.save();
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.42 * flicker})`;
      ctx.lineWidth = Math.max(2.5, 5 * zoom);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.strokeStyle = `rgba(254, 243, 199, ${0.9 * flicker})`;
      ctx.lineWidth = Math.max(1, 1.8 * zoom);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.fillStyle = `rgba(251, 191, 36, ${0.75 * flicker})`;
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(3, 6 * zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Active survey pulse ring (for SURVEYOR)
    if (v.role === 'SURVEYOR' && v.effectActive) {
      const phase = (worldTime * 0.75) % 1;
      const ringR = (18 + phase * 110) * zoom;
      ctx.save();
      ctx.strokeStyle = v.accentColor;
      ctx.globalAlpha = Math.max(0, (1 - phase) * 0.55);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(sx, sy);

    // Draw vessel sprite (compact scale for local autonomous utility ships)
    ctx.save();
    ctx.rotate(v.angle);
    const speed = Math.hypot(v.vx, v.vy);
    if (speed > 12) {
      const plumeLen = Math.min(20, (speed / 22) * zoom);
      const grad = ctx.createLinearGradient(-12 * zoom, 0, -12 * zoom - plumeLen, 0);
      grad.addColorStop(0, `${v.accentColor}CC`);
      grad.addColorStop(1, `${v.accentColor}00`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-10 * zoom, -3.5 * zoom);
      ctx.lineTo(-10 * zoom - plumeLen, 0);
      ctx.lineTo(-10 * zoom, 3.5 * zoom);
      ctx.closePath();
      ctx.fill();
    }

    const livery =
      v.liveryId ??
      (v.ownerKind === 'PLAYER' ? 'STANDARD' : 'CARTOGRAPHER_INDIGO');
    const sprite = getShipSprite(v.hullType, livery);
    const drawWidth = (SHIP_SPRITE_DRAW_WIDTH[v.hullType] ?? 38) * 0.76 * zoom;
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
      ctx.fillStyle = v.accentColor;
      ctx.beginPath();
      ctx.moveTo(drawWidth * 0.5, 0);
      ctx.lineTo(-drawWidth * 0.4, -drawWidth * 0.34);
      ctx.lineTo(-drawWidth * 0.4, drawWidth * 0.34);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    if (showFlightLabels) {
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = v.accentColor;
      ctx.fillText(v.name.toUpperCase(), 0, Math.max(14, 22 * zoom));
    }

    ctx.restore();
  }
}
