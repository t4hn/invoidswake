import React, { useState } from 'react';
import { Check, Crosshair, Home, Orbit, Pencil, X } from 'lucide-react';
import {
  NavigationWaypoint,
  SectorData,
  UniverseState,
  WaypointTargetKind,
} from '../../types/universe';
import {
  canClaimTerritory,
  formatCredits,
  getClaimedTerritoryAt,
} from '../../simulation/engine';
import {
  formatArchetypeLabel,
  formatBioSpeciesHabitat,
  formatBioSpeciesName,
  formatMoonCategory,
  formatPhenomenonKindName,
  formatPhenomenonSubtitle,
  formatPlanetCategory,
  formatRegionLabel,
  formatRoguePlanetCategory,
  formatSectorKindLabel,
  formatStarClassification,
  formatTagLabel,
  getArchetypeAccentColor,
  getBioSpeciesAccentColor,
  getPhenomenonAccentColor,
  getSectorOutpost,
} from '../../simulation/worldGen';
import { formatSignedCoord } from './DrawerShared';
import {
  TerritoryClaimRequirements,
  getClaimDisabledLabel,
} from '../TerritoryClaimRequirements';

type TelemetryTab = 'OVERVIEW' | 'WAYPOINTS';

export interface DrawerTelemetryViewProps {
  state: UniverseState;
  sector: SectorData;
  onSetWaypoint: (waypoint: NavigationWaypoint | null) => void;
  onClaimTerritory: (gridX: number, gridY: number, outpostName?: string) => void;
  onRenameHomeBase: (stationName: string) => void;
  onOpenSystemMap: () => void;
}

