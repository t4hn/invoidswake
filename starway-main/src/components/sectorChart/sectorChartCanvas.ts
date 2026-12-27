import { UniverseState } from "../../types/universe";
import {
  getDiscoveryState,
  getOrGenerateSector,
  isSectorClaimed,
} from "../../simulation/engine";
import { resolvePlayerPrimaryColor } from "../../simulation/identity";
import { axialToHexPlane, SECTOR_HEX_RADIUS, SQRT3 } from "../../simulation/hexMath";
import {
  getArchetypeAccentColor,
  getBioSpeciesAccentColor,
  getPhenomenonAccentColor,
  getSectorSystemCenter,
  sectorKey,
} from "../../simulation/worldGen";
import type { SectorData, Vec2 } from "../../types/universe";

export const BASE_HEX_RADIUS = 22;
export const TOP_HEADER_HEIGHT = 56;
export const PEEK_HEIGHT = 68;

/**
 * Computes the screen-space pixel offset for a sector's star/remnant marker inside its hex
 * on the Galactic Star Chart, proportional to `sector.systemCenter` relative to `worldHexRadius`.
 * Defaults smoothly to `{ x: 0, y: 0 }` for empty sectors or legacy saves without `systemCenter`.
 */
export function computeChartStarMarkerOffset(
  sector: Pick<SectorData, 'systemCenter'> | null | undefined,
  drawHexRadius: number,
  worldHexRadius: number = SECTOR_HEX_RADIUS,
): Vec2 {
  if (worldHexRadius <= 0 || drawHexRadius <= 0) {
    return { x: 0, y: 0 };
  }
  const sysCenter = getSectorSystemCenter(sector);
  if (sysCenter.x === 0 && sysCenter.y === 0) {
    return { x: 0, y: 0 };
  }
  const scale = drawHexRadius / worldHexRadius;
  return {
    x: sysCenter.x * scale,
    y: sysCenter.y * scale,
  };
}

function positiveMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function hexToRgbTriplet(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '56, 189, 248';
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return '56, 189, 248';
  return `${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}`;
}

export interface SectorChartRenderParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  cx: number;
  cy: number;
  zoom: number;
  state: UniverseState;
  selectedCoords: { x: number; y: number };
}

