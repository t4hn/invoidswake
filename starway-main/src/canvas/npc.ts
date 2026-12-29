import {
  getShipSprite,
  SHIP_SPRITE_DRAW_WIDTH,
} from '../assets/shipSprites';
import { getStationSprite } from '../assets/stationSprite';
import { FREE_TRADER_HAIL_RANGE } from '../simulation/freeTraders';
import {
  getNpcOutpostPosition,
  NPC_OUTPOST_HAIL_RANGE,
  NpcSecondaryInfrastructure,
} from '../simulation/npcFactions';
import { getStationSkinSpec } from '../simulation/stationSkins';
import {
  FreeTraderVessel,
  LocalSystemVessel,
  NpcFaction,
  SectorData,
  Vec2,
} from '../types/universe';
import {
  getCachedNpcOutpostSprite,
  resolveNpcOutpostVisual,
} from './npcOutpostSprites';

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
  primaryStarPos: Vec2 = { x: 0, y: 0 },
): void {
  const pos = getNpcOutpostPosition(faction, sector, worldTime);
  const sx = (pos.x - camX) * zoom + cssWidth * 0.5;
  const sy = (pos.y - camY) * zoom + cssHeight * 0.5;
  const margin = 260;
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
  const hailR = Math.max(stationR + 18, NPC_OUTPOST_HAIL_RANGE * zoom);
  const starAngle = Math.atan2(
    primaryStarPos.y - pos.y,
    primaryStarPos.x - pos.x,
  );

  ctx.save();
  ctx.translate(sx, sy);

  // Subtle rotating radar sweep wedge inside the hail perimeter
  ctx.save();
  const sweepAngle = worldTime * 0.55;
  const sweepSpan = 0.55;
  const sweepGrad = ctx.createRadialGradient(0, 0, stationR * 0.4, 0, 0, hailR);
  const sweepAlpha = inHailRange ? 0.14 : 0.06;
  sweepGrad.addColorStop(0, `rgba(${faction.colorRgb}, 0)`);
  sweepGrad.addColorStop(0.75, `rgba(${faction.colorRgb}, ${sweepAlpha})`);
  sweepGrad.addColorStop(1, `rgba(${faction.colorRgb}, ${sweepAlpha * 0.35})`);
  ctx.fillStyle = sweepGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, hailR, sweepAngle - sweepSpan, sweepAngle);
  ctx.closePath();
  ctx.fill();

  // Leading sweep edge line
  ctx.strokeStyle = `rgba(${faction.colorRgb}, ${inHailRange ? 0.36 : 0.16})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(Math.cos(sweepAngle) * stationR * 1.1, Math.sin(sweepAngle) * stationR * 1.1);
  ctx.lineTo(Math.cos(sweepAngle) * hailR, Math.sin(sweepAngle) * hailR);
  ctx.stroke();
  ctx.restore();

  // Expanding comms / hail wave arcs when player is in hail range
  if (inHailRange) {
    for (let w = 0; w < 2; w++) {
      const phase = (worldTime * 0.55 + w * 0.5) % 1;
      const waveR = stationR * 1.15 + phase * (hailR - stationR * 1.15);
      const waveAlpha = (1 - phase) * 0.34;
      ctx.strokeStyle = `rgba(${faction.colorRgb}, ${waveAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, waveR, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Hail / docking perimeter ring
  ctx.strokeStyle = inHailRange
    ? `rgba(${faction.colorRgb}, ${0.58 + pulse * 0.32})`
    : `rgba(${faction.colorRgb}, ${0.22 + pulse * 0.14})`;
  ctx.lineWidth = inHailRange ? 1.8 : 1.1;
  ctx.setLineDash([6, 6]);
  ctx.lineDashOffset = -worldTime * 10;
  ctx.beginPath();
  ctx.arc(0, 0, hailR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Soft ambient glow
  const glow = ctx.createRadialGradient(0, 0, stationR * 0.2, 0, 0, stationR * 2.35);
  glow.addColorStop(0, `rgba(${faction.colorRgb}, 0.32)`);
  glow.addColorStop(0.55, `rgba(${faction.colorRgb}, 0.09)`);
  glow.addColorStop(1, `rgba(${faction.colorRgb}, 0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, stationR * 2.35, 0, Math.PI * 2);
  ctx.fill();

  const visualChoice = resolveNpcOutpostVisual(faction);
  const sharedSprite =
    visualChoice.kind === 'SPRITE'
      ? getStationSprite(visualChoice.skinId)
      : null;

  if (visualChoice.kind === 'SPRITE' && sharedSprite) {
    const skinSpec = getStationSkinSpec(visualChoice.skinId);
    const drawRadius = stationR * 1.44 * skinSpec.drawRadiusMultiplier;
    const drawSize = drawRadius * 2;
    const rot = worldTime * skinSpec.spinRate * 0.55;

    ctx.save();
    ctx.rotate(rot);

    // High-detail shared station hull sprite
    ctx.drawImage(
      sharedSprite,
      -drawRadius,
      -drawRadius,
      drawSize,
      drawSize,
    );

    // Sequential approach runway guide lights along docking lanes
    const pipCount = 3;
    for (let rIdx = 0; rIdx < skinSpec.npcRunways.length; rIdx++) {
      const lane = skinSpec.npcRunways[rIdx];
      for (let p = 0; p < pipCount; p++) {
        const t = (worldTime * 1.15 + p / pipCount + rIdx * 0.17) % 1;
        const px = (lane.from.x + (lane.to.x - lane.from.x) * t) * drawRadius;
        const py = (lane.from.y + (lane.to.y - lane.from.y) * t) * drawRadius;
        const alpha = Math.sin(t * Math.PI) * (inHailRange ? 0.95 : 0.65);
        ctx.fillStyle = `rgba(${faction.colorRgb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.2, stationR * 0.036), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Blinking faction-tinted nav strobes on hull tips
    for (let i = 0; i < skinSpec.strobes.length; i++) {
      const st = skinSpec.strobes[i];
      const strobe =
        0.28 +
        0.72 * Math.pow(0.5 + 0.5 * Math.sin(worldTime * 3.4 + i * 1.6), 2);
      const sxTip = st.x * drawRadius;
      const syTip = st.y * drawRadius;
      ctx.fillStyle = `rgba(${faction.colorRgb}, ${(strobe * 0.5).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sxTip, syTip, Math.max(2.6, stationR * 0.095), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(248, 250, 252, ${(strobe * 0.92).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sxTip, syTip, Math.max(1.1, stationR * 0.032), 0, Math.PI * 2);
      ctx.fill();
    }

    // Faction-tinted central beacon overlay
    const coreR = Math.max(3.5, stationR * 0.22);
    const coreGlow = ctx.createRadialGradient(
      0,
      0,
      coreR * 0.1,
      0,
      0,
      coreR * 1.65,
    );
    coreGlow.addColorStop(
      0,
      `rgba(255, 255, 255, ${(0.55 + pulse * 0.25).toFixed(3)})`,
    );
    coreGlow.addColorStop(
      0.4,
      `rgba(${faction.colorRgb}, ${(0.72 + pulse * 0.22).toFixed(3)})`,
    );
    coreGlow.addColorStop(1, `rgba(${faction.colorRgb}, 0)`);
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 1.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Directional star-facing light/shadow wash (keeps orbit shading live)
    ctx.save();
    ctx.rotate(starAngle);
    const lightR = drawRadius * 0.96;
    const shadeGrad = ctx.createLinearGradient(lightR, 0, -lightR, 0);
    shadeGrad.addColorStop(0, 'rgba(254, 249, 195, 0.12)');
    shadeGrad.addColorStop(0.45, 'rgba(15, 23, 42, 0)');
    shadeGrad.addColorStop(1, 'rgba(2, 6, 23, 0.34)');
    ctx.fillStyle = shadeGrad;
    ctx.beginPath();
    ctx.arc(0, 0, lightR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
  const cachedSprite = getCachedNpcOutpostSprite(faction);

  if (cachedSprite) {
    const { canvas, size, baseRadius, anchors } = cachedSprite;
    const drawSize = (size / baseRadius) * stationR;
    const rot = worldTime * anchors.spinRate;

    ctx.save();
    ctx.rotate(rot);

    // Cached high-detail faction hull sprite (single drawImage per frame)
    ctx.drawImage(canvas, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);

    // Sequential approach runway guide lights along docking lanes
    const pipCount = 3;
    for (let rIdx = 0; rIdx < anchors.runways.length; rIdx++) {
      const lane = anchors.runways[rIdx];
      for (let p = 0; p < pipCount; p++) {
        const t = ((worldTime * 1.15 + p / pipCount + rIdx * 0.17) % 1);
        const px = (lane.from.x + (lane.to.x - lane.from.x) * t) * stationR;
        const py = (lane.from.y + (lane.to.y - lane.from.y) * t) * stationR;
        const alpha = Math.sin(t * Math.PI) * (inHailRange ? 0.95 : 0.65);
        ctx.fillStyle = `rgba(${faction.colorRgb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.2, stationR * 0.036), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Blinking nav strobes on boom/pylon tips
    for (let i = 0; i < anchors.strobes.length; i++) {
      const st = anchors.strobes[i];
      const strobe = 0.28 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(worldTime * 3.4 + i * 1.6), 2);
      const sxTip = st.x * stationR;
      const syTip = st.y * stationR;
      ctx.fillStyle = `rgba(${faction.colorRgb}, ${(strobe * 0.45).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sxTip, syTip, Math.max(2.6, stationR * 0.095), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(248, 250, 252, ${(strobe * 0.92).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sxTip, syTip, Math.max(1.1, stationR * 0.032), 0, Math.PI * 2);
      ctx.fill();
    }

    // Pulsing central beacon core with hot inner pip
    const coreR = Math.max(3.5, stationR * anchors.coreRadius);
    const coreGlow = ctx.createRadialGradient(0, 0, coreR * 0.1, 0, 0, coreR * 1.55);
    coreGlow.addColorStop(0, `rgba(255, 255, 255, ${(0.75 + pulse * 0.25).toFixed(3)})`);
    coreGlow.addColorStop(0.38, `rgba(${faction.colorRgb}, ${(0.78 + pulse * 0.22).toFixed(3)})`);
    coreGlow.addColorStop(1, `rgba(${faction.colorRgb}, 0)`);
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 1.55, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Directional star-facing light/shadow wash (keeps orbit shading live)
    ctx.save();
    ctx.rotate(starAngle);
    const lightR = stationR * anchors.extentScale * 0.88;
    const shadeGrad = ctx.createLinearGradient(lightR, 0, -lightR, 0);
    shadeGrad.addColorStop(0, 'rgba(254, 249, 195, 0.12)');
    shadeGrad.addColorStop(0.45, 'rgba(15, 23, 42, 0)');
    shadeGrad.addColorStop(1, 'rgba(2, 6, 23, 0.34)');
    ctx.fillStyle = shadeGrad;
    ctx.beginPath();
    ctx.arc(0, 0, lightR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    // Minimal fallback for non-DOM environments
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
    ctx.restore();
  }
  }

  // Transponder label
  if (showFlightLabels || inHailRange) {
    const labelY = stationR * 1.48 + 14;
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

export function drawNpcSecondaryInfrastructure(
  ctx: CanvasRenderingContext2D,
  faction: NpcFaction,
  infra: NpcSecondaryInfrastructure,
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  showFlightLabels: boolean,
): void {
  const sx = (infra.position.x - camX) * zoom + cssWidth * 0.5;
  const sy = (infra.position.y - camY) * zoom + cssHeight * 0.5;
  const margin = 180;
  if (
    sx < -margin ||
    sx > cssWidth + margin ||
    sy < -margin ||
    sy > cssHeight + margin
  ) {
    return;
  }

  const r = Math.max(9, infra.radius * zoom);
  const pulse = 0.5 + 0.5 * Math.sin(worldTime * (infra.kind === 'BEACON' ? 3.2 : 2.1));

  ctx.save();
  ctx.translate(sx, sy);

  if (infra.kind === 'RELAY') {
    // Automated Orbital Mining Relay: rotating transponder sweep + hexagonal array
    const sweepR = Math.max(r * 2.8, 120 * zoom);
    ctx.save();
    const sweepAngle = worldTime * 0.8;
    const sweepGrad = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, sweepR);
    sweepGrad.addColorStop(0, `rgba(${faction.colorRgb}, 0)`);
    sweepGrad.addColorStop(0.8, `rgba(${faction.colorRgb}, 0.11)`);
    sweepGrad.addColorStop(1, `rgba(${faction.colorRgb}, 0.03)`);
    ctx.fillStyle = sweepGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, sweepR, sweepAngle - 0.5, sweepAngle);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Subtle perimeter ring
    ctx.strokeStyle = `rgba(${faction.colorRgb}, ${0.22 + pulse * 0.16})`;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Core hexagonal relay body + rotating solar/dish booms
    ctx.save();
    ctx.rotate(worldTime * 0.18);
    ctx.strokeStyle = faction.colorHex;
    ctx.lineWidth = Math.max(1.5, 2.2 * zoom);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4);
      ctx.lineTo(Math.cos(a) * r * 1.35, Math.sin(a) * r * 1.35);
      ctx.stroke();
      ctx.fillStyle = faction.colorHex;
      ctx.beginPath();
      ctx.arc(
        Math.cos(a) * r * 1.35,
        Math.sin(a) * r * 1.35,
        Math.max(1.8, r * 0.16),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      const vx = Math.cos(a) * r * 0.85;
      const vy = Math.sin(a) * r * 0.85;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    ctx.strokeStyle = faction.colorHex;
    ctx.lineWidth = Math.max(1.2, 1.8 * zoom);
    ctx.stroke();
    ctx.restore();
  } else {
    // Frontier Claim Beacon: pulsing boundary signal rings + diamond mast
    for (let w = 0; w < 2; w++) {
      const phase = (worldTime * 0.45 + w * 0.5) % 1;
      const waveR = r * 0.9 + phase * Math.max(r * 3.8, 105 * zoom);
      ctx.strokeStyle = `rgba(${faction.colorRgb}, ${((1 - phase) * 0.36).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, waveR, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.rotate(Math.PI / 4 + worldTime * 0.12);
    ctx.fillStyle = '#0B1220';
    ctx.strokeStyle = faction.colorHex;
    ctx.lineWidth = Math.max(1.4, 2 * zoom);
    ctx.fillRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
    ctx.strokeRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
    ctx.restore();

    ctx.fillStyle = `rgba(248, 250, 252, ${(0.65 + pulse * 0.35).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2.2, r * 0.28), 0, Math.PI * 2);
    ctx.fill();
  }

  if (showFlightLabels) {
    const labelY = r * 1.55 + 10;
    ctx.font = '700 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = faction.colorHex;
    ctx.fillText(
      infra.kind === 'RELAY'
        ? `[${faction.shortCode}] MINING RELAY`
        : `[${faction.shortCode}] CLAIM BEACON`,
      0,
      labelY,
    );
    ctx.font = '500 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(203, 213, 225, 0.8)';
    ctx.fillText(
      infra.kind === 'RELAY' ? 'CORE TERRITORY' : 'BOUNDARY SIGNAL',
      0,
      labelY + 11,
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
