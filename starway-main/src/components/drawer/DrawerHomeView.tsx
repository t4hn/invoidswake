import React from 'react';
import { Anchor, Coins } from 'lucide-react';
import { SectorData, UniverseState } from '../../types/universe';
import { formatCredits } from '../../simulation/contracts';
import { getShipCargoCapacity } from '../../simulation/inventory';
import { getLogbookProgressStats } from '../../simulation/logbook';
import { getActiveOwnedShip } from '../../simulation/ships';
import {
  formatTransponderShipName,
  getPolityTypeSpec,
  resolvePlayerPrimaryColor,
} from '../../simulation/identity';
import { formatRegionLabel } from '../../simulation/worldGen';
import { EmpireEmblemBadge } from '../galaxySetup/EmpireEmblemBadge';
import { formatSignedCoord } from './DrawerShared';
import { ShipOsAppIcon } from './ShipOsAppIcon';

export interface DrawerHomeViewProps {
  state: UniverseState;
  sector: SectorData;
  unscannedInRangeCount: number;
  onOpenStarChart: () => void;
  onOpenSystemMap: () => void;
  onOpenTelemetry: () => void;
  onOpenOptions: () => void;
  onOpenScanner: () => void;
  onOpenLogbook: () => void;
  onOpenCargo: () => void;
  onOpenComms: () => void;
}

export const DrawerHomeView: React.FC<DrawerHomeViewProps> = ({
  state,
  sector,
  unscannedInRangeCount,
  onOpenStarChart,
  onOpenSystemMap,
  onOpenTelemetry,
  onOpenOptions,
  onOpenScanner,
  onOpenLogbook,
  onOpenCargo,
  onOpenComms,
}) => {
  const activeOwnedShip = getActiveOwnedShip(
    state.hangarShips,
    state.activeShipId,
  );
  const playerPrimary = resolvePlayerPrimaryColor(state);
  const polity = getPolityTypeSpec(state.playerIdentity.polityType);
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
      <div
        className="rounded-xl border bg-ui-card/85 px-3.5 py-2.5 flex items-center gap-3"
        style={{
          borderColor: `${playerPrimary}55`,
          boxShadow: `inset 0 0 20px ${playerPrimary}10`,
        }}
      >
        <EmpireEmblemBadge
          heraldry={state.playerIdentity.heraldry}
          size="sm"
          label={`${state.playerIdentity.empireName} emblem`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="px-1 py-0.2 rounded font-mono text-[9.5px] font-semibold border shrink-0"
              style={{
                color: state.playerIdentity.heraldry.accentColor,
                borderColor: `${playerPrimary}80`,
                backgroundColor: `${playerPrimary}1F`,
              }}
            >
              [{state.playerIdentity.shortCode}]
            </span>
            <span className="font-display text-xs sm:text-sm font-semibold text-slate-100 truncate">
              {state.playerIdentity.empireName}
            </span>
          </div>
          <div className="font-mono text-[10.5px] text-slate-400 truncate mt-0.5">
            {polity.label} · Cmdr. {state.playerIdentity.commanderName} (
            &ldquo;{state.playerIdentity.commanderCallsign}&rdquo;)
          </div>
        </div>
      </div>

      {state.ship.isDocked && state.ship.dockedStationName && (
        <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/35 px-4 py-3 flex items-center gap-2.5">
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
              {formatTransponderShipName(
                state.playerIdentity,
                activeOwnedShip.customName,
              )}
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
          <div className="relative w-full aspect-square rounded-2xl border border-sky-500/45 bg-[#07101E] overflow-hidden group-hover:border-sky-400/80 group-hover:scale-[1.03] group-active:scale-95 transition-all duration-150 shadow-md group-focus-visible:ring-2 group-focus-visible:ring-sky-400">
            <ShipOsAppIcon appId="STAR_CHART" />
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
          <div className="relative w-full aspect-square rounded-2xl border border-cyan-500/45 bg-[#07101E] overflow-hidden group-hover:border-cyan-400/80 group-hover:scale-[1.03] group-active:scale-95 transition-all duration-150 shadow-md group-focus-visible:ring-2 group-focus-visible:ring-cyan-400">
            <ShipOsAppIcon appId="SYSTEM_MAP" />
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
          <div className="relative w-full aspect-square rounded-2xl border border-emerald-500/40 bg-[#07101E] overflow-hidden group-hover:border-emerald-400/80 group-hover:scale-[1.03] group-active:scale-95 transition-all duration-150 shadow-md group-focus-visible:ring-2 group-focus-visible:ring-emerald-400">
            <ShipOsAppIcon appId="TELEMETRY" />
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
          <div className="relative w-full aspect-square rounded-2xl border border-slate-700/85 bg-[#07101E] overflow-hidden group-hover:border-sky-400/70 group-hover:scale-[1.03] group-active:scale-95 transition-all duration-150 shadow-md group-focus-visible:ring-2 group-focus-visible:ring-sky-400">
            <ShipOsAppIcon appId="OPTIONS" />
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
          <div className="relative w-full aspect-square rounded-2xl border border-cyan-500/45 bg-[#07101E] overflow-hidden group-hover:border-cyan-400/80 group-hover:scale-[1.03] group-active:scale-95 transition-all duration-150 shadow-md group-focus-visible:ring-2 group-focus-visible:ring-cyan-400">
            <ShipOsAppIcon appId="SCANNER" />
            {unscannedInRangeCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-md bg-cyan-400 text-[#050A14] font-mono text-[10px] font-semibold flex items-center justify-center tabular-nums shadow">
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
          <div className="relative w-full aspect-square rounded-2xl border border-amber-500/45 bg-[#07101E] overflow-hidden group-hover:border-amber-400/80 group-hover:scale-[1.03] group-active:scale-95 transition-all duration-150 shadow-md group-focus-visible:ring-2 group-focus-visible:ring-amber-400">
            <ShipOsAppIcon appId="LOGBOOK" />
            <span className="absolute bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded bg-[#050C17]/85 border border-amber-500/35 font-mono text-[9px] text-amber-200 tabular-nums leading-tight">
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
          <div className="relative w-full aspect-square rounded-2xl border border-orange-500/45 bg-[#07101E] overflow-hidden group-hover:border-orange-400/80 group-hover:scale-[1.03] group-active:scale-95 transition-all duration-150 shadow-md group-focus-visible:ring-2 group-focus-visible:ring-orange-400">
            <ShipOsAppIcon appId="CARGO" />
            <span className="absolute bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded bg-[#050C17]/85 border border-orange-500/35 font-mono text-[9px] text-orange-200 tabular-nums leading-tight">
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
          <div className="relative w-full aspect-square rounded-2xl border border-purple-500/45 bg-[#07101E] overflow-hidden group-hover:border-purple-400/80 group-hover:scale-[1.03] group-active:scale-95 transition-all duration-150 shadow-md group-focus-visible:ring-2 group-focus-visible:ring-purple-400">
            <ShipOsAppIcon appId="COMMS" />
            <span className="absolute bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded bg-[#050C17]/85 border border-purple-500/35 font-mono text-[9px] text-purple-200 tabular-nums leading-tight">
              {state.activeContracts.length}/3
            </span>
            {commsBadgeCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-md bg-emerald-400 text-[#050A14] font-mono text-[10px] font-semibold flex items-center justify-center tabular-nums shadow">
                {commsBadgeCount}
              </span>
            )}
          </div>
          <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
            Comms
          </span>
        </button>
      </div>
    </>
  );
};
