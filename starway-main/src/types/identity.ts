import type { ShipHullType, ShipLiveryId } from './ship';

export type PlayerOriginId =
  | 'STARWAY_CHARTER'
  | 'RECON_VANGUARD'
  | 'BELT_SYNDICATE'
  | 'FREE_HAULERS'
  | 'VOID_SALVAGERS'
  | 'DARK_CORE';

export type PlayerPolityType =
  | 'SURVEY_CHARTER'
  | 'FREE_COMPACT'
  | 'FRONTIER_SYNDICATE'
  | 'MERCHANT_LINE'
  | 'SCIENCE_DIRECTORATE'
  | 'INDEPENDENT_ENCLAVE'
  | 'NOMAD_FLOTILLA';

export type EmblemShapeId =
  | 'HEX'
  | 'SHIELD'
  | 'DIAMOND'
  | 'RING'
  | 'CHEVRON'
  | 'OCTAGON'
  | 'CREST'
  | 'ORBIT';

export type EmblemIconId =
  | 'STAR'
  | 'COMPASS'
  | 'ANCHOR'
  | 'NOVA'
  | 'WING'
  | 'PICKAXE'
  | 'CRATE'
  | 'WRECK'
  | 'HEX_CORE'
  | 'ORBITAL'
  | 'BEACON'
  | 'CROWN';

export interface EmpireHeraldry {
  /** Primary empire banner / border / station accent color (#RRGGBB). */
  primaryColor: string;
  /** Secondary highlight / emblem icon accent color (#RRGGBB). */
  accentColor: string;
  emblemShape: EmblemShapeId;
  emblemIcon: EmblemIconId;
}

export interface PlayerIdentity {
  empireName: string;
  /** 2–4 uppercase alphanumeric transponder tag (e.g. STW, VGR, BLT). */
  shortCode: string;
  polityType: PlayerPolityType;
  motto: string;
  commanderName: string;
  commanderCallsign: string;
  heraldry: EmpireHeraldry;
  originId: PlayerOriginId;
  /** Unlocked starter livery applied to the flagship at galaxy launch. */
  starterLiveryId: ShipLiveryId;
  /** Optional custom name for the player's starting Home Outpost. */
  homeStationName?: string;
  /** Optional custom name for the player's starting flagship. */
  flagshipName?: string;
}

export interface PlayerIdentityColorSwatch {
  id: string;
  label: string;
  primaryColor: string;
  accentColor: string;
  pairedLiveryId: ShipLiveryId;
}

export interface PlayerOriginMeta {
  id: PlayerOriginId;
  name: string;
  shortTag: string;
  tagline: string;
  defaultPolityType: PlayerPolityType;
  recommendedHull: ShipHullType;
  suggestedLiveryId: ShipLiveryId;
}

export interface PolityTypeSpec {
  id: PlayerPolityType;
  label: string;
  summary: string;
}

export interface EmblemShapeSpec {
  id: EmblemShapeId;
  label: string;
}

export interface EmblemIconSpec {
  id: EmblemIconId;
  label: string;
}
