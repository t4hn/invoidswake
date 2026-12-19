import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Home,
  Info,
  Minus,
  Navigation,
  Pencil,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { UniverseState } from '../types/universe';
import { renderSectorChartCanvas } from './sectorChart/sectorChartCanvas';
import { getDiscoveryState } from '../simulation/engine';
import {
  axialToHexPlane,
  hexDistance,
  hexPlaneToAxial,
  SQRT3,
} from '../simulation/hexMath';
import {
  formatBioSpeciesHabitat,
  formatBioSpeciesName,
  formatPhenomenonKindName,
  formatPhenomenonSubtitle,
  formatRegionLabel,
  formatSectorKindLabel,
  formatStarClassification,
  formatTagLabel,
  getBioSpeciesAccentColor,
  getPhenomenonAccentColor,
  sectorKey,
} from '../simulation/worldGen';

export interface SectorChartModalProps {
  isOpen: boolean;
  suppressEscape?: boolean;
  state: UniverseState;
  onClose: () => void;
  onToggleBookmark: (gridX: number, gridY: number) => void;
  onSetHomeBase: (gridX: number, gridY: number, stationName?: string) => void;
  onRenameHomeBase: (stationName: string) => void;
  onPlotRoute: (gridX: number, gridY: number, label?: string) => void;
  onClearRoute: () => void;
}

const BASE_HEX_RADIUS = 22;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 2.6;
const PAN_DURATION_MS = 320;
const TOP_HEADER_HEIGHT = 56;
const PEEK_HEIGHT = 68;
const TAB_BAR_HEIGHT = 42;

type SheetSnap = 'PEEK' | 'HALF' | 'FULL';
type SheetTab = 'INSPECTOR' | 'BOOKMARKS';

interface CameraState {
  /** Unbounded unit-radius hex-plane coordinate at the center of the chart canvas. */
  cx: number;
  cy: number;
  zoom: number;
}

interface NotableDiscovery {
  key: string;
  gridX: number;
  gridY: number;
  title: string;
  category: string;
  accentColor: string;
  priority: number;
}

interface PanAnimation {
  rafId: number;
  startTime: number;
  fromCx: number;
  fromCy: number;
  fromZoom: number;
  toCx: number;
  toCy: number;
  toZoom: number;
}

interface SnapHeights {
  peek: number;
  half: number;
  full: number;
}

function positiveMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function computeSnapHeights(viewportHeight: number): SnapHeights {
  const vh = Math.max(360, viewportHeight);
  const full = Math.max(
    PEEK_HEIGHT + 160,
    Math.min(Math.round(vh * 0.82), vh - TOP_HEADER_HEIGHT - 16),
  );
  const idealHalf = Math.round(vh * 0.44);
  const half = Math.max(
    Math.min(280, full - 56),
    Math.min(idealHalf, full - 64),
  );
  return { peek: PEEK_HEIGHT, half, full };
}

