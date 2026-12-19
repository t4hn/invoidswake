import React from 'react';
import {
  Activity,
  Anchor,
  BookOpen,
  Coins,
  Map as MapIcon,
  Orbit,
  Package,
  Radar,
  Radio,
  Sliders,
} from 'lucide-react';
import { SectorData, UniverseState } from '../../types/universe';
import { formatCredits } from '../../simulation/contracts';
import { getShipCargoCapacity } from '../../simulation/inventory';
import { getLogbookProgressStats } from '../../simulation/logbook';
import { getActiveOwnedShip } from '../../simulation/ships';
import { formatRegionLabel } from '../../simulation/worldGen';
import { formatSignedCoord, OFFLINE_TILES } from './DrawerShared';

export interface DrawerHomeViewProps {
  state: UniverseState;
  sector: SectorData;
  unscannedInRangeCount: number;
  onUndock: () => void;
  onOpenStarChart: () => void;
  onOpenSystemMap: () => void;
  onOpenTelemetry: () => void;
  onOpenOptions: () => void;
  onOpenScanner: () => void;
  onOpenLogbook: () => void;
  onOpenCargo: () => void;
  onOpenComms: () => void;
  onOfflineSubsystemTap: (subsystemName: string) => void;
}

export const DrawerHomeView: React.FC<DrawerHomeViewProps> = ({
  state,
  sector,
  unscannedInRangeCount,
  onUndock,
  onOpenStarChart,
  onOpenSystemMap,
  onOpenTelemetry,
  onOpenOptions,
  onOpenScanner,
  onOpenLogbook,
  onOpenCargo,
  onOpenComms,
  onOfflineSubsystemTap,
}) => {
  const activeOwnedShip = getActiveOwnedShip(
    state.hangarShips,
    state.activeShipId,
  );
  let visitedCount = 0;
  for (const val of Object.values(state.discovery)) {
    if (val === 'VISITED') visitedCount++;
  }
  const logbookStats = getLogbookProgressStats(state.logbook);
  const maxCargoSlots = getShipCargoCapacity(activeOwnedShip, state);
  const usedCargoSlots = activeOwnedShip.cargo.length;
  const readyContractsCount = state.activeContracts.filter(
    (c) => c.status === 'COMPLETED',
  ).length;
  const unresolvedLeadsCount = state.salvageLeads.filter(
    (l) => !l.resolved,
  ).length;
  const commsBadgeCount = readyContractsCount + unresolvedLeadsCount;

  return (
    <>
      {state.ship.isDocked && state.ship.dockedStationName && (
        <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/35 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg border border-emerald-400/45 bg-emerald-500/15 flex items-center justify-center shrink-0">
              <Anchor className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="font-mono text-[10px] tracking-wider text-emerald-300 uppercase">
                Docked · Station-Keeping Active
              </div>
              <div className="font-display text-sm font-semibold text-emerald-50 truncate">
                {state.ship.dockedStationName}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onUndock}
            className="h-8 px-3 rounded-lg border border-emerald-400/45 bg-emerald-900/40 hover:bg-emerald-800/55 text-emerald-100 font-display text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Undock
          </button>
        </div>
      )}

      <div className="rounded-xl border border-slate-800/90 bg-ui-card/85 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <div className="font-mono text-xs text-sky-400 tabular-nums">
              SECTOR ({state.currentGridX}, {state.currentGridY}) ·{' '}
              {formatRegionLabel(sector.regionKind)}
            </div>
            <div className="font-display text-lg font-semibold text-slate-50 truncate mt-0.5">
              {sector.name}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[11px] text-slate-500">Charted</div>
            <div className="font-mono text-sm font-medium text-slate-200 tabular-nums">
              {visitedCount} {visitedCount === 1 ? 'sector' : 'sectors'}
            </div>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-slate-800/80 grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
          <div className="min-w-0">
            <div className="text-[10px] text-slate-500">Vessel</div>
            <div className="text-slate-200 mt-0.5 truncate">
              {activeOwnedShip.customName}
            </div>
          </div>
          <div className="text-center min-w-0">
            <div className="text-[10px] text-slate-500">Local Pos</div>
            <div className="text-slate-200 mt-0.5 truncate">
              ({formatSignedCoord(state.ship.x)},{' '}
              {formatSignedCoord(state.ship.y)})
            </div>
          </div>
          <div className="text-right min-w-0">
            <div className="text-[10px] text-slate-500">Credits</div>
            <div className="text-amber-300 mt-0.5 truncate inline-flex items-center justify-end gap-1">
              <Coins className="w-3 h-3 shrink-0" />
              <span>{formatCredits(state.credits)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3">
        <button
          type="button"
          onClick={onOpenStarChart}
          className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
        >
          <div className="w-full aspect-square rounded-2xl border border-sky-500/40 bg-ui-accent-bg group-hover:bg-ui-accent-hover group-active:scale-95 transition-all duration-150 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-sky-400">
            <MapIcon className="w-6 h-6 text-sky-300" />
          </div>
          <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
            Star Chart
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenSystemMap}
          className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
        >
          <div className="w-full aspect-square rounded-2xl border border-cyan-500/40 bg-[#0B2235] group-hover:bg-[#10304A] group-active:scale-95 transition-all duration-150 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-cyan-400">
            <Orbit className="w-6 h-6 text-cyan-300" />
          </div>
          <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
            System Map
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenTelemetry}
          className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
        >
          <div className="w-full aspect-square rounded-2xl border border-emerald-500/35 bg-[#0C212A] group-hover:bg-[#112D38] group-active:scale-95 transition-all duration-150 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-sky-400">
            <Activity className="w-6 h-6 text-emerald-300" />
          </div>
          <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
            Telemetry
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenOptions}
          className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
        >
          <div className="w-full aspect-square rounded-2xl border border-slate-700/80 bg-ui-control group-hover:bg-ui-hover group-active:scale-95 transition-all duration-150 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-sky-400">
            <Sliders className="w-6 h-6 text-slate-200" />
          </div>
          <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
            Options
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenScanner}
          className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
        >
          <div className="relative w-full aspect-square rounded-2xl border border-cyan-500/45 bg-[#092130] group-hover:bg-[#0D2E42] group-active:scale-95 transition-all duration-150 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-cyan-400">
            <Radar className="w-6 h-6 text-cyan-300" />
            {unscannedInRangeCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-md bg-cyan-400 text-[#050A14] font-mono text-[10px] font-semibold flex items-center justify-center tabular-nums">
                {unscannedInRangeCount}
              </span>
            )}
          </div>
          <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
            Scanner
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenLogbook}
          className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
        >
          <div className="relative w-full aspect-square rounded-2xl border border-amber-500/40 bg-[#211A0C] group-hover:bg-[#2E2411] group-active:scale-95 transition-all duration-150 flex flex-col items-center justify-center gap-0.5 group-focus-visible:ring-2 group-focus-visible:ring-amber-400">
            <BookOpen className="w-5 h-5 text-amber-300" />
            <span className="font-mono text-[9.5px] text-amber-200/80 tabular-nums">
              {logbookStats.discoveredCount}/{logbookStats.totalCount}
            </span>
          </div>
          <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
            Logbook
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenCargo}
          className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
        >
          <div className="relative w-full aspect-square rounded-2xl border border-orange-500/40 bg-[#23160D] group-hover:bg-[#311F13] group-active:scale-95 transition-all duration-150 flex flex-col items-center justify-center gap-0.5 group-focus-visible:ring-2 group-focus-visible:ring-orange-400">
            <Package className="w-5 h-5 text-orange-300" />
            <span className="font-mono text-[9.5px] text-orange-200/85 tabular-nums">
              {usedCargoSlots}/{maxCargoSlots}
            </span>
          </div>
          <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
            Cargo
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenComms}
          className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
        >
          <div className="relative w-full aspect-square rounded-2xl border border-purple-500/45 bg-[#1B122B] group-hover:bg-[#26193C] group-active:scale-95 transition-all duration-150 flex flex-col items-center justify-center gap-0.5 group-focus-visible:ring-2 group-focus-visible:ring-purple-400">
            <Radio className="w-5 h-5 text-purple-300" />
            <span className="font-mono text-[9.5px] text-purple-200/85 tabular-nums">
              {state.activeContracts.length}/3
            </span>
            {commsBadgeCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-md bg-emerald-400 text-[#050A14] font-mono text-[10px] font-semibold flex items-center justify-center tabular-nums">
                {commsBadgeCount}
              </span>
            )}
          </div>
          <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
            Comms
          </span>
        </button>

        {OFFLINE_TILES.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.id}
              type="button"
              onClick={() => onOfflineSubsystemTap(tile.label)}
              className="group flex flex-col items-center gap-1.5 opacity-55 hover:opacity-75 transition-opacity focus-visible:outline-none cursor-pointer"
            >
              <div className="relative w-full aspect-square rounded-2xl border border-slate-800/90 bg-ui-card group-active:scale-95 transition-transform duration-150 flex flex-col items-center justify-center gap-1 group-focus-visible:ring-2 group-focus-visible:ring-slate-500">
                <Icon className="w-5 h-5 text-slate-400" />
                <span className="font-mono text-[8px] tracking-wider text-slate-500">
                  OFFLINE
                </span>
              </div>
              <span className="font-display text-[11px] sm:text-xs font-medium text-slate-400 text-center leading-tight whitespace-nowrap">
                {tile.label}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
};
