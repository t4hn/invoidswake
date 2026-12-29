import type { NpcFaction, StationSkinId, Vec2 } from '../types/universe';
import { STATION_SKIN_CATALOG } from '../simulation/stationSkins';
import { setLruMapEntry } from './utils';

export type NpcOutpostArchetype =
  | 'INDUSTRIAL_RING'
  | 'TRI_WING_BASTION'
  | 'RELAY_SPIRE'
  | 'HEX_CITADEL';

export type NpcOutpostVisualChoice =
  | { kind: 'SPRITE'; skinId: StationSkinId }
  | { kind: 'PROCEDURAL'; archetype: NpcOutpostArchetype };

export interface OutpostDynamicAnchors {
  /** Normalized coordinates (relative to stationRadius = 1) for blinking tip strobes. */
  strobes: readonly Vec2[];
  /** Normalized docking approach lanes for sequential runway guide pips. */
  runways: readonly { from: Vec2; to: Vec2 }[];
  /** Normalized central beacon core radius. */
  coreRadius: number;
  /** Gentle rotation rate in radians per second. */
  spinRate: number;
  /** Outer hull extent relative to stationRadius (used to fit sprite drawImage). */
  extentScale: number;
}

export interface CachedNpcOutpostSprite {
  archetype: NpcOutpostArchetype;
  canvas: HTMLCanvasElement;
  /** Internal canvas pixel size (square). */
  size: number;
  /** Base radius in sprite pixel space corresponding to normalized radius = 1. */
  baseRadius: number;
  anchors: OutpostDynamicAnchors;
}

const SPRITE_SIZE = 256;
const BASE_RADIUS = 82;
const HALF = SPRITE_SIZE / 2;

const spriteCache = new Map<string, CachedNpcOutpostSprite>();

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministically maps an NPC faction to one of 4 architectural outpost silhouettes.
 * Prefers matching the outpost's generated name suffix, with a stable hash fallback.
 */
export function resolveNpcOutpostArchetype(
  faction: Pick<NpcFaction, 'id' | 'outpost'>,
): NpcOutpostArchetype {
  const name = faction.outpost.stationName.toLowerCase();
  if (name.includes('bastion') || name.includes('hold')) {
    return 'TRI_WING_BASTION';
  }
  if (name.includes('relay') || name.includes('spire') || name.includes('watch')) {
    return 'RELAY_SPIRE';
  }
  if (name.includes('citadel')) {
    return 'HEX_CITADEL';
  }
  if (name.includes('anchorage') || name.includes('station')) {
    return 'INDUSTRIAL_RING';
  }

  const fallback: readonly NpcOutpostArchetype[] = [
    'INDUSTRIAL_RING',
    'TRI_WING_BASTION',
    'RELAY_SPIRE',
    'HEX_CITADEL',
  ];
  return fallback[hashString(faction.id) % fallback.length];
}

const NPC_MIXED_VISUAL_POOL: readonly NpcOutpostVisualChoice[] = [
  ...STATION_SKIN_CATALOG.map(
    (s): NpcOutpostVisualChoice => ({ kind: 'SPRITE', skinId: s.id }),
  ),
  { kind: 'PROCEDURAL', archetype: 'INDUSTRIAL_RING' },
  { kind: 'PROCEDURAL', archetype: 'TRI_WING_BASTION' },
  { kind: 'PROCEDURAL', archetype: 'RELAY_SPIRE' },
  { kind: 'PROCEDURAL', archetype: 'HEX_CITADEL' },
];

/**
 * Deterministically assigns each NPC enclave outpost a visual from the mixed pool
 * combining the shared high-res station sprites and the 4 procedural archetypes.
 */
export function resolveNpcOutpostVisual(
  faction: Pick<NpcFaction, 'id' | 'outpost'>,
): NpcOutpostVisualChoice {
  const h = hashString(`${faction.id}::${faction.outpost.stationName}`);
  const picked = NPC_MIXED_VISUAL_POOL[h % NPC_MIXED_VISUAL_POOL.length];
  if (picked.kind === 'SPRITE') {
    return picked;
  }
  return { kind: 'PROCEDURAL', archetype: resolveNpcOutpostArchetype(faction) };
}

