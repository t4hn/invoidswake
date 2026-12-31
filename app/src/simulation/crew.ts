import {
  CrewAssignableDeckId,
  CrewRosterState,
  CrewSpecialist,
  StationDeckLevel,
  UniverseState,
} from '../types/universe';
import { hashStringToSeed, SeededRng } from './prng';

export const CREW_ASSIGNABLE_DECKS: readonly CrewAssignableDeckId[] = [
  'BRIDGE',
  'REFINERY',
  'SHIPYARD',
  'REPAIR_UPGRADE',
  'OBSERVATORY',
];

export const MAX_CREW_PER_DECK = 2;
export const CREW_APPLICANT_BOARD_SIZE = 4;
export const CREW_REFRESH_COST_CREDITS = 60;

const FIRST_NAMES = [
  'Kira',
  'Tovin',
  'Sera',
  'Marek',
  'Nadia',
  'Juno',
  'Rylan',
  'Vex',
  'Orin',
  'Lyra',
  'Dax',
  'Cora',
  'Soren',
  'Talia',
  'Bram',
  'Zara',
  'Cael',
  'Mina',
  'Idris',
  'Hana',
] as const;

const LAST_NAMES = [
  'Voss',
  'Kestrel',
  'Okafor',
  'Solis',
  'Halvorsen',
  'Chen',
  'Vane',
  'Bellar',
  'Strickland',
  'Kuroda',
  'Reyes',
  'Morrow',
  'Thorne',
  'Lindqvist',
  'Sato',
  'Kovacs',
] as const;

const ROLE_TEMPLATES: Record<
  CrewAssignableDeckId,
  {
    titles: readonly string[];
    callsigns: readonly string[];
    bios: readonly string[];
    color: string;
  }
> = {
  BRIDGE: {
    titles: ['Frontier Broker', 'Astrogator', 'Comms Quartermaster'],
    callsigns: ['COMPASS', 'VECTOR', 'LEDGER', 'SIGNAL'],
    bios: [
      'Negotiates higher contract stipends with outer-rim syndicates.',
      'Former guild dispatcher who knows every lucrative frontier bounty.',
      'Keeps subspace comms tuned for priority survey commissions.',
    ],
    color: '#38BDF8',
  },
  REFINERY: {
    titles: ['Smelter Engineer', 'Metallurgist', 'Cryo-Synth Tech'],
    callsigns: ['CRUCIBLE', 'SLAG', 'FURNACE', 'INGOT'],
    bios: [
      'Coaxes extra alloy yield out of stubborn belt ores and scrap.',
      'Calibrates thermal coils for faster, cleaner smelting cycles.',
      'Can spot micro-fractures in structural plating by ear alone.',
    ],
    color: '#FB923C',
  },
  SHIPYARD: {
    titles: ['Drydock Foreman', 'Hullwright', 'Gantry Specialist'],
    callsigns: ['RIVET', 'KEEL', 'GANTRY', 'TORCH'],
    bios: [
      'Runs tight zero-G assembly shifts that shave seconds off every hull.',
      'Veteran of three orbital shipyards; obsessed with clean weld lines.',
      'Coordinates drone welders to keep drydock slipways humming.',
    ],
    color: '#F59E0B',
  },
  REPAIR_UPGRADE: {
    titles: ['Chief Mechanic', 'Hull Medic', 'Bulkhead Welder'],
    callsigns: ['PATCH', 'WRENCH', 'SPARK', 'SEAL'],
    bios: [
      'Patches scorched bulkheads using a fraction of the usual raw ore.',
      'Keeps nano-repair gantries active whenever a ship berths.',
      'Swears by redundant armor rivets and zero wasted titanium.',
    ],
    color: '#34D399',
  },
  OBSERVATORY: {
    titles: ['Subspace Analyst', 'Deep-Space Cartographer', 'Signal Hunter'],
    callsigns: ['ECHO', 'PARALLAX', 'LENS', 'DOPPLER'],
    bios: [
      'Picks faint derelict transponders out of cosmic background static.',
      'Trims array recharge cycles between long-range sector sweeps.',
      'Spent five years mapping magnetar echoes on the outer rim.',
    ],
    color: '#818CF8',
  },
};

export function getCrewBerthCapacityForLevel(level: StationDeckLevel): number {
  if (level <= 0) return 0;
  if (level === 1) return 3;
  if (level === 2) return 5;
  return 8;
}

export function getCrewDreamMatchMultiplierForLevel(
  level: StationDeckLevel,
): number {
  if (level >= 3) return 1.5;
  if (level === 2) return 1.25;
  return 1.0;
}

