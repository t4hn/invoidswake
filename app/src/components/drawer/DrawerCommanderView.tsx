import React, { useState } from 'react';
import {
  Award,
  ChevronDown,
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
  /** Optional portrait image URL; falls back to the placeholder silhouette. */
  portraitSrc?: string | null;
}

type CommanderTab = 'DISCIPLINES' | 'CAREER';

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

const CommanderPortraitPlaceholder: React.FC<{
  accentColor: string;
  primaryColor: string;
}> = ({ accentColor, primaryColor }) => (
  <svg
    viewBox="0 0 80 80"
    className="w-full h-full"
    aria-hidden="true"
  >
    <defs>
      <radialGradient id="cmd-portrait-bg" cx="50%" cy="38%" r="60%">
        <stop offset="0%" stopColor={primaryColor} stopOpacity="0.28" />
        <stop offset="100%" stopColor="#07101E" stopOpacity="1" />
      </radialGradient>
      <linearGradient id="cmd-visor" x1="0" y1="0" x2="1" y2="0.4">
        <stop offset="0%" stopColor={accentColor} stopOpacity="0.85" />
        <stop offset="100%" stopColor={primaryColor} stopOpacity="0.45" />
      </linearGradient>
    </defs>
    <rect width="80" height="80" fill="url(#cmd-portrait-bg)" />
    {/* Subtle HUD reticle ticks */}
    <path
      d="M6 16 V6 H16 M64 6 H74 V16 M74 64 V74 H64 M16 74 H6 V64"
      fill="none"
      stroke={accentColor}
      strokeOpacity="0.32"
      strokeWidth="1.5"
    />
    {/* Flight suit shoulders */}
    <path
      d="M12 80 C14 60 25 53 40 53 C55 53 66 60 68 80 Z"
      fill="#162235"
      stroke="#334155"
      strokeWidth="1.6"
    />
    <path
      d="M27 56 L40 66 L53 56"
      fill="none"
      stroke={primaryColor}
      strokeOpacity="0.55"
      strokeWidth="1.4"
    />
    {/* Collar ring */}
    <ellipse
      cx="40"
      cy="54"
      rx="12"
      ry="3.6"
      fill="#0F172A"
      stroke="#475569"
      strokeWidth="1.3"
    />
    {/* Helmet shell */}
    <path
      d="M23 36 C23 22 30 15 40 15 C50 15 57 22 57 36 C57 46 50 53 40 53 C30 53 23 46 23 36 Z"
      fill="#1E293B"
      stroke="#64748B"
      strokeWidth="1.6"
    />
    {/* Illuminated visor */}
    <path
      d="M27 33 C27 25 32 21 40 21 C48 21 53 25 53 33 C53 39 48 43 40 43 C32 43 27 39 27 33 Z"
      fill="url(#cmd-visor)"
      stroke={accentColor}
      strokeOpacity="0.6"
      strokeWidth="1"
    />
    {/* Subtle visor reflection */}
    <path
      d="M31 28 C33 25 36 24 41 24"
      fill="none"
      stroke="#FFFFFF"
      strokeOpacity="0.45"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

export const DrawerCommanderView: React.FC<DrawerCommanderViewProps> = ({
  state,
  portraitSrc = null,
}) => {
  const [tab, setTab] = useState<CommanderTab>('DISCIPLINES');
  const [expandedSkillId, setExpandedSkillId] =
    useState<CommanderSkillId | null>(null);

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

  const toggleSkill = (skillId: CommanderSkillId) => {
    setExpandedSkillId((prev) => (prev === skillId ? null : skillId));
  };

  return (
    <div className="space-y-3.5">
      {/* Compact Commander Dossier & Portrait Card */}
      <div
        className="rounded-2xl border bg-ui-card/85 p-3.5 space-y-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
        style={{ borderColor: `${playerPrimary}45` }}
      >
        <div className="flex items-center gap-3">
          {/* Profile Portrait Frame (Placeholder until generated asset is supplied) */}
          <div className="relative shrink-0">
            <div
              className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl border overflow-hidden bg-[#07101E] shadow-md"
              style={{ borderColor: `${playerPrimary}65` }}
            >
              {portraitSrc ? (
                <img
                  src={portraitSrc}
                  alt={`${identity.commanderName} portrait`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <CommanderPortraitPlaceholder
                  primaryColor={playerPrimary}
                  accentColor={identity.heraldry.accentColor}
                />
              )}
            </div>
            <div className="absolute -bottom-1 -right-1 rounded-md bg-ui-base ring-2 ring-ui-card p-[1px]">
              <EmpireEmblemBadge
                heraldry={identity.heraldry}
                size="xs"
                label={`${identity.empireName} emblem`}
              />
            </div>
          </div>

          {/* Identity & Compact Level Badge */}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-display text-base sm:text-lg font-semibold text-slate-50 truncate leading-tight">
                  {identity.commanderName}
                </div>
                <div className="font-mono text-[10.5px] text-slate-400 truncate mt-0.5">
                  &ldquo;{identity.commanderCallsign}&rdquo; ·{' '}
                  <span style={{ color: identity.heraldry.accentColor }}>
                    [{identity.shortCode}]
                  </span>{' '}
                  {identity.empireName}
                </div>
              </div>

              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-400/45 bg-emerald-950/45 font-mono text-[11px] font-bold text-emerald-200 tabular-nums shrink-0">
                <Award className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                LV {cmdLevel.level}
              </span>
            </div>

            <div className="font-mono text-[10px] text-slate-500 truncate">
              {polityMeta?.label ?? 'Frontier Polity'}
              {originMeta ? ` · ${originMeta.name}` : ''}
            </div>
          </div>
        </div>

        {/* Overall Commander XP Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
            <span className="uppercase tracking-wider text-slate-400">
              Commander XP
            </span>
            <span className="text-slate-400">
              {cmdLevel.isMaxLevel ? (
                <span className="text-emerald-300 font-semibold">
                  MAX · {cmdLevel.totalXp.toLocaleString('en-US')} XP
                </span>
              ) : (
                <>
                  <span className="text-slate-100 font-semibold">
                    {cmdLevel.xpIntoLevel.toLocaleString('en-US')}
                  </span>
                  /{cmdLevel.xpNeededForNext.toLocaleString('en-US')} XP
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
            className="h-2 w-full rounded-full bg-slate-900/90 border border-slate-800/90 overflow-hidden p-[1px]"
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
      </div>

      {/* Segmented Sub-Tabs */}
      <div
        role="tablist"
        aria-label="Commander profile sections"
        className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-slate-800/90 bg-ui-inset"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'DISCIPLINES'}
          onClick={() => setTab('DISCIPLINES')}
          className={`py-2 px-2.5 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            tab === 'DISCIPLINES'
              ? 'bg-ui-card border border-slate-700/90 text-slate-50 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Disciplines</span>
          <span className="px-1.5 py-[1px] rounded bg-slate-800/80 text-[9.5px] tabular-nums text-slate-300">
            {COMMANDER_SKILL_ORDER.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'CAREER'}
          onClick={() => setTab('CAREER')}
          className={`py-2 px-2.5 rounded-lg font-mono text-[10.5px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            tab === 'CAREER'
              ? 'bg-ui-card border border-slate-700/90 text-slate-50 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Career</span>
          <span className="px-1.5 py-[1px] rounded bg-slate-800/80 text-[9.5px] tabular-nums text-slate-300">
            {cmdLevel.totalXp.toLocaleString('en-US')}
          </span>
        </button>
      </div>

      {/* Tab 1: Expandable Discipline XP Rows */}
      {tab === 'DISCIPLINES' && (
        <div className="space-y-2">
          {COMMANDER_SKILL_ORDER.map((skillId) => {
            const meta = COMMANDER_SKILL_CATALOG[skillId];
            const rawXp = progression.skillXp[skillId] ?? 0;
            const info = getSkillLevelInfo(rawXp);
            const pct =
              rawXp === 0 && !info.isMaxLevel
                ? 0
                : Math.max(3, Math.round(info.progressRatio * 100));
            const isOpen = expandedSkillId === skillId;

            return (
              <div
                key={skillId}
                className={`rounded-xl border overflow-hidden transition-colors ${
                  isOpen
                    ? 'border-slate-700 bg-ui-card/95'
                    : 'border-slate-800/90 bg-ui-card/80 hover:border-slate-700/80'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleSkill(skillId)}
                  className="w-full text-left px-3 py-2.5 flex items-center gap-2.5 cursor-pointer"
                >
                  <div
                    className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0"
                    style={{
                      borderColor: `${meta.accentColor}45`,
                      backgroundColor: `${meta.accentColor}14`,
                    }}
                  >
                    {renderSkillIcon(skillId, meta.accentColor)}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-semibold text-slate-100 truncate">
                        {meta.label}
                      </span>
                      <span
                        className="px-1.5 py-[1px] rounded border font-mono text-[10px] font-semibold tabular-nums shrink-0"
                        style={{
                          color: meta.accentColor,
                          borderColor: `${meta.accentColor}45`,
                          backgroundColor: `${meta.accentColor}14`,
                        }}
                      >
                        Lv {info.level}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <div
                        role="progressbar"
                        aria-label={`${meta.label} XP progress`}
                        aria-valuenow={Math.round(info.progressRatio * 100)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="flex-1 h-1.5 rounded-full bg-slate-900/90 border border-slate-800/80 overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: meta.accentColor,
                          }}
                        />
                      </div>
                      <span className="font-mono text-[9.5px] text-slate-400 tabular-nums shrink-0">
                        {info.isMaxLevel
                          ? 'MAX'
                          : `${info.xpIntoLevel}/${info.xpNeededForNext}`}
                      </span>
                    </div>
                  </div>

                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                      isOpen ? 'rotate-180 text-slate-300' : ''
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="px-3.5 pb-3 pt-2 border-t border-slate-800/75 flex items-center justify-between gap-3">
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {meta.summary}
                    </p>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                      {rawXp.toLocaleString('en-US')} total XP
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 2: Career & Charter Stats */}
      {tab === 'CAREER' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
            <div className="rounded-xl border border-slate-800/85 bg-ui-card/80 px-3 py-2.5">
              <div className="text-[9.5px] uppercase tracking-wider text-slate-500">
                Charted Sectors
              </div>
              <div className="text-base font-semibold text-slate-100 mt-0.5">
                {visitedSectors}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/85 bg-ui-card/80 px-3 py-2.5">
              <div className="text-[9.5px] uppercase tracking-wider text-slate-500">
                Contracts Done
              </div>
              <div className="text-base font-semibold text-slate-100 mt-0.5">
                {state.completedContractsCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/85 bg-ui-card/80 px-3 py-2.5">
              <div className="text-[9.5px] uppercase tracking-wider text-slate-500">
                Logbook Entries
              </div>
              <div className="text-base font-semibold text-slate-100 mt-0.5">
                {logbookEntries}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/85 bg-ui-card/80 px-3 py-2.5">
              <div className="text-[9.5px] uppercase tracking-wider text-slate-500">
                Fleet Distance
              </div>
              <div className="text-base font-semibold text-slate-100 mt-0.5">
                {totalFleetDistance.toLocaleString('en-US')} ku
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/85 bg-ui-card/75 px-3.5 py-2.5 space-y-2 font-mono text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Empire</span>
              <span className="text-slate-200 truncate">
                [{identity.shortCode}] {identity.empireName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
              <span className="text-slate-500">Origin</span>
              <span className="text-slate-200 truncate">
                {originMeta?.name ?? identity.originId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
              <span className="text-slate-500">Polity</span>
              <span className="text-slate-200 truncate">
                {polityMeta?.label ?? 'Frontier Polity'}
              </span>
            </div>
            {identity.motto && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
                <span className="text-slate-500 shrink-0">Motto</span>
                <span className="text-slate-300 italic truncate">
                  &ldquo;{identity.motto}&rdquo;
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
