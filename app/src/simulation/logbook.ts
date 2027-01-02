import {
  BioSpeciesKind,
  CosmicPhenomenonKind,
  DeepSpacePoiKind,
  HostileArchetypeId,
  LogbookArchetypeId,
  LogbookCategory,
  LogbookEntry,
  LogbookMilestoneEvent,
  PlanetCategory,
  ProspectedSiteRecord,
  ResourceDeposit,
  ResourceId,
  StarData,
} from '../types/universe';
import { BIO_COLOR_VARIANTS, FAUNA_COLOR_VARIANTS } from './colorVariants';
import { getRichnessRank } from './resources';

export interface LogbookArchetypeSpec {
  id: LogbookArchetypeId;
  category: LogbookCategory;
  title: string;
  subtitle: string;
  accentColor: string;
  description: string;
  fieldHint: string;
  typicalResources: readonly ResourceId[];
}

export interface SurveyMilestone {
  id: string;
  title: string;
  requiredCount: number;
  summary: string;
  /** One-time Credits (CR) grant awarded when this milestone is reached. */
  creditGrant: number;
  /** Concise single-line reward callout shown on milestone cards & toasts. */
  rewardSummary: string;
  /** Detailed passive buffs / unlocks granted permanently by this milestone. */
  rewardDetails: readonly string[];
  scannerRangeBonusPct: number;
  extractionSpeedBonusPct: number;
  salvageSpeedBonusPct: number;
  contractPayoutBonusPct: number;
  refinerySpeedBonusPct: number;
  unlockedBlueprintIds?: readonly string[];
  unlockedBlueprintLabel?: string;
  unlockedLiveryId?: string;
  unlockedLiveryLabel?: string;
}

export interface LogbookMilestoneBonuses {
  discoveredCount: number;
  earnedMilestoneIds: readonly string[];
  scannerRangeBonusPct: number;
  extractionSpeedBonusPct: number;
  salvageSpeedBonusPct: number;
  contractPayoutBonusPct: number;
  refinerySpeedBonusPct: number;
  scannerRangeMultiplier: number;
  extractionSpeedMultiplier: number;
  salvageSpeedMultiplier: number;
  contractPayoutMultiplier: number;
  refinerySpeedMultiplier: number;
  unlockedBlueprintIds: readonly string[];
  unlockedLiveryIds: readonly string[];
}

export const LOGBOOK_CATEGORIES: readonly {
  id: LogbookCategory;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'STARS_REMNANTS', label: 'Stars & Remnants', shortLabel: 'Stars' },
  { id: 'WORLDS_BELTS', label: 'Planetary Worlds & Belts', shortLabel: 'Worlds' },
  { id: 'COSMIC_PHENOMENA', label: 'Cosmic Phenomena', shortLabel: 'Phenomena' },
  { id: 'SPACEBORNE_LIFE', label: 'Spaceborne Life', shortLabel: 'Life' },
];

export const SURVEY_MILESTONES: readonly SurveyMilestone[] = [
  {
    id: 'initiate',
    title: 'Initiate Cartographer',
    requiredCount: 4,
    summary: 'Catalog 4 distinct cosmic classifications.',
    creditGrant: 750,
    rewardSummary: '+12% Scanner & Radar Range · +750 CR',
    rewardDetails: [
      '+12% Active Scanner & Radar Range across all fleet hulls',
      "Unlocks Cartographer's Indigo hull livery",
      '+750 CR Frontier Survey Grant',
    ],
    scannerRangeBonusPct: 12,
    extractionSpeedBonusPct: 0,
    salvageSpeedBonusPct: 0,
    contractPayoutBonusPct: 0,
    refinerySpeedBonusPct: 0,
    unlockedLiveryId: 'CARTOGRAPHER_INDIGO',
    unlockedLiveryLabel: "Cartographer's Indigo Livery",
  },
  {
    id: 'prospector',
    title: 'Frontier Prospector',
    requiredCount: 10,
    summary: 'Catalog 10 distinct classifications across neighboring sectors.',
    creditGrant: 1500,
    rewardSummary: '+15% Extraction & Scoop Speed · +1,500 CR',
    rewardDetails: [
      '+15% Mining Beam, Orbital Probe & Scoop Harvest Speed',
      "Unlocks Prospector's Forge hull livery",
      '+1,500 CR Prospecting Stipend',
    ],
    scannerRangeBonusPct: 0,
    extractionSpeedBonusPct: 15,
    salvageSpeedBonusPct: 0,
    contractPayoutBonusPct: 0,
    refinerySpeedBonusPct: 0,
    unlockedLiveryId: 'PROSPECTOR_FORGE',
    unlockedLiveryLabel: "Prospector's Forge Livery",
  },
  {
    id: 'naturalist',
    title: 'Deep-Space Naturalist',
    requiredCount: 18,
    summary: 'Catalog 18 classifications including outer worlds and anomalies.',
    creditGrant: 3000,
    rewardSummary: '+20% Contract Payouts · +15% Salvage Speed · +3,000 CR',
    rewardDetails: [
      '+20% Credits earned from Command Bridge Survey Contracts',
      '+15% Salvage Tether Recovery Speed',
      'Unlocks Bioluminescent Drift hull livery',
      '+3,000 CR Xenobiology & Telemetry Grant',
    ],
    scannerRangeBonusPct: 0,
    extractionSpeedBonusPct: 0,
    salvageSpeedBonusPct: 15,
    contractPayoutBonusPct: 20,
    refinerySpeedBonusPct: 0,
    unlockedLiveryId: 'BIOLUME_DRIFT',
    unlockedLiveryLabel: 'Bioluminescent Drift Livery',
  },
  {
    id: 'archivist',
    title: 'Galactic Archivist',
    requiredCount: 26,
    summary: 'Catalog 26 rare stellar, planetary, and biological profiles.',
    creditGrant: 6000,
    rewardSummary: '+25% Refinery Speed · +15% Scan Range · Archivist Blueprints',
    rewardDetails: [
      '+25% Outpost Refinery Processing Speed',
      '+15% Additional Scanner & Radar Range',
      'Unlocks 3 Masterwork Archivist Refinery Blueprints',
      "Unlocks Archivist's Gilded hull livery",
      '+6,000 CR Archivist Commission',
    ],
    scannerRangeBonusPct: 15,
    extractionSpeedBonusPct: 0,
    salvageSpeedBonusPct: 0,
    contractPayoutBonusPct: 0,
    refinerySpeedBonusPct: 25,
    unlockedBlueprintIds: [
      'archivist-alloy-press',
      'archivist-quantum-synthesis',
      'archivist-bio-matrix',
    ],
    unlockedBlueprintLabel: 'Archivist Masterwork Blueprints',
    unlockedLiveryId: 'ARCHIVIST_GILDED',
    unlockedLiveryLabel: "Archivist's Gilded Livery",
  },
  {
    id: 'master',
    title: 'Master of the Wake',
    requiredCount: 35,
    summary: 'Complete the entire galactic field guide.',
    creditGrant: 15000,
    rewardSummary: 'Peak Fleet Mastery (+35% Scan / +25% Harvest / +40% Refinery)',
    rewardDetails: [
      '+8% Scanner Range (+35% total) & +10% Extraction/Salvage (+25% total)',
      '+15% Contract Credit Payouts (+35% total) & +15% Refinery Speed (+40% total)',
      'Unlocks Wake Sovereign flagship hull livery',
      '+15,000 CR Grand Cartography Laureate Grant',
    ],
    scannerRangeBonusPct: 8,
    extractionSpeedBonusPct: 10,
    salvageSpeedBonusPct: 10,
    contractPayoutBonusPct: 15,
    refinerySpeedBonusPct: 15,
    unlockedLiveryId: 'WAKE_SOVEREIGN',
    unlockedLiveryLabel: 'Wake Sovereign Livery',
  },
];

