import { useCallback, useEffect, useRef, useState } from 'react';
import { WarpEvent } from '../types/universe';

export interface ToastMessage {
  title: string;
  subtitle?: string;
  tone: 'info' | 'warning' | 'neutral';
}

export function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [toastVisible, setToastVisible] = useState<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: ToastMessage, durationMs = 2350) => {
    setToast(message);
    setToastVisible(true);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastVisible(false);
    }, durationMs);
  }, []);

  const showWarpToast = useCallback(
    (evt: WarpEvent) => {
      if (evt.blocked) {
        showToast({
          title: `NAVIGATION LOCK (${evt.toGridX}, ${evt.toGridY})`,
          subtitle: 'Sector transition blocked',
          tone: 'warning',
        });
      } else {
        showToast({
          title: `ENTERING SECTOR (${evt.toGridX}, ${evt.toGridY})`,
          subtitle: `${evt.sectorName}${
            evt.newlyDiscovered ? ' · Newly Charted' : ''
          }`,
          tone: 'info',
        });
      }
    },
    [showToast],
  );

  const clearToast = useCallback(() => {
    setToastVisible(false);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  return {
    toast,
    toastVisible,
    showToast,
    showWarpToast,
    clearToast,
  };
}
