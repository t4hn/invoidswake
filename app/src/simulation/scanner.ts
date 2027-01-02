import {
  BioSizeClass,
  BioSpeciesKind,
  BioTemperament,
  BioVariantRarity,
  CosmicPhenomenonKind,
  LogbookArchetypeId,
  ResourceDeposit,
  SalvageHazardKind,
  SalvagePoiResolution,
  ScanDiscoveryEvent,
  ScanHighlightBracket,
  ScannerPulseWave,
  ScannerRuntimeState,
  ScanTargetKind,
  SectorData,
  UniverseState,
  WaypointTargetKind,
} from '../types/universe';
import { advanceContractsOnScan } from './contracts';
import { getBioColorVariant } from './ecology';
import { getHostileColorVariant, getHostileSpec } from './hostiles';
import { getInventoryItemDef } from './inventory';
import {
  formatSalvageHazardLabel,
  getSalvagePoiStatus,
  isHazardousSalvage,
  isSalvagePoiKind,
  rollSalvageLoot,
} from './salvageCatalog';
import {
  evaluateNewLogbookMilestones,
  getBioArchetypeId,
  getFaunaArchetypeId,
  getLogbookMilestoneBonuses,
  getLogbookSpec,
  getPhenomenonArchetypeId,
  getPlanetArchetypeId,
  getPoiArchetypeId,
  getStarArchetypeId,
  recordLogbookDiscovery,
} from './logbook';
import { awardProgressionXp } from './progression';
import {
  formatDepositRichness,
  generateBeltDeposits,
  generateBioSpecimenDeposits,
  generateCometDeposits,
  generateMoonDeposits,
  generatePhenomenonDeposits,
  generatePlanetDeposits,
  generatePoiDeposits,
  generateStarDeposits,
  getResourceDef,
} from './resources';
import { getActiveShipSpec, getShipScannerRange } from './ships';
import {
  formatBioSpeciesHabitat,
  formatBioSpeciesName,
  formatMoonCategory,
  formatPhenomenonKindName,
  formatPhenomenonSubtitle,
  formatPlanetCategory,
  formatRoguePlanetCategory,
  formatStarClassification,
  getBioSpeciesAccentColor,
  getMoonPosition,
  getPhenomenonAccentColor,
  getPhenomenonPosition,
  getPlanetPosition,
  getPoiPosition,
  getSectorSystemCenter,
  getStarPosition,
  sectorKey,
} from './worldGen';
import {
  awakenSectorVoidgate,
  isFallenVoidgateSalvaged,
  isVoidgateAwakened,
} from './voidgates';
import {
  BIO_SPECIES_PROFILES,
  formatBioSizeClass,
  formatBioTemperament,
  getHostileFaunaProfile,
} from './xenobiology';

export const SCAN_PULSE_DURATION_SEC = 1.15;
export const SCAN_PULSE_COOLDOWN_SEC = 0.65;
export const SCAN_HIGHLIGHT_DURATION_SEC = 4.6;

export interface ScannerContact {
  targetId: string;
  targetKind: ScanTargetKind;
  name: string;
  classification: string;
  archetypeId: LogbookArchetypeId;
  x: number;
  y: number;
  visualRadius: number;
  /** Effective edge distance from the ship in world units. */
  distance: number;
  /** True when contact falls inside the active ship's Sensor Pulse radius. */
  inRange: boolean;
  /** True when already scanned and logged in the current sector. */
  scanned: boolean;
  accentColor: string;
  deposits: ResourceDeposit[];
  scientificNote: string;
  waypointKind?: WaypointTargetKind;
  /** Optional metadata for syncing bio / phenomenon sightings on scan. */
  bioSpecies?: BioSpeciesKind;
  bioTemperament?: BioTemperament;
  bioSizeClass?: BioSizeClass;
  bioColorMorph?: string;
  bioColorMorphId?: string;
  bioVariantRarity?: BioVariantRarity;
  hostileFaunaId?: string;
  phenomenonKind?: CosmicPhenomenonKind;
  /** Optional metadata for interactive salvage POIs. */
  isSalvagePoi?: boolean;
  salvageHazard?: SalvageHazardKind;
  salvageStatus?: SalvagePoiResolution | null;
  salvageLootPreview?: string;
  salvageContext?: string;
}

export interface InRangeScanSummary {
  sensorRange: number;
  inRangeCount: number;
  unscannedInRangeCount: number;
  closestUnscannedName: string | null;
  closestUnscannedClassification: string | null;
  closestUnscannedDistance: number | null;
  isPulseActive: boolean;
}

export function createInitialScannerState(): ScannerRuntimeState {
  return {
    activePulses: [],
    highlights: [],
    pulseCooldown: 0,
    lastDiscoveryEvent: null,
    pulseCounter: 0,
  };
}

export function getBioScanTargetId(
  secKey: string,
  species: BioSpeciesKind,
): string {
  return `${secKey}-bio-scan-${species}`;
}

function getCurrentSectorSafe(state: UniverseState): SectorData | null {
  return state.sectors[sectorKey(state.currentGridX, state.currentGridY)] ?? null;
}

function formatDepositsCompact(deposits: ResourceDeposit[]): string {
  if (deposits.length === 0) return 'No harvestable seams';
  return deposits
    .slice(0, 2)
    .map(
      (d) =>
        `${formatDepositRichness(d.richness)} ${getResourceDef(d.resourceId).shortCode}`,
    )
    .join(' · ');
}

function formatDepositsVerbose(deposits: ResourceDeposit[]): string {
  if (deposits.length === 0) return 'Telemetry cataloged';
  return deposits
    .slice(0, 2)
    .map(
      (d) =>
        `${formatDepositRichness(d.richness)} ${getResourceDef(d.resourceId).name}`,
    )
    .join(' · ');
}

/**
 * Evaluates all scannable celestial bodies, belts, POIs, phenomena, comets, and
 * spaceborne organisms in the current sector with live positions and edge distances.
 */
