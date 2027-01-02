import {
  BioSpeciesKind,
  MiningHarvestEvent,
  MiningPickupReadout,
  OwnedShip,
  PlanetCategory,
  ResourceDeposit,
  ScoopMode,
  ScoopState,
  SectorData,
  SectorEcologyState,
  SectorPhenomenaState,
} from '../types/universe';
import { getBioColorVariant } from './ecology';
import {
  addItemToShipHold,
  getInventoryItemDef,
  getShipFreeCapacityForItem,
} from './inventory';
import { rollRichnessWeightedDeposit } from './mining';
import {
  getMoonPosition,
  getPhenomenonPosition,
  getPlanetPosition,
  getPoiPosition,
  getStarPosition,
} from './orbitalMath';
import {
  generateBioSpecimenDeposits,
  generateCometDeposits,
  generateMoonDeposits,
  generatePhenomenonDeposits,
  generatePlanetDeposits,
  generatePoiDeposits,
  generateStarDeposits,
  RESOURCE_REGISTRY,
} from './resources';

export const SCOOP_CYCLE_DURATION = 2.1;
export const ORBITAL_PROBE_PLANET_CYCLE_DURATION = 2.6;
export const ORBITAL_PROBE_MOON_CYCLE_DURATION = 2.3;
export const ORBITAL_PROBE_ROGUE_CYCLE_DURATION = 2.5;
const MOON_PROBE_MIN_RANGE = 115;
const LEVIATHAN_SPORE_COLLECT_RADIUS = 78;
const LEVIATHAN_BODY_SAMPLE_RADIUS = 250;
const MANTA_SAMPLE_RADIUS = 230;
const JELLY_SAMPLE_RADIUS = 240;
const COMET_SCOOP_RADIUS = 240;

export function createIdleScoopState(): ScoopState {
  return {
    active: false,
    mode: null,
    targetId: null,
    sourceName: '',
    accentColor: '#38BDF8',
    sourceX: 0,
    sourceY: 0,
    sourceRadius: 0,
    progress: 0,
    cargoFull: false,
    scanRequired: false,
  };
}

export interface ScoopCandidate {
  mode: ScoopMode;
  targetId: string;
  sourceName: string;
  accentColor: string;
  sourceX: number;
  sourceY: number;
  /** Optional celestial body radius for surface-landing drone visuals. */
  sourceRadius?: number;
  deposits: ResourceDeposit[];
  /** Cycle duration in seconds (lower = faster collection). */
  cycleDuration: number;
  /** Optional priority tier (lower wins when overlapping). */
  priority: number;
  /** Optional planet category for orbital probes / gas giants. */
  planetCategory?: PlanetCategory;
  /** Optional bio species for xenobiology sampling. */
  bioSpecies?: BioSpeciesKind;
  /** Optional harvest yield multiplier granted by rare/apex colour variants. */
  yieldMultiplier?: number;
}

function toScannedSet(
  scannedBodyIds?: ReadonlySet<string> | readonly string[],
): ReadonlySet<string> {
  if (!scannedBodyIds) return EMPTY_SCANNED_SET;
  return scannedBodyIds instanceof Set
    ? scannedBodyIds
    : new Set(scannedBodyIds);
}

const EMPTY_SCANNED_SET: ReadonlySet<string> = new Set();

function isGasOrIceGiant(category: SectorData['planets'][number]['category']): boolean {
  return category === 'GAS_GIANT' || category === 'ICE_GIANT';
}

function getMoonProbeRadius(moonRadius: number): number {
  return Math.max(moonRadius * 5.5, moonRadius + MOON_PROBE_MIN_RANGE);
}

function getRoguePlanetProbeRadius(poiRadius: number): number {
  return Math.max(poiRadius * 3.5, poiRadius + 180);
}

/**
 * Evaluates all valid proximity harvesting sources (gas atmospheres, dense nebula pockets,
 * star coronas & exotic remnants, cosmic phenomena, comets, non-lethal spaceborne life,
 * and orbital extraction probes on scanned rocky worlds, moons, and rogue planets)
 * around `(shipX, shipY)`.
 */
