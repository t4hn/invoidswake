import React from 'react';
import { Coins, Fuel } from 'lucide-react';
import { UniverseState } from '../../types/universe';
import { formatCredits } from '../../simulation/contracts';
import { LOW_CRUISE_FUEL_RATIO } from '../../simulation/engine';
import { getActiveOwnedShip, getEffectiveShipSpec } from '../../simulation/ships';
import { formatLastSavedLabel } from './DrawerShared';
import { ShipOsAppIcon, ShipOsAppId } from './ShipOsAppIcon';

export const DEFAULT_SHIP_OS_APP_ORDER: readonly ShipOsAppId[] = [
  'SHIP_STATUS',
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
  badgeCount?: number;
  badgeClass?: string;
  onClick: () => void;
}

export interface DrawerHomeViewProps {
  state: UniverseState;
  unscannedInRangeCount: number;
  lastSavedAt: number | null;
  nowTick: number;
  appOrder?: readonly ShipOsAppId[];
  onOpenShipStatus: () => void;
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
  unscannedInRangeCount,
  lastSavedAt,
  nowTick,
  appOrder = DEFAULT_SHIP_OS_APP_ORDER,
  onOpenShipStatus,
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
  const isFuelEmpty = currentFuel <= 0.05;
  const isFuelLow = !isFuelEmpty && fuelRatio <= LOW_CRUISE_FUEL_RATIO;

  const readyContractsCount = state.activeContracts.filter(
    (c) => c.status === 'COMPLETED',
  ).length;
  const unresolvedLeadsCount = state.salvageLeads.filter(
    (l) => !l.resolved,
  ).length;
  const commsBadgeCount = readyContractsCount + unresolvedLeadsCount;
  const isDocked = Boolean(state.ship.isDocked && state.ship.dockedStationName);

  const appConfigs: Record<ShipOsAppId, ShipOsAppTileConfig> = {
    SHIP_STATUS: {
      label: 'Ship',
      hoverBorderClass: 'group-hover:border-sky-400/75',
      focusRingClass: 'group-focus-visible:ring-sky-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(56,189,248,0.22)]',
      onClick: onOpenShipStatus,
    },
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
      onClick: onOpenLogbook,
    },
    CARGO: {
      label: 'Cargo',
      hoverBorderClass: 'group-hover:border-orange-400/75',
      focusRingClass: 'group-focus-visible:ring-orange-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(251,146,60,0.2)]',
      onClick: onOpenCargo,
    },
    COMMS: {
      label: 'Comms',
      hoverBorderClass: 'group-hover:border-purple-400/75',
      focusRingClass: 'group-focus-visible:ring-purple-400',
      hoverGlowClass: 'group-hover:shadow-[0_0_20px_rgba(192,132,252,0.22)]',
      badgeCount: commsBadgeCount,
      badgeClass: 'bg-emerald-400 text-[#050A14]',
      onClick: onOpenComms,
    },
  };

  return (
    <div className="flex-1 flex flex-col gap-4">
      {/* Ultra-slim 1-line phone-style status bar */}
      <div className="rounded-xl border border-slate-800/80 bg-ui-card/70 px-3 py-1.5 flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
        <div className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
          <Coins className="w-3.5 h-3.5 text-amber-400/90 shrink-0" />
          <span>{formatCredits(state.credits)}</span>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`inline-flex items-center gap-1 ${
              isFuelEmpty
                ? 'text-rose-400 font-semibold'
                : isFuelLow
                  ? 'text-amber-300'
                  : 'text-cyan-300'
            }`}
          >
            <Fuel className="w-3.5 h-3.5 shrink-0" />
            <span>{fuelPct}%</span>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 ${
              isDocked ? 'text-emerald-300' : 'text-sky-300'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isDocked ? 'bg-emerald-400 animate-pulse' : 'bg-sky-400'
              }`}
            />
            <span className="text-[10px] uppercase tracking-wider">
              {isDocked ? 'Docked' : 'Flight'}
            </span>
          </div>
        </div>
      </div>

      {/* True App Drawer Grid */}
      <div className="grid grid-cols-4 gap-x-3 gap-y-5 pt-1">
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

              <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 group-hover:text-white text-center truncate w-full leading-tight transition-colors">
                {item.label}
              </span>
            </button>
          );
        })}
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