function getAnchorsForArchetype(
  archetype: NpcOutpostArchetype,
): OutpostDynamicAnchors {
  switch (archetype) {
    case 'INDUSTRIAL_RING':
      return {
        strobes: [
          { x: 1.38, y: 0 },
          { x: -1.38, y: 0 },
          { x: 0, y: 1.18 },
          { x: 0, y: -1.18 },
        ],
        runways: [
          { from: { x: 1.32, y: 0 }, to: { x: 0.68, y: 0 } },
          { from: { x: -1.32, y: 0 }, to: { x: -0.68, y: 0 } },
        ],
        coreRadius: 0.2,
        spinRate: 0.055,
        extentScale: 1.56,
      };
    case 'TRI_WING_BASTION': {
      const strobes: Vec2[] = [];
      const runways: { from: Vec2; to: Vec2 }[] = [];
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
        strobes.push({ x: Math.cos(a) * 1.34, y: Math.sin(a) * 1.34 });
        runways.push({
          from: { x: Math.cos(a) * 1.24, y: Math.sin(a) * 1.24 },
          to: { x: Math.cos(a) * 0.56, y: Math.sin(a) * 0.56 },
        });
      }
      return {
        strobes,
        runways,
        coreRadius: 0.21,
        spinRate: 0.04,
        extentScale: 1.56,
      };
    }
    case 'RELAY_SPIRE':
      return {
        strobes: [
          { x: 1.42, y: 0 },
          { x: -1.42, y: 0 },
          { x: 0, y: 1.36 },
          { x: 0, y: -1.36 },
        ],
        runways: [
          { from: { x: 0, y: 1.26 }, to: { x: 0, y: 0.54 } },
          { from: { x: 0, y: -1.26 }, to: { x: 0, y: -0.54 } },
        ],
        coreRadius: 0.17,
        spinRate: 0.09,
        extentScale: 1.56,
      };
    case 'HEX_CITADEL': {
      const strobes: Vec2[] = [];
      const runways: { from: Vec2; to: Vec2 }[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        strobes.push({ x: Math.cos(a) * 1.28, y: Math.sin(a) * 1.28 });
        if (i % 2 === 0) {
          runways.push({
            from: { x: Math.cos(a) * 1.2, y: Math.sin(a) * 1.2 },
            to: { x: Math.cos(a) * 0.56, y: Math.sin(a) * 0.56 },
          });
        }
      }
      return {
        strobes,
        runways,
        coreRadius: 0.22,
        spinRate: 0.045,
        extentScale: 1.56,
      };
    }
  }
}