export function findActiveScoopCandidate(
  globalSeed: string,
  sector: SectorData,
  ecology: SectorEcologyState,
  phenomenaState: SectorPhenomenaState,
  shipX: number,
  shipY: number,
  worldTime: number,
  orbitSyncPlanetId: string | null = null,
  scannedBodyIds?: ReadonlySet<string> | readonly string[],
): ScoopCandidate | null {
  let best: ScoopCandidate | null = null;
  let bestDistSq = Infinity;
  const scannedSet = toScannedSet(scannedBodyIds);

  const consider = (cand: ScoopCandidate, distSq: number) => {
    if (cand.deposits.length === 0) return;
    if (
      !best ||
      cand.priority < best.priority ||
      (cand.priority === best.priority && distSq < bestDistSq)
    ) {
      best = cand;
      bestDistSq = distSq;
    }
  };

  const bioCycleScale = sector.archetype === 'BIO_SANCTUARY' ? 0.85 : 1.0;

  // 1. Non-lethal Spaceborne Life sampling (highest priority — rare & dynamic!)
  for (const lev of ecology.leviathans) {
    const levVariant = getBioColorVariant('VOID_LEVIATHAN', lev.colorVariantId);
    const levPrefix =
      levVariant && levVariant.rarity !== 'COMMON'
        ? `${levVariant.rarity === 'APEX' ? '★ ' : ''}${levVariant.label} `
        : '';
    const levAccent = lev.accentColor || '#2DD4BF';
    const levYield = levVariant?.yieldMultiplier ?? 1.0;

    // Check drifting luminous spore wake first
    for (const spore of lev.spores) {
      const dx = shipX - spore.x;
      const dy = shipY - spore.y;
      const dSq = dx * dx + dy * dy;
      if (dSq <= LEVIATHAN_SPORE_COLLECT_RADIUS * LEVIATHAN_SPORE_COLLECT_RADIUS) {
        consider(
          {
            mode: 'BIO_SAMPLE',
            targetId: `bio-leviathan-${lev.id}`,
            sourceName: `${levPrefix}Void Leviathan Wake`,
            accentColor: levAccent,
            sourceX: spore.x,
            sourceY: spore.y,
            deposits: generateBioSpecimenDeposits(
              globalSeed,
              sector.key,
              'VOID_LEVIATHAN',
              sector.archetype,
            ),
            cycleDuration: 0.9 * bioCycleScale,
            priority: 0,
            bioSpecies: 'VOID_LEVIATHAN',
            yieldMultiplier: levYield,
          },
          dSq,
        );
      }
    }

    const dx = shipX - lev.x;
    const dy = shipY - lev.y;
    const dSq = dx * dx + dy * dy;
    if (dSq <= LEVIATHAN_BODY_SAMPLE_RADIUS * LEVIATHAN_BODY_SAMPLE_RADIUS) {
      consider(
        {
          mode: 'BIO_SAMPLE',
          targetId: `bio-leviathan-${lev.id}`,
          sourceName: `${levPrefix}Void Leviathan`,
          accentColor: levAccent,
          sourceX: lev.x,
          sourceY: lev.y,
          deposits: generateBioSpecimenDeposits(
            globalSeed,
            sector.key,
            'VOID_LEVIATHAN',
            sector.archetype,
          ),
          cycleDuration: 1.75 * bioCycleScale,
          priority: 0,
          bioSpecies: 'VOID_LEVIATHAN',
          yieldMultiplier: levYield,
        },
        dSq,
      );
    }
  }

  for (const manta of ecology.mantas) {
    const dx = shipX - manta.x;
    const dy = shipY - manta.y;
    const dSq = dx * dx + dy * dy;
    if (dSq <= MANTA_SAMPLE_RADIUS * MANTA_SAMPLE_RADIUS) {
      const mantaVariant = getBioColorVariant('CORONA_MANTA', manta.colorVariantId);
      const mantaPrefix =
        mantaVariant && mantaVariant.rarity !== 'COMMON'
          ? `${mantaVariant.rarity === 'APEX' ? '★ ' : ''}${mantaVariant.label} `
          : '';
      consider(
        {
          mode: 'BIO_SAMPLE',
          targetId: `bio-manta-${manta.id}`,
          sourceName: `${mantaPrefix}Corona Manta`,
          accentColor: manta.wingColor || '#FBBF24',
          sourceX: manta.x,
          sourceY: manta.y,
          deposits: generateBioSpecimenDeposits(
            globalSeed,
            sector.key,
            'CORONA_MANTA',
            sector.archetype,
          ),
          cycleDuration: 1.75 * bioCycleScale,
          priority: 0,
          bioSpecies: 'CORONA_MANTA',
          yieldMultiplier: mantaVariant?.yieldMultiplier ?? 1.0,
        },
        dSq,
      );
    }
  }

  for (const jelly of ecology.jellies) {
    const dx = shipX - jelly.x;
    const dy = shipY - jelly.y;
    const dSq = dx * dx + dy * dy;
    if (dSq <= JELLY_SAMPLE_RADIUS * JELLY_SAMPLE_RADIUS) {
      const jellyVariant = getBioColorVariant('AETHER_JELLY', jelly.colorVariantId);
      const jellyPrefix =
        jellyVariant && jellyVariant.rarity !== 'COMMON'
          ? `${jellyVariant.rarity === 'APEX' ? '★ ' : ''}${jellyVariant.label} `
          : '';
      consider(
        {
          mode: 'BIO_SAMPLE',
          targetId: `bio-jelly-${jelly.id}`,
          sourceName: `${jellyPrefix}Aether Jelly`,
          accentColor: jelly.filamentColor || '#C084FC',
          sourceX: jelly.x,
          sourceY: jelly.y,
          deposits: generateBioSpecimenDeposits(
            globalSeed,
            sector.key,
            'AETHER_JELLY',
            sector.archetype,
          ),
          cycleDuration: 1.85 * bioCycleScale,
          priority: 0,
          bioSpecies: 'AETHER_JELLY',
          yieldMultiplier: jellyVariant?.yieldMultiplier ?? 1.0,
        },
        dSq,
      );
    }
  }

  for (const naut of ecology.nautiluses ?? []) {
    const dx = shipX - naut.x;
    const dy = shipY - naut.y;
    const dSq = dx * dx + dy * dy;
    if (dSq <= 210 * 210) {
      const variant = getBioColorVariant('GLACIAL_NAUTILUS', naut.colorVariantId);
      const prefix =
        variant && variant.rarity !== 'COMMON'
          ? `${variant.rarity === 'APEX' ? '★ ' : ''}${variant.label} `
          : '';
      consider(
        {
          mode: 'BIO_SAMPLE',
          targetId: `bio-nautilus-${naut.id}`,
          sourceName: `${prefix}Glacial Nautilus`,
          accentColor: naut.ciliaColor || '#38BDF8',
          sourceX: naut.x,
          sourceY: naut.y,
          deposits: generateBioSpecimenDeposits(
            globalSeed,
            sector.key,
            'GLACIAL_NAUTILUS',
            sector.archetype,
          ),
          cycleDuration: 1.8 * bioCycleScale,
          priority: 0,
          bioSpecies: 'GLACIAL_NAUTILUS',
          yieldMultiplier: variant?.yieldMultiplier ?? 1.0,
        },
        dSq,
      );
    }
  }

  for (const strider of ecology.striders ?? []) {
    const dx = shipX - strider.x;
    const dy = shipY - strider.y;
    const dSq = dx * dx + dy * dy;
    if (dSq <= 245 * 245) {
      const variant = getBioColorVariant('PRISM_STRIDER', strider.colorVariantId);
      const prefix =
        variant && variant.rarity !== 'COMMON'
          ? `${variant.rarity === 'APEX' ? '★ ' : ''}${variant.label} `
          : '';
      consider(
        {
          mode: 'BIO_SAMPLE',
          targetId: `bio-strider-${strider.id}`,
          sourceName: `${prefix}Prism Strider`,
          accentColor: strider.prismColor || '#818CF8',
          sourceX: strider.x,
          sourceY: strider.y,
          deposits: generateBioSpecimenDeposits(
            globalSeed,
            sector.key,
            'PRISM_STRIDER',
            sector.archetype,
          ),
          cycleDuration: 1.75 * bioCycleScale,
          priority: 0,
          bioSpecies: 'PRISM_STRIDER',
          yieldMultiplier: variant?.yieldMultiplier ?? 1.0,
        },
        dSq,
      );
    }
  }

  for (const drifter of ecology.drifters ?? []) {
    const dx = shipX - drifter.x;
    const dy = shipY - drifter.y;
    const dSq = dx * dx + dy * dy;
    if (dSq <= 215 * 215) {
      const variant = getBioColorVariant('SOLAR_DRIFTER', drifter.colorVariantId);
      const prefix =
        variant && variant.rarity !== 'COMMON'
          ? `${variant.rarity === 'APEX' ? '★ ' : ''}${variant.label} `
          : '';
      consider(
        {
          mode: 'BIO_SAMPLE',
          targetId: `bio-drifter-${drifter.id}`,
          sourceName: `${prefix}Solar Drifter`,
          accentColor: drifter.sailColor || '#FB923C',
          sourceX: drifter.x,
          sourceY: drifter.y,
          deposits: generateBioSpecimenDeposits(
            globalSeed,
            sector.key,
            'SOLAR_DRIFTER',
            sector.archetype,
          ),
          cycleDuration: 1.75 * bioCycleScale,
          priority: 0,
          bioSpecies: 'SOLAR_DRIFTER',
          yieldMultiplier: variant?.yieldMultiplier ?? 1.0,
        },
        dSq,
      );
    }
  }

  // 2. Cosmic Phenomena (Exotic Skimming & Ion/Disk Siphoning)
  for (const phen of phenomenaState.activePhenomena) {
    const pos = getPhenomenonPosition(phen, sector, worldTime);
    const dx = shipX - pos.x;
    const dy = shipY - pos.y;
    const dSq = dx * dx + dy * dy;
    const outerLimit = phen.outerRadius * 1.05;
    if (dSq <= outerLimit * outerLimit) {
      const isExotic =
        phen.kind === 'SUPERNOVA_REMNANT' || phen.kind === 'MAGNETAR';
      consider(
        {
          mode: isExotic ? 'EXOTIC_SKIM' : 'GAS_SCOOP',
          targetId: `phen-${phen.id}`,
          sourceName: phen.name,
          accentColor: phen.accentColor,
          sourceX: pos.x,
          sourceY: pos.y,
          deposits: generatePhenomenonDeposits(globalSeed, phen.id, phen.kind),
          cycleDuration: isExotic ? 2.3 : 2.0,
          priority: 1,
        },
        dSq,
      );
    }
  }

  // 3. Eccentric Comets (Cryogenic Ice Coma / Tail Scooping)
  for (const comet of phenomenaState.liveComets) {
    const dx = shipX - comet.x;
    const dy = shipY - comet.y;
    const dSq = dx * dx + dy * dy;
    if (dSq <= COMET_SCOOP_RADIUS * COMET_SCOOP_RADIUS) {
      consider(
        {
          mode: 'COMET_SCOOP',
          targetId: `comet-${comet.data.id}`,
          sourceName: comet.data.name,
          accentColor: '#67E8F9',
          sourceX: comet.x,
          sourceY: comet.y,
          deposits: generateCometDeposits(globalSeed, comet.data),
          cycleDuration: 1.8,
          priority: 1,
        },
        dSq,
      );
    }
  }

  // 4. Stars & Stellar Remnants (Corona Gas Scoop / Exotic Remnant Skimming)
  for (const star of sector.stars) {
    const pos = getStarPosition(star, worldTime);
    const dx = shipX - pos.x;
    const dy = shipY - pos.y;
    const dSq = dx * dx + dy * dy;
    const skimRadius = Math.max(star.radius * 2.75, star.radius + 260);
    if (dSq <= skimRadius * skimRadius) {
      const isExotic = star.objectKind !== 'MAIN_SEQUENCE';
      consider(
        {
          mode: isExotic ? 'EXOTIC_SKIM' : 'GAS_SCOOP',
          targetId: `star-${star.id}`,
          sourceName: star.name,
          accentColor: isExotic ? '#E879F9' : '#60A5FA',
          sourceX: pos.x,
          sourceY: pos.y,
          deposits: generateStarDeposits(globalSeed, star),
          cycleDuration: isExotic ? 2.4 : 2.1,
          priority: 2,
        },
        dSq,
      );
    }
  }

  // 5. Deep Space POIs (Dense Nebula Pockets, Comet Clusters, & Scanned Rogue Planets)
  for (const poi of sector.pois) {
    const poiPos = getPoiPosition(poi, worldTime);
    const dx = shipX - poiPos.x;
    const dy = shipY - poiPos.y;
    const dSq = dx * dx + dy * dy;

    if (poi.kind === 'ROGUE_PLANET') {
      const probeRadius = getRoguePlanetProbeRadius(poi.radius);
      if (dSq <= probeRadius * probeRadius && scannedSet.has(poi.id)) {
        const deposits = poi.deposits ?? generatePoiDeposits(globalSeed, poi);
        if (deposits.length > 0) {
          consider(
            {
              mode: 'ORBITAL_PROBE',
              targetId: `probe-poi-${poi.id}`,
              sourceName: poi.name,
              accentColor: poi.color || '#F59E0B',
              sourceX: poiPos.x,
              sourceY: poiPos.y,
              sourceRadius: poi.radius,
              deposits,
              cycleDuration: ORBITAL_PROBE_ROGUE_CYCLE_DURATION,
              priority: 2,
            },
            dSq,
          );
        }
      }
      continue;
    }

    if (poi.kind === 'ANCIENT_RUINS') {
      const relicRadius = Math.max(poi.radius * 3.6, poi.radius + 185);
      if (dSq <= relicRadius * relicRadius && scannedSet.has(poi.id)) {
        const deposits =
          poi.deposits && poi.deposits.length > 0
            ? poi.deposits
            : generatePoiDeposits(globalSeed, poi, sector.archetype);
        if (deposits.length > 0) {
          consider(
            {
              mode: 'EXOTIC_SKIM',
              targetId: `relic-poi-${poi.id}`,
              sourceName: poi.name,
              accentColor: '#C084FC',
              sourceX: poiPos.x,
              sourceY: poiPos.y,
              sourceRadius: poi.radius,
              deposits,
              cycleDuration: 2.15,
              priority: 1,
            },
            dSq,
          );
        }
      }
      continue;
    }

    if (poi.kind !== 'DENSE_NEBULA_POCKET' && poi.kind !== 'COMET_CLUSTER') {
      continue;
    }
    const radius = poi.radius * 1.35;
    if (dSq <= radius * radius) {
      const isComet = poi.kind === 'COMET_CLUSTER';
      const deposits =
        poi.deposits && poi.deposits.length > 0
          ? poi.deposits
          : generatePoiDeposits(globalSeed, poi, sector.archetype);
      consider(
        {
          mode: isComet ? 'COMET_SCOOP' : 'GAS_SCOOP',
          targetId: `poi-${poi.id}`,
          sourceName: poi.name,
          accentColor: isComet ? '#67E8F9' : '#60A5FA',
          sourceX: poiPos.x,
          sourceY: poiPos.y,
          deposits,
          cycleDuration: 1.9,
          priority: 2,
        },
        dSq,
      );
    }
  }

  // 6. Planets & Moons:
  //    - Gas Giants & Ice Giants: passive upper-atmosphere gas scooping
  //    - Scanned Moons (while orbit-synced with parent planet): Orbital Extraction Probes
  //    - Scanned Rocky / Non-Giant Worlds (while orbit-synced): Orbital Extraction Probes
  for (const planet of sector.planets) {
    const pPos = getPlanetPosition(planet, worldTime);
    const isSynced = orbitSyncPlanetId === planet.id;

    // 6a. Scanned Moons orbiting the orbit-synced planet (higher priority than parent planet so
    //     approaching a moon—even around a Gas Giant—targets the moon's surface deposits)
    if (isSynced && planet.moons.length > 0) {
      for (const moon of planet.moons) {
        if (!scannedSet.has(moon.id)) continue;
        const mPos = getMoonPosition(moon, pPos, worldTime);
        const mdx = shipX - mPos.x;
        const mdy = shipY - mPos.y;
        const mDistSq = mdx * mdx + mdy * mdy;
        const moonProbeR = getMoonProbeRadius(moon.radius);
        if (mDistSq <= moonProbeR * moonProbeR) {
          const moonDeposits =
            moon.deposits ??
            generateMoonDeposits(globalSeed, moon, planet.category);
          if (moonDeposits.length > 0) {
            consider(
              {
                mode: 'ORBITAL_PROBE',
                targetId: `probe-moon-${moon.id}`,
                sourceName: moon.name,
                accentColor: moon.color || '#F59E0B',
                sourceX: mPos.x,
                sourceY: mPos.y,
                sourceRadius: moon.radius,
                deposits: moonDeposits,
                cycleDuration: ORBITAL_PROBE_MOON_CYCLE_DURATION,
                priority: 2,
              },
              mDistSq,
            );
          }
        }
      }
    }

    const dx = shipX - pPos.x;
    const dy = shipY - pPos.y;
    const dSq = dx * dx + dy * dy;

    if (isGasOrIceGiant(planet.category)) {
      // Passive upper-atmosphere gas scooping for Gas Giants & Ice Giants
      const atmoRadius = planet.radius * 1.95;
      if (dSq <= atmoRadius * atmoRadius) {
        const gasDeposits = (planet.deposits ?? []).filter((d) => {
          const def = RESOURCE_REGISTRY[d.resourceId];
          return (
            def && (def.category === 'VOLATILE_GAS' || def.category === 'ICE')
          );
        });
        if (gasDeposits.length > 0) {
          consider(
            {
              mode: 'GAS_SCOOP',
              targetId: `atmo-${planet.id}`,
              sourceName: `${planet.name} Atmosphere`,
              accentColor:
                planet.category === 'ICE_GIANT' ? '#67E8F9' : '#60A5FA',
              sourceX: pPos.x,
              sourceY: pPos.y,
              sourceRadius: planet.radius,
              deposits: gasDeposits,
              cycleDuration: SCOOP_CYCLE_DURATION,
              priority: 3,
              planetCategory: planet.category,
            },
            dSq,
          );
        }
      }
    } else if (isSynced && scannedSet.has(planet.id)) {
      // Orbital Extraction Probes / Surface Mining Drones for scanned rocky/terrestrial/frozen worlds
      const planetDeposits =
        planet.deposits ?? generatePlanetDeposits(globalSeed, planet);
      if (planetDeposits.length > 0) {
        consider(
          {
            mode: 'ORBITAL_PROBE',
            targetId: `probe-planet-${planet.id}`,
            sourceName: planet.name,
            accentColor: planet.color || '#F59E0B',
            sourceX: pPos.x,
            sourceY: pPos.y,
            sourceRadius: planet.radius,
            deposits: planetDeposits,
            cycleDuration: ORBITAL_PROBE_PLANET_CYCLE_DURATION,
            priority: 3,
            planetCategory: planet.category,
          },
          dSq,
        );
      }
    }
  }

  return best;
}

