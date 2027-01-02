import { getVoidRacerSprite } from '../assets/leisureSprites';
import {
  sampleCircuitPoint,
  sampleRacerAtTime,
} from '../simulation/leisure/voidRace';
import type { VoidRaceSimulationResult } from '../types/universe';

const LANE_OFFSETS = [-0.042, -0.014, 0.014, 0.042] as const;

export interface VoidRaceTrackRenderParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  race: VoidRaceSimulationResult;
  playbackTime: number;
  /** Optional countdown label ('3' | '2' | '1' | 'GO!') displayed at start gate. */
  countdownLabel?: string | null;
}

/**
 * Pure canvas renderer for the Void Race Deck live holographic system circuit.
 * Renders the Catmull-Rom orbital track, asteroid chicanes, start/finish gate,
 * dynamic thruster trails, and all 4 top-down racing ship sprites.
 */
export function renderVoidRaceTrack({
  ctx,
  width,
  height,
  race,
  playbackTime,
  countdownLabel,
}: VoidRaceTrackRenderParams): void {
  ctx.clearRect(0, 0, width, height);

  const cx = width * 0.5;
  const cy = height * 0.5;
  const scaleX = width * 0.44;
  const scaleY = height * 0.42;

  const toCanvas = (nx: number, ny: number) => ({
    x: cx + nx * scaleX,
    y: cy + ny * scaleY,
  });

  // 1. Deep holographic obsidian telemetry backdrop
  const bg = ctx.createRadialGradient(cx, cy, 12, cx, cy, Math.max(width, height) * 0.65);
  bg.addColorStop(0, '#140B28');
  bg.addColorStop(0.55, '#09091A');
  bg.addColorStop(1, '#050610');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle polar telemetry rings & crosshairs
  ctx.save();
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.09)';
  ctx.lineWidth = 1;
  for (const rFrac of [0.25, 0.5, 0.78]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, scaleX * rFrac, scaleY * rFrac, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx - scaleX * 0.95, cy);
  ctx.lineTo(cx + scaleX * 0.95, cy);
  ctx.moveTo(cx, cy - scaleY * 0.95);
  ctx.lineTo(cx, cy + scaleY * 0.95);
  ctx.stroke();
  ctx.restore();

  // 2. Sample smooth closed orbital spline
  const sampleCount = 160;
  const splinePts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < sampleCount; i++) {
    const u = i / sampleCount;
    const p = sampleCircuitPoint(race.trackNodes, u, 0);
    splinePts.push(toCanvas(p.x, p.y));
  }

  const traceTrackPath = () => {
    ctx.beginPath();
    splinePts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
  };

  // Outer magenta/cyan neon bloom ribbon
  ctx.save();
  traceTrackPath();
  ctx.strokeStyle = 'rgba(244, 114, 182, 0.24)';
  ctx.lineWidth = 26;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Dark obsidian racing lane
  traceTrackPath();
  ctx.strokeStyle = 'rgba(10, 12, 28, 0.92)';
  ctx.lineWidth = 18;
  ctx.stroke();

  // Crisp cyan circuit rails
  traceTrackPath();
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Animated dashed centerline chevrons
  traceTrackPath();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.lineWidth = 1.1;
  ctx.setLineDash([6, 10]);
  ctx.lineDashOffset = -(playbackTime * 28);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 3. Chicane markers & celestial landmarks
  race.trackNodes.forEach((node) => {
    const pt = toCanvas(node.x, node.y);
    if (node.isChicane) {
      ctx.save();
      ctx.translate(pt.x, pt.y);
      const pulse = 0.5 + 0.5 * Math.sin(playbackTime * 5);
      ctx.strokeStyle = `rgba(244, 114, 182, ${0.42 + pulse * 0.35})`;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Micro-asteroid buoys flanking the chicane
      ctx.fillStyle = '#FBBF24';
      for (const [ox, oy] of [
        [-11, -7],
        [10, 8],
        [-8, 10],
      ]) {
        ctx.beginPath();
        ctx.arc(ox, oy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (node.landmarkName && node.landmarkName !== 'Start / Finish Gate') {
      ctx.save();
      ctx.font = '500 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = node.isChicane
        ? 'rgba(244, 114, 182, 0.85)'
        : 'rgba(148, 163, 184, 0.72)';
      const offsetY = node.y < 0 ? -18 : 22;
      ctx.fillText(node.landmarkName.toUpperCase(), pt.x, pt.y + offsetY);
      ctx.restore();
    }
  });

  // 4. Checkered Start / Finish neon gate at u = 0
  const startSample = sampleCircuitPoint(race.trackNodes, 0, 0);
  const startCanvas = toCanvas(startSample.x, startSample.y);
  ctx.save();
  ctx.translate(startCanvas.x, startCanvas.y);
  ctx.rotate(startSample.angle + Math.PI / 2);
  const gateHalfW = 14;
  ctx.strokeStyle = '#FBBF24';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-gateHalfW, 0);
  ctx.lineTo(gateHalfW, 0);
  ctx.stroke();
  // Checkered notches
  for (let i = -2; i <= 2; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#FEF08A' : '#0F172A';
    ctx.fillRect(i * 4.8 - 2.2, -2.2, 4.4, 4.4);
  }
  // Dual glowing gate pylons
  ctx.fillStyle = '#22D3EE';
  ctx.beginPath();
  ctx.arc(-gateHalfW - 2, 0, 3.2, 0, Math.PI * 2);
  ctx.arc(gateHalfW + 2, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 5. Compute current live positions & ranks for all 4 racers
  const liveStates = race.racers.map((racer, idx) => {
    const sample = sampleRacerAtTime(racer, playbackTime);
    const laneOffset = LANE_OFFSETS[idx % LANE_OFFSETS.length];
    const pos = sampleCircuitPoint(
      race.trackNodes,
      sample.lapProgress,
      laneOffset,
    );
    const canvasPt = toCanvas(pos.x, pos.y);
    return {
      racer,
      idx,
      laneOffset,
      sample,
      pos,
      canvasPt,
    };
  });

  // Sort to assign live P1..P4 rank badges
  const rankedOrder = [...liveStates].sort(
    (a, b) => b.sample.lapProgress - a.sample.lapProgress,
  );
  const liveRankById = new Map<string, number>();
  rankedOrder.forEach((item, rIdx) => {
    liveRankById.set(item.racer.racerId, rIdx + 1);
  });

  // Draw thruster trails first so ships always layer cleanly on top
  for (const item of liveStates) {
    const { racer, laneOffset, sample } = item;
    const trailSteps = sample.isSurging ? 18 : 12;
    const trailSpan = sample.isSurging ? 0.085 : 0.048;

    ctx.save();
    ctx.lineCap = 'round';
    for (let s = 0; s < trailSteps; s++) {
      const f0 = s / trailSteps;
      const f1 = (s + 1) / trailSteps;
      const u0 = sample.lapProgress - f0 * trailSpan;
      const u1 = sample.lapProgress - f1 * trailSpan;
      if (u1 < 0) break;
      const p0 = toCanvas(
        sampleCircuitPoint(race.trackNodes, u0, laneOffset).x,
        sampleCircuitPoint(race.trackNodes, u0, laneOffset).y,
      );
      const p1 = toCanvas(
        sampleCircuitPoint(race.trackNodes, u1, laneOffset).x,
        sampleCircuitPoint(race.trackNodes, u1, laneOffset).y,
      );
      ctx.strokeStyle = racer.accentHex;
      ctx.globalAlpha = (1 - f0) * (sample.isSurging ? 0.85 : 0.55);
      ctx.lineWidth = Math.max(1.2, (1 - f0) * (sample.isSurging ? 6.0 : 3.6));
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw each racer sprite + wager ring + live P-badge
  for (const item of liveStates) {
    const { racer, sample, pos, canvasPt } = item;
    const isWagered = racer.racerId === race.wageredRacerId;
    const sprite = getVoidRacerSprite(racer.hullId);
    const shipSize = isWagered ? 27 : 23;

    ctx.save();
    ctx.translate(canvasPt.x, canvasPt.y);

    // Highlight halo for player's wagered racer or active afterburner surge
    if (isWagered || sample.isSurging) {
      const haloR = isWagered ? 17 : 14;
      ctx.strokeStyle = sample.isSurging ? '#FBBF24' : racer.accentHex;
      ctx.lineWidth = isWagered ? 1.8 : 1.3;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Rotate sprite cleanly along track tangent (sprites face UP = -PI/2)
    ctx.save();
    ctx.rotate(pos.angle + Math.PI / 2);
    if (sprite) {
      ctx.drawImage(
        sprite,
        -shipSize * 0.5,
        -shipSize * 0.5,
        shipSize,
        shipSize,
      );
    } else {
      ctx.fillStyle = racer.accentHex;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(7, 8);
      ctx.lineTo(0, 5);
      ctx.lineTo(-7, 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Compact live rank pill
    const rank = liveRankById.get(racer.racerId) ?? 4;
    ctx.font = '700 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = isWagered ? '#FDE047' : racer.accentHex;
    ctx.fillText(`P${rank}`, 0, -15);
    ctx.restore();
  }

  // 6. Countdown Overlay at Launch
  if (countdownLabel) {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 6, 16, 0.52)';
    ctx.fillRect(0, 0, width, height);
    ctx.font = '800 44px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = countdownLabel === 'GO!' ? '#34D399' : '#FBBF24';
    ctx.shadowColor =
      countdownLabel === 'GO!'
        ? 'rgba(52, 211, 153, 0.8)'
        : 'rgba(251, 191, 36, 0.8)';
    ctx.shadowBlur = 22;
    ctx.fillText(countdownLabel, cx, cy);
    ctx.restore();
  }
}
