import {
  ShipHullType,
  ShipLiveryId,
  ShipSpec,
  StarData,
  UniverseState,
  Vec2,
} from '../types/universe';
import { getCurrentSector } from '../simulation/engine';
import { getActiveOwnedShip, getEffectiveShipSpec } from '../simulation/ships';
import {
  getShipSprite,
  ProcessedShipSprite,
  SHIP_SPRITE_DRAW_WIDTH,
} from '../assets/shipSprites';
import { smoothstep } from './utils';
import {
  drawMiningBeam,
  drawMiningBeamEmitterFlare,
  drawProximityScoopEffect,
} from './mining';

interface NavStrobeLayout {
  port: Vec2;
  starboard: Vec2;
  stern?: Vec2;
}

const HULL_NAV_STROBES: Readonly<Record<ShipHullType, NavStrobeLayout>> = {
  VANGUARD_DART: {
    port: { x: -2.0, y: -17.6 },
    starboard: { x: -2.0, y: 17.6 },
    stern: { x: -19.5, y: 0 },
  },
  HELIOS_SURVEYOR: {
    port: { x: -6.5, y: -19.8 },
    starboard: { x: -6.5, y: 19.8 },
    stern: { x: -23.5, y: 0 },
  },
  COURIER_FREIGHTER: {
    port: { x: 8.0, y: -8.5 },
    starboard: { x: 8.0, y: 8.5 },
    stern: { x: -24.5, y: 0 },
  },
  VESTA_MINER: {
    port: { x: 4.0, y: -11.5 },
    starboard: { x: 4.0, y: 11.5 },
    stern: { x: -23.0, y: 0 },
  },
  MAGPIE_SKIFF: {
    port: { x: 20.0, y: -14.5 },
    starboard: { x: 20.0, y: 14.5 },
    stern: { x: -20.5, y: 0 },
  },
  ATLAS_FREIGHTER: {
    port: { x: 25.5, y: -11.5 },
    starboard: { x: 25.5, y: 11.5 },
    stern: { x: -28.0, y: 0 },
  },
  CERES_PROSPECTOR: {
    port: { x: 24.0, y: -12.0 },
    starboard: { x: 24.0, y: 12.0 },
    stern: { x: -31.5, y: 0 },
  },
  MERIDIAN_CORVETTE: {
    port: { x: -12.0, y: -18.5 },
    starboard: { x: -12.0, y: 18.5 },
    stern: { x: -41.0, y: 0 },
  },
  AEGIS_CARTOGRAPHER: {
    port: { x: -6.2, y: -26.8 },
    starboard: { x: -6.2, y: 26.8 },
    stern: { x: -24.5, y: 0 },
  },
  TITAN_HAULER: {
    port: { x: 34.0, y: -18.5 },
    starboard: { x: 34.0, y: 18.5 },
    stern: { x: -51.0, y: 0 },
  },
  SOLARIS_FRIGATE: {
    port: { x: -8.0, y: -21.5 },
    starboard: { x: -8.0, y: 21.5 },
    stern: { x: -31.5, y: 0 },
  },
  VANGUARD_ESCORT: {
    port: { x: -2.3, y: -21.9 },
    starboard: { x: -2.3, y: 21.9 },
    stern: { x: -40.5, y: 0 },
  },
  VIPER_INTERCEPTOR: {
    port: { x: -11.1, y: -21.9 },
    starboard: { x: -11.1, y: 21.9 },
    stern: { x: -32.2, y: 0 },
  },
  SHADE_INTERCEPTOR: {
    port: { x: -17.7, y: -21.9 },
    starboard: { x: -17.8, y: 21.9 },
    stern: { x: -33.5, y: 0 },
  },
  HEAVY_CRUISER: {
    port: { x: 1.5, y: -24.8 },
    starboard: { x: 1.5, y: 24.8 },
    stern: { x: -39.5, y: 0 },
  },
};

/** Reusable offscreen buffer for pixel-accurate star-side rim lighting on ship sprites. */
let lightingBufferCanvas: HTMLCanvasElement | null = null;
let lightingBufferCtx: CanvasRenderingContext2D | null = null;

