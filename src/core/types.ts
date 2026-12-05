import type { Database } from 'brackets-model';

export type TournamentFormat =
  | 'round_robin'
  | 'single_elimination'
  | 'double_elimination'
  | 'groups_then_elimination';

export type ParticipantType = 'individual' | 'team';
export type RoundRobinMode = 'simple' | 'double';
export type EliminationType = 'single' | 'double';
export type GrandFinalType = 'none' | 'simple' | 'double';
export type CrossingMode = 'seeded' | 'cross_group';
export type TournamentStatus = 'groups' | 'playoffs' | 'finished';

export interface ScoringConfig {
  pointsToWin: number;
  winBy: number;
  allowInvalidSets: boolean;
  allowDrawsInGroups: boolean;
}

export interface TournamentConfig {
  format: TournamentFormat;
  groupCount: number;
  qualifiersPerGroup: number;
  roundRobinMode: RoundRobinMode;
  elimination: EliminationType;
  grandFinal: GrandFinalType;
  consolationFinal: boolean;
  scoring: ScoringConfig;
  crossing: CrossingMode;
  participantType: ParticipantType;
  /** Tamaño del equipo cuando participantType es 'team'. Por defecto 2 (dobles). */
  teamSize?: number;
}

export interface SetScore {
  a: number;
  b: number;
}

export interface MatchExtra {
  sets: SetScore[];
  finished: boolean;
  walkover?: 'a' | 'b';
  note?: string;
}

export interface ParticipantExtra {
  kind: 'individual' | 'team';
  members?: string[];
  club?: string;
}

export interface TournamentRecord {
  schemaVersion: 1;
  id: string;
  name: string;
  participantType: ParticipantType;
  status: TournamentStatus;
  createdAt: string;
  updatedAt: string;
  config: TournamentConfig;
  db: Database;
  /** Versión del registro en el servidor. Ausente en modo local. */
  version?: number;
}

export interface TournamentSummary {
  id: string;
  name: string;
  status: TournamentStatus;
  createdAt: string;
  updatedAt: string;
  participantCount: number;
  format: TournamentFormat;
  participantType?: ParticipantType;
  version?: number;
}

export interface PlayerInput {
  name: string;
  kind: 'individual' | 'team';
  members?: string[];
}

export interface NewTournamentInput {
  name: string;
  players: PlayerInput[];
  config: TournamentConfig;
}

export const SCHEMA_VERSION = 1 as const;
export const TOURNAMENT_ID = 1;

export const MatchStatus = {
  Locked: 0,
  Waiting: 1,
  Ready: 2,
  Running: 3,
  Completed: 4,
  Archived: 5,
} as const;

export const DEFAULT_CONFIG: TournamentConfig = {
  format: 'groups_then_elimination',
  groupCount: 4,
  qualifiersPerGroup: 2,
  roundRobinMode: 'simple',
  elimination: 'single',
  grandFinal: 'simple',
  consolationFinal: false,
  scoring: {
    pointsToWin: 11,
    winBy: 2,
    allowInvalidSets: false,
    allowDrawsInGroups: true,
  },
  crossing: 'seeded',
  participantType: 'individual',
  teamSize: 2,
};
