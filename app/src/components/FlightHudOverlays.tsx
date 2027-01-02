import React, { RefObject } from 'react';
import { CheckCircle2, ClipboardList, Cpu, Flame, Navigation, Orbit, Package, Radar, Radio, Sparkles, X, Zap } from 'lucide-react';
import type {
  ActiveSalvageFuseHud,
  EngageableVoidgateHud,
  HailableFreeTraderHud,
  HailableNpcOutpostHud,
  SalvageableFallenVoidgateHud,
  TrackedContractHud,
  WildlifeTargetHud,
} from '../hooks/cockpitSnapshot';
import { ToastMessage } from '../hooks/useToast';
import { formatDamageCauseLabel } from '../simulation/engine';
import { formatHazardProfileLabel } from '../simulation/hazards';
import type { RouteGuidance } from '../simulation/routing';
import {
  formatBioSizeClass,
  formatBioTemperament,
} from '../simulation/xenobiology';
import {
  MiningExtractionStatus,
  ScoopMode,
  SectorHazardProfile,
  ShipDamageCause,
} from '../types/universe';

export interface FlightHudCockpitSlice {
  isDocked: boolean;
  dockedStationName: string | null;
  dockedStationKind?: 'PLAYER_OUTPOST' | 'LEISURE_STATION' | null;
  isDestroyed: boolean;
  respawnTimer: number;
  activeHazardCause: ShipDamageCause | null;
  shieldHitFlash: number;
  hullHitFlash: number;
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
  orbitSyncPlanetName: string | null;
  emInterferenceActive: boolean;
  scoopActive: boolean;
  scoopMode: ScoopMode | null;
  scoopSourceName: string;
  scoopProgress: number;
  scoopCargoFull: boolean;
  scoopScanRequired: boolean;
  miningExtractionStatus: MiningExtractionStatus;
  wildlifeTargetHud?: WildlifeTargetHud | null;
  cargoUsedSlots: number;
  cargoMaxSlots: number;
  thermalHeat: number;
  flareShimmerIntensity: number;
  ambientSurgeWarning: boolean;
  ambientSurgeActive: boolean;
  ambientSurgeSheltered: boolean;
  ambientSurgeShelterName: string | null;
  sectorHazardProfile: SectorHazardProfile;
  routeGuidance: RouteGuidance | null;
  activeSalvageFuse: ActiveSalvageFuseHud | null;
  trackedContract: TrackedContractHud | null;
  hailableTrader: HailableFreeTraderHud | null;
  hailableNpcOutpost: HailableNpcOutpostHud | null;
  engageableVoidgate: EngageableVoidgateHud | null;
  salvageableFallenVoidgate: SalvageableFallenVoidgateHud | null;
  manualColonyDelivery?: import('../simulation/colonies').ManualColonyDeliveryOffer | null;
}

export interface FlightHudOverlaysProps {
  cockpit: FlightHudCockpitSlice;
  anyOverlayOpen: boolean;
  radarEnabled: boolean;
  showOrbitSyncIndicator: boolean;
  outpostHitBtnRef: RefObject<HTMLButtonElement | null>;
  toast: ToastMessage | null;
  toastVisible: boolean;
  onOpenShipyard: () => void;
  onOpenLeisureStation?: () => void;
  onClearRoute: () => void;
  onOpenStarChart: () => void;
  onClickTrackedContract: () => void;
  onOpenCargo: () => void;
  onTriggerScan: () => void;
  onHailFreeTrader: (traderId: string) => void;
  onHailNpcOutpost: (factionId: string) => void;
  onEngageVoidgate: () => void;
  onSalvageFallenVoidgate: () => void;
  onDeliverColonySupply?: () => void;
}

