import { OwnedShip, ShipHullType, ShipSpec } from '../types/universe';
import { applyUpgradesToShipSpec } from './shipUpgradeMath';

export const BASE_RADAR_RANGE_UNITS = 4600;
export const BASE_BIO_RADAR_RANGE_UNITS = 18125;
export const BASE_SCANNER_RANGE_UNITS = 1900;
export const DEFAULT_ACTIVE_SHIP_ID = 'ship-helios-surveyor';

export const SHIP_HULL_ORDER: readonly ShipHullType[] = [
  'HELIOS_SURVEYOR',
  'VANGUARD_DART',
  'COURIER_FREIGHTER',
  'VESTA_MINER',
  'MAGPIE_SKIFF',
  'ATLAS_FREIGHTER',
  'CERES_PROSPECTOR',
  'MERIDIAN_CORVETTE',
  'AEGIS_CARTOGRAPHER',
  'TITAN_HAULER',
  'SOLARIS_FRIGATE',
  'VANGUARD_ESCORT',
  'VIPER_INTERCEPTOR',
  'SHADE_INTERCEPTOR',
  'HEAVY_CRUISER',
];

/**
 * Immutable data-driven catalog of starter exploration hulls housed at the Frontier Outpost.
 * Handling is tuned to feel distinct across classes while remaining comfortable on touch & desktop.
 */
