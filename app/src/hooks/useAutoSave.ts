import { MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import { spaceAudio } from '../simulation/audio';
import {
  createDebouncedAutoSaver,
  exportSaveJson,
} from '../simulation/storage';
import { SavedOptions, UniverseState } from '../types/universe';
import { ToastMessage } from './useToast';

export interface UseAutoSaveParams {
  initialHasSave: boolean;
  initialSavedAt: number | null;
  universeRef: MutableRefObject<UniverseState>;
  getOptions: () => SavedOptions;
  showToast: (message: ToastMessage, durationMs?: number) => void;
}

/**
 * Manages debounced localStorage auto-saving, lifecycle flush on tab hide / pagehide / unmount,
 * and JSON save file export.
 */
export function useAutoSave({
  initialHasSave,
  initialSavedAt,
  universeRef,
  getOptions,
  showToast,
}: UseAutoSaveParams) {
  const [hasSavedProgress, setHasSavedProgress] =
    useState<boolean>(initialHasSave);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(initialSavedAt);

  const autoSaverRef = useRef<ReturnType<typeof createDebouncedAutoSaver> | null>(
    null,
  );
  if (autoSaverRef.current === null) {
    autoSaverRef.current = createDebouncedAutoSaver((savedAt) => {
      setLastSavedAt(savedAt);
      setHasSavedProgress(true);
    }, 350);
  }

  const scheduleAutoSave = useCallback(
    (stateOverride?: UniverseState, optionsOverride?: SavedOptions) => {
      autoSaverRef.current?.schedule(
        () => stateOverride ?? universeRef.current,
        () => optionsOverride ?? getOptions(),
      );
    },
    [universeRef, getOptions],
  );

  const cancelAutoSave = useCallback(() => {
    autoSaverRef.current?.cancel();
  }, []);

  // Flush debounced auto-save cleanly on tab hide / pagehide / unmount
  useEffect(() => {
    const flushSave = () => {
      autoSaverRef.current?.flushNow(universeRef.current, getOptions());
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushSave();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushSave);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushSave);
      flushSave();
    };
  }, [universeRef, getOptions]);

  const handleExportSave = useCallback(() => {
    spaceAudio.playUiTick();
    const json = exportSaveJson(universeRef.current, getOptions());
    const seedSlug = universeRef.current.globalSeed
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-');
    const filename = seedSlug
      ? `in-voids-wake-save-${seedSlug}.json`
      : 'in-voids-wake-save.json';
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(
        {
          title: 'SAVE EXPORTED',
          subtitle: filename,
          tone: 'info',
        },
        2400,
      );
    } catch {
      showToast(
        {
          title: 'EXPORT FAILED',
          subtitle: 'Browser blocked JSON file download',
          tone: 'warning',
        },
        2400,
      );
    }
  }, [universeRef, getOptions, showToast]);

  return {
    hasSavedProgress,
    setHasSavedProgress,
    lastSavedAt,
    setLastSavedAt,
    scheduleAutoSave,
    cancelAutoSave,
    handleExportSave,
  };
}
