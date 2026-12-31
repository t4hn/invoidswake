import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Navigation,
  Pencil,
  Radar,
  Sparkles,
  X,
} from 'lucide-react';
import {
  MoonData,
  NavigationWaypoint,
  PlanetData,
  StarData,
  UniverseState,
} from '../types/universe';
import { getCurrentSector } from '../simulation/engine';
import { getMoonPosition } from '../simulation/orbitalMath';
import { RESOURCE_REGISTRY } from '../simulation/resources';
import { collectSectorScanContacts } from '../simulation/scanner';
import {
  formatMoonCategory,
  formatPlanetCategory,
  formatStarClassification,
  getPlanetPosition,
  getStarPosition,
} from '../simulation/worldGen';
import { ColonyInspectorSection } from './ColonyInspectorSection';

export interface InspectedCelestialTarget {
  kind: 'STAR' | 'PLANET' | 'MOON';
  id: string;
}

/**
 * Hit-tests planets, orbiting moons, and stars in the active sector against a viewport tap/click position.
 * Returns the closest body within its visual radius (plus generous touch padding), or null.
 */
export function hitTestFlightCelestialBody(
  state: UniverseState,
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number,
): InspectedCelestialTarget | null {
  const sector = getCurrentSector(state);
  const mobileScale = viewportWidth < 640 ? 0.78 : 1.0;
  const zoom = Math.max(0.05, state.cameraZoom * mobileScale);
  const worldX = state.ship.x + (clientX - viewportWidth * 0.5) / zoom;
  const worldY = state.ship.y + (clientY - viewportHeight * 0.5) / zoom;
  const padWorld = 18 / zoom;
  const minHitWorld = 30 / zoom;

  let best: { target: InspectedCelestialTarget; dist: number } | null = null;

  for (const planet of sector.planets) {
    const pos = getPlanetPosition(planet, state.worldTime);
    const dist = Math.hypot(worldX - pos.x, worldY - pos.y);
    const hitR = Math.max(planet.radius + padWorld, minHitWorld);
    if (dist <= hitR && (!best || dist < best.dist)) {
      best = { target: { kind: 'PLANET', id: planet.id }, dist };
    }

    for (const moon of planet.moons) {
      const mPos = getMoonPosition(moon, pos, state.worldTime);
      const mDist = Math.hypot(worldX - mPos.x, worldY - mPos.y);
      const mHitR = Math.max(moon.radius + padWorld, minHitWorld);
      if (mDist <= mHitR && (!best || mDist < best.dist)) {
        best = { target: { kind: 'MOON', id: moon.id }, dist: mDist };
      }
    }
  }

  for (const star of sector.stars) {
    const pos = getStarPosition(star, state.worldTime);
    const dist = Math.hypot(worldX - pos.x, worldY - pos.y);
    const hitR = Math.max(star.radius + padWorld, minHitWorld);
    if (dist <= hitR && (!best || dist < best.dist)) {
      best = { target: { kind: 'STAR', id: star.id }, dist };
    }
  }

  return best?.target ?? null;
}

export interface CelestialInspectorCardProps {
  target: InspectedCelestialTarget;
  state: UniverseState;
  canRename: boolean;
  onSetWaypoint: (waypoint: NavigationWaypoint | null) => void;
  onTriggerScan?: () => void;
  onRenameBody: (bodyId: string, newName: string) => void;
  onSelectBody?: (target: InspectedCelestialTarget) => void;
  onEstablishColony?: (
    q: number,
    r: number,
    planetId: string,
    customName?: string,
  ) => void;
  onUpgradeColony?: (colonyKey: string) => void;
  onRenameColony?: (colonyKey: string, newName: string) => void;
  onSetColonySupplySettings?: (
    colonyKey: string,
    settings: { autoSupply?: boolean; allowPremiumCrops?: boolean },
  ) => void;
  onDeliverManualColonySupply?: (colonyKey?: string) => void;
  onClose: () => void;
  embedded?: boolean;
  className?: string;
}

function formatUnits(value: number): string {
  return `${Math.max(0, Math.round(value)).toLocaleString('en-US')} u`;
}

function getPlanetHarvestMethod(planet: PlanetData): string {
  if (planet.category === 'GAS_GIANT' || planet.category === 'ICE_GIANT') {
    return 'Upper-Atmosphere Gas Scoop';
  }
  return 'Orbital Extraction Probes (Orbit Sync)';
}

function getStarHarvestMethod(star: StarData): string | null {
  if (
    star.objectKind === 'NEUTRON_STAR' ||
    star.objectKind === 'BLACK_HOLE' ||
    star.objectKind === 'WHITE_DWARF'
  ) {
    return 'Proximity Exotic Skimming';
  }
  return 'Corona Gas Scooping';
}

