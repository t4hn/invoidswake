import { useCallback, useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  adminAdvanceWorldTime,
  adminApplyTestDamage,
  adminClearActiveCargo,
  adminClearWarehouse,
  adminCompleteActiveContracts,
  adminCompleteAllJobs,
  adminFindAndTeleportToArchetype,
  adminFullRestoreShip,
  adminGrantCredits,
  adminGrantCommanderXp,
  adminGrantFarmingXp,
  adminLevelUpCommander,
  adminMaxAllStationDecks,
  adminMaxFarmingLevel,
  adminRevealHexRadius,
  adminSetGodMode,
  adminSetTimeScale,
  adminSpawnFaunaNearShip,
  adminSpawnInventoryItem,
  adminSpawnRaiderFleetNearShip,
  adminSpawnSalvageNearShip,
  adminSpawnSystemVessel,
  adminStockWarehouse,
  adminTeleportHomeDocked,
  adminTeleportToSector,
  adminUnlockAllHulls,
  adminUnlockAllLogbook,
  type AdminArchetypeQuery,
  type AdminFaunaSpawnChoice,
  type AdminRaiderFleetChoice,
  type AdminSpawnItemDestination,
} from '../simulation/admin';
import { spaceAudio } from '../simulation/audio';
import { spawnDebugBioNearShip } from '../simulation/ecology';
import { getCurrentSector } from '../simulation/engine';
import { loadDebugSampleCargo } from '../simulation/inventory';
import { spawnDebugPhenomenaNearShip } from '../simulation/phenomena';
import type {
  NavigationWaypoint,
  SalvageHazardKind,
  SalvagePoiKind,
  SystemVesselRole,
  UniverseState,
} from '../types/universe';
import { buildCockpitSnapshot, type CockpitSnapshot } from './cockpitSnapshot';
import type { ToastMessage } from './useToast';

export interface UseAdminActionsParams {
  screen: 'TITLE_MENU' | 'TRANSITIONING' | 'PLAYING';
  universeRef: MutableRefObject<UniverseState>;
  setOverlaySnapshot: Dispatch<SetStateAction<UniverseState>>;
  setActiveWaypoint: Dispatch<SetStateAction<NavigationWaypoint | null>>;
  setCockpit: Dispatch<SetStateAction<CockpitSnapshot>>;
  setDrawerOpen: Dispatch<SetStateAction<boolean>>;
  setAdminConsoleOpen: Dispatch<SetStateAction<boolean>>;
  scheduleAutoSave: (state: UniverseState) => void;
  showToast: (payload: ToastMessage, durationMs?: number) => void;
}

