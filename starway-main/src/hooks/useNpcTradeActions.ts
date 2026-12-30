import {
  useCallback,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import { spaceAudio } from '../simulation/audio';
import { formatCredits } from '../simulation/engine';
import {
  buyFromFreeTrader,
  sellToFreeTrader,
} from '../simulation/freeTraders';
import {
  buyFromNpcOutpost,
  fulfillNpcEnclaveContract,
  repairShipAtNpcOutpost,
  sellToNpcOutpost,
} from '../simulation/npcFactions';
import {
  buildDefencePlatform,
  repairDefencePlatform,
  repairStationVitals,
  upgradeDefencePlatform,
} from '../simulation/defence';
import { commissionPlayerSystemVessel } from '../simulation/systemFleet';
import type { SystemVesselRole, UniverseState } from '../types/universe';
import { buildCockpitSnapshot, type CockpitSnapshot } from './cockpitSnapshot';

export interface UseNpcTradeActionsParams {
  universeRef: MutableRefObject<UniverseState>;
  setOverlaySnapshot: Dispatch<SetStateAction<UniverseState>>;
  setCockpit: Dispatch<SetStateAction<CockpitSnapshot>>;
  scheduleAutoSave: (state: UniverseState) => void;
}

export function useNpcTradeActions({
  universeRef,
  setOverlaySnapshot,
  setCockpit,
  scheduleAutoSave,
}: UseNpcTradeActionsParams) {
  const [hailedTraderId, setHailedTraderId] = useState<string | null>(null);
  const [freeTraderFeedback, setFreeTraderFeedback] = useState<string | null>(
    null,
  );
  const [hailedNpcFactionId, setHailedNpcFactionId] = useState<string | null>(
    null,
  );
  const [npcOutpostFeedback, setNpcOutpostFeedback] = useState<string | null>(
    null,
  );

  const closeNpcTradeModals = useCallback(() => {
    setHailedTraderId(null);
    setFreeTraderFeedback(null);
    setHailedNpcFactionId(null);
    setNpcOutpostFeedback(null);
  }, []);

  const handleHailFreeTrader = useCallback(
    (traderId: string) => {
      spaceAudio.playUiTick();
      setFreeTraderFeedback(null);
      setOverlaySnapshot(universeRef.current);
      setHailedTraderId(traderId);
    },
    [universeRef, setOverlaySnapshot],
  );

  const handleCloseFreeTrader = useCallback(() => {
    spaceAudio.playUiTick();
    setHailedTraderId(null);
    setFreeTraderFeedback(null);
  }, []);

  const handleBuyFromFreeTrader = useCallback(
    (traderId: string, itemId: string, quantity: number) => {
      const { nextState, result } = buyFromFreeTrader(
        universeRef.current,
        traderId,
        itemId,
        quantity,
      );
      if (!result.success) {
        setFreeTraderFeedback(
          result.reason === 'INSUFFICIENT_CREDITS'
            ? 'Insufficient credits for this purchase.'
            : result.reason === 'CARGO_FULL'
              ? 'Not enough free cargo hold space.'
              : result.reason === 'OUT_OF_RANGE'
                ? 'Trader drifted out of hail range.'
                : 'Item unavailable.',
        );
        return;
      }
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      setFreeTraderFeedback(
        `Purchased ${result.quantity}× ${itemId.replace(/_/g, ' ')} for ${formatCredits(Math.abs(result.creditsDelta))}.`,
      );
      scheduleAutoSave(nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleSellToFreeTrader = useCallback(
    (traderId: string, itemId: string, quantity: number) => {
      const { nextState, result } = sellToFreeTrader(
        universeRef.current,
        traderId,
        itemId,
        quantity,
      );
      if (!result.success) {
        setFreeTraderFeedback('Unable to complete sale.');
        return;
      }
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      setFreeTraderFeedback(
        `Sold ${result.quantity}× ${itemId.replace(/_/g, ' ')} for +${formatCredits(result.creditsDelta)}.`,
      );
      scheduleAutoSave(nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleCommissionSystemVessel = useCallback(
    (role: SystemVesselRole) => {
      const live = universeRef.current;
      const { nextState, vessel } = commissionPlayerSystemVessel(
        live,
        role,
        live.currentGridX,
        live.currentGridY,
      );
      if (!vessel) return;
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      scheduleAutoSave(nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleBuildDefencePlatform = useCallback(
    (slotIndex: number) => {
      const live = universeRef.current;
      const { nextState, platform } = buildDefencePlatform(
        live,
        live.currentGridX,
        live.currentGridY,
        slotIndex,
      );
      if (!platform) return;
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      scheduleAutoSave(nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleUpgradeDefencePlatform = useCallback(
    (platformId: string) => {
      const live = universeRef.current;
      const { nextState, platform } = upgradeDefencePlatform(live, platformId);
      if (!platform) return;
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      scheduleAutoSave(nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleRepairDefencePlatform = useCallback(
    (platformId: string) => {
      const live = universeRef.current;
      const { nextState, platform } = repairDefencePlatform(live, platformId);
      if (!platform) return;
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      scheduleAutoSave(nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleRepairStation = useCallback(() => {
    const live = universeRef.current;
    const { nextState, vitals } = repairStationVitals(
      live,
      live.currentGridX,
      live.currentGridY,
    );
    if (!vitals) return;
    universeRef.current = nextState;
    setOverlaySnapshot(nextState);
    setCockpit(buildCockpitSnapshot(nextState));
    spaceAudio.playUiTick();
    scheduleAutoSave(nextState);
  }, [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave]);

  const handleHailNpcOutpost = useCallback(
    (factionId: string) => {
      spaceAudio.playUiTick();
      setNpcOutpostFeedback(null);
      setOverlaySnapshot(universeRef.current);
      setHailedNpcFactionId(factionId);
    },
    [universeRef, setOverlaySnapshot],
  );

  const handleCloseNpcOutpost = useCallback(() => {
    spaceAudio.playUiTick();
    setHailedNpcFactionId(null);
    setNpcOutpostFeedback(null);
  }, []);

  const handleNpcOutpostRepair = useCallback(
    (factionId: string) => {
      const { nextState, repaired, cost } = repairShipAtNpcOutpost(
        universeRef.current,
        factionId,
      );
      if (!repaired) {
        setNpcOutpostFeedback(
          cost > universeRef.current.credits
            ? 'Insufficient credits for hull repair.'
            : 'Hull is already at full integrity.',
        );
        return;
      }
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      setNpcOutpostFeedback(
        `Hull & shields restored to 100% for ${formatCredits(cost)}.`,
      );
      scheduleAutoSave(nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleBuyFromNpcOutpost = useCallback(
    (factionId: string, itemId: string, quantity: number) => {
      const { nextState, result } = buyFromNpcOutpost(
        universeRef.current,
        factionId,
        itemId,
        quantity,
      );
      if (!result.success) {
        setNpcOutpostFeedback(
          result.reason === 'INSUFFICIENT_CREDITS'
            ? 'Insufficient credits.'
            : result.reason === 'CARGO_FULL'
              ? 'Not enough free cargo hold space.'
              : 'Item unavailable.',
        );
        return;
      }
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      setNpcOutpostFeedback(
        `Purchased ${result.quantity}× ${itemId.replace(/_/g, ' ')} for ${formatCredits(Math.abs(result.creditsDelta))}.`,
      );
      scheduleAutoSave(nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleSellToNpcOutpost = useCallback(
    (factionId: string, itemId: string, quantity: number) => {
      const { nextState, result } = sellToNpcOutpost(
        universeRef.current,
        factionId,
        itemId,
        quantity,
      );
      if (!result.success) {
        setNpcOutpostFeedback('Unable to complete sale.');
        return;
      }
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      setNpcOutpostFeedback(
        `Sold ${result.quantity}× ${itemId.replace(/_/g, ' ')} for +${formatCredits(result.creditsDelta)}.`,
      );
      scheduleAutoSave(nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  const handleFulfillNpcContract = useCallback(
    (factionId: string, contractId: string) => {
      const { nextState, result } = fulfillNpcEnclaveContract(
        universeRef.current,
        factionId,
        contractId,
      );
      if (!result.success) {
        setNpcOutpostFeedback(
          result.reason === 'INSUFFICIENT_CARGO'
            ? 'Insufficient cargo in active ship hold.'
            : result.reason === 'HOSTILE'
              ? 'Docking services revoked due to Hostile standing.'
              : 'Unable to fulfill requisition.',
        );
        return;
      }
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setCockpit(buildCockpitSnapshot(nextState));
      spaceAudio.playUiTick();
      setNpcOutpostFeedback(
        `Delivered! +${formatCredits(result.creditsDelta)} · +${result.standingDelta} Standing.`,
      );
      scheduleAutoSave(nextState);
    },
    [universeRef, setOverlaySnapshot, setCockpit, scheduleAutoSave],
  );

  return {
    hailedTraderId,
    freeTraderFeedback,
    hailedNpcFactionId,
    npcOutpostFeedback,
    closeNpcTradeModals,
    handleHailFreeTrader,
    handleCloseFreeTrader,
    handleBuyFromFreeTrader,
    handleSellToFreeTrader,
    handleCommissionSystemVessel,
    handleBuildDefencePlatform,
    handleUpgradeDefencePlatform,
    handleRepairDefencePlatform,
    handleRepairStation,
    handleHailNpcOutpost,
    handleCloseNpcOutpost,
    handleNpcOutpostRepair,
    handleBuyFromNpcOutpost,
    handleSellToNpcOutpost,
    handleFulfillNpcContract,
  };
}
