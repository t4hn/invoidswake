import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Coins,
  Compass,
  FastForward,
  Flame,
  FlaskConical,
  Home,
  Orbit,
  Package,
  Radar,
  Rocket,
  Shield,
  Sparkles,
  Sprout,
  Terminal,
  Trash2,
  TrendingUp,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  AdminArchetypeQuery,
  AdminFaunaSpawnChoice,
  AdminRaiderFleetChoice,
  AdminSpawnItemDestination,
  getAdminDiagnostics,
} from '../simulation/admin';
import { formatCredits } from '../simulation/contracts';
import {
  getFarmingLevelInfo,
  HYDROPONICS_ITEM_REGISTRY,
} from '../simulation/hydroponics';
import { getCommanderLevelInfo } from '../simulation/progression';
import { REFINED_MATERIAL_REGISTRY } from '../simulation/refinery';
import { RESOURCE_LIST } from '../simulation/resources';
import { SALVAGE_ITEM_REGISTRY } from '../simulation/salvageCatalog';
import { SAVE_STORAGE_KEY } from '../simulation/storage';
import {
  SalvageHazardKind,
  SalvagePoiKind,
  SystemVesselRole,
  UniverseState,
} from '../types/universe';

type AdminTab = 'WORLD' | 'TIMERS' | 'ECONOMY' | 'SPAWNERS' | 'PROGRESSION';

export interface AdminConsoleModalProps {
  isOpen: boolean;
  state: UniverseState;
  onClose: () => void;
  onGrantCredits: (delta: number) => void;
  onStockWarehouse: (qtyPerItem: number) => void;
  onSpawnItem?: (
    itemId: string,
    quantity: number,
    destination: AdminSpawnItemDestination,
  ) => void;
  onLoadSampleCargo: () => void;
  onClearActiveCargo: () => void;
  onClearWarehouse: () => void;
  onCompleteAllJobs: () => void;
  onAdvanceWorldTime: (seconds: number) => void;
  onSetTimeScale: (scale: number) => void;
  onTeleportToSector: (q: number, r: number) => void;
  onFindAndTeleportArchetype: (query: AdminArchetypeQuery) => void;
  onTeleportHomeDocked: () => void;
  onRevealHexRadius: (radius: number) => void;
  onSpawnSalvage: (poiKind: SalvagePoiKind, hazardKind: SalvageHazardKind) => void;
  onSpawnSystemVessel: (role: SystemVesselRole) => void;
  onSpawnVoidgate: () => void;
  onSpawnPhenomenaNearShip: () => void;
  onSpawnBioNearShip: () => void;
  onSpawnFaunaNearShip: (choice: AdminFaunaSpawnChoice) => void;
  onSpawnRaiderFleetNearShip: (choice: AdminRaiderFleetChoice) => void;
  onApplyTestDamage: (fraction: number) => void;
  onFullRestoreShip: () => void;
  onSetGodMode: (enabled: boolean) => void;
  onToggleAdminTestCruiser: () => void;
  onUnlockAllHulls: () => void;
  onMaxAllStationDecks: () => void;
  onCompleteActiveContracts: () => void;
  onUnlockAllLogbook: () => void;
  onGrantFarmingXp: (deltaXp: number) => void;
  onMaxFarmingLevel: () => void;
  onGrantCommanderXp: (deltaXp: number) => void;
  onLevelUpCommander: () => void;
}

const ARCHETYPE_BUTTONS: ReadonlyArray<{
  query: AdminArchetypeQuery;
  label: string;
  accent: string;
}> = [
  { query: 'SHIP_GRAVEYARD', label: 'Ship Graveyard', accent: 'border-amber-500/45 bg-amber-950/30 text-amber-200 hover:bg-amber-900/40' },
  { query: 'FORGE_SYSTEM', label: 'Forge System', accent: 'border-orange-500/45 bg-orange-950/30 text-orange-200 hover:bg-orange-900/40' },
  { query: 'BIO_SANCTUARY', label: 'Bio Sanctuary', accent: 'border-teal-500/45 bg-teal-950/30 text-teal-200 hover:bg-teal-900/40' },
  { query: 'RELIC_ANOMALY', label: 'Relic Anomaly', accent: 'border-fuchsia-500/45 bg-fuchsia-950/30 text-fuchsia-200 hover:bg-fuchsia-900/40' },
  { query: 'BELT_CLUSTER', label: 'Belt Cluster', accent: 'border-slate-500/45 bg-slate-900/50 text-slate-200 hover:bg-slate-800/70' },
  { query: 'BLACK_HOLE', label: 'Black Hole', accent: 'border-purple-500/45 bg-purple-950/35 text-purple-200 hover:bg-purple-900/45' },
  { query: 'NEUTRON_STAR', label: 'Neutron Star', accent: 'border-cyan-500/45 bg-cyan-950/30 text-cyan-200 hover:bg-cyan-900/40' },
  { query: 'WHITE_DWARF', label: 'White Dwarf', accent: 'border-sky-400/45 bg-sky-950/30 text-sky-200 hover:bg-sky-900/40' },
];