export const SHIP_HULL_CATALOG: Readonly<Record<ShipHullType, ShipSpec>> = {
  VANGUARD_DART: {
    hullType: 'VANGUARD_DART',
    modelName: 'Vanguard Dart',
    roleLabel: 'Recon · Agile',
    tagline:
      'Forward-swept planetary scout built for crisp orbital weaving, asteroid belts, and rapid braking.',
    defaultName: 'Vanguard Dart',
    accentColor: '#22D3EE',
    secondaryAccent: '#67E8F9',
    plumeStyle: 'CYAN_TWIN',
    maneuverMaxSpeed: 540,
    cruiseMaxSpeed: 1180,
    maneuverAccel: 1180,
    cruiseAccel: 1680,
    maneuverTurnSpeed: 12.6,
    cruiseTurnSpeed: 9.2,
    maneuverDamping: 1.85,
    cruiseDamping: 0.95,
    maneuverCoastDrag: 2.35,
    cruiseCoastDrag: 1.05,
    collisionRadius: 15,
    radarRangeMultiplier: 1.0,
    sightingRangeMultiplier: 1.0,
    cargoSlots: 3,
    maxCruiseFuel: 80,
    maxHull: 100,
    maxShield: 120,
    hazardRating: 1,
    shieldRegenRate: 7,
    shieldRegenDelay: 6.0,
    thrusterPorts: [
      { x: -21.2, y: -3.6, widthScale: 0.62, lengthScale: 1.05 },
      { x: -21.2, y: 3.6, widthScale: 0.62, lengthScale: 1.05 },
    ],
    weapon: {
      kind: 'PULSE_LASER',
      name: 'Twin Light Pulse Lasers',
      shortLabel: 'Pulse Laser',
      mountMode: 'FORWARD_FIXED',
      damagePerShot: 11,
      fireRatePerSec: 4.4,
      projectileSpeed: 1380,
      projectileRange: 920,
      heatPerShot: 0.085,
      coolRatePerSec: 0.36,
      shieldMultiplier: 1.1,
      hullMultiplier: 0.95,
      accentColor: '#22D3EE',
      coreColor: '#ECFEFF',
      boltLength: 20,
      boltWidth: 2.4,
      hardpoints: [
        { x: 16, y: -6.5 },
        { x: 16, y: 6.5 },
      ],
    },
    statRatings: {
      maneuverability: 94,
      cruiseSpeed: 64,
      sensorRange: 60,
      cargoCapacity: 22,
      durability: 32,
      firepower: 56,
    },
  },
  HELIOS_SURVEYOR: {
    hullType: 'HELIOS_SURVEYOR',
    modelName: 'Helios Surveyor',
    roleLabel: 'Balanced Explorer',
    tagline:
      'Versatile twin-nacelle survey frame with dependable thrust, smooth Cruise cadence, and strong sensors.',
    defaultName: 'Helios Surveyor',
    accentColor: '#38BDF8',
    secondaryAccent: '#F59E0B',
    plumeStyle: 'BALANCED_DUAL',
    maneuverMaxSpeed: 480,
    cruiseMaxSpeed: 1280,
    maneuverAccel: 860,
    cruiseAccel: 1560,
    maneuverTurnSpeed: 9.5,
    cruiseTurnSpeed: 6.8,
    maneuverDamping: 1.35,
    cruiseDamping: 0.72,
    maneuverCoastDrag: 1.75,
    cruiseCoastDrag: 0.85,
    collisionRadius: 17,
    radarRangeMultiplier: 1.15,
    sightingRangeMultiplier: 1.15,
    cargoSlots: 6,
    maxCruiseFuel: 100,
    maxHull: 160,
    maxShield: 160,
    hazardRating: 1,
    shieldRegenRate: 6,
    shieldRegenDelay: 6.5,
    thrusterPorts: [
      { x: -19.2, y: -15.2, widthScale: 0.78, lengthScale: 1.0 },
      { x: -19.2, y: 15.2, widthScale: 0.78, lengthScale: 1.0 },
    ],
    weapon: {
      kind: 'PULSE_LASER',
      name: 'Twin Survey Pulse Cannons',
      shortLabel: 'Pulse Laser',
      mountMode: 'FORWARD_FIXED',
      damagePerShot: 14,
      fireRatePerSec: 3.4,
      projectileSpeed: 1320,
      projectileRange: 980,
      heatPerShot: 0.095,
      coolRatePerSec: 0.34,
      shieldMultiplier: 1.05,
      hullMultiplier: 1.0,
      accentColor: '#38BDF8',
      coreColor: '#F0F9FF',
      boltLength: 22,
      boltWidth: 2.6,
      hardpoints: [
        { x: 18, y: -8.5 },
        { x: 18, y: 8.5 },
      ],
    },
    statRatings: {
      maneuverability: 74,
      cruiseSpeed: 76,
      sensorRange: 74,
      cargoCapacity: 44,
      durability: 52,
      firepower: 54,
    },
  },
  COURIER_FREIGHTER: {
    hullType: 'COURIER_FREIGHTER',
    modelName: 'Courier Light Freighter',
    roleLabel: 'Tier I · Light Freighter',
    tagline:
      'Compact twin-bay cargo runner with reinforced plating, 10 cargo slots, and dependable frontier hauling endurance.',
    defaultName: 'Courier Freighter',
    accentColor: '#EAB308',
    secondaryAccent: '#22D3EE',
    plumeStyle: 'BALANCED_DUAL',
    maneuverMaxSpeed: 390,
    cruiseMaxSpeed: 1140,
    maneuverAccel: 640,
    cruiseAccel: 1340,
    maneuverTurnSpeed: 6.8,
    cruiseTurnSpeed: 4.9,
    maneuverDamping: 1.1,
    cruiseDamping: 0.6,
    maneuverCoastDrag: 1.35,
    cruiseCoastDrag: 0.68,
    collisionRadius: 18,
    radarRangeMultiplier: 1.0,
    sightingRangeMultiplier: 1.0,
    cargoSlots: 10,
    maxCruiseFuel: 105,
    maxHull: 185,
    maxShield: 145,
    hazardRating: 1,
    shieldRegenRate: 6.5,
    shieldRegenDelay: 6.5,
    thrusterPorts: [
      { x: -27.9, y: -4.3, widthScale: 0.72, lengthScale: 0.96 },
      { x: -27.9, y: 4.3, widthScale: 0.72, lengthScale: 0.96 },
    ],
    weapon: {
      kind: 'POINT_DEFENSE_TURRET',
      name: 'Light Point-Defense Turret',
      shortLabel: 'Defense Turret',
      mountMode: 'TURRET',
      damagePerShot: 12,
      fireRatePerSec: 2.6,
      projectileSpeed: 1200,
      projectileRange: 880,
      heatPerShot: 0.085,
      coolRatePerSec: 0.34,
      shieldMultiplier: 0.95,
      hullMultiplier: 1.05,
      accentColor: '#F59E0B',
      coreColor: '#FEF3C7',
      boltLength: 18,
      boltWidth: 2.6,
      hardpoints: [
        { x: 6, y: -6.5 },
        { x: 6, y: 6.5 },
      ],
    },
    statRatings: {
      maneuverability: 54,
      cruiseSpeed: 58,
      sensorRange: 60,
      cargoCapacity: 66,
      durability: 58,
      firepower: 48,
    },
  },
  VESTA_MINER: {
    hullType: 'VESTA_MINER',
    modelName: 'Vesta Light Miner',
    roleLabel: 'Tier I · Light Miner',
    tagline:
      'Compact industrial asteroid miner with dual ore pods, +15% extraction speed, +10% beam reach, and 8 cargo slots.',
    defaultName: 'Vesta Miner',
    accentColor: '#F59E0B',
    secondaryAccent: '#22D3EE',
    plumeStyle: 'BALANCED_DUAL',
    maneuverMaxSpeed: 420,
    cruiseMaxSpeed: 1160,
    maneuverAccel: 720,
    cruiseAccel: 1380,
    maneuverTurnSpeed: 7.6,
    cruiseTurnSpeed: 5.4,
    maneuverDamping: 1.25,
    cruiseDamping: 0.68,
    maneuverCoastDrag: 1.55,
    cruiseCoastDrag: 0.78,
    collisionRadius: 18,
    radarRangeMultiplier: 1.05,
    sightingRangeMultiplier: 1.0,
    miningRangeMultiplier: 1.1,
    extractionSpeedMultiplier: 1.15,
    cargoSlots: 8,
    maxCruiseFuel: 95,
    maxHull: 180,
    maxShield: 140,
    hazardRating: 1,
    shieldRegenRate: 6.5,
    shieldRegenDelay: 6.5,
    thrusterPorts: [
      { x: -25.8, y: -4.4, widthScale: 0.72, lengthScale: 0.96 },
      { x: -25.8, y: 4.4, widthScale: 0.72, lengthScale: 0.96 },
    ],
    weapon: {
      kind: 'POINT_DEFENSE_TURRET',
      name: 'Light Point-Defense Turret',
      shortLabel: 'Defense Turret',
      mountMode: 'TURRET',
      damagePerShot: 12,
      fireRatePerSec: 3.0,
      projectileSpeed: 1260,
      projectileRange: 900,
      heatPerShot: 0.08,
      coolRatePerSec: 0.36,
      shieldMultiplier: 0.95,
      hullMultiplier: 1.05,
      accentColor: '#F59E0B',
      coreColor: '#FEF3C7',
      boltLength: 18,
      boltWidth: 2.5,
      hardpoints: [
        { x: 4, y: -9.5 },
        { x: 4, y: 9.5 },
      ],
    },
    statRatings: {
      maneuverability: 62,
      cruiseSpeed: 60,
      sensorRange: 62,
      cargoCapacity: 56,
      durability: 56,
      firepower: 50,
    },
  },
  MAGPIE_SKIFF: {
    hullType: 'MAGPIE_SKIFF',
    modelName: 'Magpie Salvage Skiff',
    roleLabel: 'Tier I · Salvage Skiff',
    tagline:
      'Nimble articulated grapple-skiff tuned for wreck-diving, faster salvage/scoop recovery, extended sensors, and 7 cargo slots.',
    defaultName: 'Magpie Skiff',
    accentColor: '#38BDF8',
    secondaryAccent: '#94A3B8',
    plumeStyle: 'CYAN_TWIN',
    maneuverMaxSpeed: 465,
    cruiseMaxSpeed: 1200,
    maneuverAccel: 820,
    cruiseAccel: 1480,
    maneuverTurnSpeed: 9.2,
    cruiseTurnSpeed: 6.5,
    maneuverDamping: 1.45,
    cruiseDamping: 0.75,
    maneuverCoastDrag: 1.85,
    cruiseCoastDrag: 0.86,
    collisionRadius: 17,
    radarRangeMultiplier: 1.12,
    sightingRangeMultiplier: 1.1,
    miningRangeMultiplier: 1.05,
    extractionSpeedMultiplier: 1.1,
    cargoSlots: 7,
    maxCruiseFuel: 90,
    maxHull: 165,
    maxShield: 135,
    hazardRating: 1,
    shieldRegenRate: 7.0,
    shieldRegenDelay: 6.0,
    thrusterPorts: [
      { x: -24.6, y: 0, widthScale: 0.92, lengthScale: 1.08 },
    ],
    weapon: {
      kind: 'PULSE_LASER',
      name: 'Light Salvage Pulse Emitters',
      shortLabel: 'Pulse Laser',
      mountMode: 'FORWARD_FIXED',
      damagePerShot: 12,
      fireRatePerSec: 3.6,
      projectileSpeed: 1320,
      projectileRange: 920,
      heatPerShot: 0.085,
      coolRatePerSec: 0.36,
      shieldMultiplier: 1.05,
      hullMultiplier: 1.05,
      accentColor: '#38BDF8',
      coreColor: '#E0F2FE',
      boltLength: 19,
      boltWidth: 2.4,
      hardpoints: [
        { x: 18, y: -11.5 },
        { x: 18, y: 11.5 },
      ],
    },
    statRatings: {
      maneuverability: 76,
      cruiseSpeed: 66,
      sensorRange: 70,
      cargoCapacity: 50,
      durability: 50,
      firepower: 52,
    },
  },
  ATLAS_FREIGHTER: {
    hullType: 'ATLAS_FREIGHTER',
    modelName: 'Atlas Freighter',
    roleLabel: 'Heavy Freighter · Tanky Hauler',
    tagline:
      'Armored twin-boom bulk hauler built to absorb deep-space hazards, strip asteroid belts 15% faster, and ferry massive 16-slot loads.',
    defaultName: 'Atlas Freighter',
    accentColor: '#F97316',
    secondaryAccent: '#FACC15',
    plumeStyle: 'INDUSTRIAL_QUAD',
    maneuverMaxSpeed: 320,
    cruiseMaxSpeed: 1080,
    maneuverAccel: 420,
    cruiseAccel: 1220,
    maneuverTurnSpeed: 4.5,
    cruiseTurnSpeed: 3.3,
    maneuverDamping: 0.85,
    cruiseDamping: 0.48,
    maneuverCoastDrag: 1.05,
    cruiseCoastDrag: 0.52,
    collisionRadius: 23,
    radarRangeMultiplier: 1.05,
    sightingRangeMultiplier: 1.05,
    cargoSlots: 16,
    maxCruiseFuel: 115,
    maxHull: 420,
    maxShield: 360,
    hazardRating: 2,
    shieldRegenRate: 11,
    shieldRegenDelay: 7.0,
    miningRangeMultiplier: 1.0,
    extractionSpeedMultiplier: 1.15,
    thrusterPorts: [
      { x: -31.2, y: -11.4, widthScale: 0.74, lengthScale: 0.94 },
      { x: -31.6, y: -3.9, widthScale: 0.9, lengthScale: 1.08 },
      { x: -31.6, y: 3.9, widthScale: 0.9, lengthScale: 1.08 },
      { x: -31.2, y: 11.4, widthScale: 0.74, lengthScale: 0.94 },
    ],
    weapon: {
      kind: 'POINT_DEFENSE_TURRET',
      name: 'Dorsal Point-Defense Turret',
      shortLabel: 'Defense Turret',
      mountMode: 'TURRET',
      damagePerShot: 18,
      fireRatePerSec: 2.8,
      projectileSpeed: 1240,
      projectileRange: 940,
      heatPerShot: 0.08,
      coolRatePerSec: 0.35,
      shieldMultiplier: 0.95,
      hullMultiplier: 1.15,
      accentColor: '#FB923C',
      coreColor: '#FFF7ED',
      boltLength: 19,
      boltWidth: 3.0,
      hardpoints: [
        { x: 14, y: -10.5 },
        { x: 14, y: 10.5 },
      ],
    },
    statRatings: {
      maneuverability: 28,
      cruiseSpeed: 46,
      sensorRange: 64,
      cargoCapacity: 92,
      durability: 94,
      firepower: 58,
    },
  },
  AEGIS_CARTOGRAPHER: {
    hullType: 'AEGIS_CARTOGRAPHER',
    modelName: 'Aegis Cartographer',
    roleLabel: 'Heavy Long-Range',
    tagline:
      'Broad multi-wing deep-space vessel engineered for fast 14,000 u hex crossings and wide anomaly sweeps.',
    defaultName: 'Aegis Cartographer',
    accentColor: '#F59E0B',
    secondaryAccent: '#34D399',
    plumeStyle: 'HEAVY_TRIPLE',
    maneuverMaxSpeed: 440,
    cruiseMaxSpeed: 2080,
    maneuverAccel: 670,
    cruiseAccel: 2180,
    maneuverTurnSpeed: 6.9,
    cruiseTurnSpeed: 5.1,
    maneuverDamping: 0.96,
    cruiseDamping: 0.56,
    maneuverCoastDrag: 1.18,
    cruiseCoastDrag: 0.62,
    collisionRadius: 21,
    radarRangeMultiplier: 1.45,
    sightingRangeMultiplier: 1.45,
    cargoSlots: 10,
    maxCruiseFuel: 120,
    maxHull: 240,
    maxShield: 220,
    hazardRating: 2,
    shieldRegenRate: 18,
    shieldRegenDelay: 4.5,
    thrusterPorts: [
      { x: -23.0, y: -7.8, widthScale: 0.74, lengthScale: 0.94 },
      { x: -25.8, y: 0, widthScale: 1.08, lengthScale: 1.24 },
      { x: -23.0, y: 7.8, widthScale: 0.74, lengthScale: 0.94 },
    ],
    weapon: {
      kind: 'PULSE_LASER',
      name: 'Long-Range Pulse Emitters',
      shortLabel: 'Focused Pulse',
      mountMode: 'FORWARD_FIXED',
      damagePerShot: 20,
      fireRatePerSec: 3.1,
      projectileSpeed: 1520,
      projectileRange: 1220,
      heatPerShot: 0.09,
      coolRatePerSec: 0.36,
      shieldMultiplier: 1.15,
      hullMultiplier: 1.0,
      accentColor: '#F59E0B',
      coreColor: '#FEF3C7',
      boltLength: 26,
      boltWidth: 2.8,
      hardpoints: [
        { x: 20, y: -11.5 },
        { x: 20, y: 11.5 },
      ],
    },
    statRatings: {
      maneuverability: 52,
      cruiseSpeed: 96,
      sensorRange: 96,
      cargoCapacity: 72,
      durability: 78,
      firepower: 68,
    },
  },
  MERIDIAN_CORVETTE: {
    hullType: 'MERIDIAN_CORVETTE',
    modelName: 'Meridian Corvette',
    roleLabel: 'Multi-Crew Expedition Corvette',
    tagline:
      'Command-bridge research and salvage corvette crewed for extended frontier tours, pairing deep shields, twin drone bays, and extended mining optics.',
    defaultName: 'Meridian Corvette',
    accentColor: '#14B8A6',
    secondaryAccent: '#FBBF24',
    plumeStyle: 'HEAVY_TRIPLE',
    maneuverMaxSpeed: 420,
    cruiseMaxSpeed: 1840,
    maneuverAccel: 640,
    cruiseAccel: 1960,
    maneuverTurnSpeed: 6.4,
    cruiseTurnSpeed: 4.8,
    maneuverDamping: 1.05,
    cruiseDamping: 0.6,
    maneuverCoastDrag: 1.28,
    cruiseCoastDrag: 0.68,
    collisionRadius: 24,
    radarRangeMultiplier: 1.32,
    sightingRangeMultiplier: 1.32,
    cargoSlots: 12,
    maxCruiseFuel: 110,
    maxHull: 320,
    maxShield: 300,
    hazardRating: 2,
    shieldRegenRate: 12,
    shieldRegenDelay: 5.8,
    miningRangeMultiplier: 1.12,
    extractionSpeedMultiplier: 1.05,
    thrusterPorts: [
      { x: -42.5, y: -8.5, widthScale: 0.78, lengthScale: 1.02 },
      { x: -43.0, y: 0, widthScale: 0.96, lengthScale: 1.18 },
      { x: -42.5, y: 8.5, widthScale: 0.78, lengthScale: 1.02 },
    ],
    weapon: {
      kind: 'TWIN_AUTOCANNON',
      name: 'Twin Gimbaled Autocannons',
      shortLabel: 'Twin Autocannon',
      mountMode: 'FORWARD_GIMBAL',
      damagePerShot: 24,
      fireRatePerSec: 3.6,
      projectileSpeed: 1460,
      projectileRange: 1140,
      heatPerShot: 0.085,
      coolRatePerSec: 0.38,
      shieldMultiplier: 1.05,
      hullMultiplier: 1.2,
      accentColor: '#14B8A6',
      coreColor: '#CCFBF1',
      boltLength: 24,
      boltWidth: 3.2,
      hardpoints: [
        { x: 28, y: -9.5 },
        { x: 28, y: 9.5 },
      ],
    },
    statRatings: {
      maneuverability: 58,
      cruiseSpeed: 84,
      sensorRange: 86,
      cargoCapacity: 78,
      durability: 84,
      firepower: 82,
    },
  },
  TITAN_HAULER: {
    hullType: 'TITAN_HAULER',
    modelName: 'Titan Super-Hauler',
    roleLabel: 'Late-Game Super-Heavy Freighter',
    tagline:
      'Elongated multi-crew industrial behemoth with a 10-bay twin-spine cargo framework, aft command bridge tower, 24 cargo slots, and +25% strip-mining throughput.',
    defaultName: 'Titan Super-Hauler',
    accentColor: '#EA580C',
    secondaryAccent: '#F59E0B',
    plumeStyle: 'INDUSTRIAL_QUAD',
    maneuverMaxSpeed: 280,
    cruiseMaxSpeed: 1360,
    maneuverAccel: 360,
    cruiseAccel: 1280,
    maneuverTurnSpeed: 3.4,
    cruiseTurnSpeed: 2.5,
    maneuverDamping: 0.76,
    cruiseDamping: 0.44,
    maneuverCoastDrag: 0.92,
    cruiseCoastDrag: 0.48,
    collisionRadius: 28,
    radarRangeMultiplier: 1.15,
    sightingRangeMultiplier: 1.15,
    cargoSlots: 24,
    maxCruiseFuel: 120,
    maxHull: 620,
    maxShield: 520,
    hazardRating: 3,
    shieldRegenRate: 30,
    shieldRegenDelay: 5.2,
    miningRangeMultiplier: 1.15,
    extractionSpeedMultiplier: 1.25,
    thrusterPorts: [
      { x: -52.5, y: -13.2, widthScale: 0.88, lengthScale: 1.05 },
      { x: -52.8, y: -6.2, widthScale: 0.94, lengthScale: 1.12 },
      { x: -52.8, y: 6.2, widthScale: 0.94, lengthScale: 1.12 },
      { x: -52.5, y: 13.2, widthScale: 0.88, lengthScale: 1.05 },
    ],
    weapon: {
      kind: 'POINT_DEFENSE_TURRET',
      name: 'Dual Heavy Defense Turrets',
      shortLabel: 'Heavy Turrets',
      mountMode: 'TURRET',
      damagePerShot: 22,
      fireRatePerSec: 3.2,
      projectileSpeed: 1300,
      projectileRange: 1080,
      heatPerShot: 0.072,
      coolRatePerSec: 0.4,
      shieldMultiplier: 1.0,
      hullMultiplier: 1.25,
      accentColor: '#F97316',
      coreColor: '#FFEDD5',
      boltLength: 22,
      boltWidth: 3.4,
      hardpoints: [
        { x: 24, y: -13.0 },
        { x: 24, y: 13.0 },
      ],
    },
    statRatings: {
      maneuverability: 20,
      cruiseSpeed: 52,
      sensorRange: 72,
      cargoCapacity: 100,
      durability: 98,
      firepower: 74,
    },
  },
  CERES_PROSPECTOR: {
    hullType: 'CERES_PROSPECTOR',
    modelName: 'Ceres Extraction Rig',
    roleLabel: 'Tier II · Extraction Rig',
    tagline:
      'Industrial deep-space mining and salvage vessel with articulated extraction mandibles, peak beam reach, and rapid ore harvesting.',
    defaultName: 'Ceres Prospector',
    accentColor: '#F59E0B',
    secondaryAccent: '#38BDF8',
    plumeStyle: 'INDUSTRIAL_QUAD',
    maneuverMaxSpeed: 430,
    cruiseMaxSpeed: 1380,
    maneuverAccel: 760,
    cruiseAccel: 1580,
    maneuverTurnSpeed: 8.0,
    cruiseTurnSpeed: 5.8,
    maneuverDamping: 1.45,
    cruiseDamping: 0.78,
    maneuverCoastDrag: 1.85,
    cruiseCoastDrag: 0.9,
    collisionRadius: 20,
    radarRangeMultiplier: 1.2,
    sightingRangeMultiplier: 1.15,
    miningRangeMultiplier: 1.25,
    extractionSpeedMultiplier: 1.3,
    cargoSlots: 14,
    maxCruiseFuel: 110,
    maxHull: 320,
    maxShield: 260,
    hazardRating: 2,
    shieldRegenRate: 10,
    shieldRegenDelay: 6.0,
    thrusterPorts: [
      { x: -30.5, y: -11.5, widthScale: 0.72, lengthScale: 0.98 },
      { x: -31.5, y: -5.2, widthScale: 0.85, lengthScale: 1.08 },
      { x: -31.5, y: 5.2, widthScale: 0.85, lengthScale: 1.08 },
      { x: -30.5, y: 11.5, widthScale: 0.72, lengthScale: 0.98 },
    ],
    weapon: {
      kind: 'POINT_DEFENSE_TURRET',
      name: 'Twin Industrial Defense Turrets',
      shortLabel: 'Defense Turret',
      mountMode: 'TURRET',
      damagePerShot: 14,
      fireRatePerSec: 3.8,
      projectileSpeed: 1380,
      projectileRange: 980,
      heatPerShot: 0.068,
      coolRatePerSec: 0.42,
      shieldMultiplier: 1.0,
      hullMultiplier: 1.05,
      accentColor: '#F59E0B',
      coreColor: '#FEF3C7',
      boltLength: 20,
      boltWidth: 2.5,
      hardpoints: [
        { x: 6, y: -13.5 },
        { x: 6, y: 13.5 },
      ],
    },
    statRatings: {
      maneuverability: 62,
      cruiseSpeed: 64,
      sensorRange: 72,
      cargoCapacity: 74,
      durability: 70,
      firepower: 58,
    },
  },
  SOLARIS_FRIGATE: {
    hullType: 'SOLARIS_FRIGATE',
    modelName: 'Solaris Strike Frigate',
    roleLabel: 'Tier III · Strike Frigate',
    tagline:
      'Armored twin-sponson combat frigate built for high-intensity sector defense, heavy forward firepower, and resilient shields.',
    defaultName: 'Solaris Frigate',
    accentColor: '#F97316',
    secondaryAccent: '#FB7185',
    plumeStyle: 'BALANCED_DUAL',
    maneuverMaxSpeed: 520,
    cruiseMaxSpeed: 1860,
    maneuverAccel: 1020,
    cruiseAccel: 2240,
    maneuverTurnSpeed: 9.8,
    cruiseTurnSpeed: 7.2,
    maneuverDamping: 1.45,
    cruiseDamping: 0.78,
    maneuverCoastDrag: 1.8,
    cruiseCoastDrag: 0.88,
    collisionRadius: 21,
    radarRangeMultiplier: 1.25,
    sightingRangeMultiplier: 1.25,
    cargoSlots: 10,
    maxCruiseFuel: 105,
    maxHull: 460,
    maxShield: 480,
    hazardRating: 2,
    shieldRegenRate: 30,
    shieldRegenDelay: 3.0,
    thrusterPorts: [
      { x: -30.5, y: -6.8, widthScale: 0.92, lengthScale: 1.18 },
      { x: -30.5, y: 6.8, widthScale: 0.92, lengthScale: 1.18 },
    ],
    weapon: {
      kind: 'TWIN_AUTOCANNON',
      name: 'Quad Heavy Strike Cannons',
      shortLabel: 'Strike Cannon',
      mountMode: 'FORWARD_GIMBAL',
      damagePerShot: 24,
      fireRatePerSec: 4.5,
      projectileSpeed: 1620,
      projectileRange: 1220,
      heatPerShot: 0.058,
      coolRatePerSec: 0.44,
      shieldMultiplier: 1.15,
      hullMultiplier: 1.2,
      accentColor: '#F97316',
      coreColor: '#FFEDD5',
      boltLength: 26,
      boltWidth: 3.1,
      hardpoints: [
        { x: 20, y: -10.5 },
        { x: 20, y: 10.5 },
      ],
    },
    statRatings: {
      maneuverability: 78,
      cruiseSpeed: 82,
      sensorRange: 74,
      cargoCapacity: 52,
      durability: 84,
      firepower: 92,
    },
  },
  VANGUARD_ESCORT: {
    hullType: 'VANGUARD_ESCORT',
    modelName: 'Vanguard Escort Cruiser',
    roleLabel: 'Tier III · Vanguard-Class Escort Cruiser',
    tagline:
      'Armored multi-pod escort cruiser with a dorsal sensor array, Class III shielding, long-haul endurance, and 360° heavy point-defense turrets.',
    defaultName: 'Vanguard Escort',
    accentColor: '#22D3EE',
    secondaryAccent: '#F59E0B',
    plumeStyle: 'CYAN_TWIN',
    maneuverMaxSpeed: 450,
    cruiseMaxSpeed: 1780,
    maneuverAccel: 780,
    cruiseAccel: 1960,
    maneuverTurnSpeed: 7.4,
    cruiseTurnSpeed: 5.5,
    maneuverDamping: 1.18,
    cruiseDamping: 0.68,
    maneuverCoastDrag: 1.42,
    cruiseCoastDrag: 0.74,
    collisionRadius: 24,
    radarRangeMultiplier: 1.4,
    sightingRangeMultiplier: 1.38,
    cargoSlots: 12,
    maxCruiseFuel: 120,
    maxHull: 580,
    maxShield: 620,
    hazardRating: 3,
    shieldRegenRate: 34,
    shieldRegenDelay: 3.2,
    thrusterPorts: [
      { x: -11.8, y: -18.4, widthScale: 0.56, lengthScale: 0.85 },
      { x: -39.8, y: -5.3, widthScale: 0.88, lengthScale: 1.16 },
      { x: -39.7, y: 5.3, widthScale: 0.88, lengthScale: 1.16 },
      { x: -11.7, y: 18.6, widthScale: 0.56, lengthScale: 0.85 },
    ],
    weapon: {
      kind: 'POINT_DEFENSE_TURRET',
      name: 'Twin Heavy Escort Turrets',
      shortLabel: 'Escort Turret',
      mountMode: 'TURRET',
      damagePerShot: 28,
      fireRatePerSec: 4.2,
      projectileSpeed: 1580,
      projectileRange: 1280,
      heatPerShot: 0.058,
      coolRatePerSec: 0.46,
      shieldMultiplier: 1.15,
      hullMultiplier: 1.2,
      accentColor: '#22D3EE',
      coreColor: '#ECFEFF',
      boltLength: 25,
      boltWidth: 3.1,
      hardpoints: [
        { x: 24, y: -6.2 },
        { x: 24, y: 6.2 },
      ],
    },
    statRatings: {
      maneuverability: 64,
      cruiseSpeed: 80,
      sensorRange: 92,
      cargoCapacity: 68,
      durability: 94,
      firepower: 94,
    },
  },
  VIPER_INTERCEPTOR: {
    hullType: 'VIPER_INTERCEPTOR',
    modelName: 'Viper Interceptor',
    roleLabel: 'Tier III · Viper-Class Interceptor',
    tagline:
      'Crescent-winged obsidian heavy interceptor pairing razor agility, Class III shielding, a 2,350 u/s Cruise drive, and twin plasma lances.',
    defaultName: 'Viper Interceptor',
    accentColor: '#4ADE80',
    secondaryAccent: '#A3E635',
    plumeStyle: 'EMERALD_TWIN',
    maneuverMaxSpeed: 600,
    cruiseMaxSpeed: 2350,
    maneuverAccel: 1280,
    cruiseAccel: 2680,
    maneuverTurnSpeed: 11.8,
    cruiseTurnSpeed: 8.6,
    maneuverDamping: 1.65,
    cruiseDamping: 0.85,
    maneuverCoastDrag: 2.05,
    cruiseCoastDrag: 0.96,
    collisionRadius: 20,
    radarRangeMultiplier: 1.35,
    sightingRangeMultiplier: 1.3,
    cargoSlots: 8,
    maxCruiseFuel: 90,
    maxHull: 380,
    maxShield: 560,
    hazardRating: 3,
    shieldRegenRate: 38,
    shieldRegenDelay: 2.8,
    thrusterPorts: [
      { x: -32.6, y: -3.35, widthScale: 0.72, lengthScale: 1.15 },
      { x: -32.6, y: 3.45, widthScale: 0.72, lengthScale: 1.15 },
    ],
    weapon: {
      kind: 'HEAVY_PLASMA_ARRAY',
      name: 'Twin Viper Plasma Lances',
      shortLabel: 'Plasma Lance',
      mountMode: 'FORWARD_GIMBAL',
      damagePerShot: 32,
      fireRatePerSec: 4.6,
      projectileSpeed: 1680,
      projectileRange: 1340,
      heatPerShot: 0.056,
      coolRatePerSec: 0.48,
      shieldMultiplier: 1.2,
      hullMultiplier: 1.18,
      accentColor: '#4ADE80',
      coreColor: '#ECFDF5',
      boltLength: 28,
      boltWidth: 3.3,
      hardpoints: [
        { x: 22, y: -6.8 },
        { x: 22, y: 6.8 },
      ],
    },
    statRatings: {
      maneuverability: 90,
      cruiseSpeed: 94,
      sensorRange: 82,
      cargoCapacity: 44,
      durability: 82,
      firepower: 96,
    },
  },
  SHADE_INTERCEPTOR: {
    hullType: 'SHADE_INTERCEPTOR',
    modelName: 'Shade Black-Ops Interceptor',
    roleLabel: 'Tier IV · Shade-Class Black Ops',
    tagline:
      'Classified matte-obsidian stealth interceptor pairing 2,650 u/s Cruise, 1.6× deep recon arrays, Class III shielding, and twin phase lances.',
    defaultName: 'Shade Interceptor',
    accentColor: '#22C55E',
    secondaryAccent: '#86EFAC',
    plumeStyle: 'EMERALD_TRIPLE',
    maneuverMaxSpeed: 640,
    cruiseMaxSpeed: 2650,
    maneuverAccel: 1400,
    cruiseAccel: 2950,
    maneuverTurnSpeed: 12.4,
    cruiseTurnSpeed: 9.0,
    maneuverDamping: 1.72,
    cruiseDamping: 0.88,
    maneuverCoastDrag: 2.12,
    cruiseCoastDrag: 0.98,
    collisionRadius: 20,
    radarRangeMultiplier: 1.6,
    sightingRangeMultiplier: 1.55,
    cargoSlots: 10,
    maxCruiseFuel: 120,
    maxHull: 520,
    maxShield: 780,
    hazardRating: 3,
    shieldRegenRate: 46,
    shieldRegenDelay: 2.4,
    thrusterPorts: [
      { x: -29.1, y: -5.9, widthScale: 0.78, lengthScale: 1.08 },
      { x: -33.5, y: 0, widthScale: 0.56, lengthScale: 1.24 },
      { x: -29.1, y: 5.9, widthScale: 0.78, lengthScale: 1.08 },
    ],
    weapon: {
      kind: 'HEAVY_PLASMA_ARRAY',
      name: 'Twin Black-Ops Phase Lances',
      shortLabel: 'Phase Lance',
      mountMode: 'FORWARD_GIMBAL',
      damagePerShot: 38,
      fireRatePerSec: 4.8,
      projectileSpeed: 1750,
      projectileRange: 1420,
      heatPerShot: 0.052,
      coolRatePerSec: 0.52,
      shieldMultiplier: 1.25,
      hullMultiplier: 1.22,
      accentColor: '#22C55E',
      coreColor: '#DCFCE7',
      boltLength: 30,
      boltWidth: 3.5,
      hardpoints: [
        { x: 24, y: -5.6 },
        { x: 24, y: 5.6 },
      ],
    },
    statRatings: {
      maneuverability: 95,
      cruiseSpeed: 98,
      sensorRange: 96,
      cargoCapacity: 56,
      durability: 92,
      firepower: 98,
    },
  },
  HEAVY_CRUISER: {
    hullType: 'HEAVY_CRUISER',
    modelName: 'Valkyrie Heavy Cruiser',
    roleLabel: 'Admin · Test Cruiser (OP)',
    tagline:
      'Overpowered obsidian-armored gametest cruiser with 2,500 Hull/Shield reserves, rapid shield recharge, 3,200 u/s Cruise drive, and massive cargo/sensor bays.',
    defaultName: 'Void Sovereign',
    accentColor: '#22C55E',
    secondaryAccent: '#4ADE80',
    plumeStyle: 'EMERALD_TRIPLE',
    maneuverMaxSpeed: 680,
    cruiseMaxSpeed: 3200,
    maneuverAccel: 1450,
    cruiseAccel: 3200,
    maneuverTurnSpeed: 9.2,
    cruiseTurnSpeed: 7.4,
    maneuverDamping: 1.35,
    cruiseDamping: 0.78,
    maneuverCoastDrag: 1.55,
    cruiseCoastDrag: 0.84,
    collisionRadius: 25,
    radarRangeMultiplier: 2.2,
    sightingRangeMultiplier: 2.2,
    cargoSlots: 24,
    maxCruiseFuel: 200,
    maxHull: 2500,
    maxShield: 2500,
    hazardRating: 3,
    shieldRegenRate: 120,
    shieldRegenDelay: 2.0,
    isAdminTestShip: true,
    thrusterPorts: [
      { x: -41.2, y: -8.2, widthScale: 0.76, lengthScale: 1.0 },
      { x: -42.2, y: 0, widthScale: 1.18, lengthScale: 1.38 },
      { x: -41.2, y: 8.2, widthScale: 0.76, lengthScale: 1.0 },
    ],
    weapon: {
      kind: 'HEAVY_PLASMA_ARRAY',
      name: 'Triple Heavy Plasma Array',
      shortLabel: 'Plasma Array',
      mountMode: 'FORWARD_GIMBAL',
      damagePerShot: 42,
      fireRatePerSec: 4.8,
      projectileSpeed: 1720,
      projectileRange: 1450,
      heatPerShot: 0.045,
      coolRatePerSec: 0.55,
      shieldMultiplier: 1.25,
      hullMultiplier: 1.25,
      accentColor: '#22C55E',
      coreColor: '#DCFCE7',
      boltLength: 30,
      boltWidth: 3.8,
      hardpoints: [
        { x: 30, y: -11.0 },
        { x: 36, y: 0 },
        { x: 30, y: 11.0 },
      ],
    },
    statRatings: {
      maneuverability: 92,
      cruiseSpeed: 100,
      sensorRange: 100,
      cargoCapacity: 100,
      durability: 100,
      firepower: 100,
    },
  },
};