export const LOGBOOK_CATALOG: readonly LogbookArchetypeSpec[] = [
  // ===================== STARS & REMNANTS (10) =====================
  {
    id: 'STAR_O',
    category: 'STARS_REMNANTS',
    title: 'Class O Blue Supergiant',
    subtitle: 'Ultra-Luminous Main Sequence',
    accentColor: '#93C5FD',
    description:
      'Torrential ultraviolet beacons burning dozens of solar masses at blistering speed. Their fierce stellar winds push habitable orbits thousands of units outward and enrich outer coronas with energetic hydrogen and helium plumes.',
    fieldHint: 'Seek high-luminosity beacons inside dense Star Clusters.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_B',
    category: 'STARS_REMNANTS',
    title: 'Class B Blue-White Star',
    subtitle: 'High-Energy Main Sequence',
    accentColor: '#BFDBFE',
    description:
      'Brilliant sapphire-white stars frequently surrounded by young dust rings and energetic coronal eruptions. Rapid fusion cycles yield concentrated helium plumes.',
    fieldHint: 'Common in active Spiral Arms and young Star Clusters.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_A',
    category: 'STARS_REMNANTS',
    title: 'Class A White Main Sequence',
    subtitle: 'Luminous Hydrogen-Rich Star',
    accentColor: '#E2E8F0',
    description:
      'Crisp white stars with broad thermal envelopes and occasional proto-planetary accretion disks. Their wide temperate zones often harbor oceanic and arid worlds.',
    fieldHint: 'Found across Spiral Arms and cluster perimeters.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_F',
    category: 'STARS_REMNANTS',
    title: 'Class F Yellow-White Star',
    subtitle: 'Warm Main Sequence',
    accentColor: '#FEF08A',
    description:
      'Bright, steady stars slightly hotter than Sol. Stable radiative output makes their inner coronas attractive grazing grounds for solar-gliding Corona Mantas.',
    fieldHint: 'Scan warm white-yellow stars in Spiral Arm sectors.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_G',
    category: 'STARS_REMNANTS',
    title: 'Class G Yellow Dwarf',
    subtitle: 'Solar-Analog Main Sequence',
    accentColor: '#FCD34D',
    description:
      'Long-lived golden stars supporting balanced planetary architectures from scorched inner worlds to ringed gas giants and icy outer frontiers.',
    fieldHint: 'Prevalent throughout Spiral Arm corridors.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_K',
    category: 'STARS_REMNANTS',
    title: 'Class K Orange Dwarf',
    subtitle: 'Long-Lived Main Sequence',
    accentColor: '#FB923C',
    description:
      'Amber-hued stars with compact orbital zones and occasional directional solar flares. Their longevity permits deeply differentiated mineral crusts on orbiting planets.',
    fieldHint: 'Scan warm orange stars across mid-density sectors.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_M',
    category: 'STARS_REMNANTS',
    title: 'Class M Red Dwarf',
    subtitle: 'Cool Convective Dwarf',
    accentColor: '#F87171',
    description:
      'Compact crimson stars prone to sudden magnetic flares. Despite modest luminosity, their tightly packed inner systems often hold dense metallic and frozen bodies.',
    fieldHint: 'Widespread even along sparse Void fringes.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_WHITE_DWARF',
    category: 'STARS_REMNANTS',
    title: 'White Dwarf Remnant',
    subtitle: 'Electron-Degenerate Core',
    accentColor: '#BAE6FD',
    description:
      'The crystalline, incandescent ember of a collapsed sun-like star. Intense surface gravity compresses surrounding matter into rare Quantum Crystal shards.',
    fieldHint: 'Scan Exotic Remnant sectors along galactic fringes.',
    typicalResources: ['helium', 'quantum_crystal', 'hydrogen'],
  },
  {
    id: 'STAR_NEUTRON_STAR',
    category: 'STARS_REMNANTS',
    title: 'Neutron Star Pulsar',
    subtitle: 'Relativistic Rotating Remnant',
    accentColor: '#67E8F9',
    description:
      'A city-sized sphere of ultra-dense matter sweeping twin relativistic beams across its sector. Swept hull plating registers elevated Quantum Crystal and Void Matter signatures.',
    fieldHint: 'Seek high-energy Exotic Remnant signatures in Galactic Voids.',
    typicalResources: ['quantum_crystal', 'void_matter'],
  },
  {
    id: 'STAR_BLACK_HOLE',
    category: 'STARS_REMNANTS',
    title: 'Stellar Singularity',
    subtitle: 'Gravitational Event Horizon',
    accentColor: '#F59E0B',
    description:
      'A collapsed gravitational abyss ringed by superheated lensing plasma. Extreme tidal shearing concentrates rare Void Matter and Quantum Crystal outside the photon sphere.',
    fieldHint: 'Located within rare Exotic Remnant sectors in deep voids.',
    typicalResources: ['void_matter', 'quantum_crystal', 'helium'],
  },

  // ===================== PLANETARY WORLDS & BELTS (13) =====================
  {
    id: 'PLANET_MAGMA_OCEAN',
    category: 'WORLDS_BELTS',
    title: 'Magma Ocean World',
    subtitle: 'Molten Convective Inner Planet',
    accentColor: '#FACC15',
    description:
      'Bathed in blistering stellar radiation, these superheated worlds churn as global oceans of incandescent lava beneath drifting slag islands rich in Titanium, Uranium, and Platinum.',
    fieldHint: 'Survey innermost scorching orbits and Forge systems.',
    typicalResources: ['titanium_ore', 'uranium_ore', 'iron_ore', 'platinum_ore'],
  },
  {
    id: 'PLANET_VOLCANIC',
    category: 'WORLDS_BELTS',
    title: 'Volcanic World',
    subtitle: 'Tectonically Active Inner Planet',
    accentColor: '#F97316',
    description:
      'Tidal heating and fierce stellar insolation fracture these worlds into glowing magma rifts. Continuous mantle upwelling exposes rich Titanium, Uranium, Platinum, and Copper seams.',
    fieldHint: 'Survey innermost orbits close to luminous stars.',
    typicalResources: ['titanium_ore', 'uranium_ore', 'copper_ore', 'platinum_ore'],
  },
  {
    id: 'PLANET_SCORCHED',
    category: 'WORLDS_BELTS',
    title: 'Scorched World',
    subtitle: 'Sun-Baked Metallic Body',
    accentColor: '#D6B196',
    description:
      'Stripped of volatile atmospheres by relentless radiation, scorched worlds expose dense Iron and Nickel cores alongside Titanium, Gold, and Uranium veins.',
    fieldHint: 'Survey sun-parched inner planetary orbits.',
    typicalResources: ['iron_ore', 'nickel_ore', 'titanium_ore', 'gold_ore'],
  },
  {
    id: 'PLANET_ASH',
    category: 'WORLDS_BELTS',
    title: 'Ash World',
    subtitle: 'Soot-Shrouded Smoldering Terrestrial',
    accentColor: '#78716C',
    description:
      'Choked beneath slow-drifting volcanic soot clouds and charred basalt plains, ash worlds hide smoldering ember vents alongside dependable Iron, Nickel, and Titanium veins.',
    fieldHint: 'Survey inner orbits, Forge systems, and Ship Graveyard sectors.',
    typicalResources: ['iron_ore', 'nickel_ore', 'copper_ore', 'titanium_ore'],
  },
  {
    id: 'PLANET_SHATTERED',
    category: 'WORLDS_BELTS',
    title: 'Shattered World',
    subtitle: 'Cataclysm-Fractured Core Planet',
    accentColor: '#EA580C',
    description:
      'Torn open by an ancient planetary cataclysm, glowing tectonic chasms expose the molten interior while jagged crustal debris orbits in a dense rock-and-ember ring.',
    fieldHint: 'Survey Belt Clusters, Ship Graveyards, and Relic Anomaly sectors.',
    typicalResources: ['iron_ore', 'titanium_ore', 'platinum_ore', 'gold_ore'],
  },
  {
    id: 'PLANET_CARBON',
    category: 'WORLDS_BELTS',
    title: 'Carbon World',
    subtitle: 'Graphite-Crust Obsidian Terrestrial',
    accentColor: '#94A3B8',
    description:
      'Born in carbon-rich protoplanetary disks, these dark obsidian worlds are laced with pale graphite ridges and high-pressure diamond mantles rich in Titanium, Iron, Platinum, and Gold.',
    fieldHint: 'Survey inner orbits, Forge systems, and mineral-dense belt clusters.',
    typicalResources: ['iron_ore', 'titanium_ore', 'platinum_ore', 'gold_ore'],
  },
  {
    id: 'PLANET_TOXIC',
    category: 'WORLDS_BELTS',
    title: 'Toxic World',
    subtitle: 'Sulfuric Greenhouse Terrestrial',
    accentColor: '#BEF264',
    description:
      'Choked beneath crushing sulfuric cloud decks and caustic basins, runaway greenhouse worlds trap volatile Ammonia and Methane Ice alongside corroded Copper, Nickel, and Uranium deposits.',
    fieldHint: 'Survey warm inner-to-mid orbits between scorched and temperate zones.',
    typicalResources: ['ammonia_ice', 'copper_ore', 'nickel_ore', 'titanium_ore'],
  },
  {
    id: 'PLANET_ARID',
    category: 'WORLDS_BELTS',
    title: 'Arid World',
    subtitle: 'Dry Mineral Terrestrial',
    accentColor: '#E7B882',
    description:
      'Wind-carved canyons and rust-toned plains dominate these dry worlds. Thin amber atmospheres preserve vast exposed beds of Iron, Copper, Aluminium, and occasional Gold veins.',
    fieldHint: 'Common between scorched and temperate orbital bands.',
    typicalResources: ['iron_ore', 'copper_ore', 'aluminium_ore', 'titanium_ore'],
  },
  {
    id: 'PLANET_ALKALI',
    category: 'WORLDS_BELTS',
    title: 'Alkali World',
    subtitle: 'Evaporite Salt Flat Terrestrial',
    accentColor: '#E7E0D2',
    description:
      'Blinding bone-white salt plains and turquoise mineral brine pans cover these dry worlds. Evaporated seabeds concentrate Aluminium, Titanium, Copper, and Ammonia Ice.',
    fieldHint: 'Survey dry inner-to-temperate planetary orbits.',
    typicalResources: ['aluminium_ore', 'titanium_ore', 'copper_ore', 'ammonia_ice'],
  },
  {
    id: 'PLANET_SAVANNA',
    category: 'WORLDS_BELTS',
    title: 'Savanna World',
    subtitle: 'Warm Steppe Terrestrial',
    accentColor: '#D9B464',
    description:
      'Sun-drenched golden plains, sparse inland seas, and olive scrub basins span these warm temperate worlds. Rich surface metals pair with modest Water Ice and rare spore pockets.',
    fieldHint: 'Survey warm inner-temperate orbits between arid and terran zones.',
    typicalResources: ['iron_ore', 'copper_ore', 'aluminium_ore', 'water_ice'],
  },
  {
    id: 'PLANET_EYEBALL',
    category: 'WORLDS_BELTS',
    title: 'Eyeball World',
    subtitle: 'Tidally Locked Terminator Planet',
    accentColor: '#BAE6FD',
    description:
      'Locked with one face permanently toward its star, a sun-baked iris transitions through a narrow temperate twilight ring into a global glacial shell.',
    fieldHint: 'Survey inner-to-temperate orbits around K- and M-class stars.',
    typicalResources: ['water_ice', 'iron_ore', 'copper_ore', 'methane_ice'],
  },
  {
    id: 'PLANET_TERRAN',
    category: 'WORLDS_BELTS',
    title: 'Terran World',
    subtitle: 'Temperate Biosphere Candidate',
    accentColor: '#4ADE80',
    description:
      'Balanced hydrospheres, nitrogen-oxygen skies, and active plate tectonics make Terran worlds prime Frontier Outpost anchors with balanced Water Ice, Iron, Copper, and Aluminium reserves.',
    fieldHint: 'Survey temperate mid-zone orbits around main-sequence stars.',
    typicalResources: ['water_ice', 'iron_ore', 'copper_ore', 'aluminium_ore'],
  },
  {
    id: 'PLANET_ARCHIPELAGO',
    category: 'WORLDS_BELTS',
    title: 'Archipelago World',
    subtitle: 'Tropical Reef & Island Chain Planet',
    accentColor: '#2DD4BF',
    description:
      'Sunlit turquoise reef shallows weave between thousands of coral-sand and emerald island chains. Rich shallow seas and exposed volcanic atolls yield abundant Water Ice, Hydrogen, and Verdant Spores.',
    fieldHint: 'Survey warm temperate orbits and Bio-Sanctuary nebulae.',
    typicalResources: ['water_ice', 'hydrogen', 'aluminium_ore', 'verdant_spores'],
  },
  {
    id: 'PLANET_VERDANT',
    category: 'WORLDS_BELTS',
    title: 'Verdant World',
    subtitle: 'Dense Canopy Biosphere',
    accentColor: '#34D399',
    description:
      'Vast emerald rainforest continents and humid jade cloud decks blanket these lush worlds. Thriving surface biospheres make Verdant planets premier sources of Verdant Spores and Water Ice.',
    fieldHint: 'Survey temperate habitable orbits and Bio-Sanctuary nebulae.',
    typicalResources: ['water_ice', 'aluminium_ore', 'copper_ore', 'verdant_spores'],
  },
  {
    id: 'PLANET_BOG',
    category: 'WORLDS_BELTS',
    title: 'Bog World',
    subtitle: 'Misty Wetland & Fen Biosphere',
    accentColor: '#65A30D',
    description:
      'Shrouded in low-lying mist, murky olive wetlands and mossy peatlands generate rich Ammonia, Methane, and Verdant Spore pockets across temperate basins.',
    fieldHint: 'Survey humid temperate orbits and Bio-Sanctuary nebulae.',
    typicalResources: ['water_ice', 'ammonia_ice', 'methane_ice', 'verdant_spores'],
  },
  {
    id: 'PLANET_BIOLUMINESCENT',
    category: 'WORLDS_BELTS',
    title: 'Bioluminescent World',
    subtitle: 'Rare Noctilucent Twilight Biosphere',
    accentColor: '#22D3EE',
    description:
      'Beneath deep indigo skies, vast fungal and floral canopies glow in electric cyan and violet across the night hemisphere. Prized for abundant Verdant Spores and trace Quantum Crystal.',
    fieldHint: 'Survey rare temperate orbits and Bio-Sanctuary nebulae.',
    typicalResources: ['verdant_spores', 'water_ice', 'ammonia_ice', 'platinum_ore'],
  },
  {
    id: 'PLANET_OCEANIC',
    category: 'WORLDS_BELTS',
    title: 'Oceanic World',
    subtitle: 'Deep Hydrosphere Planet',
    accentColor: '#38BDF8',
    description:
      'Enveloped by global abyssal seas beneath bright cyan cloud decks. Deep thermal vents enrich their oceans with abundant Hydrogen, Water Ice, and Ammonia Ice.',
    fieldHint: 'Survey temperate orbits around A, F, G, and K stars.',
    typicalResources: ['water_ice', 'hydrogen', 'ammonia_ice'],
  },
  {
    id: 'PLANET_TUNDRA',
    category: 'WORLDS_BELTS',
    title: 'Tundra World',
    subtitle: 'Sub-Alpine Permafrost Terrestrial',
    accentColor: '#94A3B8',
    description:
      'Broad polar ice caps, windswept slate ridges, and hardy lichen valleys mark these cool frontier worlds. Abundant Water and Methane Ice sit alongside dependable Iron and Nickel seams.',
    fieldHint: 'Survey outer-temperate orbits near the stellar frost line.',
    typicalResources: ['water_ice', 'iron_ore', 'aluminium_ore', 'methane_ice'],
  },
  {
    id: 'PLANET_GLACIAL',
    category: 'WORLDS_BELTS',
    title: 'Glacial World',
    subtitle: 'Alpine Snowfield & Fjord Planet',
    accentColor: '#E0F2FE',
    description:
      'Towering snow-clad mountain chains rise above deep sapphire fjords beneath shimmering polar auroras. Glacial worlds offer rich Water and Methane Ice along with crisp alpine ore seams.',
    fieldHint: 'Survey cool outer-temperate orbits beyond the habitable zone.',
    typicalResources: ['water_ice', 'methane_ice', 'ammonia_ice', 'titanium_ore'],
  },
  {
    id: 'PLANET_HYDROCARBON',
    category: 'WORLDS_BELTS',
    title: 'Hydrocarbon World',
    subtitle: 'Amber-Smog Methane Sea Planet',
    accentColor: '#F59E0B',
    description:
      'Enveloped in thick golden-orange photochemical smog, dark obsidian seas of liquid methane lap against frost-ochre shores rich in Methane Ice, Ammonia Ice, and Hydrogen.',
    fieldHint: 'Survey cold mid-to-outer orbits beyond the frost line.',
    typicalResources: ['methane_ice', 'ammonia_ice', 'hydrogen', 'water_ice'],
  },
  {
    id: 'PLANET_HOT_JUPITER',
    category: 'WORLDS_BELTS',
    title: 'Hot Jupiter',
    subtitle: 'Superheated Inner Gas Giant',
    accentColor: '#FB923C',
    description:
      'Scorched by relentless close-orbit radiation, these crimson gas colossi churn with glowing ember bands and violent thermal storms rich in Hydrogen and Helium.',
    fieldHint: 'Survey innermost high-insolation orbits around bright stars.',
    typicalResources: ['hydrogen', 'helium', 'ammonia_ice'],
  },
  {
    id: 'PLANET_GAS_GIANT',
    category: 'WORLDS_BELTS',
    title: 'Gas Giant',
    subtitle: 'Banded Hydrogen-Helium Colossus',
    accentColor: '#FDBA74',
    description:
      'Towering cyclonic cloud bands and sweeping ring systems mark these colossal worlds. Upper atmospheric skimming yields premier Hydrogen and Helium stocks.',
    fieldHint: 'Survey outer-mid planetary orbits beyond the frost line.',
    typicalResources: ['hydrogen', 'helium', 'ammonia_ice'],
  },
  {
    id: 'PLANET_STORM_GIANT',
    category: 'WORLDS_BELTS',
    title: 'Storm Giant',
    subtitle: 'Super-Charged Lightning Colossus',
    accentColor: '#60A5FA',
    description:
      'Deep electric-indigo cloud decks crackle with continent-spanning lightning discharges across the night side. Violent updrafts dredge Hydrogen, Helium, Ammonia, and trace Quantum Crystal.',
    fieldHint: 'Survey outer-mid giant orbits across frontier systems.',
    typicalResources: ['hydrogen', 'helium', 'ammonia_ice', 'methane_ice'],
  },
  {
    id: 'PLANET_HAZE_GIANT',
    category: 'WORLDS_BELTS',
    title: 'Haze Giant',
    subtitle: 'Sub-Neptune Violet-Mist Giant',
    accentColor: '#C4B5FD',
    description:
      'Veiled in deep photochemical violet and teal hazes, these intermediate sub-Neptune giants hold dense reservoirs of Helium, Methane Ice, and Ammonia Ice.',
    fieldHint: 'Survey mid-to-outer orbits between temperate and cryo zones.',
    typicalResources: ['helium', 'methane_ice', 'hydrogen', 'ammonia_ice'],
  },
  {
    id: 'PLANET_PALE_GIANT',
    category: 'WORLDS_BELTS',
    title: 'Pale Giant',
    subtitle: 'Alabaster Helium-Rich Outer Giant',
    accentColor: '#F1F5F9',
    description:
      'Ghostly pearl-white cloud decks and luminous silver ring systems distinguish these serene outer giants, offering unmatched Helium and Hydrogen reserves.',
    fieldHint: 'Survey distant outer orbits of frontier star systems.',
    typicalResources: ['helium', 'hydrogen', 'water_ice', 'methane_ice'],
  },
  {
    id: 'PLANET_ICE_GIANT',
    category: 'WORLDS_BELTS',
    title: 'Ice Giant',
    subtitle: 'Cryo-Mantle Outer Giant',
    accentColor: '#60A5FA',
    description:
      'Cobalt and indigo atmospheres cloak super-ionic Water, Ammonia, and Methane Ice mantles alongside harvestable Helium and Hydrogen.',
    fieldHint: 'Survey distant cold outer orbits of star systems.',
    typicalResources: ['methane_ice', 'ammonia_ice', 'water_ice', 'helium'],
  },
  {
    id: 'PLANET_RINGED_DWARF',
    category: 'WORLDS_BELTS',
    title: 'Ringed Dwarf',
    subtitle: 'Cratered Minor Planet with Ringlet Belt',
    accentColor: '#CBD5E1',
    description:
      'Airless, heavily cratered dwarf worlds encircled by crisp silicate-and-ice ringlet belts. Low gravity makes their Iron, Aluminium, Nickel, and Titanium veins easy to prospect.',
    fieldHint: 'Survey outer orbits, Belt Clusters, and Ship Graveyard sectors.',
    typicalResources: ['iron_ore', 'aluminium_ore', 'nickel_ore', 'titanium_ore'],
  },
  {
    id: 'PLANET_CRYSTALLINE',
    category: 'WORLDS_BELTS',
    title: 'Crystalline World',
    subtitle: 'Rare Faceted Exotic Terrestrial',
    accentColor: '#E879F9',
    description:
      'Rare resonant worlds encrusted in kilometer-scale amethyst and quartz lattices. Intense exotic radiation crystallizes rich Titanium, Platinum, Gold, and trace Quantum Crystal veins.',
    fieldHint: 'Survey Relic Anomaly sectors and Exotic Remnant star systems.',
    typicalResources: ['titanium_ore', 'platinum_ore', 'gold_ore', 'quantum_crystal'],
  },
  {
    id: 'PLANET_FROZEN',
    category: 'WORLDS_BELTS',
    title: 'Frozen World',
    subtitle: 'Cryogenic Outer Terrestrial',
    accentColor: '#BAE6FD',
    description:
      'Glacial plains locked under sub-zero Methane and Ammonia Ice. Low-gravity extraction makes frozen worlds dependable refueling stops with rare Platinum and Uranium pockets.',
    fieldHint: 'Survey the outermost orbits of star systems or dim M-dwarf systems.',
    typicalResources: ['water_ice', 'methane_ice', 'ammonia_ice', 'platinum_ore'],
  },
  {
    id: 'BODY_MOON',
    category: 'WORLDS_BELTS',
    title: 'Natural Satellite',
    subtitle: 'Co-Orbiting Planetary Moon',
    accentColor: '#CBD5E1',
    description:
      'Tidally flexed moons orbiting terrestrial planets and giant worlds. Rocky moons yield Iron, Aluminium, Copper, and Helium, while icy moons harbor abundant Water, Methane, and Ammonia Ice.',
    fieldHint: 'Approach any ringed giant or terrestrial planet and scan its moons.',
    typicalResources: ['water_ice', 'iron_ore', 'aluminium_ore', 'helium'],
  },
  {
    id: 'BODY_ASTEROID_BELT',
    category: 'WORLDS_BELTS',
    title: 'Asteroid Belt',
    subtitle: 'Fractured Planetesimal Ring',
    accentColor: '#A8A29E',
    description:
      'Drifting clusters of metallic and icy boulders suspended in wide orbital bands. Zero-gravity mining yields everyday Iron, Copper, Aluminium, and Nickel alongside rare Gold, Platinum, and Uranium.',
    fieldHint: 'Sweep near the rocky debris ring of a star system.',
    typicalResources: ['iron_ore', 'copper_ore', 'titanium_ore', 'gold_ore', 'platinum_ore'],
  },
  {
    id: 'POI_ROGUE_PLANET',
    category: 'WORLDS_BELTS',
    title: 'Rogue Planet',
    subtitle: 'Unbound Interstellar Wanderer',
    accentColor: '#94A3B8',
    description:
      'An orphaned world cast adrift between stars. Retaining residual geothermal heat beneath thick Methane Ice, rogue bodies often conceal undisturbed Platinum and Uranium seams.',
    fieldHint: 'Explore starless Deep Space sectors for Rogue Body signatures.',
    typicalResources: ['methane_ice', 'platinum_ore', 'uranium_ore'],
  },
  {
    id: 'POI_COMET_CLUSTER',
    category: 'WORLDS_BELTS',
    title: 'Comet Cluster',
    subtitle: 'Deep-Space Icy Swarm',
    accentColor: '#7DD3FC',
    description:
      'A loosely bound shoal of primordial icy nuclei drifting through interstellar darkness. Rich reservoir of pure Water Ice, Methane Ice, and Ammonia Ice.',
    fieldHint: 'Explore starless Deep Space sectors for drifting comet swarms.',
    typicalResources: ['water_ice', 'methane_ice', 'ammonia_ice'],
  },
  {
    id: 'POI_DENSE_NEBULA_POCKET',
    category: 'WORLDS_BELTS',
    title: 'Dense Nebula Pocket',
    subtitle: 'Concentrated Gas Reservoir',
    accentColor: '#38BDF8',
    description:
      'Gravitationally pinched interstellar gas knots rich in concentrated Hydrogen and Helium ready for future scoop arrays.',
    fieldHint: 'Explore starless Deep Space sectors inside Nebula Regions.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'POI_ANCIENT_RUINS',
    category: 'WORLDS_BELTS',
    title: 'Ancient Ruins',
    subtitle: 'Precursor Megastructure Fragment',
    accentColor: '#C084FC',
    description:
      'Weathered geometric monolith rings and resonant conduits left orbiting exotic stellar remnants. Scanning decodes their containment lattice, revealing dense Quantum Crystal and Void Matter precipitates.',
    fieldHint: 'Seek Relic Anomaly sectors anchored by Magnetars, Black Holes, or White Dwarfs.',
    typicalResources: ['quantum_crystal', 'void_matter'],
  },
  {
    id: 'POI_SURVEY_PROBE',
    category: 'WORLDS_BELTS',
    title: 'Abandoned Survey Probe',
    subtitle: 'Drifting Telemetry Relay',
    accentColor: '#38BDF8',
    description:
      'An automated frontier cartography drone left adrift on low-power standby. Recovering its frame yields Damaged Avionics, Hull Scrap, and occasional intact relays—scan first to check battery stability.',
    fieldHint: 'Found in outer orbits, deep space corridors, and anomaly fringes.',
    typicalResources: [],
  },
  {
    id: 'POI_DERELICT_WRECK',
    category: 'WORLDS_BELTS',
    title: 'Derelict Wreck',
    subtitle: 'Stripped Deep-Space Hulk',
    accentColor: '#F59E0B',
    description:
      'The fractured hull of a lost freighter or corvette, often wedged near asteroid belts or Swarmer territory. Rich in Hull Scrap, Fused Power Cores, and refined alloys—watch for unstable reactors.',
    fieldHint: 'Search asteroid belt perimeters, Swarmer fringes, and deep space.',
    typicalResources: [],
  },
  {
    id: 'POI_SIGNAL_CACHE',
    category: 'WORLDS_BELTS',
    title: 'Signal Cache',
    subtitle: 'Encrypted Dead-Drop Vault',
    accentColor: '#C084FC',
    description:
      'A shielded smuggling pod or emergency black-box vault broadcasting a faint encrypted pulse. Carries high-value salvage and rare refined parts, but a small fraction are armed with tamper-triggered scuttle charges.',
    fieldHint: 'Seek faint transponders in Deep Space voids, nebulae, and storm fringes.',
    typicalResources: [],
  },

  // ===================== COSMIC PHENOMENA (5) =====================
  {
    id: 'PHEN_SUPERNOVA_REMNANT',
    category: 'COSMIC_PHENOMENA',
    title: 'Supernova Remnant',
    subtitle: 'Expanding Shockwave Shell & Pulsar',
    accentColor: '#E879F9',
    description:
      'Luminous filamentary shells expanding outward from a cataclysmic stellar collapse. Shock-forged heavy elements seed the surrounding nebula with Void Matter and Platinum Ore.',
    fieldHint: 'Seek rare cosmic phenomena in Galactic Void or Exotic Remnant sectors.',
    typicalResources: ['void_matter', 'platinum_ore', 'helium'],
  },
  {
    id: 'PHEN_MAGNETAR',
    category: 'COSMIC_PHENOMENA',
    title: 'Magnetar',
    subtitle: 'Hyper-Magnetized EM Pulse Star',
    accentColor: '#C084FC',
    description:
      'An extreme neutron star radiating periodic electromagnetic shockwaves capable of scrambling shipboard radar. Its twisted magnetosphere precipitates rare Quantum Crystal and Void Matter.',
    fieldHint: 'Rarely encountered in Exotic Neutron Star sectors.',
    typicalResources: ['quantum_crystal', 'void_matter'],
  },
  {
    id: 'PHEN_ION_STORM',
    category: 'COSMIC_PHENOMENA',
    title: 'Ion Storm',
    subtitle: 'Charged Electromagnetic Gas Pocket',
    accentColor: '#A855F7',
    description:
      'Violent electrostatic eddies pulsing across dense nebula cores. Navigating their periodic EM surges allows sensors to map concentrated Helium and Hydrogen pockets.',
    fieldHint: 'Forms inside dense Nebula cores and Exotic Remnant sectors.',
    typicalResources: ['helium', 'hydrogen'],
  },
  {
    id: 'PHEN_PROTO_PLANETARY_DISK',
    category: 'COSMIC_PHENOMENA',
    title: 'Proto-Planetary Disk',
    subtitle: 'Luminous Accretion Spiral',
    accentColor: '#F59E0B',
    description:
      'A swirling cradle of incandescent dust and colliding planetesimals encircling a young massive star. Prime hunting ground for unrefined Titanium, Gold, and Platinum ores.',
    fieldHint: 'Forms around young Class O, B, or A main-sequence stars.',
    typicalResources: ['titanium_ore', 'gold_ore', 'platinum_ore'],
  },
  {
    id: 'PHEN_ECCENTRIC_COMET',
    category: 'COSMIC_PHENOMENA',
    title: 'Eccentric Comet',
    subtitle: 'Keplerian Periodic Wanderer',
    accentColor: '#38BDF8',
    description:
      'An icy nucleus plunging from outer sector fringes toward blazing perihelion, unfurling twin anti-solar ion and dust tails rich in Water, Methane, and Ammonia Ice.',
    fieldHint: 'Watch for elongated elliptical comet trajectories in star systems.',
    typicalResources: ['water_ice', 'methane_ice', 'ammonia_ice'],
  },

  // ===================== SPACEBORNE LIFE (14) =====================
  {
    id: 'BIO_VOID_LEVIATHAN',
    category: 'SPACEBORNE_LIFE',
    title: 'Void Leviathan',
    subtitle: 'Docile · Colossal · Nebula Migratory Organism',
    accentColor: '#2DD4BF',
    description:
      'Colossal, segmented vacuum-dwelling cetaceans gliding serenely through dense nebulae. Their trailing bioluminescent Leviathan Spores respond to nearby supercruise resonance.',
    fieldHint: 'Sweep sectors situated inside Nebula Regions.',
    typicalResources: ['leviathan_spores'],
  },
  {
    id: 'BIO_CORONA_MANTA',
    category: 'SPACEBORNE_LIFE',
    title: 'Corona Manta',
    subtitle: 'Docile · Medium · Inner-Corona Solar Glider',
    accentColor: '#FBBF24',
    description:
      'Graceful solar-sail organisms banking in flocks along the warm magnetospheres of F, G, and K stars, harvesting stellar wind via shimmering Solar Manta Scales.',
    fieldHint: 'Sweep inner orbits around warm Class F, G, or K stars.',
    typicalResources: ['manta_scale'],
  },
  {
    id: 'BIO_ASTEROID_SWARMER',
    category: 'SPACEBORNE_LIFE',
    title: 'Asteroid Swarmer',
    subtitle: 'Territorial · Swarmer · Belt Nest Boid Colony',
    accentColor: '#A3E635',
    description:
      'Crystalline hive organisms nesting inside mineral-veined asteroids. Territorial boid swarms defend their Hive Resin host rocks when ships venture close.',
    fieldHint: 'Investigate glowing veined rocks within Asteroid Belts.',
    typicalResources: ['hive_resin'],
  },
  {
    id: 'BIO_AETHER_JELLY',
    category: 'SPACEBORNE_LIFE',
    title: 'Aether Jelly',
    subtitle: 'Docile · Medium · Void Bio-Electric Drifter',
    accentColor: '#C084FC',
    description:
      'Translucent pelagic drifters pulsating through starless voids and exotic remnants, secreting bio-electric Aether Gel and discharging defensive pulses that briefly rattle radar arrays.',
    fieldHint: 'Sweep starless Deep Space or Exotic Remnant sectors.',
    typicalResources: ['aether_gel'],
  },
  {
    id: 'BIO_GLACIAL_NAUTILUS',
    category: 'SPACEBORNE_LIFE',
    title: 'Glacial Nautilus',
    subtitle: 'Docile · Small · Cryo-Orbital Shell Filterer',
    accentColor: '#38BDF8',
    description:
      'Delicate chambered-shell cephalopods spiraling along frigid outer orbits and icy planetary magnetospheres, filtering sub-zero ice vapor with luminous crystalline cilia.',
    fieldHint: 'Search icy, glacial, or frozen outer orbits and comet-rich sectors.',
    typicalResources: ['aether_gel'],
  },
  {
    id: 'BIO_PRISM_STRIDER',
    category: 'SPACEBORNE_LIFE',
    title: 'Prism Strider',
    subtitle: 'Docile · Large · Pelagic Nebula Ribbon-Ray',
    accentColor: '#818CF8',
    description:
      'Graceful multi-winged nebula drifters trailing refractive bioluminescent ribbons. Frequently observed migrating in loose trios through dense star clusters and sanctuaries.',
    fieldHint: 'Explore Nebula Clouds, Star Clusters, and Bio-Sanctuaries.',
    typicalResources: ['leviathan_spores'],
  },
  {
    id: 'BIO_SOLAR_DRIFTER',
    category: 'SPACEBORNE_LIFE',
    title: 'Solar Drifter',
    subtitle: 'Docile · Small · Stellar-Wind Plasma Polyp',
    accentColor: '#FB923C',
    description:
      'Compact incandescent polyps unfurling gossamer magnetic sails to surf fierce stellar winds near hot Class O, B, A stars and binary forge systems.',
    fieldHint: 'Scan inner stellar envelopes around luminous stars and Forge Systems.',
    typicalResources: ['manta_scale'],
  },
  {
    id: 'BIO_VOID_MITE',
    category: 'SPACEBORNE_LIFE',
    title: 'Void Mite',
    subtitle: 'Territorial · Swarmer · Fast-Darting Pack Scavenger',
    accentColor: '#84CC16',
    description:
      'Tiny, hyper-agile chitinous scavengers hunting in frantic swarms of four to six. Individually fragile, they dart erratically around hulls to overwhelm point defenses.',
    fieldHint: 'Unclaimed Asteroid Belts, Ship Graveyards, and Galactic Voids.',
    typicalResources: [],
  },
  {
    id: 'BIO_PLASMA_WASP',
    category: 'SPACEBORNE_LIFE',
    title: 'Plasma Wasp',
    subtitle: 'Territorial · Small · Rapid Solar Stinger',
    accentColor: '#F59E0B',
    description:
      'Razor-winged thermal hunters nesting near luminous stars and forge systems. They dart in tight attack arcs, firing rapid twin plasma stings from glowing segmented abdomens.',
    fieldHint: 'Unclaimed Forge Systems and luminous star sectors.',
    typicalResources: [],
  },
  {
    id: 'BIO_RIFT_STALKER',
    category: 'SPACEBORNE_LIFE',
    title: 'Rift Stalker',
    subtitle: 'Territorial · Medium · Hostile Void Pack Predator',
    accentColor: '#2DD4BF',
    description:
      'Agile obsidian-chitin hunters prowling unclaimed outer voids in tight packs. When provoked, they ignite bioluminescent fins and lunge at extreme velocity to ram hulls with serrated mandibles.',
    fieldHint: 'Unclaimed Galactic Voids, Deep Space, and Ring 4+ frontier sectors.',
    typicalResources: [],
  },
  {
    id: 'BIO_CRAG_LEECH',
    category: 'SPACEBORNE_LIFE',
    title: 'Ore Leech',
    subtitle: 'Territorial · Medium · Hostile Belt Ambush Predator',
    accentColor: '#A3E635',
    description:
      'Armored volcanic-chitin scavengers encrusted with glowing amber-lime ore spines. They lurk silently along asteroid belts, ambushing passersby with close-range lunges and three-barb acidic scatter fans.',
    fieldHint: 'Unclaimed Asteroid Belts, Belt Clusters, and Forge Systems.',
    typicalResources: [],
  },
  {
    id: 'BIO_SPORE_MEDUSA',
    category: 'SPACEBORNE_LIFE',
    title: 'Spore Medusa',
    subtitle: 'Territorial · Large · Bio-Electric Hunter',
    accentColor: '#E879F9',
    description:
      'An aggressive pelagic cousin of the Aether Jelly crowned with thorny chitin ridges. When approached, it charges a visible mantle ring before releasing a devastating shield-shredding bio-electric shockwave.',
    fieldHint: 'Unclaimed Bio Sanctuaries, Exotic Systems, Ion Storms, and Nebula Clouds.',
    typicalResources: [],
  },
  {
    id: 'BIO_ABYSSAL_HYDRA',
    category: 'SPACEBORNE_LIFE',
    title: 'Abyssal Hydra',
    subtitle: 'Apex Hostile · Large · Multi-Tendril Void Predator',
    accentColor: '#A855F7',
    description:
      'A towering deep-void apex organism crowned with three sinuous venomous tendrils and bioluminescent crest-eyes. Unleashes concentrated plasma-venom barrages and lethal ambush lunges.',
    fieldHint: 'Unclaimed Galactic Voids, Relic Anomalies, and Ring 4+ outer frontier.',
    typicalResources: [],
  },
  {
    id: 'BIO_SOLAR_BEHEMOTH',
    category: 'SPACEBORNE_LIFE',
    title: 'Solar Behemoth',
    subtitle: 'Apex Hostile · Colossal · Armored Corona Dread-Predator',
    accentColor: '#F97316',
    description:
      'A colossal armored spaceborne leviathan-predator dwarfing cruiser hulls. Clad in incandescent mineral plates with sweeping articulated mandibles, it unleashes heavy quad solar bolts and radial corona shockwaves.',
    fieldHint: 'Rare apex encounter in Forge Systems, Exotic Remnants, and Ring 4+ frontier.',
    typicalResources: [],
  },
  {
    id: 'RELIC_VOIDGATE',
    category: 'COSMIC_PHENOMENA',
    title: 'Ancient Voidgate',
    subtitle: 'Precursor Interstellar Stargate',
    accentColor: '#38BDF8',
    description:
      'A colossal ring megalith forged by an extinct precursor civilization. Approaching within 450 u or sweeping it with a Sensor Pulse awakens its aperture and links it into your active galactic transit network.',
    fieldHint: 'Rarely encountered across any sector (~3%), weighted toward Relic Anomalies and Galactic Voids.',
    typicalResources: [],
  },
  {
    id: 'RELIC_FALLEN_VOIDGATE',
    category: 'COSMIC_PHENOMENA',
    title: 'Fallen Voidgate Wreck',
    subtitle: 'Shattered Precursor Megalith',
    accentColor: '#A78BFA',
    description:
      'Fractured arc segments of a ruined stargate guarded by a squadron of Ancient Defence Drones. Neutralize the guardians, scan the wreck with a Sensor Pulse, then extract its intact Gate Core via Mining Beam or Orbital Drones.',
    fieldHint: 'Rarely encountered in outer orbits and deep voids (~3.5% of sectors).',
    typicalResources: [],
  },
];

