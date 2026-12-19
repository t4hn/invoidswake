import React from 'react';
import {
  Bookmark,
  Crosshair,
  Home,
  Info,
  Minus,
  Navigation,
  Plus,
  X,
} from 'lucide-react';
import { HomeBaseConfig } from '../../types/universe';
import { SheetSnap, SheetTab } from './sectorChartTypes';

export interface SectorChartControlsProps {
  isSheetDragging: boolean;
  hideFloatingControls: boolean;
  floatingBottomOffset: number;
  sheetTab: SheetTab;
  sheetSnap: SheetSnap;
  totalBookmarkEntries: number;
  legendOpen: boolean;
  homeBase: HomeBaseConfig | null;
  currentGridX: number;
  currentGridY: number;
  zoomPercent: number;
  onToggleBookmarksPill: () => void;
  onToggleLegend: () => void;
  onCloseLegend: () => void;
  onCenterOnHome: () => void;
  onRouteHome: () => void;
  onCenterOnShip: () => void;
  onAdjustZoom: (factor: number) => void;
}

export const SectorChartControls: React.FC<SectorChartControlsProps> = ({
  isSheetDragging,
  hideFloatingControls,
  floatingBottomOffset,
  sheetTab,
  sheetSnap,
  totalBookmarkEntries,
  legendOpen,
  homeBase,
  currentGridX,
  currentGridY,
  zoomPercent,
  onToggleBookmarksPill,
  onToggleLegend,
  onCloseLegend,
  onCenterOnHome,
  onRouteHome,
  onCenterOnShip,
  onAdjustZoom,
}) => {
  const showRouteHome =
    homeBase !== null &&
    (homeBase.q !== currentGridX || homeBase.r !== currentGridY);

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-20 pointer-events-none px-3 sm:px-5 ${
        isSheetDragging
          ? ''
          : 'transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none'
      } ${hideFloatingControls ? 'opacity-0' : 'opacity-100'}`}
      style={{
        transform: `translate3d(0, -${floatingBottomOffset}px, 0)`,
      }}
    >
      <div className="w-full flex items-end justify-between gap-2">
        {/* Bottom-Left: Bookmarks Quick Trigger */}
        <div
          className={
            hideFloatingControls ? 'pointer-events-none' : 'pointer-events-auto'
          }
        >
          <button
            type="button"
            onClick={onToggleBookmarksPill}
            aria-label="Open bookmarks and notable discoveries"
            className={`h-10 px-3 rounded-lg border backdrop-blur-md text-xs font-display font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              sheetTab === 'BOOKMARKS' && sheetSnap !== 'PEEK'
                ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                : 'border-slate-700/85 bg-ui-header/88 hover:bg-ui-hover text-slate-100'
            }`}
          >
            <Bookmark
              className={`w-3.5 h-3.5 shrink-0 ${
                sheetTab === 'BOOKMARKS' && sheetSnap !== 'PEEK'
                  ? 'text-amber-300 fill-amber-300/30'
                  : 'text-amber-400/90'
              }`}
            />
            <span>Bookmarks</span>
            {totalBookmarkEntries > 0 && (
              <span className="font-mono text-[10.5px] text-slate-300 tabular-nums">
                ({totalBookmarkEntries})
              </span>
            )}
          </button>
        </div>

        {/* Bottom-Right: Collapsible Legend Popover + Center & Zoom Controls */}
        <div
          className={`flex flex-col items-end gap-2 ${
            hideFloatingControls ? 'pointer-events-none' : 'pointer-events-auto'
          }`}
        >
          {legendOpen && (
            <div
              role="region"
              aria-label="Star chart legend"
              className="w-[244px] rounded-xl border border-slate-700/85 bg-ui-header/94 backdrop-blur-md p-3 shadow-2xl text-[11px] font-mono text-slate-300"
            >
              <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-800/90">
                <span className="font-display text-xs font-semibold text-slate-100">
                  Chart Legend
                </span>
                <button
                  type="button"
                  onClick={onCloseLegend}
                  aria-label="Close legend"
                  className="w-6 h-6 rounded-md hover:bg-slate-800/80 text-slate-400 hover:text-slate-100 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rotate-45 bg-sky-400 inline-block shrink-0" />
                  Ship
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Home className="w-3 h-3 text-amber-400 shrink-0" />
                  Home Base
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-ui-control border border-slate-500 inline-block shrink-0" />
                  Visited
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-ui-header border border-slate-700 inline-block shrink-0" />
                  Scanned
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-400/90 inline-block shrink-0" />
                  Pinned
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-400/30 border border-sky-400/55 inline-block shrink-0" />
                  Nebula
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rotate-45 bg-violet-400 inline-block shrink-0" />
                  Anomaly
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block shrink-0" />
                  Lifeform
                </span>
              </div>

              <p className="mt-2.5 pt-2 border-t border-slate-800/80 text-[10px] text-slate-400 leading-snug">
                Drag to pan · Pinch or scroll to zoom
              </p>
            </div>
          )}

          <div className="flex flex-col items-end gap-1.5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-1.5">
              {/* Collapsible Legend Toggle */}
              <button
                type="button"
                onClick={onToggleLegend}
                aria-label="Toggle map legend"
                aria-expanded={legendOpen}
                className={`w-10 h-10 rounded-lg border backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  legendOpen
                    ? 'border-sky-400/75 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700/85 bg-ui-header/88 hover:bg-ui-hover text-slate-300 hover:text-white'
                }`}
              >
                <Info className="w-4 h-4" />
              </button>

              {/* Center on Home */}
              {homeBase && (
                <button
                  type="button"
                  onClick={onCenterOnHome}
                  aria-label="Center chart on Home System"
                  className="h-10 px-2.5 sm:px-3 rounded-lg border border-amber-500/50 bg-[#171208]/90 hover:bg-[#241B0B] backdrop-blur-md text-xs font-display font-medium text-amber-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <Home className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="hidden sm:inline">Home</span>
                </button>
              )}

              {/* 1-Click Route Home (when away from Home Base) */}
              {showRouteHome && (
                <button
                  type="button"
                  onClick={onRouteHome}
                  aria-label="Plot multi-sector route to Home Base"
                  className="h-10 px-2.5 sm:px-3 rounded-lg border border-emerald-500/55 bg-[#071D18]/90 hover:bg-[#0C2D24] backdrop-blur-md text-xs font-display font-medium text-emerald-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <Navigation className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="hidden sm:inline">Route Home</span>
                </button>
              )}

              {/* Center on Ship */}
              <button
                type="button"
                onClick={onCenterOnShip}
                aria-label="Center chart on ship"
                className="h-10 px-2.5 sm:px-3 rounded-lg border border-slate-700/85 bg-ui-header/88 hover:bg-ui-hover backdrop-blur-md text-xs font-display font-medium text-sky-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <Crosshair className="w-4 h-4 text-sky-300 shrink-0" />
                <span className="hidden sm:inline">Ship</span>
              </button>
            </div>

            {/* Zoom Segmented Control */}
            <div className="flex items-center rounded-lg border border-slate-700/85 bg-ui-header/88 backdrop-blur-md overflow-hidden shadow-lg">
              <button
                type="button"
                onClick={() => onAdjustZoom(0.78)}
                aria-label="Zoom out"
                className="w-10 h-10 hover:bg-ui-hover text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono text-[11px] text-slate-300 tabular-nums border-x border-slate-800/90 select-none">
                {zoomPercent}%
              </span>
              <button
                type="button"
                onClick={() => onAdjustZoom(1.28)}
                aria-label="Zoom in"
                className="w-10 h-10 hover:bg-ui-hover text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
