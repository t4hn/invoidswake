import {
  FallenVoidgateWreckData,
  GalacticRegionKind,
  PlanetData,
  SectorKind,
  StarData,
  SystemArchetype,
  Vec2,
  VoidgateData,
} from '../../types/universe';
import { clampPointToHex, SECTOR_HEX_APOTHEM } from '../hexMath';
import { SeededRng } from '../prng';

export const VOIDGATE_PREFIXES = [
  'Aethyr',
  'Vespera',
  'Oryn',
  'Khor-Vael',
  'Solyx',
  'Nyxar',
  'Thalass',
  'Erebus',
  'Caelum',
  'Mireth',
  'Zephira',
  'Orpheon',
] as const;

export const VOIDGATE_SUFFIXES = [
  'Gate',
  'Relay',
  'Conduit',
  'Arch',
  'Ring',
  'Threshold',
] as const;

export const VOIDGATE_NUMERALS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
] as const;

const FALLEN_PREFIXES = [
  'Shattered',
  'Fallen',
  'Fractured',
  'Sundered',
  'Broken',
] as const;

export interface RolledSectorVoidgateRelics {
  voidgate: VoidgateData | null;
  fallenVoidgateWreck: FallenVoidgateWreckData | null;
}

/**
 * Computes a safe deep-space or outer-orbit position for a Voidgate or Fallen Voidgate Wreck,
 * clear of stars and inner planetary bodies and safely inside the hexagonal sector perimeter.
 */
function pickRelicPlacement(
  rng: SeededRng,
  kind: SectorKind,
  stars: readonly StarData[],
  planets: readonly PlanetData[],
  systemCenter: Vec2,
): Vec2 {
  const maxSafeApothem = Math.max(2400, SECTOR_HEX_APOTHEM - 1500);
  let maxPlanetOrbit = 0;
  for (const p of planets) {
    if (p.orbitRadius + p.radius > maxPlanetOrbit) {
      maxPlanetOrbit = p.orbitRadius + p.radius;
    }
  }
  const primaryStarRadius = stars[0]?.radius ?? 0;

  let minDist: number;
  let maxDist: number;
  if (kind === 'DEEP_SPACE' || stars.length === 0) {
    minDist = 1400;
    maxDist = Math.min(8200, maxSafeApothem - 400);
  } else {
    // Prefer outer orbits beyond the planetary disk, or wide deep-space fringe
    minDist = Math.max(
      primaryStarRadius * 4.5 + 900,
      Math.min(maxPlanetOrbit + 750, 7600),
    );
    maxDist = Math.min(10400, maxSafeApothem);
    if (minDist >= maxDist - 400) {
      minDist = Math.max(primaryStarRadius * 3.5 + 700, 3400);
      maxDist = Math.min(9600, maxSafeApothem);
    }
  }

  for (let attempt = 0; attempt < 8; attempt++) {
    const angle = rng.range(0, Math.PI * 2);
    const dist = rng.range(minDist, Math.max(minDist + 200, maxDist));
    const rawX = systemCenter.x + Math.cos(angle) * dist;
    const rawY = systemCenter.y + Math.sin(angle) * dist;
    const clamped = clampPointToHex(rawX, rawY, maxSafeApothem);

    // Ensure safe clearance from stars
    let clear = true;
    for (const star of stars) {
      const sx = star.centerX ?? systemCenter.x;
      const sy = star.centerY ?? systemCenter.y;
      if (
        Math.hypot(clamped.x - sx, clamped.y - sy) <
        star.radius + star.orbitRadius + 650
      ) {
        clear = false;
        break;
      }
    }
    if (clear) {
      return {
        x: Math.round(clamped.x),
        y: Math.round(clamped.y),
      };
    }
  }

  const fallbackAngle = rng.range(0, Math.PI * 2);
  const fallback = clampPointToHex(
    systemCenter.x + Math.cos(fallbackAngle) * 5800,
    systemCenter.y + Math.sin(fallbackAngle) * 5800,
    maxSafeApothem,
  );
  return { x: Math.round(fallback.x), y: Math.round(fallback.y) };
}