function drawPolygonPath(
  ctx: CanvasRenderingContext2D,
  sides: number,
  radius: number,
  offsetAngle = 0,
): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = offsetAngle + (i * Math.PI * 2) / sides;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawWindowBand(
  ctx: CanvasRenderingContext2D,
  radius: number,
  count: number,
  arcSpan: number,
  color: string,
  width = 2.4,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  const step = (Math.PI * 2) / count;
  for (let i = 0; i < count; i++) {
    const a = i * step;
    ctx.beginPath();
    ctx.arc(0, 0, radius, a - arcSpan * 0.5, a + arcSpan * 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawIndustrialRing(
  ctx: CanvasRenderingContext2D,
  r: number,
  colorHex: string,
  colorRgb: string,
): void {
  // Extended docking gantry booms along +/- X
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.scale(dir, 1);

    // Gantry arms
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.6;
    ctx.fillRect(r * 0.56, -r * 0.14, r * 0.78, r * 0.28);
    ctx.strokeRect(r * 0.56, -r * 0.14, r * 0.78, r * 0.28);

    // Recessed docking trough
    ctx.fillStyle = '#090F1D';
    ctx.fillRect(r * 0.66, -r * 0.065, r * 0.62, r * 0.13);

    // Docking clamp jaws at tip
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(r * 1.28, -r * 0.18);
    ctx.lineTo(r * 1.4, -r * 0.12);
    ctx.lineTo(r * 1.4, -r * 0.06);
    ctx.lineTo(r * 1.26, -r * 0.09);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(r * 1.28, r * 0.18);
    ctx.lineTo(r * 1.4, r * 0.12);
    ctx.lineTo(r * 1.4, r * 0.06);
    ctx.lineTo(r * 1.26, r * 0.09);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Accent stripe
    ctx.fillStyle = `rgba(${colorRgb}, 0.75)`;
    ctx.fillRect(r * 0.82, -r * 0.14, r * 0.14, r * 0.035);
    ctx.fillRect(r * 0.82, r * 0.105, r * 0.14, r * 0.035);
    ctx.restore();
  }

  // Paired cargo silos / fuel pods on +/- Y
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.scale(1, dir);
    for (const sx of [-r * 0.22, r * 0.22]) {
      const grad = ctx.createLinearGradient(sx - r * 0.1, 0, sx + r * 0.1, 0);
      grad.addColorStop(0, '#0F172A');
      grad.addColorStop(0.45, '#475569');
      grad.addColorStop(1, '#1E293B');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(sx - r * 0.095, r * 0.78, r * 0.19, r * 0.34, 6);
      ctx.fill();
      ctx.stroke();

      // Tank band
      ctx.fillStyle = `rgba(${colorRgb}, 0.6)`;
      ctx.fillRect(sx - r * 0.09, r * 0.92, r * 0.18, r * 0.05);
    }
    // Small mast between silos
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.84);
    ctx.lineTo(0, r * 1.18);
    ctx.stroke();
    ctx.restore();
  }

  // 4 structural cross-truss spokes
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.4;
    ctx.fillRect(r * 0.28, -r * 0.075, r * 0.56, r * 0.15);
    ctx.strokeRect(r * 0.28, -r * 0.075, r * 0.56, r * 0.15);
    // Truss diagonals
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(r * 0.34, -r * 0.06);
    ctx.lineTo(r * 0.48, r * 0.06);
    ctx.lineTo(r * 0.62, -r * 0.06);
    ctx.stroke();
    ctx.restore();
  }

  // Outer heavy torus ring (metallic gradient)
  const ringGrad = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.62, 0, 0, r * 0.98);
  ringGrad.addColorStop(0, '#1E293B');
  ringGrad.addColorStop(0.5, '#334155');
  ringGrad.addColorStop(1, '#0F172A');

  ctx.beginPath();
  ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
  ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2, true);
  ctx.fillStyle = ringGrad;
  ctx.fill();

  // Outer & inner rim strokes
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#64748B';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
  ctx.stroke();

  // Armor panel seam lines around torus
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12 + Math.PI / 24;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.69, Math.sin(a) * r * 0.69);
    ctx.lineTo(Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94);
    ctx.stroke();
  }

  // Warm interior viewport window pips along habitat ring
  drawWindowBand(ctx, r * 0.815, 16, 0.08, 'rgba(254, 243, 199, 0.78)', 2.4);

  // Inner stepped central command hub
  const hubGrad = ctx.createRadialGradient(-r * 0.1, -r * 0.1, r * 0.04, 0, 0, r * 0.44);
  hubGrad.addColorStop(0, '#475569');
  hubGrad.addColorStop(0.6, '#1E293B');
  hubGrad.addColorStop(1, '#0F172A');
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner glowing reactor collar
  ctx.strokeStyle = `rgba(${colorRgb}, 0.75)`;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.27, 0, Math.PI * 2);
  ctx.stroke();
}

