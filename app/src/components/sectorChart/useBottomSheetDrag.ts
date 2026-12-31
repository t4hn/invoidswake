import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  computeSnapHeights,
  PEEK_HEIGHT,
  SheetSnap,
  SnapHeights,
  TAB_BAR_HEIGHT,
} from './sectorChartTypes';

export interface UseBottomSheetDragParams {
  viewportHeight: number;
  sheetSnap: SheetSnap;
  setSheetSnap: (snap: SheetSnap) => void;
  onDismissLegend: () => void;
}

/**
 * Manages the Google Maps-style three-snap bottom sheet drawer (PEEK / HALF / FULL),
 * including pointer drag tracking, flick velocity snap evaluation, and floating-control offsets.
 */
export function useBottomSheetDrag({
  viewportHeight,
  sheetSnap,
  setSheetSnap,
  onDismissLegend,
}: UseBottomSheetDragParams) {
  const [dragVisibleHeight, setDragVisibleHeight] = useState<number | null>(
    null,
  );

  const snapHeights = useMemo(
    () => computeSnapHeights(viewportHeight),
    [viewportHeight],
  );
  const snapHeightsRef = useRef<SnapHeights>(snapHeights);
  snapHeightsRef.current = snapHeights;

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

  const resetSheetDrag = useCallback(() => {
    setDragVisibleHeight(null);
  }, []);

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

  const scrollableBodyMaxHeight = Math.max(
    120,
    (isSheetDragging ? snapHeights.full : targetSnapHeight) -
      PEEK_HEIGHT -
      TAB_BAR_HEIGHT,
  );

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
      onDismissLegend();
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
      onDismissLegend();
    }
    setSheetSnap(nextSnap);
  };

  return {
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
  };
}
