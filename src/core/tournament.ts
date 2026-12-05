import type { CustomParticipant, Database, Id, Match, Participant, Stage } from 'brackets-model';
import { newId } from './ids';
import { clampGroupCount, nextPowerOfTwo } from './players';
import { exportDb, getManager, loadDb, resetManager, createIsolatedManager } from './manager';
import { tableTennisRankingFormula } from './standings';
import {
  MatchStatus,
  SCHEMA_VERSION,
  TOURNAMENT_ID,
  type MatchExtra,
  type NewTournamentInput,
  type PlayerInput,
  type TournamentRecord,
  type TournamentSummary,
} from './types';

export function createEmptyDb(): Database {
  return {
    participant: [],
    stage: [],
    group: [],
    round: [],
    match: [],
    match_game: [],
  };
}

function toSeeding(player: PlayerInput): CustomParticipant {
  return {
    name: player.name,
    kind: player.kind,
    ...(player.members && player.members.length > 0 ? { members: player.members } : {}),
  };
}

export function createTournamentRecord(input: NewTournamentInput): TournamentRecord {
  const now = new Date().toISOString();
  const config = input.config;
  const status =
    config.format === 'groups_then_elimination' || config.format === 'round_robin'
      ? 'groups'
      : 'playoffs';

  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId(),
    name: input.name.trim() || 'Torneo sin nombre',
    participantType: config.participantType,
    status,
    createdAt: now,
    updatedAt: now,
    config,
    db: createEmptyDb(),
  };
}

export async function initializeStages(
  record: TournamentRecord,
  players: PlayerInput[],
): Promise<TournamentRecord> {
  resetManager();
  const manager = getManager();
  const seeding = players.map(toSeeding);
  const config = record.config;

  if (config.format === 'round_robin' || config.format === 'groups_then_elimination') {
    await manager.create.stage({
      tournamentId: TOURNAMENT_ID,
      name: 'Fase de grupos',
      type: 'round_robin',
      seeding,
      settings: {
        groupCount: clampGroupCount(config.groupCount, players.length),
        roundRobinMode: config.roundRobinMode,
        seedOrdering: ['groups.effort_balanced'],
      },
    });
  }

  if (config.format === 'single_elimination' || config.format === 'double_elimination') {
    // El partido por el tercer puesto necesita dos perdedores de semifinal:
    // solo tiene sentido con cuadro de 4 o más. Con 2 participantes
    // brackets-manager falla al crearlo, así que lo desactivamos.
    const elimSize = nextPowerOfTwo(players.length);
    const withConsolation = elimSize >= 4 && config.consolationFinal;
    await manager.create.stage({
      tournamentId: TOURNAMENT_ID,
      name: 'Eliminatoria',
      type: config.format === 'double_elimination' ? 'double_elimination' : 'single_elimination',
      seeding,
      settings: {
        size: elimSize,
        seedOrdering: ['inner_outer'],
        balanceByes: true,
        grandFinal: config.grandFinal,
        consolationFinal: withConsolation,
      },
    });
  }

  return {
    ...record,
    db: await exportDb(),
    updatedAt: new Date().toISOString(),
  };
}

export async function createTournament(input: NewTournamentInput): Promise<TournamentRecord> {
  const record = createTournamentRecord(input);
  return initializeStages(record, input.players);
}

export async function loadTournament(record: TournamentRecord): Promise<void> {
  await loadDb(record.db);
}

export async function syncRecord(record: TournamentRecord): Promise<TournamentRecord> {
  const updated: TournamentRecord = {
    ...record,
    db: await exportDb(),
    updatedAt: new Date().toISOString(),
  };
  refreshStatus(updated);
  return updated;
}

export function getStage(record: TournamentRecord, type: Stage['type']): Stage | undefined {
  return record.db.stage.find((stage) => stage.type === type);
}

export function getGroupStage(record: TournamentRecord): Stage | undefined {
  return getStage(record, 'round_robin');
}

export function getEliminationStage(record: TournamentRecord): Stage | undefined {
  return record.db.stage.find((stage) => stage.type !== 'round_robin');
}