/**
 * Pure-RNG deterministic Voidgate & Fallen Voidgate Wreck generator.
 * Uses an isolated seed derived from `sectorSeed` so existing sector PRNG streams are never perturbed.
 * No artificial exclusion zones: any sector (including starting or adjacent hexes) rolls purely by PRNG.
 *
 * Target prevalence across a galaxy:
 * - Intact Ancient Voidgates: ~3.0% of sectors (weighted slightly toward RELIC_ANOMALY and GALACTIC_VOID)
 * - Fallen / Shattered Voidgate Wrecks: ~3.5% of sectors
 */
export function rollSectorVoidgateRelics(
  sectorSeed: number,
  key: string,
  kind: SectorKind,
  archetype: SystemArchetype,
  regionKind: GalacticRegionKind,
  stars: readonly StarData[],
  planets: readonly PlanetData[],
  systemCenter: Vec2,
): RolledSectorVoidgateRelics {
  const rng = new SeededRng((sectorSeed ^ 0x56474154) >>> 0);

  let intactChance = 0.024;
  if (regionKind === 'GALACTIC_VOID') intactChance += 0.011;
  if (archetype === 'RELIC_ANOMALY') intactChance += 0.032;

  let fallenChance = 0.031;
  if (regionKind === 'GALACTIC_VOID') fallenChance += 0.008;
  if (archetype === 'RELIC_ANOMALY') fallenChance += 0.018;
  if (archetype === 'SHIP_GRAVEYARD') fallenChance += 0.012;

  const roll = rng.next();

  if (roll < intactChance) {
    const pos = pickRelicPlacement(rng, kind, stars, planets, systemCenter);
    const prefix = rng.pick(VOIDGATE_PREFIXES);
    const suffix = rng.pick(VOIDGATE_SUFFIXES);
    const numeral = rng.pick(VOIDGATE_NUMERALS);
    const gateSeed = rng.int(1, 0x7fffffff);

    return {
      voidgate: {
        id: `${key}-voidgate`,
        name: `${prefix} ${suffix} ${numeral}`,
        x: pos.x,
        y: pos.y,
        radius: Math.round(rng.range(138, 156)),
        seed: gateSeed,
        rotationSpeed: (rng.chance(0.5) ? 1 : -1) * rng.range(0.14, 0.24),
        initialAngle: rng.range(0, Math.PI * 2),
        primaryColor: '#38BDF8',
        secondaryColor: '#A78BFA',
        isPlayerBuilt: false,
      },
      fallenVoidgateWreck: null,
    };
  }

  if (roll < intactChance + fallenChance) {
    const pos = pickRelicPlacement(rng, kind, stars, planets, systemCenter);
    const fallenPrefix = rng.pick(FALLEN_PREFIXES);
    const stem = rng.pick(VOIDGATE_PREFIXES);
    const numeral = rng.pick(VOIDGATE_NUMERALS);
    const wreckSeed = rng.int(1, 0x7fffffff);

    return {
      voidgate: null,
      fallenVoidgateWreck: {
        id: `${key}-fallen-voidgate`,
        name: `${fallenPrefix} ${stem} Gate ${numeral}`,
        x: pos.x,
        y: pos.y,
        radius: Math.round(rng.range(130, 152)),
        seed: wreckSeed,
        initialAngle: rng.range(0, Math.PI * 2),
        driftSpeed: (rng.chance(0.5) ? 1 : -1) * rng.range(0.03, 0.075),
        fragmentCount: rng.int(3, 5),
        primaryColor: '#64748B',
        secondaryColor: '#38BDF8',
      },
    };
  }

  return { voidgate: null, fallenVoidgateWreck: null };
}
