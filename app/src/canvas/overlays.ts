import {
  HexDirection,
  NavigationWaypoint,
  SectorData,
  UniverseState,
  Vec2,
} from '../types/universe';
import { getDiscoveryState, getRouteGuidance } from '../simulation/engine';
import {
  distanceToHexEdge,
  getHexApothem,
  getHexNeighborInDirection,
  HEX_EDGE_BY_DIR,
  HEX_EDGE_DEFS,
  isPointInHex,
} from '../simulation/hexMath';
import { hashStringToSeed, SeededRng } from '../simulation/prng';
import {
  isWarpDriveUnlocked,
  WARP_DRIVE_UNLOCK_LEVEL,
} from '../simulation/progression';
import { resolveHighlightPosition } from '../simulation/scanner';
import {
  getOutpostPosition,
  getPlanetPosition,
  getSectorOutpost,
  getStarPosition,
  resolveWaypointTarget,
  sectorKey,
} from '../simulation/worldGen';
import { formatUnits, smoothstep } from './utils';

export interface HudScreenRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function hudRectsOverlap(a: HudScreenRect, b: HudScreenRect): boolean {
  return (
    a.left < b.right &&
    a.right > b.left &&
    a.top < b.bottom &&
    a.bottom > b.top
  );
}

export function drawOffscreenTargetIndicator(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  zoom: number,
  targetX: number,
  targetY: number,
  label: string,
  color: string,
  topMargin: number,
  bottomMargin: number,
  sideMargin: number,
  placedBoxes?: HudScreenRect[],
): void {
  const screenX = width * 0.5 + (targetX - camX) * zoom;
  const screenY = height * 0.5 + (targetY - camY) * zoom;

  if (
    screenX >= 28 &&
    screenX <= width - 28 &&
    screenY >= topMargin + 8 &&
    screenY <= height - bottomMargin + 20
  ) {
    return;
  }

  const cx = width * 0.5;
  const cy = height * 0.5;
  const dx = screenX - cx;
  const dy = screenY - cy;
  const angle = Math.atan2(dy, dx);
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  const leftBound = sideMargin;
  const rightBound = width - sideMargin;
  const topBound = topMargin;
  const bottomBound = height - bottomMargin;

  let t = Infinity;
  if (cosA > 0.0001) t = Math.min(t, (rightBound - cx) / cosA);
  if (cosA < -0.0001) t = Math.min(t, (leftBound - cx) / cosA);
  if (sinA > 0.0001) t = Math.min(t, (bottomBound - cy) / sinA);
  if (sinA < -0.0001) t = Math.min(t, (topBound - cy) / sinA);

  let ix = cx + cosA * t;
  let iy = cy + sinA * t;

  if (iy <= topBound + 6 && Math.abs(ix - cx) < 120) {
    iy = topBound + 12;
  } else if (iy >= bottomBound - 6 && Math.abs(ix - cx) < 120) {
    iy = bottomBound - 12;
  }

  const worldDist = Math.hypot(targetX - camX, targetY - camY);
  const fullText = `${label} · ${formatUnits(worldDist)}`;
  ctx.font = '500 10.5px "IBM Plex Mono", monospace';
  const textW = ctx.measureText(fullText).width;
  const textH = 14;

  const buildPlacement = (px: number, py: number) => {
    const clampedX = Math.min(rightBound, Math.max(leftBound, px));
    const clampedY = Math.min(bottomBound, Math.max(topBound, py));
    const nearLeft = clampedX <= leftBound + 26;
    const nearRight = clampedX >= rightBound - 26;
    const nearTop = clampedY <= topBound + 26;

    let align: CanvasTextAlign;
    let baseline: CanvasTextBaseline;
    let tx: number;
    let ty: number;

    if (nearLeft) {
      align = 'left';
      baseline = 'middle';
      tx = clampedX + 15;
      ty = clampedY;
    } else if (nearRight) {
      align = 'right';
      baseline = 'middle';
      tx = clampedX - 15;
      ty = clampedY;
    } else if (nearTop) {
      align = 'center';
      baseline = 'top';
      tx = Math.min(
        width - sideMargin - textW * 0.5,
        Math.max(sideMargin + textW * 0.5, clampedX),
      );
      ty = clampedY + 15;
    } else {
      align = 'center';
      baseline = 'bottom';
      tx = Math.min(
        width - sideMargin - textW * 0.5,
        Math.max(sideMargin + textW * 0.5, clampedX),
      );
      ty = clampedY - 15;
    }

    const textLeft =
      align === 'left' ? tx : align === 'right' ? tx - textW : tx - textW * 0.5;
    const textRight = textLeft + textW;
    const textTop =
      baseline === 'top'
        ? ty
        : baseline === 'bottom'
          ? ty - textH
          : ty - textH * 0.5;
    const textBottom = textTop + textH;

    const padX = 6;
    const padY = 5;
    const box: HudScreenRect = {
      left: Math.min(clampedX - 10, textLeft) - padX,
      right: Math.max(clampedX + 10, textRight) + padX,
      top: Math.min(clampedY - 9, textTop) - padY,
      bottom: Math.max(clampedY + 9, textBottom) + padY,
    };

    return { ix: clampedX, iy: clampedY, tx, ty, align, baseline, box };
  };

  let chosen = buildPlacement(ix, iy);

  if (placedBoxes && placedBoxes.length > 0) {
    const collides = (box: HudScreenRect): boolean => {
      if (
        box.left < 6 ||
        box.right > width - 6 ||
        box.top < topBound - 12 ||
        box.bottom > height - 10
      ) {
        return true;
      }
      for (let i = 0; i < placedBoxes.length; i++) {
        if (hudRectsOverlap(box, placedBoxes[i])) return true;
      }
      return false;
    };

    if (collides(chosen.box)) {
      const candidates: Array<{ x: number; y: number }> = [];
      const inLowerHalf = iy > height * 0.5;
      const inLeftHalf = ix < width * 0.5;
      const nearSide = ix <= leftBound + 26 || ix >= rightBound - 26;
      const lowerCornerSafeY =
        height - Math.min(176, Math.max(150, height * 0.24)) - 14;

      if (nearSide) {
        // Prefer stacking upward away from lower thumb controls, or downward away from top radar/Cruise
        const primaryDir = inLowerHalf ? -1 : 1;
        for (let step = 1; step <= 10; step++) {
          const dyStep = step * 24;
          candidates.push({ x: ix, y: iy + primaryDir * dyStep });
          candidates.push({ x: ix, y: iy - primaryDir * dyStep });
        }
        // Also try lifting directly above the lower-corner HUD zone on the same side
        if (inLowerHalf) {
          for (let step = 0; step <= 6; step++) {
            candidates.push({
              x: inLeftHalf ? leftBound : rightBound,
              y: lowerCornerSafeY - step * 24,
            });
          }
        }
      } else {
        // Top or bottom edge: try sliding along edge toward center, or lifting onto nearest side edge above HUD chrome
        const towardCenterDir = inLeftHalf ? 1 : -1;
        for (let step = 1; step <= 5; step++) {
          const dxStep = step * 76;
          candidates.push({ x: ix + towardCenterDir * dxStep, y: iy });
          candidates.push({ x: ix - towardCenterDir * dxStep, y: iy });
        }
        if (inLowerHalf) {
          const sideX = inLeftHalf ? leftBound : rightBound;
          for (let step = 0; step <= 7; step++) {
            candidates.push({ x: sideX, y: lowerCornerSafeY - step * 24 });
          }
          for (let step = 1; step <= 5; step++) {
            candidates.push({ x: ix, y: iy - step * 24 });
          }
        } else {
          for (let step = 1; step <= 5; step++) {
            candidates.push({ x: ix, y: iy + step * 24 });
          }
        }
      }

      for (const cand of candidates) {
        const trial = buildPlacement(cand.x, cand.y);
        if (!collides(trial.box)) {
          chosen = trial;
          break;
        }
      }
    }

    placedBoxes.push(chosen.box);
  }

  ctx.save();
  ctx.translate(chosen.ix, chosen.iy);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-5, -5.5);
  ctx.lineTo(-2.5, 0);
  ctx.lineTo(-5, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.font = '500 10.5px "IBM Plex Mono", monospace';
  ctx.fillStyle = color;
  ctx.textAlign = chosen.align;
  ctx.textBaseline = chosen.baseline;
  ctx.fillText(fullText, chosen.tx, chosen.ty);
}

