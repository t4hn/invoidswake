import React, { useEffect, useState } from 'react';
import { Check, Flag, Home, Navigation, Pencil, Radio, X } from 'lucide-react';
import {
  canClaimTerritory,
  formatCredits,
  formatSalvageLeadKindLabel,
  getClaimedTerritoryAt,
  isSectorClaimed,
} from '../../simulation/engine';
import {
  getPolityTypeSpec,
  resolvePlayerPrimaryColor,
} from '../../simulation/identity';
import { EmpireEmblemBadge } from '../galaxySetup/EmpireEmblemBadge';
import {
  TerritoryClaimRequirements,
  getClaimDisabledLabel,
} from '../TerritoryClaimRequirements';
import {
  formatHazardClassLabel,
  formatHazardProfileLabel,
  getHazardClassColor,
} from '../../simulation/hazards';
import { analyzeRouteHazards } from '../../simulation/routing';
import {
  formatNpcSectorRoleLabel,
  getNpcFactionClaimAt,
  getNpcPersonalitySpec,
  getNpcSectorRoleAt,
  getNpcStandingTierSpec,
} from '../../simulation/npcFactions';
import {
  formatArchetypeLabel,
  formatArchetypeSubtitle,
  formatBioSpeciesHabitat,
  formatBioSpeciesName,
  formatPhenomenonKindName,
  formatPhenomenonSubtitle,
  formatRegionLabel,
  formatSectorKindLabel,
  formatStarClassification,
  formatTagLabel,
  getArchetypeAccentColor,
  getBioSpeciesAccentColor,
  getPhenomenonAccentColor,
} from '../../simulation/worldGen';
import {
  DiscoveryState,
  HomeBaseConfig,
  SalvageLead,
  SectorData,
  UniverseState,
} from '../../types/universe';

export interface SectorInspectorTabProps {
  state: UniverseState;
  selectedCoords: { x: number; y: number };
  selectedDiscovery: DiscoveryState;
  selectedSector: SectorData | undefined;
  selectedLead?: SalvageLead | null;
  isSelectedHome: boolean;
  homeBase: HomeBaseConfig | null;
  onClaimTerritory: (gridX: number, gridY: number, outpostName?: string) => void;
  onRenameClaimedTerritory: (gridX: number, gridY: number, newName: string) => void;
  onRenameSector?: (gridX: number, gridY: number, newName: string) => void;
  onRenameHomeBase: (stationName: string) => void;
  onPlotRoute?: (gridX: number, gridY: number, label?: string) => void;
}

