import {
  HomeBaseConfig,
  NavigationWaypoint,
  UniverseState,
} from "../../types/universe";
import {
  drawLeisureStationGlyph,
  drawShipHullMiniSilhouette,
  drawVoidgateGlyph,
} from "../../canvas/renderer";
import { getHomeStationSprite } from "../../assets/stationSprite";
import { hashStringToSeed, SeededRng } from "../../simulation/prng";
import {
  getCurrentSector,
  getResolvedOutpostPosition,
  isFallenVoidgateSalvaged,
  isVoidgateAwakened,
  resolveActiveSectorOutpost,
} from "../../simulation/engine";
import {
  getLeisureStationPosition,
  resolveActiveSectorLeisureStation,
} from "../../simulation/leisure";
import {
  getNpcCapitalFactionAt,
  getNpcFactionClaimAt,
  getNpcOutpostPosition,
  getNpcSecondaryInfrastructure,
} from "../../simulation/npcFactions";
import {
  getSalvagePoiStatus,
  isSalvagePoiKind,
} from "../../simulation/salvageCatalog";
import {
  getHexVertices,
  HEX_EDGE_DEFS,
} from "../../simulation/hexMath";
import { isWarpDriveUnlocked } from "../../simulation/progression";
import { getActiveShipSpec } from "../../simulation/ships";
import {
  formatBioSpeciesName,
  formatPhenomenonKindName,
  getAsteroidTransform,
  getCometClusterMotion,
  getMoonPosition,
  getOutpostPosition,
  getPhenomenonAccentColor,
  getPhenomenonPosition,
  getPlanetPosition,
  getPoiPosition,
  getSectorOutpost,
  getSectorSystemCenter,
  getStarPosition,
  resolveWaypointTarget,
} from "../../simulation/worldGen";

export interface SystemMapCamera {
  cx: number;
  cy: number;
  zoom: number;
  width: number;
  height: number;
}

export interface SystemMapRenderParams {
  ctx: CanvasRenderingContext2D;
  canvasWidth: number;
  state: UniverseState;
  cam: SystemMapCamera;
  now: number;
  homeBase: HomeBaseConfig | null;
  activeWaypoint: NavigationWaypoint | null;
  showBioSignatures: boolean;
  showPhenomena: boolean;
}

const SYS_BG_TILE_SIZE = 320;
const SYS_BG_STAR_COUNT = 38;
const SYS_BG_CORE_PARALLAX = 0.12;
const SYS_BG_STAR_PARALLAX = 0.3;

interface SysBgStar {
  x: number;
  y: number;
  size: number;
  alpha: number;
  rgb: string;
}

const sysBgStarTileCache = new Map<string, SysBgStar[]>();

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

function getSysBgStarTile(seedKey: string): SysBgStar[] {
  const cached = sysBgStarTileCache.get(seedKey);
  if (cached) return cached;

  const rng = new SeededRng(hashStringToSeed(`${seedKey}::SYSMAP_BG_STARS_V1`));
  const stars: SysBgStar[] = [];
  for (let i = 0; i < SYS_BG_STAR_COUNT; i++) {
    const toneRoll = rng.next();
    const rgb =
      toneRoll < 0.48
        ? '219, 234, 254'
        : toneRoll < 0.78
          ? '226, 232, 240'
          : '254, 243, 199';
    stars.push({
      x: rng.range(0, SYS_BG_TILE_SIZE),
      y: rng.range(0, SYS_BG_TILE_SIZE),
      size: rng.range(0.5, 1.2),
      alpha: rng.range(0.14, 0.32),
      rgb,
    });
  }
  if (sysBgStarTileCache.size >= 8) {
    const oldest = sysBgStarTileCache.keys().next().value;
    if (oldest !== undefined) sysBgStarTileCache.delete(oldest);
  }
  sysBgStarTileCache.set(seedKey, stars);
  return stars;
}

