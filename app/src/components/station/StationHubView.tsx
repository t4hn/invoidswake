import React, { useMemo, useRef, useState } from 'react';
import { getPendingTreasuryInterest } from '../../simulation/treasury';
import {
  ArrowUpCircle,
  Landmark,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Coins,
  Compass,
  Flame,
  FlaskConical,
  GripVertical,
  Hammer,
  Lock,
  Package,
  Palette,
  Plus,
  Radar,
  Rocket,
  RotateCcw,
  Sprout,
  Timer,
  Users,
  Wrench,
  X,
  Zap,
  Shield,
} from 'lucide-react';
import {
  StationDeckLevelId,
  StationSkinId,
  UniverseState,
} from '../../types/universe';
import { STATION_SPRITE_SOURCES } from '../../assets/stationSprite';
import {
  isStationSkinUnlocked,
  resolveActiveStationSkinId,
  STATION_SKIN_CATALOG,
} from '../../simulation/stationSkins';
import { formatCredits } from '../../simulation/contracts';
import { calculateHullRepairCost } from '../../simulation/health';
import {
  getFarmingLevelInfo,
  isHydroponicsBedReady,
} from '../../simulation/hydroponics';
import {
  getInventoryItemDef,
  getShipCargoCapacity,
  getShipTotalUnits,
} from '../../simulation/inventory';
import { InventoryCategoryIcon } from '../shared/InventoryCategoryIcon';
import {
  formatRefineryDuration,
  getAvailableStationItemCount,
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
  evaluateDeckBuildOrUpgrade,
  getActiveStationBuildJob,
  getObservatoryCooldownRemaining,
  getStationBuildJobRemainingSeconds,
  getStationDeckLevel,
  getStationModifiers,
  isStationDeckUnlocked,
  MAX_STATION_DECK_LEVEL,
  resolveStationDeckColor,
  resolveStationPrimaryColor,
  STATION_COLOR_SWATCHES,
  STATION_DECK_CATALOG,
} from '../../simulation/stationDecks';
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
import {
  formatTransponderShipName,
  getPolityTypeSpec,
  resolvePlayerPrimaryColor,
} from '../../simulation/identity';
import { EmpireEmblemBadge } from '../galaxySetup/EmpireEmblemBadge';
import {
  DeckVisualBackdrop,
  DeckVisualSignals,
} from './DeckVisualBackdrop';
import { StationDeckIcon } from './StationDeckIcon';

export type StationDeckId = 'HUB' | StationDeckLevelId;

export interface StationHubViewProps {
  state: UniverseState;
  stationLabel: string;
  deckOrder: readonly StationDeckLevelId[];
  onSelectDeck: (deck: StationDeckLevelId) => void;
  onChangeDeckOrder: (nextOrder: StationDeckLevelId[]) => void;
  onBuildOrUpgradeDeck?: (deckId: StationDeckLevelId) => void;
  onCancelStationBuildJob?: (jobId: string) => void;
  onSetStationPrimaryColor?: (hex: string | null) => void;
  onSetStationDeckColor?: (deckId: StationDeckLevelId, hex: string | null) => void;
  onResetStationColors?: () => void;
  onPurchaseStationSkin?: (skinId: StationSkinId) => void;
  onEquipStationSkin?: (skinId: StationSkinId) => void;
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

function formatMkLabel(level: number): string {
  if (level >= 3) return 'Mk III';
  if (level === 2) return 'Mk II';
  return 'Mk I';
}

export const StationHubView: React.FC<StationHubViewProps> = ({
  state,
  stationLabel,
  deckOrder,
  onSelectDeck,
  onChangeDeckOrder,
  onBuildOrUpgradeDeck,
  onCancelStationBuildJob,
  onSetStationPrimaryColor,
  onSetStationDeckColor,
  onResetStationColors,
  onPurchaseStationSkin,
  onEquipStationSkin,
}) => {
  const orderedIds = useMemo(
    () => sanitizeStationDeckOrder(deckOrder),
    [deckOrder],
  );
  const unlockedIds = useMemo(
    () => orderedIds.filter((id) => isStationDeckUnlocked(state, id)),
    [orderedIds, state],
  );
  const lockedIds = useMemo(
    () => orderedIds.filter((id) => !isStationDeckUnlocked(state, id)),
    [orderedIds, state],
  );
  const constructingLockedIds = useMemo(
    () => lockedIds.filter((id) => Boolean(getActiveStationBuildJob(state, id))),
    [lockedIds, state],
  );
  const purchasableLockedIds = useMemo(
    () => lockedIds.filter((id) => !getActiveStationBuildJob(state, id)),
    [lockedIds, state],
  );
  const affordableNewDeckCount = useMemo(
    () =>
      purchasableLockedIds.filter(
        (id) => evaluateDeckBuildOrUpgrade(state, id).allowed,
      ).length,
    [purchasableLockedIds, state],
  );
  const isCustomOrder = !isDefaultStationDeckOrder(orderedIds);

  const [expandedUpgradeDeckId, setExpandedUpgradeDeckId] =
    useState<StationDeckLevelId | null>(null);
  const [buildMenuOpen, setBuildMenuOpen] = useState(false);
  const [expandedBuildDeckId, setExpandedBuildDeckId] =
    useState<StationDeckLevelId | null>(null);
  const [editMode, setEditMode] = useState(false);
  const primaryStationColor = resolveStationPrimaryColor(state);
  const hasCustomColors =
    Boolean(state.stationColors?.primaryColor) ||
    Object.keys(state.stationColors?.deckColors ?? {}).length > 0;
  const [draggingDeckId, setDraggingDeckId] =
    useState<StationDeckLevelId | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicatorState | null>(
    null,
  );
  const rowRefs = useRef<
    Partial<Record<StationDeckLevelId, HTMLDivElement | null>>
  >({});
  const touchDragRef = useRef<{
    pointerId: number;
    deckId: StationDeckLevelId;
  } | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);

