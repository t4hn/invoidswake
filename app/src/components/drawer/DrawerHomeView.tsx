import React from 'react';
import { Anchor, Coins, Fuel } from 'lucide-react';
import { SectorData, UniverseState } from '../../types/universe';
import { formatCredits } from '../../simulation/contracts';
import {
  estimateCruiseHexRange,
  getCommanderLevelInfo,
  LOW_CRUISE_FUEL_RATIO,
} from '../../simulation/engine';
import { getShipCargoCapacity } from '../../simulation/inventory';
import { getLogbookProgressStats } from '../../simulation/logbook';
import { getActiveOwnedShip, getEffectiveShipSpec } from '../../simulation/ships';
import {
  formatTransponderShipName,
  resolvePlayerPrimaryColor,
} from '../../simulation/identity';
import { formatRegionLabel } from '../../simulation/worldGen';
import { EmpireEmblemBadge } from '../galaxySetup/EmpireEmblemBadge';
import { formatLastSavedLabel, formatSignedCoord } from './DrawerShared';
import { ShipOsAppIcon, ShipOsAppId } from './ShipOsAppIcon';

export const DEFAULT_SHIP_OS_APP_ORDER: readonly ShipOsAppId[] = [
  'STAR_CHART',
  'SYSTEM_MAP',
  'COMMANDER',
  'TELEMETRY',
  'SCANNER',
  'LOGBOOK',
  'CARGO',
  'COMMS',
  'OPTIONS',
  'ADMIN',
];

interface ShipOsAppTileConfig {
  label: string;
  hoverBorderClass: string;
  focusRingClass: string;
  hoverGlowClass: string;
  caption?: string;
  captionColorClass?: string;
  badgeCount?: number;
  badgeClass?: string;
  onClick: () => void;
}

export interface DrawerHomeViewProps {
  state: UniverseState;
  sector: SectorData;
  unscannedInRangeCount: number;
  lastSavedAt: number | null;
  nowTick: number;
  appOrder?: readonly ShipOsAppId[];
  onOpenStarChart: () => void;
  onOpenSystemMap: () => void;
  onOpenCommander: () => void;
  onOpenTelemetry: () => void;
  onOpenOptions: () => void;
  onOpenScanner: () => void;
  onOpenLogbook: () => void;
  onOpenCargo: () => void;
  onOpenComms: () => void;
  onOpenAdminConsole: () => void;
}

