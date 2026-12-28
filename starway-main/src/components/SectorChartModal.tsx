import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Lock,
  Navigation,
  X,
} from 'lucide-react';
import { getDiscoveryState, getOrGenerateSector } from '../simulation/engine';
import {
  isWarpDriveUnlocked,
  WARP_DRIVE_UNLOCK_LEVEL,
} from '../simulation/progression';
import { sectorKey } from '../simulation/worldGen';
import { UniverseState } from '../types/universe';
import { SectorBookmarksTab } from './sectorChart/SectorBookmarksTab';
import { SectorChartControls } from './sectorChart/SectorChartControls';
import {
  deriveNotableDiscoveries,
  SheetSnap,
  SheetTab,
} from './sectorChart/sectorChartTypes';
import { SectorInspectorTab } from './sectorChart/SectorInspectorTab';
import { useBottomSheetDrag } from './sectorChart/useBottomSheetDrag';
import { useSectorChartCamera } from './sectorChart/useSectorChartCamera';

export interface SectorChartModalProps {
  isOpen: boolean;
  suppressEscape?: boolean;
  state: UniverseState;
  onClose: () => void;
  onToggleBookmark: (gridX: number, gridY: number) => void;
  onClaimTerritory: (gridX: number, gridY: number, outpostName?: string) => void;
  onRenameClaimedTerritory: (gridX: number, gridY: number, newName: string) => void;
  onRenameSector?: (gridX: number, gridY: number, newName: string) => void;
  onRenameHomeBase: (stationName: string) => void;
  onPlotRoute: (gridX: number, gridY: number, label?: string) => void;
  onClearRoute: () => void;
}