function drawTriWingBastion(
  ctx: CanvasRenderingContext2D,
  r: number,
  colorHex: string,
  colorRgb: string,
): void {
  // Secondary deflector fins / antenna pylons between wings
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 3 + Math.PI / 6);
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(r * 0.45, -r * 0.08);
    ctx.lineTo(r * 0.88, -r * 0.03);
    ctx.lineTo(r * 0.88, r * 0.03);
    ctx.lineTo(r * 0.45, r * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Three massive swept armored wedge wings
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 3 - Math.PI / 2);

    const wingGrad = ctx.createLinearGradient(r * 0.35, -r * 0.38, r * 1.25, r * 0.38);
    wingGrad.addColorStop(0, '#334155');
    wingGrad.addColorStop(0.55, '#1E293B');
    wingGrad.addColorStop(1, '#0F172A');

    // Outer swept wing hull
    ctx.fillStyle = wingGrad;
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(r * 0.36, -r * 0.3);
    ctx.lineTo(r * 0.78, -r * 0.44);
    ctx.lineTo(r * 1.26, -r * 0.16);
    ctx.lineTo(r * 1.34, 0);
    ctx.lineTo(r * 1.26, r * 0.16);
    ctx.lineTo(r * 0.78, r * 0.44);
    ctx.lineTo(r * 0.36, r * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Recessed armored trench
    ctx.fillStyle = '#090F1D';
    ctx.beginPath();
    ctx.moveTo(r * 0.48, -r * 0.08);
    ctx.lineTo(r * 1.24, -r * 0.05);
    ctx.lineTo(r * 1.24, r * 0.05);
    ctx.lineTo(r * 0.48, r * 0.08);
    ctx.closePath();
    ctx.fill();

    // Faction chevron accent stripes
    ctx.fillStyle = `rgba(${colorRgb}, 0.85)`;
    ctx.beginPath();
    ctx.moveTo(r * 0.72, -r * 0.34);
    ctx.lineTo(r * 0.92, -r * 0.25);
    ctx.lineTo(r * 0.88, -r * 0.15);
    ctx.lineTo(r * 0.66, -r * 0.24);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(r * 0.72, r * 0.34);
    ctx.lineTo(r * 0.92, r * 0.25);
    ctx.lineTo(r * 0.88, r * 0.15);
    ctx.lineTo(r * 0.66, r * 0.24);
    ctx.closePath();
    ctx.fill();

    // Outer bastion edge trim
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(r * 0.78, -r * 0.44);
    ctx.lineTo(r * 1.26, -r * 0.16);
    ctx.lineTo(r * 1.34, 0);
    ctx.lineTo(r * 1.26, r * 0.16);
    ctx.lineTo(r * 0.78, r * 0.44);
    ctx.stroke();

    // Tiny warm viewport pips on wing shoulders
    ctx.fillStyle = 'rgba(254, 243, 199, 0.75)';
    for (let w = 0; w < 3; w++) {
      ctx.fillRect(r * (0.56 + w * 0.09), -r * 0.2, 3.2, 2.2);
      ctx.fillRect(r * (0.56 + w * 0.09), r * 0.2 - 2.2, 3.2, 2.2);
    }

    ctx.restore();
  }

  // Reinforced hex central citadel core
  const coreGrad = ctx.createRadialGradient(-r * 0.08, -r * 0.08, r * 0.06, 0, 0, r * 0.56);
  coreGrad.addColorStop(0, '#475569');
  coreGrad.addColorStop(0.6, '#1E293B');
  coreGrad.addColorStop(1, '#0F172A');
  drawPolygonPath(ctx, 6, r * 0.54, Math.PI / 6);
  ctx.fillStyle = coreGrad;
  ctx.fill();
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Inner shielded reactor pit
  drawPolygonPath(ctx, 6, r * 0.32, 0);
  ctx.fillStyle = '#090F1D';
  ctx.fill();
  ctx.strokeStyle = `rgba(${colorRgb}, 0.8)`;
  ctx.lineWidth = 1.8;
  ctx.stroke();
}

