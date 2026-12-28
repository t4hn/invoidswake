import type {
  FallenVoidgateWreckData,
  SectorData,
  UniverseState,
  VoidgateData,
} from '../types/universe';
import {
  FALLEN_VOIDGATE_SALVAGE_RANGE,
  isFallenVoidgateSalvaged,
  isVoidgateAwakened,
  VOIDGATE_APERTURE_RANGE,
} from '../simulation/voidgates';
import { getVoidgateSprite } from '../assets/voidgateSprites';

/**
 * Reusable crisp stargate ring-with-chevrons glyph for Minimap Radar, System Map, and Galactic Star Chart.
 */
export function drawVoidgateGlyph(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  awakened: boolean = true,
): void {
  ctx.save();
  ctx.translate(x, y);

  if (awakened) {
    const grad = ctx.createRadialGradient(0, 0, radius * 0.1, 0, 0, radius * 1.45);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
    grad.addColorStop(0.55, 'rgba(167, 139, 250, 0.22)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer stargate ring
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.2, radius * 0.24);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Inner aperture ring
  ctx.strokeStyle = awakened ? '#E0F2FE' : 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = Math.max(0.75, radius * 0.12);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.52, 0, Math.PI * 2);
  ctx.stroke();

  // 4 cardinal chevron ticks
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.1, radius * 0.2);
  ctx.lineCap = 'round';
  const innerTick = radius * 0.78;
  const outerTick = radius * 1.28;
  ctx.beginPath();
  ctx.moveTo(0, -outerTick);
  ctx.lineTo(0, -innerTick);
  ctx.moveTo(0, innerTick);
  ctx.lineTo(0, outerTick);
  ctx.moveTo(-outerTick, 0);
  ctx.lineTo(-innerTick, 0);
  ctx.moveTo(innerTick, 0);
  ctx.lineTo(outerTick, 0);
  ctx.stroke();

  ctx.restore();
}