export const DrawerHomeView: React.FC<DrawerHomeViewProps> = ({
  state,
  sector,
  unscannedInRangeCount,
  lastSavedAt,
  nowTick,
  appOrder = DEFAULT_SHIP_OS_APP_ORDER,
  onOpenStarChart,
  onOpenSystemMap,
  onOpenCommander,
  onOpenTelemetry,
  onOpenOptions,
  onOpenScanner,
  onOpenLogbook,
  onOpenCargo,
  onOpenComms,
  onOpenAdminConsole,
}) => {
  const activeOwnedShip = getActiveOwnedShip(
    state.hangarShips,
    state.activeShipId,
  );
  const playerPrimary = resolvePlayerPrimaryColor(state);
  let visitedCount = 0;
  for (const val of Object.values(state.discovery)) {
    if (val === 'VISITED') visitedCount++;
  }
  const logbookStats = getLogbookProgressStats(state.logbook);
  const commanderLevel = getCommanderLevelInfo(
    state.progression?.totalXp ?? 0,
  ).level;
  const maxCargoSlots = getShipCargoCapacity(activeOwnedShip, state);
  const usedCargoSlots = activeOwnedShip.cargo.length;
  const readyContractsCount = state.activeContracts.filter(
    (c) => c.status === 'COMPLETED',
  ).length;
  const unresolvedLeadsCount = state.salvageLeads.filter(
    (l) => !l.resolved,
  ).length;
  const commsBadgeCount = readyContractsCount + unresolvedLeadsCount;
  const isDocked = Boolean(state.ship.isDocked && state.ship.dockedStationName);

  const appConfigs: Record<ShipOsAppId, ShipOsAppTileConfig> = {
    STAR_CHART: {
      label: 'Star Chart',
      hoverBorderClass: 'group-hover:border-sky-400/75',
      focusRingClass: 'group-focus-visible:ring-sky-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(56,189,248,0.22)]',
      onClick: onOpenStarChart,
    },
    SYSTEM_MAP: {
      label: 'System Map',
      hoverBorderClass: 'group-hover:border-cyan-400/75',
      focusRingClass: 'group-focus-visible:ring-cyan-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(34,211,238,0.22)]',
      onClick: onOpenSystemMap,
    },
    COMMANDER: {
      label: 'Commander',
      hoverBorderClass: 'group-hover:border-emerald-400/75',
      focusRingClass: 'group-focus-visible:ring-emerald-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(52,211,153,0.22)]',
      caption: `Lv ${commanderLevel}`,
      captionColorClass: 'text-emerald-300/80',
      onClick: onOpenCommander,
    },
    TELEMETRY: {
      label: 'Telemetry',
      hoverBorderClass: 'group-hover:border-emerald-400/75',
      focusRingClass: 'group-focus-visible:ring-emerald-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(52,211,153,0.22)]',
      onClick: onOpenTelemetry,
    },
    OPTIONS: {
      label: 'Options',
      hoverBorderClass: 'group-hover:border-sky-400/70',
      focusRingClass: 'group-focus-visible:ring-sky-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(56,189,248,0.18)]',
      onClick: onOpenOptions,
    },
    ADMIN: {
      label: 'Admin',
      hoverBorderClass: 'group-hover:border-emerald-400/75',
      focusRingClass: 'group-focus-visible:ring-emerald-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(16,185,129,0.22)]',
      caption: 'F9 / ~',
      captionColorClass: 'text-emerald-300/70',
      onClick: onOpenAdminConsole,
    },
    SCANNER: {
      label: 'Scanner',
      hoverBorderClass: 'group-hover:border-cyan-400/75',
      focusRingClass: 'group-focus-visible:ring-cyan-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(34,211,238,0.22)]',
      badgeCount: unscannedInRangeCount,
      badgeClass: 'bg-cyan-400 text-[#050A14]',
      onClick: onOpenScanner,
    },
    LOGBOOK: {
      label: 'Logbook',
      hoverBorderClass: 'group-hover:border-amber-400/75',
      focusRingClass: 'group-focus-visible:ring-amber-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(251,191,36,0.2)]',
      caption: `${logbookStats.discoveredCount}/${logbookStats.totalCount}`,
      captionColorClass: 'text-amber-300/75',
      onClick: onOpenLogbook,
    },
    CARGO: {
      label: 'Cargo',
      hoverBorderClass: 'group-hover:border-orange-400/75',
      focusRingClass: 'group-focus-visible:ring-orange-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(251,146,60,0.2)]',
      caption: `${usedCargoSlots}/${maxCargoSlots}`,
      captionColorClass: 'text-orange-300/75',
      onClick: onOpenCargo,
    },
    COMMS: {
      label: 'Comms',
      hoverBorderClass: 'group-hover:border-purple-400/75',
      focusRingClass: 'group-focus-visible:ring-purple-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(192,132,252,0.22)]',
      caption: `${state.activeContracts.length}/3`,
      captionColorClass: 'text-purple-300/75',
      badgeCount: commsBadgeCount,
      badgeClass: 'bg-emerald-400 text-[#050A14]',
      onClick: onOpenComms,
    },
  };

  return (
    <div className="flex-1 flex flex-col gap-4">
      {/* Compact Commander Identity & Credits Strip */}
      <div
        className="rounded-2xl border bg-ui-card/75 backdrop-blur-sm px-3 py-2 flex items-center justify-between gap-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
        style={{ borderColor: `${playerPrimary}45` }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <EmpireEmblemBadge
            heraldry={state.playerIdentity.heraldry}
            size="sm"
            label={`${state.playerIdentity.empireName} emblem`}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="px-1.5 py-[1px] rounded font-mono text-[9.5px] font-semibold border shrink-0 leading-tight"
                style={{
                  color: state.playerIdentity.heraldry.accentColor,
                  borderColor: `${playerPrimary}70`,
                  backgroundColor: `${playerPrimary}1A`,
                }}
              >
                {state.playerIdentity.shortCode}
              </span>
              <span className="font-display text-xs sm:text-sm font-semibold text-slate-100 truncate">
                {state.playerIdentity.empireName}
              </span>
            </div>
            <div className="font-mono text-[10px] text-slate-400 truncate mt-0.5">
              &ldquo;{state.playerIdentity.commanderCallsign}&rdquo;
            </div>
          </div>
        </div>

        <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-amber-500/30 bg-amber-950/30 font-mono text-xs font-medium text-amber-300 tabular-nums shrink-0">
          <Coins className="w-3.5 h-3.5 shrink-0 text-amber-400/90" />
          <span>{formatCredits(state.credits)}</span>
        </div>
      </div>

      {/* Unified Navigation & Vessel Status Widget */}
      <div
        className={`rounded-2xl border p-4 backdrop-blur-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] ${
          isDocked
            ? 'border-emerald-500/35 bg-gradient-to-br from-emerald-950/30 via-ui-card/85 to-ui-card/80'
            : 'border-slate-700/60 bg-ui-card/80'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {isDocked ? (
              <div className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-medium text-emerald-300 tracking-wide">
                <Anchor className="w-3 h-3 shrink-0" />
                <span className="truncate">{state.ship.dockedStationName}</span>
              </div>
            ) : (
              <div className="font-mono text-[10.5px] text-sky-400 tabular-nums">
                SECTOR ({state.currentGridX}, {state.currentGridY}) ·{' '}
                {formatRegionLabel(sector.regionKind)}
              </div>
            )}

            <div className="font-display text-xl font-semibold tracking-tight text-slate-50 truncate mt-0.5">
              {sector.name}
            </div>

            {isDocked && (
              <div className="font-mono text-[10.5px] text-slate-400 tabular-nums mt-0.5">
                Sector ({state.currentGridX}, {state.currentGridY}) ·{' '}
                {formatRegionLabel(sector.regionKind)}
              </div>
            )}
          </div>

          <div className="text-right shrink-0 pt-0.5">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
              Charted
            </div>
            <div className="font-mono text-sm font-medium text-slate-200 tabular-nums mt-0.5">
              {visitedCount}
            </div>
          </div>
        </div>

        <div className="mt-3.5 pt-3 border-t border-slate-800/75 grid grid-cols-2 gap-3 font-mono tabular-nums">
          <div className="min-w-0">
            <div className="text-[9.5px] uppercase tracking-wider text-slate-500">
              Vessel
            </div>
            <div className="text-xs text-slate-200 mt-0.5 truncate">
              {formatTransponderShipName(
                state.playerIdentity,
                activeOwnedShip.customName,
              )}
            </div>
          </div>
          <div className="text-right min-w-0">
            <div className="text-[9.5px] uppercase tracking-wider text-slate-500">
              Local Pos
            </div>
            <div className="text-xs text-slate-200 mt-0.5 truncate">
              {formatSignedCoord(state.ship.x)},{' '}
              {formatSignedCoord(state.ship.y)}
            </div>
          </div>
        </div>

        {/* Cruise Fuel Gauge */}
        {(() => {
          const activeSpec = getEffectiveShipSpec(activeOwnedShip);
          const maxFuel = activeSpec.maxCruiseFuel;
          const currentFuel = Math.max(
            0,
            Math.min(
              maxFuel,
              state.ship.cruiseFuel ?? activeOwnedShip.cruiseFuel ?? maxFuel,
            ),
          );
          const fuelRatio = maxFuel > 0 ? currentFuel / maxFuel : 0;
          const fuelPct = Math.round(fuelRatio * 100);
          const hexRange = estimateCruiseHexRange(currentFuel);
          const isEmpty = currentFuel <= 0.05;
          const isLow = !isEmpty && fuelRatio <= LOW_CRUISE_FUEL_RATIO;
          return (
            <div className="mt-3 pt-2.5 border-t border-slate-800/75 space-y-1.5">
              <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <Fuel
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isEmpty
                        ? 'text-rose-400'
                        : isLow
                          ? 'text-amber-300'
                          : 'text-cyan-300'
                    }`}
                  />
                  <span className="uppercase tracking-wider text-[9.5px]">
                    Cruise Fuel
                  </span>
                </span>
                <span
                  className={
                    isEmpty
                      ? 'text-rose-300 font-semibold'
                      : isLow
                        ? 'text-amber-200 font-medium'
                        : 'text-cyan-200'
                  }
                >
                  {Math.round(currentFuel)} / {maxFuel} u · ~
                  {hexRange.toFixed(1)} hex
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    isEmpty
                      ? 'bg-rose-500'
                      : isLow
                        ? 'bg-amber-400'
                        : 'bg-gradient-to-r from-sky-400 to-cyan-300'
                  }`}
                  style={{ width: `${fuelPct}%` }}
                />
              </div>
            </div>
          );
        })()}
      </div>

      {/* Ship Systems App Launcher Grid */}
      <div className="pt-1">
        <div className="flex items-center justify-between px-0.5 mb-2.5">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500">
            Systems
          </span>
          <span className="font-mono text-[10px] text-slate-600 tabular-nums">
            {appOrder.length} apps
          </span>
        </div>

        <div className="grid grid-cols-4 gap-x-3 gap-y-4">
          {appOrder.map((appId) => {
            const item = appConfigs[appId];
            if (!item) return null;
            const hasBadge =
              typeof item.badgeCount === 'number' && item.badgeCount > 0;

            return (
              <button
                key={appId}
                type="button"
                onClick={item.onClick}
                className="group flex flex-col items-center gap-1.5 focus-visible:outline-none cursor-pointer"
              >
                <div className="relative w-full">
                  <div
                    className={`relative w-full aspect-square rounded-2xl border border-slate-700/55 bg-[#07101E] overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_4px_12px_rgba(0,0,0,0.28)] group-hover:scale-[1.04] group-active:scale-95 transition-all duration-150 group-focus-visible:ring-2 ${item.hoverBorderClass} ${item.hoverGlowClass} ${item.focusRingClass}`}
                  >
                    <ShipOsAppIcon appId={appId} />
                  </div>
                  {hasBadge && (
                    <span
                      className={`absolute -top-1 -right-1 min-w-[19px] h-[19px] px-1 rounded-full font-mono text-[10px] font-bold flex items-center justify-center tabular-nums shadow-md ring-2 ring-ui-base ${item.badgeClass ?? 'bg-cyan-400 text-[#050A14]'}`}
                    >
                      {item.badgeCount}
                    </span>
                  )}
                </div>

                <div className="flex flex-col items-center leading-tight min-w-0 w-full">
                  <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 group-hover:text-white text-center truncate w-full transition-colors">
                    {item.label}
                  </span>
                  {item.caption && (
                    <span
                      className={`font-mono text-[9.5px] tabular-nums mt-0.5 ${item.captionColorClass ?? 'text-slate-500'}`}
                    >
                      {item.caption}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom OS Status Strip */}
      <div className="mt-auto pt-3 border-t border-slate-800/70 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-500">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              lastSavedAt ? 'bg-emerald-400/80' : 'bg-slate-600'
            }`}
          />
          <span className="truncate">
            {formatLastSavedLabel(lastSavedAt, nowTick)}
          </span>
        </div>
        <span className="hidden sm:inline text-slate-600">ESC to close</span>
      </div>
    </div>
  );
};
