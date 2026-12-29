import { NpcFaction, SectorData, Vec2 } from '../types/universe';
import { getPlanetPosition } from './orbitalMath';

export const NPC_OUTPOST_HAIL_RANGE = 320;

export function getNpcCapitalFactionAt(
  factions: readonly NpcFaction[] | undefined,
  q: number,
  r: number,
): NpcFaction | null {
  if (!factions || factions.length === 0) return null;
  return factions.find((f) => f.capitalQ === q && f.capitalR === r) ?? null;
}

export function getNpcOutpostPosition(
  faction: NpcFaction,
  sector: SectorData,
  worldTime: number,
): Vec2 {
  const { outpost } = faction;
  if (
    outpost.planetIndex !== null &&
    sector.planets[outpost.planetIndex]
  ) {
    const planet = sector.planets[outpost.planetIndex];
    const pPos = getPlanetPosition(planet, worldTime);
    const angle = outpost.initialAngle + outpost.orbitSpeed * worldTime;
    return {
      x: pPos.x + Math.cos(angle) * outpost.orbitRadius,
      y: pPos.y + Math.sin(angle) * outpost.orbitRadius,
    };
  }
  return { x: outpost.anchorX, y: outpost.anchorY };
}