export function collectSectorScanContacts(
  state: UniverseState,
): ScannerContact[] {
  const sector = getCurrentSectorSafe(state);
  if (!sector) return [];

  const activeSpec = getActiveShipSpec(state.hangarShips, state.activeShipId);
  const milestoneBonuses = getLogbookMilestoneBonuses(state.logbook);
  const sensorRange = Math.round(
    getShipScannerRange(activeSpec) * milestoneBonuses.scannerRangeMultiplier,
  );
  const scannedSet = new Set(state.scannedBodies[sector.key] ?? []);
  const shipX = state.ship.x;
  const shipY = state.ship.y;
  const worldTime = state.worldTime;
  const contacts: ScannerContact[] = [];

  // 1. Stars & Stellar Remnants
  for (const star of sector.stars) {
    const pos = getStarPosition(star, worldTime);
    const centerDist = Math.hypot(pos.x - shipX, pos.y - shipY);
    const edgeDist = Math.max(0, centerDist - star.radius * 1.15);
    const archetypeId = getStarArchetypeId(star);
    const spec = getLogbookSpec(archetypeId);
    const deposits = generateStarDeposits(state.globalSeed, star);

    contacts.push({
      targetId: star.id,
      targetKind: 'STAR',
      name: star.name,
      classification: formatStarClassification(star),
      archetypeId,
      x: pos.x,
      y: pos.y,
      visualRadius: star.radius,
      distance: edgeDist,
      inRange: edgeDist <= sensorRange,
      scanned: scannedSet.has(star.id),
      accentColor: star.color,
      deposits,
      scientificNote: spec.description,
      waypointKind: 'STAR',
    });
  }

  // 2. Planets & Moons
  for (const planet of sector.planets) {
    const pPos = getPlanetPosition(planet, worldTime);
    const centerDist = Math.hypot(pPos.x - shipX, pPos.y - shipY);
    const edgeDist = Math.max(0, centerDist - planet.radius);
    const archetypeId = getPlanetArchetypeId(planet.category);
    const spec = getLogbookSpec(archetypeId);
    const deposits =
      planet.deposits ?? generatePlanetDeposits(state.globalSeed, planet);

    contacts.push({
      targetId: planet.id,
      targetKind: 'PLANET',
      name: planet.name,
      classification: `${formatPlanetCategory(planet.category)} World`,
      archetypeId,
      x: pPos.x,
      y: pPos.y,
      visualRadius: planet.radius,
      distance: edgeDist,
      inRange: edgeDist <= sensorRange,
      scanned: scannedSet.has(planet.id),
      accentColor: planet.secondaryColor || planet.color,
      deposits,
      scientificNote: spec.description,
      waypointKind: 'PLANET',
    });

    for (const moon of planet.moons) {
      const mPos = getMoonPosition(moon, pPos, worldTime);
      const mDist = Math.max(
        0,
        Math.hypot(mPos.x - shipX, mPos.y - shipY) - moon.radius,
      );
      const moonSpec = getLogbookSpec('BODY_MOON');
      const mDeposits =
        moon.deposits ??
        generateMoonDeposits(state.globalSeed, moon, planet.category);

      contacts.push({
        targetId: moon.id,
        targetKind: 'MOON',
        name: moon.name,
        classification: `${formatMoonCategory(moon.category)} · ${planet.name}`,
        archetypeId: 'BODY_MOON',
        x: mPos.x,
        y: mPos.y,
        visualRadius: moon.radius,
        distance: mDist,
        inRange: mDist <= sensorRange,
        scanned: scannedSet.has(moon.id),
        accentColor: moon.color,
        deposits: mDeposits,
        scientificNote: moonSpec.description,
        waypointKind: 'MOON',
      });
    }
  }

  // 3. Asteroid Belts (evaluated by radial proximity to the ring band, anchored at nearest point on belt)
  const beltCenter = getSectorSystemCenter(sector);
  for (let bIdx = 0; bIdx < sector.asteroidBelts.length; bIdx++) {
    const belt = sector.asteroidBelts[bIdx];
    const relShipX = shipX - beltCenter.x;
    const relShipY = shipY - beltCenter.y;
    const shipR = Math.hypot(relShipX, relShipY);
    const midR = (belt.innerRadius + belt.outerRadius) * 0.5;
    let edgeDist = 0;
    let anchorR = shipR;
    if (shipR < belt.innerRadius) {
      edgeDist = belt.innerRadius - shipR;
      anchorR = belt.innerRadius + 40;
    } else if (shipR > belt.outerRadius) {
      edgeDist = shipR - belt.outerRadius;
      anchorR = belt.outerRadius - 40;
    } else {
      edgeDist = 0;
      anchorR = Math.max(belt.innerRadius + 30, Math.min(belt.outerRadius - 30, shipR));
    }

    const shipAngle = shipR > 1 ? Math.atan2(relShipY, relShipX) : 0;
    const anchorX = beltCenter.x + Math.cos(shipAngle) * (edgeDist === 0 ? midR : anchorR);
    const anchorY = beltCenter.y + Math.sin(shipAngle) * (edgeDist === 0 ? midR : anchorR);
    const beltSpec = getLogbookSpec('BODY_ASTEROID_BELT');
    const deposits =
      belt.deposits ?? generateBeltDeposits(state.globalSeed, belt);
    const beltLabel =
      sector.asteroidBelts.length > 1
        ? `${sector.name} Belt ${bIdx + 1}`
        : `${sector.name} Asteroid Belt`;

    contacts.push({
      targetId: belt.id,
      targetKind: 'ASTEROID_BELT',
      name: beltLabel,
      classification: 'Asteroid Belt',
      archetypeId: 'BODY_ASTEROID_BELT',
      x: anchorX,
      y: anchorY,
      visualRadius: 95,
      distance: edgeDist,
      inRange: edgeDist <= sensorRange,
      scanned: scannedSet.has(belt.id),
      accentColor: '#A8A29E',
      deposits,
      scientificNote: beltSpec.description,
    });
  }

  // 4. Deep Space & Salvage POIs
  for (const poi of sector.pois) {
    const poiPos = getPoiPosition(poi, state.worldTime);
    const centerDist = Math.hypot(poiPos.x - shipX, poiPos.y - shipY);
    const edgeDist = Math.max(0, centerDist - poi.radius);
    const archetypeId = getPoiArchetypeId(poi.kind);
    const spec = getLogbookSpec(archetypeId);
    const salvagePoi = isSalvagePoiKind(poi.kind);
    const deposits = salvagePoi
      ? []
      : (poi.deposits ??
        generatePoiDeposits(state.globalSeed, poi, sector.archetype));

    let salvageStatus: SalvagePoiResolution | null | undefined;
    let salvageLootPreview: string | undefined;
    let salvageHazard: SalvageHazardKind | undefined;
    if (salvagePoi) {
      salvageStatus = getSalvagePoiStatus(state.salvageStates, sector.key, poi.id);
      salvageHazard = poi.salvageHazard ?? 'INTACT';
      const loot = rollSalvageLoot(poi, state.globalSeed);
      salvageLootPreview = loot
        .map((entry) => getInventoryItemDef(entry.itemId)?.name ?? entry.itemId)
        .slice(0, 3)
        .join(' · ');
    }

    const poiClassification =
      poi.kind === 'ROGUE_PLANET' && poi.rogueCategory
        ? formatRoguePlanetCategory(poi.rogueCategory)
        : spec.title;
    const poiScientificNote =
      poi.kind === 'ROGUE_PLANET' && poi.rogueCategory
        ? poi.rogueCategory === 'FROZEN_ORPHAN'
          ? 'An ejected cryosphere frozen near absolute zero, sheathed in fractured nitrogen and methane ice sheets drifting between stars.'
          : poi.rogueCategory === 'GEOTHERMAL_ROGUE'
            ? 'A starless basaltic world kept molten beneath its dark crust by radiogenic decay, venting glowing tectonic rifts into the void.'
            : poi.rogueCategory === 'ROGUE_GIANT'
              ? 'A massive free-floating gas giant and failed sub-brown dwarf radiating faint infrared heat through bruised, storm-banded clouds.'
              : poi.rogueCategory === 'RINGED_ROGUE'
                ? 'A wandering planetary body dragging a ghostly icy debris ring—the shattered remnants of moons torn apart during stellar ejection.'
                : poi.rogueCategory === 'ABYSSAL_ROGUE'
                  ? 'A dense hydrogen atmosphere traps geothermal warmth over a sunless ocean, sustaining bioluminescent chemosynthetic blooms in total darkness.'
                  : poi.rogueCategory === 'CORE_REMNANT'
                    ? 'The stripped iron-nickel heart of a shattered world flung from a supernova, scarred with glowing radioactive decay seams.'
                    : poi.rogueCategory === 'CRYSTALLINE_ROGUE'
                      ? 'An ultra-rare faceted crystalline monolith drifting between star systems, refracting ambient nebula light across prism-like planes.'
                      : 'A near-black graphite and tar world ejected from a carbon-rich system, gleaming faintly with microscopic diamond-dust seams.'
        : spec.description;

    contacts.push({
      targetId: poi.id,
      targetKind: 'POI',
      name: poi.name,
      classification: poiClassification,
      archetypeId,
      x: poiPos.x,
      y: poiPos.y,
      visualRadius: poi.radius,
      distance: edgeDist,
      inRange: edgeDist <= sensorRange,
      scanned: scannedSet.has(poi.id),
      accentColor: poi.color,
      deposits,
      scientificNote: poiScientificNote,
      waypointKind: 'POI',
      ...(salvagePoi
        ? {
            isSalvagePoi: true,
            salvageHazard,
            salvageStatus,
            salvageLootPreview,
            salvageContext: poi.salvageContext,
          }
        : {}),
    });
  }

  // 5. Eccentric Comets
  if (state.phenomenaState.sectorKey === sector.key) {
    for (const comet of state.phenomenaState.liveComets) {
      const dist = Math.max(
        0,
        Math.hypot(comet.x - shipX, comet.y - shipY) - comet.data.nucleusRadius * 3,
      );
      const spec = getLogbookSpec('PHEN_ECCENTRIC_COMET');
      const deposits = generateCometDeposits(state.globalSeed, comet.data);

      contacts.push({
        targetId: comet.data.id,
        targetKind: 'COMET',
        name: comet.data.name,
        classification: 'Eccentric Comet',
        archetypeId: 'PHEN_ECCENTRIC_COMET',
        x: comet.x,
        y: comet.y,
        visualRadius: comet.data.nucleusRadius * 3.5,
        distance: dist,
        inRange: dist <= sensorRange,
        scanned: scannedSet.has(comet.data.id),
        accentColor: comet.data.ionColor,
        deposits,
        scientificNote: spec.description,
        waypointKind: 'COMET',
      });
    }

    // 6. Rare Cosmic Phenomena
    for (const phen of state.phenomenaState.activePhenomena) {
      const pos = getPhenomenonPosition(phen, sector, worldTime);
      const centerDist = Math.hypot(pos.x - shipX, pos.y - shipY);
      const edgeDist = Math.max(0, centerDist - phen.outerRadius * 0.65);
      const archetypeId = getPhenomenonArchetypeId(phen.kind);
      const spec = getLogbookSpec(archetypeId);
      const deposits = generatePhenomenonDeposits(
        state.globalSeed,
        phen.id,
        phen.kind,
      );

      contacts.push({
        targetId: phen.id,
        targetKind: 'PHENOMENON',
        name: phen.name,
        classification: formatPhenomenonKindName(phen.kind),
        archetypeId,
        x: pos.x,
        y: pos.y,
        visualRadius: Math.min(phen.outerRadius * 0.55, 340),
        distance: edgeDist,
        inRange: edgeDist <= sensorRange,
        scanned: scannedSet.has(phen.id),
        accentColor: getPhenomenonAccentColor(phen.kind),
        deposits,
        scientificNote: `${formatPhenomenonSubtitle(phen.kind)}. ${spec.description}`,
        waypointKind: 'PHENOMENON',
        phenomenonKind: phen.kind,
      });
    }
  }

  // 7. Live Spaceborne Organisms (nearest instance per non-lethal species + live hostile VOID_FAUNA)
  if (state.ecology.sectorKey === sector.key) {
    const bioCandidates: Array<{
      species: BioSpeciesKind;
      x: number;
      y: number;
      radius: number;
      colorVariantId?: string;
      variantLabel?: string;
      variantRarity?: BioVariantRarity;
      accentColor?: string;
    }> = [];

    for (const lev of state.ecology.leviathans) {
      bioCandidates.push({
        species: 'VOID_LEVIATHAN',
        x: lev.x,
        y: lev.y,
        radius: 90 * lev.scale,
        colorVariantId: lev.colorVariantId,
        variantLabel: lev.variantLabel,
        variantRarity: lev.variantRarity,
        accentColor: lev.accentColor,
      });
    }
    for (const manta of state.ecology.mantas) {
      bioCandidates.push({
        species: 'CORONA_MANTA',
        x: manta.x,
        y: manta.y,
        radius: 52 * manta.scale,
        colorVariantId: manta.colorVariantId,
        variantLabel: manta.variantLabel,
        variantRarity: manta.variantRarity,
        accentColor: manta.wingColor,
      });
    }
    for (const cluster of state.ecology.swarmerClusters) {
      bioCandidates.push({
        species: 'ASTEROID_SWARMER',
        x: cluster.nestX,
        y: cluster.nestY,
        radius: 68,
        colorVariantId: cluster.colorVariantId,
        variantLabel: cluster.variantLabel,
        variantRarity: cluster.variantRarity,
        accentColor: cluster.glowColor,
      });
    }
    for (const jelly of state.ecology.jellies) {
      bioCandidates.push({
        species: 'AETHER_JELLY',
        x: jelly.x,
        y: jelly.y,
        radius: 48 * jelly.scale,
        colorVariantId: jelly.colorVariantId,
        variantLabel: jelly.variantLabel,
        variantRarity: jelly.variantRarity,
        accentColor: jelly.filamentColor,
      });
    }
    for (const naut of state.ecology.nautiluses ?? []) {
      bioCandidates.push({
        species: 'GLACIAL_NAUTILUS',
        x: naut.x,
        y: naut.y,
        radius: 36 * naut.scale,
        colorVariantId: naut.colorVariantId,
        variantLabel: naut.variantLabel,
        variantRarity: naut.variantRarity,
        accentColor: naut.ciliaColor,
      });
    }
    for (const strider of state.ecology.striders ?? []) {
      bioCandidates.push({
        species: 'PRISM_STRIDER',
        x: strider.x,
        y: strider.y,
        radius: 64 * strider.scale,
        colorVariantId: strider.colorVariantId,
        variantLabel: strider.variantLabel,
        variantRarity: strider.variantRarity,
        accentColor: strider.prismColor,
      });
    }
    for (const drifter of state.ecology.drifters ?? []) {
      bioCandidates.push({
        species: 'SOLAR_DRIFTER',
        x: drifter.x,
        y: drifter.y,
        radius: 34 * drifter.scale,
        colorVariantId: drifter.colorVariantId,
        variantLabel: drifter.variantLabel,
        variantRarity: drifter.variantRarity,
        accentColor: drifter.sailColor,
      });
    }

    // Group by species, picking the nearest individual to the ship
    const nearestBySpecies = new Map<
      BioSpeciesKind,
      (typeof bioCandidates)[number] & { dist: number }
    >();
    for (const cand of bioCandidates) {
      const dist = Math.max(
        0,
        Math.hypot(cand.x - shipX, cand.y - shipY) - cand.radius,
      );
      const prev = nearestBySpecies.get(cand.species);
      if (!prev || dist < prev.dist) {
        nearestBySpecies.set(cand.species, { ...cand, dist });
      }
    }

    for (const [species, best] of nearestBySpecies.entries()) {
      const targetId = getBioScanTargetId(sector.key, species);
      const archetypeId = getBioArchetypeId(species);
      const spec = getLogbookSpec(archetypeId);
      const profile = BIO_SPECIES_PROFILES[species];
      const variant = getBioColorVariant(species, best.colorVariantId);
      const colorMorph = variant?.label ?? best.variantLabel ?? 'Standard';
      const variantRarity = variant?.rarity ?? best.variantRarity ?? 'COMMON';
      const deposits = generateBioSpecimenDeposits(
        state.globalSeed,
        sector.key,
        species,
        sector.archetype,
      );

      contacts.push({
        targetId,
        targetKind: 'BIO',
        name: formatBioSpeciesName(species),
        classification: `${formatBioTemperament(profile.temperament)} · ${formatBioSizeClass(profile.sizeClass)} · ${colorMorph}`,
        archetypeId,
        x: best.x,
        y: best.y,
        visualRadius: best.radius,
        distance: best.dist,
        inRange: best.dist <= sensorRange,
        scanned: scannedSet.has(targetId),
        accentColor: best.accentColor || getBioSpeciesAccentColor(species),
        deposits,
        scientificNote: spec.description,
        bioSpecies: species,
        bioTemperament: profile.temperament,
        bioSizeClass: profile.sizeClass,
        bioColorMorph: colorMorph,
        bioColorMorphId: variant?.id ?? best.colorVariantId,
        bioVariantRarity: variantRarity,
      });
    }
  }

  // 7b. Live Hostile VOID_FAUNA (scannable for species, temperament, size class, and color morph)
  if (state.hostiles && state.hostiles.length > 0) {
    for (const h of state.hostiles) {
      if (h.factionId !== 'VOID_FAUNA') continue;
      const archId = getFaunaArchetypeId(h.archetypeId);
      if (!archId) continue;
      const spec = getHostileSpec(h.archetypeId);
      const variant = getHostileColorVariant(h.archetypeId, h.colorVariantId);
      const profile = getHostileFaunaProfile(h.archetypeId);
      const logSpec = getLogbookSpec(archId);
      const temperament = spec.temperament ?? profile?.temperament ?? 'TERRITORIAL';
      const sizeClass = spec.sizeClass ?? profile?.sizeClass ?? 'MEDIUM';
      const colorMorph = variant?.label ?? 'Standard';
      const variantRarity = variant?.rarity ?? 'COMMON';
      const radius = Math.max(24, spec.collisionRadius * 1.35);
      const dist = Math.max(0, Math.hypot(h.x - shipX, h.y - shipY) - radius);

      contacts.push({
        targetId: h.id,
        targetKind: 'BIO',
        name: spec.name,
        classification: `${formatBioTemperament(temperament)} · ${formatBioSizeClass(sizeClass)} · ${colorMorph}`,
        archetypeId: archId,
        x: h.x,
        y: h.y,
        visualRadius: radius,
        distance: dist,
        inRange: dist <= sensorRange,
        scanned: scannedSet.has(h.id),
        accentColor: variant?.accentColor ?? spec.accentColor,
        deposits: [],
        scientificNote: logSpec.description,
        bioTemperament: temperament,
        bioSizeClass: sizeClass,
        bioColorMorph: colorMorph,
        bioColorMorphId: variant?.id ?? h.colorVariantId,
        bioVariantRarity: variantRarity,
        hostileFaunaId: h.id,
      });
    }
  }

  // 7. Ancient Voidgate & Fallen Voidgate Wreck
  if (sector.voidgate) {
    const gate = sector.voidgate;
    const edgeDist = Math.max(
      0,
      Math.hypot(gate.x - shipX, gate.y - shipY) - gate.radius,
    );
    const awakened = isVoidgateAwakened(state, sector.key);
    const spec = getLogbookSpec('RELIC_VOIDGATE');
    contacts.push({
      targetId: gate.id,
      targetKind: 'VOIDGATE',
      name: gate.name,
      classification: awakened ? 'Awakened Voidgate' : 'Dormant Ancient Voidgate',
      archetypeId: 'RELIC_VOIDGATE',
      x: gate.x,
      y: gate.y,
      visualRadius: gate.radius,
      distance: edgeDist,
      inRange: edgeDist <= sensorRange,
      scanned: scannedSet.has(gate.id) || awakened,
      accentColor: gate.primaryColor,
      deposits: [],
      scientificNote: spec.description,
      waypointKind: 'VOIDGATE',
    });
  }

  if (sector.fallenVoidgateWreck) {
    const wreck = sector.fallenVoidgateWreck;
    const edgeDist = Math.max(
      0,
      Math.hypot(wreck.x - shipX, wreck.y - shipY) - wreck.radius,
    );
    const salvaged = isFallenVoidgateSalvaged(state, sector.key);
    const spec = getLogbookSpec('RELIC_FALLEN_VOIDGATE');
    contacts.push({
      targetId: wreck.id,
      targetKind: 'FALLEN_VOIDGATE',
      name: wreck.name,
      classification: salvaged
        ? 'Salvaged Voidgate Wreck'
        : 'Fallen Voidgate Wreck · Gate Core',
      archetypeId: 'RELIC_FALLEN_VOIDGATE',
      x: wreck.x,
      y: wreck.y,
      visualRadius: wreck.radius,
      distance: edgeDist,
      inRange: edgeDist <= sensorRange,
      scanned: scannedSet.has(wreck.id),
      accentColor: salvaged ? '#94A3B8' : '#38BDF8',
      deposits: [],
      scientificNote: spec.description,
      waypointKind: 'FALLEN_VOIDGATE',
    });
  }

  contacts.sort((a, b) => a.distance - b.distance);
  return contacts;
}

