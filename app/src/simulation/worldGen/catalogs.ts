import type { SpectralClass } from '../../types/universe';

export interface SpectralSpec {
  spectralClass: SpectralClass;
  color: string;
  coreColor: string;
  glowColor: string;
  minRadius: number;
  maxRadius: number;
  luminosity: number;
  gravityScale: number;
  baseWeight: number;
  clusterBoost: number;
}

export const SPECTRAL_SPECS: readonly SpectralSpec[] = [
  {
    spectralClass: 'O',
    color: '#93C5FD',
    coreColor: '#F0F9FF',
    glowColor: 'rgba(147, 197, 253, 0.6)',
    minRadius: 650,
    maxRadius: 850,
    luminosity: 16.0,
    gravityScale: 1.45,
    baseWeight: 0.03,
    clusterBoost: 2.2,
  },
  {
    spectralClass: 'B',
    color: '#BFDBFE',
    coreColor: '#F8FAFC',
    glowColor: 'rgba(191, 219, 254, 0.56)',
    minRadius: 540,
    maxRadius: 690,
    luminosity: 7.5,
    gravityScale: 1.3,
    baseWeight: 0.07,
    clusterBoost: 1.8,
  },
  {
    spectralClass: 'A',
    color: '#E2E8F0',
    coreColor: '#FFFFFF',
    glowColor: 'rgba(226, 232, 240, 0.54)',
    minRadius: 455,
    maxRadius: 575,
    luminosity: 3.4,
    gravityScale: 1.15,
    baseWeight: 0.13,
    clusterBoost: 1.3,
  },
  {
    spectralClass: 'F',
    color: '#FEF08A',
    coreColor: '#FEFCE8',
    glowColor: 'rgba(254, 240, 138, 0.54)',
    minRadius: 410,
    maxRadius: 515,
    luminosity: 1.85,
    gravityScale: 1.05,
    baseWeight: 0.17,
    clusterBoost: 1.0,
  },
  {
    spectralClass: 'G',
    color: '#FCD34D',
    coreColor: '#FFFBEB',
    glowColor: 'rgba(251, 191, 36, 0.56)',
    minRadius: 380,
    maxRadius: 480,
    luminosity: 1.0,
    gravityScale: 0.95,
    baseWeight: 0.22,
    clusterBoost: 1.0,
  },
  {
    spectralClass: 'K',
    color: '#FB923C',
    coreColor: '#FFF7ED',
    glowColor: 'rgba(251, 146, 60, 0.54)',
    minRadius: 310,
    maxRadius: 405,
    luminosity: 0.42,
    gravityScale: 0.85,
    baseWeight: 0.2,
    clusterBoost: 0.9,
  },
  {
    spectralClass: 'M',
    color: '#F87171',
    coreColor: '#FEF2F2',
    glowColor: 'rgba(248, 113, 113, 0.5)',
    minRadius: 240,
    maxRadius: 320,
    luminosity: 0.16,
    gravityScale: 0.72,
    baseWeight: 0.18,
    clusterBoost: 0.8,
  },
];

export interface NebulaPaletteSpec {
  rgb: string;
  secondaryRgb: string;
  tintHex: string;
}

export const NEBULA_PALETTES: readonly NebulaPaletteSpec[] = [
  { rgb: '56, 189, 248', secondaryRgb: '45, 212, 191', tintHex: '#38BDF8' },
  { rgb: '129, 140, 248', secondaryRgb: '192, 132, 252', tintHex: '#818CF8' },
  { rgb: '244, 114, 182', secondaryRgb: '251, 146, 60', tintHex: '#F472B6' },
  { rgb: '52, 211, 153', secondaryRgb: '56, 189, 248', tintHex: '#34D399' },
];

export const BIO_SANCTUARY_PALETTES: readonly NebulaPaletteSpec[] = [
  { rgb: '45, 212, 191', secondaryRgb: '52, 211, 153', tintHex: '#2DD4BF' },
  { rgb: '34, 211, 238', secondaryRgb: '45, 212, 191', tintHex: '#22D3EE' },
  { rgb: '52, 211, 153', secondaryRgb: '103, 232, 249', tintHex: '#34D399' },
];

export const ANCIENT_RUINS_PREFIXES = [
  'Monolith Array',
  'Precursor Vault',
  'Aether Spire',
  'Relic Obelisk',
  'Crystalline Conduit',
  'Sunken Orrery',
] as const;

export const SYSTEM_SYLLABLES_A = [
  'Hel',
  'Kael',
  'Vyr',
  'Sol',
  'Taur',
  'Oph',
  'Cyg',
  'Aet',
  'Nyr',
  'Val',
  'Zeph',
  'Kor',
  'Mer',
  'Thal',
  'Lyr',
  'Rha',
  'Syr',
  'Dor',
  'Cal',
  'Vex',
  'Ar',
  'Eri',
] as const;

export const SYSTEM_SYLLABLES_B = [
  'ios',
  'ara',
  'en',
  'on',
  'us',
  'is',
  'or',
  'ia',
  'al',
  'um',
  'ex',
  'an',
  'eth',
  'os',
  'in',
] as const;

export const DEEP_SPACE_NAMES = [
  'Drift',
  'Reach',
  'Hollow',
  'Expanse',
  'Veil',
  'Basin',
  'Shoal',
  'Rift',
] as const;

export const ROMAN_NUMERALS = [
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

export const MOON_LETTERS = ['a', 'b', 'c', 'd'] as const;