export function drawHexBorderIndicators(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  width: number,
  height: number,
  topHudHeight: number,
): void {
  const {
    ship,
    sectorHexRadius,
    currentGridX,
    currentGridY,
    discovery,
    sectors,
  } = state;

  const upperLeftY = Math.max(152, height * 0.3);
  const lowerLeftY = Math.min(height - 178, Math.max(upperLeftY + 56, height * 0.54));
  const upperRightY = Math.max(138, height * 0.3);
  const lowerRightY = Math.min(height - 178, Math.max(upperRightY + 56, height * 0.54));

  const anchors: Record<
    HexDirection,
    {
      x: number;
      y: number;
      align: CanvasTextAlign;
      baseline: CanvasTextBaseline;
      caretDx: number;
      caretDy: number;
      textDx: number;
      textDy: number;
    }
  > = {
    N: {
      x: width * 0.5,
      y: topHudHeight + 38,
      align: 'center',
      baseline: 'top',
      caretDx: 0,
      caretDy: -6,
      textDx: 0,
      textDy: 4,
    },
    NE: {
      x: width - 16,
      y: upperRightY,
      align: 'right',
      baseline: 'middle',
      caretDx: 5,
      caretDy: 0,
      textDx: -7,
      textDy: 0,
    },
    SE: {
      x: width - 16,
      y: lowerRightY,
      align: 'right',
      baseline: 'middle',
      caretDx: 5,
      caretDy: 0,
      textDx: -7,
      textDy: 0,
    },
    S: {
      x: width * 0.5,
      y: height - 88,
      align: 'center',
      baseline: 'bottom',
      caretDx: 0,
      caretDy: 6,
      textDx: 0,
      textDy: -4,
    },
    SW: {
      x: 16,
      y: lowerLeftY,
      align: 'left',
      baseline: 'middle',
      caretDx: -5,
      caretDy: 0,
      textDx: 7,
      textDy: 0,
    },
    NW: {
      x: 16,
      y: upperLeftY,
      align: 'left',
      baseline: 'middle',
      caretDx: -5,
      caretDy: 0,
      textDx: 7,
      textDy: 0,
    },
  };

  const warpLocked = !isWarpDriveUnlocked(state.progression);
  const routeGuidance = getRouteGuidance(
    state.galacticRoute,
    currentGridX,
    currentGridY,
  );

  ctx.font = '500 10px "IBM Plex Mono", monospace';

  for (const edge of HEX_EDGE_DEFS) {
    const dist = distanceToHexEdge(ship.x, ship.y, edge.dir, sectorHexRadius);
    const neighbor = getHexNeighborInDirection(currentGridX, currentGridY, edge.dir);
    const anchor = anchors[edge.dir];
    const isRouteEdge = !warpLocked && routeGuidance?.nextDir === edge.dir;
    const isNear = dist < 2600;

    let color: string;
    let text: string;

    if (warpLocked) {
      color = isNear
        ? 'rgba(251, 191, 36, 0.96)'
        : 'rgba(245, 158, 11, 0.72)';
      text = `${edge.dir} · WARP LOCKED · LVL ${WARP_DRIVE_UNLOCK_LEVEL}`;
    } else {
      let suffix = '';
      const nKey = sectorKey(neighbor.q, neighbor.r);
      const nState = getDiscoveryState(discovery, neighbor.q, neighbor.r);
      const nSector = sectors[nKey];
      if (isRouteEdge && routeGuidance) {
        suffix = `ROUTE · ${routeGuidance.hopsRemaining} ${routeGuidance.hopsRemaining === 1 ? 'HOP' : 'HOPS'}`;
      } else if (nState === 'VISITED') {
        suffix = `(${neighbor.q},${neighbor.r})`;
      } else if (nState === 'SCANNED' && nSector) {
        if (nSector.kind === 'EXOTIC_SYSTEM') {
          suffix = 'EXOTIC';
        } else if (nSector.stars.length > 0) {
          suffix = 'STAR';
        } else {
          suffix = nSector.nebula.isNebula ? 'NEBULA' : 'VOID';
        }
      }

      color = isRouteEdge
        ? 'rgba(52, 211, 153, 0.98)'
        : isNear
          ? 'rgba(56, 189, 248, 0.96)'
          : 'rgba(148, 163, 184, 0.56)';
      text = suffix
        ? `${edge.dir} ${formatUnits(dist)} · ${suffix}`
        : `${edge.dir} ${formatUnits(dist)}`;
    }

    ctx.save();
    ctx.translate(anchor.x + anchor.caretDx, anchor.y + anchor.caretDy);
    ctx.rotate(edge.normalAngle);
    ctx.strokeStyle = color;
    ctx.lineWidth = isRouteEdge ? 1.9 : 1.4;
    ctx.beginPath();
    ctx.moveTo(-3, -4);
    ctx.lineTo(2, 0);
    ctx.lineTo(-3, 4);
    if (isRouteEdge) {
      ctx.moveTo(-7, -4);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-7, 4);
    }
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = color;
    ctx.textAlign = anchor.align;
    ctx.textBaseline = anchor.baseline;
    ctx.fillText(text, anchor.x + anchor.textDx, anchor.y + anchor.textDy);
  }
}