/**
 * Lightweight summary for the context-aware in-flight HUD scan action pill.
 */
export function getInRangeScanSummary(state: UniverseState): InRangeScanSummary {
  const activeSpec = getActiveShipSpec(state.hangarShips, state.activeShipId);
  const milestoneBonuses = getLogbookMilestoneBonuses(state.logbook);
  const sensorRange = Math.round(
    getShipScannerRange(activeSpec) * milestoneBonuses.scannerRangeMultiplier,
  );
  const contacts = collectSectorScanContacts(state);

  let inRangeCount = 0;
  let unscannedInRangeCount = 0;
  let closestUnscanned: ScannerContact | null = null;

  for (const c of contacts) {
    if (!c.inRange) continue;
    inRangeCount += 1;
    if (!c.scanned) {
      unscannedInRangeCount += 1;
      if (!closestUnscanned || c.distance < closestUnscanned.distance) {
        closestUnscanned = c;
      }
    }
  }

  return {
    sensorRange,
    inRangeCount,
    unscannedInRangeCount,
    closestUnscannedName: closestUnscanned?.name ?? null,
    closestUnscannedClassification: closestUnscanned?.classification ?? null,
    closestUnscannedDistance: closestUnscanned
      ? Math.round(closestUnscanned.distance)
      : null,
    isPulseActive: state.scanner.activePulses.length > 0,
  };
}

