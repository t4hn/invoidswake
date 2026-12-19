import React from 'react';
import { GalaxyConfig, RadarSettings } from '../../types/universe';
import {
  formatModifierMultiplier,
  formatModifierValueLabel,
  GalaxyModifierKey,
} from '../../simulation/worldGen';

export type RadarFilterKey = Exclude<keyof RadarSettings, 'enabled'>;

export const RADAR_FILTER_OPTIONS: readonly {
  key: RadarFilterKey;
  label: string;
  description: string;
}[] = [
  {
    key: 'showOutpostAndWaypoints',
    label: 'Show Outpost / Waypoints',
    description: 'Home Frontier Outpost beacon & active navigation waypoint',
  },
  {
    key: 'showBioSignatures',
    label: 'Show Bio-Signatures',
    description: 'Pulsing organic pips for nearby spaceborne life',
  },
  {
    key: 'showPhenomena',
    label: 'Show Anomalies / Phenomena',
    description: 'Cosmic phenomena, EM pulse waves & eccentric comets',
  },
];

export const OFFLINE_TILES: readonly {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [];

const MODIFIER_BADGE_ITEMS: readonly {
  key: GalaxyModifierKey;
  shortLabel: string;
}[] = [
  { key: 'starDensity', shortLabel: 'Stars' },
  { key: 'nebulaCoverage', shortLabel: 'Nebulae' },
  { key: 'exoticFrequency', shortLabel: 'Exotics' },
  { key: 'phenomenaRarity', shortLabel: 'Phenomena' },
  { key: 'lifeRarity', shortLabel: 'Life' },
  { key: 'planetAbundance', shortLabel: 'Planets' },
];

export function formatSignedCoord(n: number): string {
  const rounded = Math.round(n);
  return rounded >= 0 ? `+${rounded}` : `${rounded}`;
}

export function formatLastSavedLabel(
  savedAt: number | null,
  nowMs: number,
): string {
  if (!savedAt) return 'Not yet saved';
  const elapsedSec = Math.max(0, Math.floor((nowMs - savedAt) / 1000));
  if (elapsedSec < 5) return 'Saved just now';
  if (elapsedSec < 60) return `Saved ${elapsedSec}s ago`;
  const mins = Math.floor(elapsedSec / 60);
  if (mins < 60) return `Saved ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `Saved ${hrs}h ago`;
}

export const GalaxyModifierBadges: React.FC<{ config: GalaxyConfig }> = ({
  config,
}) => {
  return (
    <div className="flex flex-wrap gap-1.5">
      {MODIFIER_BADGE_ITEMS.map(({ key, shortLabel }) => {
        const val = config[key];
        const qual = formatModifierValueLabel(key, val);
        const mult = formatModifierMultiplier(val);
        const isDefault = Math.abs(val - 1.0) < 0.005;
        const isNone = val <= 0.001;
        const isBoosted = val > 1.005;

        const badgeClass = isNone
          ? 'border-slate-700/80 bg-ui-band text-slate-400'
          : isDefault
            ? 'border-slate-800/90 bg-ui-card/80 text-slate-300'
            : isBoosted
              ? 'border-sky-500/40 bg-sky-950/35 text-sky-200'
              : 'border-amber-500/35 bg-amber-950/25 text-amber-200';

        return (
          <span
            key={key}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-mono text-[10.5px] leading-none tabular-nums whitespace-nowrap ${badgeClass}`}
          >
            <span className="text-slate-400">{shortLabel}:</span>
            <span className="font-medium">{qual}</span>
            <span className="opacity-70">{mult}</span>
          </span>
        );
      })}
    </div>
  );
};
