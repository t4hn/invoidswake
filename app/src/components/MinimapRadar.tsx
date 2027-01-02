import React, { useEffect, useRef } from 'react';
import { Fuel, Zap } from 'lucide-react';
import { UiThemeId, UniverseState } from '../types/universe';
import {
  drawLeisureStationGlyph,
  drawShipHullMiniSilhouette,
  drawVoidgateGlyph,
} from '../canvas/renderer';
import {
  getCurrentSector,
  getLogbookMilestoneBonuses,
  getResolvedOutpostPosition,
  isFallenVoidgateSalvaged,
  isVoidgateAwakened,
  resolveActiveSectorOutpost,
} from '../simulation/engine';
import {
  getLeisureStationPosition,
  resolveActiveSectorLeisureStation,
} from '../simulation/leisure';
import {
  CRUISE_FUEL_CELL_GAIN,
  LOW_CRUISE_FUEL_RATIO,
  RAW_HELIUM_FUEL_GAIN,
  RAW_HYDROGEN_FUEL_GAIN,
  RefuelItemId,
} from '../simulation/fuel';
import {
  getNpcCapitalFactionAt,
  getNpcFactionClaimAt,
  getNpcOutpostPosition,
  getNpcSecondaryInfrastructure,
} from '../simulation/npcFactions';
import {
  getSalvagePoiStatus,
  isSalvagePoiKind,
} from '../simulation/salvageCatalog';
import { getHexVertices } from '../simulation/hexMath';
import { isWarpDriveUnlocked } from '../simulation/progression';
import {
  getActiveShipSpec,
  getShipBioRadarRange,
  getShipRadarRange,
} from '../simulation/ships';
import { DEFAULT_UI_THEME, getUiThemeDef } from '../simulation/themes';
import {
  getAsteroidTransform,
  getMoonPosition,
  getOutpostPosition,
  getPhenomenonAccentColor,
  getPhenomenonPosition,
  getPlanetPosition,
  getPoiPosition,
  getSectorOutpost,
  getStarPosition,
  resolveWaypointTarget,
} from '../simulation/worldGen';

export interface MinimapRadarProps {
  getLiveState: () => UniverseState;
  showOutpostAndWaypoints: boolean;
  showBioSignatures: boolean;
  showPhenomena: boolean;
  emInterferenceActive?: boolean;
  uiTheme?: UiThemeId;
  cruiseFuel?: number;
  maxCruiseFuel?: number;
  hydrogenInCargo?: number;
  heliumInCargo?: number;
  fuelCellsInCargo?: number;
  onQuickRefuel?: (itemId: RefuelItemId) => void;
  onOpenCargo?: () => void;
  onOpenSystemMap: () => void;
}

const MINIMAP_FRAME_INTERVAL_MS = 33;

/**
 * Compact translucent circular corner Minimap Radar.
 * Driven by a throttled (~30Hz) rAF loop reading live UniverseState (zero React re-renders).
 */
