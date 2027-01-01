import { getLeisureCasinoStationSprite } from '../assets/leisureSprites';
import {
  getLeisureStationPosition,
  getLeisureStationThemeSpec,
} from '../simulation/leisure';
import type { LeisureStationData, SectorData } from '../types/universe';

/**
 * Reusable vector glyph for Leisure Stations on the System Map, Minimap Radar,
 * and Galactic Star Chart (warm magenta promenade ring + golden 4-point starlight core).
 */
export function drawLeisureStationGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  accentColor = '#F472B6',
  secondaryColor = '#FBBF24',
  withGlow = true,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  if (withGlow) {
    const glow = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, radius * 1.9);
    glow.addColorStop(0, 'rgba(244, 114, 182, 0.42)');
    glow.addColorStop(0.55, 'rgba(251, 191, 36, 0.18)');
    glow.addColorStop(1, 'rgba(244, 114, 182, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dark backing disc for high contrast over starfields and map lines
  ctx.fillStyle = 'rgba(12, 8, 24, 0.88)';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.96, 0, Math.PI * 2);
  ctx.fill();

  // Outer promenade ring (warm magenta)
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = Math.max(1.2, radius * 0.24);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.88, 0, Math.PI * 2);
  ctx.stroke();

  // 4-point starlight diamond core (warm gold)
  const tip = radius * 0.64;
  const waist = radius * 0.22;
  ctx.fillStyle = secondaryColor;
  ctx.beginPath();
  ctx.moveTo(0, -tip);
  ctx.lineTo(waist, -waist);
  ctx.lineTo(tip, 0);
  ctx.lineTo(waist, waist);
  ctx.lineTo(0, tip);
  ctx.lineTo(-waist, waist);
  ctx.lineTo(-tip, 0);
  ctx.lineTo(-waist, -waist);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/**
 * Renders an uncommon NPC Leisure Station on the main flight canvas using the
 * bespoke golden-obsidian octagonal space casino sprite layered with dynamic
 * electric magenta, cyan, and warm gold holographic marquee chase lighting
 * and a 220 u docking ring perimeter.
 */
