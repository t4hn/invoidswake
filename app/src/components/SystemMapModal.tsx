import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Home,
  LocateFixed,
  Lock,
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
import { SheetSnap } from './sectorChart/sectorChartTypes';
import { useBottomSheetDrag } from './sectorChart/useBottomSheetDrag';
import { renderSystemMapFrame } from './systemMap/systemMapCanvas';
import {
  canClaimTerritory,
  formatCredits,
  getClaimedTerritoryAt,
  getCurrentSector,
  getEngageableVoidgate,
  isFallenVoidgateSalvaged,
  isSectorClaimed,
  isVoidgateAwakened,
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
import {
  isWarpDriveUnlocked,
  WARP_DRIVE_UNLOCK_LEVEL,
} from '../simulation/progression';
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
  formatMoonCategory,
  formatPhenomenonKindName,
  formatPlanetCategory,
  formatRegionLabel,
  formatRoguePlanetCategory,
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
  onEngageVoidgate?: () => void;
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
}

interface TargetEntry {
  kind: WaypointTargetKind;
  id: string;
  label: string;
  sublabel: string;
  color: string;
}

const MIN_ZOOM = 0.0065;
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
  onEngageVoidgate,
  onEstablishColony,
  onUpgradeColony,
  onRenameColony,
  onSetColonySupplySettings,
  onDeliverManualColonySupply,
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
  const liveDistanceRef = useRef<HTMLSpanElement | null>(null);
  const [confirmingRelocate, setConfirmingRelocate] = useState<boolean>(false);
  const [editingStationName, setEditingStationName] = useState<boolean>(false);
  const [editingSectorName, setEditingSectorName] = useState<boolean>(false);
  const [sectorNameDraft, setSectorNameDraft] = useState<string>('');
  const [inspectedBody, setInspectedBody] =
    useState<InspectedCelestialTarget | null>(null);
  const [stationNameDraft, setStationNameDraft] = useState<string>('');
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('PEEK');
  const [sheetTab, setSheetTab] = useState<'INSPECTOR' | 'OBJECTS'>('INSPECTOR');
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 760,
  );
  const noopDismiss = useCallback(() => {}, []);

  const {
    snapHeights,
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
    onDismissLegend: noopDismiss,
  });

  useEffect(() => {
    if (!isOpen) return;
    const onResize = () => setViewportHeight(window.innerHeight);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [isOpen]);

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
    if (
      sector.voidgate &&
      initialState &&
      isVoidgateAwakened(initialState, sector.key)
    ) {
      list.push({
        kind: 'VOIDGATE',
        id: sector.voidgate.id,
        label: sector.voidgate.name,
        sublabel: 'Awakened Voidgate · Transit Relay',
        color: '#38BDF8',
      });
    }
    if (
      sector.fallenVoidgateWreck &&
      initialState &&
      !isFallenVoidgateSalvaged(initialState, sector.key)
    ) {
      list.push({
        kind: 'FALLEN_VOIDGATE',
        id: sector.fallenVoidgateWreck.id,
        label: sector.fallenVoidgateWreck.name,
        sublabel: 'Fallen Voidgate Wreck · Gate Core',
        color: '#A78BFA',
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
          sublabel: `${formatMoonCategory(moon.category)} · ${planet.name}`,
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
            ? poi.rogueCategory
              ? formatRoguePlanetCategory(poi.rogueCategory)
              : 'Rogue Planet'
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

  // Layered Escape handling: FULL -> PEEK -> Clear inspector -> Close System Map
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (sheetSnap === 'FULL') {
          setSheetSnap('PEEK');
        } else if (inspectedBody) {
          setInspectedBody(null);
          setSheetSnap('PEEK');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, sheetSnap, inspectedBody, onClose]);

  // Reset camera framing & inline editors whenever modal opens
  useEffect(() => {
    if (isOpen) {
      camRef.current.initialized = false;
      setConfirmingRelocate(false);
      setEditingStationName(false);
      setEditingSectorName(false);
      setInspectedBody(null);
      setSheetSnap('PEEK');
      setSheetTab('INSPECTOR');
      resetSheetDrag();
    }
  }, [isOpen, resetSheetDrag]);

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
            homeBase: state.homeBase,
            activeWaypoint: state.activeWaypoint,
            showBioSignatures: showBioRef.current,
            showPhenomena: showPhenRef.current,
          });

          // Update waypoint distance readout gently (~8Hz) via DOM ref to avoid modal re-renders
          hudTimer += dt;
          if (hudTimer >= 0.12) {
            hudTimer = 0;
            const distEl = liveDistanceRef.current;
            if (distEl) {
              if (resolvedWp) {
                const d = Math.hypot(
                  resolvedWp.pos.x - state.ship.x,
                  resolvedWp.pos.y - state.ship.y,
                );
                const text = formatDistance(d);
                if (distEl.textContent !== text) {
                  distEl.textContent = text;
                }
              } else if (distEl.textContent !== 'Calculating…') {
                distEl.textContent = 'Calculating…';
              }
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

    // Awakened Voidgate & Fallen Voidgate Wreck
    if (curSector.voidgate && isVoidgateAwakened(state, curSector.key)) {
      const gate = curSector.voidgate;
      const d = Math.hypot(toScreenX(gate.x) - tapX, toScreenY(gate.y) - tapY);
      if (d < Math.max(bestDist, 28)) {
        bestDist = d;
        bestTarget = {
          kind: 'VOIDGATE',
          id: gate.id,
          label: gate.name,
          sublabel: 'Awakened Voidgate · Transit Relay',
          color: '#38BDF8',
        };
      }
    }
    if (
      curSector.fallenVoidgateWreck &&
      !isFallenVoidgateSalvaged(state, curSector.key)
    ) {
      const wreck = curSector.fallenVoidgateWreck;
      const d = Math.hypot(toScreenX(wreck.x) - tapX, toScreenY(wreck.y) - tapY);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = {
          kind: 'FALLEN_VOIDGATE',
          id: wreck.id,
          label: wreck.name,
          sublabel: 'Fallen Voidgate Wreck · Gate Core',
          color: '#A78BFA',
        };
      }
    }

    if (bestTarget) {
      if (
        bestTarget.kind === 'VOIDGATE' &&
        onEngageVoidgate &&
        getEngageableVoidgate(state) !== null
      ) {
        onEngageVoidgate();
        return;
      }
      if (
        bestTarget.kind === 'PLANET' ||
        bestTarget.kind === 'STAR' ||
        bestTarget.kind === 'MOON'
      ) {
        setInspectedBody({ kind: bestTarget.kind, id: bestTarget.id });
        setSheetTab('INSPECTOR');
        setSheetSnap((prev) => (prev === 'FULL' ? 'FULL' : 'HALF'));
      } else {
        setInspectedBody(null);
        toggleTargetWaypoint(bestTarget);
      }
    } else {
      setInspectedBody(null);
      setSheetSnap('PEEK');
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

  const inspectedEntry = inspectedBody
    ? targetManifest.find(
        (e) => e.kind === inspectedBody.kind && e.id === inspectedBody.id,
      ) ?? null
    : null;

  const handleCycleSnapButton = () => {
    setSheetSnap((prev) => (prev === 'PEEK' ? 'HALF' : 'PEEK'));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Local System Map"
      className="fixed inset-0 z-40 overflow-hidden bg-ui-inset text-slate-100 select-none"
    >
      {/* Layer 0: Full-Viewport Live Interactive Schematic Canvas */}
      <div ref={canvasWrapRef} className="fixed inset-0 w-full h-full">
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
      </div>

      {/* Layer 1: Compact Floating Translucent Top Header Bar */}
      <header className="fixed top-0 inset-x-0 z-30 h-14 px-3.5 sm:px-5 flex items-center justify-between gap-3 bg-ui-base/82 backdrop-blur-md border-b border-slate-800/80">
        <div className="min-w-0 flex flex-col justify-center">
          <div className="flex items-center gap-1.5 min-w-0">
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
                className="inline-flex items-center gap-1"
              >
                <input
                  type="text"
                  value={sectorNameDraft}
                  onChange={(e) => setSectorNameDraft(e.target.value)}
                  maxLength={28}
                  aria-label="System name"
                  className="h-7 w-40 sm:w-52 px-2 rounded-md border border-slate-700 bg-ui-inset font-mono text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  aria-label="Save system name"
                  className="h-7 px-2 rounded-md bg-sky-400 hover:bg-sky-300 text-[#050811] flex items-center justify-center cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingSectorName(false)}
                  aria-label="Cancel system rename"
                  className="h-7 px-2 rounded-md border border-slate-700 text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <>
                <h2 className="font-display text-sm sm:text-base font-semibold tracking-tight text-slate-50 leading-tight truncate">
                  {sector.name}
                </h2>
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
                      className="p-1 rounded-md border border-slate-700/80 bg-ui-control/80 hover:bg-ui-hover text-sky-300 hover:text-sky-200 cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                <span
                  className="hidden sm:inline-flex items-center px-1.5 py-[1px] rounded border font-mono text-[9.5px] font-medium uppercase tracking-wider shrink-0"
                  style={{
                    borderColor: `${getArchetypeAccentColor(sector.archetype)}55`,
                    backgroundColor: `${getArchetypeAccentColor(sector.archetype)}18`,
                    color: getArchetypeAccentColor(sector.archetype),
                  }}
                >
                  {formatArchetypeLabel(sector.archetype)}
                </span>
                {!isWarpDriveUnlocked(getLiveState().progression) && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded border border-amber-500/50 bg-amber-500/15 font-mono text-[9.5px] font-medium uppercase tracking-wider text-amber-300 shrink-0 whitespace-nowrap">
                    <Lock className="w-2.5 h-2.5 shrink-0" />
                    WARP DRIVE OFFLINE (LVL {WARP_DRIVE_UNLOCK_LEVEL})
                  </span>
                )}
              </>
            )}
          </div>
          <p className="font-mono text-[10px] sm:text-[11px] text-slate-400 tabular-nums leading-tight mt-0.5 truncate">
            System Map · ({sector.gridX}, {sector.gridY}) ·{' '}
            {formatRegionLabel(sector.regionKind)} ·{' '}
            {formatSectorKindLabel(sector)}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close System Map"
          className="w-10 h-10 rounded-lg border border-slate-700/80 bg-ui-card/90 hover:bg-ui-hover flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Layer 2: Floating Map Action Controls (tracks sheet top edge in PEEK & HALF) */}
      <div
        className={`fixed right-3 z-20 flex flex-col gap-1.5 ${
          isSheetDragging ? '' : 'transition-all duration-200'
        } ${
          hideFloatingControls
            ? 'opacity-0 pointer-events-none'
            : 'opacity-100 pointer-events-auto'
        }`}
        style={{ bottom: `${floatingBottomOffset}px` }}
      >
        <button
          type="button"
          onClick={() => zoomBy(1.3)}
          aria-label="Zoom in"
          className="w-9 h-9 rounded-lg border border-slate-700/80 bg-ui-band/90 hover:bg-ui-hover backdrop-blur-md text-slate-200 flex items-center justify-center cursor-pointer shadow-md"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => zoomBy(0.76)}
          aria-label="Zoom out"
          className="w-9 h-9 rounded-lg border border-slate-700/80 bg-ui-band/90 hover:bg-ui-hover backdrop-blur-md text-slate-200 flex items-center justify-center cursor-pointer shadow-md"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={centerOnShip}
          aria-label="Center on ship"
          title="Center on ship"
          className="w-9 h-9 rounded-lg border border-slate-700/80 bg-ui-band/90 hover:bg-ui-hover backdrop-blur-md text-sky-300 flex items-center justify-center cursor-pointer shadow-md"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={fitSector}
          aria-label="Fit full sector"
          title="Fit full sector"
          className="w-9 h-9 rounded-lg border border-slate-700/80 bg-ui-band/90 hover:bg-ui-hover backdrop-blur-md text-slate-200 flex items-center justify-center cursor-pointer shadow-md"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      {/* Layer 3: Raisable 3-Snap Bottom Sheet Drawer (matches Star Chart) */}
      <div className="fixed inset-x-0 bottom-0 z-25 pointer-events-none flex justify-center">
        <section
          aria-label="System inspector and objects drawer"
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
            <div className="flex justify-center">
              <div className="w-10 h-1 rounded-full bg-slate-600/80" />
            </div>

            <div className="flex items-center justify-between gap-3 min-w-0">
              <div className="min-w-0 flex-1">
                {inspectedEntry ? (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: inspectedEntry.color }}
                      />
                      <h3 className="font-display text-sm sm:text-base font-semibold text-slate-50 leading-tight truncate">
                        {inspectedEntry.label}
                      </h3>
                    </div>
                    <div className="font-mono text-[10.5px] text-slate-400 leading-tight mt-0.5 truncate">
                      {inspectedEntry.sublabel}
                    </div>
                  </>
                ) : activeWaypoint ? (
                  <>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Navigation className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <h3 className="font-display text-sm sm:text-base font-semibold text-emerald-300 leading-tight truncate">
                        {activeWaypoint.label}
                      </h3>
                    </div>
                    <div className="font-mono text-[10.5px] text-slate-400 tabular-nums leading-tight mt-0.5 truncate">
                      Active Waypoint ·{' '}
                      <span ref={liveDistanceRef}>Calculating…</span>
                    </div>
                  </>
                ) : (
                  <>
                    <h3 className="font-display text-sm sm:text-base font-semibold text-slate-50 leading-tight truncate">
                      {isCurrentHomeSystem && homeBase
                        ? homeBase.stationName
                        : sector.name}
                    </h3>
                    <div className="font-mono text-[10.5px] text-slate-400 leading-tight mt-0.5 truncate">
                      {isCurrentHomeSystem ? 'Home System · ' : ''}
                      {targetManifest.length}{' '}
                      {targetManifest.length === 1 ? 'object' : 'objects'} · Tap
                      to inspect
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeWaypoint && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSetWaypoint(null);
                    }}
                    className="h-9 px-2.5 rounded-lg border border-amber-500/40 bg-amber-950/35 hover:bg-amber-950/60 font-mono text-[10.5px] text-amber-200 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    Clear WP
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
                      ? 'Expand system drawer'
                      : 'Collapse system drawer'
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

          {/* Drawer Tabs: Inspector | Objects */}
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
              Inspector
            </button>
            <button
              type="button"
              tabIndex={sheetSnap === 'PEEK' ? -1 : 0}
              onClick={() => {
                setSheetTab('OBJECTS');
                if (sheetSnap === 'PEEK') setSheetSnap('HALF');
              }}
              className={`h-full px-3 font-display text-xs font-medium transition-colors cursor-pointer border-b-2 flex items-center justify-center gap-1.5 whitespace-nowrap ${
                sheetTab === 'OBJECTS'
                  ? 'border-amber-400 text-amber-200 bg-[#141724]/70'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Objects</span>
              <span className="font-mono text-[10.5px] opacity-80 tabular-nums">
                ({targetManifest.length})
              </span>
            </button>
          </div>

          {/* Scrollable Sheet Body */}
          <div
            aria-hidden={sheetSnap === 'PEEK' && !isSheetDragging}
            style={{ maxHeight: `${scrollableBodyMaxHeight}px` }}
            className="overflow-y-auto overscroll-contain touch-pan-y"
          >
            {sheetTab === 'INSPECTOR' ? (
              <div className="divide-y divide-slate-800/80">
                {inspectedBody ? (
                  <CelestialInspectorCard
                    embedded
                    target={inspectedBody}
                    state={getLiveState()}
                    canRename={
                      Boolean(onRenameBody) &&
                      isSectorClaimed(
                        getLiveState(),
                        sector.gridX,
                        sector.gridY,
                      )
                    }
                    onSetWaypoint={onSetWaypoint}
                    onTriggerScan={onTriggerScan}
                    onRenameBody={(bodyId, newName) => {
                      onRenameBody?.(
                        sector.gridX,
                        sector.gridY,
                        bodyId,
                        newName,
                      );
                    }}
                    onSelectBody={(next) => {
                      setInspectedBody(next);
                      setSheetSnap((prev) => (prev === 'FULL' ? 'FULL' : 'HALF'));
                    }}
                    onEstablishColony={onEstablishColony}
                    onUpgradeColony={onUpgradeColony}
                    onRenameColony={onRenameColony}
                    onSetColonySupplySettings={onSetColonySupplySettings}
                    onDeliverManualColonySupply={onDeliverManualColonySupply}
                    onClose={() => {
                      setInspectedBody(null);
                      setSheetSnap('PEEK');
                    }}
                  />
                ) : (
                  <div className="px-4 py-4 text-center text-xs text-slate-400">
                    Tap any planet, moon, or star on the map — or pick one from
                    the <span className="text-slate-200 font-medium">Objects</span>{' '}
                    tab — to view full telemetry and resource deposits.
                  </div>
                )}

                {/* Home Base / Claim Territory Control Strip */}
                <div className="px-4 py-3 bg-ui-card/45">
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
                  ) : (
                    (() => {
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
                            for {formatCredits(check.quote.credits)} + refined
                            materials?
                          </div>
                          <TerritoryClaimRequirements
                            state={liveState}
                            check={check}
                          />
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
                          <TerritoryClaimRequirements
                            state={liveState}
                            check={check}
                          />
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
                    })()
                  )}
                </div>
              </div>
            ) : (
              <div className="px-3 py-2.5 space-y-1">
                {targetManifest.length === 0 ? (
                  <div className="px-2 py-6 text-center text-xs text-slate-500">
                    Empty deep-space expanse — no major celestial bodies
                    detected.
                  </div>
                ) : (
                  targetManifest.map((entry) => {
                    const isWaypoint =
                      activeWaypoint?.targetKind === entry.kind &&
                      activeWaypoint?.targetId === entry.id;
                    const isInspectable =
                      entry.kind === 'PLANET' ||
                      entry.kind === 'STAR' ||
                      entry.kind === 'MOON';
                    const isInspected =
                      isInspectable &&
                      inspectedBody?.kind === entry.kind &&
                      inspectedBody?.id === entry.id;

                    return (
                      <div
                        key={`${entry.kind}-${entry.id}`}
                        className={`w-full rounded-lg border transition-colors flex items-center justify-between gap-1 ${
                          isWaypoint
                            ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-100'
                            : isInspected
                              ? 'border-sky-500/50 bg-sky-950/35 text-sky-100'
                              : 'border-transparent hover:border-slate-800 hover:bg-ui-control text-slate-200'
                        } ${entry.kind === 'MOON' ? 'pl-3' : ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (isInspectable) {
                              setInspectedBody({
                                kind: entry.kind as 'STAR' | 'PLANET' | 'MOON',
                                id: entry.id,
                              });
                              setSheetTab('INSPECTOR');
                              setSheetSnap((prev) =>
                                prev === 'FULL' ? 'FULL' : 'HALF',
                              );
                            } else {
                              toggleTargetWaypoint(entry);
                            }
                          }}
                          className="flex-1 min-w-0 text-left px-2.5 py-2 flex items-center gap-2 cursor-pointer"
                        >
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
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleTargetWaypoint(entry)}
                          aria-label={
                            isWaypoint
                              ? `Clear waypoint for ${entry.label}`
                              : `Set waypoint to ${entry.label}`
                          }
                          className={`mr-1.5 w-8 h-8 rounded-md flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                            isWaypoint
                              ? 'text-emerald-300 bg-emerald-500/15'
                              : 'text-slate-500 hover:text-slate-200 hover:bg-slate-800/70'
                          }`}
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