export async function isGroupStageComplete(record: TournamentRecord): Promise<boolean> {
  const stage = getGroupStage(record);
  if (!stage) return false;
  const current = await getManager().get.currentRound(stage.id);
  return current === null;
}

export async function generatePlayoffs(record: TournamentRecord): Promise<TournamentRecord> {
  const groupStage = getGroupStage(record);
  if (!groupStage) {
    throw new Error('Este torneo no tiene fase de grupos.');
  }
  if (getEliminationStage(record)) {
    throw new Error('La eliminatoria ya está creada.');
  }

  const manager = getManager();
  const standings = await manager.get.finalStandings(groupStage.id, {
    rankingFormula: tableTennisRankingFormula,
    maxQualifiedParticipantsPerGroup: record.config.qualifiersPerGroup,
  });

  const qualified: Id[] = standings
    .map((item) => item.id)
    .filter((id): id is Id => id !== null && id !== undefined);

  if (qualified.length < 2) {
    throw new Error('No hay suficientes clasificados para crear la eliminatoria.');
  }

  const elimSize = nextPowerOfTwo(qualified.length);
  await manager.create.stage({
    tournamentId: TOURNAMENT_ID,
    name: 'Eliminatoria',
    type: record.config.elimination === 'double' ? 'double_elimination' : 'single_elimination',
    seedingIds: qualified,
    settings: {
      size: elimSize,
      seedOrdering: ['inner_outer'],
      balanceByes: true,
      grandFinal: record.config.grandFinal,
      // El tercer puesto solo cabe con cuadro de 4 o más (dos semifinales).
      consolationFinal: elimSize >= 4 && record.config.consolationFinal,
    },
  });

  record.status = 'playoffs';
  return syncRecord(record);
}

/**
 * Genera una eliminatoria provisional en una base de datos independiente para
 * poder mostrar cómo quedarían los cruces antes de que termine la fase de
 * grupos. No modifica el torneo guardado.
 */
export async function buildProjectedPlayoffs(
  record: TournamentRecord,
): Promise<Database | null> {
  if (record.config.format !== 'groups_then_elimination') return null;
  if (getEliminationStage(record)) return null;

  const groupStage = getGroupStage(record);
  if (!groupStage) return null;

  const standings = await getManager().get.finalStandings(groupStage.id, {
    rankingFormula: tableTennisRankingFormula,
    maxQualifiedParticipantsPerGroup: record.config.qualifiersPerGroup,
  });
  const qualified = standings.map((item) => item.name);
  if (qualified.length < 2) return null;

  const manager = createIsolatedManager();

  await manager.create.stage({
    tournamentId: TOURNAMENT_ID,
    name: 'Eliminatoria (proyección)',
    type: record.config.elimination === 'double' ? 'double_elimination' : 'single_elimination',
    seeding: qualified.map((name) => ({ name })),
    settings: {
      size: nextPowerOfTwo(qualified.length),
      seedOrdering: ['inner_outer'],
      balanceByes: true,
      grandFinal: record.config.grandFinal,
      consolationFinal: record.config.consolationFinal,
    },
  });

  return manager.export();
}

export function isByeMatch(match: Match): boolean {
  return match.opponent1 === null || match.opponent2 === null;
}

/** Un slot tiene jugador cuando existe y su id no es nulo. */
export function hasParticipant(
  slot: Match['opponent1'] | Match['opponent2'] | null | undefined,
): boolean {
  return slot !== null && slot !== undefined && slot.id !== null && slot.id !== undefined;
}

/**
 * Un partido es jugable cuando ambos lados tienen jugador asignado. Los
 * partidos con TBD, BYEs o placeholders del cuadro no se pueden registrar.
 */
export function isMatchPlayable(match: Match): boolean {
  return hasParticipant(match.opponent1) && hasParticipant(match.opponent2);
}

export function isMatchDone(match: Match): boolean {
  return (
    match.status === MatchStatus.Completed ||
    match.status === MatchStatus.Archived ||
    isByeMatch(match)
  );
}