export function useAdminActions({
  screen,
  universeRef,
  setOverlaySnapshot,
  setActiveWaypoint,
  setCockpit,
  setDrawerOpen,
  setAdminConsoleOpen,
  scheduleAutoSave,
  showToast,
}: UseAdminActionsParams) {
  const handleDebugSpawnBioNearShip = useCallback(() => {
    const current = universeRef.current;
    const sector = getCurrentSector(current);
    const nextEcology = spawnDebugBioNearShip(
      current.ecology,
      sector,
      current.ship,
      current.worldTime,
    );
    const updated: UniverseState = {
      ...current,
      ecology: nextEcology,
    };
    universeRef.current = updated;
    setOverlaySnapshot(updated);
    setDrawerOpen(false);
    spaceAudio.playBioSighting();
    showToast(
      {
        title: 'DEBUG BIO SPAWN · 4 SPECIES NEARBY',
        subtitle: 'Leviathan NW · Mantas NE · Swarmers SE · Jellies SW',
        tone: 'info',
      },
      3000,
    );
  }, [universeRef, setOverlaySnapshot, setDrawerOpen, showToast]);

  const handleDebugSpawnPhenomenaNearShip = useCallback(() => {
    const { nextState, spawnedLabel } = spawnDebugPhenomenaNearShip(
      universeRef.current,
    );
    universeRef.current = nextState;
    setOverlaySnapshot(nextState);
    setDrawerOpen(false);
    spaceAudio.playPhenomenonSighting();
    showToast(
      {
        title: `DEBUG PREVIEW · ${spawnedLabel.toUpperCase()}`,
        subtitle:
          'Tap again in Options to cycle · Open System Map to lock comet',
        tone: 'info',
      },
      3200,
    );
  }, [universeRef, setOverlaySnapshot, setDrawerOpen, showToast]);

  const handleDebugLoadSampleCargo = useCallback(() => {
    const { nextState, addedUnits, slotsUsed, maxSlots } = loadDebugSampleCargo(
      universeRef.current,
    );
    universeRef.current = nextState;
    setOverlaySnapshot(nextState);
    setDrawerOpen(false);
    if (addedUnits > 0) {
      spaceAudio.playCargoTransfer();
      scheduleAutoSave(nextState);
      showToast(
        {
          title: `SAMPLE CARGO LOADED · +${addedUnits} UNITS`,
          subtitle: `Hold now at ${slotsUsed} / ${maxSlots} bays · Open Cargo or dock to offload`,
          tone: 'info',
        },
        3000,
      );
    } else {
      spaceAudio.playUiTick();
      showToast(
        {
          title: 'CARGO HOLD AT CAPACITY',
          subtitle: `All ${slotsUsed} / ${maxSlots} bays occupied · Jettison or offload at Outpost`,
          tone: 'warning',
        },
        2600,
      );
    }
  }, [
    universeRef,
    setOverlaySnapshot,
    setDrawerOpen,
    scheduleAutoSave,
    showToast,
  ]);

  const applyAdminState = useCallback(
    (
      nextState: UniverseState,
      toastTitle: string,
      toastSubtitle: string,
      opts?: {
        persist?: boolean;
        closeConsole?: boolean;
        tone?: 'info' | 'warning';
      },
    ) => {
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      setActiveWaypoint(nextState.activeWaypoint);
      setCockpit(buildCockpitSnapshot(nextState));
      if (opts?.persist !== false) {
        scheduleAutoSave(nextState);
      }
      if (opts?.closeConsole) {
        setAdminConsoleOpen(false);
      }
      spaceAudio.playUiTick();
      showToast(
        {
          title: toastTitle,
          subtitle: toastSubtitle,
          tone: opts?.tone ?? 'info',
        },
        2600,
      );
    },
    [
      universeRef,
      setOverlaySnapshot,
      setActiveWaypoint,
      setCockpit,
      setAdminConsoleOpen,
      scheduleAutoSave,
      showToast,
    ],
  );

  const handleOpenAdminConsole = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setOverlaySnapshot(universeRef.current);
    setAdminConsoleOpen(true);
  }, [universeRef, setDrawerOpen, setOverlaySnapshot, setAdminConsoleOpen]);

  // Global F9 / Backquote (~) hotkey to toggle the Admin Console while playing
  useEffect(() => {
    if (screen !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'F9' || e.code === 'Backquote') {
        e.preventDefault();
        setOverlaySnapshot(universeRef.current);
        setAdminConsoleOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, universeRef, setOverlaySnapshot, setAdminConsoleOpen]);

  const handleAdminGrantCredits = useCallback(
    (delta: number) => {
      const next = adminGrantCredits(universeRef.current, delta);
      applyAdminState(
        next,
        `ADMIN · +${delta.toLocaleString()} CR`,
        `Wallet balance: ${next.credits.toLocaleString()} CR`,
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminStockWarehouse = useCallback(
    (qtyPerItem: number) => {
      const next = adminStockWarehouse(universeRef.current, qtyPerItem);
      applyAdminState(
        next,
        `ADMIN · WAREHOUSE STOCKED`,
        `Added +${qtyPerItem} of every raw, refined & salvage item`,
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminClearActiveCargo = useCallback(() => {
    const next = adminClearActiveCargo(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · CARGO CLEARED',
      'Active ship cargo bay emptied',
    );
  }, [universeRef, applyAdminState]);

  const handleAdminClearWarehouse = useCallback(() => {
    const next = adminClearWarehouse(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · WAREHOUSE CLEARED',
      'Outpost warehouse emptied',
    );
  }, [universeRef, applyAdminState]);

  const handleAdminCompleteAllJobs = useCallback(() => {
    const next = adminCompleteAllJobs(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · ALL JOBS COMPLETED',
      'Refinery, Shipyard, Station Builds, Hydroponics & Observatory finished',
    );
  }, [universeRef, applyAdminState]);

  const handleAdminAdvanceWorldTime = useCallback(
    (seconds: number) => {
      const next = adminAdvanceWorldTime(universeRef.current, seconds);
      applyAdminState(
        next,
        `ADMIN · +${seconds}s WORLD TIME`,
        `World clock now at ${next.worldTime.toFixed(1)}s`,
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminSetTimeScale = useCallback(
    (scale: number) => {
      const next = adminSetTimeScale(universeRef.current, scale);
      applyAdminState(
        next,
        `ADMIN · TIME SCALE ${scale}×`,
        scale > 1
          ? 'Simulation running in fast-forward (runtime only)'
          : 'Simulation restored to 1× normal speed',
        { persist: false },
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminTeleportToSector = useCallback(
    (q: number, r: number) => {
      const res = adminTeleportToSector(universeRef.current, q, r);
      applyAdminState(
        res.nextState,
        `ADMIN JUMP · ${res.sector.name.toUpperCase()}`,
        `Sector (${q}, ${r}) · ${res.sector.archetype}`,
        { closeConsole: true },
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminFindAndTeleportArchetype = useCallback(
    (query: AdminArchetypeQuery) => {
      const res = adminFindAndTeleportToArchetype(universeRef.current, query);
      if (!res.found) {
        showToast(
          {
            title: `ADMIN · NO ${query} FOUND`,
            subtitle: 'No matching sector within 24 hex rings',
            tone: 'warning',
          },
          2600,
        );
        return;
      }
      applyAdminState(
        res.nextState,
        `ADMIN JUMP · ${res.sector.name.toUpperCase()}`,
        `Matched ${query} (${res.hops} hops away) at (${res.sector.gridX}, ${res.sector.gridY})`,
        { closeConsole: true },
      );
    },
    [universeRef, applyAdminState, showToast],
  );

  const handleAdminTeleportHomeDocked = useCallback(() => {
    const next = adminTeleportHomeDocked(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · DOCKED AT HOME BASE',
      next.ship.dockedStationName ?? 'Frontier Outpost',
      { closeConsole: true },
    );
  }, [universeRef, applyAdminState]);

  const handleAdminRevealHexRadius = useCallback(
    (radius: number) => {
      const next = adminRevealHexRadius(universeRef.current, radius);
      applyAdminState(
        next,
        `ADMIN · REVEALED ${radius}-HEX RADIUS`,
        'Open Galactic Star Chart to inspect scanned sectors',
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminSpawnSalvage = useCallback(
    (poiKind: SalvagePoiKind, hazardKind: SalvageHazardKind) => {
      const next = adminSpawnSalvageNearShip(
        universeRef.current,
        poiKind,
        hazardKind,
      );
      applyAdminState(
        next,
        `ADMIN · SPAWNED ${hazardKind}`,
        `${poiKind} placed 260u ahead of ship`,
        { closeConsole: true },
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminSpawnSystemVessel = useCallback(
    (role: SystemVesselRole) => {
      const next = adminSpawnSystemVessel(universeRef.current, role);
      applyAdminState(
        next,
        `ADMIN · SPAWNED ${role}`,
        `Autonomous ${role.toLowerCase()} deployed ahead of ship`,
        { closeConsole: true },
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminApplyTestDamage = useCallback(
    (fraction: number) => {
      const next = adminApplyTestDamage(universeRef.current, fraction);
      applyAdminState(
        next,
        'ADMIN · TEST HULL DAMAGE',
        `Hull now ${Math.round(next.ship.hull)} / ${Math.round(next.ship.maxHull)}`,
        { tone: 'warning' },
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminFullRestoreShip = useCallback(() => {
    const next = adminFullRestoreShip(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · SHIP RESTORED',
      'Hull & Shields at 100%, thermal heat cleared',
    );
  }, [universeRef, applyAdminState]);

  const handleAdminSetGodMode = useCallback(
    (enabled: boolean) => {
      const next = adminSetGodMode(universeRef.current, enabled);
      applyAdminState(
        next,
        `ADMIN · GOD MODE ${enabled ? 'ENABLED' : 'DISABLED'}`,
        enabled
          ? 'Ship is immune to all damage (runtime only)'
          : 'Normal damage rules restored',
        { persist: false },
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminUnlockAllHulls = useCallback(() => {
    const next = adminUnlockAllHulls(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · ALL HULLS UNLOCKED',
      `Hangar now holds ${next.hangarShips.length} vessels`,
    );
  }, [universeRef, applyAdminState]);

  const handleAdminMaxAllStationDecks = useCallback(() => {
    const next = adminMaxAllStationDecks(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · ALL STATION DECKS MK III',
      'Every Home Outpost deck unlocked and maxed',
    );
  }, [universeRef, applyAdminState]);

  const handleAdminCompleteActiveContracts = useCallback(() => {
    const next = adminCompleteActiveContracts(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · CONTRACTS COMPLETED',
      'Claim payouts at the Outpost Command Bridge',
    );
  }, [universeRef, applyAdminState]);

  const handleAdminUnlockAllLogbook = useCallback(() => {
    const next = adminUnlockAllLogbook(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · LOGBOOK UNLOCKED',
      'All Field Guide entries cataloged',
    );
  }, [universeRef, applyAdminState]);

  const handleAdminGrantFarmingXp = useCallback(
    (deltaXp: number) => {
      const next = adminGrantFarmingXp(universeRef.current, deltaXp);
      applyAdminState(
        next,
        `ADMIN · +${deltaXp} FARMING XP`,
        `Hydroponics XP now ${next.hydroponicsState.farmingXp.toLocaleString()}`,
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminMaxFarmingLevel = useCallback(() => {
    const next = adminMaxFarmingLevel(universeRef.current);
    applyAdminState(
      next,
      'ADMIN · FARMING MASTERY LV 10',
      'Maximum Hydroponics Rare/Golden odds & double-harvest perk active',
    );
  }, [universeRef, applyAdminState]);

  const handleAdminGrantCommanderXp = useCallback(
    (deltaXp: number) => {
      const next = adminGrantCommanderXp(universeRef.current, deltaXp);
      applyAdminState(
        next,
        `ADMIN · +${deltaXp.toLocaleString()} COMMANDER XP`,
        `Total XP now ${(next.progression?.totalXp ?? 0).toLocaleString()}`,
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminLevelUpCommander = useCallback(() => {
    const prevXp = universeRef.current.progression?.totalXp ?? 0;
    const next = adminLevelUpCommander(universeRef.current);
    if ((next.progression?.totalXp ?? 0) === prevXp) {
      applyAdminState(
        next,
        'ADMIN · MAX COMMANDER LEVEL',
        'Commander is already at the highest level',
        { persist: false },
      );
      return;
    }
    applyAdminState(
      next,
      'ADMIN · COMMANDER LEVEL UP',
      `Total XP now ${(next.progression?.totalXp ?? 0).toLocaleString()}`,
    );
  }, [universeRef, applyAdminState]);

  const handleAdminSpawnFaunaNearShip = useCallback(
    (choice: AdminFaunaSpawnChoice) => {
      const next = adminSpawnFaunaNearShip(universeRef.current, choice);
      const label =
        choice === 'ALL'
          ? '3 FAUNA SPAWNED NEAR SHIP'
          : `${choice.replace('_', ' ')} SPAWNED`;
      applyAdminState(
        next,
        `ADMIN · ${label}`,
        'Aggressive VOID_FAUNA deployed ahead of bow',
        { persist: false, closeConsole: true, tone: 'warning' },
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminSpawnRaiderFleetNearShip = useCallback(
    (choice: AdminRaiderFleetChoice) => {
      const next = adminSpawnRaiderFleetNearShip(universeRef.current, choice);
      applyAdminState(
        next,
        `ADMIN · ${choice.replace('_', ' ')}`,
        'Frontier Raider fleet deployed ahead of bow',
        { persist: false, closeConsole: true, tone: 'warning' },
      );
    },
    [universeRef, applyAdminState],
  );

  const handleAdminSpawnItem = useCallback(
    (
      itemId: string,
      quantity: number,
      destination: AdminSpawnItemDestination,
    ) => {
      const res = adminSpawnInventoryItem(
        universeRef.current,
        itemId,
        quantity,
        destination,
      );
      if (res.added <= 0) {
        showToast(
          {
            title: 'ADMIN · CANNOT SPAWN ITEM',
            subtitle:
              destination === 'CARGO'
                ? 'Active ship cargo hold is full.'
                : 'Invalid item or quantity.',
            tone: 'warning',
          },
          2600,
        );
        return;
      }
      applyAdminState(
        res.nextState,
        `ADMIN · +${res.added} ${res.itemName.toUpperCase()}`,
        destination === 'WAREHOUSE'
          ? 'Added to Station Warehouse'
          : 'Loaded into active ship cargo hold',
      );
    },
    [universeRef, applyAdminState, showToast],
  );

  return {
    handleDebugSpawnBioNearShip,
    handleDebugSpawnPhenomenaNearShip,
    handleDebugLoadSampleCargo,
    handleOpenAdminConsole,
    handleAdminGrantCredits,
    handleAdminStockWarehouse,
    handleAdminSpawnItem,
    handleAdminClearActiveCargo,
    handleAdminClearWarehouse,
    handleAdminCompleteAllJobs,
    handleAdminAdvanceWorldTime,
    handleAdminSetTimeScale,
    handleAdminTeleportToSector,
    handleAdminFindAndTeleportArchetype,
    handleAdminTeleportHomeDocked,
    handleAdminRevealHexRadius,
    handleAdminSpawnSalvage,
    handleAdminSpawnSystemVessel,
    handleAdminSpawnFaunaNearShip,
    handleAdminSpawnRaiderFleetNearShip,
    handleAdminApplyTestDamage,
    handleAdminFullRestoreShip,
    handleAdminSetGodMode,
    handleAdminUnlockAllHulls,
    handleAdminMaxAllStationDecks,
    handleAdminCompleteActiveContracts,
    handleAdminUnlockAllLogbook,
    handleAdminGrantFarmingXp,
    handleAdminMaxFarmingLevel,
    handleAdminGrantCommanderXp,
    handleAdminLevelUpCommander,
  };
}