/**
 * Fires an expanding sonar pulse wave outward from the active ship across the canvas.
 */
export function triggerSensorPulse(state: UniverseState): UniverseState {
  if (state.scanner.pulseCooldown > 0.05) {
    return state;
  }

  const activeSpec = getActiveShipSpec(state.hangarShips, state.activeShipId);
  const milestoneBonuses = getLogbookMilestoneBonuses(state.logbook);
  const maxRadius = Math.round(
    getShipScannerRange(activeSpec) * milestoneBonuses.scannerRangeMultiplier,
  );
  const nextPulseId = state.scanner.pulseCounter + 1;

  const newPulse: ScannerPulseWave = {
    id: nextPulseId,
    originX: state.ship.x,
    originY: state.ship.y,
    radius: 28,
    maxRadius,
    speed: maxRadius / SCAN_PULSE_DURATION_SEC,
    age: 0,
    duration: SCAN_PULSE_DURATION_SEC,
    analyzedTargetIds: [],
  };

  return {
    ...state,
    scanner: {
      ...state.scanner,
      activePulses: [...state.scanner.activePulses, newPulse],
      pulseCooldown: SCAN_PULSE_COOLDOWN_SEC,
      pulseCounter: nextPulseId,
    },
  };
}

/**
 * Advances active sonar pulse waves, analyzes every body/phenomenon/organism as the wave
 * front crosses it, records Logbook & persistent scanned flags, and updates canvas brackets.
 */
