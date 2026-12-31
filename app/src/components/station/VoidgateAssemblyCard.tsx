import React, { useMemo, useState } from 'react';
import { Lock, Orbit, Package, Sparkles } from 'lucide-react';
import { UniverseState } from '../../types/universe';
import {
  evaluateVoidgateFabrication,
  getCurrentSector,
} from '../../simulation/engine';
import { getInventoryItemDef } from '../../simulation/inventory';

export interface VoidgateAssemblyCardProps {
  state: UniverseState;
  onFabricateVoidgate: (options: {
    mode: 'CARGO' | 'DEPLOY_NOW';
    customName?: string;
  }) => void;
}

export const VoidgateAssemblyCard: React.FC<VoidgateAssemblyCardProps> = ({
  state,
  onFabricateVoidgate,
}) => {
  const status = useMemo(() => evaluateVoidgateFabrication(state), [state]);
  const sector = useMemo(() => getCurrentSector(state), [state]);
  const [customName, setCustomName] = useState<string>('');

  return (
    <div className="rounded-xl border border-sky-400/35 bg-gradient-to-br from-[#071529]/95 via-[#091326]/95 to-[#150E2A]/90 p-4 space-y-3 shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.18em] text-sky-300 uppercase">
            <Orbit className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            PRECURSOR MEGASTRUCTURE · VOIDGATE ASSEMBLY
          </div>
          <h3 className="mt-0.5 font-display text-sm sm:text-base font-semibold text-white">
            Deployable Voidgate Fabrication
          </h3>
        </div>
        <span
          className={`shrink-0 px-2 py-0.5 rounded font-mono text-[10px] tracking-wider uppercase border ${
            status.unlocked
              ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
              : 'border-slate-700 bg-slate-900/70 text-slate-400'
          }`}
        >
          {status.unlocked
            ? 'SCHEMATIC UNLOCKED'
            : `CORES ${Math.min(status.gateCoresTotal, status.gateCoresRequired)}/${status.gateCoresRequired}`}
        </span>
      </div>

      {!status.unlocked ? (
        <div className="rounded-lg border border-slate-800/90 bg-slate-950/60 px-3.5 py-3 flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-mono text-xs text-slate-200">
              Recover {status.gateCoresRequired}× Gate Cores from Fallen Voidgate
              Wrecks to unlock Voidgate Assembly.
            </div>
            <div className="font-mono text-[11px] text-slate-400">
              Available: {status.gateCoresTotal} ({status.gateCoresInCargo} in
              Ship Cargo · {status.gateCoresInWarehouse} in Outpost Warehouse)
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div
              className={`rounded-lg border px-2.5 py-2 font-mono text-[11px] ${
                status.gateCoresTotal >= status.gateCoresRequired
                  ? 'border-sky-400/45 bg-sky-950/30 text-sky-100'
                  : 'border-rose-500/40 bg-rose-950/25 text-rose-200'
              }`}
            >
              <div className="text-[10px] text-slate-400 truncate">
                Gate Core
              </div>
              <div className="mt-0.5 font-semibold tabular-nums">
                {status.gateCoresTotal}/{status.gateCoresRequired}
              </div>
            </div>
            {status.materials.map((mat) => {
              const def = getInventoryItemDef(mat.itemId);
              return (
                <div
                  key={mat.itemId}
                  className={`rounded-lg border px-2.5 py-2 font-mono text-[11px] ${
                    mat.satisfied
                      ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-100'
                      : 'border-rose-500/35 bg-rose-950/20 text-rose-200'
                  }`}
                >
                  <div className="text-[10px] text-slate-400 truncate">
                    {def?.name ?? mat.itemId}
                  </div>
                  <div className="mt-0.5 font-semibold tabular-nums">
                    {mat.available}/{mat.required}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              maxLength={48}
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder={`Gate designation (default: ${sector.name} Gate)`}
              className="flex-1 h-9 px-3 rounded-lg border border-slate-700/90 bg-slate-950/80 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/70"
            />
            <button
              type="button"
              disabled={!status.canFabricateToCargo}
              onClick={() =>
                onFabricateVoidgate({ mode: 'CARGO', customName })
              }
              className="h-9 px-3 rounded-lg border border-violet-400/55 bg-violet-950/35 hover:bg-violet-900/45 disabled:opacity-40 disabled:cursor-not-allowed text-violet-100 font-display text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Package className="w-3.5 h-3.5 text-violet-300" />
              Fabricate Kit to Cargo
            </button>
            <button
              type="button"
              disabled={!status.canDeployInCurrentSector}
              onClick={() =>
                onFabricateVoidgate({ mode: 'DEPLOY_NOW', customName })
              }
              className="h-9 px-3 rounded-lg border border-sky-400/65 bg-sky-500/20 hover:bg-sky-500/35 disabled:opacity-40 disabled:cursor-not-allowed text-sky-100 font-display text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-sky-300" />
              {status.hasExistingGateInSector
                ? 'Sector Has Gate'
                : 'Deploy Here'}
            </button>
          </div>
        </>
      )}
    </div>
  );
};