export const DrawerTelemetryView: React.FC<DrawerTelemetryViewProps> = ({
  state,
  sector,
  onSetWaypoint,
  onClaimTerritory,
  onRenameHomeBase,
  onOpenSystemMap,
}) => {
  const [activeTab, setActiveTab] = useState<TelemetryTab>('OVERVIEW');
  const [confirmingRelocate, setConfirmingRelocate] = useState(false);
  const [editingStationName, setEditingStationName] = useState(false);
  const [stationNameDraft, setStationNameDraft] = useState('');

  const sectorOutpost = getSectorOutpost(sector, state.homeBase);
  const isCurrentHomeSystem = Boolean(
    state.homeBase &&
      state.homeBase.q === sector.gridX &&
      state.homeBase.r === sector.gridY,
  );
  const totalMoons = sector.planets.reduce((sum, p) => sum + p.moons.length, 0);
  const waypointBodyCount =
    sector.stars.length +
    sector.planets.length +
    totalMoons +
    sector.pois.length;

  const toggleWaypoint = (
    targetKind: WaypointTargetKind,
    targetId: string,
    label: string,
    color: string,
  ) => {
    if (
      state.activeWaypoint &&
      state.activeWaypoint.sectorKey === sector.key &&
      state.activeWaypoint.targetKind === targetKind &&
      state.activeWaypoint.targetId === targetId
    ) {
      onSetWaypoint(null);
    } else {
      onSetWaypoint({
        sectorKey: sector.key,
        targetKind,
        targetId,
        label,
        color,
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-mono text-xs text-sky-400 tabular-nums">
            SECTOR ({sector.gridX}, {sector.gridY}) ·{' '}
            {formatRegionLabel(sector.regionKind)}
          </div>
          <h3 className="font-display text-xl font-semibold text-slate-50 mt-0.5 truncate">
            {sector.name}
          </h3>
          <div className="flex items-center flex-wrap gap-2 mt-1">
            <span
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono text-[10px] font-medium uppercase tracking-wider"
              style={{
                borderColor: `${getArchetypeAccentColor(sector.archetype)}55`,
                backgroundColor: `${getArchetypeAccentColor(sector.archetype)}18`,
                color: getArchetypeAccentColor(sector.archetype),
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{
                  backgroundColor: getArchetypeAccentColor(sector.archetype),
                }}
              />
              {formatArchetypeLabel(sector.archetype)}
            </span>
            <span className="text-xs sm:text-sm text-slate-400">
              {formatSectorKindLabel(sector)}
              {sector.nebula.isNebula ? ' · Inside Nebula Cloud' : ''}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSystemMap}
            className="px-2.5 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/35 hover:bg-cyan-950/65 text-cyan-200 font-mono text-[11px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Orbit className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            System Map
          </button>
          {state.activeWaypoint && (
            <button
              type="button"
              onClick={() => onSetWaypoint(null)}
              className="px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-950/70 font-mono text-[11px] whitespace-nowrap cursor-pointer transition-colors"
            >
              Clear WP
            </button>
          )}
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Telemetry views"
        className="grid grid-cols-2 gap-1.5 p-1 rounded-xl border border-slate-800/90 bg-ui-inset/90"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'OVERVIEW'}
          onClick={() => setActiveTab('OVERVIEW')}
          className={`h-9 px-3 rounded-lg font-display text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'OVERVIEW'
              ? 'bg-ui-accent-bg border border-sky-400/55 text-sky-100 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200 hover:bg-ui-control/60'
          }`}
        >
          Sector Overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'WAYPOINTS'}
          onClick={() => setActiveTab('WAYPOINTS')}
          className={`h-9 px-3 rounded-lg font-display text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'WAYPOINTS'
              ? 'bg-ui-accent-bg border border-sky-400/55 text-sky-100 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200 hover:bg-ui-control/60'
          }`}
        >
          <span>Bodies &amp; Waypoints</span>
          <span className="px-1.5 py-0.5 rounded bg-slate-900/70 font-mono text-[10px] tabular-nums">
            {waypointBodyCount}
          </span>
        </button>
      </div>

      {activeTab === 'OVERVIEW' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800/90 bg-ui-band/80 p-3.5 space-y-2.5">
        {isCurrentHomeSystem && state.homeBase ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-amber-300 uppercase tracking-wider">
                <Home className="w-3.5 h-3.5 text-amber-400" />
                Home System · Frontier Outpost
              </span>
              {!editingStationName && (
                <button
                  type="button"
                  onClick={() => {
                    setStationNameDraft(state.homeBase?.stationName ?? '');
                    setEditingStationName(true);
                  }}
                  className="font-mono text-[11px] text-slate-400 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  Rename
                </button>
              )}
            </div>

            {editingStationName ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onRenameHomeBase(stationNameDraft);
                  setEditingStationName(false);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={stationNameDraft}
                  onChange={(e) => setStationNameDraft(e.target.value)}
                  maxLength={28}
                  aria-label="Frontier Outpost name"
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-slate-700 bg-ui-inset font-mono text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  aria-label="Save station name"
                  className="h-9 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#050811] font-display text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingStationName(false)}
                  className="h-9 px-2.5 rounded-lg border border-slate-700 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </form>
            ) : sectorOutpost ? (
              <button
                type="button"
                onClick={() =>
                  toggleWaypoint(
                    'OUTPOST',
                    sectorOutpost.id,
                    sectorOutpost.stationName,
                    '#FBBF24',
                  )
                }
                className={`w-full flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                  state.activeWaypoint?.targetKind === 'OUTPOST' &&
                  state.activeWaypoint.targetId === sectorOutpost.id
                    ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                    : 'border-amber-500/35 bg-amber-950/20 hover:bg-amber-950/35 text-amber-100'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-xs rotate-45 bg-amber-400 shrink-0" />
                  <div className="min-w-0 text-left">
                    <div className="font-display font-semibold truncate">
                      {sectorOutpost.stationName}
                    </div>
                    {sector.planets[sectorOutpost.planetIndex] && (
                      <div className="font-mono text-[10px] text-slate-400 truncate">
                        Orbiting {sector.planets[sectorOutpost.planetIndex].name}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-mono text-[10.5px] text-amber-200/80">
                    {state.ship.isDocked ? 'Docked' : 'Waypoint'}
                  </span>
                  <Crosshair
                    className={`w-3.5 h-3.5 ${
                      state.activeWaypoint?.targetKind === 'OUTPOST'
                        ? 'text-emerald-400'
                        : 'text-amber-300/75'
                    }`}
                  />
                </div>
              </button>
            ) : null}
          </>
        ) : (() => {
          const claimed = getClaimedTerritoryAt(
            state,
            sector.gridX,
            sector.gridY,
          );
          if (claimed) {
            return (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-sky-300">
                    Claimed Frontier Territory
                  </div>
                  <div className="font-display text-sm font-semibold text-sky-100 truncate mt-0.5">
                    {claimed.outpostName}
                  </div>
                </div>
              </div>
            );
          }

          const check = canClaimTerritory(state, sector.gridX, sector.gridY);
          return confirmingRelocate ? (
            <div className="space-y-2.5">
              <div className="text-xs text-sky-200 leading-relaxed">
                Claim <span className="font-semibold">{sector.name}</span> for{' '}
                {formatCredits(check.quote.credits)} + refined materials and
                deploy a Frontier Outpost?
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!check.allowed}
                  onClick={() => {
                    onClaimTerritory(sector.gridX, sector.gridY);
                    setConfirmingRelocate(false);
                  }}
                  className="flex-1 h-9 px-3 rounded-lg bg-sky-400 hover:bg-sky-300 disabled:opacity-40 text-[#050811] font-display text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Confirm Claim
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingRelocate(false)}
                  className="h-9 px-3 rounded-lg border border-slate-700 bg-ui-control hover:bg-ui-hover text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display text-xs sm:text-sm font-medium text-slate-100">
                    Frontier Territory Claim
                  </div>
                  {!check.allowed && (
                    <div className="text-[11px] text-rose-300/90 truncate mt-0.5">
                      {getClaimDisabledLabel(check.reason)}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={!check.allowed}
                  onClick={() => setConfirmingRelocate(true)}
                  className="h-9 px-3 rounded-lg border border-sky-500/45 bg-sky-950/25 hover:bg-sky-950/45 disabled:opacity-45 disabled:cursor-not-allowed text-sky-200 font-display text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Home className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  Claim Territory
                </button>
              </div>
              <TerritoryClaimRequirements state={state} check={check} />
            </div>
          );
        })()}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800/80">
        <div>
          <div className="text-xs text-slate-500">Stellar Class</div>
          <div className="font-mono text-sm text-slate-100 mt-0.5 truncate">
            {sector.stars.length > 0
              ? sector.stars.map((s) => formatStarClassification(s)).join(' / ')
              : 'None'}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Planets</div>
          <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
            {sector.planets.length}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Moons</div>
          <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
            {totalMoons}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Belts</div>
          <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
            {sector.asteroidBelts.length}
          </div>
        </div>
      </div>

      {sector.tags.length > 0 && (
        <div className="pt-3 border-t border-slate-800/80">
          <div className="text-xs text-slate-500 mb-1">Sector Tags</div>
          <div className="text-sm text-slate-200">
            {sector.tags.map((tag) => formatTagLabel(tag)).join(' · ')}
          </div>
        </div>
      )}

      {sector.sightedPhenomena.length > 0 && (
        <div className="pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Cosmic Phenomena</span>
            <span className="font-mono text-[10px] text-fuchsia-300/85">
              Sighted
            </span>
          </div>
          <div className="space-y-1.5">
            {sector.sightedPhenomena.map((kind) => {
              const matchingActive =
                state.phenomenaState.sectorKey === sector.key
                  ? state.phenomenaState.activePhenomena.find(
                      (p) => p.kind === kind,
                    )
                  : undefined;
              const accent = getPhenomenonAccentColor(kind);
              const isWp =
                matchingActive !== undefined &&
                state.activeWaypoint?.targetKind === 'PHENOMENON' &&
                state.activeWaypoint.targetId === matchingActive.id;

              if (matchingActive) {
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() =>
                      toggleWaypoint(
                        'PHENOMENON',
                        matchingActive.id,
                        matchingActive.name,
                        accent,
                      )
                    }
                    className={`w-full flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                      isWp
                        ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                        : 'border-slate-800/80 bg-ui-card/70 hover:bg-ui-control text-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs rotate-45 shrink-0"
                        style={{ backgroundColor: accent }}
                      />
                      <span className="font-display font-medium truncate">
                        {formatPhenomenonKindName(kind)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[11px] text-slate-400 truncate max-w-[130px]">
                        {formatPhenomenonSubtitle(kind)}
                      </span>
                      <Crosshair
                        className={`w-3.5 h-3.5 ${
                          isWp ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      />
                    </div>
                  </button>
                );
              }

              return (
                <div
                  key={kind}
                  className="flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border border-slate-800/80 bg-ui-card/70"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs rotate-45 shrink-0"
                      style={{ backgroundColor: accent }}
                    />
                    <span className="font-display font-medium text-slate-100 truncate">
                      {formatPhenomenonKindName(kind)}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 truncate">
                    {formatPhenomenonSubtitle(kind)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {state.phenomenaState.sectorKey === sector.key &&
        state.phenomenaState.liveComets.length > 0 && (
          <div className="pt-3 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span>Eccentric Comets</span>
              <span className="font-mono text-[10px]">Tap to chase</span>
            </div>
            <div className="space-y-1">
              {state.phenomenaState.liveComets.map((comet) => {
                const isWp =
                  state.activeWaypoint?.targetKind === 'COMET' &&
                  state.activeWaypoint.targetId === comet.data.id;
                const dist = Math.round(
                  Math.hypot(comet.x - state.ship.x, comet.y - state.ship.y),
                );
                return (
                  <button
                    key={comet.data.id}
                    type="button"
                    onClick={() =>
                      toggleWaypoint(
                        'COMET',
                        comet.data.id,
                        comet.data.name,
                        comet.data.ionColor,
                      )
                    }
                    className={`w-full flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                      isWp
                        ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                        : 'border-transparent hover:bg-ui-control text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: comet.data.ionColor }}
                      />
                      <span className="font-mono truncate">
                        {comet.data.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-slate-400 tabular-nums">
                        {dist.toLocaleString('en-US')} u
                      </span>
                      <Crosshair
                        className={`w-3.5 h-3.5 ${
                          isWp ? 'text-emerald-400' : 'text-slate-600'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

      {sector.sightedSpecies.length > 0 && (
        <div className="pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Spaceborne Life</span>
            <span className="font-mono text-[10px] text-teal-300/80">
              Sighted
            </span>
          </div>
          <div className="space-y-1.5">
            {sector.sightedSpecies.map((species) => (
              <div
                key={species}
                className="flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border border-slate-800/80 bg-ui-card/70"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: getBioSpeciesAccentColor(species),
                    }}
                  />
                  <span className="font-display font-medium text-slate-100 truncate">
                    {formatBioSpeciesName(species)}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-slate-400 truncate">
                  {formatBioSpeciesHabitat(species)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
        </div>
      )}

      {activeTab === 'WAYPOINTS' && (
        <div className="space-y-4">
          {waypointBodyCount === 0 && (
            <div className="rounded-xl border border-slate-800/85 bg-ui-band/70 p-5 text-center font-mono text-xs text-slate-400">
              No charted celestial bodies or landmarks in this sector.
            </div>
          )}

          {sector.stars.length > 0 && (
            <div>
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Stellar Bodies</span>
            <span className="font-mono text-[10px]">Tap to set waypoint</span>
          </div>
          <div className="space-y-1">
            {sector.stars.map((star) => {
              const isWp =
                state.activeWaypoint?.targetKind === 'STAR' &&
                state.activeWaypoint.targetId === star.id;
              return (
                <button
                  key={star.id}
                  type="button"
                  onClick={() =>
                    toggleWaypoint('STAR', star.id, star.name, star.color)
                  }
                  className={`w-full flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                    isWp
                      ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                      : 'border-transparent hover:bg-ui-control text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: star.color }}
                    />
                    <span className="font-mono truncate">{star.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-slate-400">
                      {formatStarClassification(star)}
                    </span>
                    <Crosshair
                      className={`w-3.5 h-3.5 ${
                        isWp ? 'text-emerald-400' : 'text-slate-600'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {sector.planets.length > 0 && (
        <div className="pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Orbital Bodies</span>
            <span className="font-mono text-[10px]">Tap to set waypoint</span>
          </div>
          <div className="space-y-1">
            {sector.planets.map((planet) => {
              const isPlanetWp =
                state.activeWaypoint?.targetKind === 'PLANET' &&
                state.activeWaypoint.targetId === planet.id;
              return (
                <div key={planet.id} className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      toggleWaypoint(
                        'PLANET',
                        planet.id,
                        planet.name,
                        planet.color,
                      )
                    }
                    className={`w-full flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                      isPlanetWp
                        ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                        : 'border-transparent hover:bg-ui-control text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: planet.color }}
                      />
                      <span className="font-mono truncate">{planet.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-slate-400 whitespace-nowrap tabular-nums">
                        {formatPlanetCategory(planet.category)}
                        {planet.hasRings ? ' · Rings' : ''}
                      </span>
                      <Crosshair
                        className={`w-3.5 h-3.5 ${
                          isPlanetWp ? 'text-emerald-400' : 'text-slate-600'
                        }`}
                      />
                    </div>
                  </button>

                  {planet.moons.map((moon) => {
                    const isMoonWp =
                      state.activeWaypoint?.targetKind === 'MOON' &&
                      state.activeWaypoint.targetId === moon.id;
                    return (
                      <button
                        key={moon.id}
                        type="button"
                        onClick={() =>
                          toggleWaypoint('MOON', moon.id, moon.name, moon.color)
                        }
                        className={`w-full flex items-center justify-between gap-2 text-[11px] pl-7 pr-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                          isMoonWp
                            ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                            : 'border-transparent hover:bg-ui-control text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: moon.color }}
                          />
                          <span className="font-mono truncate">
                            {moon.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-slate-500">
                            {formatMoonCategory(moon.category)}
                          </span>
                          <Crosshair
                            className={`w-3 h-3 ${
                              isMoonWp ? 'text-emerald-400' : 'text-slate-600'
                            }`}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {sector.pois.length > 0 && (
        <div className="pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Natural Phenomena</span>
            <span className="font-mono text-[10px]">Tap to set waypoint</span>
          </div>
          <div className="space-y-1 font-mono text-xs">
            {sector.pois.map((poi) => {
              const isWp =
                state.activeWaypoint?.targetKind === 'POI' &&
                state.activeWaypoint.targetId === poi.id;
              return (
                <button
                  key={poi.id}
                  type="button"
                  onClick={() =>
                    toggleWaypoint('POI', poi.id, poi.name, poi.color)
                  }
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                    isWp
                      ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                      : 'border-transparent hover:bg-ui-control text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm rotate-45 shrink-0"
                      style={{ backgroundColor: poi.color }}
                    />
                    <div className="min-w-0 text-left">
                      <div className="truncate">{poi.name}</div>
                      {poi.kind === 'ROGUE_PLANET' && poi.rogueCategory && (
                        <div className="text-[10px] text-slate-400 truncate">
                          {formatRoguePlanetCategory(poi.rogueCategory)}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-slate-500 tabular-nums">
                      ({formatSignedCoord(poi.x)}, {formatSignedCoord(poi.y)})
                    </span>
                    <Crosshair
                      className={`w-3.5 h-3.5 ${
                        isWp ? 'text-emerald-400' : 'text-slate-600'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
        </div>
      )}
    </div>
  );
};
