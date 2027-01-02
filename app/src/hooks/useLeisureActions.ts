import { MutableRefObject, useCallback } from 'react';
import { getCurrentSector } from '../simulation/engine';
import {
  buyLotteryTicket,
  playQuickDrawScratch,
  runVoidRace,
  spinLeisureSlots,
  type LotterySymbolSequence,
} from '../simulation/leisure';
import type {
  LeisureLotteryTicket,
  LeisureStationData,
  QuickDrawScratchOutcome,
  SlotSpinOutcome,
  UniverseState,
  VoidRaceSimulationResult,
} from '../types/universe';
import { buildCockpitSnapshot, type CockpitSnapshot } from './cockpitSnapshot';

export interface UseLeisureActionsParams {
  universeRef: MutableRefObject<UniverseState>;
  scheduleAutoSave: (state: UniverseState) => void;
  setOverlaySnapshot: (state: UniverseState) => void;
  setCockpit: (snapshot: CockpitSnapshot) => void;
}

export interface LeisureSlotsActionResponse {
  ok: boolean;
  outcome?: SlotSpinOutcome;
  reason?: 'INVALID_BET' | 'INSUFFICIENT_CREDITS';
}

export interface LeisureLotteryBuyResponse {
  ok: boolean;
  ticket?: LeisureLotteryTicket;
  reason?: 'INVALID_SYMBOLS' | 'INSUFFICIENT_CREDITS' | 'MAX_TICKETS_REACHED';
}

export interface LeisureQuickDrawResponse {
  ok: boolean;
  outcome?: QuickDrawScratchOutcome;
  reason?: 'INVALID_SYMBOLS' | 'INSUFFICIENT_CREDITS';
}

export interface LeisureVoidRaceResponse {
  ok: boolean;
  result?: VoidRaceSimulationResult;
  reason?: 'INVALID_BET' | 'INVALID_RACER' | 'INSUFFICIENT_CREDITS';
}

export function useLeisureActions({
  universeRef,
  scheduleAutoSave,
  setOverlaySnapshot,
  setCockpit,
}: UseLeisureActionsParams) {
  const commitState = useCallback(
    (nextState: UniverseState) => {
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      scheduleAutoSave(nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleSpinSlots = useCallback(
    (stationId: string, betAmount: number): LeisureSlotsActionResponse => {
      const result = spinLeisureSlots(universeRef.current, stationId, betAmount);
      if (!result.ok || !result.outcome) {
        return { ok: false, reason: result.reason };
      }
      commitState(result.state);
      return { ok: true, outcome: result.outcome };
    },
    [universeRef, commitState],
  );

  const handleBuyLotteryTicket = useCallback(
    (
      stationId: string,
      sectorKey: string,
      symbols: LotterySymbolSequence,
    ): LeisureLotteryBuyResponse => {
      const result = buyLotteryTicket(
        universeRef.current,
        stationId,
        sectorKey,
        symbols,
      );
      if (!result.ok || !result.ticket) {
        return { ok: false, reason: result.reason };
      }
      commitState(result.state);
      return { ok: true, ticket: result.ticket };
    },
    [universeRef, commitState],
  );

  const handlePlayQuickDraw = useCallback(
    (
      stationId: string,
      symbols: LotterySymbolSequence,
    ): LeisureQuickDrawResponse => {
      const result = playQuickDrawScratch(
        universeRef.current,
        stationId,
        symbols,
      );
      if (!result.ok || !result.outcome) {
        return { ok: false, reason: result.reason };
      }
      commitState(result.state);
      return { ok: true, outcome: result.outcome };
    },
    [universeRef, commitState],
  );

  const handleRunVoidRace = useCallback(
    (
      station: LeisureStationData,
      racerId: string,
      betAmount: number,
    ): LeisureVoidRaceResponse => {
      const sector = getCurrentSector(universeRef.current);
      const outcome = runVoidRace(
        universeRef.current,
        station,
        racerId,
        betAmount,
        sector,
      );
      if (!outcome.ok || !outcome.result) {
        return { ok: false, reason: outcome.reason };
      }
      commitState(outcome.state);
      return { ok: true, result: outcome.result };
    },
    [universeRef, commitState],
  );

  return {
    handleSpinSlots,
    handleBuyLotteryTicket,
    handlePlayQuickDraw,
    handleRunVoidRace,
  };
}