function getLightingBuffer(
  minW: number,
  minH: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const targetW = Math.max(128, Math.ceil(minW));
  const targetH = Math.max(128, Math.ceil(minH));
  if (!lightingBufferCanvas) {
    lightingBufferCanvas = document.createElement('canvas');
    lightingBufferCanvas.width = targetW;
    lightingBufferCanvas.height = targetH;
    lightingBufferCtx = lightingBufferCanvas.getContext('2d');
  } else if (
    lightingBufferCanvas.width < targetW ||
    lightingBufferCanvas.height < targetH
  ) {
    lightingBufferCanvas.width = Math.max(lightingBufferCanvas.width, targetW);
    lightingBufferCanvas.height = Math.max(lightingBufferCanvas.height, targetH);
  }
  if (!lightingBufferCtx) return null;
  return { canvas: lightingBufferCanvas, ctx: lightingBufferCtx };
}

/**
 * Resolves the star-colored rim highlight RGB triplet for the current sector's primary star.
 */
export function resolveSectorStarRimRgb(star: StarData | undefined): [number, number, number] {
  if (!star) return [226, 232, 240];
  if (star.objectKind === 'NEUTRON_STAR') return [167, 139, 250]; // Vivid violet-indigo
  if (star.objectKind === 'BLACK_HOLE') return [245, 158, 11]; // Accretion amber-gold
  if (star.objectKind === 'WHITE_DWARF') return [224, 242, 254]; // Crisp ice-white
  switch (star.spectralClass) {
    case 'O':
    case 'B':
      return [147, 197, 253]; // Icy sapphire blue
    case 'A':
      return [226, 232, 240]; // Cool white
    case 'F':
      return [254, 240, 138]; // Warm cream-gold
    case 'G':
      return [252, 211, 77]; // Warm solar gold
    case 'K':
      return [251, 146, 60]; // Rich amber-orange
    case 'M':
      return [252, 165, 165]; // Warm crimson-rose
    default:
      return [252, 211, 77];
  }
}

/**
 * Draws a processed ship sprite with pixel-accurate star-side rim highlight + opposite shadow
 * gradient composited via `source-atop` so the vessel is grounded into every sector's lighting.
 */