export const LOGBOOK_SPEC_MAP: Readonly<
  Record<LogbookArchetypeId, LogbookArchetypeSpec>
> = LOGBOOK_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<LogbookArchetypeId, LogbookArchetypeSpec>,
);

const VALID_ARCHETYPE_IDS = new Set<string>(LOGBOOK_CATALOG.map((c) => c.id));

export function isValidLogbookArchetypeId(
  value: unknown,
): value is LogbookArchetypeId {
  return typeof value === 'string' && VALID_ARCHETYPE_IDS.has(value);
}

export function getLogbookSpec(id: LogbookArchetypeId): LogbookArchetypeSpec {
  return LOGBOOK_SPEC_MAP[id];
}

export function getStarArchetypeId(star: StarData): LogbookArchetypeId {
  if (star.objectKind === 'WHITE_DWARF') return 'STAR_WHITE_DWARF';
  if (star.objectKind === 'NEUTRON_STAR') return 'STAR_NEUTRON_STAR';
  if (star.objectKind === 'BLACK_HOLE') return 'STAR_BLACK_HOLE';
  switch (star.spectralClass) {
    case 'O':
      return 'STAR_O';
    case 'B':
      return 'STAR_B';
    case 'A':
      return 'STAR_A';
    case 'F':
      return 'STAR_F';
    case 'G':
      return 'STAR_G';
    case 'K':
      return 'STAR_K';
    case 'M':
    default:
      return 'STAR_M';
  }
}

