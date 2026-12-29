import { getHostileSprite } from '../assets/hostileSprites';
import { getHostileColorVariant, getHostileSpec } from '../simulation/hostiles';
import { UniverseState } from '../types/universe';
import { getLruMapEntry, setLruMapEntry } from './utils';

const MAX_TINTED_HOSTILE_CACHE = 48;
const tintedHostileCache = new Map<string, HTMLCanvasElement>();

function getTintedHostileCanvas(
  archetypeId: string,
  baseCanvas: HTMLCanvasElement,
  hueRotateDeg: number,
  saturate: number,
  brightness: number,
): HTMLCanvasElement {
  if (hueRotateDeg === 0 && saturate === 1 && brightness === 1) {
    return baseCanvas;
  }
  const key = `${archetypeId}:${hueRotateDeg}:${saturate}:${brightness}`;
  const cached = getLruMapEntry(tintedHostileCache, key);
  if (cached) return cached;
  if (typeof document === 'undefined') return baseCanvas;

  const off = document.createElement('canvas');
  off.width = baseCanvas.width;
  off.height = baseCanvas.height;
  const offCtx = off.getContext('2d');
  if (!offCtx) return baseCanvas;
  if (typeof offCtx.filter === 'string') {
    offCtx.filter = `hue-rotate(${hueRotateDeg}deg) saturate(${saturate}) brightness(${brightness})`;
  }
  offCtx.drawImage(baseCanvas, 0, 0);
  offCtx.filter = 'none';
  return setLruMapEntry(
    tintedHostileCache,
    key,
    off,
    MAX_TINTED_HOSTILE_CACHE,
  );
}

