import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  Flame,
  GripVertical,
  Lock,
  Package,
  Rocket,
  RotateCcw,
  Wrench,
} from 'lucide-react';
import { StationDeckLevelId, UniverseState } from '../../types/universe';
import {
  formatCredits,
  MAX_ACTIVE_CONTRACTS,
} from '../../simulation/contracts';
import { calculateHullRepairCost } from '../../simulation/health';
import {
  getShipCargoCapacity,
  getShipTotalUnits,
} from '../../simulation/inventory';
import {
  formatRefineryDuration,
  getMaxRefinableBatches,
  getRefineryJobTotalRemainingSeconds,
  REFINERY_RECIPES,
} from '../../simulation/refinery';
import {
  getActiveOwnedShip,
  getEffectiveShipSpec,
  getShipSpec,
} from '../../simulation/ships';
import {
  countBuildableShipBlueprints,
  getShipyardJobRemainingSeconds,
} from '../../simulation/shipyard';
import {
  DEFAULT_STATION_DECK_ORDER,
  formatStationDeckCode,
  isDefaultStationDeckOrder,
  LOCKED_TOP_STATION_DECK,
  moveStationDeckByDelta,
  reorderStationDeck,
  sanitizeStationDeckOrder,
} from '../../simulation/stationLayout';
import {
  countAffordableUpgrades,
  getMaxPossibleUpgradeTiers,
  getTotalInstalledUpgradeTiers,
} from '../../simulation/upgrades';

export type StationDeckId = 'HUB' | StationDeckLevelId;

export interface StationHubViewProps {
  state: UniverseState;
  stationLabel: string;
  deckOrder: readonly StationDeckLevelId[];
  onSelectDeck: (deck: StationDeckLevelId) => void;
  onChangeDeckOrder: (nextOrder: StationDeckLevelId[]) => void;
}

interface DeckCardDescriptor {
  id: StationDeckLevelId;
  title: string;
  subtitle: string;
  description: string;
  accentBorder: string;
  accentBg: string;
  accentText: string;
  iconBg: string;
  icon: React.ComponentType<{ className?: string }>;
  badges: Array<{
    label: string;
    tone: 'neutral' | 'sky' | 'amber' | 'emerald' | 'rose' | 'purple';
  }>;
}

interface DropIndicatorState {
  targetDeckId: StationDeckLevelId;
  placement: 'before' | 'after';
}

function getBadgeClass(
  tone: DeckCardDescriptor['badges'][number]['tone'],
): string {
  switch (tone) {
    case 'sky':
      return 'border-sky-500/40 bg-sky-950/55 text-sky-200';
    case 'amber':
      return 'border-amber-500/45 bg-amber-950/55 text-amber-200';
    case 'emerald':
      return 'border-emerald-500/45 bg-emerald-950/55 text-emerald-200';
    case 'rose':
      return 'border-rose-500/50 bg-rose-950/60 text-rose-200';
    case 'purple':
      return 'border-purple-500/45 bg-purple-950/55 text-purple-200';
    default:
      return 'border-slate-700/80 bg-ui-inset text-slate-300';
  }
}