export function getPlanetArchetypeId(category: PlanetCategory): LogbookArchetypeId {
  switch (category) {
    case 'MAGMA_OCEAN':
      return 'PLANET_MAGMA_OCEAN';
    case 'VOLCANIC':
      return 'PLANET_VOLCANIC';
    case 'SCORCHED':
      return 'PLANET_SCORCHED';
    case 'ASH':
      return 'PLANET_ASH';
    case 'SHATTERED':
      return 'PLANET_SHATTERED';
    case 'CARBON':
      return 'PLANET_CARBON';
    case 'TOXIC':
      return 'PLANET_TOXIC';
    case 'ARID':
      return 'PLANET_ARID';
    case 'ALKALI':
      return 'PLANET_ALKALI';
    case 'SAVANNA':
      return 'PLANET_SAVANNA';
    case 'EYEBALL':
      return 'PLANET_EYEBALL';
    case 'TERRAN':
      return 'PLANET_TERRAN';
    case 'ARCHIPELAGO':
      return 'PLANET_ARCHIPELAGO';
    case 'VERDANT':
      return 'PLANET_VERDANT';
    case 'BOG':
      return 'PLANET_BOG';
    case 'BIOLUMINESCENT':
      return 'PLANET_BIOLUMINESCENT';
    case 'OCEANIC':
      return 'PLANET_OCEANIC';
    case 'TUNDRA':
      return 'PLANET_TUNDRA';
    case 'GLACIAL':
      return 'PLANET_GLACIAL';
    case 'HYDROCARBON':
      return 'PLANET_HYDROCARBON';
    case 'HOT_JUPITER':
      return 'PLANET_HOT_JUPITER';
    case 'GAS_GIANT':
      return 'PLANET_GAS_GIANT';
    case 'STORM_GIANT':
      return 'PLANET_STORM_GIANT';
    case 'HAZE_GIANT':
      return 'PLANET_HAZE_GIANT';
    case 'PALE_GIANT':
      return 'PLANET_PALE_GIANT';
    case 'ICE_GIANT':
      return 'PLANET_ICE_GIANT';
    case 'RINGED_DWARF':
      return 'PLANET_RINGED_DWARF';
    case 'CRYSTALLINE':
      return 'PLANET_CRYSTALLINE';
    case 'FROZEN':
      return 'PLANET_FROZEN';
  }
}