export function isValidShipHullType(value: unknown): value is ShipHullType {
  return (
    value === 'VANGUARD_DART' ||
    value === 'HELIOS_SURVEYOR' ||
    value === 'COURIER_FREIGHTER' ||
    value === 'VESTA_MINER' ||
    value === 'MAGPIE_SKIFF' ||
    value === 'ATLAS_FREIGHTER' ||
    value === 'CERES_PROSPECTOR' ||
    value === 'MERIDIAN_CORVETTE' ||
    value === 'AEGIS_CARTOGRAPHER' ||
    value === 'TITAN_HAULER' ||
    value === 'SOLARIS_FRIGATE' ||
    value === 'VANGUARD_ESCORT' ||
    value === 'VIPER_INTERCEPTOR' ||
    value === 'SHADE_INTERCEPTOR' ||
    value === 'HEAVY_CRUISER'
  );
}

export function getShipSpec(hullType: ShipHullType): ShipSpec {
  return SHIP_HULL_CATALOG[hullType] ?? SHIP_HULL_CATALOG.HELIOS_SURVEYOR;
}

export function sanitizeShipName(raw: unknown, fallbackHull: ShipHullType): string {
  const defaultName = getShipSpec(fallbackHull).defaultName;
  if (typeof raw !== 'string') return defaultName;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 28);
  return cleaned.length > 0 ? cleaned : defaultName;
}