export const MinimapRadar: React.FC<MinimapRadarProps> = React.memo(({
  getLiveState,
  showOutpostAndWaypoints,
  showBioSignatures,
  showPhenomena,
  emInterferenceActive = false,
  uiTheme = DEFAULT_UI_THEME,
  cruiseFuel,
  maxCruiseFuel,
  hydrogenInCargo = 0,
  heliumInCargo = 0,
  fuelCellsInCargo = 0,
  onQuickRefuel,
  onOpenCargo,
  onOpenSystemMap,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLButtonElement | null>(null);
  const showOutpostRef = useRef<boolean>(showOutpostAndWaypoints);
  showOutpostRef.current = showOutpostAndWaypoints;
  const showBioRef = useRef<boolean>(showBioSignatures);
  showBioRef.current = showBioSignatures;
  const showPhenomenaRef = useRef<boolean>(showPhenomena);
  showPhenomenaRef.current = showPhenomena;
  const activeThemeRef = useRef(getUiThemeDef(uiTheme));
  activeThemeRef.current = getUiThemeDef(uiTheme);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let size = 104;
    let rafResize: number | null = null;
    let rafDraw = 0;
    let lastDrawMs = 0;
    let forceDraw = true;

    const syncSize = () => {
      const rect = wrap.getBoundingClientRect();
      size = Math.max(84, Math.floor(rect.width));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const px = Math.round(size * dpr);
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = px;
        canvas.height = px;
        forceDraw = true;
      }
    };

    const scheduleResize = () => {
      if (rafResize !== null) window.cancelAnimationFrame(rafResize);
      rafResize = window.requestAnimationFrame(() => {
        rafResize = null;
        syncSize();
      });
    };

    syncSize();
    const ro = new ResizeObserver(scheduleResize);
    ro.observe(wrap);

    const draw = (now: number) => {
      if (!forceDraw && now - lastDrawMs < MINIMAP_FRAME_INTERVAL_MS) {
        rafDraw = window.requestAnimationFrame(draw);
        return;
      }
      lastDrawMs = now;
      forceDraw = false;

      {
        const state = getLiveState();
        const activeSpec = getActiveShipSpec(
          state.hangarShips,
          state.activeShipId,
        );
        const milestoneBonuses = getLogbookMilestoneBonuses(state.logbook);
        const radarRangeUnits = Math.round(
          getShipRadarRange(activeSpec) *
            milestoneBonuses.scannerRangeMultiplier,
        );
        const bioRadarRangeUnits = Math.round(
          getShipBioRadarRange(activeSpec) *
            milestoneBonuses.scannerRangeMultiplier,
        );
        const sector = getCurrentSector(state);
        const dpr = canvas.width / Math.max(1, size);
        const half = size * 0.5;
        const dishRadius = half - 11.2;
        const maxR = dishRadius - 4;
        const scale = maxR / radarRangeUnits;
        const sx0 = state.ship.x;
        const sy0 = state.ship.y;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);

        const activeTheme = activeThemeRef.current;

        // Translucent dark circular radar dish (nested inside outer Shield/Hull arcs)
        ctx.save();
        ctx.beginPath();
        ctx.arc(half, half, dishRadius, 0, Math.PI * 2);
        ctx.globalAlpha = 0.78;
        ctx.fillStyle = activeTheme.panelHex;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.clip();

        // Concentric range rings & faint crosshairs
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(half, half, maxR * 0.5, 0, Math.PI * 2);
        ctx.arc(half, half, maxR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
        ctx.beginPath();
        ctx.moveTo(half - maxR, half);
        ctx.lineTo(half + maxR, half);
        ctx.moveTo(half, half - maxR);
        ctx.lineTo(half, half + maxR);
        ctx.stroke();

        // Subtle North tick at top
        ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.font = '600 8px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('N', half, half - dishRadius + 3);

        // Hexagonal sector perimeter wall in ship-relative radar space
        const warpLocked = !isWarpDriveUnlocked(state.progression);
        const perimeterStroke = warpLocked ? '#F59E0B' : activeTheme.accentHex;
        const hexVerts = getHexVertices(state.sectorHexRadius);
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < hexVerts.length; i++) {
          const vx = half + (hexVerts[i].x - sx0) * scale;
          const vy = half + (hexVerts[i].y - sy0) * scale;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.globalAlpha = warpLocked ? 0.22 : 0.18;
        ctx.strokeStyle = perimeterStroke;
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.setLineDash([4, 3]);
        ctx.globalAlpha = warpLocked ? 0.78 : 0.65;
        ctx.strokeStyle = perimeterStroke;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.restore();

        // Nearby physical asteroid hazards
        ctx.fillStyle = 'rgba(251, 191, 36, 0.68)';
        for (const belt of sector.asteroidBelts) {
          for (const ast of belt.asteroids) {
            const tr = getAsteroidTransform(ast, state.worldTime);
            const dx = (tr.x - sx0) * scale;
            const dy = (tr.y - sy0) * scale;
            if (dx * dx + dy * dy > maxR * maxR) continue;
            ctx.fillRect(half + dx - 1, half + dy - 1, 2, 2);
          }
        }

        // Nearby Stars
        for (const star of sector.stars) {
          const pos = getStarPosition(star, state.worldTime);
          const dx = (pos.x - sx0) * scale;
          const dy = (pos.y - sy0) * scale;
          if (dx * dx + dy * dy <= (maxR + 6) * (maxR + 6)) {
            const r = Math.max(3.6, Math.min(7, star.radius * scale * 1.4));
            ctx.fillStyle =
              star.objectKind === 'BLACK_HOLE' ? '#F59E0B' : star.color;
            ctx.beginPath();
            ctx.arc(half + dx, half + dy, r, 0, Math.PI * 2);
            ctx.fill();
            if (star.objectKind === 'BLACK_HOLE') {
              ctx.fillStyle = '#02040A';
              ctx.beginPath();
              ctx.arc(half + dx, half + dy, r * 0.55, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        // Nearby Planets & Moons
        for (const planet of sector.planets) {
          const pPos = getPlanetPosition(planet, state.worldTime);
          const dx = (pPos.x - sx0) * scale;
          const dy = (pPos.y - sy0) * scale;
          const dSq = dx * dx + dy * dy;
          if (dSq <= (maxR + 4) * (maxR + 4)) {
            const pr = Math.max(2.4, Math.min(4.6, planet.radius * scale * 2.1));
            if (state.ship.orbitSyncPlanetId === planet.id) {
              ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.arc(
                half + dx,
                half + dy,
                Math.max(pr + 2.5, planet.gravitySphereRadius * scale),
                0,
                Math.PI * 2,
              );
              ctx.stroke();
            }
            ctx.fillStyle = planet.color;
            ctx.beginPath();
            ctx.arc(half + dx, half + dy, pr, 0, Math.PI * 2);
            ctx.fill();

            for (const moon of planet.moons) {
              const mPos = getMoonPosition(moon, pPos, state.worldTime);
              const mdx = (mPos.x - sx0) * scale;
              const mdy = (mPos.y - sy0) * scale;
              if (mdx * mdx + mdy * mdy <= maxR * maxR) {
                ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
                ctx.beginPath();
                ctx.arc(half + mdx, half + mdy, 1.3, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }

        // Nearby Natural & Salvage POIs
        for (const poi of sector.pois) {
          const salvagePoi = isSalvagePoiKind(poi.kind);
          const salvageStatus = salvagePoi
            ? getSalvagePoiStatus(state.salvageStates, sector.key, poi.id)
            : null;
          if (salvageStatus !== null) continue;

          const poiPos = getPoiPosition(poi, state.worldTime);
          const dx = (poiPos.x - sx0) * scale;
          const dy = (poiPos.y - sy0) * scale;
          if (dx * dx + dy * dy <= maxR * maxR) {
            const hasFuse = state.activeSalvageFuses?.some(
              (f) => f.poiId === poi.id,
            );
            ctx.save();
            ctx.translate(half + dx, half + dy);
            if (salvagePoi) {
              const p = 0.5 + 0.5 * Math.sin(state.worldTime * (hasFuse ? 12 : 4) + poi.pulseOffset);
              ctx.strokeStyle = hasFuse ? '#FB7185' : poi.color;
              ctx.globalAlpha = 0.35 + p * 0.5;
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(0, 0, 4.4 + p * 1.8, 0, Math.PI * 2);
              ctx.stroke();
              ctx.globalAlpha = 1;
            }
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = hasFuse ? '#FB7185' : poi.color;
            ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
            ctx.restore();
          }
        }

        // Awakened Ancient Voidgate stargate icon on radar (clamped to dish edge if out of range)
        if (sector.voidgate && isVoidgateAwakened(state, sector.key)) {
          const dx = (sector.voidgate.x - sx0) * scale;
          const dy = (sector.voidgate.y - sy0) * scale;
          const distPx = Math.hypot(dx, dy);
          const clampR = maxR - 4;
          const rx = distPx > clampR ? (dx / distPx) * clampR : dx;
          const ry = distPx > clampR ? (dy / distPx) * clampR : dy;
          drawVoidgateGlyph(ctx, half + rx, half + ry, 4.2, '#38BDF8', true);
        }

        // Unsalvaged Fallen Voidgate Wreck icon when within radar range
        if (
          sector.fallenVoidgateWreck &&
          !isFallenVoidgateSalvaged(state, sector.key)
        ) {
          const dx = (sector.fallenVoidgateWreck.x - sx0) * scale;
          const dy = (sector.fallenVoidgateWreck.y - sy0) * scale;
          if (dx * dx + dy * dy <= maxR * maxR) {
            drawVoidgateGlyph(ctx, half + dx, half + dy, 3.6, '#A78BFA', false);
          }
        }

        // Uncommon NPC Leisure Station blip in current sector
        const activeLeisure = resolveActiveSectorLeisureStation(
          sector,
          state.homeBase,
          state.npcFactions,
        );
        if (activeLeisure) {
          const lPos = getLeisureStationPosition(
            activeLeisure,
            sector,
            state.worldTime,
          );
          const dx = (lPos.x - sx0) * scale;
          const dy = (lPos.y - sy0) * scale;
          const distSq = dx * dx + dy * dy;
          let px = dx;
          let py = dy;
          if (distSq > maxR * maxR) {
            const d = Math.sqrt(distSq);
            px = (dx / d) * (maxR - 2);
            py = (dy / d) * (maxR - 2);
          }
          drawLeisureStationGlyph(
            ctx,
            half + px,
            half + py,
            4.2,
            activeLeisure.accentColor,
            activeLeisure.secondaryColor,
            true,
          );
        }

        // NPC Enclave Capital Outpost blip in current sector
        const npcCapFaction = getNpcCapitalFactionAt(
          state.npcFactions,
          state.currentGridX,
          state.currentGridY,
        );
        if (npcCapFaction) {
          const opPos = getNpcOutpostPosition(
            npcCapFaction,
            sector,
            state.worldTime,
          );
          const dx = (opPos.x - sx0) * scale;
          const dy = (opPos.y - sy0) * scale;
          const distSq = dx * dx + dy * dy;
          let px = dx;
          let py = dy;
          if (distSq > maxR * maxR) {
            const d = Math.sqrt(distSq);
            px = (dx / d) * (maxR - 2);
            py = (dy / d) * (maxR - 2);
          }
          ctx.save();
          ctx.translate(half + px, half + py);
          ctx.strokeStyle = npcCapFaction.colorHex;
          ctx.lineWidth = 1.4;
          ctx.strokeRect(-3.6, -3.6, 7.2, 7.2);
          ctx.fillStyle = npcCapFaction.colorHex;
          ctx.fillRect(-1.8, -1.8, 3.6, 3.6);
          ctx.restore();
        } else {
          const npcClaimOwner = getNpcFactionClaimAt(
            state.npcFactions,
            state.currentGridX,
            state.currentGridY,
          );
          const npcInfra = npcClaimOwner
            ? getNpcSecondaryInfrastructure(
                npcClaimOwner,
                sector,
                state.worldTime,
              )
            : null;
          if (npcClaimOwner && npcInfra) {
            const dx = (npcInfra.position.x - sx0) * scale;
            const dy = (npcInfra.position.y - sy0) * scale;
            const distSq = dx * dx + dy * dy;
            let px = dx;
            let py = dy;
            if (distSq > maxR * maxR) {
              const d = Math.sqrt(distSq);
              px = (dx / d) * (maxR - 2);
              py = (dy / d) * (maxR - 2);
            }
            ctx.save();
            ctx.translate(half + px, half + py);
            ctx.strokeStyle = npcClaimOwner.colorHex;
            ctx.fillStyle = npcClaimOwner.colorHex;
            ctx.lineWidth = 1.25;
            if (npcInfra.kind === 'RELAY') {
              ctx.beginPath();
              for (let i = 0; i < 6; i++) {
                const a = (i * Math.PI * 2) / 6;
                const vx = Math.cos(a) * 3.4;
                const vy = Math.sin(a) * 3.4;
                if (i === 0) ctx.moveTo(vx, vy);
                else ctx.lineTo(vx, vy);
              }
              ctx.closePath();
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.rotate(Math.PI / 4);
              ctx.strokeRect(-2.4, -2.4, 4.8, 4.8);
              ctx.fillRect(-1, -1, 2, 2);
            }
            ctx.restore();
          }
        }

        // Local autonomous system vessels (player fleet & NPC enclave traffic)
        const radarLocalVessels = [
          ...(state.playerSystemVessels ?? []),
          ...(state.ambientNpcVessels ?? []),
        ];
        for (const lv of radarLocalVessels) {
          if (
            lv.sectorQ !== state.currentGridX ||
            lv.sectorR !== state.currentGridY ||
            lv.activity === 'BUILDING'
          ) {
            continue;
          }
          const dx = (lv.x - sx0) * scale;
          const dy = (lv.y - sy0) * scale;
          const distSq = dx * dx + dy * dy;
          if (lv.ownerKind === 'PLAYER') {
            if (distSq <= maxR * maxR) {
              // Crisp diamond blip for player autonomous fleet vessels
              ctx.save();
              ctx.translate(half + dx, half + dy);
              ctx.rotate(Math.PI / 4);
              ctx.fillStyle = lv.accentColor;
              ctx.fillRect(-2.6, -2.6, 5.2, 5.2);
              ctx.fillStyle = '#F8FAFC';
              ctx.fillRect(-1.0, -1.0, 2.0, 2.0);
              ctx.restore();
            } else {
              // Edge pip on radar ring so player always sees direction of in-system fleet
              const ang = Math.atan2(dy, dx);
              const ex = half + Math.cos(ang) * (maxR - 2);
              const ey = half + Math.sin(ang) * (maxR - 2);
              ctx.save();
              ctx.translate(ex, ey);
              ctx.rotate(ang);
              ctx.fillStyle = lv.accentColor;
              ctx.beginPath();
              ctx.moveTo(3.5, 0);
              ctx.lineTo(-2.5, -2.5);
              ctx.lineTo(-2.5, 2.5);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
          } else if (distSq <= maxR * maxR) {
            ctx.save();
            ctx.translate(half + dx, half + dy);
            ctx.fillStyle = lv.accentColor;
            ctx.beginPath();
            ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        // Ephemeral ambient civilian station visitors (soft neutral blips, in-range only)
        const stationVisitors =
          state.stationTraffic?.sectorKey === sector.key
            ? state.stationTraffic.visitors
            : null;
        if (stationVisitors && stationVisitors.length > 0) {
          for (const visitor of stationVisitors) {
            const dx = (visitor.x - sx0) * scale;
            const dy = (visitor.y - sy0) * scale;
            if (dx * dx + dy * dy > maxR * maxR) continue;
            ctx.save();
            ctx.translate(half + dx, half + dy);
            ctx.fillStyle =
              visitor.phase === 'HOLDING'
                ? 'rgba(203, 213, 225, 0.56)'
                : 'rgba(226, 232, 240, 0.72)';
            ctx.beginPath();
            ctx.arc(0, 0, 1.85, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        // Hostile contacts in the current sector (crimson triangle; pulsing ring when alerted/engaged)
        if (state.hostiles && state.hostiles.length > 0) {
          for (const h of state.hostiles) {
            const dx = (h.x - sx0) * scale;
            const dy = (h.y - sy0) * scale;
            const distSq = dx * dx + dy * dy;
            const isActiveThreat =
              h.aiState === 'ALERT' || h.aiState === 'ENGAGE';
            if (distSq > maxR * maxR && !isActiveThreat) {
              continue;
            }
            let px = dx;
            let py = dy;
            if (distSq > maxR * maxR) {
              const d = Math.sqrt(distSq);
              px = (dx / d) * (maxR - 2);
              py = (dy / d) * (maxR - 2);
            }
            ctx.save();
            ctx.translate(half + px, half + py);
            if (isActiveThreat) {
              const p = 0.5 + 0.5 * Math.sin(state.worldTime * 8.5);
              ctx.strokeStyle = `rgba(248, 113, 113, ${(0.45 + p * 0.5).toFixed(2)})`;
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.arc(0, 0, 4.5 + p * 2.5, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.fillStyle = '#EF4444';
            ctx.beginPath();
            ctx.moveTo(0, -3.2);
            ctx.lineTo(2.8, 2.4);
            ctx.lineTo(-2.8, 2.4);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }

        // Free Trader NPC contacts in the current sector (gold/emerald pulsing diamond)
        if (state.freeTraders && state.freeTraders.length > 0) {
          for (const trader of state.freeTraders) {
            if (
              trader.gridX !== state.currentGridX ||
              trader.gridY !== state.currentGridY
            ) {
              continue;
            }
            const dx = (trader.x - sx0) * scale;
            const dy = (trader.y - sy0) * scale;
            const distSq = dx * dx + dy * dy;
            const p = 0.5 + 0.5 * Math.sin(state.worldTime * 4.2);
            let px = dx;
            let py = dy;
            if (distSq > maxR * maxR) {
              const d = Math.sqrt(distSq);
              px = (dx / d) * (maxR - 2);
              py = (dy / d) * (maxR - 2);
            }
            ctx.save();
            ctx.translate(half + px, half + py);
            ctx.strokeStyle = `rgba(251, 191, 36, ${0.45 + p * 0.45})`;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(0, 0, 5 + p * 2.2, 0, Math.PI * 2);
            ctx.stroke();
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = '#FBBF24';
            ctx.fillRect(-2.8, -2.8, 5.6, 5.6);
            ctx.restore();
          }
        }

        // Rare Spaceborne Life Bio-Contacts (in-range pulsing pips + sector-wide pulsing perimeter pips)
        if (showBioRef.current && state.ecology.sectorKey === sector.key) {
          const drawBioPip = (
            wx: number,
            wy: number,
            rgb: string,
            hex: string,
            phaseOffset: number,
            baseRadius: number,
          ) => {
            const worldDx = wx - sx0;
            const worldDy = wy - sy0;
            const worldDist = Math.hypot(worldDx, worldDy);
            if (worldDist > bioRadarRangeUnits) return;

            const dx = worldDx * scale;
            const dy = worldDy * scale;
            const pulse = 0.5 + 0.5 * Math.sin(state.worldTime * 3.4 + phaseOffset);

            if (dx * dx + dy * dy <= maxR * maxR) {
              const haloR = baseRadius + 2.1 + pulse * 2.4;

              ctx.strokeStyle = `rgba(${rgb}, ${(0.28 + pulse * 0.42).toFixed(3)})`;
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(half + dx, half + dy, haloR, 0, Math.PI * 2);
              ctx.stroke();

              ctx.fillStyle = hex;
              ctx.beginPath();
              ctx.arc(half + dx, half + dy, baseRadius, 0, Math.PI * 2);
              ctx.fill();
            } else {
              // Distant bio-contact beyond local dish range: subtle pulsing organic edge pip on the radar ring
              const ang = Math.atan2(worldDy, worldDx);
              const prox = Math.max(
                0,
                Math.min(
                  1,
                  1 -
                    (worldDist - radarRangeUnits) /
                      Math.max(1, bioRadarRangeUnits - radarRangeUnits),
                ),
              );
              const edgeAlpha = 0.24 + prox * 0.34 + pulse * 0.32;
              const arcSpan = 0.1 + pulse * 0.06;

              ctx.strokeStyle = `rgba(${rgb}, ${edgeAlpha.toFixed(3)})`;
              ctx.lineWidth = 2.1;
              ctx.beginPath();
              ctx.arc(half, half, maxR - 0.5, ang - arcSpan, ang + arcSpan);
              ctx.stroke();

              const ex = half + Math.cos(ang) * (maxR - 0.5);
              const ey = half + Math.sin(ang) * (maxR - 0.5);
              ctx.fillStyle = `rgba(${rgb}, ${Math.min(1, edgeAlpha + 0.16).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(ex, ey, 1.85 + pulse * 0.65, 0, Math.PI * 2);
              ctx.fill();
            }
          };

          state.ecology.leviathans.forEach((lev, i) => {
            drawBioPip(lev.x, lev.y, '45, 212, 191', '#2DD4BF', i * 1.4, 2.6);
          });

          state.ecology.mantas.forEach((manta, i) => {
            drawBioPip(manta.x, manta.y, '251, 191, 36', '#FBBF24', i * 1.1, 2.0);
          });

          state.ecology.swarmerClusters.forEach((cluster, i) => {
            let cx = cluster.nestX;
            let cy = cluster.nestY;
            if (cluster.provoked && cluster.boids.length > 0) {
              let bx = 0;
              let by = 0;
              for (const b of cluster.boids) {
                bx += b.x;
                by += b.y;
              }
              cx = bx / cluster.boids.length;
              cy = by / cluster.boids.length;
            }
            drawBioPip(cx, cy, '163, 230, 53', '#A3E635', i * 2.1, 2.2);
          });

          state.ecology.jellies.forEach((jelly, i) => {
            drawBioPip(jelly.x, jelly.y, '192, 132, 252', '#C084FC', i * 0.95, 2.1);
          });

          (state.ecology.nautiluses ?? []).forEach((naut, i) => {
            drawBioPip(naut.x, naut.y, '56, 189, 248', '#38BDF8', i * 1.2, 1.9);
          });

          (state.ecology.striders ?? []).forEach((strider, i) => {
            drawBioPip(strider.x, strider.y, '129, 140, 248', '#818CF8', i * 1.5, 2.4);
          });

          (state.ecology.drifters ?? []).forEach((drifter, i) => {
            drawBioPip(drifter.x, drifter.y, '251, 146, 60', '#FB923C', i * 1.1, 1.9);
          });
        }

        // Rare Cosmic Phenomena, EM Pulse Waves & Eccentric Comets
        if (
          showPhenomenaRef.current &&
          state.phenomenaState.sectorKey === sector.key
        ) {
          // Expanding EM Pulse rings passing through radar space
          for (const pulse of state.phenomenaState.emPulses) {
            const ox = half + (pulse.originX - sx0) * scale;
            const oy = half + (pulse.originY - sy0) * scale;
            const pr = pulse.radius * scale;
            if (pr > 1.5 && pr < maxR * 3.5) {
              ctx.strokeStyle = `rgba(192, 132, 252, ${(0.18 + pulse.intensity * 0.42).toFixed(3)})`;
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.arc(ox, oy, pr, 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // Active Cosmic Phenomena markers
          state.phenomenaState.activePhenomena.forEach((phen, idx) => {
            const pos = getPhenomenonPosition(phen, sector, state.worldTime);
            const worldDx = pos.x - sx0;
            const worldDy = pos.y - sy0;
            const worldDist = Math.hypot(worldDx, worldDy);
            if (worldDist > bioRadarRangeUnits * 1.1) return;

            const dx = worldDx * scale;
            const dy = worldDy * scale;
            const accent = getPhenomenonAccentColor(phen.kind);
            const pulse = 0.5 + 0.5 * Math.sin(state.worldTime * 3.6 + idx * 1.7);

            if (dx * dx + dy * dy <= maxR * maxR) {
              ctx.save();
              ctx.translate(half + dx, half + dy);
              ctx.strokeStyle = accent;
              ctx.globalAlpha = 0.34 + pulse * 0.46;
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(0, 0, 4.6 + pulse * 2.5, 0, Math.PI * 2);
              ctx.stroke();

              ctx.globalAlpha = 0.92;
              ctx.rotate(Math.PI / 4);
              ctx.fillStyle = accent;
              ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
              ctx.restore();
            } else {
              const ang = Math.atan2(worldDy, worldDx);
              const ex = half + Math.cos(ang) * (maxR - 0.8);
              const ey = half + Math.sin(ang) * (maxR - 0.8);
              ctx.save();
              ctx.translate(ex, ey);
              ctx.rotate(Math.PI / 4);
              ctx.globalAlpha = 0.55 + pulse * 0.42;
              ctx.fillStyle = accent;
              ctx.fillRect(-2.2, -2.2, 4.4, 4.4);
              ctx.restore();
            }
          });

          // Live Eccentric Comets (cyan dot + anti-solar tail tick or edge pip)
          state.phenomenaState.liveComets.forEach((comet, idx) => {
            const worldDx = comet.x - sx0;
            const worldDy = comet.y - sy0;
            const dx = worldDx * scale;
            const dy = worldDy * scale;
            const pulse = 0.5 + 0.5 * Math.sin(state.worldTime * 4.1 + idx);

            if (dx * dx + dy * dy <= maxR * maxR) {
              const cx = half + dx;
              const cy = half + dy;
              const tailLen = 5.5 + comet.perihelionFactor * 7.5;
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
              ctx.lineWidth = 1.3;
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.lineTo(
                cx + comet.tailDirX * tailLen,
                cy + comet.tailDirY * tailLen,
              );
              ctx.stroke();

              ctx.fillStyle = '#E0F2FE';
              ctx.beginPath();
              ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
              ctx.fill();
            } else {
              const ang = Math.atan2(worldDy, worldDx);
              const ex = half + Math.cos(ang) * (maxR - 0.8);
              const ey = half + Math.sin(ang) * (maxR - 0.8);
              ctx.fillStyle = `rgba(56, 189, 248, ${(0.5 + pulse * 0.45).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(ex, ey, 2.1, 0, Math.PI * 2);
              ctx.fill();
            }
          });
        }

        // Capital or Claimed Frontier Outpost & Active Navigation Waypoint
        if (showOutpostRef.current) {
          const resolvedOutpost = resolveActiveSectorOutpost(
            sector,
            state.homeBase,
            state.claimedTerritories,
          );
          if (resolvedOutpost) {
            const outpost = resolvedOutpost.outpost;
            const oPos = getResolvedOutpostPosition(
              resolvedOutpost,
              state.worldTime,
            );
            const odx = (oPos.x - sx0) * scale;
            const ody = (oPos.y - sy0) * scale;
            const oDistPx = Math.hypot(odx, ody);

            if (oDistPx <= maxR - 2) {
              const ox = half + odx;
              const oy = half + ody;
              const ringPx = Math.max(4.5, outpost.dockingRingRadius * scale);
              ctx.strokeStyle = state.ship.isDocked
                ? 'rgba(52, 211, 153, 0.72)'
                : resolvedOutpost.kind === 'CAPITAL'
                  ? 'rgba(251, 191, 36, 0.55)'
                  : 'rgba(56, 189, 248, 0.55)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.arc(ox, oy, ringPx, 0, Math.PI * 2);
              ctx.stroke();

              // Crisp golden-amber square/diamond station pip
              ctx.save();
              ctx.translate(ox, oy);
              ctx.fillStyle = state.ship.isDocked ? '#34D399' : '#FBBF24';
              ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
              ctx.fillStyle = '#050811';
              ctx.fillRect(-0.9, -0.9, 1.8, 1.8);
              ctx.restore();
            } else {
              // Out-of-range Frontier Outpost perimeter beacon
              const ang = Math.atan2(ody, odx);
              const ex = half + Math.cos(ang) * (maxR - 1.4);
              const ey = half + Math.sin(ang) * (maxR - 1.4);
              ctx.save();
              ctx.translate(ex, ey);
              ctx.rotate(ang);
              ctx.fillStyle = '#FBBF24';
              ctx.beginPath();
              ctx.moveTo(4.2, 0);
              ctx.lineTo(-2.4, -2.9);
              ctx.lineTo(-2.4, 2.9);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
          }

          const wp = resolveWaypointTarget(
            sector,
            state.activeWaypoint,
            state.worldTime,
            state.phenomenaState,
            state.homeBase,
          );
          if (wp) {
            const dx = (wp.pos.x - sx0) * scale;
            const dy = (wp.pos.y - sy0) * scale;
            const distPx = Math.hypot(dx, dy);
            if (distPx <= maxR - 2) {
              ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(half, half);
              ctx.lineTo(half + dx, half + dy);
              ctx.stroke();

              ctx.strokeStyle = '#34D399';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.arc(half + dx, half + dy, 4.5, 0, Math.PI * 2);
              ctx.stroke();
            } else {
              const ang = Math.atan2(dy, dx);
              const ex = half + Math.cos(ang) * (maxR - 1.5);
              const ey = half + Math.sin(ang) * (maxR - 1.5);
              ctx.save();
              ctx.translate(ex, ey);
              ctx.rotate(ang);
              ctx.fillStyle = '#34D399';
              ctx.beginPath();
              ctx.moveTo(4.5, 0);
              ctx.lineTo(-3.2, -3.5);
              ctx.lineTo(-1.4, 0);
              ctx.lineTo(-3.2, 3.5);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
          }
        }

        // Centered Hull-Matched Ship Silhouette
        ctx.save();
        ctx.translate(half, half);
        ctx.rotate(state.ship.angle);
        drawShipHullMiniSilhouette(
          ctx,
          activeSpec.hullType,
          0.95,
          activeSpec.hullType === 'HEAVY_CRUISER'
            ? state.ship.cruiseActive
              ? '#4ADE80'
              : '#CBD5E1'
            : state.ship.cruiseActive
              ? '#38BDF8'
              : '#E2E8F0',
          activeSpec.hullType === 'HEAVY_CRUISER' ? '#22C55E' : undefined,
        );
        ctx.restore();

        // Bio-electric static OR Magnetar / Ion Storm Electromagnetic Radar Interference
        const emAmp = state.phenomenaState.emInterferenceIntensity;
        const staticAmp = Math.max(state.radarStaticIntensity, emAmp);
        if (staticAmp > 0.02) {
          const t = state.worldTime;
          // Translucent violet-cyan EM signal distortion haze
          ctx.fillStyle =
            emAmp > state.radarStaticIntensity
              ? `rgba(147, 51, 234, ${(emAmp * 0.22).toFixed(3)})`
              : `rgba(167, 139, 250, ${(staticAmp * 0.16).toFixed(3)})`;
          ctx.fillRect(0, 0, size, size);

          // Flickering deterministic ghost blips during Magnetar / Ion Storm EM pulse scramble
          if (emAmp > 0.08) {
            const ghostTick = Math.floor(t * 11);
            const ghostBase = state.phenomenaState.ghostSeed ^ (ghostTick * 2654435761);
            const ghostCount = 4 + Math.floor(emAmp * 5);
            for (let i = 0; i < ghostCount; i++) {
              const h1 = Math.sin(ghostBase * 0.00017 + i * 17.31) * 0.5 + 0.5;
              const h2 = Math.cos(ghostBase * 0.00023 + i * 29.73) * 0.5 + 0.5;
              const ang = h1 * Math.PI * 2;
              const rad = (0.18 + h2 * 0.76) * maxR;
              const gx = half + Math.cos(ang) * rad;
              const gy = half + Math.sin(ang) * rad;
              const gAlpha = emAmp * (0.38 + (i % 3) * 0.18);

              ctx.strokeStyle =
                i % 2 === 0
                  ? `rgba(192, 132, 252, ${gAlpha.toFixed(3)})`
                  : `rgba(56, 189, 248, ${gAlpha.toFixed(3)})`;
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(gx, gy, 2.5 + (i % 3) * 1.4, 0, Math.PI * 2);
              ctx.stroke();

              ctx.fillStyle =
                i % 3 === 0
                  ? `rgba(251, 191, 36, ${(gAlpha * 0.9).toFixed(3)})`
                  : `rgba(232, 121, 249, ${(gAlpha * 0.9).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(gx, gy, 1.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Deterministic horizontal static scanline tears
          const bandCount = emAmp > 0.1 ? 14 : 10;
          for (let i = 0; i < bandCount; i++) {
            const hash = Math.sin(t * 53.7 + i * 19.3) * 0.5 + 0.5;
            if (hash < 0.32) continue;
            const by = (((t * 155 + i * 21.7) % size) + size) % size;
            const bh = 1 + (i % 3);
            ctx.fillStyle =
              i % 2 === 0
                ? `rgba(103, 232, 249, ${(staticAmp * 0.46 * hash).toFixed(3)})`
                : `rgba(216, 180, 254, ${(staticAmp * 0.44 * hash).toFixed(3)})`;
            ctx.fillRect(0, by, size, bh);
          }

          // Deterministic static speckle bursts
          const speckCount = Math.floor((emAmp > 0.1 ? 38 : 24) * staticAmp);
          ctx.fillStyle = `rgba(224, 242, 254, ${(staticAmp * 0.72).toFixed(3)})`;
          for (let i = 0; i < speckCount; i++) {
            const sx = (Math.sin(t * 91.3 + i * 12.9898) * 0.5 + 0.5) * size;
            const sy = (Math.cos(t * 79.1 + i * 78.233) * 0.5 + 0.5) * size;
            ctx.fillRect(sx, sy, 1.8, 1.8);
          }
        }

        // Echo active ship sensor pulse waves on the corner radar dish
        if (state.scanner.activePulses.length > 0) {
          for (const pulse of state.scanner.activePulses) {
            const pX = half + (pulse.originX - sx0) * scale;
            const pY = half + (pulse.originY - sy0) * scale;
            const pR = Math.max(2, pulse.radius * scale);
            const progress = Math.min(1, pulse.age / Math.max(0.01, pulse.duration));
            const alpha = Math.max(0, (1 - progress) * 0.72);
            ctx.strokeStyle = `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(pX, pY, pR, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        ctx.restore();

        // Crisp inner circular radar dish border ring
        ctx.strokeStyle =
          emAmp > 0.14
            ? `rgba(216, 180, 254, ${(0.62 + emAmp * 0.35).toFixed(3)})`
            : state.radarStaticIntensity > 0.12
              ? `rgba(192, 132, 252, ${(0.55 + state.radarStaticIntensity * 0.4).toFixed(3)})`
              : state.ship.thermalHeat > 0.35 ||
                  state.phenomenaState.flareShimmerIntensity > 0.25
                ? 'rgba(249, 115, 22, 0.72)'
                : state.ship.isDocked
                  ? 'rgba(52, 211, 153, 0.78)'
                  : state.ship.orbitSyncPlanetId
                    ? 'rgba(52, 211, 153, 0.55)'
                    : 'rgba(148, 163, 184, 0.34)';
        ctx.lineWidth = emAmp > 0.14 ? 1.6 : 1.2;
        ctx.beginPath();
        ctx.arc(half, half, dishRadius, 0, Math.PI * 2);
        ctx.stroke();

        // Outer Dual Semi-Circle Health Ring:
        // Upper semi-circle (cyan) = Shield integrity, Lower semi-circle (emerald->amber->crimson) = Hull integrity
        // Both drain symmetrically toward their center apex (12 o'clock / 6 o'clock).
        const arcR = half - 2.8;
        const arcLineWidth = 3.4;
        const gapAngle = 0.14;
        const maxHalfSpan = Math.PI * 0.5 - gapAngle;

        const shieldRatio =
          state.ship.maxShield > 0
            ? Math.max(0, Math.min(1, state.ship.shield / state.ship.maxShield))
            : 0;
        const hullRatio =
          state.ship.maxHull > 0
            ? Math.max(0, Math.min(1, state.ship.hull / state.ship.maxHull))
            : 0;
        const liveMaxFuel =
          state.ship.maxCruiseFuel > 0
            ? state.ship.maxCruiseFuel
            : activeSpec.maxCruiseFuel;
        const liveFuel =
          typeof state.ship.cruiseFuel === 'number'
            ? state.ship.cruiseFuel
            : liveMaxFuel;
        const fuelRatio =
          liveMaxFuel > 0
            ? Math.max(0, Math.min(1, liveFuel / liveMaxFuel))
            : 0;

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineWidth = arcLineWidth;

        // Upper track (Shield background)
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
        ctx.beginPath();
        ctx.arc(half, half, arcR, -Math.PI + gapAngle, -gapAngle);
        ctx.stroke();

        // Upper fill (Shield active — symmetrical around -PI/2)
        if (shieldRatio > 0.005) {
          const sSpan = maxHalfSpan * shieldRatio;
          const sFlash = Math.min(1, state.ship.shieldHitFlash);
          ctx.strokeStyle = sFlash > 0.1 ? '#BAE6FD' : '#38BDF8';
          ctx.shadowColor = sFlash > 0.1 ? 'rgba(186, 230, 253, 0.85)' : 'rgba(56, 189, 248, 0.55)';
          ctx.shadowBlur = sFlash > 0.1 ? 8 : 4;
          ctx.beginPath();
          ctx.arc(half, half, arcR, -Math.PI * 0.5 - sSpan, -Math.PI * 0.5 + sSpan);
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        // Lower track (Hull background)
        ctx.strokeStyle =
          hullRatio <= 0.3
            ? 'rgba(244, 63, 94, 0.22)'
            : 'rgba(16, 185, 129, 0.16)';
        ctx.beginPath();
        ctx.arc(half, half, arcR, gapAngle, Math.PI - gapAngle);
        ctx.stroke();

        // Lower fill (Hull active — symmetrical around +PI/2)
        if (hullRatio > 0.005) {
          const hSpan = maxHalfSpan * hullRatio;
          const hFlash = Math.min(1, state.ship.hullHitFlash);
          const lowPulse =
            hullRatio <= 0.3
              ? 0.72 + Math.sin(state.worldTime * 11) * 0.28
              : 1;
          const hullColor =
            hFlash > 0.15
              ? '#FECDD3'
              : hullRatio <= 0.3
                ? `rgba(244, 63, 94, ${lowPulse.toFixed(3)})`
                : hullRatio <= 0.6
                  ? '#F59E0B'
                  : '#10B981';
          ctx.strokeStyle = hullColor;
          ctx.shadowColor =
            hullRatio <= 0.3
              ? 'rgba(244, 63, 94, 0.65)'
              : hullRatio <= 0.6
                ? 'rgba(245, 158, 11, 0.5)'
                : 'rgba(16, 185, 129, 0.5)';
          ctx.shadowBlur = hFlash > 0.15 ? 8 : 4;
          ctx.beginPath();
          ctx.arc(half, half, arcR, Math.PI * 0.5 - hSpan, Math.PI * 0.5 + hSpan);
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        // Inner Concentric Thin Ring: Cruise Fuel (amber-gold -> orange-amber low -> pulsing crimson empty)
        // Sweeps clockwise from 12 o'clock with a small tactical notch at North.
        const fuelArcR = half - 7.5;
        const fuelGap = 0.14;
        const fuelStartAngle = -Math.PI * 0.5 + fuelGap;
        const fuelMaxSpan = Math.PI * 2 - fuelGap * 2;
        const isFuelEmpty = fuelRatio <= 0.005;
        const isFuelLow = !isFuelEmpty && fuelRatio <= LOW_CRUISE_FUEL_RATIO;
        const fuelEmptyPulse = isFuelEmpty
          ? 0.32 + Math.sin(state.worldTime * 9) * 0.22
          : 0.16;

        ctx.lineWidth = 2.2;
        ctx.strokeStyle = isFuelEmpty
          ? `rgba(244, 63, 94, ${fuelEmptyPulse.toFixed(3)})`
          : isFuelLow
            ? 'rgba(245, 158, 11, 0.22)'
            : 'rgba(251, 191, 36, 0.16)';
        ctx.beginPath();
        ctx.arc(
          half,
          half,
          fuelArcR,
          fuelStartAngle,
          fuelStartAngle + fuelMaxSpan,
        );
        ctx.stroke();

        if (!isFuelEmpty) {
          const fSpan = fuelMaxSpan * fuelRatio;
          const fuelLowPulse = isFuelLow
            ? 0.72 + Math.sin(state.worldTime * 8.5) * 0.28
            : 1;
          ctx.strokeStyle = isFuelLow
            ? `rgba(245, 158, 11, ${fuelLowPulse.toFixed(3)})`
            : '#FBBF24';
          ctx.shadowColor = isFuelLow
            ? 'rgba(245, 158, 11, 0.65)'
            : state.ship.cruiseActive
              ? 'rgba(251, 191, 36, 0.7)'
              : 'rgba(251, 191, 36, 0.42)';
          ctx.shadowBlur = state.ship.cruiseActive || isFuelLow ? 5 : 3;
          ctx.beginPath();
          ctx.arc(
            half,
            half,
            fuelArcR,
            fuelStartAngle,
            fuelStartAngle + fSpan,
          );
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        ctx.restore();
      }

      rafDraw = window.requestAnimationFrame(draw);
    };

    rafDraw = window.requestAnimationFrame(draw);

    return () => {
      if (rafResize !== null) window.cancelAnimationFrame(rafResize);
      window.cancelAnimationFrame(rafDraw);
      ro.disconnect();
    };
  }, [getLiveState]);

  const hasFuelProps =
    typeof cruiseFuel === 'number' &&
    typeof maxCruiseFuel === 'number' &&
    maxCruiseFuel > 0;
  const safeMaxFuel = hasFuelProps ? Math.max(1, maxCruiseFuel) : 100;
  const safeFuel = hasFuelProps ? Math.max(0, Math.min(safeMaxFuel, cruiseFuel)) : 100;
  const fuelRatioUi = safeFuel / safeMaxFuel;
  const isFuelEmptyUi = safeFuel <= 0.05;
  const isFuelLowUi = !isFuelEmptyUi && fuelRatioUi <= LOW_CRUISE_FUEL_RATIO;
  const showQuickRefuel =
    hasFuelProps &&
    Boolean(onQuickRefuel) &&
    (isFuelEmptyUi || isFuelLowUi) &&
    safeFuel < safeMaxFuel - 0.05 &&
    (fuelCellsInCargo > 0 || heliumInCargo > 0 || hydrogenInCargo > 0);
  const quickItemId: RefuelItemId =
    fuelCellsInCargo > 0
      ? 'cruise_fuel_cell'
      : heliumInCargo > 0
        ? 'helium'
        : 'hydrogen';
  const quickLabel =
    quickItemId === 'cruise_fuel_cell'
      ? `REFUEL +${CRUISE_FUEL_CELL_GAIN}u`
      : quickItemId === 'helium'
        ? `BURN He +${RAW_HELIUM_FUEL_GAIN}u`
        : `BURN H2 +${RAW_HYDROGEN_FUEL_GAIN}u`;

  return (
    <div className="fixed top-3.5 left-3.5 sm:top-4 sm:left-5 z-25 flex flex-col items-center gap-1 pointer-events-none">
      <button
        ref={wrapRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenSystemMap();
        }}
        onPointerDown={(e) => e.stopPropagation()}
        aria-label="Minimap radar — tap to open System Map"
        title="Open System Map"
        className="pointer-events-auto relative w-[120px] h-[120px] sm:w-[134px] sm:h-[134px] rounded-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 active:scale-[0.97] transition-transform cursor-pointer"
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 block w-full h-full pointer-events-none"
        />
      </button>

      {hasFuelProps && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onOpenCargo?.();
          }}
          aria-label={`Cruise fuel ${Math.round(safeFuel)} of ${safeMaxFuel} units — tap to open Cargo`}
          title="Open Cargo to refuel"
          className={`pointer-events-auto px-2 py-0.5 rounded-full border backdrop-blur-md font-mono text-[9.5px] font-medium tabular-nums inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
            isFuelEmptyUi
              ? 'border-rose-500/75 bg-rose-950/80 text-rose-200 animate-pulse'
              : isFuelLowUi
                ? 'border-amber-400/75 bg-[#241606]/85 text-amber-200'
                : 'border-amber-400/35 bg-ui-header/80 hover:bg-ui-control/90 text-amber-200/90'
          }`}
        >
          <Fuel
            className={`w-2.5 h-2.5 shrink-0 ${
              isFuelEmptyUi
                ? 'text-rose-400'
                : isFuelLowUi
                  ? 'text-amber-300'
                  : 'text-amber-400'
            }`}
          />
          <span>
            {Math.round(safeFuel)}/{safeMaxFuel}u
          </span>
        </button>
      )}

      {showQuickRefuel && onQuickRefuel && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onQuickRefuel(quickItemId);
          }}
          aria-label={`Quick refuel using ${
            quickItemId === 'cruise_fuel_cell'
              ? 'Cruise Fuel Cell'
              : quickItemId === 'helium'
                ? 'Raw Helium'
                : 'Raw Hydrogen'
          }`}
          className={`pointer-events-auto px-2 py-0.5 rounded-full border backdrop-blur-md font-mono text-[9.5px] font-semibold tracking-wide inline-flex items-center gap-1 transition-all active:scale-[0.96] cursor-pointer whitespace-nowrap shadow-md ${
            quickItemId === 'cruise_fuel_cell'
              ? 'border-cyan-400/80 bg-cyan-950/88 hover:bg-cyan-900/90 text-cyan-100'
              : quickItemId === 'helium'
                ? 'border-yellow-400/80 bg-yellow-950/88 hover:bg-yellow-900/90 text-yellow-100'
                : 'border-amber-400/80 bg-amber-950/88 hover:bg-amber-900/90 text-amber-100'
          }`}
        >
          <Fuel className="w-2.5 h-2.5 shrink-0" />
          <span>{quickLabel}</span>
        </button>
      )}

      {emInterferenceActive && (
        <div
          role="status"
          className="px-2 py-0.5 rounded border border-violet-400/65 bg-[#120924]/90 font-mono text-[9px] tracking-wider text-violet-200 flex items-center gap-1 whitespace-nowrap animate-pulse"
        >
          <Zap className="w-2.5 h-2.5 text-violet-300 shrink-0" />
          EM INTERFERENCE
        </div>
      )}
    </div>
  );
});