export function getPoiArchetypeId(kind: DeepSpacePoiKind): LogbookArchetypeId {
  switch (kind) {
    case 'ROGUE_PLANET':
      return 'POI_ROGUE_PLANET';
    case 'COMET_CLUSTER':
      return 'POI_COMET_CLUSTER';
    case 'DENSE_NEBULA_POCKET':
      return 'POI_DENSE_NEBULA_POCKET';
    case 'ANCIENT_RUINS':
      return 'POI_ANCIENT_RUINS';
    case 'SURVEY_PROBE':
      return 'POI_SURVEY_PROBE';
    case 'DERELICT_WRECK':
      return 'POI_DERELICT_WRECK';
    case 'SIGNAL_CACHE':
      return 'POI_SIGNAL_CACHE';
  }
}

export function getPhenomenonArchetypeId(
  kind: CosmicPhenomenonKind,
): LogbookArchetypeId {
  switch (kind) {
    case 'SUPERNOVA_REMNANT':
      return 'PHEN_SUPERNOVA_REMNANT';
    case 'MAGNETAR':
      return 'PHEN_MAGNETAR';
    case 'ION_STORM':
      return 'PHEN_ION_STORM';
    case 'PROTO_PLANETARY_DISK':
      return 'PHEN_PROTO_PLANETARY_DISK';
  }
}

