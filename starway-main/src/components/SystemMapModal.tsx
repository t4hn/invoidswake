import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crosshair,
  Home,
  LocateFixed,
  Maximize2,
  Minus,
  Navigation,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import {
  HomeBaseConfig,
  NavigationWaypoint,
  UniverseState,
  WaypointTargetKind,
} from '../types/universe';
import { renderSystemMapFrame } from './systemMap/systemMapCanvas';
import {
  canClaimTerritory,
  formatCredits,
  getClaimedTerritoryAt,
  getCurrentSector,
  isSectorClaimed,
  resolveActiveSectorOutpost,
} from '../simulation/engine';
import {
  formatSalvagePoiKindName,
  getSalvagePoiStatus,
  isSalvagePoiKind,
} from '../simulation/salvageCatalog';
import {
  getHexVertices,
  HEX_EDGE_DEFS,
  SECTOR_HEX_RADIUS,
} from '../simulation/hexMath';
import { getActiveShipSpec } from '../simulation/ships';
import {
  CelestialInspectorCard,
  InspectedCelestialTarget,
} from './CelestialInspectorCard';
import {
  TerritoryClaimRequirements,
  getClaimDisabledLabel,
} from './TerritoryClaimRequirements';
import {
  formatArchetypeLabel,
  formatBioSpeciesName,
  formatPhenomenonKindName,
  formatPlanetCategory,
  formatRegionLabel,
  formatSectorKindLabel,
  formatStarClassification,
  getArchetypeAccentColor,
  getAsteroidTransform,
  getMoonPosition,
  getOutpostPosition,
  getPhenomenonAccentColor,
  getPhenomenonPosition,
  getPlanetPosition,
  getPoiPosition,
  getSectorOutpost,
  getStarPosition,
  resolveWaypointTarget,
} from '../simulation/worldGen';

export interface SystemMapModalProps {
  isOpen: boolean;
  getLiveState: () => UniverseState;
  homeBase: HomeBaseConfig | null;
  activeWaypoint: NavigationWaypoint | null;
  showBioSignatures?: boolean;
  showPhenomena?: boolean;
  onClose: () => void;
  onSetWaypoint: (waypoint: NavigationWaypoint | null) => void;
  onClaimTerritory: (gridX: number, gridY: number, outpostName?: string) => void;
  onRenameSector?: (gridX: number, gridY: number, newName: string) => void;
  onRenameBody?: (gridX: number, gridY: number, bodyId: string, newName: string) => void;
  onTriggerScan?: () => void;
  onRenameHomeBase: (stationName: string) => void;
}

interface TargetEntry {
  kind: WaypointTargetKind;
  id: string;
  label: string;
  sublabel: string;
  color: string;
}

const MIN_ZOOM = 0.011;
const MAX_ZOOM = 0.24;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatDistance(dist: number): string {
  return `${Math.max(0, Math.round(dist)).toLocaleString('en-US')} u`;
}