export function refreshStatus(record: TournamentRecord): void {
  const elimination = getEliminationStage(record);
  if (elimination) {
    const matches = record.db.match.filter((match) => match.stage_id === elimination.id);
    const finished = matches.length > 0 && matches.every(isMatchDone);
    record.status = finished ? 'finished' : 'playoffs';
    return;
  }

  const group = getGroupStage(record);
  if (group) {
    const matches = record.db.match.filter((match) => match.stage_id === group.id);
    const finished = matches.length > 0 && matches.every(isMatchDone);
    record.status = finished ? 'finished' : 'groups';
  }
}

export function participantName(record: TournamentRecord, id: Id | null | undefined): string {
  if (id === null || id === undefined) return '—';
  const participant = record.db.participant.find((item) => item.id === id);
  return participant?.name ?? '—';
}

export function participantById(
  record: TournamentRecord,
  id: Id | null | undefined,
): Participant | undefined {
  if (id === null || id === undefined) return undefined;
  return record.db.participant.find((item) => item.id === id);
}

/**
 * Devuelve los miembros de un participante tipo equipo (campo extra `members`).
 * Vacío para individuales.
 */
export function participantMembers(
  record: TournamentRecord,
  id: Id | null | undefined,
): string[] {
  const participant = participantById(record, id) as
    | (Participant & { members?: string[] })
    | undefined;
  return Array.isArray(participant?.members) ? participant.members : [];
}

export function matchSets(match: Match): MatchExtra['sets'] {
  const extra = match as Match & Partial<MatchExtra>;
  return Array.isArray(extra.sets) ? extra.sets : [];
}

export function matchNote(match: Match): string {
  const extra = match as Match & Partial<MatchExtra>;
  return typeof extra.note === 'string' ? extra.note : '';
}

export function matchWalkover(match: Match): 'a' | 'b' | undefined {
  const extra = match as Match & Partial<MatchExtra>;
  return extra.walkover;
}

export function summaryFromRecord(record: TournamentRecord): TournamentSummary {
  return {
    id: record.id,
    name: record.name,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    participantCount: record.db.participant.length,
    format: record.config.format,
    participantType: record.config.participantType,
    version: record.version,
  };
}

export interface PodiumEntry {
  rank: 1 | 2 | 3;
  names: string[];
}

/**
 * Construye el podio a partir de una clasificación final. Si hay varios
 * participantes empatados en el mismo puesto (por ejemplo, los dos
 * semifinalistas sin partido por el tercer puesto), se muestran todos.
 */
export function buildPodium(
  standings: readonly { name: string; rank: number }[],
): PodiumEntry[] {
  const namesByRank = new Map<number, string[]>();

  for (const item of standings) {
    if (item.rank < 1 || item.rank > 3) continue;
    const names = namesByRank.get(item.rank) ?? [];
    if (!names.includes(item.name)) names.push(item.name);
    namesByRank.set(item.rank, names);
  }

  return ([1, 2, 3] as const)
    .filter((rank) => namesByRank.has(rank))
    .map((rank) => ({ rank, names: namesByRank.get(rank)! }));
}

export async function getPodium(record: TournamentRecord): Promise<PodiumEntry[]> {
  if (record.status !== 'finished') return [];

  const stage = getEliminationStage(record) ?? getGroupStage(record);
  if (!stage) return [];

  const manager = getManager();

  if (stage.type === 'round_robin') {
    const standings = await manager.get.finalStandings(stage.id, {
      rankingFormula: tableTennisRankingFormula,
    });
    // Sin eliminatoria y con varios grupos no hay una clasificación única.
    if (new Set(standings.map((item) => item.groupId)).size !== 1) return [];
    return buildPodium(standings);
  }

  return buildPodium(await manager.get.finalStandings(stage.id));
}

export function formatLabel(format: TournamentRecord['config']['format']): string {
  switch (format) {
    case 'round_robin':
      return 'Round robin';
    case 'single_elimination':
      return 'Eliminación simple';
    case 'double_elimination':
      return 'Eliminación doble';
    case 'groups_then_elimination':
      return 'Grupos + eliminación';
  }
}
