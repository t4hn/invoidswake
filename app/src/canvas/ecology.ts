import {
  BioEffectRing,
  GlacialNautilusEntity,
  JellyEntity,
  LeviathanEntity,
  MantaEntity,
  PrismStriderEntity,
  SectorEcologyState,
  SolarDrifterEntity,
  SwarmerClusterEntity,
  Vec2,
} from '../types/universe';

function drawBioEffectRings(
  ctx: CanvasRenderingContext2D,
  effects: BioEffectRing[],
  worldTime: number,
  zoom: number,
): void {
  for (const eff of effects) {
    const alpha = Math.max(0, eff.life / eff.maxLife);
    ctx.save();
    ctx.translate(eff.x, eff.y);

    if (eff.kind === 'STASIS_CAPTURE') {
      // Luminous bio-stasis containment implosion + hex resonance halo
      const invR = Math.max(8, eff.maxRadius * (1 - (1 - alpha) * 0.72));
      ctx.strokeStyle = eff.color || '#2DD4BF';
      ctx.globalAlpha = alpha * 0.88;
      ctx.lineWidth = Math.max(2.2, 3.4 / zoom);
      ctx.beginPath();
      ctx.arc(0, 0, invR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#ECFEFF';
      ctx.globalAlpha = alpha * 0.65;
      ctx.lineWidth = Math.max(1.2, 2.0 / zoom);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + worldTime * 2.5;
        const px = Math.cos(a) * (invR * 0.72);
        const py = Math.sin(a) * (invR * 0.72);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    } else if (eff.kind === 'LEVIATHAN_RIPPLE') {
      ctx.strokeStyle = eff.color;
      ctx.globalAlpha = alpha * 0.55;
      ctx.lineWidth = Math.max(1.8, 3.2 / zoom);
      ctx.beginPath();
      ctx.arc(0, 0, eff.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.28;
      ctx.lineWidth = Math.max(1.1, 1.8 / zoom);
      ctx.beginPath();
      ctx.arc(0, 0, eff.radius * 0.78, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Soft bio-electric shockwave ring from Aether Jelly
      const segs = 40;
      ctx.strokeStyle = eff.color;
      ctx.globalAlpha = alpha * 0.72;
      ctx.lineWidth = Math.max(1.8, 3.0 / zoom);
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const theta = (i / segs) * Math.PI * 2;
        const crackle =
          Math.sin(theta * 9 + worldTime * 18 + eff.id) * 6.5 * alpha;
        const rr = Math.max(4, eff.radius + crackle);
        const px = Math.cos(theta) * rr;
        const py = Math.sin(theta) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();

      // Inner translucent ionized ring
      ctx.strokeStyle = '#67E8F9';
      ctx.globalAlpha = alpha * 0.35;
      ctx.lineWidth = Math.max(1.1, 1.6 / zoom);
      ctx.beginPath();
      ctx.arc(0, 0, eff.radius * 0.88, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

function drawVoidLeviathans(
  ctx: CanvasRenderingContext2D,
  leviathans: LeviathanEntity[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cullHalfW: number,
  cullHalfH: number,
): void {
  for (const lev of leviathans) {
    const pad = 480 * lev.scale;
    if (
      Math.abs(lev.x - camX) > cullHalfW + pad ||
      Math.abs(lev.y - camY) > cullHalfH + pad
    ) {
      continue;
    }

    const s = lev.scale;

    // 1. Fading bioluminescent spore trail
    for (const sp of lev.spores) {
      const a = Math.max(0, sp.life / sp.maxLife);
      const r = sp.size * (0.7 + (1 - a) * 0.75);
      ctx.save();
      ctx.globalAlpha = a * 0.58;
      const g = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, r * 2.4);
      g.addColorStop(0, lev.accentColor);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r * 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const segs = lev.segments;
    if (segs.length < 3) continue;

    // Width profile along the 12 undulating spine segments
    const widthProfile = [
      18, 30, 35, 32, 27, 22, 18, 14.5, 11.5, 8.5, 6, 3.2,
    ];

    const leftPts: Vec2[] = [];
    const rightPts: Vec2[] = [];
    const tangents: Vec2[] = [];

    for (let i = 0; i < segs.length; i++) {
      const prev = segs[Math.max(0, i - 1)];
      const next = segs[Math.min(segs.length - 1, i + 1)];
      const tx = prev.x - next.x;
      const ty = prev.y - next.y;
      const len = Math.hypot(tx, ty) || 1;
      const ux = tx / len;
      const uy = ty / len;
      tangents.push({ x: ux, y: uy });

      const nx = -uy;
      const ny = ux;
      const halfW = (widthProfile[i] ?? 4) * s;
      leftPts.push({ x: segs[i].x + nx * halfW, y: segs[i].y + ny * halfW });
      rightPts.push({ x: segs[i].x - nx * halfW, y: segs[i].y - ny * halfW });
    }

    ctx.save();

    // 2. Sweeping translucent pectoral mantle fins near segments 2-4
    const finAnchor = segs[2];
    const finBack = segs[4];
    const finTan = tangents[2];
    const finNormX = -finTan.y;
    const finNormY = finTan.x;
    const finBeat = Math.sin(worldTime * 1.9 + lev.phase) * 14 * s;
    const finSpan = 96 * s;

    for (const side of [-1, 1] as const) {
      const tipX =
        finBack.x +
        finNormX * side * finSpan -
        finTan.x * (28 * s + finBeat * side * 0.25);
      const tipY =
        finBack.y +
        finNormY * side * finSpan -
        finTan.y * (28 * s + finBeat * side * 0.25);
      const ctrlX =
        finAnchor.x + finNormX * side * (finSpan * 0.62) + finTan.x * 16 * s;
      const ctrlY =
        finAnchor.y + finNormY * side * (finSpan * 0.62) + finTan.y * 16 * s;

      const finGrad = ctx.createLinearGradient(
        finAnchor.x,
        finAnchor.y,
        tipX,
        tipY,
      );
      finGrad.addColorStop(0, `${lev.primaryColor}CC`);
      finGrad.addColorStop(0.65, `${lev.accentColor}44`);
      finGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = finGrad;
      ctx.beginPath();
      ctx.moveTo(finAnchor.x, finAnchor.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
      ctx.quadraticCurveTo(
        finBack.x + finNormX * side * 26 * s,
        finBack.y + finNormY * side * 26 * s,
        segs[5].x,
        segs[5].y,
      );
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `${lev.accentColor}66`;
      ctx.lineWidth = Math.max(1, 1.3 / zoom);
      ctx.stroke();
    }

    // 3. Delicate ribbon tail fluke at final segment
    const tailTip = segs[segs.length - 1];
    const tailTan = tangents[segs.length - 1];
    const tnx = -tailTan.y;
    const tny = tailTan.x;
    ctx.fillStyle = `${lev.accentColor}4A`;
    ctx.beginPath();
    ctx.moveTo(tailTip.x, tailTip.y);
    ctx.quadraticCurveTo(
      tailTip.x - tailTan.x * 26 * s + tnx * 32 * s,
      tailTip.y - tailTan.y * 26 * s + tny * 32 * s,
      tailTip.x - tailTan.x * 52 * s + tnx * 18 * s,
      tailTip.y - tailTan.y * 52 * s + tny * 18 * s,
    );
    ctx.lineTo(tailTip.x - tailTan.x * 24 * s, tailTip.y - tailTan.y * 24 * s);
    ctx.lineTo(
      tailTip.x - tailTan.x * 52 * s - tnx * 18 * s,
      tailTip.y - tailTan.y * 52 * s - tny * 18 * s,
    );
    ctx.quadraticCurveTo(
      tailTip.x - tailTan.x * 26 * s - tnx * 32 * s,
      tailTip.y - tailTan.y * 26 * s - tny * 32 * s,
      tailTip.x,
      tailTip.y,
    );
    ctx.closePath();
    ctx.fill();

    // 4. Smooth tapered undulating body hull
    const headTipX = segs[0].x + tangents[0].x * 28 * s;
    const headTipY = segs[0].y + tangents[0].y * 28 * s;
    ctx.beginPath();
    ctx.moveTo(headTipX, headTipY);
    for (let i = 0; i < leftPts.length; i++) {
      ctx.lineTo(leftPts[i].x, leftPts[i].y);
    }
    ctx.lineTo(tailTip.x, tailTip.y);
    for (let i = rightPts.length - 1; i >= 0; i--) {
      ctx.lineTo(rightPts[i].x, rightPts[i].y);
    }
    ctx.closePath();

    const bodyGrad = ctx.createLinearGradient(
      headTipX,
      headTipY,
      tailTip.x,
      tailTip.y,
    );
    bodyGrad.addColorStop(0, `${lev.primaryColor}E6`);
    bodyGrad.addColorStop(0.55, `${lev.primaryColor}B8`);
    bodyGrad.addColorStop(1, `${lev.accentColor}44`);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    ctx.strokeStyle = `${lev.accentColor}88`;
    ctx.lineWidth = Math.max(1.2, 1.8 / zoom);
    ctx.stroke();

    // 5. Glowing dorsal bioluminescent nodes along spine (ripple wave when avoiding CRUISE)
    for (let i = 0; i < segs.length - 1; i++) {
      const wave =
        0.55 +
        0.45 *
          Math.sin(
            worldTime * (lev.rippleIntensity > 0.1 ? 8.5 : 2.6) -
              i * 0.65 +
              lev.phase,
          );
      const glowBoost = 1 + lev.rippleIntensity * 0.85;
      const nodeR = Math.max(2.5, (7.2 - i * 0.48) * s) * (0.85 + wave * 0.3);

      const nodeGrad = ctx.createRadialGradient(
        segs[i].x,
        segs[i].y,
        0,
        segs[i].x,
        segs[i].y,
        nodeR * 2.6 * glowBoost,
      );
      nodeGrad.addColorStop(0, '#FFFFFF');
      nodeGrad.addColorStop(0.35, lev.accentColor);
      nodeGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = nodeGrad;
      ctx.beginPath();
      ctx.arc(segs[i].x, segs[i].y, nodeR * 2.6 * glowBoost, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

function drawCoronaMantas(
  ctx: CanvasRenderingContext2D,
  mantas: MantaEntity[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cullHalfW: number,
  cullHalfH: number,
): void {
  for (const manta of mantas) {
    const pad = 160 * manta.scale;
    if (
      Math.abs(manta.x - camX) > cullHalfW + pad ||
      Math.abs(manta.y - camY) > cullHalfH + pad
    ) {
      continue;
    }

    const s = manta.scale;
    const flap = Math.sin(manta.wingPhase) * 8 * s;
    const leftSpan = (54 * (1 - manta.bankAngle * 0.26) + flap * 0.5) * s;
    const rightSpan = (54 * (1 + manta.bankAngle * 0.26) + flap * 0.5) * s;

    ctx.save();
    ctx.translate(manta.x, manta.y);
    ctx.rotate(manta.angle);

    // Subtle sunlit corona aura
    const aura = ctx.createRadialGradient(0, 0, 2 * s, 0, 0, 56 * s);
    aura.addColorStop(0, `${manta.color}55`);
    aura.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 56 * s, 0, Math.PI * 2);
    ctx.fill();

    // Twin delicate solar-filament tail streamers waving behind
    for (const side of [-1, 1] as const) {
      const wave1 = Math.sin(worldTime * 4.2 + manta.phase + side) * 7 * s;
      const wave2 =
        Math.cos(worldTime * 3.5 + manta.phase + side * 1.4) * 11 * s;
      ctx.strokeStyle = `${manta.color}AA`;
      ctx.lineWidth = Math.max(1, 1.35 / zoom);
      ctx.beginPath();
      ctx.moveTo(-20 * s, side * 4 * s);
      ctx.bezierCurveTo(
        -42 * s,
        side * 9 * s + wave1,
        -64 * s,
        side * 5 * s - wave1,
        -86 * s,
        side * 8 * s + wave2,
      );
      ctx.stroke();
    }

    // Translucent sunlit manta wing silhouette
    const wingGrad = ctx.createLinearGradient(28 * s, 0, -28 * s, 0);
    wingGrad.addColorStop(0, `${manta.color}E8`);
    wingGrad.addColorStop(0.55, `${manta.wingColor}8C`);
    wingGrad.addColorStop(1, `${manta.wingColor}2E`);

    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(30 * s, 0);
    // Left sweeping wing
    ctx.bezierCurveTo(
      18 * s,
      -leftSpan * 0.42,
      2 * s,
      -leftSpan,
      -12 * s,
      -leftSpan * 0.94,
    );
    ctx.quadraticCurveTo(-8 * s, -leftSpan * 0.36, -24 * s, 0);
    // Right sweeping wing
    ctx.quadraticCurveTo(-8 * s, rightSpan * 0.36, -12 * s, rightSpan * 0.94);
    ctx.bezierCurveTo(
      2 * s,
      rightSpan,
      18 * s,
      rightSpan * 0.42,
      30 * s,
      0,
    );
    ctx.closePath();
    ctx.fill();

    // Sunlit leading-edge wing highlight
    ctx.strokeStyle = '#FEFCE8CC';
    ctx.lineWidth = Math.max(1.1, 1.6 / zoom);
    ctx.stroke();

    // Fine luminous wing veins & central dorsal ridge
    ctx.strokeStyle = `${manta.color}88`;
    ctx.lineWidth = Math.max(0.85, 1.1 / zoom);
    ctx.beginPath();
    ctx.moveTo(22 * s, 0);
    ctx.lineTo(-18 * s, 0);
    ctx.moveTo(10 * s, 0);
    ctx.quadraticCurveTo(0, -leftSpan * 0.45, -8 * s, -leftSpan * 0.78);
    ctx.moveTo(10 * s, 0);
    ctx.quadraticCurveTo(0, rightSpan * 0.45, -8 * s, rightSpan * 0.78);
    ctx.stroke();

    // Bright dorsal core node
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(8 * s, 0, 5.5 * s, 2.6 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

function drawSwarmerClusters(
  ctx: CanvasRenderingContext2D,
  clusters: SwarmerClusterEntity[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cullHalfW: number,
  cullHalfH: number,
): void {
  for (const cluster of clusters) {
    // Draw a glowing bio-veined host rock when debug-spawned outside a natural asteroid belt
    if (
      cluster.hostAsteroidId === '__debug_nest__' &&
      Math.abs(cluster.nestX - camX) <= cullHalfW + 80 &&
      Math.abs(cluster.nestY - camY) <= cullHalfH + 80
    ) {
      const nestPulse = 0.65 + Math.sin(worldTime * 3.8) * 0.35;
      ctx.save();
      ctx.translate(cluster.nestX, cluster.nestY);
      ctx.rotate(worldTime * 0.14);
      const r = 34;
      const nestAura = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.1);
      nestAura.addColorStop(0, `rgba(163, 230, 53, ${(0.22 * nestPulse).toFixed(3)})`);
      nestAura.addColorStop(1, 'rgba(74, 222, 128, 0)');
      ctx.fillStyle = nestAura;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = Math.max(1.1, 1.5 / zoom);
      ctx.beginPath();
      const verts = 9;
      for (let v = 0; v < verts; v++) {
        const a = (v / verts) * Math.PI * 2;
        const vr = r * (0.82 + ((v * 37) % 10) * 0.032);
        const vx = Math.cos(a) * vr;
        const vy = Math.sin(a) * vr;
        if (v === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = `rgba(190, 242, 100, ${(0.65 * nestPulse).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.1, 1.4 / zoom);
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.2);
      ctx.lineTo(0, r * 0.08);
      ctx.lineTo(r * 0.46, -r * 0.16);
      ctx.moveTo(0, r * 0.08);
      ctx.lineTo(-r * 0.12, r * 0.48);
      ctx.stroke();
      ctx.restore();
    }

    for (const boid of cluster.boids) {
      if (
        Math.abs(boid.x - camX) > cullHalfW + 40 ||
        Math.abs(boid.y - camY) > cullHalfH + 40
      ) {
        continue;
      }

      const sz = boid.size;
      const pulse = 0.72 + Math.sin(worldTime * 8.5 + boid.phase) * 0.28;

      ctx.save();
      ctx.translate(boid.x, boid.y);
      ctx.rotate(boid.angle);

      // Subtle motion glint wake when provoked
      if (cluster.provoked) {
        ctx.strokeStyle = `rgba(190, 242, 100, ${(0.38 * pulse).toFixed(3)})`;
        ctx.lineWidth = Math.max(1, 1.3 / zoom);
        ctx.beginPath();
        ctx.moveTo(-sz * 0.8, 0);
        ctx.lineTo(-sz * 2.8, 0);
        ctx.stroke();
      }

      // Faceted crystalline chevron-diamond silhouette
      ctx.fillStyle = cluster.provoked ? '#D9F99D' : cluster.color;
      ctx.beginPath();
      ctx.moveTo(sz * 1.45, 0);
      ctx.lineTo(-sz * 0.25, -sz * 0.72);
      ctx.lineTo(-sz * 0.95, 0);
      ctx.lineTo(-sz * 0.25, sz * 0.72);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = cluster.glowColor;
      ctx.lineWidth = Math.max(0.8, 1.1 / zoom);
      ctx.stroke();

      // Inner bright crystalline facet
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.65 * pulse).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sz * 0.25, 0, sz * 0.28, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }
}

function drawAetherJellies(
  ctx: CanvasRenderingContext2D,
  jellies: JellyEntity[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cullHalfW: number,
  cullHalfH: number,
): void {
  for (const jelly of jellies) {
    const pad = 180 * jelly.scale;
    if (
      Math.abs(jelly.x - camX) > cullHalfW + pad ||
      Math.abs(jelly.y - camY) > cullHalfH + pad
    ) {
      continue;
    }

    const s = jelly.scale;
    const bellW = (27 + jelly.contraction * 9.5) * s;
    const bellL = (33 - jelly.contraction * 6.5) * s;

    ctx.save();
    ctx.translate(jelly.x, jelly.y);
    ctx.rotate(jelly.angle);

    // Subtle bio-electric aura (brightens when discharging shockwave)
    const auraR = (54 + jelly.chargeGlow * 28) * s;
    const auraGrad = ctx.createRadialGradient(0, 0, 4 * s, 0, 0, auraR);
    auraGrad.addColorStop(
      0,
      jelly.chargeGlow > 0.15
        ? 'rgba(103, 232, 249, 0.45)'
        : `${jelly.color}38`,
    );
    auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();

    // 1. Trailing translucent bio-filaments behind the bell
    const filamentCount = 5;
    for (let f = 0; f < filamentCount; f++) {
      const frac = f / (filamentCount - 1) - 0.5;
      const rootY = frac * bellW * 1.18;
      const filLen = (72 + (f % 2 === 0 ? 22 : 0)) * s;
      const sway1 =
        Math.sin(worldTime * 3.1 + f * 1.3 + jelly.pulsePhase * Math.PI * 2) *
        10 *
        s;
      const sway2 =
        Math.cos(worldTime * 2.5 + f * 1.7 + jelly.pulsePhase * Math.PI * 2) *
        16 *
        s;

      const filGrad = ctx.createLinearGradient(0, rootY, -filLen, rootY + sway2);
      filGrad.addColorStop(0, `${jelly.filamentColor}BB`);
      filGrad.addColorStop(0.6, `${jelly.color}66`);
      filGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.strokeStyle = filGrad;
      ctx.lineWidth = Math.max(1, (f === 2 ? 2.1 : 1.35) / zoom);
      ctx.beginPath();
      ctx.moveTo(-4 * s, rootY);
      ctx.bezierCurveTo(
        -filLen * 0.35,
        rootY + sway1,
        -filLen * 0.68,
        rootY - sway1 * 0.7,
        -filLen,
        rootY + sway2,
      );
      ctx.stroke();
    }

    // 2. Pulsing translucent jelly bell dome
    const bellGrad = ctx.createRadialGradient(
      bellL * 0.25,
      0,
      3 * s,
      0,
      0,
      Math.max(bellW, bellL) * 1.1,
    );
    bellGrad.addColorStop(0, '#F5F3FFCC');
    bellGrad.addColorStop(0.45, `${jelly.color}99`);
    bellGrad.addColorStop(1, `${jelly.filamentColor}36`);

    ctx.fillStyle = bellGrad;
    ctx.beginPath();
    ctx.moveTo(-4 * s, -bellW);
    ctx.bezierCurveTo(
      bellL * 0.52,
      -bellW * 0.96,
      bellL,
      -bellW * 0.45,
      bellL,
      0,
    );
    ctx.bezierCurveTo(
      bellL,
      bellW * 0.45,
      bellL * 0.52,
      bellW * 0.96,
      -4 * s,
      bellW,
    );
    // Scalloped soft umbrella rim
    ctx.quadraticCurveTo(-11 * s, bellW * 0.5, -5 * s, 0);
    ctx.quadraticCurveTo(-11 * s, -bellW * 0.5, -4 * s, -bellW);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle =
      jelly.chargeGlow > 0.15 ? '#67E8F9EE' : `${jelly.color}CC`;
    ctx.lineWidth = Math.max(1.1, 1.7 / zoom);
    ctx.stroke();

    // 3. Internal glowing nucleus & radial mantle striations
    const corePulse = 0.72 + jelly.contraction * 0.28 + jelly.chargeGlow * 0.4;
    ctx.fillStyle = jelly.chargeGlow > 0.2 ? '#ECFEFF' : '#FAF5FF';
    ctx.globalAlpha = Math.min(1, 0.75 * corePulse);
    ctx.beginPath();
    ctx.ellipse(bellL * 0.34, 0, 8 * s, 5.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.42;
    ctx.strokeStyle = '#E0E7FF';
    ctx.lineWidth = Math.max(0.8, 1.0 / zoom);
    for (const sgn of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(bellL * 0.78, 0);
      ctx.quadraticCurveTo(
        bellL * 0.3,
        sgn * bellW * 0.52,
        -4 * s,
        sgn * bellW * 0.65,
      );
      ctx.stroke();
    }

    ctx.restore();
  }
}

function drawContainmentHalo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  progress: number | undefined,
  zoom: number,
): void {
  if (!progress || progress <= 0.01) return;
  const invZoom = 1 / Math.max(0.45, zoom);
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.28)';
  ctx.lineWidth = Math.max(2.0, 2.8 * invZoom);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#2DD4BF';
  ctx.lineWidth = Math.max(2.4, 3.3 * invZoom);
  ctx.beginPath();
  ctx.arc(
    0,
    0,
    radius,
    -Math.PI * 0.5,
    -Math.PI * 0.5 + Math.min(1, progress) * Math.PI * 2,
  );
  ctx.stroke();
  ctx.restore();
}

function drawGlacialNautiluses(
  ctx: CanvasRenderingContext2D,
  nautiluses: GlacialNautilusEntity[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cullHalfW: number,
  cullHalfH: number,
): void {
  for (const naut of nautiluses) {
    const pad = 95 * naut.scale;
    if (
      Math.abs(naut.x - camX) > cullHalfW + pad ||
      Math.abs(naut.y - camY) > cullHalfH + pad
    ) {
      continue;
    }

    const s = naut.scale;
    ctx.save();
    ctx.translate(naut.x, naut.y);
    ctx.rotate(naut.angle);

    // Subtle cryo aura
    const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 32 * s);
    aura.addColorStop(0, `${naut.ciliaColor}40`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 32 * s, 0, Math.PI * 2);
    ctx.fill();

    // Trailing frost cilia tendrils
    ctx.strokeStyle = `${naut.ciliaColor}BB`;
    ctx.lineWidth = Math.max(1.0, 1.35 / zoom);
    for (let t = -2; t <= 2; t++) {
      const wave = Math.sin(worldTime * 4.2 + naut.phase + t * 0.9) * 5.5 * s;
      ctx.beginPath();
      ctx.moveTo(-6 * s, t * 3.4 * s);
      ctx.quadraticCurveTo(
        -18 * s,
        t * 4.6 * s + wave,
        -30 * s,
        t * 5.8 * s - wave * 0.6,
      );
      ctx.stroke();
    }

    // Coiled crystalline chambered shell
    ctx.fillStyle = `${naut.shellColor}DD`;
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = Math.max(1.1, 1.5 / zoom);
    ctx.beginPath();
    ctx.arc(3 * s, 0, 13.5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Logarithmic spiral chamber lines inside shell
    ctx.strokeStyle = `${naut.ciliaColor}`;
    ctx.lineWidth = Math.max(0.9, 1.2 / zoom);
    ctx.beginPath();
    for (let k = 0; k <= 18; k++) {
      const a = k * 0.42;
      const rr = (k / 18) * 12 * s;
      const sx = 3 * s + Math.cos(a) * rr;
      const sy = Math.sin(a) * rr;
      if (k === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();

    // Luminous cryo-aperture eye
    ctx.fillStyle = '#ECFEFF';
    ctx.beginPath();
    ctx.arc(11 * s, 0, 3.2 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    drawContainmentHalo(ctx, naut.x, naut.y, 26 * s, naut.containmentProgress, zoom);
  }
}

function drawPrismStriders(
  ctx: CanvasRenderingContext2D,
  striders: PrismStriderEntity[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cullHalfW: number,
  cullHalfH: number,
): void {
  for (const st of striders) {
    const pad = 165 * st.scale;
    if (
      Math.abs(st.x - camX) > cullHalfW + pad ||
      Math.abs(st.y - camY) > cullHalfH + pad
    ) {
      continue;
    }

    const s = st.scale;
    const flap = Math.sin(st.wingPhase) * 14 * s;
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.rotate(st.angle);

    // Trailing iridescent prism ribbons
    for (const side of [-1, 1] as const) {
      const rWave = Math.sin(worldTime * 3.1 + st.phase + side) * 14 * s;
      ctx.strokeStyle = `${st.prismColor}AA`;
      ctx.lineWidth = Math.max(1.5, 2.2 / zoom);
      ctx.beginPath();
      ctx.moveTo(-18 * s, side * 12 * s);
      ctx.bezierCurveTo(
        -46 * s,
        side * 22 * s + rWave,
        -76 * s,
        side * 10 * s - rWave,
        -108 * s,
        side * 26 * s + rWave * 0.5,
      );
      ctx.stroke();
    }

    // Sweeping translucent pelagic prism-wings (dual pair)
    for (const side of [-1, 1] as const) {
      const wingGrad = ctx.createLinearGradient(0, 0, -14 * s, side * 66 * s);
      wingGrad.addColorStop(0, `${st.bodyColor}D8`);
      wingGrad.addColorStop(0.6, `${st.prismColor}88`);
      wingGrad.addColorStop(1, `${st.prismColor}18`);
      ctx.fillStyle = wingGrad;
      ctx.strokeStyle = `${st.prismColor}CC`;
      ctx.lineWidth = Math.max(1.1, 1.5 / zoom);

      // Fore wing
      ctx.beginPath();
      ctx.moveTo(26 * s, 0);
      ctx.quadraticCurveTo(10 * s, side * (58 * s + flap * side * 0.4), -14 * s, side * (62 * s + flap * 0.5));
      ctx.quadraticCurveTo(-8 * s, side * 24 * s, -22 * s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Elongated luminous central spine & crest
    ctx.fillStyle = `${st.bodyColor}F0`;
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = Math.max(1.0, 1.4 / zoom);
    ctx.beginPath();
    ctx.moveTo(38 * s, 0);
    ctx.quadraticCurveTo(8 * s, -12 * s, -34 * s, 0);
    ctx.quadraticCurveTo(8 * s, 12 * s, 38 * s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Prismatic dorsal core nodes
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = k % 2 === 0 ? '#FFFFFF' : st.prismColor;
      ctx.beginPath();
      ctx.arc((18 - k * 12) * s, 0, (3.4 - k * 0.45) * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    drawContainmentHalo(ctx, st.x, st.y, 48 * s, st.containmentProgress, zoom);
  }
}

function drawSolarDrifters(
  ctx: CanvasRenderingContext2D,
  drifters: SolarDrifterEntity[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cullHalfW: number,
  cullHalfH: number,
): void {
  for (const dr of drifters) {
    const pad = 95 * dr.scale;
    if (
      Math.abs(dr.x - camX) > cullHalfW + pad ||
      Math.abs(dr.y - camY) > cullHalfH + pad
    ) {
      continue;
    }

    const s = dr.scale;
    const ripple = Math.sin(dr.sailPhase) * 6 * s;
    ctx.save();
    ctx.translate(dr.x, dr.y);
    ctx.rotate(dr.angle);

    // Warm incandescent solar glow
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 30 * s);
    glow.addColorStop(0, `${dr.coreColor}77`);
    glow.addColorStop(0.55, `${dr.sailColor}33`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 30 * s, 0, Math.PI * 2);
    ctx.fill();

    // Gossamer magnetic plasma sails
    for (const side of [-1, 1] as const) {
      ctx.fillStyle = `${dr.sailColor}55`;
      ctx.strokeStyle = `${dr.sailColor}DD`;
      ctx.lineWidth = Math.max(1.0, 1.3 / zoom);
      ctx.beginPath();
      ctx.moveTo(12 * s, 0);
      ctx.quadraticCurveTo(
        -2 * s,
        side * (24 * s + ripple * 0.45),
        -26 * s,
        side * (16 * s - ripple * 0.3),
      );
      ctx.quadraticCurveTo(-12 * s, side * 6 * s, -10 * s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Glowing teardrop polyp core
    ctx.fillStyle = dr.coreColor;
    ctx.strokeStyle = '#FFFBEB';
    ctx.lineWidth = Math.max(1.0, 1.3 / zoom);
    ctx.beginPath();
    ctx.ellipse(2 * s, 0, 10 * s, 6.2 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hot filament center
    const pulse = 0.8 + 0.2 * Math.sin(worldTime * 8 + dr.sailPhase);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(4 * s, 0, 3.2 * s * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    drawContainmentHalo(ctx, dr.x, dr.y, 24 * s, dr.containmentProgress, zoom);
  }
}

export function drawSpaceborneEcosystem(
  ctx: CanvasRenderingContext2D,
  ecology: SectorEcologyState,
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
): void {
  const nautiluses = ecology.nautiluses ?? [];
  const striders = ecology.striders ?? [];
  const drifters = ecology.drifters ?? [];

  if (
    ecology.leviathans.length === 0 &&
    ecology.mantas.length === 0 &&
    ecology.swarmerClusters.length === 0 &&
    ecology.jellies.length === 0 &&
    nautiluses.length === 0 &&
    striders.length === 0 &&
    drifters.length === 0 &&
    ecology.effects.length === 0
  ) {
    return;
  }

  const cullHalfW = cssWidth / (2 * zoom) + 120;
  const cullHalfH = cssHeight / (2 * zoom) + 120;

  if (ecology.effects.length > 0) {
    drawBioEffectRings(ctx, ecology.effects, worldTime, zoom);
  }
  if (ecology.leviathans.length > 0) {
    drawVoidLeviathans(
      ctx,
      ecology.leviathans,
      worldTime,
      zoom,
      camX,
      camY,
      cullHalfW,
      cullHalfH,
    );
    for (const lev of ecology.leviathans) {
      drawContainmentHalo(ctx, lev.x, lev.y, 58 * lev.scale, lev.containmentProgress, zoom);
    }
  }
  if (ecology.mantas.length > 0) {
    drawCoronaMantas(
      ctx,
      ecology.mantas,
      worldTime,
      zoom,
      camX,
      camY,
      cullHalfW,
      cullHalfH,
    );
    for (const manta of ecology.mantas) {
      drawContainmentHalo(ctx, manta.x, manta.y, 34 * manta.scale, manta.containmentProgress, zoom);
    }
  }
  if (ecology.swarmerClusters.length > 0) {
    drawSwarmerClusters(
      ctx,
      ecology.swarmerClusters,
      worldTime,
      zoom,
      camX,
      camY,
      cullHalfW,
      cullHalfH,
    );
    for (const cluster of ecology.swarmerClusters) {
      drawContainmentHalo(ctx, cluster.nestX, cluster.nestY, 54, cluster.containmentProgress, zoom);
    }
  }
  if (ecology.jellies.length > 0) {
    drawAetherJellies(
      ctx,
      ecology.jellies,
      worldTime,
      zoom,
      camX,
      camY,
      cullHalfW,
      cullHalfH,
    );
    for (const jelly of ecology.jellies) {
      drawContainmentHalo(ctx, jelly.x, jelly.y, 36 * jelly.scale, jelly.containmentProgress, zoom);
    }
  }
  if (nautiluses.length > 0) {
    drawGlacialNautiluses(
      ctx,
      nautiluses,
      worldTime,
      zoom,
      camX,
      camY,
      cullHalfW,
      cullHalfH,
    );
  }
  if (striders.length > 0) {
    drawPrismStriders(
      ctx,
      striders,
      worldTime,
      zoom,
      camX,
      camY,
      cullHalfW,
      cullHalfH,
    );
  }
  if (drifters.length > 0) {
    drawSolarDrifters(
      ctx,
      drifters,
      worldTime,
      zoom,
      camX,
      camY,
      cullHalfW,
      cullHalfH,
    );
  }
}