export const CelestialInspectorCard: React.FC<CelestialInspectorCardProps> = ({
  target,
  state,
  canRename,
  onSetWaypoint,
  onTriggerScan,
  onRenameBody,
  onSelectBody,
  onEstablishColony,
  onUpgradeColony,
  onRenameColony,
  onSetColonySupplySettings,
  onDeliverManualColonySupply,
  onClose,
  embedded = false,
  className = '',
}) => {
  const sector = getCurrentSector(state);
  const star =
    target.kind === 'STAR'
      ? sector.stars.find((s) => s.id === target.id) ?? null
      : null;
  const planet =
    target.kind === 'PLANET'
      ? sector.planets.find((p) => p.id === target.id) ?? null
      : null;

  let moon: MoonData | null = null;
  let parentPlanet: PlanetData | null = null;
  if (target.kind === 'MOON') {
    for (const p of sector.planets) {
      const found = p.moons.find((m) => m.id === target.id);
      if (found) {
        moon = found;
        parentPlanet = p;
        break;
      }
    }
  }

  const body = star ?? planet ?? moon;

  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(body?.name ?? '');

  useEffect(() => {
    setEditing(false);
    setNameDraft(body?.name ?? '');
  }, [target.id, target.kind, body?.name]);

  const scanContact = useMemo(() => {
    if (!body) return null;
    const contacts = collectSectorScanContacts(state);
    return contacts.find((c) => c.targetId === body.id) ?? null;
  }, [body, state]);

  if (!body) return null;

  const scannedSet = new Set(state.scannedBodies[sector.key] ?? []);
  const isScanned = scanContact?.scanned ?? scannedSet.has(body.id);
  const inScanRange = scanContact?.inRange ?? false;

  const worldPos = star
    ? getStarPosition(star, state.worldTime)
    : planet
      ? getPlanetPosition(planet, state.worldTime)
      : getMoonPosition(
          moon!,
          getPlanetPosition(parentPlanet!, state.worldTime),
          state.worldTime,
        );
  const centerDist = Math.hypot(
    worldPos.x - state.ship.x,
    worldPos.y - state.ship.y,
  );
  const edgeDist = Math.max(0, centerDist - body.radius);

  const isCurrentWaypoint =
    state.activeWaypoint?.targetKind === target.kind &&
    state.activeWaypoint?.targetId === body.id;

  const accentColor = star
    ? star.glowColor || star.color
    : planet
      ? planet.atmosphereColor || planet.color || '#38BDF8'
      : moon?.color || '#CBD5E1';

  const classification = star
    ? formatStarClassification(star)
    : planet
      ? formatPlanetCategory(planet.category)
      : `${formatMoonCategory(moon!.category)} · ${parentPlanet!.name}`;

  const handleToggleWaypoint = () => {
    if (isCurrentWaypoint) {
      onSetWaypoint(null);
    } else {
      onSetWaypoint({
        sectorKey: sector.key,
        targetKind: target.kind,
        targetId: body.id,
        label: body.name,
        color: accentColor,
      });
    }
  };

  const handleCommitRename = () => {
    const trimmed = nameDraft.replace(/\s+/g, ' ').trim();
    if (trimmed && trimmed !== body.name) {
      onRenameBody(body.id, trimmed);
    }
    setEditing(false);
  };

  const deposits =
    scanContact?.deposits ?? planet?.deposits ?? moon?.deposits ?? [];

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      role={embedded ? 'region' : 'dialog'}
      aria-label={`${body.name} telemetry`}
      className={
        embedded
          ? `w-full text-slate-100 ${className}`
          : `pointer-events-auto w-[min(320px,calc(100vw-28px))] rounded-xl border border-slate-700/90 bg-ui-header/95 backdrop-blur-md shadow-[0_12px_36px_rgba(2,6,23,0.72)] text-slate-100 overflow-hidden ${className}`
      }
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-800/90 flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span
            className="w-3.5 h-3.5 rounded-full shrink-0 mt-1 border border-white/25"
            style={{
              backgroundColor: body.color,
              boxShadow: `0 0 10px ${accentColor}88`,
            }}
          />
          <div className="min-w-0 flex-1">
            {editing ? (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={nameDraft}
                  maxLength={28}
                  autoFocus
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') handleCommitRename();
                    if (e.key === 'Escape') {
                      setEditing(false);
                      setNameDraft(body.name);
                    }
                  }}
                  aria-label="Edit celestial body name"
                  className="w-full min-w-0 px-2 py-0.5 rounded border border-sky-400/70 bg-slate-950/90 text-xs font-mono text-slate-100 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCommitRename}
                  aria-label="Save name"
                  className="p-1 rounded border border-emerald-500/60 bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setNameDraft(body.name);
                  }}
                  aria-label="Cancel rename"
                  className="p-1 rounded border border-slate-700 bg-slate-900/70 hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 className="text-sm font-semibold tracking-tight text-slate-100 truncate">
                  {body.name}
                </h3>
                {canRename && (
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(body.name);
                      setEditing(true);
                    }}
                    title="Rename celestial body"
                    aria-label={`Rename ${body.name}`}
                    className="p-1 rounded hover:bg-slate-800/90 text-slate-400 hover:text-sky-300 transition-colors shrink-0 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
              <span className="font-mono text-[10.5px] text-slate-400 truncate">
                {classification}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded font-mono text-[9.5px] tracking-wide border ${
                  isScanned
                    ? 'border-emerald-500/45 bg-emerald-950/45 text-emerald-300'
                    : 'border-slate-700 bg-slate-900/80 text-slate-400'
                }`}
              >
                {isScanned && <CheckCircle2 className="w-2.5 h-2.5" />}
                {isScanned ? 'SCANNED' : 'UNSCANNED'}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close celestial inspector"
          className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Telemetry Body */}
      <div className="px-3.5 py-2.5 space-y-2.5 text-xs">
        {/* Basic Stats Grid (always visible) */}
        <div className="grid grid-cols-2 gap-1.5 font-mono text-[10.5px]">
          <div className="rounded-md bg-slate-900/70 border border-slate-800/80 px-2 py-1">
            <div className="text-[9.5px] text-slate-500 uppercase">Range</div>
            <div className="text-slate-200 tabular-nums">
              {formatUnits(edgeDist)}
            </div>
          </div>
          <div className="rounded-md bg-slate-900/70 border border-slate-800/80 px-2 py-1">
            <div className="text-[9.5px] text-slate-500 uppercase">Radius</div>
            <div className="text-slate-200 tabular-nums">
              {formatUnits(body.radius)}
            </div>
          </div>
          {planet && (
            <>
              <div className="rounded-md bg-slate-900/70 border border-slate-800/80 px-2 py-1">
                <div className="text-[9.5px] text-slate-500 uppercase">Orbit</div>
                <div className="text-slate-200 tabular-nums">
                  {formatUnits(planet.orbitRadius)}
                </div>
              </div>
              <div className="rounded-md bg-slate-900/70 border border-slate-800/80 px-2 py-1">
                <div className="text-[9.5px] text-slate-500 uppercase">
                  Moons / Rings
                </div>
                <div className="text-slate-200">
                  {planet.moons.length} {planet.moons.length === 1 ? 'moon' : 'moons'}
                  {planet.hasRings ? ' · Rings' : ''}
                </div>
              </div>
            </>
          )}
          {moon && parentPlanet && (
            <>
              <div className="rounded-md bg-slate-900/70 border border-slate-800/80 px-2 py-1">
                <div className="text-[9.5px] text-slate-500 uppercase">Orbit</div>
                <div className="text-slate-200 tabular-nums">
                  {formatUnits(moon.orbitRadius)}
                </div>
              </div>
              <div className="rounded-md bg-slate-900/70 border border-slate-800/80 px-2 py-1 min-w-0">
                <div className="text-[9.5px] text-slate-500 uppercase">
                  Parent
                </div>
                {onSelectBody ? (
                  <button
                    type="button"
                    onClick={() =>
                      onSelectBody({ kind: 'PLANET', id: parentPlanet.id })
                    }
                    className="text-sky-300 hover:text-sky-200 hover:underline truncate block w-full text-left cursor-pointer"
                  >
                    {parentPlanet.name}
                  </button>
                ) : (
                  <div className="text-slate-200 truncate">
                    {parentPlanet.name}
                  </div>
                )}
              </div>
            </>
          )}
          {star && (
            <>
              <div className="rounded-md bg-slate-900/70 border border-slate-800/80 px-2 py-1">
                <div className="text-[9.5px] text-slate-500 uppercase">
                  Luminosity
                </div>
                <div className="text-slate-200 tabular-nums">
                  {star.luminosity.toFixed(2)} L☉
                </div>
              </div>
              <div className="rounded-md bg-slate-900/70 border border-slate-800/80 px-2 py-1">
                <div className="text-[9.5px] text-slate-500 uppercase">
                  Gravity Well
                </div>
                <div className="text-slate-200 tabular-nums">
                  {formatUnits(star.gravityRadius)}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Scanned vs Unscanned Details */}
        {isScanned ? (
          <div className="space-y-2 pt-0.5">
            {scanContact?.scientificNote && (
              <p className="text-[11px] leading-relaxed text-slate-300 bg-slate-900/55 border border-slate-800/75 rounded-md px-2.5 py-1.5">
                {scanContact.scientificNote}
              </p>
            )}

            <div className="font-mono text-[10px] text-slate-400 flex items-center justify-between gap-2 px-0.5">
              <span>HARVESTING</span>
              <span className="text-slate-200 text-right">
                {planet
                  ? getPlanetHarvestMethod(planet)
                  : moon
                    ? 'Orbital Extraction Probes (Orbit Sync)'
                    : getStarHarvestMethod(star!) ?? 'N/A'}
              </span>
            </div>

            {planet && planet.moons.length > 0 && (
              <div className="space-y-1">
                <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500">
                  Orbiting Moons
                </div>
                <div className="flex flex-wrap gap-1">
                  {planet.moons.map((m) =>
                    onSelectBody ? (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSelectBody({ kind: 'MOON', id: m.id })}
                        className="px-1.5 py-0.5 rounded bg-slate-900/80 border border-slate-700/90 hover:border-sky-400/70 hover:text-sky-200 font-mono text-[10px] text-slate-300 transition-colors cursor-pointer"
                      >
                        {m.name}
                      </button>
                    ) : (
                      <span
                        key={m.id}
                        className="px-1.5 py-0.5 rounded bg-slate-900/80 border border-slate-800 font-mono text-[10px] text-slate-300"
                      >
                        {m.name}
                      </span>
                    ),
                  )}
                </div>
              </div>
            )}

            {deposits.length > 0 && (
              <div className="space-y-1">
                <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-amber-300" />
                  Surveyed Deposits
                </div>
                <div className="flex flex-wrap gap-1">
                  {deposits.map((dep) => {
                    const def = RESOURCE_REGISTRY[dep.resourceId];
                    return (
                      <span
                        key={dep.resourceId}
                        className="px-1.5 py-0.5 rounded border border-slate-700/90 bg-slate-900/85 font-mono text-[10px] text-slate-200 flex items-center gap-1"
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: def?.accentColor ?? '#94A3B8' }}
                        />
                        {def?.name ?? dep.resourceId}
                        <span className="text-[9px] text-slate-400">
                          ({dep.richness})
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-md border border-slate-800/90 bg-slate-950/60 px-2.5 py-2 text-[11px] text-slate-400 leading-snug">
            Surface composition, mineral deposits, and detailed survey telemetry
            require a Sensor Pulse scan.
          </div>
        )}

        {planet && (
          <ColonyInspectorSection
            planet={planet}
            sectorQ={sector.gridX}
            sectorR={sector.gridY}
            state={state}
            onEstablishColony={onEstablishColony}
            onUpgradeColony={onUpgradeColony}
            onRenameColony={onRenameColony}
            onSetColonySupplySettings={onSetColonySupplySettings}
            onDeliverManualColonySupply={onDeliverManualColonySupply}
          />
        )}
      </div>

      {/* Quick Actions Footer */}
      <div className="px-3.5 py-2 border-t border-slate-800/90 bg-slate-950/45 flex items-center gap-2">
        <button
          type="button"
          onClick={handleToggleWaypoint}
          className={`flex-1 py-1.5 px-2.5 rounded-lg border font-mono text-[10.5px] font-medium tracking-wide flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            isCurrentWaypoint
              ? 'border-sky-400/75 bg-sky-950/60 text-sky-200 hover:bg-sky-900/60'
              : 'border-slate-700/90 bg-slate-900/80 text-slate-200 hover:bg-slate-800/90'
          }`}
        >
          <Navigation className="w-3.5 h-3.5 shrink-0" />
          {isCurrentWaypoint ? 'CLEAR WAYPOINT' : 'SET WAYPOINT'}
        </button>

        {!isScanned && onTriggerScan && (
          <button
            type="button"
            onClick={onTriggerScan}
            disabled={!inScanRange}
            title={
              inScanRange
                ? 'Fire Sensor Pulse to scan this body'
                : 'Fly closer to bring this body inside Sensor Pulse range'
            }
            className={`py-1.5 px-2.5 rounded-lg border font-mono text-[10.5px] font-medium tracking-wide flex items-center justify-center gap-1.5 transition-colors ${
              inScanRange
                ? 'border-emerald-400/75 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/70 cursor-pointer'
                : 'border-slate-800 bg-slate-900/40 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Radar className="w-3.5 h-3.5 shrink-0" />
            {inScanRange ? 'SCAN' : 'OUT OF RANGE'}
          </button>
        )}
      </div>
    </div>
  );
};
