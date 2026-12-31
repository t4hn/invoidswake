import React from 'react';
import {
  Coins,
  RefreshCw,
  Sparkles,
  Star,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  CrewAssignableDeckId,
  CrewSpecialist,
  UniverseState,
} from '../../types/universe';
import { formatCredits } from '../../simulation/contracts';
import {
  CREW_ASSIGNABLE_DECKS,
  CREW_REFRESH_COST_CREDITS,
  MAX_CREW_PER_DECK,
} from '../../simulation/crew';
import {
  getStationDeckLevel,
  getStationModifiers,
  isStationDeckUnlocked,
  STATION_DECK_CATALOG,
} from '../../simulation/stationDecks';

export interface CrewQuartersDeckViewProps {
  state: UniverseState;
  onHireCrew: (applicantId: string) => void;
  onAssignCrew: (
    specialistId: string,
    deckId: CrewAssignableDeckId | null,
  ) => void;
  onDismissCrew: (specialistId: string) => void;
  onRefreshApplicants: () => void;
}

const DECK_PERK_HINT: Record<CrewAssignableDeckId, string> = {
  BRIDGE: '+Contract Payouts',
  REFINERY: '+Smelt Speed & Yield',
  SHIPYARD: '+Drydock Build Speed',
  REPAIR_UPGRADE: '-Repair Cost & +Docked Regen',
  OBSERVATORY: '-Sweep Cooldown & +Lead Chance',
};

function renderSkillStars(skill: 1 | 2 | 3) {
  return (
    <span
      className="inline-flex items-center gap-0.5 text-amber-300"
      title={`Skill Rank ${skill}/3`}
    >
      {[1, 2, 3].map((n) => (
        <Star
          key={n}
          className={`w-3 h-3 ${n <= skill ? 'fill-amber-300 text-amber-300' : 'text-slate-700'}`}
        />
      ))}
    </span>
  );
}