export function tickScannerRuntime(
  state: UniverseState,
  dt: number,
): UniverseState {
  const scanner = state.scanner;
  const nextCooldown = Math.max(0, scanner.pulseCooldown - dt);

  if (
    scanner.activePulses.length === 0 &&
    scanner.highlights.length === 0 &&
    nextCooldown === scanner.pulseCooldown
  ) {
    return state;
  }

  const sector = getCurrentSectorSafe(state);

  // Age existing highlight brackets
  const nextHighlights: ScanHighlightBracket[] = [];
  for (const h of scanner.highlights) {
    const nextAge = h.age + dt;
    if (nextAge < h.duration) {
      nextHighlights.push({ ...h, age: nextAge });
    }
  }

  // Advance active sonar waves
  const nextPulses: ScannerPulseWave[] = [];
  let scannedBodies = state.scannedBodies;
  let logbook = state.logbook;
  let sectors = state.sectors;
  let bioSightings = state.bioSightings;
  let phenomenonSightings = state.phenomenonSightings;
  let eventCounter = state.eventCounter;
  let activeContracts = state.activeContracts;
  let lastContractEvent = state.lastContractEvent;
  let credits = state.credits;
  let claimedLogbookMilestones = state.claimedLogbookMilestones;
  let lastLogbookMilestoneEvent = state.lastLogbookMilestoneEvent;
  let lastDiscoveryEvent: ScanDiscoveryEvent | null = scanner.lastDiscoveryEvent;
  let explorationXpEarned = 0;
  let shouldAwakenVoidgate = false;

  let cachedContacts: ScannerContact[] | null = null;
  const ensureContacts = () => {
    if (!cachedContacts) {
      cachedContacts = collectSectorScanContacts(state);
    }
    return cachedContacts;
  };

  for (const pulse of scanner.activePulses) {
    const nextAge = pulse.age + dt;
    const nextRadius = Math.min(pulse.maxRadius, pulse.radius + pulse.speed * dt);
    const analyzedSet = new Set(pulse.analyzedTargetIds);

    if (sector) {
      const contacts = ensureContacts();
      const currentScannedList = scannedBodies[sector.key] ?? [];
      const sectorScannedSet = new Set(currentScannedList);
      let sectorScannedMutated = false;

      for (const contact of contacts) {
        if (analyzedSet.has(contact.targetId)) continue;

        // Check if wave front from pulse origin has reached this contact's edge
        let distFromOrigin: number;
        if (contact.targetKind === 'ASTEROID_BELT') {
          const belt = sector.asteroidBelts.find((b) => b.id === contact.targetId);
          if (belt) {
            const sysCenter = getSectorSystemCenter(sector);
            const origR = Math.hypot(
              pulse.originX - sysCenter.x,
              pulse.originY - sysCenter.y,
            );
            if (origR < belt.innerRadius) distFromOrigin = belt.innerRadius - origR;
            else if (origR > belt.outerRadius)
              distFromOrigin = origR - belt.outerRadius;
            else distFromOrigin = 0;
          } else {
            distFromOrigin = Math.hypot(
              contact.x - pulse.originX,
              contact.y - pulse.originY,
            );
          }
        } else {
          const edgeAllowance =
            contact.targetKind === 'PHENOMENON'
              ? contact.visualRadius * 1.15
              : contact.visualRadius;
          distFromOrigin = Math.max(
            0,
            Math.hypot(contact.x - pulse.originX, contact.y - pulse.originY) -
              edgeAllowance,
          );
        }

        if (distFromOrigin > nextRadius) continue;

        // Wave front just swept over this target!
        analyzedSet.add(contact.targetId);

        if (contact.targetKind === 'VOIDGATE') {
          shouldAwakenVoidgate = true;
        }

        const wasAlreadyScanned = sectorScannedSet.has(contact.targetId);
        if (!wasAlreadyScanned) {
          sectorScannedSet.add(contact.targetId);
          sectorScannedMutated = true;
          explorationXpEarned += 10;
        }

        // Record into Galactic Logbook (even on first scan, and keeps prospected sites up to date)
        let isNewArchetype = false;
        if (!wasAlreadyScanned || !logbook[contact.archetypeId]) {
          const res = recordLogbookDiscovery(logbook, {
            archetypeId: contact.archetypeId,
            bodyId: contact.targetId,
            bodyName: contact.name,
            sectorKey: sector.key,
            sectorName: sector.name,
            gridX: sector.gridX,
            gridY: sector.gridY,
            deposits: contact.deposits,
            variantId: contact.bioColorMorphId,
          });
          logbook = res.nextLogbook;
          isNewArchetype = res.isNewArchetype;
          if (isNewArchetype) {
            explorationXpEarned += 18;
          }
        }

        // Sync spaceborne bio or cosmic phenomenon sightings with Star Chart / Telemetry
        if (contact.bioSpecies) {
          const curSec = sectors[sector.key] ?? sector;
          if (!curSec.sightedSpecies.includes(contact.bioSpecies)) {
            const merged = [...curSec.sightedSpecies, contact.bioSpecies];
            sectors = {
              ...sectors,
              [sector.key]: { ...curSec, sightedSpecies: merged },
            };
            bioSightings = { ...bioSightings, [sector.key]: merged };
          }
        }
        if (contact.phenomenonKind) {
          const curSec = sectors[sector.key] ?? sector;
          if (!curSec.sightedPhenomena.includes(contact.phenomenonKind)) {
            const merged = [...curSec.sightedPhenomena, contact.phenomenonKind];
            sectors = {
              ...sectors,
              [sector.key]: { ...curSec, sightedPhenomena: merged },
            };
            phenomenonSightings = { ...phenomenonSightings, [sector.key]: merged };
          }
        }

        // Spawn or refresh diegetic telemetry bracket on the canvas
        const existingIdx = nextHighlights.findIndex(
          (h) => h.targetId === contact.targetId,
        );
        const hazardousSalvage =
          contact.isSalvagePoi && isHazardousSalvage(contact.salvageHazard);
        const bracketSubtitle = contact.isSalvagePoi
          ? contact.salvageStatus === 'LOOTED'
            ? 'SALVAGED · Stripped'
            : contact.salvageStatus === 'DETONATED'
              ? 'DETONATED · Debris Field'
              : hazardousSalvage
                ? `⚠ ${formatSalvageHazardLabel(contact.salvageHazard!).toUpperCase()} · High-Grade Salvage`
                : `INTACT SALVAGE · ${contact.salvageLootPreview ?? 'Salvage Parts'}`
          : contact.targetKind === 'BIO'
            ? contact.classification
            : contact.targetKind === 'PHENOMENON'
              ? `${contact.classification} · ${formatDepositsCompact(contact.deposits)}`
              : formatDepositsCompact(contact.deposits);

        const bracket: ScanHighlightBracket = {
          id: `${contact.targetId}-${pulse.id}`,
          targetId: contact.targetId,
          targetKind: contact.targetKind,
          label: contact.name,
          subtitle: bracketSubtitle,
          accentColor:
            hazardousSalvage && !contact.salvageStatus
              ? '#FB7185'
              : contact.bioTemperament === 'APEX_HOSTILE'
                ? '#FB7185'
                : isNewArchetype
                  ? '#34D399'
                  : contact.targetKind === 'BIO'
                    ? contact.accentColor
                    : '#22D3EE',
          fallbackX: contact.x,
          fallbackY: contact.y,
          fallbackRadius: Math.max(36, contact.visualRadius),
          age: 0,
          duration: SCAN_HIGHLIGHT_DURATION_SEC,
          isNewArchetype,
          ...(contact.bioTemperament ? { bioTemperament: contact.bioTemperament } : {}),
          ...(contact.bioSizeClass ? { bioSizeClass: contact.bioSizeClass } : {}),
          ...(contact.bioColorMorph ? { bioColorMorph: contact.bioColorMorph } : {}),
          ...(contact.bioVariantRarity ? { bioVariantRarity: contact.bioVariantRarity } : {}),
        };

        if (existingIdx >= 0) {
          nextHighlights[existingIdx] = bracket;
        } else {
          nextHighlights.push(bracket);
        }

        // Emit subtle discovery toast event for newly scanned targets
        if (!wasAlreadyScanned) {
          eventCounter += 1;
          const summaryLine = contact.isSalvagePoi
            ? contact.salvageStatus === 'LOOTED'
              ? `${contact.classification} · Already salvaged`
              : contact.salvageStatus === 'DETONATED'
                ? `${contact.classification} · Core detonated`
                : hazardousSalvage
                  ? `⚠ ${formatSalvageHazardLabel(contact.salvageHazard!)} · ${contact.salvageLootPreview ?? 'High-Grade Salvage'}`
                  : `Intact · ${contact.salvageLootPreview ?? 'Salvage Parts'}`
            : contact.targetKind === 'BIO'
              ? contact.deposits.length > 0
                ? `${contact.classification} · ${formatDepositsVerbose(contact.deposits)}`
                : contact.classification
              : contact.targetKind === 'PHENOMENON'
                ? `${contact.classification} · ${formatDepositsVerbose(contact.deposits)}`
                : formatDepositsVerbose(contact.deposits);

          lastDiscoveryEvent = {
            id: eventCounter,
            targetId: contact.targetId,
            targetKind: contact.targetKind,
            targetName: contact.name,
            classification: contact.classification,
            summaryLine,
            isNewLogbookEntry: isNewArchetype,
            deposits: contact.deposits,
            ...(contact.bioTemperament ? { bioTemperament: contact.bioTemperament } : {}),
            ...(contact.bioSizeClass ? { bioSizeClass: contact.bioSizeClass } : {}),
            ...(contact.bioColorMorph ? { bioColorMorph: contact.bioColorMorph } : {}),
            ...(contact.bioVariantRarity ? { bioVariantRarity: contact.bioVariantRarity } : {}),
          };

          const scanContractRes = advanceContractsOnScan(
            activeContracts,
            contact.targetKind,
            true,
            eventCounter,
            state.worldTime,
          );
          activeContracts = scanContractRes.nextActiveContracts;
          eventCounter = scanContractRes.nextEventCounter;
          if (scanContractRes.completedEvent) {
            lastContractEvent = scanContractRes.completedEvent;
          }
        }
      }

      if (sectorScannedMutated) {
        scannedBodies = {
          ...scannedBodies,
          [sector.key]: Array.from(sectorScannedSet),
        };
      }
    }

    if (nextAge < pulse.duration) {
      nextPulses.push({
        ...pulse,
        age: nextAge,
        radius: nextRadius,
        analyzedTargetIds: Array.from(analyzedSet),
      });
    }
  }

  // Evaluate newly achieved Logbook Survey Milestones (passive buffs + one-time Credit stipends)
  if (logbook !== state.logbook) {
    const milestoneRes = evaluateNewLogbookMilestones(
      logbook,
      claimedLogbookMilestones,
      credits,
      eventCounter,
    );
    claimedLogbookMilestones = milestoneRes.nextClaimedMilestones;
    credits = milestoneRes.nextCredits;
    eventCounter = milestoneRes.nextEventCounter;
    if (milestoneRes.unlockedEvent) {
      lastLogbookMilestoneEvent = milestoneRes.unlockedEvent;
      explorationXpEarned += 35;
    }
  }

  let nextProgression = state.progression;
  let nextLastLevelUpEvent = state.lastLevelUpEvent;
  if (explorationXpEarned > 0) {
    const xpRes = awardProgressionXp({
      progression: nextProgression,
      skillId: 'EXPLORATION',
      amount: explorationXpEarned,
      eventCounter,
      lastLevelUpEvent: nextLastLevelUpEvent,
    });
    nextProgression = xpRes.progression;
    eventCounter = xpRes.eventCounter;
    nextLastLevelUpEvent = xpRes.lastLevelUpEvent;
  }

  let nextState: UniverseState = {
    ...state,
    progression: nextProgression,
    lastLevelUpEvent: nextLastLevelUpEvent,
    sectors,
    bioSightings,
    phenomenonSightings,
    scannedBodies,
    logbook,
    credits,
    activeContracts,
    lastContractEvent,
    claimedLogbookMilestones,
    lastLogbookMilestoneEvent,
    eventCounter,
    scanner: {
      ...scanner,
      activePulses: nextPulses,
      highlights: nextHighlights,
      pulseCooldown: nextCooldown,
      lastDiscoveryEvent,
    },
  };

  if (sector && shouldAwakenVoidgate) {
    nextState = awakenSectorVoidgate(nextState, sector.key);
  }

  return nextState;
}

