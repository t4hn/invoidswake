import {
  BioSpeciesKind,
  CosmicPhenomenonKind,
  GalacticRegionKind,
  MoonCategory,
  PlanetCategory,
  RoguePlanetCategory,
  SectorData,
  StarData,
  SystemArchetype,
  SystemMetadataTag,
} from '../types/universe';

export function formatTagLabel(tag: SystemMetadataTag): string {
  switch (tag) {
    case 'STAR_CLUSTER':
      return 'Star Cluster';
    case 'GALACTIC_VOID':
      return 'Galactic Void';
    case 'NEBULA_CLOUD':
      return 'Nebula Region';
    case 'MINERAL_BELT':
      return 'Asteroid Belt';
    case 'EXOTIC_REMNANT':
      return 'Exotic Remnant';
    case 'ROGUE_BODY':
      return 'Rogue Body';
    case 'HIGH_LUMINOSITY':
      return 'High Luminosity';
    case 'BINARY_DYNAMICS':
      return 'Multi-Star Orbit';
  }
}

export function formatArchetypeLabel(archetype: SystemArchetype): string {
  switch (archetype) {
    case 'FRONTIER_STANDARD':
      return 'Frontier Standard';
    case 'BELT_CLUSTER':
      return 'Belt Cluster';
    case 'SHIP_GRAVEYARD':
      return 'Ship Graveyard';
    case 'FORGE_SYSTEM':
      return 'Forge System';
    case 'BIO_SANCTUARY':
      return 'Bio-Sanctuary';
    case 'RELIC_ANOMALY':
      return 'Relic Anomaly';
  }
}

export function formatArchetypeSubtitle(archetype: SystemArchetype): string {
  switch (archetype) {
    case 'FRONTIER_STANDARD':
      return 'Balanced Planetary Architecture';
    case 'BELT_CLUSTER':
      return 'Dense Prospector Asteroid Rings';
    case 'SHIP_GRAVEYARD':
      return 'Clustered Derelict Salvage Field';
    case 'FORGE_SYSTEM':
      return 'Extreme Inner Thermal Foundry';
    case 'BIO_SANCTUARY':
      return 'Living Multi-Species Nebula Pocket';
    case 'RELIC_ANOMALY':
      return 'Exotic Remnant & Ancient Ruins';
  }
}

export function getArchetypeAccentColor(archetype: SystemArchetype): string {
  switch (archetype) {
    case 'FRONTIER_STANDARD':
      return '#38BDF8';
    case 'BELT_CLUSTER':
      return '#F59E0B';
    case 'SHIP_GRAVEYARD':
      return '#94A3B8';
    case 'FORGE_SYSTEM':
      return '#F97316';
    case 'BIO_SANCTUARY':
      return '#2DD4BF';
    case 'RELIC_ANOMALY':
      return '#C084FC';
  }
}

export function formatRegionLabel(region: GalacticRegionKind): string {
  switch (region) {
    case 'STAR_CLUSTER':
      return 'Star Cluster';
    case 'GALACTIC_ARM':
      return 'Spiral Arm';
    case 'GALACTIC_VOID':
      return 'Galactic Void';
  }
}

export function formatStarClassification(star: StarData): string {
  switch (star.objectKind) {
    case 'WHITE_DWARF':
      return 'White Dwarf';
    case 'NEUTRON_STAR':
      return 'Neutron Star';
    case 'BLACK_HOLE':
      if (star.singularityClass === 'SUPERMASSIVE') {
        return 'Supermassive Black Hole';
      }
      if (star.singularityClass === 'MASSIVE') {
        return 'Massive Black Hole';
      }
      return 'Black Hole';
    case 'MAIN_SEQUENCE':
      return `Class ${star.spectralClass ?? 'G'}`;
  }
}

export function formatSectorKindLabel(sector: SectorData): string {
  if (sector.kind === 'EXOTIC_SYSTEM' && sector.stars[0]) {
    return formatStarClassification(sector.stars[0]);
  }
  switch (sector.kind) {
    case 'SINGLE_STAR':
      return 'Single-Star System';
    case 'BINARY_STAR':
      return 'Binary Star System';
    case 'TRINARY_STAR':
      return 'Trinary Star System';
    case 'EXOTIC_SYSTEM':
      return 'Exotic Remnant';
    case 'DEEP_SPACE':
      return 'Deep Space';
  }
}

export function formatPlanetCategory(category: PlanetCategory): string {
  switch (category) {
    case 'MAGMA_OCEAN':
      return 'Magma Ocean';
    case 'VOLCANIC':
      return 'Volcanic';
    case 'SCORCHED':
      return 'Scorched';
    case 'ASH':
      return 'Ash';
    case 'SHATTERED':
      return 'Shattered';
    case 'CARBON':
      return 'Carbon';
    case 'TOXIC':
      return 'Toxic';
    case 'ARID':
      return 'Arid';
    case 'ALKALI':
      return 'Alkali';
    case 'SAVANNA':
      return 'Savanna';
    case 'EYEBALL':
      return 'Eyeball';
    case 'TERRAN':
      return 'Terran';
    case 'ARCHIPELAGO':
      return 'Archipelago';
    case 'VERDANT':
      return 'Verdant';
    case 'BOG':
      return 'Bog';
    case 'BIOLUMINESCENT':
      return 'Bioluminescent';
    case 'OCEANIC':
      return 'Oceanic';
    case 'TUNDRA':
      return 'Tundra';
    case 'GLACIAL':
      return 'Glacial';
    case 'HYDROCARBON':
      return 'Hydrocarbon';
    case 'HOT_JUPITER':
      return 'Hot Jupiter';
    case 'GAS_GIANT':
      return 'Gas Giant';
    case 'STORM_GIANT':
      return 'Storm Giant';
    case 'HAZE_GIANT':
      return 'Haze Giant';
    case 'PALE_GIANT':
      return 'Pale Giant';
    case 'ICE_GIANT':
      return 'Ice Giant';
    case 'RINGED_DWARF':
      return 'Ringed Dwarf';
    case 'CRYSTALLINE':
      return 'Crystalline';
    case 'FROZEN':
      return 'Frozen';
  }
}

