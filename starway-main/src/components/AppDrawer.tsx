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
import { DrawerCommsView } from './drawer/DrawerCommsView';
import { DrawerHomeView } from './drawer/DrawerHomeView';
import { DrawerOptionsView } from './drawer/DrawerOptionsView';
import { RadarFilterKey } from './drawer/DrawerShared';
import { DrawerTelemetryView } from './drawer/DrawerTelemetryView';

export type { JoystickSide, RadarFilterKey };

type DrawerView = 'HOME' | 'TELEMETRY' | 'OPTIONS' | 'COMMS';

export interface AppDrawerProps {
  isOpen: boolean;
  suppressEscape?: boolean;
  state: UniverseState;
  joystickSide: JoystickSide;
  radarSettings: RadarSettings;
  showGridGuides: boolean;
  showOrbitalPaths: boolean;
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
  onUndock: () => void;
  onChangeJoystickSide: (side: JoystickSide) => void;
  onChangeUiTheme: (themeId: UiThemeId) => void;
  onToggleMinimap: () => void;
  onToggleRadarFilter: (key: RadarFilterKey) => void;
  onToggleGridGuides: () => void;
  onToggleOrbitalPaths: () => void;
  onToggleEdgeIndicators: () => void;
  onToggleOrbitSyncIndicator: () => void;
  onToggleMute: () => void;
  onExportSave: () => void;
  onImportSave: (jsonText: string) => { ok: boolean; error?: string };
  onOpenNewGalaxyModal: () => void;
  onDebugSpawnBioNearShip: () => void;
  onDebugSpawnPhenomenaNearShip: () => void;
  onDebugLoadSampleCargo: () => void;
  onToggleAdminTestCruiser: () => void;
  onOpenAdminConsole: () => void;
  onTogglePinContract: (contractId: string) => void;
  onAbandonContract: (contractId: string) => void;
  onPlotRoute: (gridX: number, gridY: number, label?: string) => void;
  onDismissSalvageLead: (leadId: string) => void;
  onOfflineSubsystemTap: (subsystemName: string) => void;
}

export const AppDrawer: React.FC<AppDrawerProps> = ({
  isOpen,
  suppressEscape = false,
  state,
  joystickSide,
  radarSettings,
  showGridGuides,
  showOrbitalPaths,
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
  onUndock,
  onChangeJoystickSide,
  onChangeUiTheme,
  onToggleMinimap,
  onToggleRadarFilter,
  onToggleGridGuides,
  onToggleOrbitalPaths,
  onToggleEdgeIndicators,
  onToggleOrbitSyncIndicator,
  onToggleMute,
  onExportSave,
  onImportSave,
  onOpenNewGalaxyModal,
  onDebugSpawnBioNearShip,
  onDebugSpawnPhenomenaNearShip,
  onDebugLoadSampleCargo,
  onToggleAdminTestCruiser,
  onOpenAdminConsole,
  onTogglePinContract,
  onAbandonContract,
  onPlotRoute,
  onDismissSalvageLead,
  onOfflineSubsystemTap,
}) => {
  const [view, setView] = useState<DrawerView>('HOME');
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const receivedPointerDownWhileOpenRef = useRef<boolean>(false);

  useEffect(() => {
    receivedPointerDownWhileOpenRef.current = false;
  }, [isOpen]);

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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ship OS App Drawer"
      className={`fixed inset-0 z-35 flex ${
        isFullScreenApp
          ? 'bg-ui-base'
          : 'items-end sm:items-center justify-center bg-ui-inset/65 backdrop-blur-[2px] p-0 sm:p-4'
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
            : 'w-full max-w-lg rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-700/70 bg-ui-header/90 backdrop-blur-xl text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]'
        }
      >
        <div
          className={
            isFullScreenApp
              ? 'pt-[max(0.85rem,env(safe-area-inset-top,14px))] pb-3.5 px-4 sm:px-6 border-b border-slate-800/90 bg-ui-header/95 shrink-0'
              : 'pt-2.5 pb-3 px-5 border-b border-slate-800/80 shrink-0'
          }
        >
          {!isFullScreenApp && (
            <div className="w-10 h-1 rounded-full bg-slate-600/60 mx-auto mb-3 sm:hidden" />
          )}

          <div
            className={`flex items-center justify-between gap-3 ${
              isFullScreenApp ? 'w-full max-w-3xl mx-auto' : ''
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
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
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-50 truncate">
                  {view === 'HOME'
                    ? 'Ship OS'
                    : view === 'TELEMETRY'
                      ? 'System Telemetry'
                      : view === 'COMMS'
                        ? 'Subspace Comms'
                        : 'Flight Options'}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Ship OS drawer"
              className="w-9 h-9 rounded-lg border border-slate-800/90 bg-ui-control/80 hover:bg-ui-hover text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          className={
            isFullScreenApp
              ? 'flex-1 min-h-0 overflow-y-auto touch-pan-y px-4 sm:px-6 py-5 pb-[max(2rem,env(safe-area-inset-bottom,32px))]'
              : 'overflow-y-auto touch-pan-y px-5 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom,24px))]'
          }
        >
          <div
            className={
              isFullScreenApp
                ? 'w-full max-w-3xl mx-auto space-y-5'
                : 'space-y-5'
            }
          >
            {view === 'HOME' && (
              <DrawerHomeView
                state={state}
                sector={sector}
                unscannedInRangeCount={unscannedInRangeCount}
                onUndock={onUndock}
                onOpenStarChart={onOpenStarChart}
                onOpenSystemMap={onOpenSystemMap}
                onOpenTelemetry={() => setView('TELEMETRY')}
                onOpenOptions={() => setView('OPTIONS')}
                onOpenScanner={onOpenScanner}
                onOpenLogbook={onOpenLogbook}
                onOpenCargo={onOpenCargo}
                onOpenComms={() => setView('COMMS')}
                onOfflineSubsystemTap={onOfflineSubsystemTap}
              />
            )}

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
              />
            )}

            {view === 'OPTIONS' && (
              <DrawerOptionsView
                state={state}
                joystickSide={joystickSide}
                radarSettings={radarSettings}
                showGridGuides={showGridGuides}
                showOrbitalPaths={showOrbitalPaths}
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
                onToggleEdgeIndicators={onToggleEdgeIndicators}
                onToggleOrbitSyncIndicator={onToggleOrbitSyncIndicator}
                onToggleMute={onToggleMute}
                onExportSave={onExportSave}
                onImportSave={onImportSave}
                onOpenNewGalaxyModal={onOpenNewGalaxyModal}
                onDebugSpawnBioNearShip={onDebugSpawnBioNearShip}
                onDebugSpawnPhenomenaNearShip={onDebugSpawnPhenomenaNearShip}
                onDebugLoadSampleCargo={onDebugLoadSampleCargo}
                onToggleAdminTestCruiser={onToggleAdminTestCruiser}
                onOpenAdminConsole={onOpenAdminConsole}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