export const SectorChartModal: React.FC<SectorChartModalProps> = ({
  isOpen,
  suppressEscape = false,
  state,
  onClose,
  onToggleBookmark,
  onClaimTerritory,
  onRenameClaimedTerritory,
  onRenameSector,
  onRenameHomeBase,
  onPlotRoute,
  onClearRoute,
}) => {
  const [selectedCoords, setSelectedCoords] = useState<{
    x: number;
    y: number;
  }>({ x: state.currentGridX, y: state.currentGridY });
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('PEEK');
  const [sheetTab, setSheetTab] = useState<SheetTab>('INSPECTOR');
  const [legendOpen, setLegendOpen] = useState<boolean>(false);
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 760,
  );

  const dismissLegend = useCallback(() => {
    setLegendOpen(false);
  }, []);

  const handleViewportHeightChange = useCallback((height: number) => {
    setViewportHeight((prev) => (prev === height ? prev : height));
  }, []);

  const {
    snapHeights,
    snapHeightsRef,
    sheetTranslateY,
    isSheetDragging,
    floatingBottomOffset,
    hideFloatingControls,
    scrollableBodyMaxHeight,
    resetSheetDrag,
    handleSheetDragPointerDown,
    handleSheetDragPointerMove,
    handleSheetDragPointerUpOrCancel,
  } = useBottomSheetDrag({
    viewportHeight,
    sheetSnap,
    setSheetSnap,
    onDismissLegend: dismissLegend,
  });

  const handleTapSector = useCallback(
    (q: number, r: number, isDiscovered: boolean) => {
      setLegendOpen(false);
      setSheetTab('INSPECTOR');
      if (isDiscovered) {
        setSheetSnap('HALF');
      } else {
        setSelectedCoords({ x: q, y: r });
        setSheetSnap('PEEK');
      }
    },
    [],
  );

  const {
    canvasRef,
    viewportRef,
    zoomPercent,
    cancelPanAnimation,
    resetCameraToShip,
    panToSector,
    adjustZoom,
    handleCanvasPointerDown,
    handleCanvasPointerMove,
    handleCanvasPointerUpOrCancel,
    handleWheel,
  } = useSectorChartCamera({
    isOpen,
    state,
    selectedCoords,
    setSelectedCoords,
    snapHeightsRef,
    onViewportHeightChange: handleViewportHeightChange,
    onTapSector: handleTapSector,
  });

  const centerOnShip = useCallback(() => {
    const targetSnap: SheetSnap = sheetSnap === 'FULL' ? 'HALF' : sheetSnap;
    setLegendOpen(false);
    setSheetTab('INSPECTOR');
    if (sheetSnap === 'FULL') {
      setSheetSnap('HALF');
    }
    panToSector(state.currentGridX, state.currentGridY, {
      minZoom: 1.05,
      framingSnap: targetSnap,
    });
  }, [panToSector, sheetSnap, state.currentGridX, state.currentGridY]);

  const centerOnHome = useCallback(() => {
    if (!state.homeBase) return;
    const targetSnap: SheetSnap = sheetSnap === 'FULL' ? 'HALF' : sheetSnap;
    setLegendOpen(false);
    setSheetTab('INSPECTOR');
    if (sheetSnap === 'FULL') {
      setSheetSnap('HALF');
    }
    panToSector(state.homeBase.q, state.homeBase.r, {
      minZoom: 1.05,
      framingSnap: targetSnap,
    });
  }, [panToSector, sheetSnap, state.homeBase]);

  const jumpToSectorFromBookmarks = useCallback(
    (gridX: number, gridY: number) => {
      setLegendOpen(false);
      setSheetTab('INSPECTOR');
      setSheetSnap('HALF');
      panToSector(gridX, gridY, {
        minZoom: 1.05,
        framingSnap: 'HALF',
      });
    },
    [panToSector],
  );

  const handleRouteHome = useCallback(() => {
    if (!state.homeBase) return;
    onPlotRoute(
      state.homeBase.q,
      state.homeBase.r,
      state.homeBase.stationName,
    );
  }, [onPlotRoute, state.homeBase]);

  const handleToggleBookmarksPill = useCallback(() => {
    setLegendOpen(false);
    if (sheetTab === 'BOOKMARKS' && sheetSnap !== 'PEEK') {
      setSheetSnap('PEEK');
      return;
    }
    setSheetTab('BOOKMARKS');
    setSheetSnap('FULL');
  }, [sheetTab, sheetSnap]);

  const handleCycleSnapButton = useCallback(() => {
    setLegendOpen(false);
    setSheetSnap((prev) => (prev === 'PEEK' ? 'HALF' : 'PEEK'));
  }, []);

  // Reset view centered on ship in Peek state whenever modal opens or seed changes
  useEffect(() => {
    if (!isOpen) {
      cancelPanAnimation();
      return;
    }
    setSelectedCoords({ x: state.currentGridX, y: state.currentGridY });
    setSheetSnap('PEEK');
    setSheetTab('INSPECTOR');
    setLegendOpen(false);
    resetSheetDrag();
    resetCameraToShip(state.currentGridX, state.currentGridY);
    return () => cancelPanAnimation();
  }, [
    isOpen,
    state.currentGridX,
    state.currentGridY,
    state.globalSeed,
    cancelPanAnimation,
    resetSheetDrag,
    resetCameraToShip,
  ]);

  // Layered Escape handling: Legend popover -> Full drawer -> Close Star Chart
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (suppressEscape) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (legendOpen) {
          setLegendOpen(false);
        } else if (sheetSnap === 'FULL') {
          setSheetSnap('PEEK');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, suppressEscape, legendOpen, sheetSnap, onClose]);

  const notableDiscoveries = useMemo(
    () => deriveNotableDiscoveries(state),
    [state.discovery, state.sectors, state.currentGridX, state.currentGridY],
  );

  const pinnedBookmarks = useMemo(() => {
    return Object.values(state.bookmarks).sort(
      (a, b) => b.createdAt - a.createdAt,
    );
  }, [state.bookmarks]);

  if (!isOpen) return null;

  let visitedCount = 0;
  let scannedCount = 0;
  for (const val of Object.values(state.discovery)) {
    if (val === 'VISITED') visitedCount++;
    else if (val === 'SCANNED') scannedCount++;
  }

  const selKey = sectorKey(selectedCoords.x, selectedCoords.y);
  const selectedDiscovery = getDiscoveryState(
    state.discovery,
    selectedCoords.x,
    selectedCoords.y,
  );
  const selectedSector =
    selectedDiscovery !== 'UNEXPLORED'
      ? getOrGenerateSector(state, selectedCoords.x, selectedCoords.y)
      : state.sectors[selKey];
  const selectedLead =
    state.salvageLeads.find(
      (l) => !l.resolved && l.targetSectorKey === selKey,
    ) ?? null;
  const isSelectedCurrent =
    selectedCoords.x === state.currentGridX &&
    selectedCoords.y === state.currentGridY;
  const isSelectedHome =
    state.homeBase !== null &&
    state.homeBase.q === selectedCoords.x &&
    state.homeBase.r === selectedCoords.y;
  const isSelectedBookmarked = Boolean(state.bookmarks[selKey]);
  const canBookmarkSelected =
    selectedDiscovery === 'VISITED' || selectedDiscovery === 'SCANNED';
  const isRouteTarget =
    state.galacticRoute !== null &&
    state.galacticRoute.targetQ === selectedCoords.x &&
    state.galacticRoute.targetR === selectedCoords.y;

  const totalBookmarkEntries =
    pinnedBookmarks.length + notableDiscoveries.length;

  const peekSectorTitle =
    selectedDiscovery === 'VISITED' && selectedSector
      ? selectedSector.name
      : selectedLead
        ? selectedLead.title
        : selectedDiscovery === 'SCANNED' && selectedSector
          ? selectedSector.kind === 'EXOTIC_SYSTEM'
            ? 'Exotic Signature'
            : selectedSector.stars.length > 0
              ? 'Stellar Signature'
              : selectedSector.nebula.isNebula
                ? 'Nebula Gas Cloud'
                : 'Empty Deep Space'
          : 'Unexplored Space';

  const peekStatusLabel =
    selectedDiscovery === 'VISITED'
      ? 'Charted'
      : selectedLead
        ? 'Decoded Lead'
        : selectedDiscovery === 'SCANNED'
          ? 'Scanned'
          : 'Unexplored';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Galactic Star Chart"
      className="fixed inset-0 z-40 overflow-hidden bg-ui-inset text-slate-100 select-none"
    >
      {/* Layer 0: Full-Viewport Unbounded Hexagonal Star Chart Canvas */}
      <div ref={viewportRef} className="fixed inset-0 w-full h-full">
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUpOrCancel}
          onPointerCancel={handleCanvasPointerUpOrCancel}
          onWheel={handleWheel}
          className="absolute inset-0 block w-full h-full touch-none cursor-grab active:cursor-grabbing"
        />
      </div>

      {/* Layer 1: Compact Floating Translucent Top Header Bar */}
      <header className="fixed top-0 inset-x-0 z-30 h-14 px-3.5 sm:px-5 flex items-center justify-between gap-3 bg-ui-base/82 backdrop-blur-md border-b border-slate-800/80">
        <div className="min-w-0 flex flex-col justify-center">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <h2 className="font-display text-sm sm:text-base font-semibold tracking-tight text-slate-50 leading-tight truncate">
              Galactic Star Chart
            </h2>
            {!isWarpDriveUnlocked(state.progression) && (
              <span className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded border border-amber-500/50 bg-amber-500/15 font-mono text-[9.5px] font-medium uppercase tracking-wider text-amber-300 shrink-0 whitespace-nowrap">
                <Lock className="w-2.5 h-2.5 shrink-0" />
                WARP DRIVE OFFLINE (LVL {WARP_DRIVE_UNLOCK_LEVEL})
              </span>
            )}
          </div>
          <p className="font-mono text-[10.5px] sm:text-xs text-slate-400 tabular-nums leading-tight mt-0.5 truncate">
            Ship ({state.currentGridX}, {state.currentGridY}) · {visitedCount}{' '}
            charted · {scannedCount} scanned
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close star chart"
          className="w-10 h-10 rounded-lg border border-slate-700/80 bg-ui-card/90 hover:bg-ui-hover flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Layer 2: Floating Map Action Controls (tracks sheet top edge in PEEK & HALF) */}
      <SectorChartControls
        isSheetDragging={isSheetDragging}
        hideFloatingControls={hideFloatingControls}
        floatingBottomOffset={floatingBottomOffset}
        sheetTab={sheetTab}
        sheetSnap={sheetSnap}
        totalBookmarkEntries={totalBookmarkEntries}
        legendOpen={legendOpen}
        homeBase={state.homeBase}
        currentGridX={state.currentGridX}
        currentGridY={state.currentGridY}
        zoomPercent={zoomPercent}
        onToggleBookmarksPill={handleToggleBookmarksPill}
        onToggleLegend={() => setLegendOpen((prev) => !prev)}
        onCloseLegend={dismissLegend}
        onCenterOnHome={centerOnHome}
        onRouteHome={handleRouteHome}
        onCenterOnShip={centerOnShip}
        onAdjustZoom={adjustZoom}
      />

      {/* Layer 3: Google Maps-Style Collapsible Bottom Sheet Drawer (Centered on Desktop) */}
      <div className="fixed inset-x-0 bottom-0 z-25 pointer-events-none flex justify-center">
        <section
          aria-label="Sector telemetry and bookmarks drawer"
          className={`pointer-events-auto w-full max-w-2xl rounded-t-2xl border-t border-x border-slate-700/85 bg-ui-header/94 backdrop-blur-md shadow-[0_-12px_40px_rgba(2,6,23,0.75)] flex flex-col overflow-hidden ${
            isSheetDragging
              ? ''
              : 'transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none'
          }`}
          style={{
            height: `${snapHeights.full}px`,
            transform: `translate3d(0, ${sheetTranslateY}px, 0)`,
          }}
        >
          {/* Draggable Peek Header & Handle Pill (~68px) */}
          <div
            onPointerDown={handleSheetDragPointerDown}
            onPointerMove={handleSheetDragPointerMove}
            onPointerUp={handleSheetDragPointerUpOrCancel}
            onPointerCancel={handleSheetDragPointerUpOrCancel}
            className="h-[68px] shrink-0 px-4 sm:px-5 pt-2 pb-2.5 flex flex-col justify-between touch-none cursor-grab active:cursor-grabbing border-b border-slate-800/85"
          >
            {/* Visual Drag Handle Pill */}
            <div className="flex justify-center">
              <div className="w-10 h-1 rounded-full bg-slate-600/80" />
            </div>

            {/* Peek Summary Row */}
            <div className="flex items-center justify-between gap-3 min-w-0">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="font-display text-sm sm:text-base font-semibold text-slate-50 leading-tight truncate">
                    {peekSectorTitle}
                  </h3>
                  {isSelectedHome && (
                    <span className="font-mono text-[10.5px] text-amber-300 shrink-0 whitespace-nowrap">
                      · Home
                    </span>
                  )}
                </div>
                <div className="font-mono text-[11px] text-slate-400 tabular-nums leading-tight mt-0.5 truncate">
                  Sector ({selectedCoords.x}, {selectedCoords.y})
                  {isSelectedCurrent ? ' · Current' : ''} · {peekStatusLabel}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!isSelectedCurrent && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isRouteTarget) {
                        onClearRoute();
                      } else {
                        onPlotRoute(
                          selectedCoords.x,
                          selectedCoords.y,
                          selectedLead
                            ? `Lead: ${selectedLead.targetSectorName}`
                            : undefined,
                        );
                      }
                    }}
                    aria-label={
                      isRouteTarget
                        ? 'Clear plotted route'
                        : 'Plot multi-sector route to this sector'
                    }
                    className={`h-9 px-2.5 rounded-lg border font-mono text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      isRouteTarget
                        ? 'border-emerald-400/75 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                        : 'border-emerald-500/45 bg-emerald-950/45 hover:bg-emerald-900/60 text-emerald-200'
                    }`}
                  >
                    <Navigation className="w-3.5 h-3.5 text-emerald-300" />
                    {isRouteTarget ? 'Clear Route' : 'Plot Route'}
                  </button>
                )}

                {canBookmarkSelected && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleBookmark(selectedCoords.x, selectedCoords.y);
                    }}
                    aria-label={
                      isSelectedBookmarked
                        ? 'Remove sector bookmark'
                        : 'Bookmark sector'
                    }
                    className={`h-9 px-2.5 rounded-lg border font-mono text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                      isSelectedBookmarked
                        ? 'border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                        : 'border-slate-700/90 bg-ui-control hover:bg-ui-hover text-slate-200'
                    }`}
                  >
                    <Bookmark
                      className={`w-3.5 h-3.5 ${
                        isSelectedBookmarked
                          ? 'text-amber-300 fill-amber-300'
                          : 'text-slate-400'
                      }`}
                    />
                    {isSelectedBookmarked ? 'Pinned' : 'Pin'}
                  </button>
                )}

                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCycleSnapButton();
                  }}
                  aria-label={
                    sheetSnap === 'PEEK'
                      ? 'Expand sector details'
                      : 'Collapse sector drawer'
                  }
                  className="w-9 h-9 rounded-lg border border-slate-800 bg-ui-control hover:bg-ui-hover text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  {sheetSnap === 'PEEK' ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Drawer Tabs: Sector Info | Bookmarks */}
          <div
            aria-hidden={sheetSnap === 'PEEK' && !isSheetDragging}
            className="h-[42px] shrink-0 grid grid-cols-2 border-b border-slate-800/85 bg-ui-base/65"
          >
            <button
              type="button"
              tabIndex={sheetSnap === 'PEEK' ? -1 : 0}
              onClick={() => {
                setSheetTab('INSPECTOR');
                if (sheetSnap === 'PEEK') setSheetSnap('HALF');
              }}
              className={`h-full px-3 font-display text-xs font-medium transition-colors cursor-pointer border-b-2 whitespace-nowrap ${
                sheetTab === 'INSPECTOR'
                  ? 'border-sky-400 text-sky-200 bg-ui-card/65'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Sector Info
            </button>
            <button
              type="button"
              tabIndex={sheetSnap === 'PEEK' ? -1 : 0}
              onClick={() => {
                setSheetTab('BOOKMARKS');
                setSheetSnap('FULL');
              }}
              className={`h-full px-3 font-display text-xs font-medium transition-colors cursor-pointer border-b-2 flex items-center justify-center gap-1.5 whitespace-nowrap ${
                sheetTab === 'BOOKMARKS'
                  ? 'border-amber-400 text-amber-200 bg-[#141724]/70'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 shrink-0" />
              <span>Bookmarks</span>
              {totalBookmarkEntries > 0 && (
                <span className="font-mono text-[10.5px] opacity-80 tabular-nums">
                  ({totalBookmarkEntries})
                </span>
              )}
            </button>
          </div>

          {/* Scrollable Sheet Body (sized cleanly to visible snap height so bottom items are always reachable) */}
          <div
            aria-hidden={sheetSnap === 'PEEK' && !isSheetDragging}
            style={{ maxHeight: `${scrollableBodyMaxHeight}px` }}
            className="overflow-y-auto overscroll-contain touch-pan-y px-4 sm:px-5 py-4"
          >
            {sheetTab === 'INSPECTOR' ? (
              <SectorInspectorTab
                state={state}
                selectedCoords={selectedCoords}
                selectedDiscovery={selectedDiscovery}
                selectedSector={selectedSector}
                selectedLead={selectedLead}
                isSelectedHome={isSelectedHome}
                homeBase={state.homeBase}
                onClaimTerritory={onClaimTerritory}
                onRenameClaimedTerritory={onRenameClaimedTerritory}
                onRenameSector={onRenameSector}
                onRenameHomeBase={onRenameHomeBase}
                onPlotRoute={onPlotRoute}
              />
            ) : (
              <SectorBookmarksTab
                state={state}
                selectedCoords={selectedCoords}
                pinnedBookmarks={pinnedBookmarks}
                notableDiscoveries={notableDiscoveries}
                onJumpToSector={jumpToSectorFromBookmarks}
                onToggleBookmark={onToggleBookmark}
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
