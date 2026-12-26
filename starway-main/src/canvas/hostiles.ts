import { getHostileSprite } from '../assets/hostileSprites';
import { getHostileSpec } from '../simulation/hostiles';
import { UniverseState } from '../types/universe';

/**
 * Draws live frontier hostiles (Sentinel Defense Drones, Raider Scouts, Raider Corvettes,
 * and aggressive VOID_FAUNA: Rift Stalkers, Ore Leeches, Spore Medusas) with Nano Banana sprites,
 * thruster/bio plumes, ALERT & AoE charge telegraphs, target-lock reticles, and micro-bars.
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
    const isFauna = h.factionId === 'VOID_FAUNA';
    const isLunging = (h.lungeTimer ?? 0) > 0;
    const pulseCharge = h.pulseCharge ?? 0;

    ctx.save();
    ctx.translate(h.x, h.y);

    // 0. Subtle bioluminescent habitat aura for VOID_FAUNA
    if (isFauna) {
      const auraPulse = 0.5 + 0.5 * Math.sin(state.worldTime * 4.5 + i);
      const auraR = spec.collisionRadius * (1.75 + auraPulse * 0.25);
      const grad = ctx.createRadialGradient(0, 0, spec.collisionRadius * 0.3, 0, 0, auraR);
      grad.addColorStop(0, `${spec.accentColor}33`);
      grad.addColorStop(1, `${spec.accentColor}00`);
      ctx.save();
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 1. ALERT pre-fire telegraph ring
    if (h.aiState === 'ALERT') {
      const pulse = 0.5 + 0.5 * Math.sin(state.worldTime * 18);
      ctx.save();
      ctx.globalAlpha = 0.45 + pulse * 0.45;
      ctx.strokeStyle = isFauna ? spec.accentColor : '#F87171';
      ctx.lineWidth = 1.8 / Math.max(0.45, zoom);
      ctx.beginPath();
      ctx.arc(0, 0, spec.collisionRadius + 10 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 1b. Bio-electric AoE pulse charge telegraph (Spore Medusa)
    if (pulseCharge > 0.02) {
      const maxPulseR = spec.pulseRadius ?? 270;
      const telegraphR = spec.collisionRadius + (maxPulseR - spec.collisionRadius) * pulseCharge;
      ctx.save();
      ctx.globalAlpha = 0.25 + pulseCharge * 0.55;
      ctx.strokeStyle = spec.accentColor;
      ctx.lineWidth = (1.6 + pulseCharge * 2.2) / Math.max(0.45, zoom);
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, maxPulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = `${spec.accentColor}1C`;
      ctx.beginPath();
      ctx.arc(0, 0, telegraphR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Gimbal / Turret Target-Lock Bracket
    if (isLocked) {
      const r = spec.collisionRadius + 12;
      const bracketLen = 7;
      ctx.save();
      ctx.strokeStyle = isFauna ? spec.accentColor : 'rgba(251, 113, 133, 0.88)';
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

    // 3. Rotated Hull Sprite + Thruster / Lunge Plume
    ctx.save();
    ctx.rotate(h.angle);

    if (speed > 25 || isLunging) {
      const thrustNorm = Math.min(1.4, speed / Math.max(80, spec.maxSpeed));
      const plumeLen =
        (isLunging ? 26 : 10 + spec.collisionRadius * 0.65) * thrustNorm;
      const grad = ctx.createLinearGradient(
        -spec.collisionRadius * 0.7,
        0,
        -spec.collisionRadius * 0.7 - plumeLen,
        0,
      );
      if (isFauna) {
        grad.addColorStop(0, `${spec.coreColor}CC`);
        grad.addColorStop(0.45, `${spec.accentColor}88`);
        grad.addColorStop(1, `${spec.accentColor}00`);
      } else {
        grad.addColorStop(0, 'rgba(254, 202, 202, 0.85)');
        grad.addColorStop(0.45, 'rgba(239, 68, 68, 0.55)');
        grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-spec.collisionRadius * 0.65, isLunging ? -6.5 : -4);
      ctx.lineTo(-spec.collisionRadius * 0.65 - plumeLen, 0);
      ctx.lineTo(-spec.collisionRadius * 0.65, isLunging ? 6.5 : 4);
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
      } else if (h.archetypeId === 'SPORE_MEDUSA') {
        ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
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
      ctx.strokeStyle = isFauna ? spec.accentColor : '#FB7185';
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
      ctx.fillStyle = isFauna ? `${spec.accentColor}40` : 'rgba(244, 63, 94, 0.25)';
      ctx.fillRect(-barW / 2, topY + barH + 1.5, barW, barH);
      ctx.fillStyle = isFauna ? spec.accentColor : '#F43F5E';
      ctx.fillRect(-barW / 2, topY + barH + 1.5, barW * hullPct, barH);
    }

    // 6. Subtle Hostile Callout Label
    if (showFlightLabels && zoom > 0.35) {
      ctx.save();
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = isFauna
        ? h.aiState === 'ENGAGE' || h.aiState === 'ALERT'
          ? spec.coreColor
          : spec.accentColor
        : h.aiState === 'ENGAGE' || h.aiState === 'ALERT'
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
