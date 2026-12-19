import {
  OrbitalOutpostData,
  PlanetData,
  UniverseState,
  Vec2,
} from '../types/universe';
import { DOCKING_MAX_REL_SPEED, getCurrentSector } from '../simulation/engine';
import {
  getOutpostPosition,
  getOutpostRelativeVelocity,
  getPlanetPosition,
  getSectorOutpost,
} from '../simulation/worldGen';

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

  // Subtle station orbit path around host planet
  if (showOrbitalPaths) {
    ctx.save();
    ctx.setLineDash([7 / zoom, 10 / zoom]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 1.1 / zoom;
    ctx.beginPath();
    ctx.arc(planetPos.x, planetPos.y, outpost.orbitRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Cull station body if far off-screen
  const cullHalfW = cssWidth / (2 * zoom) + outpost.dockingRingRadius + 160;
  const cullHalfH = cssHeight / (2 * zoom) + outpost.dockingRingRadius + 160;
  if (
    Math.abs(pos.x - camX) > cullHalfW ||
    Math.abs(pos.y - camY) > cullHalfH
  ) {
    return;
  }

  const distToShip = Math.hypot(ship.x - pos.x, ship.y - pos.y);
  const inDockingRing = !showEdgeAvoidance ? false : distToShip <= outpost.dockingRingRadius;
  const outpostRelVel = getOutpostRelativeVelocity(outpost, worldTime);
  const relSpeedToStation = Math.hypot(
    ship.vx - outpostRelVel.x,
    ship.vy - outpostRelVel.y,
  );
  const approachReady =
    inDockingRing && !ship.cruiseActive && relSpeedToStation < DOCKING_MAX_REL_SPEED;

  const angleToStar = Math.atan2(
    primaryStarPos.y - pos.y,
    primaryStarPos.x - pos.x,
  );
  const stationRot = worldTime * 0.16;
  const ringR = outpost.dockingRingRadius;
  const r = outpost.stationRadius;

  // 1. Faint circular Docking Ring (220 u radius) with dynamic approach/docked feedback
  ctx.save();
  ctx.translate(pos.x, pos.y);

  if (showEdgeAvoidance) {
    const ringStroke = ship.isDocked
      ? 'rgba(52, 211, 153, 0.44)'
      : approachReady
        ? 'rgba(56, 189, 248, 0.42)'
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
        ? 'rgba(56, 189, 248, 0.56)'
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

  // Subtle ambient cyan/emerald station transponder glow
  const glowGrad = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 2.4);
  glowGrad.addColorStop(
    0,
    ship.isDocked ? 'rgba(52, 211, 153, 0.24)' : 'rgba(56, 189, 248, 0.16)',
  );
  glowGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.05)');
  glowGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2);
  ctx.fill();

  // Subtle pulsing interaction ring & reticle arcs around outpost hull while docked
  if (ship.isDocked && showEdgeAvoidance) {
    const pulseWave = (worldTime * 0.55) % 1;
    const pulseR = r * (1.16 + pulseWave * 0.42);
    const pulseAlpha = (1 - pulseWave) * 0.52;
    ctx.strokeStyle = `rgba(52, 211, 153, ${pulseAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.6 / zoom;
    ctx.beginPath();
    ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
    ctx.stroke();

    const steadyPulse = 0.5 + 0.5 * Math.sin(worldTime * 3.1);
    const reticleR = r * (1.22 + steadyPulse * 0.04);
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

  // 2. Crisp Modular Geometric Frontier Outpost (slowly rotating)
  ctx.save();
  ctx.rotate(stationRot);

  // Local starlight direction vector for sunlit / shadow shading
  const localStarAngle = angleToStar - stationRot;
  const lightX = Math.cos(localStarAngle);
  const lightY = Math.sin(localStarAngle);

  // Dual symmetric solar-radiator wing arrays
  const wingLen = r * 1.48;
  const wingHalfW = r * 0.23;
  for (const dir of [-1, 1]) {
    // Structural truss boom
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(dir * r * 0.45, 0);
    ctx.lineTo(dir * wingLen, 0);
    ctx.stroke();

    // Paired solar photovoltaic wings (upper & lower flank)
    const xStart = dir * r * 0.68;
    const xEnd = dir * (wingLen - 2);
    const panelX = Math.min(xStart, xEnd);
    const panelW = Math.abs(xEnd - xStart);

    // Directional solar panel sheen based on star angle
    const sunAlign = Math.max(0, Math.min(1, 0.5 + dir * lightX * 0.45));
    const panelGrad = ctx.createLinearGradient(panelX, -wingHalfW, panelX + panelW, wingHalfW);
    panelGrad.addColorStop(
      0,
      sunAlign > 0.5 ? '#1D4ED8' : '#1E3A8A',
    );
    panelGrad.addColorStop(
      0.55,
      sunAlign > 0.5 ? '#0369A1' : '#0F2544',
    );
    panelGrad.addColorStop(1, '#0A162B');

    ctx.fillStyle = panelGrad;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.48)';
    ctx.lineWidth = 1;
    ctx.fillRect(panelX, -wingHalfW, panelW, wingHalfW * 2);
    ctx.strokeRect(panelX, -wingHalfW, panelW, wingHalfW * 2);

    // Fine photovoltaic cell grid subdivisions
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.22)';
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
  const outerRingR = r * 0.72;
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

  // Sunlit vs shadow rim overlay on the octagonal ring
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

    // Modular docking / habitat pod on cardinal vertices (top/bottom have larger berth pods)
    const podDist = i % 2 === 1 ? r * 0.78 : r * 0.64;
    const podW = i % 2 === 1 ? 13 : 10;
    const podH = i % 2 === 1 ? 9 : 8;
    const podLit = ca * lightX + sa * lightY;

    ctx.save();
    ctx.translate(ca * podDist, sa * podDist);
    ctx.rotate(a);
    ctx.fillStyle = podLit > 0.15 ? '#E2E8F0' : podLit > -0.25 ? '#94A3B8' : '#334155';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1;
    ctx.fillRect(-podW * 0.5, -podH * 0.5, podW, podH);
    ctx.strokeRect(-podW * 0.5, -podH * 0.5, podW, podH);

    // Subtle illuminated viewport slit
    ctx.fillStyle = ship.isDocked ? '#6EE7B7' : '#7DD3FC';
    ctx.fillRect(-podW * 0.2, -1.2, podW * 0.4, 2.4);
    ctx.restore();
  }

  // Central octagonal command & docking core with directional sunlit/shadow gradient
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

  // Central docking beacon eye
  const corePulse = 0.72 + Math.sin(worldTime * 3.2) * 0.28;
  ctx.fillStyle = ship.isDocked
    ? `rgba(52, 211, 153, ${corePulse.toFixed(3)})`
    : `rgba(56, 189, 248, ${corePulse.toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(0, 0, coreR * 0.36, 0, Math.PI * 2);
  ctx.fill();

  // 4 Subtle alternating navigation strobe lights on wingtips & cardinal bays
  const strobePhase = worldTime * 2.4;
  const strobeA = Math.pow(Math.max(0, Math.sin(strobePhase)), 6);
  const strobeB = Math.pow(Math.max(0, Math.sin(strobePhase + Math.PI)), 6);

  const strobes: { x: number; y: number; color: string; glow: string; intensity: number }[] = [
    { x: wingLen + 1, y: 0, color: '#38BDF8', glow: 'rgba(56, 189, 248, ', intensity: strobeA },
    { x: -wingLen - 1, y: 0, color: '#38BDF8', glow: 'rgba(56, 189, 248, ', intensity: strobeA },
    { x: 0, y: -r * 0.9, color: '#FBBF24', glow: 'rgba(251, 191, 36, ', intensity: strobeB },
    { x: 0, y: r * 0.9, color: '#34D399', glow: 'rgba(52, 211, 153, ', intensity: strobeB },
  ];

  for (const st of strobes) {
    const a = 0.28 + st.intensity * 0.72;
    if (st.intensity > 0.12) {
      const sg = ctx.createRadialGradient(st.x, st.y, 0.5, st.x, st.y, 9 + st.intensity * 6);
      sg.addColorStop(0, `${st.glow}${(st.intensity * 0.78).toFixed(3)})`);
      sg.addColorStop(1, `${st.glow}0)`);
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

    // Crisp docking lock ring around player hull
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

  const labelWorldY = pos.y + r * 1.25 + 16 / zoom;
  const labelScreenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
  const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
  const blockedByEdge =
    (labelScreenY < topEdgeSafeY && Math.abs(labelScreenX - cssWidth * 0.5) < 165) ||
    (labelScreenY > cssHeight - 76 && Math.abs(labelScreenX - cssWidth * 0.5) < 165);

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
      ctx.fillText('TAP OUTPOST · SHIPYARD', pos.x, labelWorldY + 13 / zoom);
    } else if (inDockingRing) {
      ctx.fillStyle = approachReady
        ? 'rgba(125, 211, 252, 0.85)'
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
}

export interface DockedOutpostScreenBounds {
  x: number;
  y: number;
  radius: number;
  stationName: string;
}

/**
 * Projects the active Home Frontier Outpost into CSS screen coordinates while the ship is docked,
 * matching renderUniverse's active flight camera transform for pixel-accurate tap/click hit-testing.
 */
export function getDockedOutpostScreenBounds(
  state: UniverseState,
  cssWidth: number,
  cssHeight: number,
): DockedOutpostScreenBounds | null {
  if (!state.ship.isDocked || !state.homeBase) return null;
  const sector = getCurrentSector(state);
  const sectorOutpost = getSectorOutpost(sector, state.homeBase);
  if (
    !sectorOutpost ||
    sectorOutpost.planetIndex < 0 ||
    sectorOutpost.planetIndex >= sector.planets.length
  ) {
    return null;
  }

  const hostPlanet = sector.planets[sectorOutpost.planetIndex];
  const pos = getOutpostPosition(sectorOutpost, hostPlanet, state.worldTime);
  const mobileScale = cssWidth < 640 ? 0.78 : 1.0;
  const zoom = state.cameraZoom * mobileScale;

  const screenX = cssWidth * 0.5 + (pos.x - state.ship.x) * zoom;
  const screenY = cssHeight * 0.5 + (pos.y - state.ship.y) * zoom;
  const radius = Math.max(54, sectorOutpost.stationRadius * zoom * 1.65);

  return {
    x: screenX,
    y: screenY,
    radius,
    stationName: sectorOutpost.stationName,
  };
}