export function renderSectorChartCanvas({
  ctx,
  width,
  height,
  cx,
  cy,
  zoom,
  state,
  selectedCoords,
}: SectorChartRenderParams): void {
    
    
    const hexR = BASE_HEX_RADIUS * zoom;
    const cellRef = hexR * 1.65;

    // Clear deep chart canvas
    ctx.fillStyle = '#04070F';
    ctx.fillRect(0, 0, width, height);

    const halfW = width * 0.5;
    const halfH = height * 0.5;

    // Visible bounds in unit-radius hex plane space
    const minPx = cx - halfW / hexR - 2;
    const maxPx = cx + halfW / hexR + 2;
    const minPy = cy - halfH / hexR - 2;
    const maxPy = cy + halfH / hexR + 2;

    const startQ = Math.floor(minPx / 1.5) - 1;
    const endQ = Math.ceil(maxPx / 1.5) + 1;

    const gap = Math.max(0.7, Math.min(1.8, hexR * 0.055));
    const drawR = Math.max(2, hexR - gap);
    const halfDrawR = drawR * 0.5;
    const apothem = drawR * SQRT3 * 0.5;

    const traceFlatTopHex = (mx: number, my: number, r: number) => {
      const hr = r * 0.5;
      const ap = r * SQRT3 * 0.5;
      ctx.beginPath();
      ctx.moveTo(mx + r, my);
      ctx.lineTo(mx + hr, my + ap);
      ctx.lineTo(mx - hr, my + ap);
      ctx.lineTo(mx - r, my);
      ctx.lineTo(mx - hr, my - ap);
      ctx.lineTo(mx + hr, my - ap);
      ctx.closePath();
    };

    let selectedCenter: { x: number; y: number } | null = null;
    let currentCenter: { x: number; y: number } | null = null;
    let homeCenter: { x: number; y: number } | null = null;
    const claimedHexCells: Array<{
      q: number;
      r: number;
      midX: number;
      midY: number;
      isHome: boolean;
    }> = [];
    const territoryPrimaryHex = resolvePlayerPrimaryColor(state);
    const territoryRgb = hexToRgbTriplet(territoryPrimaryHex);

    for (let q = startQ; q <= endQ; q++) {
      const startR = Math.floor(minPy / SQRT3 - 0.5 * q) - 1;
      const endR = Math.ceil(maxPy / SQRT3 - 0.5 * q) + 1;

      for (let r = startR; r <= endR; r++) {
        const planeX = 1.5 * q;
        const planeY = SQRT3 * (r + 0.5 * q);
        const midX = halfW + (planeX - cx) * hexR;
        const midY = halfH + (planeY - cy) * hexR;

        if (
          midX < -hexR * 1.2 ||
          midX > width + hexR * 1.2 ||
          midY < -hexR * 1.2 ||
          midY > height + hexR * 1.2
        ) {
          continue;
        }

        const key = sectorKey(q, r);
        const disc = getDiscoveryState(state.discovery, q, r);
        const sector =
          disc !== 'UNEXPLORED'
            ? getOrGenerateSector(state, q, r)
            : state.sectors[key];
        const isCurrent = q === state.currentGridX && r === state.currentGridY;
        const isSelected = q === selectedCoords.x && r === selectedCoords.y;
        const isBookmarked = Boolean(state.bookmarks[key]);
        const isHome =
          state.homeBase !== null &&
          state.homeBase.q === q &&
          state.homeBase.r === r;

        if (isSelected) selectedCenter = { x: midX, y: midY };
        if (isCurrent) currentCenter = { x: midX, y: midY };
        if (isHome) homeCenter = { x: midX, y: midY };
        const isClaimed = isSectorClaimed(state, q, r);
        if (isClaimed) {
          claimedHexCells.push({ q, r, midX, midY, isHome });
        }

        // Hex fill based on strict fog of war
        traceFlatTopHex(midX, midY, drawR);
        if (disc === 'VISITED') {
          ctx.fillStyle = '#101D36';
        } else if (disc === 'SCANNED') {
          ctx.fillStyle = '#091224';
        } else {
          ctx.fillStyle = '#050811';
        }
        ctx.fill();

        // Subtle Stellaris-style territory tint across Capital & Claimed Frontier hexes
        if (isClaimed) {
          ctx.fillStyle = `rgba(${territoryRgb}, ${isHome ? 0.16 : 0.12})`;
          ctx.fill();
        }

        // Subtle colored nebula tinting on scanned/visited nebula hexes only
        if (
          (disc === 'VISITED' || disc === 'SCANNED') &&
          sector &&
          sector.nebula.isNebula
        ) {
          const tintAlpha =
            disc === 'VISITED'
              ? 0.17 + sector.nebula.intensity * 0.16
              : 0.1 + sector.nebula.intensity * 0.1;
          ctx.fillStyle = `rgba(${sector.nebula.rgb}, ${tintAlpha.toFixed(3)})`;
          ctx.fill();
        } else if (
          disc === 'VISITED' &&
          sector &&
          sector.archetype !== 'FRONTIER_STANDARD'
        ) {
          // Subtle archetype tint on visited non-nebula specialty sectors
          const archTint =
            sector.archetype === 'BELT_CLUSTER'
              ? 'rgba(217, 119, 6, 0.14)'
              : sector.archetype === 'FORGE_SYSTEM'
                ? 'rgba(249, 115, 22, 0.14)'
                : sector.archetype === 'SHIP_GRAVEYARD'
                  ? 'rgba(100, 116, 139, 0.16)'
                  : sector.archetype === 'RELIC_ANOMALY'
                    ? 'rgba(168, 85, 247, 0.15)'
                    : 'rgba(45, 212, 191, 0.14)';
          ctx.fillStyle = archTint;
          ctx.fill();
        }

        // Hex hairline border
        const hazardBorder =
          (disc === 'VISITED' || disc === 'SCANNED') &&
          sector &&
          sector.hazardClass >= 2
            ? sector.hazardClass >= 3
              ? 'rgba(239, 68, 68, 0.88)'
              : 'rgba(245, 158, 11, 0.82)'
            : null;
        const archBorder =
          disc === 'VISITED' &&
          sector &&
          sector.archetype !== 'FRONTIER_STANDARD'
            ? `${getArchetypeAccentColor(sector.archetype)}80`
            : null;
        ctx.strokeStyle = isBookmarked
          ? 'rgba(245, 158, 11, 0.72)'
          : hazardBorder
            ? hazardBorder
            : archBorder
              ? archBorder
              : disc === 'VISITED'
                ? 'rgba(71, 85, 105, 0.68)'
                : disc === 'SCANNED'
                  ? 'rgba(51, 65, 85, 0.52)'
                  : 'rgba(15, 23, 42, 0.78)';
        ctx.lineWidth = hazardBorder
          ? 1.55
          : isBookmarked
            ? 1.35
            : archBorder
              ? 1.15
              : 1;
        ctx.stroke();

        // Compact Class II / III corner badge on zoomed-in hazard hexes
        if (hazardBorder && sector && hexR >= 22) {
          ctx.save();
          ctx.font = `700 ${Math.max(7, Math.min(9.5, hexR * 0.24))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.fillStyle =
            sector.hazardClass >= 3
              ? 'rgba(252, 165, 165, 0.95)'
              : 'rgba(253, 224, 71, 0.95)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            sector.hazardClass >= 3 ? 'III' : 'II',
            midX,
            midY - apothem * 0.66,
          );
          ctx.restore();
        }

        // Pulsing merchant diamond if a Free Trader is in this Visited/Scanned sector
        if (
          (disc === 'VISITED' || disc === 'SCANNED') &&
          state.freeTraders?.some((t) => t.gridX === q && t.gridY === r)
        ) {
          ctx.save();
          ctx.translate(midX + apothem * 0.48, midY - apothem * 0.45);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = '#FBBF24';
          ctx.strokeStyle = '#04070F';
          ctx.lineWidth = 1;
          const sz = Math.max(2.6, Math.min(4.2, hexR * 0.14));
          ctx.fillRect(-sz, -sz, sz * 2, sz * 2);
          ctx.strokeRect(-sz, -sz, sz * 2, sz * 2);
          ctx.restore();
        }

        // Draw sector contents strictly according to fog of war
        const worldHexRadius =
          state.sectorHexRadius > 0 ? state.sectorHexRadius : SECTOR_HEX_RADIUS;
        if (disc === 'SCANNED' && sector && sector.stars.length > 0) {
          const markerOffset = computeChartStarMarkerOffset(
            sector,
            drawR,
            worldHexRadius,
          );
          const pingX = midX + markerOffset.x;
          const pingY = midY + markerOffset.y;
          const pingR = Math.max(3, cellRef * 0.21);
          ctx.save();
          ctx.strokeStyle =
            sector.kind === 'EXOTIC_SYSTEM'
              ? 'rgba(245, 158, 11, 0.58)'
              : 'rgba(56, 189, 248, 0.52)';
          ctx.lineWidth = 1.1;
          ctx.setLineDash([2.5, 2.5]);
          ctx.beginPath();
          ctx.arc(pingX, pingY, pingR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle =
            sector.kind === 'EXOTIC_SYSTEM'
              ? 'rgba(245, 158, 11, 0.74)'
              : 'rgba(56, 189, 248, 0.68)';
          ctx.beginPath();
          ctx.arc(pingX, pingY, Math.max(1.5, cellRef * 0.062), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (disc === 'VISITED' && sector) {
          const showSubLabel = hexR >= 20;
          const markerOffset = computeChartStarMarkerOffset(
            sector,
            drawR,
            worldHexRadius,
          );
          const markerX = midX + markerOffset.x;
          const rawMarkerY =
            (showSubLabel ? midY - apothem * 0.12 : midY) + markerOffset.y;
          const markerY = showSubLabel
            ? Math.min(midY + apothem * 0.3, rawMarkerY)
            : rawMarkerY;
          const iconY = showSubLabel ? midY - apothem * 0.16 : midY;
          const primary = sector.stars[0];

          if (sector.kind === 'SINGLE_STAR' && primary) {
            const sr = Math.max(2.6, cellRef * 0.13);
            ctx.fillStyle = primary.glowColor;
            ctx.beginPath();
            ctx.arc(markerX, markerY, sr * 1.9, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = primary.color;
            ctx.beginPath();
            ctx.arc(markerX, markerY, sr, 0, Math.PI * 2);
            ctx.fill();
          } else if (sector.kind === 'BINARY_STAR') {
            const sr = Math.max(2.1, cellRef * 0.105);
            ctx.fillStyle = sector.stars[0]?.color ?? '#FCD34D';
            ctx.beginPath();
            ctx.arc(markerX - sr * 1.1, markerY - sr * 0.25, sr, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = sector.stars[1]?.color ?? '#93C5FD';
            ctx.beginPath();
            ctx.arc(markerX + sr * 1.1, markerY + sr * 0.35, sr * 0.82, 0, Math.PI * 2);
            ctx.fill();
          } else if (sector.kind === 'TRINARY_STAR') {
            const sr = Math.max(1.9, cellRef * 0.09);
            ctx.fillStyle = sector.stars[0]?.color ?? '#FCD34D';
            ctx.beginPath();
            ctx.arc(markerX, markerY - sr * 1.2, sr, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = sector.stars[1]?.color ?? '#93C5FD';
            ctx.beginPath();
            ctx.arc(markerX - sr * 1.15, markerY + sr * 0.9, sr * 0.85, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = sector.stars[2]?.color ?? '#FB923C';
            ctx.beginPath();
            ctx.arc(markerX + sr * 1.15, markerY + sr * 0.9, sr * 0.85, 0, Math.PI * 2);
            ctx.fill();
          } else if (sector.kind === 'EXOTIC_SYSTEM' && primary) {
            const sr = Math.max(2.8, cellRef * 0.13);
            if (primary.objectKind === 'BLACK_HOLE') {
              ctx.strokeStyle = '#F59E0B';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.ellipse(markerX, markerY, sr * 1.85, sr * 0.72, -0.35, 0, Math.PI * 2);
              ctx.stroke();
              ctx.fillStyle = '#02040A';
              ctx.beginPath();
              ctx.arc(markerX, markerY, sr * 0.95, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = '#FEF3C7';
              ctx.lineWidth = 1;
              ctx.stroke();
            } else if (primary.objectKind === 'NEUTRON_STAR') {
              ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(markerX - sr * 2.0, markerY - sr * 1.15);
              ctx.lineTo(markerX + sr * 2.0, markerY + sr * 1.15);
              ctx.stroke();
              ctx.fillStyle = '#ECFEFF';
              ctx.beginPath();
              ctx.arc(markerX, markerY, sr * 0.75, 0, Math.PI * 2);
              ctx.fill();
            } else {
              // White Dwarf
              ctx.strokeStyle = 'rgba(186, 230, 253, 0.75)';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(markerX - sr * 1.55, markerY);
              ctx.lineTo(markerX + sr * 1.55, markerY);
              ctx.moveTo(markerX, markerY - sr * 1.55);
              ctx.lineTo(markerX, markerY + sr * 1.55);
              ctx.stroke();
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath();
              ctx.arc(markerX, markerY, sr * 0.7, 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (sector.pois.length > 0) {
            const sr = Math.max(2.5, cellRef * 0.12);
            ctx.strokeStyle = sector.pois[0].color;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(midX, iconY - sr);
            ctx.lineTo(midX + sr, iconY);
            ctx.lineTo(midX, iconY + sr);
            ctx.lineTo(midX - sr, iconY);
            ctx.closePath();
            ctx.stroke();
          }

          if (showSubLabel) {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
            ctx.font = `500 ${Math.min(10, Math.max(8, hexR * 0.36))}px "IBM Plex Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            const label =
              sector.kind === 'DEEP_SPACE'
                ? sector.pois.length > 0
                  ? `${sector.pois.length} poi`
                  : ''
                : `${sector.planets.length}p`;
            if (label) {
              ctx.fillText(label, midX, midY + apothem - 2.5);
            }
          }
        }

        // Amber bookmark wedge tucked cleanly into the NW vertex of pinned hexes
        if (isBookmarked) {
          const frac = 0.38;
          const v4x = midX - halfDrawR;
          const v4y = midY - apothem;
          const alongTopX = v4x + drawR * frac;
          const alongTopY = v4y;
          const alongNwX = v4x - halfDrawR * frac;
          const alongNwY = v4y + apothem * frac;
          ctx.fillStyle = '#F59E0B';
          ctx.beginPath();
          ctx.moveTo(v4x, v4y);
          ctx.lineTo(alongTopX, alongTopY);
          ctx.lineTo(alongNwX, alongNwY);
          ctx.closePath();
          ctx.fill();
        }

        // Subtle organic micro-dot inside SE corner for visited sectors with sighted spaceborne life
        if (
          disc === 'VISITED' &&
          sector &&
          sector.sightedSpecies.length > 0
        ) {
          const bioR = Math.max(2.2, Math.min(3.5, hexR * 0.13));
          ctx.fillStyle = getBioSpeciesAccentColor(sector.sightedSpecies[0]);
          ctx.beginPath();
          ctx.arc(
            midX + halfDrawR * 0.72,
            midY + apothem * 0.52,
            bioR,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }

        // Subtle anomaly micro-diamond inside SW corner for visited sectors with sighted cosmic phenomena
        if (
          disc === 'VISITED' &&
          sector &&
          sector.sightedPhenomena.length > 0
        ) {
          const pR = Math.max(2.3, Math.min(3.8, hexR * 0.14));
          const px = midX - halfDrawR * 0.72;
          const py = midY + apothem * 0.52;
          ctx.fillStyle = getPhenomenonAccentColor(sector.sightedPhenomena[0]);
          ctx.beginPath();
          ctx.moveTo(px, py - pR);
          ctx.lineTo(px + pR, py);
          ctx.lineTo(px, py + pR);
          ctx.lineTo(px - pR, py);
          ctx.closePath();
          ctx.fill();
        }

        // Player ship current sector beacon tucked near NE vertex
        if (isCurrent) {
          const badgeR = Math.max(2.6, Math.min(4.4, hexR * 0.16));
          const bx = midX + halfDrawR * 0.72;
          const by = midY - apothem * 0.56;
          ctx.fillStyle = '#38BDF8';
          ctx.beginPath();
          ctx.moveTo(bx, by - badgeR);
          ctx.lineTo(bx + badgeR, by);
          ctx.lineTo(bx, by + badgeR);
          ctx.lineTo(bx - badgeR, by);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Distinct Home Base Beacon highlight & iconic Home Beacon glyph on top of borders
    if (homeCenter) {
      ctx.save();
      traceFlatTopHex(homeCenter.x, homeCenter.y, Math.max(2, drawR - 1.2));
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 1.65;
      ctx.stroke();

      // Crisp golden Home Beacon house-spire glyph perched at top-center of hex
      const s = Math.max(3.6, Math.min(6.4, hexR * 0.24));
      const hx = homeCenter.x;
      const hy = homeCenter.y - apothem * 0.62;

      ctx.fillStyle = '#04070F';
      ctx.beginPath();
      ctx.arc(hx, hy, s * 1.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FBBF24';
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(hx, hy - s * 0.92);
      ctx.lineTo(hx + s * 0.95, hy - s * 0.05);
      ctx.lineTo(hx + s * 0.62, hy - s * 0.05);
      ctx.lineTo(hx + s * 0.62, hy + s * 0.78);
      ctx.lineTo(hx - s * 0.62, hy + s * 0.78);
      ctx.lineTo(hx - s * 0.62, hy - s * 0.05);
      ctx.lineTo(hx - s * 0.95, hy - s * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Crisp current-ship inner accent & selected-hex outline rendered on top of interlocking borders
    if (currentCenter) {
      ctx.save();
      traceFlatTopHex(currentCenter.x, currentCenter.y, Math.max(2, drawR - 2));
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    if (selectedCenter) {
      ctx.save();
      traceFlatTopHex(selectedCenter.x, selectedCenter.y, drawR);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.1;
      ctx.stroke();
      ctx.restore();
    }

    // Decoded Salvage-Triggered Leads / Distress Signal Beacons (visible even through unexplored fog)
    if (state.salvageLeads && state.salvageLeads.length > 0) {
      ctx.save();
      for (const lead of state.salvageLeads) {
        if (lead.resolved) continue;
        const plane = axialToHexPlane(lead.targetQ, lead.targetR);
        const sx = halfW + (plane.x - cx) * hexR;
        const sy = halfH + (plane.y - cy) * hexR;
        if (
          sx < -hexR * 1.5 ||
          sx > width + hexR * 1.5 ||
          sy < -hexR * 1.5 ||
          sy > height + hexR * 1.5
        ) {
          continue;
        }

        const beaconColor =
          lead.kind === 'ANOMALY_SIGNAL'
            ? '#C084FC'
            : lead.kind === 'WRECK_FIELD'
              ? '#F59E0B'
              : '#34D399';
        traceFlatTopHex(sx, sy, Math.max(2, drawR - 1.4));
        ctx.strokeStyle = beaconColor;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([Math.max(2.5, hexR * 0.16), Math.max(2, hexR * 0.12)]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Center signal diamond pip
        const pr = Math.max(3, Math.min(5.2, hexR * 0.2));
        ctx.beginPath();
        ctx.moveTo(sx, sy - pr);
        ctx.lineTo(sx + pr, sy);
        ctx.lineTo(sx, sy + pr);
        ctx.lineTo(sx - pr, sy);
        ctx.closePath();
        ctx.fillStyle = beaconColor;
        ctx.fill();
      }
      ctx.restore();
    }

    // Merged Stellaris-style Outer Territory Borders & Frontier Outpost pips
    if (claimedHexCells.length > 0) {
      const borderR = hexR - gap * 0.35;
      const bHr = borderR * 0.5;
      const bAp = borderR * SQRT3 * 0.5;
      const neighborOffsets: ReadonlyArray<readonly [number, number]> = [
        [1, 0],   // SE: v0 -> v1
        [0, 1],   // S:  v1 -> v2
        [-1, 1],  // SW: v2 -> v3
        [-1, 0],  // NW: v3 -> v4
        [0, -1],  // N:  v4 -> v5
        [1, -1],  // NE: v5 -> v0
      ];

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Soft outer glow pass
      ctx.beginPath();
      for (const cell of claimedHexCells) {
        const verts: ReadonlyArray<readonly [number, number]> = [
          [cell.midX + borderR, cell.midY],
          [cell.midX + bHr, cell.midY + bAp],
          [cell.midX - bHr, cell.midY + bAp],
          [cell.midX - borderR, cell.midY],
          [cell.midX - bHr, cell.midY - bAp],
          [cell.midX + bHr, cell.midY - bAp],
        ];
        for (let e = 0; e < 6; e++) {
          const [dq, dr] = neighborOffsets[e];
          if (isSectorClaimed(state, cell.q + dq, cell.r + dr)) continue;
          const vA = verts[e];
          const vB = verts[(e + 1) % 6];
          ctx.moveTo(vA[0], vA[1]);
          ctx.lineTo(vB[0], vB[1]);
        }
      }
      ctx.strokeStyle = `rgba(${territoryRgb}, 0.28)`;
      ctx.lineWidth = Math.max(3.6, Math.min(6.5, hexR * 0.2));
      ctx.stroke();

      // Crisp inner territory border line
      ctx.strokeStyle = `rgba(${territoryRgb}, 0.92)`;
      ctx.lineWidth = Math.max(1.5, Math.min(2.6, hexR * 0.085));
      ctx.stroke();

      // Compact Frontier Outpost diamond markers on non-capital claimed hexes
      if (hexR >= 9) {
        const pipR = Math.max(2.6, Math.min(4.8, hexR * 0.16));
        for (const cell of claimedHexCells) {
          if (cell.isHome) continue;
          const px = cell.midX + drawR * 0.44;
          const py = cell.midY - drawR * 0.42;
          ctx.beginPath();
          ctx.moveTo(px, py - pipR);
          ctx.lineTo(px + pipR, py);
          ctx.lineTo(px, py + pipR);
          ctx.lineTo(px - pipR, py);
          ctx.closePath();
          ctx.fillStyle = territoryPrimaryHex;
          ctx.fill();
          ctx.strokeStyle = '#04070F';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // Stellaris-style player empire name label centered over visible claimed cluster
      if (hexR >= 14) {
        const avgX =
          claimedHexCells.reduce((s, c) => s + c.midX, 0) /
          claimedHexCells.length;
        const avgY =
          claimedHexCells.reduce((s, c) => s + c.midY, 0) /
          claimedHexCells.length;
        const fontSize = Math.max(8, Math.min(12, hexR * 0.32));
        const empireLabel = (
          state.playerIdentity?.empireName ?? 'Starway Charter'
        ).toUpperCase();
        ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(4, 7, 15, 0.82)';
        ctx.fillText(empireLabel, avgX + 1, avgY + drawR * 0.56 + 1);
        ctx.fillStyle = territoryPrimaryHex;
        ctx.fillText(empireLabel, avgX, avgY + drawR * 0.56);
      }
      ctx.restore();
    }

    // Merged Stellaris-style Outer Territory Borders for Independent NPC Enclaves (fog-of-war aware)
    if (state.npcFactions && state.npcFactions.length > 0) {
      const borderR = hexR - gap * 0.35;
      const bHr = borderR * 0.5;
      const bAp = borderR * SQRT3 * 0.5;
      const neighborOffsets: ReadonlyArray<readonly [number, number]> = [
        [1, 0],
        [0, 1],
        [-1, 1],
        [-1, 0],
        [0, -1],
        [1, -1],
      ];

      for (const faction of state.npcFactions) {
        const factionKeySet = new Set(
          faction.claimedCoords.map((c) => `${c.q},${c.r}`),
        );
        const visibleCells: Array<{
          q: number;
          r: number;
          midX: number;
          midY: number;
          isCapital: boolean;
        }> = [];

        for (const coord of faction.claimedCoords) {
          const disc = getDiscoveryState(state.discovery, coord.q, coord.r);
          if (disc !== 'VISITED' && disc !== 'SCANNED') continue;
          const plane = axialToHexPlane(coord.q, coord.r);
          const midX = halfW + (plane.x - cx) * hexR;
          const midY = halfH + (plane.y - cy) * hexR;
          if (
            midX < -hexR * 2 ||
            midX > width + hexR * 2 ||
            midY < -hexR * 2 ||
            midY > height + hexR * 2
          ) {
            continue;
          }
          visibleCells.push({
            q: coord.q,
            r: coord.r,
            midX,
            midY,
            isCapital:
              coord.q === faction.capitalQ && coord.r === faction.capitalR,
          });
        }

        if (visibleCells.length === 0) continue;

        ctx.save();
        // Translucent faction territory fill
        for (const cell of visibleCells) {
          traceFlatTopHex(cell.midX, cell.midY, Math.max(2, drawR - 0.5));
          ctx.fillStyle = `rgba(${faction.colorRgb}, 0.13)`;
          ctx.fill();
        }

        // Merged outer border pass
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (const cell of visibleCells) {
          const verts: ReadonlyArray<readonly [number, number]> = [
            [cell.midX + borderR, cell.midY],
            [cell.midX + bHr, cell.midY + bAp],
            [cell.midX - bHr, cell.midY + bAp],
            [cell.midX - borderR, cell.midY],
            [cell.midX - bHr, cell.midY - bAp],
            [cell.midX + bHr, cell.midY - bAp],
          ];
          for (let e = 0; e < 6; e++) {
            const [dq, dr] = neighborOffsets[e];
            if (factionKeySet.has(`${cell.q + dq},${cell.r + dr}`)) continue;
            const vA = verts[e];
            const vB = verts[(e + 1) % 6];
            ctx.moveTo(vA[0], vA[1]);
            ctx.lineTo(vB[0], vB[1]);
          }
        }
        ctx.strokeStyle = `rgba(${faction.colorRgb}, 0.3)`;
        ctx.lineWidth = Math.max(3.5, Math.min(6, hexR * 0.2));
        ctx.stroke();

        ctx.strokeStyle = `rgba(${faction.colorRgb}, 0.9)`;
        ctx.lineWidth = Math.max(1.5, Math.min(2.5, hexR * 0.085));
        ctx.stroke();

        // Capital outpost square pip
        const capCell = visibleCells.find((c) => c.isCapital);
        if (capCell && hexR >= 10) {
          const sz = Math.max(3, Math.min(5, hexR * 0.16));
          ctx.fillStyle = faction.colorHex;
          ctx.strokeStyle = '#04070F';
          ctx.lineWidth = 1;
          ctx.fillRect(
            capCell.midX - sz,
            capCell.midY - drawR * 0.48 - sz,
            sz * 2,
            sz * 2,
          );
          ctx.strokeRect(
            capCell.midX - sz,
            capCell.midY - drawR * 0.48 - sz,
            sz * 2,
            sz * 2,
          );
        }

        // Stellaris-style enclave name label centered over visible claimed cluster
        if (hexR >= 14) {
          const avgX =
            visibleCells.reduce((s, c) => s + c.midX, 0) / visibleCells.length;
          const avgY =
            visibleCells.reduce((s, c) => s + c.midY, 0) / visibleCells.length;
          const fontSize = Math.max(8, Math.min(12, hexR * 0.32));
          ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(4, 7, 15, 0.78)';
          ctx.fillText(faction.name.toUpperCase(), avgX + 1, avgY + drawR * 0.56 + 1);
          ctx.fillStyle = faction.colorHex;
          ctx.fillText(faction.name.toUpperCase(), avgX, avgY + drawR * 0.56);
        }
        ctx.restore();
      }
    }

    // Active Multi-Sector Galactic Route polyline & hop nodes
    if (state.galacticRoute && state.galacticRoute.steps.length >= 2) {
      const steps = state.galacticRoute.steps;
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < steps.length; i++) {
        const plane = axialToHexPlane(steps[i].q, steps[i].r);
        const sx = halfW + (plane.x - cx) * hexR;
        const sy = halfH + (plane.y - cy) * hexR;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.88)';
      ctx.lineWidth = Math.max(1.8, Math.min(3.2, hexR * 0.11));
      ctx.setLineDash([Math.max(4, hexR * 0.28), Math.max(3, hexR * 0.18)]);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.setLineDash([]);

      // Intermediate hop pips + destination beacon
      for (let i = 1; i < steps.length; i++) {
        const plane = axialToHexPlane(steps[i].q, steps[i].r);
        const sx = halfW + (plane.x - cx) * hexR;
        const sy = halfH + (plane.y - cy) * hexR;
        const isLast = i === steps.length - 1;
        if (isLast) {
          traceFlatTopHex(sx, sy, Math.max(2, drawR - 1));
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.95)';
          ctx.lineWidth = 2.0;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(3, Math.min(5.5, hexR * 0.19)), 0, Math.PI * 2);
          ctx.fillStyle = '#34D399';
          ctx.fill();
        } else if (hexR >= 10) {
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(2, Math.min(3.5, hexR * 0.12)), 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(110, 231, 183, 0.9)';
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Coordinate ruler labels offset cleanly below the floating translucent header
    const step = hexR < 11 ? 8 : hexR < 16 ? 4 : hexR < 24 ? 2 : 1;
    ctx.font = '500 9.5px "IBM Plex Mono", monospace';
    const topTickY = TOP_HEADER_HEIGHT + 7;

    // Top q column ticks
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let q = startQ; q <= endQ; q++) {
      if (positiveMod(q, step) !== 0 && q !== state.currentGridX) continue;
      const sx = halfW + (1.5 * q - cx) * hexR;
      if (sx < 28 || sx > width - 14) continue;
      ctx.fillStyle =
        q === state.currentGridX
          ? 'rgba(56, 189, 248, 0.95)'
          : 'rgba(148, 163, 184, 0.54)';
      ctx.fillText(String(q), sx, topTickY);
    }

    // Left r row ticks (aligned to the axial column currently near the viewport center)
    const refQ = Math.round((cx * 2) / 3);
    const startLeftR = Math.floor(minPy / SQRT3 - 0.5 * refQ) - 1;
    const endLeftR = Math.ceil(maxPy / SQRT3 - 0.5 * refQ) + 1;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let r = startLeftR; r <= endLeftR; r++) {
      if (positiveMod(r, step) !== 0 && r !== state.currentGridY) continue;
      const sy = halfH + (SQRT3 * (r + 0.5 * refQ) - cy) * hexR;
      if (sy < TOP_HEADER_HEIGHT + 24 || sy > height - PEEK_HEIGHT - 16) continue;
      ctx.fillStyle =
        r === state.currentGridY
          ? 'rgba(56, 189, 248, 0.95)'
          : 'rgba(148, 163, 184, 0.54)';
      ctx.fillText(String(r), 6, sy);
    }
}