function drawRelaySpire(
  ctx: CanvasRenderingContext2D,
  r: number,
  colorHex: string,
  colorRgb: string,
): void {
  // Diagonal bracing struts from core to booms
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.65)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) {
    const a1 = (i * Math.PI) / 2;
    const a2 = ((i + 1) * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a1) * r * 0.54, Math.sin(a1) * r * 0.54);
    ctx.lineTo(Math.cos(a2) * r * 0.54, Math.sin(a2) * r * 0.54);
    ctx.stroke();
  }

  // +/- X: Long solar/collector array booms
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.scale(dir, 1);

    // Central boom spine
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.4;
    ctx.fillRect(r * 0.36, -r * 0.045, r * 1.04, r * 0.09);
    ctx.strokeRect(r * 0.36, -r * 0.045, r * 1.04, r * 0.09);

    // Paired solar wings (top & bottom)
    for (const wy of [-1, 1]) {
      ctx.save();
      ctx.scale(1, wy);
      const panelGrad = ctx.createLinearGradient(r * 0.54, r * 0.1, r * 1.28, r * 0.36);
      panelGrad.addColorStop(0, '#0C1A33');
      panelGrad.addColorStop(0.5, '#172E54');
      panelGrad.addColorStop(1, '#0F1F3D');
      ctx.fillStyle = panelGrad;
      ctx.strokeStyle = colorHex;
      ctx.lineWidth = 1.5;
      ctx.fillRect(r * 0.54, r * 0.1, r * 0.72, r * 0.25);
      ctx.strokeRect(r * 0.54, r * 0.1, r * 0.72, r * 0.25);

      // Fine photovoltaic cell grid lines
      ctx.strokeStyle = `rgba(${colorRgb}, 0.32)`;
      ctx.lineWidth = 1;
      for (let gx = 1; gx < 5; gx++) {
        const px = r * (0.54 + (0.72 * gx) / 5);
        ctx.beginPath();
        ctx.moveTo(px, r * 0.1);
        ctx.lineTo(px, r * 0.35);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(r * 0.54, r * 0.225);
      ctx.lineTo(r * 1.26, r * 0.225);
      ctx.stroke();
      ctx.restore();
    }

    // Endcap transceiver node
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(r * 1.38, 0, r * 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  // +/- Y: Comms dish booms & twin antenna prongs
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.scale(1, dir);

    // Truss mast
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-r * 0.065, r * 0.38, r * 0.13, r * 0.84);
    ctx.strokeRect(-r * 0.065, r * 0.38, r * 0.13, r * 0.84);

    // Cross-bracing inside mast
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
    ctx.lineWidth = 1;
    for (let k = 0; k < 4; k++) {
      const y0 = r * (0.45 + k * 0.18);
      ctx.beginPath();
      ctx.moveTo(-r * 0.06, y0);
      ctx.lineTo(r * 0.06, y0 + r * 0.12);
      ctx.stroke();
    }

    // Twin antenna prongs at tip
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-r * 0.055, r * 1.2);
    ctx.lineTo(-r * 0.055, r * 1.36);
    ctx.moveTo(r * 0.055, r * 1.2);
    ctx.lineTo(r * 0.055, r * 1.36);
    ctx.stroke();

    // Parabolic relay dish mounted at y = 0.94
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, r * 1.02, r * 0.24, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.95, r * 0.2, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.restore();
  }

  // Outer sensor collar ring
  ctx.strokeStyle = `rgba(${colorRgb}, 0.55)`;
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Compact octagonal central hub
  const hubGrad = ctx.createRadialGradient(-r * 0.08, -r * 0.08, r * 0.05, 0, 0, r * 0.42);
  hubGrad.addColorStop(0, '#475569');
  hubGrad.addColorStop(0.55, '#1E293B');
  hubGrad.addColorStop(1, '#0F172A');
  drawPolygonPath(ctx, 8, r * 0.4, Math.PI / 8);
  ctx.fillStyle = hubGrad;
  ctx.fill();
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Window dots
  drawWindowBand(ctx, r * 0.29, 8, 0.14, 'rgba(254, 243, 199, 0.72)', 2.1);
}