export const AdminConsoleModal: React.FC<AdminConsoleModalProps> = ({
  isOpen,
  state,
  onClose,
  onGrantCredits,
  onStockWarehouse,
  onSpawnItem,
  onLoadSampleCargo,
  onClearActiveCargo,
  onClearWarehouse,
  onCompleteAllJobs,
  onAdvanceWorldTime,
  onSetTimeScale,
  onTeleportToSector,
  onFindAndTeleportArchetype,
  onTeleportHomeDocked,
  onRevealHexRadius,
  onSpawnSalvage,
  onSpawnSystemVessel,
  onSpawnVoidgate,
  onSpawnPhenomenaNearShip,
  onSpawnBioNearShip,
  onSpawnFaunaNearShip,
  onSpawnRaiderFleetNearShip,
  onApplyTestDamage,
  onFullRestoreShip,
  onSetGodMode,
  onToggleAdminTestCruiser,
  onUnlockAllHulls,
  onMaxAllStationDecks,
  onCompleteActiveContracts,
  onUnlockAllLogbook,
  onGrantFarmingXp,
  onMaxFarmingLevel,
  onGrantCommanderXp,
  onLevelUpCommander,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('WORLD');
  const [targetQ, setTargetQ] = useState<string>(String(state.currentGridX));
  const [targetR, setTargetR] = useState<string>(String(state.currentGridY));
  const [spawnItemId, setSpawnItemId] = useState<string>('verdant_spores');
  const [spawnDest, setSpawnDest] =
    useState<AdminSpawnItemDestination>('WAREHOUSE');

  useEffect(() => {
    if (!isOpen) return;
    setTargetQ(String(state.currentGridX));
    setTargetR(String(state.currentGridY));
  }, [isOpen, state.currentGridX, state.currentGridY]);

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

  const diagnostics = useMemo(() => getAdminDiagnostics(state), [state]);

  const saveSizeKb = useMemo(() => {
    if (!isOpen || typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return 0;
      return +(raw.length / 1024).toFixed(1);
    } catch {
      return null;
    }
  }, [isOpen, state]);

  if (!isOpen) return null;

  const hasAdminCruiser = state.hangarShips.some(
    (s) => s.hullType === 'HEAVY_CRUISER',
  );
  const godMode = Boolean(state.adminGodMode);
  const timeScale = state.adminTimeScale ?? 1;

  const handleCoordTeleport = (e: React.FormEvent) => {
    e.preventDefault();
    const q = parseInt(targetQ, 10);
    const r = parseInt(targetR, 10);
    if (Number.isFinite(q) && Number.isFinite(r)) {
      onTeleportToSector(q, r);
    }
  };

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'WORLD', label: 'World' },
    { id: 'TIMERS', label: 'Timers' },
    { id: 'ECONOMY', label: 'Economy' },
    { id: 'SPAWNERS', label: 'Spawners' },
    { id: 'PROGRESSION', label: 'Fleet & QA' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-emerald-500/40 bg-[#070D17]/95 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800/90 bg-emerald-950/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg border border-emerald-400/40 bg-emerald-500/15 flex items-center justify-center shrink-0">
              <Terminal className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm sm:text-base font-semibold text-slate-100 truncate">
                  Admin Console
                </h2>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 font-mono text-[9px] uppercase tracking-wider text-emerald-300">
                  F9 / ~
                </span>
                {godMode && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 font-mono text-[9px] uppercase tracking-wider text-amber-300">
                    GOD
                  </span>
                )}
                {timeScale > 1 && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 font-mono text-[9px] uppercase tracking-wider text-sky-300">
                    {timeScale}×
                  </span>
                )}
              </div>
              <div className="font-mono text-[11px] text-slate-400 truncate">
                {diagnostics.sectorName} ({diagnostics.sectorKey}) ·{' '}
                {diagnostics.archetype} · {formatCredits(state.credits)}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Admin Console"
            className="w-9 h-9 rounded-lg border border-slate-700/80 bg-slate-900/70 hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-3 pt-2.5 pb-2 border-b border-slate-800/80 flex items-center gap-1.5 overflow-x-auto">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-display text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                    : 'bg-slate-900/60 border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-4">
          {activeTab === 'WORLD' && (
            <>
              <div className="space-y-2">
                <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                  Find &amp; Jump to Nearest Archetype / Remnant
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ARCHETYPE_BUTTONS.map((btn) => (
                    <button
                      key={btn.query}
                      type="button"
                      onClick={() => onFindAndTeleportArchetype(btn.query)}
                      className={`h-10 px-2.5 rounded-lg border text-xs font-display font-medium transition-all cursor-pointer truncate ${btn.accent}`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
                <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                  Direct Sector Teleport &amp; Fog of War
                </div>
                <form
                  onSubmit={handleCoordTeleport}
                  className="flex flex-wrap items-center gap-2"
                >
                  <label className="flex items-center gap-1.5 text-xs font-mono text-slate-300">
                    Q
                    <input
                      type="number"
                      value={targetQ}
                      onChange={(e) => setTargetQ(e.target.value)}
                      className="w-20 h-9 px-2.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono text-xs"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-mono text-slate-300">
                    R
                    <input
                      type="number"
                      value={targetR}
                      onChange={(e) => setTargetR(e.target.value)}
                      className="w-20 h-9 px-2.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono text-xs"
                    />
                  </label>
                  <button
                    type="submit"
                    className="h-9 px-3.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    Jump
                  </button>
                </form>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onTeleportHomeDocked}
                    className="h-10 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200 font-display text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Home className="w-4 h-4" />
                    Teleport &amp; Dock at Home Base
                  </button>
                  <button
                    type="button"
                    onClick={() => onRevealHexRadius(4)}
                    className="h-10 px-3 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-display text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Radar className="w-4 h-4" />
                    Reveal 4-Hex Radius
                  </button>
                </div>
              </div>
            </>
          )}

          {activeTab === 'TIMERS' && (
            <>
              <div className="space-y-2.5">
                <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                  Station Queues &amp; World Clock
                </div>
                <button
                  type="button"
                  onClick={onCompleteAllJobs}
                  className="w-full h-11 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Zap className="w-4 h-4" />
                  Instant-Complete All Jobs ({diagnostics.activeJobsCount} active)
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onAdvanceWorldTime(60)}
                    className="h-10 px-3 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    +60s World Time
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdvanceWorldTime(300)}
                    className="h-10 px-3 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    +5m World Time
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                  Live Simulation Time Scale (Runtime Only)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[1, 5, 20].map((scale) => (
                    <button
                      key={scale}
                      type="button"
                      onClick={() => onSetTimeScale(scale)}
                      className={`h-10 rounded-lg border font-mono text-xs font-semibold cursor-pointer transition-all ${
                        timeScale === scale
                          ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                          : 'border-slate-700 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {scale}× Speed
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeTab === 'ECONOMY' && (
            <>
              <div className="space-y-2">
                <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                  Credits Wallet ({formatCredits(state.credits)})
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onGrantCredits(5000)}
                    className="h-10 px-3 rounded-lg border border-amber-500/45 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Coins className="w-4 h-4" />
                    +5,000 CR
                  </button>
                  <button
                    type="button"
                    onClick={() => onGrantCredits(50000)}
                    className="h-10 px-3 rounded-lg border border-amber-400/60 bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-display text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Coins className="w-4 h-4" />
                    +50,000 CR
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                  Warehouse &amp; Cargo Hold
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onStockWarehouse(50)}
                    className="h-10 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200 font-display text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Package className="w-4 h-4" />
                    Stock Warehouse (+50 All)
                  </button>
                  <button
                    type="button"
                    onClick={onLoadSampleCargo}
                    className="h-10 px-3 rounded-lg border border-amber-500/45 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-display text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Package className="w-4 h-4" />
                    Load Sample Ship Cargo
                  </button>
                  <button
                    type="button"
                    onClick={onClearActiveCargo}
                    className="h-10 px-3 rounded-lg border border-rose-500/40 bg-rose-950/25 hover:bg-rose-900/35 text-rose-200 font-display text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear Ship Cargo
                  </button>
                  <button
                    type="button"
                    onClick={onClearWarehouse}
                    className="h-10 px-3 rounded-lg border border-rose-500/40 bg-rose-950/25 hover:bg-rose-900/35 text-rose-200 font-display text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear Warehouse
                  </button>
                </div>
              </div>

              {onSpawnItem && (
                <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                      Spawn Specific Item
                    </div>
                    <div className="flex items-center gap-1 font-mono text-[10px]">
                      <button
                        type="button"
                        onClick={() => setSpawnDest('WAREHOUSE')}
                        className={`px-2 py-0.5 rounded border cursor-pointer transition-colors ${
                          spawnDest === 'WAREHOUSE'
                            ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Warehouse
                      </button>
                      <button
                        type="button"
                        onClick={() => setSpawnDest('CARGO')}
                        className={`px-2 py-0.5 rounded border cursor-pointer transition-colors ${
                          spawnDest === 'CARGO'
                            ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Ship Cargo
                      </button>
                    </div>
                  </div>

                  <select
                    value={spawnItemId}
                    onChange={(e) => setSpawnItemId(e.target.value)}
                    aria-label="Select item to spawn"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono text-xs focus:outline-none focus:border-emerald-400/70"
                  >
                    <optgroup label="Raw Resources">
                      {RESOURCE_LIST.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Refined Materials">
                      {Object.values(REFINED_MATERIAL_REGISTRY).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Hydroponics Crops">
                      {Object.values(HYDROPONICS_ITEM_REGISTRY).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Salvage & Relics">
                      {Object.values(SALVAGE_ITEM_REGISTRY).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>

                  <div className="grid grid-cols-4 gap-2">
                    {[1, 5, 10, 50].map((qty) => (
                      <button
                        key={qty}
                        type="button"
                        onClick={() => onSpawnItem(spawnItemId, qty, spawnDest)}
                        className="h-9 px-2 rounded-lg border border-emerald-500/45 bg-emerald-950/35 hover:bg-emerald-900/50 text-emerald-200 font-mono text-xs font-semibold cursor-pointer transition-colors"
                      >
                        +{qty}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'SPAWNERS' && (
            <>
              <div className="space-y-2">
                <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                  Spawn Derelict Salvage Ahead of Ship
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onSpawnSalvage('DERELICT_WRECK', 'INTACT')}
                    className="h-10 px-3 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Intact Wreck
                  </button>
                  <button
                    type="button"
                    onClick={() => onSpawnSalvage('DERELICT_WRECK', 'UNSTABLE_CORE')}
                    className="h-10 px-3 rounded-lg border border-amber-500/45 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Unstable Core
                  </button>
                  <button
                    type="button"
                    onClick={() => onSpawnSalvage('DERELICT_WRECK', 'ARMED_SCUTTLE')}
                    className="h-10 px-3 rounded-lg border border-rose-500/45 bg-rose-950/30 hover:bg-rose-900/40 text-rose-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Armed Scuttle
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                  Autonomous System Fleet Spawners
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onSpawnSystemVessel('MINER')}
                    className="h-10 px-3 rounded-lg border border-amber-500/45 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Spawn Miner
                  </button>
                  <button
                    type="button"
                    onClick={() => onSpawnSystemVessel('SURVEYOR')}
                    className="h-10 px-3 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Spawn Surveyor
                  </button>
                  <button
                    type="button"
                    onClick={() => onSpawnSystemVessel('PATROL')}
                    className="h-10 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Spawn Patrol Corvette
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="font-display text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Voidgates &amp; Relics
                </div>
                <button
                  type="button"
                  onClick={onSpawnVoidgate}
                  className="w-full h-10 px-3 rounded-lg border border-sky-400/60 bg-sky-950/35 hover:bg-sky-900/45 text-sky-100 font-display text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Orbit className="w-4 h-4 text-sky-300" />
                  Spawn a Gate
                </button>
              </div>

              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="font-display text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Ecology &amp; Phenomena
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onSpawnPhenomenaNearShip}
                    className="h-10 px-3 rounded-lg border border-fuchsia-500/45 bg-fuchsia-950/30 hover:bg-fuchsia-900/40 text-fuchsia-200 font-display text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    Spawn Phenomenon &amp; Comet
                  </button>
                  <button
                    type="button"
                    onClick={onSpawnBioNearShip}
                    className="h-10 px-3 rounded-lg border border-teal-500/45 bg-teal-950/35 hover:bg-teal-900/45 text-teal-200 font-display text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <FlaskConical className="w-4 h-4" />
                    Spawn Bio Near Ship
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                  Aggressive Space Fauna Spawners
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => onSpawnFaunaNearShip('RIFT_STALKER')}
                    className="h-10 px-3 rounded-lg border border-teal-400/50 bg-teal-950/35 hover:bg-teal-900/45 text-teal-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Rift Stalker
                  </button>
                  <button
                    type="button"
                    onClick={() => onSpawnFaunaNearShip('CRAG_LEECH')}
                    className="h-10 px-3 rounded-lg border border-lime-400/50 bg-lime-950/30 hover:bg-lime-900/40 text-lime-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Ore Leech
                  </button>
                  <button
                    type="button"
                    onClick={() => onSpawnFaunaNearShip('SPORE_MEDUSA')}
                    className="h-10 px-3 rounded-lg border border-fuchsia-400/50 bg-fuchsia-950/35 hover:bg-fuchsia-900/45 text-fuchsia-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Spore Medusa
                  </button>
                  <button
                    type="button"
                    onClick={() => onSpawnFaunaNearShip('ALL')}
                    className="h-10 px-3 rounded-lg border border-rose-400/50 bg-rose-950/35 hover:bg-rose-900/45 text-rose-200 font-display text-xs font-semibold cursor-pointer"
                  >
                    Spawn All 3
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                  Frontier Raider Fleet Spawners
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onSpawnRaiderFleetNearShip('SCOUT_WING')}
                    className="h-10 px-3 rounded-lg border border-rose-400/45 bg-rose-950/30 hover:bg-rose-900/40 text-rose-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Scout Wing
                  </button>
                  <button
                    type="button"
                    onClick={() => onSpawnRaiderFleetNearShip('HEAVY_BLOCKADE')}
                    className="h-10 px-3 rounded-lg border border-orange-400/50 bg-orange-950/35 hover:bg-orange-900/45 text-orange-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Heavy Blockade
                  </button>
                  <button
                    type="button"
                    onClick={() => onSpawnRaiderFleetNearShip('DREADNOUGHT_FLEET')}
                    className="h-10 px-3 rounded-lg border border-red-500/55 bg-red-950/40 hover:bg-red-900/50 text-red-200 font-display text-xs font-semibold cursor-pointer"
                  >
                    Dreadnought Fleet
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                  Ship Integrity &amp; Invincibility
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onApplyTestDamage(0.3)}
                    className="h-10 px-3 rounded-lg border border-rose-500/45 bg-rose-950/30 hover:bg-rose-900/40 text-rose-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Flame className="w-3.5 h-3.5" />
                    Damage Hull -30%
                  </button>
                  <button
                    type="button"
                    onClick={onFullRestoreShip}
                    className="h-10 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    Full Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetGodMode(!godMode)}
                    className={`h-10 px-3 rounded-lg border font-display text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      godMode
                        ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                        : 'border-slate-700 bg-slate-900/60 text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    God Mode: {godMode ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            </>
          )}

          {activeTab === 'PROGRESSION' && (
            <>
              <div className="rounded-xl border border-slate-800/90 bg-slate-950/55 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-display text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Commander Level &amp; XP
                  </div>
                  <div className="font-mono text-[11px] text-sky-300 tabular-nums">
                    {(() => {
                      const info = getCommanderLevelInfo(
                        state.progression?.totalXp ?? 0,
                      );
                      return `Lv ${info.level} · ${info.totalXp.toLocaleString()} XP`;
                    })()}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onGrantCommanderXp(500)}
                    className="h-9 px-3 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-display text-xs font-medium transition-colors cursor-pointer"
                  >
                    +500 XP
                  </button>
                  <button
                    type="button"
                    onClick={() => onGrantCommanderXp(2500)}
                    className="h-9 px-3 rounded-lg border border-indigo-400/45 bg-indigo-950/30 hover:bg-indigo-900/40 text-indigo-200 font-display text-xs font-medium transition-colors cursor-pointer"
                  >
                    +2,500 XP
                  </button>
                  <button
                    type="button"
                    onClick={onLevelUpCommander}
                    className="h-9 px-3 rounded-lg border border-amber-400/55 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-display text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    +1 Level
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="font-display text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Fleet, Station &amp; Unlocks
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onToggleAdminTestCruiser}
                    className={`h-10 px-3 rounded-lg border font-display text-xs font-medium flex items-center justify-center gap-2 cursor-pointer ${
                      hasAdminCruiser
                        ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100'
                        : 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200 hover:bg-emerald-900/35'
                    }`}
                  >
                    <Rocket className="w-4 h-4" />
                    Valkyrie Cruiser: {hasAdminCruiser ? 'BERTHED' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={onUnlockAllHulls}
                    className="h-10 px-3 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Unlock All Craftable Hulls
                  </button>
                  <button
                    type="button"
                    onClick={onMaxAllStationDecks}
                    className="h-10 px-3 rounded-lg border border-amber-500/45 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Max All Station Decks (Mk III)
                  </button>
                  <button
                    type="button"
                    onClick={onCompleteActiveContracts}
                    className="h-10 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Complete Active Contracts ({state.activeContracts.length})
                  </button>
                  <button
                    type="button"
                    onClick={onUnlockAllLogbook}
                    className="sm:col-span-2 h-10 px-3 rounded-lg border border-purple-500/45 bg-purple-950/30 hover:bg-purple-900/40 text-purple-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Unlock All Field Guide Logbook Entries
                  </button>
                  <button
                    type="button"
                    onClick={() => onGrantFarmingXp(250)}
                    className="h-10 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sprout className="w-3.5 h-3.5" />
                    +250 Farming XP (Lv {getFarmingLevelInfo(state.hydroponicsState.farmingXp).level})
                  </button>
                  <button
                    type="button"
                    onClick={onMaxFarmingLevel}
                    className="h-10 px-3 rounded-lg border border-amber-400/50 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sprout className="w-3.5 h-3.5" />
                    Max Farming Mastery (Lv 10)
                  </button>
                </div>
              </div>

              {/* Live Diagnostics Card */}
              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="font-display text-xs uppercase tracking-wider text-slate-400">
                  Live Telemetry &amp; Save Diagnostics
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 font-mono text-[11px]">
                  <div>
                    <div className="text-slate-500 text-[10px]">SECTOR</div>
                    <div className="text-slate-200 truncate">
                      {diagnostics.sectorKey} · {diagnostics.regionKind}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[10px]">ARCHETYPE</div>
                    <div className="text-emerald-300 truncate">
                      {diagnostics.archetype}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[10px]">SEED</div>
                    <div className="text-sky-300 truncate">
                      {diagnostics.sectorSeed}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[10px]">BODIES</div>
                    <div className="text-slate-200">
                      {diagnostics.starCount}★ · {diagnostics.planetCount}P ·{' '}
                      {diagnostics.beltCount}B · {diagnostics.poiCount} POI
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[10px]">LIVE SIM</div>
                    <div className="text-slate-200">
                      {diagnostics.bioCount} Bio · {diagnostics.phenomenaCount} Phen ·{' '}
                      {diagnostics.cometCount} Comet
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[10px]">DISCOVERY</div>
                    <div className="text-slate-200">
                      {diagnostics.visitedSectors} Visited / {diagnostics.discoveredSectors} Known
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[10px]">WAREHOUSE</div>
                    <div className="text-slate-200">
                      {diagnostics.warehouseTotalUnits}u ({diagnostics.warehouseItemTypes} types)
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[10px]">WORLD TIME</div>
                    <div className="text-slate-200">
                      {diagnostics.worldTime.toFixed(1)}s ({timeScale}×)
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[10px]">SAVE SIZE</div>
                    <div className="text-slate-200">
                      {saveSizeKb !== null ? `${saveSizeKb} KB` : 'N/A'}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
