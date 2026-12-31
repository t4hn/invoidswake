import { useCallback, useEffect, useRef, useState } from 'react';
import type { RadarFilterKey } from '../components/AppDrawer';
import { spaceAudio } from '../simulation/audio';
import { sanitizeStationDeckOrder } from '../simulation/stationLayout';
import { applyUiThemeToDocument } from '../simulation/themes';
import {
  JoystickSide,
  RadarSettings,
  SavedOptions,
  StationDeckLevelId,
  UiThemeId,
  UniverseState,
} from '../types/universe';

export function useGameOptions(
  initialOptions: SavedOptions,
  getUniverse: () => UniverseState,
  scheduleAutoSave: (
    stateOverride?: UniverseState,
    optionsOverride?: SavedOptions,
  ) => void,
) {
  const [joystickSide, setJoystickSide] = useState<JoystickSide>(
    initialOptions.joystickSide,
  );
  const [radarSettings, setRadarSettings] = useState<RadarSettings>(
    initialOptions.radar,
  );
  const [showGridGuides, setShowGridGuides] = useState<boolean>(
    initialOptions.showGridGuides,
  );
  const [showOrbitalPaths, setShowOrbitalPaths] = useState<boolean>(
    initialOptions.showOrbitalPaths,
  );
  const [showAsteroidBeltBands, setShowAsteroidBeltBands] = useState<boolean>(
    initialOptions.showAsteroidBeltBands,
  );
  const [showEdgeIndicators, setShowEdgeIndicators] = useState<boolean>(
    initialOptions.showEdgeIndicators,
  );
  const [showOrbitSyncIndicator, setShowOrbitSyncIndicator] = useState<boolean>(
    initialOptions.showOrbitSyncIndicator,
  );
  const [uiTheme, setUiTheme] = useState<UiThemeId>(initialOptions.uiTheme);
  const [stationDeckOrder, setStationDeckOrder] = useState<
    StationDeckLevelId[]
  >(() => sanitizeStationDeckOrder(initialOptions.stationDeckOrder));
  const [muted, setMuted] = useState<boolean>(initialOptions.muted);

  const optionsRef = useRef<SavedOptions>(initialOptions);
  optionsRef.current = {
    joystickSide,
    radar: radarSettings,
    muted,
    showGridGuides,
    showOrbitalPaths,
    showAsteroidBeltBands,
    showEdgeIndicators,
    showOrbitSyncIndicator,
    uiTheme,
    stationDeckOrder,
  };

  useEffect(() => {
    applyUiThemeToDocument(uiTheme);
  }, [uiTheme]);

  useEffect(() => {
    spaceAudio.setMuted(initialOptions.muted);
  }, [initialOptions.muted]);

  const applyImportedOptions = useCallback((nextOpts: SavedOptions) => {
    optionsRef.current = nextOpts;
    setJoystickSide(nextOpts.joystickSide);
    setRadarSettings(nextOpts.radar);
    setMuted(nextOpts.muted);
    setShowGridGuides(nextOpts.showGridGuides);
    setShowOrbitalPaths(nextOpts.showOrbitalPaths);
    setShowAsteroidBeltBands(nextOpts.showAsteroidBeltBands);
    setShowEdgeIndicators(nextOpts.showEdgeIndicators);
    setShowOrbitSyncIndicator(nextOpts.showOrbitSyncIndicator);
    setUiTheme(nextOpts.uiTheme);
    setStationDeckOrder(sanitizeStationDeckOrder(nextOpts.stationDeckOrder));
    spaceAudio.setMuted(nextOpts.muted);
    applyUiThemeToDocument(nextOpts.uiTheme);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      spaceAudio.setMuted(next);
      if (!next) spaceAudio.playUiTick();
      const nextOpts: SavedOptions = { ...optionsRef.current, muted: next };
      optionsRef.current = nextOpts;
      scheduleAutoSave(getUniverse(), nextOpts);
      return next;
    });
  }, [getUniverse, scheduleAutoSave]);

  const handleToggleMinimap = useCallback(() => {
    spaceAudio.playUiTick();
    setRadarSettings((prev) => {
      const nextRadar: RadarSettings = { ...prev, enabled: !prev.enabled };
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        radar: nextRadar,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(getUniverse(), nextOpts);
      return nextRadar;
    });
  }, [getUniverse, scheduleAutoSave]);

  const handleToggleRadarFilter = useCallback(
    (key: RadarFilterKey) => {
      spaceAudio.playUiTick();
      setRadarSettings((prev) => {
        const nextRadar: RadarSettings = { ...prev, [key]: !prev[key] };
        const nextOpts: SavedOptions = {
          ...optionsRef.current,
          radar: nextRadar,
        };
        optionsRef.current = nextOpts;
        scheduleAutoSave(getUniverse(), nextOpts);
        return nextRadar;
      });
    },
    [getUniverse, scheduleAutoSave],
  );

  const handleToggleGridGuides = useCallback(() => {
    spaceAudio.playUiTick();
    setShowGridGuides((prev) => {
      const next = !prev;
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        showGridGuides: next,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(getUniverse(), nextOpts);
      return next;
    });
  }, [getUniverse, scheduleAutoSave]);

  const handleToggleOrbitalPaths = useCallback(() => {
    spaceAudio.playUiTick();
    setShowOrbitalPaths((prev) => {
      const next = !prev;
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        showOrbitalPaths: next,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(getUniverse(), nextOpts);
      return next;
    });
  }, [getUniverse, scheduleAutoSave]);

  const handleToggleAsteroidBeltBands = useCallback(() => {
    spaceAudio.playUiTick();
    setShowAsteroidBeltBands((prev) => {
      const next = !prev;
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        showAsteroidBeltBands: next,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(getUniverse(), nextOpts);
      return next;
    });
  }, [getUniverse, scheduleAutoSave]);

  const handleToggleEdgeIndicators = useCallback(() => {
    spaceAudio.playUiTick();
    setShowEdgeIndicators((prev) => {
      const next = !prev;
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        showEdgeIndicators: next,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(getUniverse(), nextOpts);
      return next;
    });
  }, [getUniverse, scheduleAutoSave]);

  const handleToggleOrbitSyncIndicator = useCallback(() => {
    spaceAudio.playUiTick();
    setShowOrbitSyncIndicator((prev) => {
      const next = !prev;
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        showOrbitSyncIndicator: next,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(getUniverse(), nextOpts);
      return next;
    });
  }, [getUniverse, scheduleAutoSave]);

  const handleChangeJoystickSide = useCallback(
    (side: JoystickSide) => {
      spaceAudio.playUiTick();
      setJoystickSide(side);
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        joystickSide: side,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(getUniverse(), nextOpts);
    },
    [getUniverse, scheduleAutoSave],
  );

  const handleChangeUiTheme = useCallback(
    (themeId: UiThemeId) => {
      spaceAudio.playUiTick();
      setUiTheme(themeId);
      applyUiThemeToDocument(themeId);
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        uiTheme: themeId,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(getUniverse(), nextOpts);
    },
    [getUniverse, scheduleAutoSave],
  );

  const handleChangeStationDeckOrder = useCallback(
    (nextOrder: StationDeckLevelId[]) => {
      const sanitized = sanitizeStationDeckOrder(nextOrder);
      spaceAudio.playUiTick();
      setStationDeckOrder(sanitized);
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        stationDeckOrder: sanitized,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(getUniverse(), nextOpts);
    },
    [getUniverse, scheduleAutoSave],
  );

  return {
    joystickSide,
    radarSettings,
    showGridGuides,
    showOrbitalPaths,
    showAsteroidBeltBands,
    showEdgeIndicators,
    showOrbitSyncIndicator,
    uiTheme,
    stationDeckOrder,
    muted,
    optionsRef,
    applyImportedOptions,
    handleToggleMute,
    handleToggleMinimap,
    handleToggleRadarFilter,
    handleToggleGridGuides,
    handleToggleOrbitalPaths,
    handleToggleAsteroidBeltBands,
    handleToggleEdgeIndicators,
    handleToggleOrbitSyncIndicator,
    handleChangeJoystickSide,
    handleChangeUiTheme,
    handleChangeStationDeckOrder,
  };
}
