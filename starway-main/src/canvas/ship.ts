import { ShipHullType, ShipSpec, UniverseState, Vec2 } from '../types/universe';
import { getActiveShipSpec } from '../simulation/ships';
import { getHeavyCruiserSprite } from '../assets/heavyCruiserSprite';
import {
  drawMiningBeam,
  drawMiningBeamEmitterFlare,
  drawProximityScoopEffect,
} from './mining';

/**
 * Draws a crisp hull-matched miniature vector silhouette centered at (0, 0) pointing along +X.
 * Used by both the corner Minimap Radar and the System Map so the active craft reads consistently.
 */
export function drawShipHullMiniSilhouette(
  ctx: CanvasRenderingContext2D,
  hullType: ShipHullType,
  scale: number,
  fillColor: string,
  strokeColor?: string,
): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = fillColor;
  ctx.beginPath();
  if (hullType === 'VANGUARD_DART') {
    // Forward-swept delta interceptor
    ctx.moveTo(6.2, 0);
    ctx.lineTo(1.2, -2.2);
    ctx.lineTo(3.4, -4.4);
    ctx.lineTo(-1.2, -4.6);
    ctx.lineTo(-4.4, -2.2);
    ctx.lineTo(-3.2, 0);
    ctx.lineTo(-4.4, 2.2);
    ctx.lineTo(-1.2, 4.6);
    ctx.lineTo(3.4, 4.4);
    ctx.lineTo(1.2, 2.2);
  } else if (hullType === 'ATLAS_FREIGHTER') {
    // Broad twin-prow armored bulk freighter silhouette
    ctx.moveTo(5.6, -2.4);
    ctx.lineTo(5.6, -4.4);
    ctx.lineTo(2.4, -5.4);
    ctx.lineTo(-4.8, -5.4);
    ctx.lineTo(-5.4, -3.4);
    ctx.lineTo(-5.4, 3.4);
    ctx.lineTo(-4.8, 5.4);
    ctx.lineTo(2.4, 5.4);
    ctx.lineTo(5.6, 4.4);
    ctx.lineTo(5.6, 2.4);
    ctx.lineTo(4.0, 1.8);
    ctx.lineTo(4.0, -1.8);
  } else if (hullType === 'AEGIS_CARTOGRAPHER') {
    // Broad multi-wing deep-space survey hull
    ctx.moveTo(5.6, 0);
    ctx.lineTo(3.0, -2.1);
    ctx.lineTo(0.8, -5.6);
    ctx.lineTo(-2.6, -5.6);
    ctx.lineTo(-2.2, -3.2);
    ctx.lineTo(-4.8, -3.8);
    ctx.lineTo(-4.4, 3.8);
    ctx.lineTo(-2.2, 3.2);
    ctx.lineTo(-2.6, 5.6);
    ctx.lineTo(0.8, 5.6);
    ctx.lineTo(3.0, 2.1);
  } else if (hullType === 'HEAVY_CRUISER') {
    // Void Sovereign / Valkyrie Heavy Cruiser — crescent-winged obsidian warship silhouette
    ctx.moveTo(7.0, 0);
    ctx.lineTo(3.8, -1.8);
    ctx.lineTo(1.2, -2.5);
    ctx.lineTo(3.1, -4.4);
    ctx.lineTo(0.2, -5.8);
    ctx.lineTo(-3.4, -5.4);
    ctx.lineTo(-5.8, -3.2);
    ctx.lineTo(-4.8, -1.9);
    ctx.lineTo(-6.2, 0);
    ctx.lineTo(-4.8, 1.9);
    ctx.lineTo(-5.8, 3.2);
    ctx.lineTo(-3.4, 5.4);
    ctx.lineTo(0.2, 5.8);
    ctx.lineTo(3.1, 4.4);
    ctx.lineTo(1.2, 2.5);
    ctx.lineTo(3.8, 1.8);
  } else {
    // Helios Surveyor — twin-nacelle exploration frame
    ctx.moveTo(5.8, 0);
    ctx.lineTo(1.4, -2.1);
    ctx.lineTo(-1.2, -4.6);
    ctx.lineTo(-4.6, -4.6);
    ctx.lineTo(-3.6, -1.8);
    ctx.lineTo(-2.2, 0);
    ctx.lineTo(-3.6, 1.8);
    ctx.lineTo(-4.6, 4.6);
    ctx.lineTo(-1.2, 4.6);
    ctx.lineTo(1.4, 2.1);
  }
  ctx.closePath();
  ctx.fill();
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 0.85 / Math.max(0.5, scale);
    ctx.stroke();
  }
  if (hullType === 'HEAVY_CRUISER') {
    // Distinctive emerald dorsal core gem & stern thruster highlight
    ctx.fillStyle = '#4ADE80';
    ctx.beginPath();
    ctx.moveTo(4.4, 0);
    ctx.lineTo(2.4, -0.95);
    ctx.lineTo(0.9, 0);
    ctx.lineTo(2.4, 0.95);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawThrusterPlumeAtPort(
  ctx: CanvasRenderingContext2D,
  portX: number,
  portY: number,
  plumeLen: number,
  plumeHalfW: number,
  plumeTone: 'CYAN' | 'AMBER' | 'EMERALD',
): void {
  const grad = ctx.createLinearGradient(portX, portY, portX - plumeLen, portY);
  if (plumeTone === 'EMERALD') {
    grad.addColorStop(0, 'rgba(236, 253, 245, 0.98)');
    grad.addColorStop(0.24, 'rgba(74, 222, 128, 0.92)');
    grad.addColorStop(0.62, 'rgba(34, 197, 94, 0.44)');
    grad.addColorStop(1, 'rgba(34, 197, 94, 0)');
  } else if (plumeTone === 'CYAN') {
    grad.addColorStop(0, 'rgba(224, 242, 254, 0.96)');
    grad.addColorStop(0.32, 'rgba(34, 211, 238, 0.78)');
    grad.addColorStop(0.7, 'rgba(14, 165, 233, 0.28)');
    grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
  } else {
    grad.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
    grad.addColorStop(0.38, 'rgba(245, 158, 11, 0.74)');
    grad.addColorStop(0.72, 'rgba(234, 88, 12, 0.28)');
    grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(portX + 1, portY - plumeHalfW);
  ctx.lineTo(portX - plumeLen, portY);
  ctx.lineTo(portX + 1, portY + plumeHalfW);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = plumeTone === 'EMERALD' ? '#ECFDF5' : '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(portX + 1, portY - plumeHalfW * 0.42);
  ctx.lineTo(portX - plumeLen * 0.48, portY);
  ctx.lineTo(portX + 1, portY + plumeHalfW * 0.42);
  ctx.closePath();
  ctx.fill();
}

function drawHullVectorGeometry(
  ctx: CanvasRenderingContext2D,
  spec: ShipSpec,
  cruiseActive: boolean,
  worldTime: number,
): void {
  if (spec.hullType === 'VANGUARD_DART') {
    // VANGUARD DART: Sleek forward-swept delta interceptor with crisp cyan class accents
    // Main titanium-ceramic delta fuselage & forward-swept wings
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(25, 0);
    ctx.lineTo(7, -5.5);
    ctx.lineTo(13, -15.5);
    ctx.lineTo(4, -17);
    ctx.lineTo(-10, -10.5);
    ctx.lineTo(-13.5, -8.8);
    ctx.lineTo(-13.5, -3.4);
    ctx.lineTo(-8.5, 0);
    ctx.lineTo(-13.5, 3.4);
    ctx.lineTo(-13.5, 8.8);
    ctx.lineTo(-10, 10.5);
    ctx.lineTo(4, 17);
    ctx.lineTo(13, 15.5);
    ctx.lineTo(7, 5.5);
    ctx.closePath();
    ctx.fill();

    // Starboard shadow half for aerospace 3D form
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.moveTo(25, 0);
    ctx.lineTo(7, 5.5);
    ctx.lineTo(13, 15.5);
    ctx.lineTo(4, 17);
    ctx.lineTo(-10, 10.5);
    ctx.lineTo(-13.5, 8.8);
    ctx.lineTo(-13.5, 3.4);
    ctx.lineTo(-8.5, 0);
    ctx.closePath();
    ctx.fill();

    // Crisp outer silhouette stroke
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(25, 0);
    ctx.lineTo(7, -5.5);
    ctx.lineTo(13, -15.5);
    ctx.lineTo(4, -17);
    ctx.lineTo(-10, -10.5);
    ctx.lineTo(-13.5, -8.8);
    ctx.lineTo(-13.5, -3.4);
    ctx.lineTo(-8.5, 0);
    ctx.lineTo(-13.5, 3.4);
    ctx.lineTo(-13.5, 8.8);
    ctx.lineTo(-10, 10.5);
    ctx.lineTo(4, 17);
    ctx.lineTo(13, 15.5);
    ctx.lineTo(7, 5.5);
    ctx.closePath();
    ctx.stroke();

    // Forward-swept cyan recon leading-edge accent trim
    ctx.strokeStyle = cruiseActive ? '#67E8F9' : spec.accentColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(5.5, -15.2);
    ctx.lineTo(11.2, -14.2);
    ctx.lineTo(4.2, -7.2);
    ctx.moveTo(5.5, 15.2);
    ctx.lineTo(11.2, 14.2);
    ctx.lineTo(4.2, 7.2);
    ctx.stroke();

    // Narrow twin rear thruster housings
    ctx.fillStyle = '#334155';
    ctx.fillRect(-13.6, -8.1, 3.6, 3.8);
    ctx.fillRect(-13.6, 4.3, 3.6, 3.8);

    // Sleek lance cockpit canopy
    ctx.fillStyle = cruiseActive ? '#67E8F9' : '#06B6D4';
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(4, -2.7);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(4, 2.7);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (spec.hullType === 'ATLAS_FREIGHTER') {
    // ATLAS FREIGHTER: Armored twin-boom bulk hauler with 6 dorsal cargo pods & quad stern thrusters
    // Main titanium-ceramic industrial hull chassis
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(24.5, -5.2);
    ctx.lineTo(24.5, -12.6);
    ctx.lineTo(18.5, -16.8);
    ctx.lineTo(11, -16.8);
    ctx.lineTo(8.5, -19.2);
    ctx.lineTo(-14.5, -19.2);
    ctx.lineTo(-19.5, -16.2);
    ctx.lineTo(-20.2, -10.2);
    ctx.lineTo(-20.6, -8.5);
    ctx.lineTo(-20.6, 8.5);
    ctx.lineTo(-20.2, 10.2);
    ctx.lineTo(-19.5, 16.2);
    ctx.lineTo(-14.5, 19.2);
    ctx.lineTo(8.5, 19.2);
    ctx.lineTo(11, 16.8);
    ctx.lineTo(18.5, 16.8);
    ctx.lineTo(24.5, 12.6);
    ctx.lineTo(24.5, 5.2);
    ctx.lineTo(19.2, 4.4);
    ctx.lineTo(19.2, -4.4);
    ctx.closePath();
    ctx.fill();

    // Starboard shadow half for solid 3D hull volume
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.moveTo(19.2, 0);
    ctx.lineTo(19.2, 4.4);
    ctx.lineTo(24.5, 5.2);
    ctx.lineTo(24.5, 12.6);
    ctx.lineTo(18.5, 16.8);
    ctx.lineTo(11, 16.8);
    ctx.lineTo(8.5, 19.2);
    ctx.lineTo(-14.5, 19.2);
    ctx.lineTo(-19.5, 16.2);
    ctx.lineTo(-20.2, 10.2);
    ctx.lineTo(-20.6, 8.5);
    ctx.lineTo(-20.6, 0);
    ctx.closePath();
    ctx.fill();

    // Heavy central cargo bay spine well
    ctx.fillStyle = '#334155';
    ctx.fillRect(-14.5, -13.4, 24.5, 26.8);

    // 6 Modular pressurized cargo container pods (2 rows x 3 bays)
    const podXs = [-12.6, -4.8, 3.0];
    for (let i = 0; i < podXs.length; i++) {
      const px = podXs[i];
      // Port pod
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(px, -11.8, 6.2, 9.8);
      ctx.fillStyle = spec.accentColor;
      ctx.fillRect(px + 0.6, -10.8, 5.0, 2.2);
      // Starboard pod
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(px, 2.0, 6.2, 9.8);
      ctx.fillStyle = spec.accentColor;
      ctx.fillRect(px + 0.6, 8.6, 5.0, 2.2);
    }

    // Crisp outer silhouette outline
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(24.5, -5.2);
    ctx.lineTo(24.5, -12.6);
    ctx.lineTo(18.5, -16.8);
    ctx.lineTo(11, -16.8);
    ctx.lineTo(8.5, -19.2);
    ctx.lineTo(-14.5, -19.2);
    ctx.lineTo(-19.5, -16.2);
    ctx.lineTo(-20.2, -10.2);
    ctx.lineTo(-20.6, -8.5);
    ctx.lineTo(-20.6, 8.5);
    ctx.lineTo(-20.2, 10.2);
    ctx.lineTo(-19.5, 16.2);
    ctx.lineTo(-14.5, 19.2);
    ctx.lineTo(8.5, 19.2);
    ctx.lineTo(11, 16.8);
    ctx.lineTo(18.5, 16.8);
    ctx.lineTo(24.5, 12.6);
    ctx.lineTo(24.5, 5.2);
    ctx.lineTo(19.2, 4.4);
    ctx.lineTo(19.2, -4.4);
    ctx.closePath();
    ctx.stroke();

    // Quad rear industrial thruster housings
    ctx.fillStyle = '#334155';
    ctx.fillRect(-20.6, -15.6, 4.2, 4.2);
    ctx.fillRect(-21.0, -7.8, 4.6, 5.2);
    ctx.fillRect(-21.0, 2.6, 4.6, 5.2);
    ctx.fillRect(-20.6, 11.4, 4.2, 4.2);

    // Reinforced side sponson armor hazard stripes
    ctx.strokeStyle = cruiseActive ? '#FDE047' : spec.secondaryAccent;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(6.5, -17.1);
    ctx.lineTo(-12.5, -17.1);
    ctx.moveTo(6.5, 17.1);
    ctx.lineTo(-12.5, 17.1);
    ctx.stroke();

    // Forward armored command bridge deck & visor
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(10.8, -5.2, 8.2, 10.4);
    ctx.fillStyle = cruiseActive ? '#38BDF8' : '#0EA5E9';
    ctx.beginPath();
    ctx.moveTo(18.2, -3.6);
    ctx.lineTo(15.2, -4.4);
    ctx.lineTo(14.0, -3.2);
    ctx.lineTo(14.0, 3.2);
    ctx.lineTo(15.2, 4.4);
    ctx.lineTo(18.2, 3.6);
    ctx.closePath();
    ctx.fill();

    // Forward twin-prow mining intake emitter & clearance beacons
    const beaconPulse = 0.5 + 0.5 * Math.sin(worldTime * 3.8);
    ctx.fillStyle = `rgba(250, 204, 21, ${(0.45 + 0.55 * beaconPulse).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(22.6, -11.2, 1.7, 0, Math.PI * 2);
    ctx.arc(22.6, 11.2, 1.7, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (spec.hullType === 'AEGIS_CARTOGRAPHER') {
    // AEGIS CARTOGRAPHER: Broad multi-wing deep-space survey hull with triple thrusters & running lights
    // Swept multi-wing main deck + aft stabilizer fins
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(23, 0);
    ctx.lineTo(15, -6.5);
    ctx.lineTo(18, -9.5);
    ctx.lineTo(10, -11.5);
    ctx.lineTo(4, -22.5);
    ctx.lineTo(-6.5, -22.5);
    ctx.lineTo(-9, -14.5);
    ctx.lineTo(-16.5, -16);
    ctx.lineTo(-17.5, -8.5);
    ctx.lineTo(-15.5, -5.5);
    ctx.lineTo(-18.5, -4.4);
    ctx.lineTo(-18.5, 4.4);
    ctx.lineTo(-15.5, 5.5);
    ctx.lineTo(-17.5, 8.5);
    ctx.lineTo(-16.5, 16);
    ctx.lineTo(-9, 14.5);
    ctx.lineTo(-6.5, 22.5);
    ctx.lineTo(4, 22.5);
    ctx.lineTo(10, 11.5);
    ctx.lineTo(18, 9.5);
    ctx.lineTo(15, 6.5);
    ctx.closePath();
    ctx.fill();

    // Starboard shadow half
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.moveTo(23, 0);
    ctx.lineTo(15, 6.5);
    ctx.lineTo(18, 9.5);
    ctx.lineTo(10, 11.5);
    ctx.lineTo(4, 22.5);
    ctx.lineTo(-6.5, 22.5);
    ctx.lineTo(-9, 14.5);
    ctx.lineTo(-16.5, 16);
    ctx.lineTo(-17.5, 8.5);
    ctx.lineTo(-15.5, 5.5);
    ctx.lineTo(-18.5, 4.4);
    ctx.lineTo(-18.5, 0);
    ctx.closePath();
    ctx.fill();

    // Reinforced dorsal spine plate
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(7, -5.8);
    ctx.lineTo(-14.5, -4.8);
    ctx.lineTo(-14.5, 4.8);
    ctx.lineTo(7, 5.8);
    ctx.closePath();
    ctx.fill();

    // Crisp outer silhouette stroke
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(23, 0);
    ctx.lineTo(15, -6.5);
    ctx.lineTo(18, -9.5);
    ctx.lineTo(10, -11.5);
    ctx.lineTo(4, -22.5);
    ctx.lineTo(-6.5, -22.5);
    ctx.lineTo(-9, -14.5);
    ctx.lineTo(-16.5, -16);
    ctx.lineTo(-17.5, -8.5);
    ctx.lineTo(-15.5, -5.5);
    ctx.lineTo(-18.5, -4.4);
    ctx.lineTo(-18.5, 4.4);
    ctx.lineTo(-15.5, 5.5);
    ctx.lineTo(-17.5, 8.5);
    ctx.lineTo(-16.5, 16);
    ctx.lineTo(-9, 14.5);
    ctx.lineTo(-6.5, 22.5);
    ctx.lineTo(4, 22.5);
    ctx.lineTo(10, 11.5);
    ctx.lineTo(18, 9.5);
    ctx.lineTo(15, 6.5);
    ctx.closePath();
    ctx.stroke();

    // Triple rear engine nacelles
    ctx.fillStyle = '#334155';
    ctx.fillRect(-18.6, -4.0, 4.2, 8.0);
    ctx.fillRect(-17.2, -13.6, 4.2, 4.4);
    ctx.fillRect(-17.2, 9.2, 4.2, 4.4);

    // Amber-emerald long-range cartography wing stripes & dorsal array
    ctx.strokeStyle = spec.accentColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(2.5, -19.5);
    ctx.lineTo(-4.5, -19.5);
    ctx.moveTo(2.5, 19.5);
    ctx.lineTo(-4.5, 19.5);
    ctx.stroke();

    ctx.strokeStyle = cruiseActive ? '#7DD3FC' : spec.secondaryAccent;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-2, -2.2);
    ctx.lineTo(-11.5, -2.2);
    ctx.moveTo(-2, 2.2);
    ctx.lineTo(-11.5, 2.2);
    ctx.stroke();

    // Broad armored bridge visor
    ctx.fillStyle = cruiseActive ? '#38BDF8' : '#0EA5E9';
    ctx.beginPath();
    ctx.moveTo(14.5, 0);
    ctx.lineTo(8.5, -4.2);
    ctx.lineTo(5.2, -3.2);
    ctx.lineTo(5.2, 3.2);
    ctx.lineTo(8.5, 4.2);
    ctx.closePath();
    ctx.fill();

    // Subtle rhythmic wingtip running lights
    const navPulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(worldTime * 4.2));
    ctx.fillStyle = `rgba(251, 191, 36, ${navPulse.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(-0.5, -22.2, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(52, 211, 153, ${navPulse.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(-0.5, 22.2, 1.8, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (spec.hullType === 'HEAVY_CRUISER') {
    // HEAVY CRUISER (Void Sovereign): Custom obsidian-and-emerald warship sprite
    const sprite = getHeavyCruiserSprite();
    if (sprite) {
      const drawWidth = 52;
      const drawHeight = drawWidth * sprite.heightToWidth;
      ctx.save();
      // Source artwork faces straight up (-Y); rotate +PI/2 so nose aligns with +X heading
      ctx.rotate(Math.PI / 2);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        sprite.canvas,
        -drawWidth * 0.5,
        -drawHeight * 0.5,
        drawWidth,
        drawHeight,
      );
      ctx.restore();
      return;
    }

    // Heavy obsidian-and-emerald vector fallback matching 52x85 elongated cruiser proportions
    ctx.fillStyle = '#1E242B';
    ctx.beginPath();
    ctx.moveTo(42.5, 0);
    ctx.lineTo(22, -9.2);
    ctx.lineTo(9.5, -13.5);
    ctx.lineTo(19, -20.8);
    ctx.lineTo(1.5, -26);
    ctx.lineTo(-20, -24.5);
    ctx.lineTo(-35.5, -16);
    ctx.lineTo(-29.5, -10.8);
    ctx.lineTo(-37, -5.8);
    ctx.lineTo(-41.5, 0);
    ctx.lineTo(-37, 5.8);
    ctx.lineTo(-29.5, 10.8);
    ctx.lineTo(-35.5, 16);
    ctx.lineTo(-20, 24.5);
    ctx.lineTo(1.5, 26);
    ctx.lineTo(19, 20.8);
    ctx.lineTo(9.5, 13.5);
    ctx.lineTo(22, 9.2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#11161C';
    ctx.beginPath();
    ctx.moveTo(42.5, 0);
    ctx.lineTo(22, 9.2);
    ctx.lineTo(9.5, 13.5);
    ctx.lineTo(19, 20.8);
    ctx.lineTo(1.5, 26);
    ctx.lineTo(-20, 24.5);
    ctx.lineTo(-35.5, 16);
    ctx.lineTo(-29.5, 10.8);
    ctx.lineTo(-37, 5.8);
    ctx.lineTo(-41.5, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Glowing emerald forward core & triple stern vents
    ctx.fillStyle = cruiseActive ? '#86EFAC' : '#4ADE80';
    ctx.beginPath();
    ctx.moveTo(29, 0);
    ctx.lineTo(21, -3.2);
    ctx.lineTo(15.5, 0);
    ctx.lineTo(21, 3.2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#22C55E';
    ctx.fillRect(-36.5, -9.8, 3.8, 3.4);
    ctx.fillRect(-38.5, -2.6, 4.6, 5.2);
    ctx.fillRect(-36.5, 6.4, 3.8, 3.4);
    return;
  }

  // HELIOS SURVEYOR (Default): Clean twin-nacelle exploration craft with central sensor dish accent
  // Swept bridge pylons + twin outboard engine nacelles + central explorer fuselage
  ctx.fillStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(23.5, 0);
  ctx.lineTo(8, -6);
  ctx.lineTo(0, -11.5);
  ctx.lineTo(4.5, -13.5);
  ctx.lineTo(-14.5, -13.5);
  ctx.lineTo(-15.5, -5.2);
  ctx.lineTo(-8, -4.5);
  ctx.lineTo(-10.5, 0);
  ctx.lineTo(-8, 4.5);
  ctx.lineTo(-15.5, 5.2);
  ctx.lineTo(-14.5, 13.5);
  ctx.lineTo(4.5, 13.5);
  ctx.lineTo(0, 11.5);
  ctx.lineTo(8, 6);
  ctx.closePath();
  ctx.fill();

  // Starboard shadow half
  ctx.fillStyle = '#94A3B8';
  ctx.beginPath();
  ctx.moveTo(23.5, 0);
  ctx.lineTo(8, 6);
  ctx.lineTo(0, 11.5);
  ctx.lineTo(4.5, 13.5);
  ctx.lineTo(-14.5, 13.5);
  ctx.lineTo(-15.5, 5.2);
  ctx.lineTo(-8, 4.5);
  ctx.lineTo(-10.5, 0);
  ctx.closePath();
  ctx.fill();

  // Crisp silhouette outline
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(23.5, 0);
  ctx.lineTo(8, -6);
  ctx.lineTo(0, -11.5);
  ctx.lineTo(4.5, -13.5);
  ctx.lineTo(-14.5, -13.5);
  ctx.lineTo(-15.5, -5.2);
  ctx.lineTo(-8, -4.5);
  ctx.lineTo(-10.5, 0);
  ctx.lineTo(-8, 4.5);
  ctx.lineTo(-15.5, 5.2);
  ctx.lineTo(-14.5, 13.5);
  ctx.lineTo(4.5, 13.5);
  ctx.lineTo(0, 11.5);
  ctx.lineTo(8, 6);
  ctx.closePath();
  ctx.stroke();

  // Twin rear engine nacelle vents
  ctx.fillStyle = '#334155';
  ctx.fillRect(-15.4, -10.4, 4.0, 5.4);
  ctx.fillRect(-15.4, 5.0, 4.0, 5.4);

  // Sky-blue nacelle class trim stripes
  ctx.strokeStyle = cruiseActive ? '#7DD3FC' : spec.accentColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(1.5, -11.2);
  ctx.lineTo(-9.5, -11.2);
  ctx.moveTo(1.5, 11.2);
  ctx.lineTo(-9.5, 11.2);
  ctx.stroke();

  // Central dorsal sensor dish accent
  ctx.fillStyle = '#1E293B';
  ctx.strokeStyle = cruiseActive ? '#7DD3FC' : spec.secondaryAccent;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(-2.5, 0, 3.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = cruiseActive ? '#BAE6FD' : '#FCD34D';
  ctx.beginPath();
  ctx.arc(-2.5, 0, 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Forward cockpit canopy
  ctx.fillStyle = cruiseActive ? '#38BDF8' : '#0EA5E9';
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(6.5, -3.4);
  ctx.lineTo(3.2, 0);
  ctx.lineTo(6.5, 3.4);
  ctx.closePath();
  ctx.fill();
}

export function drawExhaustAndShip(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  primaryStarPos: Vec2,
  zoom: number,
): void {
  const { ship, particles, worldTime } = state;
  const activeSpec = getActiveShipSpec(state.hangarShips, state.activeShipId);

  // Exhaust trail particles
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const ratio = p.life / p.maxLife;
    const isEmerald = p.tint === 'EMERALD';
    const isCyan = !isEmerald && (p.tint === 'CYAN' || p.cruise);
    ctx.globalAlpha = ratio * (p.cruise ? 0.76 : 0.62);
    ctx.fillStyle = isEmerald
      ? ratio > 0.45
        ? '#4ADE80'
        : '#16A34A'
      : isCyan
        ? ratio > 0.45
          ? '#7DD3FC'
          : '#0891B2'
        : ratio > 0.45
          ? '#FDE68A'
          : '#F97316';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.1, p.size * ratio), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Subtle Black Hole gravity-well directional arc around ship when experiencing pull
  if (ship.gravityPullIntensity > 0.04) {
    const toHole = Math.atan2(
      primaryStarPos.y - ship.y,
      primaryStarPos.x - ship.x,
    );
    ctx.save();
    ctx.strokeStyle = `rgba(245, 158, 11, ${(0.22 + ship.gravityPullIntensity * 0.5).toFixed(3)})`;
    ctx.lineWidth = 2 / zoom;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 34, toHole - 0.65, toHole + 0.65);
    ctx.stroke();
    ctx.restore();
  }

  // If ship was just destroyed, draw an expanding breach shockwave ring and hide intact hull
  if (ship.isDestroyed) {
    const progress = Math.max(0, Math.min(1, 1 - ship.respawnTimer / 2.0));
    const shockR = 16 + progress * 140;
    const alpha = Math.max(0, 1 - progress * 1.15);
    if (alpha > 0.01) {
      ctx.save();
      const grad = ctx.createRadialGradient(ship.x, ship.y, 0, ship.x, ship.y, shockR);
      grad.addColorStop(0, `rgba(254, 243, 199, ${(alpha * 0.7).toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(251, 113, 133, ${(alpha * 0.45).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(251, 113, 133, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, shockR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(253, 186, 116, ${(alpha * 0.8).toFixed(3)})`;
      ctx.lineWidth = 2.4 / zoom;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, shockR * 0.85, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    return;
  }

  // Subtle thermal corona or Solar Flare shimmer aura around ship
  const combinedHeat = Math.max(
    ship.thermalHeat,
    state.phenomenaState.flareShimmerIntensity,
  );
  if (combinedHeat > 0.08) {
    const heatPulse = 0.8 + Math.sin(worldTime * 22) * 0.2;
    const hRadius = 46 + combinedHeat * 22;
    const hg = ctx.createRadialGradient(ship.x, ship.y, 8, ship.x, ship.y, hRadius);
    hg.addColorStop(
      0,
      `rgba(253, 224, 71, ${(combinedHeat * 0.26 * heatPulse).toFixed(3)})`,
    );
    hg.addColorStop(
      0.38,
      `rgba(251, 146, 60, ${(combinedHeat * 0.36 * heatPulse).toFixed(3)})`,
    );
    hg.addColorStop(
      0.7,
      `rgba(234, 88, 12, ${(combinedHeat * 0.16 * heatPulse).toFixed(3)})`,
    );
    hg.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, hRadius, 0, Math.PI * 2);
    ctx.fill();

    // Animated thermal shimmer ripple ring during Solar Flare crossing
    if (state.phenomenaState.flareShimmerIntensity > 0.12) {
      const fInt = state.phenomenaState.flareShimmerIntensity;
      ctx.save();
      ctx.strokeStyle = `rgba(254, 215, 170, ${(fInt * 0.55).toFixed(3)})`;
      ctx.lineWidth = 1.6 / zoom;
      ctx.setLineDash([6 / zoom, 5 / zoom]);
      ctx.lineDashOffset = -worldTime * 48;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, 29 + Math.sin(worldTime * 26) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Subtle electromagnetic crackle halo when inside a Magnetar / Ion Storm pulse
  if (state.phenomenaState.emInterferenceIntensity > 0.16) {
    const em = state.phenomenaState.emInterferenceIntensity;
    ctx.save();
    ctx.strokeStyle = `rgba(192, 132, 252, ${(em * 0.52).toFixed(3)})`;
    ctx.lineWidth = 1.5 / zoom;
    ctx.setLineDash([4 / zoom, 7 / zoom]);
    ctx.lineDashOffset = worldTime * 72;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 35 + Math.cos(worldTime * 31) * 2.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle Neutron Star beam-crossing glow around ship
  if (ship.beamSweepGlow > 0.02) {
    const g = ctx.createRadialGradient(ship.x, ship.y, 4, ship.x, ship.y, 58);
    g.addColorStop(
      0,
      `rgba(224, 242, 254, ${(ship.beamSweepGlow * 0.6).toFixed(3)})`,
    );
    g.addColorStop(
      0.5,
      `rgba(56, 189, 248, ${(ship.beamSweepGlow * 0.3).toFixed(3)})`,
    );
    g.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 58, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle velocity vector tick ahead of ship
  if (ship.speed > 35) {
    const velAngle = Math.atan2(ship.vy, ship.vx);
    const tickDist =
      42 + Math.min(28, (ship.speed / Math.max(1, activeSpec.cruiseMaxSpeed)) * 28);
    const tx = ship.x + Math.cos(velAngle) * tickDist;
    const ty = ship.y + Math.sin(velAngle) * tickDist;
    ctx.strokeStyle = ship.cruiseActive
      ? 'rgba(56, 189, 248, 0.45)'
      : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.4 / zoom;
    ctx.beginPath();
    ctx.arc(tx, ty, 3 / zoom, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Industrial mining laser/plasma beam extending forward from ship nose
  drawMiningBeam(ctx, ship, worldTime, zoom);
  // Passive proximity gas scoop / exotic skim / comet / bio-sampling intake shimmer
  drawProximityScoopEffect(ctx, ship, worldTime, zoom);

  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);

  // Subtle supercruise bow wave arc
  if (ship.cruiseActive && ship.speed > 560) {
    const denom = Math.max(300, activeSpec.cruiseMaxSpeed - 560);
    const alpha = Math.min(0.42, ((ship.speed - 560) / denom) * 0.42);
    const isHeavyCruiser = activeSpec.hullType === 'HEAVY_CRUISER';
    const bowRadius = isHeavyCruiser
      ? 46
      : activeSpec.hullType === 'ATLAS_FREIGHTER'
        ? 34
        : activeSpec.hullType === 'AEGIS_CARTOGRAPHER'
          ? 32
          : 28;
    ctx.strokeStyle = isHeavyCruiser
      ? `rgba(74, 222, 128, ${alpha.toFixed(3)})`
      : `rgba(125, 211, 252, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(8, 0, bowRadius, -0.75, 0.75);
    ctx.stroke();
  }

  // Hull-specific multi-port engine thruster plumes
  if (ship.thrustLevel > 0.04) {
    const baseLen = (ship.cruiseActive ? 54 : 28) * ship.thrustLevel;
    const baseWidth = ship.cruiseActive ? 7.2 : 5.0;
    const plumeTone: 'CYAN' | 'AMBER' | 'EMERALD' =
      activeSpec.plumeStyle === 'EMERALD_TRIPLE'
        ? 'EMERALD'
        : ship.cruiseActive || activeSpec.plumeStyle === 'CYAN_TWIN'
          ? 'CYAN'
          : 'AMBER';

    // Align Heavy Cruiser plumes dynamically to the processed sprite's true rear stern (+drawHeight / 2)
    const heavySprite =
      activeSpec.hullType === 'HEAVY_CRUISER' ? getHeavyCruiserSprite() : null;
    const heavySternX = heavySprite ? -(52 * heavySprite.heightToWidth) * 0.5 : null;

    activeSpec.thrusterPorts.forEach((port, idx) => {
      const flicker = 0.88 + Math.sin(worldTime * 68 + idx * 1.9) * 0.12;
      const len = baseLen * port.lengthScale * flicker + 7;
      const halfW = baseWidth * port.widthScale;
      const portX =
        heavySternX !== null
          ? idx === 1
            ? heavySternX + 0.5
            : heavySternX + 1.4
          : port.x;
      drawThrusterPlumeAtPort(ctx, portX, port.y, len, halfW, plumeTone);
    });
  }

  // Distinct procedural vector hull geometry or custom sprite with class accents
  drawHullVectorGeometry(ctx, activeSpec, ship.cruiseActive, worldTime);

  ctx.restore();

  // Deflector shield absorption bubble flash
  if (ship.shieldHitFlash > 0.02) {
    const sFlash = Math.min(1, ship.shieldHitFlash);
    const shieldR = activeSpec.collisionRadius + 14;
    ctx.save();
    const sg = ctx.createRadialGradient(
      ship.x,
      ship.y,
      shieldR * 0.45,
      ship.x,
      ship.y,
      shieldR + 4,
    );
    sg.addColorStop(0, 'rgba(56, 189, 248, 0)');
    sg.addColorStop(0.72, `rgba(56, 189, 248, ${(sFlash * 0.24).toFixed(3)})`);
    sg.addColorStop(1, `rgba(125, 211, 252, ${(sFlash * 0.65).toFixed(3)})`);
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, shieldR + 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(186, 230, 253, ${(sFlash * 0.85).toFixed(3)})`;
    ctx.lineWidth = 1.8 / zoom;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, shieldR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Hull structural damage flash halo
  if (ship.hullHitFlash > 0.02) {
    const hFlash = Math.min(1, ship.hullHitFlash);
    const hullR = activeSpec.collisionRadius + 10;
    ctx.save();
    const hg = ctx.createRadialGradient(ship.x, ship.y, 4, ship.x, ship.y, hullR + 8);
    hg.addColorStop(0, `rgba(251, 113, 133, ${(hFlash * 0.48).toFixed(3)})`);
    hg.addColorStop(0.65, `rgba(249, 115, 22, ${(hFlash * 0.24).toFixed(3)})`);
    hg.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, hullR + 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Energized nose emitter flare layered cleanly over the bow tip while firing
  if (ship.miningBeam.intensity > 0.02) {
    drawMiningBeamEmitterFlare(ctx, ship, worldTime);
  }
}
