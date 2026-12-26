import React from 'react';
import {
  Award,
  Compass,
  Crosshair,
  Hammer,
  Pickaxe,
  Sprout,
  Wrench,
} from 'lucide-react';
import { CommanderSkillId, UniverseState } from '../../types/universe';
import {
  COMMANDER_SKILL_CATALOG,
  COMMANDER_SKILL_ORDER,
  createInitialProgressionState,
  getCommanderLevelInfo,
  getSkillLevelInfo,
} from '../../simulation/engine';
import {
  PLAYER_ORIGIN_CATALOG,
  POLITY_TYPE_CATALOG,
  resolvePlayerPrimaryColor,
} from '../../simulation/identity';
import { EmpireEmblemBadge } from '../galaxySetup/EmpireEmblemBadge';

export interface DrawerCommanderViewProps {
  state: UniverseState;
}

function renderSkillIcon(skillId: CommanderSkillId, color: string) {
  const props = {
    className: 'w-4 h-4 shrink-0',
    style: { color },
  };
  switch (skillId) {
    case 'MINING':
      return <Pickaxe {...props} />;
    case 'COMBAT':
      return <Crosshair {...props} />;
    case 'SALVAGE':
      return <Hammer {...props} />;
    case 'EXPLORATION':
      return <Compass {...props} />;
    case 'FARMING':
      return <Sprout {...props} />;
    case 'ENGINEERING':
      return <Wrench {...props} />;
  }
}