export function getDefaultShipIdForHull(hullType: ShipHullType): string {
  switch (hullType) {
    case 'VANGUARD_DART':
      return 'ship-vanguard-dart';
    case 'HELIOS_SURVEYOR':
      return DEFAULT_ACTIVE_SHIP_ID;
    case 'COURIER_FREIGHTER':
      return 'ship-courier-freighter';
    case 'VESTA_MINER':
      return 'ship-vesta-miner';
    case 'MAGPIE_SKIFF':
      return 'ship-magpie-skiff';
    case 'ATLAS_FREIGHTER':
      return 'ship-atlas-freighter';
    case 'CERES_PROSPECTOR':
      return 'ship-ceres-prospector';
    case 'MERIDIAN_CORVETTE':
      return 'ship-meridian-corvette';
    case 'AEGIS_CARTOGRAPHER':
      return 'ship-aegis-cartographer';
    case 'TITAN_HAULER':
      return 'ship-titan-hauler';
    case 'SOLARIS_FRIGATE':
      return 'ship-solaris-frigate';
    case 'VANGUARD_ESCORT':
      return 'ship-vanguard-escort';
    case 'VIPER_INTERCEPTOR':
      return 'ship-viper-interceptor';
    case 'SHADE_INTERCEPTOR':
      return 'ship-shade-interceptor';
    case 'HEAVY_CRUISER':
      return 'ship-heavy-cruiser';
  }
}