export function drawLeisureStation(
  ctx: CanvasRenderingContext2D,
  station: LeisureStationData,
  sector: SectorData,
  playerX: number,
  playerY: number,
  isDockedHere: boolean,
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  showFlightLabels: boolean,
): void {
  const pos = getLeisureStationPosition(station, sector, worldTime);
  const halfW = cssWidth * 0.5;
  const halfH = cssHeight * 0.5;
  const sx = (pos.x - camX) * zoom + halfW;
  const sy = (pos.y - camY) * zoom + halfH;

  const dockRScreen = station.dockingRingRadius * zoom;
  const margin = Math.max(180, dockRScreen + 90);
  if (
    sx < -margin ||
    sx > cssWidth + margin ||
    sy < -margin ||
    sy > cssHeight + margin
  ) {
    return;
  }

  const theme = getLeisureStationThemeSpec(station.theme);
  const distToPlayer = Math.hypot(playerX - pos.x, playerY - pos.y);
  const inApproachRange = distToPlayer <= station.dockingRingRadius * 2.1;
  const inDockingRing = distToPlayer <= station.dockingRingRadius;
  const pulse = 0.5 + 0.5 * Math.sin(worldTime * 2.6);
  const r = Math.max(16, station.stationRadius * zoom);
  const stationSprite = getLeisureCasinoStationSprite();

  ctx.save();
  ctx.translate(sx, sy);

  // 1. Warm magenta / electric cyan / gold ambient promenade aura
  const auraR = r * 2.65;
  const auraGrad = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, auraR);
  auraGrad.addColorStop(0, `rgba(${theme.secondaryRgb}, 0.24)`);
  auraGrad.addColorStop(0.42, `rgba(${theme.accentRgb}, 0.16)`);
  auraGrad.addColorStop(0.72, 'rgba(34, 211, 238, 0.08)');
  auraGrad.addColorStop(1, `rgba(${theme.accentRgb}, 0)`);
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(0, 0, auraR, 0, Math.PI * 2);
  ctx.fill();

  // 2. Docking ring perimeter (220 u)
  if (dockRScreen >= 18) {
    ctx.save();
    ctx.strokeStyle = isDockedHere
      ? `rgba(${theme.secondaryRgb}, ${0.78 + pulse * 0.2})`
      : inDockingRing
        ? `rgba(${theme.accentRgb}, ${0.65 + pulse * 0.28})`
        : inApproachRange
          ? `rgba(${theme.accentRgb}, 0.36)`
          : `rgba(${theme.accentRgb}, 0.18)`;
    ctx.lineWidth = isDockedHere ? 2.1 : inDockingRing ? 1.65 : 1.1;
    if (!isDockedHere) {
      ctx.setLineDash([7, 7]);
    }
    ctx.beginPath();
    ctx.arc(0, 0, dockRScreen, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 3. Rotating station body (bespoke casino sprite with crisp procedural fallback)
  const outerSpin = worldTime * 0.1;
  ctx.save();
  ctx.rotate(outerSpin);

  if (stationSprite) {
    const spriteSpan = r * 2.55;
    ctx.drawImage(
      stationSprite,
      -spriteSpan * 0.5,
      -spriteSpan * 0.5,
      spriteSpan,
      spriteSpan,
    );
  } else {
    // Structural dark hull ring fallback while sprite loads
    ctx.strokeStyle = '#1E1630';
    ctx.lineWidth = Math.max(3, r * 0.26);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = theme.secondaryHex;
    ctx.lineWidth = Math.max(1.2, r * 0.055);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = theme.accentHex;
    ctx.lineWidth = Math.max(1.2, r * 0.055);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 4. Dynamic holographic marquee chase lights layered cleanly over the promenade ring
  const chaseCount = 16;
  const ringR = r * 0.94;
  for (let i = 0; i < chaseCount; i++) {
    const a0 = (i / chaseCount) * Math.PI * 2 + 0.04;
    const a1 = ((i + 1) / chaseCount) * Math.PI * 2 - 0.04;
    const chase = 0.5 + 0.5 * Math.sin(worldTime * 4.4 - i * 0.55);
    const paletteIndex = i % 3;
    const arcColor =
      paletteIndex === 0
        ? `rgba(${theme.accentRgb}, ${0.3 + chase * 0.55})`
        : paletteIndex === 1
          ? `rgba(34, 211, 238, ${0.26 + chase * 0.5})`
          : `rgba(${theme.secondaryRgb}, ${0.32 + chase * 0.55})`;
    ctx.strokeStyle = arcColor;
    ctx.lineWidth = Math.max(1.2, r * 0.045);
    ctx.beginPath();
    ctx.arc(0, 0, ringR, a0, a1);
    ctx.stroke();

    // Animated rim promenade beacon dot
    const midA = (a0 + a1) * 0.5;
    const lx = Math.cos(midA) * (ringR + r * 0.09);
    const ly = Math.sin(midA) * (ringR + r * 0.09);
    ctx.fillStyle =
      paletteIndex === 0
        ? theme.accentHex
        : paletteIndex === 1
          ? '#22D3EE'
          : theme.secondaryHex;
    ctx.globalAlpha = 0.45 + chase * 0.55;
    ctx.beginPath();
    ctx.arc(lx, ly, Math.max(1.1, r * 0.036), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 4 cardinal docking pier strobes matching the 4 golden landing pads
  for (let i = 0; i < 4; i++) {
    const padA = (i * Math.PI) / 2;
    const strobe = 0.5 + 0.5 * Math.sin(worldTime * 5.2 + i * 1.57);
    const px = Math.cos(padA) * r * 1.15;
    const py = Math.sin(padA) * r * 1.15;
    ctx.fillStyle = strobe > 0.55 ? '#22D3EE' : theme.secondaryHex;
    ctx.globalAlpha = 0.5 + strobe * 0.5;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1.4, r * 0.048), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // 5. Counter-rotating inner holographic halo
  ctx.save();
  ctx.rotate(-worldTime * 0.28);
  ctx.strokeStyle = `rgba(34, 211, 238, ${0.28 + pulse * 0.25})`;
  ctx.lineWidth = Math.max(1.0, r * 0.03);
  ctx.setLineDash([Math.max(4, r * 0.14), Math.max(4, r * 0.12)]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 6. Flight label
  if (showFlightLabels && zoom >= 0.22) {
    const labelY = Math.max(r * 1.4, dockRScreen * 0.58) + 14;
    ctx.textAlign = 'center';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = theme.secondaryHex;
    ctx.fillText(station.name.toUpperCase(), 0, labelY);

    ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = isDockedHere
      ? '#FDE047'
      : inDockingRing
        ? '#22D3EE'
        : 'rgba(244, 114, 182, 0.88)';
    const subLabel = isDockedHere
      ? 'DOCKED · GALACTIC CASINO HUB'
      : inDockingRing
        ? 'DOCKING RING · IDLE THRUST TO DOCK'
        : `LEISURE PROMENADE · ${Math.round(distToPlayer)} u`;
    ctx.fillText(subLabel, 0, labelY + 12);
  }

  ctx.restore();
}
