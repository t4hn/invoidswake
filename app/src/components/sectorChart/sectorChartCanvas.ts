import { UniverseState } from "../../types/universe";
import {
  getDiscoveryState,
  getOrGenerateSector,
  isSectorClaimed,
} from "../../simulation/engine";
import { resolvePlayerPrimaryColor } from "../../simulation/identity";
import { axialToHexPlane, SECTOR_HEX_RADIUS, SQRT3 } from "../../simulation/hexMath";
import { hashStringToSeed, SeededRng } from "../../simulation/prng";
import { getHomeStationSprite } from "../../assets/stationSprite";
import { drawShipHullMiniSilhouette } from "../../canvas/ship";
import { drawVoidgateGlyph } from "../../canvas/voidgates";
import { drawLeisureStationGlyph } from "../../canvas/leisureStation";
import { resolveActiveSectorLeisureStation } from "../../simulation/leisure";
import {
  getArchetypeAccentColor,
  getBioSpeciesAccentColor,
  getPhenomenonAccentColor,
  getSectorSystemCenter,
  sectorKey,
  START_GRID_X,
  START_GRID_Y,
} from "../../simulation/worldGen";
import { getActiveShipSpec } from "../../simulation/ships";
import type { SectorData, SpectralClass, Vec2 } from "../../types/universe";

export const BASE_HEX_RADIUS = 22;
export const TOP_HEADER_HEIGHT = 56;
export const PEEK_HEIGHT = 68;

const HEX_NEIGHBOR_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],   // SE
  [0, 1],   // S
  [-1, 1],  // SW
  [-1, 0],  // NW
  [0, -1],  // N
  [1, -1],  // NE
];

interface SpectralMarkerStyle {
  coreScale: number;
  glowScale: number;
  glowAlpha: number;
}

function getSpectralMarkerStyle(
  spectralClass: SpectralClass | null | undefined,
): SpectralMarkerStyle {
  switch (spectralClass) {
    case 'O':
      return { coreScale: 1.32, glowScale: 3.1, glowAlpha: 0.62 };
    case 'B':
      return { coreScale: 1.2, glowScale: 2.75, glowAlpha: 0.54 };
    case 'A':
      return { coreScale: 1.08, glowScale: 2.4, glowAlpha: 0.46 };
    case 'F':
      return { coreScale: 1.0, glowScale: 2.2, glowAlpha: 0.4 };
    case 'G':
      return { coreScale: 0.94, glowScale: 2.05, glowAlpha: 0.36 };
    case 'K':
      return { coreScale: 0.84, glowScale: 1.8, glowAlpha: 0.3 };
    case 'M':
      return { coreScale: 0.72, glowScale: 1.55, glowAlpha: 0.25 };
    default:
      return { coreScale: 0.95, glowScale: 2.0, glowAlpha: 0.34 };
  }
}

function drawSoftStarGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  hexColor: string,
  alpha: number,
): void {
  const rgb = hexToRgbTriplet(hexColor);
  const grad = ctx.createRadialGradient(x, y, 0, x, y, outerR);
  grad.addColorStop(0, `rgba(${rgb}, ${alpha.toFixed(3)})`);
  grad.addColorStop(0.42, `rgba(${rgb}, ${(alpha * 0.42).toFixed(3)})`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, outerR, 0, Math.PI * 2);
  ctx.fill();
}