interface WarpBurstRay {
  angle: number;
  cosA: number;
  sinA: number;
  innerFrac: number;
  lengthFrac: number;
  speedMult: number;
  width: number;
  alpha: number;
  rgb: string;
  isHero: boolean;
}

const WARP_RAY_RGBS = [
  '224, 242, 254', // icy white-cyan
  '125, 211, 252', // electric sky
  '56, 189, 248', // hyper-cyan
  '165, 243, 252', // bright aqua
  '199, 210, 254', // subtle chromatic indigo-white
] as const;

function buildWarpBurstRays(): readonly WarpBurstRay[] {
  const rng = new SeededRng(hashStringToSeed('SECTOR_WARP_BURST_V1'));
  const rays: WarpBurstRay[] = [];
  const count = 52;
  const step = (Math.PI * 2) / count;
  for (let i = 0; i < count; i++) {
    const angle = i * step + rng.range(-step * 0.36, step * 0.36);
    const isHero = i % 6 === 0;
    rays.push({
      angle,
      cosA: Math.cos(angle),
      sinA: Math.sin(angle),
      innerFrac: rng.range(0.11, 0.25),
      lengthFrac: isHero ? rng.range(0.46, 0.72) : rng.range(0.28, 0.56),
      speedMult: rng.range(0.84, 1.36),
      width: isHero ? rng.range(2.1, 3.0) : rng.range(1.05, 2.0),
      alpha: isHero ? rng.range(0.62, 0.88) : rng.range(0.32, 0.64),
      rgb: rng.pick(WARP_RAY_RGBS),
      isHero,
    });
  }
  return rays;
}