/**
 * Checks whether the ship is currently orbit-synced with an unscanned rocky planet/moon
 * (or within orbital range of an unscanned Rogue Planet) that would be harvestable once scanned.
 */
function findUnscannedProbeTarget(
  globalSeed: string,
  sector: SectorData,
  shipX: number,
  shipY: number,
  worldTime: number,
  orbitSyncPlanetId: string | null,
  scannedSet: ReadonlySet<string>,
): { targetId: string; sourceName: string; accentColor: string; sourceX: number; sourceY: number; sourceRadius: number } | null {
  if (orbitSyncPlanetId) {
    const planet = sector.planets.find((p) => p.id === orbitSyncPlanetId);
    if (planet) {
      const pPos = getPlanetPosition(planet, worldTime);
      // Check nearby unscanned moons first
      let closestMoon: {
        targetId: string;
        sourceName: string;
        accentColor: string;
        sourceX: number;
        sourceY: number;
        sourceRadius: number;
        distSq: number;
      } | null = null;
      for (const moon of planet.moons) {
        if (scannedSet.has(moon.id)) continue;
        const mPos = getMoonPosition(moon, pPos, worldTime);
        const mdx = shipX - mPos.x;
        const mdy = shipY - mPos.y;
        const mDistSq = mdx * mdx + mdy * mdy;
        const moonProbeR = getMoonProbeRadius(moon.radius);
        if (mDistSq <= moonProbeR * moonProbeR) {
          const moonDeposits =
            moon.deposits ??
            generateMoonDeposits(globalSeed, moon, planet.category);
          if (
            moonDeposits.length > 0 &&
            (!closestMoon || mDistSq < closestMoon.distSq)
          ) {
            closestMoon = {
              targetId: `probe-moon-${moon.id}`,
              sourceName: moon.name,
              accentColor: moon.color || '#38BDF8',
              sourceX: mPos.x,
              sourceY: mPos.y,
              sourceRadius: moon.radius,
              distSq: mDistSq,
            };
          }
        }
      }
      if (closestMoon) {
        return closestMoon;
      }

      // Check the orbit-synced rocky/non-giant planet itself
      if (!isGasOrIceGiant(planet.category) && !scannedSet.has(planet.id)) {
        const deposits =
          planet.deposits ?? generatePlanetDeposits(globalSeed, planet);
        if (deposits.length > 0) {
          return {
            targetId: `probe-planet-${planet.id}`,
            sourceName: planet.name,
            accentColor: planet.color || '#38BDF8',
            sourceX: pPos.x,
            sourceY: pPos.y,
            sourceRadius: planet.radius,
          };
        }
      }
    }
  }

  for (const poi of sector.pois) {
    if (
      (poi.kind !== 'ROGUE_PLANET' && poi.kind !== 'ANCIENT_RUINS') ||
      scannedSet.has(poi.id)
    ) {
      continue;
    }
    const dx = shipX - poi.x;
    const dy = shipY - poi.y;
    const probeR =
      poi.kind === 'ANCIENT_RUINS'
        ? Math.max(poi.radius * 3.6, poi.radius + 185)
        : getRoguePlanetProbeRadius(poi.radius);
    if (dx * dx + dy * dy <= probeR * probeR) {
      const deposits =
        poi.deposits ?? generatePoiDeposits(globalSeed, poi, sector.archetype);
      if (deposits.length > 0) {
        return {
          targetId: `probe-poi-${poi.id}`,
          sourceName: poi.name,
          accentColor: poi.color || '#38BDF8',
          sourceX: poi.x,
          sourceY: poi.y,
          sourceRadius: poi.radius,
        };
      }
    }
  }

  return null;
}

