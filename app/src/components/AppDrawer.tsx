import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import {
  JoystickSide,
  NavigationWaypoint,
  RadarSettings,
  UiThemeId,
  UniverseState,
} from '../types/universe';
import { getCurrentSector } from '../simulation/engine';
import { DrawerCommanderView } from './drawer/DrawerCommanderView';
import { DrawerCommsView } from './drawer/DrawerCommsView';
import { DrawerHomeView } from './drawer/DrawerHomeView';
import { DrawerOptionsView } from './drawer/DrawerOptionsView';
import { RadarFilterKey } from './drawer/DrawerShared';
import { DrawerTelemetryView } from './drawer/DrawerTelemetryView';

export type { JoystickSide, RadarFilterKey };

export type DrawerView = 'HOME' | 'COMMANDER' | 'TELEMETRY' | 'OPTIONS' | 'COMMS';

export interface AppDrawerProps {
  isOpen: boolean;
  initialView?: DrawerView;
  suppressEscape?: boolean;
  state: UniverseState;
  joystickSide: JoystickSide;
  radarSettings: RadarSettings;
  showGridGuides: boolean;
  showOrbitalPaths: boolean;
  showAsteroidBeltBands: boolean;
  showEdgeIndicators: boolean;
  showOrbitSyncIndicator: boolean;
  uiTheme: UiThemeId;
  muted: boolean;
  lastSavedAt: number | null;
  unscannedInRangeCount?: number;
  onClose: () => void;
  onOpenStarChart: () => void;
  onOpenSystemMap: () => void;
  onOpenScanner: () => void;
  onOpenLogbook: () => void;
  onOpenCargo: () => void;
  onSetWaypoint: (waypoint: NavigationWaypoint | null) => void;
  onClaimTerritory: (gridX: number, gridY: number, outpostName?: string) => void;
  onRenameHomeBase: (stationName: string) => void;
  onChangeJoystickSide: (side: JoystickSide) => void;
  onChangeUiTheme: (themeId: UiThemeId) => void;
  onToggleMinimap: () => void;
  onToggleRadarFilter: (key: RadarFilterKey) => void;
  onToggleGridGuides: () => void;
  onToggleOrbitalPaths: () => void;
  onToggleAsteroidBeltBands: () => void;
  onToggleEdgeIndicators: () => void;
  onToggleOrbitSyncIndicator: () => void;
  onToggleMute: () => void;
  onExportSave: () => void;
  onImportSave: (jsonText: string) => { ok: boolean; error?: string };
  onOpenNewGalaxyModal: () => void;
  onOpenAdminConsole: () => void;
  onTogglePinContract: (contractId: string) => void;
  onAbandonContract: (contractId: string) => void;
  onPlotRoute: (gridX: number, gridY: number, label?: string) => void;
  onDismissSalvageLead: (leadId: string) => void;
}

