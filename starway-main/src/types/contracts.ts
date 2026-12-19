import type {
  BioSpeciesKind,
  PlanetCategory,
  SalvagePoiKind,
} from './common';
import type { ResourceId } from './inventory';

export type ContractTier = 1 | 2 | 3;

export type ContractCategory =
  | 'MINING'
  | 'SCOOPING'
  | 'BIO_SAMPLING'
  | 'SALVAGE'
  | 'SURVEY';

export type SurveySectorFilter =
  | 'ANY_UNVISITED'
  | 'NEBULA'
  | 'EXOTIC_REMNANT'
  | 'DEEP_SPACE';

export type ScanTargetFilter = 'ANY' | 'PLANET' | 'PHENOMENON' | 'BIO';

export type ContractObjective =
  | {
      kind: 'HARVEST_RESOURCE';
      resourceIds: ResourceId[];
      requiredPlanetCategory?: PlanetCategory;
      requireAsteroidBelt?: boolean;
    }
  | {
      kind: 'SCOOP_RESOURCE';
      resourceIds: ResourceId[];
      requireExoticSkim?: boolean;
    }
  | {
      kind: 'SAMPLE_BIO';
      species: BioSpeciesKind;
      resourceId: ResourceId;
      requireDeepVoid?: boolean;
    }
  | {
      kind: 'SALVAGE_POI';
      poiKind: SalvagePoiKind | 'ANY';
      requireHazardous?: boolean;
    }
  | {
      kind: 'SURVEY_SECTORS';
      sectorFilter: SurveySectorFilter;
    }
  | {
      kind: 'SCAN_TARGETS';
      targetFilter: ScanTargetFilter;
    };

export type SurveyContractStatus = 'OFFERED' | 'ACTIVE' | 'COMPLETED';

export interface SurveyContract {
  id: string;
  tier: ContractTier;
  category: ContractCategory;
  title: string;
  description: string;
  fieldHint: string;
  objective: ContractObjective;
  progress: number;
  target: number;
  /** Base Credits (CR) payout before Logbook milestone payout multiplier. */
  baseRewardCredits: number;
  status: SurveyContractStatus;
  acceptedAt?: number;
  completedAt?: number;
  /** Optional HUD pin so the player can keep this contract front-and-center in flight. */
  pinned?: boolean;
}

export interface ContractEvent {
  id: number;
  kind: 'COMPLETED' | 'CLAIMED';
  contractId: string;
  title: string;
  creditsAwarded?: number;
}

export type SalvageLeadKind =
  | 'ANOMALY_SIGNAL'
  | 'WRECK_FIELD'
  | 'RICH_PROSPECT';

export interface SalvageLead {
  id: string;
  kind: SalvageLeadKind;
  title: string;
  sourcePoiId: string;
  sourcePoiName: string;
  sourceSectorKey: string;
  targetQ: number;
  targetR: number;
  targetSectorKey: string;
  targetSectorName: string;
  signalDetail: string;
  /** Credits (CR) finder's bonus awarded upon arriving at the decoded sector. */
  bonusCredits: number;
  discoveredAt: number;
  resolved: boolean;
}

export interface SalvageLeadEvent {
  id: number;
  kind: 'DECODED' | 'ARRIVED';
  leadId: string;
  title: string;
  targetQ: number;
  targetR: number;
  targetSectorName: string;
  signalDetail: string;
  bonusCredits?: number;
  autoPlotted?: boolean;
}

export interface LogbookMilestoneEvent {
  id: number;
  milestoneId: string;
  title: string;
  creditsAwarded: number;
  bonusSummary: string;
  unlockedBlueprintName?: string;
}