function drawIntactVoidgate(
  ctx: CanvasRenderingContext2D,
  gate: VoidgateData,
  awakened: boolean,
  inApertureRange: boolean,
  worldTime: number,
  showLabels: boolean,
): void {
  const r = gate.radius;
  const innerR = r * 0.72;
  const spin = gate.initialAngle + worldTime * gate.rotationSpeed * (awakened ? 1 : 0.14);
  const pulse = 0.5 + 0.5 * Math.sin(worldTime * 2.4 + gate.seed * 0.001);
  const sprite = getVoidgateSprite(awakened ? 'active' : 'dormant');

  ctx.save();
  ctx.translate(gate.x, gate.y);

  if (sprite) {
    // Soft resonance aura behind awakened sprite
    if (awakened) {
      const outerAura = ctx.createRadialGradient(0, 0, innerR * 0.45, 0, 0, r * 1.9);
      outerAura.addColorStop(0, `rgba(56, 189, 248, ${(0.22 + pulse * 0.12).toFixed(3)})`);
      outerAura.addColorStop(0.55, `rgba(139, 92, 246, ${(0.1 + pulse * 0.06).toFixed(3)})`);
      outerAura.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = outerAura;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    const drawSize = r * 2.45;
    ctx.save();
    // Subtle slow rotational shimmer for awakened/player-built gates
    const spriteAngle = awakened
      ? gate.initialAngle * 0.25 + worldTime * gate.rotationSpeed * 0.35
      : gate.initialAngle * 0.25;
    ctx.rotate(spriteAngle);
    ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
    ctx.restore();

    if (awakened) {
      // Subtle counter-rotating cyan/violet shimmer ring over the aperture
      ctx.save();
      ctx.rotate(-spin * 0.9);
      ctx.strokeStyle = `rgba(125, 211, 252, ${(0.22 + pulse * 0.16).toFixed(3)})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const a0 = (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, innerR * (0.48 + i * 0.1), a0, a0 + Math.PI * 0.55);
        ctx.stroke();
      }
      ctx.restore();
    }
  } else {
    // Graceful vector fallback while sprite decodes
    if (awakened) {
      const outerAura = ctx.createRadialGradient(0, 0, innerR * 0.5, 0, 0, r * 2.1);
      outerAura.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
      outerAura.addColorStop(0.5, 'rgba(139, 92, 246, 0.12)');
      outerAura.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = outerAura;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2);
      ctx.fill();

      const horizonGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, innerR);
      horizonGrad.addColorStop(0, `rgba(224, 242, 254, ${(0.34 + pulse * 0.16).toFixed(3)})`);
      horizonGrad.addColorStop(0.45, `rgba(56, 189, 248, ${(0.24 + pulse * 0.12).toFixed(3)})`);
      horizonGrad.addColorStop(0.82, 'rgba(124, 58, 237, 0.22)');
      horizonGrad.addColorStop(1, 'rgba(15, 23, 42, 0.05)');
      ctx.fillStyle = horizonGrad;
      ctx.beginPath();
      ctx.arc(0, 0, innerR, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.rotate(-spin * 1.45);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.34)';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 4; i++) {
        const a0 = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(0, 0, innerR * (0.36 + i * 0.12), a0, a0 + Math.PI * 0.78);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      const dimGrad = ctx.createRadialGradient(0, 0, innerR * 0.6, 0, 0, r * 1.4);
      dimGrad.addColorStop(0, 'rgba(15, 23, 42, 0.28)');
      dimGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = dimGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.rotate(spin);

    ctx.strokeStyle = awakened ? '#1E293B' : '#111827';
    ctx.lineWidth = r * 0.26;
    ctx.beginPath();
    ctx.arc(0, 0, (r + innerR) * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = awakened ? 'rgba(125, 211, 252, 0.72)' : 'rgba(100, 116, 139, 0.45)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = awakened ? 'rgba(167, 139, 250, 0.85)' : 'rgba(71, 85, 105, 0.45)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, innerR, 0, Math.PI * 2);
    ctx.stroke();

    const chevronCount = 8;
    for (let i = 0; i < chevronCount; i++) {
      const angle = (i * Math.PI * 2) / chevronCount;
      ctx.save();
      ctx.rotate(angle);

      ctx.fillStyle = awakened ? '#334155' : '#1F2937';
      ctx.strokeStyle = awakened ? '#38BDF8' : '#475569';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(innerR - 6, -9);
      ctx.lineTo(r + 12, -13);
      ctx.lineTo(r + 17, 0);
      ctx.lineTo(r + 12, 13);
      ctx.lineTo(innerR - 6, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = awakened
        ? i % 2 === 0
          ? `rgba(56, 189, 248, ${(0.75 + pulse * 0.25).toFixed(2)})`
          : `rgba(192, 132, 252, ${(0.7 + (1 - pulse) * 0.28).toFixed(2)})`
        : 'rgba(56, 189, 248, 0.16)';
      ctx.beginPath();
      ctx.moveTo(innerR + 4, -4);
      ctx.lineTo(r + 5, -5.5);
      ctx.lineTo(r + 9, 0);
      ctx.lineTo(r + 5, 5.5);
      ctx.lineTo(innerR + 4, 4);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    ctx.restore();
  }

  // 3. Interactive aperture guide ring when ship is inside engagement range
  if (awakened && inApertureRange) {
    ctx.save();
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = `rgba(56, 189, 248, ${(0.45 + pulse * 0.35).toFixed(2)})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, VOIDGATE_APERTURE_RANGE, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Diegetic label
  if (showLabels) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.fillStyle = awakened ? '#E0F2FE' : '#94A3B8';
    ctx.fillText(gate.name.toUpperCase(), 0, r + 24);
    ctx.font = '500 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = awakened ? '#38BDF8' : '#64748B';
    ctx.fillText(
      awakened ? 'VOIDGATE · RELAY ONLINE' : 'ANCIENT VOIDGATE · DORMANT',
      0,
      r + 38,
    );
    ctx.restore();
  }

  ctx.restore();
}

function drawFallenVoidgateWreck(
  ctx: CanvasRenderingContext2D,
  wreck: FallenVoidgateWreckData,
  salvaged: boolean,
  inSalvageRange: boolean,
  worldTime: number,
  showLabels: boolean,
): void {
  const r = wreck.radius;
  const innerR = r * 0.72;
  const baseAngle = wreck.initialAngle + worldTime * wreck.driftSpeed;
  const flicker = 0.5 + 0.5 * Math.sin(worldTime * 4.8 + wreck.seed * 0.01);
  const sprite = getVoidgateSprite('fallen');

  ctx.save();
  ctx.translate(wreck.x, wreck.y);

  // Subtle salvage proximity ring if unsalvaged and in range
  if (!salvaged && inSalvageRange) {
    ctx.save();
    ctx.setLineDash([5, 6]);
    ctx.strokeStyle = `rgba(56, 189, 248, ${(0.36 + flicker * 0.3).toFixed(2)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, FALLEN_VOIDGATE_SALVAGE_RANGE, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (sprite) {
    const drawSize = r * 2.55;
    ctx.save();
    ctx.rotate(baseAngle * 0.35);
    if (salvaged) {
      ctx.globalAlpha = 0.62;
    }
    ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
    ctx.restore();
  } else {
    // Graceful vector fallback while sprite decodes
    const segCount = Math.max(3, Math.min(5, wreck.fragmentCount));
    for (let i = 0; i < segCount; i++) {
      const segAngle = baseAngle + (i * Math.PI * 2) / segCount;
      const radialDrift = 14 + ((wreck.seed + i * 37) % 28);
      const tilt = (((wreck.seed + i * 53) % 100) / 100 - 0.5) * 0.35;
      const arcSpan = ((Math.PI * 2) / segCount) * 0.56;

      ctx.save();
      ctx.translate(Math.cos(segAngle) * radialDrift, Math.sin(segAngle) * radialDrift);
      ctx.rotate(tilt);

      ctx.strokeStyle = salvaged ? '#1E293B' : '#334155';
      ctx.lineWidth = r * 0.24;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.arc(0, 0, (r + innerR) * 0.5, segAngle - arcSpan * 0.5, segAngle + arcSpan * 0.5);
      ctx.stroke();

      ctx.strokeStyle = salvaged
        ? 'rgba(100, 116, 139, 0.35)'
        : 'rgba(148, 163, 184, 0.62)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, r, segAngle - arcSpan * 0.5, segAngle + arcSpan * 0.5);
      ctx.stroke();

      if (!salvaged && i < 2) {
        const mx = Math.cos(segAngle) * ((r + innerR) * 0.5);
        const my = Math.sin(segAngle) * ((r + innerR) * 0.5);
        const glow = ctx.createRadialGradient(mx, my, 1, mx, my, 24);
        glow.addColorStop(0, `rgba(56, 189, 248, ${(0.55 + flicker * 0.35).toFixed(2)})`);
        glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(mx, my, 24, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  // Exposed pulsing Gate Core relic inside the center debris field if unsalvaged
  if (!salvaged) {
    const coreGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
    coreGrad.addColorStop(0, `rgba(224, 242, 254, ${(0.72 + flicker * 0.24).toFixed(2)})`);
    coreGrad.addColorStop(0.45, `rgba(56, 189, 248, ${(0.42 + flicker * 0.25).toFixed(2)})`);
    coreGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (showLabels) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.fillStyle = salvaged ? '#64748B' : '#CBD5E1';
    ctx.fillText(wreck.name.toUpperCase(), 0, r + 32);
    ctx.font = '500 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = salvaged ? '#475569' : '#38BDF8';
    ctx.fillText(
      salvaged ? 'FALLEN VOIDGATE · SALVAGED' : 'FALLEN VOIDGATE · GATE CORE SIGNAL',
      0,
      r + 46,
    );
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws any intact Ancient Voidgate or Fallen Voidgate Wreck in the current sector.
 */
export function drawSectorVoidgates(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  sector: SectorData,
  worldTime: number,
  showLabels: boolean,
): void {
  if (sector.voidgate) {
    const awakened = isVoidgateAwakened(state, sector.key);
    const dist = Math.hypot(
      state.ship.x - sector.voidgate.x,
      state.ship.y - sector.voidgate.y,
    );
    drawIntactVoidgate(
      ctx,
      sector.voidgate,
      awakened,
      dist < VOIDGATE_APERTURE_RANGE,
      worldTime,
      showLabels,
    );
  }

  if (sector.fallenVoidgateWreck) {
    const salvaged = isFallenVoidgateSalvaged(state, sector.key);
    const dist = Math.hypot(
      state.ship.x - sector.fallenVoidgateWreck.x,
      state.ship.y - sector.fallenVoidgateWreck.y,
    );
    drawFallenVoidgateWreck(
      ctx,
      sector.fallenVoidgateWreck,
      salvaged,
      dist <= FALLEN_VOIDGATE_SALVAGE_RANGE,
      worldTime,
      showLabels,
    );
  }
}
