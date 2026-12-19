import React from 'react';
import { Compass, Radio, ShieldAlert, Sliders } from 'lucide-react';
import { UniverseState } from '../../types/universe';
import { getCurrentSector } from '../../simulation/engine';

export interface BridgeDeckViewProps {
  state: UniverseState;
  stationLabel: string;
}

const UPCOMING_BRIDGE_CONSOLES = [
  {
    id: 'comms',
    title: 'Subspace Comms & Survey Contracts',
    status: 'STANDBY',
    icon: Radio,
    description:
      'Receive frontier survey contracts, xenobiology bounties, and deep-space distress beacons.',
  },
  {
    id: 'ops',
    title: 'Outpost Operations & Expansion',
    status: 'STANDBY',
    icon: Sliders,
    description:
      'Configure station relays, automated drones, and long-range beacon jump logistics.',
  },
  {
    id: 'defense',
    title: 'Sector Telemetry & Hazard Watch',
    status: 'STANDBY',
    icon: ShieldAlert,
    description:
      'Monitor solar activity, orbital anomalies, and navigation corridors across neighboring hexes.',
  },
] as const;

export const BridgeDeckView: React.FC<BridgeDeckViewProps> = ({
  state,
  stationLabel,
}) => {
  const sector = getCurrentSector(state);
  const homeQ = state.homeBase?.q ?? state.currentGridX;
  const homeR = state.homeBase?.r ?? state.currentGridY;

  return (
    <div className="space-y-4">
      {/* Bridge Status Banner */}
      <div className="rounded-2xl border border-sky-500/35 bg-ui-card/90 p-5 space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl border border-sky-500/40 bg-sky-950/50 text-sky-300 flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-sky-300">
                Deck 01 · Command Bridge
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-50">
                {stationLabel} Operations Deck
              </h3>
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-lg border border-sky-500/35 bg-sky-950/40 font-mono text-[10px] uppercase tracking-wider text-sky-200">
            Systems Standing By
          </span>
        </div>

        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
          The Command Bridge is currently in low-power standby while frontier
          subsystems are brought online. Station telemetry is nominal in{' '}
          <span className="text-slate-100 font-medium">{sector.name}</span>{' '}
          <span className="font-mono text-sky-300">
            ({homeQ}, {homeR})
          </span>
          .
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset px-3 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
              Home Sector
            </div>
            <div className="font-mono text-xs text-slate-100 mt-0.5 tabular-nums">
              ({homeQ}, {homeR})
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset px-3 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
              Galaxy Seed
            </div>
            <div className="font-mono text-xs text-slate-100 mt-0.5 truncate">
              {state.globalSeed}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset px-3 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
              Docked Fleet
            </div>
            <div className="font-mono text-xs text-slate-100 mt-0.5 tabular-nums">
              {state.hangarShips.length} Vessels
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/90 bg-ui-inset px-3 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
              Relay Status
            </div>
            <div className="font-mono text-xs text-amber-300 mt-0.5">
              Awaiting Uplink
            </div>
          </div>
        </div>
      </div>

      {/* Upcoming Bridge Consoles */}
      <div className="space-y-2.5">
        <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400 px-0.5">
          Bridge Consoles · Planned Expansion
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {UPCOMING_BRIDGE_CONSOLES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-800/90 bg-ui-band/65 p-4 opacity-80 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <Icon className="w-4 h-4 text-slate-400" />
                  <span className="px-2 py-0.5 rounded border border-slate-700/80 bg-ui-inset font-mono text-[9px] tracking-wider text-slate-400">
                    {item.status}
                  </span>
                </div>
                <div className="font-display text-sm font-semibold text-slate-200">
                  {item.title}
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