export const AppDrawer: React.FC<AppDrawerProps> = ({
  isOpen,
  initialView = 'HOME',
  suppressEscape = false,
  state,
  joystickSide,
  radarSettings,
  showGridGuides,
  showOrbitalPaths,
  showAsteroidBeltBands,
  showEdgeIndicators,
  showOrbitSyncIndicator,
  uiTheme,
  muted,
  lastSavedAt,
  unscannedInRangeCount = 0,
  onClose,
  onOpenStarChart,
  onOpenSystemMap,
  onOpenScanner,
  onOpenLogbook,
  onOpenCargo,
  onSetWaypoint,
  onClaimTerritory,
  onRenameHomeBase,
  onChangeJoystickSide,
  onChangeUiTheme,
  onToggleMinimap,
  onToggleRadarFilter,
  onToggleGridGuides,
  onToggleOrbitalPaths,
  onToggleAsteroidBeltBands,
  onToggleEdgeIndicators,
  onToggleOrbitSyncIndicator,
  onToggleMute,
  onExportSave,
  onImportSave,
  onOpenNewGalaxyModal,
  onOpenAdminConsole,
  onTogglePinContract,
  onAbandonContract,
  onPlotRoute,
  onDismissSalvageLead,
}) => {
  const [view, setView] = useState<DrawerView>(initialView);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const receivedPointerDownWhileOpenRef = useRef<boolean>(false);

  useEffect(() => {
    receivedPointerDownWhileOpenRef.current = false;
    if (isOpen) {
      setView(initialView);
    }
  }, [isOpen, initialView]);

  useEffect(() => {
    if (!isOpen) {
      setView('HOME');
      return;
    }

    setNowTick(Date.now());
    const intervalId = window.setInterval(() => {
      setNowTick(Date.now());
    }, 5000);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (suppressEscape) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (view !== 'HOME') {
          setView('HOME');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, suppressEscape, view, onClose]);

  if (!isOpen) return null;

  const sector = getCurrentSector(state);
  const isFullScreenApp = view !== 'HOME';
  const isDocked = Boolean(state.ship.isDocked && state.ship.dockedStationName);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ship OS App Drawer"
      className={`fixed inset-0 z-35 flex ${
        isFullScreenApp
          ? 'bg-ui-base'
          : 'items-stretch sm:items-center justify-center bg-ui-base sm:bg-ui-inset/65 sm:backdrop-blur-[2px] p-0 sm:p-4'
      }`}
      onPointerDownCapture={() => {
        receivedPointerDownWhileOpenRef.current = true;
      }}
      onTouchStartCapture={() => {
        receivedPointerDownWhileOpenRef.current = true;
      }}
      onClickCapture={(e) => {
        if (e.detail > 0 && !receivedPointerDownWhileOpenRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onClick={(e) => {
        if (!isFullScreenApp && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={
          isFullScreenApp
            ? 'w-full h-[100dvh] bg-ui-base text-slate-100 overflow-hidden flex flex-col'
            : 'relative w-full h-[100dvh] sm:h-auto sm:max-h-[88dvh] sm:max-w-lg rounded-none sm:rounded-3xl border-0 sm:border sm:border-slate-700/70 bg-ui-base sm:bg-ui-header/95 sm:backdrop-blur-xl text-slate-100 sm:shadow-2xl overflow-hidden flex flex-col'
        }
      >
        {!isFullScreenApp && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-64 opacity-40"
            style={{
              background: isDocked
                ? 'radial-gradient(ellipse 80% 70% at 50% -10%, rgba(16, 185, 129, 0.24), transparent 72%)'
                : 'radial-gradient(ellipse 80% 70% at 50% -10%, rgba(56, 189, 248, 0.18), transparent 72%)',
            }}
          />
        )}

        <div
          className={
            isFullScreenApp
              ? 'pt-[max(0.85rem,env(safe-area-inset-top,14px))] pb-3.5 px-4 sm:px-6 border-b border-slate-800/90 bg-ui-header/95 shrink-0'
              : 'relative z-10 pt-[max(0.8rem,env(safe-area-inset-top,14px))] sm:pt-3.5 pb-3 px-4 sm:px-5 border-b border-slate-800/70 shrink-0'
          }
        >
          <div
            className={`flex items-center justify-between gap-3 ${
              isFullScreenApp ? 'w-full max-w-3xl mx-auto' : ''
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {view !== 'HOME' && (
                <button
                  type="button"
                  onClick={() => setView('HOME')}
                  aria-label="Back to Ship OS"
                  className="w-9 h-9 -ml-1.5 rounded-lg hover:bg-slate-800/80 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              <div className="flex items-center gap-2.5 min-w-0">
                <h2
                  className={
                    view === 'HOME'
                      ? 'font-mono text-xs sm:text-[13px] font-semibold uppercase tracking-[0.16em] text-slate-100 truncate'
                      : 'font-display text-base sm:text-lg font-semibold tracking-tight text-slate-50 truncate'
                  }
                >
                  {view === 'HOME'
                    ? 'Ship OS'
                    : view === 'COMMANDER'
                      ? 'Commander Dossier'
                      : view === 'TELEMETRY'
                        ? 'System Telemetry'
                        : view === 'COMMS'
                          ? 'Subspace Comms'
                          : 'Flight Options'}
                </h2>
                {view === 'HOME' && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border font-mono text-[9.5px] font-medium uppercase tracking-wider shrink-0 ${
                      isDocked
                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                        : 'border-sky-500/35 bg-sky-500/10 text-sky-300'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isDocked
                          ? 'bg-emerald-400 animate-pulse'
                          : 'bg-sky-400'
                      }`}
                    />
                    {isDocked ? 'Docked' : 'In Flight'}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Ship OS drawer"
              className="w-9 h-9 rounded-xl border border-slate-700/70 bg-ui-control/75 hover:bg-ui-hover text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          className={
            isFullScreenApp
              ? 'flex-1 min-h-0 overflow-y-auto touch-pan-y px-4 sm:px-6 py-5 pb-[max(2rem,env(safe-area-inset-bottom,32px))]'
              : 'relative z-10 flex-1 min-h-0 overflow-y-auto touch-pan-y flex flex-col px-4 sm:px-5 pt-4 pb-[max(1.1rem,env(safe-area-inset-bottom,18px))]'
          }
        >
          <div
            className={
              isFullScreenApp
                ? 'w-full max-w-3xl mx-auto space-y-5'
                : 'flex-1 flex flex-col gap-4'
            }
          >
            {view === 'HOME' && (
              <DrawerHomeView
                state={state}
                sector={sector}
                unscannedInRangeCount={unscannedInRangeCount}
                lastSavedAt={lastSavedAt}
                nowTick={nowTick}
                onOpenStarChart={onOpenStarChart}
                onOpenSystemMap={onOpenSystemMap}
                onOpenCommander={() => setView('COMMANDER')}
                onOpenTelemetry={() => setView('TELEMETRY')}
                onOpenOptions={() => setView('OPTIONS')}
                onOpenScanner={onOpenScanner}
                onOpenLogbook={onOpenLogbook}
                onOpenCargo={onOpenCargo}
                onOpenComms={() => setView('COMMS')}
                onOpenAdminConsole={onOpenAdminConsole}
              />
            )}

            {view === 'COMMANDER' && <DrawerCommanderView state={state} />}

            {view === 'COMMS' && (
              <DrawerCommsView
                state={state}
                onTogglePinContract={onTogglePinContract}
                onAbandonContract={onAbandonContract}
                onPlotRoute={onPlotRoute}
                onDismissSalvageLead={onDismissSalvageLead}
                onCloseDrawer={onClose}
              />
            )}

            {view === 'TELEMETRY' && (
              <DrawerTelemetryView
                state={state}
                sector={sector}
                onSetWaypoint={onSetWaypoint}
                onClaimTerritory={onClaimTerritory}
                onRenameHomeBase={onRenameHomeBase}
                onOpenSystemMap={onOpenSystemMap}
              />
            )}

            {view === 'OPTIONS' && (
              <DrawerOptionsView
                state={state}
                joystickSide={joystickSide}
                radarSettings={radarSettings}
                showGridGuides={showGridGuides}
                showOrbitalPaths={showOrbitalPaths}
                showAsteroidBeltBands={showAsteroidBeltBands}
                showEdgeIndicators={showEdgeIndicators}
                showOrbitSyncIndicator={showOrbitSyncIndicator}
                uiTheme={uiTheme}
                muted={muted}
                lastSavedAt={lastSavedAt}
                nowTick={nowTick}
                onChangeJoystickSide={onChangeJoystickSide}
                onChangeUiTheme={onChangeUiTheme}
                onToggleMinimap={onToggleMinimap}
                onToggleRadarFilter={onToggleRadarFilter}
                onToggleGridGuides={onToggleGridGuides}
                onToggleOrbitalPaths={onToggleOrbitalPaths}
                onToggleAsteroidBeltBands={onToggleAsteroidBeltBands}
                onToggleEdgeIndicators={onToggleEdgeIndicators}
                onToggleOrbitSyncIndicator={onToggleOrbitSyncIndicator}
                onToggleMute={onToggleMute}
                onExportSave={onExportSave}
                onImportSave={onImportSave}
                onOpenNewGalaxyModal={onOpenNewGalaxyModal}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
