import React, { useEffect, useMemo } from 'react';
import { Compass, Home, Orbit, Sparkles, X, Zap } from 'lucide-react';
import { UniverseState } from '../types/universe';
import {
  GATE_CORE_MILESTONE_TARGET,
  getCurrentSector,
  getVoidgateNetworkDestinations,
} from '../simulation/engine';
import { sectorKey } from '../simulation/orbitalMath';

export interface VoidgateModalProps {
  isOpen: boolean;
  state: UniverseState;
  onClose: () => void;
  onSelectDestination: (targetSectorKey: string) => void;
}

export const VoidgateModal: React.FC<VoidgateModalProps> = ({
  isOpen,
  state,
  onClose,
  onSelectDestination,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const currentSector = useMemo(() => getCurrentSector(state), [state]);
  const currentKey = sectorKey(state.currentGridX, state.currentGridY);
  const currentGateRecord = state.discoveredVoidgates?.[currentKey] ?? null;
  const destinations = useMemo(
    () => getVoidgateNetworkDestinations(state),
    [state],
  );
  const totalActiveGates = Object.keys(state.discoveredVoidgates ?? {}).length;
  const coresRecovered = state.gateCoresRecovered ?? 0;

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/75 backdrop-blur-md"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Voidgate Transit Network"
    >
      <div className="relative w-full max-w-xl max-h-[86dvh] flex flex-col rounded-xl border border-sky-400/35 bg-[#060D1D]/96 text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-sky-400/20 bg-gradient-to-r from-sky-950/60 via-[#081326] to-violet-950/45">
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-sky-300 uppercase">
              <Orbit className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              VOIDGATE TRANSIT NETWORK · {totalActiveGates} ACTIVE{' '}
              {totalActiveGates === 1 ? 'RELAY' : 'RELAYS'}
            </div>
            <h2 className="mt-1 font-mono text-base sm:text-lg font-semibold text-white truncate">
              {currentGateRecord?.name ??
                currentSector.voidgate?.name ??
                'Ancient Voidgate'}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] text-slate-400">
              <span>
                Origin: {currentSector.name} ({state.currentGridX},{' '}
                {state.currentGridY})
              </span>
              <span className="text-sky-300/90">
                Gate Cores: {coresRecovered}/{GATE_CORE_MILESTONE_TARGET}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Voidgate Transit interface"
            className="p-1.5 rounded-lg border border-slate-700/80 bg-slate-900/70 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {totalActiveGates < 2 || destinations.length === 0 ? (
            <div className="rounded-xl border border-sky-500/25 bg-slate-900/65 px-4 py-8 text-center space-y-2.5">
              <Sparkles className="w-6 h-6 text-sky-400/80 mx-auto" />
              <p className="font-mono text-xs sm:text-sm font-semibold tracking-wider text-sky-200">
                NO LINKED RELAYS DISCOVERED — AWAKEN ANOTHER VOIDGATE TO ESTABLISH TRANSIT
              </p>
              <p className="font-mono text-[11px] text-slate-400 max-w-md mx-auto leading-relaxed">
                Explore frontier sectors and approach within 450 u (or sweep with
                a Sensor Pulse) to awaken additional ancient stargates.
              </p>
            </div>
          ) : (
            destinations.map((dest) => (
              <div
                key={dest.record.sectorKey}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-sky-400/25 bg-[#0A162B]/85 hover:border-sky-300/55 hover:bg-[#0D1E3A]/90 px-3.5 py-3 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-sm font-semibold text-white truncate">
                      {dest.record.name}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[9px] tracking-wider uppercase border ${
                        dest.record.isPlayerBuilt
                          ? 'border-violet-400/45 bg-violet-500/15 text-violet-200'
                          : 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                      }`}
                    >
                      {dest.record.isPlayerBuilt ? 'PLAYER-BUILT' : 'ANCIENT'}
                    </span>
                    {dest.isHomeSystem && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[9px] tracking-wider uppercase border border-amber-400/50 bg-amber-500/15 text-amber-200">
                        <Home className="w-2.5 h-2.5" />
                        HOME SYSTEM
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-slate-400">
                    <span>
                      {dest.sectorName} ({dest.record.q}, {dest.record.r})
                    </span>
                    <span className="inline-flex items-center gap-1 text-sky-300/90 tabular-nums">
                      <Compass className="w-3 h-3" />
                      {dest.hexDistance}{' '}
                      {dest.hexDistance === 1 ? 'hex' : 'hexes'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectDestination(dest.record.sectorKey)}
                  className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-400/70 bg-sky-500/20 hover:bg-sky-500/35 text-sky-100 font-mono text-[11px] font-semibold tracking-wider uppercase transition-colors cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5 text-sky-300" />
                  ENGAGE TRANSIT
                </button>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-slate-800/80 bg-slate-950/70 flex items-center justify-between font-mono text-[10px] text-slate-400">
          <span>APERTURE LOCKED · CRUISE DISENGAGED</span>
          <span>INSTANT RELAY WARP</span>
        </div>
      </div>
    </div>
  );
};