export function createOwnedShipFromHull(
  hullType: ShipHullType,
  customId?: string,
): OwnedShip {
  const spec = getShipSpec(hullType);
  return {
    id: customId ?? getDefaultShipIdForHull(hullType),
    hullType,
    customName: spec.defaultName,
    totalDistanceFlown: 0,
    currentHull: spec.maxHull,
    cruiseFuel: spec.maxCruiseFuel,
    cargo: [],
  };
}

/**
 * Creates the starter hangar fleet for a new galaxy:
 * starts with the selected origin hull (default Helios Surveyor),
 * with optional Admin/Test Valkyrie Heavy Cruiser.
 * Other exploration & industrial hulls are constructed at the Outpost Shipyard.
 */
export function createStarterHangarShips(
  includeAdminTestCruiser = false,
  starterHull: ShipHullType = 'HELIOS_SURVEYOR',
): OwnedShip[] {
  const fleet: OwnedShip[] = [createOwnedShipFromHull(starterHull)];
  if (includeAdminTestCruiser && starterHull !== 'HEAVY_CRUISER') {
    fleet.push(createOwnedShipFromHull('HEAVY_CRUISER'));
  }
  return fleet;
}

export function getActiveOwnedShip(
  hangarShips: readonly OwnedShip[],
  activeShipId: string,
): OwnedShip {
  const found = hangarShips.find((s) => s.id === activeShipId);
  if (found) return found;
  const surveyor = hangarShips.find((s) => s.hullType === 'HELIOS_SURVEYOR');
  if (surveyor) return surveyor;
  return (
    hangarShips[0] ?? {
      id: DEFAULT_ACTIVE_SHIP_ID,
      hullType: 'HELIOS_SURVEYOR',
      customName: SHIP_HULL_CATALOG.HELIOS_SURVEYOR.defaultName,
      totalDistanceFlown: 0,
      currentHull: SHIP_HULL_CATALOG.HELIOS_SURVEYOR.maxHull,
      cruiseFuel: SHIP_HULL_CATALOG.HELIOS_SURVEYOR.maxCruiseFuel,
      cargo: [],
    }
  );
}