function drawDiffractionSpikes(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  hexColor: string,
  alpha: number,
): void {
  const rgb = hexToRgbTriplet(hexColor);
  ctx.save();
  ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
  ctx.lineWidth = 0.85;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - radius, y);
  ctx.lineTo(x + radius, y);
  ctx.moveTo(x, y - radius);
  ctx.lineTo(x, y + radius);
  ctx.stroke();

  const diag = radius * 0.54;
  ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.55).toFixed(3)})`;
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(x - diag, y - diag);
  ctx.lineTo(x + diag, y + diag);
  ctx.moveTo(x + diag, y - diag);
  ctx.lineTo(x - diag, y + diag);
  ctx.stroke();
  ctx.restore();
}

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

const CHART_BG_TILE_SIZE = 320;
const CHART_BG_STAR_COUNT = 42;
const CHART_BG_CORE_PARALLAX = 0.12;
const CHART_BG_STAR_PARALLAX = 0.3;

interface ChartBgStar {
  x: number;
  y: number;
  size: number;
  alpha: number;
  rgb: string;
}

const chartBgStarTileCache = new Map<string, ChartBgStar[]>();

function getChartBgStarTile(globalSeed: string): ChartBgStar[] {
  const cached = chartBgStarTileCache.get(globalSeed);
  if (cached) return cached;

  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::CHART_PARALLAX_STARS_V1`),
  );
  const stars: ChartBgStar[] = [];
  for (let i = 0; i < CHART_BG_STAR_COUNT; i++) {
    const toneRoll = rng.next();
    const rgb =
      toneRoll < 0.48
        ? '219, 234, 254' // subtle blue-white
        : toneRoll < 0.78
          ? '226, 232, 240' // soft cool white
          : '254, 243, 199'; // pale gold
    stars.push({
      x: rng.range(0, CHART_BG_TILE_SIZE),
      y: rng.range(0, CHART_BG_TILE_SIZE),
      size: rng.range(0.5, 1.2),
      alpha: rng.range(0.15, 0.35),
      rgb,
    });
  }

  if (chartBgStarTileCache.size >= 6) {
    const oldestKey = chartBgStarTileCache.keys().next().value;
    if (oldestKey !== undefined) chartBgStarTileCache.delete(oldestKey);
  }
  chartBgStarTileCache.set(globalSeed, stars);
  return stars;
}

function drawChartParallaxBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cx: number,
  cy: number,
  zoom: number,
  hexR: number,
  globalSeed: string,
): void {
  const halfW = width * 0.5;
  const halfH = height * 0.5;

  // Base deep obsidian-blue void
  ctx.fillStyle = '#04070F';
  ctx.fillRect(0, 0, width, height);

  // Layer 1: Distant Galactic Core & Dust Wash (~0.12x pan parallax, gentle zoom scaling)
  const startPlane = axialToHexPlane(START_GRID_X, START_GRID_Y);
  const panPxX = (cx - startPlane.x) * hexR;
  const panPxY = (cy - startPlane.y) * hexR;
  const zoomScale = 0.88 + Math.max(-0.18, Math.min(0.45, (zoom - 1) * 0.16));

  const coreX = halfW - panPxX * CHART_BG_CORE_PARALLAX + width * 0.06;
  const coreY = halfH - panPxY * CHART_BG_CORE_PARALLAX - height * 0.05;
  const coreR = Math.max(width, height) * 0.88 * zoomScale;

  const coreGrad = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, coreR);
  coreGrad.addColorStop(0, 'rgba(217, 155, 86, 0.095)');
  coreGrad.addColorStop(0.28, 'rgba(116, 86, 152, 0.072)');
  coreGrad.addColorStop(0.6, 'rgba(28, 42, 86, 0.08)');
  coreGrad.addColorStop(1, 'rgba(4, 7, 15, 0)');
  ctx.fillStyle = coreGrad;
  ctx.fillRect(0, 0, width, height);

  // Soft secondary cool-indigo dust lobe for gentle galactic asymmetry
  const dustX = halfW - panPxX * CHART_BG_CORE_PARALLAX - width * 0.24;
  const dustY = halfH - panPxY * CHART_BG_CORE_PARALLAX + height * 0.18;
  const dustR = Math.max(width, height) * 0.65 * zoomScale;

  const dustGrad = ctx.createRadialGradient(dustX, dustY, 0, dustX, dustY, dustR);
  dustGrad.addColorStop(0, 'rgba(56, 84, 156, 0.068)');
  dustGrad.addColorStop(0.52, 'rgba(30, 41, 82, 0.036)');
  dustGrad.addColorStop(1, 'rgba(4, 7, 15, 0)');
  ctx.fillStyle = dustGrad;
  ctx.fillRect(0, 0, width, height);

  // Layer 2: Mid-depth seamlessly tiling background starfield (~0.30x pan parallax)
  const stars = getChartBgStarTile(globalSeed);
  const offsetX = positiveMod(
    -cx * hexR * CHART_BG_STAR_PARALLAX,
    CHART_BG_TILE_SIZE,
  );
  const offsetY = positiveMod(
    -cy * hexR * CHART_BG_STAR_PARALLAX,
    CHART_BG_TILE_SIZE,
  );

  for (let tx = offsetX - CHART_BG_TILE_SIZE; tx < width; tx += CHART_BG_TILE_SIZE) {
    for (let ty = offsetY - CHART_BG_TILE_SIZE; ty < height; ty += CHART_BG_TILE_SIZE) {
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const sx = tx + s.x;
        const sy = ty + s.y;
        if (sx < -2 || sx > width + 2 || sy < -2 || sy > height + 2) continue;
        ctx.fillStyle = `rgba(${s.rgb}, ${s.alpha.toFixed(3)})`;
        ctx.fillRect(sx - s.size * 0.5, sy - s.size * 0.5, s.size, s.size);
      }
    }
  }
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

    // Clear & draw multi-layer parallax deep-space backdrop behind the hex map
    drawChartParallaxBackdrop(
      ctx,
      width,
      height,
      cx,
      cy,
      zoom,
      hexR,
      state.globalSeed,
    );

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

    interface VisibleChartCell {
      q: number;
      r: number;
      midX: number;
      midY: number;
      key: string;
      disc: ReturnType<typeof getDiscoveryState>;
      sector: SectorData | undefined;
      isCurrent: boolean;
      isSelected: boolean;
      isBookmarked: boolean;
      isHome: boolean;
      isClaimed: boolean;
      isFrontierFringe: boolean;
    }

    const visibleCells: VisibleChartCell[] = [];
    for (let q = startQ; q <= endQ; q++) {
      const startR = Math.floor(minPy / SQRT3 - 0.5 * q) - 1;
      const endR = Math.ceil(maxPy / SQRT3 - 0.5 * q) + 1;

      for (let r = startR; r <= endR; r++) {
        const planeX = 1.5 * q;
        const planeY = SQRT3 * (r + 0.5 * q);
        const midX = halfW + (planeX - cx) * hexR;
        const midY = halfH + (planeY - cy) * hexR;

        if (
          midX < -hexR * 1.4 ||
          midX > width + hexR * 1.4 ||
          midY < -hexR * 1.4 ||
          midY > height + hexR * 1.4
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

        let isFrontierFringe = false;
        if (disc === 'UNEXPLORED') {
          for (let e = 0; e < HEX_NEIGHBOR_OFFSETS.length; e++) {
            const [dq, dr] = HEX_NEIGHBOR_OFFSETS[e];
            if (getDiscoveryState(state.discovery, q + dq, r + dr) !== 'UNEXPLORED') {
              isFrontierFringe = true;
              break;
            }
          }
        }

        visibleCells.push({
          q,
          r,
          midX,
          midY,
          key,
          disc,
          sector,
          isCurrent,
          isSelected,
          isBookmarked,
          isHome,
          isClaimed,
          isFrontierFringe,
        });
      }
    }

    // PASS 1: Seamless overlapping radial washes for charted regions, star clusters, nebulae, and territory
    for (let i = 0; i < visibleCells.length; i++) {
      const cell = visibleCells[i];
      const { midX, midY, disc, sector, isClaimed, isHome } = cell;
      if (disc === 'UNEXPLORED') continue;

      // Soft galactic region wash (eliminates stepped polygon fills)
      const isCluster = sector?.regionKind === 'STAR_CLUSTER';
      const isArm = sector?.regionKind === 'GALACTIC_ARM';
      const baseR = hexR * (isCluster ? 1.55 : isArm ? 1.42 : 1.32);
      const baseAlpha =
        disc === 'VISITED'
          ? isCluster
            ? 0.24
            : isArm
              ? 0.16
              : 0.08
          : isCluster
            ? 0.14
            : isArm
              ? 0.09
              : 0.05;
      const baseRgb = isCluster
        ? '38, 64, 120'
        : isArm
          ? '24, 42, 82'
          : '18, 30, 58';
      const baseGrad = ctx.createRadialGradient(midX, midY, 0, midX, midY, baseR);
      baseGrad.addColorStop(0, `rgba(${baseRgb}, ${baseAlpha.toFixed(3)})`);
      baseGrad.addColorStop(0.55, `rgba(${baseRgb}, ${(baseAlpha * 0.45).toFixed(3)})`);
      baseGrad.addColorStop(1, `rgba(${baseRgb}, 0)`);
      ctx.fillStyle = baseGrad;
      ctx.beginPath();
      ctx.arc(midX, midY, baseR, 0, Math.PI * 2);
      ctx.fill();

      // Soft Stellaris-style territory tint across Capital & Claimed Frontier sectors
      if (isClaimed) {
        const terrR = hexR * 1.28;
        const terrAlpha = isHome ? 0.22 : 0.15;
        const terrGrad = ctx.createRadialGradient(midX, midY, 0, midX, midY, terrR);
        terrGrad.addColorStop(0, `rgba(${territoryRgb}, ${terrAlpha.toFixed(3)})`);
        terrGrad.addColorStop(0.62, `rgba(${territoryRgb}, ${(terrAlpha * 0.4).toFixed(3)})`);
        terrGrad.addColorStop(1, `rgba(${territoryRgb}, 0)`);
        ctx.fillStyle = terrGrad;
        ctx.beginPath();
        ctx.arc(midX, midY, terrR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Seamless overlapping radial nebula clouds (~1.35x hex radius fading to 0 alpha)
      if (sector && sector.nebula.isNebula) {
        const nebR = hexR * 1.42;
        const nebAlpha =
          disc === 'VISITED'
            ? 0.2 + sector.nebula.intensity * 0.18
            : 0.11 + sector.nebula.intensity * 0.11;
        const nebGrad = ctx.createRadialGradient(midX, midY, 0, midX, midY, nebR);
        nebGrad.addColorStop(0, `rgba(${sector.nebula.rgb}, ${nebAlpha.toFixed(3)})`);
        nebGrad.addColorStop(
          0.48,
          `rgba(${sector.nebula.secondaryRgb || sector.nebula.rgb}, ${(nebAlpha * 0.48).toFixed(3)})`,
        );
        nebGrad.addColorStop(1, `rgba(${sector.nebula.rgb}, 0)`);
        ctx.fillStyle = nebGrad;
        ctx.beginPath();
        ctx.arc(midX, midY, nebR, 0, Math.PI * 2);
        ctx.fill();
      } else if (
        disc === 'VISITED' &&
        sector &&
        sector.archetype !== 'FRONTIER_STANDARD'
      ) {
        const archRgb =
          sector.archetype === 'BELT_CLUSTER'
            ? '217, 119, 6'
            : sector.archetype === 'FORGE_SYSTEM'
              ? '249, 115, 22'
              : sector.archetype === 'SHIP_GRAVEYARD'
                ? '100, 116, 139'
                : sector.archetype === 'RELIC_ANOMALY'
                  ? '168, 85, 247'
                  : '45, 212, 191';
        const archR = hexR * 1.25;
        const archGrad = ctx.createRadialGradient(midX, midY, 0, midX, midY, archR);
        archGrad.addColorStop(0, `rgba(${archRgb}, 0.16)`);
        archGrad.addColorStop(0.55, `rgba(${archRgb}, 0.06)`);
        archGrad.addColorStop(1, `rgba(${archRgb}, 0)`);
        ctx.fillStyle = archGrad;
        ctx.beginPath();
        ctx.arc(midX, midY, archR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // PASS 2: Deterministic ultra-faint micro-star ribbon dust across GALACTIC_ARM & STAR_CLUSTER sectors
    if (hexR >= 8) {
      for (let i = 0; i < visibleCells.length; i++) {
        const cell = visibleCells[i];
        const { q, r, midX, midY, disc, sector } = cell;
        if (disc === 'UNEXPLORED' || !sector) continue;
        if (sector.regionKind !== 'GALACTIC_ARM' && sector.regionKind !== 'STAR_CLUSTER') {
          continue;
        }
        const isCluster = sector.regionKind === 'STAR_CLUSTER';
        const dustCount = isCluster ? 14 : 6;
        const dustRng = new SeededRng(
          hashStringToSeed(`${state.globalSeed}::CHART_DUST::${q},${r}`),
        );
        const scatterR = hexR * 1.12;
        const visibilityMult = disc === 'VISITED' ? 1.0 : 0.62;

        for (let d = 0; d < dustCount; d++) {
          const angle = dustRng.range(0, Math.PI * 2);
          const dist = Math.sqrt(dustRng.next()) * scatterR;
          const dx = midX + Math.cos(angle) * dist;
          const dy = midY + Math.sin(angle) * dist;
          const edgeFade = Math.max(0, 1 - dist / (scatterR * 1.08));
          const alpha =
            (isCluster ? dustRng.range(0.14, 0.34) : dustRng.range(0.08, 0.22)) *
            visibilityMult *
            edgeFade;
          if (alpha < 0.025) continue;
          const size = dustRng.next() < 0.3 ? 1.05 : 0.75;
          const toneRoll = dustRng.next();
          const dustRgb =
            toneRoll < 0.5
              ? '203, 213, 225'
              : toneRoll < 0.8
                ? '147, 197, 253'
                : '253, 230, 138';
          ctx.fillStyle = `rgba(${dustRgb}, ${alpha.toFixed(3)})`;
          ctx.fillRect(dx - size * 0.5, dy - size * 0.5, size, size);
        }
      }
    }

    // PASS 3: Ultra-subtle hairline hex guides (frontier fringe only), markers, labels, and badges
    const worldHexRadius =
      state.sectorHexRadius > 0 ? state.sectorHexRadius : SECTOR_HEX_RADIUS;

    for (let i = 0; i < visibleCells.length; i++) {
      const cell = visibleCells[i];
      const { q, r, midX, midY, disc, sector, isBookmarked, isFrontierFringe } = cell;

      // Completely omit unexplored hex outlines beyond the 1-hex frontier fringe
      if (disc === 'UNEXPLORED' && !isFrontierFringe) {
        continue;
      }

      traceFlatTopHex(midX, midY, drawR);
      if (disc === 'UNEXPLORED') {
        // Soft fading frontier fringe stroke (no full background board-game grid)
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.14)';
        ctx.lineWidth = 0.75;
        ctx.stroke();
        continue;
      }

      const hazardBorder =
        (disc === 'VISITED' || disc === 'SCANNED') &&
        sector &&
        sector.hazardClass >= 2
          ? sector.hazardClass >= 3
            ? 'rgba(239, 68, 68, 0.78)'
            : 'rgba(245, 158, 11, 0.72)'
          : null;
      const archBorder =
        disc === 'VISITED' &&
        sector &&
        sector.archetype !== 'FRONTIER_STANDARD'
          ? `${getArchetypeAccentColor(sector.archetype)}44`
          : null;

      ctx.strokeStyle = isBookmarked
        ? 'rgba(245, 158, 11, 0.62)'
        : hazardBorder
          ? hazardBorder
          : archBorder
            ? archBorder
            : disc === 'VISITED'
              ? 'rgba(148, 163, 184, 0.085)'
              : 'rgba(100, 116, 139, 0.055)';
      ctx.lineWidth = hazardBorder
        ? 1.35
        : isBookmarked
          ? 1.15
          : archBorder
            ? 0.95
            : 0.75;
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
      if (disc === 'SCANNED' && sector && sector.stars.length > 0) {
        const markerOffset = computeChartStarMarkerOffset(
          sector,
          drawR,
          worldHexRadius,
        );
        const pingX = midX + markerOffset.x;
        const pingY = midY + markerOffset.y;
        const primaryStyle = getSpectralMarkerStyle(sector.stars[0]?.spectralClass);
        const pingR = Math.max(3, cellRef * 0.19 * (0.85 + primaryStyle.coreScale * 0.18));
        ctx.save();
        ctx.strokeStyle =
          sector.kind === 'EXOTIC_SYSTEM'
            ? 'rgba(245, 158, 11, 0.52)'
            : 'rgba(56, 189, 248, 0.46)';
        ctx.lineWidth = 1.05;
        ctx.setLineDash([2.5, 2.5]);
        ctx.beginPath();
        ctx.arc(pingX, pingY, pingR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle =
          sector.kind === 'EXOTIC_SYSTEM'
            ? 'rgba(245, 158, 11, 0.78)'
            : 'rgba(56, 189, 248, 0.72)';
        ctx.beginPath();
        ctx.arc(
          pingX,
          pingY,
          Math.max(1.4, cellRef * 0.06 * primaryStyle.coreScale),
          0,
          Math.PI * 2,
        );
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
          const specStyle = getSpectralMarkerStyle(primary.spectralClass);
          const sr = Math.max(2.0, cellRef * 0.122 * specStyle.coreScale);
          drawSoftStarGlow(
            ctx,
            markerX,
            markerY,
            sr * specStyle.glowScale,
            primary.color,
            specStyle.glowAlpha,
          );
          if (
            primary.spectralClass === 'O' ||
            primary.spectralClass === 'B' ||
            primary.spectralClass === 'A'
          ) {
            drawDiffractionSpikes(
              ctx,
              markerX,
              markerY,
              sr * (primary.spectralClass === 'O' ? 2.5 : primary.spectralClass === 'B' ? 2.15 : 1.75),
              primary.coreColor || primary.color,
              primary.spectralClass === 'O' ? 0.58 : 0.42,
            );
          }
          ctx.fillStyle = primary.color;
          ctx.beginPath();
          ctx.arc(markerX, markerY, sr, 0, Math.PI * 2);
          ctx.fill();
          if (primary.coreColor) {
            ctx.fillStyle = primary.coreColor;
            ctx.beginPath();
            ctx.arc(markerX, markerY, sr * 0.48, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (sector.kind === 'BINARY_STAR') {
          const s0 = getSpectralMarkerStyle(sector.stars[0]?.spectralClass);
          const s1 = getSpectralMarkerStyle(sector.stars[1]?.spectralClass);
          const baseSr = Math.max(1.85, cellRef * 0.098);
          const r0 = baseSr * (0.7 + s0.coreScale * 0.3);
          const r1 = baseSr * 0.82 * (0.7 + s1.coreScale * 0.3);
          const c0 = sector.stars[0]?.color ?? '#FCD34D';
          const c1 = sector.stars[1]?.color ?? '#93C5FD';
          drawSoftStarGlow(ctx, markerX - baseSr * 1.05, markerY - baseSr * 0.24, r0 * s0.glowScale * 0.85, c0, s0.glowAlpha * 0.85);
          drawSoftStarGlow(ctx, markerX + baseSr * 1.05, markerY + baseSr * 0.34, r1 * s1.glowScale * 0.85, c1, s1.glowAlpha * 0.8);
          ctx.fillStyle = c0;
          ctx.beginPath();
          ctx.arc(markerX - baseSr * 1.05, markerY - baseSr * 0.24, r0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = c1;
          ctx.beginPath();
          ctx.arc(markerX + baseSr * 1.05, markerY + baseSr * 0.34, r1, 0, Math.PI * 2);
          ctx.fill();
        } else if (sector.kind === 'TRINARY_STAR') {
          const s0 = getSpectralMarkerStyle(sector.stars[0]?.spectralClass);
          const baseSr = Math.max(1.65, cellRef * 0.084);
          const c0 = sector.stars[0]?.color ?? '#FCD34D';
          const c1 = sector.stars[1]?.color ?? '#93C5FD';
          const c2 = sector.stars[2]?.color ?? '#FB923C';
          drawSoftStarGlow(ctx, markerX, markerY, baseSr * s0.glowScale * 1.45, c0, s0.glowAlpha * 0.7);
          ctx.fillStyle = c0;
          ctx.beginPath();
          ctx.arc(markerX, markerY - baseSr * 1.15, baseSr * (0.76 + s0.coreScale * 0.24), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = c1;
          ctx.beginPath();
          ctx.arc(markerX - baseSr * 1.1, markerY + baseSr * 0.86, baseSr * 0.85, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = c2;
          ctx.beginPath();
          ctx.arc(markerX + baseSr * 1.1, markerY + baseSr * 0.86, baseSr * 0.85, 0, Math.PI * 2);
          ctx.fill();
        } else if (sector.kind === 'EXOTIC_SYSTEM' && primary) {
          const sr = Math.max(2.6, cellRef * 0.125);
          if (primary.objectKind === 'BLACK_HOLE') {
            drawSoftStarGlow(ctx, markerX, markerY, sr * 3.0, '#F59E0B', 0.42);
            drawDiffractionSpikes(ctx, markerX, markerY, sr * 2.2, '#FEF3C7', 0.28);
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
            drawSoftStarGlow(ctx, markerX, markerY, sr * 2.9, '#67E8F9', 0.48);
            drawDiffractionSpikes(ctx, markerX, markerY, sr * 2.15, '#ECFEFF', 0.34);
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
            drawSoftStarGlow(ctx, markerX, markerY, sr * 2.6, '#BAE6FD', 0.46);
            drawDiffractionSpikes(ctx, markerX, markerY, sr * 1.9, '#FFFFFF', 0.42);
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(markerX, markerY, sr * 0.7, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (sector.pois.length > 0) {
          const primaryPoi = sector.pois[0];
          const sr = Math.max(3.2, cellRef * 0.14);
          const poiColor = primaryPoi.color;
          ctx.save();
          drawSoftStarGlow(ctx, midX, iconY, sr * 1.9, poiColor, 0.24);
          ctx.strokeStyle = poiColor;
          ctx.fillStyle = poiColor;
          ctx.lineWidth = 1.1;

          if (primaryPoi.kind === 'ROGUE_PLANET') {
            ctx.beginPath();
            ctx.arc(midX, iconY, sr * 0.68, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(midX - sr * 0.18, iconY - sr * 0.14, sr * 0.42, Math.PI * 0.2, Math.PI * 1.3);
            ctx.fill();
          } else if (primaryPoi.kind === 'COMET_CLUSTER') {
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(midX - sr * 0.9, iconY + sr * 0.65);
            ctx.lineTo(midX + sr * 0.35, iconY - sr * 0.25);
            ctx.moveTo(midX - sr * 0.55, iconY + sr * 0.85);
            ctx.lineTo(midX + sr * 0.45, iconY + sr * 0.05);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(midX + sr * 0.45, iconY - sr * 0.2, sr * 0.32, 0, Math.PI * 2);
            ctx.fill();
          } else if (primaryPoi.kind === 'ANCIENT_RUINS') {
            ctx.beginPath();
            ctx.moveTo(midX, iconY - sr * 0.95);
            ctx.lineTo(midX + sr * 0.95, iconY);
            ctx.lineTo(midX, iconY + sr * 0.95);
            ctx.lineTo(midX - sr * 0.95, iconY);
            ctx.closePath();
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(midX, iconY, sr * 0.26, 0, Math.PI * 2);
            ctx.fill();
          } else if (primaryPoi.kind === 'DENSE_NEBULA_POCKET') {
            ctx.globalAlpha = 0.82;
            ctx.beginPath();
            ctx.arc(midX - sr * 0.28, iconY + sr * 0.12, sr * 0.5, 0, Math.PI * 2);
            ctx.arc(midX + sr * 0.26, iconY - sr * 0.12, sr * 0.44, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
            ctx.beginPath();
            ctx.arc(midX, iconY, sr * 0.2, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Salvage / Signal POI: crisp crosshair beacon with center pip
            const gapR = sr * 0.42;
            ctx.beginPath();
            ctx.moveTo(midX - sr * 0.9, iconY);
            ctx.lineTo(midX - gapR, iconY);
            ctx.moveTo(midX + gapR, iconY);
            ctx.lineTo(midX + sr * 0.9, iconY);
            ctx.moveTo(midX, iconY - sr * 0.9);
            ctx.lineTo(midX, iconY - gapR);
            ctx.moveTo(midX, iconY + gapR);
            ctx.lineTo(midX, iconY + sr * 0.9);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(midX, iconY, sr * 0.26, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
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

      // Player ship current sector beacon tucked near NE vertex (active hull silhouette)
      if (cell.isCurrent) {
        const badgeR = Math.max(4.4, Math.min(7.2, hexR * 0.24));
        const bx = midX + halfDrawR * 0.72;
        const by = midY - apothem * 0.56;
        const activeSpec = getActiveShipSpec(
          state.hangarShips,
          state.activeShipId,
        );
        ctx.save();
        ctx.fillStyle = 'rgba(4, 7, 15, 0.88)';
        ctx.beginPath();
        ctx.arc(bx, by, badgeR * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 0.85;
        ctx.stroke();

        ctx.translate(bx, by);
        ctx.rotate(state.ship.angle);
        drawShipHullMiniSilhouette(
          ctx,
          activeSpec.hullType,
          Math.max(0.56, badgeR / 7.4),
          '#38BDF8',
          '#E0F2FE',
        );
        ctx.restore();
      }
    }

    // Distinct Home Base Beacon highlight & orbital station sprite glyph on top of borders
    if (homeCenter) {
      ctx.save();
      traceFlatTopHex(homeCenter.x, homeCenter.y, Math.max(2, drawR - 1.2));
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 1.65;
      ctx.stroke();

      // Home Capital Station sprite badge perched at top-center of hex
      const s = Math.max(5.8, Math.min(10.5, hexR * 0.34));
      const hx = homeCenter.x;
      const hy = homeCenter.y - apothem * 0.62;

      ctx.fillStyle = 'rgba(4, 7, 15, 0.92)';
      ctx.beginPath();
      ctx.arc(hx, hy, s * 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
      ctx.lineWidth = 1.0;
      ctx.stroke();

      const stationSprite = getHomeStationSprite(state.activeStationSkinId);
      if (stationSprite) {
        const spriteSize = s * 1.56;
        ctx.save();
        ctx.beginPath();
        ctx.arc(hx, hy, s * 0.82, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(
          stationSprite,
          hx - spriteSize * 0.5,
          hy - spriteSize * 0.5,
          spriteSize,
          spriteSize,
        );
        ctx.restore();
      } else {
        // Minimal golden ring fallback while sprite finishes loading
        ctx.strokeStyle = '#FBBF24';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(hx, hy, s * 0.42, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#FEF3C7';
        ctx.beginPath();
        ctx.arc(hx, hy, s * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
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

        // Crisp radio signal beacon glyph with soft glow & dark backing for clarity over pings
        const pr = Math.max(4.4, Math.min(7.8, hexR * 0.27));
        drawSoftStarGlow(ctx, sx, sy, pr * 2.1, beaconColor, 0.36);

        ctx.fillStyle = 'rgba(4, 7, 15, 0.88)';
        ctx.beginPath();
        ctx.arc(sx, sy, pr * 0.98, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = beaconColor;
        ctx.lineCap = 'round';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.arc(sx, sy, pr * 0.72, -Math.PI * 0.34, Math.PI * 0.34);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sx, sy, pr * 0.72, Math.PI * 0.66, Math.PI * 1.34);
        ctx.stroke();

        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.arc(sx, sy, pr * 0.46, -Math.PI * 0.38, Math.PI * 0.38);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sx, sy, pr * 0.46, Math.PI * 0.62, Math.PI * 1.38);
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.fillStyle = beaconColor;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1.8, pr * 0.28), 0, Math.PI * 2);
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
        ctx.fillText(empireLabel, avgX + 1, avgY + drawR * 1.04 + 1);
        ctx.fillStyle = territoryPrimaryHex;
        ctx.fillText(empireLabel, avgX, avgY + drawR * 1.04);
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
        // Soft overlapping radial faction territory wash
        const npcWashR = hexR * 1.28;
        for (const cell of visibleCells) {
          const grad = ctx.createRadialGradient(
            cell.midX,
            cell.midY,
            0,
            cell.midX,
            cell.midY,
            npcWashR,
          );
          grad.addColorStop(0, `rgba(${faction.colorRgb}, 0.16)`);
          grad.addColorStop(0.62, `rgba(${faction.colorRgb}, 0.06)`);
          grad.addColorStop(1, `rgba(${faction.colorRgb}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cell.midX, cell.midY, npcWashR, 0, Math.PI * 2);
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
          ctx.fillText(faction.name.toUpperCase(), avgX + 1, avgY + drawR * 1.04 + 1);
          ctx.fillStyle = faction.colorHex;
          ctx.fillText(faction.name.toUpperCase(), avgX, avgY + drawR * 1.04);
        }
        ctx.restore();
      }
    }

    // Discovered Voidgate Network: faint dashed transit filaments & stargate icons
    const discoveredGates = Object.values(state.discoveredVoidgates ?? {});
    if (discoveredGates.length > 0) {
      const gatePoints = discoveredGates.map((gate) => {
        const plane = axialToHexPlane(gate.q, gate.r);
        return {
          gate,
          sx: halfW + (plane.x - cx) * hexR,
          sy: halfH + (plane.y - cy) * hexR,
        };
      });

      if (gatePoints.length >= 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
        ctx.lineWidth = Math.max(1.0, Math.min(1.8, hexR * 0.065));
        ctx.setLineDash([Math.max(3, hexR * 0.22), Math.max(4, hexR * 0.26)]);
        ctx.beginPath();
        for (let i = 0; i < gatePoints.length; i++) {
          for (let j = i + 1; j < gatePoints.length; j++) {
            ctx.moveTo(gatePoints[i].sx, gatePoints[i].sy);
            ctx.lineTo(gatePoints[j].sx, gatePoints[j].sy);
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      const glyphR = Math.max(4.0, Math.min(8.5, hexR * 0.28));
      for (const { gate, sx, sy } of gatePoints) {
        if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;
        const badgeX = sx + drawR * 0.44;
        const badgeY = sy - drawR * 0.36;
        drawVoidgateGlyph(
          ctx,
          badgeX,
          badgeY,
          glyphR,
          gate.isPlayerBuilt ? '#C084FC' : '#38BDF8',
          true,
        );
      }
    }

    // Uncommon NPC Leisure Station icons on Scanned or Visited sectors
    if (hexR >= 9) {
      const leisureGlyphR = Math.max(3.6, Math.min(7.5, hexR * 0.24));
      for (let i = 0; i < visibleCells.length; i++) {
        const cell = visibleCells[i];
        if (cell.disc !== 'SCANNED' && cell.disc !== 'VISITED') continue;
        const leisure = resolveActiveSectorLeisureStation(
          cell.sector,
          state.homeBase,
          state.npcFactions,
        );
        if (!leisure) continue;
        const badgeX = cell.midX + drawR * 0.42;
        const badgeY = cell.midY + drawR * 0.34;
        drawLeisureStationGlyph(
          ctx,
          badgeX,
          badgeY,
          leisureGlyphR,
          leisure.accentColor,
          leisure.secondaryColor,
          true,
        );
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
