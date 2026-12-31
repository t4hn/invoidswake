import React from 'react';
import type { PlayerIdentity } from '../../types/universe';
import { getPolityTypeSpec } from '../../simulation/identity';
import { getShipLiverySpec } from '../../simulation/liveries';
import { getOriginLoadoutSpec } from '../../simulation/origins';
import { getShipSpec } from '../../simulation/ships';
import { ShipHullPreviewSvg } from '../station/ShipHullPreviewSvg';
import { EmpireEmblemBadge } from './EmpireEmblemBadge';

export interface EmpirePreviewBannerProps {
  identity: PlayerIdentity;
  seed: string;
}

/**
 * Live empire dossier banner previewing heraldry, transponder tag, commander callsign,
 * motto, and the selected starter livery on the origin's flagship hull.
 */
export const EmpirePreviewBanner: React.FC<EmpirePreviewBannerProps> = ({
  identity,
  seed,
}) => {
  const polity = getPolityTypeSpec(identity.polityType);
  const originLoadout = getOriginLoadoutSpec(identity.originId);
  const livery = getShipLiverySpec(identity.starterLiveryId);
  const starterHull = getShipSpec(originLoadout.startingHull);
  const displayPrimary = identity.heraldry.primaryColor;
  const displayAccent = identity.heraldry.accentColor;

  return (
    <div
      className="rounded-xl border bg-ui-card/90 p-3.5 sm:p-4 flex items-center gap-3.5 relative overflow-hidden"
      style={{
        borderColor: `${displayPrimary}66`,
        boxShadow: `inset 0 0 28px ${displayPrimary}16`,
      }}
    >
      {/* Subtle top heraldry accent bar */}
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[2px]"
        style={{
          background: `linear-gradient(90deg, ${displayPrimary}, ${displayAccent}, transparent)`,
        }}
      />

      <EmpireEmblemBadge
        heraldry={identity.heraldry}
        size="lg"
        label={`${identity.empireName} emblem`}
      />

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className="px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold tracking-wider border shrink-0"
            style={{
              color: displayAccent,
              borderColor: `${displayPrimary}88`,
              backgroundColor: `${displayPrimary}1F`,
            }}
          >
            [{identity.shortCode}]
          </span>
          <h3 className="font-display text-sm sm:text-base font-semibold text-slate-50 truncate">
            {identity.empireName}
          </h3>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-slate-300 flex-wrap">
          <span>{originLoadout.name}</span>
          <span className="text-slate-600">·</span>
          <span>{polity.label}</span>
          <span className="text-slate-600">·</span>
          <span className="truncate">
            Cmdr. {identity.commanderName}{' '}
            <span className="font-mono text-slate-400">
              “{identity.commanderCallsign}”
            </span>
          </span>
        </div>

        {identity.motto ? (
          <p className="text-[11px] italic text-slate-400 truncate">
            “{identity.motto}”
          </p>
        ) : (
          <p className="text-[11px] font-mono text-slate-500 truncate">
            Seed {seed} · {starterHull.modelName} · {livery.name}
          </p>
        )}
      </div>

      <div className="hidden sm:flex flex-col items-center gap-1 shrink-0">
        <ShipHullPreviewSvg
          hullType={originLoadout.startingHull}
          accentColor={starterHull.accentColor}
          secondaryAccent={starterHull.secondaryAccent}
          liveryId={identity.starterLiveryId}
          size="sm"
        />
        <span className="font-mono text-[10px] text-slate-400 truncate max-w-[96px]">
          {originLoadout.startingHullPool &&
          originLoadout.startingHullPool.length > 1
            ? 'Tier III–IV Pool'
            : starterHull.modelName}
        </span>
      </div>
    </div>
  );
};