  const stationMods = getStationModifiers(state);
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const activeSpec = getEffectiveShipSpec(activeShip);
  const repairQuote = calculateHullRepairCost(
    activeShip,
    stationMods.repairCostMultiplier,
  );
  const hullPct = Math.round(
    (Math.min(activeSpec.maxHull, activeShip.currentHull) /
      Math.max(1, activeSpec.maxHull)) *
      100,
  );
  const damagedShipsCount = state.hangarShips.filter(
    (s) =>
      calculateHullRepairCost(s, stationMods.repairCostMultiplier).missingHull >
      0,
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
  const maxSlots = getShipCargoCapacity(activeShip, state);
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
  const obsCooldown = getObservatoryCooldownRemaining(state);

  const deckVisualSignals: DeckVisualSignals = {
    refineryActive: activeRefineryJobsCount > 0,
    observatoryRecharging: obsCooldown > 0.25,
    powerLoadRatio:
      stationMods.powerBudget > 0
        ? stationMods.powerAllocated / stationMods.powerBudget
        : 0,
    crewCount: state.crewRoster.recruits.length,
    crewCapacity: stationMods.crewBerthCapacity,
    needsHullRepair: repairQuote.missingHull > 0,
    shipyardBuilding: activeShipyardJobsCount > 0,
    bridgeContractsReady: readyContractsCount > 0,
    bridgeHasLeads: unresolvedLeadsCount > 0,
  };

  const deckDescriptors: Record<StationDeckLevelId, DeckCardDescriptor> = {
    BRIDGE: {
      id: 'BRIDGE',
      title: STATION_DECK_CATALOG.BRIDGE.name,
      subtitle: STATION_DECK_CATALOG.BRIDGE.subtitle,
      description: STATION_DECK_CATALOG.BRIDGE.description,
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
                label: `Contracts ${activeContractsCount}/${stationMods.maxActiveContracts}`,
                tone:
                  activeContractsCount > 0
                    ? ('sky' as const)
                    : ('neutral' as const),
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
      title: STATION_DECK_CATALOG.SHIPYARD.name,
      subtitle: STATION_DECK_CATALOG.SHIPYARD.subtitle,
      description: STATION_DECK_CATALOG.SHIPYARD.description,
      accentBorder: 'border-amber-500/35 hover:border-amber-400/70',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-amber-300',
      iconBg: 'border-amber-500/40 bg-amber-950/50 text-amber-300',
      icon: Rocket,
      badges: [
        {
          label: `Active: ${formatTransponderShipName(state.playerIdentity, activeShip.customName)}`,
          tone: 'amber',
        },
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
      title: STATION_DECK_CATALOG.REPAIR_UPGRADE.name,
      subtitle: STATION_DECK_CATALOG.REPAIR_UPGRADE.subtitle,
      description: STATION_DECK_CATALOG.REPAIR_UPGRADE.description,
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
      title: STATION_DECK_CATALOG.REFINERY.name,
      subtitle: STATION_DECK_CATALOG.REFINERY.subtitle,
      description: STATION_DECK_CATALOG.REFINERY.description,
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
          label: `${Math.round(stationMods.refinerySpeedMultiplier * 100)}% Speed`,
          tone:
            stationMods.refinerySpeedMultiplier > 1.01 ? 'sky' : 'neutral',
        },
      ],
    },
    OBSERVATORY: {
      id: 'OBSERVATORY',
      title: STATION_DECK_CATALOG.OBSERVATORY.name,
      subtitle: STATION_DECK_CATALOG.OBSERVATORY.subtitle,
      description: STATION_DECK_CATALOG.OBSERVATORY.description,
      accentBorder: 'border-indigo-500/35 hover:border-indigo-400/70',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-indigo-300',
      iconBg: 'border-indigo-500/40 bg-indigo-950/50 text-indigo-300',
      icon: Radar,
      badges: [
        {
          label: `${stationMods.observatoryScanRadiusHexes}-Hex Sweep Range`,
          tone: 'sky',
        },
        obsCooldown > 0.25
          ? {
              label: `Recharging · ${Math.ceil(obsCooldown)}s`,
              tone: 'amber',
            }
          : {
              label: `Array Ready · ${formatCredits(stationMods.observatorySweepCreditCost)}`,
              tone: 'emerald',
            },
        {
          label: `${Math.round(stationMods.observatoryLeadDecodeChance * 100)}% Lead Chance`,
          tone: 'purple',
        },
      ],
    },
    HYDROPONICS: {
      id: 'HYDROPONICS',
      title: STATION_DECK_CATALOG.HYDROPONICS.name,
      subtitle: STATION_DECK_CATALOG.HYDROPONICS.subtitle,
      description: STATION_DECK_CATALOG.HYDROPONICS.description,
      accentBorder: 'border-emerald-500/35 hover:border-emerald-400/70',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-emerald-300',
      iconBg: 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300',
      icon: Sprout,
      badges: (() => {
        const hydro = state.hydroponicsState;
        const readyBeds = hydro.beds.filter((b) => isHydroponicsBedReady(b)).length;
        const lvl = getFarmingLevelInfo(hydro.farmingXp).level;
        return [
          {
            label: `Beds ${hydro.beds.length}/${stationMods.hydroponicsBedCount}`,
            tone: hydro.beds.length > 0 ? ('emerald' as const) : ('neutral' as const),
          },
          ...(readyBeds > 0
            ? [
                {
                  label: `${readyBeds} Ready to Harvest`,
                  tone: 'amber' as const,
                },
              ]
            : []),
          {
            label: `Farming Lv ${lvl}`,
            tone: lvl > 1 ? ('sky' as const) : ('neutral' as const),
          },
        ];
      })(),
    },
    BIO_TERRARIUM: {
      id: 'BIO_TERRARIUM',
      title: STATION_DECK_CATALOG.BIO_TERRARIUM.name,
      subtitle: STATION_DECK_CATALOG.BIO_TERRARIUM.subtitle,
      description: STATION_DECK_CATALOG.BIO_TERRARIUM.description,
      accentBorder: 'border-teal-500/35 hover:border-teal-400/70',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-teal-300',
      iconBg: 'border-teal-500/40 bg-teal-950/50 text-teal-300',
      icon: FlaskConical,
      badges: (() => {
        const enclosures = state.terrariumState?.enclosures ?? [];
        const pendingUnits = enclosures.reduce(
          (sum, e) => sum + e.pendingHarvestQuantity,
          0,
        );
        const bioDyes = state.terrariumState?.unlockedBioLiveries.length ?? 0;
        return [
          {
            label: `Enclosures ${enclosures.length}/${stationMods.terrariumEnclosureCapacity}`,
            tone:
              enclosures.length > 0
                ? ('emerald' as const)
                : ('neutral' as const),
          },
          ...(pendingUnits > 0
            ? [
                {
                  label: `+${pendingUnits} Bio-Yield Ready`,
                  tone: 'amber' as const,
                },
              ]
            : []),
          {
            label: `${bioDyes}/3 Bio Dyes`,
            tone: bioDyes > 0 ? ('sky' as const) : ('neutral' as const),
          },
        ];
      })(),
    },
    POWER_CORE: {
      id: 'POWER_CORE',
      title: STATION_DECK_CATALOG.POWER_CORE.name,
      subtitle: STATION_DECK_CATALOG.POWER_CORE.subtitle,
      description: STATION_DECK_CATALOG.POWER_CORE.description,
      accentBorder: 'border-yellow-500/35 hover:border-yellow-400/70',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-yellow-300',
      iconBg: 'border-yellow-500/40 bg-yellow-950/50 text-yellow-300',
      icon: Zap,
      badges: [
        {
          label: `Grid ${stationMods.powerAllocated}/${stationMods.powerBudget} Pips Routed`,
          tone: stationMods.powerAllocated > 0 ? 'amber' : 'neutral',
        },
        stationMods.powerAvailable > 0
          ? {
              label: `${stationMods.powerAvailable} Surplus Ready`,
              tone: 'emerald',
            }
          : { label: 'Full Reactor Load', tone: 'sky' },
      ],
    },
    CREW_QUARTERS: {
      id: 'CREW_QUARTERS',
      title: STATION_DECK_CATALOG.CREW_QUARTERS.name,
      subtitle: STATION_DECK_CATALOG.CREW_QUARTERS.subtitle,
      description: STATION_DECK_CATALOG.CREW_QUARTERS.description,
      accentBorder: 'border-purple-500/35 hover:border-purple-400/70',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-purple-300',
      iconBg: 'border-purple-500/40 bg-purple-950/50 text-purple-300',
      icon: Users,
      badges: [
        {
          label: `Berths ${state.crewRoster.recruits.length}/${stationMods.crewBerthCapacity}`,
          tone:
            state.crewRoster.recruits.length > 0 ? 'purple' : 'neutral',
        },
        {
          label: `${state.crewRoster.recruits.filter((r) => r.assignedDeck !== null).length} On Duty`,
          tone:
            state.crewRoster.recruits.some((r) => r.assignedDeck !== null)
              ? 'emerald'
              : 'neutral',
        },
        ...(state.crewRoster.recruits.some(
          (r) => r.assignedDeck !== null && r.assignedDeck === r.dreamDeck,
        )
          ? [
              {
                label: `${state.crewRoster.recruits.filter((r) => r.assignedDeck === r.dreamDeck).length} Dream Match`,
                tone: 'sky' as const,
              },
            ]
          : []),
      ],
    },
    DEFENCE: {
      id: 'DEFENCE',
      title: STATION_DECK_CATALOG.DEFENCE.name,
      subtitle: STATION_DECK_CATALOG.DEFENCE.subtitle,
      description: STATION_DECK_CATALOG.DEFENCE.description,
      accentBorder: 'border-rose-500/35 hover:border-rose-400/70',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-rose-300',
      iconBg: 'border-rose-500/40 bg-rose-950/50 text-rose-300',
      icon: Shield,
      badges: [
        {
          label: `Slots ${stationMods.defencePlatformSlots}/3`,
          tone: stationMods.defencePlatformSlots > 0 ? 'sky' : 'neutral',
        },
        {
          label: `Patrols ${stationMods.defencePatrolCap}/3`,
          tone: stationMods.defencePatrolCap > 0 ? 'emerald' : 'neutral',
        },
      ],
    },
    STORAGE: {
      id: 'STORAGE',
      title: STATION_DECK_CATALOG.STORAGE.name,
      subtitle: STATION_DECK_CATALOG.STORAGE.subtitle,
      description: STATION_DECK_CATALOG.STORAGE.description,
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
        ...(stationMods.fleetBonusCargoSlots > 0
          ? [
              {
                label: `+${stationMods.fleetBonusCargoSlots} Fleet Cargo Slot${stationMods.fleetBonusCargoSlots === 1 ? '' : 's'}`,
                tone: 'emerald' as const,
              },
            ]
          : []),
      ],
    },
    TREASURY: {
      id: 'TREASURY',
      title: STATION_DECK_CATALOG.TREASURY.name,
      subtitle: STATION_DECK_CATALOG.TREASURY.subtitle,
      description: STATION_DECK_CATALOG.TREASURY.description,
      accentBorder: 'border-amber-500/35 hover:border-amber-400/70',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-amber-300',
      iconBg: 'border-amber-500/40 bg-amber-950/50 text-amber-300',
      icon: Landmark,
      badges: [
        {
          label: `Vault ${formatCredits(state.treasury?.depositedCredits ?? 0)}`,
          tone: 'amber',
        },
        ...(() => {
          const pending = getPendingTreasuryInterest(state);
          return pending.canClaim
            ? [
                {
                  label: `Interest Ready +${formatCredits(pending.pendingInterest)}`,
                  tone: 'emerald' as const,
                },
              ]
            : [];
        })(),
        {
          label: `Ledger ${state.treasury?.ledger.length ?? 0} tx`,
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

  const handleGripPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    deckId: StationDeckLevelId,
  ) => {
    if (deckId === LOCKED_TOP_STATION_DECK) return;
    if (e.pointerType === 'mouse') return;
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

    const currentIdx = unlockedIds.indexOf(activeTouch.deckId);
    if (currentIdx < 1) return;

    let desiredUnlockedIdx = currentIdx;
    for (let i = 1; i < unlockedIds.length; i++) {
      const id = unlockedIds[i];
      const el = rowRefs.current[id];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (i < currentIdx && e.clientY < midY) {
        desiredUnlockedIdx = i;
        break;
      }
      if (i > currentIdx && e.clientY > midY) {
        desiredUnlockedIdx = i;
      }
    }

    if (desiredUnlockedIdx !== currentIdx) {
      const targetId = unlockedIds[desiredUnlockedIdx];
      const targetFullIdx = orderedIds.indexOf(targetId);
      const nextOrder = reorderStationDeck(
        orderedIds,
        activeTouch.deckId,
        targetFullIdx,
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

  const renderCostPills = (
    credits: number,
    materials: readonly { itemId: string; quantity: number }[],
  ) => {
    const hasCredits = state.credits >= credits;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {credits > 0 && (
          <span
            className={`px-2 py-0.5 rounded-md border font-mono text-[10px] inline-flex items-center gap-1 tabular-nums ${
              hasCredits
                ? 'border-amber-500/45 bg-amber-950/50 text-amber-200'
                : 'border-rose-500/50 bg-rose-950/55 text-rose-200'
            }`}
          >
            <Coins className="w-3 h-3" />
            {formatCredits(credits)}
          </span>
        )}
        {materials.map((mat) => {
          const owned = getAvailableStationItemCount(state, mat.itemId);
          const ok = owned >= mat.quantity;
          const def = getInventoryItemDef(mat.itemId);
          return (
            <span
              key={mat.itemId}
              className={`px-2 py-0.5 rounded-md border font-mono text-[10px] tabular-nums inline-flex items-center gap-1.5 ${
                ok
                  ? 'border-emerald-500/45 bg-emerald-950/45 text-emerald-200'
                  : 'border-rose-500/45 bg-rose-950/50 text-rose-200'
              }`}
            >
              {def && (
                <InventoryCategoryIcon
                  itemId={mat.itemId}
                  category={def.category}
                  color={def.accentColor}
                  className="w-3 h-3 shrink-0"
                />
              )}
              <span>
                {def?.name ?? mat.itemId}: {owned}/{mat.quantity}
              </span>
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Operational Vertical Elevator / Deck Stack */}
      <div className="relative pl-5 sm:pl-7 space-y-3">
        {/* Vertical station spine conduit */}
        <div
          aria-hidden="true"
          className="absolute left-2 sm:left-3 top-4 bottom-4 w-px"
          style={{
            background: `linear-gradient(to bottom, ${primaryStationColor}88, ${primaryStationColor}44, ${primaryStationColor}88)`,
          }}
        />

        {unlockedIds.map((deckId, idx) => {
          const deck = deckDescriptors[deckId];
          const deckCode = formatStationDeckCode(idx);
          const isLockedTop = deckId === LOCKED_TOP_STATION_DECK;
          const level = getStationDeckLevel(state, deckId);
          const customDeckColor = state.stationColors?.deckColors?.[deckId];
          const resolvedDeckColor = resolveStationDeckColor(state, deckId);
          const activeJob = getActiveStationBuildJob(state, deckId);
          const upgradeEval = evaluateDeckBuildOrUpgrade(state, deckId);
          const isUpgradeExpanded = expandedUpgradeDeckId === deckId;
          const isDragging = draggingDeckId === deckId;
          const showDropBefore =
            !isLockedTop &&
            dropIndicator?.targetDeckId === deckId &&
            dropIndicator.placement === 'before';
          const showDropAfter =
            dropIndicator?.targetDeckId === deckId &&
            dropIndicator.placement === 'after';
          const canMoveUp = !isLockedTop && idx > 1;
          const canMoveDown = !isLockedTop && idx < unlockedIds.length - 1;

          const jobPct = activeJob
            ? Math.max(
                0,
                Math.min(
                  100,
                  (activeJob.elapsedSeconds /
                    Math.max(1, activeJob.totalDurationSeconds)) *
                    100,
                ),
              )
            : 0;

          return (
            <div
              key={deck.id}
              ref={(el) => {
                rowRefs.current[deck.id] = el;
              }}
              draggable={editMode && !isLockedTop}
              onDragStart={
                editMode ? (e) => handleDragStart(e, deck.id) : undefined
              }
              onDragOver={
                editMode ? (e) => handleDragOver(e, deck.id) : undefined
              }
              onDrop={editMode ? (e) => handleDrop(e, deck.id) : undefined}
              onDragEnd={editMode ? handleDragEnd : undefined}
              className="relative"
            >
              {showDropBefore && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-2 left-1 right-1 h-1 rounded-full bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.85)] z-20"
                />
              )}

              {/* Conduit node indicator on the vertical spine */}
              <span
                aria-hidden="true"
                className={`absolute -left-[18px] sm:-left-[22px] top-8 w-2.5 h-2.5 rounded-full border transition-colors ${
                  isDragging
                    ? 'border-sky-300 bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]'
                    : activeJob
                      ? 'border-amber-300 bg-amber-400 animate-pulse'
                      : isLockedTop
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
                className={`group relative overflow-hidden w-full min-h-[88px] sm:min-h-[96px] text-left rounded-2xl border p-3.5 sm:p-4 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  isDragging
                    ? 'opacity-55 scale-[0.99] border-sky-400/75 border-dashed bg-ui-band/90 cursor-grabbing'
                    : activeJob
                      ? 'border-amber-400/65 hover:border-amber-300/85 bg-ui-card/85 hover:bg-ui-band/90 cursor-pointer'
                      : `${deck.accentBorder} ${deck.accentBg} cursor-pointer`
                }`}
                style={
                  !isDragging && customDeckColor
                    ? {
                        borderColor: `${customDeckColor}75`,
                        boxShadow: `inset 3px 0 0 ${customDeckColor}`,
                      }
                    : undefined
                }
              >
                <DeckVisualBackdrop
                  deckId={deck.id}
                  isUpgrading={Boolean(activeJob)}
                  customDeckColor={customDeckColor}
                  signals={deckVisualSignals}
                />
                <div className="relative z-10 flex items-start gap-2.5 sm:gap-3.5">
                  {/* Left Drag Handle or Locked Anchor (Edit Mode only) */}
                  {editMode &&
                    (isLockedTop ? (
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
                    ))}

                  <div
                    className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl border overflow-hidden shrink-0 flex items-center justify-center transition-transform duration-150 group-hover:scale-105 shadow-md ${deck.iconBg}`}
                    style={
                      customDeckColor
                        ? {
                            borderColor: `${customDeckColor}85`,
                            boxShadow: `0 0 12px ${customDeckColor}35`,
                          }
                        : undefined
                    }
                  >
                    <StationDeckIcon
                      deckId={deck.id}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                        <span
                          className={`font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ${deck.accentText}`}
                          style={
                            customDeckColor
                              ? { color: resolvedDeckColor }
                              : undefined
                          }
                        >
                          {deckCode}
                        </span>
                        <h3 className="font-display text-base sm:text-lg font-semibold text-slate-50 truncate">
                          {deck.title}
                        </h3>
                        {/* Mk Level Pill + Tier Pips */}
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-slate-700/85 bg-ui-inset/90 font-mono text-[9.5px] uppercase tracking-wider text-slate-200">
                          <span>{formatMkLabel(level)}</span>
                          <span className="inline-flex items-center gap-0.5">
                            {Array.from({ length: MAX_STATION_DECK_LEVEL }).map(
                              (_, pipIdx) => (
                                <span
                                  key={pipIdx}
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    pipIdx < level
                                      ? 'bg-sky-400'
                                      : 'bg-slate-700'
                                  }`}
                                />
                              ),
                            )}
                          </span>
                        </span>
                        {editMode && isLockedTop && (
                          <span className="px-1.5 py-0.5 rounded border border-sky-500/35 bg-sky-950/50 font-mono text-[9px] uppercase tracking-wider text-sky-300/90">
                            Locked Top
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {editMode && !isLockedTop && (
                          <div
                            className="flex items-center gap-0.5 mr-0.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              disabled={!canMoveUp}
                              onClick={(e) => handleMoveDelta(e, deck.id, -1)}
                              aria-label={`Move ${deck.title} up`}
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

                    <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {deck.badges.map((badge, badgeIdx) => (
                          <span
                            key={badgeIdx}
                            className={`px-2 py-0.5 rounded-md border font-mono text-[10px] tabular-nums ${getBadgeClass(badge.tone)}`}
                          >
                            {badge.label}
                          </span>
                        ))}
                      </div>

                      {/* Upgrade Drawer Toggle Button (when < Mk III and not currently upgrading) */}
                      {level < MAX_STATION_DECK_LEVEL && !activeJob && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedUpgradeDeckId((prev) =>
                              prev === deck.id ? null : deck.id,
                            );
                          }}
                          className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                            upgradeEval.allowed
                              ? 'border-emerald-400/55 bg-emerald-950/50 hover:bg-emerald-900/60 text-emerald-200'
                              : 'border-slate-700/80 bg-ui-inset hover:bg-ui-hover text-slate-300'
                          }`}
                        >
                          <ArrowUpCircle className="w-3.5 h-3.5" />
                          <span>
                            {isUpgradeExpanded
                              ? 'Hide Upgrade'
                              : `Upgrade ${formatMkLabel(level + 1)}`}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Active Upgrade Progress Bar */}
                    {activeJob && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-3 rounded-xl border border-amber-500/45 bg-amber-950/35 px-3 py-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                          <span className="text-amber-200 inline-flex items-center gap-1.5">
                            <Hammer className="w-3.5 h-3.5 animate-pulse" />
                            Upgrading to {formatMkLabel(activeJob.targetLevel)}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-amber-100 tabular-nums">
                              {formatRefineryDuration(
                                getStationBuildJobRemainingSeconds(activeJob),
                              )}{' '}
                              left
                            </span>
                            {state.ship.isDocked && onCancelStationBuildJob && (
                              <button
                                type="button"
                                onClick={() =>
                                  onCancelStationBuildJob(activeJob.id)
                                }
                                title="Cancel & refund 100%"
                                className="px-1.5 py-0.5 rounded border border-rose-500/45 bg-rose-950/50 hover:bg-rose-900/60 text-rose-200 text-[9.5px] uppercase cursor-pointer inline-flex items-center gap-0.5"
                              >
                                <X className="w-3 h-3" />
                                Cancel
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="mt-2 h-1.5 w-full rounded-full bg-slate-900/90 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-150"
                            style={{ width: `${jobPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Expandable Inline Upgrade Panel */}
                    {isUpgradeExpanded &&
                      upgradeEval.nextTier &&
                      !activeJob && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-3 rounded-xl border border-slate-700/85 bg-ui-inset/90 p-3 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="font-mono text-[10px] uppercase tracking-wider text-sky-300">
                                {deck.title} · {upgradeEval.nextTier.label}{' '}
                                Upgrade
                              </div>
                              <div className="text-xs text-slate-200 mt-0.5">
                                {upgradeEval.nextTier.effectSummary}
                              </div>
                            </div>
                            <span className="font-mono text-[10px] text-slate-400 inline-flex items-center gap-1 tabular-nums">
                              <Timer className="w-3 h-3" />
                              {formatRefineryDuration(
                                upgradeEval.nextTier.buildDurationSeconds,
                              )}
                            </span>
                          </div>

                          {renderCostPills(
                            upgradeEval.nextTier.credits,
                            upgradeEval.nextTier.materials,
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] text-slate-400">
                              {upgradeEval.allowed
                                ? 'Ready for immediate outfitting.'
                                : upgradeEval.reason}
                            </span>
                            <button
                              type="button"
                              disabled={!upgradeEval.allowed}
                              onClick={() => {
                                onBuildOrUpgradeDeck?.(deck.id);
                                setExpandedUpgradeDeckId(null);
                              }}
                              className={`px-3 py-1.5 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
                                upgradeEval.allowed
                                  ? 'border-emerald-400/65 bg-emerald-600/25 hover:bg-emerald-500/35 text-emerald-100 cursor-pointer'
                                  : 'border-slate-800 bg-ui-base/50 text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              <Hammer className="w-3.5 h-3.5" />
                              Start {upgradeEval.nextTier.label} Upgrade
                            </button>
                          </div>
                        </div>
                      )}
                  </div>
                </div>
              </div>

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

      {/* Floors Currently Under Initial Construction (shown directly in the tower) */}
      {constructingLockedIds.length > 0 && (
        <div className="relative pl-5 sm:pl-7 space-y-3">
          <div
            aria-hidden="true"
            className="absolute left-2 sm:left-3 top-0 bottom-4 w-px border-l border-dashed border-amber-500/45"
          />

          {constructingLockedIds.map((deckId) => {
            const deck = deckDescriptors[deckId];
            const activeJob = getActiveStationBuildJob(state, deckId)!;
            const jobPct = Math.max(
              0,
              Math.min(
                100,
                (activeJob.elapsedSeconds /
                  Math.max(1, activeJob.totalDurationSeconds)) *
                  100,
              ),
            );

            return (
              <div key={deckId} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute -left-[18px] sm:-left-[22px] top-7 w-2.5 h-2.5 rounded-full border border-amber-300 bg-amber-400 animate-pulse"
                />

                <div className="relative overflow-hidden rounded-2xl border border-dashed border-amber-400/65 bg-amber-950/20 p-3.5 sm:p-4">
                  <DeckVisualBackdrop
                    deckId={deckId}
                    isBlueprint
                    isUpgrading
                    signals={deckVisualSignals}
                  />
                  <div className="relative z-10 flex items-start gap-3">
                    <div className="w-11 h-11 rounded-xl border border-amber-500/45 bg-[#07101E] overflow-hidden flex items-center justify-center shrink-0">
                      <StationDeckIcon
                        deckId={deckId}
                        className="w-full h-full object-cover opacity-75"
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-amber-200 inline-flex items-center gap-1.5 font-semibold">
                          <Hammer className="w-3.5 h-3.5 animate-pulse" />
                          Constructing {deck.title}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-amber-100 tabular-nums">
                            {formatRefineryDuration(
                              getStationBuildJobRemainingSeconds(activeJob),
                            )}{' '}
                            left
                          </span>
                          {state.ship.isDocked && onCancelStationBuildJob && (
                            <button
                              type="button"
                              onClick={() =>
                                onCancelStationBuildJob(activeJob.id)
                              }
                              className="px-1.5 py-0.5 rounded border border-rose-500/45 bg-rose-950/50 hover:bg-rose-900/60 text-rose-200 text-[9.5px] uppercase cursor-pointer inline-flex items-center gap-0.5"
                            >
                              <X className="w-3 h-3" />
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-900/90 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-150"
                          style={{ width: `${jobPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Build New Deck Trigger Button (hides unbuilt blueprints until opened) */}
      {purchasableLockedIds.length > 0 && (
        <div className="pl-5 sm:pl-7 pt-1">
          <button
            type="button"
            onClick={() => setBuildMenuOpen(true)}
            className={`w-full h-12 px-4 rounded-2xl border border-dashed font-display text-sm font-semibold flex items-center justify-between gap-3 transition-all cursor-pointer ${
              affordableNewDeckCount > 0
                ? 'border-emerald-400/60 bg-emerald-950/25 hover:bg-emerald-900/35 text-emerald-100'
                : 'border-slate-700/85 bg-ui-card/60 hover:bg-ui-hover/70 text-slate-200'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <span
                className={`w-7 h-7 rounded-lg border flex items-center justify-center ${
                  affordableNewDeckCount > 0
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                    : 'border-slate-700 bg-ui-inset text-slate-300'
                }`}
              >
                <Plus className="w-4 h-4" />
              </span>
              Build New Deck
            </span>
            <span className="inline-flex items-center gap-2 font-mono text-[10.5px]">
              {affordableNewDeckCount > 0 && (
                <span className="px-2 py-0.5 rounded-md border border-emerald-400/50 bg-emerald-500/20 text-emerald-200">
                  {affordableNewDeckCount} Ready
                </span>
              )}
              <span className="text-slate-400">
                {purchasableLockedIds.length} Available
              </span>
            </span>
          </button>
        </div>
      )}

      {/* Station Directory Intro Banner */}
      {(() => {
        const playerPrimary = resolvePlayerPrimaryColor(state);
        const polity = getPolityTypeSpec(state.playerIdentity.polityType);
        return (
      <div
        className="rounded-xl border bg-ui-band/75 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        style={{
          borderColor: `${playerPrimary}55`,
          boxShadow: `inset 0 0 22px ${playerPrimary}10`,
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <EmpireEmblemBadge
            heraldry={state.playerIdentity.heraldry}
            size="sm"
            label={`${state.playerIdentity.empireName} emblem`}
          />
          <div className="min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-amber-300/90 truncate">
              [{state.playerIdentity.shortCode}]{' '}
              {state.playerIdentity.empireName} · {polity.label} ·{' '}
              {unlockedIds.length}/{orderedIds.length} Decks Online
            </div>
            <div className="text-[11px] text-slate-300 truncate mt-0.5">
              {stationLabel} · Cmdr. {state.playerIdentity.commanderName}{' '}
              <span className="font-mono text-slate-400">
                &ldquo;{state.playerIdentity.commanderCallsign}&rdquo;
              </span>
              {state.playerIdentity.motto ? (
                <span className="italic text-slate-400">
                  {' '}
                  · &ldquo;{state.playerIdentity.motto}&rdquo;
                </span>
              ) : null}
            </div>
            {editMode && (
              <p className="text-xs text-slate-300 mt-0.5">
                Drag decks or use arrows to reorder your tower, and customize station trim &amp; deck colors below.
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setEditMode((prev) => !prev);
              setDraggingDeckId(null);
              setDropIndicator(null);
            }}
            aria-pressed={editMode}
            className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              editMode
                ? 'border-sky-400/70 bg-sky-950/60 text-sky-100'
                : 'border-slate-700/85 bg-ui-card hover:bg-ui-hover text-slate-300 hover:text-slate-100'
            }`}
          >
            <Palette className="w-3 h-3" />
            <span>{editMode ? 'Done Editing' : 'Edit Layout / Paint'}</span>
            <span
              className="w-2.5 h-2.5 rounded-full border border-white/30"
              style={{ backgroundColor: primaryStationColor }}
            />
          </button>
          {editMode && isCustomOrder && (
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
              Read-Only · Dock to Construct
            </span>
          )}
        </div>
      </div>
        );
      })()}

      {/* Expandable Station Livery & Per-Deck Color Customizer (Edit Mode only) */}
      {editMode && (
        <div className="rounded-2xl border border-slate-700/85 bg-ui-card/90 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-sky-300 flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5" />
                Station Livery &amp; Deck Paint Studio
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Customize your orbital outpost&apos;s primary trim and individual
                deck colors — updates both the Tower UI and your physical
                station in space.
              </p>
            </div>
            {hasCustomColors && onResetStationColors && (
              <button
                type="button"
                onClick={onResetStationColors}
                className="px-2.5 py-1 rounded-lg border border-slate-700/85 bg-ui-inset hover:bg-ui-hover text-slate-300 hover:text-slate-100 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                Reset All Colors
              </button>
            )}
          </div>

          {/* Station Hull Architecture Skins */}
          {(onPurchaseStationSkin || onEquipStationSkin) && (() => {
            const activeSkinId = resolveActiveStationSkinId(state);
            return (
              <div className="rounded-xl border border-slate-800/90 bg-ui-inset/75 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-[10.5px] uppercase tracking-wider text-slate-200">
                      Station Hull Architecture
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Commission a full exterior refit for your Home Station.
                      Unlocked hulls can be swapped anytime at no cost.
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md border border-slate-700/80 bg-ui-card font-mono text-[10px] text-amber-300 inline-flex items-center gap-1">
                    <Coins className="w-3 h-3" />
                    {formatCredits(state.credits)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {STATION_SKIN_CATALOG.map((skin) => {
                    const owned = isStationSkinUnlocked(state, skin.id);
                    const equipped = activeSkinId === skin.id;
                    const canAfford = state.credits >= skin.costCredits;
                    return (
                      <div
                        key={skin.id}
                        className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 transition-colors ${
                          equipped
                            ? 'border-sky-400/75 bg-sky-950/30 ring-1 ring-sky-400/30'
                            : owned
                              ? 'border-slate-700/85 bg-ui-card/85 hover:border-slate-600'
                              : 'border-slate-800/90 bg-ui-card/65'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="relative h-24 rounded-lg border border-slate-800/90 bg-[#050812] flex items-center justify-center overflow-hidden">
                            <div
                              className="absolute inset-0 opacity-30 pointer-events-none"
                              style={{
                                background: `radial-gradient(circle at center, ${primaryStationColor}66 0%, transparent 70%)`,
                              }}
                            />
                            <img
                              src={STATION_SPRITE_SOURCES[skin.id]}
                              alt={skin.name}
                              className={`relative w-20 h-20 object-contain transition-transform ${
                                equipped ? 'scale-105' : ''
                              } ${!owned ? 'opacity-85' : ''}`}
                              draggable={false}
                            />
                            {equipped && (
                              <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-sky-500/25 border border-sky-400/50 text-sky-200 font-mono text-[9px] uppercase tracking-wider inline-flex items-center gap-1">
                                <Check className="w-2.5 h-2.5" />
                                Active
                              </span>
                            )}
                            {!owned && (
                              <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-900/85 border border-slate-700/80 text-slate-300 font-mono text-[9px] uppercase tracking-wider inline-flex items-center gap-1">
                                <Lock className="w-2.5 h-2.5" />
                                Locked
                              </span>
                            )}
                          </div>

                          <div>
                            <div className="font-mono text-[11px] font-semibold text-slate-100 leading-tight">
                              {skin.name}
                            </div>
                            <div className="text-[10px] text-sky-300/80 font-mono mt-0.5">
                              {skin.subtitle}
                            </div>
                            <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                              {skin.tagline}
                            </p>
                          </div>
                        </div>

                        {equipped ? (
                          <div className="w-full py-1.5 px-2.5 rounded-lg border border-sky-400/45 bg-sky-500/15 text-sky-200 font-mono text-[10px] uppercase tracking-wider text-center inline-flex items-center justify-center gap-1.5">
                            <Check className="w-3 h-3" />
                            Equipped
                          </div>
                        ) : owned ? (
                          <button
                            type="button"
                            onClick={() => onEquipStationSkin?.(skin.id)}
                            className="w-full py-1.5 px-2.5 rounded-lg border border-slate-600/90 bg-ui-inset hover:bg-ui-hover hover:border-sky-400/60 text-slate-100 font-mono text-[10px] uppercase tracking-wider cursor-pointer transition-colors"
                          >
                            Equip Hull
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onPurchaseStationSkin?.(skin.id)}
                            title={
                              canAfford
                                ? `Unlock and equip ${skin.name} for ${formatCredits(skin.costCredits)}`
                                : `Requires ${formatCredits(skin.costCredits)}`
                            }
                            className={`w-full py-1.5 px-2.5 rounded-lg border font-mono text-[10px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors ${
                              canAfford
                                ? 'border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 cursor-pointer'
                                : 'border-slate-800 bg-slate-900/60 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            <Coins className="w-3 h-3" />
                            Buy · {formatCredits(skin.costCredits)}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Primary Outpost Livery Color */}
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset/75 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className="w-5 h-5 rounded-md border border-white/25 shrink-0"
                style={{ backgroundColor: primaryStationColor }}
              />
              <div>
                <div className="font-mono text-[10.5px] uppercase tracking-wider text-slate-200">
                  Primary Station Hull Trim
                </div>
                <div className="text-[11px] text-slate-400">
                  Solar wings, orbital glow, docking ring &amp; tower spine
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {STATION_COLOR_SWATCHES.map((swatch) => {
                const isSelected =
                  primaryStationColor.toUpperCase() === swatch.hex.toUpperCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    title={swatch.label}
                    aria-label={`Set primary station color to ${swatch.label}`}
                    onClick={() => onSetStationPrimaryColor?.(swatch.hex)}
                    className={`w-5 h-5 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                      isSelected
                        ? 'border-white scale-110 ring-2 ring-white/40'
                        : 'border-slate-900/80'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                );
              })}
              <label
                title="Pick custom hex color"
                className="ml-1 px-2 py-0.5 rounded-md border border-slate-700/80 bg-ui-card hover:bg-ui-hover font-mono text-[10px] text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Custom</span>
                <input
                  type="color"
                  value={primaryStationColor}
                  onChange={(e) => onSetStationPrimaryColor?.(e.target.value)}
                  className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Per-Deck Custom Paint */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {unlockedIds.map((deckId) => {
              const def = STATION_DECK_CATALOG[deckId];
              const deckColor = resolveStationDeckColor(state, deckId);
              const isDeckCustom = Boolean(
                state.stationColors?.deckColors?.[deckId],
              );
              return (
                <div
                  key={deckId}
                  className="rounded-xl border border-slate-800/90 bg-ui-inset/70 px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0"
                      style={{ backgroundColor: deckColor }}
                    />
                    <span className="font-mono text-[10.5px] uppercase tracking-wider text-slate-200 truncate">
                      {def.shortName}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {STATION_COLOR_SWATCHES.slice(0, 6).map((swatch) => (
                      <button
                        key={swatch.hex}
                        type="button"
                        title={`${def.shortName}: ${swatch.label}`}
                        onClick={() =>
                          onSetStationDeckColor?.(deckId, swatch.hex)
                        }
                        className={`w-4 h-4 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                          deckColor.toUpperCase() === swatch.hex.toUpperCase()
                            ? 'border-white ring-1 ring-white/50 scale-110'
                            : 'border-slate-900/70'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label={`Custom color for ${def.name}`}
                      value={deckColor}
                      onChange={(e) =>
                        onSetStationDeckColor?.(deckId, e.target.value)
                      }
                      className="w-5 h-5 ml-0.5 bg-transparent border-0 p-0 cursor-pointer"
                    />
                    {isDeckCustom && (
                      <button
                        type="button"
                        title={`Reset ${def.shortName} color`}
                        onClick={() => onSetStationDeckColor?.(deckId, null)}
                        className="w-5 h-5 rounded border border-slate-700/80 bg-ui-card hover:bg-ui-hover text-slate-400 hover:text-slate-100 flex items-center justify-center cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Deck Construction Catalog Modal */}
      {buildMenuOpen && purchasableLockedIds.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Build New Station Deck"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setBuildMenuOpen(false);
              setExpandedBuildDeckId(null);
            }
          }}
        >
          <div className="w-full max-w-2xl max-h-[85vh] rounded-2xl border border-slate-700/85 bg-ui-base shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800/90 bg-ui-header/95 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg border border-amber-500/40 bg-amber-950/50 text-amber-300 flex items-center justify-center shrink-0">
                  <Hammer className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm sm:text-base font-semibold text-slate-100 truncate">
                    Build New Station Deck
                  </div>
                  <div className="font-mono text-[10px] text-slate-400 tabular-nums truncate">
                    {formatCredits(state.credits)} ·{' '}
                    {purchasableLockedIds.length} remaining
                    {affordableNewDeckCount > 0 && (
                      <span className="text-emerald-300">
                        {' '}
                        · {affordableNewDeckCount} ready
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBuildMenuOpen(false);
                  setExpandedBuildDeckId(null);
                }}
                aria-label="Close deck construction menu"
                className="w-9 h-9 rounded-xl border border-slate-700/80 bg-ui-card hover:bg-ui-hover text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 sm:p-4 overflow-y-auto space-y-2">
              {purchasableLockedIds.map((deckId) => {
                const deck = deckDescriptors[deckId];
                const def = STATION_DECK_CATALOG[deckId];
                const buildEval = evaluateDeckBuildOrUpgrade(state, deckId);
                const tier1 = def.tiers[0];
                const isOpen = expandedBuildDeckId === deckId;
                const hasMissingPrereqs =
                  buildEval.missingPrerequisites.length > 0;

                return (
                  <div
                    key={deckId}
                    className={`relative overflow-hidden rounded-xl border transition-colors ${
                      buildEval.allowed
                        ? isOpen
                          ? 'border-emerald-400/65 bg-ui-card/95'
                          : 'border-emerald-500/45 bg-ui-card/85 hover:border-emerald-400/70'
                        : isOpen
                          ? 'border-slate-600/90 bg-ui-card/95'
                          : 'border-slate-800/90 bg-ui-inset/75 hover:border-slate-700/85'
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setExpandedBuildDeckId((prev) =>
                          prev === deckId ? null : deckId,
                        )
                      }
                      className="relative z-10 w-full text-left px-3 py-2.5 flex items-center gap-2.5 cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl border border-slate-700/80 bg-[#07101E] overflow-hidden flex items-center justify-center shrink-0">
                        <StationDeckIcon
                          deckId={deckId}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-slate-100 truncate">
                            {deck.title}
                          </span>

                          {buildEval.allowed ? (
                            <span className="font-mono text-[10px] text-emerald-300 font-medium shrink-0">
                              Ready
                            </span>
                          ) : hasMissingPrereqs ? (
                            <span className="font-mono text-[10px] text-amber-300 inline-flex items-center gap-1 shrink-0">
                              <Lock className="w-3 h-3" />
                              Locked
                            </span>
                          ) : (
                            <span className="font-mono text-[10px] text-slate-400 inline-flex items-center gap-1 tabular-nums shrink-0">
                              <Timer className="w-3 h-3" />
                              {formatRefineryDuration(
                                tier1.buildDurationSeconds,
                              )}
                            </span>
                          )}
                        </div>

                        <div className="font-mono text-[10px] text-slate-400 truncate tabular-nums">
                          Mk I
                          {hasMissingPrereqs
                            ? ` · Needs ${buildEval.missingPrerequisites
                                .map(
                                  (id) => STATION_DECK_CATALOG[id].shortName,
                                )
                                .join(', ')}`
                            : ` · ${formatRefineryDuration(tier1.buildDurationSeconds)} · ${tier1.effectSummary}`}
                        </div>
                      </div>

                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                          isOpen ? 'rotate-180 text-slate-300' : ''
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div className="relative overflow-hidden px-3.5 pb-3.5 pt-2.5 border-t border-slate-800/75 space-y-2.5">
                        <DeckVisualBackdrop
                          deckId={deckId}
                          isBlueprint
                          signals={deckVisualSignals}
                        />
                        <div className="relative z-10 space-y-2.5">
                          <p className="text-xs text-slate-300/90 leading-relaxed">
                            {tier1.effectSummary}
                          </p>

                          {renderCostPills(tier1.credits, tier1.materials)}

                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
                            <span className="text-[11px] text-slate-400">
                              {buildEval.allowed
                                ? 'Materials & Credits ready.'
                                : buildEval.reason}
                            </span>
                            <button
                              type="button"
                              disabled={!buildEval.allowed}
                              onClick={() => {
                                onBuildOrUpgradeDeck?.(deckId);
                                setBuildMenuOpen(false);
                                setExpandedBuildDeckId(null);
                              }}
                              className={`w-full sm:w-auto px-3.5 py-2 rounded-xl border font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors ${
                                buildEval.allowed
                                  ? 'border-emerald-400/65 bg-emerald-600/25 hover:bg-emerald-500/35 text-emerald-100 cursor-pointer'
                                  : 'border-slate-800 bg-ui-base/60 text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              <Hammer className="w-3.5 h-3.5" />
                              Construct Deck
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