export function getBioArchetypeId(species: BioSpeciesKind): LogbookArchetypeId {
  switch (species) {
    case 'VOID_LEVIATHAN':
      return 'BIO_VOID_LEVIATHAN';
    case 'CORONA_MANTA':
      return 'BIO_CORONA_MANTA';
    case 'ASTEROID_SWARMER':
      return 'BIO_ASTEROID_SWARMER';
    case 'AETHER_JELLY':
      return 'BIO_AETHER_JELLY';
    case 'GLACIAL_NAUTILUS':
      return 'BIO_GLACIAL_NAUTILUS';
    case 'PRISM_STRIDER':
      return 'BIO_PRISM_STRIDER';
    case 'SOLAR_DRIFTER':
      return 'BIO_SOLAR_DRIFTER';
  }
}

export function getFaunaArchetypeId(
  archetypeId: HostileArchetypeId,
): LogbookArchetypeId | null {
  switch (archetypeId) {
    case 'VOID_MITE':
      return 'BIO_VOID_MITE';
    case 'PLASMA_WASP':
      return 'BIO_PLASMA_WASP';
    case 'RIFT_STALKER':
      return 'BIO_RIFT_STALKER';
    case 'CRAG_LEECH':
      return 'BIO_CRAG_LEECH';
    case 'SPORE_MEDUSA':
      return 'BIO_SPORE_MEDUSA';
    case 'ABYSSAL_HYDRA':
      return 'BIO_ABYSSAL_HYDRA';
    case 'SOLAR_BEHEMOTH':
      return 'BIO_SOLAR_BEHEMOTH';
    default:
      return null;
  }
}

