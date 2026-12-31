export type CommanderSkillId =
  | 'MINING'
  | 'COMBAT'
  | 'SALVAGE'
  | 'EXPLORATION'
  | 'FARMING'
  | 'ENGINEERING';

export interface CommanderSkillMeta {
  id: CommanderSkillId;
  label: string;
  shortLabel: string;
  accentColor: string;
  summary: string;
}

export interface LevelProgressInfo {
  level: number;
  maxLevel: number;
  totalXp: number;
  currentLevelStartXp: number;
  nextLevelXp: number | null;
  xpIntoLevel: number;
  xpNeededForNext: number;
  /** Normalized [0..1] progress toward the next level (1 when at maxLevel). */
  progressRatio: number;
  isMaxLevel: boolean;
}

export interface CommanderLevelUpEvent {
  id: number;
  /** 'COMMANDER' when overall Commander Level advances; skill ID when a discipline levels up. */
  kind: 'COMMANDER' | 'SKILL';
  skillId?: CommanderSkillId;
  previousLevel: number;
  newLevel: number;
  xpAwarded: number;
  sourceSkill: CommanderSkillId;
}

export interface CommanderProgressionState {
  /** Cumulative overall Commander XP earned across all disciplines. */
  totalXp: number;
  /** Cumulative XP earned per discipline. */
  skillXp: Record<CommanderSkillId, number>;
}