export const StationHubView: React.FC<StationHubViewProps> = ({
  state,
  stationLabel,
  deckOrder,
  onSelectDeck,
  onChangeDeckOrder,
}) => {
  const orderedIds = useMemo(
    () => sanitizeStationDeckOrder(deckOrder),
    [deckOrder],
  );
  const isCustomOrder = !isDefaultStationDeckOrder(orderedIds);

  const [draggingDeckId, setDraggingDeckId] =
    useState<StationDeckLevelId | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicatorState | null>(
    null,
  );
  const rowRefs = useRef<Partial<Record<StationDeckLevelId, HTMLDivElement | null>>>(
    {},
  );
  const touchDragRef = useRef<{
    pointerId: number;
    deckId: StationDeckLevelId;
  } | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);

  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const activeSpec = getEffectiveShipSpec(activeShip);
  const repairQuote = calculateHullRepairCost(activeShip);
  const hullPct = Math.round(
    (Math.min(activeSpec.maxHull, activeShip.currentHull) /
      Math.max(1, activeSpec.maxHull)) *
      100,
  );
  const damagedShipsCount = state.hangarShips.filter(
    (s) => calculateHullRepairCost(s).missingHull > 0,
  ).length;
  const installedTiers = getTotalInstalledUpgradeTiers(activeShip);
  const maxTiers = getMaxPossibleUpgradeTiers();
  const affordableUpgradesCount = countAffordableUpgrades(state, activeShip.id);

  const craftableRecipesCount = REFINERY_RECIPES.filter(
    (r) => getMaxRefinableBatches(state, r) > 0,
  ).length;
  const buildableBlueprintsCount = countBuildableShipBlueprints(state);
  const activeShipyardJobsCount = state.shipyardJobs.length;
  const firstShipyardJob = state.shipyardJobs[0] ?? null;
  const activeRefineryJobsCount = state.refineryJobs.length;
  const maxRefineryRemainingSec = state.refineryJobs.reduce(
    (maxSec, job) =>
      Math.max(maxSec, getRefineryJobTotalRemainingSeconds(job)),
    0,
  );

  const usedSlots = activeShip.cargo.length;
  const maxSlots = getShipCargoCapacity(activeShip);
  const shipUnits = getShipTotalUnits(activeShip);
  const warehouseUnits = Object.values(state.outpostWarehouse).reduce(
    (sum, qty) => sum + (qty > 0 ? qty : 0),
    0,
  );
  const warehouseKinds = Object.values(state.outpostWarehouse).filter(
    (qty) => qty > 0,
  ).length;
  const activeContractsCount = state.activeContracts.length;
  const readyContractsCount = state.activeContracts.filter(
    (c) => c.status === 'COMPLETED',
  ).length;
  const unresolvedLeadsCount = state.salvageLeads.filter(
    (l) => !l.resolved,
  ).length;

  const deckDescriptors: Record<StationDeckLevelId, DeckCardDescriptor> = {
    BRIDGE: {
      id: 'BRIDGE',
      title: 'Command Bridge',
      subtitle: 'Survey Contracts, Credits & Distress Signals',
      description:
        'Accept tiered frontier survey contracts for Credits and plot multi-hop routes to decoded derelict distress signals.',
      accentBorder:
        readyContractsCount > 0
          ? 'border-emerald-400/55 hover:border-emerald-300/80'
          : 'border-sky-500/35 hover:border-sky-400/65',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-sky-300',
      iconBg: 'border-sky-500/35 bg-sky-950/50 text-sky-300',
      icon: Compass,
      badges: [
        {
          label: formatCredits(state.credits),
          tone: 'amber',
        },
        ...(readyContractsCount > 0
          ? [
              {
                label: `${readyContractsCount} Contract${readyContractsCount === 1 ? '' : 's'} Ready to Claim`,
                tone: 'emerald' as const,
              },
            ]
          : [
              {
                label: `Contracts ${activeContractsCount}/${MAX_ACTIVE_CONTRACTS}`,
                tone: activeContractsCount > 0 ? ('sky' as const) : ('neutral' as const),
              },
            ]),
        ...(unresolvedLeadsCount > 0
          ? [
              {
                label: `${unresolvedLeadsCount} Distress Lead${unresolvedLeadsCount === 1 ? '' : 's'}`,
                tone: 'purple' as const,
              },
            ]
          : []),
      ],
    },
    SHIPYARD: {
      id: 'SHIPYARD',
      title: 'Shipyard Hangar',
      subtitle: 'Fleet Roster, Boarding & Hull Construction',
      description:
        'Board berthed vessels, rename callsigns, and assemble new exploration and industrial hulls from refined components.',
      accentBorder: 'border-amber-500/35 hover:border-amber-400/70',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-amber-300',
      iconBg: 'border-amber-500/40 bg-amber-950/50 text-amber-300',
      icon: Rocket,
      badges: [
        { label: `Active: ${activeShip.customName}`, tone: 'amber' },
        {
          label: `${state.hangarShips.length} Vessel${state.hangarShips.length === 1 ? '' : 's'} Berthed`,
          tone: 'neutral',
        },
        ...(firstShipyardJob
          ? [
              {
                label: `Building ${getShipSpec(firstShipyardJob.hullType).modelName}${activeShipyardJobsCount > 1 ? ` +${activeShipyardJobsCount - 1}` : ''} · ${formatRefineryDuration(getShipyardJobRemainingSeconds(firstShipyardJob))} left`,
                tone: 'amber' as const,
              },
            ]
          : []),
        ...(buildableBlueprintsCount > 0
          ? [
              {
                label: `${buildableBlueprintsCount} Blueprint${buildableBlueprintsCount === 1 ? '' : 's'} Ready`,
                tone: 'emerald' as const,
              },
            ]
          : []),
      ],
    },
    REPAIR_UPGRADE: {
      id: 'REPAIR_UPGRADE',
      title: 'Repair & Upgrade Bay',
      subtitle: 'Hull Restoration & Subsystem Outfitting',
      description:
        'Patch structural damage with ores and install Mk I–III hull, shield, thruster, cargo, sensor, and mining upgrades.',
      accentBorder:
        repairQuote.missingHull > 0
          ? 'border-rose-500/50 hover:border-rose-400/80'
          : 'border-emerald-500/35 hover:border-emerald-400/70',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText:
        repairQuote.missingHull > 0 ? 'text-rose-300' : 'text-emerald-300',
      iconBg:
        repairQuote.missingHull > 0
          ? 'border-rose-500/45 bg-rose-950/55 text-rose-300'
          : 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300',
      icon: Wrench,
      badges: [
        repairQuote.missingHull > 0
          ? { label: `Hull ${hullPct}% · Repair Needed`, tone: 'rose' }
          : { label: `Hull ${hullPct}% · Nominal`, tone: 'emerald' },
        {
          label: `Upgrades ${installedTiers}/${maxTiers}`,
          tone: installedTiers > 0 ? 'sky' : 'neutral',
        },
        ...(affordableUpgradesCount > 0
          ? [
              {
                label: `${affordableUpgradesCount} Ready to Install`,
                tone: 'emerald' as const,
              },
            ]
          : []),
        ...(damagedShipsCount > 1
          ? [
              {
                label: `${damagedShipsCount} Ships Damaged`,
                tone: 'amber' as const,
              },
            ]
          : []),
      ],
    },
    REFINERY: {
      id: 'REFINERY',
      title: 'Refinery & Processing',
      subtitle: 'Ore Smelting & Exotic Synthesis',
      description:
        'Feed raw ores, ices, gases, exotics, and xenobiology specimens into industrial smelters to produce upgrade components.',
      accentBorder: 'border-orange-500/35 hover:border-orange-400/70',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-orange-300',
      iconBg: 'border-orange-500/40 bg-orange-950/50 text-orange-300',
      icon: Flame,
      badges: [
        ...(activeRefineryJobsCount > 0
          ? [
              {
                label: `Processing ${activeRefineryJobsCount} · ${formatRefineryDuration(maxRefineryRemainingSec)} left`,
                tone: 'amber' as const,
              },
            ]
          : []),
        craftableRecipesCount > 0
          ? {
              label: `${craftableRecipesCount} Recipe${craftableRecipesCount === 1 ? '' : 's'} Ready`,
              tone: 'emerald',
            }
          : { label: 'Feed Raw Materials to Refine', tone: 'neutral' },
        {
          label: `${REFINERY_RECIPES.length} Schematics`,
          tone: 'neutral',
        },
      ],
    },
    STORAGE: {
      id: 'STORAGE',
      title: 'Storage Bays',
      subtitle: 'Ship Cargo Hold ↔ Station Warehouse',
      description:
        'Offload harvested ores and specimens into unlimited station vaults or load refined components and supplies aboard.',
      accentBorder: 'border-teal-500/35 hover:border-teal-400/70',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-teal-300',
      iconBg: 'border-teal-500/40 bg-teal-950/50 text-teal-300',
      icon: Package,
      badges: [
        {
          label: `Ship Hold ${usedSlots}/${maxSlots} (${shipUnits} u)`,
          tone: usedSlots >= maxSlots ? 'amber' : 'sky',
        },
        {
          label: `Warehouse ${warehouseUnits.toLocaleString('en-US')} u (${warehouseKinds} types)`,
          tone: 'neutral',
        },
      ],
    },
  };

  const commitDrop = (
    sourceDeckId: StationDeckLevelId,
    overDeckId: StationDeckLevelId,
    placement: 'before' | 'after',
  ) => {
    if (sourceDeckId === LOCKED_TOP_STATION_DECK) return;
    const fromIdx = orderedIds.indexOf(sourceDeckId);
    const overIdx = orderedIds.indexOf(overDeckId);
    if (fromIdx < 1 || overIdx < 0) return;

    const rawSlot =
      overDeckId === LOCKED_TOP_STATION_DECK
        ? 1
        : placement === 'before'
          ? overIdx
          : overIdx + 1;
    const targetIndex = fromIdx < rawSlot ? rawSlot - 1 : rawSlot;
    const nextOrder = reorderStationDeck(orderedIds, sourceDeckId, targetIndex);
    const changed = nextOrder.some((id, idx) => id !== orderedIds[idx]);
    if (changed) {
      onChangeDeckOrder(nextOrder);
    }
  };

  const handleDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    deckId: StationDeckLevelId,
  ) => {
    if (deckId === LOCKED_TOP_STATION_DECK) {
      e.preventDefault();
      return;
    }
    setDraggingDeckId(deckId);
    setDropIndicator(null);
    suppressNextClickRef.current = true;
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', deckId);
    } catch {
      // Ignore restricted dataTransfer environments
    }
  };

  const handleDragOver = (
    e: React.DragEvent<HTMLDivElement>,
    overDeckId: StationDeckLevelId,
  ) => {
    if (!draggingDeckId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    if (overDeckId === draggingDeckId) {
      setDropIndicator(null);
      return;
    }

    if (overDeckId === LOCKED_TOP_STATION_DECK) {
      setDropIndicator({ targetDeckId: overDeckId, placement: 'after' });
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const midpoint = rect.top + rect.height / 2;
    const placement: 'before' | 'after' =
      e.clientY < midpoint ? 'before' : 'after';
    setDropIndicator((prev) =>
      prev?.targetDeckId === overDeckId && prev.placement === placement
        ? prev
        : { targetDeckId: overDeckId, placement },
    );
  };

  const handleDrop = (
    e: React.DragEvent<HTMLDivElement>,
    overDeckId: StationDeckLevelId,
  ) => {
    e.preventDefault();
    const sourceId =
      draggingDeckId ??
      (e.dataTransfer.getData('text/plain') as StationDeckLevelId | '');
    if (sourceId && sourceId !== LOCKED_TOP_STATION_DECK) {
      const placement: 'before' | 'after' =
        overDeckId === LOCKED_TOP_STATION_DECK
          ? 'after'
          : dropIndicator?.targetDeckId === overDeckId
            ? dropIndicator.placement
            : 'after';
      commitDrop(sourceId, overDeckId, placement);
    }
    setDraggingDeckId(null);
    setDropIndicator(null);
    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 60);
  };

  const handleDragEnd = () => {
    setDraggingDeckId(null);
    setDropIndicator(null);
    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 60);
  };

  // Touch / pen drag support via grip handle so mobile players can drag smoothly
  const handleGripPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    deckId: StationDeckLevelId,
  ) => {
    if (deckId === LOCKED_TOP_STATION_DECK) return;
    if (e.pointerType === 'mouse') return; // Desktop mouse uses native HTML5 DnD on card + handle
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    touchDragRef.current = { pointerId: e.pointerId, deckId };
    suppressNextClickRef.current = true;
    setDraggingDeckId(deckId);
  };

  const handleGripPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const activeTouch = touchDragRef.current;
    if (!activeTouch || activeTouch.pointerId !== e.pointerId) return;
    e.preventDefault();

    const currentIdx = orderedIds.indexOf(activeTouch.deckId);
    if (currentIdx < 1) return;

    let desiredIdx = currentIdx;
    for (let i = 1; i < orderedIds.length; i++) {
      const id = orderedIds[i];
      const el = rowRefs.current[id];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (i < currentIdx && e.clientY < midY) {
        desiredIdx = i;
        break;
      }
      if (i > currentIdx && e.clientY > midY) {
        desiredIdx = i;
      }
    }

    if (desiredIdx !== currentIdx) {
      const nextOrder = reorderStationDeck(
        orderedIds,
        activeTouch.deckId,
        desiredIdx,
      );
      onChangeDeckOrder(nextOrder);
    }
  };

  const handleGripPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const activeTouch = touchDragRef.current;
    if (!activeTouch || activeTouch.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    touchDragRef.current = null;
    setDraggingDeckId(null);
    setDropIndicator(null);
    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 80);
  };

  const handleMoveDelta = (
    e: React.MouseEvent,
    deckId: StationDeckLevelId,
    delta: -1 | 1,
  ) => {
    e.stopPropagation();
    const nextOrder = moveStationDeckByDelta(orderedIds, deckId, delta);
    const changed = nextOrder.some((id, idx) => id !== orderedIds[idx]);
    if (changed) {
      onChangeDeckOrder(nextOrder);
    }
  };

  return (
    <div className="space-y-4">
      {/* Station Directory Intro Banner */}
      <div className="rounded-xl border border-slate-800/90 bg-ui-band/75 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-amber-300/90">
            Orbital Deck Directory · {stationLabel}
          </div>
          <p className="text-xs text-slate-300 mt-0.5">
            Select a deck to enter, or drag &amp; drop decks 02–05 to customize
            your station layout. Command Bridge stays locked to Deck 01.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isCustomOrder && (
            <button
              type="button"
              onClick={() => onChangeDeckOrder([...DEFAULT_STATION_DECK_ORDER])}
              className="px-2.5 py-1 rounded-lg border border-slate-700/85 bg-ui-card hover:bg-ui-hover text-slate-300 hover:text-slate-100 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Order
            </button>
          )}
          {!state.ship.isDocked && (
            <span className="px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-950/45 font-mono text-[10px] uppercase tracking-wider text-amber-200">
              Read-Only · Dock to Modify
            </span>
          )}
        </div>
      </div>

      {/* Vertical Elevator / Deck Stack */}
      <div className="relative pl-5 sm:pl-7 space-y-3">
        {/* Vertical station spine conduit */}
        <div
          aria-hidden="true"
          className="absolute left-2 sm:left-3 top-4 bottom-4 w-px bg-gradient-to-b from-sky-500/45 via-amber-500/40 to-teal-500/45"
        />

        {orderedIds.map((deckId, idx) => {
          const deck = deckDescriptors[deckId];
          const Icon = deck.icon;
          const deckCode = formatStationDeckCode(idx);
          const isLocked = deckId === LOCKED_TOP_STATION_DECK;
          const isDragging = draggingDeckId === deckId;
          const showDropBefore =
            !isLocked &&
            dropIndicator?.targetDeckId === deckId &&
            dropIndicator.placement === 'before';
          const showDropAfter =
            dropIndicator?.targetDeckId === deckId &&
            dropIndicator.placement === 'after';
          const canMoveUp = !isLocked && idx > 1;
          const canMoveDown = !isLocked && idx < orderedIds.length - 1;

          return (
            <div
              key={deck.id}
              ref={(el) => {
                rowRefs.current[deck.id] = el;
              }}
              draggable={!isLocked}
              onDragStart={(e) => handleDragStart(e, deck.id)}
              onDragOver={(e) => handleDragOver(e, deck.id)}
              onDrop={(e) => handleDrop(e, deck.id)}
              onDragEnd={handleDragEnd}
              className="relative"
            >
              {/* Top Drop Target Indicator */}
              {showDropBefore && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-2 left-1 right-1 h-1 rounded-full bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.85)] z-20"
                />
              )}

              {/* Conduit node indicator on the vertical spine */}
              <span
                aria-hidden="true"
                className={`absolute -left-[18px] sm:-left-[22px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border transition-colors ${
                  isDragging
                    ? 'border-sky-300 bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]'
                    : isLocked
                      ? 'border-sky-400/70 bg-sky-500/35'
                      : 'border-slate-600 bg-ui-base'
                }`}
              />

              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (suppressNextClickRef.current) return;
                  onSelectDeck(deck.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectDeck(deck.id);
                  }
                }}
                className={`group relative w-full text-left rounded-2xl border p-3.5 sm:p-4.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  isDragging
                    ? 'opacity-55 scale-[0.99] border-sky-400/75 border-dashed bg-ui-band/90 cursor-grabbing'
                    : `${deck.accentBorder} ${deck.accentBg} cursor-pointer active:scale-[0.995]`
                }`}
              >
                <div className="flex items-start gap-2.5 sm:gap-3.5">
                  {/* Left Drag Handle (customizable decks) or Locked Anchor (Bridge) */}
                  {isLocked ? (
                    <div
                      title="Command Bridge is locked to Deck 01"
                      className="w-6 h-11 sm:h-12 flex items-center justify-center text-sky-400/75 shrink-0 select-none"
                    >
                      <Lock className="w-3.5 h-3.5" />
                    </div>
                  ) : (
                    <div
                      role="presentation"
                      title="Drag to reorder deck"
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => handleGripPointerDown(e, deck.id)}
                      onPointerMove={handleGripPointerMove}
                      onPointerUp={handleGripPointerEnd}
                      onPointerCancel={handleGripPointerEnd}
                      className="w-6 h-11 sm:h-12 -ml-1 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-200 hover:bg-slate-800/60 cursor-grab active:cursor-grabbing touch-none shrink-0 transition-colors"
                    >
                      <GripVertical className="w-4 h-4" />
                    </div>
                  )}

                  <div
                    className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl border shrink-0 flex items-center justify-center transition-transform duration-150 group-hover:scale-105 ${deck.iconBg}`}
                  >
                    <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
                        <span
                          className={`font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ${deck.accentText}`}
                        >
                          {deckCode}
                        </span>
                        <h3 className="font-display text-base sm:text-lg font-semibold text-slate-50 truncate">
                          {deck.title}
                        </h3>
                        {isLocked && (
                          <span className="px-1.5 py-0.5 rounded border border-sky-500/35 bg-sky-950/50 font-mono text-[9px] uppercase tracking-wider text-sky-300/90">
                            Locked Top
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {!isLocked && (
                          <div
                            className="flex items-center gap-0.5 mr-0.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              disabled={!canMoveUp}
                              onClick={(e) => handleMoveDelta(e, deck.id, -1)}
                              aria-label={`Move ${deck.title} up`}
                              title={
                                canMoveUp
                                  ? `Move ${deck.title} up`
                                  : 'Command Bridge is locked at the top'
                              }
                              className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                                canMoveUp
                                  ? 'border-slate-700/80 bg-ui-inset hover:bg-ui-hover hover:border-sky-400/50 text-slate-300 hover:text-slate-100 cursor-pointer'
                                  : 'border-slate-800/70 bg-ui-inset/40 text-slate-600 cursor-not-allowed'
                              }`}
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={!canMoveDown}
                              onClick={(e) => handleMoveDelta(e, deck.id, 1)}
                              aria-label={`Move ${deck.title} down`}
                              title={
                                canMoveDown
                                  ? `Move ${deck.title} down`
                                  : 'Already at bottom deck'
                              }
                              className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                                canMoveDown
                                  ? 'border-slate-700/80 bg-ui-inset hover:bg-ui-hover hover:border-sky-400/50 text-slate-300 hover:text-slate-100 cursor-pointer'
                                  : 'border-slate-800/70 bg-ui-inset/40 text-slate-600 cursor-not-allowed'
                              }`}
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-slate-200 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </div>
                    </div>

                    <div className="font-mono text-[10.5px] uppercase tracking-wider text-slate-400 mt-0.5">
                      {deck.subtitle}
                    </div>
                    <p className="text-xs text-slate-300/85 mt-1.5 leading-relaxed">
                      {deck.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 mt-3">
                      {deck.badges.map((badge, badgeIdx) => (
                        <span
                          key={badgeIdx}
                          className={`px-2 py-0.5 rounded-md border font-mono text-[10px] tabular-nums ${getBadgeClass(badge.tone)}`}
                        >
                          {badge.label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Drop Target Indicator */}
              {showDropAfter && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-2 left-1 right-1 h-1 rounded-full bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.85)] z-20"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