export function getEffectiveShipSpec(ship: OwnedShip): ShipSpec {
  return applyUpgradesToShipSpec(getShipSpec(ship.hullType), ship.upgrades);
}

export function getActiveShipSpec(
  hangarShips: readonly OwnedShip[],
  activeShipId: string,
): ShipSpec {
  return getEffectiveShipSpec(getActiveOwnedShip(hangarShips, activeShipId));
}

export function getShipMiningBeamRange(spec: ShipSpec, baseRange = 380): number {
  return Math.round(baseRange * (spec.miningRangeMultiplier ?? 1));
}

export function getShipExtractionSpeedMultiplier(spec: ShipSpec): number {
  return spec.extractionSpeedMultiplier ?? 1;
}

export function getShipRadarRange(spec: ShipSpec): number {
  return Math.round(BASE_RADAR_RANGE_UNITS * spec.radarRangeMultiplier);
}

export function getShipBioRadarRange(spec: ShipSpec): number {
  return Math.round(BASE_BIO_RADAR_RANGE_UNITS * spec.radarRangeMultiplier);
}

/**
 * Active Sensor Pulse sweep radius in world units.
 * High-sensor hulls (Aegis Cartographer 1.45×, Heavy Cruiser 1.39×, Helios Surveyor 1.15×)
 * cover substantially wider areas than the nimble Vanguard Dart (1.0×).
 */
export function getShipScannerRange(spec: ShipSpec): number {
  return Math.round(BASE_SCANNER_RANGE_UNITS * spec.radarRangeMultiplier);
}

export function formatFlightDistance(units: number): string {
  const safe = Math.max(0, Math.round(units));
  if (safe >= 100000) {
    return `${(safe / 1000).toFixed(0)} ku`;
  }
  if (safe >= 10000) {
    return `${(safe / 1000).toFixed(1)} ku`;
  }
  return `${safe.toLocaleString('en-US')} u`;
}