export function isValidCrewAssignableDeckId(
  value: unknown,
): value is CrewAssignableDeckId {
  return (
    typeof value === 'string' &&
    (CREW_ASSIGNABLE_DECKS as readonly string[]).includes(value)
  );
}

/**
 * Generates a deterministic board of frontier specialists available for recruitment.
 */
export function generateCrewApplicantBoard(
  globalSeed: string,
  revision: number,
  excludeIds: ReadonlySet<string> = new Set(),
): CrewSpecialist[] {
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::CREW_APPLICANTS::R${revision}`),
  );
  const applicants: CrewSpecialist[] = [];
  const usedNames = new Set<string>();

  for (let i = 0; i < CREW_APPLICANT_BOARD_SIZE; i++) {
    const dreamDeck =
      CREW_ASSIGNABLE_DECKS[(revision + i) % CREW_ASSIGNABLE_DECKS.length];
    const tpl = ROLE_TEMPLATES[dreamDeck];

    let fullName = '';
    for (let attempt = 0; attempt < 6; attempt++) {
      const first = rng.pick(FIRST_NAMES);
      const last = rng.pick(LAST_NAMES);
      fullName = `${first} ${last}`;
      if (!usedNames.has(fullName)) break;
    }
    usedNames.add(fullName);

    // Weighted skill distribution: 1 (50%), 2 (35%), 3 (15%)
    const roll = rng.next();
    const skill: 1 | 2 | 3 = roll < 0.5 ? 1 : roll < 0.85 ? 2 : 3;
    const baseCost = skill === 3 ? 680 : skill === 2 ? 420 : 240;
    const hireCostCredits = Math.round((baseCost + rng.int(-30, 50)) / 10) * 10;

    const id = `crew-r${revision}-${i}-${rng.int(100, 999)}`;
    if (excludeIds.has(id)) continue;

    applicants.push({
      id,
      name: fullName,
      callsign: rng.pick(tpl.callsigns),
      roleTitle: rng.pick(tpl.titles),
      dreamDeck,
      skill,
      hireCostCredits,
      bio: rng.pick(tpl.bios),
      avatarColor: tpl.color,
      assignedDeck: null,
    });
  }

  return applicants;
}

export function createInitialCrewRoster(globalSeed: string): CrewRosterState {
  return {
    recruits: [],
    applicants: generateCrewApplicantBoard(globalSeed, 0),
    applicantBoardRevision: 0,
  };
}

function sanitizeSpecialist(raw: unknown): CrewSpecialist | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Record<string, unknown>;
  if (typeof src.id !== 'string' || typeof src.name !== 'string') return null;
  if (!isValidCrewAssignableDeckId(src.dreamDeck)) return null;
  const skill =
    src.skill === 1 || src.skill === 2 || src.skill === 3 ? src.skill : 1;
  const tpl = ROLE_TEMPLATES[src.dreamDeck];
  const assignedDeck = isValidCrewAssignableDeckId(src.assignedDeck)
    ? src.assignedDeck
    : null;
  return {
    id: src.id.slice(0, 64),
    name: src.name.slice(0, 48),
    callsign:
      typeof src.callsign === 'string' && src.callsign.trim().length > 0
        ? src.callsign.trim().slice(0, 24)
        : tpl.callsigns[0],
    roleTitle:
      typeof src.roleTitle === 'string' && src.roleTitle.trim().length > 0
        ? src.roleTitle.trim().slice(0, 40)
        : tpl.titles[0],
    dreamDeck: src.dreamDeck,
    skill,
    hireCostCredits:
      typeof src.hireCostCredits === 'number' &&
      Number.isFinite(src.hireCostCredits) &&
      src.hireCostCredits > 0
        ? Math.trunc(src.hireCostCredits)
        : skill === 3
          ? 680
          : skill === 2
            ? 420
            : 240,
    bio:
      typeof src.bio === 'string' && src.bio.trim().length > 0
        ? src.bio.trim().slice(0, 160)
        : tpl.bios[0],
    avatarColor:
      typeof src.avatarColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(src.avatarColor)
        ? src.avatarColor
        : tpl.color,
    assignedDeck,
  };
}

export function sanitizeCrewRoster(
  raw: unknown,
  globalSeed: string,
): CrewRosterState {
  if (!raw || typeof raw !== 'object') {
    return createInitialCrewRoster(globalSeed);
  }
  const src = raw as Record<string, unknown>;
  const revision =
    typeof src.applicantBoardRevision === 'number' &&
    Number.isFinite(src.applicantBoardRevision)
      ? Math.max(0, Math.trunc(src.applicantBoardRevision))
      : 0;

  const recruits: CrewSpecialist[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(src.recruits)) {
    for (const item of src.recruits) {
      const clean = sanitizeSpecialist(item);
      if (clean && !seenIds.has(clean.id)) {
        seenIds.add(clean.id);
        recruits.push(clean);
      }
    }
  }

  let applicants: CrewSpecialist[] = [];
  if (Array.isArray(src.applicants)) {
    for (const item of src.applicants) {
      const clean = sanitizeSpecialist(item);
      if (clean && !seenIds.has(clean.id)) {
        seenIds.add(clean.id);
        applicants.push({ ...clean, assignedDeck: null });
      }
    }
  }
  if (applicants.length === 0) {
    applicants = generateCrewApplicantBoard(globalSeed, revision, seenIds);
  }

  return {
    recruits,
    applicants,
    applicantBoardRevision: revision,
  };
}

export interface CrewEffectiveBonuses {
  bridgePayoutBonus: number;
  refinerySpeedBonus: number;
  refineryYieldBonus: number;
  shipyardSpeedBonus: number;
  repairCostDiscount: number;
  repairDockedRegenBonus: number;
  observatoryCooldownReduction: number;
  observatoryLeadBonus: number;
}

/**
 * Pure aggregator for all currently assigned crew specialists.
 * Dream-deck matches double a specialist's base power and scale further with Crew Quarters Mk II–III.
 */
export function computeCrewBonuses(
  recruits: readonly CrewSpecialist[],
  crewQuartersLevel: StationDeckLevel,
  unlockedDecks: Partial<Record<CrewAssignableDeckId, number>>,
): CrewEffectiveBonuses {
  const bonuses: CrewEffectiveBonuses = {
    bridgePayoutBonus: 0,
    refinerySpeedBonus: 0,
    refineryYieldBonus: 0,
    shipyardSpeedBonus: 0,
    repairCostDiscount: 0,
    repairDockedRegenBonus: 0,
    observatoryCooldownReduction: 0,
    observatoryLeadBonus: 0,
  };
  if (crewQuartersLevel <= 0 || recruits.length === 0) return bonuses;

  const dreamMult = getCrewDreamMatchMultiplierForLevel(crewQuartersLevel);

  for (const member of recruits) {
    if (!member.assignedDeck) continue;
    if ((unlockedDecks[member.assignedDeck] ?? 0) <= 0) continue;

    const isDream = member.assignedDeck === member.dreamDeck;
    // Effective power weight: skill (1..3) * (2.0 * dreamMult if dream match, else 1.0)
    const power = member.skill * (isDream ? 2.0 * dreamMult : 1.0);

    switch (member.assignedDeck) {
      case 'BRIDGE':
        bonuses.bridgePayoutBonus += 0.025 * power;
        break;
      case 'REFINERY':
        bonuses.refinerySpeedBonus += 0.045 * power;
        bonuses.refineryYieldBonus += 0.015 * power;
        break;
      case 'SHIPYARD':
        bonuses.shipyardSpeedBonus += 0.05 * power;
        break;
      case 'REPAIR_UPGRADE':
        bonuses.repairCostDiscount += 0.03 * power;
        bonuses.repairDockedRegenBonus += 0.45 * power;
        break;
      case 'OBSERVATORY':
        bonuses.observatoryCooldownReduction += 0.04 * power;
        bonuses.observatoryLeadBonus += 0.035 * power;
        break;
    }
  }

  return bonuses;
}

export interface HireCrewResult {
  nextState: UniverseState;
  hired: boolean;
  specialist: CrewSpecialist | null;
  reason: string | null;
}

export function hireCrewSpecialist(
  state: UniverseState,
  applicantId: string,
): HireCrewResult {
  const crewLvl = state.stationDecks.CREW_QUARTERS ?? 0;
  if (crewLvl <= 0) {
    return {
      nextState: state,
      hired: false,
      specialist: null,
      reason: 'Construct Crew Quarters first.',
    };
  }
  if (!state.ship.isDocked) {
    return {
      nextState: state,
      hired: false,
      specialist: null,
      reason: 'Dock at your Outpost to recruit crew.',
    };
  }
  const capacity = getCrewBerthCapacityForLevel(crewLvl);
  if (state.crewRoster.recruits.length >= capacity) {
    return {
      nextState: state,
      hired: false,
      specialist: null,
      reason: `All ${capacity} Crew Berths occupied. Upgrade Crew Quarters for more space.`,
    };
  }

  const applicant = state.crewRoster.applicants.find(
    (a) => a.id === applicantId,
  );
  if (!applicant) {
    return {
      nextState: state,
      hired: false,
      specialist: null,
      reason: 'Applicant no longer available.',
    };
  }
  if (state.credits < applicant.hireCostCredits) {
    return {
      nextState: state,
      hired: false,
      specialist: null,
      reason: 'Insufficient Credits.',
    };
  }

  // Auto-assign to dream deck if unlocked and has open staffing slot!
  const dreamDeckUnlocked = (state.stationDecks[applicant.dreamDeck] ?? 0) >= 1;
  const dreamDeckStaffCount = state.crewRoster.recruits.filter(
    (r) => r.assignedDeck === applicant.dreamDeck,
  ).length;
  const initialAssignment: CrewAssignableDeckId | null =
    dreamDeckUnlocked && dreamDeckStaffCount < MAX_CREW_PER_DECK
      ? applicant.dreamDeck
      : null;

  const recruited: CrewSpecialist = {
    ...applicant,
    assignedDeck: initialAssignment,
  };
  const remainingApplicants = state.crewRoster.applicants.filter(
    (a) => a.id !== applicantId,
  );
  const nextRevision =
    remainingApplicants.length === 0
      ? state.crewRoster.applicantBoardRevision + 1
      : state.crewRoster.applicantBoardRevision;
  const nextApplicants =
    remainingApplicants.length > 0
      ? remainingApplicants
      : generateCrewApplicantBoard(
          state.globalSeed,
          nextRevision,
          new Set(state.crewRoster.recruits.map((r) => r.id).concat(recruited.id)),
        );

  return {
    nextState: {
      ...state,
      credits: Math.max(0, state.credits - applicant.hireCostCredits),
      crewRoster: {
        recruits: [...state.crewRoster.recruits, recruited],
        applicants: nextApplicants,
        applicantBoardRevision: nextRevision,
      },
    },
    hired: true,
    specialist: recruited,
    reason: null,
  };
}

export function assignCrewSpecialist(
  state: UniverseState,
  specialistId: string,
  deckId: CrewAssignableDeckId | null,
): UniverseState {
  if ((state.stationDecks.CREW_QUARTERS ?? 0) <= 0) return state;
  const member = state.crewRoster.recruits.find((r) => r.id === specialistId);
  if (!member || member.assignedDeck === deckId) return state;

  if (deckId !== null) {
    if ((state.stationDecks[deckId] ?? 0) <= 0) return state;
    const assignedCount = state.crewRoster.recruits.filter(
      (r) => r.assignedDeck === deckId && r.id !== specialistId,
    ).length;
    if (assignedCount >= MAX_CREW_PER_DECK) return state;
  }

  return {
    ...state,
    crewRoster: {
      ...state.crewRoster,
      recruits: state.crewRoster.recruits.map((r) =>
        r.id === specialistId ? { ...r, assignedDeck: deckId } : r,
      ),
    },
  };
}

export function dismissCrewSpecialist(
  state: UniverseState,
  specialistId: string,
): UniverseState {
  const exists = state.crewRoster.recruits.some((r) => r.id === specialistId);
  if (!exists) return state;
  return {
    ...state,
    crewRoster: {
      ...state.crewRoster,
      recruits: state.crewRoster.recruits.filter((r) => r.id !== specialistId),
    },
  };
}

export function refreshCrewApplicants(state: UniverseState): {
  nextState: UniverseState;
  refreshed: boolean;
  reason: string | null;
} {
  if ((state.stationDecks.CREW_QUARTERS ?? 0) <= 0) {
    return {
      nextState: state,
      refreshed: false,
      reason: 'Construct Crew Quarters first.',
    };
  }
  if (!state.ship.isDocked) {
    return {
      nextState: state,
      refreshed: false,
      reason: 'Dock at your Outpost to cycle recruitment comms.',
    };
  }
  if (state.credits < CREW_REFRESH_COST_CREDITS) {
    return {
      nextState: state,
      refreshed: false,
      reason: 'Insufficient Credits.',
    };
  }

  const nextRevision = state.crewRoster.applicantBoardRevision + 1;
  const excludeIds = new Set(state.crewRoster.recruits.map((r) => r.id));
  const nextApplicants = generateCrewApplicantBoard(
    state.globalSeed,
    nextRevision,
    excludeIds,
  );

  return {
    nextState: {
      ...state,
      credits: Math.max(0, state.credits - CREW_REFRESH_COST_CREDITS),
      crewRoster: {
        ...state.crewRoster,
        applicants: nextApplicants,
        applicantBoardRevision: nextRevision,
      },
    },
    refreshed: true,
    reason: null,
  };
}