export interface LogbookVariantDisplaySpec {
  id: string;
  label: string;
  rarity: 'COMMON' | 'UNCOMMON' | 'RARE' | 'APEX';
  accentColor: string;
}

/**
 * Returns the ordered colour morph list for a SPACEBORNE_LIFE logbook entry,
 * pulling directly from BIO_COLOR_VARIANTS and FAUNA_COLOR_VARIANTS.
 */
export function getLogbookVariantSpecs(
  archetypeId: LogbookArchetypeId,
): readonly LogbookVariantDisplaySpec[] {
  switch (archetypeId) {
    case 'BIO_VOID_LEVIATHAN':
      return BIO_COLOR_VARIANTS.VOID_LEVIATHAN;
    case 'BIO_CORONA_MANTA':
      return BIO_COLOR_VARIANTS.CORONA_MANTA;
    case 'BIO_ASTEROID_SWARMER':
      return BIO_COLOR_VARIANTS.ASTEROID_SWARMER;
    case 'BIO_AETHER_JELLY':
      return BIO_COLOR_VARIANTS.AETHER_JELLY;
    case 'BIO_GLACIAL_NAUTILUS':
      return BIO_COLOR_VARIANTS.GLACIAL_NAUTILUS;
    case 'BIO_PRISM_STRIDER':
      return BIO_COLOR_VARIANTS.PRISM_STRIDER;
    case 'BIO_SOLAR_DRIFTER':
      return BIO_COLOR_VARIANTS.SOLAR_DRIFTER;
    case 'BIO_VOID_MITE':
      return FAUNA_COLOR_VARIANTS.VOID_MITE ?? [];
    case 'BIO_PLASMA_WASP':
      return FAUNA_COLOR_VARIANTS.PLASMA_WASP ?? [];
    case 'BIO_RIFT_STALKER':
      return FAUNA_COLOR_VARIANTS.RIFT_STALKER ?? [];
    case 'BIO_CRAG_LEECH':
      return FAUNA_COLOR_VARIANTS.CRAG_LEECH ?? [];
    case 'BIO_SPORE_MEDUSA':
      return FAUNA_COLOR_VARIANTS.SPORE_MEDUSA ?? [];
    case 'BIO_ABYSSAL_HYDRA':
      return FAUNA_COLOR_VARIANTS.ABYSSAL_HYDRA ?? [];
    case 'BIO_SOLAR_BEHEMOTH':
      return FAUNA_COLOR_VARIANTS.SOLAR_BEHEMOTH ?? [];
    default:
      return [];
  }
}

const MAX_PROSPECTED_SITES_PER_ENTRY = 24;

function siteRichnessScore(site: ProspectedSiteRecord): number {
  let score = 0;
  for (const d of site.deposits) {
    score += getRichnessRank(d.richness) * 10;
  }
  return score;
}

/**
 * Records a newly scanned body or discovery into the persistent Logbook.
 * Returns the updated logbook map and whether this unlocked a brand-new field guide archetype.
 */