export const SystemMapModal: React.FC<SystemMapModalProps> = ({
  isOpen,
  getLiveState,
  homeBase,
  activeWaypoint,
  showBioSignatures = true,
  showPhenomena = true,
  onClose,
  onSetWaypoint,
  onClaimTerritory,
  onRenameSector,
  onRenameBody,
  onTriggerScan,
  onRenameHomeBase,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const showBioRef = useRef<boolean>(showBioSignatures);
  showBioRef.current = showBioSignatures;
  const showPhenRef = useRef<boolean>(showPhenomena);
  showPhenRef.current = showPhenomena;

  // Camera state in ref for smooth 60fps live orbital rendering & pan/zoom
  const camRef = useRef({
    cx: 0,
    cy: 0,
    zoom: 0.024,
    width: 480,
    height: 420,
    initialized: false,
  });

  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    startCx: number;
    startCy: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startCx: 0,
    startCy: 0,
    moved: false,
  });

  const pinchRef = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    startDist: number;
    startZoom: number;
  }>({
    pointers: new Map(),
    startDist: 0,
    startZoom: 0.024,
  });

  // Live HUD distance readout refreshed gently at ~8Hz while modal is open
  const [liveDistanceText, setLiveDistanceText] = useState<string>('');
  const [confirmingRelocate, setConfirmingRelocate] = useState<boolean>(false);
  const [editingStationName, setEditingStationName] = useState<boolean>(false);
  const [editingSectorName, setEditingSectorName] = useState<boolean>(false);
  const [sectorNameDraft, setSectorNameDraft] = useState<string>('');
  const [inspectedBody, setInspectedBody] =
    useState<InspectedCelestialTarget | null>(null);
  const [stationNameDraft, setStationNameDraft] = useState<string>('');

  const initialState = isOpen ? getLiveState() : null;
  const sector = initialState ? getCurrentSector(initialState) : null;
  const sectorOutpost = sector ? getSectorOutpost(sector, homeBase) : null;
  const isCurrentHomeSystem = Boolean(
    sector && homeBase && homeBase.q === sector.gridX && homeBase.r === sector.gridY,
  );
  const canHostOutpost = Boolean(sector && sector.planets.length > 0);

  // Build manifest of all selectable bodies, outpost, phenomena, and comets in the current sector
  const activePhenomenaList =
    initialState && sector && initialState.phenomenaState.sectorKey === sector.key
      ? initialState.phenomenaState.activePhenomena
      : (sector?.phenomena ?? []);
  const activeCometsList =
    initialState && sector && initialState.phenomenaState.sectorKey === sector.key
      ? initialState.phenomenaState.activeComets
      : (sector?.comets ?? []);

  const targetManifest = useMemo<TargetEntry[]>(() => {
    if (!sector) return [];
    const list: TargetEntry[] = [];
    if (sectorOutpost) {
      const hostPlanet = sector.planets[sectorOutpost.planetIndex];
      list.push({
        kind: 'OUTPOST',
        id: sectorOutpost.id,
        label: sectorOutpost.stationName,
        sublabel: hostPlanet
          ? `Frontier Outpost · Orbiting ${hostPlanet.name}`
          : 'Frontier Outpost · Home Base',
        color: '#FBBF24',
      });
    }
    for (const phen of activePhenomenaList) {
      list.push({
        kind: 'PHENOMENON',
        id: phen.id,
        label: phen.name,
        sublabel: formatPhenomenonKindName(phen.kind),
        color: getPhenomenonAccentColor(phen.kind),
      });
    }
    for (const comet of activeCometsList) {
      list.push({
        kind: 'COMET',
        id: comet.id,
        label: comet.name,
        sublabel: 'Eccentric Comet · Chase Target',
        color: comet.ionColor,
      });
    }
    for (const star of sector.stars) {
      list.push({
        kind: 'STAR',
        id: star.id,
        label: star.name,
        sublabel: formatStarClassification(star),
        color: star.color,
      });
    }
    for (const planet of sector.planets) {
      list.push({
        kind: 'PLANET',
        id: planet.id,
        label: planet.name,
        sublabel: `${formatPlanetCategory(planet.category)}${planet.hasRings ? ' · Rings' : ''}`,
        color: planet.color,
      });
      for (const moon of planet.moons) {
        list.push({
          kind: 'MOON',
          id: moon.id,
          label: moon.name,
          sublabel: `Moon of ${planet.name}`,
          color: moon.color,
        });
      }
    }
    for (const poi of sector.pois) {
      const salvageStatus = isSalvagePoiKind(poi.kind)
        ? getSalvagePoiStatus(initialState?.salvageStates, sector.key, poi.id)
        : null;
      const kindLabel = isSalvagePoiKind(poi.kind)
        ? `${formatSalvagePoiKindName(poi.kind)}${
            salvageStatus === 'LOOTED'
              ? ' · Salvaged'
              : salvageStatus === 'DETONATED'
                ? ' · Detonated'
                : poi.salvageContext
                  ? ` · ${poi.salvageContext}`
                  : ''
          }`
        : poi.kind === 'ANCIENT_RUINS'
          ? 'Ancient Ruins'
          : poi.kind === 'ROGUE_PLANET'
            ? 'Rogue Planet'
            : poi.kind === 'COMET_CLUSTER'
              ? 'Comet Cluster'
              : 'Dense Nebula Pocket';
      list.push({
        kind: 'POI',
        id: poi.id,
        label: poi.name,
        sublabel: kindLabel,
        color: salvageStatus ? '#64748B' : poi.color,
      });
    }
    return list;
  }, [sector, sectorOutpost, activePhenomenaList, activeCometsList, initialState?.salvageStates]);

  const computeFitZoom = useCallback((w: number, h: number) => {
    const minDim = Math.max(180, Math.min(w, h));
    return clamp((minDim - 44) / (SECTOR_HEX_RADIUS * 2), MIN_ZOOM, 0.055);
  }, []);

  const fitSector = useCallback(() => {
    const cam = camRef.current;
    cam.cx = 0;
    cam.cy = 0;
    cam.zoom = computeFitZoom(cam.width, cam.height);
  }, [computeFitZoom]);

  const centerOnShip = useCallback(() => {
    const state = getLiveState();
    const cam = camRef.current;
    cam.cx = state.ship.x;
    cam.cy = state.ship.y;
    cam.zoom = clamp(Math.max(cam.zoom, 0.065), MIN_ZOOM, MAX_ZOOM);
  }, [getLiveState]);

  const zoomBy = useCallback((factor: number) => {
    const cam = camRef.current;
    cam.zoom = clamp(cam.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  }, []);

  const toggleTargetWaypoint = useCallback(
    (entry: TargetEntry) => {
      const state = getLiveState();
      const curSector = getCurrentSector(state);
      if (
        state.activeWaypoint &&
        state.activeWaypoint.sectorKey === curSector.key &&
        state.activeWaypoint.targetId === entry.id &&
        state.activeWaypoint.targetKind === entry.kind
      ) {
        onSetWaypoint(null);
      } else {
        onSetWaypoint({
          sectorKey: curSector.key,
          targetKind: entry.kind,
          targetId: entry.id,
          label: entry.label,
          color: entry.color,
        });
      }
    },
    [getLiveState, onSetWaypoint],
  );

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Reset camera framing & inline home-base editors whenever modal opens
  useEffect(() => {
    if (isOpen) {
      camRef.current.initialized = false;
      setConfirmingRelocate(false);
      setEditingStationName(false);
    }
  }, [isOpen]);

  // Safe rAF-deferred ResizeObserver for canvas backing dimensions
  useEffect(() => {
    if (!isOpen) return;
    const wrap = canvasWrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    let rafId: number | null = null;
    const syncSize = () => {
      const rect = wrap.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelW = Math.round(width * dpr);
      const pixelH = Math.round(height * dpr);

      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }

      const cam = camRef.current;
      cam.width = width;
      cam.height = height;
      if (!cam.initialized) {
        cam.cx = 0;
        cam.cy = 0;
        cam.zoom = computeFitZoom(width, height);
        cam.initialized = true;
      }
    };

    const scheduleSync = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncSize();
      });
    };

    syncSize();
    const ro = new ResizeObserver(scheduleSync);
    ro.observe(wrap);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [isOpen, computeFitZoom]);

  // Live 60fps schematic canvas loop
  useEffect(() => {
    if (!isOpen) return;
    let rafId = 0;
    let hudTimer = 0;
    let lastTs = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const state = getLiveState();
          const resolvedWp = renderSystemMapFrame({
            ctx,
            canvasWidth: canvas.width,
            state,
            cam: camRef.current,
            now,
            homeBase,
            activeWaypoint,
            showBioSignatures: showBioRef.current,
            showPhenomena: showPhenRef.current,
          });

          // Update waypoint distance readout gently (~8Hz)
          hudTimer += dt;
          if (hudTimer >= 0.12) {
            hudTimer = 0;
            if (resolvedWp) {
              const d = Math.hypot(
                resolvedWp.pos.x - state.ship.x,
                resolvedWp.pos.y - state.ship.y,
              );
              setLiveDistanceText(formatDistance(d));
            } else {
              setLiveDistanceText('');
            }
          }
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, getLiveState]);

  const handleCanvasTap = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const tapX = clientX - rect.left;
    const tapY = clientY - rect.top;

    const state = getLiveState();
    const curSector = getCurrentSector(state);
    const cam = camRef.current;
    const toScreenX = (wx: number) => cam.width * 0.5 + (wx - cam.cx) * cam.zoom;
    const toScreenY = (wy: number) => cam.height * 0.5 + (wy - cam.cy) * cam.zoom;

    let bestDist = 28; // generous touch hit target in CSS pixels
    let bestTarget: TargetEntry | null = null;

    // Frontier Outpost (high priority hit target in Home System)
    const curOutpost = getSectorOutpost(curSector, state.homeBase);
    if (
      curOutpost &&
      curOutpost.planetIndex >= 0 &&
      curOutpost.planetIndex < curSector.planets.length
    ) {
      const hostPlanet = curSector.planets[curOutpost.planetIndex];
      const oPos = getOutpostPosition(curOutpost, hostPlanet, state.worldTime);
      const d = Math.hypot(toScreenX(oPos.x) - tapX, toScreenY(oPos.y) - tapY);
      if (d < 24) {
        bestDist = d;
        bestTarget = {
          kind: 'OUTPOST',
          id: curOutpost.id,
          label: curOutpost.stationName,
          sublabel: `Frontier Outpost · Orbiting ${hostPlanet.name}`,
          color: '#FBBF24',
        };
      }
    }

    // Prioritize moons when zoomed in so tapping near a planet can pick a moon
    if (cam.zoom >= 0.038) {
      for (const planet of curSector.planets) {
        const pPos = getPlanetPosition(planet, state.worldTime);
        for (const moon of planet.moons) {
          const mPos = getMoonPosition(moon, pPos, state.worldTime);
          const d = Math.hypot(toScreenX(mPos.x) - tapX, toScreenY(mPos.y) - tapY);
          if (d < Math.min(bestDist, 18)) {
            bestDist = d;
            bestTarget = {
              kind: 'MOON',
              id: moon.id,
              label: moon.name,
              sublabel: `Moon of ${planet.name}`,
              color: moon.color,
            };
          }
        }
      }
    }

    // Planets
    for (const planet of curSector.planets) {
      const pPos = getPlanetPosition(planet, state.worldTime);
      const d = Math.hypot(toScreenX(pPos.x) - tapX, toScreenY(pPos.y) - tapY);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = {
          kind: 'PLANET',
          id: planet.id,
          label: planet.name,
          sublabel: formatPlanetCategory(planet.category),
          color: planet.color,
        };
      }
    }

    // POIs
    for (const poi of curSector.pois) {
      const poiPos = getPoiPosition(poi, state.worldTime);
      const d = Math.hypot(toScreenX(poiPos.x) - tapX, toScreenY(poiPos.y) - tapY);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = {
          kind: 'POI',
          id: poi.id,
          label: poi.name,
          sublabel: poi.kind,
          color: poi.color,
        };
      }
    }

    // Stars
    for (const star of curSector.stars) {
      const sPos = getStarPosition(star, state.worldTime);
      const d = Math.hypot(toScreenX(sPos.x) - tapX, toScreenY(sPos.y) - tapY);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = {
          kind: 'STAR',
          id: star.id,
          label: star.name,
          sublabel: formatStarClassification(star),
          color: star.color,
        };
      }
    }

    // Active Cosmic Phenomena & Eccentric Comets (high priority for chasing passing comets)
    if (showPhenRef.current && state.phenomenaState.sectorKey === curSector.key) {
      for (const phen of state.phenomenaState.activePhenomena) {
        const pos = getPhenomenonPosition(phen, curSector, state.worldTime);
        const d = Math.hypot(toScreenX(pos.x) - tapX, toScreenY(pos.y) - tapY);
        if (d < bestDist) {
          bestDist = d;
          bestTarget = {
            kind: 'PHENOMENON',
            id: phen.id,
            label: phen.name,
            sublabel: formatPhenomenonKindName(phen.kind),
            color: getPhenomenonAccentColor(phen.kind),
          };
        }
      }

      for (const comet of state.phenomenaState.liveComets) {
        const d = Math.hypot(toScreenX(comet.x) - tapX, toScreenY(comet.y) - tapY);
        if (d < Math.max(bestDist, 26)) {
          bestDist = d;
          bestTarget = {
            kind: 'COMET',
            id: comet.data.id,
            label: comet.data.name,
            sublabel: 'Eccentric Comet · Chase Target',
            color: comet.data.ionColor,
          };
        }
      }
    }

    if (bestTarget) {
      if (
        bestTarget.kind === 'PLANET' ||
        bestTarget.kind === 'STAR' ||
        bestTarget.kind === 'MOON'
      ) {
        setInspectedBody({ kind: bestTarget.kind, id: bestTarget.id });
      } else {
        setInspectedBody(null);
        toggleTargetWaypoint(bestTarget);
      }
    } else {
      setInspectedBody(null);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pinch = pinchRef.current;
    pinch.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pinch.pointers.size === 2) {
      const pts = Array.from(pinch.pointers.values()) as { x: number; y: number }[];
      pinch.startDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinch.startZoom = camRef.current.zoom;
      dragRef.current.active = false;
      return;
    }

    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startCx: camRef.current.cx,
      startCy: camRef.current.cy,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pinch = pinchRef.current;
    if (pinch.pointers.has(e.pointerId)) {
      pinch.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pinch.pointers.size === 2) {
      const pts = Array.from(pinch.pointers.values()) as { x: number; y: number }[];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (pinch.startDist > 10) {
        camRef.current.zoom = clamp(
          pinch.startZoom * (dist / pinch.startDist),
          MIN_ZOOM,
          MAX_ZOOM,
        );
      }
      return;
    }

    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 6) {
      drag.moved = true;
    }
    if (drag.moved) {
      const cam = camRef.current;
      cam.cx = clamp(drag.startCx - dx / cam.zoom, -SECTOR_HEX_RADIUS, SECTOR_HEX_RADIUS);
      cam.cy = clamp(drag.startCy - dy / cam.zoom, -SECTOR_HEX_RADIUS, SECTOR_HEX_RADIUS);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pinch = pinchRef.current;
    pinch.pointers.delete(e.pointerId);

    const drag = dragRef.current;
    if (drag.active && drag.pointerId === e.pointerId) {
      const wasTap = !drag.moved;
      drag.active = false;
      drag.pointerId = null;
      if (wasTap) {
        handleCanvasTap(e.clientX, e.clientY);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    zoomBy(factor);
  };

  if (!isOpen || !sector || !initialState) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Local System Map"
      className="fixed inset-0 z-40 flex flex-col w-full h-[100dvh] bg-ui-base text-slate-100 overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-6 pt-[max(0.85rem,env(safe-area-inset-top,14px))] pb-3.5 border-b border-slate-800/90 bg-ui-header/95 shrink-0">
          <div className="min-w-0">
            <div className="font-mono text-[11px] text-sky-400 tabular-nums">
              SYSTEM MAP · SECTOR ({sector.gridX}, {sector.gridY}) ·{' '}
              {formatRegionLabel(sector.regionKind)}
            </div>
            <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-50 flex items-center gap-2 flex-wrap">
              {editingSectorName ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (onRenameSector) {
                      onRenameSector(
                        sector.gridX,
                        sector.gridY,
                        sectorNameDraft,
                      );
                    }
                    setEditingSectorName(false);
                  }}
                  className="inline-flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={sectorNameDraft}
                    onChange={(e) => setSectorNameDraft(e.target.value)}
                    maxLength={28}
                    aria-label="System name"
                    className="h-8 w-44 sm:w-56 px-2.5 rounded-md border border-slate-700 bg-ui-inset font-mono text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    aria-label="Save system name"
                    className="h-8 px-2 rounded-md bg-sky-400 hover:bg-sky-300 text-[#050811] flex items-center justify-center cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSectorName(false)}
                    aria-label="Cancel system rename"
                    className="h-8 px-2 rounded-md border border-slate-700 text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <>
                  <span className="truncate">{sector.name}</span>
                  {onRenameSector &&
                    isSectorClaimed(
                      getLiveState(),
                      sector.gridX,
                      sector.gridY,
                    ) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSectorNameDraft(sector.name);
                          setEditingSectorName(true);
                        }}
                        aria-label="Rename system"
                        title="Rename system"
                        className="p-1 rounded-md border border-slate-700/80 bg-ui-control hover:bg-ui-hover text-sky-300 hover:text-sky-200 cursor-pointer shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                </>
              )}
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[10px] font-medium uppercase tracking-wider shrink-0"
                style={{
                  borderColor: `${getArchetypeAccentColor(sector.archetype)}55`,
                  backgroundColor: `${getArchetypeAccentColor(sector.archetype)}18`,
                  color: getArchetypeAccentColor(sector.archetype),
                }}
              >
                {formatArchetypeLabel(sector.archetype)}
              </span>
              <span className="text-slate-400 font-normal text-sm">
                · {formatSectorKindLabel(sector)}
              </span>
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close System Map"
            className="w-10 h-10 rounded-lg border border-slate-800 bg-ui-control hover:bg-ui-hover text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Body: Live Interactive Schematic + Target Selector */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Interactive Schematic Canvas */}
          <div
            ref={canvasWrapRef}
            className="relative flex-1 min-h-[290px] overflow-hidden bg-ui-inset"
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              className="absolute inset-0 block w-full h-full touch-none cursor-grab active:cursor-grabbing"
              aria-label="Interactive live sector schematic map"
            />

            {/* Top-left scale hint */}
            <div className="pointer-events-none absolute top-3 left-3 font-mono text-[10px] text-slate-400/90 bg-ui-base/80 border border-slate-800/80 px-2.5 py-1 rounded-md">
              Hex R 14,000 u · Tap planet/moon/star to inspect
            </div>

            {/* Compact Floating Celestial Inspector Card */}
            {inspectedBody && (
              <div className="absolute bottom-3 left-3 z-20 pointer-events-none">
                <CelestialInspectorCard
                  target={inspectedBody}
                  state={getLiveState()}
                  canRename={
                    Boolean(onRenameBody) &&
                    isSectorClaimed(getLiveState(), sector.gridX, sector.gridY)
                  }
                  onSetWaypoint={onSetWaypoint}
                  onTriggerScan={onTriggerScan}
                  onRenameBody={(bodyId, newName) => {
                    onRenameBody?.(sector.gridX, sector.gridY, bodyId, newName);
                  }}
                  onSelectBody={setInspectedBody}
                  onClose={() => setInspectedBody(null)}
                />
              </div>
            )}

            {/* Bottom-right Map Controls */}
            <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => zoomBy(1.3)}
                aria-label="Zoom in"
                className="w-9 h-9 rounded-lg border border-slate-700/80 bg-ui-band/90 hover:bg-ui-hover text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => zoomBy(0.76)}
                aria-label="Zoom out"
                className="w-9 h-9 rounded-lg border border-slate-700/80 bg-ui-band/90 hover:bg-ui-hover text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={centerOnShip}
                aria-label="Center on ship"
                title="Center on ship"
                className="w-9 h-9 rounded-lg border border-slate-700/80 bg-ui-band/90 hover:bg-ui-hover text-sky-300 flex items-center justify-center cursor-pointer"
              >
                <LocateFixed className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={fitSector}
                aria-label="Fit full sector"
                title="Fit full sector"
                className="w-9 h-9 rounded-lg border border-slate-700/80 bg-ui-band/90 hover:bg-ui-hover text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right / Bottom Celestial Body, Home Base & Waypoint Panel */}
          <div className="w-full md:w-76 border-t md:border-t-0 md:border-l border-slate-800/90 bg-ui-header flex flex-col max-h-[42%] md:max-h-none shrink-0">
            {/* Home Base / Frontier Outpost Control Bar */}
            <div className="px-4 py-3 border-b border-slate-800/80 bg-ui-card/75 shrink-0">
              {isCurrentHomeSystem && homeBase ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-mono text-[10.5px] text-amber-300 tracking-wide">
                      <Home className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      HOME SYSTEM
                    </div>
                    {!editingStationName && (
                      <button
                        type="button"
                        onClick={() => {
                          setStationNameDraft(homeBase.stationName);
                          setEditingStationName(true);
                        }}
                        className="font-mono text-[10.5px] text-slate-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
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
                        aria-label="Outpost name"
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-md border border-slate-700 bg-ui-inset font-mono text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="submit"
                        aria-label="Save station name"
                        className="h-8 px-2.5 rounded-md bg-amber-400 hover:bg-amber-300 text-[#050811] font-mono text-xs font-semibold flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingStationName(false)}
                        className="h-8 px-2 rounded-md border border-slate-700 text-slate-400 hover:text-slate-200 text-xs cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-display text-sm font-semibold text-amber-200 truncate">
                        {homeBase.stationName}
                      </span>
                      {sector.planets[homeBase.planetIndex] && (
                        <span className="font-mono text-[10px] text-slate-400 truncate shrink-0">
                          {sector.planets[homeBase.planetIndex].name}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ) : (() => {
                const liveState = getLiveState();
                const claimed = getClaimedTerritoryAt(
                  liveState,
                  sector.gridX,
                  sector.gridY,
                );
                if (claimed) {
                  return (
                    <div className="space-y-1">
                      <div className="font-mono text-[11px] text-sky-300 flex items-center gap-1.5">
                        <Home className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        CLAIMED TERRITORY
                      </div>
                      <div className="font-display text-sm font-semibold text-sky-100 truncate">
                        {claimed.outpostName}
                      </div>
                    </div>
                  );
                }
                const check = canClaimTerritory(
                  liveState,
                  sector.gridX,
                  sector.gridY,
                );
                return confirmingRelocate ? (
                  <div className="space-y-2">
                    <div className="text-xs text-sky-200 leading-snug">
                      Claim <span className="font-semibold">{sector.name}</span>{' '}
                      for {formatCredits(check.quote.credits)} + refined materials?
                    </div>
                    <TerritoryClaimRequirements state={liveState} check={check} />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!check.allowed}
                        onClick={() => {
                          onClaimTerritory(sector.gridX, sector.gridY);
                          setConfirmingRelocate(false);
                        }}
                        className="flex-1 h-8 px-2.5 rounded-md bg-sky-400 hover:bg-sky-300 disabled:opacity-40 text-[#050811] font-display text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Confirm Claim
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingRelocate(false)}
                        className="h-8 px-2.5 rounded-md border border-slate-700 bg-ui-control hover:bg-ui-hover text-xs text-slate-300 cursor-pointer whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <TerritoryClaimRequirements state={liveState} check={check} />
                    <button
                      type="button"
                      disabled={!check.allowed}
                      onClick={() => setConfirmingRelocate(true)}
                      className="w-full h-9 px-3 rounded-lg border border-sky-500/45 bg-sky-950/25 hover:bg-sky-950/45 disabled:opacity-45 disabled:cursor-not-allowed text-sky-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Home className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      {check.allowed
                        ? `Claim Territory (${formatCredits(check.quote.credits)})`
                        : getClaimDisabledLabel(check.reason)}
                    </button>
                  </div>
                );
              })()}
            </div>

            {/* Active Waypoint Bar */}
            <div className="px-4 py-3 border-b border-slate-800/80 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                  <Navigation className="w-3.5 h-3.5 text-emerald-400" />
                  ACTIVE WAYPOINT
                </div>
                {activeWaypoint && (
                  <button
                    type="button"
                    onClick={() => onSetWaypoint(null)}
                    className="font-mono text-[11px] text-amber-300 hover:text-amber-200 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              {activeWaypoint ? (
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-emerald-300 truncate">
                    {activeWaypoint.label}
                  </span>
                  <span className="font-mono text-xs text-slate-300 tabular-nums shrink-0">
                    {liveDistanceText}
                  </span>
                </div>
              ) : (
                <div className="mt-1 text-xs text-slate-500">
                  Tap any body on the map or list below
                </div>
              )}
            </div>

            {/* Scrollable Celestial Manifest */}
            <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-1">
              {targetManifest.length === 0 ? (
                <div className="px-2 py-6 text-center text-xs text-slate-500">
                  Empty deep-space expanse — no major celestial bodies detected.
                </div>
              ) : (
                targetManifest.map((entry) => {
                  const isActive =
                    activeWaypoint?.targetKind === entry.kind &&
                    activeWaypoint?.targetId === entry.id;
                  return (
                    <button
                      key={`${entry.kind}-${entry.id}`}
                      type="button"
                      onClick={() => toggleTargetWaypoint(entry)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                        isActive
                          ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-100'
                          : 'border-transparent hover:border-slate-800 hover:bg-ui-control text-slate-200'
                      } ${entry.kind === 'MOON' ? 'pl-5' : ''}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`shrink-0 ${
                            entry.kind === 'OUTPOST' ||
                            entry.kind === 'PHENOMENON' ||
                            entry.kind === 'POI'
                              ? 'w-2.5 h-2.5 rounded-xs rotate-45'
                              : entry.kind === 'MOON'
                                ? 'w-2 h-2 rounded-full'
                                : 'w-2.5 h-2.5 rounded-full'
                          }`}
                          style={{ backgroundColor: entry.color }}
                        />
                        <div className="min-w-0">
                          <div className="font-mono text-xs truncate">
                            {entry.label}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {entry.sublabel}
                          </div>
                        </div>
                      </div>
                      <Crosshair
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isActive ? 'text-emerald-400' : 'text-slate-600'
                        }`}
                      />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
  );
};