export interface ProximityScoopStepInput {
  globalSeed: string;
  sector: SectorData;
  ecology: SectorEcologyState;
  phenomenaState: SectorPhenomenaState;
  prevScoop: ScoopState;
  shipX: number;
  shipY: number;
  isDocked: boolean;
  cruiseActive: boolean;
  miningBeamActive: boolean;
  /** Whether passive proximity scooping & orbital extraction drones are enabled (defaults to true). */
  passiveMiningEnabled?: boolean;
  hangarShips: OwnedShip[];
  activeShipId: string;
  cargoSlots: number;
  miningCycleCounter: number;
  eventCounter: number;
  miningCargoFullCounter: number;
  extractionSpeedMultiplier?: number;
  orbitSyncPlanetId?: string | null;
  scannedBodyIds?: ReadonlySet<string> | readonly string[];
  worldTime: number;
  dt: number;
}

export interface ProximityScoopStepResult {
  scoop: ScoopState;
  hangarShips: OwnedShip[];
  miningCycleCounter: number;
  eventCounter: number;
  miningCargoFullCounter: number;
  harvestEvent: MiningHarvestEvent | null;
  pickupReadout: Omit<MiningPickupReadout, 'id' | 'age'> | null;
}

/**
 * Advances passive proximity scooping, exotic skimming, comet harvesting, and
 * non-lethal xenobiology sampling for one simulation frame.
 */
