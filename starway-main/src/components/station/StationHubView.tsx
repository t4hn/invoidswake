import React from 'react';
import {
  ChevronRight,
  Compass,
  Flame,
  Package,
  Rocket,
  Wrench,
} from 'lucide-react';
import { UniverseState } from '../../types/universe';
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
  countAffordableUpgrades,
  getMaxPossibleUpgradeTiers,
  getTotalInstalledUpgradeTiers,
} from '../../simulation/upgrades';

export type StationDeckId =
  | 'HUB'
  | 'BRIDGE'
  | 'SHIPYARD'
  | 'REPAIR_UPGRADE'
  | 'REFINERY'
  | 'STORAGE';

export interface StationHubViewProps {
  state: UniverseState;
  stationLabel: string;
  onSelectDeck: (deck: Exclude<StationDeckId, 'HUB'>) => void;
}

interface DeckCardDescriptor {
  id: Exclude<StationDeckId, 'HUB'>;
  deckCode: string;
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
  onSelectDeck,
}) => {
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

  const decks: DeckCardDescriptor[] = [
    {
      id: 'BRIDGE',
      deckCode: 'DECK 01',
      title: 'Command Bridge',
      subtitle: 'Station Operations & Comms Relay',
      description:
        'Orbital traffic command, sector relay status, and future station administration & contracts.',
      accentBorder: 'border-sky-500/35 hover:border-sky-400/65',
      accentBg: 'bg-ui-card/85 hover:bg-ui-band/90',
      accentText: 'text-sky-300',
      iconBg: 'border-sky-500/35 bg-sky-950/50 text-sky-300',
      icon: Compass,
      badges: [
        {
          label: `Sector (${state.homeBase?.q ?? state.currentGridX}, ${state.homeBase?.r ?? state.currentGridY})`,
          tone: 'sky',
        },
        { label: 'Standby · Coming Soon', tone: 'neutral' },
      ],
    },
    {
      id: 'SHIPYARD',
      deckCode: 'DECK 02',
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
    {
      id: 'REPAIR_UPGRADE',
      deckCode: 'DECK 03',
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
    {
      id: 'REFINERY',
      deckCode: 'DECK 04',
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
    {
      id: 'STORAGE',
      deckCode: 'DECK 05',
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
  ];

  return (
    <div className="space-y-4">
      {/* Station Directory Intro Banner */}
      <div className="rounded-xl border border-slate-800/90 bg-ui-band/75 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-amber-300/90">
            Orbital Deck Directory · {stationLabel}
          </div>
          <p className="text-xs text-slate-300 mt-0.5">
            Select a station level below to access command, fleet hangars,
            repairs &amp; upgrades, ore refining, or cargo storage.
          </p>
        </div>
        {!state.ship.isDocked && (
          <span className="px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-950/45 font-mono text-[10px] uppercase tracking-wider text-amber-200">
            Read-Only · Dock to Modify
          </span>
        )}
      </div>

      {/* Vertical Elevator / Deck Stack */}
      <div className="relative pl-5 sm:pl-7 space-y-3">
        {/* Vertical station spine conduit */}
        <div
          aria-hidden="true"
          className="absolute left-2 sm:left-3 top-4 bottom-4 w-px bg-gradient-to-b from-sky-500/45 via-amber-500/40 to-teal-500/45"
        />

        {decks.map((deck) => {
          const Icon = deck.icon;
          return (
            <button
              key={deck.id}
              type="button"
              onClick={() => onSelectDeck(deck.id)}
              className={`group relative w-full text-left rounded-2xl border p-4 sm:p-4.5 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 active:scale-[0.995] ${deck.accentBorder} ${deck.accentBg}`}
            >
              {/* Conduit node indicator on the vertical spine */}
              <span
                aria-hidden="true"
                className="absolute -left-[18px] sm:-left-[22px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border border-slate-600 bg-ui-base group-hover:border-sky-300 group-hover:bg-sky-400/40 transition-colors"
              />

              <div className="flex items-start gap-3.5 sm:gap-4">
                <div
                  className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl border shrink-0 flex items-center justify-center transition-transform duration-150 group-hover:scale-105 ${deck.iconBg}`}
                >
                  <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
                      <span
                        className={`font-mono text-[10px] font-semibold uppercase tracking-[0.16em] ${deck.accentText}`}
                      >
                        {deck.deckCode}
                      </span>
                      <h3 className="font-display text-base sm:text-lg font-semibold text-slate-50 truncate">
                        {deck.title}
                      </h3>
                    </div>
                    <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-slate-200 group-hover:translate-x-0.5 transition-all shrink-0" />
                  </div>

                  <div className="font-mono text-[10.5px] uppercase tracking-wider text-slate-400 mt-0.5">
                    {deck.subtitle}
                  </div>
                  <p className="text-xs text-slate-300/85 mt-1.5 leading-relaxed">
                    {deck.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 mt-3">
                    {deck.badges.map((badge, idx) => (
                      <span
                        key={idx}
                        className={`px-2 py-0.5 rounded-md border font-mono text-[10px] tabular-nums ${getBadgeClass(badge.tone)}`}
                      >
                        {badge.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