function drawLitShipSprite(
  ctx: CanvasRenderingContext2D,
  sprite: ProcessedShipSprite,
  drawWidth: number,
  drawHeight: number,
  localStarAngle: number,
  starRgb: [number, number, number],
): void {
  const bufScale = 2; // 2x supersampled lighting buffer for Retina crispness
  const bw = Math.ceil(drawWidth * bufScale) + 8;
  const bh = Math.ceil(drawHeight * bufScale) + 8;
  const buf = getLightingBuffer(bw, bh);

  ctx.save();
  // Source artwork faces straight up (-Y); rotate +PI/2 so nose aligns with +X heading
  ctx.rotate(Math.PI / 2);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (!buf) {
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

  const { canvas: bCanvas, ctx: bCtx } = buf;
  bCtx.save();
  bCtx.clearRect(0, 0, bw, bh);
  bCtx.imageSmoothingEnabled = true;
  bCtx.imageSmoothingQuality = 'high';

  const ox = (bw - drawWidth * bufScale) * 0.5;
  const oy = (bh - drawHeight * bufScale) * 0.5;
  const sw = drawWidth * bufScale;
  const sh = drawHeight * bufScale;
  bCtx.drawImage(sprite.canvas, ox, oy, sw, sh);

  // Convert ship-local star angle (+X nose) into sprite-local coordinates (-Y nose => rotate -PI/2)
  const spriteStarAngle = localStarAngle - Math.PI / 2;
  const dx = Math.cos(spriteStarAngle);
  const dy = Math.sin(spriteStarAngle);
  const cx = bw * 0.5;
  const cy = bh * 0.5;
  const extent = Math.hypot(sw, sh) * 0.48;

  const [sr, sg, sb] = starRgb;
  bCtx.globalCompositeOperation = 'source-atop';

  // Directional star-side rim highlight + deep-space shadow terminator across the hull
  const grad = bCtx.createLinearGradient(
    cx + dx * extent,
    cy + dy * extent,
    cx - dx * extent,
    cy - dy * extent,
  );
  grad.addColorStop(0, `rgba(${sr}, ${sg}, ${sb}, 0.44)`);
  grad.addColorStop(0.22, `rgba(${sr}, ${sg}, ${sb}, 0.16)`);
  grad.addColorStop(0.52, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(0.82, 'rgba(5, 9, 20, 0.24)');
  grad.addColorStop(1, 'rgba(4, 7, 18, 0.44)');
  bCtx.fillStyle = grad;
  bCtx.fillRect(0, 0, bw, bh);

  // Subtle star-edge specular highlight on the closest 22% of the hull (strictly silhouette-clipped)
  const rimGrad = bCtx.createLinearGradient(
    cx + dx * extent,
    cy + dy * extent,
    cx + dx * extent * 0.45,
    cy + dy * extent * 0.45,
  );
  rimGrad.addColorStop(0, `rgba(${sr}, ${sg}, ${sb}, 0.28)`);
  rimGrad.addColorStop(1, `rgba(${sr}, ${sg}, ${sb}, 0)`);
  bCtx.fillStyle = rimGrad;
  bCtx.fillRect(0, 0, bw, bh);

  bCtx.restore();

  ctx.drawImage(
    bCanvas,
    ox,
    oy,
    sw,
    sh,
    -drawWidth * 0.5,
    -drawHeight * 0.5,
    drawWidth,
    drawHeight,
  );
  ctx.restore();
}

/**
 * Draws crisp cold-gas RCS jet cones on bow/flanks when turning sharply or retro-braking.
 */
function drawRcsNozzleCones(
  ctx: CanvasRenderingContext2D,
  spec: ShipSpec,
  angularVelocity: number,
  brakingIntensity: number,
  worldTime: number,
): void {
  const r = spec.collisionRadius;
  const absTurn = Math.abs(angularVelocity);
  const pulse = 0.78 + 0.22 * Math.sin(worldTime * 74);

  const drawJet = (x: number, y: number, dirX: number, dirY: number, len: number, halfW: number) => {
    const endX = x + dirX * len;
    const endY = y + dirY * len;
    const perpX = -dirY * halfW;
    const perpY = dirX * halfW;
    const grad = ctx.createLinearGradient(x, y, endX, endY);
    grad.addColorStop(0, 'rgba(224, 242, 254, 0.88)');
    grad.addColorStop(0.45, 'rgba(186, 230, 253, 0.42)');
    grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(endX + perpX, endY + perpY);
    ctx.lineTo(endX - perpX, endY - perpY);
    ctx.closePath();
    ctx.fill();
  };

  // Rotational bow + aft flank RCS jets
  if (absTurn > 1.6) {
    const strength = Math.min(1, (absTurn - 1.6) / 6.5) * pulse;
    const dir = Math.sign(angularVelocity); // +1 CW, -1 CCW
    const jetLen = 9 + strength * 10;
    const jetW = 2.4 + strength * 1.6;
    // Bow lateral thruster firing away from turn direction
    drawJet(r * 0.72, -dir * r * 0.52, 0, -dir, jetLen, jetW);
    // Opposing aft flank thruster for realistic torque couple
    drawJet(-r * 0.65, dir * r * 0.68, 0, dir, jetLen * 0.78, jetW * 0.85);
  }

  // Forward retro-braking RCS jets on both bow flanks
  if (brakingIntensity > 0.24) {
    const strength = Math.min(1, (brakingIntensity - 0.24) / 0.65) * pulse;
    const jetLen = 10 + strength * 11;
    const jetW = 2.6 + strength * 1.6;
    drawJet(r * 0.78, -r * 0.45, 0.92, -0.38, jetLen, jetW);
    drawJet(r * 0.78, r * 0.45, 0.92, 0.38, jetLen, jetW);
  }
}

/**
 * Draws slow-blinking port (red) / starboard (green) wingtip navigation strobes + stern beacon.
 * Below 50% / 25% hull integrity, lights flicker erratically for dramatic damaged-hull feedback.
 */
export function drawNavigationStrobes(
  ctx: CanvasRenderingContext2D,
  hullType: ShipHullType,
  hullRatio: number,
  worldTime: number,
): void {
  const layout = HULL_NAV_STROBES[hullType] ?? HULL_NAV_STROBES.HELIOS_SURVEYOR;

  // Aviation double-blink cadence every 2.4s
  const phase = worldTime % 2.4;
  const strobeFlash =
    (phase >= 0.0 && phase <= 0.14) || (phase >= 0.26 && phase <= 0.38)
      ? 1
      : 0;
  const steadyGlow = 0.36 + 0.12 * Math.sin(worldTime * 2.6);

  // Damage-induced electrical flicker below 50% / 25% hull
  let portMult = 1;
  let stbdMult = 1;
  if (hullRatio < 0.5) {
    const critical = hullRatio < 0.25;
    const n1 = Math.sin(worldTime * 37.3) * Math.cos(worldTime * 19.7);
    const n2 = Math.sin(worldTime * 43.1 + 1.4) * Math.cos(worldTime * 23.3);
    if (critical) {
      portMult = n1 > 0.15 ? 0.9 : 0.08;
      stbdMult = n2 > 0.3 ? 0.75 : 0.05;
    } else {
      portMult = n1 > -0.35 ? 1 : 0.18;
      stbdMult = n2 > -0.45 ? 1 : 0.25;
    }
  }

  const drawLight = (pos: Vec2, rgb: string, intensity: number, radius: number) => {
    if (intensity <= 0.04) return;
    const haloR = radius * (2.6 + intensity * 2.2);
    const g = ctx.createRadialGradient(pos.x, pos.y, 0.4, pos.x, pos.y, haloR);
    g.addColorStop(0, `rgba(${rgb}, ${(0.88 * intensity).toFixed(3)})`);
    g.addColorStop(0.45, `rgba(${rgb}, ${(0.34 * intensity).toFixed(3)})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, haloR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(255, 255, 255, ${(0.85 * intensity).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, radius * 0.72, 0, Math.PI * 2);
    ctx.fill();
  };

  // Port (left / -Y): Red navigation light
  drawLight(
    layout.port,
    '248, 113, 113',
    Math.min(1, steadyGlow + strobeFlash * 0.68) * portMult,
    1.55,
  );
  // Starboard (right / +Y): Green navigation light
  drawLight(
    layout.starboard,
    '52, 211, 153',
    Math.min(1, steadyGlow + strobeFlash * 0.68) * stbdMult,
    1.55,
  );
  // Stern anti-collision white strobe (brief flash on opposite half-cycle)
  if (layout.stern) {
    const sternPhase = (worldTime + 1.2) % 2.4;
    const sternFlash = sternPhase < 0.11 ? 0.92 : 0.16;
    drawLight(
      layout.stern,
      '226, 232, 240',
      sternFlash * Math.max(portMult, stbdMult),
      1.25,
    );
  }
}

/**
 * Draws localized dorsal hull breach embers and brief electrical arcs when hull < 50% / 25%.
 */
function drawHullDamageOverlay(
  ctx: CanvasRenderingContext2D,
  spec: ShipSpec,
  hullRatio: number,
  worldTime: number,
): void {
  if (hullRatio >= 0.5) return;
  const critical = hullRatio < 0.25;
  const r = spec.collisionRadius * 0.55;

  // Pulsing breach ember glow points
  const emberSites: readonly Vec2[] = critical
    ? [
        { x: r * 0.35, y: -r * 0.38 },
        { x: -r * 0.42, y: r * 0.34 },
        { x: -r * 0.1, y: -r * 0.12 },
      ]
    : [{ x: -r * 0.32, y: r * 0.28 }];

  for (let i = 0; i < emberSites.length; i++) {
    const site = emberSites[i];
    const pulse = 0.45 + 0.55 * Math.sin(worldTime * (8.5 + i * 3.1) + i * 2.1);
    const glowR = (critical ? 8.5 : 6.0) * (0.85 + pulse * 0.3);
    const g = ctx.createRadialGradient(site.x, site.y, 0.5, site.x, site.y, glowR);
    g.addColorStop(0, `rgba(254, 215, 170, ${(0.72 * pulse).toFixed(3)})`);
    g.addColorStop(0.42, `rgba(249, 115, 22, ${(0.42 * pulse).toFixed(3)})`);
    g.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(site.x, site.y, glowR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Intermittent short-circuit electrical arc across hull panels when critical (< 25%)
  if (critical && Math.sin(worldTime * 31.7) > 0.72) {
    const aX = Math.sin(worldTime * 17.3) * r * 0.6;
    const aY = Math.cos(worldTime * 23.1) * r * 0.5;
    const bX = aX + Math.cos(worldTime * 41.9) * 8;
    const bY = aY + Math.sin(worldTime * 53.7) * 8;
    const midX = (aX + bX) * 0.5 + Math.sin(worldTime * 97) * 3;
    const midY = (aY + bY) * 0.5 + Math.cos(worldTime * 89) * 3;
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.9)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(aX, aY);
    ctx.lineTo(midX, midY);
    ctx.lineTo(bX, bY);
    ctx.stroke();
  }
}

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
  } else if (hullType === 'MERIDIAN_CORVETTE') {
    // Elongated multi-crew expedition corvette silhouette
    ctx.moveTo(6.8, -1.6);
    ctx.lineTo(4.0, -2.8);
    ctx.lineTo(0.2, -3.0);
    ctx.lineTo(-1.2, -4.4);
    ctx.lineTo(-3.8, -4.4);
    ctx.lineTo(-5.0, -3.0);
    ctx.lineTo(-6.6, -2.8);
    ctx.lineTo(-6.6, 2.8);
    ctx.lineTo(-5.0, 3.0);
    ctx.lineTo(-3.8, 4.4);
    ctx.lineTo(-1.2, 4.4);
    ctx.lineTo(0.2, 3.0);
    ctx.lineTo(4.0, 2.8);
    ctx.lineTo(6.8, 1.6);
    ctx.lineTo(5.6, 0.8);
    ctx.lineTo(5.6, -0.8);
  } else if (hullType === 'TITAN_HAULER') {
    // Long elongated twin-prow super-heavy bulk freighter silhouette
    ctx.moveTo(7.4, -1.8);
    ctx.lineTo(7.4, -3.4);
    ctx.lineTo(4.8, -4.4);
    ctx.lineTo(-4.6, -4.4);
    ctx.lineTo(-5.6, -3.6);
    ctx.lineTo(-7.2, -3.8);
    ctx.lineTo(-7.2, 3.8);
    ctx.lineTo(-5.6, 3.6);
    ctx.lineTo(-4.6, 4.4);
    ctx.lineTo(4.8, 4.4);
    ctx.lineTo(7.4, 3.4);
    ctx.lineTo(7.4, 1.8);
    ctx.lineTo(5.2, 1.2);
    ctx.lineTo(5.2, -1.2);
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
  } else if (hullType === 'VANGUARD_ESCORT') {
    // Elongated Vanguard-class escort cruiser with twin outboard radar pods and aft fins
    ctx.moveTo(7.4, 0);
    ctx.lineTo(4.2, -1.5);
    ctx.lineTo(0.8, -1.9);
    ctx.lineTo(1.8, -4.7);
    ctx.lineTo(-0.2, -5.2);
    ctx.lineTo(-2.6, -4.4);
    ctx.lineTo(-1.8, -2.0);
    ctx.lineTo(-4.0, -3.7);
    ctx.lineTo(-5.0, -3.5);
    ctx.lineTo(-4.6, -2.1);
    ctx.lineTo(-6.8, -1.9);
    ctx.lineTo(-6.8, 1.9);
    ctx.lineTo(-4.6, 2.1);
    ctx.lineTo(-5.0, 3.5);
    ctx.lineTo(-4.0, 3.7);
    ctx.lineTo(-1.8, 2.0);
    ctx.lineTo(-2.6, 4.4);
    ctx.lineTo(-0.2, 5.2);
    ctx.lineTo(1.8, 4.7);
    ctx.lineTo(0.8, 1.9);
    ctx.lineTo(4.2, 1.5);
  } else if (hullType === 'VIPER_INTERCEPTOR') {
    // Sleek elongated Viper-class silhouette with twin sweeping crescent blades
    ctx.moveTo(7.4, 0);
    ctx.lineTo(3.8, -1.3);
    ctx.lineTo(0.8, -1.8);
    ctx.lineTo(2.4, -3.9);
    ctx.lineTo(-0.8, -5.6);
    ctx.lineTo(-4.0, -4.9);
    ctx.lineTo(-5.8, -2.5);
    ctx.lineTo(-4.2, -1.3);
    ctx.lineTo(-6.2, -1.1);
    ctx.lineTo(-6.2, 1.1);
    ctx.lineTo(-4.2, 1.3);
    ctx.lineTo(-5.8, 2.5);
    ctx.lineTo(-4.0, 4.9);
    ctx.lineTo(-0.8, 5.6);
    ctx.lineTo(2.4, 3.9);
    ctx.lineTo(0.8, 1.8);
    ctx.lineTo(3.8, 1.3);
  } else if (hullType === 'SHADE_INTERCEPTOR') {
    // Faceted stealth delta Shade-class black-ops silhouette with swept wings and triple tail
    ctx.moveTo(7.4, 0);
    ctx.lineTo(3.4, -1.8);
    ctx.lineTo(0.8, -2.9);
    ctx.lineTo(-3.4, -5.8);
    ctx.lineTo(-4.4, -4.4);
    ctx.lineTo(-3.6, -2.4);
    ctx.lineTo(-5.8, -1.7);
    ctx.lineTo(-5.4, -0.8);
    ctx.lineTo(-6.8, 0);
    ctx.lineTo(-5.4, 0.8);
    ctx.lineTo(-5.8, 1.7);
    ctx.lineTo(-3.6, 2.4);
    ctx.lineTo(-4.4, 4.4);
    ctx.lineTo(-3.4, 5.8);
    ctx.lineTo(0.8, 2.9);
    ctx.lineTo(3.4, 1.8);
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

export function drawThrusterPlumeAtPort(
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

export function drawHullVectorGeometry(
  ctx: CanvasRenderingContext2D,
  spec: ShipSpec,
  cruiseActive: boolean,
  worldTime: number,
  liveryId: ShipLiveryId | undefined,
  localStarAngle: number,
  starRgb: [number, number, number],
): void {
  // High-detail painted top-down sprite with star-side rim lighting for all 5 hull classes
  const sprite = getShipSprite(spec.hullType, liveryId);
  if (sprite) {
    const drawWidth = SHIP_SPRITE_DRAW_WIDTH[spec.hullType] ?? 42;
    const drawHeight = drawWidth * sprite.heightToWidth;
    drawLitShipSprite(
      ctx,
      sprite,
      drawWidth,
      drawHeight,
      localStarAngle,
      starRgb,
    );
    return;
  }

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

  if (spec.hullType === 'MERIDIAN_CORVETTE') {
    // Elongated multi-crew expedition corvette vector fallback while sprite decodes
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.moveTo(42, -10);
    ctx.lineTo(24, -14);
    ctx.lineTo(0, -14);
    ctx.lineTo(-8, -19);
    ctx.lineTo(-22, -19);
    ctx.lineTo(-28, -12);
    ctx.lineTo(-42, -12);
    ctx.lineTo(-42, 12);
    ctx.lineTo(-28, 12);
    ctx.lineTo(-22, 19);
    ctx.lineTo(-8, 19);
    ctx.lineTo(0, 14);
    ctx.lineTo(24, 14);
    ctx.lineTo(42, 10);
    ctx.lineTo(34, 4);
    ctx.lineTo(34, -4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(-14, -7, 14, 14);
    return;
  }

  if (spec.hullType === 'TITAN_HAULER') {
    // Elongated super-heavy freighter vector fallback while sprite decodes
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.moveTo(52, -10);
    ctx.lineTo(52, -18);
    ctx.lineTo(34, -22);
    ctx.lineTo(-32, -22);
    ctx.lineTo(-40, -17);
    ctx.lineTo(-52, -19);
    ctx.lineTo(-52, 19);
    ctx.lineTo(-40, 17);
    ctx.lineTo(-32, 22);
    ctx.lineTo(34, 22);
    ctx.lineTo(52, 18);
    ctx.lineTo(52, 10);
    ctx.lineTo(38, 7);
    ctx.lineTo(38, -7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(-26, -15, 56, 30);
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
  const activeOwnedShip = getActiveOwnedShip(
    state.hangarShips,
    state.activeShipId,
  );
  const activeSpec = getEffectiveShipSpec(activeOwnedShip);
  const sector = getCurrentSector(state);
  const starRgb = resolveSectorStarRimRgb(sector.stars[0]);

  // Exhaust, RCS cold-gas, and hull-damage smoke/spark particles
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const ratio = p.life / p.maxLife;
    if (p.kind === 'RCS') {
      ctx.globalAlpha = ratio * 0.58;
      ctx.fillStyle = ratio > 0.5 ? '#E0F2FE' : '#94A3B8';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.9, p.size * (1.2 - ratio * 0.4)), 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    if (p.kind === 'SMOKE') {
      ctx.globalAlpha = ratio * 0.42;
      ctx.fillStyle = ratio > 0.55 ? '#64748B' : '#334155';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.8, p.size * (1.65 - ratio * 0.65)), 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    if (p.kind === 'SPARK') {
      ctx.globalAlpha = Math.min(1, ratio * 1.15);
      ctx.strokeStyle = ratio > 0.55 ? '#FEF3C7' : '#F97316';
      ctx.lineWidth = Math.max(1.0, p.size * 0.65);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
      ctx.stroke();
      continue;
    }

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

  // Velocity-scaled supercruise bow-wave & wingtip slipstream ribbons
  if ((ship.cruiseActive || ship.speed > 760) && ship.speed > 560) {
    const denom = Math.max(300, activeSpec.cruiseMaxSpeed - 560);
    const cruiseGate = ship.cruiseActive ? 1 : smoothstep(760, 1080, ship.speed);
    const baseRatio = Math.min(1, (ship.speed - 560) / denom) * cruiseGate;
    const hyperRatio =
      smoothstep(950, Math.max(1450, activeSpec.cruiseMaxSpeed), ship.speed) *
      cruiseGate;
    const pulse = 0.88 + 0.12 * Math.sin(worldTime * 19.5);
    const isHeavyCruiser = activeSpec.hullType === 'HEAVY_CRUISER';
    const isEmeraldHull =
      isHeavyCruiser ||
      activeSpec.hullType === 'VIPER_INTERCEPTOR' ||
      activeSpec.hullType === 'SHADE_INTERCEPTOR';
    const bowRadius = isHeavyCruiser
      ? 46
      : activeSpec.hullType === 'TITAN_HAULER'
        ? 56
        : activeSpec.hullType === 'MERIDIAN_CORVETTE'
          ? 46
          : activeSpec.hullType === 'VANGUARD_ESCORT'
            ? 44
            : activeSpec.hullType === 'SHADE_INTERCEPTOR'
              ? 40
              : activeSpec.hullType === 'VIPER_INTERCEPTOR'
                ? 38
            : activeSpec.hullType === 'ATLAS_FREIGHTER'
              ? 34
              : activeSpec.hullType === 'AEGIS_CARTOGRAPHER'
                ? 32
                : 28;
    const primaryRgb = isEmeraldHull ? '74, 222, 128' : '125, 211, 252';
    const coreRgb = isEmeraldHull ? '220, 252, 231' : '224, 242, 254';
    const arcHalfSpan = 0.78 - hyperRatio * 0.14;

    ctx.save();
    ctx.lineCap = 'round';

    // Soft outer bow-wave pressure halo
    ctx.strokeStyle = `rgba(${primaryRgb}, ${(baseRatio * 0.24 * pulse).toFixed(3)})`;
    ctx.lineWidth = 4.6 + hyperRatio * 2.4;
    ctx.beginPath();
    ctx.arc(8, 0, bowRadius + 1.5, -arcHalfSpan, arcHalfSpan);
    ctx.stroke();

    // Crisp leading bow-wave shock arc
    ctx.strokeStyle = `rgba(${coreRgb}, ${(Math.min(0.68, baseRatio * 0.44 + hyperRatio * 0.22) * pulse).toFixed(3)})`;
    ctx.lineWidth = 1.8 + hyperRatio * 0.6;
    ctx.beginPath();
    ctx.arc(8, 0, bowRadius, -arcHalfSpan * 0.92, arcHalfSpan * 0.92);
    ctx.stroke();

    // High-speed slipstream ribbons peeling aft from port & starboard flanks past 1,000+ u/s
    if (hyperRatio > 0.04) {
      const flankY = bowRadius * 0.72;
      const startX = 8 + bowRadius * 0.42;
      const trailLen = 30 + hyperRatio * 46;
      const shimmer = 0.82 + 0.18 * Math.sin(worldTime * 31.4);
      const ribbonAlpha = hyperRatio * 0.36 * shimmer;

      for (const side of [-1, 1] as const) {
        const sy = side * flankY;
        const grad = ctx.createLinearGradient(startX, sy, startX - trailLen, sy * 1.18);
        grad.addColorStop(0, `rgba(${coreRgb}, ${(ribbonAlpha * 0.95).toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(${primaryRgb}, ${(ribbonAlpha * 0.55).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${primaryRgb}, 0)`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.15 + hyperRatio * 0.55;
        ctx.beginPath();
        ctx.moveTo(startX, sy);
        ctx.quadraticCurveTo(
          startX - trailLen * 0.45,
          sy * 1.12,
          startX - trailLen,
          sy * 1.2,
        );
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  // Hull-specific multi-port engine thruster plumes
  if (ship.thrustLevel > 0.04) {
    const baseLen = (ship.cruiseActive ? 54 : 28) * ship.thrustLevel;
    const baseWidth = ship.cruiseActive ? 7.2 : 5.0;
    const plumeTone: 'CYAN' | 'AMBER' | 'EMERALD' =
      activeSpec.plumeStyle === 'EMERALD_TRIPLE' ||
      activeSpec.plumeStyle === 'EMERALD_TWIN'
        ? 'EMERALD'
        : ship.cruiseActive || activeSpec.plumeStyle === 'CYAN_TWIN'
          ? 'CYAN'
          : 'AMBER';

    // Align Heavy Cruiser plumes dynamically to the processed sprite's true rear stern (+drawHeight / 2)
    const heavySprite =
      activeSpec.hullType === 'HEAVY_CRUISER'
        ? getShipSprite('HEAVY_CRUISER', activeOwnedShip.liveryId)
        : null;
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

  // Cold-gas RCS nozzle cones when turning sharply or retro-braking
  if (!ship.isDocked) {
    drawRcsNozzleCones(
      ctx,
      activeSpec,
      ship.angularVelocity ?? 0,
      ship.brakingIntensity ?? 0,
      worldTime,
    );
  }

  // Compute star-side rim lighting angle in ship-local frame
  const angleToStar = Math.atan2(
    primaryStarPos.y - ship.y,
    primaryStarPos.x - ship.x,
  );
  const localStarAngle = angleToStar - ship.angle;

  // High-detail painted ship sprite (with star-side rim lighting & livery) or vector fallback
  drawHullVectorGeometry(
    ctx,
    activeSpec,
    ship.cruiseActive,
    worldTime,
    activeOwnedShip.liveryId,
    localStarAngle,
    starRgb,
  );

  // Persistent hull breach embers & electrical arcs below 50% / 25% hull
  const hullRatio = ship.hull / Math.max(1, ship.maxHull);
  drawHullDamageOverlay(ctx, activeSpec, hullRatio, worldTime);

  // Slow-blinking port/starboard wingtip nav strobes (flickering when damaged)
  drawNavigationStrobes(ctx, activeSpec.hullType, hullRatio, worldTime);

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