/**
 * Resolves the live world position & radius of a ScanHighlightBracket so diegetic
 * telemetry brackets stay locked onto orbiting planets, moons, comets, and organisms.
 */
export function resolveHighlightPosition(
  bracket: ScanHighlightBracket,
  state: UniverseState,
): { x: number; y: number; radius: number } {
  const sector = getCurrentSectorSafe(state);
  if (!sector) {
    return {
      x: bracket.fallbackX,
      y: bracket.fallbackY,
      radius: bracket.fallbackRadius,
    };
  }

  const worldTime = state.worldTime;

  if (bracket.targetKind === 'STAR') {
    const star = sector.stars.find((s) => s.id === bracket.targetId);
    if (star) {
      const pos = getStarPosition(star, worldTime);
      return { x: pos.x, y: pos.y, radius: star.radius };
    }
  } else if (bracket.targetKind === 'PLANET') {
    const planet = sector.planets.find((p) => p.id === bracket.targetId);
    if (planet) {
      const pos = getPlanetPosition(planet, worldTime);
      return { x: pos.x, y: pos.y, radius: planet.radius };
    }
  } else if (bracket.targetKind === 'MOON') {
    for (const planet of sector.planets) {
      const moon = planet.moons.find((m) => m.id === bracket.targetId);
      if (moon) {
        const pPos = getPlanetPosition(planet, worldTime);
        const mPos = getMoonPosition(moon, pPos, worldTime);
        return { x: mPos.x, y: mPos.y, radius: Math.max(20, moon.radius * 1.4) };
      }
    }
  } else if (bracket.targetKind === 'COMET') {
    const liveComet = state.phenomenaState.liveComets.find(
      (c) => c.data.id === bracket.targetId,
    );
    if (liveComet) {
      return {
        x: liveComet.x,
        y: liveComet.y,
        radius: Math.max(36, liveComet.data.nucleusRadius * 3.2),
      };
    }
  } else if (bracket.targetKind === 'PHENOMENON') {
    const phen = state.phenomenaState.activePhenomena.find(
      (p) => p.id === bracket.targetId,
    );
    if (phen) {
      const pos = getPhenomenonPosition(phen, sector, worldTime);
      return {
        x: pos.x,
        y: pos.y,
        radius: Math.min(phen.outerRadius * 0.42, 260),
      };
    }
  } else if (bracket.targetKind === 'BIO') {
    const hostileMatch = state.hostiles?.find((h) => h.id === bracket.targetId);
    if (hostileMatch) {
      const hSpec = getHostileSpec(hostileMatch.archetypeId);
      return {
        x: hostileMatch.x,
        y: hostileMatch.y,
        radius: Math.max(24, hSpec.collisionRadius * 1.4),
      };
    }
    if (bracket.targetId.endsWith('VOID_LEVIATHAN') && state.ecology.leviathans[0]) {
      const lev = state.ecology.leviathans[0];
      return { x: lev.x, y: lev.y, radius: 85 * lev.scale };
    }
    if (bracket.targetId.endsWith('CORONA_MANTA') && state.ecology.mantas[0]) {
      const m = state.ecology.mantas[0];
      return { x: m.x, y: m.y, radius: 52 * m.scale };
    }
    if (
      bracket.targetId.endsWith('ASTEROID_SWARMER') &&
      state.ecology.swarmerClusters[0]
    ) {
      const c = state.ecology.swarmerClusters[0];
      return { x: c.nestX, y: c.nestY, radius: 64 };
    }
    if (bracket.targetId.endsWith('AETHER_JELLY') && state.ecology.jellies[0]) {
      const j = state.ecology.jellies[0];
      return { x: j.x, y: j.y, radius: 46 * j.scale };
    }
    if (
      bracket.targetId.endsWith('GLACIAL_NAUTILUS') &&
      state.ecology.nautiluses?.[0]
    ) {
      const n = state.ecology.nautiluses[0];
      return { x: n.x, y: n.y, radius: 36 * n.scale };
    }
    if (
      bracket.targetId.endsWith('PRISM_STRIDER') &&
      state.ecology.striders?.[0]
    ) {
      const st = state.ecology.striders[0];
      return { x: st.x, y: st.y, radius: 62 * st.scale };
    }
    if (
      bracket.targetId.endsWith('SOLAR_DRIFTER') &&
      state.ecology.drifters?.[0]
    ) {
      const dr = state.ecology.drifters[0];
      return { x: dr.x, y: dr.y, radius: 34 * dr.scale };
    }
  }

  return {
    x: bracket.fallbackX,
    y: bracket.fallbackY,
    radius: bracket.fallbackRadius,
  };
}