export function stepProximityScoop(
  input: ProximityScoopStepInput,
): ProximityScoopStepResult {
  let {
    hangarShips,
    miningCycleCounter,
    eventCounter,
    miningCargoFullCounter,
  } = input;

  // Scooping requires undocked maneuver flight (and pauses while actively firing the mining beam or disabled)
  if (
    input.passiveMiningEnabled === false ||
    input.isDocked ||
    input.cruiseActive ||
    input.miningBeamActive
  ) {
    return {
      scoop: createIdleScoopState(),
      hangarShips,
      miningCycleCounter,
      eventCounter,
      miningCargoFullCounter,
      harvestEvent: null,
      pickupReadout: null,
    };
  }

  const scannedSet = toScannedSet(input.scannedBodyIds);
  const orbitSyncPlanetId = input.orbitSyncPlanetId ?? null;

  const candidate = findActiveScoopCandidate(
    input.globalSeed,
    input.sector,
    input.ecology,
    input.phenomenaState,
    input.shipX,
    input.shipY,
    input.worldTime,
    orbitSyncPlanetId,
    scannedSet,
  );

  if (!candidate) {
    const unscannedTarget = findUnscannedProbeTarget(
      input.globalSeed,
      input.sector,
      input.shipX,
      input.shipY,
      input.worldTime,
      orbitSyncPlanetId,
      scannedSet,
    );
    return {
      scoop: unscannedTarget
        ? {
            ...createIdleScoopState(),
            mode: 'ORBITAL_PROBE',
            targetId: unscannedTarget.targetId,
            sourceName: unscannedTarget.sourceName,
            accentColor: unscannedTarget.accentColor,
            sourceX: unscannedTarget.sourceX,
            sourceY: unscannedTarget.sourceY,
            sourceRadius: unscannedTarget.sourceRadius,
            scanRequired: true,
          }
        : createIdleScoopState(),
      hangarShips,
      miningCycleCounter,
      eventCounter,
      miningCargoFullCounter,
      harvestEvent: null,
      pickupReadout: null,
    };
  }

  const activeShip =
    hangarShips.find((s) => s.id === input.activeShipId) ?? hangarShips[0];
  const fittableDeposits = activeShip
    ? candidate.deposits.filter(
        (dep) =>
          getShipFreeCapacityForItem(
            activeShip.cargo,
            input.cargoSlots,
            dep.resourceId,
          ) > 0,
      )
    : [];

  if (!activeShip || fittableDeposits.length === 0) {
    const newlyBlocked = !input.prevScoop.cargoFull;
    let pickupReadout: Omit<MiningPickupReadout, 'id' | 'age'> | null = null;
    if (newlyBlocked) {
      miningCargoFullCounter += 1;
      pickupReadout = {
        x: input.shipX,
        y: input.shipY - 34,
        text: 'CARGO HOLD FULL',
        accentColor: '#FB7185',
        maxAge: 2.0,
        isWarning: true,
      };
    }
    return {
      scoop: {
        active: true,
        mode: candidate.mode,
        targetId: candidate.targetId,
        sourceName: candidate.sourceName,
        accentColor: candidate.accentColor,
        sourceX: candidate.sourceX,
        sourceY: candidate.sourceY,
        sourceRadius: candidate.sourceRadius ?? 0,
        progress: 0,
        cargoFull: true,
        scanRequired: false,
      },
      hangarShips,
      miningCycleCounter,
      eventCounter,
      miningCargoFullCounter,
      harvestEvent: null,
      pickupReadout,
    };
  }

  const sameTarget =
    input.prevScoop.active &&
    !input.prevScoop.cargoFull &&
    input.prevScoop.targetId === candidate.targetId;
  const baseProgress = sameTarget ? input.prevScoop.progress : 0;
  const speedMult = Math.max(0.25, input.extractionSpeedMultiplier ?? 1);
  let nextProgress =
    baseProgress + (input.dt * speedMult) / candidate.cycleDuration;
  let harvestEvent: MiningHarvestEvent | null = null;
  let pickupReadout: Omit<MiningPickupReadout, 'id' | 'age'> | null = null;
  let cargoFullAfter = false;

  if (nextProgress >= 1.0) {
    miningCycleCounter += 1;
    const rolled = rollRichnessWeightedDeposit(
      fittableDeposits,
      miningCycleCounter,
      candidate.targetId,
    );
    // Keep exotic & xenobiology harvests crisp & rare (1-3 units base), scaled up by rare/apex colour morphs
    const def = RESOURCE_REGISTRY[rolled.deposit.resourceId];
    const baseQty =
      def && (def.category === 'EXOTIC_MATTER' || def.category === 'XENOBIOLOGY')
        ? Math.max(1, Math.min(3, Math.ceil(rolled.quantity * 0.5)))
        : rolled.quantity;
    const yieldMult = candidate.yieldMultiplier ?? 1.0;
    const tunedQty =
      yieldMult > 1.0
        ? Math.max(baseQty + 1, Math.round(baseQty * yieldMult))
        : baseQty;

    const { nextCargo, added } = addItemToShipHold(
      activeShip.cargo,
      input.cargoSlots,
      rolled.deposit.resourceId,
      tunedQty,
    );

    if (added > 0) {
      hangarShips = hangarShips.map((s) =>
        s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
      );
      const itemDef = getInventoryItemDef(rolled.deposit.resourceId);
      const itemName = itemDef?.name ?? def?.name ?? rolled.deposit.resourceId;
      const accentColor =
        def?.accentColor ?? itemDef?.accentColor ?? candidate.accentColor;

      eventCounter += 1;
      harvestEvent = {
        id: eventCounter,
        itemId: rolled.deposit.resourceId,
        itemName,
        quantity: added,
        targetName: candidate.sourceName,
        accentColor,
        context: {
          sourceKind:
            candidate.mode === 'BIO_SAMPLE'
              ? 'BIO'
              : candidate.mode === 'ORBITAL_PROBE'
                ? candidate.planetCategory
                  ? 'PLANET'
                  : 'MOON'
                : 'SCOOP',
          ...(candidate.planetCategory
            ? { planetCategory: candidate.planetCategory }
            : {}),
          scoopMode: candidate.mode,
          ...(candidate.bioSpecies ? { bioSpecies: candidate.bioSpecies } : {}),
          regionKind: input.sector.regionKind,
        },
      };
      pickupReadout = {
        x: input.shipX,
        y: input.shipY - 30,
        text: `+${added} ${itemName}`,
        accentColor,
        maxAge: 1.8,
      };

      // If sampling a Leviathan spore wake, gently consume the closest spore for tactile feedback
      if (candidate.mode === 'BIO_SAMPLE' && candidate.targetId.startsWith('bio-leviathan-')) {
        for (const lev of input.ecology.leviathans) {
          const idx = lev.spores.findIndex(
            (sp) =>
              Math.hypot(sp.x - input.shipX, sp.y - input.shipY) <=
              LEVIATHAN_SPORE_COLLECT_RADIUS,
          );
          if (idx >= 0) {
            lev.spores.splice(idx, 1);
            break;
          }
        }
      }

      const stillFits = candidate.deposits.some(
        (d) =>
          getShipFreeCapacityForItem(nextCargo, input.cargoSlots, d.resourceId) >
          0,
      );
      if (!stillFits) {
        cargoFullAfter = true;
        nextProgress = 0;
        miningCargoFullCounter += 1;
      } else {
        nextProgress = Math.max(0, nextProgress - 1.0);
      }
    } else {
      cargoFullAfter = true;
      nextProgress = 0;
      miningCargoFullCounter += 1;
    }
  }

  return {
    scoop: {
      active: true,
      mode: candidate.mode,
      targetId: candidate.targetId,
      sourceName: candidate.sourceName,
      accentColor: candidate.accentColor,
      sourceX: candidate.sourceX,
      sourceY: candidate.sourceY,
      sourceRadius: candidate.sourceRadius ?? 0,
      progress: Math.min(1, Math.max(0, nextProgress)),
      cargoFull: cargoFullAfter,
      scanRequired: false,
    },
    hangarShips,
    miningCycleCounter,
    eventCounter,
    miningCargoFullCounter,
    harvestEvent,
    pickupReadout,
  };
}