export const FlightHudOverlays: React.FC<FlightHudOverlaysProps> = React.memo(
  ({
    cockpit,
    anyOverlayOpen,
    radarEnabled,
    showOrbitSyncIndicator,
    outpostHitBtnRef,
    toast,
    toastVisible,
    onOpenShipyard,
    onOpenLeisureStation,
    onClearRoute,
    onOpenStarChart,
    onClickTrackedContract,
    onOpenCargo,
    onTriggerScan,
    onHailFreeTrader,
    onHailNpcOutpost,
    onEngageVoidgate,
    onSalvageFallenVoidgate,
    onDeliverColonySupply,
  }) => {
    const showFallbackHealth =
      !radarEnabled &&
      (cockpit.activeHazardCause !== null ||
        cockpit.shieldHitFlash > 0.05 ||
        cockpit.hullHitFlash > 0.05);

    const topCenterAlertCount =
      !anyOverlayOpen && !cockpit.isDestroyed
        ? (showFallbackHealth ? 1 : 0) +
          (cockpit.activeHazardCause ? 1 : 0) +
          (cockpit.activeSalvageFuse ? 1 : 0)
        : 0;

    const toastTopClass =
      topCenterAlertCount >= 2
        ? 'top-[132px]'
        : topCenterAlertCount === 1
          ? 'top-[104px]'
          : 'top-[74px]';

    const renderContextualStatusPill = () => {
      if (cockpit.wildlifeTargetHud) {
        const wt = cockpit.wildlifeTargetHud;
        const tempClass =
          wt.temperament === 'APEX_HOSTILE'
            ? 'text-rose-300'
            : wt.temperament === 'TERRITORIAL'
              ? 'text-amber-300'
              : 'text-emerald-300';
        const statusTag =
          wt.extractionStatus === 'CARGO_FULL'
            ? 'CARGO FULL'
            : wt.extractionStatus === 'MOVE_CLOSER'
              ? 'CLOSE RANGE'
              : wt.extractionStatus === 'CONTAINING'
                ? `CONTAINING ${Math.round(wt.containmentProgress * 100)}%`
                : wt.extractionStatus === 'WEAKENING'
                  ? `WEAKENING · HULL ${Math.round(wt.hullRatio * 100)}%`
                  : wt.kind === 'HOSTILE'
                    ? `HULL ${Math.round(wt.hullRatio * 100)}%`
                    : 'DOCILE TARGET';

        return (
          <div className="px-2.5 py-1 rounded-md border border-teal-400/70 bg-[#051B20]/92 font-mono text-[10px] sm:text-[11px] text-teal-100 tracking-wide flex items-center gap-2 whitespace-nowrap shadow-md">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: wt.accentColor }}
            />
            <span className="font-semibold text-slate-50">
              {wt.variantRarity === 'APEX' ? '★ ' : ''}
              {wt.colorMorphLabel} {wt.speciesName}
            </span>
            <span className="text-slate-500">·</span>
            <span className={tempClass}>
              {formatBioTemperament(wt.temperament).toUpperCase()}
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300">
              {formatBioSizeClass(wt.sizeClass).toUpperCase()}
            </span>
            <span className="text-slate-500">·</span>
            <span
              className={
                wt.extractionStatus === 'CARGO_FULL'
                  ? 'text-rose-300 font-semibold'
                  : wt.extractionStatus === 'MOVE_CLOSER'
                    ? 'text-amber-300 font-semibold'
                    : 'text-teal-300 font-semibold'
              }
            >
              {statusTag}
            </span>
          </div>
        );
      }

      if (cockpit.ambientSurgeActive) {
        if (cockpit.ambientSurgeSheltered) {
          return (
            <div className="px-2.5 py-1 rounded-md border border-emerald-400/70 bg-[#07221B]/90 font-mono text-[10px] sm:text-[11px] text-emerald-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap shadow-md">
              <Sparkles className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              SURGE SHELTERED ·{' '}
              {(cockpit.ambientSurgeShelterName ?? 'MAGNETOSPHERE').toUpperCase()}
            </div>
          );
        }
        return (
          <div className="px-2.5 py-1 rounded-md border border-rose-500/75 bg-[#2A0912]/90 font-mono text-[10px] sm:text-[11px] text-rose-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap animate-pulse shadow-md">
            <Zap className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            {formatHazardProfileLabel(cockpit.sectorHazardProfile).toUpperCase()} SURGE ACTIVE
          </div>
        );
      }

      if (cockpit.ambientSurgeWarning) {
        return (
          <div className="px-2.5 py-1 rounded-md border border-amber-400/70 bg-[#241606]/88 font-mono text-[10px] sm:text-[11px] text-amber-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap animate-pulse shadow-md">
            <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            {cockpit.ambientSurgeSheltered
              ? `INCOMING SURGE · SHELTERED (${(cockpit.ambientSurgeShelterName ?? 'PLANET').toUpperCase()})`
              : `INCOMING ${formatHazardProfileLabel(cockpit.sectorHazardProfile).toUpperCase()} SURGE · SEEK PLANET SHELTER`}
          </div>
        );
      }

      if (cockpit.miningExtractionStatus === 'TERRITORY_RESTRICTED') {
        return (
          <div className="px-2.5 py-1 rounded-md border border-rose-400/70 bg-[#260913]/90 font-mono text-[10px] sm:text-[11px] text-rose-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap shadow-md">
            <Zap className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            MINING RESTRICTED · SOVEREIGN TERRITORY
          </div>
        );
      }

      if (
        cockpit.isDocked &&
        cockpit.dockedStationName &&
        cockpit.dockedStationKind === 'LEISURE_STATION' &&
        onOpenLeisureStation
      ) {
        return (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onOpenLeisureStation}
            aria-label={`Open Leisure Hub at ${cockpit.dockedStationName}`}
            className="pointer-events-auto px-3 py-1 rounded-md border border-pink-400/80 bg-[#230B22]/94 hover:bg-[#351133]/95 font-mono text-[10px] sm:text-[11px] font-semibold text-amber-100 tracking-wide flex items-center gap-1.5 whitespace-nowrap shadow-md transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-pink-300 shrink-0 animate-pulse" />
            OPEN LEISURE HUB · {cockpit.dockedStationName.toUpperCase()}
          </button>
        );
      }

      if (cockpit.engageableVoidgate) {
        const gate = cockpit.engageableVoidgate;
        return (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onEngageVoidgate}
            aria-label={`Engage Voidgate ${gate.name}`}
            className="pointer-events-auto px-3 py-1 rounded-md border border-sky-400/80 bg-[#071A32]/94 hover:bg-[#0B284A]/95 font-mono text-[10px] sm:text-[11px] font-semibold text-sky-100 tracking-wide flex items-center gap-1.5 whitespace-nowrap shadow-md transition-colors cursor-pointer"
          >
            <Orbit className="w-3.5 h-3.5 text-sky-300 shrink-0 animate-pulse" />
            ENGAGE VOIDGATE · {gate.name.toUpperCase()}
          </button>
        );
      }

      if (cockpit.hailableNpcOutpost) {
        const op = cockpit.hailableNpcOutpost;
        return (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onHailNpcOutpost(op.factionId)}
            aria-label={`Hail ${op.stationName}`}
            className="pointer-events-auto px-3 py-1 rounded-md border bg-[#091224]/92 hover:bg-[#101E38]/95 font-mono text-[10px] sm:text-[11px] tracking-wide flex items-center gap-1.5 whitespace-nowrap shadow-md transition-colors cursor-pointer"
            style={{
              borderColor: `${op.colorHex}B0`,
              color: op.colorHex,
            }}
          >
            <Radio className="w-3.5 h-3.5 shrink-0 animate-pulse" />
            HAIL OUTPOST · {op.stationName.toUpperCase()}
          </button>
        );
      }

      if (cockpit.manualColonyDelivery && onDeliverColonySupply) {
        const offer = cockpit.manualColonyDelivery;
        return (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onDeliverColonySupply}
            aria-label={`Deliver ${offer.cropName} to ${offer.colonyName}`}
            className="pointer-events-auto px-3 py-1 rounded-md border border-emerald-400/80 bg-[#05231B]/92 hover:bg-[#08382A]/95 font-mono text-[10px] sm:text-[11px] text-emerald-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap shadow-md transition-colors cursor-pointer"
          >
            <Package className="w-3.5 h-3.5 text-emerald-300 shrink-0 animate-pulse" />
            DELIVER {offer.cropName.toUpperCase()} → {offer.colonyName.toUpperCase()} (+{offer.bonusCredits} CR)
          </button>
        );
      }

      if (cockpit.hailableTrader) {
        const trader = cockpit.hailableTrader;
        return (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onHailFreeTrader(trader.id)}
            aria-label={`Hail Free Trader ${trader.callsign}`}
            className="pointer-events-auto px-3 py-1 rounded-md border border-emerald-400/75 bg-[#06221A]/90 hover:bg-[#093226]/95 font-mono text-[10px] sm:text-[11px] text-emerald-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap shadow-md transition-colors cursor-pointer"
          >
            <Radio className="w-3.5 h-3.5 text-emerald-300 shrink-0 animate-pulse" />
            HAIL · {trader.callsign} ({trader.distance}u)
          </button>
        );
      }

      if (cockpit.thermalHeat > 0.32) {
        return (
          <div className="px-2.5 py-1 rounded-md border border-orange-500/60 bg-[#210D06]/85 font-mono text-[10px] sm:text-[11px] text-orange-300 tracking-wide flex items-center gap-1.5 whitespace-nowrap animate-pulse shadow-md">
            <Flame className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            CORONA HEAT {Math.round(cockpit.thermalHeat * 100)}%
          </div>
        );
      }

      if (
        cockpit.miningExtractionStatus === 'CARGO_FULL' ||
        cockpit.scoopCargoFull
      ) {
        return (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onOpenCargo}
            aria-label={`Cargo hold full (${cockpit.cargoUsedSlots}/${cockpit.cargoMaxSlots}). Open Cargo Hold`}
            className="pointer-events-auto px-2.5 py-1 rounded-md border border-rose-400/65 bg-[#230B14]/88 hover:bg-[#33101D]/95 font-mono text-[10px] sm:text-[11px] text-rose-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap tabular-nums shadow-md transition-colors cursor-pointer"
          >
            <Package className="w-3.5 h-3.5 text-rose-300 shrink-0" />
            CARGO FULL · {cockpit.cargoUsedSlots}/{cockpit.cargoMaxSlots}
          </button>
        );
      }

      if (cockpit.scoopActive && !cockpit.scoopCargoFull) {
        return (
          <div
            className={`px-2.5 py-1 rounded-md font-mono text-[10px] sm:text-[11px] tracking-wide flex items-center gap-1.5 whitespace-nowrap tabular-nums shadow-md ${
              cockpit.scoopMode === 'ORBITAL_PROBE'
                ? 'border border-amber-400/55 bg-[#1F1507]/88 text-amber-200'
                : cockpit.scoopMode === 'SALVAGE_TETHER'
                  ? 'border border-amber-400/65 bg-[#1E1308]/90 text-amber-100'
                  : 'border border-cyan-400/55 bg-[#061824]/88 text-cyan-200'
            }`}
          >
            {cockpit.scoopMode === 'ORBITAL_PROBE' ? (
              <Cpu className="w-3.5 h-3.5 text-amber-300 shrink-0 animate-pulse" />
            ) : cockpit.scoopMode === 'SALVAGE_TETHER' ? (
              <Package className="w-3.5 h-3.5 text-amber-300 shrink-0 animate-pulse" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-cyan-300 shrink-0 animate-pulse" />
            )}
            {cockpit.scoopMode === 'ORBITAL_PROBE'
              ? 'ORBITAL PROBES'
              : cockpit.scoopMode === 'SALVAGE_TETHER'
                ? 'SALVAGE TETHER'
                : cockpit.scoopMode === 'EXOTIC_SKIM'
                  ? 'EXOTIC SKIM'
                  : cockpit.scoopMode === 'BIO_SAMPLE'
                    ? 'BIO SAMPLE'
                    : cockpit.scoopMode === 'COMET_SCOOP'
                      ? 'COMET SCOOP'
                      : 'GAS SCOOP'}{' '}
            {Math.round(cockpit.scoopProgress * 100)}% ·{' '}
            {cockpit.scoopSourceName}
          </div>
        );
      }

      if (
        !cockpit.isDocked &&
        !cockpit.scoopActive &&
        cockpit.scoopScanRequired &&
        cockpit.scoopSourceName
      ) {
        return (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onTriggerScan}
            aria-label={`Trigger sensor pulse to deploy probes at ${cockpit.scoopSourceName}`}
            className="pointer-events-auto px-2.5 py-1 rounded-md border border-sky-400/45 bg-[#071828]/85 hover:bg-[#0C263E]/92 font-mono text-[10px] sm:text-[11px] text-sky-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap shadow-md transition-colors cursor-pointer"
          >
            <Radar className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            SCAN TO DEPLOY PROBES · {cockpit.scoopSourceName}
          </button>
        );
      }

      if (cockpit.flareShimmerIntensity > 0.25) {
        return (
          <div className="px-2.5 py-1 rounded-md border border-amber-500/60 bg-[#211206]/85 font-mono text-[10px] sm:text-[11px] text-amber-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap animate-pulse shadow-md">
            <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            SOLAR FLARE SHIMMER
          </div>
        );
      }

      if (cockpit.emInterferenceActive && !radarEnabled) {
        return (
          <div className="px-2.5 py-1 rounded-md border border-violet-400/65 bg-[#120924]/88 font-mono text-[10px] sm:text-[11px] text-violet-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap animate-pulse shadow-md">
            <Zap className="w-3.5 h-3.5 text-violet-300 shrink-0" />
            EM INTERFERENCE
          </div>
        );
      }

      if (
        showOrbitSyncIndicator &&
        !cockpit.isDocked &&
        cockpit.orbitSyncPlanetName
      ) {
        return (
          <div className="px-2.5 py-1 rounded-md border border-emerald-500/40 bg-[#06151C]/80 font-mono text-[10px] sm:text-[11px] text-emerald-300 tracking-wide flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            ORBIT SYNC: {cockpit.orbitSyncPlanetName}
          </div>
        );
      }

      return null;
    };

    return (
      <>
        {/* Direct In-World Tappable Frontier Outpost Target When Docked */}
        {cockpit.isDocked &&
          cockpit.dockedStationName &&
          cockpit.dockedStationKind !== 'LEISURE_STATION' &&
          !anyOverlayOpen && (
          <button
            ref={outpostHitBtnRef}
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onOpenShipyard}
            aria-label={`Open Home Outpost at ${cockpit.dockedStationName}`}
            className="fixed top-0 left-0 z-22 rounded-full bg-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/90"
            style={{
              transform: 'translate3d(-9999px, -9999px, 0)',
              pointerEvents: 'none',
            }}
          />
        )}

        {/* Minimal Fallback Health Bar (if Minimap Radar is disabled AND taking damage) + Live Hazard Pill */}
        {!anyOverlayOpen && !cockpit.isDestroyed && (
          <div className="fixed top-[max(0.85rem,env(safe-area-inset-top,14px))] left-1/2 -translate-x-1/2 z-25 pointer-events-none flex flex-col items-center gap-1.5">
            {showFallbackHealth && (
              <div className="w-[144px] sm:w-[172px] px-2 py-1.5 rounded-full border border-slate-700/70 bg-[#060E17]/80 backdrop-blur-md shadow-lg space-y-1">
                <div className="h-1.5 rounded-full bg-slate-900/90 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-[width] duration-100"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          cockpit.maxShield > 0
                            ? (cockpit.shield / cockpit.maxShield) * 100
                            : 0,
                        ),
                      )}%`,
                    }}
                  />
                </div>
                <div className="h-1.5 rounded-full bg-slate-900/90 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-100 ${
                      cockpit.maxHull > 0 &&
                      cockpit.hull / cockpit.maxHull <= 0.3
                        ? 'bg-gradient-to-r from-rose-600 to-rose-400'
                        : cockpit.maxHull > 0 &&
                            cockpit.hull / cockpit.maxHull <= 0.6
                          ? 'bg-gradient-to-r from-amber-500 to-amber-300'
                          : 'bg-gradient-to-r from-emerald-500 to-emerald-300'
                    }`}
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          cockpit.maxHull > 0
                            ? (cockpit.hull / cockpit.maxHull) * 100
                            : 0,
                        ),
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {cockpit.activeHazardCause && (
              <div className="px-2.5 py-0.5 rounded-md border border-rose-500/60 bg-rose-950/80 font-mono text-[10px] font-semibold text-rose-200 tracking-wider uppercase animate-pulse shadow-md">
                ⚠ {formatDamageCauseLabel(cockpit.activeHazardCause)}
              </div>
            )}

            {cockpit.activeSalvageFuse && (
              <div className="px-3 py-1 rounded-md border border-rose-400/80 bg-[#2A0912]/92 font-mono text-[11px] font-semibold text-rose-100 tracking-wider uppercase animate-pulse shadow-lg tabular-nums">
                ⚠{' '}
                {cockpit.activeSalvageFuse.hazardKind === 'ARMED_SCUTTLE'
                  ? 'ARMED SCUTTLE'
                  : 'CORE OVERLOAD'}{' '}
                · {cockpit.activeSalvageFuse.remaining.toFixed(1)}s — CLEAR BLAST ZONE
              </div>
            )}
          </div>
        )}

        {/* Ship Destruction Emergency Recovery Overlay */}
        {cockpit.isDestroyed && (
          <div className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center bg-rose-950/35 backdrop-blur-[2px]">
            <div className="px-6 py-4 rounded-xl border border-rose-500/60 bg-[#0A0810]/90 text-center shadow-2xl">
              <div className="font-mono text-xs tracking-[0.25em] text-rose-400 uppercase mb-1">
                Critical Hull Failure
              </div>
              <div className="text-lg sm:text-xl font-bold tracking-wide text-slate-100">
                EMERGENCY POD RECOVERY
              </div>
              <div className="font-mono text-xs text-slate-400 mt-1.5">
                Returning to Home Outpost in{' '}
                {Math.max(0, cockpit.respawnTimer).toFixed(1)}s · Onboard cargo
                lost
              </div>
            </div>
          </div>
        )}

        {/* Top-Right Flight Status Indicators (max 2 persistent nav/goal pills + 1 prioritized contextual slot) */}
        {!anyOverlayOpen && (
          <div
            className={`fixed ${
              radarEnabled
                ? 'top-[max(4.15rem,calc(env(safe-area-inset-top,14px)+54px))]'
                : 'top-[max(6.25rem,calc(env(safe-area-inset-top,14px)+86px))]'
            } right-3.5 sm:right-5 z-25 pointer-events-none flex flex-col items-end gap-1.5`}
          >
            {cockpit.routeGuidance && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="pointer-events-auto rounded-md border border-emerald-400/55 bg-[#051B16]/88 hover:bg-[#072821]/95 font-mono text-[10px] sm:text-[11px] text-emerald-200 tracking-wide flex items-center whitespace-nowrap tabular-nums shadow-md transition-colors"
              >
                <button
                  type="button"
                  onClick={onOpenStarChart}
                  aria-label={`Open Star Chart for route to ${cockpit.routeGuidance.targetLabel}`}
                  className="pl-2.5 pr-1.5 py-1 flex items-center gap-1.5 cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate max-w-[140px] sm:max-w-[180px]">
                    {cockpit.routeGuidance.targetLabel}
                  </span>
                  <span className="text-emerald-400/80">·</span>
                  <span className="font-semibold text-emerald-300">
                    {cockpit.routeGuidance.nextDir} (
                    {cockpit.routeGuidance.hopsRemaining})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onClearRoute}
                  aria-label="Clear plotted galactic route"
                  className="mr-1 p-1 rounded hover:bg-emerald-500/20 text-emerald-300/80 hover:text-emerald-100 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {cockpit.trackedContract && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onClickTrackedContract}
                aria-label={
                  cockpit.trackedContract.completed
                    ? `Completed contract ${cockpit.trackedContract.title}. Open Bridge or plot route home`
                    : `Tracked contract ${cockpit.trackedContract.title}. Open Subspace Comms`
                }
                className={`pointer-events-auto px-2.5 py-1 rounded-md font-mono text-[10px] sm:text-[11px] tracking-wide flex items-center gap-1.5 whitespace-nowrap tabular-nums shadow-md transition-colors cursor-pointer ${
                  cockpit.trackedContract.completed
                    ? 'border border-emerald-400/60 bg-[#051F17]/90 hover:bg-[#082E22]/95 text-emerald-200'
                    : 'border border-sky-400/45 bg-[#071626]/85 hover:bg-[#0B223A]/95 text-sky-200'
                }`}
              >
                {cockpit.trackedContract.completed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <ClipboardList className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                )}
                <span className="truncate max-w-[140px] sm:max-w-[185px]">
                  {cockpit.trackedContract.title}
                </span>
                <span className="opacity-65">·</span>
                <span
                  className={
                    cockpit.trackedContract.completed
                      ? 'font-semibold text-emerald-300'
                      : 'font-semibold text-sky-300'
                  }
                >
                  {cockpit.trackedContract.completed
                    ? 'CLAIM AT BRIDGE'
                    : `${cockpit.trackedContract.progress}/${cockpit.trackedContract.target}`}
                </span>
              </button>
            )}

            {renderContextualStatusPill()}
          </div>
        )}

        {/* Transient Toast (dynamically offset below top-center alerts to prevent overlap) */}
        <div
          aria-live="polite"
          className={`fixed ${toastTopClass} left-1/2 -translate-x-1/2 z-50 pointer-events-none transition-all duration-200 ${
            toastVisible && toast
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 -translate-y-2'
          }`}
        >
          {toast && (
            <div
              className={`px-4 py-2 rounded-lg border text-center shadow-lg ${
                toast.tone === 'warning'
                  ? 'border-amber-500/60 bg-[#1A1207]/95 text-amber-200'
                  : toast.tone === 'info'
                    ? 'border-sky-400/50 bg-[#071529]/95 text-sky-100'
                    : 'border-slate-700/90 bg-ui-card/95 text-slate-200'
              }`}
            >
              <div className="font-mono text-xs font-medium tracking-wide whitespace-nowrap tabular-nums">
                {toast.title}
              </div>
              {toast.subtitle && (
                <div
                  className={`font-mono text-[10px] mt-0.5 whitespace-nowrap ${
                    toast.tone === 'warning'
                      ? 'text-amber-300/80'
                      : toast.tone === 'info'
                        ? 'text-sky-300/80'
                        : 'text-slate-400'
                  }`}
                >
                  {toast.subtitle}
                </div>
              )}
            </div>
          )}
        </div>
      </>
    );
  },
  (prev, next) => {
    if (
      prev.anyOverlayOpen !== next.anyOverlayOpen ||
      prev.radarEnabled !== next.radarEnabled ||
      prev.showOrbitSyncIndicator !== next.showOrbitSyncIndicator ||
      prev.outpostHitBtnRef !== next.outpostHitBtnRef ||
      prev.toast !== next.toast ||
      prev.toastVisible !== next.toastVisible ||
      prev.onOpenShipyard !== next.onOpenShipyard ||
      prev.onOpenLeisureStation !== next.onOpenLeisureStation ||
      prev.onClearRoute !== next.onClearRoute ||
      prev.onOpenStarChart !== next.onOpenStarChart ||
      prev.onClickTrackedContract !== next.onClickTrackedContract ||
      prev.onOpenCargo !== next.onOpenCargo ||
      prev.onTriggerScan !== next.onTriggerScan ||
      prev.onHailFreeTrader !== next.onHailFreeTrader ||
      prev.onHailNpcOutpost !== next.onHailNpcOutpost ||
      prev.onEngageVoidgate !== next.onEngageVoidgate ||
      prev.onSalvageFallenVoidgate !== next.onSalvageFallenVoidgate
    ) {
      return false;
    }
    const a = prev.cockpit;
    const b = next.cockpit;
    if (a === b) return true;
    return (
      a.isDocked === b.isDocked &&
      a.dockedStationName === b.dockedStationName &&
      a.dockedStationKind === b.dockedStationKind &&
      a.isDestroyed === b.isDestroyed &&
      a.respawnTimer === b.respawnTimer &&
      a.activeHazardCause === b.activeHazardCause &&
      a.shieldHitFlash === b.shieldHitFlash &&
      a.hullHitFlash === b.hullHitFlash &&
      a.hull === b.hull &&
      a.maxHull === b.maxHull &&
      a.shield === b.shield &&
      a.maxShield === b.maxShield &&
      a.orbitSyncPlanetName === b.orbitSyncPlanetName &&
      a.emInterferenceActive === b.emInterferenceActive &&
      a.scoopActive === b.scoopActive &&
      a.scoopMode === b.scoopMode &&
      a.scoopSourceName === b.scoopSourceName &&
      a.scoopProgress === b.scoopProgress &&
      a.scoopCargoFull === b.scoopCargoFull &&
      a.scoopScanRequired === b.scoopScanRequired &&
      a.miningExtractionStatus === b.miningExtractionStatus &&
      a.cargoUsedSlots === b.cargoUsedSlots &&
      a.cargoMaxSlots === b.cargoMaxSlots &&
      a.thermalHeat === b.thermalHeat &&
      a.flareShimmerIntensity === b.flareShimmerIntensity &&
      a.ambientSurgeWarning === b.ambientSurgeWarning &&
      a.ambientSurgeActive === b.ambientSurgeActive &&
      a.ambientSurgeSheltered === b.ambientSurgeSheltered &&
      a.ambientSurgeShelterName === b.ambientSurgeShelterName &&
      a.sectorHazardProfile === b.sectorHazardProfile &&
      a.routeGuidance === b.routeGuidance &&
      a.activeSalvageFuse === b.activeSalvageFuse &&
      a.trackedContract === b.trackedContract &&
      a.hailableTrader === b.hailableTrader &&
      a.hailableNpcOutpost === b.hailableNpcOutpost &&
      a.engageableVoidgate === b.engageableVoidgate &&
      a.salvageableFallenVoidgate === b.salvageableFallenVoidgate &&
      a.manualColonyDelivery === b.manualColonyDelivery
    );
  },
);
