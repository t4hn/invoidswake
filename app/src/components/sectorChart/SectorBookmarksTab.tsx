import React from 'react';
import { Bookmark, Home, Sparkles, X } from 'lucide-react';
import {
  getDiscoveryState,
  getOrGenerateSector,
  getOrGenerateSectorByKey,
} from '../../simulation/engine';
import { formatSectorKindLabel, sectorKey } from '../../simulation/worldGen';
import { SectorBookmark, UniverseState } from '../../types/universe';
import { EmpireEmblemBadge } from '../galaxySetup/EmpireEmblemBadge';
import { NotableDiscovery } from './sectorChartTypes';

export interface SectorBookmarksTabProps {
  state: UniverseState;
  selectedCoords: { x: number; y: number };
  pinnedBookmarks: SectorBookmark[];
  notableDiscoveries: NotableDiscovery[];
  onJumpToSector: (gridX: number, gridY: number) => void;
  onToggleBookmark: (gridX: number, gridY: number) => void;
}

export const SectorBookmarksTab: React.FC<SectorBookmarksTabProps> = ({
  state,
  selectedCoords,
  pinnedBookmarks,
  notableDiscoveries,
  onJumpToSector,
  onToggleBookmark,
}) => {
  return (
    <div className="space-y-5 pb-4">
      <p className="text-xs text-slate-400 leading-relaxed">
        Select any saved sector or notable discovery to center the chart and
        inspect its telemetry.
      </p>

      {/* Home System Quick Jump */}
      {state.homeBase && (
        <div>
          <div className="flex items-center justify-between text-[11px] font-mono text-amber-300/95 mb-2">
            <span className="flex items-center gap-1.5">
              <Home className="w-3.5 h-3.5" />
              Home Base
            </span>
            <span className="tabular-nums">
              ({state.homeBase.q}, {state.homeBase.r})
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              state.homeBase &&
              onJumpToSector(state.homeBase.q, state.homeBase.r)
            }
            className="w-full text-left px-3.5 py-2.5 rounded-lg border border-amber-500/45 bg-amber-950/25 hover:bg-amber-950/45 transition-colors cursor-pointer flex items-center gap-3"
          >
            <EmpireEmblemBadge
              heraldry={state.playerIdentity.heraldry}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="font-display text-xs sm:text-sm font-semibold text-amber-200 truncate">
                {state.homeBase.stationName}
              </div>
              <div className="font-mono text-[10.5px] text-slate-400 mt-0.5 truncate">
                [{state.playerIdentity.shortCode}]{' '}
                {state.playerIdentity.empireName} ·{' '}
                {getOrGenerateSector(state, state.homeBase.q, state.homeBase.r)
                  .name}
              </div>
            </div>
          </button>
        </div>
      )}

      {/* User Pinned Sectors */}
      <div>
        <div className="flex items-center justify-between text-[11px] font-mono text-amber-300/90 mb-2">
          <span className="flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5" />
            Pinned Sectors
          </span>
          <span className="tabular-nums">{pinnedBookmarks.length}</span>
        </div>

        {pinnedBookmarks.length === 0 ? (
          <div className="rounded-lg border border-slate-800/80 bg-ui-inset/70 px-3.5 py-3 text-xs text-slate-500">
            Select any visited or scanned sector and tap{' '}
            <span className="text-slate-300 font-mono">Pin</span> to save it
            here.
          </div>
        ) : (
          <div className="space-y-1.5">
            {pinnedBookmarks.map((bm) => {
              const sector = getOrGenerateSectorByKey(state, bm.sectorKey);
              const disc = getDiscoveryState(
                state.discovery,
                bm.gridX,
                bm.gridY,
              );
              const displayName =
                disc === 'VISITED' && sector ? sector.name : bm.label;
              const isSelected =
                selectedCoords.x === bm.gridX && selectedCoords.y === bm.gridY;

              return (
                <div
                  key={bm.sectorKey}
                  className={`flex items-center gap-1.5 rounded-lg border transition-colors ${
                    isSelected
                      ? 'border-sky-400/60 bg-sky-950/35'
                      : 'border-slate-800/75 bg-ui-card/70 hover:bg-ui-hover'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onJumpToSector(bm.gridX, bm.gridY)}
                    className="flex-1 min-w-0 text-left px-3 py-2.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs sm:text-sm font-medium text-slate-100 truncate">
                        {displayName}
                      </span>
                      <span className="font-mono text-[10.5px] text-sky-300 tabular-nums shrink-0">
                        ({bm.gridX}, {bm.gridY})
                      </span>
                    </div>
                    <div className="font-mono text-[10.5px] text-slate-400 mt-0.5 truncate">
                      {disc === 'VISITED' && sector
                        ? formatSectorKindLabel(sector)
                        : 'Scanned sector'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleBookmark(bm.gridX, bm.gridY)}
                    aria-label={`Unpin ${displayName}`}
                    className="w-9 h-9 mr-1 rounded-md hover:bg-slate-800/90 text-slate-500 hover:text-amber-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Automatic Notable Discoveries */}
      <div className="pt-3 border-t border-slate-800/80">
        <div className="flex items-center justify-between text-[11px] font-mono text-sky-300/90 mb-2">
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Notable Discoveries
          </span>
          <span className="tabular-nums">{notableDiscoveries.length}</span>
        </div>

        {notableDiscoveries.length === 0 ? (
          <div className="rounded-lg border border-slate-800/80 bg-ui-inset/70 px-3.5 py-3 text-xs text-slate-500">
            Sighted cosmic phenomena, spaceborne lifeforms, black holes, neutron
            stars, white dwarfs, trinary systems, and exotic signals appear here
            automatically as you explore.
          </div>
        ) : (
          <div className="space-y-1.5">
            {notableDiscoveries.map((item) => {
              const isSelected =
                selectedCoords.x === item.gridX &&
                selectedCoords.y === item.gridY;
              const isPinned = Boolean(
                state.bookmarks[sectorKey(item.gridX, item.gridY)],
              );

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onJumpToSector(item.gridX, item.gridY)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-sky-400/60 bg-sky-950/35'
                      : 'border-slate-800/75 bg-ui-card/60 hover:bg-ui-hover'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor: item.accentColor,
                        }}
                      />
                      <span className="font-display text-xs sm:text-sm font-medium text-slate-100 truncate">
                        {item.title}
                      </span>
                    </div>
                    <span className="font-mono text-[10.5px] text-sky-300 tabular-nums shrink-0">
                      ({item.gridX}, {item.gridY})
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-0.5 pl-4 font-mono text-[10.5px] text-slate-400">
                    <span className="truncate">{item.category}</span>
                    {isPinned && (
                      <span className="text-amber-300/90 shrink-0">Pinned</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