/**
 * Draws live frontier hostiles (Sentinel Defense Drones, Raider Scouts, Raider Corvettes,
 * and aggressive VOID_FAUNA: Rift Stalkers, Ore Leeches, Spore Medusas) with Nano Banana sprites,
 * weighted colour-morph tinting, thruster/bio plumes, ALERT & AoE charge telegraphs,
 * target-lock reticles, and micro-bars.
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
    const variant = getHostileColorVariant(h.archetypeId, h.colorVariantId);
    const accentColor = variant?.accentColor ?? spec.accentColor;
    const coreColor = variant?.coreColor ?? spec.coreColor;
    const isRareMorph = Boolean(variant && variant.rarity !== 'COMMON');
    const isApexMorph = variant?.rarity === 'APEX';
    const sprite = getHostileSprite(h.archetypeId, h.id);
    const speed = Math.hypot(h.vx, h.vy);
    const isLocked = lockedId === h.id;
    const isFauna = h.factionId === 'VOID_FAUNA';
    const isLunging = (h.lungeTimer ?? 0) > 0;
    const pulseCharge = h.pulseCharge ?? 0;

    ctx.save();
    ctx.translate(h.x, h.y);

    // 0. Subtle bioluminescent habitat aura for VOID_FAUNA (extra bright on rare/apex morphs)
    if (isFauna) {
      const auraPulse = 0.5 + 0.5 * Math.sin(state.worldTime * (isApexMorph ? 6.5 : 4.5) + i);
      const auraScale = isApexMorph ? 2.15 : isRareMorph ? 1.95 : 1.75;
      const auraR = spec.collisionRadius * (auraScale + auraPulse * 0.25);
      const grad = ctx.createRadialGradient(0, 0, spec.collisionRadius * 0.3, 0, 0, auraR);
      grad.addColorStop(0, `${accentColor}${isApexMorph ? '55' : '33'}`);
      grad.addColorStop(1, `${accentColor}00`);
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
      ctx.strokeStyle = isFauna ? accentColor : '#F87171';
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
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = (1.6 + pulseCharge * 2.2) / Math.max(0.45, zoom);
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, maxPulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = `${accentColor}1C`;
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
      ctx.strokeStyle = isFauna ? accentColor : 'rgba(251, 113, 133, 0.88)';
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
      const r = spec.collisionRadius;
      const thrustNorm = Math.min(1.4, speed / Math.max(80, spec.maxSpeed));
      const baseLen = (isLunging ? 26 : 10 + r * 0.65) * thrustNorm;
      const drawPlume = (
        offsetX: number,
        offsetY: number,
        len: number,
        halfW: number,
        useVariantTint: boolean,
      ) => {
        const grad = ctx.createLinearGradient(offsetX, offsetY, offsetX - len, offsetY);
        if (useVariantTint) {
          grad.addColorStop(0, `${coreColor}CC`);
          grad.addColorStop(0.45, `${accentColor}88`);
          grad.addColorStop(1, `${accentColor}00`);
        } else {
          grad.addColorStop(0, 'rgba(254, 202, 202, 0.85)');
          grad.addColorStop(0.45, 'rgba(239, 68, 68, 0.55)');
          grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(offsetX, offsetY - halfW);
        ctx.lineTo(offsetX - len, offsetY);
        ctx.lineTo(offsetX, offsetY + halfW);
        ctx.closePath();
        ctx.fill();
      };

      if (!sprite && h.archetypeId === 'RAIDER_DREADNOUGHT') {
        const engineX = -r * 0.88;
        drawPlume(engineX, -r * 0.54, baseLen * 0.95, 6.5, true);
        drawPlume(engineX, r * 0.54, baseLen * 0.95, 6.5, true);
        drawPlume(-r * 0.78, 0, baseLen * 0.7, 5.2, false);
      } else if (!sprite && h.archetypeId === 'RAIDER_FRIGATE') {
        const engineX = -r * 0.82;
        drawPlume(engineX, -r * 0.44, baseLen * 0.9, 5.2, true);
        drawPlume(engineX, r * 0.44, baseLen * 0.9, 5.2, true);
      } else if (!sprite && h.archetypeId === 'RAIDER_INTERCEPTOR') {
        drawPlume(-r * 0.55, 0, baseLen * 1.25, 3.2, true);
      } else {
        drawPlume(
          -r * 0.65,
          0,
          baseLen,
          isLunging ? 6.5 : 4,
          isFauna || h.archetypeId === 'ANCIENT_DEFENCE_DRONE',
        );
      }
    }

    if (sprite) {
      const drawW = spec.drawWidth;
      const drawH = drawW * sprite.heightToWidth;
      const drawCanvas = variant
        ? getTintedHostileCanvas(
            `${h.archetypeId}:${sprite.variantIndex}`,
            sprite.canvas,
            variant.hueRotateDeg,
            variant.saturate,
            variant.brightness,
          )
        : sprite.canvas;
      ctx.save();
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(drawCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    } else {
      // Crisp vector silhouettes (used until optional .webp sprites are added)
      const r = spec.collisionRadius;
      ctx.fillStyle = '#1E1B24';
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.6;
      if (h.archetypeId === 'SENTINEL_DRONE') {
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const px = Math.cos(a) * r * 0.85;
          const py = Math.sin(a) * r * 0.85;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (h.archetypeId === 'ANCIENT_DEFENCE_DRONE') {
        // Precursor obsidian ring-chassis with glowing cyan/violet chevron emitters & aperture eye
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(r * 1.15, 0);
        ctx.lineTo(r * 0.2, -r * 0.95);
        ctx.lineTo(-r * 0.95, -r * 0.55);
        ctx.lineTo(-r * 0.65, 0);
        ctx.lineTo(-r * 0.95, r * 0.55);
        ctx.lineTo(r * 0.2, r * 0.95);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Inner violet halo ring
        ctx.strokeStyle = '#A78BFA';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
        ctx.stroke();

        // Luminous cyan aperture core
        ctx.fillStyle = coreColor;
        ctx.beginPath();
        ctx.arc(r * 0.12, 0, Math.max(2.6, r * 0.22), 0, Math.PI * 2);
        ctx.fill();
      } else if (h.archetypeId === 'RAIDER_INTERCEPTOR') {
        // Swept needle dart
        ctx.beginPath();
        ctx.moveTo(r * 1.35, 0);
        ctx.lineTo(-r * 0.55, -r * 0.85);
        ctx.lineTo(-r * 0.9, -r * 0.35);
        ctx.lineTo(-r * 0.55, 0);
        ctx.lineTo(-r * 0.9, r * 0.35);
        ctx.lineTo(-r * 0.55, r * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = coreColor;
        ctx.beginPath();
        ctx.arc(r * 0.35, 0, Math.max(1.8, r * 0.16), 0, Math.PI * 2);
        ctx.fill();
      } else if (h.archetypeId === 'RAIDER_FRIGATE') {
        // Chunky armored tank barge with side sponsons
        ctx.fillStyle = '#24191D';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(r * 1.05, -r * 0.28);
        ctx.lineTo(r * 1.05, r * 0.28);
        ctx.lineTo(r * 0.45, r * 0.72);
        ctx.lineTo(-r * 0.78, r * 0.82);
        ctx.lineTo(-r * 0.98, r * 0.42);
        ctx.lineTo(-r * 0.82, 0);
        ctx.lineTo(-r * 0.98, -r * 0.42);
        ctx.lineTo(-r * 0.78, -r * 0.82);
        ctx.lineTo(r * 0.45, -r * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Armor spine + twin forward cannon ridges
        ctx.strokeStyle = coreColor;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-r * 0.45, 0);
        ctx.lineTo(r * 0.75, 0);
        ctx.moveTo(r * 0.25, -r * 0.45);
        ctx.lineTo(r * 0.9, -r * 0.45);
        ctx.moveTo(r * 0.25, r * 0.45);
        ctx.lineTo(r * 0.9, r * 0.45);
        ctx.stroke();
        ctx.fillStyle = accentColor;
        ctx.fillRect(-r * 0.25, -r * 0.22, r * 0.42, r * 0.44);
      } else if (h.archetypeId === 'RAIDER_DREADNOUGHT') {
        // Massive twin-prow citadel wedge
        ctx.fillStyle = '#261418';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(r * 1.18, -r * 0.22);
        ctx.lineTo(r * 0.78, -r * 0.56);
        ctx.lineTo(r * 0.15, -r * 0.92);
        ctx.lineTo(-r * 0.78, -r * 0.96);
        ctx.lineTo(-r * 1.05, -r * 0.52);
        ctx.lineTo(-r * 0.86, 0);
        ctx.lineTo(-r * 1.05, r * 0.52);
        ctx.lineTo(-r * 0.78, r * 0.96);
        ctx.lineTo(r * 0.15, r * 0.92);
        ctx.lineTo(r * 0.78, r * 0.56);
        ctx.lineTo(r * 1.18, r * 0.22);
        ctx.lineTo(r * 0.72, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Citadel plating lines & glowing core reactor
        ctx.strokeStyle = coreColor;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(-r * 0.65, -r * 0.45);
        ctx.lineTo(r * 0.58, -r * 0.35);
        ctx.moveTo(-r * 0.65, r * 0.45);
        ctx.lineTo(r * 0.58, r * 0.35);
        ctx.stroke();
        ctx.fillStyle = coreColor;
        ctx.beginPath();
        ctx.arc(-r * 0.1, 0, Math.max(4, r * 0.16), 0, Math.PI * 2);
        ctx.fill();
      } else if (h.archetypeId === 'SPORE_MEDUSA') {
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(r * 1.1, 0);
        ctx.lineTo(-r * 0.85, -r * 0.75);
        ctx.lineTo(-r * 0.45, 0);
        ctx.lineTo(-r * 0.85, r * 0.75);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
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
      ctx.strokeStyle = isFauna ? accentColor : '#FB7185';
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
      ctx.fillStyle = isFauna ? `${accentColor}40` : 'rgba(244, 63, 94, 0.25)';
      ctx.fillRect(-barW / 2, topY + barH + 1.5, barW, barH);
      ctx.fillStyle = isFauna ? accentColor : '#F43F5E';
      ctx.fillRect(-barW / 2, topY + barH + 1.5, barW * hullPct, barH);
    }

    // 6. Subtle Hostile Callout Label (shows variant prefix for uncommon/rare/apex morphs)
    if (showFlightLabels && zoom > 0.35) {
      ctx.save();
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = isFauna
        ? h.aiState === 'ENGAGE' || h.aiState === 'ALERT'
          ? coreColor
          : accentColor
        : h.aiState === 'ENGAGE' || h.aiState === 'ALERT'
          ? 'rgba(254, 202, 202, 0.92)'
          : 'rgba(248, 113, 113, 0.74)';
      const labelText = isRareMorph
        ? `${variant!.rarity === 'APEX' ? '★ ' : ''}${variant!.label} ${spec.shortLabel}`.toUpperCase()
        : spec.shortLabel.toUpperCase();
      ctx.fillText(
        labelText,
        0,
        spec.collisionRadius + 14,
      );
      ctx.restore();
    }

    ctx.restore();
  }
}