export const CrewQuartersDeckView: React.FC<CrewQuartersDeckViewProps> = ({
  state,
  onHireCrew,
  onAssignCrew,
  onDismissCrew,
  onRefreshApplicants,
}) => {
  const level = getStationDeckLevel(state, 'CREW_QUARTERS');
  const mods = getStationModifiers(state);
  const { recruits, applicants } = state.crewRoster;
  const berthsFull = recruits.length >= mods.crewBerthCapacity;
  const dreamBonusPct = Math.round((mods.crewDreamMatchMultiplier - 1) * 100);

  const countAssignedOnDeck = (deckId: CrewAssignableDeckId): number =>
    recruits.filter((r) => r.assignedDeck === deckId).length;

  const renderInitials = (name: string) =>
    name
      .split(' ')
      .map((part) => part[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase();

  return (
    <div className="space-y-5">
      {/* Header Summary Card */}
      <div className="rounded-2xl border border-purple-500/35 bg-ui-card/85 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl border border-purple-400/45 bg-purple-950/50 text-purple-300 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-purple-300">
                Crew Quarters · Mk{' '}
                {level === 3 ? 'III' : level === 2 ? 'II' : 'I'}
              </div>
              <h3 className="font-display text-base sm:text-lg font-semibold text-slate-50 mt-0.5">
                Frontier Specialists &amp; Deck Staffing
              </h3>
              <p className="text-xs text-slate-300/85 mt-1 max-w-xl leading-relaxed">
                Recruit specialists with Credits and assign up to{' '}
                {MAX_CREW_PER_DECK} per unlocked deck. Matching a specialist to
                their <strong>Dream Deck</strong> doubles their operational
                bonus{dreamBonusPct > 0 ? ` (+${dreamBonusPct}% Mk boost)` : ''}.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-3 py-1.5 rounded-xl border border-purple-500/40 bg-purple-950/45 font-mono text-xs text-purple-100 tabular-nums">
              Berths {recruits.length}/{mods.crewBerthCapacity}
            </span>
          </div>
        </div>

        {/* Live Staffed Decks Overview */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-4">
          {CREW_ASSIGNABLE_DECKS.map((deckId) => {
            const unlocked = isStationDeckUnlocked(state, deckId);
            const count = countAssignedOnDeck(deckId);
            return (
              <div
                key={deckId}
                className={`rounded-xl border px-2.5 py-2 ${
                  unlocked
                    ? count > 0
                      ? 'border-purple-500/40 bg-purple-950/25'
                      : 'border-slate-800/90 bg-ui-inset/75'
                    : 'border-slate-800/50 border-dashed bg-ui-inset/35 opacity-60'
                }`}
              >
                <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400 truncate">
                  {STATION_DECK_CATALOG[deckId].shortName}
                </div>
                <div className="font-mono text-xs font-semibold text-slate-100 mt-0.5 tabular-nums">
                  {unlocked ? `${count}/${MAX_CREW_PER_DECK} Staffed` : 'Locked'}
                </div>
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  {DECK_PERK_HINT[deckId]}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Hired Crew Roster */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <h4 className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-slate-300">
            Active Station Crew ({recruits.length}/{mods.crewBerthCapacity})
          </h4>
          <span className="font-mono text-[10px] text-slate-500">
            Tap any unlocked deck pill to reassign
          </span>
        </div>

        {recruits.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-ui-inset/50 px-4 py-6 text-center text-xs text-slate-400">
            No specialists recruited yet. Hire applicants from the Frontier
            Recruitment Board below to boost your decks.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {recruits.map((member: CrewSpecialist) => {
              const isDreamMatch =
                member.assignedDeck !== null &&
                member.assignedDeck === member.dreamDeck;
              return (
                <div
                  key={member.id}
                  className={`rounded-2xl border p-3.5 space-y-3 transition-colors ${
                    isDreamMatch
                      ? 'border-emerald-500/45 bg-ui-card/90'
                      : 'border-slate-800/90 bg-ui-card/75'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className="w-10 h-10 rounded-xl border flex items-center justify-center font-mono text-xs font-bold shrink-0"
                        style={{
                          borderColor: `${member.avatarColor}75`,
                          backgroundColor: `${member.avatarColor}22`,
                          color: member.avatarColor,
                        }}
                      >
                        {renderInitials(member.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display text-sm font-semibold text-slate-100 truncate">
                            {member.name}
                          </span>
                          <span className="font-mono text-[9.5px] text-slate-400 uppercase">
                            &ldquo;{member.callsign}&rdquo;
                          </span>
                          {renderSkillStars(member.skill)}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {member.roleTitle} · Dream:{' '}
                          <span className="text-slate-200 font-medium">
                            {STATION_DECK_CATALOG[member.dreamDeck].shortName}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      title="Dismiss specialist"
                      onClick={() => onDismissCrew(member.id)}
                      className="w-7 h-7 rounded-lg border border-slate-800 bg-ui-inset hover:border-rose-500/50 hover:text-rose-200 text-slate-500 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isDreamMatch && (
                    <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-emerald-500/45 bg-emerald-950/45 font-mono text-[10px] text-emerald-200">
                      <Sparkles className="w-3 h-3" />
                      Dream Deck Match · 2× Perk Active
                    </div>
                  )}

                  {/* Deck Assignment Pills */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/80">
                    {CREW_ASSIGNABLE_DECKS.map((deckId) => {
                      const unlocked = isStationDeckUnlocked(state, deckId);
                      const isAssignedHere = member.assignedDeck === deckId;
                      const deckFull =
                        !isAssignedHere &&
                        countAssignedOnDeck(deckId) >= MAX_CREW_PER_DECK;
                      const isDream = member.dreamDeck === deckId;
                      const disabled = !unlocked || deckFull;
                      return (
                        <button
                          key={deckId}
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            onAssignCrew(
                              member.id,
                              isAssignedHere ? null : deckId,
                            )
                          }
                          className={`px-2 py-1 rounded-lg border font-mono text-[9.5px] uppercase tracking-wider transition-colors ${
                            isAssignedHere
                              ? isDream
                                ? 'border-emerald-400/70 bg-emerald-600/30 text-emerald-100 cursor-pointer'
                                : 'border-sky-400/70 bg-sky-600/30 text-sky-100 cursor-pointer'
                              : disabled
                                ? 'border-slate-800/60 bg-ui-inset/30 text-slate-600 cursor-not-allowed'
                                : isDream
                                  ? 'border-purple-500/45 bg-purple-950/35 hover:bg-purple-900/50 text-purple-200 cursor-pointer'
                                  : 'border-slate-700/80 bg-ui-inset hover:bg-ui-hover text-slate-300 cursor-pointer'
                          }`}
                        >
                          {STATION_DECK_CATALOG[deckId].shortName}
                          {isDream ? ' ★' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Frontier Recruitment Board */}
      <div className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h4 className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-slate-300">
            Frontier Recruitment Board ({applicants.length})
          </h4>
          <button
            type="button"
            disabled={
              !state.ship.isDocked || state.credits < CREW_REFRESH_COST_CREDITS
            }
            onClick={onRefreshApplicants}
            className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
              state.ship.isDocked && state.credits >= CREW_REFRESH_COST_CREDITS
                ? 'border-slate-700/85 bg-ui-card hover:bg-ui-hover text-slate-200 cursor-pointer'
                : 'border-slate-800 bg-ui-inset/40 text-slate-600 cursor-not-allowed'
            }`}
          >
            <RefreshCw className="w-3 h-3" />
            Cycle Applicants · {formatCredits(CREW_REFRESH_COST_CREDITS)}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {applicants.map((applicant) => {
            const canAfford = state.credits >= applicant.hireCostCredits;
            const canHire = state.ship.isDocked && !berthsFull && canAfford;
            return (
              <div
                key={applicant.id}
                className="rounded-2xl border border-slate-800/90 bg-ui-band/70 p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <div
                    className="w-10 h-10 rounded-xl border flex items-center justify-center font-mono text-xs font-bold shrink-0"
                    style={{
                      borderColor: `${applicant.avatarColor}70`,
                      backgroundColor: `${applicant.avatarColor}1E`,
                      color: applicant.avatarColor,
                    }}
                  >
                    {renderInitials(applicant.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display text-sm font-semibold text-slate-100">
                        {applicant.name}
                      </span>
                      {renderSkillStars(applicant.skill)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {applicant.roleTitle} · Dream:{' '}
                      <span className="text-purple-200 font-medium">
                        {STATION_DECK_CATALOG[applicant.dreamDeck].shortName}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-slate-300/85 mt-1 leading-relaxed">
                      {applicant.bio}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <span
                    className={`font-mono text-xs font-semibold inline-flex items-center gap-1 tabular-nums ${
                      canAfford ? 'text-amber-200' : 'text-rose-300'
                    }`}
                  >
                    <Coins className="w-3.5 h-3.5" />
                    {formatCredits(applicant.hireCostCredits)}
                  </span>
                  <button
                    type="button"
                    disabled={!canHire}
                    onClick={() => onHireCrew(applicant.id)}
                    className={`px-3 py-1.5 rounded-lg border font-mono text-[10.5px] uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
                      canHire
                        ? 'border-purple-400/65 bg-purple-600/25 hover:bg-purple-500/35 text-purple-100 cursor-pointer'
                        : 'border-slate-800 bg-ui-inset/50 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {berthsFull ? 'Berths Full' : 'Recruit'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
