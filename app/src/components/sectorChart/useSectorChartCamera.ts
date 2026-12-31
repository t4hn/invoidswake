import React, { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { getDiscoveryState } from '../../simulation/engine';
import { axialToHexPlane, hexPlaneToAxial } from '../../simulation/hexMath';
import { UniverseState } from '../../types/universe';
import { renderSectorChartCanvas } from './sectorChartCanvas';
import {
  BASE_HEX_RADIUS,
  CameraState,
  MAX_ZOOM,
  MIN_ZOOM,
  PAN_DURATION_MS,
  SheetSnap,
  SnapHeights,
  TOP_HEADER_HEIGHT,
} from './sectorChartTypes';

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

export interface UseSectorChartCameraParams {
  isOpen: boolean;
  state: UniverseState;
  selectedCoords: { x: number; y: number };
  setSelectedCoords: (coords: { x: number; y: number }) => void;
  snapHeightsRef: RefObject<SnapHeights>;
  onViewportHeightChange: (height: number) => void;
  onTapSector: (q: number, r: number, isDiscovered: boolean) => void;
}

/**
 * Manages the Star Chart hex canvas camera, smooth cubic-eased pan animations,
 * DPR-aware ResizeObserver, mouse wheel zoom, and touch drag/pinch-to-zoom gestures.
 */
export function useSectorChartCamera({
  isOpen,
  state,
  selectedCoords,
  setSelectedCoords,
  snapHeightsRef,
  onViewportHeightChange,
  onTapSector,
}: UseSectorChartCameraParams) {
  const [zoomPercent, setZoomPercent] = useState<number>(115);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: typeof window !== 'undefined' ? window.innerHeight : 760,
  });

  const initialPlane = axialToHexPlane(state.currentGridX, state.currentGridY);
  const cameraRef = useRef<CameraState>({
    cx: initialPlane.x,
    cy: initialPlane.y,
    zoom: 1.15,
  });
  const panAnimRef = useRef<PanAnimation | null>(null);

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
    [snapHeightsRef],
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

  const resetCameraToShip = useCallback(
    (gridX: number, gridY: number) => {
      const shipPlane = axialToHexPlane(gridX, gridY);
      const openZoom = 1.15;
      cameraRef.current = {
        cx: shipPlane.x,
        cy: shipPlane.y + getFramingVerticalOffsetPlane('PEEK', openZoom),
        zoom: openZoom,
      };
      setZoomPercent(115);
    },
    [getFramingVerticalOffsetPlane],
  );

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
    [cancelPanAnimation, getFramingVerticalOffsetPlane, setSelectedCoords],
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
      onViewportHeightChange(height);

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
  }, [isOpen, onViewportHeightChange]);

  // Redraw whenever selection or state updates
  useEffect(() => {
    if (isOpen) drawChart();
  }, [isOpen, drawChart]);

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
      const { width, height } = sizeRef.current;
      const { cx, cy, zoom } = cameraRef.current;
      const hexR = BASE_HEX_RADIUS * zoom;
      const planeX = cx + (lx - width * 0.5) / hexR;
      const planeY = cy + (ly - height * 0.5) / hexR;
      const { q, r } = hexPlaneToAxial(planeX, planeY);
      const tappedDisc = getDiscoveryState(state.discovery, q, r);
      const isDiscovered =
        tappedDisc === 'VISITED' || tappedDisc === 'SCANNED';

      onTapSector(q, r, isDiscovered);
      if (isDiscovered) {
        panToSector(q, r, { framingSnap: 'HALF' });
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

  return {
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
  };
}
