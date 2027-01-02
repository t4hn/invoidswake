import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Coins,
  Compass,
  Copy,
  FastForward,
  Flame,
  FlaskConical,
  Home,
  Orbit,
  Package,
  Radar,
  Rocket,
  Search,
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
import { getAvailableStationItemCount } from '../simulation/refinery';
import { getCommanderLevelInfo } from '../simulation/progression';
import { REFINED_MATERIAL_REGISTRY } from '../simulation/refinery';
import { RESOURCE_LIST } from '../simulation/resources';
import { SALVAGE_ITEM_REGISTRY } from '../simulation/salvageCatalog';
import { SAVE_STORAGE_KEY } from '../simulation/storage';
import {
  InventoryItemCategory,
  SalvageHazardKind,
  SalvagePoiKind,
  SystemVesselRole,
  UniverseState,
} from '../types/universe';
import { InventoryCategoryIcon } from './shared/InventoryCategoryIcon';

type AdminTab = 'WORLD' | 'ECONOMY' | 'SPAWNERS' | 'PROGRESSION' | 'TIMERS';
type ItemFilterGroup = 'ALL' | 'RAW' | 'REFINED' | 'CROPS' | 'SALVAGE';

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
  onSpawnSalvage: (
    poiKind: SalvagePoiKind,
    hazardKind: SalvageHazardKind,
  ) => void;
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

interface SpawnableItemEntry {
  id: string;
  name: string;
  group: Exclude<ItemFilterGroup, 'ALL'>;
  category: InventoryItemCategory;
  accentColor: string;
}

const ARCHETYPE_BUTTONS: ReadonlyArray<{
  query: AdminArchetypeQuery;
  label: string;
  accent: string;
}> = [
  {
    query: 'SHIP_GRAVEYARD',
    label: 'Ship Graveyard',
    accent:
      'border-amber-500/45 bg-amber-950/30 text-amber-200 hover:bg-amber-900/40',
  },
  {
    query: 'FORGE_SYSTEM',
    label: 'Forge System',
    accent:
      'border-orange-500/45 bg-orange-950/30 text-orange-200 hover:bg-orange-900/40',
  },
  {
    query: 'BIO_SANCTUARY',
    label: 'Bio Sanctuary',
    accent:
      'border-teal-500/45 bg-teal-950/30 text-teal-200 hover:bg-teal-900/40',
  },
  {
    query: 'RELIC_ANOMALY',
    label: 'Relic Anomaly',
    accent:
      'border-fuchsia-500/45 bg-fuchsia-950/30 text-fuchsia-200 hover:bg-fuchsia-900/40',
  },
  {
    query: 'BELT_CLUSTER',
    label: 'Belt Cluster',
    accent:
      'border-slate-500/45 bg-slate-900/50 text-slate-200 hover:bg-slate-800/70',
  },
  {
    query: 'BLACK_HOLE',
    label: 'Black Hole',
    accent:
      'border-purple-500/45 bg-purple-950/35 text-purple-200 hover:bg-purple-900/45',
  },
  {
    query: 'NEUTRON_STAR',
    label: 'Neutron Star',
    accent:
      'border-cyan-500/45 bg-cyan-950/30 text-cyan-200 hover:bg-cyan-900/40',
  },
  {
    query: 'WHITE_DWARF',
    label: 'White Dwarf',
    accent:
      'border-sky-400/45 bg-sky-950/30 text-sky-200 hover:bg-sky-900/40',
  },
];

