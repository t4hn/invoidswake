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
 * Renders an uncommon NPC Leisure Station on the main flight canvas with an
 * illuminated promenade/ring silhouette, warm magenta/gold accent lighting,
 * animated marquee chase lights, and a 220 u docking ring indicator.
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
  const margin = Math.max(160, dockRScreen + 80);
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
  const r = Math.max(14, station.stationRadius * zoom);

  ctx.save();
  ctx.translate(sx, sy);

  // 1. Warm magenta/gold ambient promenade aura
  const auraR = r * 2.45;
  const auraGrad = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, auraR);
  auraGrad.addColorStop(0, `rgba(${theme.secondaryRgb}, 0.22)`);
  auraGrad.addColorStop(0.45, `rgba(${theme.accentRgb}, 0.14)`);
  auraGrad.addColorStop(1, `rgba(${theme.accentRgb}, 0)`);
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(0, 0, auraR, 0, Math.PI * 2);
  ctx.fill();

  // 2. Docking ring perimeter (220 u)
  if (dockRScreen >= 18) {
    ctx.save();
    ctx.strokeStyle = isDockedHere
      ? `rgba(${theme.secondaryRgb}, ${0.72 + pulse * 0.22})`
      : inDockingRing
        ? `rgba(${theme.accentRgb}, ${0.62 + pulse * 0.28})`
        : inApproachRange
          ? `rgba(${theme.accentRgb}, 0.34)`
          : `rgba(${theme.accentRgb}, 0.16)`;
    ctx.lineWidth = isDockedHere ? 2.0 : inDockingRing ? 1.6 : 1.1;
    if (!isDockedHere) {
      ctx.setLineDash([7, 7]);
    }
    ctx.beginPath();
    ctx.arc(0, 0, dockRScreen, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 3. Rotating outer illuminated promenade ring silhouette
  const outerSpin = worldTime * 0.14;
  ctx.save();
  ctx.rotate(outerSpin);

  // Structural dark hull ring
  ctx.strokeStyle = '#1E1630';
  ctx.lineWidth = Math.max(3, r * 0.26);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
  ctx.stroke();

  // Outer gilded rim
  ctx.strokeStyle = theme.secondaryHex;
  ctx.lineWidth = Math.max(1.2, r * 0.055);
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.0, 0, Math.PI * 2);
  ctx.stroke();

  // Inner magenta neon promenade rim
  ctx.strokeStyle = theme.accentHex;
  ctx.lineWidth = Math.max(1.2, r * 0.055);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
  ctx.stroke();

  // Illuminated promenade bay segments & marquee chase lights
  const segmentCount = 12;
  for (let i = 0; i < segmentCount; i++) {
    const a0 = (i / segmentCount) * Math.PI * 2 + 0.06;
    const a1 = ((i + 1) / segmentCount) * Math.PI * 2 - 0.06;
    const chase = 0.5 + 0.5 * Math.sin(worldTime * 3.8 - i * 0.65);
    ctx.strokeStyle =
      i % 2 === 0
        ? `rgba(${theme.accentRgb}, ${0.42 + chase * 0.45})`
        : `rgba(${theme.secondaryRgb}, ${0.42 + chase * 0.45})`;
    ctx.lineWidth = Math.max(1.8, r * 0.11);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, a0, a1);
    ctx.stroke();

    // Rim promenade beacon dot
    const midA = (a0 + a1) * 0.5;
    const lx = Math.cos(midA) * r * 1.04;
    const ly = Math.sin(midA) * r * 1.04;
    ctx.fillStyle = i % 2 === 0 ? theme.secondaryHex : theme.accentHex;
    ctx.globalAlpha = 0.55 + chase * 0.45;
    ctx.beginPath();
    ctx.arc(lx, ly, Math.max(1.2, r * 0.045), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 4 radial concourse spokes with illuminated docking piers
  for (let i = 0; i < 4; i++) {
    const spokeA = (i * Math.PI) / 2;
    ctx.save();
    ctx.rotate(spokeA);
    ctx.fillStyle = '#261B3D';
    ctx.strokeStyle = `rgba(${theme.secondaryRgb}, 0.65)`;
    ctx.lineWidth = Math.max(0.8, r * 0.025);
    ctx.beginPath();
    ctx.rect(r * 0.28, -r * 0.065, r * 0.48, r * 0.13);
    ctx.fill();
    ctx.stroke();

    // Warm promenade strip down the center of each concourse spoke
    ctx.fillStyle = `rgba(${theme.accentRgb}, 0.82)`;
    ctx.fillRect(r * 0.34, -r * 0.02, r * 0.36, r * 0.04);

    // Outer docking berth pad
    ctx.fillStyle = theme.secondaryHex;
    ctx.fillRect(r * 0.99, -r * 0.08, r * 0.11, r * 0.16);
    ctx.restore();
  }
  ctx.restore();

  // 4. Counter-rotating inner atrium ring & central starlight spire
  ctx.save();
  ctx.rotate(-worldTime * 0.22);
  ctx.fillStyle = '#140D24';
  ctx.strokeStyle = theme.secondaryHex;
  ctx.lineWidth = Math.max(1.2, r * 0.05);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Central faceted starlight pavilion
  const coreTip = r * 0.24;
  const coreWaist = r * 0.095;
  ctx.fillStyle = theme.secondaryHex;
  ctx.beginPath();
  ctx.moveTo(0, -coreTip);
  ctx.lineTo(coreWaist, -coreWaist);
  ctx.lineTo(coreTip, 0);
  ctx.lineTo(coreWaist, coreWaist);
  ctx.lineTo(0, coreTip);
  ctx.lineTo(-coreWaist, coreWaist);
  ctx.lineTo(-coreTip, 0);
  ctx.lineTo(-coreWaist, -coreWaist);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FFF7ED';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.8, r * 0.075), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 5. Flight label
  if (showFlightLabels && zoom >= 0.22) {
    const labelY = Math.max(r * 1.32, dockRScreen * 0.55) + 14;
    ctx.textAlign = 'center';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = theme.secondaryHex;
    ctx.fillText(station.name.toUpperCase(), 0, labelY);

    ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = isDockedHere
      ? '#FDE047'
      : inDockingRing
        ? theme.accentHex
        : 'rgba(244, 114, 182, 0.82)';
    const subLabel = isDockedHere
      ? 'DOCKED · LEISURE HUB'
      : inDockingRing
        ? 'DOCKING RING · IDLE THRUST TO DOCK'
        : `LEISURE PROMENADE · ${Math.round(distToPlayer)} u`;
    ctx.fillText(subLabel, 0, labelY + 12);
  }

  ctx.restore();
}