function drawSoftGlow(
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
  grad.addColorStop(0.45, `rgba(${rgb}, ${(alpha * 0.42).toFixed(3)})`);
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

export function renderSystemMapFrame({
  ctx,
  canvasWidth,
  state,
  cam,
  now,
  homeBase,
  activeWaypoint,
  showBioSignatures,
  showPhenomena,
}: SystemMapRenderParams) {
  const canvas = { width: canvasWidth };
          
          const curSector = getCurrentSector(state);
          
          const dpr = canvas.width / Math.max(1, cam.width);
          const w = cam.width;
          const h = cam.height;
          const z = cam.zoom;

          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          // Base deep obsidian-blue void (aligned with Galactic Star Chart)
          ctx.fillStyle = '#04070F';
          ctx.fillRect(0, 0, w, h);

          // Layer 1: Distant Galactic Core & Dust Wash (~0.12x pan parallax)
          const panPxX = cam.cx * z;
          const panPxY = cam.cy * z;
          const coreX = w * 0.5 - panPxX * SYS_BG_CORE_PARALLAX + w * 0.05;
          const coreY = h * 0.5 - panPxY * SYS_BG_CORE_PARALLAX - h * 0.04;
          const coreR = Math.max(w, h) * 0.85;
          const coreGrad = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, coreR);
          coreGrad.addColorStop(0, 'rgba(217, 155, 86, 0.075)');
          coreGrad.addColorStop(0.3, 'rgba(116, 86, 152, 0.06)');
          coreGrad.addColorStop(0.62, 'rgba(28, 42, 86, 0.07)');
          coreGrad.addColorStop(1, 'rgba(4, 7, 15, 0)');
          ctx.fillStyle = coreGrad;
          ctx.fillRect(0, 0, w, h);

          // Layer 2: Mid-depth tiling background starfield (~0.30x pan parallax)
          const bgStars = getSysBgStarTile(`${state.globalSeed}::${curSector.key}`);
          const bgOffX = positiveMod(-panPxX * SYS_BG_STAR_PARALLAX, SYS_BG_TILE_SIZE);
          const bgOffY = positiveMod(-panPxY * SYS_BG_STAR_PARALLAX, SYS_BG_TILE_SIZE);
          for (let tx = bgOffX - SYS_BG_TILE_SIZE; tx < w; tx += SYS_BG_TILE_SIZE) {
            for (let ty = bgOffY - SYS_BG_TILE_SIZE; ty < h; ty += SYS_BG_TILE_SIZE) {
              for (let i = 0; i < bgStars.length; i++) {
                const s = bgStars[i];
                const sx = tx + s.x;
                const sy = ty + s.y;
                if (sx < -2 || sx > w + 2 || sy < -2 || sy > h + 2) continue;
                ctx.fillStyle = `rgba(${s.rgb}, ${s.alpha.toFixed(3)})`;
                ctx.fillRect(sx - s.size * 0.5, sy - s.size * 0.5, s.size, s.size);
              }
            }
          }

          // Subtle nebula wash blending primary & secondary RGB
          if (curSector.nebula.isNebula) {
            const nebGrad = ctx.createRadialGradient(
              w * 0.5 - panPxX * 0.18,
              h * 0.5 - panPxY * 0.18,
              10,
              w * 0.5 - panPxX * 0.18,
              h * 0.5 - panPxY * 0.18,
              Math.max(w, h) * 0.7,
            );
            const alpha = 0.11 + curSector.nebula.intensity * 0.1;
            nebGrad.addColorStop(0, `rgba(${curSector.nebula.rgb}, ${alpha.toFixed(3)})`);
            nebGrad.addColorStop(
              0.48,
              `rgba(${curSector.nebula.secondaryRgb || curSector.nebula.rgb}, ${(alpha * 0.45).toFixed(3)})`,
            );
            nebGrad.addColorStop(1, 'rgba(4, 7, 15, 0)');
            ctx.fillStyle = nebGrad;
            ctx.fillRect(0, 0, w, h);
          }

          const toScreenX = (wx: number) => w * 0.5 + (wx - cam.cx) * z;
          const toScreenY = (wy: number) => h * 0.5 + (wy - cam.cy) * z;

          // Flat-top hexagonal sector perimeter & clipped 2,500 u schematic grid
          const hexRadius = state.sectorHexRadius;
          const hexVerts = getHexVertices(hexRadius);
          const buildHexPath = () => {
            ctx.beginPath();
            for (let i = 0; i < hexVerts.length; i++) {
              const vx = toScreenX(hexVerts[i].x);
              const vy = toScreenY(hexVerts[i].y);
              if (i === 0) ctx.moveTo(vx, vy);
              else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
          };

          // Soft interior playspace radial wash & subtle clipped coordinate grid
          ctx.save();
          buildHexPath();
          const playGrad = ctx.createRadialGradient(
            toScreenX(0),
            toScreenY(0),
            0,
            toScreenX(0),
            toScreenY(0),
            hexRadius * z * 1.15,
          );
          playGrad.addColorStop(0, 'rgba(18, 30, 58, 0.22)');
          playGrad.addColorStop(0.7, 'rgba(11, 22, 44, 0.14)');
          playGrad.addColorStop(1, 'rgba(4, 7, 15, 0.04)');
          ctx.fillStyle = playGrad;
          ctx.fill();
          ctx.clip();

          const bx1 = toScreenX(-hexRadius);
          const bx2 = toScreenX(hexRadius);
          const by1 = toScreenY(-hexRadius);
          const by2 = toScreenY(hexRadius);

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          const gridStep = 2500;
          const gridLimit = Math.ceil(hexRadius / gridStep) * gridStep;
          for (let g = -gridLimit; g <= gridLimit; g += gridStep) {
            const gx = toScreenX(g);
            const gy = toScreenY(g);
            ctx.moveTo(gx, by1);
            ctx.lineTo(gx, by2);
            ctx.moveTo(bx1, gy);
            ctx.lineTo(bx2, gy);
          }
          ctx.stroke();

          // Center axes
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
          ctx.beginPath();
          ctx.moveTo(toScreenX(0), by1);
          ctx.lineTo(toScreenX(0), by2);
          ctx.moveTo(bx1, toScreenY(0));
          ctx.lineTo(bx2, toScreenY(0));
          ctx.stroke();
          ctx.restore();

          // Hexagonal sector perimeter frame with soft outer glow
          ctx.save();
          buildHexPath();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
          ctx.lineWidth = 4.5;
          ctx.stroke();
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.36)';
          ctx.lineWidth = 1.15;
          ctx.stroke();
          ctx.restore();

          // Subtle 6-edge directional callouts outside hex walls
          ctx.save();
          ctx.font = '600 9px "IBM Plex Mono", monospace';
          ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (const edge of HEX_EDGE_DEFS) {
            const mx = toScreenX(edge.nx * state.sectorApothem) + edge.nx * 12;
            const my = toScreenY(edge.ny * state.sectorApothem) + edge.ny * 12;
            ctx.fillText(edge.dir, mx, my);
          }
          ctx.restore();

          const sysCenter = getSectorSystemCenter(curSector);
          const originX = toScreenX(sysCenter.x);
          const originY = toScreenY(sysCenter.y);

          // Asteroid belts & live drifting asteroid blips
          for (const belt of curSector.asteroidBelts) {
            const midR = ((belt.innerRadius + belt.outerRadius) * 0.5) * z;
            const bandW = Math.max(2, (belt.outerRadius - belt.innerRadius) * z);
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
            ctx.lineWidth = bandW;
            ctx.beginPath();
            ctx.arc(originX, originY, midR, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = 'rgba(203, 213, 225, 0.58)';
            for (const ast of belt.asteroids) {
              const tr = getAsteroidTransform(ast, state.worldTime);
              const ax = toScreenX(tr.x);
              const ay = toScreenY(tr.y);
              const ar = Math.max(1.3, ast.radius * z);
              ctx.fillRect(ax - ar * 0.5, ay - ar * 0.5, ar, ar);
            }
          }

          // Planetary orbital rings
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
          ctx.lineWidth = 1;
          for (const planet of curSector.planets) {
            ctx.beginPath();
            ctx.arc(originX, originY, planet.orbitRadius * z, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Multi-star barycenter orbits
          if (curSector.stars.length > 1) {
            ctx.save();
            ctx.setLineDash([3, 4]);
            ctx.strokeStyle = 'rgba(253, 224, 71, 0.28)';
            for (const star of curSector.stars) {
              if (star.orbitRadius > 0) {
                ctx.beginPath();
                ctx.arc(originX, originY, star.orbitRadius * z, 0, Math.PI * 2);
                ctx.stroke();
              }
            }
            ctx.restore();
          }

          // Active waypoint vector line from ship
          const resolvedWp = resolveWaypointTarget(
            curSector,
            state.activeWaypoint,
            state.worldTime,
            state.phenomenaState,
            state.homeBase,
          );
          const shipSx = toScreenX(state.ship.x);
          const shipSy = toScreenY(state.ship.y);

          if (resolvedWp) {
            const wpx = toScreenX(resolvedWp.pos.x);
            const wpy = toScreenY(resolvedWp.pos.y);
            ctx.save();
            ctx.setLineDash([5, 5]);
            ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(shipSx, shipSy);
            ctx.lineTo(wpx, wpy);
            ctx.stroke();
            ctx.restore();
          }

          // Stars
          for (const star of curSector.stars) {
            const sPos = getStarPosition(star, state.worldTime);
            const sx = toScreenX(sPos.x);
            const sy = toScreenY(sPos.y);
            const sr = Math.max(5.5, star.radius * z);

            if (star.objectKind === 'BLACK_HOLE') {
              drawSoftGlow(ctx, sx, sy, sr * 2.8, '#F59E0B', 0.36);
              drawDiffractionSpikes(ctx, sx, sy, sr * 2.1, '#FEF3C7', 0.25);
              ctx.strokeStyle = 'rgba(245, 158, 11, 0.88)';
              ctx.lineWidth = 1.8;
              ctx.beginPath();
              ctx.arc(sx, sy, sr + 3, 0, Math.PI * 2);
              ctx.stroke();
              ctx.fillStyle = '#02040A';
              ctx.beginPath();
              ctx.arc(sx, sy, sr, 0, Math.PI * 2);
              ctx.fill();
            } else if (star.objectKind === 'NEUTRON_STAR') {
              drawSoftGlow(ctx, sx, sy, sr * 3.0, '#67E8F9', 0.48);
              drawDiffractionSpikes(ctx, sx, sy, sr * 2.2, '#ECFEFF', 0.34);
              ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
              ctx.lineWidth = 1.3;
              ctx.beginPath();
              ctx.moveTo(sx - sr * 2.2, sy - sr * 1.25);
              ctx.lineTo(sx + sr * 2.2, sy + sr * 1.25);
              ctx.stroke();
              ctx.fillStyle = '#ECFEFF';
              ctx.beginPath();
              ctx.arc(sx, sy, sr * 0.82, 0, Math.PI * 2);
              ctx.fill();
            } else if (star.objectKind === 'WHITE_DWARF') {
              drawSoftGlow(ctx, sx, sy, sr * 2.6, '#BAE6FD', 0.46);
              drawDiffractionSpikes(ctx, sx, sy, sr * 2.0, '#FFFFFF', 0.42);
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath();
              ctx.arc(sx, sy, sr * 0.78, 0, Math.PI * 2);
              ctx.fill();
            } else {
              const isBright =
                star.spectralClass === 'O' ||
                star.spectralClass === 'B' ||
                star.spectralClass === 'A';
              const g = ctx.createRadialGradient(sx, sy, sr * 0.15, sx, sy, sr * (isBright ? 3.2 : 2.8));
              g.addColorStop(0, star.coreColor);
              g.addColorStop(0.45, star.color);
              g.addColorStop(1, 'rgba(4, 7, 15, 0)');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(sx, sy, sr * (isBright ? 3.2 : 2.8), 0, Math.PI * 2);
              ctx.fill();

              if (isBright) {
                drawDiffractionSpikes(
                  ctx,
                  sx,
                  sy,
                  sr * (star.spectralClass === 'O' ? 2.5 : star.spectralClass === 'B' ? 2.15 : 1.75),
                  star.coreColor || star.color,
                  star.spectralClass === 'O' ? 0.52 : 0.36,
                );
              }

              ctx.fillStyle = star.coreColor;
              ctx.beginPath();
              ctx.arc(sx, sy, sr, 0, Math.PI * 2);
              ctx.fill();
            }

            if (
              state.activeWaypoint?.targetKind === 'STAR' &&
              state.activeWaypoint.targetId === star.id
            ) {
              ctx.strokeStyle = '#34D399';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(sx, sy, sr + 7, 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // Planets & Moons
          ctx.font = '500 10px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';

          for (const planet of curSector.planets) {
            const pPos = getPlanetPosition(planet, state.worldTime);
            const px = toScreenX(pPos.x);
            const py = toScreenY(pPos.y);
            const pr = Math.max(4.4, planet.radius * z);
            const lightAngle = Math.atan2(originY - py, originX - px);
            const lx = Math.cos(lightAngle);
            const ly = Math.sin(lightAngle);

            // Moon orbits & shaded moons
            for (const moon of planet.moons) {
              const mOrbR = moon.orbitRadius * z;
              if (mOrbR > 4) {
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
                ctx.lineWidth = 0.8;
                ctx.beginPath();
                ctx.arc(px, py, mOrbR, 0, Math.PI * 2);
                ctx.stroke();
              }
              const mPos = getMoonPosition(moon, pPos, state.worldTime);
              const mx = toScreenX(mPos.x);
              const my = toScreenY(mPos.y);
              const mr = Math.max(2.2, moon.radius * z);
              const mAngle = Math.atan2(originY - my, originX - mx);
              const mlx = Math.cos(mAngle);
              const mly = Math.sin(mAngle);

              ctx.save();
              ctx.beginPath();
              ctx.arc(mx, my, mr, 0, Math.PI * 2);
              ctx.fillStyle = moon.color;
              ctx.fill();

              // Directional day/night terminator on moon
              const mShade = ctx.createRadialGradient(
                mx + mlx * mr * 0.42,
                my + mly * mr * 0.42,
                mr * 0.08,
                mx - mlx * mr * 0.28,
                my - mly * mr * 0.28,
                mr * 1.35,
              );
              mShade.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
              mShade.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
              mShade.addColorStop(1, 'rgba(2, 6, 18, 0.72)');
              ctx.fillStyle = mShade;
              ctx.fill();
              ctx.restore();

              if (
                state.activeWaypoint?.targetKind === 'MOON' &&
                state.activeWaypoint.targetId === moon.id
              ) {
                ctx.strokeStyle = '#34D399';
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.arc(mx, my, mr + 5.5, 0, Math.PI * 2);
                ctx.stroke();
              }
            }

            // Soft radial atmosphere halo behind planet
            if (planet.atmosphereColor) {
              const atmoR = pr * 1.55;
              const atmoGrad = ctx.createRadialGradient(px, py, pr * 0.75, px, py, atmoR);
              atmoGrad.addColorStop(0, planet.atmosphereColor);
              atmoGrad.addColorStop(1, 'rgba(4, 7, 15, 0)');
              ctx.fillStyle = atmoGrad;
              ctx.beginPath();
              ctx.arc(px, py, atmoR, 0, Math.PI * 2);
              ctx.fill();
            }

            // Back half of planetary rings (drawn behind sphere)
            const drawRingHalf = (front: boolean) => {
              if (!planet.hasRings) return;
              ctx.save();
              ctx.translate(px, py);
              ctx.rotate(planet.ringTilt);
              const startA = front ? 0 : Math.PI;
              const endA = front ? Math.PI : Math.PI * 2;
              if (planet.ringBands.length > 0) {
                for (let b = 0; b < planet.ringBands.length; b++) {
                  const band = planet.ringBands[b];
                  const midScale = (band.innerScale + band.outerScale) * 0.5;
                  const bandWidth = Math.max(0.9, (band.outerScale - band.innerScale) * pr * 0.85);
                  ctx.strokeStyle = band.color;
                  ctx.globalAlpha = band.opacity * (front ? 0.92 : 0.62);
                  ctx.lineWidth = bandWidth;
                  ctx.beginPath();
                  ctx.ellipse(0, 0, pr * midScale, pr * midScale * 0.28, 0, startA, endA);
                  ctx.stroke();
                }
              } else {
                ctx.strokeStyle = 'rgba(226, 232, 240, 0.5)';
                ctx.globalAlpha = front ? 0.85 : 0.55;
                ctx.lineWidth = Math.max(1.1, pr * 0.14);
                ctx.beginPath();
                ctx.ellipse(0, 0, pr * 1.85, pr * 0.52, 0, startA, endA);
                ctx.stroke();
              }
              ctx.restore();
            };

            drawRingHalf(false);

            // Clipped 3D shaded planet sphere with subtle secondary color band
            ctx.save();
            ctx.beginPath();
            ctx.arc(px, py, pr, 0, Math.PI * 2);
            ctx.clip();

            ctx.fillStyle = planet.color;
            ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);

            if (planet.secondaryColor) {
              const isGiant =
                planet.category === 'GAS_GIANT' ||
                planet.category === 'ICE_GIANT';
              ctx.fillStyle = planet.secondaryColor;
              ctx.globalAlpha = isGiant ? 0.36 : 0.28;
              if (isGiant) {
                ctx.save();
                ctx.translate(px, py);
                ctx.rotate(planet.ringTilt);
                ctx.fillRect(-pr, -pr * 0.42, pr * 2, pr * 0.24);
                ctx.fillRect(-pr, pr * 0.16, pr * 2, pr * 0.2);
                ctx.restore();
              } else {
                ctx.beginPath();
                ctx.arc(px + lx * pr * 0.22, py + ly * pr * 0.22, pr * 0.52, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.globalAlpha = 1;
            }

            // Directional star-lit gradient & night-side terminator
            const shade = ctx.createRadialGradient(
              px + lx * pr * 0.48,
              py + ly * pr * 0.48,
              pr * 0.08,
              px - lx * pr * 0.35,
              py - ly * pr * 0.35,
              pr * 1.48,
            );
            shade.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
            shade.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
            shade.addColorStop(1, 'rgba(2, 6, 18, 0.78)');
            ctx.fillStyle = shade;
            ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
            ctx.restore();

            // Delicate sunlit rim highlight
            ctx.save();
            ctx.strokeStyle = planet.atmosphereColor ?? 'rgba(226, 232, 240, 0.32)';
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.arc(px, py, pr, lightAngle - Math.PI * 0.48, lightAngle + Math.PI * 0.48);
            ctx.stroke();
            ctx.restore();

            // Front half of planetary rings (drawn in front of sphere)
            drawRingHalf(true);

            const isWp =
              state.activeWaypoint?.targetKind === 'PLANET' &&
              state.activeWaypoint.targetId === planet.id;
            if (isWp) {
              ctx.strokeStyle = '#34D399';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(px, py, pr + 6, 0, Math.PI * 2);
              ctx.stroke();
            }

            // Crisp roman numeral / planet label
            ctx.fillStyle = isWp ? '#6EE7B7' : 'rgba(203, 213, 225, 0.78)';
            const shortName = planet.name.split(' ').pop() ?? planet.name;
            ctx.fillText(z > 0.045 ? planet.name : shortName, px, py + pr + 5);
          }

          // Capital or Frontier Outpost schematic marker
          const resolvedOutpost = resolveActiveSectorOutpost(
            curSector,
            state.homeBase,
            state.claimedTerritories,
          );
          if (resolvedOutpost) {
            const curOutpost = resolvedOutpost.outpost;
            const oPos = getResolvedOutpostPosition(
              resolvedOutpost,
              state.worldTime,
            );
            const ox = toScreenX(oPos.x);
            const oy = toScreenY(oPos.y);

            // Station orbital track around host planet (when planet-anchored)
            if (resolvedOutpost.hostPlanet) {
              const hpPos = getPlanetPosition(
                resolvedOutpost.hostPlanet,
                state.worldTime,
              );
              const hpSx = toScreenX(hpPos.x);
              const hpSy = toScreenY(hpPos.y);
              const oOrbR = curOutpost.orbitRadius * z;
              if (oOrbR > 5) {
                ctx.save();
                ctx.setLineDash([3, 3]);
                ctx.strokeStyle =
                  resolvedOutpost.kind === 'CAPITAL'
                    ? 'rgba(251, 191, 36, 0.35)'
                    : 'rgba(56, 189, 248, 0.35)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.arc(hpSx, hpSy, oOrbR, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
              }
            }

            // Faint 220u docking ring when zoomed in
            const dockR = curOutpost.dockingRingRadius * z;
            if (dockR >= 4) {
              ctx.strokeStyle = state.ship.isDocked
                ? 'rgba(52, 211, 153, 0.65)'
                : 'rgba(251, 191, 36, 0.38)';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(ox, oy, dockR, 0, Math.PI * 2);
              ctx.stroke();
            }

            // Station icon (Home Station sprite badge for Capital, geometric diamond for Frontier)
            const capitalSprite =
              resolvedOutpost.kind === 'CAPITAL'
                ? getHomeStationSprite(state.activeStationSkinId)
                : null;
            if (resolvedOutpost.kind === 'CAPITAL') {
              const sr = 9.2;
              ctx.save();
              ctx.fillStyle = 'rgba(4, 7, 15, 0.92)';
              ctx.beginPath();
              ctx.arc(ox, oy, sr, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = state.ship.isDocked
                ? '#34D399'
                : 'rgba(251, 191, 36, 0.78)';
              ctx.lineWidth = 1.15;
              ctx.stroke();

              if (capitalSprite) {
                const sz = sr * 1.62;
                ctx.beginPath();
                ctx.arc(ox, oy, sr - 1.2, 0, Math.PI * 2);
                ctx.clip();
                ctx.drawImage(capitalSprite, ox - sz * 0.5, oy - sz * 0.5, sz, sz);
              } else {
                ctx.strokeStyle = '#FBBF24';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.arc(ox, oy, sr * 0.44, 0, Math.PI * 2);
                ctx.stroke();
              }
              ctx.restore();
            } else {
              ctx.save();
              ctx.translate(ox, oy);
              ctx.strokeStyle = '#38BDF8';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(-8, 0);
              ctx.lineTo(8, 0);
              ctx.stroke();

              ctx.fillStyle = state.ship.isDocked ? '#34D399' : '#FBBF24';
              ctx.strokeStyle = '#040812';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(0, -5.5);
              ctx.lineTo(5.5, 0);
              ctx.lineTo(0, 5.5);
              ctx.lineTo(-5.5, 0);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }

            const isOutpostWp =
              state.activeWaypoint?.targetKind === 'OUTPOST' &&
              state.activeWaypoint.targetId === curOutpost.id;
            if (isOutpostWp) {
              ctx.strokeStyle = '#34D399';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(ox, oy, 10, 0, Math.PI * 2);
              ctx.stroke();
            }

            ctx.fillStyle = isOutpostWp || state.ship.isDocked ? '#6EE7B7' : '#FDE68A';
            ctx.fillText(curOutpost.stationName, ox, oy + 9);
          }

          // Uncommon NPC Leisure Station on System Map
          const activeLeisure = resolveActiveSectorLeisureStation(
            curSector,
            state.homeBase,
            state.npcFactions,
          );
          if (activeLeisure) {
            const leisurePos = getLeisureStationPosition(
              activeLeisure,
              curSector,
              state.worldTime,
            );
            const lx = toScreenX(leisurePos.x);
            const ly = toScreenY(leisurePos.y);
            drawLeisureStationGlyph(
              ctx,
              lx,
              ly,
              6.2,
              activeLeisure.accentColor,
              activeLeisure.secondaryColor,
              true,
            );
            ctx.fillStyle = activeLeisure.secondaryColor;
            ctx.fillText(activeLeisure.name, lx, ly + 11);
          }

          // NPC Enclave Capital Outpost, Mining Relay, or Frontier Claim Beacon
          const npcCapFaction = getNpcCapitalFactionAt(
            state.npcFactions,
            curSector.gridX,
            curSector.gridY,
          );
          if (npcCapFaction) {
            const npcPos = getNpcOutpostPosition(
              npcCapFaction,
              curSector,
              state.worldTime,
            );
            const nx = toScreenX(npcPos.x);
            const ny = toScreenY(npcPos.y);
            ctx.save();
            ctx.translate(nx, ny);
            ctx.strokeStyle = npcCapFaction.colorHex;
            ctx.lineWidth = 1.6;
            ctx.strokeRect(-5.5, -5.5, 11, 11);
            ctx.fillStyle = npcCapFaction.colorHex;
            ctx.fillRect(-2.8, -2.8, 5.6, 5.6);
            ctx.restore();
            ctx.fillStyle = npcCapFaction.colorHex;
            ctx.fillText(
              `[${npcCapFaction.shortCode}] ${npcCapFaction.outpost.stationName}`,
              nx,
              ny + 9,
            );
          } else {
            const npcClaimOwner = getNpcFactionClaimAt(
              state.npcFactions,
              curSector.gridX,
              curSector.gridY,
            );
            const npcInfra = npcClaimOwner
              ? getNpcSecondaryInfrastructure(
                  npcClaimOwner,
                  curSector,
                  state.worldTime,
                )
              : null;
            if (npcClaimOwner && npcInfra) {
              const ix = toScreenX(npcInfra.position.x);
              const iy = toScreenY(npcInfra.position.y);
              ctx.save();
              ctx.translate(ix, iy);
              ctx.strokeStyle = npcClaimOwner.colorHex;
              ctx.fillStyle = '#040812';
              ctx.lineWidth = 1.4;
              if (npcInfra.kind === 'RELAY') {
                ctx.beginPath();
                for (let i = 0; i < 6; i++) {
                  const a = (i * Math.PI * 2) / 6;
                  const vx = Math.cos(a) * 5;
                  const vy = Math.sin(a) * 5;
                  if (i === 0) ctx.moveTo(vx, vy);
                  else ctx.lineTo(vx, vy);
                }
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
              } else {
                ctx.rotate(Math.PI / 4);
                ctx.fillRect(-3.8, -3.8, 7.6, 7.6);
                ctx.strokeRect(-3.8, -3.8, 7.6, 7.6);
              }
              ctx.restore();
              ctx.fillStyle = npcClaimOwner.colorHex;
              ctx.fillText(npcInfra.name, ix, iy + 8);
            }
          }

          // Deep-Space Natural & Salvage POIs
          for (const poi of curSector.pois) {
            const poiPos = getPoiPosition(poi, state.worldTime);
            const px = toScreenX(poiPos.x);
            const py = toScreenY(poiPos.y);
            const salvagePoi = isSalvagePoiKind(poi.kind);
            const salvageStatus = salvagePoi
              ? getSalvagePoiStatus(state.salvageStates, curSector.key, poi.id)
              : null;
            const pr = Math.max(5.5, Math.min(12, poi.radius * z));
            const isWp =
              state.activeWaypoint?.targetKind === 'POI' &&
              state.activeWaypoint.targetId === poi.id;

            if (poi.kind === 'COMET_CLUSTER') {
              const motion = getCometClusterMotion(poi, state.worldTime);
              const trailLen = Math.max(18, Math.min(44, pr * 3.4));
              const cosH = Math.cos(motion.heading);
              const sinH = Math.sin(motion.heading);
              const tx = px - cosH * trailLen;
              const ty = py - sinH * trailLen;

              // Trailing icy drift stream on schematic map
              const trailGrad = ctx.createLinearGradient(px, py, tx, ty);
              trailGrad.addColorStop(0, 'rgba(125, 211, 252, 0.72)');
              trailGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.28)');
              trailGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
              ctx.save();
              ctx.strokeStyle = trailGrad;
              ctx.lineWidth = Math.max(2, pr * 0.45);
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.lineTo(tx, ty);
              ctx.stroke();

              // Subtle forward drift chevron
              const tipX = px + cosH * (pr + 6);
              const tipY = py + sinH * (pr + 6);
              ctx.strokeStyle = 'rgba(186, 230, 253, 0.75)';
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.moveTo(
                tipX - cosH * 4.5 - sinH * 3.5,
                tipY - sinH * 4.5 + cosH * 3.5,
              );
              ctx.lineTo(tipX, tipY);
              ctx.lineTo(
                tipX - cosH * 4.5 + sinH * 3.5,
                tipY - sinH * 4.5 - cosH * 3.5,
              );
              ctx.stroke();
              ctx.restore();
            }

            ctx.save();
            ctx.globalAlpha = salvageStatus ? 0.42 : 1;
            const poiColor = salvageStatus ? '#64748B' : poi.color;
            const gr = Math.max(4.6, pr * 1.15);
            if (!salvageStatus) {
              drawSoftGlow(ctx, px, py, gr * 2.0, poiColor, 0.28);
            }
            ctx.strokeStyle = poiColor;
            ctx.fillStyle = poiColor;
            ctx.lineWidth = 1.25;

            if (poi.kind === 'ROGUE_PLANET') {
              ctx.beginPath();
              ctx.arc(px, py, gr * 0.72, 0, Math.PI * 2);
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(px - gr * 0.18, py - gr * 0.14, gr * 0.44, Math.PI * 0.2, Math.PI * 1.3);
              ctx.fill();
              if (poi.hasRings) {
                ctx.save();
                ctx.translate(px, py);
                ctx.rotate(poi.ringTilt ?? -0.32);
                ctx.strokeStyle = poi.secondaryColor;
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.ellipse(0, 0, gr * 1.35, gr * 0.42, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
              }
            } else if (poi.kind === 'COMET_CLUSTER') {
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(px - gr * 0.9, py + gr * 0.65);
              ctx.lineTo(px + gr * 0.35, py - gr * 0.25);
              ctx.moveTo(px - gr * 0.55, py + gr * 0.85);
              ctx.lineTo(px + gr * 0.45, py + gr * 0.05);
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(px + gr * 0.45, py - gr * 0.2, gr * 0.32, 0, Math.PI * 2);
              ctx.fill();
            } else if (poi.kind === 'ANCIENT_RUINS') {
              ctx.beginPath();
              ctx.moveTo(px, py - gr * 0.95);
              ctx.lineTo(px + gr * 0.95, py);
              ctx.lineTo(px, py + gr * 0.95);
              ctx.lineTo(px - gr * 0.95, py);
              ctx.closePath();
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(px, py, gr * 0.28, 0, Math.PI * 2);
              ctx.fill();
            } else if (poi.kind === 'DENSE_NEBULA_POCKET') {
              ctx.globalAlpha = salvageStatus ? 0.34 : 0.84;
              ctx.beginPath();
              ctx.arc(px - gr * 0.28, py + gr * 0.12, gr * 0.5, 0, Math.PI * 2);
              ctx.arc(px + gr * 0.26, py - gr * 0.12, gr * 0.44, 0, Math.PI * 2);
              ctx.stroke();
              ctx.globalAlpha = salvageStatus ? 0.42 : 1;
              ctx.beginPath();
              ctx.arc(px, py, gr * 0.22, 0, Math.PI * 2);
              ctx.fill();
            } else {
              // Salvage / Signal POI: crisp crosshair beacon with center pip
              const gapR = gr * 0.42;
              ctx.beginPath();
              ctx.moveTo(px - gr * 0.9, py);
              ctx.lineTo(px - gapR, py);
              ctx.moveTo(px + gapR, py);
              ctx.lineTo(px + gr * 0.9, py);
              ctx.moveTo(px, py - gr * 0.9);
              ctx.lineTo(px, py - gapR);
              ctx.moveTo(px, py + gapR);
              ctx.lineTo(px, py + gr * 0.9);
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(px, py, gr * 0.28, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();

            if (salvagePoi && !salvageStatus) {
              ctx.strokeStyle = poi.color;
              ctx.globalAlpha = 0.5;
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.arc(px, py, pr + 3.5, 0, Math.PI * 2);
              ctx.stroke();
              ctx.globalAlpha = 1;
            }

            if (isWp) {
              ctx.strokeStyle = '#34D399';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(px, py, pr + 7, 0, Math.PI * 2);
              ctx.stroke();
            }

            ctx.fillStyle = isWp
              ? '#6EE7B7'
              : salvageStatus
                ? 'rgba(148, 163, 184, 0.5)'
                : 'rgba(203, 213, 225, 0.8)';
            ctx.fillText(poi.name, px, py + pr + 6);
          }

          // Awakened Ancient Voidgate stargate icon on System Map
          if (curSector.voidgate && isVoidgateAwakened(state, curSector.key)) {
            const gate = curSector.voidgate;
            const gx = toScreenX(gate.x);
            const gy = toScreenY(gate.y);
            const gr = Math.max(7.5, Math.min(13, gate.radius * z * 1.4));
            const isWp =
              state.activeWaypoint?.targetKind === 'VOIDGATE' &&
              state.activeWaypoint.targetId === gate.id;

            drawVoidgateGlyph(ctx, gx, gy, gr, '#38BDF8', true);

            if (isWp) {
              ctx.strokeStyle = '#34D399';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(gx, gy, gr + 6, 0, Math.PI * 2);
              ctx.stroke();
            }

            ctx.font = '600 9.5px "IBM Plex Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle = isWp ? '#6EE7B7' : '#7DD3FC';
            ctx.fillText(gate.name, gx, gy + gr + 6);
          }

          // Fallen Voidgate Wreck marker on System Map (if unsalvaged or scanned)
          if (curSector.fallenVoidgateWreck) {
            const wreck = curSector.fallenVoidgateWreck;
            const salvaged = isFallenVoidgateSalvaged(state, curSector.key);
            const scannedList = state.scannedBodies[curSector.key] ?? [];
            const isScanned = scannedList.includes(wreck.id);
            if (!salvaged || isScanned) {
              const wx = toScreenX(wreck.x);
              const wy = toScreenY(wreck.y);
              const wr = Math.max(6, Math.min(10.5, wreck.radius * z * 1.25));
              const isWp =
                state.activeWaypoint?.targetKind === 'FALLEN_VOIDGATE' &&
                state.activeWaypoint.targetId === wreck.id;

              drawVoidgateGlyph(
                ctx,
                wx,
                wy,
                wr,
                salvaged ? '#64748B' : '#A78BFA',
                false,
              );

              if (isWp) {
                ctx.strokeStyle = '#34D399';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(wx, wy, wr + 6, 0, Math.PI * 2);
                ctx.stroke();
              }

              ctx.font = '600 9px "IBM Plex Mono", monospace';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'top';
              ctx.fillStyle = isWp
                ? '#6EE7B7'
                : salvaged
                  ? 'rgba(148, 163, 184, 0.55)'
                  : '#C4B5FD';
              ctx.fillText(wreck.name, wx, wy + wr + 6);
            }
          }

          // Rare Cosmic Phenomena & Eccentric Comets Schematic Overlays
          if (
            showPhenomena &&
            state.phenomenaState.sectorKey === curSector.key
          ) {
            // Expanding EM Pulse waves in schematic space
            for (const pulse of state.phenomenaState.emPulses) {
              const ox = toScreenX(pulse.originX);
              const oy = toScreenY(pulse.originY);
              const pr = pulse.radius * z;
              if (pr > 4) {
                ctx.save();
                ctx.setLineDash([4, 5]);
                ctx.strokeStyle = `rgba(192, 132, 252, ${(0.16 + pulse.intensity * 0.44).toFixed(3)})`;
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.arc(ox, oy, pr, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
              }
            }

            // Active Cosmic Phenomena
            for (const phen of state.phenomenaState.activePhenomena) {
              const pos = getPhenomenonPosition(phen, curSector, state.worldTime);
              const px = toScreenX(pos.x);
              const py = toScreenY(pos.y);
              const accent = getPhenomenonAccentColor(phen.kind);
              const outerR = Math.max(10, phen.outerRadius * z);
              const innerR = Math.max(4, phen.innerRadius * z);
              const isWp =
                state.activeWaypoint?.targetKind === 'PHENOMENON' &&
                state.activeWaypoint.targetId === phen.id;

              ctx.save();
              if (phen.kind === 'SUPERNOVA_REMNANT') {
                ctx.strokeStyle = 'rgba(232, 121, 249, 0.55)';
                ctx.lineWidth = 1.5;
                ctx.setLineDash([5, 4]);
                ctx.beginPath();
                ctx.arc(px, py, outerR, 0, Math.PI * 2);
                ctx.stroke();

                ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.arc(px, py, outerR * 0.68, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.fillStyle = '#F0F9FF';
                ctx.beginPath();
                ctx.arc(px, py, 3.2, 0, Math.PI * 2);
                ctx.fill();
              } else if (phen.kind === 'PROTO_PLANETARY_DISK') {
                const midR = (innerR + outerR) * 0.5;
                ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
                ctx.lineWidth = Math.max(3, outerR - innerR);
                ctx.beginPath();
                ctx.arc(px, py, midR, 0, Math.PI * 2);
                ctx.stroke();

                ctx.setLineDash([4, 4]);
                ctx.strokeStyle = 'rgba(253, 230, 138, 0.6)';
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.arc(px, py, outerR, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
              } else {
                // Magnetar / Ion Storm
                const pulse = 0.5 + 0.5 * Math.sin(state.worldTime * 3.4);
                ctx.strokeStyle = 'rgba(192, 132, 252, 0.52)';
                ctx.lineWidth = 1.3;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.arc(px, py, Math.max(9, outerR * 0.85), 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.fillStyle = accent;
                ctx.translate(px, py);
                ctx.rotate(Math.PI / 4);
                const s = 4.2 + pulse * 1.2;
                ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
              }
              ctx.restore();

              if (isWp) {
                ctx.strokeStyle = '#34D399';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(px, py, Math.max(12, Math.min(26, outerR * 0.55)), 0, Math.PI * 2);
                ctx.stroke();
              }

              ctx.fillStyle = isWp ? '#6EE7B7' : accent;
              ctx.fillText(
                formatPhenomenonKindName(phen.kind),
                px,
                py + Math.min(22, Math.max(10, outerR * 0.38)) + 5,
              );
            }

            // Eccentric Comets & Elongated Elliptical Trajectories
            const focusPos =
              curSector.stars.length === 1
                ? getStarPosition(curSector.stars[0], state.worldTime)
                : { x: 0, y: 0 };

            for (const comet of state.phenomenaState.liveComets) {
              const d = comet.data;
              const a = d.semiMajorAxis;
              const b = a * Math.sqrt(Math.max(0.05, 1 - d.eccentricity * d.eccentricity));
              const centerWx = focusPos.x - a * d.eccentricity * Math.cos(d.periapsisAngle);
              const centerWy = focusPos.y - a * d.eccentricity * Math.sin(d.periapsisAngle);

              // Elliptical orbital track
              ctx.save();
              ctx.translate(toScreenX(centerWx), toScreenY(centerWy));
              ctx.rotate(d.periapsisAngle);
              ctx.setLineDash([4, 4]);
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.ellipse(0, 0, a * z, b * z, 0, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();

              const cx = toScreenX(comet.x);
              const cy = toScreenY(comet.y);
              const isWp =
                state.activeWaypoint?.targetKind === 'COMET' &&
                state.activeWaypoint.targetId === d.id;

              // Anti-solar schematic ion tail
              const tailPx = 12 + comet.perihelionFactor * 16;
              const tailGrad = ctx.createLinearGradient(
                cx,
                cy,
                cx + comet.tailDirX * tailPx,
                cy + comet.tailDirY * tailPx,
              );
              tailGrad.addColorStop(0, 'rgba(186, 230, 253, 0.92)');
              tailGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.55)');
              tailGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
              ctx.strokeStyle = tailGrad;
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.lineTo(
                cx + comet.tailDirX * tailPx,
                cy + comet.tailDirY * tailPx,
              );
              ctx.stroke();

              // Bright icy comet head
              ctx.fillStyle = '#E0F2FE';
              ctx.beginPath();
              ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
              ctx.fill();

              if (isWp) {
                ctx.strokeStyle = '#34D399';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(cx, cy, 9, 0, Math.PI * 2);
                ctx.stroke();
              }

              ctx.fillStyle = isWp ? '#6EE7B7' : '#7DD3FC';
              ctx.fillText(d.name, cx, cy + 8);
            }
          }

          // Live Spaceborne Life Bio-Signatures (subtle pulsing organic pips across the sector)
          if (showBioSignatures && state.ecology.sectorKey === curSector.key) {
            const sightedSet = new Set(curSector.sightedSpecies);
            const drawSystemBioPip = (
              wx: number,
              wy: number,
              rgb: string,
              hex: string,
              phaseOffset: number,
              baseR: number,
              speciesLabel: string | null,
            ) => {
              const bx = toScreenX(wx);
              const by = toScreenY(wy);
              if (bx < -24 || bx > w + 24 || by < -24 || by > h + 24) {
                return;
              }
              const pulse =
                0.5 + 0.5 * Math.sin(state.worldTime * 3.1 + phaseOffset);
              const haloR = baseR + 3.2 + pulse * 4.2;

              ctx.strokeStyle = `rgba(${rgb}, ${(0.24 + pulse * 0.44).toFixed(3)})`;
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.arc(bx, by, haloR, 0, Math.PI * 2);
              ctx.stroke();

              ctx.fillStyle = hex;
              ctx.beginPath();
              ctx.arc(bx, by, baseR, 0, Math.PI * 2);
              ctx.fill();

              if (speciesLabel) {
                ctx.fillStyle = `rgba(${rgb}, 0.85)`;
                ctx.fillText(speciesLabel, bx, by + baseR + 6);
              }
            };

            state.ecology.leviathans.forEach((lev, i) => {
              drawSystemBioPip(
                lev.x,
                lev.y,
                '45, 212, 191',
                '#2DD4BF',
                i * 1.4,
                3.4,
                i === 0 && sightedSet.has('VOID_LEVIATHAN')
                  ? formatBioSpeciesName('VOID_LEVIATHAN')
                  : null,
              );
            });

            state.ecology.mantas.forEach((manta, i) => {
              drawSystemBioPip(
                manta.x,
                manta.y,
                '251, 191, 36',
                '#FBBF24',
                i * 1.1,
                2.6,
                i === 0 && sightedSet.has('CORONA_MANTA')
                  ? formatBioSpeciesName('CORONA_MANTA')
                  : null,
              );
            });

            state.ecology.swarmerClusters.forEach((cluster, i) => {
              drawSystemBioPip(
                cluster.nestX,
                cluster.nestY,
                '163, 230, 53',
                '#A3E635',
                i * 2.1,
                3.0,
                i === 0 && sightedSet.has('ASTEROID_SWARMER')
                  ? formatBioSpeciesName('ASTEROID_SWARMER')
                  : null,
              );
            });

            state.ecology.jellies.forEach((jelly, i) => {
              drawSystemBioPip(
                jelly.x,
                jelly.y,
                '192, 132, 252',
                '#C084FC',
                i * 0.95,
                2.8,
                i === 0 && sightedSet.has('AETHER_JELLY')
                  ? formatBioSpeciesName('AETHER_JELLY')
                  : null,
              );
            });

            (state.ecology.nautiluses ?? []).forEach((naut, i) => {
              drawSystemBioPip(
                naut.x,
                naut.y,
                '56, 189, 248',
                '#38BDF8',
                i * 1.15,
                2.5,
                i === 0 && sightedSet.has('GLACIAL_NAUTILUS')
                  ? formatBioSpeciesName('GLACIAL_NAUTILUS')
                  : null,
              );
            });

            (state.ecology.striders ?? []).forEach((strider, i) => {
              drawSystemBioPip(
                strider.x,
                strider.y,
                '129, 140, 248',
                '#818CF8',
                i * 1.35,
                3.1,
                i === 0 && sightedSet.has('PRISM_STRIDER')
                  ? formatBioSpeciesName('PRISM_STRIDER')
                  : null,
              );
            });

            (state.ecology.drifters ?? []).forEach((drifter, i) => {
              drawSystemBioPip(
                drifter.x,
                drifter.y,
                '251, 146, 60',
                '#FB923C',
                i * 1.05,
                2.5,
                i === 0 && sightedSet.has('SOLAR_DRIFTER')
                  ? formatBioSpeciesName('SOLAR_DRIFTER')
                  : null,
              );
            });
          }

          // Player-owned autonomous local system vessels in this sector
          const localPlayerVessels = (state.playerSystemVessels ?? []).filter(
            (v) =>
              v.sectorQ === curSector.gridX &&
              v.sectorR === curSector.gridY &&
              v.activity !== 'BUILDING',
          );
          for (const lv of localPlayerVessels) {
            const vx = toScreenX(lv.x);
            const vy = toScreenY(lv.y);
            ctx.save();
            ctx.translate(vx, vy);
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = lv.accentColor;
            ctx.fillRect(-3.5, -3.5, 7, 7);
            ctx.fillStyle = '#F8FAFC';
            ctx.fillRect(-1.4, -1.4, 2.8, 2.8);
            ctx.restore();

            ctx.font = '600 9.5px "JetBrains Mono", monospace';
            ctx.fillStyle = lv.accentColor;
            ctx.textAlign = 'center';
            ctx.fillText(lv.name, vx, vy + 14);
          }

          // Player Ship position & hull-matched silhouette
          const activeSpec = getActiveShipSpec(
            state.hangarShips,
            state.activeShipId,
          );
          ctx.save();
          ctx.translate(shipSx, shipSy);
          ctx.rotate(state.ship.angle);

          // Soft beacon pulse
          const shipPulse = (state.worldTime * 0.9) % 1;
          const isHeavyCruiser = activeSpec.hullType === 'HEAVY_CRUISER';
          ctx.strokeStyle = isHeavyCruiser
            ? `rgba(74, 222, 128, ${((1 - shipPulse) * 0.6).toFixed(3)})`
            : `rgba(56, 189, 248, ${((1 - shipPulse) * 0.55).toFixed(3)})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, 7 + shipPulse * 14, 0, Math.PI * 2);
          ctx.stroke();

          drawShipHullMiniSilhouette(
            ctx,
            activeSpec.hullType,
            1.45,
            isHeavyCruiser ? '#16A34A' : '#38BDF8',
            isHeavyCruiser ? '#BBF7D0' : '#E0F2FE',
          );
          ctx.restore();
  return resolvedWp;
}
