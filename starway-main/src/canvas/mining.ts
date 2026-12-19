import { MiningPickupReadout, UniverseState } from '../types/universe';

export function drawMiningBeam(
  ctx: CanvasRenderingContext2D,
  ship: UniverseState['ship'],
  worldTime: number,
  zoom: number,
): void {
  const beam = ship.miningBeam;
  if (!beam || beam.intensity <= 0.01 || beam.length <= 1) return;

  const alpha = Math.min(1, Math.max(0, beam.intensity));
  const flicker =
    0.9 + Math.sin(worldTime * 48) * 0.065 + Math.cos(worldTime * 83) * 0.035;
  const invZoom = 1 / Math.max(0.2, zoom);

  const ox = beam.originX;
  const oy = beam.originY;
  const ex = beam.endX;
  const ey = beam.endY;
  const dx = ex - ox;
  const dy = ey - oy;
  const len = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;

  ctx.save();
  ctx.lineCap = 'round';

  // Outer thermal sheath gradient
  const outerGrad = ctx.createLinearGradient(ox, oy, ex, ey);
  if (beam.hasImpact) {
    outerGrad.addColorStop(
      0,
      `rgba(249, 115, 22, ${(0.36 * alpha).toFixed(3)})`,
    );
    outerGrad.addColorStop(
      0.7,
      `rgba(245, 158, 11, ${(0.42 * alpha).toFixed(3)})`,
    );
    outerGrad.addColorStop(
      1,
      `rgba(251, 146, 60, ${(0.52 * alpha).toFixed(3)})`,
    );
  } else {
    outerGrad.addColorStop(
      0,
      `rgba(249, 115, 22, ${(0.34 * alpha).toFixed(3)})`,
    );
    outerGrad.addColorStop(
      0.58,
      `rgba(245, 158, 11, ${(0.22 * alpha).toFixed(3)})`,
    );
    outerGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
  }

  ctx.strokeStyle = outerGrad;
  ctx.lineWidth = Math.max(10.5, 8.5 * invZoom) * (0.65 + 0.35 * alpha) * flicker;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Mid focused industrial plasma core
  const coreGrad = ctx.createLinearGradient(ox, oy, ex, ey);
  if (beam.hasImpact) {
    coreGrad.addColorStop(
      0,
      `rgba(251, 191, 36, ${(0.88 * alpha).toFixed(3)})`,
    );
    coreGrad.addColorStop(
      0.8,
      `rgba(253, 224, 71, ${(0.92 * alpha).toFixed(3)})`,
    );
    coreGrad.addColorStop(
      1,
      `rgba(254, 240, 138, ${(0.96 * alpha).toFixed(3)})`,
    );
  } else {
    coreGrad.addColorStop(
      0,
      `rgba(251, 191, 36, ${(0.84 * alpha).toFixed(3)})`,
    );
    coreGrad.addColorStop(
      0.64,
      `rgba(253, 224, 71, ${(0.62 * alpha).toFixed(3)})`,
    );
    coreGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  }

  ctx.strokeStyle = coreGrad;
  ctx.lineWidth = Math.max(4.4, 3.6 * invZoom) * (0.6 + 0.4 * alpha) * flicker;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Hot white-gold center filament
  const filamentGrad = ctx.createLinearGradient(ox, oy, ex, ey);
  if (beam.hasImpact) {
    filamentGrad.addColorStop(
      0,
      `rgba(255, 251, 235, ${(0.96 * alpha).toFixed(3)})`,
    );
    filamentGrad.addColorStop(
      1,
      `rgba(255, 255, 255, ${(0.98 * alpha).toFixed(3)})`,
    );
  } else {
    filamentGrad.addColorStop(
      0,
      `rgba(255, 251, 235, ${(0.95 * alpha).toFixed(3)})`,
    );
    filamentGrad.addColorStop(
      0.62,
      `rgba(255, 251, 235, ${(0.68 * alpha).toFixed(3)})`,
    );
    filamentGrad.addColorStop(1, 'rgba(255, 251, 235, 0)');
  }

  ctx.strokeStyle = filamentGrad;
  ctx.lineWidth = Math.max(1.85, 1.55 * invZoom) * (0.65 + 0.35 * alpha);
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Subtle high-energy plasma pulses streaming forward along the beam
  const pulseCount = beam.hasImpact ? 4 : 3;
  for (let i = 0; i < pulseCount; i++) {
    const t = (worldTime * 3.1 + i / pulseCount) % 1;
    const segLen = Math.min(28, len * 0.14);
    const distStart = t * Math.max(0, len - segLen);
    const fadeTail = beam.hasImpact ? 1 : Math.max(0, 1 - t * 1.15);
    if (fadeTail <= 0.05) continue;
    const px0 = ox + ux * distStart;
    const py0 = oy + uy * distStart;
    const px1 = ox + ux * (distStart + segLen);
    const py1 = oy + uy * (distStart + segLen);

    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.62 * alpha * fadeTail).toFixed(3)})`;
    ctx.lineWidth = Math.max(2.6, 2.2 * invZoom);
    ctx.beginPath();
    ctx.moveTo(px0, py0);
    ctx.lineTo(px1, py1);
    ctx.stroke();
  }

  // Surface impact heat glow & incandescent ricochet sparks
  if (beam.hasImpact) {
    const glowRadius = (24 + Math.sin(worldTime * 41) * 3.2) * (0.75 + 0.25 * alpha);
    const impactGlow = ctx.createRadialGradient(ex, ey, 1.2, ex, ey, glowRadius);
    impactGlow.addColorStop(
      0,
      `rgba(255, 253, 240, ${(0.95 * alpha).toFixed(3)})`,
    );
    impactGlow.addColorStop(
      0.28,
      `rgba(253, 224, 71, ${(0.76 * alpha).toFixed(3)})`,
    );
    impactGlow.addColorStop(
      0.62,
      `rgba(234, 88, 12, ${(0.38 * alpha).toFixed(3)})`,
    );
    impactGlow.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = impactGlow;
    ctx.beginPath();
    ctx.arc(ex, ey, glowRadius, 0, Math.PI * 2);
    ctx.fill();

    // Subtle molten core ring at surface contact
    const coreRingRadius = (5.2 + Math.cos(worldTime * 54) * 1.1) * alpha;
    ctx.strokeStyle = `rgba(254, 240, 138, ${(0.72 * alpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.3, 1.15 * invZoom);
    ctx.beginPath();
    ctx.arc(ex, ey, coreRingRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Diegetic industrial target-lock ring & segmented gimbal reticle at the impact point
    const lockPulse = 0.94 + Math.sin(worldTime * 9.5) * 0.06;
    const lockRadius = Math.max(14, 13.5 * invZoom) * lockPulse;
    const rotOffset = beam.isGimbalLocked ? worldTime * 0.9 : Math.PI * 0.25;
    const isScanBlocked = beam.extractionStatus === 'SCAN_REQUIRED';
    const isCargoBlocked = beam.extractionStatus === 'CARGO_FULL';
    const isDepletedTarget = beam.extractionStatus === 'DEPLETED';

    // Fine outer thermal lock halo ring
    ctx.strokeStyle = isCargoBlocked
      ? `rgba(251, 113, 133, ${(0.65 * alpha).toFixed(3)})`
      : isScanBlocked
        ? `rgba(56, 189, 248, ${(0.62 * alpha).toFixed(3)})`
        : isDepletedTarget
          ? `rgba(148, 163, 184, ${(0.45 * alpha).toFixed(3)})`
          : `rgba(251, 191, 36, ${(0.42 * alpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.1, 1.0 * invZoom);
    ctx.beginPath();
    ctx.arc(ex, ey, lockRadius, 0, Math.PI * 2);
    ctx.stroke();

    // 4 crisp segmented lock arcs + outward micro-ticks
    const bracketRadius = lockRadius + Math.max(2.6, 2.4 * invZoom);
    const tickOuter = bracketRadius + Math.max(3.6, 3.4 * invZoom);
    ctx.strokeStyle = isCargoBlocked
      ? `rgba(254, 205, 211, ${(0.95 * alpha).toFixed(3)})`
      : isScanBlocked
        ? `rgba(125, 211, 252, ${(0.95 * alpha).toFixed(3)})`
        : isDepletedTarget
          ? `rgba(148, 163, 184, ${(0.72 * alpha).toFixed(3)})`
          : beam.isGimbalLocked
            ? `rgba(254, 243, 199, ${(0.92 * alpha).toFixed(3)})`
            : `rgba(251, 191, 36, ${(0.78 * alpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.75, 1.55 * invZoom);
    for (let q = 0; q < 4; q++) {
      const centerAng = rotOffset + q * (Math.PI * 0.5);
      ctx.beginPath();
      ctx.arc(ex, ey, bracketRadius, centerAng - 0.34, centerAng + 0.34);
      ctx.stroke();

      const tc = Math.cos(centerAng);
      const ts = Math.sin(centerAng);
      ctx.beginPath();
      ctx.moveTo(ex + tc * bracketRadius, ey + ts * bracketRadius);
      ctx.lineTo(ex + tc * tickOuter, ey + ts * tickOuter);
      ctx.stroke();
    }

    // Diegetic extraction cycle progress ring around the impact reticle
    if (beam.extractionStatus === 'EXTRACTING' && beam.extractionProgress > 0.005) {
      const progressR = tickOuter + Math.max(4.4, 3.8 * invZoom);
      const startAng = -Math.PI * 0.5;
      const endAng = startAng + Math.min(1, beam.extractionProgress) * Math.PI * 2;

      // Subtle dark backing track for crisp figure-ground separation
      ctx.strokeStyle = `rgba(15, 23, 42, ${(0.62 * alpha).toFixed(3)})`;
      ctx.lineWidth = Math.max(3.6, 3.2 * invZoom);
      ctx.beginPath();
      ctx.arc(ex, ey, progressR, 0, Math.PI * 2);
      ctx.stroke();

      // Active gold-amber extraction sweep arc
      ctx.strokeStyle = `rgba(253, 224, 71, ${(0.96 * alpha).toFixed(3)})`;
      ctx.lineWidth = Math.max(2.6, 2.3 * invZoom);
      ctx.beginPath();
      ctx.arc(ex, ey, progressR, startAng, endAng);
      ctx.stroke();

      // Leading hot energy bead
      const tipX = ex + Math.cos(endAng) * progressR;
      const tipY = ey + Math.sin(endAng) * progressR;
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.96 * alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(tipX, tipY, Math.max(2.2, 2.0 * invZoom), 0, Math.PI * 2);
      ctx.fill();

      // Remaining mineral node cycle pips beneath the reticle for asteroids
      if (
        beam.lockedTargetMaxCycles !== null &&
        beam.lockedTargetCyclesRemaining !== null &&
        beam.lockedTargetMaxCycles > 0
      ) {
        const totalPips = beam.lockedTargetMaxCycles;
        const remPips = beam.lockedTargetCyclesRemaining;
        const pipSpacing = Math.max(5.5, 5.0 * invZoom);
        const pipRadius = Math.max(1.8, 1.65 * invZoom);
        const startX = ex - ((totalPips - 1) * pipSpacing) * 0.5;
        const pipY = ey + progressR + Math.max(8.5, 7.5 * invZoom);
        for (let p = 0; p < totalPips; p++) {
          const px = startX + p * pipSpacing;
          ctx.beginPath();
          ctx.arc(px, pipY, pipRadius, 0, Math.PI * 2);
          if (p < remPips) {
            ctx.fillStyle = `rgba(251, 191, 36, ${(0.94 * alpha).toFixed(3)})`;
            ctx.fill();
          } else {
            ctx.strokeStyle = `rgba(148, 163, 184, ${(0.52 * alpha).toFixed(3)})`;
            ctx.lineWidth = Math.max(1.0, 0.9 * invZoom);
            ctx.stroke();
          }
        }
      }
    } else if (isScanBlocked || isCargoBlocked || isDepletedTarget) {
      const cueText = isCargoBlocked
        ? 'CARGO HOLD FULL'
        : isScanBlocked
          ? 'SCAN REQUIRED'
          : 'DEPLETED';
      const cueColor = isCargoBlocked
        ? `rgba(251, 113, 133, ${(0.96 * alpha).toFixed(3)})`
        : isScanBlocked
          ? `rgba(125, 211, 252, ${(0.96 * alpha).toFixed(3)})`
          : `rgba(148, 163, 184, ${(0.84 * alpha).toFixed(3)})`;
      const fontSize = Math.max(10.5, 10.5 * invZoom);
      const labelY = ey + tickOuter + Math.max(13, 12 * invZoom);
      ctx.save();
      ctx.font = `600 ${fontSize.toFixed(1)}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = `rgba(2, 6, 23, ${(0.88 * alpha).toFixed(3)})`;
      ctx.lineWidth = Math.max(3.2, 3.0 * invZoom);
      ctx.strokeText(cueText, ex, labelY);
      ctx.fillStyle = cueColor;
      ctx.fillText(cueText, ex, labelY);
      ctx.restore();
    }

    // Deterministic streaming sparks spraying outward from the impact normal
    const baseNormal = beam.impactNormalAngle;
    const sparkCount = 9;
    for (let i = 0; i < sparkCount; i++) {
      const speed = 2.6 + ((i * 19) % 7) * 0.34;
      const life = (worldTime * speed + i * 0.317) % 1;
      const spreadSeed = Math.sin(i * 12.9898 + Math.floor(worldTime * speed + i * 0.317) * 78.233);
      const sprayAngle = baseNormal + spreadSeed * 1.25;
      const maxTravel = 15 + ((i * 23) % 21);
      const travel = life * maxTravel;
      const streak = Math.max(2.5, (1 - life) * 7.5);
      const sx0 = ex + Math.cos(sprayAngle) * travel;
      const sy0 = ey + Math.sin(sprayAngle) * travel;
      const sx1 = ex + Math.cos(sprayAngle) * Math.max(0, travel - streak);
      const sy1 = ey + Math.sin(sprayAngle) * Math.max(0, travel - streak);
      const sparkAlpha = (1 - life) * (1 - life * 0.35) * alpha;

      ctx.strokeStyle =
        life < 0.35
          ? `rgba(255, 251, 235, ${(0.95 * sparkAlpha).toFixed(3)})`
          : `rgba(251, 146, 60, ${(0.88 * sparkAlpha).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.35, 1.25 * invZoom) * (1 - life * 0.45);
      ctx.beginPath();
      ctx.moveTo(sx1, sy1);
      ctx.lineTo(sx0, sy0);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function drawMiningPickupReadouts(
  ctx: CanvasRenderingContext2D,
  pickups: readonly MiningPickupReadout[],
  zoom: number,
): void {
  if (pickups.length === 0) return;
  const invZoom = 1 / Math.max(0.42, zoom);
  const fontSize = Math.max(11, 11.5 * invZoom);

  ctx.save();
  ctx.font = `600 ${fontSize.toFixed(1)}px "IBM Plex Mono", ui-monospace, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  for (let i = 0; i < pickups.length; i++) {
    const p = pickups[i];
    const progress = Math.min(1, Math.max(0, p.age / Math.max(0.05, p.maxAge)));
    const fadeIn = Math.min(1, progress / 0.14);
    const fadeOut = progress > 0.66 ? Math.max(0, (1 - progress) / 0.34) : 1;
    const alpha = fadeIn * fadeOut;
    if (alpha <= 0.02) continue;

    const floatOffset = 28 * (1 - Math.pow(1 - progress, 2)) * invZoom;
    const rx = p.x;
    const ry = p.y - floatOffset;
    const metrics = ctx.measureText(p.text);
    const barGap = 5.5 * invZoom;
    const startX = rx - (metrics.width + barGap) * 0.5;

    ctx.globalAlpha = alpha;

    // Tiny vertical resource-accent tick on the left (unboxed diegetic readout)
    const barW = Math.max(2.1, 2.2 * invZoom);
    const barH = fontSize * 0.88;
    ctx.fillStyle = p.accentColor;
    ctx.fillRect(startX, ry - barH * 0.5, barW, barH);

    // Crisp outlined text (no background pill)
    const textX = startX + barGap;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.lineWidth = Math.max(3.2, 3.4 * invZoom);
    ctx.strokeText(p.text, textX, ry);

    ctx.fillStyle = p.isWarning ? '#FDA4AF' : '#F8FAFC';
    ctx.fillText(p.text, textX, ry);
  }

  ctx.restore();
}

export function drawMiningBeamEmitterFlare(
  ctx: CanvasRenderingContext2D,
  ship: UniverseState['ship'],
  worldTime: number,
): void {
  const beam = ship.miningBeam;
  const alpha = Math.min(1, Math.max(0, beam.intensity));
  const flareRadius = (10.5 + Math.sin(worldTime * 56) * 1.6) * (0.7 + 0.3 * alpha);
  const g = ctx.createRadialGradient(
    beam.originX,
    beam.originY,
    0.8,
    beam.originX,
    beam.originY,
    flareRadius,
  );
  g.addColorStop(0, `rgba(255, 253, 240, ${(0.95 * alpha).toFixed(3)})`);
  g.addColorStop(0.4, `rgba(251, 191, 36, ${(0.65 * alpha).toFixed(3)})`);
  g.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(beam.originX, beam.originY, flareRadius, 0, Math.PI * 2);
  ctx.fill();

  // Subtle forward turret gimbal collar arc indicating articulated lock orientation
  if (beam.isGimbalLocked) {
    ctx.save();
    ctx.strokeStyle = `rgba(253, 224, 71, ${(0.55 * alpha).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(
      beam.originX,
      beam.originY,
      6.5,
      beam.beamAngle - 0.55,
      beam.beamAngle + 0.55,
    );
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Renders a sleek diegetic siphoning arc, flowing resource motes, and radial progress ring
 * around the ship when actively gas-scooping, exotic-skimming, comet-scooping, or bio-sampling.
 */
export function drawProximityScoopEffect(
  ctx: CanvasRenderingContext2D,
  ship: UniverseState['ship'],
  worldTime: number,
  zoom: number,
): void {
  const scoop = ship.scoop;
  if (!scoop || !scoop.active) return;

  const accent = scoop.cargoFull ? '#FB7185' : scoop.accentColor;
  const invZoom = 1 / Math.max(zoom, 0.25);

  ctx.save();

  // 1. Subtle radial intake ring & progress arc around the ship
  const ringRadius = 36;
  ctx.strokeStyle = scoop.cargoFull
    ? 'rgba(251, 113, 133, 0.35)'
    : 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1.6 * invZoom;
  ctx.beginPath();
  ctx.arc(ship.x, ship.y, ringRadius, 0, Math.PI * 2);
  ctx.stroke();

  if (!scoop.cargoFull && scoop.progress > 0.01) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.6 * invZoom;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(
      ship.x,
      ship.y,
      ringRadius,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * Math.min(1, scoop.progress),
    );
    ctx.stroke();
  }

  // 2. Flowing motes drawn inward from the source direction toward the ship
  if (!scoop.cargoFull) {
    const dx = scoop.sourceX - ship.x;
    const dy = scoop.sourceY - ship.y;
    const dist = Math.hypot(dx, dy);
    const streamLen = Math.min(Math.max(dist, 55), 190);
    const dirX = dist > 1 ? dx / dist : Math.cos(ship.angle);
    const dirY = dist > 1 ? dy / dist : Math.sin(ship.angle);
    const perpX = -dirY;
    const perpY = dirX;

    const moteCount = 7;
    ctx.fillStyle = accent;
    for (let i = 0; i < moteCount; i++) {
      const phase = ((worldTime * 0.95 + i / moteCount) % 1 + 1) % 1;
      // Travel inward from streamLen -> 14 u
      const r = streamLen * (1 - phase) + 14 * phase;
      const sway =
        Math.sin(phase * Math.PI * 2 + i * 1.7 + worldTime * 2.4) *
        (1 - phase) *
        18;
      const mx = ship.x + dirX * r + perpX * sway;
      const my = ship.y + dirY * r + perpY * sway;
      const alpha = Math.sin(phase * Math.PI) * 0.78;
      const size = (1.6 + (1 - phase) * 1.4) * invZoom;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(mx, my, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