export function recordLogbookDiscovery(
  logbook: Record<string, LogbookEntry>,
  params: {
    archetypeId: LogbookArchetypeId;
    bodyId: string;
    bodyName: string;
    sectorKey: string;
    sectorName: string;
    gridX: number;
    gridY: number;
    deposits: ResourceDeposit[];
    timestamp?: number;
    variantId?: string;
  },
): { nextLogbook: Record<string, LogbookEntry>; isNewArchetype: boolean } {
  const spec = getLogbookSpec(params.archetypeId);
  const now = params.timestamp ?? Date.now();
  const existing = logbook[params.archetypeId];
  const incomingVariant =
    params.variantId && params.variantId.trim().length > 0
      ? params.variantId.trim()
      : null;

  const newSite: ProspectedSiteRecord = {
    bodyId: params.bodyId,
    bodyName: params.bodyName,
    sectorKey: params.sectorKey,
    sectorName: params.sectorName,
    gridX: params.gridX,
    gridY: params.gridY,
    deposits: params.deposits.map((d) => ({ ...d })),
    scannedAt: now,
  };

  if (!existing) {
    const entry: LogbookEntry = {
      archetypeId: params.archetypeId,
      category: spec.category,
      firstDiscoveredAt: now,
      firstSectorKey: params.sectorKey,
      firstSectorName: params.sectorName,
      firstGridX: params.gridX,
      firstGridY: params.gridY,
      firstBodyName: params.bodyName,
      scanCount: 1,
      prospectedSites: [newSite],
      ...(incomingVariant ? { discoveredVariants: [incomingVariant] } : {}),
    };
    return {
      nextLogbook: { ...logbook, [params.archetypeId]: entry },
      isNewArchetype: true,
    };
  }

  // Deduplicate prospected site by bodyId
  const alreadyHasSite = existing.prospectedSites.some(
    (s) => s.bodyId === params.bodyId,
  );
  const nextSites = alreadyHasSite
    ? existing.prospectedSites.map((s) =>
        s.bodyId === params.bodyId ? newSite : s,
      )
    : [newSite, ...existing.prospectedSites];

  // Prioritize richest deposits first, then newest scans, capping storage size cleanly
  nextSites.sort((a, b) => {
    const diff = siteRichnessScore(b) - siteRichnessScore(a);
    if (diff !== 0) return diff;
    return b.scannedAt - a.scannedAt;
  });

  const prevVariants = existing.discoveredVariants ?? [];
  const nextVariants =
    incomingVariant && !prevVariants.includes(incomingVariant)
      ? [...prevVariants, incomingVariant]
      : prevVariants;

  const updated: LogbookEntry = {
    ...existing,
    scanCount: alreadyHasSite ? existing.scanCount : existing.scanCount + 1,
    prospectedSites: nextSites.slice(0, MAX_PROSPECTED_SITES_PER_ENTRY),
    ...(nextVariants.length > 0 ? { discoveredVariants: nextVariants } : {}),
  };

  return {
    nextLogbook: { ...logbook, [params.archetypeId]: updated },
    isNewArchetype: false,
  };
}

export function getLogbookProgressStats(logbook: Record<string, LogbookEntry>): {
  discoveredCount: number;
  totalCount: number;
  percent: number;
  currentMilestone: SurveyMilestone | null;
  nextMilestone: SurveyMilestone | null;
  byCategory: Record<LogbookCategory, { discovered: number; total: number }>;
} {
  const byCategory: Record<
    LogbookCategory,
    { discovered: number; total: number }
  > = {
    STARS_REMNANTS: { discovered: 0, total: 0 },
    WORLDS_BELTS: { discovered: 0, total: 0 },
    COSMIC_PHENOMENA: { discovered: 0, total: 0 },
    SPACEBORNE_LIFE: { discovered: 0, total: 0 },
  };

  let discoveredCount = 0;
  for (const spec of LOGBOOK_CATALOG) {
    byCategory[spec.category].total += 1;
    if (logbook[spec.id]) {
      discoveredCount += 1;
      byCategory[spec.category].discovered += 1;
    }
  }

  const totalCount = LOGBOOK_CATALOG.length;
  const percent =
    totalCount > 0 ? Math.round((discoveredCount / totalCount) * 100) : 0;

  let currentMilestone: SurveyMilestone | null = null;
  let nextMilestone: SurveyMilestone | null = null;
  for (const m of SURVEY_MILESTONES) {
    if (discoveredCount >= m.requiredCount) {
      currentMilestone = m;
    } else if (!nextMilestone) {
      nextMilestone = m;
    }
  }

  return {
    discoveredCount,
    totalCount,
    percent,
    currentMilestone,
    nextMilestone,
    byCategory,
  };
}

const VALID_MILESTONE_IDS = new Set<string>(SURVEY_MILESTONES.map((m) => m.id));

export function getSurveyMilestoneById(id: string): SurveyMilestone | null {
  return SURVEY_MILESTONES.find((m) => m.id === id) ?? null;
}

export function sanitizeClaimedLogbookMilestones(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    if (!VALID_MILESTONE_IDS.has(item) || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

/**
 * Computes the cumulative passive fleet & station bonuses currently unlocked by the player's
 * Galactic Logbook survey milestones. Pure & deterministic from `logbook` alone.
 */
export function getLogbookMilestoneBonuses(
  logbook: Record<string, LogbookEntry> | undefined,
): LogbookMilestoneBonuses {
  let discoveredCount = 0;
  if (logbook) {
    for (const spec of LOGBOOK_CATALOG) {
      if (logbook[spec.id]) {
        discoveredCount += 1;
      }
    }
  }

  const earnedMilestoneIds: string[] = [];
  const unlockedBlueprintIds: string[] = [];
  const unlockedLiveryIds: string[] = [];
  let scannerRangeBonusPct = 0;
  let extractionSpeedBonusPct = 0;
  let salvageSpeedBonusPct = 0;
  let contractPayoutBonusPct = 0;
  let refinerySpeedBonusPct = 0;

  for (const m of SURVEY_MILESTONES) {
    if (discoveredCount >= m.requiredCount) {
      earnedMilestoneIds.push(m.id);
      scannerRangeBonusPct += m.scannerRangeBonusPct;
      extractionSpeedBonusPct += m.extractionSpeedBonusPct;
      salvageSpeedBonusPct += m.salvageSpeedBonusPct;
      contractPayoutBonusPct += m.contractPayoutBonusPct;
      refinerySpeedBonusPct += m.refinerySpeedBonusPct;
      if (m.unlockedBlueprintIds) {
        for (const bpId of m.unlockedBlueprintIds) {
          unlockedBlueprintIds.push(bpId);
        }
      }
      if (m.unlockedLiveryId) {
        unlockedLiveryIds.push(m.unlockedLiveryId);
      }
    }
  }

  return {
    discoveredCount,
    earnedMilestoneIds,
    scannerRangeBonusPct,
    extractionSpeedBonusPct,
    salvageSpeedBonusPct,
    contractPayoutBonusPct,
    refinerySpeedBonusPct,
    scannerRangeMultiplier: Number((1 + scannerRangeBonusPct / 100).toFixed(3)),
    extractionSpeedMultiplier: Number(
      (1 + extractionSpeedBonusPct / 100).toFixed(3),
    ),
    salvageSpeedMultiplier: Number((1 + salvageSpeedBonusPct / 100).toFixed(3)),
    contractPayoutMultiplier: Number(
      (1 + contractPayoutBonusPct / 100).toFixed(3),
    ),
    refinerySpeedMultiplier: Number(
      (1 + refinerySpeedBonusPct / 100).toFixed(3),
    ),
    unlockedBlueprintIds,
    unlockedLiveryIds,
  };
}

/**
 * Checks for any newly earned Survey Milestones not yet in `claimedMilestoneIds`,
 * awards their one-time Credit grants, and emits a LogbookMilestoneEvent for UI/audio feedback.
 */
export function evaluateNewLogbookMilestones(
  logbook: Record<string, LogbookEntry>,
  claimedMilestoneIds: readonly string[],
  currentCredits: number,
  eventCounter: number,
): {
  nextClaimedMilestones: string[];
  nextCredits: number;
  nextEventCounter: number;
  unlockedEvent: LogbookMilestoneEvent | null;
} {
  const bonuses = getLogbookMilestoneBonuses(logbook);
  const claimedSet = new Set(claimedMilestoneIds);
  let nextCredits = Math.max(0, Math.floor(currentCredits));
  let nextEventCounter = eventCounter;
  let unlockedEvent: LogbookMilestoneEvent | null = null;
  let mutated = false;

  for (const m of SURVEY_MILESTONES) {
    if (bonuses.discoveredCount >= m.requiredCount && !claimedSet.has(m.id)) {
      claimedSet.add(m.id);
      mutated = true;
      nextCredits += m.creditGrant;
      nextEventCounter += 1;
      unlockedEvent = {
        id: nextEventCounter,
        milestoneId: m.id,
        title: m.title,
        creditsAwarded: m.creditGrant,
        bonusSummary: m.rewardSummary,
        ...(m.unlockedBlueprintLabel
          ? { unlockedBlueprintName: m.unlockedBlueprintLabel }
          : {}),
      };
    }
  }

  return {
    nextClaimedMilestones: mutated
      ? Array.from(claimedSet)
      : (claimedMilestoneIds as string[]),
    nextCredits,
    nextEventCounter,
    unlockedEvent,
  };
}