export const SectorChartModal: React.FC<SectorChartModalProps> = ({
  isOpen,
  suppressEscape = false,
  state,
  onClose,
  onToggleBookmark,
  onSetHomeBase,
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
  const [zoomPercent, setZoomPercent] = useState<number>(115);
  const [confirmingRelocate, setConfirmingRelocate] = useState<boolean>(false);
  const [editingStationName, setEditingStationName] = useState<boolean>(false);
  const [stationNameDraft, setStationNameDraft] = useState<string>('');
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 760,
  );
  const [dragVisibleHeight, setDragVisibleHeight] = useState<number | null>(
    null,
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: typeof window !== 'undefined' ? window.innerHeight : 760,
  });

  const snapHeights = useMemo(
    () => computeSnapHeights(viewportHeight),
    [viewportHeight],
  );
  const snapHeightsRef = useRef<SnapHeights>(snapHeights);
  snapHeightsRef.current = snapHeights;

  const initialPlane = axialToHexPlane(state.currentGridX, state.currentGridY);
  const cameraRef = useRef<CameraState>({
    cx: initialPlane.x,
    cy: initialPlane.y,
    zoom: 1.15,
  });

  const panAnimRef = useRef<PanAnimation | null>(null);

  // Active pointers for smooth touch drag-to-pan and two-finger pinch-to-zoom on map canvas
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    isDragging: boolean;
    startX: number;
    startY: number;
    lastMidX: number;
    lastMidY: number;
    lastPinchDist: number;
    movedDistance: number;
  }>({
    isDragging: false,
    startX: 0,
    startY: 0,
    lastMidX: 0,
    lastMidY: 0,
    lastPinchDist: 0,
    movedDistance: 0,
  });

  // Pointer drag state for bottom sheet drawer handle / peek bar
  const sheetDragRef = useRef<{
    active: boolean;
    pointerId: number;
    startY: number;
    startHeight: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    movedDistance: number;
  }>({
    active: false,
    pointerId: -1,
    startY: 0,
    startHeight: PEEK_HEIGHT,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
    movedDistance: 0,
  });

  const cancelPanAnimation = useCallback(() => {
    if (panAnimRef.current !== null) {
      window.cancelAnimationFrame(panAnimRef.current.rafId);
      panAnimRef.current = null;
    }
  }, []);

  const clampCamera = useCallback((cam: CameraState): CameraState => {
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom));
    return { cx: cam.cx, cy: cam.cy, zoom };
  }, []);

  /** Computes the vertical camera offset in hex-plane units so a target hex centers in the visible map window above the sheet. */
  const getFramingVerticalOffsetPlane = useCallback(
    (framingSnap: SheetSnap, targetZoom: number): number => {
      const { height } = sizeRef.current;
      const snaps = snapHeightsRef.current;
      const occludedBottom =
        framingSnap === 'HALF'
          ? snaps.half
          : framingSnap === 'PEEK'
            ? snaps.peek
            : snaps.half;
      const visibleTop = TOP_HEADER_HEIGHT;
      const visibleBottom = Math.max(visibleTop + 80, height - occludedBottom);
      const desiredScreenY = (visibleTop + visibleBottom) * 0.5;
      const halfH = height * 0.5;
      const targetHexR = BASE_HEX_RADIUS * targetZoom;
      return (halfH - desiredScreenY) / targetHexR;
    },
    [],
  );

  const drawChart = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = sizeRef.current;
    const { cx, cy, zoom } = cameraRef.current;
    renderSectorChartCanvas({
      ctx,
      width,
      height,
      cx,
      cy,
      zoom,
      state,
      selectedCoords,
    });
  }, [selectedCoords, state]);

  const drawChartRef = useRef(drawChart);
  drawChartRef.current = drawChart;

  /** Smoothly pans & centers the Star Chart camera onto axial hex (gridX, gridY) with optional vertical offset for the bottom sheet. */
  const panToSector = useCallback(
    (
      gridX: number,
      gridY: number,
      options?: { minZoom?: number; framingSnap?: SheetSnap },
    ) => {
      cancelPanAnimation();
      setSelectedCoords({ x: gridX, y: gridY });

      const from = cameraRef.current;
      const targetPlane = axialToHexPlane(gridX, gridY);
      const minZoom = options?.minZoom;
      const framingSnap = options?.framingSnap ?? 'PEEK';

      const toZoom = Math.max(
        MIN_ZOOM,
        Math.min(
          MAX_ZOOM,
          minZoom !== undefined ? Math.max(from.zoom, minZoom) : from.zoom,
        ),
      );
      const verticalOffset = getFramingVerticalOffsetPlane(framingSnap, toZoom);
      const toCx = targetPlane.x;
      const toCy = targetPlane.y + verticalOffset;

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      // Snap immediately if already centered closely or reduced motion is preferred
      if (
        prefersReducedMotion ||
        (Math.hypot(toCx - from.cx, toCy - from.cy) < 0.04 &&
          Math.abs(toZoom - from.zoom) < 0.01)
      ) {
        cameraRef.current = { cx: toCx, cy: toCy, zoom: toZoom };
        setZoomPercent(Math.round(toZoom * 100));
        drawChartRef.current();
        return;
      }

      const startTime = performance.now();
      const stepFrame = (now: number) => {
        const t = Math.min(1, (now - startTime) / PAN_DURATION_MS);
        const ease = 1 - Math.pow(1 - t, 3);

        cameraRef.current = {
          cx: from.cx + (toCx - from.cx) * ease,
          cy: from.cy + (toCy - from.cy) * ease,
          zoom: from.zoom + (toZoom - from.zoom) * ease,
        };
        drawChartRef.current();

        if (t < 1) {
          panAnimRef.current = {
            rafId: window.requestAnimationFrame(stepFrame),
            startTime,
            fromCx: from.cx,
            fromCy: from.cy,
            fromZoom: from.zoom,
            toCx,
            toCy,
            toZoom,
          };
        } else {
          panAnimRef.current = null;
          setZoomPercent(Math.round(cameraRef.current.zoom * 100));
        }
      };

      panAnimRef.current = {
        rafId: window.requestAnimationFrame(stepFrame),
        startTime,
        fromCx: from.cx,
        fromCy: from.cy,
        fromZoom: from.zoom,
        toCx,
        toCy,
        toZoom,
      };
    },
    [cancelPanAnimation, getFramingVerticalOffsetPlane],
  );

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

  const adjustZoom = useCallback(
    (factor: number) => {
      cancelPanAnimation();
      cameraRef.current = clampCamera({
        ...cameraRef.current,
        zoom: cameraRef.current.zoom * factor,
      });
      setZoomPercent(Math.round(cameraRef.current.zoom * 100));
      drawChart();
    },
    [cancelPanAnimation, clampCamera, drawChart],
  );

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
    setConfirmingRelocate(false);
    setEditingStationName(false);
    setDragVisibleHeight(null);

    const shipPlane = axialToHexPlane(state.currentGridX, state.currentGridY);
    const openZoom = 1.15;
    cameraRef.current = {
      cx: shipPlane.x,
      cy: shipPlane.y + getFramingVerticalOffsetPlane('PEEK', openZoom),
      zoom: openZoom,
    };
    setZoomPercent(115);
    return () => cancelPanAnimation();
  }, [
    isOpen,
    state.currentGridX,
    state.currentGridY,
    state.globalSeed,
    cancelPanAnimation,
    getFramingVerticalOffsetPlane,
  ]);

  useEffect(() => {
    setConfirmingRelocate(false);
    setEditingStationName(false);
  }, [selectedCoords.x, selectedCoords.y]);

  // Canvas resize observer & redraw (deferred to rAF to prevent ResizeObserver loop errors)
  useEffect(() => {
    if (!isOpen) return;
    const container = viewportRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let rafId: number | null = null;

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const pixelW = Math.round(width * dpr);
      const pixelH = Math.round(height * dpr);

      sizeRef.current = { width, height };
      setViewportHeight((prev) => (prev === height ? prev : height));

      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      drawChartRef.current();
    };

    const scheduleSync = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncSize();
      });
    };

    syncSize();
    const observer = new ResizeObserver(scheduleSync);
    observer.observe(container);
    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      observer.disconnect();
    };
  }, [isOpen]);

  // Redraw whenever selection or state updates
  useEffect(() => {
    if (isOpen) drawChart();
  }, [isOpen, drawChart]);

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

  // Automatically derive notable discoveries (sighted spaceborne life, exotic remnants, trinary stars, rogue worlds)
  const notableDiscoveries = useMemo<NotableDiscovery[]>(() => {
    const items: NotableDiscovery[] = [];
    for (const [key, disc] of Object.entries(state.discovery)) {
      const sector = state.sectors[key];
      if (!sector) continue;

      if (disc === 'VISITED') {
        if (sector.sightedPhenomena.length > 0) {
          for (const phenKind of sector.sightedPhenomena) {
            items.push({
              key: `${key}::phen::${phenKind}`,
              gridX: sector.gridX,
              gridY: sector.gridY,
              title: formatPhenomenonKindName(phenKind),
              category: `${sector.name} · Cosmic Phenomenon`,
              accentColor: getPhenomenonAccentColor(phenKind),
              priority: 0,
            });
          }
        }

        if (sector.sightedSpecies.length > 0) {
          for (const species of sector.sightedSpecies) {
            items.push({
              key: `${key}::bio::${species}`,
              gridX: sector.gridX,
              gridY: sector.gridY,
              title: formatBioSpeciesName(species),
              category: `${sector.name} · Spaceborne Life`,
              accentColor: getBioSpeciesAccentColor(species),
              priority: 0,
            });
          }
        }

        const primary = sector.stars[0];
        if (sector.kind === 'EXOTIC_SYSTEM' && primary) {
          if (primary.objectKind === 'BLACK_HOLE') {
            items.push({
              key,
              gridX: sector.gridX,
              gridY: sector.gridY,
              title: sector.name,
              category: 'Black Hole',
              accentColor: '#F59E0B',
              priority: 1,
            });
          } else if (primary.objectKind === 'NEUTRON_STAR') {
            items.push({
              key,
              gridX: sector.gridX,
              gridY: sector.gridY,
              title: sector.name,
              category: 'Neutron Star',
              accentColor: '#22D3EE',
              priority: 2,
            });
          } else if (primary.objectKind === 'WHITE_DWARF') {
            items.push({
              key,
              gridX: sector.gridX,
              gridY: sector.gridY,
              title: sector.name,
              category: 'White Dwarf',
              accentColor: '#BAE6FD',
              priority: 3,
            });
          }
        } else if (sector.kind === 'TRINARY_STAR') {
          items.push({
            key,
            gridX: sector.gridX,
            gridY: sector.gridY,
            title: sector.name,
            category: 'Trinary System',
            accentColor: '#FCD34D',
            priority: 5,
          });
        } else if (sector.pois.some((poi) => poi.kind === 'ROGUE_PLANET')) {
          items.push({
            key,
            gridX: sector.gridX,
            gridY: sector.gridY,
            title: sector.name,
            category: 'Rogue World',
            accentColor: '#A78BFA',
            priority: 6,
          });
        }
      } else if (disc === 'SCANNED' && sector.kind === 'EXOTIC_SYSTEM') {
        items.push({
          key,
          gridX: sector.gridX,
          gridY: sector.gridY,
          title: 'Exotic Signature',
          category: 'Scanned Signal',
          accentColor: '#FBBF24',
          priority: 4,
        });
      }
    }

    items.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      const distA = hexDistance(
        a.gridX,
        a.gridY,
        state.currentGridX,
        state.currentGridY,
      );
      const distB = hexDistance(
        b.gridX,
        b.gridY,
        state.currentGridX,
        state.currentGridY,
      );
      return distA - distB;
    });
    return items;
  }, [state.discovery, state.sectors, state.currentGridX, state.currentGridY]);

  const pinnedBookmarks = useMemo(() => {
    return Object.values(state.bookmarks).sort(
      (a, b) => b.createdAt - a.createdAt,
    );
  }, [state.bookmarks]);

  if (!isOpen) return null;

  const targetSnapHeight =
    sheetSnap === 'FULL'
      ? snapHeights.full
      : sheetSnap === 'HALF'
        ? snapHeights.half
        : snapHeights.peek;
  const currentVisibleHeight = dragVisibleHeight ?? targetSnapHeight;
  const sheetTranslateY = Math.max(0, snapHeights.full - currentVisibleHeight);
  const isSheetDragging = dragVisibleHeight !== null;

  // Float action controls cleanly above the bottom sheet during PEEK/HALF; fade out smoothly in FULL
  const floatingBottomOffset =
    Math.min(currentVisibleHeight, snapHeights.half) + 12;
  const hideFloatingControls = currentVisibleHeight > snapHeights.half + 44;

  // Pointer handlers for touch drag-to-pan, pinch-to-zoom, and tap-to-select on map canvas
  const handleCanvasPointerDown = (
    e: React.PointerEvent<HTMLCanvasElement>,
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelPanAnimation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    pointersRef.current.set(e.pointerId, { x: lx, y: ly });
    const pts = Array.from(pointersRef.current.values());

    if (pts.length === 1) {
      gestureRef.current = {
        isDragging: true,
        startX: lx,
        startY: ly,
        lastMidX: lx,
        lastMidY: ly,
        lastPinchDist: 0,
        movedDistance: 0,
      };
    } else if (pts.length === 2) {
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      gestureRef.current.lastMidX = midX;
      gestureRef.current.lastMidY = midY;
      gestureRef.current.lastPinchDist = dist;
      gestureRef.current.movedDistance = 999;
    }
  };

  const handleCanvasPointerMove = (
    e: React.PointerEvent<HTMLCanvasElement>,
  ) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    pointersRef.current.set(e.pointerId, { x: lx, y: ly });

    const pts = Array.from(pointersRef.current.values());
    const { width, height } = sizeRef.current;

    if (pts.length === 1 && gestureRef.current.isDragging) {
      const dx = lx - gestureRef.current.lastMidX;
      const dy = ly - gestureRef.current.lastMidY;
      gestureRef.current.lastMidX = lx;
      gestureRef.current.lastMidY = ly;
      gestureRef.current.movedDistance += Math.hypot(dx, dy);

      const hexR = BASE_HEX_RADIUS * cameraRef.current.zoom;
      cameraRef.current = clampCamera({
        ...cameraRef.current,
        cx: cameraRef.current.cx - dx / hexR,
        cy: cameraRef.current.cy - dy / hexR,
      });
      drawChart();
    } else if (pts.length >= 2) {
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);

      const oldCam = cameraRef.current;
      const oldHexR = BASE_HEX_RADIUS * oldCam.zoom;
      const scaleRatio =
        gestureRef.current.lastPinchDist > 8
          ? dist / gestureRef.current.lastPinchDist
          : 1;
      const nextZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, oldCam.zoom * scaleRatio),
      );
      const nextHexR = BASE_HEX_RADIUS * nextZoom;

      const planeAtMidX =
        oldCam.cx + (gestureRef.current.lastMidX - width * 0.5) / oldHexR;
      const planeAtMidY =
        oldCam.cy + (gestureRef.current.lastMidY - height * 0.5) / oldHexR;

      cameraRef.current = clampCamera({
        cx: planeAtMidX - (midX - width * 0.5) / nextHexR,
        cy: planeAtMidY - (midY - height * 0.5) / nextHexR,
        zoom: nextZoom,
      });

      gestureRef.current.lastMidX = midX;
      gestureRef.current.lastMidY = midY;
      gestureRef.current.lastPinchDist = dist;
      setZoomPercent(Math.round(cameraRef.current.zoom * 100));
      drawChart();
    }
  };

  const handleCanvasPointerUpOrCancel = (
    e: React.PointerEvent<HTMLCanvasElement>,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    const wasTap =
      pointersRef.current.size === 1 && gestureRef.current.movedDistance < 8;

    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (wasTap && e.type === 'pointerup') {
      setLegendOpen(false);
      const { width, height } = sizeRef.current;
      const { cx, cy, zoom } = cameraRef.current;
      const hexR = BASE_HEX_RADIUS * zoom;
      const planeX = cx + (lx - width * 0.5) / hexR;
      const planeY = cy + (ly - height * 0.5) / hexR;
      const { q, r } = hexPlaneToAxial(planeX, planeY);
      const tappedDisc = getDiscoveryState(state.discovery, q, r);

      if (tappedDisc === 'VISITED' || tappedDisc === 'SCANNED') {
        setSheetTab('INSPECTOR');
        setSheetSnap('HALF');
        panToSector(q, r, { framingSnap: 'HALF' });
      } else {
        setSelectedCoords({ x: q, y: r });
        setSheetTab('INSPECTOR');
        setSheetSnap('PEEK');
      }
    }

    const remaining = Array.from(pointersRef.current.values());
    if (remaining.length === 1) {
      gestureRef.current.lastMidX = remaining[0].x;
      gestureRef.current.lastMidY = remaining[0].y;
    } else if (remaining.length === 0) {
      gestureRef.current.isDragging = false;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    cancelPanAnimation();
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    const { width, height } = sizeRef.current;

    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const oldCam = cameraRef.current;
    const oldHexR = BASE_HEX_RADIUS * oldCam.zoom;
    const nextZoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, oldCam.zoom * factor),
    );
    const nextHexR = BASE_HEX_RADIUS * nextZoom;

    const planeX = oldCam.cx + (lx - width * 0.5) / oldHexR;
    const planeY = oldCam.cy + (ly - height * 0.5) / oldHexR;

    cameraRef.current = clampCamera({
      cx: planeX - (lx - width * 0.5) / nextHexR,
      cy: planeY - (ly - height * 0.5) / nextHexR,
      zoom: nextZoom,
    });
    setZoomPercent(Math.round(cameraRef.current.zoom * 100));
    drawChart();
  };

  // Bottom sheet handle / peek header touch-and-mouse drag handlers
  const handleSheetDragPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Let clicks on interactive buttons inside the peek header pass through untouched
    if ((e.target as HTMLElement).closest('button, input, a')) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    sheetDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: currentVisibleHeight,
      lastY: e.clientY,
      lastTime: performance.now(),
      velocityY: 0,
      movedDistance: 0,
    };
    setDragVisibleHeight(currentVisibleHeight);
  };

  const handleSheetDragPointerMove = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    const drag = sheetDragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;

    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    const dySinceLast = e.clientY - drag.lastY;
    drag.velocityY = dySinceLast / dt; // positive = dragging downward
    drag.lastY = e.clientY;
    drag.lastTime = now;
    drag.movedDistance = Math.max(
      drag.movedDistance,
      Math.abs(e.clientY - drag.startY),
    );

    const deltaUp = drag.startY - e.clientY;
    const nextHeight = Math.max(
      snapHeights.peek,
      Math.min(snapHeights.full, drag.startHeight + deltaUp),
    );
    setDragVisibleHeight(nextHeight);
  };

  const handleSheetDragPointerUpOrCancel = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    const drag = sheetDragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;

    drag.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const wasTap = drag.movedDistance < 6 && e.type === 'pointerup';
    const settledHeight = Math.max(
      snapHeights.peek,
      Math.min(snapHeights.full, drag.startHeight + (drag.startY - e.clientY)),
    );
    setDragVisibleHeight(null);

    if (wasTap) {
      setLegendOpen(false);
      if (sheetSnap === 'PEEK') {
        setSheetSnap('HALF');
      } else if (sheetSnap === 'HALF') {
        setSheetSnap('FULL');
      } else {
        setSheetSnap('HALF');
      }
      return;
    }

    // Flick velocity & midpoint snap evaluation
    const v = drag.velocityY; // positive = downward flick, negative = upward flick
    let nextSnap: SheetSnap;
    if (v > 0.55) {
      nextSnap = settledHeight > snapHeights.half + 24 ? 'HALF' : 'PEEK';
    } else if (v < -0.55) {
      nextSnap = settledHeight < snapHeights.half - 24 ? 'HALF' : 'FULL';
    } else {
      const projected = settledHeight - v * 110;
      const distPeek = Math.abs(projected - snapHeights.peek);
      const distHalf = Math.abs(projected - snapHeights.half);
      const distFull = Math.abs(projected - snapHeights.full);
      if (distPeek <= distHalf && distPeek <= distFull) {
        nextSnap = 'PEEK';
      } else if (distFull <= distHalf) {
        nextSnap = 'FULL';
      } else {
        nextSnap = 'HALF';
      }
    }

    if (nextSnap !== 'PEEK') {
      setLegendOpen(false);
    }
    setSheetSnap(nextSnap);
  };

  const handleToggleBookmarksPill = () => {
    setLegendOpen(false);
    if (sheetTab === 'BOOKMARKS' && sheetSnap !== 'PEEK') {
      setSheetSnap('PEEK');
      return;
    }
    setSheetTab('BOOKMARKS');
    setSheetSnap('FULL');
  };

  const handleCycleSnapButton = () => {
    setLegendOpen(false);
    if (sheetSnap === 'PEEK') {
      setSheetSnap('HALF');
    } else {
      setSheetSnap('PEEK');
    }
  };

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
  const selectedSector = state.sectors[selKey];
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

  const totalBookmarkEntries =
    pinnedBookmarks.length + notableDiscoveries.length;

  const peekSectorTitle =
    selectedDiscovery === 'VISITED' && selectedSector
      ? selectedSector.name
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
      : selectedDiscovery === 'SCANNED'
        ? 'Scanned'
        : 'Unexplored';

  const scrollableBodyMaxHeight = Math.max(
    120,
    (isSheetDragging ? snapHeights.full : targetSnapHeight) -
      PEEK_HEIGHT -
      TAB_BAR_HEIGHT,
  );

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
          <h2 className="font-display text-sm sm:text-base font-semibold tracking-tight text-slate-50 leading-tight truncate">
            Galactic Star Chart
          </h2>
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
              onClick={handleToggleBookmarksPill}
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
                    onClick={() => setLegendOpen(false)}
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
                  onClick={() => setLegendOpen((prev) => !prev)}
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
                {state.homeBase && (
                  <button
                    type="button"
                    onClick={centerOnHome}
                    aria-label="Center chart on Home System"
                    className="h-10 px-2.5 sm:px-3 rounded-lg border border-amber-500/50 bg-[#171208]/90 hover:bg-[#241B0B] backdrop-blur-md text-xs font-display font-medium text-amber-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  >
                    <Home className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="hidden sm:inline">Home</span>
                  </button>
                )}

                {/* 1-Click Route Home (when away from Home Base) */}
                {state.homeBase &&
                  (state.homeBase.q !== state.currentGridX ||
                    state.homeBase.r !== state.currentGridY) && (
                    <button
                      type="button"
                      onClick={() =>
                        onPlotRoute(
                          state.homeBase!.q,
                          state.homeBase!.r,
                          state.homeBase!.stationName,
                        )
                      }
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
                  onClick={centerOnShip}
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
                  onClick={() => adjustZoom(0.78)}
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
                  onClick={() => adjustZoom(1.28)}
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
                  (() => {
                    const isRouteTarget =
                      state.galacticRoute !== null &&
                      state.galacticRoute.targetQ === selectedCoords.x &&
                      state.galacticRoute.targetR === selectedCoords.y;
                    return (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isRouteTarget) {
                            onClearRoute();
                          } else {
                            onPlotRoute(selectedCoords.x, selectedCoords.y);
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
                    );
                  })()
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
              selectedDiscovery === 'VISITED' && selectedSector ? (
                <div className="space-y-4 pb-3">
                  {/* System Type & Galactic Region */}
                  <div className="text-xs text-slate-400">
                    {formatSectorKindLabel(selectedSector)} ·{' '}
                    {formatRegionLabel(selectedSector.regionKind)}
                  </div>

                  {/* Home Base / Frontier Outpost Assignment */}
                  {isSelectedHome && state.homeBase ? (
                    <div className="rounded-lg border border-amber-500/45 bg-amber-950/20 px-3.5 py-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-amber-300">
                          <Home className="w-3.5 h-3.5 text-amber-400" />
                          Home System
                        </span>
                        {!editingStationName && (
                          <button
                            type="button"
                            onClick={() => {
                              setStationNameDraft(
                                state.homeBase?.stationName ?? '',
                              );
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
                            onChange={(e) =>
                              setStationNameDraft(e.target.value)
                            }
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
                            {state.homeBase.stationName}
                          </div>
                          {selectedSector.planets[
                            state.homeBase.planetIndex
                          ] && (
                            <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                              Orbiting{' '}
                              {
                                selectedSector.planets[
                                  state.homeBase.planetIndex
                                ].name
                              }
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : selectedSector.planets.length > 0 ? (
                    confirmingRelocate && state.homeBase ? (
                      <div className="rounded-lg border border-amber-500/45 bg-amber-950/20 px-3.5 py-2.5 space-y-2.5">
                        <p className="text-xs text-amber-200 leading-snug">
                          Relocate{' '}
                          <span className="font-semibold">
                            {state.homeBase.stationName}
                          </span>{' '}
                          from ({state.homeBase.q}, {state.homeBase.r}) to{' '}
                          {selectedSector.name}?
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onSetHomeBase(
                                selectedSector.gridX,
                                selectedSector.gridY,
                              );
                              setConfirmingRelocate(false);
                            }}
                            className="flex-1 h-9 px-3 rounded-md bg-amber-400 hover:bg-amber-300 text-[#050811] font-display text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Confirm Relocate
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmingRelocate(false)}
                            className="h-9 px-3 rounded-md border border-slate-700 bg-ui-control hover:bg-ui-hover text-xs text-slate-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (state.homeBase) {
                            setConfirmingRelocate(true);
                          } else {
                            onSetHomeBase(
                              selectedSector.gridX,
                              selectedSector.gridY,
                            );
                          }
                        }}
                        className="w-full h-10 px-3 rounded-lg border border-amber-500/40 bg-amber-950/20 hover:bg-amber-950/40 text-amber-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Home className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        Set as Home System
                      </button>
                    )
                  ) : null}

                  {/* Key Astronomical Telemetry Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800/80">
                    {selectedSector.kind === 'DEEP_SPACE' ? (
                      <>
                        <div>
                          <div className="text-[11px] text-slate-500">
                            Natural POIs
                          </div>
                          <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                            {selectedSector.pois.length}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">
                            Nebula Gas
                          </div>
                          <div className="font-mono text-sm text-slate-100 mt-0.5">
                            {selectedSector.nebula.isNebula
                              ? 'Active'
                              : 'Clear'}
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-500">
                            Star Class
                          </div>
                          <div className="font-mono text-sm text-slate-100 mt-0.5 truncate">
                            {selectedSector.stars
                              .map((s) => formatStarClassification(s))
                              .join(' / ')}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">
                            Planets
                          </div>
                          <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                            {selectedSector.planets.length}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">
                            Moons
                          </div>
                          <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                            {selectedSector.planets.reduce(
                              (sum, p) => sum + p.moons.length,
                              0,
                            )}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">
                            Asteroid Belts
                          </div>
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
                                  backgroundColor:
                                    getPhenomenonAccentColor(kind),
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
                                  backgroundColor:
                                    getBioSpeciesAccentColor(species),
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
              ) : selectedDiscovery === 'SCANNED' && selectedSector ? (
                <div className="space-y-3 pb-3">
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
              ) : (
                <div className="space-y-2 pb-3">
                  <h4 className="font-display text-sm sm:text-base font-semibold text-slate-300">
                    Unexplored Space
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                    Beyond sensor range. Warp into an adjacent sector to scan
                    this coordinate.
                  </p>
                </div>
              )
            ) : (
              <div className="space-y-5 pb-4">
                <p className="text-xs text-slate-400 leading-relaxed">
                  Select any saved sector or notable discovery to center the
                  chart and inspect its telemetry.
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
                        jumpToSectorFromBookmarks(
                          state.homeBase.q,
                          state.homeBase.r,
                        )
                      }
                      className="w-full text-left px-3.5 py-2.5 rounded-lg border border-amber-500/45 bg-amber-950/25 hover:bg-amber-950/45 transition-colors cursor-pointer"
                    >
                      <div className="font-display text-xs sm:text-sm font-semibold text-amber-200 truncate">
                        {state.homeBase.stationName}
                      </div>
                      <div className="font-mono text-[10.5px] text-slate-400 mt-0.5 truncate">
                        {state.sectors[
                          sectorKey(state.homeBase.q, state.homeBase.r)
                        ]?.name ??
                          `Sector (${state.homeBase.q}, ${state.homeBase.r})`}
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
                    <span className="tabular-nums">
                      {pinnedBookmarks.length}
                    </span>
                  </div>

                  {pinnedBookmarks.length === 0 ? (
                    <div className="rounded-lg border border-slate-800/80 bg-ui-inset/70 px-3.5 py-3 text-xs text-slate-500">
                      Select any visited or scanned sector and tap{' '}
                      <span className="text-slate-300 font-mono">Pin</span> to
                      save it here.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {pinnedBookmarks.map((bm) => {
                        const sector = state.sectors[bm.sectorKey];
                        const disc = getDiscoveryState(
                          state.discovery,
                          bm.gridX,
                          bm.gridY,
                        );
                        const displayName =
                          disc === 'VISITED' && sector ? sector.name : bm.label;
                        const isSelected =
                          selectedCoords.x === bm.gridX &&
                          selectedCoords.y === bm.gridY;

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
                              onClick={() =>
                                jumpToSectorFromBookmarks(bm.gridX, bm.gridY)
                              }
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
                              onClick={() =>
                                onToggleBookmark(bm.gridX, bm.gridY)
                              }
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
                    <span className="tabular-nums">
                      {notableDiscoveries.length}
                    </span>
                  </div>

                  {notableDiscoveries.length === 0 ? (
                    <div className="rounded-lg border border-slate-800/80 bg-ui-inset/70 px-3.5 py-3 text-xs text-slate-500">
                      Sighted cosmic phenomena, spaceborne lifeforms, black
                      holes, neutron stars, white dwarfs, trinary systems, and
                      exotic signals appear here automatically as you explore.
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
                            onClick={() =>
                              jumpToSectorFromBookmarks(item.gridX, item.gridY)
                            }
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
                                <span className="text-amber-300/90 shrink-0">
                                  Pinned
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