export const DrawerCommanderView: React.FC<DrawerCommanderViewProps> = ({
  state,
}) => {
  const progression = state.progression ?? createInitialProgressionState();
  const cmdLevel = getCommanderLevelInfo(progression.totalXp);
  const playerPrimary = resolvePlayerPrimaryColor(state);
  const identity = state.playerIdentity;

  const originMeta = PLAYER_ORIGIN_CATALOG.find(
    (o) => o.id === identity.originId,
  );
  const polityMeta = POLITY_TYPE_CATALOG.find(
    (p) => p.id === identity.polityType,
  );

  let visitedSectors = 0;
  for (const val of Object.values(state.discovery)) {
    if (val === 'VISITED') visitedSectors++;
  }
  const logbookEntries = Object.keys(state.logbook).length;
  const totalFleetDistance = Math.round(
    state.hangarShips.reduce((sum, s) => sum + (s.totalDistanceFlown ?? 0), 0) /
      1000,
  );

  return (
    <div className="space-y-5">
      {/* Commander Dossier & Overall Level Card */}
      <div
        className="rounded-2xl border bg-ui-card/85 p-4 sm:p-5 space-y-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
        style={{ borderColor: `${playerPrimary}50` }}
      >
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <EmpireEmblemBadge
              heraldry={identity.heraldry}
              size="md"
              label={`${identity.empireName} emblem`}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className="px-1.5 py-[1px] rounded font-mono text-[10px] font-semibold border shrink-0 leading-tight"
                  style={{
                    color: identity.heraldry.accentColor,
                    borderColor: `${playerPrimary}70`,
                    backgroundColor: `${playerPrimary}1A`,
                  }}
                >
                  {identity.shortCode}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400 truncate">
                  {polityMeta?.label ?? 'Frontier Polity'}
                  {originMeta ? ` · ${originMeta.name}` : ''}
                </span>
              </div>
              <div className="font-display text-base sm:text-lg font-semibold text-slate-50 truncate mt-0.5">
                {identity.commanderName}{' '}
                <span className="text-slate-400 font-normal">
                  &ldquo;{identity.commanderCallsign}&rdquo;
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-400 truncate">
                {identity.empireName}
              </div>
            </div>
          </div>

          <div className="px-3 py-1.5 rounded-xl border border-emerald-400/45 bg-emerald-950/40 flex items-center gap-2 shrink-0">
            <Award className="w-4 h-4 text-emerald-300 shrink-0" />
            <div className="text-right leading-tight">
              <div className="font-mono text-[9.5px] uppercase tracking-wider text-emerald-300/80">
                Commander
              </div>
              <div className="font-mono text-sm font-bold text-emerald-200 tabular-nums">
                LEVEL {cmdLevel.level}
              </div>
            </div>
          </div>
        </div>

        {/* Overall Commander XP Bar */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-baseline justify-between gap-2 font-mono text-xs tabular-nums">
            <span className="text-slate-300 font-medium">
              Overall Experience
            </span>
            <span className="text-slate-400">
              {cmdLevel.isMaxLevel ? (
                <span className="text-emerald-300 font-semibold">
                  MAX LEVEL ({cmdLevel.totalXp.toLocaleString('en-US')} XP)
                </span>
              ) : (
                <>
                  <span className="text-slate-100 font-semibold">
                    {cmdLevel.xpIntoLevel.toLocaleString('en-US')}
                  </span>{' '}
                  / {cmdLevel.xpNeededForNext.toLocaleString('en-US')} XP{' '}
                  <span className="text-slate-500 text-[10.5px]">
                    ({cmdLevel.totalXp.toLocaleString('en-US')} total)
                  </span>
                </>
              )}
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Commander Level XP progress"
            aria-valuenow={Math.round(cmdLevel.progressRatio * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2.5 w-full rounded-full bg-slate-900/90 border border-slate-800/90 overflow-hidden p-[1px]"
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${Math.max(2, Math.round(cmdLevel.progressRatio * 100))}%`,
                background:
                  'linear-gradient(90deg, #10B981 0%, #34D399 55%, #6EE7B7 100%)',
                boxShadow: '0 0 10px rgba(52, 211, 153, 0.35)',
              }}
            />
          </div>
        </div>

        {/* Quick Career Summary Strip */}
        <div className="pt-3 border-t border-slate-800/80 grid grid-cols-3 gap-2 font-mono tabular-nums text-center">
          <div className="rounded-xl bg-slate-900/55 border border-slate-800/75 px-2 py-2">
            <div className="text-[9.5px] uppercase tracking-wider text-slate-500">
              Charted
            </div>
            <div className="text-xs sm:text-sm font-semibold text-slate-200 mt-0.5">
              {visitedSectors}
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/55 border border-slate-800/75 px-2 py-2">
            <div className="text-[9.5px] uppercase tracking-wider text-slate-500">
              Contracts
            </div>
            <div className="text-xs sm:text-sm font-semibold text-slate-200 mt-0.5">
              {state.completedContractsCount}
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/55 border border-slate-800/75 px-2 py-2">
            <div className="text-[9.5px] uppercase tracking-wider text-slate-500">
              Cataloged
            </div>
            <div className="text-xs sm:text-sm font-semibold text-slate-200 mt-0.5">
              {logbookEntries}
              {totalFleetDistance > 0 ? ` · ${totalFleetDistance}ku` : ''}
            </div>
          </div>
        </div>
      </div>

      {/* Discipline XP Breakdown */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <span className="font-mono text-[10.5px] uppercase tracking-wider text-slate-400">
            Discipline Experience ({COMMANDER_SKILL_ORDER.length})
          </span>
          <span className="font-mono text-[10px] text-slate-500">
            All actions feed Commander Level
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {COMMANDER_SKILL_ORDER.map((skillId) => {
            const meta = COMMANDER_SKILL_CATALOG[skillId];
            const rawXp = progression.skillXp[skillId] ?? 0;
            const info = getSkillLevelInfo(rawXp);

            return (
              <div
                key={skillId}
                className="rounded-xl border border-slate-800/90 bg-ui-card/80 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0"
                      style={{
                        borderColor: `${meta.accentColor}45`,
                        backgroundColor: `${meta.accentColor}14`,
                      }}
                    >
                      {renderSkillIcon(skillId, meta.accentColor)}
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-sm font-semibold text-slate-100 truncate">
                        {meta.label}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {rawXp.toLocaleString('en-US')} total XP
                      </div>
                    </div>
                  </div>

                  <span
                    className="px-2 py-0.5 rounded-md border font-mono text-[11px] font-semibold tabular-nums shrink-0"
                    style={{
                      color: meta.accentColor,
                      borderColor: `${meta.accentColor}50`,
                      backgroundColor: `${meta.accentColor}14`,
                    }}
                  >
                    Lv {info.level}
                  </span>
                </div>

                <div className="space-y-1">
                  <div
                    role="progressbar"
                    aria-label={`${meta.label} XP progress`}
                    aria-valuenow={Math.round(info.progressRatio * 100)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-1.5 w-full rounded-full bg-slate-900/90 border border-slate-800/80 overflow-hidden"
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${
                          rawXp === 0 && !info.isMaxLevel
                            ? 0
                            : Math.max(3, Math.round(info.progressRatio * 100))
                        }%`,
                        backgroundColor: meta.accentColor,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono text-[10px] text-slate-500 tabular-nums">
                    <span className="truncate pr-2">{meta.summary}</span>
                    <span className="shrink-0 text-slate-400">
                      {info.isMaxLevel
                        ? 'MAX'
                        : `${info.xpIntoLevel}/${info.xpNeededForNext}`}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
