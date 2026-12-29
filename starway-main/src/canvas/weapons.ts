import { UniverseState } from '../types/universe';
import { getActiveShipSpec } from '../simulation/ships';
import {
  OVERCHARGE_ACCENT_COLOR,
  OVERCHARGE_CORE_COLOR,
} from '../simulation/weapons';

/**
 * Draws active weapon projectiles (energy bolts, plasma pulses, kinetic tracers),
 * hardpoint muzzle flashes, and surface impact spark bursts in world space.
 */
export function drawWeaponsLayer(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  zoom: number,
): void {
  const projectiles = state.weaponProjectiles;
  const impacts = state.weaponImpacts;
  const weaponsRuntime = state.ship.weapons;
  const hasMuzzle =
    Boolean(weaponsRuntime && weaponsRuntime.muzzleFlash > 0.02) &&
    !state.ship.isDestroyed &&
    !state.ship.isDocked;

  if (
    (!projectiles || projectiles.length === 0) &&
    (!impacts || impacts.length === 0) &&
    !hasMuzzle
  ) {
    return;
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // 1. Hardpoint muzzle flashes anchored to the active ship
  if (hasMuzzle && weaponsRuntime) {
    const spec = getActiveShipSpec(state.hangarShips, state.activeShipId);
    const flash = weaponsRuntime.muzzleFlash;
    const isOvercharge = weaponsRuntime.ammoMode === 'OVERCHARGE';
    const flashAccent = isOvercharge
      ? OVERCHARGE_ACCENT_COLOR
      : spec.weapon.accentColor;
    const flashCore = isOvercharge
      ? OVERCHARGE_CORE_COLOR
      : spec.weapon.coreColor;
    const cosA = Math.cos(state.ship.angle);
    const sinA = Math.sin(state.ship.angle);
    const hardpoints =
      spec.weapon.hardpoints.length > 0
        ? spec.weapon.hardpoints
        : [{ x: 20, y: 0 }];

    for (let i = 0; i < hardpoints.length; i++) {
      const hp = hardpoints[i];
      const wx = state.ship.x + hp.x * cosA - hp.y * sinA;
      const wy = state.ship.y + hp.x * sinA + hp.y * cosA;
      const radius =
        (7 + spec.weapon.boltWidth * (isOvercharge ? 2.8 : 2.4)) *
        (0.55 + flash * 0.65);

      const grad = ctx.createRadialGradient(wx, wy, 0.5, wx, wy, radius);
      grad.addColorStop(0, flashCore);
      grad.addColorStop(0.45, flashAccent);
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.globalAlpha = Math.min(1, flash * 0.95);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(wx, wy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 2. Active weapon projectiles with outer plasma aura & crisp white-hot core
  if (projectiles && projectiles.length > 0) {
    const minStroke = 1 / Math.max(0.35, zoom);
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      const fadeOut =
        p.age > p.maxAge * 0.82
          ? Math.max(0, 1 - (p.age - p.maxAge * 0.82) / (p.maxAge * 0.18))
          : 1;
      if (fadeOut <= 0.01) continue;

      const cosA = Math.cos(p.angle);
      const sinA = Math.sin(p.angle);
      const tailX = p.x - cosA * p.boltLength;
      const tailY = p.y - sinA * p.boltLength;
      const tipX = p.x + cosA * (p.boltLength * 0.28);
      const tipY = p.y + sinA * (p.boltLength * 0.28);

      // Soft outer glow stroke
      const glowGrad = ctx.createLinearGradient(tailX, tailY, tipX, tipY);
      glowGrad.addColorStop(0, 'rgba(0,0,0,0)');
      glowGrad.addColorStop(0.35, p.accentColor);
      glowGrad.addColorStop(1, p.coreColor);

      ctx.globalAlpha = 0.42 * fadeOut;
      ctx.strokeStyle = glowGrad;
      ctx.lineWidth = Math.max(minStroke * 2.2, p.boltWidth * 2.9);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      // Core hot bolt
      ctx.globalAlpha = 0.96 * fadeOut;
      ctx.strokeStyle = p.coreColor;
      ctx.lineWidth = Math.max(minStroke * 1.1, p.boltWidth * 0.95);
      ctx.beginPath();
      ctx.moveTo(p.x - cosA * (p.boltLength * 0.65), p.y - sinA * (p.boltLength * 0.65));
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      // Leading tip flare
      const tipR = Math.max(2.2, p.boltWidth * 1.35);
      ctx.globalAlpha = 0.72 * fadeOut;
      ctx.fillStyle = p.accentColor;
      ctx.beginPath();
      ctx.arc(tipX, tipY, tipR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Surface impact shock rings & ricochet sparks
  if (impacts && impacts.length > 0) {
    for (let i = 0; i < impacts.length; i++) {
      const imp = impacts[i];
      const t = Math.min(1, imp.age / Math.max(0.05, imp.duration));
      const invT = 1 - t;
      const ringR = imp.radius * (0.4 + t * 1.25);

      ctx.globalAlpha = invT * 0.85;
      const flashGrad = ctx.createRadialGradient(
        imp.x,
        imp.y,
        0.5,
        imp.x,
        imp.y,
        ringR,
      );
      flashGrad.addColorStop(0, imp.coreColor);
      flashGrad.addColorStop(0.5, imp.accentColor);
      flashGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = flashGrad;
      ctx.beginPath();
      ctx.arc(imp.x, imp.y, ringR, 0, Math.PI * 2);
      ctx.fill();

      // Expanding impact ring
      ctx.globalAlpha = invT * 0.7;
      ctx.strokeStyle = imp.accentColor;
      ctx.lineWidth = Math.max(1.2, 2.2 * invT);
      ctx.beginPath();
      ctx.arc(imp.x, imp.y, ringR * 0.95, 0, Math.PI * 2);
      ctx.stroke();

      // 4 directional ricochet sparks along outward surface normal
      ctx.globalAlpha = invT * 0.9;
      ctx.strokeStyle = imp.coreColor;
      ctx.lineWidth = 1.4;
      for (let s = 0; s < 4; s++) {
        const spread = ((s - 1.5) / 1.5) * 0.95;
        const a = imp.normalAngle + spread;
        const inner = ringR * 0.35;
        const outer = ringR * (1.05 + (s % 2) * 0.35);
        ctx.beginPath();
        ctx.moveTo(imp.x + Math.cos(a) * inner, imp.y + Math.sin(a) * inner);
        ctx.lineTo(imp.x + Math.cos(a) * outer, imp.y + Math.sin(a) * outer);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}
