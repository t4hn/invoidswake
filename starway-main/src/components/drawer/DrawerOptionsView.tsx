import React, { useRef, useState } from 'react';
import {
  Check,
  Compass,
  Download,
  Gamepad2,
  HardDrive,
  Monitor,
  RefreshCw,
  Sparkles,
  Terminal,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  JoystickSide,
  RadarSettings,
  UiThemeId,
  UniverseState,
} from '../../types/universe';
import { CURRENT_SAVE_VERSION } from '../../simulation/storage';
import { UI_THEMES } from '../../simulation/themes';
import { detectGalaxyPreset } from '../../simulation/worldGen';
import {
  formatLastSavedLabel,
  GalaxyModifierBadges,
  RADAR_FILTER_OPTIONS,
  RadarFilterKey,
} from './DrawerShared';

type OptionsTab = 'DISPLAY' | 'CONTROLS' | 'SAVE';

export interface DrawerOptionsViewProps {
  state: UniverseState;
  joystickSide: JoystickSide;
  radarSettings: RadarSettings;
  showGridGuides: boolean;
  showOrbitalPaths: boolean;
  showEdgeIndicators: boolean;
  showOrbitSyncIndicator: boolean;
  uiTheme: UiThemeId;
  muted: boolean;
  lastSavedAt: number | null;
  nowTick: number;
  onChangeJoystickSide: (side: JoystickSide) => void;
  onChangeUiTheme: (themeId: UiThemeId) => void;
  onToggleMinimap: () => void;
  onToggleRadarFilter: (key: RadarFilterKey) => void;
  onToggleGridGuides: () => void;
  onToggleOrbitalPaths: () => void;
  onToggleEdgeIndicators: () => void;
  onToggleOrbitSyncIndicator: () => void;
  onToggleMute: () => void;
  onExportSave: () => void;
  onImportSave: (jsonText: string) => { ok: boolean; error?: string };
  onOpenNewGalaxyModal: () => void;
  onOpenAdminConsole: () => void;
  onSpawnDebugVoidgate?: () => void;
}