export const SectorInspectorTab: React.FC<SectorInspectorTabProps> = ({
  state,
  selectedCoords,
  selectedDiscovery,
  selectedSector,
  selectedLead = null,
  isSelectedHome,
  homeBase,
  onClaimTerritory,
  onRenameClaimedTerritory,
  onRenameSector,
  onRenameHomeBase,
  onPlotRoute,
}) => {
  const [confirmingClaim, setConfirmingClaim] = useState<boolean>(false);
  const [editingStationName, setEditingStationName] = useState<boolean>(false);
  const [stationNameDraft, setStationNameDraft] = useState<string>('');
  const [editingSectorName, setEditingSectorName] = useState<boolean>(false);
  const [sectorNameDraft, setSectorNameDraft] = useState<string>('');

  useEffect(() => {
    setConfirmingClaim(false);
    setEditingStationName(false);
    setEditingSectorName(false);
  }, [selectedCoords.x, selectedCoords.y]);

  if (selectedDiscovery === 'VISITED' && selectedSector) {
    const canRenameThisSector =
      Boolean(onRenameSector) &&
      isSectorClaimed(state, selectedSector.gridX, selectedSector.gridY);
    return (
      <div className="space-y-4 pb-3">
        {canRenameThisSector && (
          <div className="rounded-lg border border-slate-800/90 bg-ui-card/70 px-3 py-2">
            {editingSectorName ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (onRenameSector) {
                    onRenameSector(
                      selectedSector.gridX,
                      selectedSector.gridY,
                      sectorNameDraft,
                    );
                  }
                  setEditingSectorName(false);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={sectorNameDraft}
                  onChange={(e) => setSectorNameDraft(e.target.value)}
                  maxLength={28}
                  aria-label="System name"
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-md border border-slate-700 bg-ui-inset font-mono text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  aria-label="Save system name"
                  className="h-8 px-2.5 rounded-md bg-sky-400 hover:bg-sky-300 text-[#050811] flex items-center justify-center cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingSectorName(false)}
                  aria-label="Cancel system rename"
                  className="h-8 px-2.5 rounded-md border border-slate-700 text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10.5px] uppercase tracking-wider text-slate-400 truncate">
                  System: <span className="text-slate-100">{selectedSector.name}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSectorNameDraft(selectedSector.name);
                    setEditingSectorName(true);
                  }}
                  className="inline-flex items-center gap-1 font-mono text-[10.5px] text-sky-300 hover:text-sky-200 cursor-pointer shrink-0"
                >
                  <Pencil className="w-3 h-3" />
                  Rename System
                </button>
              </div>
            )}
          </div>
        )}
        {/* System Archetype, Type & Galactic Region */}
        <div className="space-y-1.5">
          <div className="flex items-center flex-wrap gap-2">
            <span
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono text-[10.5px] font-medium uppercase tracking-wider"
              style={{
                borderColor: `${getArchetypeAccentColor(selectedSector.archetype)}55`,
                backgroundColor: `${getArchetypeAccentColor(selectedSector.archetype)}18`,
                color: getArchetypeAccentColor(selectedSector.archetype),
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{
                  backgroundColor: getArchetypeAccentColor(
                    selectedSector.archetype,
                  ),
                }}
              />
              {formatArchetypeLabel(selectedSector.archetype)}
            </span>
            {selectedSector.hazardClass > 0 && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[10.5px] font-medium uppercase tracking-wider"
                style={{
                  borderColor: `${getHazardClassColor(selectedSector.hazardClass)}66`,
                  backgroundColor: `${getHazardClassColor(selectedSector.hazardClass)}1A`,
                  color: getHazardClassColor(selectedSector.hazardClass),
                }}
              >
                {formatHazardClassLabel(selectedSector.hazardClass)} ·{' '}
                {formatHazardProfileLabel(selectedSector.hazardProfile)}
              </span>
            )}
            {(() => {
              const npcOwner = getNpcFactionClaimAt(
                state.npcFactions,
                selectedCoords.x,
                selectedCoords.y,
              );
              if (!npcOwner) return null;
              const role =
                getNpcSectorRoleAt(
                  npcOwner,
                  selectedCoords.x,
                  selectedCoords.y,
                ) ?? 'BORDER';
              const roleLabel = formatNpcSectorRoleLabel(role);
              const personalityLabel = getNpcPersonalitySpec(
                npcOwner.personality,
              ).label;
              const standingLabel = getNpcStandingTierSpec(
                npcOwner.standing ?? 0,
              ).label;
              return (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[10.5px] font-medium uppercase tracking-wider"
                  style={{
                    borderColor: `${npcOwner.colorHex}77`,
                    backgroundColor: `rgba(${npcOwner.colorRgb}, 0.16)`,
                    color: npcOwner.colorHex,
                  }}
                >
                  <Flag className="w-3 h-3 shrink-0" />
                  {npcOwner.name} · {personalityLabel} · {standingLabel} · {roleLabel}
                  {role === 'CAPITAL' ? ` (${npcOwner.outpost.stationName})` : ''}
                </span>
              );
            })()}
            {state.freeTraders
              ?.filter(
                (t) =>
                  t.gridX === selectedCoords.x && t.gridY === selectedCoords.y,
              )
              .map((trader) => (
                <span
                  key={trader.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-400/60 bg-amber-500/15 font-mono text-[10.5px] font-medium uppercase tracking-wider text-amber-200"
                >
                  <Radio className="w-3 h-3 text-amber-300 shrink-0" />
                  {trader.callsign} · Free Trader
                </span>
              ))}
            {(() => {
              if (
                selectedCoords.x === state.currentGridX &&
                selectedCoords.y === state.currentGridY
              ) {
                return null;
              }
              const routeHaz = analyzeRouteHazards(
                state,
                selectedCoords.x,
                selectedCoords.y,
              );
              if (routeHaz.blockedHopCount <= 0) return null;
              return (
                <div className="w-full px-2.5 py-1.5 rounded-md border border-rose-500/45 bg-rose-950/35 font-mono text-[10.5px] text-rose-200">
                  Route crosses {routeHaz.blockedHopCount} gated{' '}
                  {formatHazardClassLabel(routeHaz.maxHazardClass)} sector
                  {routeHaz.blockedHopCount === 1 ? '' : 's'} (Ship Rating:{' '}
                  {routeHaz.shipHazardRating}).
                </div>
              );
            })()}
            <span className="font-mono text-[11px] text-slate-400">
              {formatArchetypeSubtitle(selectedSector.archetype)}
            </span>
          </div>
          <div className="text-xs text-slate-400">
            {formatSectorKindLabel(selectedSector)} ·{' '}
            {formatRegionLabel(selectedSector.regionKind)}
          </div>
        </div>

        {/* Home Base / Frontier Outpost Assignment */}
        {isSelectedHome && homeBase ? (() => {
          const playerPrimary = resolvePlayerPrimaryColor(state);
          const polity = getPolityTypeSpec(state.playerIdentity.polityType);
          return (
          <div
            className="rounded-lg border px-3.5 py-2.5 space-y-2"
            style={{
              borderColor: `${playerPrimary}66`,
              backgroundColor: `${playerPrimary}14`,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-amber-300">
                <Home className="w-3.5 h-3.5 text-amber-400" />
                Home Capital System
              </span>
              {!editingStationName && (
                <button
                  type="button"
                  onClick={() => {
                    setStationNameDraft(homeBase.stationName);
                    setEditingStationName(true);
                  }}
                  className="font-mono text-[11px] text-slate-400 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  Rename
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5 pt-0.5">
              <EmpireEmblemBadge
                heraldry={state.playerIdentity.heraldry}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className="px-1 py-0.2 rounded font-mono text-[9.5px] font-semibold border shrink-0"
                    style={{
                      color: state.playerIdentity.heraldry.accentColor,
                      borderColor: `${playerPrimary}80`,
                      backgroundColor: `${playerPrimary}20`,
                    }}
                  >
                    [{state.playerIdentity.shortCode}]
                  </span>
                  <span className="font-display text-xs font-semibold text-slate-100 truncate">
                    {state.playerIdentity.empireName}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 truncate">
                    · {polity.label}
                  </span>
                </div>
                {state.playerIdentity.motto && (
                  <p className="text-[11px] italic text-slate-400 truncate mt-0.5">
                    &ldquo;{state.playerIdentity.motto}&rdquo;
                  </p>
                )}
              </div>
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
                  aria-label="Outpost name"
                  className="flex-1 min-w-0 h-9 px-2.5 rounded-md border border-slate-700 bg-ui-inset font-mono text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  aria-label="Save outpost name"
                  className="h-9 px-2.5 rounded-md bg-amber-400 hover:bg-amber-300 text-[#050811] flex items-center justify-center cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingStationName(false)}
                  aria-label="Cancel rename"
                  className="h-9 px-2.5 rounded-md border border-slate-700 text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <div>
                <div className="font-display text-sm font-semibold text-amber-200 truncate">
                  {homeBase.stationName}
                </div>
                {selectedSector.planets[homeBase.planetIndex] && (
                  <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                    Orbiting {selectedSector.planets[homeBase.planetIndex].name}
                  </div>
                )}
              </div>
            )}
          </div>
          );
        })() : (() => {
          const claimed = getClaimedTerritoryAt(
            state,
            selectedSector.gridX,
            selectedSector.gridY,
          );
          if (claimed) {
            const playerPrimary = resolvePlayerPrimaryColor(state);
            const hostPlanet =
              claimed.planetIndex >= 0
                ? selectedSector.planets[claimed.planetIndex]
                : null;
            return (
              <div
                className="rounded-lg border px-3.5 py-2.5 space-y-2"
                style={{
                  borderColor: `${playerPrimary}66`,
                  backgroundColor: `${playerPrimary}14`,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-sky-200 min-w-0">
                    <EmpireEmblemBadge
                      heraldry={state.playerIdentity.heraldry}
                      size="xs"
                    />
                    <Flag className="w-3 h-3 shrink-0" style={{ color: playerPrimary }} />
                    <span className="truncate">
                      [{state.playerIdentity.shortCode}]{' '}
                      {state.playerIdentity.empireName} · Claimed Territory
                    </span>
                  </span>
                  {!editingStationName && (
                    <button
                      type="button"
                      onClick={() => {
                        setStationNameDraft(claimed.outpostName);
                        setEditingStationName(true);
                      }}
                      className="font-mono text-[11px] text-slate-400 hover:text-sky-200 flex items-center gap-1 cursor-pointer shrink-0"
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
                      onRenameClaimedTerritory(
                        selectedSector.gridX,
                        selectedSector.gridY,
                        stationNameDraft,
                      );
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
                      className="flex-1 min-w-0 h-9 px-2.5 rounded-md border border-slate-700 bg-ui-inset font-mono text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="submit"
                      aria-label="Save outpost name"
                      className="h-9 px-2.5 rounded-md bg-sky-400 hover:bg-sky-300 text-[#050811] flex items-center justify-center cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingStationName(false)}
                      aria-label="Cancel rename"
                      className="h-9 px-2.5 rounded-md border border-slate-700 text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <div>
                    <div className="font-display text-sm font-semibold text-sky-200 truncate">
                      {claimed.outpostName}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                      {hostPlanet
                        ? `Orbiting ${hostPlanet.name} · Shared Warehouse & Repair`
                        : 'Deep-Space Relay Anchor · Shared Warehouse & Repair'}
                    </div>
                  </div>
                )}
              </div>
            );
          }

          const claimCheck = canClaimTerritory(
            state,
            selectedSector.gridX,
            selectedSector.gridY,
          );
          const { quote } = claimCheck;

          return (
            <div className="rounded-lg border border-sky-500/35 bg-sky-950/15 px-3.5 py-2.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-sky-300">
                  <Flag className="w-3.5 h-3.5 text-sky-400" />
                  Claim Frontier Territory
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {quote.distanceToNearestClaim === 1
                    ? 'Adjacent Border'
                    : `${quote.distanceToNearestClaim} Hops (+${formatCredits(quote.distanceSurchargeCredits)})`}
                </span>
              </div>

              <TerritoryClaimRequirements state={state} check={claimCheck} />

              {confirmingClaim ? (
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={!claimCheck.allowed}
                    onClick={() => {
                      onClaimTerritory(
                        selectedSector.gridX,
                        selectedSector.gridY,
                      );
                      setConfirmingClaim(false);
                    }}
                    className="flex-1 h-9 px-3 rounded-md bg-sky-400 hover:bg-sky-300 disabled:opacity-40 text-[#050811] font-display text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Confirm Claim &amp; Deploy Outpost
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingClaim(false)}
                    className="h-9 px-3 rounded-md border border-slate-700 bg-ui-control hover:bg-ui-hover text-xs text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!claimCheck.allowed}
                  onClick={() => setConfirmingClaim(true)}
                  className="w-full h-9 px-3 rounded-lg border border-sky-500/45 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-45 disabled:cursor-not-allowed text-sky-100 font-display text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Flag className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  {claimCheck.allowed
                    ? 'Claim Sector & Build Frontier Outpost'
                    : getClaimDisabledLabel(claimCheck.reason)}
                </button>
              )}
            </div>
          );
        })()}

        {/* Key Astronomical Telemetry Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800/80">
          {selectedSector.kind === 'DEEP_SPACE' ? (
            <>
              <div>
                <div className="text-[11px] text-slate-500">Natural POIs</div>
                <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                  {selectedSector.pois.length}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Nebula Gas</div>
                <div className="font-mono text-sm text-slate-100 mt-0.5">
                  {selectedSector.nebula.isNebula ? 'Active' : 'Clear'}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500">Star Class</div>
                <div className="font-mono text-sm text-slate-100 mt-0.5 truncate">
                  {selectedSector.stars
                    .map((s) => formatStarClassification(s))
                    .join(' / ')}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Planets</div>
                <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                  {selectedSector.planets.length}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Moons</div>
                <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                  {selectedSector.planets.reduce(
                    (sum, p) => sum + p.moons.length,
                    0,
                  )}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Asteroid Belts</div>
                <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                  {selectedSector.asteroidBelts.length}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Unboxed Astronomical Tags */}
        {selectedSector.tags.length > 0 && (
          <div className="pt-3 border-t border-slate-800/80">
            <div className="text-[11px] text-slate-500 mb-1">
              Astronomical Tags
            </div>
            <div className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              {selectedSector.tags
                .map((tag) => formatTagLabel(tag))
                .join(' · ')}
            </div>
          </div>
        )}

        {/* Sighted Cosmic Phenomena */}
        {selectedSector.sightedPhenomena.length > 0 && (
          <div className="pt-3 border-t border-slate-800/80">
            <div className="text-[11px] text-slate-500 mb-1.5">
              Sighted Cosmic Phenomena
            </div>
            <ul className="space-y-1.5">
              {selectedSector.sightedPhenomena.map((kind) => (
                <li
                  key={kind}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="inline-flex items-center gap-1.5 font-display font-medium text-slate-100">
                    <span
                      className="w-2 h-2 rounded-xs rotate-45 shrink-0"
                      style={{
                        backgroundColor: getPhenomenonAccentColor(kind),
                      }}
                    />
                    {formatPhenomenonKindName(kind)}
                  </span>
                  <span className="font-mono text-[10.5px] text-slate-400 truncate">
                    {formatPhenomenonSubtitle(kind)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Sighted Spaceborne Life */}
        {selectedSector.sightedSpecies.length > 0 && (
          <div className="pt-3 border-t border-slate-800/80">
            <div className="text-[11px] text-slate-500 mb-1.5">
              Sighted Spaceborne Life
            </div>
            <ul className="space-y-1.5">
              {selectedSector.sightedSpecies.map((species) => (
                <li
                  key={species}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="inline-flex items-center gap-1.5 font-display font-medium text-slate-100">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: getBioSpeciesAccentColor(species),
                      }}
                    />
                    {formatBioSpeciesName(species)}
                  </span>
                  <span className="font-mono text-[10.5px] text-slate-400 truncate">
                    {formatBioSpeciesHabitat(species)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Deep-Space POIs */}
        {selectedSector.pois.length > 0 && (
          <div className="pt-3 border-t border-slate-800/80">
            <div className="text-[11px] text-slate-500 mb-1.5">
              Deep-Space Phenomena
            </div>
            <ul className="space-y-1 font-mono text-xs text-slate-300">
              {selectedSector.pois.map((poi) => (
                <li key={poi.id}>{poi.name}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  const renderLeadCard = () => {
    if (!selectedLead || selectedLead.resolved) return null;
    return (
      <div className="rounded-xl border border-purple-500/45 bg-purple-950/25 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-purple-200">
            <Radio className="w-3.5 h-3.5 text-purple-300" />
            {formatSalvageLeadKindLabel(selectedLead.kind)}
          </span>
          <span className="font-mono text-[10.5px] text-amber-300 tabular-nums">
            +{formatCredits(selectedLead.bonusCredits)} arrival bonus
          </span>
        </div>
        <div className="font-display text-sm font-semibold text-slate-100">
          {selectedLead.title}
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          {selectedLead.signalDetail}
        </p>
        <div className="font-mono text-[10px] text-slate-400">
          Decoded from {selectedLead.sourcePoiName}
        </div>
        {onPlotRoute && (
          <button
            type="button"
            onClick={() =>
              onPlotRoute(
                selectedLead.targetQ,
                selectedLead.targetR,
                `Lead: ${selectedLead.targetSectorName}`,
              )
            }
            className="w-full py-1.5 px-3 rounded-lg border border-emerald-400/55 bg-emerald-950/50 hover:bg-emerald-900/70 text-emerald-100 font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Navigation className="w-3.5 h-3.5" />
            Plot Route to Lead
          </button>
        )}
      </div>
    );
  };

  if (selectedDiscovery === 'SCANNED' && selectedSector) {
    return (
      <div className="space-y-3 pb-3">
        {renderLeadCard()}
        <h4 className="font-display text-sm sm:text-base font-semibold text-slate-100">
          {selectedSector.kind === 'EXOTIC_SYSTEM'
            ? 'Exotic Gravitational Signature'
            : selectedSector.stars.length > 0
              ? 'Stellar Signature Detected'
              : selectedSector.nebula.isNebula
                ? 'Nebula Gas Cloud'
                : 'Empty Deep Space'}
        </h4>
        <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
          {selectedSector.kind === 'EXOTIC_SYSTEM'
            ? 'Long-range sensors register an intense compact-object anomaly. Enter sector to chart its remnant class.'
            : selectedSector.stars.length > 0
              ? 'Long-range sensors register stellar radiation in this sector. Enter to chart spectral class and planetary orbits.'
              : 'No stellar mass detected on long-range scan. Enter to sweep for rogue worlds, comets, or nebula pockets.'}
        </p>
        {selectedSector.nebula.isNebula && (
          <div className="text-xs text-slate-300 pt-1 flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
              style={{
                backgroundColor: selectedSector.nebula.tintHex,
              }}
            />
            <span>Nebula gas concentration detected</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3 pb-3">
      {renderLeadCard()}
      <div className="space-y-2">
        <h4 className="font-display text-sm sm:text-base font-semibold text-slate-300">
          Unexplored Space
        </h4>
        <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
          Beyond sensor range. Warp into an adjacent sector to scan this
          coordinate.
        </p>
      </div>
    </div>
  );
};