export function formatMoonCategory(category: MoonCategory): string {
  switch (category) {
    case 'REGOLITH':
      return 'Regolith Moon';
    case 'ICY':
      return 'Icy Moon';
    case 'SULFUR':
      return 'Sulfur Moon';
    case 'HAZY':
      return 'Hazy Moon';
    case 'CAPTURED_ASTEROID':
      return 'Captured Asteroid';
  }
}

export function formatRoguePlanetCategory(category: RoguePlanetCategory): string {
  switch (category) {
    case 'FROZEN_ORPHAN':
      return 'Frozen Orphan';
    case 'GEOTHERMAL_ROGUE':
      return 'Geothermal Rift';
    case 'ROGUE_GIANT':
      return 'Orphan Giant';
    case 'RINGED_ROGUE':
      return 'Ringed Wanderer';
    case 'CARBON_ROGUE':
      return 'Carbon Drifter';
    case 'ABYSSAL_ROGUE':
      return 'Abyssal Orphan';
    case 'CORE_REMNANT':
      return 'Core Remnant';
    case 'CRYSTALLINE_ROGUE':
      return 'Void Shard';
  }
}

export function formatBioSpeciesName(species: BioSpeciesKind): string {
  switch (species) {
    case 'VOID_LEVIATHAN':
      return 'Void Leviathan';
    case 'CORONA_MANTA':
      return 'Corona Manta';
    case 'ASTEROID_SWARMER':
      return 'Asteroid Swarmer';
    case 'AETHER_JELLY':
      return 'Aether Jelly';
    case 'GLACIAL_NAUTILUS':
      return 'Glacial Nautilus';
    case 'PRISM_STRIDER':
      return 'Prism Strider';
    case 'SOLAR_DRIFTER':
      return 'Solar Drifter';
  }
}

export function formatBioSpeciesHabitat(species: BioSpeciesKind): string {
  switch (species) {
    case 'VOID_LEVIATHAN':
      return 'Nebula Migratory Organism';
    case 'CORONA_MANTA':
      return 'Inner-Corona Solar Glider';
    case 'ASTEROID_SWARMER':
      return 'Belt Nest Boid Colony';
    case 'AETHER_JELLY':
      return 'Void Bio-Electric Drifter';
    case 'GLACIAL_NAUTILUS':
      return 'Cryo-Orbital Shell Filterer';
    case 'PRISM_STRIDER':
      return 'Pelagic Nebula Ribbon-Ray';
    case 'SOLAR_DRIFTER':
      return 'Stellar-Wind Plasma Polyp';
  }
}

export function getBioSpeciesAccentColor(species: BioSpeciesKind): string {
  switch (species) {
    case 'VOID_LEVIATHAN':
      return '#2DD4BF';
    case 'CORONA_MANTA':
      return '#FBBF24';
    case 'ASTEROID_SWARMER':
      return '#A3E635';
    case 'AETHER_JELLY':
      return '#C084FC';
    case 'GLACIAL_NAUTILUS':
      return '#38BDF8';
    case 'PRISM_STRIDER':
      return '#818CF8';
    case 'SOLAR_DRIFTER':
      return '#FB923C';
  }
}

export function formatPhenomenonKindName(kind: CosmicPhenomenonKind): string {
  switch (kind) {
    case 'SUPERNOVA_REMNANT':
      return 'Supernova Remnant';
    case 'MAGNETAR':
      return 'Magnetar';
    case 'ION_STORM':
      return 'Ion Storm';
    case 'PROTO_PLANETARY_DISK':
      return 'Proto-Planetary Disk';
  }
}

export function formatPhenomenonSubtitle(kind: CosmicPhenomenonKind): string {
  switch (kind) {
    case 'SUPERNOVA_REMNANT':
      return 'Expanding Shockwave Shell & Pulsar';
    case 'MAGNETAR':
      return 'Hyper-Magnetized EM Pulse Star';
    case 'ION_STORM':
      return 'Charged Electromagnetic Gas Pocket';
    case 'PROTO_PLANETARY_DISK':
      return 'Luminous Dust Spiral & Planetesimals';
  }
}

export function getPhenomenonAccentColor(kind: CosmicPhenomenonKind): string {
  switch (kind) {
    case 'SUPERNOVA_REMNANT':
      return '#E879F9';
    case 'MAGNETAR':
      return '#C084FC';
    case 'ION_STORM':
      return '#A855F7';
    case 'PROTO_PLANETARY_DISK':
      return '#F59E0B';
  }
}