const TIME_SCALES = [1, 5, 20] as const;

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
  const [itemSearch, setItemSearch] = useState<string>('');
  const [itemGroup, setItemGroup] = useState<ItemFilterGroup>('ALL');
  const [openSection, setOpenSection] = useState<string | null>('SALVAGE');
  const [autoCloseOnAction, setAutoCloseOnAction] = useState<boolean>(false);
  const [confirmClearKey, setConfirmClearKey] = useState<
    'CARGO' | 'WAREHOUSE' | null
  >(null);
  const [feedback, setFeedback] = useState<{
    id: number;
    text: string;
    tone: 'emerald' | 'amber' | 'sky';
  } | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const confirmTimerRef = useRef<number | null>(null);

  const flashFeedback = (
    text: string,
    tone: 'emerald' | 'amber' | 'sky' = 'emerald',
  ) => {
    setFeedback({ id: Date.now(), text, tone });
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, 2600);
  };

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
    };
  }, []);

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

  const allSpawnableItems = useMemo<SpawnableItemEntry[]>(() => {
    const list: SpawnableItemEntry[] = [];
    for (const r of RESOURCE_LIST) {
      list.push({
        id: r.id,
        name: r.name,
        group: 'RAW',
        category: r.category,
        accentColor: r.accentColor,
      });
    }
    for (const m of Object.values(REFINED_MATERIAL_REGISTRY)) {
      list.push({
        id: m.id,
        name: m.name,
        group: 'REFINED',
        category: m.category,
        accentColor: m.accentColor,
      });
    }
    for (const c of Object.values(HYDROPONICS_ITEM_REGISTRY)) {
      list.push({
        id: c.id,
        name: c.name,
        group: 'CROPS',
        category: c.category,
        accentColor: c.accentColor,
      });
    }
    for (const s of Object.values(SALVAGE_ITEM_REGISTRY)) {
      list.push({
        id: s.id,
        name: s.name,
        group: 'SALVAGE',
        category: s.category,
        accentColor: s.accentColor,
      });
    }
    return list;
  }, []);

  const filteredSpawnItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return allSpawnableItems.filter((item) => {
      if (itemGroup !== 'ALL' && item.group !== itemGroup) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.id.includes(q)) {
        return false;
      }
      return true;
    });
  }, [allSpawnableItems, itemGroup, itemSearch]);

  const selectedSpawnItem = useMemo(
    () =>
      allSpawnableItems.find((i) => i.id === spawnItemId) ??
      allSpawnableItems[0],
    [allSpawnableItems, spawnItemId],
  );

  if (!isOpen) return null;

  const hasAdminCruiser = state.hangarShips.some(
    (s) => s.hullType === 'HEAVY_CRUISER',
  );
  const godMode = Boolean(state.adminGodMode);
  const timeScale = state.adminTimeScale ?? 1;
  const cmdInfo = getCommanderLevelInfo(state.progression?.totalXp ?? 0);
  const farmingInfo = getFarmingLevelInfo(state.hydroponicsState.farmingXp);

  const cycleTimeScale = () => {
    const idx = TIME_SCALES.indexOf(timeScale as (typeof TIME_SCALES)[number]);
    const next = TIME_SCALES[(idx + 1) % TIME_SCALES.length];
    onSetTimeScale(next);
    flashFeedback(`Time scale set to ${next}×`, 'sky');
  };

  const runAction = (
    fn: () => void,
    message: string,
    options?: {
      tone?: 'emerald' | 'amber' | 'sky';
      closeIfAuto?: boolean;
    },
  ) => {
    fn();
    flashFeedback(message, options?.tone ?? 'emerald');
    if (options?.closeIfAuto && autoCloseOnAction) {
      onClose();
    }
  };

  const handleDestructiveClick = (
    key: 'CARGO' | 'WAREHOUSE',
    fn: () => void,
    doneText: string,
  ) => {
    if (confirmClearKey === key) {
      setConfirmClearKey(null);
      if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
      runAction(fn, doneText, { tone: 'amber' });
      return;
    }
    setConfirmClearKey(key);
    if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
    confirmTimerRef.current = window.setTimeout(() => {
      setConfirmClearKey(null);
    }, 3000);
  };

  const handleCoordTeleport = (e: React.FormEvent) => {
    e.preventDefault();
    const q = parseInt(targetQ, 10);
    const r = parseInt(targetR, 10);
    if (Number.isFinite(q) && Number.isFinite(r)) {
      runAction(() => onTeleportToSector(q, r), `Jumped to (${q}, ${r})`, {
        tone: 'sky',
        closeIfAuto: true,
      });
    }
  };

  const handleCopyDiagnostics = () => {
    const summary = [
      `Sector: ${diagnostics.sectorName} (${diagnostics.sectorKey}) · ${diagnostics.regionKind}`,
      `Archetype: ${diagnostics.archetype} · Seed: ${diagnostics.sectorSeed}`,
      `Bodies: ${diagnostics.starCount}★ ${diagnostics.planetCount}P ${diagnostics.beltCount}B ${diagnostics.poiCount}POI`,
      `Sim: ${diagnostics.bioCount} Bio, ${diagnostics.phenomenaCount} Phen, ${diagnostics.cometCount} Comet`,
      `Discovery: ${diagnostics.visitedSectors} Visited / ${diagnostics.discoveredSectors} Known`,
      `Warehouse: ${diagnostics.warehouseTotalUnits}u (${diagnostics.warehouseItemTypes} types)`,
      `World Time: ${diagnostics.worldTime.toFixed(1)}s (${timeScale}×) · Save: ${saveSizeKb ?? 'N/A'} KB`,
    ].join('\n');
    navigator.clipboard?.writeText(summary).then(
      () => flashFeedback('Diagnostics copied to clipboard', 'sky'),
      () => flashFeedback('Clipboard unavailable', 'amber'),
    );
  };

  const toggleSection = (key: string) => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'WORLD', label: 'World' },
    { id: 'ECONOMY', label: 'Economy' },
    { id: 'SPAWNERS', label: 'Spawners' },
    { id: 'PROGRESSION', label: 'Fleet & QA' },
    { id: 'TIMERS', label: 'Timers' },
  ];

  const renderAccordion = (
    key: string,
    title: string,
    meta: string,
    children: React.ReactNode,
  ) => {
    const isOpenSection = openSection === key;
    return (
      <div
        className={`rounded-xl border overflow-hidden transition-colors ${
          isOpenSection
            ? 'border-slate-700 bg-ui-card/90'
            : 'border-slate-800/90 bg-ui-card/65 hover:border-slate-700/80'
        }`}
      >
        <button
          type="button"
          aria-expanded={isOpenSection}
          onClick={() => toggleSection(key)}
          className="w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer"
        >
          <div className="min-w-0 flex items-center gap-2">
            <span className="font-display text-xs sm:text-sm font-semibold text-slate-100 truncate">
              {title}
            </span>
            <span className="font-mono text-[10px] text-slate-400 truncate">
              {meta}
            </span>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
              isOpenSection ? 'rotate-180 text-slate-300' : ''
            }`}
          />
        </button>
        {isOpenSection && (
          <div className="px-3 pb-3 pt-2 border-t border-slate-800/75 space-y-2.5">
            {children}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin Console"
      className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-ui-base sm:bg-black/75 sm:backdrop-blur-sm p-0 sm:p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full h-[100dvh] sm:h-auto sm:max-h-[88dvh] sm:max-w-2xl flex flex-col rounded-none sm:rounded-2xl border-0 sm:border sm:border-emerald-500/40 bg-[#070D17] sm:bg-[#070D17]/95 sm:shadow-2xl overflow-hidden">
        {/* Compact Header */}
        <div className="px-4 pt-[max(0.75rem,env(safe-area-inset-top,12px))] sm:pt-3 pb-2.5 border-b border-slate-800/90 bg-emerald-950/25 flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg border border-emerald-400/40 bg-emerald-500/15 flex items-center justify-center shrink-0">
              <Terminal className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="font-mono text-xs sm:text-sm font-semibold uppercase tracking-[0.14em] text-slate-100 truncate">
                  Admin Console
                </h2>
                <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 font-mono text-[9px] uppercase text-emerald-300">
                  F9 / ~
                </span>
              </div>
              <div className="font-mono text-[10px] text-slate-400 tabular-nums truncate mt-0.5">
                {diagnostics.sectorName} ({diagnostics.sectorKey}) ·{' '}
                {formatCredits(state.credits)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAutoCloseOnAction((v) => !v)}
              aria-pressed={autoCloseOnAction}
              title="Automatically close console after spawning or teleporting"
              className={`h-8 px-2 rounded-lg border font-mono text-[9.5px] uppercase tracking-wider cursor-pointer transition-colors ${
                autoCloseOnAction
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              Auto-Close
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Admin Console"
              className="w-8 h-8 rounded-lg border border-slate-700/80 bg-slate-900/70 hover:bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Pinned Quick-Action Bar (Always Accessible) */}
        <div className="px-3 py-2 border-b border-slate-800/80 bg-slate-950/60 flex items-center gap-1.5 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() =>
              runAction(
                () => onSetGodMode(!godMode),
                `God Mode ${!godMode ? 'ENABLED' : 'OFF'}`,
                { tone: !godMode ? 'amber' : 'sky' },
              )
            }
            className={`h-8 px-2.5 rounded-lg border font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
              godMode
                ? 'border-amber-400/75 bg-amber-500/25 text-amber-100 font-semibold'
                : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700'
            }`}
          >
            <Shield className="w-3 h-3" />
            God {godMode ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => runAction(onFullRestoreShip, 'Ship hull & shields restored')}
            className="h-8 px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/30 hover:bg-emerald-900/45 text-emerald-200 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <Wrench className="w-3 h-3" />
            Restore
          </button>

          <button
            type="button"
            onClick={() =>
              runAction(
                onCompleteAllJobs,
                `Completed ${diagnostics.activeJobsCount} active job${diagnostics.activeJobsCount === 1 ? '' : 's'}`,
              )
            }
            className="h-8 px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/30 hover:bg-emerald-900/45 text-emerald-200 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <Zap className="w-3 h-3" />
            Jobs ({diagnostics.activeJobsCount})
          </button>

          <button
            type="button"
            onClick={() =>
              runAction(onTeleportHomeDocked, 'Docked at Home Base', {
                tone: 'sky',
                closeIfAuto: true,
              })
            }
            className="h-8 px-2.5 rounded-lg border border-sky-500/40 bg-sky-950/30 hover:bg-sky-900/45 text-sky-200 font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <Home className="w-3 h-3" />
            Home
          </button>

          <button
            type="button"
            onClick={cycleTimeScale}
            className={`h-8 px-2.5 rounded-lg border font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors tabular-nums ${
              timeScale > 1
                ? 'border-sky-400/70 bg-sky-500/20 text-sky-100 font-semibold'
                : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700'
            }`}
          >
            <FastForward className="w-3 h-3" />
            {timeScale}×
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="px-3 py-2 border-b border-slate-800/80 flex items-center gap-1 overflow-x-auto shrink-0">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-mono text-[10.5px] uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-emerald-500/20 border border-emerald-400/55 text-emerald-200 font-semibold'
                    : 'bg-slate-900/60 border border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Live Action Feedback Strip */}
        {feedback && (
          <div
            key={feedback.id}
            role="status"
            aria-live="polite"
            className={`px-4 py-1.5 border-b font-mono text-[10.5px] flex items-center gap-2 shrink-0 ${
              feedback.tone === 'amber'
                ? 'border-amber-500/35 bg-amber-950/40 text-amber-200'
                : feedback.tone === 'sky'
                  ? 'border-sky-500/35 bg-sky-950/40 text-sky-200'
                  : 'border-emerald-500/35 bg-emerald-950/40 text-emerald-200'
            }`}
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{feedback.text}</span>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto touch-pan-y p-3.5 sm:p-4 pb-[max(1.5rem,env(safe-area-inset-bottom,24px))] space-y-3.5">
          {/* TAB 1: WORLD */}
          {activeTab === 'WORLD' && (
            <>
              <div className="rounded-xl border border-slate-800/90 bg-ui-card/75 p-3 space-y-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  Direct Jump &amp; Fog of War
                </div>
                <form
                  onSubmit={handleCoordTeleport}
                  className="flex items-center gap-2"
                >
                  <label className="flex items-center gap-1.5 text-xs font-mono text-slate-300">
                    Q
                    <input
                      type="number"
                      value={targetQ}
                      onChange={(e) => setTargetQ(e.target.value)}
                      className="w-16 sm:w-20 h-9 px-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono text-xs text-center"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-mono text-slate-300">
                    R
                    <input
                      type="number"
                      value={targetR}
                      onChange={(e) => setTargetR(e.target.value)}
                      className="w-16 sm:w-20 h-9 px-2 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono text-xs text-center"
                    />
                  </label>
                  <button
                    type="submit"
                    className="flex-1 sm:flex-none h-9 px-3.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-mono text-[11px] uppercase tracking-wider font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    Jump
                  </button>
                </form>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(onTeleportHomeDocked, 'Docked at Home Base', {
                        tone: 'sky',
                        closeIfAuto: true,
                      })
                    }
                    className="h-9 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200 font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Home className="w-3.5 h-3.5 shrink-0" />
                    Dock Home
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onRevealHexRadius(4),
                        'Revealed 4-hex radius',
                        { tone: 'sky' },
                      )
                    }
                    className="h-9 px-3 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Radar className="w-3.5 h-3.5 shrink-0" />
                    Reveal R4
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400 px-0.5">
                  Find &amp; Jump to Nearest Archetype
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ARCHETYPE_BUTTONS.map((btn) => (
                    <button
                      key={btn.query}
                      type="button"
                      onClick={() =>
                        runAction(
                          () => onFindAndTeleportArchetype(btn.query),
                          `Jumped to nearest ${btn.label}`,
                          { tone: 'sky', closeIfAuto: true },
                        )
                      }
                      className={`h-9 px-2.5 rounded-lg border text-xs font-display font-medium transition-all cursor-pointer truncate ${btn.accent}`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* TAB 2: ECONOMY */}
          {activeTab === 'ECONOMY' && (
            <>
              <div className="rounded-xl border border-slate-800/90 bg-ui-card/75 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Credits &amp; Bulk Stock
                  </span>
                  <span className="font-mono text-xs text-amber-300 tabular-nums font-semibold">
                    {formatCredits(state.credits)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onGrantCredits(5000),
                        'Granted +5,000 CR',
                        { tone: 'amber' },
                      )
                    }
                    className="h-9 px-3 rounded-lg border border-amber-500/45 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-mono text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Coins className="w-3.5 h-3.5" />
                    +5,000 CR
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onGrantCredits(50000),
                        'Granted +50,000 CR',
                        { tone: 'amber' },
                      )
                    }
                    className="h-9 px-3 rounded-lg border border-amber-400/60 bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-mono text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Coins className="w-3.5 h-3.5" />
                    +50,000 CR
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onStockWarehouse(50),
                        'Stocked Warehouse (+50 all items)',
                      )
                    }
                    className="h-9 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200 font-mono text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Package className="w-3.5 h-3.5" />
                    +50 All Vault
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(onLoadSampleCargo, 'Loaded sample ship cargo', {
                        tone: 'amber',
                      })
                    }
                    className="h-9 px-3 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-mono text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Package className="w-3.5 h-3.5" />
                    Sample Cargo
                  </button>
                </div>
              </div>

              {/* Searchable Specific Item Spawner */}
              {onSpawnItem && selectedSpawnItem && (
                <div className="rounded-xl border border-slate-800/90 bg-ui-card/75 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      Item Spawner
                    </span>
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

                  {/* Search + Category Filter Chips */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={itemSearch}
                      onChange={(e) => setItemSearch(e.target.value)}
                      placeholder="Filter items..."
                      aria-label="Filter spawnable items"
                      className="w-full h-8 pl-8 pr-7 rounded-lg border border-slate-700/90 bg-slate-950 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/70"
                    />
                    {itemSearch && (
                      <button
                        type="button"
                        onClick={() => setItemSearch('')}
                        aria-label="Clear item search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex gap-1 overflow-x-auto pb-0.5">
                    {(
                      [
                        ['ALL', 'All'],
                        ['RAW', 'Raw'],
                        ['REFINED', 'Refined'],
                        ['CROPS', 'Crops'],
                        ['SALVAGE', 'Salvage'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setItemGroup(id)}
                        className={`px-2 py-0.5 rounded-md border font-mono text-[9.5px] uppercase tracking-wider cursor-pointer shrink-0 transition-colors ${
                          itemGroup === id
                            ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Compact Scrollable Item Picker */}
                  <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/80 divide-y divide-slate-800/60">
                    {filteredSpawnItems.length === 0 ? (
                      <div className="px-3 py-4 text-center font-mono text-[10.5px] text-slate-500">
                        No matching items
                      </div>
                    ) : (
                      filteredSpawnItems.map((item) => {
                        const isSelected = item.id === selectedSpawnItem.id;
                        const ownedCount = getAvailableStationItemCount(
                          state,
                          item.id,
                        );
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSpawnItemId(item.id)}
                            className={`w-full text-left px-2.5 py-1.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-500/18 text-emerald-100'
                                : 'text-slate-300 hover:bg-slate-900/80'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <InventoryCategoryIcon
                                itemId={item.id}
                                category={item.category}
                                color={item.accentColor}
                                className="w-3.5 h-3.5 shrink-0"
                              />
                              <span className="font-mono text-[11px] truncate">
                                {item.name}
                              </span>
                            </span>
                            <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                              {ownedCount}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Spawn Quantity Buttons */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 5, 10, 50].map((qty) => (
                      <button
                        key={qty}
                        type="button"
                        onClick={() =>
                          runAction(
                            () =>
                              onSpawnItem(
                                selectedSpawnItem.id,
                                qty,
                                spawnDest,
                              ),
                            `+${qty} ${selectedSpawnItem.name} → ${
                              spawnDest === 'WAREHOUSE' ? 'Warehouse' : 'Cargo'
                            }`,
                          )
                        }
                        className="h-9 px-2 rounded-lg border border-emerald-500/45 bg-emerald-950/35 hover:bg-emerald-900/50 text-emerald-200 font-mono text-xs font-semibold cursor-pointer transition-colors"
                      >
                        +{qty}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Two-Tap Guarded Destructive Actions */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleDestructiveClick(
                      'CARGO',
                      onClearActiveCargo,
                      'Cleared active ship cargo',
                    )
                  }
                  className={`h-9 px-3 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    confirmClearKey === 'CARGO'
                      ? 'border-rose-400 bg-rose-500/30 text-rose-100 font-semibold'
                      : 'border-rose-500/35 bg-rose-950/20 hover:bg-rose-900/35 text-rose-200'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {confirmClearKey === 'CARGO' ? 'Confirm?' : 'Clear Cargo'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDestructiveClick(
                      'WAREHOUSE',
                      onClearWarehouse,
                      'Cleared Outpost Warehouse',
                    )
                  }
                  className={`h-9 px-3 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    confirmClearKey === 'WAREHOUSE'
                      ? 'border-rose-400 bg-rose-500/30 text-rose-100 font-semibold'
                      : 'border-rose-500/35 bg-rose-950/20 hover:bg-rose-900/35 text-rose-200'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {confirmClearKey === 'WAREHOUSE'
                    ? 'Confirm?'
                    : 'Clear Vault'}
                </button>
              </div>
            </>
          )}

          {/* TAB 3: SPAWNERS (Collapsible Accordions) */}
          {activeTab === 'SPAWNERS' && (
            <div className="space-y-2">
              {renderAccordion(
                'SALVAGE',
                'Derelict Salvage',
                '3 hazard variants',
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnSalvage('DERELICT_WRECK', 'INTACT'),
                        'Spawned Intact Wreck ahead',
                        { tone: 'sky', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Intact
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnSalvage('DERELICT_WRECK', 'UNSTABLE_CORE'),
                        'Spawned Unstable Core wreck',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2 rounded-lg border border-amber-500/45 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Unstable
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnSalvage('DERELICT_WRECK', 'ARMED_SCUTTLE'),
                        'Spawned Armed Scuttle wreck',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2 rounded-lg border border-rose-500/45 bg-rose-950/30 hover:bg-rose-900/40 text-rose-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Armed
                  </button>
                </div>,
              )}

              {renderAccordion(
                'FLEET',
                'System Fleet',
                'Miner · Surveyor · Patrol',
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnSystemVessel('MINER'),
                        'Spawned Miner vessel',
                        { closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2 rounded-lg border border-amber-500/45 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Miner
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnSystemVessel('SURVEYOR'),
                        'Spawned Surveyor vessel',
                        { tone: 'sky', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Surveyor
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnSystemVessel('PATROL'),
                        'Spawned Patrol Corvette',
                        { closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2 rounded-lg border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Patrol
                  </button>
                </div>,
              )}

              {renderAccordion(
                'COSMIC',
                'Voidgates & Ecology',
                'Gate · Phenomenon · Bio',
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(onSpawnVoidgate, 'Spawned Voidgate nearby', {
                        tone: 'sky',
                        closeIfAuto: true,
                      })
                    }
                    className="w-full h-9 px-3 rounded-lg border border-sky-400/60 bg-sky-950/35 hover:bg-sky-900/45 text-sky-100 font-display text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Orbit className="w-3.5 h-3.5 text-sky-300" />
                    Spawn a Gate
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          onSpawnPhenomenaNearShip,
                          'Spawned Phenomenon & Comet',
                          { tone: 'sky', closeIfAuto: true },
                        )
                      }
                      className="h-9 px-2.5 rounded-lg border border-fuchsia-500/45 bg-fuchsia-950/30 hover:bg-fuchsia-900/40 text-fuchsia-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      Phenomenon
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        runAction(onSpawnBioNearShip, 'Spawned Bio near ship', {
                          closeIfAuto: true,
                        })
                      }
                      className="h-9 px-2.5 rounded-lg border border-teal-500/45 bg-teal-950/35 hover:bg-teal-900/45 text-teal-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                      Space Bio
                    </button>
                  </div>
                </div>,
              )}

              {renderAccordion(
                'FAUNA',
                'Aggressive Space Fauna',
                'Swarmer → Mid → Apex Predators',
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnFaunaNearShip('VOID_MITE'),
                        'Spawned Void Mite',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2.5 rounded-lg border border-sky-400/50 bg-sky-950/35 hover:bg-sky-900/45 text-sky-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Void Mite
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnFaunaNearShip('PLASMA_WASP'),
                        'Spawned Plasma Wasp',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2.5 rounded-lg border border-amber-400/50 bg-amber-950/35 hover:bg-amber-900/45 text-amber-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Plasma Wasp
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnFaunaNearShip('RIFT_STALKER'),
                        'Spawned Rift Stalker',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2.5 rounded-lg border border-teal-400/50 bg-teal-950/35 hover:bg-teal-900/45 text-teal-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Rift Stalker
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnFaunaNearShip('CRAG_LEECH'),
                        'Spawned Ore Leech',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2.5 rounded-lg border border-lime-400/50 bg-lime-950/30 hover:bg-lime-900/40 text-lime-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Ore Leech
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnFaunaNearShip('SPORE_MEDUSA'),
                        'Spawned Spore Medusa',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2.5 rounded-lg border border-fuchsia-400/50 bg-fuchsia-950/35 hover:bg-fuchsia-900/45 text-fuchsia-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Spore Medusa
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnFaunaNearShip('ABYSSAL_HYDRA'),
                        'Spawned Abyssal Hydra',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2.5 rounded-lg border border-indigo-400/50 bg-indigo-950/35 hover:bg-indigo-900/45 text-indigo-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Abyssal Hydra
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnFaunaNearShip('SOLAR_BEHEMOTH'),
                        'Spawned Solar Behemoth',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2.5 rounded-lg border border-orange-400/55 bg-orange-950/35 hover:bg-orange-900/45 text-orange-200 font-display text-xs font-semibold cursor-pointer"
                  >
                    Solar Behemoth
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnFaunaNearShip('ALL'),
                        'Spawned all 7 fauna',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2.5 rounded-lg border border-rose-400/50 bg-rose-950/35 hover:bg-rose-900/45 text-rose-200 font-display text-xs font-semibold cursor-pointer"
                  >
                    All 7
                  </button>
                </div>,
              )}

              {renderAccordion(
                'RAIDERS',
                'Frontier Raider Fleets',
                'Scout · Blockade · Dreadnought',
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnRaiderFleetNearShip('SCOUT_WING'),
                        'Spawned Scout Wing',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2 rounded-lg border border-rose-400/45 bg-rose-950/30 hover:bg-rose-900/40 text-rose-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Scout Wing
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnRaiderFleetNearShip('HEAVY_BLOCKADE'),
                        'Spawned Heavy Blockade',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2 rounded-lg border border-orange-400/50 bg-orange-950/35 hover:bg-orange-900/45 text-orange-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Blockade
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onSpawnRaiderFleetNearShip('DREADNOUGHT_FLEET'),
                        'Spawned Dreadnought Fleet',
                        { tone: 'amber', closeIfAuto: true },
                      )
                    }
                    className="h-9 px-2 rounded-lg border border-red-500/55 bg-red-950/40 hover:bg-red-900/50 text-red-200 font-display text-xs font-semibold cursor-pointer"
                  >
                    Dreadnought
                  </button>
                </div>,
              )}

              {renderAccordion(
                'INTEGRITY',
                'Ship Integrity Testing',
                godMode ? 'God Mode ON' : 'Damage / Restore',
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onApplyTestDamage(0.3),
                        'Applied -30% hull test damage',
                        { tone: 'amber' },
                      )
                    }
                    className="h-9 px-3 rounded-lg border border-rose-500/45 bg-rose-950/30 hover:bg-rose-900/40 text-rose-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Flame className="w-3.5 h-3.5" />
                    Damage -30%
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(onFullRestoreShip, 'Ship fully restored')
                    }
                    className="h-9 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    Full Restore
                  </button>
                </div>,
              )}
            </div>
          )}

          {/* TAB 4: FLEET & QA */}
          {activeTab === 'PROGRESSION' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-800/90 bg-ui-card/75 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Commander &amp; Farming XP
                  </span>
                  <span className="font-mono text-[10.5px] text-sky-300 tabular-nums">
                    Cmdr Lv {cmdInfo.level} · Farm Lv {farmingInfo.level}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onGrantCommanderXp(500),
                        'Granted +500 Commander XP',
                        { tone: 'sky' },
                      )
                    }
                    className="h-9 px-2 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-mono text-[11px] cursor-pointer"
                  >
                    +500 XP
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onGrantCommanderXp(2500),
                        'Granted +2,500 Commander XP',
                        { tone: 'sky' },
                      )
                    }
                    className="h-9 px-2 rounded-lg border border-indigo-400/45 bg-indigo-950/30 hover:bg-indigo-900/40 text-indigo-200 font-mono text-[11px] cursor-pointer"
                  >
                    +2.5k XP
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        onLevelUpCommander,
                        'Leveled up Commander (+1)',
                        { tone: 'amber' },
                      )
                    }
                    className="h-9 px-2 rounded-lg border border-amber-400/55 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-mono text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    +1 Lv
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        () => onGrantFarmingXp(250),
                        'Granted +250 Farming XP',
                      )
                    }
                    className="h-9 px-2.5 rounded-lg border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200 font-mono text-[10.5px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sprout className="w-3.5 h-3.5" />
                    +250 Farm XP
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(onMaxFarmingLevel, 'Maxed Farming Mastery (Lv 10)', {
                        tone: 'amber',
                      })
                    }
                    className="h-9 px-2.5 rounded-lg border border-amber-400/50 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-mono text-[10.5px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sprout className="w-3.5 h-3.5" />
                    Max Farm Lv 10
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800/90 bg-ui-card/75 p-3 space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  Fleet, Station &amp; Unlocks
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        onToggleAdminTestCruiser,
                        `Valkyrie Cruiser ${hasAdminCruiser ? 'removed' : 'berthed'}`,
                      )
                    }
                    className={`h-9 px-3 rounded-lg border font-display text-xs font-medium flex items-center justify-center gap-2 cursor-pointer ${
                      hasAdminCruiser
                        ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100'
                        : 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200 hover:bg-emerald-900/35'
                    }`}
                  >
                    <Rocket className="w-3.5 h-3.5" />
                    Valkyrie: {hasAdminCruiser ? 'BERTHED' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(onUnlockAllHulls, 'Unlocked all craftable hulls', {
                        tone: 'sky',
                      })
                    }
                    className="h-9 px-3 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Unlock All Hulls
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        onMaxAllStationDecks,
                        'Maxed all station decks to Mk III',
                        { tone: 'amber' },
                      )
                    }
                    className="h-9 px-3 rounded-lg border border-amber-500/45 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Max All Decks (Mk III)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        onCompleteActiveContracts,
                        `Completed ${state.activeContracts.length} active contracts`,
                      )
                    }
                    className="h-9 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Finish Contracts ({state.activeContracts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        onUnlockAllLogbook,
                        'Unlocked all Logbook entries',
                        { tone: 'sky' },
                      )
                    }
                    className="sm:col-span-2 h-9 px-3 rounded-lg border border-purple-500/45 bg-purple-950/30 hover:bg-purple-900/40 text-purple-200 font-display text-xs font-medium cursor-pointer"
                  >
                    Unlock All Logbook Entries
                  </button>
                </div>
              </div>

              {renderAccordion(
                'DIAGNOSTICS',
                'Live Diagnostics',
                `${saveSizeKb !== null ? `${saveSizeKb} KB` : 'N/A'} · ${diagnostics.visitedSectors} visited`,
                <div className="space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2 font-mono text-[10.5px]">
                    <div>
                      <div className="text-slate-500 text-[9.5px]">SECTOR</div>
                      <div className="text-slate-200 truncate">
                        {diagnostics.sectorKey} · {diagnostics.regionKind}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 text-[9.5px]">ARCHETYPE</div>
                      <div className="text-emerald-300 truncate">
                        {diagnostics.archetype}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 text-[9.5px]">SEED</div>
                      <div className="text-sky-300 truncate">
                        {diagnostics.sectorSeed}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 text-[9.5px]">BODIES</div>
                      <div className="text-slate-200">
                        {diagnostics.starCount}★ · {diagnostics.planetCount}P ·{' '}
                        {diagnostics.beltCount}B · {diagnostics.poiCount}POI
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 text-[9.5px]">LIVE SIM</div>
                      <div className="text-slate-200">
                        {diagnostics.bioCount} Bio · {diagnostics.phenomenaCount}{' '}
                        Phen · {diagnostics.cometCount} Comet
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 text-[9.5px]">
                        WAREHOUSE
                      </div>
                      <div className="text-slate-200">
                        {diagnostics.warehouseTotalUnits}u (
                        {diagnostics.warehouseItemTypes} types)
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyDiagnostics}
                    className="w-full h-8 px-3 rounded-lg border border-slate-700/80 bg-slate-900/70 hover:bg-slate-800 text-slate-300 font-mono text-[10px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    Copy Diagnostics
                  </button>
                </div>,
              )}
            </div>
          )}

          {/* TAB 5: TIMERS */}
          {activeTab === 'TIMERS' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-800/90 bg-ui-card/75 p-3 space-y-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  Station Queues &amp; World Clock ({diagnostics.worldTime.toFixed(0)}s)
                </div>
                <button
                  type="button"
                  onClick={() =>
                    runAction(
                      onCompleteAllJobs,
                      `Completed ${diagnostics.activeJobsCount} active job${diagnostics.activeJobsCount === 1 ? '' : 's'}`,
                    )
                  }
                  className="w-full h-10 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Zap className="w-4 h-4" />
                  Instant-Complete All Jobs ({diagnostics.activeJobsCount}{' '}
                  active)
                </button>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { sec: 60, label: '+1m' },
                    { sec: 300, label: '+5m' },
                    { sec: 1800, label: '+30m' },
                  ].map((step) => (
                    <button
                      key={step.sec}
                      type="button"
                      onClick={() =>
                        runAction(
                          () => onAdvanceWorldTime(step.sec),
                          `Advanced world time ${step.label}`,
                          { tone: 'sky' },
                        )
                      }
                      className="h-9 px-2.5 rounded-lg border border-sky-500/45 bg-sky-950/30 hover:bg-sky-900/40 text-sky-200 font-mono text-xs font-medium flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {step.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800/90 bg-ui-card/75 p-3 space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  Live Simulation Speed (Runtime Only)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {TIME_SCALES.map((scale) => (
                    <button
                      key={scale}
                      type="button"
                      onClick={() =>
                        runAction(
                          () => onSetTimeScale(scale),
                          `Time scale set to ${scale}×`,
                          { tone: 'sky' },
                        )
                      }
                      className={`h-9 rounded-lg border font-mono text-xs font-semibold cursor-pointer transition-all ${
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
