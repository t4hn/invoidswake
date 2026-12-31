import React from 'react';
import {
  canClaimTerritory,
  formatCredits,
  getAvailableStationItemCount,
} from '../simulation/engine';
import { getInventoryItemDef } from '../simulation/inventory';
import { UniverseState } from '../types/universe';

export type TerritoryClaimCheck = ReturnType<typeof canClaimTerritory>;

export function getClaimDisabledLabel(
  reason: TerritoryClaimCheck['reason'],
): string {
  switch (reason) {
    case 'UNVISITED':
      return 'Visit System to Claim';
    case 'NPC_CLAIMED':
      return 'Claimed by NPC Enclave';
    case 'ALREADY_CAPITAL':
      return 'Home Capital';
    case 'ALREADY_CLAIMED':
      return 'Already Claimed';
    case 'INSUFFICIENT_FUNDS':
    default:
      return 'Insufficient Credits or Materials';
  }
}

export interface TerritoryClaimRequirementsProps {
  state: UniverseState;
  check: TerritoryClaimCheck;
}

/**
 * Displays the Credit and refined-material requirements for claiming a system,
 * highlighting any missing items so players can see why claiming is disabled.
 */
export const TerritoryClaimRequirements: React.FC<
  TerritoryClaimRequirementsProps
> = ({ state, check }) => {
  const { quote } = check;
  const hasCredits = state.credits >= quote.credits;

  return (
    <div className="flex flex-wrap gap-1.5 font-mono text-[10.5px]">
      <span
        className={`px-2 py-0.5 rounded border ${
          hasCredits
            ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
            : 'border-rose-500/40 bg-rose-950/30 text-rose-300'
        }`}
      >
        {formatCredits(quote.credits)}
      </span>
      {quote.materials.map((m) => {
        const have = getAvailableStationItemCount(state, m.itemId);
        const ok = have >= m.quantity;
        const def = getInventoryItemDef(m.itemId);
        return (
          <span
            key={m.itemId}
            className={`px-2 py-0.5 rounded border ${
              ok
                ? 'border-slate-700 bg-slate-900/60 text-slate-200'
                : 'border-rose-500/40 bg-rose-950/30 text-rose-300'
            }`}
          >
            {def?.name ?? m.itemId}: {have}/{m.quantity}
          </span>
        );
      })}
    </div>
  );
};
