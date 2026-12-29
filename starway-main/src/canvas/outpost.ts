import {
  OrbitalOutpostData,
  PlanetData,
  UniverseState,
  Vec2,
} from '../types/universe';
import {
  DEFENCE_PLATFORM_TIERS,
  DOCKING_MAX_REL_SPEED,
  getCurrentSector,
  getDefencePlatformPosition,
  getDefencePlatformsInSector,
  getOrCreateStationVitals,
  getResolvedOutpostPosition,
  getResolvedOutpostRelativeVelocity,
  getStationDeckLevel,
  getStationModifiers,
  getStationSkinSpec,
  isDefencePlatformDisabled,
  isDefencePlatformOperational,
  isDefencePlatformUpgrading,
  ResolvedSectorOutpost,
  resolveActiveSectorOutpost,
  resolveActiveStationSkinId,
  resolveStationDeckColor,
  resolveStationPrimaryColor,
} from '../simulation/engine';
import {
  getOutpostPosition,
  getOutpostRelativeVelocity,
  getPlanetPosition,
  getSectorOutpost,
} from '../simulation/worldGen';
import { getDefencePlatformSprite } from '../assets/defencePlatformSprite';
import { getStationSprite } from '../assets/stationSprite';

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { r: 56, g: 189, b: 248 };
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return { r: 56, g: 189, b: 248 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbaFromHex(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export function drawOrbitalOutpost(
  ctx: CanvasRenderingContext2D,
  outpost: OrbitalOutpostData,
  hostPlanet: PlanetData,
  primaryStarPos: Vec2,
  state: UniverseState,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  topEdgeSafeY: number,
  showEdgeAvoidance: boolean,
  showOrbitalPaths: boolean,
): void {
  const { worldTime, ship } = state;
  const planetPos = getPlanetPosition(hostPlanet, worldTime);
  const pos = getOutpostPosition(outpost, hostPlanet, worldTime);

  const primaryColor = resolveStationPrimaryColor(state);
  const bridgeColor = resolveStationDeckColor(state, 'BRIDGE');
  const storageColor = resolveStationDeckColor(state, 'STORAGE');
  const repairColor = resolveStationDeckColor(state, 'REPAIR_UPGRADE');
  const refineryColor = resolveStationDeckColor(state, 'REFINERY');
  const observatoryColor = resolveStationDeckColor(state, 'OBSERVATORY');
  const powerColor = resolveStationDeckColor(state, 'POWER_CORE');
  const crewColor = resolveStationDeckColor(state, 'CREW_QUARTERS');
  const shipyardColor = resolveStationDeckColor(state, 'SHIPYARD');

  const bridgeLvl = getStationDeckLevel(state, 'BRIDGE');
  const storageLvl = getStationDeckLevel(state, 'STORAGE');
  const repairLvl = getStationDeckLevel(state, 'REPAIR_UPGRADE');
  const refineryLvl = getStationDeckLevel(state, 'REFINERY');
  const observatoryLvl = getStationDeckLevel(state, 'OBSERVATORY');
  const powerLvl = getStationDeckLevel(state, 'POWER_CORE');
  const crewLvl = getStationDeckLevel(state, 'CREW_QUARTERS');
  const shipyardLvl = getStationDeckLevel(state, 'SHIPYARD');
  const stationMods = getStationModifiers(state);
  const isConstructing = state.stationBuildJobs.length > 0;
  const isRefining = state.refineryJobs.length > 0;
  const isBuildingShip = state.shipyardJobs.length > 0;

  // Subtle station orbit path around host planet
  if (showOrbitalPaths) {
    ctx.save();
    ctx.setLineDash([7 / zoom, 10 / zoom]);
    ctx.strokeStyle = rgbaFromHex(primaryColor, 0.24);
    ctx.lineWidth = 1.1 / zoom;
    ctx.beginPath();
    ctx.arc(planetPos.x, planetPos.y, outpost.orbitRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Cull station body if far off-screen
  const cullHalfW = cssWidth / (2 * zoom) + outpost.dockingRingRadius + 180;
  const cullHalfH = cssHeight / (2 * zoom) + outpost.dockingRingRadius + 180;
  if (
    Math.abs(pos.x - camX) > cullHalfW ||
    Math.abs(pos.y - camY) > cullHalfH
  ) {
    return;
  }

  const distToShip = Math.hypot(ship.x - pos.x, ship.y - pos.y);
  const inDockingRing = !showEdgeAvoidance
    ? false
    : distToShip <= outpost.dockingRingRadius;
  const outpostRelVel = getOutpostRelativeVelocity(outpost, worldTime);
  const relSpeedToStation = Math.hypot(
    ship.vx - outpostRelVel.x,
    ship.vy - outpostRelVel.y,
  );
  const approachReady =
    inDockingRing &&
    !ship.cruiseActive &&
    relSpeedToStation < DOCKING_MAX_REL_SPEED;

  const angleToStar = Math.atan2(
    primaryStarPos.y - pos.y,
    primaryStarPos.x - pos.x,
  );
  const stationRot = worldTime * 0.14;
  const ringR = outpost.dockingRingRadius;
  const r = outpost.stationRadius;

  // 1. Faint circular Docking Ring (220 u radius) with dynamic approach/docked feedback
  ctx.save();
  ctx.translate(pos.x, pos.y);

  if (showEdgeAvoidance) {
    const ringStroke = ship.isDocked
      ? 'rgba(52, 211, 153, 0.44)'
      : approachReady
        ? rgbaFromHex(primaryColor, 0.45)
        : inDockingRing
          ? 'rgba(251, 191, 36, 0.34)'
          : 'rgba(148, 163, 184, 0.19)';

    ctx.setLineDash([14 / zoom, 12 / zoom]);
    ctx.lineDashOffset = -worldTime * 14;
    ctx.strokeStyle = ringStroke;
    ctx.lineWidth = (ship.isDocked ? 1.8 : 1.35) / zoom;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Subtle 4-quadrant alignment chevrons on the docking perimeter
    const tickColor = ship.isDocked
      ? 'rgba(52, 211, 153, 0.62)'
      : approachReady
        ? rgbaFromHex(primaryColor, 0.58)
        : 'rgba(148, 163, 184, 0.28)';
    ctx.strokeStyle = tickColor;
    ctx.lineWidth = 1.4 / zoom;
    const tickAngleOffset = worldTime * 0.045;
    for (let i = 0; i < 4; i++) {
      const a = tickAngleOffset + (i * Math.PI) / 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(ca * (ringR - 9), sa * (ringR - 9));
      ctx.lineTo(ca * (ringR + 6), sa * (ringR + 6));
      ctx.stroke();
    }
  }

  // Ambient station transponder glow (tinted by custom primary color)
  const glowRadius = r * (2.35 + (powerLvl > 0 ? 0.3 : 0));
  const glowGrad = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, glowRadius);
  glowGrad.addColorStop(
    0,
    ship.isDocked
      ? 'rgba(52, 211, 153, 0.24)'
      : rgbaFromHex(primaryColor, 0.19),
  );
  glowGrad.addColorStop(0.55, rgbaFromHex(primaryColor, 0.06));
  glowGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.arc(0, 0, glowRadius, 0, Math.PI * 2);
  ctx.fill();

  // Subtle pulsing interaction ring & reticle arcs around outpost hull while docked
  if (ship.isDocked && showEdgeAvoidance) {
    const pulseWave = (worldTime * 0.55) % 1;
    const pulseR = r * (1.2 + pulseWave * 0.44);
    const pulseAlpha = (1 - pulseWave) * 0.52;
    ctx.strokeStyle = `rgba(52, 211, 153, ${pulseAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.6 / zoom;
    ctx.beginPath();
    ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
    ctx.stroke();

    const steadyPulse = 0.5 + 0.5 * Math.sin(worldTime * 3.1);
    const reticleR = r * (1.28 + steadyPulse * 0.04);
    ctx.strokeStyle = `rgba(110, 231, 183, ${(0.45 + steadyPulse * 0.3).toFixed(3)})`;
    ctx.lineWidth = 1.5 / zoom;
    const arcSpan = 0.34;
    for (let i = 0; i < 4; i++) {
      const baseAngle = Math.PI * 0.25 + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(0, 0, reticleR, baseAngle - arcSpan, baseAngle + arcSpan);
      ctx.stroke();
    }
  }

  // Active Station Deck Construction Scaffolding Halo
  if (isConstructing) {
    ctx.save();
    ctx.rotate(-worldTime * 0.35);
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.62)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Animated construction beacon spark along the scaffold perimeter
    const sparkA = worldTime * 2.2;
    const sx = Math.cos(sparkA) * r * 1.42;
    const sy = Math.sin(sparkA) * r * 1.42;
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(sx, sy, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Home Capital Station (Nano Banana top-down sprite with procedural fallback while loading)
  const activeSkinId = resolveActiveStationSkinId(state);
  const skinSpec = getStationSkinSpec(activeSkinId);
  const skinRot = worldTime * skinSpec.spinRate;

  ctx.save();
  ctx.rotate(skinRot);

  const stationSprite = getStationSprite(activeSkinId);
  if (stationSprite) {
    const unlockedCount = [
      bridgeLvl,
      storageLvl,
      repairLvl,
      refineryLvl,
      observatoryLvl,
      powerLvl,
      crewLvl,
      shipyardLvl,
    ].filter((lvl) => lvl > 0).length;
    const drawRadius =
      r *
      (1.58 + Math.min(0.24, (unlockedCount - 3) * 0.048)) *
      skinSpec.drawRadiusMultiplier;
    const drawSize = drawRadius * 2;

    // Soft ambient core glow tinted with the player's station primary color
    const coreGlow = ctx.createRadialGradient(
      0,
      0,
      drawRadius * 0.06,
      0,
      0,
      drawRadius * 0.62,
    );
    coreGlow.addColorStop(0, rgbaFromHex(primaryColor, 0.34));
    coreGlow.addColorStop(0.55, rgbaFromHex(primaryColor, 0.1));
    coreGlow.addColorStop(1, rgbaFromHex(primaryColor, 0));
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(0, 0, drawRadius * 0.62, 0, Math.PI * 2);
    ctx.fill();

    // Draw high-detail top-down orbital station sprite
    ctx.drawImage(
      stationSprite,
      -drawRadius,
      -drawRadius,
      drawSize,
      drawSize,
    );

    // Subtle pulsing perimeter navigation strobes calibrated to this hull's anchors
    const strobeA = Math.max(0, Math.sin(worldTime * 3.1));
    const strobeB = Math.max(0, Math.sin(worldTime * 3.1 + Math.PI));
    for (let i = 0; i < skinSpec.strobes.length; i++) {
      const anchor = skinSpec.strobes[i];
      const stX = drawRadius * anchor.x;
      const stY = drawRadius * anchor.y;
      const stColor =
        anchor.kind === 'primary'
          ? primaryColor
          : anchor.kind === 'amber'
            ? '#FBBF24'
            : repairColor;
      const intensity = i % 2 === 0 ? strobeA : strobeB;
      const a = 0.25 + intensity * 0.75;
      if (intensity > 0.12) {
        const sg = ctx.createRadialGradient(
          stX,
          stY,
          0.5,
          stX,
          stY,
          8 + intensity * 5,
        );
        sg.addColorStop(0, rgbaFromHex(stColor, intensity * 0.75));
        sg.addColorStop(1, rgbaFromHex(stColor, 0));
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(stX, stY, 8 + intensity * 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = a;
      ctx.fillStyle = stColor;
      ctx.beginPath();
      ctx.arc(stX, stY, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else {
  const localStarAngle = angleToStar - stationRot;
  const lightX = Math.cos(localStarAngle);
  const lightY = Math.sin(localStarAngle);

  // Dual symmetric solar-radiator wing arrays (tinted with primary station trim)
  const wingLen = r * (1.48 + (powerLvl >= 2 ? 0.14 : 0));
  const wingHalfW = r * 0.23;
  for (const dir of [-1, 1]) {
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(dir * r * 0.45, 0);
    ctx.lineTo(dir * wingLen, 0);
    ctx.stroke();

    const xStart = dir * r * 0.68;
    const xEnd = dir * (wingLen - 2);
    const panelX = Math.min(xStart, xEnd);
    const panelW = Math.abs(xEnd - xStart);

    const sunAlign = Math.max(0, Math.min(1, 0.5 + dir * lightX * 0.45));
    const panelGrad = ctx.createLinearGradient(
      panelX,
      -wingHalfW,
      panelX + panelW,
      wingHalfW,
    );
    panelGrad.addColorStop(0, rgbaFromHex(primaryColor, sunAlign > 0.5 ? 0.65 : 0.42));
    panelGrad.addColorStop(0.55, rgbaFromHex(primaryColor, sunAlign > 0.5 ? 0.38 : 0.22));
    panelGrad.addColorStop(1, '#0A162B');

    ctx.fillStyle = panelGrad;
    ctx.strokeStyle = rgbaFromHex(primaryColor, 0.58);
    ctx.lineWidth = 1;
    ctx.fillRect(panelX, -wingHalfW, panelW, wingHalfW * 2);
    ctx.strokeRect(panelX, -wingHalfW, panelW, wingHalfW * 2);

    ctx.strokeStyle = rgbaFromHex(primaryColor, 0.28);
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(panelX, 0);
    ctx.lineTo(panelX + panelW, 0);
    for (let s = 1; s <= 3; s++) {
      const gx = panelX + (panelW * s) / 4;
      ctx.moveTo(gx, -wingHalfW);
      ctx.lineTo(gx, wingHalfW);
    }
    ctx.stroke();
  }

  // Outer octagonal habitat/docking truss ring
  const outerRingR = r * 0.74;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const ox = Math.cos(a) * outerRingR;
    const oy = Math.sin(a) * outerRingR;
    if (i === 0) ctx.moveTo(ox, oy);
    else ctx.lineTo(ox, oy);
  }
  ctx.closePath();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 5.5;
  ctx.stroke();

  const ringShade = ctx.createLinearGradient(
    lightX * outerRingR,
    lightY * outerRingR,
    -lightX * outerRingR,
    -lightY * outerRingR,
  );
  ringShade.addColorStop(0, '#F1F5F9');
  ringShade.addColorStop(0.48, '#94A3B8');
  ringShade.addColorStop(1, '#1E293B');
  ctx.strokeStyle = ringShade;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Subtle custom primary hull stripe on the octagonal ring
  ctx.strokeStyle = rgbaFromHex(primaryColor, 0.42);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // ==================== LIVING DECK MODULES ====================

  // A. POWER CORE & GRID (Pulsing concentric reactor ring & conduits)
  if (powerLvl >= 1) {
    const powerIntensity =
      0.55 +
      0.35 * Math.sin(worldTime * (3.2 + stationMods.powerAllocated * 0.8));
    const coreRingR = r * 0.52;

    // Reactor glow halo
    const reactorGlow = ctx.createRadialGradient(
      0,
      0,
      coreRingR * 0.5,
      0,
      0,
      coreRingR * 1.45,
    );
    reactorGlow.addColorStop(0, rgbaFromHex(powerColor, 0.28 * powerIntensity));
    reactorGlow.addColorStop(1, rgbaFromHex(powerColor, 0));
    ctx.fillStyle = reactorGlow;
    ctx.beginPath();
    ctx.arc(0, 0, coreRingR * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Inner pulsing energy ring
    ctx.strokeStyle = rgbaFromHex(powerColor, 0.65 + 0.3 * powerIntensity);
    ctx.lineWidth = powerLvl >= 3 ? 2.6 : 1.9;
    ctx.beginPath();
    ctx.arc(0, 0, coreRingR, 0, Math.PI * 2);
    ctx.stroke();

    // Mk II–III counter-rotating harmonic arcs
    if (powerLvl >= 2) {
      ctx.save();
      ctx.rotate(-worldTime * 0.85);
      ctx.strokeStyle = rgbaFromHex(powerColor, 0.85);
      ctx.lineWidth = 1.8;
      const arcCount = powerLvl >= 3 ? 4 : 2;
      for (let i = 0; i < arcCount; i++) {
        const startA = (i * Math.PI * 2) / arcCount;
        ctx.beginPath();
        ctx.arc(0, 0, coreRingR + 4.5, startA, startA + 0.65);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // B. REFINERY & PROCESSING (NW diagonal bay: glowing thermal smelter stacks)
  if (refineryLvl >= 1) {
    ctx.save();
    ctx.rotate(-Math.PI * 0.75); // NW diagonal
    // Structural mounting strut
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(outerRingR * 0.92, 0);
    ctx.lineTo(outerRingR * 1.24, 0);
    ctx.stroke();

    // Smelter housing block
    const baseX = outerRingR * 1.08;
    const stackCount = refineryLvl; // 1, 2, or 3 glowing stacks
    const housingH = 12 + stackCount * 4;
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1;
    ctx.fillRect(baseX, -housingH * 0.5, 13, housingH);
    ctx.strokeRect(baseX, -housingH * 0.5, 13, housingH);

    // Glowing thermal stacks
    const heatPulse = isRefining
      ? 0.65 + 0.35 * Math.sin(worldTime * 7.5)
      : 0.45 + 0.2 * Math.sin(worldTime * 2.1);
    for (let s = 0; s < stackCount; s++) {
      const sy =
        stackCount === 1
          ? 0
          : -housingH * 0.3 + (s * housingH * 0.6) / (stackCount - 1);
      // Stack pipe
      ctx.fillStyle = '#475569';
      ctx.fillRect(baseX + 12, sy - 2.2, 8 + refineryLvl * 1.5, 4.4);
      // Glowing molten nozzle
      const tipX = baseX + 20 + refineryLvl * 1.5;
      const sg = ctx.createRadialGradient(tipX, sy, 0.5, tipX, sy, isRefining ? 10 : 6);
      sg.addColorStop(0, rgbaFromHex(refineryColor, 0.92 * heatPulse));
      sg.addColorStop(1, rgbaFromHex(refineryColor, 0));
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(tipX, sy, isRefining ? 10 : 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = refineryColor;
      ctx.beginPath();
      ctx.arc(tipX, sy, isRefining ? 2.4 : 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // C. SUBSPACE OBSERVATORY (NE diagonal bay: rotating parabolic dish & telemetry arc)
  if (observatoryLvl >= 1) {
    ctx.save();
    ctx.rotate(-Math.PI * 0.25); // NE diagonal
    // Mounting boom
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(outerRingR * 0.92, 0);
    ctx.lineTo(outerRingR * 1.28, 0);
    ctx.stroke();

    // Rotating dish turret at tip
    ctx.translate(outerRingR * 1.32, 0);
    const dishSpin = Math.sin(worldTime * 0.65) * 0.75;
    ctx.rotate(dishSpin);

    // Subtle deep-space telemetry sweep cone
    const sweepAlpha = 0.14 + 0.08 * Math.sin(worldTime * 2.6);
    const sweepLen = 18 + observatoryLvl * 8;
    const sweepGrad = ctx.createLinearGradient(2, 0, sweepLen, 0);
    sweepGrad.addColorStop(0, rgbaFromHex(observatoryColor, sweepAlpha * 1.6));
    sweepGrad.addColorStop(1, rgbaFromHex(observatoryColor, 0));
    ctx.fillStyle = sweepGrad;
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.arc(2, 0, sweepLen, -0.32, 0.32);
    ctx.closePath();
    ctx.fill();

    // Parabolic dish arc
    const dishR = 8 + observatoryLvl * 2;
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(-dishR * 0.45, 0, dishR, -0.85, 0.85);
    ctx.stroke();

    // Custom-colored dish receiver ring & focal needle
    ctx.strokeStyle = observatoryColor;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(dishR * 0.95, 0);
    ctx.stroke();

    ctx.fillStyle = observatoryColor;
    ctx.beginPath();
    ctx.arc(dishR * 0.95, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Mk II–III flanking sensor vanes
    if (observatoryLvl >= 2) {
      ctx.strokeStyle = rgbaFromHex(observatoryColor, 0.75);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-2, -dishR * 0.75);
      ctx.lineTo(4, -dishR * 0.95);
      ctx.moveTo(-2, dishR * 0.75);
      ctx.lineTo(4, dishR * 0.95);
      ctx.stroke();
    }
    ctx.restore();
  }

  // D. SHIPYARD HANGAR (SE diagonal bay: twin-boom orbital drydock gantry)
  if (shipyardLvl >= 1) {
    ctx.save();
    ctx.rotate(Math.PI * 0.25); // SE diagonal
    const dockBase = outerRingR * 0.95;
    const dockLen = 20 + shipyardLvl * 5;
    const halfSpan = shipyardLvl >= 3 ? 11 : 8.5;

    // Crossbar yoke
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(dockBase, -halfSpan);
    ctx.lineTo(dockBase, halfSpan);
    ctx.stroke();

    // Twin parallel drydock gantry arms
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2.6;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dockBase, side * halfSpan);
      ctx.lineTo(dockBase + dockLen, side * halfSpan);
      ctx.stroke();

      // Accent gantry beacon stripe
      ctx.strokeStyle = shipyardColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(dockBase + 4, side * halfSpan);
      ctx.lineTo(dockBase + dockLen - 2, side * halfSpan);
      ctx.stroke();

      // Tip guidance light
      ctx.fillStyle = shipyardColor;
      ctx.beginPath();
      ctx.arc(dockBase + dockLen, side * halfSpan, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2.6;
    }

    // Mk II–III outer drydock cross-gantry ribs
    if (shipyardLvl >= 2) {
      ctx.strokeStyle = rgbaFromHex(shipyardColor, 0.5);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(dockBase + dockLen * 0.55, -halfSpan);
      ctx.lineTo(dockBase + dockLen * 0.55, halfSpan);
      ctx.stroke();
    }

    // Active vessel hull wireframe & welding flash while a ship is under construction
    if (isBuildingShip) {
      const hullCx = dockBase + dockLen * 0.52;
      ctx.strokeStyle = rgbaFromHex(shipyardColor, 0.85);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(hullCx + 7, 0);
      ctx.lineTo(hullCx - 5, -4.5);
      ctx.lineTo(hullCx - 3, 0);
      ctx.lineTo(hullCx - 5, 4.5);
      ctx.closePath();
      ctx.stroke();

      const weldFlash = Math.pow(Math.max(0, Math.sin(worldTime * 15)), 4);
      if (weldFlash > 0.2) {
        ctx.fillStyle = `rgba(254, 240, 138, ${weldFlash.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(
          hullCx + Math.sin(worldTime * 9) * 3,
          Math.cos(worldTime * 11) * 2.5,
          2.6,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // E. STORAGE BAYS (SW diagonal bay: pressurized cargo vault cylinders)
  if (storageLvl >= 1) {
    ctx.save();
    ctx.rotate(Math.PI * 0.75); // SW diagonal
    const podCount = storageLvl + 1; // 2, 3, or 4 cargo vaults
    const podBase = outerRingR * 1.02;
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(outerRingR * 0.9, 0);
    ctx.lineTo(podBase + 8, 0);
    ctx.stroke();

    for (let p = 0; p < podCount; p++) {
      const py =
        podCount === 2
          ? p === 0
            ? -5.5
            : 5.5
          : -8.5 + (p * 17) / (podCount - 1);
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 0.9;
      ctx.fillRect(podBase, py - 2.6, 11, 5.2);
      ctx.strokeRect(podBase, py - 2.6, 11, 5.2);
      // Deck-colored status trim on each vault
      ctx.fillStyle = storageColor;
      ctx.fillRect(podBase + 2, py - 1, 7, 2);
    }
    ctx.restore();
  }

  // F. CREW QUARTERS (North cardinal bay: illuminated habitat carousel pods)
  if (crewLvl >= 1) {
    ctx.save();
    ctx.rotate(-Math.PI * 0.5); // North cardinal
    const habBase = outerRingR * 0.96;
    const habSpan = 10 + crewLvl * 5; // widens with Mk I–III
    // Curved habitat arc module
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(habBase + 5, -habSpan);
    ctx.lineTo(habBase + 10, -habSpan * 0.55);
    ctx.lineTo(habBase + 10, habSpan * 0.55);
    ctx.lineTo(habBase + 5, habSpan);
    ctx.stroke();

    // Glowing crew viewport windows along the habitat module
    const windowCount = 2 + crewLvl * 2;
    const habGlow = 0.72 + 0.25 * Math.sin(worldTime * 2.2);
    ctx.fillStyle = rgbaFromHex(crewColor, habGlow);
    for (let w = 0; w < windowCount; w++) {
      const wy = -habSpan * 0.65 + (w * habSpan * 1.3) / Math.max(1, windowCount - 1);
      ctx.fillRect(habBase + 8.5, wy - 1.1, 2.8, 2.2);
    }
    ctx.restore();
  }

  // 4 orthogonal radial docking spokes + modular habitat bays
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(ca * r * 0.25, sa * r * 0.25);
    ctx.lineTo(ca * outerRingR, sa * outerRingR);
    ctx.stroke();

    const podDist = i % 2 === 1 ? r * 0.78 : r * 0.64;
    const podW = i % 2 === 1 ? 13 : 10;
    const podH = i % 2 === 1 ? 9 : 8;
    const podLit = ca * lightX + sa * lightY;

    ctx.save();
    ctx.translate(ca * podDist, sa * podDist);
    ctx.rotate(a);
    ctx.fillStyle =
      podLit > 0.15 ? '#E2E8F0' : podLit > -0.25 ? '#94A3B8' : '#334155';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1;
    ctx.fillRect(-podW * 0.5, -podH * 0.5, podW, podH);
    ctx.strokeRect(-podW * 0.5, -podH * 0.5, podW, podH);

    // South berth (i === 1) represents Repair & Upgrade Bay with service arms at Mk II–III
    if (i === 1) {
      ctx.fillStyle = repairColor;
      ctx.fillRect(-podW * 0.24, -1.3, podW * 0.48, 2.6);
      if (repairLvl >= 2) {
        ctx.strokeStyle = rgbaFromHex(repairColor, 0.8);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(podW * 0.45, -podH * 0.45);
        ctx.lineTo(podW * 0.45 + 6, -podH * 0.65);
        ctx.moveTo(podW * 0.45, podH * 0.45);
        ctx.lineTo(podW * 0.45 + 6, podH * 0.65);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = ship.isDocked ? '#6EE7B7' : primaryColor;
      ctx.fillRect(-podW * 0.2, -1.2, podW * 0.4, 2.4);
    }
    ctx.restore();
  }

  // Central octagonal command & docking core (Command Bridge Mk I–III)
  const coreR = r * 0.34;
  const coreGrad = ctx.createRadialGradient(
    lightX * coreR * 0.48,
    lightY * coreR * 0.48,
    coreR * 0.1,
    0,
    0,
    coreR * 1.15,
  );
  coreGrad.addColorStop(0, '#F8FAFC');
  coreGrad.addColorStop(0.55, '#94A3B8');
  coreGrad.addColorStop(1, '#1E293B');

  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const cx = Math.cos(a) * coreR;
    const cy = Math.sin(a) * coreR;
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Command Bridge Mk II–III crown ring
  if (bridgeLvl >= 2) {
    ctx.strokeStyle = rgbaFromHex(bridgeColor, bridgeLvl >= 3 ? 0.9 : 0.65);
    ctx.lineWidth = bridgeLvl >= 3 ? 1.8 : 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 0.68, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Central docking beacon eye (tinted by Bridge / Docked status)
  const corePulse = 0.72 + Math.sin(worldTime * 3.2) * 0.28;
  ctx.fillStyle = ship.isDocked
    ? `rgba(52, 211, 153, ${corePulse.toFixed(3)})`
    : rgbaFromHex(bridgeColor, corePulse);
  ctx.beginPath();
  ctx.arc(0, 0, coreR * 0.36, 0, Math.PI * 2);
  ctx.fill();

  // 4 Subtle alternating navigation strobe lights on wingtips & cardinal bays
  const strobePhase = worldTime * 2.4;
  const strobeA = Math.pow(Math.max(0, Math.sin(strobePhase)), 6);
  const strobeB = Math.pow(Math.max(0, Math.sin(strobePhase + Math.PI)), 6);

  const strobes: { x: number; y: number; color: string; intensity: number }[] =
    [
      { x: wingLen + 1, y: 0, color: primaryColor, intensity: strobeA },
      { x: -wingLen - 1, y: 0, color: primaryColor, intensity: strobeA },
      { x: 0, y: -r * 0.9, color: '#FBBF24', intensity: strobeB },
      { x: 0, y: r * 0.9, color: repairColor, intensity: strobeB },
    ];

  for (const st of strobes) {
    const a = 0.28 + st.intensity * 0.72;
    if (st.intensity > 0.12) {
      const sg = ctx.createRadialGradient(
        st.x,
        st.y,
        0.5,
        st.x,
        st.y,
        9 + st.intensity * 6,
      );
      sg.addColorStop(0, rgbaFromHex(st.color, st.intensity * 0.78));
      sg.addColorStop(1, rgbaFromHex(st.color, 0));
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(st.x, st.y, 9 + st.intensity * 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = a;
    ctx.fillStyle = st.color;
    ctx.beginPath();
    ctx.arc(st.x, st.y, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  }

  ctx.restore(); // end stationRot
  ctx.restore(); // end outpost pos translate

  // 3. Subtle station-keeping lock beam & bracket when ship is docked
  if (ship.isDocked) {
    ctx.save();
    ctx.setLineDash([5 / zoom, 6 / zoom]);
    ctx.lineDashOffset = -worldTime * 22;
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.36)';
    ctx.lineWidth = 1.4 / zoom;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.lineTo(ship.x, ship.y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = 'rgba(52, 211, 153, 0.58)';
    ctx.lineWidth = 1.4 / zoom;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 31, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Crisp Station Nameplate (respecting top/bottom HUD edge clearance)
  if (!showEdgeAvoidance) {
    return;
  }

  const labelWorldY = pos.y + r * 1.35 + 16 / zoom;
  const labelScreenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
  const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
  const blockedByEdge =
    (labelScreenY < topEdgeSafeY &&
      Math.abs(labelScreenX - cssWidth * 0.5) < 165) ||
    (labelScreenY > cssHeight - 76 &&
      Math.abs(labelScreenX - cssWidth * 0.5) < 165);

  if (!blockedByEdge) {
    ctx.save();
    ctx.fillStyle = ship.isDocked
      ? 'rgba(110, 231, 183, 0.92)'
      : 'rgba(253, 224, 71, 0.86)';
    ctx.font = `600 ${10.5 / zoom}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(outpost.stationName.toUpperCase(), pos.x, labelWorldY);

    if (ship.isDocked) {
      const promptAlpha = 0.72 + 0.24 * Math.sin(worldTime * 3.1);
      ctx.fillStyle = `rgba(167, 243, 208, ${promptAlpha.toFixed(3)})`;
      ctx.font = `600 ${9.5 / zoom}px "IBM Plex Mono", monospace`;
      ctx.fillText('TAP OUTPOST · STATION', pos.x, labelWorldY + 13 / zoom);
    } else if (inDockingRing) {
      ctx.fillStyle = approachReady
        ? rgbaFromHex(primaryColor, 0.9)
        : 'rgba(251, 191, 36, 0.82)';
      ctx.font = `500 ${9.5 / zoom}px "IBM Plex Mono", monospace`;
      const hint = ship.cruiseActive
        ? 'DISENGAGE CRUISE TO DOCK'
        : relSpeedToStation >= DOCKING_MAX_REL_SPEED
          ? 'REDUCE SPEED (< 45 U/S) TO DOCK'
          : 'RELEASE THRUST FOR STATION-KEEPING';
      ctx.fillText(hint, pos.x, labelWorldY + 13 / zoom);
    }
    ctx.restore();
  }

  drawDefencePlatformsAroundOutpost(ctx, pos, state, zoom);
}

function drawDefencePlatformsAroundOutpost(
  ctx: CanvasRenderingContext2D,
  outpostPos: Vec2,
  state: UniverseState,
  zoom: number,
): void {
  const platforms = getDefencePlatformsInSector(
    state.defencePlatforms,
    state.currentGridX,
    state.currentGridY,
  );
  if (platforms.length === 0) return;

  for (const plat of platforms) {
    const spec = DEFENCE_PLATFORM_TIERS[plat.level];
    const pPos = getDefencePlatformPosition(plat, outpostPos, state.worldTime);
    const isBuilding = !isDefencePlatformOperational(plat);
    const isDisabled = isDefencePlatformDisabled(plat);
    const isUpgrading = isDefencePlatformUpgrading(plat);
    const baseSize = 11 + plat.level * 4;
    const pulse = 0.55 + 0.45 * Math.sin(state.worldTime * 4.5 + plat.slotIndex);

    ctx.save();
    ctx.translate(pPos.x, pPos.y);

    // Subtle range/orbit glow ring when under construction or upgrade
    if (isBuilding || isUpgrading) {
      ctx.beginPath();
      ctx.arc(0, 0, baseSize + 9, 0, Math.PI * 2);
      ctx.strokeStyle = isUpgrading
        ? `rgba(245, 158, 11, ${(0.35 + 0.35 * pulse).toFixed(2)})`
        : rgbaFromHex(spec.accentColor, 0.35 + 0.35 * pulse);
      ctx.lineWidth = Math.max(1.2, 1.8 / zoom);
      ctx.setLineDash([4 / zoom, 4 / zoom]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Platform sprite (with geometric fallback while loading)
    const hullColor = isDisabled ? '#64748B' : spec.accentColor;
    const platSprite = getDefencePlatformSprite();
    ctx.rotate(
      state.worldTime * (isBuilding || isDisabled ? 0.08 : 0.25) + plat.slotIndex,
    );
    if (platSprite) {
      const drawSize = baseSize * 2.7;
      ctx.save();
      if (isBuilding || isDisabled) {
        ctx.globalAlpha = 0.48;
      }
      // Subtle tier-colored outer ring so LVL 1 / 2 / 3 remain easy to distinguish
      ctx.beginPath();
      ctx.arc(0, 0, baseSize + 2, 0, Math.PI * 2);
      ctx.strokeStyle = rgbaFromHex(hullColor, isDisabled ? 0.45 : 0.42);
      ctx.lineWidth = Math.max(1, 1.4 / zoom);
      ctx.stroke();

      ctx.drawImage(
        platSprite,
        -drawSize * 0.5,
        -drawSize * 0.5,
        drawSize,
        drawSize,
      );
      if (isDisabled) {
        ctx.beginPath();
        ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(244, 63, 94, 0.85)';
        ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.fillStyle = rgbaFromHex(hullColor, isBuilding || isDisabled ? 0.14 : 0.28);
      ctx.strokeStyle = rgbaFromHex(hullColor, isBuilding || isDisabled ? 0.5 : 0.92);
      ctx.lineWidth = Math.max(1, 1.6 / zoom);

      const sides = plat.level === 1 ? 4 : plat.level === 2 ? 6 : 8;
      ctx.beginPath();
      for (let i = 0; i < sides; i++) {
        const a = (i * Math.PI * 2) / sides;
        const rad = i % 2 === 0 ? baseSize : baseSize * 0.72;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Central turret core
      ctx.beginPath();
      ctx.arc(0, 0, 3.2 + plat.level * 1.1, 0, Math.PI * 2);
      ctx.fillStyle = isDisabled
        ? 'rgba(244, 63, 94, 0.7)'
        : isBuilding
          ? 'rgba(148, 163, 184, 0.7)'
          : '#F8FAFC';
      ctx.fill();
    }

    // Label below platform
    ctx.rotate(
      -(state.worldTime * (isBuilding || isDisabled ? 0.08 : 0.25) + plat.slotIndex),
    );

    // Compact diegetic shield/hull bar ONLY when under attack or disabled
    const isUnderAttack = (plat.shieldRegenCooldown ?? 0) > 0;
    const showHpBar = !isBuilding && (isUnderAttack || isDisabled);
    if (showHpBar) {
      const barW = baseSize * 2.1;
      const barH = Math.max(2.5, 3 / zoom);
      const barY = baseSize + 3 / zoom;
      const sFrac = Math.max(0, Math.min(1, plat.shield / Math.max(1, plat.maxShield)));
      const hFrac = Math.max(0, Math.min(1, plat.hull / Math.max(1, plat.maxHull)));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(-barW * 0.5, barY, barW, barH * 2 + 1 / zoom);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(-barW * 0.5, barY, barW * sFrac, barH);
      ctx.fillStyle = isDisabled ? '#F43F5E' : hFrac < 0.4 ? '#F59E0B' : '#34D399';
      ctx.fillRect(-barW * 0.5, barY + barH + 1 / zoom, barW * hFrac, barH);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `600 ${Math.max(8, 9 / zoom)}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = isDisabled
      ? 'rgba(251, 113, 133, 0.92)'
      : rgbaFromHex(spec.accentColor, 0.88);
    ctx.fillText(
      isDisabled
        ? `${plat.name} · DISABLED`
        : isBuilding
          ? `${plat.name} · BUILD`
          : isUpgrading
            ? `${plat.name} · UPGR`
            : `${plat.name} · L${plat.level}`,
      0,
      baseSize + (showHpBar ? 12 / zoom : 6 / zoom),
    );
    ctx.restore();
  }
}

function drawStationVitalsBar(
  ctx: CanvasRenderingContext2D,
  outpostPos: Vec2,
  state: UniverseState,
  zoom: number,
): void {
  // Diegetic Station HP bar ONLY when under attack or in Critical Lockdown
  const stVitals = getOrCreateStationVitals(
    state,
    state.currentGridX,
    state.currentGridY,
  );
  if (stVitals.shieldRegenCooldown <= 0 && !stVitals.isCritical) return;

  const barW = 92;
  const barH = Math.max(3.5, 4 / zoom);
  const barX = outpostPos.x - barW * 0.5;
  const barY = outpostPos.y - 84;
  const sFrac = Math.max(
    0,
    Math.min(1, stVitals.shield / Math.max(1, stVitals.maxShield)),
  );
  const hFrac = Math.max(
    0,
    Math.min(1, stVitals.hull / Math.max(1, stVitals.maxHull)),
  );
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fillRect(barX - 1, barY - 1, barW + 2, barH * 2 + 4);
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(barX, barY, barW * sFrac, barH);
  ctx.fillStyle = stVitals.isCritical
    ? '#F43F5E'
    : hFrac < 0.45
      ? '#F59E0B'
      : '#34D399';
  ctx.fillRect(barX, barY + barH + 2, barW * hFrac, barH);
  ctx.restore();
}

export interface DockedOutpostScreenBounds {
  x: number;
  y: number;
  radius: number;
  stationName: string;
}

/**
 * Renders a compact, sleek Frontier Outpost beacon/relay hub for player-claimed territories
 * (distinct from the full 8-deck Home Capital tower, supporting both planetary orbit and deep-space anchors).
 */
export function drawFrontierOutpost(
  ctx: CanvasRenderingContext2D,
  resolved: ResolvedSectorOutpost,
  state: UniverseState,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  topEdgeSafeY: number,
  showEdgeAvoidance: boolean,
  showOrbitalPaths: boolean,
): void {
  const { worldTime, ship } = state;
  const { outpost, hostPlanet } = resolved;
  const pos = getResolvedOutpostPosition(resolved, worldTime);
  const primaryColor = resolveStationPrimaryColor(state);

  if (showOrbitalPaths && hostPlanet) {
    const planetPos = getPlanetPosition(hostPlanet, worldTime);
    ctx.save();
    ctx.setLineDash([6 / zoom, 10 / zoom]);
    ctx.strokeStyle = rgbaFromHex(primaryColor, 0.2);
    ctx.lineWidth = 1.0 / zoom;
    ctx.beginPath();
    ctx.arc(planetPos.x, planetPos.y, outpost.orbitRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const cullHalfW = cssWidth / (2 * zoom) + outpost.dockingRingRadius + 140;
  const cullHalfH = cssHeight / (2 * zoom) + outpost.dockingRingRadius + 140;
  if (
    Math.abs(pos.x - camX) > cullHalfW ||
    Math.abs(pos.y - camY) > cullHalfH
  ) {
    return;
  }

  const distToShip = Math.hypot(ship.x - pos.x, ship.y - pos.y);
  const inDockingRing = showEdgeAvoidance && distToShip <= outpost.dockingRingRadius;
  const relVel = getResolvedOutpostRelativeVelocity(resolved, worldTime);
  const relSpeed = Math.hypot(ship.vx - relVel.x, ship.vy - relVel.y);
  const approachReady =
    inDockingRing && !ship.cruiseActive && relSpeed < DOCKING_MAX_REL_SPEED;

  const ringR = outpost.dockingRingRadius;
  const r = outpost.stationRadius;

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // Docking perimeter ring
  if (showEdgeAvoidance) {
    const ringStroke = ship.isDocked
      ? 'rgba(52, 211, 153, 0.48)'
      : approachReady
        ? rgbaFromHex(primaryColor, 0.48)
        : inDockingRing
          ? 'rgba(251, 191, 36, 0.36)'
          : rgbaFromHex(primaryColor, 0.2);
    ctx.setLineDash([12 / zoom, 10 / zoom]);
    ctx.lineDashOffset = -worldTime * 12;
    ctx.strokeStyle = ringStroke;
    ctx.lineWidth = (ship.isDocked ? 1.7 : 1.25) / zoom;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Ambient transponder glow
  const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 2.2);
  glow.addColorStop(0, rgbaFromHex(primaryColor, 0.24));
  glow.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Slowly rotating 4-vane Frontier Relay hull
  ctx.save();
  ctx.rotate(worldTime * 0.16);
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    // Strut arm
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.2;
    ctx.fillRect(r * 0.36, -3.5, r * 0.72, 7);
    ctx.strokeRect(r * 0.36, -3.5, r * 0.72, 7);

    // Compact solar/relay vane
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = rgbaFromHex(primaryColor, 0.75);
    ctx.lineWidth = 1.1;
    ctx.fillRect(r * 0.78, -9, r * 0.44, 18);
    ctx.strokeRect(r * 0.78, -9, r * 0.44, 18);

    // Blinking nav strobe on vane tips
    const strobe = 0.45 + 0.55 * Math.sin(worldTime * 3.5 + i * 1.5);
    ctx.fillStyle = rgbaFromHex(primaryColor, strobe);
    ctx.beginPath();
    ctx.arc(r * 1.24, 0, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Octagonal central hub
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const vx = Math.cos(a) * r * 0.56;
    const vy = Math.sin(a) * r * 0.56;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.fillStyle = '#0F172A';
  ctx.fill();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Inner reactor/beacon core
  const pulse = 0.7 + 0.3 * Math.sin(worldTime * 2.4);
  ctx.fillStyle = rgbaFromHex(primaryColor, pulse);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();

  // Diegetic label
  if (!showEdgeAvoidance) return;
  const labelY = pos.y + r * 1.55 + 14 / zoom;
  const screenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
  const screenY = cssHeight * 0.5 + (labelY - camY) * zoom;
  if (
    screenY < topEdgeSafeY &&
    Math.abs(screenX - cssWidth * 0.5) < 160
  ) {
    return;
  }

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
  ctx.font = `600 ${10.5 / zoom}px "IBM Plex Mono", monospace`;
  ctx.fillText(outpost.stationName, pos.x, labelY);
  ctx.fillStyle = rgbaFromHex(primaryColor, 0.82);
  ctx.font = `500 ${8.5 / zoom}px "IBM Plex Mono", monospace`;
  ctx.fillText(
    ship.isDocked ? 'DOCKED · FRONTIER OUTPOST' : 'FRONTIER OUTPOST',
    pos.x,
    labelY + 13 / zoom,
  );
  ctx.restore();
}

/**
 * Projects the active Capital or Frontier Outpost into CSS screen coordinates while docked,
 * matching renderUniverse's active flight camera transform for pixel-accurate tap/click hit-testing.
 */
export function getDockedOutpostScreenBounds(
  state: UniverseState,
  cssWidth: number,
  cssHeight: number,
): DockedOutpostScreenBounds | null {
  if (!state.ship.isDocked) return null;
  const sector = getCurrentSector(state);
  const resolved = resolveActiveSectorOutpost(
    sector,
    state.homeBase,
    state.claimedTerritories,
  );
  if (!resolved) return null;

  const pos = getResolvedOutpostPosition(resolved, state.worldTime);
  const mobileScale = cssWidth < 640 ? 0.78 : 1.0;
  const zoom = state.cameraZoom * mobileScale;

  const screenX = cssWidth * 0.5 + (pos.x - state.ship.x) * zoom;
  const screenY = cssHeight * 0.5 + (pos.y - state.ship.y) * zoom;
  const radius = Math.max(54, resolved.outpost.stationRadius * zoom * 1.65);

  return {
    x: screenX,
    y: screenY,
    radius,
    stationName: resolved.outpost.stationName,
  };
}