const WARP_BURST_RAYS = buildWarpBurstRays();

/**
 * Computes the brief camera FOV pull-out and elastic snap-in zoom multiplier during a sector warp.
 * `warpFlashAlpha` decays from 1 -> 0 over the ceremonial jump window.
 */
export function computeWarpFovMultiplier(
  warpFlashAlpha: number,
  blocked: boolean,
): number {
  if (blocked || warpFlashAlpha <= 0.001) return 1;
  const p = 1 - Math.max(0, Math.min(1, warpFlashAlpha));
  // Immediate wide-angle FOV pull-back peaking near p = 0.10, followed by crisp snap-in overshoot near p = 0.50
  const pullOut = -0.165 * Math.exp(-Math.pow((p - 0.1) / 0.16, 2));
  const snapOvershoot = 0.042 * Math.exp(-Math.pow((p - 0.5) / 0.2, 2));
  const endFade = 1 - smoothstep(0.84, 1.0, p);
  return 1 + (pullOut + snapOvershoot) * endFade;
}

export function drawWarpEdgeFlash(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  alpha: number,
  direction: HexDirection | null,
  blocked: boolean,
): void {
  if (alpha <= 0.01 || !direction) return;

  // Preserve amber edge pulse when a sector boundary is blocked
  if (blocked) {
    const rgb = '245, 158, 11';
    const peak = 0.42 * alpha;
    const edgeSpan = Math.min(width, height) * 0.28;
    const edge = HEX_EDGE_BY_DIR[direction];

    let grad: CanvasGradient;
    if (direction === 'N') {
      grad = ctx.createLinearGradient(0, 0, 0, edgeSpan);
    } else if (direction === 'S') {
      grad = ctx.createLinearGradient(0, height, 0, height - edgeSpan);
    } else {
      const startX = edge.nx > 0 ? width : 0;
      const startY = edge.ny > 0 ? height : 0;
      const diagSpan = edgeSpan * 1.35;
      grad = ctx.createLinearGradient(
        startX,
        startY,
        startX - edge.nx * diagSpan,
        startY - edge.ny * diagSpan,
      );
    }

    grad.addColorStop(0, `rgba(${rgb}, ${peak.toFixed(3)})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  // Ceremonial Sector Warp: directional radial warp-streak burst + expanding jump aperture ring
  const clampedAlpha = Math.max(0, Math.min(1, alpha));
  const progress = 1 - clampedAlpha;
  const minDim = Math.min(width, height);
  const diag = Math.hypot(width, height);
  const edge = HEX_EDGE_BY_DIR[direction];

  // Subtle vanishing-point bias along the travel direction grounds the jump spatially
  const cx = width * 0.5 + edge.nx * minDim * 0.075;
  const cy = height * 0.5 + edge.ny * minDim * 0.075;

  ctx.save();

  // 1. Peripheral warp-tunnel bloom (keeps the central ship & new sector clearly legible)
  const tunnelInnerR = minDim * (0.22 + progress * 0.26);
  const tunnelOuterR = diag * 0.68;
  const tunnelAlpha = Math.pow(clampedAlpha, 1.25) * 0.34;
  if (tunnelAlpha > 0.005) {
    const tunnelGrad = ctx.createRadialGradient(
      cx,
      cy,
      tunnelInnerR,
      cx,
      cy,
      tunnelOuterR,
    );
    tunnelGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    tunnelGrad.addColorStop(
      0.58,
      `rgba(56, 189, 248, ${(tunnelAlpha * 0.42).toFixed(3)})`,
    );
    tunnelGrad.addColorStop(
      0.86,
      `rgba(125, 211, 252, ${(tunnelAlpha * 0.85).toFixed(3)})`,
    );
    tunnelGrad.addColorStop(
      1,
      `rgba(199, 210, 254, ${tunnelAlpha.toFixed(3)})`,
    );
    ctx.fillStyle = tunnelGrad;
    ctx.fillRect(0, 0, width, height);
  }

  // 2. Radial warp-streak rays erupting outward around the viewport
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  const burstEnv =
    (0.76 + 0.24 * smoothstep(0.0, 0.08, progress)) *
    Math.pow(clampedAlpha, 1.15);

  if (burstEnv > 0.01) {
    const lengthPulse =
      (0.62 + 0.58 * Math.sin(Math.min(1, progress * 1.5) * Math.PI * 0.5)) *
      (0.32 + 0.68 * clampedAlpha);

    for (let i = 0; i < WARP_BURST_RAYS.length; i++) {
      const ray = WARP_BURST_RAYS[i];
      const rInner =
        minDim * ray.innerFrac + diag * 0.34 * progress * ray.speedMult;
      const streakLen = diag * ray.lengthFrac * lengthPulse;
      const rOuter = rInner + streakLen;
      if (rInner > diag * 0.82) continue;

      const x0 = cx + ray.cosA * rInner;
      const y0 = cy + ray.sinA * rInner;
      const x1 = cx + ray.cosA * rOuter;
      const y1 = cy + ray.sinA * rOuter;
      const rayAlpha = ray.alpha * burstEnv;

      if (ray.isHero) {
        ctx.strokeStyle = `rgba(${ray.rgb}, ${(rayAlpha * 0.28).toFixed(3)})`;
        ctx.lineWidth = ray.width * 2.5;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }

      ctx.strokeStyle = `rgba(${ray.rgb}, ${(rayAlpha * 0.72).toFixed(3)})`;
      ctx.lineWidth = ray.width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      // Luminous leading core along the outer half of each warp streak
      const rMid = rInner + streakLen * 0.45;
      ctx.strokeStyle = `rgba(240, 249, 255, ${(rayAlpha * 0.82).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.8, ray.width * 0.58);
      ctx.beginPath();
      ctx.moveTo(cx + ray.cosA * rMid, cy + ray.sinA * rMid);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }

  // 3. Expanding ceremonial jump-aperture shockwave ring
  if (progress < 0.72) {
    const ringP = progress / 0.72;
    const ringAlpha = (1 - ringP) * (1 - ringP) * 0.56;
    const ringR = minDim * 0.11 + diag * 0.54 * Math.pow(ringP, 0.72);

    ctx.strokeStyle = `rgba(56, 189, 248, ${(ringAlpha * 0.42).toFixed(3)})`;
    ctx.lineWidth = 7 * (1 - ringP * 0.5);
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(224, 242, 254, ${ringAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawWorldWaypointReticle(
  ctx: CanvasRenderingContext2D,
  waypoint: NavigationWaypoint,
  targetPos: Vec2,
  targetRadius: number,
  shipX: number,
  shipY: number,
  worldTime: number,
  zoom: number,
): void {
  const pulse = 1 + Math.sin(worldTime * 3.8) * 0.04;
  const halfBox = Math.max(targetRadius + 16 / zoom, 28 / zoom) * pulse;
  const corner = Math.max(10 / zoom, halfBox * 0.24);
  const dist = Math.hypot(targetPos.x - shipX, targetPos.y - shipY);

  ctx.save();
  ctx.translate(targetPos.x, targetPos.y);
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.92)';
  ctx.lineWidth = 2 / zoom;

  // Four crisp emerald tactical corner brackets
  const corners: readonly [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (const [sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(sx * halfBox, sy * (halfBox - corner));
    ctx.lineTo(sx * halfBox, sy * halfBox);
    ctx.lineTo(sx * (halfBox - corner), sy * halfBox);
    ctx.stroke();
  }

  // Subtle outer diamond pip
  ctx.fillStyle = 'rgba(52, 211, 153, 0.95)';
  ctx.font = `600 ${11 / zoom}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(
    `WP · ${waypoint.label} · ${formatUnits(dist)}`,
    0,
    -halfBox - 8 / zoom,
  );
  ctx.restore();
}

export function drawScannerPulsesAndBrackets(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  zoom: number,
): void {
  const { activePulses, highlights } = state.scanner;

  // 1. Expanding Sonar Pulse Waves from ship
  for (const pulse of activePulses) {
    const progress = Math.min(1, pulse.age / Math.max(0.01, pulse.duration));
    // Smooth fade out over the final 35% of wave travel
    const alpha =
      progress < 0.65 ? 1 : Math.max(0, 1 - (progress - 0.65) / 0.35);
    if (alpha <= 0.01) continue;

    ctx.save();
    ctx.translate(pulse.originX, pulse.originY);

    // Subtle inward translucent sweep wash behind the leading sonar edge
    const bandWidth = Math.min(pulse.radius * 0.42, 340);
    const innerR = Math.max(0, pulse.radius - bandWidth);
    const washGrad = ctx.createRadialGradient(0, 0, innerR, 0, 0, pulse.radius);
    washGrad.addColorStop(0, 'rgba(34, 211, 238, 0)');
    washGrad.addColorStop(
      0.72,
      `rgba(34, 211, 238, ${(0.08 * alpha).toFixed(3)})`,
    );
    washGrad.addColorStop(
      0.96,
      `rgba(103, 232, 249, ${(0.22 * alpha).toFixed(3)})`,
    );
    washGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');

    ctx.fillStyle = washGrad;
    ctx.beginPath();
    ctx.arc(0, 0, pulse.radius, 0, Math.PI * 2);
    ctx.fill();

    // Primary crisp leading sonar ring
    ctx.strokeStyle = `rgba(103, 232, 249, ${(0.78 * alpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.4, 2.4 / zoom);
    ctx.beginPath();
    ctx.arc(0, 0, pulse.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Secondary harmonic echo ring trailing slightly behind
    const echoR = pulse.radius * 0.86;
    if (echoR > 24) {
      ctx.strokeStyle = `rgba(56, 189, 248, ${(0.32 * alpha).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.9, 1.2 / zoom);
      ctx.setLineDash([12 / zoom, 10 / zoom]);
      ctx.beginPath();
      ctx.arc(0, 0, echoR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Calibrated cardinal azimuth ticks along the expanding ring
    ctx.strokeStyle = `rgba(165, 243, 252, ${(0.65 * alpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.1, 1.6 / zoom);
    const tickLen = 14 / zoom;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(cosA * (pulse.radius - tickLen), sinA * (pulse.radius - tickLen));
      ctx.lineTo(cosA * (pulse.radius + tickLen * 0.35), sinA * (pulse.radius + tickLen * 0.35));
      ctx.stroke();
    }

    ctx.restore();
  }

  // 2. Diegetic Telemetry Highlight Brackets on newly scanned bodies
  for (const bracket of highlights) {
    const pos = resolveHighlightPosition(bracket, state);
    const fadeIn = Math.min(1, bracket.age / 0.18);
    const fadeOut = Math.min(
      1,
      Math.max(0, (bracket.duration - bracket.age) / 0.9),
    );
    const alpha = fadeIn * fadeOut;
    if (alpha <= 0.01) continue;

    // Crisp snap-in bracket scale on lock-on
    const snapScale = 1 + (1 - fadeIn) * 0.32;
    const baseHalf = Math.max(pos.radius + 18 / zoom, 34 / zoom);
    const halfBox = baseHalf * snapScale;
    const cornerLen = Math.max(11 / zoom, Math.min(28 / zoom, halfBox * 0.28));

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.globalAlpha = alpha;

    // Faint circular scan confirmation halo
    ctx.strokeStyle = bracket.isNewArchetype
      ? 'rgba(52, 211, 153, 0.32)'
      : 'rgba(34, 211, 238, 0.28)';
    ctx.lineWidth = 1.2 / zoom;
    ctx.setLineDash([5 / zoom, 5 / zoom]);
    ctx.beginPath();
    ctx.arc(0, 0, halfBox * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Four aerospace telemetry corner brackets
    ctx.strokeStyle = bracket.accentColor;
    ctx.lineWidth = 2.1 / zoom;
    const corners: readonly [number, number][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(sx * halfBox, sy * (halfBox - cornerLen));
      ctx.lineTo(sx * halfBox, sy * halfBox);
      ctx.lineTo(sx * (halfBox - cornerLen), sy * halfBox);
      ctx.stroke();
    }

    // Clean diegetic monospace telemetry readout positioned cleanly above & below brackets
    const titleSize = 10.5 / zoom;
    const subSize = 9.5 / zoom;
    const tagPrefix = bracket.isNewArchetype ? 'NEW ENTRY · ' : 'SCANNED · ';

    ctx.font = `600 ${titleSize}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = bracket.accentColor;
    ctx.fillText(
      `${tagPrefix}${bracket.label.toUpperCase()}`,
      0,
      -halfBox - 7 / zoom,
    );

    ctx.font = `500 ${subSize}px "IBM Plex Mono", monospace`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
    ctx.fillText(bracket.subtitle, 0, halfBox + 7 / zoom);

    if (
      bracket.bioTemperament ||
      bracket.bioSizeClass ||
      bracket.bioColorMorph
    ) {
      const xenoParts: string[] = [];
      if (bracket.bioTemperament) {
        xenoParts.push(
          bracket.bioTemperament === 'APEX_HOSTILE'
            ? 'APEX HOSTILE'
            : bracket.bioTemperament === 'TERRITORIAL'
              ? 'TERRITORIAL'
              : 'DOCILE',
        );
      }
      if (bracket.bioSizeClass) {
        xenoParts.push(bracket.bioSizeClass);
      }
      if (bracket.bioColorMorph) {
        xenoParts.push(`${bracket.bioColorMorph.toUpperCase()} MORPH`);
      }
      ctx.font = `600 ${8.8 / zoom}px "IBM Plex Mono", monospace`;
      ctx.fillStyle =
        bracket.bioTemperament === 'APEX_HOSTILE'
          ? 'rgba(251, 113, 133, 0.95)'
          : bracket.bioTemperament === 'TERRITORIAL'
            ? 'rgba(251, 191, 36, 0.95)'
            : 'rgba(52, 211, 153, 0.95)';
      ctx.fillText(xenoParts.join(' · '), 0, halfBox + 20 / zoom);
    }

    ctx.restore();
  }
}

export function drawThermalCoronaVignette(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  thermalHeat: number,
  worldTime: number,
): void {
  if (thermalHeat <= 0.08) return;

  const pulse = 0.78 + Math.sin(worldTime * 9.5) * 0.22;
  const intensity = Math.min(1, (thermalHeat - 0.08) / 0.92);
  const peakAlpha = intensity * 0.34 * pulse;
  const innerR = Math.min(width, height) * (0.42 - intensity * 0.09);
  const outerR = Math.hypot(width, height) * 0.62;

  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    innerR,
    width * 0.5,
    height * 0.5,
    outerR,
  );
  grad.addColorStop(0, 'rgba(234, 88, 12, 0)');
  grad.addColorStop(0.62, `rgba(249, 115, 22, ${(peakAlpha * 0.48).toFixed(3)})`);
  grad.addColorStop(1, `rgba(220, 38, 38, ${peakAlpha.toFixed(3)})`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

export function drawAmbientSurgeOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  profile: string,
  surgeWarning: boolean,
  surgeActive: boolean,
  surgeIntensity: number,
  worldTime: number,
): void {
  if ((!surgeWarning && !surgeActive) || surgeIntensity <= 0.02) return;

  let edgeRgb = '245, 158, 11';
  let midRgb = '251, 191, 36';
  if (profile === 'EXOTIC_RIFT') {
    edgeRgb = '168, 85, 247';
    midRgb = '232, 121, 249';
  } else if (profile === 'EM_MAELSTROM') {
    edgeRgb = '14, 165, 233';
    midRgb = '56, 189, 248';
  } else if (profile === 'GRAVITY_WELL') {
    edgeRgb = '225, 29, 72';
    midRgb = '251, 113, 133';
  }

  const pulseSpeed = surgeActive ? 10.5 : 4.5;
  const pulse = 0.78 + Math.sin(worldTime * pulseSpeed) * 0.22;
  const baseAlpha = surgeActive ? 0.3 : 0.14;
  const peakAlpha = Math.min(0.36, baseAlpha * surgeIntensity * pulse);

  const innerR = Math.min(width, height) * (surgeActive ? 0.32 : 0.44);
  const outerR = Math.hypot(width, height) * 0.62;
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    innerR,
    width * 0.5,
    height * 0.5,
    outerR,
  );
  grad.addColorStop(0, `rgba(${midRgb}, 0)`);
  grad.addColorStop(0.65, `rgba(${midRgb}, ${(peakAlpha * 0.38).toFixed(3)})`);
  grad.addColorStop(1, `rgba(${edgeRgb}, ${peakAlpha.toFixed(3)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  if (surgeActive && profile === 'EXOTIC_RIFT') {
    // Subtle shimmering rift scan bands
    ctx.save();
    ctx.fillStyle = `rgba(232, 121, 249, ${(0.045 * surgeIntensity * pulse).toFixed(3)})`;
    const bandCount = 3;
    for (let i = 0; i < bandCount; i++) {
      const yNorm = ((worldTime * 0.28 + i / bandCount) % 1);
      const bandY = yNorm * height;
      ctx.fillRect(0, bandY, width, 2 + Math.sin(worldTime * 14 + i) * 1.5);
    }
    ctx.restore();
  }
}

