import {
  GalacticRoute,
  HexDirection,
  SectorHazardClass,
  ShipHazardRating,
  UniverseState,
} from '../types/universe';
import {
  canShipEnterHazardClass,
} from './hazards';
import {
  computeHexRouteSteps,
  getHexDirectionToNeighbor,
  hexDistance,
} from './hexMath';
import { sectorKey } from './orbitalMath';
import { getActiveOwnedShip, getEffectiveShipSpec } from './ships';
import { generateSector } from './worldGen';

export interface RouteGuidance {
  nextDir: HexDirection;
  nextQ: number;
  nextR: number;
  hopsRemaining: number;
  targetLabel: string;
  targetQ: number;
  targetR: number;
}

export function buildGalacticRoute(
  fromQ: number,
  fromR: number,
  targetQ: number,
  targetR: number,
  targetLabel?: string,
): GalacticRoute | null {
  if (fromQ === targetQ && fromR === targetR) {
    return null;
  }
  const steps = computeHexRouteSteps(fromQ, fromR, targetQ, targetR);
  const cleanedLabel =
    typeof targetLabel === 'string' && targetLabel.trim().length > 0
      ? targetLabel.trim().slice(0, 48)
      : `Sector (${targetQ}, ${targetR})`;

  return {
    targetQ,
    targetR,
    targetLabel: cleanedLabel,
    steps,
  };
}

export function plotGalacticRoute(
  state: UniverseState,
  targetQ: number,
  targetR: number,
  targetLabel?: string,
): UniverseState {
  const key = sectorKey(targetQ, targetR);
  const resolvedLabel =
    targetLabel ??
    (state.homeBase &&
    state.homeBase.q === targetQ &&
    state.homeBase.r === targetR
      ? state.homeBase.stationName
      : state.bookmarks[key]?.label ??
        state.sectors[key]?.name ??
        `Sector (${targetQ}, ${targetR})`);

  const route = buildGalacticRoute(
    state.currentGridX,
    state.currentGridY,
    targetQ,
    targetR,
    resolvedLabel,
  );
  return {
    ...state,
    galacticRoute: route,
  };
}

export function clearGalacticRoute(state: UniverseState): UniverseState {
  if (!state.galacticRoute) return state;
  return {
    ...state,
    galacticRoute: null,
  };
}

export function reconcileRouteAfterWarp(
  route: GalacticRoute | null,
  newQ: number,
  newR: number,
): { nextRoute: GalacticRoute | null; arrived: boolean } {
  if (!route) return { nextRoute: null, arrived: false };
  if (newQ === route.targetQ && newR === route.targetR) {
    return { nextRoute: null, arrived: true };
  }
  const nextRoute = buildGalacticRoute(
    newQ,
    newR,
    route.targetQ,
    route.targetR,
    route.targetLabel,
  );
  return { nextRoute, arrived: false };
}

export function getRouteGuidance(
  route: GalacticRoute | null,
  currentQ: number,
  currentR: number,
): RouteGuidance | null {
  if (!route) return null;
  const dist = hexDistance(currentQ, currentR, route.targetQ, route.targetR);
  if (dist <= 0) return null;

  const steps =
    route.steps.length >= 2 &&
    route.steps[0].q === currentQ &&
    route.steps[0].r === currentR
      ? route.steps
      : computeHexRouteSteps(currentQ, currentR, route.targetQ, route.targetR);

  if (steps.length < 2) return null;
  const nextStep = steps[1];
  const nextDir = getHexDirectionToNeighbor(
    currentQ,
    currentR,
    nextStep.q,
    nextStep.r,
  );
  if (!nextDir) return null;

  return {
    nextDir,
    nextQ: nextStep.q,
    nextR: nextStep.r,
    hopsRemaining: dist,
    targetLabel: route.targetLabel,
    targetQ: route.targetQ,
    targetR: route.targetR,
  };
}

export function sanitizeGalacticRoute(
  raw: unknown,
  currentQ: number,
  currentR: number,
): GalacticRoute | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const rec = raw as Record<string, unknown>;
  const targetQ = rec.targetQ;
  const targetR = rec.targetR;
  if (
    typeof targetQ !== 'number' ||
    !Number.isInteger(targetQ) ||
    typeof targetR !== 'number' ||
    !Number.isInteger(targetR)
  ) {
    return null;
  }
  if (hexDistance(currentQ, currentR, targetQ, targetR) > 500) {
    return null;
  }
  const label =
    typeof rec.targetLabel === 'string' ? rec.targetLabel : undefined;
  return buildGalacticRoute(currentQ, currentR, targetQ, targetR, label);
}

export interface RouteHazardAnalysis {
  blockedHopCount: number;
  maxHazardClass: SectorHazardClass;
  shipHazardRating: ShipHazardRating;
}

/**
 * Evaluates whether a plotted hex route from the player's current sector to (targetQ, targetR)
 * crosses any Class II–III sectors that exceed the active ship's environmental Hazard Rating.
 */
export function analyzeRouteHazards(
  state: Pick<
    UniverseState,
    | 'currentGridX'
    | 'currentGridY'
    | 'globalSeed'
    | 'galaxyConfig'
    | 'sectors'
    | 'hangarShips'
    | 'activeShipId'
  >,
  targetQ: number,
  targetR: number,
): RouteHazardAnalysis {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const shipHazardRating = getEffectiveShipSpec(activeShip).hazardRating;
  const steps = computeHexRouteSteps(
    state.currentGridX,
    state.currentGridY,
    targetQ,
    targetR,
  );

  let blockedHopCount = 0;
  let maxHazardClass: SectorHazardClass = 0;

  // Skip step 0 (current sector)
  for (let i = 1; i < steps.length; i++) {
    const step = steps[i];
    const key = sectorKey(step.q, step.r);
    const sec =
      state.sectors[key] ??
      generateSector(state.globalSeed, step.q, step.r, state.galaxyConfig);
    if (sec.hazardClass > maxHazardClass) {
      maxHazardClass = sec.hazardClass;
    }
    if (!canShipEnterHazardClass(shipHazardRating, sec.hazardClass)) {
      blockedHopCount += 1;
    }
  }

  return {
    blockedHopCount,
    maxHazardClass,
    shipHazardRating,
  };
}
