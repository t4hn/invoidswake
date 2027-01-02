import React from 'react';
import { Anchor, Coins, Compass, Fuel, Navigation, Rocket } from 'lucide-react';
import { SectorData, UniverseState } from '../../types/universe';
import { formatCredits } from '../../simulation/contracts';
import {
  estimateCruiseHexRange,
  LOW_CRUISE_FUEL_RATIO,
} from '../../simulation/engine';
import {
  formatTransponderShipName,
  resolvePlayerPrimaryColor,
} from '../../simulation/identity';
import { getShipCargoCapacity } from '../../simulation/inventory';
import { getActiveOwnedShip, getEffectiveShipSpec } from '../../simulation/ships';
import { formatRegionLabel } from '../../simulation/worldGen';
import { EmpireEmblemBadge } from '../galaxySetup/EmpireEmblemBadge';
import { formatSignedCoord } from './DrawerShared';

export interface DrawerShipStatusViewProps {
  state: UniverseState;
  sector: SectorData;
}

export const DrawerShipStatusView: React.FC<DrawerShipStatusViewProps> = ({
  state,
  sector,
}) => {
  const activeOwnedShip = getActiveOwnedShip(
    state.hangarShips,
    state.activeShipId,
  );
  const activeSpec = getEffectiveShipSpec(activeOwnedShip);
  const playerPrimary = resolvePlayerPrimaryColor(state);
  const isDocked = Boolean(state.ship.isDocked && state.ship.dockedStationName);

  let visitedCount = 0;
  for (const val of Object.values(state.discovery)) {
    if (val === 'VISITED') visitedCount++;
  }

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

  const maxCargoSlots = getShipCargoCapacity(activeOwnedShip, state);
  const usedCargoSlots = activeOwnedShip.cargo.length;

  return (
    <div className="space-y-4">
      {/* Empire & Wallet Strip */}
      <div
        className="rounded-2xl border bg-ui-card/85 px-3.5 py-2.5 flex items-center justify-between gap-3"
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
              <span className="font-display text-sm font-semibold text-slate-100 truncate">
                {state.playerIdentity.empireName}
              </span>
            </div>
            <div className="font-mono text-[10.5px] text-slate-400 truncate mt-0.5">
              &ldquo;{state.playerIdentity.commanderCallsign}&rdquo;
            </div>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-amber-500/30 bg-amber-950/30 font-mono text-xs font-medium text-amber-300 tabular-nums shrink-0">
          <Coins className="w-3.5 h-3.5 shrink-0 text-amber-400/90" />
          <span>{formatCredits(state.credits)}</span>
        </div>
      </div>

      {/* Location & Sector Card */}
      <div
        className={`rounded-2xl border p-4 space-y-3.5 ${
          isDocked
            ? 'border-emerald-500/35 bg-gradient-to-br from-emerald-950/25 via-ui-card/90 to-ui-card/85'
            : 'border-slate-700/70 bg-ui-card/85'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {isDocked ? (
              <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-emerald-300">
                <Anchor className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{state.ship.dockedStationName}</span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-sky-400">
                <Compass className="w-3.5 h-3.5 shrink-0" />
                <span>In Flight</span>
              </div>
            )}

            <div className="font-display text-xl font-semibold tracking-tight text-slate-50 truncate mt-0.5">
              {sector.name}
            </div>

            <div className="font-mono text-[11px] text-slate-400 tabular-nums mt-0.5">
              Sector ({state.currentGridX}, {state.currentGridY}) ·{' '}
              {formatRegionLabel(sector.regionKind)}
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
              Charted
            </div>
            <div className="font-mono text-base font-semibold text-slate-100 tabular-nums mt-0.5">
              {visitedCount}
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-800/80 grid grid-cols-2 gap-3 font-mono tabular-nums">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1 text-[9.5px] uppercase tracking-wider text-slate-500">
              <Rocket className="w-3 h-3 text-slate-400" />
              Vessel
            </div>
            <div className="text-xs font-medium text-slate-100 mt-0.5 truncate">
              {formatTransponderShipName(
                state.playerIdentity,
                activeOwnedShip.customName,
              )}
            </div>
            <div className="text-[10.5px] text-slate-400 truncate mt-0.5">
              {activeSpec.modelName} · {activeSpec.roleLabel}
            </div>
          </div>

          <div className="text-right min-w-0">
            <div className="inline-flex items-center gap-1 text-[9.5px] uppercase tracking-wider text-slate-500">
              <Navigation className="w-3 h-3 text-slate-400" />
              Local Pos
            </div>
            <div className="text-xs font-medium text-slate-100 mt-0.5 truncate">
              {formatSignedCoord(state.ship.x)},{' '}
              {formatSignedCoord(state.ship.y)}
            </div>
            <div className="text-[10.5px] text-slate-400 mt-0.5">
              Cargo {usedCargoSlots}/{maxCargoSlots} bays
            </div>
          </div>
        </div>
      </div>

      {/* Cruise Fuel Card */}
      <div className="rounded-2xl border border-slate-800/90 bg-ui-card/85 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2 font-mono text-xs tabular-nums">
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <Fuel
              className={`w-4 h-4 shrink-0 ${
                isEmpty
                  ? 'text-rose-400'
                  : isLow
                    ? 'text-amber-300'
                    : 'text-cyan-300'
              }`}
            />
            <span className="uppercase tracking-wider text-[10.5px] font-medium">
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
            {Math.round(currentFuel)} / {maxFuel} u · ~{hexRange.toFixed(1)} hex
          </span>
        </div>

        <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden">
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
    </div>
  );
};