const ToggleSwitch: React.FC<{
  checked: boolean;
  label: string;
  accent?: 'sky' | 'teal' | 'emerald';
  onToggle: () => void;
}> = ({ checked, label, accent = 'sky', onToggle }) => {
  const activeBorderBg =
    accent === 'teal'
      ? 'border-teal-400/70 bg-teal-500/30 focus-visible:ring-teal-400'
      : accent === 'emerald'
        ? 'border-emerald-400/70 bg-emerald-500/30 focus-visible:ring-emerald-400'
        : 'border-sky-400/70 bg-sky-500/30 focus-visible:ring-sky-400';

  const knobColor =
    accent === 'teal'
      ? 'translate-x-5 bg-teal-300 shadow-[0_0_8px_rgba(45,212,191,0.55)]'
      : accent === 'emerald'
        ? 'translate-x-5 bg-emerald-300 shadow-[0_0_8px_rgba(52,211,153,0.55)]'
        : 'translate-x-5 bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.55)]';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-[3px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${
        checked ? activeBorderBg : 'border-slate-700/90 bg-ui-base'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full transition-transform duration-150 ${
          checked ? knobColor : 'translate-x-0 bg-slate-500'
        }`}
      />
    </button>
  );
};

export const DrawerOptionsView: React.FC<DrawerOptionsViewProps> = ({
  state,
  joystickSide,
  radarSettings,
  showGridGuides,
  showOrbitalPaths,
  showEdgeIndicators,
  showOrbitSyncIndicator,
  uiTheme,
  muted,
  lastSavedAt,
  nowTick,
  onChangeJoystickSide,
  onChangeUiTheme,
  onToggleMinimap,
  onToggleRadarFilter,
  onToggleGridGuides,
  onToggleOrbitalPaths,
  onToggleEdgeIndicators,
  onToggleOrbitSyncIndicator,
  onToggleMute,
  onExportSave,
  onImportSave,
  onOpenNewGalaxyModal,
  onOpenAdminConsole,
  onSpawnDebugVoidgate,
}) => {
  const [activeTab, setActiveTab] = useState<OptionsTab>('DISPLAY');
  const [importFeedback, setImportFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const activePreset = detectGalaxyPreset(state.galaxyConfig);

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = onImportSave(text);
      if (res.ok) {
        setImportFeedback({
          tone: 'success',
          text: 'Save imported and restored.',
        });
      } else {
        setImportFeedback({
          tone: 'error',
          text: res.error ?? 'Could not import save file.',
        });
      }
    };
    reader.onerror = () => {
      setImportFeedback({
        tone: 'error',
        text: 'Failed to read selected file.',
      });
    };
    reader.readAsText(file);
  };

  const tabs: {
    id: OptionsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'DISPLAY', label: 'Display & HUD', icon: Monitor },
    { id: 'CONTROLS', label: 'Controls & Audio', icon: Gamepad2 },
    { id: 'SAVE', label: 'Save & Galaxy', icon: HardDrive },
  ];

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Flight options categories"
        className="grid grid-cols-3 gap-1.5 p-1 rounded-xl border border-slate-800/90 bg-ui-inset/90"
      >
        {tabs.map(({ id, label, icon: Icon }) => {
          const selected = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(id)}
              className={`h-9 px-2.5 rounded-lg font-display text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                selected
                  ? 'bg-ui-accent-bg border border-sky-400/55 text-sky-100 shadow-sm'
                  : 'border border-transparent text-slate-400 hover:text-slate-200 hover:bg-ui-control/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'DISPLAY' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800/85 bg-ui-band/70 p-4 space-y-3.5">
            <div className="min-w-0">
              <div className="font-display text-sm font-semibold text-slate-100">
                UI Color Theme
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                Customize Ship OS, station console, and cockpit instrumentation
                colors
              </div>
            </div>

            <div
              role="radiogroup"
              aria-label="UI Color Theme"
              className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
            >
              {UI_THEMES.map((theme) => {
                const selected = uiTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onChangeUiTheme(theme.id)}
                    className={`min-h-[54px] px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      selected
                        ? 'border-sky-400/75 bg-ui-accent-bg/85 text-slate-50'
                        : 'border-slate-800/90 bg-ui-control/80 hover:bg-ui-hover/85 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-11 h-7 rounded-md overflow-hidden border border-white/15 flex shrink-0"
                      >
                        <span
                          className="w-4 h-full"
                          style={{ backgroundColor: theme.swatches[0] }}
                        />
                        <span
                          className="w-3.5 h-full"
                          style={{ backgroundColor: theme.swatches[1] }}
                        />
                        <span
                          className="flex-1 h-full"
                          style={{ backgroundColor: theme.swatches[2] }}
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="font-display text-xs sm:text-sm font-semibold truncate">
                          {theme.name}
                        </div>
                        <div className="font-mono text-[10.5px] text-slate-400 truncate">
                          {theme.subtitle}
                        </div>
                      </div>
                    </div>

                    {selected && (
                      <Check
                        className="w-4 h-4 text-sky-300 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/85 bg-ui-band/70 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="font-display text-sm font-semibold text-slate-100">
                  Minimap Radar
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Show corner radar for nearby bodies, hazards &amp; waypoint
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleMinimap}
                aria-pressed={radarSettings.enabled}
                className={`h-9 px-3.5 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  radarSettings.enabled
                    ? 'border-sky-400/60 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                    : 'border-slate-700/90 bg-ui-control text-slate-400 hover:bg-ui-hover'
                }`}
              >
                <Compass
                  className={`w-4 h-4 ${
                    radarSettings.enabled ? 'text-sky-300' : 'text-slate-500'
                  }`}
                />
                {radarSettings.enabled ? 'On' : 'Off'}
              </button>
            </div>

            {radarSettings.enabled && (
              <div className="pt-3 border-t border-slate-800/80 space-y-3">
                {RADAR_FILTER_OPTIONS.map((filter) => {
                  const active = radarSettings[filter.key];
                  return (
                    <div
                      key={filter.key}
                      className="flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="font-display text-xs sm:text-sm font-medium text-slate-200">
                          {filter.label}
                        </div>
                        <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                          {filter.description}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleRadarFilter(filter.key)}
                        aria-pressed={active}
                        className={`h-8 px-3 rounded-lg border font-mono text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          active
                            ? 'border-teal-400/60 bg-teal-500/15 text-teal-200 hover:bg-teal-500/25'
                            : 'border-slate-700/90 bg-ui-control text-slate-400 hover:bg-ui-hover'
                        }`}
                      >
                        {active ? 'On' : 'Off'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800/85 bg-ui-band/70 p-4 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="font-display text-sm font-semibold text-slate-100">
                  Show Grid &amp; Sector Guides
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Background coordinate grid and hexagonal sector perimeter lines
                </div>
              </div>
              <ToggleSwitch
                checked={showGridGuides}
                label="Show Grid & Sector Guides"
                accent="sky"
                onToggle={onToggleGridGuides}
              />
            </div>

            <div className="pt-3 border-t border-slate-800/80">
              <div className="ml-1.5 pl-3.5 border-l border-slate-700/80 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="font-display text-xs sm:text-sm font-medium text-slate-200">
                    Show Orbital Paths
                  </div>
                  <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                    Planetary, lunar, outpost, and comet orbital guide rings
                  </div>
                </div>
                <ToggleSwitch
                  checked={showOrbitalPaths}
                  label="Show Orbital Paths"
                  accent="teal"
                  onToggle={onToggleOrbitalPaths}
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="font-display text-sm font-semibold text-slate-100">
                  Show Sector Edge Indicators
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Directional N/NE/SE/S/SW/NW border distances and neighbor
                  signatures
                </div>
              </div>
              <ToggleSwitch
                checked={showEdgeIndicators}
                label="Show Sector Edge Indicators"
                accent="sky"
                onToggle={onToggleEdgeIndicators}
              />
            </div>

            <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="font-display text-sm font-semibold text-slate-100">
                  Show Orbit Sync Indicator
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Show top-right HUD banner when co-moving inside a planet&apos;s
                  gravity sphere
                </div>
              </div>
              <ToggleSwitch
                checked={showOrbitSyncIndicator}
                label="Show Orbit Sync Indicator"
                accent="emerald"
                onToggle={onToggleOrbitSyncIndicator}
              />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'CONTROLS' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800/85 bg-ui-band/70 p-4 flex items-center justify-between gap-4">
            <div>
              <div className="font-display text-sm font-semibold text-slate-100">
                Joystick Side
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                Choose thumb zone for virtual flight control
              </div>
            </div>
            <div className="flex items-center p-1 rounded-lg bg-ui-inset border border-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => onChangeJoystickSide('left')}
                className={`px-3 py-1.5 rounded-md font-display text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  joystickSide === 'left'
                    ? 'bg-sky-500 text-[#040914]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Left
              </button>
              <button
                type="button"
                onClick={() => onChangeJoystickSide('right')}
                className={`px-3 py-1.5 rounded-md font-display text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  joystickSide === 'right'
                    ? 'bg-sky-500 text-[#040914]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Right
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/85 bg-ui-band/70 p-4 flex items-center justify-between gap-4">
            <div>
              <div className="font-display text-sm font-semibold text-slate-100">
                Ship Audio
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                Adaptive space ambience, engine hum, and synthesized flight SFX
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleMute}
              className="h-9 px-3.5 rounded-lg border border-slate-700/90 bg-ui-control hover:bg-ui-hover text-xs font-medium text-slate-100 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {muted ? (
                <>
                  <VolumeX className="w-4 h-4 text-slate-400" />
                  Muted
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 text-sky-300" />
                  On
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {activeTab === 'SAVE' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800/85 bg-ui-band/70 p-4 space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <div className="font-display text-sm font-semibold text-slate-100 flex items-center gap-1.5">
                  <HardDrive className="w-4 h-4 text-sky-400 shrink-0" />
                  Save &amp; Data
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Auto-saves discovered delta state locally
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-mono text-[11px] text-emerald-300 tabular-nums">
                  {formatLastSavedLabel(lastSavedAt, nowTick)}
                </div>
                <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                  Save v{CURRENT_SAVE_VERSION}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onExportSave}
                className="h-10 px-3 rounded-lg border border-slate-700/90 bg-ui-control hover:bg-ui-hover active:scale-[0.99] text-slate-100 font-display text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4 text-sky-300 shrink-0" />
                Export Save (JSON)
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="h-10 px-3 rounded-lg border border-slate-700/90 bg-ui-control hover:bg-ui-hover active:scale-[0.99] text-slate-100 font-display text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4 text-emerald-300 shrink-0" />
                Import Save
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFileChange}
                className="hidden"
                aria-label="Import In Void's Wake JSON save file"
              />
            </div>

            {importFeedback && (
              <div
                role="status"
                className={`rounded-lg border px-3 py-2 font-mono text-[11px] ${
                  importFeedback.tone === 'success'
                    ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-200'
                    : 'border-amber-500/50 bg-amber-950/35 text-amber-200'
                }`}
              >
                {importFeedback.text}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800/85 bg-ui-band/70 p-4 space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <div className="font-display text-sm font-semibold text-slate-100">
                  Universe Seed &amp; Rules
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {activePreset
                    ? `${activePreset.label} preset`
                    : 'Custom galaxy rules'}
                </div>
              </div>
              <div className="font-mono text-xs text-sky-300 tabular-nums shrink-0">
                {state.globalSeed}
              </div>
            </div>

            <GalaxyModifierBadges config={state.galaxyConfig} />

            <button
              type="button"
              onClick={onOpenNewGalaxyModal}
              className="w-full h-10 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 active:scale-[0.99] text-[#040914] font-display text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              New Seed
            </button>
          </div>

          <div className="rounded-xl border border-slate-800/85 bg-ui-band/70 p-4 space-y-2.5">
            <div>
              <div className="font-display text-sm font-semibold text-slate-100">
                Developer &amp; QA Tools
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                Spawn encounters, manage cargo/ships, teleport, and test systems
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenAdminConsole}
              className="w-full h-10 px-4 rounded-lg border border-emerald-400/55 bg-emerald-500/20 hover:bg-emerald-500/30 active:scale-[0.99] text-emerald-100 font-display text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
            >
              <Terminal className="w-4 h-4 text-emerald-300 shrink-0" />
              Open Admin Console (F9 / ~)
            </button>
            {onSpawnDebugVoidgate && (
              <button
                type="button"
                onClick={onSpawnDebugVoidgate}
                className="w-full h-10 px-4 rounded-lg border border-sky-400/55 bg-sky-500/18 hover:bg-sky-500/30 active:scale-[0.99] text-sky-100 font-display text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 text-sky-300 shrink-0" />
                Spawn a Gate
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