function drawHexCitadel(
  ctx: CanvasRenderingContext2D,
  r: number,
  colorHex: string,
  colorRgb: string,
): void {
  // 6 heavy radial buttress bridges + exterior docking clamps
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 6);

    // Bridge arm
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.4;
    ctx.fillRect(r * 0.4, -r * 0.11, r * 0.62, r * 0.22);
    ctx.strokeRect(r * 0.4, -r * 0.11, r * 0.62, r * 0.22);

    // Outer defense pylon / clamp jutting past vertex
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(r * 0.96, -r * 0.13);
    ctx.lineTo(r * 1.24, -r * 0.06);
    ctx.lineTo(r * 1.24, r * 0.06);
    ctx.lineTo(r * 0.96, r * 0.13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Recessed accent stripe
    ctx.fillStyle = `rgba(${colorRgb}, 0.7)`;
    ctx.fillRect(r * 1.02, -r * 0.025, r * 0.16, r * 0.05);

    ctx.restore();
  }

  // Outer hexagonal fortress wall (hollow ring)
  const wallGrad = ctx.createRadialGradient(-r * 0.15, -r * 0.15, r * 0.62, 0, 0, r * 1.06);
  wallGrad.addColorStop(0, '#334155');
  wallGrad.addColorStop(0.55, '#1E293B');
  wallGrad.addColorStop(1, '#0F172A');

  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6;
    const x = Math.cos(a) * r * 1.02;
    const y = Math.sin(a) * r * 1.02;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  for (let i = 5; i >= 0; i--) {
    const a = (i * Math.PI * 2) / 6;
    const x = Math.cos(a) * r * 0.74;
    const y = Math.sin(a) * r * 0.74;
    if (i === 5) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = wallGrad;
  ctx.fill('evenodd');

  // Crisp outer & inner fortress borders
  drawPolygonPath(ctx, 6, r * 1.02, 0);
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  drawPolygonPath(ctx, 6, r * 0.74, 0);
  ctx.strokeStyle = '#64748B';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Corner bastion turret nodes
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6;
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88, r * 0.085, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Inner recessed citadel command deck
  const innerGrad = ctx.createRadialGradient(-r * 0.08, -r * 0.08, r * 0.04, 0, 0, r * 0.56);
  innerGrad.addColorStop(0, '#475569');
  innerGrad.addColorStop(0.65, '#1E293B');
  innerGrad.addColorStop(1, '#0F172A');
  drawPolygonPath(ctx, 6, r * 0.54, 0);
  ctx.fillStyle = innerGrad;
  ctx.fill();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Viewport galleries along inner hex faces
  drawWindowBand(ctx, r * 0.41, 6, 0.28, 'rgba(254, 243, 199, 0.72)', 2.4);

  // Reactor aperture ring + precision crosshair ticks
  ctx.strokeStyle = `rgba(${colorRgb}, 0.85)`;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = `rgba(${colorRgb}, 0.48)`;
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.28, Math.sin(a) * r * 0.28);
    ctx.lineTo(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36);
    ctx.stroke();
  }
}

/**
 * Returns a cached high-resolution offscreen vector sprite for the given NPC faction.
 * Returns null if `document` is unavailable (e.g. non-DOM test environments).
 */
export function getCachedNpcOutpostSprite(
  faction: Pick<NpcFaction, 'id' | 'colorHex' | 'colorRgb' | 'outpost'>,
): CachedNpcOutpostSprite | null {
  if (typeof document === 'undefined') return null;

  const archetype = resolveNpcOutpostArchetype(faction);
  const key = `${archetype}:${faction.colorHex}:${faction.colorRgb}`;
  const existing = spriteCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_SIZE;
  canvas.height = SPRITE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.save();
  ctx.translate(HALF, HALF);

  switch (archetype) {
    case 'INDUSTRIAL_RING':
      drawIndustrialRing(ctx, BASE_RADIUS, faction.colorHex, faction.colorRgb);
      break;
    case 'TRI_WING_BASTION':
      drawTriWingBastion(ctx, BASE_RADIUS, faction.colorHex, faction.colorRgb);
      break;
    case 'RELAY_SPIRE':
      drawRelaySpire(ctx, BASE_RADIUS, faction.colorHex, faction.colorRgb);
      break;
    case 'HEX_CITADEL':
      drawHexCitadel(ctx, BASE_RADIUS, faction.colorHex, faction.colorRgb);
      break;
  }

  ctx.restore();

  const entry: CachedNpcOutpostSprite = {
    archetype,
    canvas,
    size: SPRITE_SIZE,
    baseRadius: BASE_RADIUS,
    anchors: getAnchorsForArchetype(archetype),
  };
  return setLruMapEntry(spriteCache, key, entry, 48);
}
