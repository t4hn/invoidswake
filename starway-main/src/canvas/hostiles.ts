import { getHostileSprite } from '../assets/hostileSprites';
import { getHostileSpec } from '../simulation/hostiles';
import { UniverseState } from '../types/universe';

/**
 * Draws live frontier hostiles (Sentinel Defense Drones, Raider Scouts, Raider Corvettes)
 * with Nano Banana sprites, thruster plumes, ALERT telegraph pulses, target-lock reticles,
 * and compact diegetic shield/hull micro-bars.
 */
export function drawHostilesLayer(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  showFlightLabels: boolean,
): void {
  const hostiles = state.hostiles;
  if (!hostiles || hostiles.length === 0) return;

  const lockedId = state.ship.weapons?.lockedTargetId ?? null;
  const halfViewW = cssWidth / (2 * Math.max(0.15, zoom)) + 160;
  const halfViewH = cssHeight / (2 * Math.max(0.15, zoom)) + 160;

  for (let i = 0; i < hostiles.length; i++) {
    const h = hostiles[i];
    if (
      Math.abs(h.x - camX) > halfViewW ||
      Math.abs(h.y - camY) > halfViewH
    ) {
      continue;
    }

    const spec = getHostileSpec(h.archetypeId);
    const sprite = getHostileSprite(h.archetypeId);
    const speed = Math.hypot(h.vx, h.vy);
    const isLocked = lockedId === h.id;

    ctx.save();
    ctx.translate(h.x, h.y);

    // 1. ALERT pre-fire telegraph ring
    if (h.aiState === 'ALERT') {
      const pulse = 0.5 + 0.5 * Math.sin(state.worldTime * 18);
      ctx.save();
      ctx.strokeStyle = `rgba(248, 113, 113, ${(0.45 + pulse * 0.45).toFixed(2)})`;
      ctx.lineWidth = 1.8 / Math.max(0.45, zoom);
      ctx.beginPath();
      ctx.arc(0, 0, spec.collisionRadius + 10 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Gimbal / Turret Target-Lock Bracket
    if (isLocked) {
      const r = spec.collisionRadius + 12;
      const bracketLen = 7;
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.88)';
      ctx.lineWidth = 1.6 / Math.max(0.45, zoom);
      for (let c = 0; c < 4; c++) {
        const cornerA = (c * Math.PI) / 2 + Math.PI / 4;
        const cx = Math.cos(cornerA) * r;
        const cy = Math.sin(cornerA) * r;
        const sx = Math.sign(cx);
        const sy = Math.sign(cy);
        ctx.beginPath();
        ctx.moveTo(cx - sx * bracketLen, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy - sy * bracketLen);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Rotated Hull Sprite + Thruster Plume
    ctx.save();
    ctx.rotate(h.angle);

    if (speed > 25) {
      const thrustNorm = Math.min(1, speed / Math.max(80, spec.maxSpeed));
      const plumeLen = (10 + spec.collisionRadius * 0.65) * thrustNorm;
      const grad = ctx.createLinearGradient(
        -spec.collisionRadius * 0.7,
        0,
        -spec.collisionRadius * 0.7 - plumeLen,
        0,
      );
      grad.addColorStop(0, 'rgba(254, 202, 202, 0.85)');
      grad.addColorStop(0.45, 'rgba(239, 68, 68, 0.55)');
      grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-spec.collisionRadius * 0.65, -4);
      ctx.lineTo(-spec.collisionRadius * 0.65 - plumeLen, 0);
      ctx.lineTo(-spec.collisionRadius * 0.65, 4);
      ctx.closePath();
      ctx.fill();
    }

    if (sprite) {
      const drawW = spec.drawWidth;
      const drawH = drawW * sprite.heightToWidth;
      ctx.save();
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(sprite.canvas, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    } else {
      // Crisp vector silhouette fallback while sprite finishes decoding
      const r = spec.collisionRadius;
      ctx.fillStyle = '#1E1B24';
      ctx.strokeStyle = spec.accentColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (h.archetypeId === 'SENTINEL_DRONE') {
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const px = Math.cos(a) * r * 0.85;
          const py = Math.sin(a) * r * 0.85;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      } else {
        ctx.moveTo(r * 1.1, 0);
        ctx.lineTo(-r * 0.85, -r * 0.75);
        ctx.lineTo(-r * 0.45, 0);
        ctx.lineTo(-r * 0.85, r * 0.75);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    // 4. Shield / Hull hit flash rings
    if (h.shieldHitFlash > 0.04) {
      ctx.save();
      ctx.globalAlpha = h.shieldHitFlash * 0.72;
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, spec.collisionRadius + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (h.hullHitFlash > 0.04) {
      ctx.save();
      ctx.globalAlpha = h.hullHitFlash * 0.78;
      ctx.strokeStyle = '#FB7185';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, spec.collisionRadius + 1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Compact Diegetic Shield & Hull Micro-Bars (shown when damaged, engaged, alerted, or locked)
    const damaged = h.hull < h.maxHull - 0.5 || h.shield < h.maxShield - 0.5;
    if (damaged || h.aiState === 'ENGAGE' || h.aiState === 'ALERT' || isLocked) {
      const barW = Math.max(30, spec.collisionRadius * 2.1);
      const barH = 3;
      const topY = -(spec.collisionRadius + 16);
      const shieldPct = h.maxShield > 0 ? Math.max(0, h.shield / h.maxShield) : 0;
      const hullPct = h.maxHull > 0 ? Math.max(0, h.hull / h.maxHull) : 0;

      ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
      ctx.fillRect(-barW / 2 - 1, topY - 1, barW + 2, barH * 2 + 4);

      // Shield bar
      ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.fillRect(-barW / 2, topY, barW, barH);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(-barW / 2, topY, barW * shieldPct, barH);

      // Hull bar
      ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
      ctx.fillRect(-barW / 2, topY + barH + 1.5, barW, barH);
      ctx.fillStyle = '#F43F5E';
      ctx.fillRect(-barW / 2, topY + barH + 1.5, barW * hullPct, barH);
    }

    // 6. Subtle Hostile Callout Label
    if (showFlightLabels && zoom > 0.35) {
      ctx.save();
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle =
        h.aiState === 'ENGAGE' || h.aiState === 'ALERT'
          ? 'rgba(254, 202, 202, 0.92)'
          : 'rgba(248, 113, 113, 0.74)';
      ctx.fillText(
        spec.shortLabel.toUpperCase(),
        0,
        spec.collisionRadius + 14,
      );
      ctx.restore();
    }

    ctx.restore();
  }
}
